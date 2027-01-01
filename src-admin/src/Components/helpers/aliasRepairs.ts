/**
 * Aliases that an older version of the adapter wrote wrong or incomplete are corrected when the list is loaded.
 *
 * Each repair looks for a narrow signature and checks it again on the fresh object before it writes, so nothing that
 * the user has set is overwritten; a corrected object does not match any more.
 */
import { Types } from '@iobroker/type-detector';

import type { PatternControlEx } from '../../types';
import { getAliasSourceCommon, type ObjectAccess } from './deviceMapping';

const ALIAS = 'alias.';
const LINKEDDEVICES = 'linkeddevices.';

/**
 * Workaround for thermostat aliases created before the min/max inheritance fix: they still carry
 * the old placeholder range `min=0/max=100` on their temperature state. Read the real range from
 * the aliased source and write it back. Strictly scoped to thermostat devices + `temperature`
 * roles + the exact 0/100 signature, so legitimate 0..100 ranges (dimmer level, humidity, valve)
 * are never touched.
 */
async function fixThermostatAliasRanges(access: ObjectAccess, devices: PatternControlEx[]): Promise<void> {
    const { socket, objects } = access;
    let fixed = 0;
    for (const device of devices) {
        if (device.type !== Types.thermostat) {
            continue;
        }
        for (const state of device.states) {
            if (!state.id || !state.id.startsWith(ALIAS)) {
                continue;
            }
            const cc = (objects[state.id] as ioBroker.StateObject | undefined)?.common;
            // Only the bogus placeholder range on a temperature state that points to a real source.
            if (!cc?.alias?.id || cc.min !== 0 || cc.max !== 100 || !/temperature/.test(cc.role || '')) {
                continue;
            }
            const sourceCommon = await getAliasSourceCommon(access, cc.alias.id);
            if (!sourceCommon || (sourceCommon.min === undefined && sourceCommon.max === undefined)) {
                continue;
            }
            try {
                const obj = (await socket.getObject(state.id)) as ioBroker.StateObject | null;
                // Re-check on the fresh object so we never overwrite a meanwhile-edited range.
                if (!obj?.common || obj.common.min !== 0 || obj.common.max !== 100) {
                    continue;
                }
                let changed = false;
                if (sourceCommon.min !== undefined) {
                    obj.common.min = sourceCommon.min;
                    changed = true;
                }
                if (sourceCommon.max !== undefined) {
                    obj.common.max = sourceCommon.max;
                    changed = true;
                }
                if (obj.common.step === undefined && sourceCommon.step !== undefined) {
                    obj.common.step = sourceCommon.step;
                    changed = true;
                }
                if (!obj.common.unit && sourceCommon.unit) {
                    obj.common.unit = sourceCommon.unit;
                    changed = true;
                }
                if (changed) {
                    await socket.setObject(obj._id, obj);
                    fixed++;
                }
            } catch (e) {
                console.error(`Cannot fix thermostat range for ${state.id}: ${e}`);
            }
        }
    }
    if (fixed) {
        console.log(`[devices] Inherited real min/max for ${fixed} thermostat alias state(s) (issue #22)`);
    }
}

/**
 * Workaround for aliases created before `states` was inherited from the source: they still carry
 * the *pattern's* `defaultStates` (SWING e.g. AUTO/HORIZONTAL/STATIONARY/VERTICAL) instead of the
 * value list of the datapoint they point at, so the widget offers options the device does not
 * have — and hides the ones it does.
 *
 * The signature is deliberately narrow: only a list that still matches the pattern default byte
 * for byte is replaced. Once a user has edited the list in the "edit state common" dialog it no
 * longer matches and is left alone.
 *
 * @param access Connection and the objects
 * @param devices Detected devices of the current list
 */
async function fixAliasStateLists(access: ObjectAccess, devices: PatternControlEx[]): Promise<void> {
    const { socket, objects } = access;
    let fixed = 0;
    for (const device of devices) {
        for (const state of device.states) {
            // Only aliases that forward values verbatim: with a read/write conversion the alias
            // value range is deliberately a different one than the source's.
            if (!state.id || !state.id.startsWith(ALIAS) || !state.defaultStates) {
                continue;
            }
            const cc = (objects[state.id] as ioBroker.StateObject | undefined)?.common;
            if (!cc?.alias?.id || cc.alias.read || cc.alias.write) {
                continue;
            }
            if (JSON.stringify(cc.states) !== JSON.stringify(state.defaultStates)) {
                continue;
            }
            const sourceCommon = await getAliasSourceCommon(access, cc.alias.id);
            if (!sourceCommon?.states || JSON.stringify(sourceCommon.states) === JSON.stringify(cc.states)) {
                continue;
            }
            try {
                const obj = (await socket.getObject(state.id)) as ioBroker.StateObject | null;
                // Re-check on the fresh object so a meanwhile-edited list is never overwritten
                if (!obj?.common || JSON.stringify(obj.common.states) !== JSON.stringify(state.defaultStates)) {
                    continue;
                }
                obj.common.states = sourceCommon.states;
                await socket.setObject(obj._id, obj);
                fixed++;
            } catch (e) {
                console.error(`Cannot inherit value list for ${state.id}: ${e}`);
            }
        }
    }
    if (fixed) {
        console.log(`[devices] Inherited the source value list for ${fixed} alias state(s) (issue #654)`);
    }
}

/**
 * States written before the adapter filled `common.read` and `common.write` still lack them
 * today: both are only ever set while a state is created, and every later edit writes the object
 * back without adding what is not there. The two are mandatory on a state object, so such an
 * object fails validation in everything typed against the js-controller schema (issues #535,
 * #533, #463).
 *
 * A missing value is taken from the pattern the state belongs to, then from the aliased source,
 * and only then from the defaults — declaring a state not writable when the device really can
 * write it would turn a working control read-only, so `write: false` is the last resort rather
 * than the first guess. Only states of the adapter's own devices are touched; rewriting a
 * foreign adapter's object is not this adapter's business.
 *
 * Scoped to the states the detector
 * returns: finding the datapoints a user added next to them costs a scan of every object per
 * device, and those were written with both attributes anyway — bar the `file` type, which the
 * "add state" dialog skipped until now and which one save from that dialog repairs.
 *
 * @param access Connection and the objects
 * @param devices Detected devices of the current list
 */
async function fixMissingReadWrite(access: ObjectAccess, devices: PatternControlEx[]): Promise<void> {
    const { socket, objects } = access;
    let fixed = 0;
    for (const device of devices) {
        for (const state of device.states) {
            if (!state.id || (!state.id.startsWith(ALIAS) && !state.id.startsWith(LINKEDDEVICES))) {
                continue;
            }
            const cc = (objects[state.id] as ioBroker.StateObject | undefined)?.common;
            if (!cc || (cc.read !== undefined && cc.write !== undefined)) {
                continue;
            }
            const sourceCommon = cc.alias?.id ? await getAliasSourceCommon(access, cc.alias.id) : undefined;
            try {
                const obj = (await socket.getObject(state.id)) as ioBroker.StateObject | null;
                // Re-check on the fresh object so a meanwhile-edited value is never overwritten.
                if (!obj?.common || (obj.common.read !== undefined && obj.common.write !== undefined)) {
                    continue;
                }
                obj.common.read = obj.common.read ?? state.read ?? sourceCommon?.read ?? true;
                obj.common.write = obj.common.write ?? state.write ?? sourceCommon?.write ?? false;
                await socket.setObject(obj._id, obj);
                fixed++;
            } catch (e) {
                console.error(`Cannot add read/write to ${state.id}: ${e}`);
            }
        }
    }
    if (fixed) {
        console.log(`[devices] Added the missing common.read/common.write to ${fixed} state(s) (issue #535)`);
    }
}

/**
 * Workaround for alias states that claim to be writable although the datapoint behind them is
 * not. `common.write` used to be taken from the pattern alone, so a slot the pattern declares
 * writable — a thermostat's `SET` — kept `write: true` even when it was mapped onto a plain
 * temperature sensor. The widget reads exactly that attribute to decide whether a setpoint can
 * be set, so it offered a dial that writes into a datapoint nobody can write.
 *
 * The signature is deliberately narrow: only an alias that forwards values verbatim (a
 * read/write conversion may well be what makes a write meaningful), whose pattern slot is
 * writable, and whose source says `write: false` outright — a source that leaves the attribute
 * undefined has said nothing and is left alone.
 *
 * @param access Connection and the objects
 * @param devices Detected devices of the current list
 */
async function fixAliasWriteClaims(access: ObjectAccess, devices: PatternControlEx[]): Promise<void> {
    const { socket, objects } = access;
    let fixed = 0;
    for (const device of devices) {
        for (const state of device.states) {
            if (!state.id || !state.id.startsWith(ALIAS) || state.write !== true) {
                continue;
            }
            const cc = (objects[state.id] as ioBroker.StateObject | undefined)?.common;
            if (!cc?.alias?.id || cc.alias.read || cc.alias.write || cc.write !== true) {
                continue;
            }
            const sourceCommon = await getAliasSourceCommon(access, cc.alias.id);
            if (sourceCommon?.write !== false) {
                continue;
            }
            try {
                const obj = (await socket.getObject(state.id)) as ioBroker.StateObject | null;
                // Re-check on the fresh object so a meanwhile-edited flag is never overwritten.
                if (!obj?.common || obj.common.write !== true) {
                    continue;
                }
                obj.common.write = false;
                await socket.setObject(obj._id, obj);
                fixed++;
            } catch (e) {
                console.error(`Cannot correct common.write of ${state.id}: ${e}`);
            }
        }
    }
    if (fixed) {
        console.log(`[devices] Marked ${fixed} alias state(s) read-only — their source cannot be written`);
    }
}

/**
 * All repairs: the min/max placeholder (issue #22), the pattern's value list (issue #654), the missing read/write
 * (issue #535) and the write claim a read-only source never backed.
 *
 * One after the other rather than side by side: they all read a state object and write it back, so on a state that
 * needs two of them the later write would drop the earlier one's change.
 *
 * @param access Connection and the objects
 * @param devices Detected devices of the current list
 */
export async function repairAliases(access: ObjectAccess, devices: PatternControlEx[]): Promise<void> {
    await fixThermostatAliasRanges(access, devices);
    await fixAliasStateLists(access, devices);
    await fixMissingReadWrite(access, devices);
    await fixAliasWriteClaims(access, devices);
}
