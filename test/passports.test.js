const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Transpiles a module of `src/lib` together with its neighbours, so that no build is needed */
const loaded = {};
function load(name) {
    if (!loaded[name]) {
        const file = join(__dirname, '..', 'src', 'lib', `${name}.ts`);
        const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
            fileName: file,
        });
        const mod = new Module(file);
        mod.filename = file;
        const original = mod.require.bind(mod);
        mod.require = id => (id.startsWith('./') ? load(id.slice(2)) : original(id));
        mod._compile(outputText, file);
        loaded[name] = mod.exports;
    }
    return loaded[name];
}

const { DevicePassports } = load('passports');
const { describeDevice, normalizeMac, normalizeIeee, normalizeSerial, dropShared } = load('passportIdentity');

const ADMIN = 'system.user.admin';
const ROOT = 'devices.0.passports.';
const MAC_A = 'a8032ab12344';
const MAC_B = 'a8032ab12380';
const SENSOR = 'zigbee.0.00158d0001a2b3c4';
const SENSOR_2 = 'zigbee.0.00158d0001a2b3c5';

class FakeHost {
    constructor() {
        this.namespace = 'devices.0';
        this.time = Date.parse('2026-12-26T12:00:00Z');
        this.objects = {};
        this.states = {};
        this.files = {};
        this.timers = [];
        this.writes = 0;
        this.subscribed = [];
        this.log = { info: () => {}, warn: () => {}, error: text => expect.fail(text), debug: () => {} };
    }
    now() {
        return this.time;
    }
    setTimeout(callback) {
        this.timers.push(callback);
        return callback;
    }
    clearTimeout(timer) {
        this.timers = this.timers.filter(item => item !== timer);
    }
    async getObject(id) {
        return this.objects[id] ? structuredClone(this.objects[id]) : null;
    }
    async listObjects(type, prefix) {
        return structuredClone(
            Object.fromEntries(
                Object.entries(this.objects).filter(([id, obj]) => obj.type === type && id.startsWith(prefix)),
            ),
        );
    }
    async getStates(pattern) {
        const parts = pattern.split('*').map(part => part.replace(/[.]/g, '\\.'));
        const regex = new RegExp(`^${parts.join('.*')}$`);
        return Object.fromEntries(Object.entries(this.states).filter(([id]) => regex.test(id)));
    }
    async subscribeStates(pattern) {
        this.subscribed.push(pattern);
    }
    async setObject(id, obj) {
        this.writes++;
        this.objects[id] = structuredClone(obj);
    }
    async delObject(id) {
        delete this.objects[id];
    }
    async isAdministrator(user) {
        return user === ADMIN || user === 'system.user.second';
    }
    async writeFile(name, data) {
        this.writes++;
        this.files[name] = data;
    }
    async readFile(name) {
        if (!this.files[name]) {
            throw new Error('Not exists');
        }
        return this.files[name];
    }
    async deleteFile(name) {
        delete this.files[name];
    }

    // what the adapters do
    device(id, native = {}, common = {}) {
        this.objects[id] = { _id: id, type: 'device', common: { name: id, ...common }, native };
    }
    shelly(id, mac) {
        this.device(id);
        this.states[`${id}.mac`] = { val: mac };
    }
    alias(channel, target) {
        this.objects[channel] = { type: 'channel', common: { name: channel }, native: {} };
        this.objects[`${channel}.ACTUAL`] = { type: 'state', common: { alias: { id: target } }, native: {} };
    }
    remove(prefix) {
        for (const id of Object.keys(this.objects)) {
            if (id === prefix || id.startsWith(`${prefix}.`)) {
                delete this.objects[id];
            }
        }
        delete this.states[`${prefix}.mac`];
    }
}

describe('device passports', () => {
    let host;
    let passports;
    const send = (command, message, user = ADMIN) => passports.onMessage(`passport:${command}`, message, user);
    const list = async objectId => send('list', { objectId });
    const view = async id => (await list()).passports.find(item => item.id === id);
    const create = async (objectId, data = {}) => (await send('save', { data, objectId })).id;
    const links = passport => passport.links.map(link => link.id);
    const code = async promise => {
        try {
            await promise;
        } catch (e) {
            return e.code;
        }
        return 'no error';
    };

    beforeEach(async () => {
        host = new FakeHost();
        passports = new DevicePassports(host);
        await passports.start();
    });

    it('does not take the weather station of Shelly for a thermometer', async () => {
        const ids = ['shelly.0.ble.a8:03:2a:b1:23:44', 'shelly.0.ble.a8:03:2a:b1:23:80'];
        for (const id of ids) {
            host.device(id);
            host.states[`${id}.temperature`] = { val: 20 };
            host.states[`${id}.humidity`] = { val: 50 };
        }
        host.states[`${ids[1]}.gust_speed`] = { val: 1.1 };
        const thermometer = await view(await create(ids[0]));
        const station = await view(await create(ids[1]));
        expect(thermometer.detected.model).to.equal('BLU H&T');
        expect(station.detected.model).to.equal('BLU Outdoor Weather Station');
    });

    describe('acceptance criteria', () => {
        it('keeps the passport and the log when a device is paired again', async () => {
            host.device(SENSOR, { id: '00158d0001a2b3c4' }, { name: 'Window', type: 'MCCGQ11LM' });
            const id = await create(SENSOR, { batteryType: 'CR1632', batteryCount: 1 });
            await send('addLog', { id, type: 'battery', date: '2026-01-05', text: 'new one' });
            host.remove(SENSOR);
            let passport = await view(id);
            expect(passport.status).to.equal('noDevice');
            expect(passport.detected.model).to.equal('MCCGQ11LM');
            host.device(SENSOR, { id: '00158d0001a2b3c4' }, { name: 'Window', type: 'MCCGQ11LM' });
            passport = await view(id);
            expect(passport.status).to.equal('ok');
            expect(passport.manual.batteryType).to.equal('CR1632');
            expect(passport.log).to.have.length(1);
        });

        it('finds a device that has a new ID after pairing', async () => {
            host.device('matter.0.controller.11', { vendorId: '0x117C', serialNumber: 'AB-7788', vendorName: 'V' });
            const id = await create('matter.0.controller.11', { notes: 'cellar' });
            host.remove('matter.0.controller.11');
            host.device('matter.0.controller.12', { vendorId: '0x117C', serialNumber: 'AB-7788', vendorName: 'V' });
            const passport = await view(id);
            expect(passport.status).to.equal('ok');
            expect(links(passport)).to.deep.equal(['matter.0.controller.12']);
            expect(passport.history.at(-1)).to.include({
                type: 'moved',
                from: 'matter.0.controller.11',
                id: 'matter.0.controller.12',
                auto: true,
            });
        });

        it('keeps the passport when the alias is renamed', async () => {
            host.device('knx.0.lights', {});
            host.alias('alias.0.Hall.Lamp', 'knx.0.lights.1');
            const id = await create('alias.0.Hall.Lamp', { notes: 'E27' });
            // devices creates a copy and deletes the original
            host.alias('alias.0.Hall.Ceiling', 'knx.0.lights.1');
            host.remove('alias.0.Hall.Lamp');
            const passport = await view(id);
            expect(links(passport)).to.deep.equal(['alias.0.Hall.Ceiling']);
            expect(passport.manual.notes).to.equal('E27');
        });

        it('keeps two devices of the same model apart', async () => {
            host.device(SENSOR, {}, { name: 'Window', type: 'MCCGQ11LM' });
            host.device(SENSOR_2, {}, { name: 'Window', type: 'MCCGQ11LM' });
            const id = await create(SENSOR);
            host.remove(SENSOR);
            const passport = await view(id);
            expect(passport.status).to.equal('noDevice');
            expect(passport.links.every(link => link.missing)).to.equal(true);
            // only a hint
            expect(passport.suggestions).to.deep.equal([SENSOR_2]);
        });

        it('lets nobody but administrators read passports and invoices', async () => {
            host.device(SENSOR);
            const id = await create(SENSOR);
            await send('addInvoice', { id, name: 'C:\\my\\bill.PDF', data: Buffer.from('%PDF').toString('base64') });
            const [invoice] = (await view(id)).invoices;
            expect(invoice).to.include({ name: 'bill.PDF', size: 4 });
            const request = { id, file: invoice.file };
            for (const command of ['list', 'getInvoice', 'save', 'delete', 'addLog']) {
                expect(await code(send(command, request, 'system.user.guest'))).to.equal('permission');
                expect(await code(passports.onMessage(`passport:${command}`, request, undefined))).to.equal('noUser');
            }
        });

        it('never overwrites what the user has entered', async () => {
            host.device(SENSOR, {}, { type: 'wrong model' });
            const id = await create(SENSOR, { model: 'MCCGQ11LM', name: 'Bedroom' });
            host.device(SENSOR, {}, { type: 'other model', name: 'Changed' });
            const passport = await view(id);
            expect(passport.manual).to.deep.equal({ model: 'MCCGQ11LM', name: 'Bedroom' });
            expect(passport.detected).to.include({ model: 'other model', name: 'Changed', from: SENSOR });
        });
    });

    describe('assignment', () => {
        it('asks if a device with the same ID has another address', async () => {
            host.shelly('shelly.0.SHSW-1#pump#1', MAC_A);
            const id = await create('shelly.0.SHSW-1#pump#1', {
                name: 'Pump',
                batteryType: 'AA',
                purchaseDate: '2024-02-01',
            });
            await send('addLog', { id, type: 'maintenance', text: 'cleaned' });
            host.alias('alias.0.Pump', 'other.0.x');
            await send('link', { id, objectId: 'alias.0.Pump' });
            host.shelly('shelly.0.SHSW-1#pump#1', MAC_B);
            const passport = await view(id);
            expect(passport.status).to.equal('exchange');
            expect(passport.identifiers).to.deep.equal([`mac: ${MAC_A}`]);
            expect(passports.health()).to.have.length(1);
            expect(passports.health()[0].message.en).to.contain('"Pump"');

            const { id: nextId } = await send('replace', { id, objectId: 'shelly.0.SHSW-1#pump#1' });
            const [old, next] = [await view(id), await view(nextId)];
            expect(old.status).to.equal('replaced');
            expect(old.replacedBy).to.equal(nextId);
            expect(old.log).to.have.length(1);
            expect(next.status).to.equal('ok');
            expect(next.replaces).to.equal(id);
            // neither the purchase nor the log are of the new device
            expect(next.manual).to.deep.equal({ name: 'Pump', batteryType: 'AA' });
            expect(next.log).to.deep.equal([]);
            expect(links(next)).to.have.members(['shelly.0.SHSW-1#pump#1', 'alias.0.Pump']);
            expect(passports.health()).to.deep.equal([]);
        });

        it('gives a new device with another ID the place of the old one', async () => {
            host.device(SENSOR);
            host.device(SENSOR_2);
            const id = await create(SENSOR, { name: 'Bath', batteryType: 'CR2032', serial: '4711' });
            await send('addLog', { id, type: 'battery' });
            host.alias('alias.0.Bath', `${SENSOR}.temperature`);
            await send('link', { id, objectId: 'alias.0.Bath' });
            expect(await code(send('replace', { id, objectId: SENSOR, nextId: 'zigbee.0.gone' }))).to.equal('noObject');

            host.alias('alias.0.Bath', `${SENSOR_2}.temperature`);
            // a part of the device is enough
            host.objects[`${SENSOR_2}.temperature`] = { type: 'state', common: {}, native: {} };
            const { id: nextId } = await send('replace', {
                id,
                objectId: SENSOR,
                nextId: `${SENSOR_2}.temperature`,
            });
            let [old, next] = [await view(id), await view(nextId)];
            expect(links(next)).to.have.members([SENSOR_2, 'alias.0.Bath']);
            expect(next.status).to.equal('ok');
            expect(next.replaces).to.equal(id);
            expect(next.manual).to.deep.equal({ name: 'Bath', batteryType: 'CR2032' });
            // the old device is still there, e.g. in a drawer
            expect(links(old)).to.deep.equal([SENSOR]);
            expect(old.status).to.equal('ok');
            expect(old.replacedBy).to.equal(nextId);
            expect(old.log).to.have.length(1);
            host.remove(SENSOR);
            [old, next] = [await view(id), await view(nextId)];
            expect(old.status).to.equal('replaced');
            expect(next.status).to.equal('ok');
        });

        it('does not take a device with a passport as the new one', async () => {
            host.device(SENSOR);
            host.device(SENSOR_2);
            const id = await create(SENSOR);
            await create(SENSOR_2);
            expect(await code(send('replace', { id, objectId: SENSOR, nextId: SENSOR_2 }))).to.equal('taken');
            expect(await code(send('replace', { id, objectId: SENSOR, nextId: SENSOR }))).to.equal('sameDevice');
            expect((await list()).passports).to.have.length(2);
        });

        it('takes the new address if the user says that it is the same device', async () => {
            host.shelly('shelly.0.a', MAC_A);
            const id = await create('shelly.0.a');
            expect(await code(send('confirm', { id, objectId: 'shelly.0.a' }))).to.equal('noExchange');
            host.shelly('shelly.0.a', MAC_B);
            await list();
            await send('confirm', { id, objectId: 'shelly.0.a' });
            const passport = await view(id);
            expect(passport.status).to.equal('ok');
            expect(passport.identifiers).to.deep.equal([`mac: ${MAC_B}`]);
        });

        it('follows the addresses when two devices swap their names', async () => {
            host.shelly('shelly.0.a', MAC_A);
            host.shelly('shelly.0.b', MAC_B);
            const a = await create('shelly.0.a');
            const b = await create('shelly.0.b');
            host.shelly('shelly.0.a', MAC_B);
            host.shelly('shelly.0.b', MAC_A);
            expect(links(await view(a))).to.deep.equal(['shelly.0.b']);
            expect(links(await view(b))).to.deep.equal(['shelly.0.a']);
        });

        it('adds the same device of another adapter, and not again after the user has removed it', async () => {
            host.shelly('shelly.0.a', MAC_A);
            const id = await create('shelly.0.a');
            host.device('other.0.x', { mac: 'A8:03:2A:B1:23:44' });
            expect(links(await view(id))).to.deep.equal(['shelly.0.a', 'other.0.x']);
            await send('unlink', { id, objectId: 'other.0.x' });
            const passport = await view(id);
            expect(links(passport)).to.deep.equal(['shelly.0.a']);
            expect(passport.identifiers).to.have.length(1);
        });

        it('stays with the ID but does not count as checked while there is no address', async () => {
            host.device('shelly.0.a');
            const id = await create('shelly.0.a');
            expect((await view(id)).status).to.equal('unverified');
            host.states['shelly.0.a.mac'] = { val: MAC_A };
            expect((await view(id)).status).to.equal('ok');
            host.states['shelly.0.a.mac'] = { val: '' };
            const passport = await view(id);
            expect(passport.status).to.equal('unverified');
            expect(passport.identifiers).to.deep.equal([`mac: ${MAC_A}`]);
        });

        it('does not take the address of a gateway for that of a device', async () => {
            host.device('tuya.0.one', { mac: MAC_A, uuid: 'uuid-one' });
            const id = await create('tuya.0.one');
            host.device('tuya.0.two', { mac: MAC_A, uuid: 'uuid-two' });
            expect(links(await view(id))).to.deep.equal(['tuya.0.one']);
        });

        it('links an object to one passport only', async () => {
            host.shelly('shelly.0.a', MAC_A);
            await create('shelly.0.a', { name: 'First' });
            expect(await code(create('shelly.0.a'))).to.equal('taken');
            expect(await code(create('does.0.not.exist'))).to.equal('noObject');
        });

        it('shows the passports of the devices behind an alias', async () => {
            host.shelly('shelly.0.a', MAC_A);
            host.device(SENSOR);
            const id = await create('shelly.0.a');
            host.alias('alias.0.Both', 'shelly.0.a.Relay0.Switch');
            host.objects['alias.0.Both.SECOND'] = {
                type: 'state',
                common: { alias: { id: { read: `${SENSOR}.contact` } } },
            };
            const { targets, devices } = await list('alias.0.Both');
            expect(targets).to.have.members(['shelly.0.a', SENSOR]);
            expect(devices.find(device => device.id === 'shelly.0.a').passport).to.equal(id);
            expect(devices.find(device => device.id === SENSOR).passport).to.equal(undefined);
        });

        it('assigns the whole device or alias if a part of it was selected', async () => {
            host.device(SENSOR);
            host.objects[`${SENSOR}.contact`] = { type: 'state', common: {}, native: {} };
            host.alias('alias.0.Window', `${SENSOR}.contact`);
            host.objects['0_userdata.0.single'] = { type: 'state', common: {}, native: {} };
            const id = await create(`${SENSOR}.contact`);
            expect(links(await view(id))).to.deep.equal([SENSOR]);
            expect((await view(id)).status).to.equal('ok');
            expect(links(await view(await create('alias.0.Window.ACTUAL')))).to.deep.equal(['alias.0.Window']);
            expect(links(await view(await create('0_userdata.0.single')))).to.deep.equal(['0_userdata.0.single']);
            expect(await code(create('alias.0.Window.GONE'))).to.equal('noObject');
        });

        it('knows the room of the device and of its alias', async () => {
            host.device(SENSOR);
            const id = await create(SENSOR);
            host.alias('alias.0.Window', `${SENSOR}.contact`);
            const room = (name, ...members) => {
                host.objects[`enum.rooms.${name}`] = { type: 'enum', common: { name, members } };
            };
            room('bath', `${SENSOR}.contact`);
            room('kitchen', 'alias.0.Window');
            room('cellar', SENSOR_2, `${SENSOR}5.contact`);
            expect((await view(id)).rooms).to.deep.equal(['bath', 'kitchen']);
        });

        it('scans only after changes that matter, and writes only what has changed', async () => {
            passports.onObjectChange(SENSOR, { type: 'device' });
            expect(host.timers).to.have.length(0);
            host.device(SENSOR);
            const id = await create(SENSOR);
            await list();
            const { writes } = host;
            await list();
            expect(host.writes).to.equal(writes);
            // a new link is watched at once, not only after the next scan
            const lamp = await create('');
            host.alias('alias.0.Lamp', 'knx.0.a.b');
            await send('link', { id: lamp, objectId: 'alias.0.Lamp' });
            passports.onObjectChange('javascript.0.x', { type: 'state' });
            passports.onObjectChange(`${ROOT}${id}`, { type: 'channel' });
            expect(host.timers).to.have.length(0);
            passports.onObjectChange('alias.0.Lamp', null);
            passports.onObjectChange(SENSOR, null);
            expect(host.timers).to.have.length(1);
            passports.close();
            expect(host.timers).to.have.length(0);
        });
    });

    describe('data', () => {
        it('takes only valid values', async () => {
            host.device(SENSOR);
            expect(await code(create('', { purchaseDate: '2026-02-30' }))).to.equal('date');
            expect(await code(create('', { batteryCount: 1.5 }))).to.equal('number');
            expect(await code(create('', { manualUrl: 'javascript:alert(1)' }))).to.equal('url');
            const id = await create('', {
                name: ' Lamp ',
                evil: 1,
                batteryCount: '2',
                manualUrl: 'https://a.example/',
            });
            const passport = await view(id);
            expect(passport.manual).to.deep.equal({ name: 'Lamp', batteryCount: 2, manualUrl: 'https://a.example/' });
            expect(passport.manual).to.not.have.property('warrantyEnd');
        });

        it('protects the object and the invoices, and deletes them with the passport', async () => {
            const id = await create('', { name: 'Lamp' });
            expect(host.objects[`${ROOT}${id}`].acl).to.deep.equal({
                owner: ADMIN,
                ownerGroup: 'system.group.administrator',
                object: 0x660,
            });
            // lists of objects ignore the rights, so nothing of the content may be there
            await send('save', { id, data: { name: 'Secret', notes: 'Secret' } });
            expect(JSON.stringify(host.objects[`${ROOT}${id}`])).to.not.match(/Lamp|Secret/);
            expect(await code(send('addInvoice', { id, name: 'a.html', data: 'AAAA' }))).to.equal('fileType');
            expect(await code(send('addInvoice', { id, name: 'a.pdf', data: '' }))).to.equal('fileSize');
            await send('addInvoice', { id, name: 'a.pdf', data: 'AAAA' });
            const { file } = (await view(id)).invoices[0];
            expect((await send('getInvoice', { id, file })).data).to.equal('AAAA');
            expect(await code(send('getInvoice', { id, file: '../../x.pdf' }))).to.equal('notFound');
            await send('delete', { id });
            expect(host.files).to.deep.equal({});
            expect(await view(id)).to.equal(undefined);
        });

        it('takes the copy if writing was interrupted, and never overwrites what it cannot read', async () => {
            const id = await create('', { name: 'Lamp' });
            host.files[`${id}/passport.json`] = Buffer.from('{"manual":{"na');
            expect((await view(id)).manual.name).to.equal('Lamp');
            host.files[`${id}/passport.copy.json`] = Buffer.from('');
            const errors = [];
            host.log.error = text => errors.push(text);
            host.writes = 0;
            expect(await view(id)).to.equal(undefined);
            expect(await code(send('save', { id, data: { name: 'New' } }))).to.equal('notFound');
            expect(host.writes).to.equal(0);
            expect(errors).to.have.length(1);
        });

        it('sorts the log, the newest first', async () => {
            const id = await create('');
            await send('addLog', { id, type: 'battery', date: '2025-01-01' });
            await send('addLog', { id, type: 'maintenance', text: 'today' });
            const { log } = await view(id);
            expect(log.map(entry => entry.date)).to.deep.equal(['2026-12-26', '2025-01-01']);
            expect(log[0].user).to.equal('admin');
            await send('deleteLog', { id, entry: log[0].id });
            expect((await view(id)).log).to.have.length(1);
        });
    });

    describe('identifiers', () => {
        it('refuses addresses that do not identify a device', () => {
            expect(normalizeMac('A8:03:2A:B1:23:44')).to.equal(MAC_A);
            for (const value of ['00:00:00:00:00:00', '02:03:2A:B1:23:44', '01005e000001', 'a8032ab123', 5, null]) {
                expect(normalizeMac(value), String(value)).to.equal(undefined);
            }
            expect(normalizeIeee('0x00158D0001A2B3C4')).to.equal('00158d0001a2b3c4');
            expect(normalizeIeee('group_1')).to.equal(undefined);
            for (const value of ['0000', 'unknown', '123', '1234567890', 'N/A', '', undefined]) {
                expect(normalizeSerial(value), String(value)).to.equal(undefined);
            }
        });

        it('knows where the adapters have them', () => {
            const get = (id, native = {}, common = {}, mac) =>
                describeDevice(id, { type: 'device', native, common }, mac)?.identifiers.map(
                    item => `${item.kind}:${item.scope}:${item.value}`,
                );
            expect(get(SENSOR)).to.deep.equal(['ieee::00158d0001a2b3c4']);
            expect(get('zigbee.0.group_3')).to.equal(undefined);
            expect(get('hm-rpc.0.MEQ1234567', { ADDRESS: 'MEQ1234567' })).to.deep.equal(['address:hm-rpc:MEQ1234567']);
            expect(get('hm-rpc.0.BidCoS-RF', { ADDRESS: 'BidCoS-RF' })).to.deep.equal([]);
            expect(get('shelly.0.SHSW-1#name#1', {}, {}, MAC_A)).to.deep.equal([`mac::${MAC_A}`]);
            expect(get('shelly.0.ble.a8:03:2a:b1:23:44')).to.deep.equal([`mac::${MAC_A}`]);
            expect(get('ble.0.x', { address: MAC_A, addressType: 'random' })).to.deep.equal([]);
            expect(get('ble.0.x', { address: MAC_A, addressType: 'public' })).to.deep.equal([`mac::${MAC_A}`]);
            expect(get('onvif.0.192_168_1_5_8000')).to.deep.equal([]);
            expect(get('constructor.0.x')).to.deep.equal([]);
        });

        it('knows the model of a Bluetooth device of Shelly by its states', () => {
            const get = states => {
                const id = 'shelly.0.ble.a8:03:2a:b1:23:44';
                const info = describeDevice(id, { native: {}, common: {} }, undefined, states);
                return [info.manufacturer, info.model];
            };
            // most of them have a button too
            expect(get(['battery', 'button_1', 'motion'])).to.deep.equal(['Shelly', 'BLU Motion']);
            expect(get(['rotation', 'button_1', 'window'])).to.deep.equal(['Shelly', 'BLU Door/Window']);
            expect(get(['button_1', 'button_2', 'button_3', 'button_4'])).to.deep.equal(['Shelly', 'BLU RC Button 4']);
            expect(get(['button_1', 'battery'])).to.deep.equal(['Shelly', 'BLU Button']);
            expect(get(['battery', 'pid'])).to.deep.equal(['Shelly', undefined]);
            expect(get(undefined)).to.deep.equal(['Shelly', undefined]);
        });

        it('knows the model of a Hue device', () => {
            const native = { data: { product_data: { model_id: 'SOC001', manufacturer_name: 'Signify' } } };
            const { manufacturer, model } = describeDevice('hue.0.abc', { native, common: {} });
            expect([manufacturer, model]).to.deep.equal(['Signify', 'SOC001']);
        });

        it('keeps the address of a device that is listed twice by its own adapter', () => {
            const item = { kind: 'mac', scope: '', value: MAC_A };
            const devices = dropShared([
                { id: 'shelly.0.old', adapter: 'shelly', name: '', identifiers: [item] },
                { id: 'shelly.0.new', adapter: 'shelly', name: '', identifiers: [item] },
            ]);
            expect(devices.get('shelly.0.new').identifiers).to.have.length(1);
        });
    });
});
