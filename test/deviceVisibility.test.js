const { expect } = require('chai');
const loadSource = require('./loadSource');

const { getAliasSources, getNewDevices, isDeviceShown } = loadSource('../../../src/lib/deviceVisibility');

/** With a stub for the base class only: the devices are found by the real type-detector */
const DevicesWidgetsManagement = loadSource('../../../src/lib/WidgetsManagement', {
    'widget-utils': {
        WidgetsManagement: class {
            constructor(adapter) {
                this.adapter = adapter;
            }
            async sendCommandToGui() {}
            destroy() {}
        },
    },
}).default;

const KEY = 'devices.0';
const CONFIG = `${KEY}.config`;
const LIVING = 'enum.rooms.living_room';
const LIGHTS = 'enum.functions.light';

const obj = (_id, type, name, common, extra) => ({ _id, type, common: { name, ...common }, native: {}, ...extra });
const config = newDevices => obj(CONFIG, 'channel', 'config', {}, { native: { root: { newDevices } } });
const members = (id, ...list) => obj(id, 'enum', id.split('.').pop(), { members: list });
const instance = (id, type) => obj(`system.adapter.${id}`, 'instance', id.split('.')[0], { type });
/** A lamp of another adapter */
const lamp = (id, name) => [
    obj(id, 'device', name),
    obj(`${id}.state`, 'state', 'On', { role: 'switch.light', type: 'boolean', read: true, write: true }),
    obj(`${id}.unreach`, 'state', 'Unreachable', { role: 'indicator.unreach', type: 'boolean', read: true }),
];
const alias = (id, name, source) => [
    obj(id, 'channel', name),
    obj(`${id}.SET`, 'state', 'SET', {
        role: 'switch.light',
        type: 'boolean',
        read: true,
        write: true,
        alias: { id: source },
    }),
];

async function start(...objects) {
    const wm = new DevicesWidgetsManagement({
        namespace: KEY,
        language: 'en',
        log: { debug() {}, info() {}, warn() {}, error() {} },
        getObjectListAsync: async () => ({ rows: objects.flat(Infinity).map(doc => ({ doc })) }),
        subscribeForeignObjectsAsync: async () => {},
        setTimeout: () => 1,
        clearTimeout() {},
    });
    await wm.getDetectedDevices();
    return wm;
}
const shown = wm => wm.enabledDevices.map(({ storeId }) => storeId).sort();

describe('devices that the GUI shows', () => {
    const light = { id: 'hue.0.lamp', type: 'light', mainStateId: 'hue.0.lamp.state' };
    const none = new Set();

    it('follows the decision of the user before everything else', () => {
        for (const mode of ['show', 'hide']) {
            expect(isDeviceShown(light, { enabled: true }, mode, new Set([light.mainStateId]))).to.equal(true);
            expect(isDeviceShown(light, { enabled: false }, mode, none)).to.equal(false);
        }
    });

    it('shows a device without a decision only if new devices are shown', () => {
        for (const custom of [undefined, null, {}, { size: '2x1' }]) {
            expect(isDeviceShown(light, custom, 'show', none)).to.equal(true);
            expect(isDeviceShown(light, custom, 'hide', none)).to.equal(false);
        }
    });

    it('changes a device with the first click on its switch', () => {
        for (const mode of ['show', 'hide']) {
            // What the switch in the device list writes for a device nobody has touched
            const custom = {};
            const before = isDeviceShown(light, custom, mode, none);
            custom.enabled = !before;
            expect(isDeviceShown(light, custom, mode, none)).to.equal(!before);
            custom.enabled = !isDeviceShown(light, custom, mode, none);
            expect(isDeviceShown(light, custom, mode, none)).to.equal(before);
        }
    });

    it('shows a device with an alias once and leaves out what nobody operates', () => {
        expect(isDeviceShown(light, null, 'show', new Set([light.mainStateId]))).to.equal(false);
        expect(isDeviceShown({ id: 'hue.0.x', type: 'info' }, null, 'show', none)).to.equal(false);
        // The user has created this alias, so it is meant to be there
        expect(isDeviceShown({ id: 'alias.0.x', type: 'info' }, null, 'show', none)).to.equal(true);
    });

    it('hides new devices as long as nothing is decided', () => {
        for (const value of [undefined, null, {}, { native: {} }, { native: { root: {} } }, config('hide')]) {
            expect(getNewDevices(value)).to.equal('hide');
        }
        expect(getNewDevices(config('show'))).to.equal('show');
    });

    it('knows both sources of an alias', () => {
        const objects = {
            'alias.0.a': obj('alias.0.a', 'state', 'a', { alias: { id: 'hue.0.a' } }),
            'alias.0.b': obj('alias.0.b', 'state', 'b', { alias: { id: { read: 'hue.0.r', write: 'hue.0.w' } } }),
            'alias.0.c': obj('alias.0.c', 'state', 'c'),
            'hue.0.d': obj('hue.0.d', 'state', 'd', { alias: { id: 'hue.0.x' } }),
        };
        const sources = getAliasSources(objects, [...Object.keys(objects), 'alias.0.gone']);
        expect([...sources]).to.deep.equal(['hue.0.a', 'hue.0.r', 'hue.0.w']);
    });
});

describe('WidgetsManagement: devices nobody has decided about', () => {
    let wm;
    afterEach(() => wm?.destroy());

    const objects = () => [
        lamp('hue.0.sofa', 'Sofa'),
        lamp('hue.0.desk', 'Desk'),
        alias('alias.0.Desk', 'Desk', 'hue.0.desk.state'),
        members(LIVING, 'hue.0.sofa', 'hue.0.desk'),
    ];

    it('shows nothing in an installation from before', async () => {
        wm = await start(objects());
        expect(shown(wm)).to.deep.equal([]);
    });

    it('shows all in a new one, the device behind an alias only as this alias', async () => {
        wm = await start(config('show'), objects());
        expect(shown(wm)).to.deep.equal(['alias.0.Desk', 'hue.0.sofa']);
    });

    it('changes at once with the setting', async () => {
        wm = await start(config('hide'), objects());
        wm.objectChange(CONFIG, config('show'));
        expect(shown(wm)).to.deep.equal(['alias.0.Desk', 'hue.0.sofa']);
        expect(wm.invalidatedIds).to.deep.equal([CONFIG]);
        // Another setting of the GUI
        wm.invalidatedIds = [];
        wm.objectChange(CONFIG, { ...config('show'), native: { root: { newDevices: 'show', title: 'Home' } } });
        expect(wm.invalidatedIds).to.deep.equal([]);
        wm.objectChange(CONFIG, config('hide'));
        expect(shown(wm)).to.deep.equal([]);
    });

    it('shows a device as soon as it gets a room, and hides it if the user wants so', async () => {
        wm = await start(config('show'), objects(), lamp('hue.0.new', 'New'));
        expect(shown(wm)).to.not.include('hue.0.new');
        wm.objectChange(LIVING, members(LIVING, 'hue.0.sofa', 'hue.0.desk', 'hue.0.new'));
        expect(shown(wm)).to.include('hue.0.new');
        wm.objectChange('hue.0.new', obj('hue.0.new', 'device', 'New', { custom: { [KEY]: { enabled: false } } }));
        expect(shown(wm)).to.not.include('hue.0.new');
    });
});

describe('devices without a room', () => {
    let wm;
    afterEach(() => wm?.destroy());

    const find = async (...list) => {
        wm = await start(...list);
        return wm.getDevicesWithoutRoom();
    };
    const ids = ({ devices }) => devices.map(({ id }) => id).sort();

    it('finds those the widgets do not know, with what may tell the room', async () => {
        const result = await find(
            instance('hue.0', 'lighting'),
            lamp('hue.0.sofa', 'Wohnzimmer Sofa'),
            lamp('hue.0.desk', 'Desk'),
            members(LIVING, 'hue.0.desk'),
        );
        expect(result.devices).to.deep.equal([
            {
                id: 'hue.0.sofa',
                name: 'Wohnzimmer Sofa',
                type: 'light',
                texts: ['Wohnzimmer Sofa', 'sofa'],
                known: false,
            },
        ]);
        // The lamp in the living room would be shown
        expect(result.hidden).to.equal(1);
    });

    it('looks only at adapters that have devices, and not at their own objects', async () => {
        const result = await find(
            instance('hue.0', 'lighting'),
            instance('weather.0', 'weather'),
            lamp('hue.0.info.test', 'Test'),
            lamp('weather.0.sun', 'Sun'),
            lamp('0_userdata.0.lamp', 'Lamp'),
        );
        expect(ids(result)).to.deep.equal([]);
    });

    it('leaves out devices whose room is given above them or in them', async () => {
        const inside = lamp('hue.0.b', 'B');
        const result = await find(
            instance('hue.0', 'lighting'),
            obj('hue.0.group', 'folder', 'Group'),
            lamp('hue.0.group.a', 'A'),
            inside,
            lamp('hue.0.c', 'C'),
            members(LIVING, 'hue.0.group', inside[1]._id),
        );
        expect(ids(result)).to.deep.equal(['hue.0.c']);
    });

    it('lists an alias with the room of its source, and not the device behind it', async () => {
        const result = await find(
            instance('hue.0', 'lighting'),
            lamp('hue.0.desk', 'Desk'),
            lamp('hue.0.sofa', 'Sofa'),
            alias('alias.0.Desk', 'My desk', 'hue.0.desk.state'),
            alias('alias.0.Sofa', 'My sofa', 'hue.0.sofa.state'),
            members(LIVING, 'hue.0.desk'),
        );
        expect(result.devices.map(({ id, rooms, known }) => ({ id, rooms, known }))).to.deep.equal([
            { id: 'alias.0.Desk', rooms: [LIVING], known: true },
            { id: 'alias.0.Sofa', rooms: undefined, known: true },
        ]);
    });

    it('lists a device with a function once', async () => {
        const result = await find(
            instance('hue.0', 'lighting'),
            lamp('hue.0.sofa', 'Sofa'),
            members(LIGHTS, 'hue.0.sofa'),
        );
        expect(result.devices.map(({ id, known }) => ({ id, known }))).to.deep.equal([
            { id: 'hue.0.sofa', known: true },
        ]);
    });

    it('takes the whole device if there is only one in it, and every channel if there are more', async () => {
        const relay = (id, TYPE) => [
            obj(id, 'channel', id.split('.').pop(), {}, { native: { TYPE } }),
            obj(`${id}.STATE`, 'state', 'STATE', { role: 'switch', type: 'boolean', read: true, write: true }),
        ];
        const temperature = id => [
            obj(id, 'channel', id.split('.').pop()),
            obj(`${id}.VALUE`, 'state', 'VALUE', {
                role: 'value.temperature',
                type: 'number',
                read: true,
                write: false,
            }),
        ];
        const result = await find(
            instance('hm-rpc.0', 'iot-systems'),
            obj('hm-rpc.0.ONE', 'device', 'Kitchen plug'),
            relay('hm-rpc.0.ONE.1'),
            obj('hm-rpc.0.TWO', 'device', 'Actuator'),
            relay('hm-rpc.0.TWO.1'),
            relay('hm-rpc.0.TWO.2'),
            // The three channels of one output
            obj('hm-rpc.0.IP', 'device', 'Homematic IP'),
            [4, 5, 6].map(i => relay(`hm-rpc.0.IP.${i}`, 'SWITCH_VIRTUAL_RECEIVER')),
            obj('hm-rpc.0.SENSOR', 'device', 'Sensor'),
            [1, 2, 3].map(i => temperature(`hm-rpc.0.SENSOR.${i}`)),
        );
        expect(ids(result)).to.deep.equal([
            'hm-rpc.0.IP',
            'hm-rpc.0.ONE',
            'hm-rpc.0.SENSOR',
            'hm-rpc.0.TWO.1',
            'hm-rpc.0.TWO.2',
        ]);
        expect(result.devices.find(({ id }) => id === 'hm-rpc.0.TWO.1').texts).to.deep.equal([
            '1',
            'Actuator',
            'TWO 1',
        ]);
    });

    it('does not list a device in parts if something of it is in use', async () => {
        const plug = id => [
            obj(id, 'device', id.split('.').pop()),
            [0, 1].map(i => [
                obj(`${id}.Relay${i}`, 'channel', `Relay ${i}`),
                obj(`${id}.Relay${i}.Switch`, 'state', 'Switch', { role: 'switch', type: 'boolean', write: true }),
            ]),
        ];
        const result = await find(
            instance('shelly.0', 'iot-systems'),
            ['free', 'room', 'alias', 'function'].map(name => plug(`shelly.0.${name}`)),
            alias('alias.0.Plug', 'Plug', 'shelly.0.alias.Relay1.Switch'),
            members(LIVING, 'shelly.0.room.Relay0', 'alias.0.Plug', 'shelly.0.function.Relay0'),
            members(LIGHTS, 'shelly.0.function.Relay0'),
        );
        expect(result.devices.map(({ id, name }) => ({ id, name }))).to.deep.equal([
            { id: 'shelly.0.free.Relay0', name: 'free: Relay 0' },
            { id: 'shelly.0.free.Relay1', name: 'free: Relay 1' },
        ]);
    });

    it('takes a switch for a setting for no device', async () => {
        const channel = (id, name) => [
            obj(id, 'channel', name),
            obj(`${id}.enabled`, 'state', 'Enabled', { role: 'switch', type: 'boolean', read: true, write: true }),
        ];
        const result = await find(
            instance('cam.0', 'iot-systems'),
            instance('alexa2.0', 'iot-systems'),
            channel('cam.0.settings', 'Settings'),
            obj('cam.0.plug', 'device', 'Plug'),
            channel('cam.0.plug.relay', 'Relay'),
            channel('cam.0.plug.WiFi', 'WiFi'),
            [1, 2].map(i => channel(`cam.0.plug.Input${i}`, 'Input')),
            [200, 201].map(i => channel(`cam.0.plug.Number${i}`, 'Number')),
            // What Alexa knows of other systems
            obj('alexa2.0.Smart-Home-Devices', 'folder', 'Smart home'),
            lamp('alexa2.0.Smart-Home-Devices.a', 'Lamp'),
        );
        expect(ids(result)).to.deep.equal(['cam.0.plug']);
    });

    it('lists the devices of a bridge and not the bridge, and only those without an alias', async () => {
        const result = await find(
            instance('hue.0', 'lighting'),
            obj('hue.0.bridge', 'device', 'Bridge'),
            lamp('hue.0.bridge.a', 'A'),
            lamp('hue.0.bridge.b', 'B'),
            lamp('hue.0.bridge.c', 'C'),
            alias('alias.0.A', 'Alias of A', 'hue.0.bridge.a.state'),
            members(LIGHTS, 'hue.0.bridge.b'),
        );
        expect(result.devices.map(({ id, known }) => ({ id, known }))).to.deep.equal([
            { id: 'alias.0.A', known: true },
            { id: 'hue.0.bridge.b', known: true },
            { id: 'hue.0.bridge.c', known: false },
        ]);
    });

    it('names a device of a single state after what it is in', async () => {
        const [device, state] = lamp('hue.0.sofa', 'Sofa');
        const result = await find(instance('hue.0', 'lighting'), device, state, members(LIGHTS, state._id));
        expect(result.devices.map(({ id, name }) => ({ id, name }))).to.deep.equal([
            { id: state._id, name: 'Sofa: On' },
        ]);
    });

    it('answers two questions at the same time with one search', async () => {
        wm = await start(instance('hue.0', 'lighting'), lamp('hue.0.sofa', 'Sofa'));
        const [first, second] = await Promise.all([wm.getDevicesWithoutRoom(), wm.getDevicesWithoutRoom()]);
        expect(first).to.equal(second);
        expect(await wm.getDevicesWithoutRoom()).to.deep.equal(first);
    });
});
