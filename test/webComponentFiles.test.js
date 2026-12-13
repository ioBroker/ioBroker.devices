const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `webComponentFiles.ts` has no imports, so it is transpiled and loaded like `itemsForUser.ts` */
function load() {
    const file = join(__dirname, '..', 'src', 'widget-utils', 'webComponentFiles.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { getWebComponentFiles } = load();

describe('getWebComponentFiles', () => {
    it('passes the paths of the manifests on', () => {
        assert.deepEqual(getWebComponentFiles(['webcomponents/mopeka-tank.json']), ['webcomponents/mopeka-tank.json']);
    });

    it('takes the path from the short form of a manifest (iob-web-components sync-io-package)', () => {
        const entries = [
            {
                manifest: 'webcomponents/trips-map.json',
                tag: 'iob-trips-map',
                name: { en: 'Trip map' },
                icon: 'trips-map.svg',
                size: { width: 400, height: 300 },
            },
            { manifest: 'webcomponents/trips-list.json', tag: 'iob-trips-list' },
        ];
        assert.deepEqual(getWebComponentFiles(entries), [
            'webcomponents/trips-map.json',
            'webcomponents/trips-list.json',
        ]);
    });

    it('accepts both forms in one list and lists a file once', () => {
        assert.deepEqual(getWebComponentFiles(['a.json', { manifest: 'b.json' }, { manifest: 'a.json' }]), [
            'a.json',
            'b.json',
        ]);
    });

    it('leaves out entries without a path', () => {
        assert.deepEqual(getWebComponentFiles(['', null, 5, [], {}, { manifest: '' }, { manifest: 7 }, 'ok.json']), [
            'ok.json',
        ]);
    });

    it('returns no files if there is no list', () => {
        for (const value of [undefined, null, 'a.json', { manifest: 'a.json' }]) {
            assert.deepEqual(getWebComponentFiles(value), []);
        }
    });
});
