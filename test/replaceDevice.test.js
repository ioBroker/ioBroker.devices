const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Transpiles a helper together with its neighbours, so that no build is needed */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    const original = mod.require.bind(mod);
    mod.require = id => (id.startsWith('./') ? load(id.slice(2)) : original(id));
    mod._compile(outputText, file);
    return mod.exports;
}

const {
    getCandidates,
    getOldDevices,
    getOtherUses,
    getSourceRows,
    getWarnings,
    mapSources,
    replaceSources,
    restoreSources,
} = load('replaceDevice');

const state = (type, role, more) => ({ type: 'state', common: { type, role, read: true, write: false, ...more } });
const alias = (type, role, id, more) => state(type, role, { alias: { id }, ...more });
const device = () => ({ type: 'device', common: {}, native: {} });
const channel = () => ({ type: 'channel', common: {}, native: {} });

/** A HomeMatic contact with its maintenance channel */
const contact = id => ({
    [id]: device(),
    [`${id}.0`]: channel(),
    [`${id}.0.LOWBAT`]: state('boolean', 'indicator.lowbat'),
    [`${id}.0.UNREACH`]: state('boolean', 'indicator.unreach'),
    [`${id}.1`]: channel(),
    [`${id}.1.STATE`]: state('boolean', 'sensor.window'),
});
const windowAlias = {
    'alias.0.Window.ACTUAL': alias('boolean', 'sensor.window', 'hm.0.A.1.STATE'),
    'alias.0.Window.LOWBAT': alias('boolean', 'indicator.lowbat', 'hm.0.A.0.LOWBAT'),
};
const windowStates = Object.keys(windowAlias);
const targets = rows => Object.fromEntries(rows.map(row => [row.oldId, row.newId]));

describe('Replacing a device', () => {
    describe('the old device', () => {
        it('is the device object above the sources', () => {
            const objects = { ...windowAlias, ...contact('hm.0.A') };
            expect(getOldDevices(objects, windowStates)).to.deep.equal(['hm.0.A']);
        });

        it('is found by the other devices of the instance when its objects are gone', () => {
            const objects = { ...windowAlias, ...contact('hm.0.B') };
            expect(getOldDevices(objects, ['alias.0.Window.ACTUAL'])).to.deep.equal(['hm.0.A']);
        });

        it('is what the sources have in common if nothing else is known', () => {
            expect(getOldDevices(windowAlias, windowStates)).to.deep.equal(['hm.0.A']);
            expect(getOldDevices(windowAlias, ['alias.0.Window.ACTUAL'])).to.deep.equal(['hm.0.A.1']);
        });

        it('lists every device of an alias, the one with the most datapoints first', () => {
            const objects = {
                ...contact('hm.0.A'),
                'x.0.plug': device(),
                'x.0.plug.power': state('number', 'value.power'),
                'alias.0.L.POWER': alias('number', 'value.power', 'x.0.plug.power'),
                'alias.0.L.SET': alias('boolean', 'switch', { read: 'hm.0.A.1.STATE', write: 'hm.0.A.0.UNREACH' }),
                'alias.0.L.EMPTY': alias('boolean', 'switch', ''),
                // no device: too close to the instance
                'alias.0.L.INFO': alias('boolean', 'switch', 'x.0.connected'),
            };
            const ids = Object.keys(objects).filter(id => id.startsWith('alias.'));
            expect(getOldDevices(objects, ids)).to.deep.equal(['hm.0.A', 'x.0.plug']);
        });
    });

    it('finds all aliases of the old device, and what they do with the datapoints', () => {
        const objects = {
            ...windowAlias,
            'alias.0.Other.SET': alias('boolean', 'switch', { read: 'hm.0.A.1.STATE', write: 'hm.0.A.1.SET' }),
            'alias.0.Rw.SET': alias('boolean', 'switch', 'hm.0.A.1.SET', { write: true }),
            // the ID begins like the one of the device
            'alias.0.Near.ACTUAL': alias('boolean', 'switch', 'hm.0.A2.1.STATE'),
        };
        expect(getSourceRows(objects, 'hm.0.A').map(row => [row.oldId, row.uses])).to.deep.equal([
            ['hm.0.A.0.LOWBAT', [{ id: 'alias.0.Window.LOWBAT', read: true, write: false }]],
            [
                'hm.0.A.1.SET',
                [
                    { id: 'alias.0.Other.SET', read: false, write: true },
                    { id: 'alias.0.Rw.SET', read: true, write: true },
                ],
            ],
            [
                'hm.0.A.1.STATE',
                [
                    { id: 'alias.0.Other.SET', read: true, write: false },
                    { id: 'alias.0.Window.ACTUAL', read: true, write: false },
                ],
            ],
        ]);
    });

    describe('mapping', () => {
        const map = (objects, from, to) => mapSources(objects, getSourceRows(objects, from), from, to);

        it('takes the same datapoints of the same model', () => {
            const rows = map({ ...windowAlias, ...contact('hm.0.A'), ...contact('hm.0.B') }, 'hm.0.A', 'hm.0.B');
            expect(targets(rows)).to.deep.equal({
                'hm.0.A.0.LOWBAT': 'hm.0.B.0.LOWBAT',
                'hm.0.A.1.STATE': 'hm.0.B.1.STATE',
            });
            expect(rows.some(row => row.guess)).to.equal(false);
        });

        it('finds the datapoints of another model by role, also when the old device is gone', () => {
            const objects = {
                ...windowAlias,
                'zb.0.C': device(),
                'zb.0.C.battery': state('number', 'value.battery', { unit: '%' }),
                'zb.0.C.opened': state('boolean', 'sensor.window'),
                'zb.0.C.low': state('boolean', 'indicator.maintenance.lowbat'),
            };
            const rows = map(objects, 'hm.0.A', 'zb.0.C');
            expect(targets(rows)).to.deep.equal({
                'hm.0.A.0.LOWBAT': 'zb.0.C.low',
                'hm.0.A.1.STATE': 'zb.0.C.opened',
            });
            expect(rows.every(row => row.guess)).to.equal(true);
        });

        it('leaves open what does not fit', () => {
            const objects = {
                'alias.0.L.SET': alias('boolean', 'switch', 'a.0.x.on', { write: true }),
                'alias.0.L.DIM': alias('number', 'level.dimmer', 'a.0.x.level', { write: true }),
                'a.0.x': device(),
                'a.0.x.on': state('boolean', 'switch', { write: true }),
                'a.0.x.level': state('number', 'level.dimmer', { write: true }),
                'b.0.y': device(),
                // read-only, another type, a role that says nothing
                'b.0.y.state': state('boolean', 'switch'),
                'b.0.y.level': state('string', 'level.dimmer', { write: true }),
                'b.0.y.other': state('number', 'level', { write: true }),
            };
            expect(targets(map(objects, 'a.0.x', 'b.0.y'))).to.deep.equal({ 'a.0.x.level': '', 'a.0.x.on': '' });
        });

        it('suggests a datapoint only once, the better one first', () => {
            const objects = {
                'alias.0.A.T1': alias('number', 'value.temperature', 'a.0.x.one'),
                'alias.0.A.T2': alias('number', 'value.temperature', 'a.0.x.two'),
                'a.0.x.one': state('number', 'value.temperature', { unit: '°C' }),
                'a.0.x.two': state('number', 'value.temperature', { unit: '°C' }),
                'b.0.y.t10': state('number', 'value.temperature', { unit: '°C' }),
                'b.0.y.t2': state('number', 'value.temperature', { unit: '°C' }),
                'b.0.y.f': state('number', 'value.temperature', { unit: '°F' }),
            };
            expect(targets(map(objects, 'a.0.x', 'b.0.y'))).to.deep.equal({
                'a.0.x.one': 'b.0.y.t2',
                'a.0.x.two': 'b.0.y.t10',
            });
        });

        it('warns about differences', () => {
            const objects = {
                'alias.0.L.SET': alias('number', 'level.dimmer', 'a.0.x.level', { write: true }),
                'a.0.x.level': state('number', 'level.dimmer', { min: 0, max: 100, unit: '%', states: { 0: 'off' } }),
                'b.0.y.level': state('number', 'level.dimmer', { min: 0, max: 254, states: { 1: 'on' } }),
                'b.0.y.text': state('string', 'text', { read: false, write: true, unit: 'lx' }),
            };
            const [row] = getSourceRows(objects, 'a.0.x');
            expect(getWarnings(objects, row)).to.deep.equal([]);
            expect(getWarnings(objects, { ...row, newId: 'b.0.y.level' })).to.deep.equal(['range', 'states', 'write']);
            expect(getWarnings(objects, { ...row, newId: 'b.0.y.text' })).to.deep.equal(['type', 'unit', 'read']);
        });

        it('does not compare with an alias that converts the value', () => {
            const objects = {
                'alias.0.L.ACTUAL': alias('boolean', 'switch', 'a.0.x.level'),
                'b.0.y.level': state('number', 'level.dimmer'),
            };
            const [row] = getSourceRows(objects, 'a.0.x');
            expect(getWarnings(objects, { ...row, newId: 'b.0.y.level' })).to.deep.equal(['type']);
            objects['alias.0.L.ACTUAL'].common.alias.read = 'val > 0';
            expect(getWarnings(objects, { ...row, newId: 'b.0.y.level' })).to.deep.equal([]);
        });
    });

    it('suggests the device that fits best and is not in use yet', () => {
        const objects = {
            ...windowAlias,
            ...contact('hm.0.A'),
            ...contact('hm.0.USED'),
            ...contact('hm.0.Z'),
            ...contact('hm.1.B'),
            'alias.0.Door.ACTUAL': alias('boolean', 'sensor.window', 'hm.0.USED.1.STATE'),
            'zb.0.lamp': channel(),
            'zb.0.lamp.on': state('boolean', 'switch'),
            'zb.0.info': channel(),
            'zb.0.info.connection': state('boolean', 'indicator.connected'),
            'system.adapter.hm.0': device(),
            'system.adapter.hm.0.alive': state('boolean', 'indicator.state'),
        };
        const found = getCandidates(objects, getSourceRows(objects, 'hm.0.A'), 'hm.0.A');
        expect(found).to.deep.equal([
            { id: 'hm.0.Z', fits: 2, usedBy: [] },
            { id: 'hm.1.B', fits: 2, usedBy: [] },
            { id: 'hm.0.USED', fits: 2, usedBy: ['alias.0.Door'] },
            { id: 'zb.0.lamp', fits: 0, usedBy: [] },
        ]);
    });

    it('tells what else uses the old device', () => {
        const objects = {
            'enum.rooms.bath': { type: 'enum', common: { members: ['hm.0.A.1', 'alias.0.X'] } },
            'enum.rooms.hall': { type: 'enum', common: { members: ['hm.0.A2'] } },
            'enum.rooms.empty': { type: 'enum', common: {} },
            'devices.0.fallback.Out': { type: 'channel', native: { sources: [{ id: 'x.0.a' }, { id: 'hm.0.A.1.T' }] } },
            'devices.0.fallback.In': { type: 'channel', native: { sources: [{ id: 'x.0.a' }] } },
        };
        expect(getOtherUses(objects, 'hm.0.A', 'devices.0')).to.deep.equal([
            'devices.0.fallback.Out',
            'enum.rooms.bath',
        ]);
    });

    describe('changing the aliases', () => {
        const row = (oldId, newId, ...ids) => ({ oldId, newId, uses: ids.map(id => ({ id })) });
        const connect = objects => ({
            objects,
            getObject: async id => objects[id],
            extendObject: async (id, obj) => {
                if (objects[id].locked) {
                    throw new Error('permissionError');
                }
                // like the server: what is not named stays
                objects[id].common.alias = { ...objects[id].common.alias, ...obj.common.alias };
            },
        });

        it('exchanges only the sources, and takes it back', async () => {
            const objects = {
                'alias.0.A.SET': alias('boolean', 'switch', { read: 'a.0.x.r', write: 'a.0.x.w' }),
                'alias.0.A.POWER': alias('number', 'value.power', 'a.0.x.p'),
                'alias.0.A.STAYS': alias('number', 'value', 'a.0.x.q'),
            };
            objects['alias.0.A.POWER'].common.alias.read = 'val / 1000';
            const before = structuredClone(objects);
            const socket = connect(objects);
            // two old datapoints become one: the way back is not only the other way round
            const { changed, failed } = await replaceSources(socket, [
                row('a.0.x.r', 'b.0.y.s', 'alias.0.A.SET'),
                row('a.0.x.w', 'b.0.y.s', 'alias.0.A.SET'),
                row('a.0.x.p', 'b.0.y.p', 'alias.0.A.POWER'),
                row('a.0.x.q', '', 'alias.0.A.STAYS'),
            ]);
            expect(failed).to.deep.equal([]);
            expect(objects['alias.0.A.SET'].common.alias.id).to.deep.equal({ read: 'b.0.y.s', write: 'b.0.y.s' });
            expect(objects['alias.0.A.POWER'].common.alias).to.deep.equal({ id: 'b.0.y.p', read: 'val / 1000' });
            expect(objects['alias.0.A.STAYS']).to.deep.equal(before['alias.0.A.STAYS']);
            expect(await restoreSources(socket, changed)).to.deep.equal([]);
            expect(objects).to.deep.equal(before);
        });

        it('keeps one half of the source if only the other one is exchanged', async () => {
            const objects = { 'alias.0.A.SET': alias('boolean', 'switch', { read: 'a.0.x.r', write: 'c.0.z' }) };
            await replaceSources(connect(objects), [row('a.0.x.r', 'b.0.y.s', 'alias.0.A.SET')]);
            expect(objects['alias.0.A.SET'].common.alias.id).to.deep.equal({ read: 'b.0.y.s', write: 'c.0.z' });
        });

        it('reports what it could not change, and does not overwrite later changes', async () => {
            const objects = {
                'alias.0.A.ONE': alias('number', 'value', 'a.0.x.p'),
                'alias.0.A.TWO': { ...alias('number', 'value', 'a.0.x.p'), locked: true },
                'alias.0.A.THREE': alias('number', 'value', 'somebody.0.was.faster'),
            };
            const ids = [...Object.keys(objects), 'alias.0.A.GONE'];
            const error = console.error;
            console.error = () => {};
            const { changed, failed } = await replaceSources(connect(objects), [row('a.0.x.p', 'b.0.y.p', ...ids)]);
            console.error = error;
            expect(changed.map(item => item.id)).to.deep.equal(['alias.0.A.ONE']);
            expect(failed).to.deep.equal(['alias.0.A.TWO', 'alias.0.A.THREE', 'alias.0.A.GONE']);
            objects['alias.0.A.ONE'].common.alias.id = 'c.0.new';
            expect(await restoreSources(connect(objects), changed)).to.deep.equal(['alias.0.A.ONE']);
            expect(objects['alias.0.A.ONE'].common.alias.id).to.equal('c.0.new');
        });
    });
});
