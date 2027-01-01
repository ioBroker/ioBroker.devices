const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** The helper has only type imports, so it is transpiled and loaded like in listFilter.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', 'diagnosis.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { countBatteries, diagnose, findBatteryPassport, getStatesToRead, getUnknownSources } = load();

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

const state = (type, role, alias, unit) => ({ type: 'state', common: { type, role, unit, ...(alias && { alias }) } });
const device = (channelId, states) => ({
    channelId,
    states: Object.entries(states).map(([name, id]) => ({ name, id })),
});

/** @param {object} input what differs from an empty system */
const run = input =>
    diagnose({ objects: {}, devices: [], states: {}, missingSources: [], now: NOW, silentAfter: 3 * DAY, ...input });

describe('Diagnosis of the devices', () => {
    describe('sources of aliases', () => {
        const objects = {
            'alias.0.Lamp.SET': state('boolean', 'switch', { id: 'hue.0.1.on' }),
            'alias.0.Lamp.ACTUAL': state('boolean', 'switch', { id: { read: 'hue.0.1.on', write: 'hue.0.1.set' } }),
            'alias.0.Blind.SET': state('number', 'level.blind', { id: '' }),
            'alias.0.Plain.VALUE': state('number', 'value'),
            'alias.0.Old.VALUE': state('number', 'value', { id: 'gone.0.a' }),
            'hue.0.1.on': state('boolean', 'switch'),
        };
        const devices = [
            device('alias.0.Lamp', { SET: 'alias.0.Lamp.SET', ACTUAL: 'alias.0.Lamp.ACTUAL' }),
            device('alias.0.Blind', { SET: 'alias.0.Blind.SET' }),
        ];

        it('asks the server for every source that is not known', () => {
            expect(getUnknownSources(objects)).to.have.members(['hue.0.1.set', 'gone.0.a']);
        });

        it('reports missing sources and states without a source', () => {
            const found = run({ objects, devices, missingSources: ['hue.0.1.set', 'gone.0.a'] });
            expect(found.map(f => [f.key, f.states])).to.deep.equal([
                ['source:alias.0.Blind', [{ id: 'alias.0.Blind.SET', missing: [] }]],
                ['source:alias.0.Lamp', [{ id: 'alias.0.Lamp.ACTUAL', missing: ['hue.0.1.set'] }]],
                // not detected as a device, but still broken
                ['source:alias.0.Old', [{ id: 'alias.0.Old.VALUE', missing: ['gone.0.a'] }]],
            ]);
        });

        it('trusts the server, not the list of known objects', () => {
            const found = run({ objects, devices: [devices[0]], missingSources: [] });
            expect(found.map(f => f.deviceId)).to.deep.equal(['alias.0.Blind']);
        });
    });

    describe('batteries', () => {
        const objects = {
            'alias.0.A.LOWBAT': state('boolean', 'indicator.lowbat', { id: 'hm.0.X.0.LOWBAT' }),
            'alias.0.A.BATTERY': state('number', 'value.battery', { id: 'hm.0.X.0.LEVEL' }, '%'),
            'alias.0.B.LOWBAT': state('boolean', 'indicator.lowbat', { id: 'hm.0.X.0.LOWBAT' }),
            'hm.0.X.0.LOWBAT': state('boolean', 'indicator.lowbat'),
            'hm.0.X.0.LEVEL': state('number', 'value.battery', undefined, '%'),
            'hm.0.V.BATTERY': state('number', 'value.battery', undefined, 'V'),
            'zb.0.Z.BATTERY': state('number', 'value.battery'),
        };
        const devices = [
            // the native device comes first in the list, the alias is still the one that is reported
            device('hm.0.X', { LOWBAT: 'hm.0.X.0.LOWBAT', BATTERY: 'hm.0.X.0.LEVEL' }),
            device('alias.0.A', { LOWBAT: 'alias.0.A.LOWBAT', BATTERY: 'alias.0.A.BATTERY' }),
            device('alias.0.B', { LOWBAT: 'alias.0.B.LOWBAT' }),
            device('hm.0.V', { BATTERY: 'hm.0.V.BATTERY' }),
            device('zb.0.Z', { BATTERY: 'zb.0.Z.BATTERY' }),
        ];
        const val = v => ({ val: v, ts: NOW, lc: NOW });

        it('reports a physical device once, with its other aliases', () => {
            const states = {
                'alias.0.A.LOWBAT': val(true),
                'alias.0.A.BATTERY': val(12),
                'alias.0.B.LOWBAT': val(true),
                'hm.0.X.0.LOWBAT': val(true),
                'hm.0.X.0.LEVEL': val(12),
            };
            const found = run({ objects, devices, states });
            expect(found).to.have.length(1);
            expect(found[0]).to.deep.include({ key: 'battery:alias.0.A', level: 12, also: ['alias.0.B'] });
            expect(found[0].sourceIds).to.deep.equal(['hm.0.X.0.LOWBAT', 'hm.0.X.0.LEVEL']);
        });

        it('does not take a voltage for a level', () => {
            const states = { 'hm.0.V.BATTERY': val(2.9), 'zb.0.Z.BATTERY': val(29) };
            expect(run({ objects, devices, states }).map(f => f.deviceId)).to.deep.equal(['zb.0.Z']);
        });

        it('ignores full batteries and devices without a value', () => {
            const states = { 'alias.0.A.LOWBAT': val(false), 'zb.0.Z.BATTERY': val(30), 'alias.0.B.LOWBAT': null };
            expect(run({ objects, devices, states })).to.deep.equal([]);
        });

        it('finds the passport by the physical device and counts what is needed', () => {
            const passport = (id, link, batteryType, batteryCount, status = 'ok') => ({
                id,
                status,
                links: [{ id: link }],
                manual: { batteryType, batteryCount },
                log: [],
            });
            const finding = (deviceId, sourceId) => ({ check: 'battery', deviceId, also: [], sourceIds: [sourceId] });
            const passports = [
                passport('old', 'hm.0.X', 'CR123', 1, 'replaced'),
                passport('1', 'hm.0.X', 'AA', 2),
                // the ID begins like the one of the device
                passport('2', 'hm.0.X2', 'AAA', 3),
                passport('3', 'zb.0.Z', 'CR2032'),
                passport('4', 'alias.0.C', ' AA ', 1),
            ];
            expect(findBatteryPassport(finding('alias.0.A', 'hm.0.X.0.LOWBAT'), passports).id).to.equal('1');
            expect(findBatteryPassport(finding('alias.0.D', 'hm.0.Y.0.LOWBAT'), passports)).to.equal(undefined);
            const findings = [
                finding('alias.0.A', 'hm.0.X.0.LOWBAT'),
                finding('alias.0.A2', 'hm.0.X.0.LEVEL'),
                finding('zb.0.Z', 'zb.0.Z.BATTERY'),
                finding('alias.0.C', 'mqtt.0.c'),
                { ...finding('hm.0.X2', 'hm.0.X2.UNREACH'), check: 'unreach' },
            ];
            expect(countBatteries(findings, passports)).to.deep.equal([
                { type: 'AA', count: 3 },
                { type: 'CR2032', count: 1 },
            ]);
        });
    });

    describe('devices without connection and silent sensors', () => {
        const objects = {
            'alias.0.T.ACTUAL': state('number', 'value.temperature', { id: 'zb.0.t.temp' }),
            'alias.0.T.UNREACH': state('boolean', 'indicator.unreach', { id: 'zb.0.t.unreach' }),
            'alias.0.H.ACTUAL': state('number', 'value.humidity', { id: 'zb.0.h.hum' }),
            'alias.0.W.ACTUAL': state('boolean', 'sensor.window', { id: 'zb.0.w.open' }),
            'alias.0.S.SET': state('number', 'level.temperature', { id: 'zb.0.s.set' }),
            'zb.0.t.temp': state('number', 'value.temperature'),
            'zb.0.h.hum': state('number', 'value.humidity'),
            'shelly.0.r.on': state('boolean', 'switch'),
            'shelly.0.r.online': state('boolean', 'indicator.reachable'),
        };
        const devices = [
            device('alias.0.T', { ACTUAL: 'alias.0.T.ACTUAL', UNREACH: 'alias.0.T.UNREACH' }),
            device('alias.0.H', { ACTUAL: 'alias.0.H.ACTUAL' }),
            device('alias.0.W', { ACTUAL: 'alias.0.W.ACTUAL' }),
            device('alias.0.S', { SET: 'alias.0.S.SET' }),
            device('shelly.0.r', { SET: 'shelly.0.r.on', CONNECTED: 'shelly.0.r.online' }),
        ];
        const at = (v, days) => ({ val: v, ts: NOW - days * DAY, lc: NOW - days * DAY });

        it('reads only what it needs', () => {
            expect(getStatesToRead(devices, objects)).to.have.members([
                'alias.0.T.ACTUAL',
                'alias.0.T.UNREACH',
                'alias.0.H.ACTUAL',
                'shelly.0.r.online',
            ]);
        });

        it('reports lost devices with the time, and not a second time as silent', () => {
            const states = {
                'alias.0.T.ACTUAL': at(20, 9),
                'alias.0.T.UNREACH': at(true, 9),
                'alias.0.H.ACTUAL': at(50, 0),
                'shelly.0.r.online': at(false, 1),
            };
            expect(run({ objects, devices, states }).map(f => [f.key, f.since])).to.deep.equal([
                ['unreach:alias.0.T', NOW - 9 * DAY],
                ['unreach:shelly.0.r', NOW - DAY],
            ]);
        });

        it('reports sensors that are silent or never had a value, but no contacts and settings', () => {
            const states = {
                'alias.0.T.ACTUAL': at(20, 4),
                'alias.0.T.UNREACH': at(false, 40),
                'alias.0.W.ACTUAL': at(false, 200),
                'alias.0.S.SET': at(21, 200),
                'shelly.0.r.online': at(true, 200),
            };
            expect(run({ objects, devices, states }).map(f => [f.key, f.since])).to.deep.equal([
                ['silent:alias.0.H', null],
                ['silent:alias.0.T', NOW - 4 * DAY],
            ]);
            const later = run({ objects, devices, states, silentAfter: 7 * DAY });
            expect(later.map(f => f.key)).to.deep.equal(['silent:alias.0.H']);
        });

        it('counts every value of a device as a sign of life', () => {
            const states = { 'alias.0.T.ACTUAL': at(20, 9), 'alias.0.T.UNREACH': at(false, 1) };
            const found = run({ objects, devices: [devices[0]], states });
            expect(found).to.deep.equal([]);
        });

        it('does not call an alias silent whose source is gone', () => {
            const found = run({ objects, devices: [devices[1]], missingSources: ['zb.0.h.hum'] });
            expect(found.map(f => f.key)).to.deep.equal(['source:alias.0.H']);
        });
    });
});
