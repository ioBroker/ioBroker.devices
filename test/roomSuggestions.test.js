const { expect } = require('chai');
const loadSource = require('./loadSource');

const { findRoom, getRooms, normalize, saveRooms, suggestRooms, undoRooms } = loadSource(
    '../Components/helpers/roomSuggestions',
);

const template = (_id, en, de) => ({ _id, name: { en, de, it: `${en} it` }, icon: `icon-${_id}` });
const TEMPLATES = [
    template('living_room', 'Living room', 'Wohnzimmer'),
    template('bathroom', 'Bathroom', 'Badezimmer'),
    template('guest_bathroom', 'Guest bathroom', 'Gäste-WC'),
    template('guest_room', 'Guest room', 'Gästezimmer'),
    template('nursery', 'Nursery', 'Kinderzimmer'),
    template('kitchen', 'Kitchen', 'Küche'),
    template('laundry_room', 'Laundry room', 'Wäscheraum'),
    template('corridor', 'Corridor', 'Gang'),
    template('ground_floor', 'Ground floor', 'Erdgeschoss'),
];
const room = (id, name, members = []) => ({
    _id: `enum.rooms.${id}`,
    type: 'enum',
    common: { name, members },
    native: {},
});

const roomsOf = (enums, language = 'de') => getRooms(enums, TEMPLATES, language);
const find = (rooms, ...texts) => findRoom(texts, rooms)?.id.replace('enum.rooms.', '');

/** A socket that holds the objects and fails for the given ID */
function createSocket(objects, refuse) {
    return {
        objects,
        getObject: id => Promise.resolve(objects[id] ? structuredClone(objects[id]) : null),
        setObject(id, obj) {
            if (id === refuse) {
                return Promise.reject(new Error('permissionError'));
            }
            objects[id] = structuredClone(obj);
            return Promise.resolve();
        },
        delObject(id) {
            delete objects[id];
            return Promise.resolve();
        },
    };
}

describe('room suggestions', () => {
    it('compares words without umlauts, accents and signs', () => {
        expect(normalize('Gäste-WC')).to.equal('gaeste wc');
        expect(normalize('WohnzimmerLampe_2')).to.equal('wohnzimmer lampe 2');
        expect(normalize('Salón')).to.equal('salon');
        expect(normalize('Гостиная: люстра')).to.equal('гостиная люстра');
    });

    it('finds rooms that exist by their name in every language and by their ID', () => {
        const rooms = roomsOf([room('wohnen', { de: 'Wohnen', en: 'Lounge' }), room('atelier_1', 'Atelier')]);
        expect(find(rooms, 'Lampe Wohnen')).to.equal('wohnen');
        expect(find(rooms, 'Lounge light')).to.equal('wohnen');
        expect(find(rooms, 'atelier 1 heater')).to.equal('atelier_1');
    });

    it('finds compounds, but short names only as a word', () => {
        const rooms = roomsOf([]);
        expect(find(rooms, 'Wohnzimmerlampe')).to.equal('living_room');
        expect(find(rooms, 'Küchenlicht')).to.equal('kitchen');
        expect(find(rooms, 'Licht Küche')).to.equal('kitchen');
        expect(find(rooms, 'Bad Spiegel')).to.equal('bathroom');
        expect(find(rooms, 'Badge reader')).to.equal(undefined);
        expect(find(rooms, 'WZ Decke')).to.equal('living_room');
        // In the middle of a word it is something else
        expect(find(rooms, 'Zugangskontrolle')).to.equal(undefined);
    });

    it('prefers the longest name and the most exact text', () => {
        const rooms = roomsOf([room('kiz1', 'Kinderzimmer 1'), room('kiz2', 'Kinderzimmer 2'), room('kiz', 'Kinder')]);
        expect(find(rooms, 'Kinderzimmer 2 Lampe')).to.equal('kiz2');
        expect(find(rooms, 'Kinder Lampe')).to.equal('kiz');
        expect(find(rooms, 'Gäste-WC Licht')).to.equal('guest_bathroom');
        expect(find(rooms, 'Lampe', 'Küche', 'Wohnzimmer')).to.equal('kitchen');
        expect(find(rooms, 'Lampe', '')).to.equal(undefined);
    });

    it('does not suggest a new room for one that has another name', () => {
        const rooms = roomsOf([room('bad', 'Bad'), room('flur', 'Flur')]);
        expect(find(rooms, 'Badezimmer Heizung')).to.equal('bad');
        expect(find(rooms, 'Corridor light')).to.equal('flur');
        expect(rooms.some(({ id }) => id === 'enum.rooms.bathroom' || id === 'enum.rooms.corridor')).to.equal(false);
    });

    it('keeps two rooms of the same kind apart', () => {
        const rooms = roomsOf([room('bad', 'Bad'), room('badezimmer', 'Badezimmer')]);
        expect(find(rooms, 'Badezimmer Heizung')).to.equal('badezimmer');
        expect(find(rooms, 'Bad Heizung')).to.equal('bad');
    });

    it('offers the other templates after the existing rooms, in the language of the user', () => {
        const rooms = roomsOf([room('z', 'Zoo')]);
        expect(rooms[0]).to.include({ id: 'enum.rooms.z', name: 'Zoo' });
        expect(rooms[0]).to.not.have.property('template');
        expect(rooms.find(({ id }) => id === 'enum.rooms.kitchen')).to.deep.include({
            name: 'Küche',
            template: TEMPLATES[5],
        });
        // A floor is no room
        expect(rooms.some(({ id }) => id === 'enum.rooms.ground_floor')).to.equal(false);
        // Names in a third language are too often words with another meaning
        expect(find(rooms, 'Kitchen it')).to.equal('kitchen');
        expect(rooms.find(({ id }) => id === 'enum.rooms.kitchen').names).to.deep.equal(['kitchen', 'kueche']);
    });

    it('believes the room of the device behind an alias more than the name', () => {
        const rooms = roomsOf([room('wohnzimmer', 'Wohnzimmer'), room('office', 'Büro')]);
        const devices = [
            { id: 'a', texts: ['Wohnzimmer'], rooms: ['enum.rooms.office'] },
            { id: 'b', texts: ['Wohnzimmer'], rooms: ['enum.rooms.gone'] },
            { id: 'c', texts: ['Lampe'] },
        ];
        expect(suggestRooms(devices, rooms)).to.deep.equal({ a: 'enum.rooms.office', b: 'enum.rooms.wohnzimmer' });
    });

    describe('saving', () => {
        const KITCHEN = 'enum.rooms.kitchen';
        const LIVING = 'enum.rooms.living';
        const objects = () => ({ [LIVING]: room('living', 'Wohnzimmer', ['old']) });
        const wanted = { b: LIVING, a: LIVING, c: KITCHEN };

        it('adds the devices, creates missing rooms and takes it back', async () => {
            const db = objects();
            const socket = createSocket(db);
            const saved = await saveRooms(socket, wanted, roomsOf(Object.values(db)));
            expect(db[LIVING].common.members).to.deep.equal(['a', 'b', 'old']);
            expect(db[KITCHEN]).to.deep.include({ _id: KITCHEN, type: 'enum', native: {} });
            expect(db[KITCHEN].common).to.deep.equal({
                name: TEMPLATES[5].name,
                icon: 'icon-kitchen',
                members: ['c'],
            });
            expect(saved.created).to.deep.equal([KITCHEN]);

            expect(await undoRooms(socket, saved)).to.deep.equal([]);
            expect(db).to.deep.equal(objects());
        });

        it('keeps a created room if somebody has put something else into it', async () => {
            const db = objects();
            const socket = createSocket(db);
            const saved = await saveRooms(socket, wanted, roomsOf(Object.values(db)));
            db[KITCHEN].common.members.push('other');
            await undoRooms(socket, saved);
            expect(db[KITCHEN].common.members).to.deep.equal(['other']);
        });

        it('does not overwrite a room that was created meanwhile', async () => {
            const db = objects();
            const rooms = roomsOf(Object.values(db));
            db[KITCHEN] = room('kitchen', 'Kitchen of somebody', ['x']);
            const saved = await saveRooms(createSocket(db), wanted, rooms);
            expect(db[KITCHEN].common).to.deep.equal({ name: 'Kitchen of somebody', members: ['c', 'x'] });
            expect(saved.created).to.deep.equal([]);
        });

        it('changes nothing if a room cannot be written', async () => {
            const db = objects();
            const socket = createSocket(db, LIVING);
            let error;
            await saveRooms(socket, wanted, roomsOf(Object.values(db))).catch(e => (error = e));
            expect(error.message).to.include('permissionError');
            expect(db).to.deep.equal(objects());
        });
    });
});
