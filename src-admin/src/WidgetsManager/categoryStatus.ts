import { Types } from '@iobroker/type-detector';

import type { CategorySettings, StatusCandidate, StatusCandidates } from './CategorySettingsDialog';
import type { WidgetInfo } from '../../../packages/dm-widgets/src/index';
import { formatFloat } from './Widgets/format';

/** Official value.window: 0 = CLOSED, 1 = TILTED, 2 = OPEN */
export type OpeningState = 0 | 1 | 2;

export interface OpeningSensor {
    stateId: string;
    kind: 'window' | 'door';
    name: string;
    state: OpeningState;
    /** Custom widget icon (from `common.icon`) */
    icon?: string;
    /** Widget ID to look up settings (color, text, etc.) */
    widgetId?: string;
}

export interface LowBatteryDevice {
    name: string;
    level: number | null;
}

export interface CategoryStatus {
    temperature: number | null;
    power: number | null;
    humidity: number | null;
    motionActive: boolean;
    presenceActive: boolean;
    openings: OpeningSensor[];
    lowBatteryDevices: LowBatteryDevice[];
    /** Names of the lights that are on */
    lightsOn: string[];
}

export const DEFAULT_CATEGORY_STATUS: CategoryStatus = {
    temperature: null,
    power: null,
    humidity: null,
    motionActive: false,
    presenceActive: false,
    openings: [],
    lowBatteryDevices: [],
    lightsOn: [],
};

// Match common active-power detector roles (e.g. value.power, level.power, *.power.*, watt).
// The badge shows these in watts, so the matching must stay limited to instantaneous power.
const POWER_ROLE_PATTERN = /(?:^|\.)value\.power(?:\.|$)|(?:^|\.)power(?:\.|$)|watt/i;

// ...but exclude power-family roles whose unit is NOT watts, so we never mislabel them as "W":
//   factor   -> power factor (dimensionless)
//   reactive -> reactive power (var)
//   apparent -> apparent power (VA)
//   consum*/energy/kwh -> energy, not power (kWh)
const NON_WATT_POWER_PATTERN = /factor|reactive|apparent|consum|energy|kwh/i;

type StatusRole =
    | 'temperature'
    | 'power'
    | 'humidity'
    | 'motion'
    | 'presence'
    | 'window'
    | 'door'
    | 'lowbat'
    | 'battery'
    | 'sensor'
    | 'light';

/** Device types that count as a light that is on in the state of a place */
const LIGHT_TYPES: string[] = [
    Types.light,
    Types.dimmer,
    Types.ct,
    Types.rgb,
    Types.rgbSingle,
    Types.rgbwSingle,
    Types.hue,
    Types.cie,
];

/**
 * States that tell whether a light is on, best first: the on/off feedback, the on/off command,
 * then the brightness (on above 0).
 */
const LIGHT_ON_STATES = ['ON_ACTUAL', 'ON', 'ON_SET', 'SWITCH', 'ACTUAL', 'SET', 'DIMMER', 'BRIGHTNESS'];

export interface StatusSubscription {
    stateId: string;
    role: StatusRole;
    /** Widget/sensor display name (used for openings and as candidate label in category settings) */
    widgetName?: string;
    /** Custom widget icon (from `common.icon`) */
    widgetIcon?: string;
    /** Widget ID to look up settings */
    widgetId?: string;
    /** Which category this sensor belongs to (for subcategory status) */
    categoryId?: string;
    /** common.unit of the state (used to normalize power to watts) */
    unit?: string;
}

/**
 * The states that tell about the place the widgets are in, in the order in which they are read
 *
 * @param widgets Widgets of the place
 * @param getName Display name of a widget
 * @param categoryId Set for a place within the category that is shown, not for the category itself
 */
export function getStatusSubscriptions(
    widgets: WidgetInfo[],
    getName: (widget: WidgetInfo) => string,
    categoryId?: string,
): StatusSubscription[] {
    const subs: StatusSubscription[] = [];
    // Climate devices also provide room values, but dedicated sensors have priority ("first sensor"),
    // so process the climate devices last.
    const isClimate = (w: WidgetInfo): boolean =>
        w.control?.type === Types.thermostat || w.control?.type === Types.airCondition;
    for (const w of [...widgets.filter(item => !isClimate(item)), ...widgets.filter(isClimate)]) {
        const type = w.control?.type;
        if (!type) {
            continue;
        }
        const wName = getName(w);

        // Power can live in ANY state of a widget (e.g. a socket/light that also exposes a
        // power-measurement state), so scan every state for an active-power role — not just
        // ACTUAL. Each matching state becomes its own selectable power source. Run this first
        // so a power state is claimed as 'power' before the sensor fallback below subscribes it.
        for (const st of w.control.states) {
            const stRole = typeof st.stateRole === 'string' ? st.stateRole : '';
            if (
                st.id &&
                stRole &&
                POWER_ROLE_PATTERN.test(stRole) &&
                !NON_WATT_POWER_PATTERN.test(stRole) &&
                !subs.some(s => s.stateId === st.id)
            ) {
                subs.push({
                    stateId: st.id,
                    role: 'power',
                    widgetName: wName,
                    unit: typeof st.unit === 'string' ? st.unit : undefined,
                    categoryId,
                });
            }
        }

        let role: StatusRole | null = null;
        if (type === Types.temperature) {
            role = 'temperature';
        } else if (type === Types.humidity) {
            role = 'humidity';
        } else if (type === Types.motion) {
            role = 'motion';
        } else if (type === Types.presence) {
            role = 'presence';
        } else if (type === Types.window || type === Types.windowTilt) {
            role = 'window';
        } else if (type === Types.door) {
            role = 'door';
        }
        if (role) {
            const actual = w.control.states.find(s => s.name === 'ACTUAL');
            if (actual?.id && !subs.some(s => s.stateId === actual.id)) {
                const isOpening = role === 'window' || role === 'door';
                subs.push({
                    stateId: actual.id,
                    role,
                    widgetName: wName,
                    widgetIcon: isOpening ? (typeof w.icon === 'string' ? w.icon : undefined) : undefined,
                    widgetId: isOpening ? String(w.id) : undefined,
                    categoryId,
                });
            }

            // Temperature sensor may have a SECOND state with humidity
            if (type === Types.temperature) {
                const second = w.control.states.find(s => s.name === 'SECOND');
                if (second?.id && !subs.some(s => s.stateId === second.id)) {
                    subs.push({ stateId: second.id, role: 'humidity', widgetName: wName, categoryId });
                }
            }
        } else {
            // Subscribe ACTUAL/SET state for all other alarm/sensor widget types
            // so that renderWidgetIconPreviews can determine active state
            const sensorState =
                w.control.states.find(s => s.name === 'ACTUAL') ||
                w.control.states.find(s => s.name === 'SET') ||
                w.control.states.find(s => s.name === 'ON');
            if (sensorState?.id && !subs.some(s => s.stateId === sensorState.id)) {
                subs.push({
                    stateId: sensorState.id,
                    // Only the measured temperature is a room value, never the set point
                    role: isClimate(w) && sensorState.name === 'ACTUAL' ? 'temperature' : 'sensor',
                    widgetName: wName,
                    widgetId: String(w.id),
                    categoryId,
                });
            }

            // Thermostats and air conditioners may also measure the humidity
            if (isClimate(w)) {
                const humidity = w.control.states.find(s => s.name === 'HUMIDITY');
                if (humidity?.id && !subs.some(s => s.stateId === humidity.id)) {
                    subs.push({ stateId: humidity.id, role: 'humidity', widgetName: wName, categoryId });
                }
            }
        }

        // Lights: whether they are on, for "3 lights on" in the state of the place. An extra
        // subscription next to the 'sensor' one above, which the icon previews read.
        if (LIGHT_TYPES.includes(type)) {
            let onState: { id?: string } | undefined;
            for (const name of LIGHT_ON_STATES) {
                onState = w.control.states.find(s => s.name === name && s.id);
                if (onState) {
                    break;
                }
            }
            if (onState?.id && !subs.some(s => s.stateId === onState.id && s.role === 'light')) {
                subs.push({ stateId: onState.id, role: 'light', widgetName: wName, categoryId });
            }
        }

        // Subscribe to battery indicators for ALL widget types
        const lowbatState = w.control.states.find(s => s.name === 'LOWBAT');
        if (lowbatState?.id && !subs.some(s => s.stateId === lowbatState.id)) {
            subs.push({ stateId: lowbatState.id, role: 'lowbat', widgetName: wName, categoryId });
        }
        // Some devices report the voltage instead of the level: 2.9 V is no empty battery
        const batteryState = w.control.states.find(s => s.name === 'BATTERY' && (!s.unit || s.unit === '%'));
        if (batteryState?.id && !subs.some(s => s.stateId === batteryState.id)) {
            subs.push({ stateId: batteryState.id, role: 'battery', widgetName: wName, categoryId });
        }
    }
    return subs;
}

function toOpeningState(val: ioBroker.StateValue): OpeningState {
    if (typeof val === 'number') {
        // value.window: 0=CLOSED, 1=TILTED, 2=OPEN
        if (val === 1) {
            return 1;
        }
        return val ? 2 : 0;
    }
    // sensor.window boolean: true = OPEN, false = CLOSED
    return val ? 2 : 0;
}

/** Normalize a power state value to watts using its unit (kW-style -> *1000). */
function normalizeWatts(val: ioBroker.StateValue, unit?: string): number | null {
    if (val == null) {
        return null;
    }
    const n = Number(val);
    if (isNaN(n)) {
        return null;
    }
    return /kw/i.test(unit || '') ? n * 1000 : n;
}

/** Format a watt value as "850 W" or "1.4 kW" (auto switch at 1000 W). */
export function formatPower(watts: number, isFloatComma?: boolean): string {
    return Math.abs(watts) >= 1000
        ? `${formatFloat(watts / 1000, 1, isFloatComma)} kW`
        : `${formatFloat(watts, 0, isFloatComma)} W`;
}

/**
 * Resolve a scalar metric (temperature/humidity) honoring the per-category source:
 *  - a concrete stateId (still present) -> that state's value
 *  - 'avg' -> mean of all non-null values
 *  - 'first'/undefined/stale id -> first non-null value
 */
function resolveScalar(
    subs: StatusSubscription[],
    values: Record<string, ioBroker.StateValue>,
    source?: string,
): number | null {
    if (source && source !== 'first' && source !== 'avg' && subs.some(s => s.stateId === source)) {
        const n = Number(values[source]);
        return values[source] != null && !isNaN(n) ? n : null;
    }
    const nums: number[] = [];
    for (const sub of subs) {
        const val = values[sub.stateId];
        if (val == null) {
            continue;
        }
        const n = Number(val);
        if (!isNaN(n)) {
            nums.push(n);
        }
    }
    if (!nums.length) {
        return null;
    }
    if (source === 'avg') {
        return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    return nums[0];
}

/**
 * Resolve the power room value (in watts) honoring the per-category source:
 *  - a concrete stateId (still present) -> that consumer's value
 *  - 'sum'/undefined/stale id -> sum of all detected consumers
 */
function resolvePower(
    subs: StatusSubscription[],
    values: Record<string, ioBroker.StateValue>,
    source?: string,
): number | null {
    if (source && source !== 'sum') {
        const sub = subs.find(s => s.stateId === source);
        if (sub) {
            return normalizeWatts(values[sub.stateId], sub.unit);
        }
    }
    let total: number | null = null;
    for (const sub of subs) {
        const w = normalizeWatts(values[sub.stateId], sub.unit);
        if (w != null) {
            total = (total ?? 0) + w;
        }
    }
    return total;
}

/** Which device gives the value of a metric, see `CategorySettings` */
export interface StatusSources {
    power?: string;
    temperature?: string;
    humidity?: string;
}

/** Extract the per-metric room-value source settings for a category. */
export function getStatusSources(settings: CategorySettings | undefined): StatusSources {
    return {
        power: settings?.powerSource,
        temperature: settings?.temperatureSource,
        humidity: settings?.humiditySource,
    };
}

export function computeStatus(
    subs: StatusSubscription[],
    values: Record<string, ioBroker.StateValue>,
    sources?: StatusSources,
): CategoryStatus {
    // 'hidden' source => the metric badge is suppressed for this category.
    const temperature =
        sources?.temperature === 'hidden'
            ? null
            : resolveScalar(
                  subs.filter(s => s.role === 'temperature'),
                  values,
                  sources?.temperature,
              );
    const humidity =
        sources?.humidity === 'hidden'
            ? null
            : resolveScalar(
                  subs.filter(s => s.role === 'humidity'),
                  values,
                  sources?.humidity,
              );
    const power =
        sources?.power === 'hidden'
            ? null
            : resolvePower(
                  subs.filter(s => s.role === 'power'),
                  values,
                  sources?.power,
              );

    let motionActive = false;
    let presenceActive = false;
    const openings: OpeningSensor[] = [];
    const lowBatteryDevices: LowBatteryDevice[] = [];
    // Track which device names already flagged as low battery (avoid duplicates from LOWBAT + BATTERY)
    const lowBatNames = new Set<string>();
    const lightsOn: string[] = [];

    for (const sub of subs) {
        const val = values[sub.stateId];
        switch (sub.role) {
            case 'motion':
                if (val) {
                    motionActive = true;
                }
                break;
            case 'presence':
                if (val) {
                    presenceActive = true;
                }
                break;
            case 'window':
            case 'door':
                openings.push({
                    stateId: sub.stateId,
                    kind: sub.role === 'door' ? 'door' : 'window',
                    name: sub.widgetName || '',
                    state: val != null ? toOpeningState(val) : 0,
                    icon: sub.widgetIcon,
                    widgetId: sub.widgetId,
                });
                break;
            case 'light':
                // Boolean on/off, or a brightness above 0
                if (val === true || (typeof val === 'number' && val > 0) || val === 'true') {
                    lightsOn.push(sub.widgetName || sub.stateId);
                }
                break;
            case 'lowbat':
                if (val && sub.widgetName && !lowBatNames.has(sub.widgetName)) {
                    lowBatNames.add(sub.widgetName);
                    lowBatteryDevices.push({ name: sub.widgetName, level: null });
                }
                break;
            case 'battery': {
                const level = val != null ? Number(val) : null;
                if (
                    level != null &&
                    !isNaN(level) &&
                    level < 30 &&
                    sub.widgetName &&
                    !lowBatNames.has(sub.widgetName)
                ) {
                    lowBatNames.add(sub.widgetName);
                    lowBatteryDevices.push({ name: sub.widgetName, level: Math.round(level) });
                }
                break;
            }
        }
    }

    return { temperature, power, humidity, motionActive, presenceActive, openings, lowBatteryDevices, lightsOn };
}

/**
 * Collect the detected room-value candidates (power/temperature/humidity) for a category,
 * used to populate the selectors in the category settings dialog.
 *
 * @param subs Subscriptions of this category
 */
export function getStatusCandidates(subs: StatusSubscription[]): StatusCandidates {
    const collect = (roleName: StatusRole): StatusCandidate[] => {
        const out: StatusCandidate[] = [];
        const seen = new Set<string>();
        for (const s of subs) {
            if (s.role === roleName && !seen.has(s.stateId)) {
                seen.add(s.stateId);
                out.push({ id: s.stateId, label: s.widgetName || s.stateId.split('.').pop() || s.stateId });
            }
        }
        return out;
    };
    return { power: collect('power'), temperature: collect('temperature'), humidity: collect('humidity') };
}
