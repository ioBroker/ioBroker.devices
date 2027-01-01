const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `roomSettings.ts` has only type imports, so it is transpiled and loaded like `acl.ts` in acl.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', 'roomSettings.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { readRoomCustom, writeRoomAcl, writeRoomCustom, isSameAcl } = load();

const KIDS = { groups: { 'system.group.kids': 'hidden' } };
const settings = (extra = {}) => ({
    name: 'Kitchen',
    color: '#112233',
    icon: '',
    backgroundColor: '#445566',
    image: '/devices.0/kitchen.webp',
    imageScope: 'page',
    powerSource: 'a.power',
    temperatureSource: 'avg',
    humiditySource: 'a.humidity',
    ...extra,
});

describe('WidgetsManager settings of a room', () => {
    it('reads back what was written', () => {
        const custom = writeRoomAcl(writeRoomCustom(undefined, settings({ widgetOrder: ['b', 'a'] })), KIDS);
        const { name, color, icon, ...stored } = settings({ widgetOrder: ['b', 'a'], acl: KIDS });
        const read = readRoomCustom(JSON.parse(JSON.stringify(custom)));
        for (const [key, value] of Object.entries(stored)) {
            assert.deepEqual(read[key], value, key);
        }
        assert.equal(custom.enabled, true);
    });

    it('has defaults for a room without settings', () => {
        for (const custom of [undefined, {}, { acl: null }]) {
            const read = readRoomCustom(custom);
            assert.equal(read.acl, undefined);
            assert.equal(read.imageScope, 'header');
            assert.equal(read.image, '');
        }
    });

    it('changes nothing but the permissions', () => {
        const previous = {
            enabled: true,
            image: 'x',
            widgetOrder: ['a'],
            showEmpty: true,
            customWidgets: [{ id: 'c' }],
        };
        assert.deepEqual(writeRoomAcl(previous, KIDS), { ...previous, acl: KIDS });
        assert.deepEqual(writeRoomAcl({ ...previous, acl: KIDS }, undefined), previous);
        assert.deepEqual(writeRoomAcl({ ...previous, acl: KIDS }, {}), previous);
        assert.equal(previous.acl, undefined);
    });

    it('keeps the permissions and everything it does not know with the other settings', () => {
        const previous = { enabled: true, acl: KIDS, showEmpty: true, widgetOrder: ['a'], widgetsGrouped: true };
        const custom = writeRoomCustom(previous, settings());
        assert.deepEqual(custom.acl, KIDS);
        assert.equal(custom.showEmpty, true);
        assert.equal(custom.widgetsGrouped, true);
        assert.deepEqual(custom.widgetOrder, ['a']);
        assert.equal(custom.image, '/devices.0/kitchen.webp');
    });

    it('writes into an object without settings', () => {
        assert.deepEqual(writeRoomAcl(null, KIDS), { enabled: true, acl: KIDS });
        assert.equal(writeRoomCustom(null, settings({ imageScope: undefined })).imageScope, 'header');
    });

    it('compares permissions', () => {
        assert.equal(isSameAcl(undefined, undefined), true);
        assert.equal(isSameAcl(undefined, {}), true);
        assert.equal(isSameAcl(KIDS, JSON.parse(JSON.stringify(KIDS))), true);
        assert.equal(isSameAcl(KIDS, undefined), false);
        assert.equal(isSameAcl(KIDS, { groups: { 'system.group.kids': 'read' } }), false);
    });
});
