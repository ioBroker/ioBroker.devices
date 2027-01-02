import type { ListItem } from '../../types';
import type { GroupSocket, MemberChange } from './listGroups';

/**
 * Changing several devices of the list at once. Pure logic with type imports only, so
 * test/listSelection.test.js can load this file alone.
 */
export type Check = 'all' | 'some' | 'none';

/** A chosen device with its rooms or functions */
export interface SelectedDevice {
    id: string;
    name: string;
    /** A device may also be in a room with its main state */
    mainStateId?: string;
    /** The rooms or the functions */
    groups: string[];
}

/** How many of the devices are chosen */
export function getCheck(ids: Iterable<string>, checked: ReadonlySet<string>): Check {
    let yes = 0;
    let no = 0;
    for (const id of ids) {
        if (checked.has(id)) {
            yes++;
        } else {
            no++;
        }
    }
    return !yes ? 'none' : no ? 'some' : 'all';
}

/** The devices that are shown with the current filter, also in closed folders */
export function getShownDevices(listItems: ListItem[], deviceIds: ReadonlySet<string>): string[] {
    return [...new Set(listItems.filter(item => item.visible && deviceIds.has(item.id)).map(item => item.id))];
}

/** The devices at any depth below every folder or group that are shown with the current filter */
export function getDevicesBelow(listItems: ListItem[], deviceIds: ReadonlySet<string>): Map<string, Set<string>> {
    // A line of a device in a room is never the parent of another one, so there the last one wins without harm
    const byId = new Map(listItems.map(item => [item.id, item]));
    const below = new Map<string, Set<string>>();
    for (const item of listItems) {
        if (!item.visible || !deviceIds.has(item.id)) {
            continue;
        }
        for (let { parent } = item; parent; parent = byId.get(parent)?.parent ?? null) {
            const devices = below.get(parent);
            if (devices) {
                devices.add(item.id);
            } else {
                below.set(parent, new Set([item.id]));
            }
        }
    }
    return below;
}

/** Choose all devices, or none of them if all of them are chosen already. The others stay as they are */
export function toggleDevices(checked: string[], ids: Iterable<string>): string[] {
    const wanted = [...new Set(ids)];
    const rest = checked.filter(id => !wanted.includes(id));
    return getCheck(wanted, new Set(checked)) === 'all' ? rest : [...rest, ...wanted];
}

/**
 * The lines from one to the other, both included
 *
 * @param rowIds The lines in the order in which they are shown
 * @param from Where the range starts; if this line is not shown, only the other one is taken
 * @param to Where it ends
 */
export function getRange(rowIds: string[], from: string | null, to: string): string[] {
    const end = rowIds.indexOf(to);
    const start = from === null ? -1 : rowIds.indexOf(from);
    return start === -1 || end === -1 ? [to] : rowIds.slice(Math.min(start, end), Math.max(start, end) + 1);
}

/**
 * What to change in the rooms or functions
 *
 * @param devices The chosen devices
 * @param wanted For every room whether all of the devices are to be in it or none; the others are left as they are
 */
export function getMemberChanges(devices: SelectedDevice[], wanted: Record<string, boolean>): MemberChange[] {
    const changes: MemberChange[] = [];
    for (const [id, add] of Object.entries(wanted)) {
        const affected = devices.filter(({ groups }) => groups.includes(id) !== add);
        if (affected.length) {
            changes.push({
                id,
                added: add ? affected.map(device => device.id) : [],
                removed: add
                    ? []
                    : [...new Set(affected.flatMap(device => [device.id, device.mainStateId ?? device.id]))],
            });
        }
    }
    // First the new ones: if a later step fails, a device is rather in both rooms than in none
    return changes.sort((a, b) => Number(!a.added.length) - Number(!b.added.length));
}

/** The rooms or functions of a device after the change */
export function getGroupsAfter({ groups }: SelectedDevice, wanted: Record<string, boolean>): string[] {
    const added = Object.keys(wanted).filter(id => wanted[id] && !groups.includes(id));
    return [...groups.filter(id => wanted[id] !== false), ...added];
}

/** What `common.custom[...].enabled` of a device was before */
export interface GuiChange {
    id: string;
    enabled: boolean | undefined;
}

/**
 * Show devices in the GUI or hide them
 *
 * @param socket Connection to ioBroker
 * @param customKey Instance of this adapter, e.g. `devices.0`
 * @param wanted The devices with their new values; `undefined` takes the decision away, see `deviceVisibility.ts`
 * @returns the old values of what was changed, to take it back with the same function, and what could not be changed
 */
export async function setShownInGui(
    socket: GroupSocket,
    customKey: string,
    wanted: GuiChange[],
): Promise<{ changes: GuiChange[]; failed: string[] }> {
    const changes: GuiChange[] = [];
    const failed: string[] = [];
    for (const { id, enabled } of wanted) {
        try {
            const obj = await socket.getObject(id);
            if (!obj) {
                throw new Error('does not exist');
            }
            const custom = (obj.common?.custom || {}) as Record<string, Record<string, unknown>>;
            const before = custom[customKey]?.enabled as boolean | undefined;
            if (before === enabled) {
                continue;
            }
            const settings = { ...custom[customKey], enabled };
            if (enabled === undefined) {
                delete settings.enabled;
            }
            obj.common = { ...obj.common, custom: { ...custom, [customKey]: settings } } as typeof obj.common;
            await socket.setObject(id, obj);
            changes.push({ id, enabled: before });
        } catch (e: unknown) {
            console.error(`Cannot change ${id}: ${e as Error}`);
            failed.push(id);
        }
    }
    return { changes, failed };
}
