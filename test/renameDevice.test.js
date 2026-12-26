const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

const helpers = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers');

/** Transpile one helper of `src-admin` and load it with the stubs given for its imports */
function loadTs(file, stubs = {}) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod.require = id => stubs[id] || require(id);
    mod._compile(outputText, file);
    return mod.exports;
}

const { getRenamedId } = loadTs(join(helpers, 'utils.ts'), {
    '@iobroker/gui-components': {
        I18n: { getLanguage: () => 'en', t: text => text },
        Utils: { FORBIDDEN_CHARS: /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]+/gu },
    },
    './search': loadTs(join(helpers, 'search.ts')),
});

describe('getRenamedId: the ID of a renamed device', () => {
    it('follows the name for the devices of this adapter', () => {
        expect(getRenamedId('alias.0.Office.Lamp', 'Desk lamp 2.0')).to.equal('alias.0.Office.Desk_lamp_2_0');
        expect(getRenamedId('linkeddevices.0.Lamp', 'Desk*')).to.equal('linkeddevices.0.Desk_');
    });

    it('stays for everything else, as moving it would delete the datapoints of another adapter', () => {
        for (const id of ['sonoff.0.DVES_1', 'zigbee.0.00158d.state', '0_userdata.0.lamp', 'aliases.0.lamp']) {
            expect(getRenamedId(id, 'Desk'), id).to.equal(null);
        }
    });
});
