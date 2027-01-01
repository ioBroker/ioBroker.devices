const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `roomScene.ts` has no imports, so it is transpiled and loaded like `acl.ts` in acl.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', 'roomScene.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { buildScene, canBeInScene, getSceneEntries, getSceneId, getShownEntries, isInSceneByDefault } = load();

/** The entries of a device as `NAME=value`; a value is `val` or `[val, lc]` */
function entries(type, device, units = {}) {
    const states = Object.keys(device).map(name => ({ id: `a.${name}`, name, unit: units[name] }));
    const values = Object.fromEntries(
        Object.entries(device).map(([name, val]) => [
            `a.${name}`,
            Array.isArray(val) ? { val: val[0], lc: val[1] } : val === undefined ? null : { val },
        ]),
    );
    return getSceneEntries(type, states, values).map(({ id, value }) => `${id.substring(2)}=${value}`);
}

describe('roomScene: what of a device belongs into a scene', () => {
    it('takes only the switch of a lamp that is off', () => {
        assert.deepEqual(entries('dimmer', { SET: 40, ON_SET: false }), ['ON_SET=false']);
        assert.deepEqual(entries('dimmer', { SET: 0 }), ['SET=0']);
        assert.deepEqual(entries('rgbSingle', { RGB: '#ff0000', DIMMER: 50, ON: false }), ['ON=false']);
        assert.deepEqual(entries('light', { SET: false }), ['SET=false']);
    });

    it('takes the brightness of a lamp that is on', () => {
        assert.deepEqual(entries('dimmer', { SET: 40, ON_SET: true }), ['ON_SET=true', 'SET=40']);
        assert.deepEqual(entries('dimmer', { SET: 40 }), ['SET=40']);
    });

    it('takes the color or the color temperature, whichever was changed last', () => {
        const lamp = { RGB: ['#ff0000', 20], TEMPERATURE: [2700, 10], DIMMER: 50, ON: true };
        assert.deepEqual(entries('rgbSingle', lamp), ['ON=true', 'DIMMER=50', 'RGB=#ff0000']);
        assert.deepEqual(entries('rgbSingle', { ...lamp, TEMPERATURE: [2700, 30] }), [
            'ON=true',
            'DIMMER=50',
            'TEMPERATURE=2700',
        ]);
        assert.deepEqual(entries('ct', { TEMPERATURE: 2700, DIMMER: 50 }), ['DIMMER=50', 'TEMPERATURE=2700']);
        assert.deepEqual(entries('rgb', { RED: 1, GREEN: 2, BLUE: 3 }), ['RED=1', 'GREEN=2', 'BLUE=3']);
    });

    it('takes what the device reports, not the last command', () => {
        assert.deepEqual(entries('light', { SET: false, ON_ACTUAL: true }), ['SET=true']);
        assert.deepEqual(entries('socket', { SET: true, ACTUAL: false }), ['SET=false']);
        assert.deepEqual(entries('blind', { SET: 100, ACTUAL: 30, TILT_SET: 5, TILT_ACTUAL: 10 }), [
            'SET=30',
            'TILT_SET=10',
        ]);
        assert.deepEqual(entries('volume', { SET: undefined, ACTUAL: 12 }), ['SET=12']);
    });

    it('never takes the measured temperature for the setpoint', () => {
        assert.deepEqual(entries('thermostat', { SET: 21, ACTUAL: 18.4, BOOST: true, MODE: 1 }), ['MODE=1', 'SET=21']);
        assert.deepEqual(entries('airCondition', { SET: undefined, ACTUAL: 25, MODE: 2 }), ['MODE=2']);
    });

    it('does not take a position for the command of a gate', () => {
        assert.deepEqual(entries('gate', { SET: true, ACTUAL: 100 }), ['SET=true']);
    });

    it('takes only the power of a device that is off', () => {
        assert.deepEqual(entries('airCondition', { POWER: false, SET: 21, MODE: 2 }), ['POWER=false']);
        assert.deepEqual(entries('tv', { POWER: true, VOLUME: 10, VOLUME_ACTUAL: 12, MUTE: false }), [
            'POWER=true',
            'MUTE=false',
            'VOLUME=12',
        ]);
    });

    it('takes nothing of a device without values, of a button and of a sensor', () => {
        assert.deepEqual(entries('light', { SET: undefined }), []);
        assert.deepEqual(entries('button', { SET: true }), []);
        assert.equal(canBeInScene('button'), false);
        assert.equal(canBeInScene('temperature'), false);
    });

    it('selects no locks and nothing of unknown use by default', () => {
        assert.equal(canBeInScene('lock'), true);
        assert.equal(isInSceneByDefault('lock'), false);
        assert.equal(isInSceneByDefault('gate'), false);
        assert.equal(canBeInScene('socket'), true);
        assert.equal(isInSceneByDefault('socket'), false);
        assert.equal(isInSceneByDefault('percentage'), false);
        assert.equal(isInSceneByDefault('light'), true);
        assert.equal(isInSceneByDefault('dimmer'), true);
    });

    it('shows the values that say something', () => {
        const shown = getShownEntries([
            { id: 'a', name: 'POWER', value: 1 },
            { id: 'b', name: 'MODE', value: 3 },
            { id: 'c', name: 'SET', value: 21, unit: '°C' },
            { id: 'd', name: 'ON', value: false },
            { id: 'e', name: 'MUTE', value: false },
        ]);
        assert.deepEqual(
            shown.map(({ id }) => id),
            ['c', 'd'],
        );
        assert.deepEqual(getShownEntries([{ id: 'a', name: 'SET', value: 1 }]), [{ id: 'a', name: 'SET', value: 1 }]);
        assert.deepEqual(getShownEntries([]), []);
    });
});

describe('roomScene: the object of the scene', () => {
    it('makes an ID in the folder of the room', () => {
        assert.equal(getSceneId('Wohnzimmer', 'Film ab'), 'scene.0.Wohnzimmer.Film_ab');
        assert.equal(getSceneId('', 'Gute Nacht'), 'scene.0.Gute_Nacht');
        assert.equal(getSceneId('1. OG', 'Küche "hell" *?'), 'scene.0.1_OG.Küche_hell');
        assert.equal(getSceneId('Küche', ' . '), '');
    });

    it('sets every state only once', () => {
        const scene = buildScene('scene.0.Bad.Abend', 'Abend', [
            { id: 'a', value: true },
            { id: 'b', value: 30, unit: '%' },
            { id: 'a', value: true },
        ]);
        assert.equal(scene._id, 'scene.0.Bad.Abend');
        assert.equal(scene.type, 'state');
        assert.equal(scene.common.name, 'Abend');
        assert.equal(scene.common.role, 'scene.state');
        assert.equal(scene.common.engine, 'system.adapter.scenes.0');
        assert.deepEqual(
            scene.native.members.map(m => [m.id, m.setIfTrue, m.setIfFalse, m.setIfTrueTolerance]),
            [
                ['a', true, null, undefined],
                ['b', 30, null, 2],
            ],
        );
    });

    it('keeps the triggers and the settings of the members of an existing scene', () => {
        const existing = {
            _id: 'scene.0.Bad.Abend',
            acl: { owner: 'system.user.lena' },
            common: { name: { en: 'Evening', de: 'Abend' }, engine: 'system.adapter.scenes.1', enabled: false },
            native: {
                onTrue: { trigger: { id: 'x' }, cron: '0 20 * * *' },
                onFalse: { enabled: true },
                members: [
                    { id: 'a', setIfTrue: false, setIfFalse: true, delay: 500 },
                    { id: 'gone', setIfTrue: 1 },
                ],
            },
        };
        const before = JSON.stringify(existing);
        const scene = buildScene('scene.0.Bad.Abend', 'Abend', [{ id: 'a', value: true }], existing);
        assert.deepEqual(scene.acl, existing.acl);
        assert.deepEqual(scene.common.name, { en: 'Evening', de: 'Abend' });
        assert.equal(scene.common.engine, 'system.adapter.scenes.1');
        assert.equal(scene.common.enabled, true);
        assert.deepEqual(scene.native.onTrue, existing.native.onTrue);
        assert.deepEqual(scene.native.onFalse, { enabled: true });
        assert.equal(scene.native.members.length, 1);
        assert.equal(scene.native.members[0].setIfTrue, true);
        assert.equal(scene.native.members[0].setIfFalse, true);
        assert.equal(scene.native.members[0].delay, 500);
        assert.equal(JSON.stringify(existing), before);
    });
});
