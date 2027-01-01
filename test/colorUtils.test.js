const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `colorUtils.ts` has no imports, so it is transpiled and loaded like `acl.ts` in acl.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', 'Widgets', 'colorUtils.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { valuesToHex } = load();

describe('colorUtils: the color of a light from the values of its states', () => {
    it('reads color strings with and without #', () => {
        assert.equal(valuesToHex({ ON: true, DIMMER: 100, RGB: '#FFB300' }), '#ffb300');
        assert.equal(valuesToHex({ RGB: 'ffb300' }), '#ffb300');
        assert.equal(valuesToHex({ RGBW: '#ffb30080' }), '#ffb300');
    });

    it('reads separate channels, hue and CIE', () => {
        assert.equal(valuesToHex({ RED: 255, GREEN: 179, BLUE: 0 }), '#ffb300');
        assert.equal(valuesToHex({ RED: 300, GREEN: -5, BLUE: 0.4 }), '#ff0000');
        assert.equal(valuesToHex({ HUE: 120 }), '#00ff00');
        assert.equal(valuesToHex({ HUE: 0, SATURATION: 0 }), '#ffffff');
        assert.match(valuesToHex({ CIE: '0.7,0.3' }), /^#ff/);
    });

    it('knows no color without one', () => {
        assert.equal(valuesToHex({}), null);
        assert.equal(valuesToHex({ ON: true, DIMMER: 100, TEMPERATURE: 2700 }), null);
        assert.equal(valuesToHex({ RGB: '', RED: 255 }), null);
        assert.equal(valuesToHex({ CIE: 'x' }), null);
    });
});
