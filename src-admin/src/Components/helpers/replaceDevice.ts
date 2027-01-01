import { isSameAliasSource, type AliasSource } from './aliasMapping';

/**
 * Replacing a physical device by another one: the aliases get the datapoints of the new device and keep their IDs, so
 * everything that uses the aliases goes on working. Pure logic, the dialog is `Dialogs/DialogReplaceDevice.tsx`.
 */
type Objects = Record<string, ioBroker.Object>;
type StateCommon = Partial<ioBroker.StateCommon>;

/** An alias state with a source in the old device, and what it does with it */
export interface SourceUse {
    id: string;
    read: boolean;
    write: boolean;
}

/** One datapoint of the old device that aliases use */
export interface SourceRow {
    oldId: string;
    uses: SourceUse[];
    /** Datapoint of the new device; empty if the aliases stay as they are */
    newId: string;
    /** Found by its role or name only, so the user should have a look */
    guess: boolean;
}

export interface Candidate {
    id: string;
    /** How many of the needed datapoints it has */
    fits: number;
    /** Devices whose aliases use it already */
    usedBy: string[];
}

export type MappingWarning = 'type' | 'unit' | 'range' | 'states' | 'read' | 'write';

const ALIAS_PREFIX = 'alias.';
/** Nothing in here is a device that an alias could use */
const NO_DEVICES = /^(system|alias|linkeddevices|enum|script)\.|^[^.]+\.\d+\.info(\.|$)/;
/** These roles do not tell what a datapoint is for */
const VAGUE_ROLES = ['', 'state', 'value', 'indicator', 'level', 'sensor', 'text', 'json', 'variable'];

const natural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });
const isIn = (id: string, root: string): boolean => id === root || id.startsWith(`${root}.`);
const lastPart = (text: string): string => text.substring(text.lastIndexOf('.') + 1);
const parentOf = (id: string): string => id.substring(0, id.lastIndexOf('.'));
const getCommon = (objects: Objects, id: string): StateCommon | undefined =>
    objects[id]?.type === 'state' ? (objects[id].common as StateCommon) : undefined;
const getSource = (obj: ioBroker.Object | null | undefined): AliasSource =>
    (obj?.common as ioBroker.StateCommon | undefined)?.alias?.id;

/** The objects above a state, the closest one first. The instance is none of them */
function getAncestors(id: string): string[] {
    const parts = id.split('.');
    const ancestors: string[] = [];
    for (let length = parts.length - 1; length > 2; length--) {
        ancestors.push(parts.slice(0, length).join('.'));
    }
    return ancestors;
}

const findDevice = (objects: Objects, id: string): string | undefined =>
    getAncestors(id).find(item => objects[item]?.type === 'device');

/** The device that a datapoint belongs to, or else the object above it */
export const getDeviceOf = (objects: Objects, stateId: string): string =>
    findDevice(objects, stateId) || parentOf(stateId);

/** How many parts the ID of a device has in this instance; for devices whose objects are gone */
function getDeviceDepth(objects: Objects, instance: string): number {
    const counts = new Map<number, number>();
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type === 'device' && id.startsWith(`${instance}.`)) {
            const depth = id.split('.').length;
            counts.set(depth, (counts.get(depth) || 0) + 1);
        }
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}

/**
 * The physical devices behind an alias, the one with the most datapoints first. They may not exist anymore.
 *
 * @param objects All known objects
 * @param stateIds The states of the alias
 */
export function getOldDevices(objects: Objects, stateIds: string[]): string[] {
    const sources = new Set<string>();
    for (const id of stateIds) {
        const source = id.startsWith(ALIAS_PREFIX) ? getSource(objects[id]) : null;
        for (const item of source && typeof source === 'object' ? [source.read, source.write] : [source]) {
            if (item && item.split('.').length > 3) {
                sources.add(item);
            }
        }
    }

    const counts = new Map<string, number>();
    /** Datapoints without a device object, by instance */
    const loose = new Map<string, string[]>();
    for (const source of sources) {
        const instance = source.split('.').slice(0, 2).join('.');
        let device = findDevice(objects, source);
        if (!device && !objects[source]) {
            const depth = getDeviceDepth(objects, instance);
            const parts = source.split('.');
            device = depth > 2 && parts.length > depth ? parts.slice(0, depth).join('.') : undefined;
        }
        if (device) {
            counts.set(device, (counts.get(device) || 0) + 1);
        } else {
            loose.set(instance, [...(loose.get(instance) || []), source]);
        }
    }
    for (const ids of loose.values()) {
        // What they have in common, or else each of them on its own
        const common = getAncestors(ids[0]).find(item => ids.every(id => isIn(id, item)));
        for (const id of common ? [common] : ids.map(parentOf)) {
            counts.set(id, common ? ids.length : (counts.get(id) || 0) + 1);
        }
    }
    return [...counts].sort((a, b) => b[1] - a[1] || natural(a[0], b[0])).map(([id]) => id);
}

/** All datapoints of a device that aliases use, also those of other aliases than the selected one */
export function getSourceRows(objects: Objects, oldDevice: string): SourceRow[] {
    const rows = new Map<string, SourceRow>();
    const add = (oldId: string | undefined, id: string, read: boolean, write: boolean): void => {
        if (!oldId || !isIn(oldId, oldDevice)) {
            return;
        }
        const row = rows.get(oldId) || { oldId, uses: [], newId: '', guess: false };
        rows.set(oldId, row);
        const use = row.uses.find(item => item.id === id);
        if (use) {
            use.read ||= read;
            use.write ||= write;
        } else {
            row.uses.push({ id, read, write });
        }
    };
    for (const [id, obj] of Object.entries(objects)) {
        if (!id.startsWith(ALIAS_PREFIX) || obj?.type !== 'state') {
            continue;
        }
        const source = getSource(obj);
        if (source && typeof source === 'object') {
            add(source.read, id, true, false);
            add(source.write, id, false, true);
        } else if (source) {
            add(source, id, obj.common.read !== false, obj.common.write === true);
        }
    }
    rows.forEach(row => row.uses.sort((a, b) => natural(a.id, b.id)));
    return [...rows.values()].sort((a, b) => natural(a.oldId, b.oldId));
}

/** The datapoints of a device, or of any other object with states below it */
export const getStatesOf = (objects: Objects, device: string): string[] =>
    Object.keys(objects)
        .filter(id => id.startsWith(`${device}.`) && objects[id]?.type === 'state')
        .sort(natural);

/**
 * What is known about a datapoint of the old device. When it is gone, the alias tells it: it was created with the same
 * properties, unless a formula changes the value
 */
function getOldCommon(objects: Objects, row: SourceRow): StateCommon {
    const own = getCommon(objects, row.oldId);
    if (own) {
        return own;
    }
    const alias = row.uses
        .map(use => getCommon(objects, use.id))
        .find(common => common && !common.alias?.read && !common.alias?.write);
    return alias || {};
}

const isOtherType = (a: StateCommon, b: StateCommon): boolean =>
    !!a.type && !!b.type && a.type !== b.type && a.type !== 'mixed' && b.type !== 'mixed';

function compareRoles(a = '', b = ''): number {
    if (a === b) {
        return VAGUE_ROLES.includes(a) ? 0 : 40;
    }
    const last = lastPart(a);
    if (last === lastPart(b) && !VAGUE_ROLES.includes(last)) {
        return 30;
    }
    // e.g. `switch` and `switch.light`
    return !VAGUE_ROLES.includes(a) && !VAGUE_ROLES.includes(b) && (isIn(a, b) || isIn(b, a)) ? 25 : 0;
}

/** 0 = does not fit; from 100 on it is the same datapoint of another device */
function rate(row: SourceRow, old: StateCommon, newId: string, common: StateCommon, isSameId: boolean): number {
    if (isOtherType(old, common)) {
        return 0;
    }
    if (isSameId) {
        return 100;
    }
    if (
        (common.write === false && row.uses.some(use => use.write)) ||
        (common.read === false && row.uses.some(use => use.read))
    ) {
        return 0;
    }
    const fits =
        compareRoles(old.role, common.role) +
        (lastPart(row.oldId).toLowerCase() === lastPart(newId).toLowerCase() ? 30 : 0);
    if (!fits) {
        return 0;
    }
    const unit = !old.unit || !common.unit ? 0 : old.unit === common.unit ? 10 : -20;
    return Math.max(0, fits + unit);
}

/**
 * Look for the datapoints of the new device that do the same as the old ones
 *
 * @param objects All known objects
 * @param rows Result of `getSourceRows`
 * @param oldDevice ID of the old device
 * @param newDevice ID of the new device
 * @param newStates Datapoints of the new device
 */
export function mapSources(
    objects: Objects,
    rows: SourceRow[],
    oldDevice: string,
    newDevice: string,
    newStates = getStatesOf(objects, newDevice),
): SourceRow[] {
    const pairs = rows.flatMap((row, index) => {
        const old = getOldCommon(objects, row);
        const sameId = newDevice + row.oldId.substring(oldDevice.length);
        return newStates
            .map(newId => ({
                index,
                newId,
                score: rate(row, old, newId, getCommon(objects, newId) || {}, newId === sameId),
            }))
            .filter(pair => pair.score > 0);
    });
    // The best ones first; each datapoint is suggested only once
    pairs.sort((a, b) => b.score - a.score || a.index - b.index || natural(a.newId, b.newId));
    const mapped = rows.map(row => ({ ...row, newId: '', guess: false }));
    const taken = new Set<string>();
    for (const { index, newId, score } of pairs) {
        if (!mapped[index].newId && !taken.has(newId)) {
            taken.add(newId);
            mapped[index].newId = newId;
            mapped[index].guess = score < 100;
        }
    }
    return mapped;
}

/** Devices that may take the place of the old one: those that fit best and are not in use come first */
export function getCandidates(objects: Objects, rows: SourceRow[], oldDevice: string): Candidate[] {
    const states = new Map<string, string[]>();
    const usedBy = new Map<string, Set<string>>();
    const rootOf = (id: string): string | undefined =>
        findDevice(objects, id) || getAncestors(id).find(item => objects[item]?.type === 'channel');

    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type !== 'state') {
            continue;
        }
        if (id.startsWith(ALIAS_PREFIX)) {
            const source = getSource(obj);
            for (const item of source && typeof source === 'object' ? [source.read, source.write] : [source]) {
                const root = item && rootOf(item);
                if (root) {
                    usedBy.set(root, (usedBy.get(root) || new Set()).add(parentOf(id)));
                }
            }
        }
        const root = NO_DEVICES.test(id) ? undefined : rootOf(id);
        if (root && root !== oldDevice) {
            const list = states.get(root);
            if (list) {
                list.push(id);
            } else {
                states.set(root, [id]);
            }
        }
    }

    const instance = oldDevice.split('.').slice(0, 2).join('.');
    return [...states]
        .map(([id, ids]) => ({
            id,
            fits: mapSources(objects, rows, oldDevice, id, ids).filter(row => row.newId).length,
            usedBy: [...(usedBy.get(id) || [])].sort(natural),
        }))
        .sort(
            (a, b) =>
                b.fits - a.fits ||
                Number(!!a.usedBy.length) - Number(!!b.usedBy.length) ||
                Number(isIn(b.id, instance)) - Number(isIn(a.id, instance)) ||
                natural(a.id, b.id),
        );
}

/** What is different with the new datapoint. The properties and formulas of the aliases stay as they are */
export function getWarnings(objects: Objects, row: SourceRow): MappingWarning[] {
    const common = getCommon(objects, row.newId);
    if (!common) {
        return [];
    }
    const old = getOldCommon(objects, row);
    const warnings: MappingWarning[] = [];
    if (isOtherType(old, common)) {
        warnings.push('type');
    }
    if (old.unit && common.unit && old.unit !== common.unit) {
        warnings.push('unit');
    }
    const isOther = (a?: number, b?: number): boolean => a !== undefined && b !== undefined && a !== b;
    if (isOther(old.min, common.min) || isOther(old.max, common.max)) {
        warnings.push('range');
    }
    const values = (states: unknown): string =>
        states && typeof states === 'object' && !Array.isArray(states) ? Object.keys(states).sort().join() : '';
    if (values(old.states) && values(common.states) && values(old.states) !== values(common.states)) {
        warnings.push('states');
    }
    if (common.read === false && row.uses.some(use => use.read)) {
        warnings.push('read');
    }
    if (common.write === false && row.uses.some(use => use.write)) {
        warnings.push('write');
    }
    return warnings;
}

/**
 * What else uses the old device and is not changed: rooms and functions, and sensors with fallback sources
 *
 * @param objects All known objects
 * @param oldDevice ID of the old device
 * @param instance Instance of this adapter, e.g. `devices.0`
 */
export function getOtherUses(objects: Objects, oldDevice: string, instance: string): string[] {
    const isUsed = (id: unknown): boolean => typeof id === 'string' && isIn(id, oldDevice);
    return Object.entries(objects)
        .filter(([id, obj]) => {
            if (obj?.type === 'enum') {
                return obj.common?.members?.some(isUsed);
            }
            const sources: unknown = id.startsWith(`${instance}.fallback.`) && obj?.native?.sources;
            return Array.isArray(sources) && sources.some(item => isUsed(item?.id) || isUsed(item?.connectionId));
        })
        .map(([id]) => id)
        .sort(natural);
}

/** The part of the socket that is needed to change the aliases */
export interface ReplaceSocket {
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    extendObject: (id: string, obj: ioBroker.PartialObject) => Promise<unknown>;
}

/** An alias state with the source it had and the new one */
export interface ChangedSource {
    id: string;
    before: NonNullable<AliasSource>;
    after: NonNullable<AliasSource>;
}

const writeSource = (socket: ReplaceSocket, id: string, source: AliasSource): Promise<unknown> =>
    socket.extendObject(id, { common: { alias: { id: source } } });

/**
 * Give the aliases their new sources. Nothing else of them is changed.
 *
 * @param socket Connection to ioBroker
 * @param rows Result of `mapSources`, as the user has confirmed it
 * @returns what was changed, for `restoreSources`, and the alias states that could not be changed
 */
export async function replaceSources(
    socket: ReplaceSocket,
    rows: SourceRow[],
): Promise<{ changed: ChangedSource[]; failed: string[] }> {
    const next = new Map(rows.filter(row => row.newId).map(row => [row.oldId, row.newId]));
    const ids = new Set(rows.filter(row => row.newId).flatMap(row => row.uses.map(use => use.id)));
    const changed: ChangedSource[] = [];
    const failed: string[] = [];
    const swap = (id: string): string => next.get(id) || id;
    for (const id of ids) {
        try {
            // The alias may have been changed in the meantime
            const before = getSource(await socket.getObject(id));
            const after =
                before && typeof before === 'object'
                    ? { read: swap(before.read), write: swap(before.write) }
                    : before && swap(before);
            if (!before || !after || isSameAliasSource(before, after)) {
                failed.push(id);
                continue;
            }
            await writeSource(socket, id, after);
            changed.push({ id, before, after });
        } catch (e: unknown) {
            console.error(`Cannot change the source of ${id}: ${e as Error}`);
            failed.push(id);
        }
    }
    return { changed, failed };
}

/** Take a replacement back. An alias that has another source since then is left as it is and reported */
export async function restoreSources(socket: ReplaceSocket, changed: ChangedSource[]): Promise<string[]> {
    const failed: string[] = [];
    for (const { id, before, after } of changed) {
        try {
            if (!isSameAliasSource(getSource(await socket.getObject(id)), after)) {
                failed.push(id);
                continue;
            }
            await writeSource(socket, id, before);
        } catch (e: unknown) {
            console.error(`Cannot restore the source of ${id}: ${e as Error}`);
            failed.push(id);
        }
    }
    return failed;
}
