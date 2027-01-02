const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Only type imports, so the files can be loaded like in listFilter.test.js */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const {
    getCheck,
    getDevicesBelow,
    getGroupsAfter,
    getMemberChanges,
    getRange,
    getShownDevices,
    setShownInGui,
    toggleDevices,
} = load('listSelection');
const { changeGroups, undoMove } = load('listGroups');

const LIVING = 'enum.rooms.living';
const KITCHEN = 'enum.rooms.kitchen';
const BATH = 'enum.rooms.bath';

const item = (id, parent, visible = true, groupId = undefined) => ({ id, parent, visible, groupId });
const listItems = [
    item('alias.0.House', null),
    item('alias.0.House.Ground', 'alias.0.House'),
    item('alias.0.House.Ground.Lamp', 'alias.0.House.Ground'),
    item('alias.0.House.Ground.Info', 'alias.0.House.Ground', false),
    item('alias.0.House.Door', 'alias.0.House'),
    item('alias.0.Empty', null),
];
const devices = new Set(['alias.0.House.Ground.Lamp', 'alias.0.House.Ground.Info', 'alias.0.House.Door']);

/** A socket that holds the objects and fails for the given ID */
function createSocket(objects, refuse) {
    return {
        objects,
        writes: 0,
        getObject: id => Promise.resolve(objects[id] ? structuredClone(objects[id]) : null),
        setObject(id, obj) {
            if (id === refuse) {
                return Promise.reject(new Error('permissionError'));
            }
            this.writes++;
            objects[id] = structuredClone(obj);
            return Promise.resolve();
        },
    };
}
const room = members => ({ type: 'enum', common: { name: 'Room', members } });
const lamp = custom => ({ type: 'channel', common: { name: 'Lamp', ...(custom && { custom }) }, native: {} });

describe('selection of several devices', () => {
    it('knows the shown devices below every folder', () => {
        const below = getDevicesBelow(listItems, devices);
        expect([...below.get('alias.0.House')]).to.deep.equal(['alias.0.House.Ground.Lamp', 'alias.0.House.Door']);
        expect([...below.get('alias.0.House.Ground')]).to.deep.equal(['alias.0.House.Ground.Lamp']);
        expect(below.has('alias.0.Empty')).to.equal(false);
        expect(getShownDevices(listItems, devices)).to.deep.equal(['alias.0.House.Ground.Lamp', 'alias.0.House.Door']);
    });

    it('counts a device in two rooms once', () => {
        const items = [
            item(LIVING, null),
            item(KITCHEN, null),
            item('alias.0.Lamp', LIVING, true, LIVING),
            item('alias.0.Lamp', KITCHEN, true, KITCHEN),
        ];
        expect(getShownDevices(items, new Set(['alias.0.Lamp']))).to.deep.equal(['alias.0.Lamp']);
        const below = getDevicesBelow(items, new Set(['alias.0.Lamp']));
        expect([...below.get(LIVING)]).to.deep.equal(['alias.0.Lamp']);
        expect([...below.get(KITCHEN)]).to.deep.equal(['alias.0.Lamp']);
    });

    it('tells all, some and none', () => {
        expect(getCheck(['a', 'b'], new Set(['a', 'b', 'c']))).to.equal('all');
        expect(getCheck(['a', 'b'], new Set(['a']))).to.equal('some');
        expect(getCheck(['a', 'b'], new Set(['c']))).to.equal('none');
        expect(getCheck([], new Set(['c']))).to.equal('none');
    });

    it('chooses all of a folder first and then none, and leaves the others alone', () => {
        const all = toggleDevices(['x', 'a'], ['a', 'b']);
        expect(all).to.have.members(['x', 'a', 'b']);
        expect(all).to.have.length(3);
        expect(toggleDevices(all, ['a', 'b'])).to.deep.equal(['x']);
    });

    it('finds a range in both directions', () => {
        const rows = ['a', 'b', 'c', 'd'];
        expect(getRange(rows, 'b', 'd')).to.deep.equal(['b', 'c', 'd']);
        expect(getRange(rows, 'c', 'a')).to.deep.equal(['a', 'b', 'c']);
        expect(getRange(rows, null, 'c')).to.deep.equal(['c']);
        expect(getRange(rows, 'gone', 'c')).to.deep.equal(['c']);
    });

    describe('rooms and functions', () => {
        const chosen = [
            { id: 'alias.0.A', name: 'A', mainStateId: 'alias.0.A.SET', groups: [LIVING] },
            { id: 'alias.0.B', name: 'B', groups: [LIVING, BATH] },
        ];

        it('changes only what is wanted and not there yet, new rooms first', () => {
            expect(getMemberChanges(chosen, { [LIVING]: false, [BATH]: true, [KITCHEN]: true })).to.deep.equal([
                { id: BATH, added: ['alias.0.A'], removed: [] },
                { id: KITCHEN, added: ['alias.0.A', 'alias.0.B'], removed: [] },
                { id: LIVING, added: [], removed: ['alias.0.A', 'alias.0.A.SET', 'alias.0.B'] },
            ]);
            expect(getMemberChanges(chosen, { [LIVING]: true, [KITCHEN]: false })).to.deep.equal([]);
        });

        it('knows the rooms after the change', () => {
            expect(getGroupsAfter(chosen[1], { [LIVING]: false, [KITCHEN]: true })).to.deep.equal([BATH, KITCHEN]);
            expect(getGroupsAfter(chosen[0], { [LIVING]: false })).to.deep.equal([]);
            expect(getGroupsAfter(chosen[0], {})).to.deep.equal([LIVING]);
        });

        it('writes every room once and can be taken back', async () => {
            const objects = {
                [LIVING]: room(['alias.0.A.SET', 'alias.0.B', 'alias.0.Other']),
                [BATH]: room(['alias.0.B']),
                [KITCHEN]: room(undefined),
            };
            const before = structuredClone(objects);
            const socket = createSocket(objects);
            const wanted = getMemberChanges(chosen, { [LIVING]: false, [BATH]: true, [KITCHEN]: true });
            const changes = await changeGroups(socket, wanted);
            expect(socket.writes).to.equal(3);
            expect(objects[LIVING].common.members).to.deep.equal(['alias.0.Other']);
            expect(objects[BATH].common.members).to.deep.equal(['alias.0.A', 'alias.0.B']);
            expect(objects[KITCHEN].common.members).to.deep.equal(['alias.0.A', 'alias.0.B']);

            expect(await undoMove(socket, changes)).to.deep.equal([]);
            expect(objects[LIVING]).to.deep.equal(before[LIVING]);
            expect(objects[BATH]).to.deep.equal(before[BATH]);
            expect(objects[KITCHEN].common.members).to.deep.equal([]);
        });

        it('changes nothing if one room cannot be written', async () => {
            const objects = { [LIVING]: room(['alias.0.A', 'alias.0.B']), [KITCHEN]: room([]) };
            const before = structuredClone(objects);
            const wanted = getMemberChanges(chosen, { [LIVING]: false, [KITCHEN]: true });
            let error;
            try {
                await changeGroups(createSocket(objects, LIVING), wanted);
            } catch (e) {
                error = e;
            }
            expect(error?.message).to.equal('permissionError');
            expect(objects).to.deep.equal(before);
        });
    });

    describe('shown in the GUI', () => {
        const KEY = 'devices.0';
        const objects = () => ({
            on: lamp({ [KEY]: { enabled: true, size: '2x1' }, 'history.0': { enabled: true } }),
            off: lamp({ [KEY]: { enabled: false } }),
            never: lamp(),
            bad: lamp(),
        });

        it('changes only the others, keeps all other settings and can be taken back', async () => {
            const db = objects();
            const socket = createSocket(db);
            const ids = ['on', 'off', 'never'];
            const { changes, failed } = await setShownInGui(
                socket,
                KEY,
                ids.map(id => ({ id, enabled: true })),
            );
            expect(failed).to.deep.equal([]);
            expect(socket.writes).to.equal(2);
            expect(changes).to.deep.equal([
                { id: 'off', enabled: false },
                { id: 'never', enabled: undefined },
            ]);
            expect(ids.map(id => db[id].common.custom[KEY].enabled)).to.deep.equal([true, true, true]);

            await setShownInGui(socket, KEY, changes);
            expect(db.off).to.deep.equal(objects().off);
            expect(db.never.common.custom).to.deep.equal({ [KEY]: {} });

            await setShownInGui(socket, KEY, [{ id: 'on', enabled: false }]);
            expect(db.on.common.custom).to.deep.equal({
                [KEY]: { enabled: false, size: '2x1' },
                'history.0': { enabled: true },
            });
        });

        it('stores the decision to hide a device that nobody has touched', async () => {
            const db = objects();
            const { changes } = await setShownInGui(createSocket(db), KEY, [{ id: 'never', enabled: false }]);
            expect(db.never.common.custom).to.deep.equal({ [KEY]: { enabled: false } });
            expect(changes).to.deep.equal([{ id: 'never', enabled: undefined }]);
        });

        it('goes on after a device that cannot be changed', async () => {
            const db = objects();
            const { changes, failed } = await setShownInGui(createSocket(db, 'bad'), KEY, [
                { id: 'bad', enabled: true },
                { id: 'gone', enabled: true },
                { id: 'off', enabled: true },
            ]);
            expect(failed).to.deep.equal(['bad', 'gone']);
            expect(changes).to.deep.equal([{ id: 'off', enabled: false }]);
        });
    });
});
