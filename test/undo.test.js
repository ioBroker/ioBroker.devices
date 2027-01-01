const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** The helper has no imports, so it is transpiled and loaded like in listFilter.test.js */
function load() {
    const file = join(__dirname, '..', 'src-admin', 'src', 'Components', 'helpers', 'undo.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { collectRemoved, restoreRemoved, removeCopy } = load();

const ENUMS = ['enum.functions.light', 'enum.rooms.kitchen', 'enum.rooms.living'];

function createObjects() {
    const list = [
        { _id: 'alias.0.House', type: 'folder', common: { name: 'House' }, native: {} },
        { _id: 'alias.0.House.Lamp', type: 'channel', common: { name: 'Lamp' }, native: {} },
        {
            _id: 'alias.0.House.Lamp.SET',
            type: 'state',
            common: { name: 'SET', custom: { 'history.0': { enabled: true } }, alias: { id: 'x.0.y' } },
            native: {},
        },
        // the name begins like the lamp, but it is another device
        { _id: 'alias.0.House.Lamp2', type: 'channel', common: { name: 'Lamp2' }, native: {} },
        { _id: 'alias.0.House.Lamp2.SET', type: 'state', common: { name: 'SET' }, native: {} },
        { _id: ENUMS[0], type: 'enum', common: { members: ['alias.0.House.Lamp', 'alias.0.House.Lamp2'] } },
        { _id: ENUMS[1], type: 'enum', common: { members: ['alias.0.House.Lamp.SET', 'hm.0.a'] } },
        { _id: ENUMS[2], type: 'enum', common: {} },
    ];
    return Object.fromEntries(list.map(o => [o._id, o]));
}

/** Like the server: deleted objects leave their enums */
function createSocket(objects) {
    const clone = o => (o ? JSON.parse(JSON.stringify(o)) : null);
    return {
        refused: [],
        written: [],
        getObject(id) {
            return Promise.resolve(clone(objects[id]));
        },
        setObject(id, obj) {
            if (this.refused.includes(id)) {
                return Promise.reject(new Error('permissionError'));
            }
            this.written.push(id);
            objects[id] = clone(obj);
            return Promise.resolve();
        },
        delObjects(root) {
            Object.keys(objects)
                .filter(id => id === root || id.startsWith(`${root}.`))
                .forEach(id => {
                    delete objects[id];
                    ENUMS.forEach(e => {
                        const { common } = objects[e];
                        if (common.members) {
                            common.members = common.members.filter(m => m !== id);
                        }
                    });
                });
            return Promise.resolve();
        },
    };
}

describe('Undo in the device list', () => {
    it('brings a deleted device back as it was', async () => {
        const objects = createObjects();
        const before = JSON.stringify(objects);
        const socket = createSocket(objects);
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp', ['alias.0.House.Lamp.SET']);
        expect(removed.objects.map(o => o._id)).to.deep.equal(['alias.0.House.Lamp', 'alias.0.House.Lamp.SET']);

        await socket.delObjects('alias.0.House.Lamp');
        expect(await restoreRemoved(socket, removed)).to.deep.equal([]);

        const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
        const expected = JSON.parse(before);
        expected[ENUMS[1]].common.members.sort();
        expect(sorted(objects)).to.deep.equal(sorted(expected));
    });

    it('brings a folder back with everything in it, the parents first', async () => {
        const objects = createObjects();
        const socket = createSocket(objects);
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House');
        await socket.delObjects('alias.0.House');
        await restoreRemoved(socket, removed);
        expect(socket.written.slice(0, 5)).to.deep.equal([
            'alias.0.House',
            'alias.0.House.Lamp',
            'alias.0.House.Lamp.SET',
            'alias.0.House.Lamp2',
            'alias.0.House.Lamp2.SET',
        ]);
        expect(objects[ENUMS[0]].common.members).to.have.members(['alias.0.House.Lamp', 'alias.0.House.Lamp2']);
    });

    it('notes down states of the device that lie outside of it', () => {
        const objects = createObjects();
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp', ['alias.0.House.Lamp2.SET', 'unknown']);
        expect(removed.objects.map(o => o._id)).to.include('alias.0.House.Lamp2.SET');
        expect(removed.objects).to.have.length(3);
    });

    it('is not touched by later changes of the known objects', () => {
        const objects = createObjects();
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp');
        objects['alias.0.House.Lamp'].common.name = 'changed';
        expect(removed.objects[0].common.name).to.equal('Lamp');
    });

    it('does not overwrite what exists again', async () => {
        const objects = createObjects();
        const socket = createSocket(objects);
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp');
        await socket.delObjects('alias.0.House.Lamp');
        objects['alias.0.House.Lamp'] = { _id: 'alias.0.House.Lamp', type: 'channel', common: { name: 'new' } };
        await restoreRemoved(socket, removed);
        expect(objects['alias.0.House.Lamp'].common.name).to.equal('new');
        expect(objects['alias.0.House.Lamp.SET']).to.be.an('object');
    });

    it('keeps the members an enum got in the meantime', async () => {
        const objects = createObjects();
        const socket = createSocket(objects);
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp');
        await socket.delObjects('alias.0.House.Lamp');
        objects[ENUMS[1]].common.members = ['hm.0.b'];
        await restoreRemoved(socket, removed);
        expect(objects[ENUMS[1]].common.members).to.deep.equal(['alias.0.House.Lamp.SET', 'hm.0.b']);
    });

    it('reports what could not be restored and goes on', async () => {
        const objects = createObjects();
        const socket = createSocket(objects);
        const removed = collectRemoved(objects, ENUMS, 'alias.0.House.Lamp');
        await socket.delObjects('alias.0.House.Lamp');
        socket.refused = ['alias.0.House.Lamp'];
        expect(await restoreRemoved(socket, removed)).to.deep.equal(['alias.0.House.Lamp']);
        expect(objects['alias.0.House.Lamp.SET']).to.be.an('object');
        // no member without an object
        expect(objects[ENUMS[0]].common.members).to.deep.equal(['alias.0.House.Lamp2']);
    });

    it('removes the copy of a move, but not a device with a similar name', async () => {
        const objects = createObjects();
        const socket = createSocket(objects);
        await removeCopy(socket, ENUMS, 'alias.0.House.Lamp');
        expect(objects).to.not.have.any.keys('alias.0.House.Lamp', 'alias.0.House.Lamp.SET');
        expect(objects).to.include.keys('alias.0.House.Lamp2', 'alias.0.House.Lamp2.SET');
        expect(objects[ENUMS[0]].common.members).to.deep.equal(['alias.0.House.Lamp2']);
        expect(objects[ENUMS[1]].common.members).to.deep.equal(['hm.0.a']);
    });
});
