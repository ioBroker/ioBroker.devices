const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Transpiled and loaded here like `acl.ts` in acl.test.js */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod.paths = module.paths;
    mod._compile(outputText, file);
    return mod.exports;
}

const { buildVisuAppCode } = load('visuApp');

const PASSWORD = 'pa|ss|https:wörd€';
const instance = (id, native, common) => ({
    _id: `system.adapter.${id}`,
    type: 'instance',
    common: { enabled: true, host: 'pi', ...common },
    native,
});
const web = (n, native, common) =>
    instance(`web.${n}`, { port: 8082 + n, bind: '0.0.0.0', secure: false, auth: false, ...native }, common);
const ipv4 = (address, internal = false) => ({ family: 'IPv4', internal, address, netmask: '255.255.255.0' });
const HOST = {
    native: {
        hardware: {
            networkInterfaces: {
                lo: [ipv4('127.0.0.1', true)],
                docker0: [ipv4('172.17.0.1')],
                tun0: [ipv4('100.64.0.5')],
                eth0: [{ family: 'IPv6', internal: false, address: 'fe80::1' }, ipv4('192.168.1.10')],
            },
        },
    },
};

async function build(instances, { socket = {}, ...options } = {}) {
    const result = await buildVisuAppCode(
        {
            getObject: async id => (id === 'system.host.pi' ? HOST : null),
            getState: async () => ({ val: true }),
            decrypt: async value => value.replace('encrypted:', ''),
            sendTo: async () => {
                throw new Error('unexpected');
            },
            ...socket,
        },
        { instances, devicesInstance: 0, adminInstance: 'admin.0', hostname: 'localhost', ...options },
    );
    return { ...result, line: Buffer.from(result.code, 'base64').toString('utf8') };
}

describe('QR code for the app ioBroker Visu', () => {
    it('names the web instance and devices with its instance', async () => {
        const { line, localUrls, account, loginFor } = await build([web(0)], { devicesInstance: 1 });
        assert.equal(
            line,
            'iotConfig|port:8082|ips:192.168.1.10/255.255.255.0,100.64.0.5/255.255.255.0|cu:|cp:|https:false|auth:false|app:devices|inst:1',
        );
        assert.deepEqual(localUrls, ['http://192.168.1.10:8082', 'http://100.64.0.5:8082']);
        assert.equal(account, null);
        assert.equal(loginFor, '');
    });

    it('takes the first enabled web instance and says that it asks for a login', async () => {
        const { line, loginFor } = await build([
            web(10),
            web(2, { secure: true, auth: true }),
            web(1, {}, { enabled: false }),
        ]);
        assert.match(line, /^iotConfig\|port:8084\|.*\|https:true\|auth:true\|app:devices\|inst:0$/);
        assert.equal(loginFor, 'web.2');
    });

    it('puts the address first with which the browser reached the host', async () => {
        const admin = instance('admin.0', {});
        // in a container the host does not know it
        assert.match(
            (await build([web(0), admin], { hostname: '192.168.1.5' })).line,
            /\|ips:192\.168\.1\.5,192\.168\.1\.10\//,
        );
        assert.match(
            (await build([web(0), admin], { hostname: '192.168.1.10' })).line,
            /\|ips:192\.168\.1\.10\/[\d.]+,100/,
        );
        // the admin of another host says nothing about the host of web
        const other = instance('admin.0', {}, { host: 'nas' });
        assert.match((await build([web(0), other], { hostname: '192.168.1.5' })).line, /\|ips:192\.168\.1\.10\//);
    });

    it('names no address which only the host itself reaches', async () => {
        const { line, localUrls } = await build([web(0, { bind: '127.0.0.1' })]);
        assert.match(line, /\|ips:\|/);
        assert.deepEqual(localUrls, []);
    });

    it('reads the account of iot', async () => {
        const iot = instance('iot.0', { login: 'me@example.com', pass: `encrypted:${PASSWORD}` });
        const result = await build([web(0), iot]);
        assert.ok(result.line.includes(`|cu:me@example.com|cp:${PASSWORD}|https:false|`));
        assert.deepEqual(result.account, { login: 'me@example.com', source: 'iot.0' });
    });

    it('asks cloud for an account of the credential manager', async () => {
        const cloud = instance('cloud.0', { credentialType: 'manager', credentialId: 'pro' });
        const asked = [];
        const { line, account } = await build([web(0), cloud], {
            socket: {
                sendTo: async (...args) => {
                    asked.push(args);
                    return btoa('iotConfig|port:1|ips:|cu:me@example.com|cp:wörd|https:false|auth:false');
                },
            },
        });
        assert.ok(line.includes('|cu:me@example.com|cp:wörd|https:false|'));
        assert.deepEqual(account, { login: 'me@example.com', source: 'cloud.0' });
        assert.deepEqual(asked, [
            ['cloud.0', 'qrCode', { instance: 'web.0', credentialType: 'manager', credentialId: 'pro' }],
        ]);
    });

    it('leaves out accounts the app cannot use and reports the ones it cannot read', async () => {
        const login = { login: 'me@example.com', pass: 'encrypted:secret' };
        for (const native of [
            { ...login, server: 'iobroker.net' },
            { ...login, useCredentials: false },
            { login: '', pass: '' },
        ]) {
            const { line, unreadable } = await build([web(0), instance('cloud.0', native)]);
            assert.match(line, /\|cu:\|cp:\|/);
            assert.deepEqual(unreadable, []);
        }
        const { line, unreadable } = await build([web(0), instance('cloud.0', login)], {
            socket: { decrypt: async () => '' },
        });
        assert.match(line, /\|cu:\|cp:\|/);
        assert.deepEqual(unreadable, ['cloud.0']);
    });
});
