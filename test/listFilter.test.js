const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** The filter has only type imports, so it is transpiled and loaded like in passportForm.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', 'listFilter.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { applyListFilter } = load();

const folder = (id, parent = null, title = id.split('.').pop()) => ({ id, parent, title, type: 'folder' });
const channel = (id, parent = null, title = id.split('.').pop()) => ({ id, parent, title, type: 'channel' });
const device = (channelId, type, room) => ({ channelId, type, rooms: room ? [room] : [], functions: [] });

const NATIVE = 'alias.0.automatically_detected';

const list = () => [
    folder('alias.0.House'),
    folder('alias.0.House.Ground', 'alias.0.House'),
    channel('alias.0.House.Ground.Lamp', 'alias.0.House.Ground'),
    channel('alias.0.House.Ground.Blind', 'alias.0.House.Ground'),
    folder('alias.0.Garden'),
    channel('alias.0.Garden.Lamp', 'alias.0.Garden'),
    folder('alias.0.Empty'),
    folder(NATIVE),
    folder(`${NATIVE}.hm-rpc-0`, NATIVE),
    // a detected device keeps its own ID, only the parent is made up
    channel('hm-rpc.0.ABC.1', `${NATIVE}.hm-rpc-0`, 'Window'),
];

const devices = [
    device('alias.0.House.Ground.Lamp', 'light', 'enum.rooms.living'),
    device('alias.0.House.Ground.Blind', 'blind', 'enum.rooms.living'),
    device('alias.0.Garden.Lamp', 'light', 'enum.rooms.garden'),
    device('hm-rpc.0.ABC.1', 'info'),
];

function run(filter, items = list()) {
    applyListFilter(items, devices, { func: '', room: '', type: '', text: '', noInfo: false, ...filter });
    const ids = test => items.filter(test).map(item => item.id);
    return {
        items: Object.fromEntries(items.map(item => [item.id, item])),
        // what `renderOneItem` puts into the table if all folders are open
        shown: ids(item => item.visible || item.hasVisibleChildren),
        opened: ids(item => item.opensForSearch),
    };
}

describe('filter of the device list', () => {
    it('shows everything and opens nothing without a filter', () => {
        const { shown, opened, items } = run({});
        expect(shown).to.have.length(list().length);
        expect(opened).to.deep.equal([]);
        expect(items['alias.0.House.Ground'].hasVisibleChildren).to.equal(2);
    });

    it('finds a device at any depth and opens the way to it', () => {
        const { shown, opened, items } = run({ text: 'lamp' });
        const way = ['alias.0.House', 'alias.0.House.Ground', 'alias.0.Garden'];
        expect(shown).to.have.members([...way, 'alias.0.House.Ground.Lamp', 'alias.0.Garden.Lamp']);
        expect(opened).to.have.members(way);
        // the folders are only the way to the hit
        expect(items['alias.0.House'].visible).to.equal(false);
        expect(items['alias.0.House'].hasVisibleChildren).to.equal(1);
    });

    it('does not open a folder that is a hit itself, but shows what is in it', () => {
        const { shown, opened } = run({ text: 'ground' });
        expect(opened).to.deep.equal(['alias.0.House']);
        expect(shown).to.include('alias.0.House.Ground.Blind');
    });

    it('finds a detected device by its name and by its ID', () => {
        const way = [NATIVE, `${NATIVE}.hm-rpc-0`];
        expect(run({ text: 'window' }).opened).to.deep.equal(way);
        expect(run({ text: 'abc' }).opened).to.deep.equal(way);
    });

    it('hides empty folders with the filters for room and type, and opens nothing for them', () => {
        const { shown, opened } = run({ room: 'enum.rooms.garden' });
        expect(shown).to.deep.equal(['alias.0.Garden', 'alias.0.Garden.Lamp']);
        expect(opened).to.deep.equal([]);
        expect(run({ type: 'blind' }).shown).to.have.members([
            'alias.0.House',
            'alias.0.House.Ground',
            'alias.0.House.Ground.Blind',
        ]);
    });

    it('combines the text with the other filters', () => {
        expect(run({ text: 'lamp', room: 'enum.rooms.living' }).shown).to.have.members([
            'alias.0.House',
            'alias.0.House.Ground',
            'alias.0.House.Ground.Lamp',
        ]);
    });

    it('hides info devices, but keeps the empty folders if nothing else is filtered', () => {
        const { shown } = run({ noInfo: true });
        expect(shown).to.not.include('hm-rpc.0.ABC.1');
        expect(shown).to.include('alias.0.Empty');
    });

    it('shows a device that contains the hit', () => {
        const items = [
            { ...folder('alias.0.Plug'), type: 'device' },
            channel('alias.0.Plug.Outlet', 'alias.0.Plug'),
        ];
        const { shown, opened } = run({ text: 'outlet' }, items);
        expect(shown).to.deep.equal(['alias.0.Plug', 'alias.0.Plug.Outlet']);
        expect(opened).to.deep.equal(['alias.0.Plug']);
    });

    it('starts from scratch when the filter changes', () => {
        const items = list();
        run({ text: 'lamp' }, items);
        const { shown, opened } = run({}, items);
        expect(shown).to.have.length(items.length);
        expect(opened).to.deep.equal([]);
    });
});
