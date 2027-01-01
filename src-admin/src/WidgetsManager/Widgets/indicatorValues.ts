import { I18n } from '@iobroker/gui-components';

import type { ExtraInfoEntry, IndicatorValues } from './widgetTypes';
import { formatFloat, toNumberOrNull } from './format';

export const INDICATOR_NAMES = [
    'WORKING',
    'UNREACH',
    'LOWBAT',
    'MAINTAIN',
    'ERROR',
    'DIRECTION',
    'DIRECTION_ENUM',
    'CONNECTED',
    'BATTERY',
    'RSSI',
    'FILTER_CHANGE',
    'WASTE_ALARM',
    'WATER_ALARM',
    'MUTED',
    'TEST',
    'WINDOW',
] as const;

export type IndicatorName = (typeof INDICATOR_NAMES)[number];

export const DEFAULT_INDICATORS: IndicatorValues = {
    working: null,
    unreach: null,
    lowbat: null,
    maintain: null,
    error: null,
    direction: null,
    connected: null,
    battery: null,
    rssi: null,
    filterChange: null,
    wasteAlarm: null,
    waterAlarm: null,
    muted: null,
    test: null,
    windowOpen: null,
};

/** Slot of each indicator */
const SLOTS: Record<IndicatorName, keyof IndicatorValues> = {
    WORKING: 'working',
    UNREACH: 'unreach',
    LOWBAT: 'lowbat',
    MAINTAIN: 'maintain',
    ERROR: 'error',
    // A device may report direction as a flag or as an enum, under two different names,
    // and both feed the one arrow the tile shows.
    DIRECTION: 'direction',
    DIRECTION_ENUM: 'direction',
    // inverted: true value = reachable (good)
    CONNECTED: 'connected',
    BATTERY: 'battery',
    RSSI: 'rssi',
    FILTER_CHANGE: 'filterChange',
    WASTE_ALARM: 'wasteAlarm',
    WATER_ALARM: 'waterAlarm',
    MUTED: 'muted',
    TEST: 'test',
    WINDOW: 'windowOpen',
};

/** Text of the error state of a device, `null` without an error */
function getErrorText(val: ioBroker.StateValue, errorTexts: Record<string, string> | null): string | null {
    if (typeof val === 'boolean') {
        // boolean: true = error, false = ok
        return val ? I18n.t('wm_Error') : null;
    }
    if (typeof val === 'number') {
        // number: 0 = no error, any other = error code
        return val === 0 ? null : errorTexts?.[String(val)] || `${I18n.t('wm_Error')} ${val}`;
    }
    // string: non-empty = error text
    return (typeof val === 'string' && val) || null;
}

/** What an indicator shows for the value of its state */
function getIndicatorValue(
    name: IndicatorName,
    val: ioBroker.StateValue,
    errorTexts: Record<string, string> | null,
): IndicatorValues[keyof IndicatorValues] {
    switch (name) {
        case 'ERROR':
            return getErrorText(val, errorTexts);
        case 'DIRECTION':
        case 'DIRECTION_ENUM':
            return typeof val === 'number' ? val : !!val;
        // A state that cannot be read yet is delivered as `val: null`, and `Number(null)`
        // is 0 — which would read as an empty battery and as a perfect signal.
        case 'BATTERY':
        case 'RSSI':
            return toNumberOrNull(val);
        default:
            return !!val;
    }
}

/**
 * The indicators with a new value of one of them, the same object if nothing changes
 *
 * @param indicators Indicators of the tile
 * @param name Indicator whose state has changed
 * @param val Value of the state
 * @param errorTexts `common.states` of the error state: texts of its codes
 */
export function updateIndicator(
    indicators: IndicatorValues,
    name: IndicatorName,
    val: ioBroker.StateValue,
    errorTexts: Record<string, string> | null,
): IndicatorValues {
    const slot = SLOTS[name];
    const value = getIndicatorValue(name, val, errorTexts);
    return indicators[slot] === value ? indicators : { ...indicators, [slot]: value };
}

/**
 * Extra info state names — shown in "i" dialog when present on a device.
 *
 * A reading that belongs to the device as a whole rather than to what its tile controls goes here
 * instead of onto the tile face: the electricity readings, and the wear and maintenance levels of a
 * vacuum. They arrive with a unit, a history and a chart for free.
 */
export const EXTRA_INFO_NAMES = [
    'ELECTRIC_POWER',
    'CURRENT',
    'VOLTAGE',
    'CONSUMPTION',
    'FREQUENCY',
    'FILTER',
    'BRUSH',
    'SIDE_BRUSH',
    'SENSORS',
    'VALVE',
    'FILTER_CONDITION',
    'FILTER_CONDITION_CARBON',
] as const;

export const EXTRA_INFO_LABELS: Record<string, string> = {
    ELECTRIC_POWER: 'wm_Power',
    CURRENT: 'wm_Current',
    VOLTAGE: 'wm_Voltage',
    CONSUMPTION: 'wm_Consumption',
    FREQUENCY: 'wm_Frequency',
    FILTER: 'wm_Filter',
    BRUSH: 'wm_Brush',
    SIDE_BRUSH: 'wm_Side brush',
    SENSORS: 'wm_Sensors',
    VALVE: 'wm_Valve',
    FILTER_CONDITION: 'wm_Filter condition',
    FILTER_CONDITION_CARBON: 'wm_Carbon filter condition',
};

/** Value of an extra info with its unit */
export function formatExtraInfoValue(entry: ExtraInfoEntry, isFloatComma: boolean): string {
    if (entry.value == null) {
        return '—';
    }
    if (typeof entry.value === 'number') {
        const abs = Math.abs(entry.value);
        const str =
            abs >= 100
                ? Math.round(entry.value).toString()
                : abs >= 10
                  ? formatFloat(entry.value, 1, isFloatComma)
                  : formatFloat(entry.value, 2, isFloatComma);
        return entry.unit ? `${str} ${entry.unit}` : str;
    }
    return entry.unit ? `${entry.value} ${entry.unit}` : String(entry.value);
}
