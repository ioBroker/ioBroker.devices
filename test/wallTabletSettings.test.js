const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `wallTabletSettings.ts` has no imports, so it is transpiled and loaded like `acl.ts` in acl.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', 'wallTabletSettings.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { DEFAULT_WALL_TABLET, getClockPlace, getDue, parseWallTablet } = load();
const MINUTE = 60_000;

describe('wallTabletSettings: settings of the device', () => {
    it('is off without settings', () => {
        assert.deepEqual(parseWallTablet(null, ''), DEFAULT_WALL_TABLET);
        assert.equal(DEFAULT_WALL_TABLET.enabled, false);
    });

    it('reads what was stored', () => {
        const stored = { enabled: true, keepAwake: false, homeAfter: 0, screensaver: 'black', screensaverAfter: 10 };
        assert.deepEqual(parseWallTablet(JSON.stringify(stored), ''), stored);
    });

    it('replaces what is wrong by the defaults', () => {
        for (const stored of ['', 'null', '{', '[]', '5']) {
            assert.deepEqual(parseWallTablet(stored, ''), DEFAULT_WALL_TABLET, stored);
        }
        const wrong = { enabled: 'yes', homeAfter: -1, screensaver: 'fish', screensaverAfter: 0 };
        assert.deepEqual(parseWallTablet(JSON.stringify(wrong), ''), DEFAULT_WALL_TABLET);
    });

    it('is switched by the address and keeps the rest', () => {
        const stored = JSON.stringify({ ...DEFAULT_WALL_TABLET, homeAfter: 30 });
        assert.deepEqual(parseWallTablet(stored, '?wallTablet=1'), {
            ...DEFAULT_WALL_TABLET,
            enabled: true,
            homeAfter: 30,
        });
        assert.equal(parseWallTablet(stored, '?theme=dark&wallTablet').enabled, true);
        assert.equal(parseWallTablet('{"enabled":true}', '?wallTablet=0').enabled, false);
        assert.equal(parseWallTablet('{"enabled":true}', '?theme=dark').enabled, true);
    });
});

describe('wallTabletSettings: what is due', () => {
    const settings = { ...DEFAULT_WALL_TABLET, homeAfter: 2, screensaver: 'clock', screensaverAfter: 5 };

    it('comes one after the other', () => {
        assert.deepEqual(getDue(settings, 0), { home: false, screensaver: false, next: 2 * MINUTE });
        assert.deepEqual(getDue(settings, 2 * MINUTE), { home: true, screensaver: false, next: 3 * MINUTE });
        assert.deepEqual(getDue(settings, 5 * MINUTE), { home: true, screensaver: true, next: null });
    });

    it('also with the screensaver first', () => {
        const other = { ...settings, homeAfter: 10 };
        assert.deepEqual(getDue(other, 6 * MINUTE), { home: false, screensaver: true, next: 4 * MINUTE });
    });

    it('waits for nothing that is switched off', () => {
        const off = { ...settings, homeAfter: 0, screensaver: 'off' };
        assert.deepEqual(getDue(off, 90 * MINUTE), { home: false, screensaver: false, next: null });
    });
});

describe('wallTabletSettings: place of the clock', () => {
    it('visits many places inside of the page', () => {
        const places = Array.from({ length: 77 }, (_, i) => getClockPlace(29_978_000 + i));
        assert.ok(places.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1));
        assert.equal(new Set(places.map(({ x, y }) => `${x}/${y}`)).size, 77);
    });
});
