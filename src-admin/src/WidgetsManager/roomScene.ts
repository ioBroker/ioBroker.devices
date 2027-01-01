/**
 * The current state of a room as a scene of the adapter "scenes": which states of a device belong into it, and the
 * object of the scene.
 *
 * Pure logic with type-only imports, so `test/roomScene.test.js` can load it without React or the bundler. The dialog is
 * `SceneDialog.tsx`.
 */

import type { CategoryInfo, WidgetInfo, WidgetSettingsBase } from '../../../packages/dm-widgets/src/index';
import type { AclResolver } from './acl';

export type SceneValue = string | number | boolean;

/** What is needed of a detected state */
export interface SceneSourceState {
    id: string;
    name: string;
    unit?: string;
}

/** What is needed of a read state */
type ReadState = { val?: SceneValue | null; lc?: number; ts?: number } | null | undefined;

/** A state that the scene sets, with the value it has now */
export interface SceneEntry {
    id: string;
    /** Name of the state, e.g. `SET` */
    name: string;
    value: SceneValue;
    unit?: string;
}

/** A member of a scene, only the fields this app writes; all others are kept as they are */
interface SceneMember {
    id?: string;
    setIfTrue?: SceneValue | null;
    [key: string]: unknown;
}

const LIGHTS = ['light', 'socket', 'dimmer', 'rgb', 'rgbwSingle', 'rgbSingle', 'cie', 'hue', 'ct'];

/**
 * The states of the other devices in the order they are set, by type. Buttons do not belong into a scene, they have no
 * state to come back to, nor does what ends by itself, e.g. the boost of a thermostat.
 */
const STATES: Record<string, string[]> = {
    thermostat: ['POWER', 'MODE', 'SET', 'SET_HEATING', 'SET_COOLING'],
    airCondition: [
        'POWER',
        'MODE',
        'SET',
        'SET_HEATING',
        'SET_COOLING',
        'SPEED',
        'SPEED_LEVEL',
        'SWING',
        'AIRFLOW_DIRECTION',
    ],
    fan: ['POWER', 'SPEED', 'SPEED_LEVEL', 'SWING', 'AIRFLOW_DIRECTION'],
    airPurifier: ['POWER', 'SPEED', 'SPEED_LEVEL', 'SWING', 'AIRFLOW_DIRECTION'],
    blind: ['SET', 'TILT_SET'],
    volume: ['MUTE', 'SET'],
    volumeGroup: ['MUTE', 'SET'],
    media: ['POWER', 'MUTE', 'VOLUME'],
    tv: ['POWER', 'INPUT', 'MUTE', 'VOLUME'],
    slider: ['ON', 'SET'],
    percentage: ['SET'],
    modeSelect: ['SET'],
    pump: ['POWER', 'LEVEL'],
    lock: ['SET'],
    gate: ['SET'],
};

/** A blind that was sent to 50 % often reports 49 %: the scene counts as active nevertheless */
const PERCENT_TOLERANCE = 2;

/**
 * Not in a scene unless the user says so: nobody wants to unlock the door with the light for the evening. What hangs on
 * a socket or a slider is not known, it can be the boiler, the main water valve or an anchor winch.
 */
const CAREFUL = ['lock', 'gate', 'pump', 'socket', 'percentage', 'slider', 'modeSelect'];

/** Where a device reports what it was set to, if not under the name of the state followed by `_ACTUAL` */
const REPORTED_BY: Record<string, string[]> = {
    SET: ['ACTUAL'],
    ON_SET: ['ON_ACTUAL'],
    TILT_SET: ['TILT_ACTUAL'],
};

/** For these `ACTUAL` is the measured temperature, not the setpoint */
const MEASURES = ['thermostat', 'airCondition'];

/** Whether a device of this type can be part of a scene */
export function canBeInScene(type: string): boolean {
    return LIGHTS.includes(type) || !!STATES[type];
}

/** Whether a device of this type is selected without being asked */
export function isInSceneByDefault(type: string): boolean {
    return canBeInScene(type) && !CAREFUL.includes(type);
}

const isOff = (value: SceneValue | undefined): boolean =>
    value === false || value === 0 || (typeof value === 'string' && /^(0|off|false)$/i.test(value));

/**
 * What the scene has to set to bring a device back to its current state
 *
 * @param type Type of the device
 * @param states Its detected states
 * @param values The values of these states by ID
 * @returns The states in the order they are to be set; empty if nothing is known of the device
 */
export function getSceneEntries(
    type: string,
    states: SceneSourceState[],
    values: Record<string, ReadState>,
): SceneEntry[] {
    const find = (name: string): SceneSourceState | undefined => states.find(s => s.name === name && s.id);

    const read = (name: string): SceneEntry | undefined => {
        const state = find(name);
        if (!state) {
            return undefined;
        }
        let value = values[state.id]?.val;
        if (!(name === 'SET' && MEASURES.includes(type))) {
            // The state may still hold the last command, while the device was operated by hand
            const names = [...(REPORTED_BY[name] || [`${name}_ACTUAL`]), ...(type === 'light' ? ['ON_ACTUAL'] : [])];
            const reported = names.map(n => find(n)).find(s => !!s);
            const actual = reported && values[reported.id]?.val;
            // A gate is set with a boolean and reports its position
            if (
                actual !== null &&
                actual !== undefined &&
                (value === null || value === undefined || typeof actual === typeof value)
            ) {
                value = actual;
            }
        }
        return value === null || value === undefined
            ? undefined
            : { id: state.id, name, value, ...(state.unit ? { unit: state.unit } : undefined) };
    };

    const readAll = (names: string[]): SceneEntry[] => names.map(read).filter((entry): entry is SceneEntry => !!entry);

    if (LIGHTS.includes(type)) {
        const switchable = type === 'light' || type === 'socket';
        const power = switchable ? read('SET') : (read('ON_SET') ?? read('ON'));
        const brightness = switchable ? undefined : (read('SET') ?? read('DIMMER') ?? read('BRIGHTNESS'));
        // Many lamps go on as soon as they get a brightness or a color
        if (power && isOff(power.value)) {
            return [power];
        }
        if (!power && brightness && isOff(brightness.value)) {
            return [brightness];
        }
        const result = [power, brightness].filter((entry): entry is SceneEntry => !!entry);
        // A lamp shows a color or a color temperature. The one that was changed last is the one it shows.
        const color = readAll(['RGB', 'RGBW', 'RED', 'GREEN', 'BLUE', 'WHITE', 'HUE', 'SATURATION', 'CIE']);
        const temperature = readAll(['TEMPERATURE']);
        const changed = (entries: SceneEntry[]): number =>
            Math.max(0, ...entries.map(({ id }) => values[id]?.lc || values[id]?.ts || 0));
        const showsTemperature = !color.length || (temperature.length && changed(temperature) > changed(color));
        return [...result, ...(showsTemperature ? temperature : color)];
    }

    const power = read('POWER');
    if (power && isOff(power.value) && STATES[type]?.includes('POWER')) {
        return [power];
    }
    return readAll(STATES[type] || []);
}

/** On or off for the whole device; the others, e.g. `MUTE`, are only a detail of it */
const SWITCHES = ['SET', 'ON_SET', 'ON', 'POWER'];

/** What tells the state of a device at a glance: on or off and values with a unit. A bare "3" for a mode says nothing. */
export function getShownEntries(entries: SceneEntry[]): SceneEntry[] {
    const telling = entries.filter(({ name, value, unit }) =>
        typeof value === 'boolean' ? SWITCHES.includes(name) : unit,
    );
    return telling.length ? telling : entries.slice(0, 1);
}

/** Part of an ID: no dots, no spaces and nothing that ioBroker forbids */
function toIdPart(name: string): string {
    return name
        .trim()
        .replace(/[^\-/:!#$%&()+=@^{}|~\p{Ll}\p{Lu}\p{Nd}_]+/gu, '_')
        .replace(/^_+|_+$/g, '');
}

/**
 * ID of a scene, in the folder of its room
 *
 * @param room Name of the room, empty for the whole home
 * @param name Name of the scene
 * @returns The ID, or an empty string if the name has no usable character
 */
export function getSceneId(room: string, name: string): string {
    const part = toIdPart(name);
    return part ? ['scene.0', toIdPart(room), part].filter(Boolean).join('.') : '';
}

/**
 * The object of the scene, as the editor of the adapter "scenes" creates it
 *
 * @param id ID of the scene
 * @param name Name of the scene
 * @param entries What it sets
 * @param existing The scene with this ID, if there is one. Its triggers and the settings of its members are kept.
 */
export function buildScene(
    id: string,
    name: string,
    entries: SceneEntry[],
    existing?: { common?: Record<string, unknown>; native?: Record<string, unknown> } | null,
): { _id: string; type: 'state'; common: Record<string, unknown>; native: Record<string, unknown> } {
    const oldMembers = (existing?.native?.members as SceneMember[] | undefined) || [];
    const seen = new Set<string>();
    const members: SceneMember[] = [];
    for (const entry of entries) {
        // A device can be in several rooms
        if (!seen.has(entry.id)) {
            seen.add(entry.id);
            members.push({
                setIfFalse: null,
                stopAllDelays: true,
                desc: null,
                disabled: false,
                delay: 0,
                ...(entry.unit === '%' && typeof entry.value === 'number'
                    ? { setIfTrueTolerance: PERCENT_TOLERANCE }
                    : undefined),
                ...oldMembers.find(member => member.id === entry.id),
                id: entry.id,
                setIfTrue: entry.value,
            });
        }
    }
    return {
        ...existing,
        _id: id,
        type: 'state',
        common: {
            // It can have the value "uncertain"
            type: 'mixed',
            role: 'scene.state',
            desc: '',
            read: true,
            write: true,
            def: false,
            engine: 'system.adapter.scenes.0',
            name,
            ...existing?.common,
            enabled: true,
        },
        native: {
            onTrue: { trigger: {}, cron: null, astro: null },
            onFalse: { enabled: false, trigger: {}, cron: null, astro: null },
            easy: true,
            ...existing?.native,
            virtualGroup: false,
            members,
        },
    };
}

/** A device whose states a scene can set */
/** A device of the room that can be part of a scene */
export interface SceneDevice {
    id: string;
    name: string;
    /** Name of its room */
    room: string;
    type: string;
    states: SceneSourceState[];
}

/**
 * The devices of a category and of all categories in it that a scene can set and the user may control
 *
 * @param categoryId The category
 * @param content The categories and widgets of the page
 * @param content.categories All categories
 * @param content.widgets All widgets
 * @param content.widgetSettings Settings of the widgets
 * @param acl Permissions of the user
 * @param getRoomName Name of a category
 * @param getWidgetName Name of a widget
 */
export function getSceneDevices(
    categoryId: string,
    content: {
        categories: CategoryInfo[];
        widgets: WidgetInfo[];
        widgetSettings: Record<string, WidgetSettingsBase>;
    },
    acl: AclResolver,
    getRoomName: (category: CategoryInfo) => string,
    getWidgetName: (widget: WidgetInfo) => string,
): SceneDevice[] {
    const { categories, widgets, widgetSettings } = content;
    const rooms: CategoryInfo[] = [];
    const addRoom = (room: CategoryInfo | undefined): void => {
        if (room && !rooms.includes(room)) {
            rooms.push(room);
            categories.filter(c => String(c.parent) === String(room.id)).forEach(addRoom);
        }
    };
    addRoom(categories.find(c => String(c.id) === categoryId));

    const devices = new Map<string, SceneDevice>();
    for (const room of rooms) {
        const roomId = String(room.id);
        for (const widget of widgets) {
            const id = String(widget.id);
            const settings = widgetSettings[id];
            if (
                !devices.has(id) &&
                canBeInScene(widget.control.type) &&
                (String(widget.parent) === roomId || settings?.extraParents?.includes(roomId)) &&
                acl.widgetLevel(settings?.acl, roomId) === 'control'
            ) {
                devices.set(id, {
                    id,
                    name: settings?.name || getWidgetName(widget),
                    room: getRoomName(room),
                    type: widget.control.type,
                    states: widget.control.states,
                });
            }
        }
    }
    return [...devices.values()];
}
