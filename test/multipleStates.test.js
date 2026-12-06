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

const { renameMultipleEntries, copyDevice } = loadTs(join(helpers, 'utils.ts'), {
    '@iobroker/gui-components': {
        I18n: { getLanguage: () => 'en', t: text => text },
        Utils: { FORBIDDEN_CHARS: /[^._\-/ :!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}]+/gu },
    },
    './search': loadTs(join(helpers, 'search.ts')),
});

const CHANNEL = 'alias.0.Licht.Hauptwohnung._Zentral.Test';

const state = (name, role = 'switch') => ({
    type: 'state',
    common: { name, role, type: 'boolean', read: true, write: true, alias: { id: '0_userdata.0.x' } },
    native: {},
});

/** An "Info" device: every free state fills the slot ACTUAL, which may be there many times */
function infoDevice() {
    return {
        channelId: CHANNEL,
        type: 'info',
        functions: [],
        rooms: [],
        states: [
            { name: 'ACTUAL', multiple: true, required: true, id: `${CHANNEL}.ON_TEST` },
            { name: 'ACTUAL', multiple: true, required: true, id: `${CHANNEL}.LEVEL` },
            { name: 'UNREACH', required: false, id: `${CHANNEL}.UNREACH`, defaultRole: 'indicator.unreach' },
        ],
    };
}

function infoObjects() {
    return {
        [CHANNEL]: { type: 'channel', common: { name: 'Test' }, native: {} },
        // Renamed in the object browser, the id stays ON_TEST
        [`${CHANNEL}.ON_TEST`]: state('TESTSCHALTER'),
        [`${CHANNEL}.LEVEL`]: state('Hauptwohnung Zentral Test LEVEL', 'level'),
        [`${CHANNEL}.UNREACH`]: state('Hauptwohnung Zentral Test UNREACH', 'indicator.unreach'),
    };
}

describe('Devices with states that fill one slot many times ("Info")', () => {
    it('names the states of an alias device after their id, not after common.name', () => {
        const device = infoDevice();
        renameMultipleEntries(device, infoObjects(), 'en');
        expect(device.states.map(s => s.name)).to.deep.equal(['ON_TEST', 'LEVEL', 'UNREACH']);
    });

    it('still takes common.name for the states of a device of another adapter', () => {
        const device = {
            channelId: 'hm-rpc.0.ABC.1',
            type: 'info',
            functions: [],
            rooms: [],
            states: [{ name: 'ACTUAL', multiple: true, required: true, id: 'hm-rpc.0.ABC.1.STATE' }],
        };
        renameMultipleEntries(device, { 'hm-rpc.0.ABC.1.STATE': state('Garden pump') }, 'en');
        expect(device.states[0].name).to.equal('Garden_pump');
    });

    it('keeps the ids of the states when the device is moved to another folder', async () => {
        const written = {};
        const socket = {
            setObject: async (id, obj) => {
                written[id] = obj;
            },
        };
        const errors = await copyDevice('alias.0.Licht.Keller.Test', {
            socket,
            deviceToCopy: infoDevice(),
            objects: infoObjects(),
            language: 'en',
        });
        expect(errors).to.deep.equal([]);
        expect(Object.keys(written).sort()).to.deep.equal([
            'alias.0.Licht.Keller.Test',
            'alias.0.Licht.Keller.Test.LEVEL',
            'alias.0.Licht.Keller.Test.ON_TEST',
            'alias.0.Licht.Keller.Test.UNREACH',
        ]);
        // A name of its own stays, only the generated ones follow the new place
        expect(written['alias.0.Licht.Keller.Test.ON_TEST'].common.name).to.equal('TESTSCHALTER');
    });
});
