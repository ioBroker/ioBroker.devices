import ChannelDetector, { type PatternControl, type DetectorState, type Types } from '@iobroker/type-detector';
import type DevicesAdapter from '../main';
import { WidgetsManagement } from '../widget-utils';
import { getAliasSources, getNewDevices, isDeviceShown, type NewDevices } from './deviceVisibility';
import { findDevicesWithoutRoom, lowerBound, type DetectedDevice, type DeviceWithoutRoom } from './devicesWithoutRoom';

const ROOT_CATEGORY = '__root__';
const ALIAS = 'alias.';
const ALIAS_MAX = 'alias.0.\u9999';
const LINKEDDEVICES = 'linkeddevices.';

export interface DevicesDetectorState extends DetectorState {
    id: string;
    stateRole?: string;
    /** Set on states the user added to an alias device; they fill no slot of the type pattern. */
    extra?: boolean;
}

export interface DevicesPatternControl {
    states: DevicesDetectorState[];
    type: Types;
    storeId: string;
    parentId: string;
    deviceId: string;
    channelId: string;
}

/**
 * A state is mandatory either on its own or as a member of a group of alternatives — a thermostat's
 * setpoint is only ever the latter, so testing `required` alone finds nothing on such a device.
 * Twin of `isStateRequired` in src-admin/src/Components/helpers/utils.ts; the two build roots share
 * no code.
 */
function isStateRequired(state: Pick<DetectorState, 'required' | 'requiredOneOf'>): boolean {
    return !!state.required || !!state.requiredOneOf;
}

function findMainStateId(device: PatternControl): string | undefined {
    const state = device.states.find(s => s.id && isStateRequired(s));
    return state?.id;
}

function getParentId(id: string): string {
    const pos = id.lastIndexOf('.');
    return pos !== -1 ? id.substring(0, pos) : '';
}

/** `alias.0` or `linkeddevices.0`: what lies directly in it has no folder and belongs to the root category */
function isNamespaceRoot(id: string): boolean {
    return (id.startsWith(ALIAS) || id.startsWith(LINKEDDEVICES)) && id.split('.').length === 2;
}

/**
 * Devices-side guard for type-detector issue #597 / #536 (twin of
 * `removeForeignAliasStates` in src-admin/src/Devices/SmartDetector.ts).
 *
 * When several independent aliases are grouped under one alias device, the
 * type-detector fills the detected device's slots — indicators as well as regular
 * states — from the sibling channels of that grouping, so the device ends up
 * carrying datapoints of completely different devices. We drop mappings that are
 * aliases sitting in a different alias channel than the device's primary (required)
 * state. Required states are never dropped, and real hardware states carry no
 * `common.alias`, so genuine device-level indicators on a neighbouring channel stay.
 */
function removeForeignAliasStates(device: DevicesPatternControl, objects: Record<string, ioBroker.Object>): void {
    // Only a mandatory state may define the home channel — see the twin for why there is no fallback
    // to "the first state with an ID".
    const primaryId = findMainStateId(device);
    if (!primaryId) {
        return;
    }
    const homeChannel = getParentId(primaryId);
    for (const state of device.states) {
        if (!state.id || isStateRequired(state)) {
            continue;
        }
        const common = objects[state.id]?.common as ioBroker.StateCommon | undefined;
        if (!common?.alias) {
            continue;
        }
        if (getParentId(state.id) !== homeChannel) {
            state.id = '';
        }
    }
}

/**
 * Guard against one datapoint filling two slots of the same pattern (twin of
 * `removeDuplicateStateIds` in src-admin/src/Devices/SmartDetector.ts).
 *
 * After its main pass the type-detector runs a second one for the `searchInParent` and indicator
 * slots that scans every datapoint under the device again — this time without regard for the ids the
 * main pass already took. A device whose setpoint cannot be written (a thermostat `SET` mapped onto a
 * bare temperature sensor) therefore lands on `ACTUAL` as well, because a read-only temperature is
 * exactly what `ACTUAL` looks for. The widget would then show one reading twice, once as the target
 * and once as the measurement, inventing a second value the device never reported.
 *
 * Only the later slot of such a pair is cleared, and never a mandatory one. Slots that share a name
 * are left alone: a pattern may declare one slot twice with different types (`airCondition`'s SWING),
 * and both entries then stand for the same thing.
 */
function removeDuplicateStateIds(device: DevicesPatternControl): void {
    // id -> name of the slot that got it first
    const owners = new Map<string, string>();
    for (const state of device.states) {
        if (!state.id) {
            continue;
        }
        const owner = owners.get(state.id);
        if (owner === undefined) {
            owners.set(state.id, state.name);
        } else if (owner !== state.name && !isStateRequired(state)) {
            state.id = '';
        }
    }
}

export default class DevicesWidgetsManagement extends WidgetsManagement<DevicesAdapter> {
    private readonly detector = new ChannelDetector();
    private objects: Record<string, ioBroker.Object> = {};
    private enumIds: string[] = [];
    /** IDs collected from enum members only */
    private enumMemberIds: string[] = [];
    private idsInEnums: string[] = [];
    /**
     * All detected devices, one per ID that was detected. Two of them can be the same device (#755):
     * see `uniqueDevices`, which everything that hands devices out goes through.
     */
    private allDevices: DevicesPatternControl[] = [];
    /**
     * The ID each device in `allDevices` was detected from. It is not always the `storeId`: a state
     * that sits in a room on its own is detected as the device of its alias channel. Kept apart from
     * the device, which goes to the GUI as it is.
     */
    private detectedFrom = new WeakMap<DevicesPatternControl, string>();
    /** Only the devices that the GUI shows, see `deviceVisibility.ts` */
    private enabledDevices: DevicesPatternControl[] = [];
    private loaded: Promise<void> | null = null;
    /** The running search for devices without a room */
    private roomSearch: Promise<{ devices: DeviceWithoutRoom[]; hidden: number }> | null = null;
    private notifyTimeout: ioBroker.Timeout | undefined | null = null;
    private invalidatedIds: string[] = [];
    /** Lazily rebuilt sorted keys cache */
    private _sortedKeys: string[] | null = null;
    /** Maps top-level alias.0.X folder IDs to a same-named enum.rooms.* category that should subsume them. */
    private aliasFolderRedirects: Map<string, string> = new Map();

    // ── Sorted keys cache ──────────────────────────────────────────────

    private getSortedKeys(): string[] {
        this._sortedKeys ||= Object.keys(this.objects).sort();
        return this._sortedKeys;
    }

    private invalidateKeys(): void {
        this._sortedKeys = null;
    }

    // ── Helpers ────────────────────────────────────────────────────────

    /**
     * Resolve the channelId for a detected device (same logic as `describeDevice` of the device list).
     */
    private resolveChannelId(device: DevicesPatternControl): void {
        const mainStateId = findMainStateId(device);
        if (!mainStateId) {
            device.storeId = '';
            return;
        }
        const statesCount = device.states.filter(state => state.id).length;
        let storeId = mainStateId;
        if (
            mainStateId.includes('.') &&
            (statesCount > 1 || storeId.startsWith(ALIAS) || storeId.startsWith(LINKEDDEVICES))
        ) {
            storeId = getParentId(mainStateId);
            if (
                !this.objects[storeId]?.common ||
                (this.objects[storeId].type !== 'channel' &&
                    this.objects[storeId].type !== 'device' &&
                    this.objects[storeId].type !== 'folder')
            ) {
                storeId = mainStateId;
            }
        }

        device.storeId = storeId;

        const channelId = getParentId(storeId);
        if (
            this.objects[channelId]?.common &&
            (this.objects[channelId].type === 'device' || this.objects[channelId].type === 'channel')
        ) {
            device.channelId = channelId;
            if (this.objects[channelId].type === 'channel') {
                const deviceId = getParentId(channelId);
                if (this.objects[deviceId]?.type === 'device') {
                    device.deviceId = deviceId;
                }
            }
        } else {
            device.channelId = storeId;
        }
    }

    /**
     * Rebuild enumIds and enumMemberIds by scanning all objects for enums.
     * This is the expensive part — only call when enums are actually changed.
     */
    private rebuildEnumMemberIds(): void {
        this.enumIds = [];
        const ids: string[] = [];

        for (const [id, obj] of Object.entries(this.objects)) {
            if (obj.type === 'enum') {
                this.enumIds.push(id);
                const members = obj.common?.members;
                if (members) {
                    for (const m of members) {
                        if (!ids.includes(m)) {
                            ids.push(m);
                        }
                    }
                }
            }
        }
        this.enumIds.sort();
        this.enumMemberIds = ids;
    }

    private rebuildCategories(): void {
        const structure: { [category: string]: string[] } = {
            [ROOT_CATEGORY]: [],
        };

        const keys = this.getSortedKeys();
        for (const key of keys) {
            if (key < ALIAS) {
                continue;
            }
            if (key > ALIAS_MAX) {
                break;
            }
            if (!this.objects[key]) {
                return;
            }
            if (this.objects[key].type === 'folder') {
                structure[key] ||= [];
                const parent = getParentId(key);
                if (this.objects[parent]?.type === 'folder' || parent === 'alias.0') {
                    if (parent === 'alias.0') {
                        structure[ROOT_CATEGORY].push(key);
                    } else {
                        structure[parent] ||= [];
                        structure[parent].push(key);
                    }
                }
            } else if (this.objects[key].type === 'device' || this.objects[key].type === 'channel') {
                // A widget moved to another category counts towards *that* category, otherwise the
                // target folder would be dropped as "empty" below and take the widget down with it.
                const custom = (this.objects[key].common as Record<string, unknown>)?.custom as
                    | Record<string, Record<string, unknown>>
                    | undefined;
                const override = custom?.[this.adapter.namespace]?.parent as string | undefined;
                const parent = override && this.objects[override]?.type === 'folder' ? override : getParentId(key);
                if (this.objects[parent]?.type === 'folder' || parent === 'alias.0') {
                    if (parent === 'alias.0') {
                        structure[ROOT_CATEGORY].push(key);
                    } else {
                        structure[parent] ||= [];
                        structure[parent].push(key);
                    }
                }
            }
        }

        this.categories = new Map();

        const categories = Object.keys(structure).filter(key => {
            // Always keep ROOT_CATEGORY: room-based categories (enum.rooms.*) are added
            // later in rebuildEnabledDevices() with parent=ROOT_CATEGORY, so without it
            // the tree has no root and the GUI falls back to the first room.
            if (key === ROOT_CATEGORY) {
                return true;
            }
            if (structure[key].length) {
                return true;
            }
            // Include empty folders marked with showEmpty, or that hold plugin/custom widgets
            if (this.objects[key]) {
                const custom = (this.objects[key].common as Record<string, unknown>)?.custom as
                    | Record<string, Record<string, unknown>>
                    | undefined;
                if (
                    custom &&
                    Object.values(custom).some(
                        c => c?.showEmpty || (Array.isArray(c?.customWidgets) && c.customWidgets.length > 0),
                    )
                ) {
                    return true;
                }
            }
            return false;
        });
        for (const category of categories) {
            const parentId = category === ROOT_CATEGORY ? '' : getParentId(category);
            this.categories.set(category, {
                type: 'category',
                id: category,
                name: this.objects[category]
                    ? this.objects[category].common.name || category.split('.').pop() || ''
                    : '',
                icon: this.objects[category] ? this.objects[category].common.icon : undefined,
                color: this.objects[category] ? this.objects[category].common.color : undefined,
                parent: category === ROOT_CATEGORY ? undefined : parentId !== 'alias.0' ? parentId : ROOT_CATEGORY,
                custom:
                    category !== ROOT_CATEGORY
                        ? this.objects[category]?.common?.custom?.[this.adapter.namespace]
                        : undefined,
            });
        }
        // Remove all orphan categories
        for (const [id, category] of this.categories) {
            if (category.parent && !this.categories.has(category.parent)) {
                this.categories.delete(id);
            }
        }

        // Merge alias.0.X folder categories with same-named enum.rooms.* categories
        // so devices structured under an alias folder and devices assigned to the same-named
        // room enum appear together as a single room in the GUI.
        this.mergeAliasFoldersWithRoomEnums();
    }

    private getObjectDisplayName(obj: ioBroker.Object | undefined): string {
        const raw = obj?.common?.name;
        if (!raw) {
            return '';
        }
        if (typeof raw === 'string') {
            return raw;
        }
        const lang = this.adapter.language || 'en';
        return raw[lang] || raw.en || Object.values(raw).find(Boolean) || '';
    }

    /**
     * Build alias→enum redirects, replace alias-folder categories with their enum.rooms.*
     * counterpart (re-parenting sub-categories) so the merged room shows up only once.
     * Only folders directly under alias.0 are merged; nested folders stay where they are.
     */
    private mergeAliasFoldersWithRoomEnums(): void {
        this.aliasFolderRedirects = new Map();
        if (!this.categories) {
            return;
        }

        // displayName -> enum.rooms.* id
        const roomByName = new Map<string, string>();
        for (const enumId of this.enumIds) {
            if (!enumId.startsWith('enum.rooms.')) {
                continue;
            }
            const name = this.getObjectDisplayName(this.objects[enumId]);
            if (name && !roomByName.has(name)) {
                roomByName.set(name, enumId);
            }
        }
        if (!roomByName.size) {
            return;
        }

        for (const [id] of this.categories) {
            if (!id.startsWith('alias.0.') || this.objects[id]?.type !== 'folder') {
                continue;
            }
            // Nested folders keep their place, name and color in the hierarchy
            if (getParentId(id) !== 'alias.0') {
                continue;
            }
            const name = this.getObjectDisplayName(this.objects[id]);
            const enumId = name ? roomByName.get(name) : undefined;
            if (enumId && enumId !== id) {
                this.aliasFolderRedirects.set(id, enumId);
            }
        }

        for (const [aliasId, enumId] of this.aliasFolderRedirects) {
            const aliasCat = this.categories.get(aliasId);
            if (!aliasCat) {
                continue;
            }
            if (!this.categories.has(enumId)) {
                const enumObj = this.objects[enumId];
                this.categories.set(enumId, {
                    type: 'category',
                    id: enumId,
                    name: enumObj ? enumObj.common.name || enumId.split('.').pop() || '' : aliasCat.name,
                    icon: enumObj?.common.icon ?? aliasCat.icon,
                    color: enumObj?.common.color ?? aliasCat.color,
                    parent: ROOT_CATEGORY,
                    custom: enumObj?.common.custom?.[this.adapter.namespace] ?? aliasCat.custom,
                });
            }
            // Re-parent any direct children of the alias folder onto the enum category
            for (const child of this.categories.values()) {
                if (child.parent === aliasId) {
                    child.parent = enumId;
                }
            }
            this.categories.delete(aliasId);
        }
    }

    /**
     * Rebuild idsInEnums by adding alias/linkeddevices channels/devices
     * not already covered by enumMemberIds. Cheap — only scans the relevant key range.
     */
    private rebuildAliasIds(): void {
        const ids = [...this.enumMemberIds];

        const keys = this.getSortedKeys();
        const END = `${LINKEDDEVICES}\u9999`;
        for (const key of keys) {
            if (key < ALIAS) {
                continue;
            }
            if (key > END) {
                break;
            }
            if ((key.startsWith(ALIAS) || key.startsWith(LINKEDDEVICES)) && this.objects[key] && !ids.includes(key)) {
                if (this.objects[key].type === 'device') {
                    ids.push(key);
                } else if (this.objects[key].type === 'channel') {
                    const parentId = getParentId(key);
                    if (!this.objects[parentId] || !ids.includes(parentId)) {
                        ids.push(key);
                    }
                }
            }
        }

        this.idsInEnums = ids.sort();
    }

    /**
     * Full rebuild of idsInEnums (enum scan + alias scan). Only used for initial load.
     */
    private rebuildIdsInEnums(): void {
        this.rebuildEnumMemberIds();
        this.rebuildAliasIds();
        this.rebuildCategories();
    }

    /**
     * States that sit in the device's own channel but fill no slot of its type pattern — a litre
     * reading next to a fill level, for instance. The device editor lists them under their own name
     * and lets the user create them ("added states"); until they are delivered here they exist in
     * the object tree and nowhere else, so no widget can ever show them.
     *
     * Only alias and linkeddevices channels are scanned. Their content is curated by the user, one
     * datapoint at a time, while a hardware channel would contribute every datapoint its adapter
     * happens to expose — none of which anybody asked to see on a tile.
     */
    private addUserAddedStates(device: DevicesPatternControl): void {
        const channelId = device.storeId;
        if (!channelId.startsWith(ALIAS) && !channelId.startsWith(LINKEDDEVICES)) {
            return;
        }
        const usedIds = new Set(device.states.filter(state => state.id).map(state => state.id));
        // A pattern slot is addressed by name (`states.find(s => s.name === 'ACTUAL')`), so an added
        // state that carries the same name would be indistinguishable from it.
        const usedNames = new Set(device.states.map(state => state.name));
        const prefix = `${channelId}.`;
        const end = `${channelId}.\u9999`;
        const keys = this.getSortedKeys();

        for (let i = lowerBound(keys, prefix); i < keys.length; i++) {
            const key = keys[i];
            if (key > end) {
                break;
            }
            if (usedIds.has(key) || this.objects[key]?.type !== 'state') {
                continue;
            }
            const common = this.objects[key].common as ioBroker.StateCommon;
            let name =
                typeof common?.name === 'object'
                    ? common.name[this.adapter.language || 'en'] || common.name.en || ''
                    : common?.name || '';
            if (!name || usedNames.has(name)) {
                name = key.substring(prefix.length);
            }
            if (usedNames.has(name)) {
                continue;
            }
            usedNames.add(name);
            device.states.push({
                id: key,
                name,
                extra: true,
                indicator: false,
                required: false,
                write: common?.write,
                defaultRole: common?.role,
            });
        }
    }

    /**
     * Run ChannelDetector.detect() only for the given IDs. Returns newly detected devices.
     */
    private detectForIds(ids: string[]): DevicesPatternControl[] {
        if (!ids.length) {
            return [];
        }
        const keys = this.getSortedKeys();
        const usedIds: string[] = [];
        const result: DevicesPatternControl[] = [];

        for (const id of ids) {
            const detected = this.detector.detect({
                id,
                objects: this.objects,
                _usedIdsOptional: usedIds,
                _keysOptional: keys,
                ignoreCache: true,
            });
            if (detected) {
                for (const device of detected) {
                    const d = device as DevicesPatternControl;
                    // #597/#536: strip datapoints leaked from sibling channels of an alias grouping
                    removeForeignAliasStates(d, this.objects);
                    // ...and the same datapoint arriving on a second slot of the pattern
                    removeDuplicateStateIds(d);
                    this.resolveChannelId(d);
                    if (d.storeId) {
                        this.addUserAddedStates(d);
                        this.detectedFrom.set(d, id);
                        result.push(d);
                        break; // ignore "smaller" devices
                    }
                }
            }
        }

        return result;
    }

    /**
     * Remove the devices that are stored under, or were detected from, any of the given IDs.
     *
     * Matching the `storeId` alone missed a device detected from a state in a room: its `storeId`
     * is the channel, so taking the state out of the room left it behind, and putting it back
     * added another copy each time.
     */
    private removeDevicesForChannelIds(channelIds: string[]): void {
        if (!channelIds.length) {
            return;
        }
        const set = new Set(channelIds);
        this.allDevices = this.allDevices.filter(d => !set.has(d.storeId) && !set.has(this.detectedFrom.get(d) ?? ''));
    }

    /**
     * One device per `storeId`, in the order of `allDevices`.
     *
     * The same device is detected twice when its alias channel is scanned and one of its states is
     * in a room or a function on its own (#755): both resolve to the channel. The Device Manager
     * refuses a second card with the same ID, throws on every load and keeps the adapter busy. The
     * detection from the channel itself wins: it sees every datapoint of the channel in the type
     * pattern, while the one from the state lists some of them only as added states.
     */
    private uniqueDevices(devices: DevicesPatternControl[]): DevicesPatternControl[] {
        const fromItself = (d: DevicesPatternControl): boolean => this.detectedFrom.get(d) === d.storeId;
        const kept = new Map<string, DevicesPatternControl>();
        for (const device of devices) {
            const other = kept.get(device.storeId);
            if (!other || (fromItself(device) && !fromItself(other))) {
                kept.set(device.storeId, device);
            }
        }
        return devices.filter(d => kept.get(d.storeId) === d);
    }

    private findIdInEnums(lookForId: string): string {
        // Try to find room to which this device belongs to
        let useEnum = '';
        for (const enumId of this.enumIds) {
            if (enumId.startsWith('enum.rooms.')) {
                const enumObj: ioBroker.EnumObject = this.objects[enumId] as ioBroker.EnumObject;
                if (
                    enumObj?.common?.members?.includes(lookForId) ||
                    enumObj?.common?.members?.find(id => id.startsWith(`${lookForId}.`))
                ) {
                    useEnum = enumId;
                }
            }
        }
        if (!useEnum) {
            for (const enumId of this.enumIds) {
                if (enumId.startsWith('enum.functions.')) {
                    const enumObj: ioBroker.EnumObject = this.objects[enumId] as ioBroker.EnumObject;
                    if (
                        enumObj?.common?.members?.includes(lookForId) ||
                        enumObj?.common?.members?.find(id => id.startsWith(`${lookForId}.`))
                    ) {
                        useEnum = enumId;
                    }
                }
            }
        }

        if (!useEnum) {
            for (const enumId of this.enumIds) {
                const enumObj: ioBroker.EnumObject = this.objects[enumId] as ioBroker.EnumObject;
                if (
                    enumObj?.common?.members?.includes(lookForId) ||
                    enumObj?.common?.members?.find(id => id.startsWith(`${lookForId}.`))
                ) {
                    useEnum = enumId;
                }
            }
        }
        return useEnum;
    }

    /**
     * All devices, or only those that the GUI shows
     *
     * @param newDevices What happens with devices nobody has decided about
     */
    private getShownDevices(newDevices: NewDevices): DevicesPatternControl[] {
        const devices = this.uniqueDevices(this.allDevices).filter(d => d.storeId);
        const sources = this.getAliasSources(devices);
        return devices.filter(device =>
            isDeviceShown(
                this.describe(device),
                this.objects[device.storeId]?.common?.custom?.[this.adapter.namespace],
                newDevices,
                sources,
            ),
        );
    }

    private getAliasSources(devices: DevicesPatternControl[]): Set<string> {
        return getAliasSources(
            this.objects,
            devices.flatMap(device => device.states.map(state => state.id).filter(Boolean)),
        );
    }

    private describe(device: DevicesPatternControl): DetectedDevice {
        return { id: device.storeId, type: device.type, mainStateId: findMainStateId(device) };
    }

    /**
     * Rebuild enabledDevices from allDevices (cheap, no I/O, no detection).
     */
    private rebuildEnabledDevices(): boolean {
        const oldEnabledDevices = JSON.stringify(this.enabledDevices);
        this.enabledDevices = this.getShownDevices(getNewDevices(this.objects[`${this.adapter.namespace}.config`]));

        // Special case: the devices not from alias.0
        for (const device of this.enabledDevices) {
            // try to find a parent category
            const directParent = getParentId(device.storeId);
            // If the device's alias folder has been merged into a same-named enum.rooms.*,
            // route the device to the enum category instead.
            let parentId = this.aliasFolderRedirects.get(directParent) || directParent;
            if (parentId && this.categories?.has(parentId)) {
                device.parentId = parentId;
                continue;
            }
            // A device directly in alias.0 has no folder. Taken as its category, `alias.0` became a
            // category under `alias`, which hangs on nothing, and the device was never shown.
            if (isNamespaceRoot(parentId)) {
                device.parentId = ROOT_CATEGORY;
                continue;
            }
            if (parentId.startsWith(ALIAS) || parentId.startsWith(LINKEDDEVICES)) {
                device.parentId = parentId;
                let parentCategoryId = getParentId(parentId);
                // Create virtual category
                this.categories?.set(parentId, {
                    type: 'category',
                    id: parentId,
                    name: this.objects[parentId]
                        ? this.objects[parentId].common.name || parentId.split('.').pop() || ''
                        : '',
                    icon: this.objects[parentId] ? this.objects[parentId].common.icon : undefined,
                    color: this.objects[parentId] ? this.objects[parentId].common.color : undefined,
                    parent: isNamespaceRoot(parentCategoryId) ? ROOT_CATEGORY : parentCategoryId,
                    custom: this.objects[parentId]?.common.custom?.[this.adapter.namespace],
                });
                parentId = parentCategoryId;
                parentCategoryId = getParentId(parentId);
                while (parentId && !isNamespaceRoot(parentId) && !this.categories?.has(parentId)) {
                    // Create virtual category
                    this.categories?.set(parentId, {
                        type: 'category',
                        id: parentId,
                        name: this.objects[parentId]
                            ? this.objects[parentId].common.name || parentId.split('.').pop() || ''
                            : '',
                        icon: this.objects[parentId] ? this.objects[parentId].common.icon : undefined,
                        color: this.objects[parentId] ? this.objects[parentId].common.color : undefined,
                        parent: isNamespaceRoot(parentCategoryId) ? ROOT_CATEGORY : parentCategoryId,
                        custom: this.objects[parentId]?.common.custom?.[this.adapter.namespace],
                    });
                    parentId = parentCategoryId;
                    parentCategoryId = getParentId(parentId);
                }
            } else {
                // Try to find room to which this device belongs to
                let useEnum = this.findIdInEnums(device.storeId);
                useEnum ||= this.findIdInEnums(device.channelId);
                useEnum ||= this.findIdInEnums(device.deviceId);
                if (useEnum) {
                    device.parentId = useEnum;
                    let parentCategoryId = getParentId(useEnum);
                    // Do not overwrite a pre-existing category (e.g. one created by
                    // mergeAliasFoldersWithRoomEnums, which may carry merged icon/color/custom).
                    if (!this.categories?.has(useEnum)) {
                        this.categories?.set(useEnum, {
                            type: 'category',
                            id: useEnum,
                            name: this.objects[useEnum]
                                ? this.objects[useEnum].common.name || useEnum.split('.').pop() || ''
                                : '',
                            icon: this.objects[useEnum] ? this.objects[useEnum].common.icon : undefined,
                            color: this.objects[useEnum] ? this.objects[useEnum].common.color : undefined,
                            parent: parentCategoryId.split('.').length > 2 ? parentCategoryId : ROOT_CATEGORY,
                            custom: this.objects[useEnum]?.common.custom?.[this.adapter.namespace],
                        });
                    }
                    parentId = parentCategoryId;
                    parentCategoryId = getParentId(parentId);
                    while (parentId.split('.').length > 2 && parentId && !this.categories?.has(parentId)) {
                        // Create virtual category
                        this.categories?.set(parentId, {
                            type: 'category',
                            id: parentId,
                            name: this.objects[parentId]
                                ? this.objects[parentId].common.name || parentId.split('.').pop() || ''
                                : '',
                            icon: this.objects[parentId] ? this.objects[parentId].common.icon : undefined,
                            color: this.objects[parentId] ? this.objects[parentId].common.color : undefined,
                            parent: parentCategoryId.split('.').length > 2 ? parentCategoryId : ROOT_CATEGORY,
                            custom: this.objects[parentId]?.common.custom?.[this.adapter.namespace],
                        });
                        parentId = parentCategoryId;
                        parentCategoryId = getParentId(parentId);
                    }
                } else {
                    this.adapter.log.warn(`Cannot find parent for "${device.storeId}"!`);
                }
            }
        }

        return JSON.stringify(this.enabledDevices) !== oldEnabledDevices;
    }

    /**
     * For a given changed object ID, find the detection IDs (from idsInEnums) that are affected.
     * A state change affects its parent channel/device.
     *
     * All matches are collected: a state can be an enum member itself while its channel or device is
     * one too (e.g. a switch in a room, the whole device in a function). Stopping at the first match
     * left the device detected from the channel untouched, so a changed role never reached its widget.
     */
    private getAffectedChannelIds(id: string): string[] {
        const affected: string[] = [];
        const parentId = getParentId(id);
        const grandParentId = parentId ? getParentId(parentId) : '';

        // Grandparent (state under device>channel hierarchy), parent (state under a channel) and the
        // ID itself — outermost first, so the bigger device is detected before its single states
        for (const candidate of [grandParentId, parentId, id]) {
            if (candidate && this.idsInEnums.includes(candidate) && !affected.includes(candidate)) {
                affected.push(candidate);
            }
        }

        // Check if any existing device references this ID in its states
        for (const device of this.allDevices) {
            if (device.storeId === id || device.states.some(s => s.id === id)) {
                if (!affected.includes(device.storeId)) {
                    affected.push(device.storeId);
                }
            }
        }

        return affected;
    }

    // ── GUI notification ───────────────────────────────────────────────

    /**
     * Debounced GUI notification (100ms) to batch rapid changes.
     */
    private scheduleNotify(): void {
        if (this.notifyTimeout) {
            this.adapter.clearTimeout(this.notifyTimeout);
        }
        this.notifyTimeout = this.adapter.setTimeout(async () => {
            this.notifyTimeout = null;
            this.adapter.log.debug(`Update objects because of: ${this.invalidatedIds.join(', ')}`);
            this.invalidatedIds = [];
            try {
                await this.sendCommandToGui({ command: 'all' });
            } catch {
                // GUI may not be open — ignore
            }
        }, 100);
    }

    /**
     * The adapter is shutting down.
     *
     * The base class has nothing to tear down, but the debounce timer above does outlive an
     * unload: its callback talks to the GUI through an adapter that is already gone. Under
     * `common.mode: daemon` the process ends anyway, but this adapter also runs in compact mode,
     * where it does not.
     */
    public override destroy(): void {
        if (this.notifyTimeout) {
            this.adapter.clearTimeout(this.notifyTimeout);
            this.notifyTimeout = null;
        }
        super.destroy();
    }

    // ── Object change (incremental) ───────────────────────────────────

    public objectChange(id: string, obj: ioBroker.Object | null | undefined): void {
        const oldObj = this.objects[id];
        if (!oldObj && !obj) {
            return;
        }

        // Case 0: The settings of the GUI. They are in `native`, which the cache ignores otherwise
        if (id === `${this.adapter.namespace}.config`) {
            if (obj) {
                this.objects[id] = obj;
            } else {
                delete this.objects[id];
            }
            this.invalidateKeys();
            if (this.loaded && getNewDevices(oldObj) !== getNewDevices(obj)) {
                this.rebuildCategories();
                if (this.rebuildEnabledDevices()) {
                    this.invalidatedIds.push(id);
                    this.scheduleNotify();
                }
            }
            return;
        }

        // Update local cache
        if (obj) {
            // We must compare only common part, and the ACL: `dm:loadItems` answers with it who may read what
            if (
                JSON.stringify(obj.common) !== JSON.stringify(this.objects[id]?.common) ||
                JSON.stringify(obj.acl) !== JSON.stringify(this.objects[id]?.acl)
            ) {
                this.objects[id] = obj;
            }
        } else {
            delete this.objects[id];
        }
        this.invalidateKeys();

        // Case 1: Enum changed — rebuild enum member IDs + alias IDs, detect only the diff
        if (oldObj?.type === 'enum' || obj?.type === 'enum' || obj?.type === 'folder' || oldObj?.type === 'folder') {
            const oldIds = [...this.idsInEnums];
            this.rebuildIdsInEnums();

            const removed = oldIds.filter(x => !this.idsInEnums.includes(x));
            const added = this.idsInEnums.filter(x => !oldIds.includes(x));

            if (removed.length) {
                this.removeDevicesForChannelIds(removed);
            }
            if (added.length) {
                this.allDevices.push(...this.detectForIds(added));
            }

            if (this.rebuildEnabledDevices()) {
                if (!this.invalidatedIds.includes(id)) {
                    this.invalidatedIds.push(id);
                }
                this.scheduleNotify();
            }
            return;
        }

        // Case 2: Object under alias.* or linkeddevices.* — only alias scan needed, enum members unchanged
        if (id.startsWith(ALIAS) || id.startsWith(LINKEDDEVICES)) {
            const oldIds = [...this.idsInEnums];
            this.rebuildAliasIds();

            const affected = this.getAffectedChannelIds(id);
            const removedFromEnums = oldIds.filter(x => !this.idsInEnums.includes(x));
            const addedToEnums = this.idsInEnums.filter(x => !oldIds.includes(x));

            const toRemove = [...new Set([...affected, ...removedFromEnums])];
            this.removeDevicesForChannelIds(toRemove);

            const toDetect = [...new Set([...affected.filter(x => this.idsInEnums.includes(x)), ...addedToEnums])];
            if (toDetect.length) {
                this.allDevices.push(...this.detectForIds(toDetect));
            }

            if (this.rebuildEnabledDevices()) {
                if (!this.invalidatedIds.includes(id)) {
                    this.invalidatedIds.push(id);
                }
                this.scheduleNotify();
            }
            return;
        }

        // Case 3: Only the enabled flag changed — just rebuild the filter (no detection)
        const customKey = this.adapter.namespace;
        const oldEnabled = oldObj?.common?.custom?.[customKey]?.enabled;
        const newEnabled = obj?.common?.custom?.[customKey]?.enabled;
        if (oldEnabled !== newEnabled) {
            if (this.rebuildEnabledDevices()) {
                if (!this.invalidatedIds.includes(id)) {
                    this.invalidatedIds.push(id);
                }
                this.scheduleNotify();
            }
            return;
        }

        // Case 4: Object referenced by idsInEnums or existing device changed
        const affected = this.getAffectedChannelIds(id);
        if (affected.length) {
            this.removeDevicesForChannelIds(affected);
            // Re-detect even when the object was deleted: losing one datapoint rarely invalidates
            // the whole device, and skipping this dropped it from the widget list until the next
            // adapter restart. A channel that no longer forms a device simply yields nothing.
            this.allDevices.push(...this.detectForIds(affected));
            if (this.rebuildEnabledDevices()) {
                if (!this.invalidatedIds.includes(id)) {
                    this.invalidatedIds.push(id);
                }
                this.scheduleNotify();
            }
        }
    }

    // ── Initial full detection (called once) ──────────────────────────

    private async initialLoad(): Promise<void> {
        // Read all objects from DB — only done ONCE
        const res = await this.adapter.getObjectListAsync({ include_docs: true });
        const rows = res?.rows || [];
        for (const row of rows) {
            this.objects[row.doc._id] = row.doc;
        }
        this.invalidateKeys();

        // Build idsInEnums
        this.rebuildIdsInEnums();

        // Detect ALL devices
        this.allDevices = this.detectForIds(this.idsInEnums);

        // Filter enabled
        this.rebuildEnabledDevices();

        // Subscribe to all object changes for incremental updates
        await this.adapter.subscribeForeignObjectsAsync('*');
    }

    // ── Detected devices, for consumers outside the widget GUI ────────

    /**
     * The devices this adapter manages, once detection has run.
     *
     * Returned raw so a second presentation — the ioBroker Device Manager, see
     * `lib/DeviceManagement.ts` — can build its cards from it instead of running the whole detection
     * a second time. All of them, like the adapter's own tab lists them: whether a device is enabled
     * for the widget GUI only decides what `loadItems` below hands to that GUI (issue #693).
     */
    public async getDetectedDevices(): Promise<{ device: DevicesPatternControl; obj: ioBroker.Object }[]> {
        if (!this.loaded) {
            this.loaded = this.initialLoad();
        }
        await this.loaded;
        const result: { device: DevicesPatternControl; obj: ioBroker.Object }[] = [];
        for (const device of this.uniqueDevices(this.allDevices)) {
            const obj = this.objects[device.storeId];
            if (obj) {
                result.push({ device, obj });
            }
        }
        return result;
    }

    /**
     * The devices that are in no room, and how many the GUI would show in addition if it showed new devices by itself
     */
    public getDevicesWithoutRoom(): Promise<{ devices: DeviceWithoutRoom[]; hidden: number }> {
        this.roomSearch ||= this.searchDevicesWithoutRoom().finally(() => {
            this.roomSearch = null;
        });
        return this.roomSearch;
    }

    private async searchDevicesWithoutRoom(): Promise<{ devices: DeviceWithoutRoom[]; hidden: number }> {
        this.loaded ||= this.initialLoad();
        await this.loaded;

        // The search makes pauses, and the objects may change meanwhile
        const objects = { ...this.objects };
        const keys = [...this.getSortedKeys()];
        const known = this.uniqueDevices(this.allDevices);
        const devices = await findDevicesWithoutRoom({
            objects,
            keys,
            known: known.map(device => this.describe(device)),
            aliasSources: this.getAliasSources(known),
            detect: id =>
                (
                    (this.detector.detect({
                        id,
                        objects,
                        _keysOptional: keys,
                        ignoreCache: true,
                    }) as DevicesPatternControl[] | null) || []
                )
                    .map(device => {
                        this.resolveChannelId(device);
                        return this.describe(device);
                    })
                    .filter(device => device.id),
            getName: obj => this.getObjectDisplayName(obj),
            pause: () => new Promise(resolve => setImmediate(resolve)),
        });
        return { devices, hidden: this.getShownDevices('show').length - this.enabledDevices.length };
    }

    /** An object from the already-loaded cache, so a consumer need not re-read what is in memory. */
    public getCachedObject(id: string): ioBroker.Object | undefined {
        return this.objects[id];
    }

    // ── Widget list for the WidgetsManager GUI ────────────────────────

    protected async loadItems(): Promise<void> {
        if (!this.loaded) {
            this.loaded = this.initialLoad();
        }
        await this.loaded;
        this.widgets = new Map();

        for (const device of this.enabledDevices) {
            const obj = this.objects[device.storeId];
            if (!obj) {
                continue;
            }

            const name =
                typeof obj.common.name === 'object'
                    ? obj.common.name[this.adapter.language || 'en'] || obj.common.name.en || device.storeId
                    : obj.common.name || device.storeId;

            const icon = obj.common.icon || undefined;
            const color = obj.common.color || undefined;

            // delete all empty states
            for (let i = device.states.length - 1; i >= 0; i--) {
                // delete empty lines
                if (!device.states[i].id) {
                    device.states.splice(i, 1);
                    continue;
                }
                // We must deliver role, as in some widgets it is used to determine the widget type.
                // Use the actual object's common.role; fall back to the type-detector pattern role
                // so detection still works when an adapter omits common.role on the state.
                const role = device.states[i].role;
                device.states[i].stateRole =
                    this.objects[device.states[i].id]?.common?.role ?? (typeof role === 'string' ? role : undefined);
                // Deliver the unit so the GUI can normalize/convert values (e.g. power W <-> kW).
                const unit = (this.objects[device.states[i].id]?.common as ioBroker.StateCommon | undefined)?.unit;
                device.states[i].unit = typeof unit === 'string' ? unit : undefined;
                /** Remove useless for GUI information */
                if (device.states[i].original) {
                    delete device.states[i].original;
                }
                if (device.states[i].role) {
                    delete device.states[i].role;
                }
                if (device.states[i].channelRole) {
                    delete device.states[i].channelRole;
                }
                if (device.states[i].ignoreRole) {
                    delete device.states[i].ignoreRole;
                }
                if (device.states[i].statesDefined) {
                    delete device.states[i].statesDefined;
                }
                if (device.states[i].searchInParent) {
                    delete device.states[i].searchInParent;
                }
                if (device.states[i].enums) {
                    delete device.states[i].enums;
                }
                if (device.states[i].noDeviceDetection) {
                    delete device.states[i].noDeviceDetection;
                }
                if (device.states[i].multiple) {
                    delete device.states[i].multiple;
                }
                if (device.states[i].stateName) {
                    delete device.states[i].stateName;
                }
                if (device.states[i].objectType) {
                    delete device.states[i].objectType;
                }
                if (device.states[i].state) {
                    delete device.states[i].state;
                }
            }

            // Support of categories only in aliases.
            const customData = obj.common.custom?.[this.adapter.namespace];
            // A widget assigned to a category whose object is gone (folder deleted or renamed)
            // would end up in no category at all and silently disappear from the GUI — with the
            // "show in GUI" switch seemingly doing nothing. Fall back to the object tree instead.
            // Only a *missing object* counts: a category that merely got filtered out this round
            // must keep its widgets, otherwise a deliberate assignment would be undone silently.
            let parent = customData?.parent || device.parentId;
            if (customData?.parent && customData.parent !== ROOT_CATEGORY && !this.objects[customData.parent]) {
                this.adapter.log.warn(
                    `Widget ${device.storeId} is assigned to the no longer existing category "${customData.parent}" — showing it in "${device.parentId}". Move it once to store the new category.`,
                );
                parent = device.parentId;
            }
            this.widgets.set(device.storeId, {
                type: 'widget',
                id: device.storeId,
                name,
                icon,
                color,
                parent,
                control: {
                    type: device.type,
                    states: device.states,
                    storeId: '',
                    parentId: '',
                    deviceId: '',
                    channelId: '',
                },
                custom: obj.common.custom?.[this.adapter.namespace],
            });
        }

        // Remove empty categories, repeatedly: dropping a leaf can leave its parent empty, and a
        // parent visited before its child was removed still looked occupied. `Map.forEach` follows
        // the insertion order, so a single pass leaves empty branches behind.
        let someDeleted: boolean;
        do {
            someDeleted = false;
            for (const id of [...(this.categories?.keys() || [])]) {
                if (id === ROOT_CATEGORY) {
                    continue;
                }
                let empty = true;
                this.widgets?.forEach(widget => {
                    if (widget.parent === id) {
                        empty = false;
                    }
                });
                this.categories?.forEach(c => {
                    if (c.parent === id) {
                        empty = false;
                    }
                });
                if (!empty) {
                    continue;
                }
                // Keep categories marked with showEmpty in custom settings,
                // or that contain plugin / custom widgets.
                const obj = this.objects[id];
                const custom = (obj?.common as Record<string, unknown>)?.custom as
                    | Record<string, Record<string, unknown>>
                    | undefined;
                const keep =
                    custom &&
                    Object.values(custom).some(
                        c => c?.showEmpty || (Array.isArray(c?.customWidgets) && c.customWidgets.length > 0),
                    );
                if (!keep) {
                    this.categories?.delete(id);
                    someDeleted = true;
                }
            }
        } while (someDeleted);
    }
}
