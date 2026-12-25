const { expect } = require('chai');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

const SRC = join(__dirname, '..', 'src-admin', 'src');

/** The helper of the dialog imports nothing, so it is transpiled and loaded like `climate.ts` in climate.test.js */
function load() {
    const file = join(SRC, 'Components', 'helpers', 'fallbackSensors.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { isTime, isNumber, isValidRow, parseReason, parseSwitch, toConfig, toRow } = load();

describe('dialog of the sensors with fallback sources (#782)', () => {
    it('reads the fields in minutes, also with a decimal comma', () => {
        const row = { ...toRow(), id: ' a.0.t ', maxAge: '0,5', min: '-20,5', max: '' };
        expect(isValidRow(row)).to.equal(true);
        expect(toConfig([row], '2')).to.deep.equal({
            sources: [{ id: 'a.0.t', maxAgeMs: 30_000, min: -20.5, max: undefined }],
            recoveryMs: 120_000,
        });
    });

    it('shows the settings again as they were', () => {
        const source = {
            id: 'a.0.t',
            maxAgeMs: 300_000,
            min: 0,
            max: 50,
            connectionId: 'a.0.u',
            connectionInverted: true,
        };
        expect(toConfig([toRow(source)], '0').sources).to.deep.equal([source]);
        // no limit is not the default for a new source
        expect(toRow({ id: 'a.0.t' }).maxAge).to.equal('');
        expect(toRow().maxAge).to.equal('60');
    });

    it('finds wrong fields', () => {
        const row = { ...toRow(), id: 'a.0.t' };
        expect(isTime('-1')).to.equal(false);
        expect(isTime('x')).to.equal(false);
        expect(isNumber('')).to.equal(true);
        expect(isValidRow({ ...row, id: ' ' })).to.equal(false);
        expect(isValidRow({ ...row, max: 'x' })).to.equal(false);
        expect(isValidRow({ ...row, min: '5', max: '1' })).to.equal(false);
    });

    it('reads the states of the adapter', () => {
        expect(parseReason('a.0.x: y: tooOld; b.0.t: noValue')).to.deep.equal([
            { id: 'a.0.x: y', code: 'tooOld' },
            { id: 'b.0.t', code: 'noValue' },
        ]);
        expect(parseReason(null)).to.deep.equal([]);
        expect(parseSwitch('{"ts":5,"from":"a","to":"b","reason":"tooOld"}').to).to.equal('b');
        expect(parseSwitch('x')).to.equal(null);
        expect(parseSwitch(undefined)).to.equal(null);
    });

    it('has a text for every code in every language', () => {
        const backend = name => readFileSync(join(__dirname, '..', 'src', 'lib', `${name}.ts`), 'utf8');
        const union = (source, type) =>
            [
                ...source
                    .split(`export type ${type} =`)[1]
                    .split(';')[0]
                    .matchAll(/\| '(\w+)'/g),
            ].map(([, code]) => code);
        const keys = [
            ...union(backend('fallbackSelector'), 'SourceProblem').map(code => `reason_${code}`),
            ...['recovering', 'recovered', 'available', 'error'].map(code => `reason_${code}`),
            ...union(backend('fallbackSensors'), 'ConfigErrorCode').map(code => `error_${code}`),
            ...['ok', 'fallback', 'unavailable', 'error'].map(code => `status_${code}`),
        ];
        expect(keys).to.have.length.above(25);
        for (const file of readdirSync(join(SRC, 'i18n'))) {
            const texts = JSON.parse(readFileSync(join(SRC, 'i18n', file), 'utf8'));
            for (const key of keys) {
                expect(texts[`fallback_${key}`], `${file} ${key}`).to.be.a('string');
            }
        }
    });
});
