/**
 * The search over all rooms of the widget GUI: what is found and in which order.
 *
 * Pure logic without imports, so `test/search.test.js` can load it without React or the bundler. The page with the
 * results is `SearchPage.tsx`.
 */

/** What is searched for, kept in the hash of the page */
export interface SearchRequest {
    text: string;
    /** Only the tiles of this group, see `GROUP_ORDER` in `groupUtils.ts`. Empty for all */
    group: string;
}

/** A room or another category that the user may see */
export interface SearchRoom {
    id: string;
    name: string;
    /** Only the root has none */
    parent?: string;
}

/** A tile that the user may see */
export interface SearchTile {
    id: string;
    /** The category it is shown in */
    roomId: string;
    name: string;
    /** What it is, in the language of the user, e.g. "Dimmer" */
    kind: string;
    group: string;
}

export interface RoomHits {
    roomId: string;
    /** Name of the room after the names of the places around it, e.g. ['Ground floor', 'Kitchen'] */
    path: string[];
    /** The found tiles; empty if only the room itself was found */
    tileIds: string[];
}

export interface SearchResult {
    rooms: RoomHits[];
    /** Number of all found tiles, also of those beyond the limit */
    total: number;
}

/** Guard against a cyclic `parent` chain in broken configurations */
const MAX_DEPTH = 32;

/** The kind of the hit, the best first */
const SCORE = { room: 5, nameStart: 4, name: 3, kind: 2, path: 1 } as const;

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const UMLAUT = /[äöüß]/;

const removeMarks = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** A text to search in. Many devices are called "Kueche" or "Tuer", others "Küche" or "Tür" */
interface Haystack {
    /** "kueche" */
    spelled: string;
    /** "kuche" */
    plain: string;
}

function toHaystack(text: string): Haystack {
    const lower = text.normalize('NFC').toLowerCase();
    return {
        spelled: removeMarks(lower.replace(/[äöüß]/g, char => UMLAUTS[char])),
        plain: removeMarks(lower.replace(/ß/g, 'ss')),
    };
}

interface Word {
    spelled: string;
    /** Whoever types "tür" does not mean "Temperatur" */
    hasUmlaut: boolean;
}

function toWords(text: string): Word[] {
    return text
        .normalize('NFC')
        .toLowerCase()
        .split(/\s+/)
        .filter(word => word)
        .map(word => ({ spelled: toHaystack(word).spelled, hasUmlaut: UMLAUT.test(word) }));
}

/** 0 if the word is not in the text, 2 at the beginning of a word of the text, 1 elsewhere */
function findWord({ spelled, plain }: Haystack, word: Word): 0 | 1 | 2 {
    let result: 0 | 1 = 0;
    for (const text of word.hasUmlaut ? [spelled] : [spelled, plain]) {
        for (let i = text.indexOf(word.spelled); i >= 0; i = text.indexOf(word.spelled, i + 1)) {
            if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1])) {
                return 2;
            }
            result = 1;
        }
    }
    return result;
}

/** True if there is nothing to search for yet */
export const isEmptySearch = (search: SearchRequest): boolean => !search.text.trim() && !search.group;

/**
 * Find tiles by their name, their kind and their room. Every word has to fit somewhere, so "light kitchen" finds the
 * lights of the kitchen.
 *
 * @param rooms The rooms the user may see
 * @param tiles The tiles the user may see
 * @param search What is searched for
 * @param limit So many tiles at most
 * @returns The hits by room, the best room first
 */
export function searchTiles(
    rooms: SearchRoom[],
    tiles: SearchTile[],
    search: SearchRequest,
    limit: number,
): SearchResult {
    if (isEmptySearch(search)) {
        return { rooms: [], total: 0 };
    }
    const words = toWords(search.text);

    const roomById = new Map(rooms.map(room => [room.id, room]));
    const getPath = (room: SearchRoom): string[] => {
        const path = [room.name];
        let current = room.parent ? roomById.get(room.parent) : undefined;
        // The root is around everything, so it says nothing
        for (let depth = 0; current?.parent && depth < MAX_DEPTH; depth++) {
            path.unshift(current.name);
            current = roomById.get(current.parent);
        }
        return path;
    };

    interface Found {
        room: SearchRoom;
        path: string[];
        pathText: Haystack;
        score: number;
        hits: { id: string; score: number }[];
    }
    const found = new Map<string, Found>();
    for (const room of rooms) {
        const path = getPath(room);
        const name = toHaystack(room.name);
        // With a group only tiles are of interest
        const itself = !search.group && words.length > 0 && words.every(word => findWord(name, word));
        found.set(room.id, {
            room,
            path,
            pathText: toHaystack(path.join(' ')),
            score: itself ? SCORE.room * words.length : 0,
            hits: [],
        });
    }

    let total = 0;
    for (const tile of tiles) {
        const room = found.get(tile.roomId);
        if (!room || (search.group && tile.group !== search.group)) {
            continue;
        }
        const name = toHaystack(tile.name);
        const kind = toHaystack(tile.kind);
        let score = 0;
        const fits = words.every(word => {
            const inName = findWord(name, word);
            const points = inName
                ? inName === 2
                    ? SCORE.nameStart
                    : SCORE.name
                : findWord(kind, word)
                  ? SCORE.kind
                  : findWord(room.pathText, word)
                    ? SCORE.path
                    : 0;
            score += points;
            return points > 0;
        });
        if (fits) {
            total++;
            room.hits.push({ id: tile.id, score });
            room.score = Math.max(room.score, score);
        }
    }

    // Sorting is stable: equal ones stay in the order of the GUI
    const sorted = [...found.values()]
        .filter(({ score, hits }) => score || hits.length)
        .sort((a, b) => b.score - a.score);

    const result: RoomHits[] = [];
    let left = limit;
    for (const { room, path, hits } of sorted) {
        const tileIds = [...hits]
            .sort((a, b) => b.score - a.score)
            .slice(0, left)
            .map(({ id }) => id);
        left -= tileIds.length;
        if (tileIds.length || !hits.length) {
            result.push({ roomId: room.id, path, tileIds });
        }
    }
    return { rooms: result, total };
}

/** The part of the hash with the search, e.g. `search=light&group=lights` */
export const toSearchQuery = ({ text, group }: SearchRequest): string =>
    `search=${encodeURIComponent(text)}${group ? `&group=${encodeURIComponent(group)}` : ''}`;

/**
 * Read the search from the query in the hash
 *
 * @param query The query
 * @returns The search, or null if the page shows a room
 */
export function parseSearchQuery(query: URLSearchParams): SearchRequest | null {
    const text = query.get('search');
    return text === null ? null : { text, group: query.get('group') || '' };
}

export const isSameSearch = (a: SearchRequest | null, b: SearchRequest | null): boolean =>
    a === b || (!!a && !!b && a.text === b.text && a.group === b.group);
