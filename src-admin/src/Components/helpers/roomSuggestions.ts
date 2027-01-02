import { changeGroups, undoMove, type GroupSocket, type MemberChange } from './listGroups';

/**
 * Suggests the room of a device by its name (pure logic). The idea and the first version are from ioBroker.smartvis,
 * see "Third-party notices" in the README.
 */

/** A device that is in no room, as the backend answers `rooms:devicesWithout`. Twin of `src/lib/devicesWithoutRoom.ts` */
export interface DeviceWithoutRoom {
    /** The object that has to be added to the room */
    id: string;
    name: string;
    type: string;
    /** What could tell the room, the most exact text first */
    texts: string[];
    /** An alias: the rooms of the device behind it */
    rooms?: string[];
    /** The widgets know it already, as it has a function or is an alias */
    known: boolean;
}

export interface RoomSearchResult {
    devices: DeviceWithoutRoom[];
    /** So many devices the GUI would show in addition if it showed new devices by itself */
    hidden: number;
}

/** A room as a template, `getClassicIconTemplates('rooms')` has them */
export interface RoomTemplate {
    _id: string;
    name: ioBroker.StringOrTranslated;
    icon?: string;
}

/** A room that a device can be put into */
export interface Room {
    /** ID of the enum */
    id: string;
    name: string;
    icon?: string;
    /** What the room may be called in the name of a device, normalized */
    names: string[];
    /** It does not exist yet and would be created from this template */
    template?: RoomTemplate;
}

/** No rooms of a home, or words that mean something else in the name of a device ("Chamber" is "Camera" in Italian) */
const SKIPPED_TEMPLATES = ['chamber', 'rear_wall', 'gallery', 'hall', 'second_floor', 'ground_floor', 'upstairs'];

/** Other words for a room. Short ones are only found as a word of their own */
const OTHER_NAMES: Record<string, string[]> = {
    living_room: ['Wohnraum', 'Stube', 'WZ', 'Lounge', 'Гостиная', 'Зал'],
    bedroom: ['SZ'],
    nursery: ['KiZi', 'KiZ', 'Kids room', 'Children'],
    bathroom: ['Bad', 'Bath'],
    guest_bathroom: ['Gäste Bad', 'Guest WC'],
    corridor: ['Flur', 'Diele', 'Hallway'],
    laundry_room: ['HWR', 'Waschküche', 'Utility room', 'Laundry'],
    workspace: ['Study', 'Home office'],
    attic: ['Dachboden', 'Loft'],
    stairwell: ['Stairs'],
    dining_room: ['Dining'],
    terrace: ['Patio'],
    garden: ['Yard', 'Backyard'],
};

/** Below this length "Bad" would be found in "Badge" */
const MIN_COMPOUND = 4;

const HAN = /\p{Script=Han}/u;

/** For comparing: lower case, without accents and umlauts, words separated by one space; also of "WohnzimmerLampe" */
export function normalize(text: string): string {
    return text
        .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

const getNames = (name: ioBroker.StringOrTranslated | undefined, languages?: string[]): string[] =>
    !name
        ? []
        : typeof name === 'string'
          ? [name]
          : Object.entries(name)
                .filter(([language]) => !languages || languages.includes(language))
                .map(([, text]) => text);

const getText = (name: ioBroker.StringOrTranslated | undefined, language: string): string =>
    (typeof name === 'object' ? name[language as ioBroker.Languages] || name.en : name) || '';

const unique = (names: string[]): string[] => [...new Set(names.map(normalize).filter(Boolean))];

/**
 * The rooms of this system, and after them those that could be created
 *
 * @param enums The rooms that exist
 * @param templates Templates for new rooms
 * @param language Language of the system: the names of devices are in it or in English
 */
export function getRooms(enums: ioBroker.EnumObject[], templates: RoomTemplate[], language: string): Room[] {
    const known = templates
        .filter(({ _id }) => !SKIPPED_TEMPLATES.includes(_id))
        .map(template => ({
            template,
            names: unique([...getNames(template.name, [language, 'en']), ...(OTHER_NAMES[template._id] || [])]),
        }));

    const existing: Room[] = enums
        .filter(({ _id }) => _id.startsWith('enum.rooms.'))
        .map(({ _id, common }) => {
            const lastPart = _id.split('.').pop() || '';
            return {
                id: _id,
                name: getText(common?.name, language) || lastPart,
                icon: common?.icon,
                names: unique([...getNames(common?.name), lastPart.replace(/_/g, ' ')]),
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    const taken = new Set(existing.flatMap(({ names }) => names));
    const created: Room[] = [];
    for (const { template, names } of known) {
        // "Bad" exists, so a "Badezimmer" is the same room and not a new one
        const same = existing.filter(room => room.names.some(name => names.includes(name)));
        if (same.length) {
            // Of two rooms, like "Bad" and "Bath", none may take the names of the other
            same[0].names = [
                ...same[0].names,
                ...names.filter(name => !taken.has(name) && !same[0].names.includes(name)),
            ];
            names.forEach(name => taken.add(name));
        } else if (!existing.some(room => room.id === `enum.rooms.${template._id}`)) {
            created.push({
                id: `enum.rooms.${template._id}`,
                name: getText(template.name, language) || template._id,
                icon: template.icon,
                names: names.filter(name => !taken.has(name)),
                template,
            });
        }
    }
    return [...existing, ...created.sort((a, b) => a.name.localeCompare(b.name))];
}

function isIn(text: string, name: string): boolean {
    if (HAN.test(name)) {
        // No spaces between the words
        return text.includes(name);
    }
    return (
        ` ${text} `.includes(` ${name} `) ||
        // "Wohnzimmerlampe"
        (name.length >= MIN_COMPOUND && !name.includes(' ') && ` ${text}`.includes(` ${name}`))
    );
}

/**
 * The room that is named in one of the texts. The first text with a room counts, and in it the longest name:
 * "Gästezimmer" and not "Gäste", "Kinderzimmer 2" and not "Kinderzimmer". A room that exists goes before a new one.
 *
 * @param texts What could tell the room
 * @param rooms The result of `getRooms`
 */
export function findRoom(texts: string[], rooms: Room[]): Room | undefined {
    for (const text of texts.map(normalize)) {
        let best: { room: Room; length: number } | undefined;
        for (const room of text ? rooms : []) {
            for (const name of room.names) {
                if (name.length > (best?.length || 0) && isIn(text, name)) {
                    best = { room, length: name.length };
                }
            }
        }
        if (best) {
            return best.room;
        }
    }
    return undefined;
}

/**
 * The suggested room of every device, only for those with a suggestion
 *
 * @param devices The devices without a room
 * @param rooms The result of `getRooms`
 * @returns ID of the device -> ID of the room
 */
export function suggestRooms(devices: DeviceWithoutRoom[], rooms: Room[]): Record<string, string> {
    const result: Record<string, string> = {};
    for (const { id, texts, rooms: sourceRooms } of devices) {
        // The room of the device behind an alias is a fact, its name only a hint
        const room = rooms.find(item => sourceRooms?.includes(item.id)) || findRoom(texts, rooms);
        if (room) {
            result[id] = room.id;
        }
    }
    return result;
}

export interface RoomSocket extends GroupSocket {
    delObject: (id: string) => Promise<unknown>;
}

export interface SavedRooms {
    changes: MemberChange[];
    /** IDs of the rooms that were created */
    created: string[];
}

/** Delete the rooms that were just created, if nobody has put something into them */
async function removeCreated(socket: RoomSocket, created: string[]): Promise<string[]> {
    const failed: string[] = [];
    for (const id of created) {
        try {
            const obj = (await socket.getObject(id)) as ioBroker.EnumObject | null | undefined;
            if (obj && !obj.common.members?.length) {
                await socket.delObject(id);
            }
        } catch (e: unknown) {
            console.error(`Cannot delete ${id}: ${e as Error}`);
            failed.push(id);
        }
    }
    return failed;
}

/**
 * Put devices into rooms and create the rooms that do not exist. If something fails, nothing is changed.
 *
 * @param socket Connection to ioBroker
 * @param wanted ID of the device -> ID of the room
 * @param rooms The result of `getRooms`
 * @returns what was changed, for `undoRooms`
 */
export async function saveRooms(
    socket: RoomSocket,
    wanted: Record<string, string>,
    rooms: Room[],
): Promise<SavedRooms> {
    const members = new Map<string, string[]>();
    for (const [deviceId, roomId] of Object.entries(wanted)) {
        members.set(roomId, [...(members.get(roomId) || []), deviceId]);
    }

    const created: string[] = [];
    try {
        for (const id of members.keys()) {
            const template = rooms.find(room => room.id === id)?.template;
            // Somebody else may have created it meanwhile
            if (template && !(await socket.getObject(id))) {
                await socket.setObject(id, {
                    _id: id,
                    type: 'enum',
                    common: { name: template.name, icon: template.icon, members: [] },
                    native: {},
                });
                created.push(id);
            }
        }
        const changes = await changeGroups(
            socket,
            [...members].map(([id, added]) => ({ id, added, removed: [] })),
        );
        return { changes, created };
    } catch (e: unknown) {
        await removeCreated(socket, created);
        throw e;
    }
}

/** Take `saveRooms` back; returns the rooms that could not be changed */
export async function undoRooms(socket: RoomSocket, { changes, created }: SavedRooms): Promise<string[]> {
    const failed = await undoMove(socket, changes);
    return [...failed, ...(await removeCreated(socket, created))];
}
