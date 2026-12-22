const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Transpiled and loaded here like `acl.ts` in acl.test.js */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', `${name}.ts`);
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

const { parseTileRequest, notifyTileApp } = load('tileRequest');
const hash = request => `#${encodeURIComponent(JSON.stringify(request))}`;

describe('tileRequest', () => {
    it('reads the widget to show from the hash', () => {
        const request = { instance: 'devices.1', category: 'enum.rooms.küche', widget: 'custom_1', columns: 2 };
        assert.deepEqual(parseTileRequest(hash({ ...request, theme: 'dark' })), { ...request, theme: 'dark' });
    });

    it('falls back to the first instance, one column and the theme of the system', () => {
        assert.deepEqual(parseTileRequest(hash({ instance: 'admin.0', category: 'a', widget: 'b', theme: 'x' })), {
            instance: 'devices.0',
            category: 'a',
            widget: 'b',
            columns: 1,
            theme: undefined,
        });
        assert.equal(parseTileRequest(hash({ category: 'a', widget: 'b', columns: 1e9 })).columns, 24);
    });

    it('takes no other hash for a request', () => {
        for (const other of ['', '#', '#root', '#Kitchen/Lamp', '#null', '#%', hash({ category: 'a' })]) {
            assert.equal(parseTileRequest(other), null, other);
        }
    });

    it('tells the app and stays silent in a browser', () => {
        const before = global.window;
        const sent = [];
        try {
            global.window = {};
            notifyTileApp({ type: 'ready' });
            global.window = { DevicesAndroid: { postMessage: json => sent.push(json) } };
            notifyTileApp({ type: 'dialog', open: true });
            global.window = { webkit: { messageHandlers: { devices: { postMessage: json => sent.push(json) } } } };
            notifyTileApp({ type: 'ready' });
        } finally {
            global.window = before;
        }
        assert.deepEqual(sent, ['{"type":"dialog","open":true}', '{"type":"ready"}']);
    });
});
