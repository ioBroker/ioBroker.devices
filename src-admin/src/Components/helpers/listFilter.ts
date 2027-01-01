/** The filter of the device list. Only type imports, so test/listFilter.test.js can load this file alone. */
import type { Types } from '@iobroker/type-detector';
import type { ListItem, PatternControlEx } from '../../types';

export interface DeviceListFilter {
    func: string;
    room: string;
    type: Types | '_' | '';
    /** In lower case */
    text: string;
    noInfo: boolean;
}

/**
 * Mark which items of the device list are shown with the filter. Changes the items in place:
 * - `visible`: the item itself fits the filter
 * - `hasVisibleChildren`: number of direct children that are shown, because they fit or because something below them does
 * - `opensForSearch`: a hit of the text search lies somewhere below, so the search has to open this item
 */
export function applyListFilter(
    listItems: ListItem[],
    devices: Pick<PatternControlEx, 'channelId' | 'type' | 'rooms' | 'functions'>[],
    filter: DeviceListFilter,
): void {
    const { func, room, type, text, noInfo } = filter;
    const someFilterActive = !!(type || func || room || text);

    const deviceById = new Map<string, (typeof devices)[number]>();
    for (const device of devices) {
        if (!deviceById.has(device.channelId)) {
            deviceById.set(device.channelId, device);
        }
    }

    const childrenById = new Map<string, ListItem[]>();
    for (const item of listItems) {
        if (item.parent) {
            const siblings = childrenById.get(item.parent);
            if (siblings) {
                siblings.push(item);
            } else {
                childrenById.set(item.parent, [item]);
            }
        }
    }

    const fits = (item: ListItem): boolean => {
        const device = deviceById.get(item.id);
        if (device) {
            if (type && device.type !== type) {
                return false;
            }
            // A device in two rooms has a line in each of them, but only the chosen room is of interest
            if (room && !(item.groupId?.startsWith('enum.rooms.') ? [item.groupId] : device.rooms).includes(room)) {
                return false;
            }
            if (
                func &&
                !(item.groupId?.startsWith('enum.functions.') ? [item.groupId] : device.functions).includes(func)
            ) {
                return false;
            }
            if (noInfo && device.type === 'info') {
                return false;
            }
        }
        return (
            !text ||
            item.title.toLowerCase().includes(text) ||
            item.id.toLowerCase().includes(text) ||
            !!item.groupText?.toLowerCase().includes(text)
        );
    };

    /** The ID of a child contains the ID of its folder, so a hit in the folder's own ID is no reason to open the folder */
    const isOwnHit = (item: ListItem, parent: ListItem): boolean =>
        item.title.toLowerCase().includes(text) ||
        (item.id.toLowerCase().includes(text) && (!!item.groupId || !parent.id.toLowerCase().includes(text)));

    const done = new Set<ListItem>();
    // Children first: a folder is shown as soon as something is shown at any depth below it
    const visit = (item: ListItem): void => {
        if (done.has(item)) {
            return;
        }
        done.add(item);

        item.visible = fits(item);
        item.hasVisibleChildren = 0;
        item.opensForSearch = false;

        for (const child of childrenById.get(item.id) || []) {
            visit(child);
            if (child.visible || child.hasVisibleChildren) {
                item.hasVisibleChildren++;
            }
            if (text && (child.opensForSearch || (child.visible && isOwnHit(child, item)))) {
                item.opensForSearch = true;
            }
        }

        // A type or "without room" exists only because of its devices, unlike a room
        if (item.type === 'folder' && (someFilterActive || item.id.startsWith('group:')) && !item.hasVisibleChildren) {
            item.visible = false;
        }
    };
    listItems.forEach(visit);
}
