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

const { FallbackSensors, deriveAcl } = load('fallbackSensors');
const { fallbackHealth } = load('fallbackHealth');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ROOT = 'devices.0.fallback';
const LIVING = `${ROOT}.Living_room`;

/** ioBroker with a clock that the test moves */
class FakeHost {
    constructor() {
        this.namespace = 'devices.0';
        this.time = 1_000_000 * MINUTE;
        this.objects = {};
        this.states = {};
        this.subscribed = new Set();
        this.timers = new Map();
        this.writes = [];
        this.logs = [];
        this.forbidden = new Set();
        this.log = Object.fromEntries(
            ['info', 'warn', 'error', 'debug'].map(level => [level, text => this.logs.push(`${level}: ${text}`)]),
        );
        this.sensor('a.0.temperature');
        this.sensor('b.0.temperature');
        this.instance('a.0');
        this.instance('b.0');
    }

    now() {
        return this.time;
    }

    setTimeout(callback, ms) {
        const timer = {};
        this.timers.set(timer, { callback, at: this.time + ms });
        return timer;
    }

    clearTimeout(timer) {
        this.timers.delete(timer);
    }

    check(id, user) {
        if (user && this.forbidden.has(id)) {
            throw new Error('permissionError');
        }
    }

    async getObject(id, user) {
        this.check(id, user);
        return this.objects[id] ? structuredClone(this.objects[id]) : null;
    }

    async getState(id, user) {
        this.check(id, user);
        return this.states[id] || null;
    }

    async listChannels() {
        return Object.fromEntries(
            Object.entries(this.objects).filter(([id, obj]) => id.startsWith(`${ROOT}.`) && obj.type === 'channel'),
        );
    }

    async setObject(id, obj) {
        this.objects[id] = { ...structuredClone(obj), _id: id };
        this.sensors?.onObjectChange(id, this.objects[id]);
    }

    async delObject(id) {
        for (const key of Object.keys(this.objects).filter(key => key === id || key.startsWith(`${id}.`))) {
            delete this.objects[key];
            delete this.states[key];
            this.sensors?.onObjectChange(key, null);
        }
    }

    async setState(id, state) {
        this.writes.push([id, state]);
        this.store(id, state);
    }

    async subscribe(id) {
        this.subscribed.add(id);
    }

    async unsubscribe(id) {
        this.subscribed.delete(id);
    }

    async mayWriteObjects(user) {
        return user !== 'system.user.guest';
    }

    // --- what the tests use ---
    store(id, state) {
        const old = this.states[id];
        const next = { q: 0, ack: true, ts: this.time, ...state };
        next.lc = old && old.val === next.val ? old.lc : next.ts;
        this.states[id] = next;
        if (this.subscribed.has(id)) {
            this.sensors?.onStateChange(id, next);
        }
    }

    sensor(id, common) {
        this.objects[id] = {
            _id: id,
            type: 'state',
            common: { name: id, type: 'number', role: 'value.temperature', unit: '°C', ...common },
            native: {},
        };
    }

    instance(id, mode = 'daemon') {
        this.objects[`system.adapter.${id}`] = { type: 'instance', common: { mode }, native: {} };
        this.states[`system.adapter.${id}.alive`] = { val: true, ack: true, ts: this.time };
    }

    advance(ms) {
        const end = this.time + ms;
        for (;;) {
            const next = [...this.timers].filter(([, { at }]) => at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) {
                break;
            }
            this.timers.delete(next[0]);
            this.time = Math.max(this.time, next[1].at);
            next[1].callback();
        }
        this.time = end;
    }

    val(name, id = LIVING) {
        return this.states[`${id}.${name}`]?.val;
    }
}

const settle = () => new Promise(resolve => setImmediate(() => setImmediate(resolve)));

describe('FallbackSensors (#782)', () => {
    let host;
    let sensors;

    const config = change => ({
        sources: [
            { id: 'a.0.temperature', maxAgeMs: 5 * MINUTE },
            { id: 'b.0.temperature', maxAgeMs: 5 * MINUTE },
        ],
        recoveryMs: 2 * MINUTE,
        ...change,
    });
    const save = (change, user) => sensors.save({ name: 'Living room', config: config(change) }, user);
    const failsWith = async (promise, code, id = '') => {
        const error = await promise.then(
            () => null,
            e => e,
        );
        expect(error, `expected ${code}`).to.not.equal(null);
        expect([error.code, error.id]).to.deep.equal([code, id]);
    };
    const restart = async () => {
        sensors.close();
        host.timers.clear();
        host.subscribed.clear();
        host.sensors = sensors = new FallbackSensors(host);
        await sensors.start();
    };

    beforeEach(() => {
        host = new FakeHost();
        host.sensors = sensors = new FallbackSensors(host);
        host.store('a.0.temperature', { val: 21 });
        host.store('b.0.temperature', { val: 20 });
    });

    it('creates read-only states and shows the first source with its timestamp', async () => {
        const ts = host.time;
        host.advance(MINUTE);
        expect(await save()).to.equal(LIVING);
        const { common } = host.objects[`${LIVING}.value`];
        expect(common).to.include({ type: 'number', unit: '°C', role: 'value.temperature', write: false });
        expect(host.states[`${LIVING}.value`]).to.include({ val: 21, ts, q: 0, ack: true });
        expect(host.val('sourceId')).to.equal('a.0.temperature');
        expect(host.val('sourceTs')).to.equal(ts);
        expect(host.val('status')).to.equal('ok');
        expect(host.val('reason')).to.equal('');
    });

    it('takes the second source when the first gets too old, and goes back after a stable recovery', async () => {
        await save();
        host.advance(4 * MINUTE);
        host.store('b.0.temperature', { val: 20 });
        const ts = host.time;
        expect(host.val('value')).to.equal(21);
        // no event comes, only the time passes
        host.advance(2 * MINUTE);
        expect(host.states[`${LIVING}.value`]).to.include({ val: 20, ts });
        expect(host.val('status')).to.equal('fallback');
        expect(host.val('reason')).to.equal('a.0.temperature: tooOld');
        expect(JSON.parse(host.val('lastSwitch'))).to.include({
            from: 'a.0.temperature',
            to: 'b.0.temperature',
            reason: 'tooOld',
        });

        host.store('a.0.temperature', { val: 22 });
        expect(host.val('value')).to.equal(20);
        expect(host.val('reason')).to.equal('a.0.temperature: recovering');
        host.advance(2 * MINUTE);
        host.store('b.0.temperature', { val: 20 });
        expect(host.val('value')).to.equal(20);
        host.store('a.0.temperature', { val: 22 });
        expect(host.val('value')).to.equal(22);
        expect(host.val('status')).to.equal('ok');
        expect(JSON.parse(host.val('lastSwitch')).reason).to.equal('recovered');
    });

    it('has no value if all sources fail: neither 0 nor the old one', async () => {
        await save();
        host.advance(6 * MINUTE);
        expect(host.states[`${LIVING}.value`]).to.deep.include({ val: null, q: 1 });
        expect(host.val('sourceId')).to.equal('');
        expect(host.val('sourceTs')).to.equal(null);
        expect(host.val('status')).to.equal('unavailable');
        expect(host.val('reason')).to.equal('a.0.temperature: tooOld; b.0.temperature: tooOld');
        expect(host.timers.size).to.equal(0);

        host.store('b.0.temperature', { val: 0 });
        expect(host.states[`${LIVING}.value`]).to.include({ val: 0, q: 0 });
        expect(host.val('status')).to.equal('fallback');
    });

    it('passes an equal value with a new timestamp on, and writes nothing twice', async () => {
        await save();
        host.writes = [];
        host.store('b.0.temperature', { val: 19 });
        expect(host.writes).to.deep.equal([]);
        host.advance(MINUTE);
        host.store('a.0.temperature', { val: 21 });
        expect(host.writes.map(([id]) => id)).to.deep.equal([`${LIVING}.value`, `${LIVING}.sourceTs`]);
        expect(host.states[`${LIVING}.value`].ts).to.equal(host.time);
    });

    it('switches when the instance stops or is not connected', async () => {
        host.objects['a.0.info.connection'] = { type: 'state', common: { type: 'boolean' }, native: {} };
        host.store('a.0.info.connection', { val: true });
        await save();
        host.store('a.0.info.connection', { val: false });
        expect(host.val('reason')).to.equal('a.0.temperature: notConnected');
        host.store('a.0.info.connection', { val: true });
        host.advance(3 * MINUTE);
        host.store('a.0.temperature', { val: 21 });
        expect(host.val('status')).to.equal('ok');
        host.store('system.adapter.a.0.alive', { val: false });
        expect(host.val('reason')).to.equal('a.0.temperature: notRunning');
        expect(host.val('value')).to.equal(20);
    });

    it('does not ask for an instance that runs only for a moment', async () => {
        host.instance('a.0', 'schedule');
        host.store('system.adapter.a.0.alive', { val: false });
        await save();
        expect(host.val('status')).to.equal('ok');
    });

    it('looks at the state of the device that tells whether it can be reached', async () => {
        host.sensor('a.0.unreach', { type: 'boolean', role: 'indicator.unreach', unit: undefined });
        const sources = config().sources;
        Object.assign(sources[0], { connectionId: 'a.0.unreach', connectionInverted: true });
        await save({ sources });
        // it never told it
        expect(host.val('status')).to.equal('ok');
        host.store('a.0.unreach', { val: true });
        expect(host.val('reason')).to.equal('a.0.temperature: notConnected');
        host.store('a.0.unreach', { val: false });
        expect(host.val('reason')).to.equal('a.0.temperature: recovering');
    });

    it('ignores a value out of the range', async () => {
        const sources = config().sources;
        Object.assign(sources[0], { min: -30, max: 60 });
        await save({ sources });
        host.store('a.0.temperature', { val: 85 });
        expect(host.val('value')).to.equal(20);
        expect(host.val('reason')).to.equal('a.0.temperature: range');
    });

    it('refuses sources that do not fit', async () => {
        const withSecond = id => ({ sources: [{ id: 'a.0.temperature' }, { id }] });
        host.sensor('c.0.humidity', { unit: '%' });
        host.sensor('c.0.contact', { type: 'boolean' });
        host.sensor('c.0.setpoint', { role: 'level.temperature' });
        await failsWith(save(withSecond('c.0.humidity')), 'unit', 'c.0.humidity');
        await failsWith(save(withSecond('c.0.contact')), 'notNumber', 'c.0.contact');
        await failsWith(save(withSecond('c.0.setpoint')), 'actuator', 'c.0.setpoint');
        await failsWith(save(withSecond('c.0.nothing')), 'notFound', 'c.0.nothing');
        await failsWith(save(withSecond('a.0.temperature')), 'duplicate', 'a.0.temperature');
        await failsWith(save({ sources: [{ id: 'a.0.temperature' }] }), 'noSources');
        await failsWith(save({ recoveryMs: -1 }), 'invalid');
        await failsWith(
            save({ sources: [{ id: 'a.0.temperature', min: 5, max: 1 }, { id: 'b.0.temperature' }] }),
            'invalid',
            'a.0.temperature',
        );
        await failsWith(sensors.save({ name: ' ', config: config() }), 'noName');
        await failsWith(sensors.save(null), 'noName');
        await failsWith(
            sensors.save({ id: 'a.0.temperature', name: 'x', config: config() }),
            'notFound',
            'a.0.temperature',
        );
        expect(Object.keys(host.objects).filter(id => id.startsWith(ROOT))).to.deep.equal([]);
    });

    it('refuses a circle, also over aliases and other sensors', async () => {
        await save();
        host.sensor('alias.0.living', { alias: { id: { read: `${LIVING}.value`, write: 'x' } } });
        const other = await sensors.save({
            name: 'Other',
            config: config({ sources: [{ id: 'alias.0.living' }, { id: 'b.0.temperature' }] }),
        });
        expect(host.val('value', other)).to.equal(20);
        const change = id =>
            sensors.save({
                id: LIVING,
                name: 'Living room',
                config: config({ sources: [{ id }, { id: 'b.0.temperature' }] }),
            });
        await failsWith(change(`${LIVING}.value`), 'circular', `${LIVING}.value`);
        await failsWith(change('alias.0.living'), 'circular', 'alias.0.living');
        await failsWith(change(`${other}.value`), 'circular', `${other}.value`);
        // the working configuration is still there
        expect(host.val('value')).to.equal(21);

        // made by hand
        host.objects[LIVING].native.sources[0].id = `${other}.value`;
        await restart();
        expect(host.val('status')).to.equal('error');
        expect(host.val('value')).to.equal(null);
        expect(host.val('reason')).to.equal(`${other}.value: circular`);
    });

    it('finds the same sensor behind an alias', async () => {
        host.sensor('alias.0.a', { alias: { id: 'a.0.temperature' } });
        await failsWith(save({ sources: [{ id: 'a.0.temperature' }, { id: 'alias.0.a' }] }), 'duplicate', 'alias.0.a');
        // an alias depends on the instance of its target
        await save({ sources: [{ id: 'alias.0.a' }, { id: 'b.0.temperature' }] });
        expect(host.subscribed.has('system.adapter.a.0.alive')).to.equal(true);
    });

    it('checks the rights of the user', async () => {
        await failsWith(save({}, 'system.user.guest'), 'permission');
        host.forbidden.add('b.0.temperature');
        await failsWith(save({}, 'system.user.lena'), 'permission', 'b.0.temperature');
        host.forbidden.clear();
        await save({}, 'system.user.lena');
        await failsWith(sensors.delete(LIVING, 'system.user.guest'), 'permission');
        await sensors.delete(LIVING, 'system.user.lena');
        await failsWith(sensors.delete('a.0.temperature'), 'notFound', 'a.0.temperature');
    });

    it('does not show a restricted source to everybody', async () => {
        const acl = { object: 0x660, state: 0x640, owner: 'system.user.lena', ownerGroup: 'system.group.family' };
        host.objects['b.0.temperature'].acl = acl;
        await save();
        for (const id of [
            LIVING,
            `${LIVING}.value`,
            `${LIVING}.sourceId`,
            `${LIVING}.reason`,
            `${LIVING}.lastSwitch`,
        ]) {
            expect(host.objects[id].acl, id).to.deep.equal(acl);
        }

        const open = {
            object: 0x664,
            state: 0x664,
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
        };
        expect(deriveAcl([{ acl: open }, {}, null])).to.equal(null);
        expect(deriveAcl([{ acl }, { acl: { ...acl, owner: 'system.user.max' } }])).to.deep.equal({
            object: 0x600,
            state: 0x600,
            owner: 'system.user.admin',
            ownerGroup: 'system.group.administrator',
        });
    });

    it('keeps the active source over a restart and writes nothing again', async () => {
        await save();
        host.store('system.adapter.a.0.alive', { val: false });
        host.store('system.adapter.a.0.alive', { val: true });
        expect(host.val('sourceId')).to.equal('b.0.temperature');
        const since = host.states[`${LIVING}.status`].lc;
        host.advance(MINUTE);
        host.writes = [];
        await restart();
        expect(host.val('sourceId')).to.equal('b.0.temperature');
        expect(host.writes.some(([id]) => /\.(value|status|lastSwitch)$/.test(id))).to.equal(false);
        expect(host.states[`${LIVING}.status`].lc).to.equal(since);
        host.advance(2 * MINUTE);
        host.store('a.0.temperature', { val: 21.5 });
        expect(host.val('value')).to.equal(21.5);
    });

    it('follows changes of the objects', async () => {
        await save();
        host.objects['a.0.temperature'].common.unit = '°F';
        sensors.onObjectChange('a.0.temperature', host.objects['a.0.temperature']);
        await settle();
        expect(host.val('reason')).to.equal('a.0.temperature: unit');
        expect(host.val('value')).to.equal(20);

        const deleted = host.objects['b.0.temperature'];
        delete host.objects['b.0.temperature'];
        sensors.onObjectChange('b.0.temperature', null);
        await settle();
        expect(host.val('status')).to.equal('unavailable');
        expect(host.val('reason')).to.equal('a.0.temperature: unit; b.0.temperature: missing');
        host.objects['b.0.temperature'] = deleted;
        sensors.onObjectChange('b.0.temperature', deleted);
        await settle();
        expect(host.val('value')).to.equal(20);
    });

    it('removes everything of a deleted sensor', async () => {
        await save();
        await sensors.delete(LIVING);
        await settle();
        expect(host.subscribed.size).to.equal(0);
        expect(host.timers.size).to.equal(0);
        host.writes = [];
        host.store('a.0.temperature', { val: 25 });
        expect(host.writes).to.deep.equal([]);

        // deleted in the object list
        await save();
        await host.delObject(LIVING);
        await settle();
        expect(host.subscribed.size).to.equal(0);
        expect(host.logs.filter(text => text.startsWith('error'))).to.deep.equal([]);
    });

    it('keeps the settings of the history and finds a free ID', async () => {
        await save();
        host.objects[`${LIVING}.value`].common.custom = { 'history.0': { enabled: true } };
        await sensors.save({ id: LIVING, name: 'Kitchen', config: config() });
        expect(host.objects[`${LIVING}.value`].common.custom).to.deep.equal({ 'history.0': { enabled: true } });
        expect(host.objects[`${LIVING}.value`].common.name).to.equal('Kitchen');
        expect(await save()).to.equal(`${LIVING}_2`);
        expect(await sensors.save({ name: 'a.b*?', config: config() })).to.equal(`${ROOT}.a_b`);
        expect(await sensors.save({ name: '***', config: config() })).to.equal(`${ROOT}.sensor`);
    });

    describe('system health', () => {
        it('reports a long failure and many switches, not a short one', async () => {
            await save();
            expect(sensors.health()).to.deep.equal([]);
            host.advance(6 * MINUTE);
            expect(sensors.health()).to.deep.equal([]);
            host.advance(2 * HOUR);
            const [finding] = sensors.health();
            expect(finding).to.include({ check: 'fallbackUnavailable', severity: 'error', subject: LIVING });
            expect(Object.keys(finding.message)).to.have.length(11);
            expect(finding.message.en).to.equal(
                '"Living room" has had no value for 2 h, all sources have failed: a.0.temperature: tooOld; b.0.temperature: tooOld',
            );
            for (let i = 0; i < 5; i++) {
                host.store('b.0.temperature', { val: 20 });
                host.advance(6 * MINUTE);
            }
            const [switching] = sensors.health();
            expect(switching.check).to.equal('fallbackSwitching');
            host.advance(25 * HOUR);
            expect(sensors.health().map(({ check }) => check)).to.deep.equal(['fallbackUnavailable']);
        });

        it('replaces every placeholder in every language', () => {
            const input = {
                id: LIVING,
                name: { en: 'Room', de: 'Raum' },
                reason: 'x: %s',
                sinceMs: 25 * HOUR,
                switches: 12,
            };
            const findings = ['error', 'unavailable', 'fallback'].flatMap(status =>
                fallbackHealth([{ ...input, status }]),
            );
            expect(findings).to.have.length(6);
            for (const { message } of findings) {
                for (const text of Object.values(message)) {
                    expect(text.replace('x: %s', '')).to.not.match(/%[shnr]/);
                }
                expect(message.de).to.include('"Raum"');
                expect(message.ru).to.include('"Room"');
            }
        });
    });
});
