const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/**
 * `WidgetsManagement.ts` is transpiled and loaded with a stub for the base class only: these tests
 * are about what the real type-detector makes of an alias channel.
 */
function load() {
    const file = join(__dirname, '..', 'src', 'lib', 'WidgetsManagement.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
        fileName: file,
    });
    const stubs = {
        '../widget-utils': {
            WidgetsManagement: class {
                constructor(adapter) {
                    this.adapter = adapter;
                }
                async sendCommandToGui() {}
                destroy() {}
            },
        },
    };
    const mod = new Module(file);
    mod.filename = file;
    mod.require = id => stubs[id] || require(id);
    mod._compile(outputText, file);
    return mod.exports.default;
}

const DevicesWidgetsManagement = load();

const CHANNEL = 'alias.0.zigbee2mqtt.bwm.Bad';
const MOTION = `${CHANNEL}.occupancy`;
const ROOM = 'enum.rooms.bad';
const FUNCTION = 'enum.functions.bewegungsmelder';

const state = (id, role, type, unit) => ({
    _id: id,
    type: 'state',
    common: { name: id.split('.').pop(), role, type, read: true, write: false, ...(unit ? { unit } : {}) },
});
const withMembers = (id, members) => ({ _id: id, type: 'enum', common: { name: id.split('.').pop(), members } });

/** A motion sensor as in #755: its alias channel is not in any enum, its motion state is, twice */
function objects() {
    return {
        'alias.0.zigbee2mqtt': { _id: 'alias.0.zigbee2mqtt', type: 'folder', common: { name: 'zigbee2mqtt' } },
        'alias.0.zigbee2mqtt.bwm': { _id: 'alias.0.zigbee2mqtt.bwm', type: 'folder', common: { name: 'bwm' } },
        [CHANNEL]: {
            _id: CHANNEL,
            type: 'channel',
            common: { name: 'Bad', custom: { 'devices.0': { enabled: true } } },
        },
        [MOTION]: state(MOTION, 'sensor.motion', 'boolean'),
        [`${CHANNEL}.battery`]: state(`${CHANNEL}.battery`, 'value.battery', 'number', '%'),
        [ROOM]: withMembers(ROOM, [MOTION]),
        [FUNCTION]: withMembers(FUNCTION, [MOTION]),
    };
}

async function start(objs) {
    const wm = new DevicesWidgetsManagement({
        namespace: 'devices.0',
        language: 'en',
        log: { debug() {}, info() {}, warn() {}, error() {} },
        getObjectListAsync: async () => ({ rows: Object.values(objs).map(doc => ({ doc })) }),
        subscribeForeignObjectsAsync: async () => {},
    });
    await wm.getDetectedDevices();
    return wm;
}

describe('WidgetsManagement: a device detected from its channel and from one of its states (#755)', () => {
    let wm;
    afterEach(() => wm?.destroy());

    it('hands the Device Manager the device once', async () => {
        wm = await start(objects());
        const devices = await wm.getDetectedDevices();
        expect(devices.map(d => d.device.storeId)).to.deep.equal([CHANNEL]);
        // The detection from the channel: the battery fills its slot of the pattern
        expect(devices[0].device.states.find(s => s.id === `${CHANNEL}.battery`).name).to.equal('BATTERY');
    });

    it('hands the widget GUI the device once', async () => {
        wm = await start(objects());
        expect(wm.enabledDevices.map(d => d.storeId)).to.deep.equal([CHANNEL]);
    });

    it('does not pile up copies when the state leaves its room and comes back', async () => {
        const objs = objects();
        wm = await start(objs);
        for (let i = 0; i < 3; i++) {
            wm.objectChange(ROOM, withMembers(ROOM, []));
            wm.objectChange(FUNCTION, withMembers(FUNCTION, []));
            expect(
                wm.allDevices.map(d => d.storeId),
                'out of every enum',
            ).to.deep.equal([CHANNEL]);
            wm.objectChange(ROOM, objs[ROOM]);
            wm.objectChange(FUNCTION, objs[FUNCTION]);
        }
        // A change to the state detects the device again from both IDs
        wm.objectChange(MOTION, { ...objs[MOTION], common: { ...objs[MOTION].common, name: 'Motion' } });

        expect(wm.allDevices).to.have.lengthOf(2);
        expect((await wm.getDetectedDevices()).map(d => d.device.storeId)).to.deep.equal([CHANNEL]);
    });
});
