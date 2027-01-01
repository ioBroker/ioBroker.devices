/** Saving which datapoints the states of a device use: the sources of an alias or of a device of `linkeddevices` */
import type { AdminConnection } from '@iobroker/gui-components';

import type { PatternControlEx } from '../../types';
import { isFormulaChanged, isSameAliasSource, isStatesChanged, needsAutoStateName } from './aliasMapping';
import {
    getAliasCommonType,
    getAutoStateName,
    inheritCommonFromSource,
    keepStateWhenCleared,
    normalizeStates,
    resolveAliasWrite,
} from './utils';

const ALIAS = 'alias.';
const LINKEDDEVICES = 'linkeddevices.';

/** The connection and the objects as they were read last */
export interface ObjectAccess {
    socket: AdminConnection;
    objects: Record<string, ioBroker.Object>;
}

/** What the editor of a device gives: source, formulas and value list of its states by their names */
export interface DeviceMapping {
    ids: Record<string, string | { read: string; write: string }>;
    fx: Record<string, { read?: string; write?: string }>;
    states: Record<string, { [value: string]: string } | undefined>;
}

/**
 * Resolve the `common` of the state an alias points to, so the alias can inherit its display
 * metadata (min/max/unit/step/states). Issue #22. The id may be a plain string or a `{read, write}` map.
 *
 * @param access Connection and the objects
 * @param idEntry The mapping the editor holds for one state — one id, or a read/write pair
 * @param prefer Which half of a read/write pair to resolve. Display metadata describes what the
 * alias reports, so it comes from the read id; whether the alias can be written is decided by
 * the datapoint a write lands on, so `resolveAliasWrite` asks for the write one.
 */
export async function getAliasSourceCommon(
    access: ObjectAccess,
    idEntry: string | { read: string; write: string } | undefined,
    prefer: 'read' | 'write' = 'read',
): Promise<ioBroker.StateCommon | undefined> {
    const sourceId =
        typeof idEntry === 'string'
            ? idEntry
            : prefer === 'write'
              ? idEntry?.write || idEntry?.read
              : idEntry?.read || idEntry?.write;
    if (!sourceId) {
        return undefined;
    }
    let obj = access.objects[sourceId] as ioBroker.StateObject | undefined;
    if (!obj) {
        try {
            obj = ((await access.socket.getObject(sourceId)) as ioBroker.StateObject | null) || undefined;
        } catch {
            return undefined;
        }
    }
    return obj?.common;
}

/**
 * The `common` of the datapoint a write to this mapping would land on.
 *
 * The same as the source unless the editor maps read and write onto two different datapoints —
 * then only the write half decides whether the alias can be written at all.
 *
 * @param access Connection and the objects
 * @param idEntry The mapping the editor holds for one state — one id, or a read/write pair
 * @param sourceCommon The already resolved read-side common, reused where both halves agree
 */
async function getAliasWriteTargetCommon(
    access: ObjectAccess,
    idEntry: string | { read: string; write: string } | undefined,
    sourceCommon: ioBroker.StateCommon | undefined,
): Promise<ioBroker.StateCommon | undefined> {
    if (typeof idEntry === 'string' || !idEntry?.write || idEntry.write === idEntry.read) {
        return sourceCommon;
    }
    return getAliasSourceCommon(access, idEntry, 'write');
}

/**
 * Save the mapping of a device in `alias.0`
 *
 * @param access Connection and the objects
 * @param device The device; a state that did not exist gets its ID
 * @param data What the editor gave
 * @returns Whether a state was added
 */
async function saveAliasMapping(access: ObjectAccess, device: PatternControlEx, data: DeviceMapping): Promise<boolean> {
    const { socket } = access;
    const { channelId } = device;
    let somethingChanged = false;
    const processed: string[] = [];
    for (let s = 0; s < device.states.length; s++) {
        const state = device.states[s];
        // If a state with the same name already processed, ignore it
        if (processed.includes(state.name)) {
            continue;
        }
        processed.push(state.name);

        const obj = state.id ? await socket.getObject(state.id) : null;
        if (obj?.common?.alias) {
            // Only what the editor really changed: the editor shows a missing formula as an
            // empty one, and taking them as different rewrote every state of the device on
            // each save - with its name and type (issue #725)
            const sourceChanged = !isSameAliasSource(obj.common.alias.id, data.ids[state.name]);
            if (!keepStateWhenCleared(state, device.states, data.ids) && !data.ids[state.name]) {
                // delete state
                await socket.delObject(state.id);
            } else if (
                sourceChanged ||
                isFormulaChanged(obj.common.alias, data.fx[state.name]) ||
                isStatesChanged(normalizeStates(obj.common.states), data.states[state.name])
            ) {
                // update state
                const stateObj: ioBroker.StateObject | null | undefined = (await socket.getObject(state.id)) as
                    | ioBroker.StateObject
                    | null
                    | undefined;

                if (stateObj) {
                    stateObj.common ||= {} as ioBroker.StateCommon;
                    if (needsAutoStateName(stateObj.common.name, state.name, sourceChanged)) {
                        stateObj.common.name = getAutoStateName(stateObj._id);
                    }
                    if (stateObj.common.alias) {
                        stateObj.common.alias.id = data.ids[state.name];
                    } else {
                        stateObj.common.alias = { id: data.ids[state.name] };
                    }
                    if (!data.fx[state.name].read) {
                        delete stateObj.common.alias.read;
                    } else {
                        stateObj.common.alias.read = data.fx[state.name].read;
                    }
                    if (!data.fx[state.name].write) {
                        delete stateObj.common.alias.write;
                    } else {
                        stateObj.common.alias.write = data.fx[state.name].write;
                    }

                    // Update states of state
                    if (data.states[state.name]) {
                        stateObj.common.states = data.states[state.name];
                    }

                    const sourceCommon = await getAliasSourceCommon(access, data.ids[state.name]);

                    // The mapping just changed, so the source may be one that uses
                    // another of the types the pattern allows — issue #614.
                    stateObj.common.type = getAliasCommonType(
                        state,
                        sourceCommon?.type,
                        !stateObj.common.alias?.read && !stateObj.common.alias?.write,
                    );

                    // Inherit min/max/unit/step from the (possibly new) source if the
                    // alias does not define them yet — issue #22.
                    inheritCommonFromSource(stateObj.common, sourceCommon);

                    // The new mapping may reach a datapoint that cannot be written —
                    // a thermostat setpoint pointed at a bare temperature sensor. The
                    // alias has to say so, or the widget keeps offering a dial for it.
                    stateObj.common.write = resolveAliasWrite(
                        state.write,
                        stateObj.common.write,
                        await getAliasWriteTargetCommon(access, data.ids[state.name], sourceCommon),
                    );

                    await socket.setObject(stateObj._id, stateObj);
                }
            } // else nothing changed
        } else if (data.ids[state.name]) {
            state.id ||= `${channelId}.${state.name}`;

            // Object not yet exists or invalid
            let stateObj: ioBroker.StateObject | null | undefined;
            try {
                stateObj = (await socket.getObject(state.id)) as ioBroker.StateObject | null | undefined;
            } catch {
                // ignore
            }
            stateObj ||= {} as ioBroker.StateObject;
            stateObj._id = state.id;
            stateObj.native ||= {};
            stateObj.type = 'state';
            stateObj.common ||= {} as ioBroker.StateCommon;

            const common = stateObj.common;
            if (common.alias) {
                common.alias.id = data.ids[state.name];
            } else {
                common.alias = { id: data.ids[state.name] };
            }
            // Take as name the full path without alias.0, so the user understands what state it is
            common.name ||= getAutoStateName(state.id);

            common.role = state.defaultRole || 'state';

            const sourceCommon = await getAliasSourceCommon(access, data.ids[state.name]);

            common.read = state.read ?? common.read ?? true;
            // Not further than the source reaches: a setpoint slot filled with a sensor
            // is a readout, and only `common.write` tells the widget so.
            common.write = resolveAliasWrite(
                state.write,
                common.write,
                await getAliasWriteTargetCommon(access, data.ids[state.name], sourceCommon),
            );

            if (state.defaultStates) {
                common.states = state.defaultStates;
            }

            if (data.fx[state.name].read) {
                stateObj.common.alias!.read = data.fx[state.name].read;
            }
            if (data.fx[state.name].write) {
                stateObj.common.alias!.write = data.fx[state.name].write;
            }

            // Follow the source where the pattern allows several types — a mode that
            // the device spells out must not be written as a number (issue #614).
            common.type = getAliasCommonType(state, sourceCommon?.type, !common.alias?.read && !common.alias?.write);

            // Inherit min/max/unit/step from the aliased source state — issue #22.
            // Only fill fields the alias does not define yet.
            inheritCommonFromSource(common, sourceCommon);

            // Fall back to the pattern's default unit if neither alias nor source has one.
            if (!common.unit) {
                if (state.defaultUnit) {
                    common.unit = state.defaultUnit;
                } else if (state.unit) {
                    common.unit = state.unit;
                }
            }
            somethingChanged = true;

            // Update states of state
            if (data.states[state.name]) {
                common.states = data.states[state.name];
            }

            await socket.setObject(stateObj._id, stateObj);
        }
    }
    return somethingChanged;
}

/**
 * Save the mapping of a device of `linkeddevices`
 *
 * @param access Connection and the objects
 * @param device The device; a state that did not exist gets its ID
 * @param data What the editor gave
 * @param linkedInstance The instance, e.g. `linkeddevices.0`
 * @returns Whether something was written
 */
async function saveLinkedMapping(
    access: ObjectAccess,
    device: PatternControlEx,
    data: DeviceMapping,
    linkedInstance: string,
): Promise<boolean> {
    const { socket } = access;
    const { channelId } = device;
    let somethingChanged = false;
    const processed: string[] = [];
    for (let s = 0; s < device.states.length; s++) {
        const state = device.states[s];
        // If a state with the same name already processed, ignore it
        if (processed.includes(state.name)) {
            continue;
        }
        processed.push(state.name);
        const obj = state.id ? ((await socket.getObject(state.id)) as ioBroker.StateObject | null | undefined) : null;
        let attrs;
        if (
            state.id &&
            obj?.common?.custom &&
            (attrs = Object.keys(obj.common.custom).filter(id => id.startsWith(LINKEDDEVICES))).length
        ) {
            const attr = attrs[0];
            if (
                data.ids[state.name] !== obj.common.custom[attr].parentId ||
                !obj.common.custom[attr].enabled ||
                !obj.common.custom[attr].isLinked
            ) {
                // update alias ID
                if (!keepStateWhenCleared(state, device.states, data.ids) && !data.ids[state.name]) {
                    // delete state
                    await socket.delObject(state.id);
                    somethingChanged = true;
                } else {
                    // update state
                    obj.common ||= {} as ioBroker.StateCommon;
                    obj.common.custom ||= {};
                    obj.common.custom[attr] ||= {};
                    obj.common.custom[attr].parentId = data.ids[state.name];
                    obj.common.custom[attr].enabled = true;
                    obj.common.custom[attr].isLinked = true;
                    somethingChanged = true;
                    await socket.setObject(obj._id, obj);
                }
            } // else nothing changed
        } else if (data.ids[state.name]) {
            state.id = state.id || `${channelId}.${state.name}`;

            // Object not yet exists or invalid
            let stateObj: ioBroker.StateObject | null | undefined;
            try {
                stateObj = (await socket.getObject(state.id)) as ioBroker.StateObject | null | undefined;
            } catch {
                // ignore
            }
            stateObj ||= {} as ioBroker.StateObject;
            stateObj._id = state.id;
            stateObj.native ||= {};
            stateObj.type = 'state';
            stateObj.common ||= {} as ioBroker.StateCommon;

            const common = stateObj.common;
            const attr = linkedInstance;
            common.custom ||= {};
            common.custom[attr] ||= {};
            common.custom[attr].parentId = data.ids[state.name];
            common.custom[attr].enabled = true;
            common.custom[attr].isLinked = true;
            common.custom[attr].parentType = 'mixed';

            common.name ||= state.name;
            common.role = state.defaultRole || 'state';

            const sourceCommon = await getAliasSourceCommon(access, data.ids[state.name]);

            common.read = state.read ?? common.read ?? true;
            // Not further than the source reaches — same contract as on the alias path.
            common.write = resolveAliasWrite(state.write, common.write, sourceCommon);

            if (state.defaultStates) {
                common.states = state.defaultStates;
            }

            // A linked state forwards its source verbatim — there is no read/write
            // conversion here — so the source decides among the types the pattern
            // allows (issue #614).
            common.type = getAliasCommonType(state, sourceCommon?.type, true);

            // Inherit min/max/unit/step from the linked source state — same fix the
            // alias path received for issue #22. The previous code wrote a hard
            // 0/100 whenever the pattern declares a min/max TYPE MARKER (its value
            // is the string 'number', not a number), overwriting the real source
            // range: a linked thermostat showed 0..100 instead of e.g. 5..35.
            inheritCommonFromSource(common, sourceCommon);

            // Fall back to the pattern's default unit if the source has none.
            if (!common.unit) {
                if (state.defaultUnit) {
                    common.unit = state.defaultUnit;
                } else if (state.unit) {
                    common.unit = state.unit;
                }
            }

            // Update states of state
            if (data.states[state.name]) {
                stateObj.common.states = data.states[state.name];
            }

            somethingChanged = true;
            await socket.setObject(stateObj._id, stateObj);
        }
    }
    return somethingChanged;
}

/**
 * Save what the editor of a device gave. Devices of other adapters have no mapping, so nothing is written for them
 *
 * @param access Connection and the objects
 * @param device The device
 * @param data What the editor gave
 * @param linkedInstance The instance of `linkeddevices`, empty if it is not installed
 * @returns Whether the rooms, functions and the name of the device have to be read again
 */
export async function saveMapping(
    access: ObjectAccess,
    device: PatternControlEx,
    data: DeviceMapping,
    linkedInstance: string,
): Promise<boolean> {
    if (device.channelId.startsWith(ALIAS)) {
        return saveAliasMapping(access, device, data);
    }
    if (device.channelId.startsWith(LINKEDDEVICES)) {
        return saveLinkedMapping(access, device, data, linkedInstance);
    }
    return false;
}
