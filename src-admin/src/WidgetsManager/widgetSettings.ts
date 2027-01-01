/**
 * Settings of a tile as they are stored in the object of its device (pure logic): the name and the icon in `common`, all
 * others in `common.custom[instance]`, and there only what differs from the default.
 */
import type { WidgetInfo, WidgetSettingsBase } from '../../../packages/dm-widgets/src/index';
import { resolveTranslated } from './Widgets/format';

/**
 * Whether a dialog gives an object another name. It shows the name in one language only: writing that back would
 * drop the names in all other languages.
 */
export function isNewName(
    stored: ioBroker.StringOrTranslated | undefined,
    name: string | undefined,
    language: ioBroker.Languages,
): boolean {
    return !!name && name !== resolveTranslated(stored, language);
}

/**
 * The settings of a widget, `null` if nothing differs from the defaults
 *
 * @param widget The widget as it comes from the backend
 * @param defaultSettings Settings of a widget without any
 */
export function readWidgetSettings(widget: WidgetInfo, defaultSettings: WidgetSettingsBase): WidgetSettingsBase | null {
    const custom = widget.custom;
    if (!custom) {
        return null;
    }
    const settings: Record<string, any> = {};
    for (const key of Object.keys(defaultSettings)) {
        if (key === 'name') {
            // name is stored in common.name (widget.name), not in custom
        } else if (key === 'icon') {
            // icon comes from widget.icon (common.icon) for all widget types
            if (widget.icon) {
                settings.icon = widget.icon;
            }
        } else if (key in custom) {
            settings[key] = custom[key];
        }
    }
    // Also extract widget-specific keys (e.g., pin, blindType) stored in custom
    for (const key of Object.keys(custom)) {
        if (key === 'enabled' || key === 'uiDisabled') {
            continue; // internal custom fields, not widget settings
        }
        if (!(key in settings) && !(key in defaultSettings)) {
            settings[key] = custom[key];
        }
    }

    if (!Object.keys(settings).length) {
        return null;
    }
    return { ...defaultSettings, ...settings };
}

/** The settings of all widgets that have some */
export function readAllWidgetSettings(
    widgets: WidgetInfo[],
    defaultSettings: WidgetSettingsBase,
): Record<string, WidgetSettingsBase> {
    const result: Record<string, WidgetSettingsBase> = {};
    for (const widget of widgets) {
        const settings = readWidgetSettings(widget, defaultSettings);
        if (settings) {
            result[String(widget.id)] = settings;
        }
    }
    return result;
}

/**
 * Write the settings of a widget into its object
 *
 * @param common `common` of the object, it is changed
 * @param instanceId Instance of the adapter devices
 * @param settings Settings of the widget
 * @param defaultSettings Settings of a widget without any
 * @param language Language of the user
 */
export function writeWidgetSettings(
    common: ioBroker.StateCommon,
    instanceId: string,
    settings: WidgetSettingsBase,
    defaultSettings: WidgetSettingsBase,
    language: ioBroker.Languages,
): void {
    common.custom ||= {};
    const custom = { ...common.custom[instanceId] };
    const defaults = defaultSettings as unknown as Record<string, unknown>;
    // The common settings and those of the kind of widget
    const values: Record<string, unknown> = { ...settings };
    for (const key of new Set([...Object.keys(defaults), ...Object.keys(values)])) {
        if (key === 'name') {
            if (isNewName(common.name, settings.name, language)) {
                common.name = settings.name!;
            }
        } else if (key === 'icon') {
            if (settings.icon) {
                common.icon = settings.icon;
            } else {
                delete common.icon;
            }
        } else if (values[key] !== defaults[key]) {
            custom[key] = values[key];
        } else {
            delete custom[key];
        }
    }
    common.custom[instanceId] = custom;
}
