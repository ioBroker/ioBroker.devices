const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Only type imports, so the files can be loaded like in listFilter.test.js */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { getNoGroupId, getRowId, groupListItems, isGroupId, moveToGroup, setAllExpanded, undoMove } = load('listGroups');
const { applyListFilter } = load('listFilter');

const NO_ROOM = getNoGroupId('room');
const LIVING = 'enum.rooms.living';
const GROUND = 'enum.rooms.ground';
const KITCHEN = 'enum.rooms.ground.kitchen';
const LIGHT = 'enum.functions.light';

const item = (id, title, type = 'channel') => ({ id, title, type, depth: 2, parent: 'alias.0.X' });
const device = (channelId, type, rooms = [], functions = []) => ({ channelId, type, rooms, functions });

const listItems = [
    item('alias.0.X', 'X', 'folder'),
    item('alias.0.X.Lamp10', 'Lamp 10'),
    item('alias.0.X.Lamp2', 'Lamp 2'),
    item('alias.0.X.Both', 'Speaker'),
    item('hm.0.Window', 'Window', 'folder'),
    item('alias.0.X.Nothing', 'not a device'),
];
const devices = [
    device('alias.0.X.Lamp10', 'light', [LIVING], [LIGHT]),
    device('alias.0.X.Lamp2', 'light', [LIVING], [LIGHT]),
    device('alias.0.X.Both', 'media', [LIVING, KITCHEN]),
    device('hm.0.Window', 'info', ['enum.rooms.deleted']),
];
const rooms = [
    { id: LIVING, title: 'Living room' },
    { id: KITCHEN, title: 'Kitchen', color: '#f00' },
    { id: GROUND, title: 'Ground floor' },
    { id: 'enum.rooms.empty', title: 'Attic' },
];
const byRoom = () => groupListItems(listItems, devices, 'room', rooms, 'Without room');
const tree = (items, parent = null) =>
    items.filter(i => i.parent === parent).map(i => (i.type === 'folder' ? [i.title, tree(items, i.id)] : i.title));

describe('device list by room, function and type', () => {
    it('shows every device in all of its rooms, and rooms in rooms', () => {
        const items = byRoom();
        expect(tree(items)).to.deep.equal([
            ['Attic', []],
            ['Ground floor', [['Kitchen', ['Speaker']]]],
            ['Living room', ['Lamp 2', 'Lamp 10', 'Speaker']],
            ['Without room', ['Window']],
        ]);
        const kitchen = items.find(i => i.id === KITCHEN);
        expect(kitchen).to.deep.include({ depth: 2, color: '#f00', noEdit: true });
        expect(items.filter(i => i.id === 'alias.0.X.Both').map(i => i.depth)).to.deep.equal([2, 3]);
        // the lines by folder are not changed
        expect(listItems.every(i => !i.groupId)).to.equal(true);
    });

    it('has a different ID for every line', () => {
        const ids = byRoom().map(getRowId);
        expect(new Set(ids).size).to.equal(ids.length);
        expect(getRowId(listItems[1])).to.equal('alias.0.X.Lamp10');
        expect([LIVING, NO_ROOM, 'group:type:light'].every(isGroupId)).to.equal(true);
        expect(['alias.0.X', 'group.0.device', ''].some(isGroupId)).to.equal(false);
    });

    it('counts the room of the channel or datapoint of a device, but tells that it is not its own', () => {
        const list = [item('hm.0.Dev.1', 'Relay'), item('hm.0.Dev2.1', 'Sensor'), item('hm.0.Dev.10', 'Other')];
        const found = list.map(({ id }) => device(id, 'light', id === 'hm.0.Dev.10' ? [KITCHEN] : []));
        const enums = [
            { id: LIVING, title: 'Living room', members: ['hm.0.Dev', 'hm.0'] },
            { id: KITCHEN, title: 'Kitchen', members: ['hm.0.Dev.10', 'hm.0.Dev2.1.LEVEL.x'] },
        ];
        const items = groupListItems(list, found, 'room', enums, 'Without room');
        expect(tree(items)).to.deep.equal([
            ['Kitchen', ['Other', 'Sensor']],
            ['Living room', ['Other', 'Relay']],
        ]);
        const members = items.filter(i => i.groupId).map(i => [i.title, i.groupId, i.groupMember]);
        expect(members).to.have.deep.members([
            ['Other', KITCHEN, undefined],
            ['Other', LIVING, 'hm.0.Dev'],
            ['Relay', LIVING, 'hm.0.Dev'],
            ['Sensor', KITCHEN, 'hm.0.Dev2.1.LEVEL.x'],
        ]);
        applyListFilter(items, found, { func: '', room: LIVING, type: '', text: '', noInfo: false });
        expect(tree(items.filter(i => i.visible || i.hasVisibleChildren))).to.deep.equal([
            ['Living room', ['Other', 'Relay']],
        ]);
    });

    it('groups by type and by function', () => {
        const types = ['light', 'media', 'info'].map(type => ({ id: `group:type:${type}`, title: type }));
        expect(tree(groupListItems(listItems, devices, 'type', types, ''))).to.deep.equal([
            ['info', ['Window']],
            ['light', ['Lamp 2', 'Lamp 10']],
            ['media', ['Speaker']],
        ]);
        expect(tree(groupListItems(listItems, devices, 'func', [{ id: LIGHT, title: 'Light' }], 'None'))).to.deep.equal(
            [
                ['Light', ['Lamp 2', 'Lamp 10']],
                ['None', ['Speaker', 'Window']],
            ],
        );
    });

    describe('with a filter', () => {
        const run = (filter, items = byRoom()) => {
            applyListFilter(items, devices, { func: '', room: '', type: '', text: '', noInfo: false, ...filter });
            const shown = items.filter(i => i.visible || i.hasVisibleChildren);
            return { shown: tree(shown), opened: shown.filter(i => i.opensForSearch).map(i => i.title) };
        };

        it('shows only the chosen room, also for a device in two rooms', () => {
            expect(run({ room: KITCHEN }).shown).to.deep.equal([['Ground floor', [['Kitchen', ['Speaker']]]]]);
            expect(run({ func: LIGHT }).shown).to.deep.equal([['Living room', ['Lamp 2', 'Lamp 10']]]);
        });

        it('finds the devices of a room by its name, but opens a room only for a hit in it', () => {
            const living = run({ text: 'living' });
            expect(living.shown).to.deep.equal([['Living room', ['Lamp 2', 'Lamp 10', 'Speaker']]]);
            expect(living.opened).to.deep.equal([]);
            // the name of the floor counts for the rooms on it
            expect(run({ text: 'ground' }).shown).to.deep.equal([['Ground floor', [['Kitchen', ['Speaker']]]]]);
            const speaker = run({ text: 'speak' });
            expect(speaker.opened).to.have.members(['Ground floor', 'Kitchen', 'Living room']);
        });

        it('keeps empty rooms, but no empty group that is only made up', () => {
            const { shown } = run({ noInfo: true });
            expect(shown.map(([title]) => title)).to.deep.equal(['Attic', 'Ground floor', 'Living room']);
        });
    });

    it('opens and closes all groups without touching the other views', () => {
        expect(NO_ROOM).to.not.equal(getNoGroupId('func'));
        const items = byRoom();
        const open = setAllExpanded(['alias.0.X', LIGHT], items, 'room', true);
        expect(open).to.have.members(['alias.0.X', LIGHT, GROUND, KITCHEN, LIVING, NO_ROOM]);
        expect(setAllExpanded(open, items, 'room', false)).to.have.members(['alias.0.X', LIGHT]);
        expect(setAllExpanded(['alias.0.gone', LIGHT], listItems, 'folder', true)).to.have.members([
            'alias.0.X',
            LIGHT,
        ]);
    });

    describe('moving a device to another room', () => {
        const connect = (objects, locked) => ({
            getObject: async id => (objects[id] ? structuredClone(objects[id]) : null),
            setObject: async (id, obj) => {
                if (id === locked) {
                    throw new Error('permissionError');
                }
                objects[id] = obj;
            },
        });
        const world = () => ({
            [LIVING]: { common: { name: 'Living', members: ['a.0.lamp', 'a.0.lamp.on', 'b.0.x'] } },
            [KITCHEN]: { common: { name: 'Kitchen' } },
        });
        const members = objects => [objects[LIVING].common.members, objects[KITCHEN].common.members];

        it('takes the device and its main state out of the old room, and back', async () => {
            const objects = world();
            const socket = connect(objects);
            const changes = await moveToGroup(socket, 'a.0.lamp', 'a.0.lamp.on', LIVING, KITCHEN);
            expect(members(objects)).to.deep.equal([['b.0.x'], ['a.0.lamp']]);
            expect(objects[KITCHEN].common.name).to.equal('Kitchen');
            expect(await undoMove(socket, changes)).to.deep.equal([]);
            expect(members(objects)).to.deep.equal([['a.0.lamp', 'a.0.lamp.on', 'b.0.x'], []]);
        });

        it('only adds or only removes for the devices without a room', async () => {
            const objects = world();
            await moveToGroup(connect(objects), 'c.0.new', undefined, NO_ROOM, KITCHEN);
            expect(members(objects)).to.deep.equal([['a.0.lamp', 'a.0.lamp.on', 'b.0.x'], ['c.0.new']]);
            await moveToGroup(connect(objects), 'b.0.x', 'b.0.x', LIVING, NO_ROOM);
            expect(members(objects)).to.deep.equal([['a.0.lamp', 'a.0.lamp.on'], ['c.0.new']]);
        });

        it('does not take away what was in the new room before', async () => {
            const objects = world();
            objects[KITCHEN].common.members = ['a.0.lamp'];
            const socket = connect(objects);
            await undoMove(socket, await moveToGroup(socket, 'a.0.lamp', undefined, LIVING, KITCHEN));
            expect(members(objects)).to.deep.equal([['a.0.lamp', 'a.0.lamp.on', 'b.0.x'], ['a.0.lamp']]);
        });

        it('leaves everything as it was if one of the rooms cannot be changed', async () => {
            const objects = world();
            const error = await moveToGroup(connect(objects, LIVING), 'a.0.lamp', undefined, LIVING, KITCHEN).catch(
                e => e,
            );
            expect(error.message).to.equal('permissionError');
            expect(members(objects)).to.deep.equal([['a.0.lamp', 'a.0.lamp.on', 'b.0.x'], []]);
        });
    });
});
