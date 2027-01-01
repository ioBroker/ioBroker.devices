const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

const helpers = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers');

/** Transpile one helper of `src-admin` and load it with the stubs given for its imports */
function loadTs(name, stubs = {}) {
    const file = join(helpers, `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod.require = id => stubs[id] || require(id);
    mod._compile(outputText, file);
    return mod.exports;
}

const getName = (obj, language) => {
    const name = obj?.common?.name;
    return (typeof name === 'object' ? name?.[language] || name?.en : name) || '';
};
const gui = {
    I18n: { getLanguage: () => 'en', t: text => text },
    Utils: {
        FORBIDDEN_CHARS: /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]+/gu,
        getObjectNameFromObj: obj => getName(obj, 'en'),
        getObjectName: (objects, id) => getName(objects[id], 'en') || id.split('.').pop(),
        getObjectIcon: (_id, obj) => obj?.common?.icon || null,
    },
};
const aliasMapping = loadTs('aliasMapping');
const utils = loadTs('utils', { '@iobroker/gui-components': gui, './search': loadTs('search') });
const stubs = { '@iobroker/gui-components': gui, './utils': utils, './aliasMapping': aliasMapping };
stubs['./deviceMapping'] = loadTs('deviceMapping', stubs);
stubs['./LocalUtils'] = loadTs('LocalUtils', stubs);

const { saveMapping } = stubs['./deviceMapping'];
const { repairAliases } = loadTs('aliasRepairs', stubs);
const { describeDevice, getListItems, searchIcon } = loadTs('listItems', stubs);
const {
    createDeviceObjects,
    deleteDeviceObjects,
    discardCreatedDevice,
    isPathFree,
    removePartialCopy,
    saveProperties,
    setEnumsOfDevice,
} = loadTs('deviceObjects', stubs);

const KITCHEN = 'enum.rooms.kitchen';
const LIVING = 'enum.rooms.living';
const LIGHT = 'enum.functions.light';
const LAMP = 'alias.0.House.Lamp';

const clone = obj => (obj ? JSON.parse(JSON.stringify(obj)) : null);
const state = (id, common) => ({
    _id: id,
    type: 'state',
    common: { name: id.split('.').pop(), ...common },
    native: {},
});
const channel = (id, common) => ({ _id: id, type: 'channel', common: { name: id.split('.').pop(), ...common } });
const group = (id, members) => ({ _id: id, type: 'enum', common: { name: id.split('.').pop(), members }, native: {} });

/** The connection, the objects of the server and the cached ones of the page */
function createAccess(list) {
    const server = Object.fromEntries(list.map(obj => [obj._id, clone(obj)]));
    const log = [];
    return {
        server,
        log,
        objects: clone(server),
        enumIDs: Object.keys(server)
            .filter(id => id.startsWith('enum.'))
            .sort(),
        socket: {
            getObject: id => Promise.resolve(clone(server[id])),
            setObject(id, obj) {
                log.push(`set ${id}`);
                server[id] = { ...clone(obj), _id: id };
                return Promise.resolve();
            },
            delObject(id) {
                log.push(`del ${id}`);
                delete server[id];
                return Promise.resolve();
            },
            delObjects(id) {
                log.push(`del ${id}.*`);
                Object.keys(server).forEach(key => (key === id || key.startsWith(`${id}.`)) && delete server[key]);
                return Promise.resolve();
            },
        },
    };
}

/** A lamp with one switch, in the kitchen and among the lights */
function createLamp(common = {}) {
    const access = createAccess([
        channel(LAMP),
        state(`${LAMP}.SET`, {
            role: 'switch.light',
            type: 'boolean',
            read: true,
            write: true,
            alias: { id: 'hue.0.a.on' },
            ...common,
        }),
        state('hue.0.a.on', { role: 'switch.light', type: 'boolean', read: true, write: true }),
        state('hue.0.b.on', { role: 'switch.light', type: 'boolean', read: true, write: true }),
        state('hue.0.b.sensor', { role: 'sensor', type: 'boolean', read: true, write: false }),
        group(LIGHT, [LAMP]),
        group(KITCHEN, [LAMP, 'hue.0.z']),
        group(LIVING, ['hue.0.y']),
    ]);
    const device = {
        type: 'light',
        channelId: LAMP,
        states: [
            {
                name: 'SET',
                id: `${LAMP}.SET`,
                required: true,
                write: true,
                defaultRole: 'switch.light',
                type: 'boolean',
            },
            { name: 'ACTUAL', defaultRole: 'sensor.light', type: 'boolean', write: false, read: true },
        ],
    };
    return { access, device };
}

const mapping = ids => ({
    ids,
    fx: Object.fromEntries(Object.keys(ids).map(name => [name, { read: '', write: '' }])),
    states: {},
});

describe('deviceObjects: rooms and functions of a device', () => {
    it('puts the device into the chosen ones and takes it out of the others', async () => {
        const { access } = createLamp();
        expect(await setEnumsOfDevice(access, LAMP, [LIGHT], [LIVING])).to.equal(true);
        expect(access.server[KITCHEN].common.members).to.deep.equal(['hue.0.z']);
        expect(access.server[LIVING].common.members).to.deep.equal([LAMP, 'hue.0.y']);
        expect(access.log).to.deep.equal([`set ${KITCHEN}`, `set ${LIVING}`]);
    });

    it('leaves a kind alone that was not given', async () => {
        const { access } = createLamp();
        expect(await setEnumsOfDevice(access, LAMP, [], undefined)).to.equal(true);
        expect(access.log).to.deep.equal([`set ${LIGHT}`]);
    });

    it('writes nothing if nothing changes', async () => {
        const { access } = createLamp();
        expect(await setEnumsOfDevice(access, LAMP, [LIGHT], [KITCHEN])).to.equal(false);
        expect(access.log).to.deep.equal([]);
    });

    it('reads the members again, so nothing of somebody else is lost', async () => {
        const { access } = createLamp();
        access.server[LIVING].common.members.push('hue.0.x');
        await setEnumsOfDevice(access, LAMP, undefined, [KITCHEN, LIVING]);
        expect(access.server[LIVING].common.members).to.deep.equal([LAMP, 'hue.0.x', 'hue.0.y']);
    });

    it('survives a room without members and a deleted room', async () => {
        const { access } = createLamp();
        delete access.server[LIVING].common.members;
        delete access.objects[LIVING].common.members;
        delete access.server[KITCHEN];
        expect(await setEnumsOfDevice(access, LAMP, undefined, [LIVING])).to.equal(true);
        expect(access.server[LIVING].common.members).to.deep.equal([LAMP]);
    });
});

describe('deviceObjects: creating, taking back and deleting', () => {
    const options = { id: 'alias.0.House.New', type: 'light', icon: '', name: 'New', states: [], rooms: [KITCHEN] };
    const states = [
        { name: 'SET', required: true, defaultRole: 'switch.light', defaultChannelRole: 'light', type: 'boolean' },
        { name: 'ACTUAL', defaultRole: 'sensor.light', type: 'boolean' },
    ];

    it('writes the channel, the needed states and the rooms', async () => {
        const { access } = createLamp();
        const created = await createDeviceObjects(access, options, states);
        expect(created.wasFree).to.equal(true);
        expect(created.stateIds).to.deep.equal([`${options.id}.SET`]);
        expect(access.server[options.id].common).to.include({ role: 'light' });
        expect(access.server[`${options.id}.SET`].common.alias).to.deep.equal({ id: '' });
        expect(access.server[KITCHEN].common.members).to.include(options.id);
    });

    it('takes a new device back with everything below it', async () => {
        const { access } = createLamp();
        const before = clone(access.server);
        const created = await createDeviceObjects(access, options, states);
        access.objects = clone(access.server);
        access.server[`${options.id}.EXTRA`] = state(`${options.id}.EXTRA`);
        await discardCreatedDevice(access, created, undefined);
        expect(access.server).to.deep.equal(before);
    });

    it('keeps what was at a used path before', async () => {
        const { access, device } = createLamp();
        const created = await createDeviceObjects(access, { ...options, id: LAMP, rooms: [LIVING] }, [
            { name: 'NEW', required: true, defaultRole: 'switch', type: 'boolean' },
        ]);
        expect(created.wasFree).to.equal(false);
        access.objects = clone(access.server);
        await discardCreatedDevice(access, created, { ...device, functions: [LIGHT], rooms: [KITCHEN, LIVING] });
        expect(access.server).to.have.any.keys(`${LAMP}.SET`);
        expect(access.server).not.to.have.any.keys(`${LAMP}.NEW`);
        expect(access.server[LIVING].common.members).to.deep.equal(['hue.0.y']);
    });

    it('deletes a device with its added states and its places in rooms and functions', async () => {
        const { access, device } = createLamp();
        access.objects[`${LAMP}.EXTRA`] = access.server[`${LAMP}.EXTRA`] = state(`${LAMP}.EXTRA`);
        await deleteDeviceObjects(access, device);
        expect(Object.keys(access.server).filter(id => id.startsWith('alias.'))).to.deep.equal([]);
        expect(access.server[KITCHEN].common.members).to.deep.equal(['hue.0.z']);
        expect(access.server[LIGHT].common.members).to.deep.equal([]);
        expect(access.log).not.to.include(`set ${LIVING}`);
    });

    it('takes a doubtful answer for a used path and never deletes there', async () => {
        const { access } = createLamp();
        expect(await isPathFree(access.socket, 'alias.0.Free')).to.equal(true);
        expect(await isPathFree(access.socket, LAMP)).to.equal(false);
        access.socket.getObject = () => Promise.reject(new Error('timeout'));
        expect(await isPathFree(access.socket, 'alias.0.Free')).to.equal(false);
        const { warn } = console;
        console.warn = () => {};
        await removePartialCopy(access.socket, LAMP, false).finally(() => (console.warn = warn));
        expect(access.log).to.deep.equal([]);
        await removePartialCopy(access.socket, LAMP, true);
        expect(access.log).to.deep.equal([`del ${LAMP}.*`]);
    });

    it('saves name, color and icon only if they changed', async () => {
        const { access, device } = createLamp();
        const iot = { instance: '', noCommon: false };
        const same = { name: 'Lamp', color: '', icon: '' };
        const smartName = utils.getSmartName(access.server[`${LAMP}.SET`], false, '', 'en');
        expect(await saveProperties(access, device, { ...same, smartName }, iot)).to.equal(false);
        expect(access.log).to.deep.equal([]);
        expect(await saveProperties(access, device, { ...same, color: '#123456', smartName }, iot)).to.equal(true);
        expect(access.server[LAMP].common).to.deep.include({ color: '#123456', role: 'light', name: { en: 'Lamp' } });
        expect(access.server[LAMP].common).not.to.have.property('icon');
    });
});

describe('deviceMapping: saving the sources of a device', () => {
    it('writes nothing if nothing changed', async () => {
        const { access, device } = createLamp();
        expect(await saveMapping(access, device, mapping({ SET: 'hue.0.a.on', ACTUAL: '' }), '')).to.equal(false);
        expect(access.log).to.deep.equal([]);
    });

    it('takes another source, and its rights', async () => {
        const { access, device } = createLamp();
        await saveMapping(access, device, mapping({ SET: 'hue.0.b.sensor', ACTUAL: '' }), '');
        expect(access.server[`${LAMP}.SET`].common).to.deep.include({ write: false, alias: { id: 'hue.0.b.sensor' } });
    });

    it('creates a state that got a source, and deletes one that lost it', async () => {
        const { access, device } = createLamp();
        expect(await saveMapping(access, device, mapping({ SET: 'hue.0.a.on', ACTUAL: 'hue.0.b.on' }), '')).to.equal(
            true,
        );
        expect(device.states[1].id).to.equal(`${LAMP}.ACTUAL`);
        expect(access.server[`${LAMP}.ACTUAL`].common).to.deep.include({
            role: 'sensor.light',
            write: false,
            alias: { id: 'hue.0.b.on' },
        });
        await saveMapping(access, device, mapping({ SET: '', ACTUAL: '' }), '');
        expect(access.server).not.to.have.any.keys(`${LAMP}.ACTUAL`);
        // it is required, so it stays without a source
        expect(access.server[`${LAMP}.SET`].common.alias.id).to.equal('');
    });

    it('never touches the devices of other adapters', async () => {
        const { access } = createLamp();
        const device = { type: 'light', channelId: 'hue.0.a', states: [{ name: 'SET', id: 'hue.0.a.on' }] };
        expect(await saveMapping(access, device, mapping({ SET: 'hue.0.b.on' }), '')).to.equal(false);
        expect(access.log).to.deep.equal([]);
    });
});

describe('aliasRepairs: what older versions wrote wrong', () => {
    it('writes nothing for correct aliases', async () => {
        const { access, device } = createLamp();
        await repairAliases(access, [device]);
        expect(access.log).to.deep.equal([]);
    });

    it('corrects one state for several reasons without losing one of them', async () => {
        const { log } = console;
        const { access, device } = createLamp({ alias: { id: 'hue.0.b.sensor' }, read: undefined });
        console.log = () => {};
        await repairAliases(access, [device]).finally(() => (console.log = log));
        expect(access.server[`${LAMP}.SET`].common).to.include({ read: true, write: false });
    });

    it('takes the range of a thermostat from its source, but not one that the user has set', async () => {
        const { log } = console;
        const id = 'alias.0.Heating';
        const access = createAccess([
            state(`${id}.SET`, {
                role: 'level.temperature',
                read: true,
                write: true,
                min: 0,
                max: 100,
                alias: { id: 'hm.0.t' },
            }),
            state('hm.0.t', { role: 'level.temperature', read: true, write: true, min: 5, max: 30, unit: '°C' }),
        ]);
        const devices = [
            { type: 'thermostat', channelId: id, states: [{ name: 'SET', id: `${id}.SET`, write: true }] },
        ];
        console.log = () => {};
        await repairAliases(access, devices).finally(() => (console.log = log));
        expect(access.server[`${id}.SET`].common).to.include({ min: 5, max: 30, unit: '°C' });

        // changed on the server after the page was loaded
        access.log.length = 0;
        access.server[`${id}.SET`].common.max = 90;
        await repairAliases(access, devices);
        expect(access.log).to.deep.equal([]);
    });
});

describe('listItems: the lines of the device list', () => {
    it('describes a device by its channel', () => {
        const { access, device } = createLamp();
        device.channelId = '';
        expect(describeDevice(device, access.objects, access.enumIDs)).to.equal(true);
        expect(device).to.deep.include({
            channelId: LAMP,
            functions: [LIGHT],
            rooms: [KITCHEN],
            functionsNames: 'light',
            roomsNames: 'kitchen',
        });
    });

    it('refuses a device without a main state instead of failing', () => {
        const { access } = createLamp();
        expect(describeDevice({ type: 'chart', states: [] }, access.objects, access.enumIDs)).to.equal(false);
    });

    it('takes the icon of the closest channel above', () => {
        const objects = {
            'hm.0.dev': { _id: 'hm.0.dev', type: 'device', common: { icon: '/icons/a.png' } },
            'hm.0.dev.1': { _id: 'hm.0.dev.1', type: 'channel', common: {} },
        };
        expect(searchIcon(objects, 'hm.0.dev.1')).to.equal('../../adapter/hm/icons/a.png');
        expect(searchIcon(objects, 'hm.0.none')).to.equal(null);
    });

    it('shows folders, devices, and those of the adapters below their instance', () => {
        const { access, device } = createLamp();
        access.objects['alias.0.House'] = { _id: 'alias.0.House', type: 'folder', common: { name: 'My house' } };
        access.objects['hue.0.a'] = channel('hue.0.a');
        const found = { type: 'light', channelId: 'hue.0.a', states: [] };
        const options = { prefix: 'alias.0', instances: [], linkedIcon: null };
        const items = getListItems(access.objects, [device, found], options);
        const ids = items.map(({ id }) => id);
        expect(ids).to.include.members(['alias.0.House', LAMP, 'alias.0.automatically_detected']);
        expect(ids).not.to.include('alias.0.linked_devices');
        expect(items.find(({ id }) => id === 'alias.0.House').title).to.equal('My house');
        expect(items.find(({ id }) => id === LAMP).parent).to.equal('alias.0.House');
        expect(items.find(({ id }) => id === 'hue.0.a').parent).to.match(/automatically_detected\.hue-0$/);
    });
});
