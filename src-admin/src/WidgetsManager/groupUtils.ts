import { Types } from '@iobroker/type-detector';

import type { WidgetInfo } from '../../../packages/dm-widgets/src/index';

export interface WidgetGroup {
    id: string;
    name: string;
    collapsed?: boolean;
    widgetIds: string[];
}

const TYPE_TO_GROUP: Partial<Record<Types, string>> = {
    [Types.socket]: 'lights',
    [Types.light]: 'lights',
    [Types.dimmer]: 'lights',
    [Types.rgbSingle]: 'lights',
    [Types.rgbwSingle]: 'lights',
    [Types.rgb]: 'lights',
    [Types.ct]: 'lights',
    [Types.hue]: 'lights',
    [Types.cie]: 'lights',

    [Types.thermostat]: 'climate',
    [Types.airCondition]: 'climate',
    [Types.fan]: 'climate',
    [Types.airPurifier]: 'climate',

    [Types.blind]: 'blinds',
    [Types.blindButtons]: 'blinds',
    [Types.gate]: 'blinds',

    [Types.window]: 'openings',
    [Types.windowTilt]: 'openings',
    [Types.door]: 'openings',

    [Types.lock]: 'security',
    [Types.motion]: 'security',
    [Types.presence]: 'security',
    [Types.floodAlarm]: 'security',
    [Types.fireAlarm]: 'security',
    [Types.camera]: 'security',
    [Types.coAlarm]: 'security',
    [Types.contact]: 'security',

    [Types.volume]: 'media',
    [Types.volumeGroup]: 'media',
    [Types.media]: 'media',
    [Types.tv]: 'media',

    [Types.temperature]: 'info',
    [Types.humidity]: 'info',
    [Types.illuminance]: 'info',
    [Types.info]: 'info',
    [Types.slider]: 'info',
    [Types.modeSelect]: 'info',
    [Types.percentage]: 'info',
    [Types.fillLevel]: 'info',
    [Types.location]: 'info',
    [Types.locationOne]: 'info',
    [Types.warning]: 'info',
    [Types.image]: 'info',
    [Types.weatherCurrent]: 'info',
    [Types.weatherForecast]: 'info',
    [Types.airQuality]: 'info',
    [Types.pressure]: 'info',
    [Types.flow]: 'info',
    [Types.electricity]: 'info',

    [Types.button]: 'other',
    [Types.buttonSensor]: 'other',
    [Types.vacuumCleaner]: 'other',
    [Types.pump]: 'other',
};

/** The group of a device type */
export const getGroupOfType = (type: Types | undefined): string => (type && TYPE_TO_GROUP[type]) || 'other';

export const GROUP_ORDER: { id: string; name: string }[] = [
    { id: 'lights', name: 'wm_group_Lights' },
    { id: 'climate', name: 'wm_group_Climate' },
    { id: 'blinds', name: 'wm_group_Blinds' },
    { id: 'openings', name: 'wm_group_Openings' },
    { id: 'security', name: 'wm_group_Security' },
    { id: 'media', name: 'wm_group_Media' },
    { id: 'info', name: 'wm_group_Info' },
    { id: 'widgets', name: 'wm_group_Widgets' },
    { id: 'other', name: 'wm_group_Other' },
];

export function autoGroupItems(
    items: Array<{ type: 'category' | 'widget' | 'custom'; id: string; data: unknown }>,
): WidgetGroup[] {
    const buckets: Record<string, string[]> = {};

    for (const item of items) {
        if (item.type === 'category') {
            continue;
        }

        let groupId: string;
        if (item.type === 'custom') {
            groupId = 'widgets';
        } else {
            const widget = item.data as WidgetInfo;
            groupId = getGroupOfType(widget.control?.type);
        }

        if (!buckets[groupId]) {
            buckets[groupId] = [];
        }
        buckets[groupId].push(item.id);
    }

    return GROUP_ORDER.filter(g => buckets[g.id]?.length).map(g => ({
        id: g.id,
        name: g.name,
        widgetIds: buckets[g.id],
    }));
}

export function flattenGroups(groups: WidgetGroup[]): string[] {
    return groups.flatMap(g => g.widgetIds);
}

/** Move a widget from its current group to a target group. Creates the group if it doesn't exist. Returns a new groups array. */
export function moveWidgetToGroup(groups: WidgetGroup[], widgetId: string, targetGroupId: string): WidgetGroup[] {
    const targetExists = groups.some(g => g.id === targetGroupId);

    let result = groups.map(g => {
        const filtered = g.widgetIds.filter(id => id !== widgetId);
        if (g.id === targetGroupId) {
            return { ...g, widgetIds: filtered.includes(widgetId) ? filtered : [...filtered, widgetId] };
        }
        return filtered.length !== g.widgetIds.length ? { ...g, widgetIds: filtered } : g;
    });

    if (!targetExists) {
        // Create the group — insert at the correct position according to GROUP_ORDER
        const groupMeta = GROUP_ORDER.find(g => g.id === targetGroupId);
        const newGroup: WidgetGroup = {
            id: targetGroupId,
            name: groupMeta?.name || targetGroupId,
            widgetIds: [widgetId],
        };
        const orderIndex = GROUP_ORDER.findIndex(g => g.id === targetGroupId);
        if (orderIndex >= 0) {
            // Find the right insertion point
            let insertAt = result.length;
            for (let i = 0; i < result.length; i++) {
                const existingOrder = GROUP_ORDER.findIndex(g => g.id === result[i].id);
                if (existingOrder > orderIndex) {
                    insertAt = i;
                    break;
                }
            }
            result = [...result.slice(0, insertAt), newGroup, ...result.slice(insertAt)];
        } else {
            result.push(newGroup);
        }
    }

    return result;
}

/** The parts of a category that name its widgets */
export interface WidgetLayout<T extends { id: string } = { id: string }> {
    customWidgets?: T[];
    widgetOrder?: string[];
    widgetGroups?: WidgetGroup[];
}

/**
 * Take a widget out of everything a category stores about it.
 *
 * @param layout What the category stores
 * @param widgetId The widget to remove
 * @returns The changed parts only, or null if the category does not know the widget
 */
export function removeWidgetFromLayout<T extends { id: string }>(
    layout: WidgetLayout<T>,
    widgetId: string,
): WidgetLayout<T> | null {
    const { customWidgets, widgetOrder, widgetGroups } = layout;
    const changed: WidgetLayout<T> = {};
    if (customWidgets?.some(w => w.id === widgetId)) {
        changed.customWidgets = customWidgets.filter(w => w.id !== widgetId);
    }
    if (widgetOrder?.includes(widgetId)) {
        changed.widgetOrder = widgetOrder.filter(id => id !== widgetId);
    }
    if (widgetGroups?.some(g => g.widgetIds.includes(widgetId))) {
        changed.widgetGroups = widgetGroups.map(g =>
            g.widgetIds.includes(widgetId) ? { ...g, widgetIds: g.widgetIds.filter(id => id !== widgetId) } : g,
        );
    }
    return Object.keys(changed).length ? changed : null;
}

/** Find which group a widget currently belongs to. */
export function findWidgetGroup(groups: WidgetGroup[], widgetId: string): string | undefined {
    return groups.find(g => g.widgetIds.includes(widgetId))?.id;
}

// --- Collapsed-state persistence (localStorage, not object) ---
//
// The collapsed/expanded state of widget groups is purely a UI preference and is stored
// per-browser in localStorage. It is not persisted to the ioBroker object so it does not
// sync across devices and does not clutter the object data.

const COLLAPSED_LS_KEY = 'iobroker.devices.groupCollapsed';

type CollapsedMap = Record<string, Record<string, boolean>>;

function loadCollapsedMap(): CollapsedMap {
    try {
        const raw = window.localStorage.getItem(COLLAPSED_LS_KEY);
        if (!raw) {
            return {};
        }
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as CollapsedMap) : {};
    } catch {
        return {};
    }
}

function saveCollapsedMap(map: CollapsedMap): void {
    try {
        window.localStorage.setItem(COLLAPSED_LS_KEY, JSON.stringify(map));
    } catch {
        // ignore quota / unavailable
    }
}

/** Returns the collapsed flag for a given category+group from localStorage. */
export function getGroupCollapsed(categoryId: string, groupId: string): boolean {
    const map = loadCollapsedMap();
    return !!map[categoryId]?.[groupId];
}

/** Persists the collapsed flag for a given category+group to localStorage. */
export function setGroupCollapsed(categoryId: string, groupId: string, collapsed: boolean): void {
    const map = loadCollapsedMap();
    if (collapsed) {
        map[categoryId] ||= {};
        map[categoryId][groupId] = true;
    } else if (map[categoryId]) {
        delete map[categoryId][groupId];
        if (Object.keys(map[categoryId]).length === 0) {
            delete map[categoryId];
        }
    }
    saveCollapsedMap(map);
}

/** Sets collapsed for all groups in a category at once (e.g. expand-all / collapse-all). */
export function setAllGroupsCollapsed(categoryId: string, groupIds: string[], collapsed: boolean): void {
    const map = loadCollapsedMap();
    if (collapsed) {
        map[categoryId] = Object.fromEntries(groupIds.map(id => [id, true]));
    } else {
        delete map[categoryId];
    }
    saveCollapsedMap(map);
}

/** Returns a shallow copy of groups with `collapsed` set from localStorage (object value ignored). */
export function applyCollapsedFromStorage(categoryId: string, groups: WidgetGroup[]): WidgetGroup[] {
    const map = loadCollapsedMap();
    const cat = map[categoryId];
    if (!cat) {
        return groups.map(g => (g.collapsed ? { ...g, collapsed: false } : g));
    }
    return groups.map(g => ({ ...g, collapsed: !!cat[g.id] }));
}

/** Strips the `collapsed` field from each group — used before saving to the ioBroker object. */
export function stripCollapsed(groups: WidgetGroup[] | undefined): WidgetGroup[] | undefined {
    if (!groups) {
        return groups;
    }
    return groups.map(({ collapsed: _ignored, ...rest }) => rest);
}
