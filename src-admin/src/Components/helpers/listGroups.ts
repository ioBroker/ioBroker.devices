import type { ListItem, PatternControlEx } from '../../types';

/**
 * The device list by room, function or type instead of by folder (#678). Pure logic with type imports only, so
 * test/listGroups.test.js can load this file alone.
 */
export type GroupBy = 'folder' | 'room' | 'func' | 'type';

export const GROUP_BY: GroupBy[] = ['folder', 'room', 'func', 'type'];

export interface Group {
    /** ID of the enum, or `getTypeGroupId` */
    id: string;
    title: string;
    icon?: ListItem['icon'];
    color?: string | null;
    /** The objects in this room or function */
    members?: string[];
}

/** An ID with a colon is no ID of an object, so it cannot be mixed up with one */
const PREFIX = 'group:';
/** The devices that are in no room or function. One ID per view, as every group is opened and closed by its ID */
export const getNoGroupId = (groupBy: GroupBy): string => `${PREFIX}none:${groupBy}`;
const isNoGroup = (id: string): boolean => id.startsWith(`${PREFIX}none:`);

export const getTypeGroupId = (type: string): string => `${PREFIX}type:${type}`;

/** Whether this is a line of a room, function or type, and not a device or folder */
export const isGroupId = (id: string): boolean => id.startsWith('enum.') || id.startsWith(PREFIX);

/** A device in two rooms has two lines, so its ID does not tell which one is meant */
export const getRowId = (item: Pick<ListItem, 'id' | 'groupId'>): string =>
    item.groupId ? `${item.groupId}|${item.id}` : item.id;

const natural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

/**
 * Finds the rooms and functions a device is in because of another object: the room of a channel or physical device
 * counts for everything in it, and that of a datapoint for its device
 *
 * @param groups The rooms or functions
 */
function indexMembers(groups: Group[]): (id: string) => Map<string, string> {
    /** The groups of an object itself */
    const direct = new Map<string, string[]>();
    /** The groups of the objects below an object, with the object */
    const below = new Map<string, Map<string, string>>();
    for (const group of groups) {
        for (const member of group.members || []) {
            direct.set(member, [...(direct.get(member) || []), group.id]);
            for (const parent of getParentIds(member)) {
                const found = below.get(parent) || new Map<string, string>();
                found.set(group.id, member);
                below.set(parent, found);
            }
        }
    }
    return id => {
        const found = new Map(below.get(id));
        for (const parent of getParentIds(id)) {
            direct.get(parent)?.forEach(groupId => found.set(groupId, parent));
        }
        return found;
    };
}

/** `a.0.b.c` => `a.0.b`; the instance is not a device */
function getParentIds(id: string): string[] {
    const parts = id.split('.');
    return parts.slice(3).map((_part, i) => parts.slice(0, i + 3).join('.'));
}

/**
 * The lines of the list by room, function or type
 *
 * @param listItems The lines by folder; the devices are taken from there
 * @param devices All devices
 * @param groupBy What the groups are
 * @param groups The groups that exist; a room in another one (`enum.rooms.ground.kitchen`) is shown below it
 * @param noGroupTitle Name of the group for the devices that are in none
 */
export function groupListItems(
    listItems: ListItem[],
    devices: Pick<PatternControlEx, 'channelId' | 'type' | 'rooms' | 'functions'>[],
    groupBy: GroupBy,
    groups: Group[],
    noGroupTitle: string,
): ListItem[] {
    const deviceById = new Map<string, (typeof devices)[number]>();
    for (const device of devices) {
        if (!deviceById.has(device.channelId)) {
            deviceById.set(device.channelId, device);
        }
    }

    const known = new Map<string, ListItem>();
    const addGroup = ({ id, title, icon, color }: Group, showId: boolean): void => {
        known.set(id, {
            id,
            title,
            icon,
            color,
            depth: 1,
            type: 'folder',
            noEdit: true,
            showId,
            importer: false,
            originalId: null,
            parent: null,
        });
    };
    // `showId` hides the ID: that of a type is only made up
    groups.forEach(group => addGroup(group, groupBy === 'type'));

    /** Names of the group and of those above it, for the search */
    const texts = new Map<string, string>();
    for (const id of [...known.keys()].sort((a, b) => a.length - b.length)) {
        const item = known.get(id)!;
        // The closest one that exists. `enum.rooms` itself is none
        for (let pos = id.lastIndexOf('.'); pos > 0; pos = id.lastIndexOf('.', pos - 1)) {
            const parent = known.get(id.substring(0, pos));
            if (parent) {
                item.parent = parent.id;
                item.depth = parent.depth + 1;
                break;
            }
        }
        texts.set(id, [item.parent ? texts.get(item.parent) : '', item.title].filter(Boolean).join('\n'));
    }

    const getRelated = indexMembers(groups);
    const noGroupId = getNoGroupId(groupBy);
    const members: ListItem[] = [];
    for (const item of listItems) {
        const device = deviceById.get(item.id);
        if (!device) {
            continue;
        }
        const own: Record<GroupBy, string[]> = {
            type: [getTypeGroupId(device.type)],
            room: device.rooms,
            func: device.functions,
            folder: [],
        };
        const related = getRelated(item.id);
        const ids = [...new Set([...own[groupBy], ...related.keys()])].filter(id => known.has(id));
        if (!ids.length) {
            if (!known.has(noGroupId)) {
                addGroup({ id: noGroupId, title: noGroupTitle }, true);
                texts.set(noGroupId, noGroupTitle);
            }
            ids.push(noGroupId);
        }
        for (const groupId of ids) {
            members.push({
                ...item,
                // Some devices are made of a folder, but here they are only devices
                type: item.type === 'folder' ? 'channel' : item.type,
                parent: groupId,
                depth: known.get(groupId)!.depth + 1,
                groupId,
                groupText: texts.get(groupId),
                groupMember: own[groupBy].includes(groupId) ? undefined : related.get(groupId),
            });
        }
    }

    const byTitle = (a: ListItem, b: ListItem): number => natural(a.title, b.title) || natural(a.id, b.id);
    return [
        // The devices without a group come last, the rooms in a room before its devices
        ...[...known.values()].sort((a, b) => Number(a.id === noGroupId) - Number(b.id === noGroupId) || byTitle(a, b)),
        ...members.sort(byTitle),
    ];
}

/** The IDs of all folders or groups with something in them */
export function getParents(listItems: ListItem[]): string[] {
    const parents = new Set(listItems.map(item => item.parent));
    return listItems.filter(item => parents.has(item.id)).map(item => item.id);
}

/**
 * Open or close everything in one view. What is open in the other views stays as it is
 *
 * @param expandedIDs What is open now, in all views
 * @param listItems The lines of the view
 * @param groupBy The view
 * @param open Open or close
 */
export function setAllExpanded(
    expandedIDs: string[],
    listItems: ListItem[],
    groupBy: GroupBy,
    open: boolean,
): string[] {
    const parents = getParents(listItems);
    const others = expandedIDs.filter(id =>
        // Of the folders nothing is kept, so those that do not exist anymore are forgotten
        groupBy === 'folder' ? isGroupId(id) : !parents.includes(id),
    );
    return [...others, ...(open ? parents : [])].sort();
}

/** The part of the socket that is needed to change a room or function */
export interface GroupSocket {
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    setObject: (id: string, obj: ioBroker.SettableObject) => Promise<unknown>;
}

/** What was added to and removed from a room or function */
export interface MemberChange {
    id: string;
    added: string[];
    removed: string[];
}

async function changeMembers(socket: GroupSocket, { id, added, removed }: MemberChange): Promise<MemberChange> {
    const obj = (await socket.getObject(id)) as ioBroker.EnumObject | null | undefined;
    if (!obj) {
        throw new Error('does not exist');
    }
    const members = obj.common.members || [];
    const change: MemberChange = {
        id,
        added: added.filter(item => !members.includes(item)),
        removed: removed.filter(item => members.includes(item)),
    };
    if (change.added.length || change.removed.length) {
        obj.common = {
            ...obj.common,
            members: [...members.filter(item => !removed.includes(item)), ...change.added].sort(),
        };
        await socket.setObject(id, obj);
    }
    return change;
}

/**
 * Change several rooms or functions. If one of them fails, those before it are changed back.
 *
 * @param socket Connection to ioBroker
 * @param wanted What to add and to remove
 * @returns what was changed, for `undoMove`
 */
export async function changeGroups(socket: GroupSocket, wanted: MemberChange[]): Promise<MemberChange[]> {
    const changes: MemberChange[] = [];
    for (const change of wanted) {
        try {
            changes.push(await changeMembers(socket, change));
        } catch (e: unknown) {
            await undoMove(socket, changes);
            throw e;
        }
    }
    return changes;
}

/**
 * Bring a device into another room or function. Its ID stays as it is.
 *
 * @param socket Connection to ioBroker
 * @param deviceId ID of the device
 * @param mainStateId A device may also be in a room with its main state
 * @param from The room it is taken from, or `getNoGroupId`
 * @param to The room it is brought to, or `getNoGroupId`
 * @returns what was changed, for `undoMove`
 */
export function moveToGroup(
    socket: GroupSocket,
    deviceId: string,
    mainStateId: string | undefined,
    from: string,
    to: string,
): Promise<MemberChange[]> {
    const removed = [deviceId, ...(mainStateId && mainStateId !== deviceId ? [mainStateId] : [])];
    return changeGroups(
        socket,
        [
            // First the new one: if the second step fails, the device is in both and not in none
            { id: to, added: [deviceId], removed: [] },
            { id: from, added: [], removed },
        ].filter(({ id }) => !isNoGroup(id)),
    );
}

/** Take `moveToGroup` or `changeGroups` back; returns the rooms and functions that could not be changed */
export async function undoMove(socket: GroupSocket, changes: MemberChange[]): Promise<string[]> {
    const failed: string[] = [];
    for (const { id, added, removed } of [...changes].reverse()) {
        try {
            await changeMembers(socket, { id, added: removed, removed: added });
        } catch (e: unknown) {
            console.error(`Cannot restore the members of ${id}: ${e as Error}`);
            failed.push(id);
        }
    }
    return failed;
}
