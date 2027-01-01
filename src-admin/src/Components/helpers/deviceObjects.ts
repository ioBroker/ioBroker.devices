/**
 * What the device list writes: creating, changing and deleting the objects of a device and its rooms and functions.
 * Its mapping is saved in `deviceMapping.ts`.
 *
 * Nothing in here knows the list; it gets the connection and the cached objects and tells whether something changed.
 */
import type { ExternalDetectorState } from '@iobroker/type-detector';
import { I18n, Utils, type AdminConnection } from '@iobroker/gui-components';

import type { PatternControlEx } from '../../types';
import type { ObjectAccess } from './deviceMapping';
import {
    findMainStateId,
    getAddedChannelStates,
    getAutoStateName,
    getSmartName,
    getStateCommonType,
    getStatesToCreate,
    setSmartName,
} from './utils';

/** The same with the IDs of all rooms and functions */
export interface EnumAccess extends ObjectAccess {
    enumIDs: string[];
}

/**
 * A device that `createDeviceObjects` wrote and the user has not confirmed yet. The editor opens on the
 * fresh device automatically as the second step of the wizard: Save is enabled right away and
 * confirms the creation as it is, Cancel takes it back. Only that automatic opening keeps the
 * note — opening the device any other way, saving it once, or navigating elsewhere drops it.
 */
export interface CreatedDevice {
    channelId: string;
    /**
     * The channel path was unused on the server when `createDeviceObjects` started. Then everything below
     * it was written during this creation — by `createDeviceObjects` itself, or by the editor's dialogs
     * that write straight away (add state, import state, edit state) — and the whole subtree can go.
     * If the path was taken (the object cache lagging behind the wizard's check), only what
     * `createDeviceObjects` itself wrote is removed, so a foreign object never loses its children.
     */
    wasFree: boolean;
    /** What `createDeviceObjects` wrote — the fallback when `wasFree` is false. */
    stateIds: string[];
    /** The enums `createDeviceObjects` put the channel into — the only ones it may leave when `wasFree` is false. */
    functions: string[];
    rooms: string[];
}

/** What the wizard for a new device gives */
export interface NewDevice {
    id: string;
    type: string;
    icon: string;
    color?: string;
    name: string;
    states: ExternalDetectorState[];
    functions?: string[];
    rooms?: string[];
}

/** Name, color and icon of a device */
export interface DeviceProperties {
    name?: string;
    smartName?: string | false;
    color?: string;
    icon?: string;
}

/**
 * Is `id` unused on the server? Asked before every copy, because the answer decides whether a
 * failed one may be cleaned up afterwards. The object cache can lag behind, so this asks the
 * server, and any error counts as "occupied" — a doubtful answer must never license a delete.
 */
export async function isPathFree(socket: AdminConnection, id: string): Promise<boolean> {
    try {
        return !(await socket.getObject(id));
    } catch {
        return false;
    }
}

/**
 * Remove what a failed copy left behind at the target path — but only if that path was free
 * before the copy started, which is what `targetWasFree` records. Then everything below it was
 * written by this copy, and removing it keeps an incomplete device from shadowing the original.
 *
 * If the path was already taken, the copy wrote INTO a foreign device rather than creating one.
 * A recursive delete would then destroy that device's whole subtree — objects the user never
 * asked to touch — so the debris is left in place and only logged.
 */
export async function removePartialCopy(
    socket: AdminConnection,
    targetPath: string,
    targetWasFree: boolean,
): Promise<void> {
    if (!targetWasFree) {
        console.warn(`Partial copy left at ${targetPath}: the path was already in use, so it is not deleted`);
        return;
    }
    try {
        await socket.delObjects(targetPath, true);
    } catch {
        // The copy already failed — a failing cleanup must not mask that with a second error.
    }
}

/**
 * Save the name, color and icon of a device
 *
 * @param access Connection and the objects
 * @param device The device
 * @param data What the editor gave
 * @param iot Instance of `iot` and its setting for the smart names
 * @param iot.instance e.g. `iot.0`, empty if it is not installed
 * @param iot.noCommon The names are not in `common`
 * @returns Whether something was written
 */
export async function saveProperties(
    access: ObjectAccess,
    device: PatternControlEx,
    data: DeviceProperties,
    iot: { instance: string; noCommon: boolean },
): Promise<boolean> {
    const { socket, objects } = access;
    let somethingChanged = false;
    const language = I18n.getLanguage();
    const channelId = device.channelId;
    const oldName = Utils.getObjectNameFromObj(objects[channelId], language);
    let mainStateObj: ioBroker.StateObject | null | undefined;
    let oldSmartName: string | false | undefined | null;

    // Find mainStateID anew
    const mainStateId = findMainStateId(device);

    if (mainStateId) {
        mainStateObj = (await socket.getObject(mainStateId)) as ioBroker.StateObject | null | undefined;
        if (mainStateObj) {
            oldSmartName = getSmartName(mainStateObj, iot.noCommon, iot.instance, language);
        }
    }
    if (
        objects[channelId]?.common &&
        (oldName !== data.name ||
            oldSmartName !== data.smartName ||
            (objects[channelId].common.color || '') !== data.color ||
            (objects[channelId].common.icon || '') !== data.icon)
    ) {
        // update channel
        let obj: ioBroker.Object | null | undefined = await socket.getObject(channelId);
        obj ||= {} as ioBroker.Object;
        obj.common ||= {} as ioBroker.ObjectCommon;
        obj.native ||= {};

        if (!obj.common.name || typeof obj.common.name !== 'object') {
            obj.common.name = { [language]: data.name } as ioBroker.StringOrTranslated;
        } else {
            obj.common.name[language] = data.name || '';
        }
        // obj._id = data.name.replace(Utils.FORBIDDEN_CHARS, '_').replace(/\s/g, '_').replace(/\./g, '_');
        if (obj.type !== 'state') {
            // The role of a state says what it is: with the device type in it, the device was not detected anymore
            obj.common.role = device.type;
        }
        obj.common.color = data.color;
        if (!data.color) {
            delete obj.common.color;
        }
        obj.common.icon = data.icon;
        if (!data.icon) {
            delete obj.common.icon;
        }
        obj.type ||= 'channel';

        if (mainStateObj && oldSmartName !== data.smartName) {
            // The device can be the state itself. Then the name goes into the object that is written below,
            // which would overwrite it otherwise
            const isSameObject = mainStateObj._id === obj._id;
            setSmartName(
                isSameObject ? (obj as ioBroker.StateObject) : mainStateObj,
                data.smartName,
                iot.noCommon,
                iot.instance,
                language,
            );
            if (!isSameObject) {
                await socket.setObject(mainStateObj._id, mainStateObj);
            }
        }

        await socket.setObject(obj._id, obj);
        somethingChanged = true;
    }
    return somethingChanged;
}

/**
 * Put a device into rooms and functions and take it out of all others
 *
 * @param access Connection, the objects and all rooms and functions
 * @param channelId The device
 * @param functions All functions of the device; `undefined` leaves them as they are
 * @param rooms All rooms of the device; `undefined` leaves them as they are
 * @returns Whether something was written
 */
export async function setEnumsOfDevice(
    access: EnumAccess,
    channelId: string,
    functions?: string[],
    rooms?: string[],
): Promise<boolean> {
    const { socket, objects, enumIDs } = access;
    let somethingChanged = false;

    for (const id of enumIDs) {
        const wanted = id.startsWith('enum.functions.') ? functions : id.startsWith('enum.rooms.') ? rooms : undefined;
        if (!wanted) {
            continue;
        }
        const include = wanted.includes(id);
        if (include === !!objects[id]?.common?.members?.includes(channelId)) {
            continue;
        }
        const obj = (await socket.getObject(id)) as ioBroker.EnumObject | null | undefined;
        if (!obj) {
            continue;
        }
        obj.common ||= {} as ioBroker.EnumCommon;
        obj.common.members ||= [];
        if (include) {
            obj.common.members.push(channelId);
        } else {
            const pos = obj.common.members.indexOf(channelId);
            if (pos === -1) {
                continue;
            }
            obj.common.members.splice(pos, 1);
        }
        obj.common.members.sort();
        await socket.setObject(obj._id, obj);
        somethingChanged = true;
    }

    return somethingChanged;
}

/**
 * Delete a device with its states and take it out of all rooms and functions
 *
 * @param access Connection, the objects and all rooms and functions
 * @param device The device
 */
export async function deleteDeviceObjects(access: EnumAccess, device: PatternControlEx): Promise<void> {
    const { socket, objects, enumIDs } = access;
    // remove this device from all enums
    for (let i = 0; i < enumIDs.length; i++) {
        const enumId = enumIDs[i];
        if (objects[enumId]?.common?.members) {
            if (
                device.states.find(state => state.id && objects[enumId].common.members.includes(state.id)) ||
                objects[enumId].common.members.includes(device.channelId)
            ) {
                const obj: ioBroker.EnumObject | null | undefined = (await socket.getObject(enumId)) as
                    | ioBroker.EnumObject
                    | null
                    | undefined;
                if (!obj?.common?.members) {
                    continue;
                }
                const members: string[] = [];

                obj.common.members.forEach(sid => {
                    if (!device.states.find(state => state.id === sid) && sid !== device.channelId) {
                        members.push(sid);
                    }
                });

                if (JSON.stringify(members) !== JSON.stringify(obj.common.members)) {
                    obj.common.members = members;
                    await socket.setObject(obj._id, obj);
                }
            }
        }
    }

    // delete all states of this device
    for (let i = 0; i < device.states.length; i++) {
        const state = device.states[i];
        if (state.id) {
            const id = state.id;
            await socket.delObject(id);
        }
    }

    // Also delete the states the type-detector did not map (manually added ones).
    // copyDevice copies them via getAddedChannelStates, but they are not part of
    // device.states, so a move/rename (copy + delete) or a plain delete left them
    // behind under the old channel as orphans.
    const addedStates = getAddedChannelStates(device, objects);
    for (let i = 0; i < addedStates.length; i++) {
        if (addedStates[i].id) {
            await socket.delObject(addedStates[i].id);
        }
    }

    const mainStateId = findMainStateId(device);

    if (device.channelId && mainStateId && device.channelId !== mainStateId) {
        await socket.delObject(device.channelId);
    }
}

/**
 * Write a new device with its states, rooms and functions
 *
 * @param access Connection, the objects and all rooms and functions
 * @param options What the wizard gave
 * @param states The states of the device
 * @returns What was written, so that it can be taken back with `discardCreatedDevice`
 */
export async function createDeviceObjects(
    access: EnumAccess,
    options: NewDevice,
    states: ExternalDetectorState[],
): Promise<CreatedDevice> {
    const { socket } = access;
    // try to find channelRole
    const role = states.find(item => item.defaultChannelRole);

    const obj: ioBroker.ChannelObject = {
        _id: options.id,
        common: {
            name: { [I18n.getLanguage()]: options.name } as ioBroker.StringOrTranslated,
            role: role?.defaultChannelRole || options.type,
            icon: options.icon,
            color: options.color,
        },
        native: {},
        type: 'channel',
    };

    // Note down what is written here. The editor opens on this device by itself, and its
    // Cancel has to be able to undo the creation — see `discardCreatedDevice`. Asked before
    // the first write, and on the server, for the same reason `removePartialCopy` does.
    const created: CreatedDevice = {
        channelId: options.id,
        wasFree: await isPathFree(socket, options.id),
        stateIds: [],
        functions: options.functions || [],
        rooms: options.rooms || [],
    };

    // create a channel
    await socket.setObject(options.id, obj);

    for (const state of getStatesToCreate(states)) {
        const common: ioBroker.StateCommon = {
            // Named like the states the editor creates later, after the device's path (issue #696)
            name: getAutoStateName(`${options.id}.${state.name}`),
            role: state.defaultRole,
            type: getStateCommonType(state),
            read: state.read === undefined ? true : state.read,
            write: state.write === undefined ? false : state.write,
            alias: {
                id: '',
            },
        };
        if (state.defaultStates) {
            common.states = state.defaultStates;
        }

        // min/max/step are intentionally left unset here: at creation the alias has no source
        // yet (alias.id === ''). They are inherited from the source when an id is assigned in
        // the editor (issue #22). Only the pattern's default unit is applied up-front.
        if (state.defaultUnit) {
            common.unit = state.defaultUnit;
        } else if (state.unit) {
            common.unit = state.unit;
        }

        const obj: ioBroker.StateObject = {
            _id: `${options.id}.${state.name}`,
            common,
            native: {},
            type: 'state',
        };
        await socket.setObject(`${options.id}.${state.name}`, obj);
        created.stateIds.push(obj._id);
    }

    await setEnumsOfDevice(access, options.id, options.functions, options.rooms);

    return created;
}

/**
 * Take back a device that was created but never confirmed.
 *
 * Creating a device writes the channel, its mandatory states and the enum memberships straight
 * away, and only then opens the editor. Cancelling that editor used to leave all of it behind,
 * although the user had saved nothing.
 *
 * The channel was free when the creation started (the wizard refuses a taken name, and
 * `wasFree` re-checked it on the server), so everything below it belongs to this creation —
 * including what the editor's own dialogs wrote in the meantime, which do not wait for Save
 * (add state, import state, edit state). Hence the whole subtree is removed, the same way a
 * folder is deleted. `deleteDeviceObjects` is deliberately not used: it enumerates a device from the
 * detector's view, which is right for a device that has lived for a while and wrong for one
 * whose contents were written a moment ago.
 *
 * Enums first, while the channel still exists. The same distinction as for the objects: a
 * channel that was free belonged to no enum before `createDeviceObjects` put it there, so it may
 * leave them all (empty lists make `setEnumsOfDevice` remove it everywhere). A channel that
 * already existed may have been in rooms of its own — then only the memberships this creation
 * added are taken back, by removing exactly those from the lists the channel is kept in.
 *
 * @param access Connection, the objects and all rooms and functions
 * @param created The device `createDeviceObjects` wrote
 * @param device The device as it is in the list, if it is there already
 */
export async function discardCreatedDevice(
    access: EnumAccess,
    created: CreatedDevice,
    device: PatternControlEx | undefined,
): Promise<void> {
    const { socket } = access;
    try {
        if (created.wasFree) {
            await setEnumsOfDevice(access, created.channelId, [], []);
        } else {
            await setEnumsOfDevice(
                access,
                created.channelId,
                (device?.functions || []).filter(id => !created.functions.includes(id)),
                (device?.rooms || []).filter(id => !created.rooms.includes(id)),
            );
        }
    } catch (e) {
        console.warn(`Cannot remove ${created.channelId} from its enums: ${e as Error}`);
    }
    if (created.wasFree) {
        try {
            await socket.delObjects(created.channelId, true);
        } catch (e) {
            console.warn(`Cannot delete ${created.channelId}: ${e as Error}`);
        }
        return;
    }
    // The path was already taken when the creation started, so only the objects written by
    // `createDeviceObjects` are removed — never the children of whatever was there before.
    for (const id of created.stateIds) {
        try {
            await socket.delObject(id);
        } catch (e) {
            console.warn(`Cannot delete ${id}: ${e as Error}`);
        }
    }
    try {
        await socket.delObject(created.channelId);
    } catch (e) {
        console.warn(`Cannot delete ${created.channelId}: ${e as Error}`);
    }
}
