const { expect } = require('chai');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

const SRC = join(__dirname, '..', 'src-admin', 'src');

/** The helper of the dialogs imports nothing, so it is transpiled and loaded like in fallbackForm.test.js */
function load() {
    const file = join(SRC, 'Components', 'helpers', 'passports.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const helpers = load();

const passport = (id, status, manual = {}, more = {}) => ({
    id,
    status,
    manual,
    links: [],
    rooms: [],
    log: [],
    ...more,
});

describe('dialogs of the device passports (#781)', () => {
    it('shows the saved data in the form and notices a change', () => {
        const form = helpers.toForm({ name: 'Lamp', batteryCount: 2 });
        expect(form).to.include({ name: 'Lamp', batteryCount: '2', notes: '' });
        expect(helpers.isSameForm(form, { ...form, name: 'Lamp ' })).to.equal(true);
        expect(helpers.isSameForm(form, { ...form, notes: 'x' })).to.equal(false);
    });

    it('checks the number of batteries and the link', () => {
        for (const [text, valid] of [
            ['', true],
            ['12', true],
            ['1.5', false],
            ['-1', false],
            ['100', false],
        ]) {
            expect(helpers.isCount(text), text).to.equal(valid);
        }
        expect(helpers.isWebUrl('https://a.example/x.pdf')).to.equal(true);
        expect(helpers.isWebUrl('javascript:alert(1)')).to.equal(false);
        expect(helpers.isWebUrl('https://')).to.equal(false);
    });

    it('sorts what needs an answer to the top', () => {
        const sorted = helpers.sortPassports(
            [
                passport('1', 'replaced', { name: 'A' }),
                passport('2', 'ok', { name: 'Lamp 10' }),
                passport('3', 'unverified', { name: 'Lamp 9' }),
                passport('4', 'noDevice', { name: 'Z' }),
                passport('5', 'exchange', { name: 'Z' }),
            ],
            'en',
        );
        expect(sorted.map(item => item.id)).to.deep.equal(['5', '4', '3', '2', '1']);
    });

    it('takes the name of the device if the user has entered none, and finds by room and model', () => {
        const item = passport(
            '1',
            'ok',
            {},
            {
                detected: { name: { en: 'Window', de: 'Fenster' }, model: 'MCCGQ11LM' },
                rooms: [{ en: 'Kitchen', de: 'Küche' }],
            },
        );
        expect(helpers.getPassportName(item, 'de')).to.equal('Fenster');
        expect(helpers.getPassportName(item, 'fr')).to.equal('Window');
        expect(helpers.matchesPassport(item, 'küche', 'de')).to.equal(true);
        expect(helpers.matchesPassport(item, 'mccgq', 'de')).to.equal(true);
        expect(helpers.matchesPassport(item, 'cellar', 'de')).to.equal(false);
    });

    it('finds the passports of the devices behind an object', () => {
        const passports = [
            passport('1', 'ok', {}, { links: [{ id: 'a.0.x' }] }),
            passport('2', 'ok', {}, { links: [{ id: 'b.0.y' }] }),
        ];
        const find = targets => helpers.passportsOf({ passports, devices: [], targets }).map(item => item.id);
        expect(find(['b.0.y'])).to.deep.equal(['2']);
        expect(find([])).to.deep.equal([]);
        expect(find(undefined)).to.deep.equal([]);
    });

    it('does not move a day into the day before', () => {
        expect(helpers.today(new Date(2026, 0, 5, 0, 30))).to.equal('2026-01-05');
        expect(helpers.formatDate('2026-01-05', 'en-US')).to.equal('1/5/2026');
    });

    it('has the texts in all languages, with every error code of the adapter', () => {
        const dir = join(SRC, 'i18n');
        const en = Object.keys(JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8'))).filter(key =>
            key.startsWith('passport_'),
        );
        for (const file of readdirSync(dir).filter(name => name.endsWith('.json'))) {
            const texts = JSON.parse(readFileSync(join(dir, file), 'utf8'));
            expect(
                en.filter(key => !texts[key]),
                file,
            ).to.deep.equal([]);
        }
        const source = readFileSync(join(__dirname, '..', 'src', 'lib', 'passports.ts'), 'utf8');
        const codes = [...source.matchAll(/new PassportError\('(\w+)'/g)].map(match => match[1]);
        expect(codes).to.include('taken');
        // an unknown command is a mistake of a program, not of the user
        const missing = codes.filter(code => code !== 'unknown' && !en.includes(`passport_error_${code}`));
        expect(missing).to.deep.equal([]);
    });
});
