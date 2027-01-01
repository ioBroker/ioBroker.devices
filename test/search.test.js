const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Pure logic without imports, transpiled and loaded here like `acl.ts` in acl.test.js. */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { searchTiles, isEmptySearch, isSameSearch, parseSearchQuery, toSearchQuery } = load('search');

const rooms = [
    { id: 'root', name: 'Home' },
    { id: 'ground', name: 'Erdgeschoss', parent: 'root' },
    { id: 'living', name: 'Wohnzimmer', parent: 'ground' },
    { id: 'kitchen', name: 'Küche', parent: 'ground' },
    { id: 'garden', name: 'Garten', parent: 'root' },
];
const tile = (id, roomId, name, kind = 'Licht', group = 'lights') => ({ id, roomId, name, kind, group });
const tiles = [
    tile('bell', 'root', 'Klingel', 'Taste', 'other'),
    tile('ceiling', 'living', 'Deckenlicht'),
    tile('cooker', 'living', 'Küchenlampe', 'Dimmer'),
    tile('window', 'living', 'Links', 'Fenstersensor', 'openings'),
    tile('spots', 'kitchen', 'Spots', 'Dimmer'),
    tile('door', 'kitchen', 'TuerSensor', 'Türsensor', 'openings'),
    tile('temp', 'kitchen', 'Temperatur', 'Temperatur', 'info'),
];

const find = (text, group = '', limit = 100) => searchTiles(rooms, tiles, { text, group }, limit);
const ids = result => result.rooms.flatMap(room => room.tileIds);

describe('search over all rooms', () => {
    it('finds nothing without a search', () => {
        assert.deepEqual(find('  '), { rooms: [], total: 0 });
        assert.equal(isEmptySearch({ text: ' ', group: '' }), true);
        assert.equal(isEmptySearch({ text: '', group: 'lights' }), false);
    });

    it('finds by name, kind and room, whatever the case', () => {
        assert.deepEqual(ids(find('decken')), ['ceiling']);
        assert.deepEqual(ids(find('FENSTERSENSOR')), ['window']);
        assert.deepEqual(ids(find('wohnzimmer')).sort(), ['ceiling', 'cooker', 'window']);
    });

    it('needs every word, in any order', () => {
        assert.deepEqual(ids(find('dimmer küche')), ['cooker', 'spots']);
        assert.deepEqual(ids(find('wohnzimmer  dimmer')), ['cooker']);
        assert.deepEqual(ids(find('dimmer garten')), []);
    });

    it('finds the devices of a floor', () => {
        assert.equal(find('erdgeschoss').total, 6);
        assert.deepEqual(find('erdgeschoss spots').rooms[0].path, ['Erdgeschoss', 'Küche']);
    });

    it('does not name the root, except for its own tiles', () => {
        assert.deepEqual(find('home').rooms, [{ roomId: 'root', path: ['Home'], tileIds: ['bell'] }]);
        assert.deepEqual(find('klingel').rooms[0].path, ['Home']);
    });

    it('knows both spellings of umlauts', () => {
        for (const text of ['küche spots', 'kueche spots', 'kuche spots', 'KU\u0308CHE spots']) {
            assert.deepEqual(ids(find(text)), ['spots'], text);
        }
        assert.deepEqual(ids(find('tür')), ['door']);
        assert.deepEqual(ids(find('tuer')), ['door']);
        const street = [tile('street', 'garden', 'Straße')];
        for (const text of ['strasse', 'straße', 'STRASSE']) {
            assert.equal(searchTiles(rooms, street, { text, group: '' }, 9).total, 1, text);
        }
    });

    it('knows other marks and alphabets', () => {
        const other = [tile('cafe', 'garden', 'Café'), tile('light', 'garden', 'Свет у двери')];
        assert.deepEqual(ids(searchTiles(rooms, other, { text: 'cafe', group: '' }, 9)), ['cafe']);
        assert.deepEqual(ids(searchTiles(rooms, other, { text: 'café', group: '' }, 9)), ['cafe']);
        assert.deepEqual(ids(searchTiles(rooms, other, { text: 'СВЕТ', group: '' }, 9)), ['light']);
    });

    it('shows a found room first, also one without tiles', () => {
        assert.deepEqual(
            find('küche').rooms.map(room => room.roomId),
            ['kitchen', 'living'],
        );
        assert.deepEqual(find('garten'), {
            rooms: [{ roomId: 'garden', path: ['Garten'], tileIds: [] }],
            total: 0,
        });
    });

    it('prefers the name to the kind and the beginning of a word to its middle', () => {
        const some = [
            tile('kind', 'garden', 'Alpha', 'Lampe'),
            tile('middle', 'garden', 'Stehlampe'),
            tile('start', 'garden', 'Rote Lampe'),
        ];
        assert.deepEqual(ids(searchTiles(rooms, some, { text: 'lampe', group: '' }, 9)), ['start', 'middle', 'kind']);
    });

    it('shows a whole group or searches in it', () => {
        assert.deepEqual(ids(find('', 'openings')).sort(), ['door', 'window']);
        assert.deepEqual(ids(find('küche', 'openings')), ['door']);
        assert.deepEqual(find('garten', 'openings').rooms, []);
    });

    it('keeps the limit and counts all', () => {
        const result = find('erdgeschoss', '', 4);
        assert.equal(ids(result).length, 4);
        assert.equal(result.total, 6);
        assert.ok(result.rooms.every(room => room.tileIds.length || room.roomId === 'ground'));
    });

    it('leaves out tiles of unknown rooms and survives a circle of rooms', () => {
        assert.equal(searchTiles(rooms, [tile('x', 'gone', 'Lost')], { text: 'lost', group: '' }, 9).total, 0);
        const circle = [
            { id: 'a', name: 'A', parent: 'b' },
            { id: 'b', name: 'B', parent: 'a' },
        ];
        assert.equal(searchTiles(circle, [tile('x', 'a', 'Lost')], { text: 'lost', group: '' }, 9).total, 1);
    });

    it('is kept in the hash', () => {
        for (const search of [
            { text: '', group: '' },
            { text: 'Licht & Küche + 1=?', group: 'openings' },
        ]) {
            assert.deepEqual(parseSearchQuery(new URLSearchParams(toSearchQuery(search))), search);
        }
        assert.equal(parseSearchQuery(new URLSearchParams('dialog=x')), null);
    });

    it('compares two searches', () => {
        assert.equal(isSameSearch(null, null), true);
        assert.equal(isSameSearch(null, { text: '', group: '' }), false);
        assert.equal(isSameSearch({ text: 'a', group: '' }, { text: 'a', group: '' }), true);
        assert.equal(isSameSearch({ text: 'a', group: '' }, { text: 'a', group: 'info' }), false);
    });
});
