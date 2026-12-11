import type { ConfigItemAny } from '@iobroker/json-config';

/** Extract a default value from a json-config item definition */
export function getConfigDefault(item: ConfigItemAny): unknown {
    switch (item.type) {
        case 'select':
            return item.default ?? (item.options?.[0] as { value?: unknown })?.value ?? '';
        case 'checkbox':
            return item.default ?? true;
        case 'color':
            return item.default ?? '';
        case 'instance':
            return item.default ?? '';
        case 'text':
            return item.default ?? '';
        case 'number':
            return item.default ?? 0;
        case 'objectId':
            return item.default ?? '';
        case 'custom':
            return item.default ?? '';
        default:
            return item.default ?? '';
    }
}

const SIZE_ICON_1x1 = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><rect x="1" y="1" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>')}`;
const SIZE_ICON_2x1 = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="18" viewBox="0 0 32 18"><rect x="1" y="1" width="30" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>')}`;
const SIZE_ICON_2xHalf = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="12" viewBox="0 0 32 12"><rect x="1" y="1" width="30" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>')}`;
const SIZE_ICON_1xHalf = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="18" height="12" viewBox="0 0 18 12"><rect x="1" y="1" width="16" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>')}`;
const SIZE_ICON_2x2 = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>')}`;

export const SIZE_OPTIONS: { value: string; label: string; icon?: string }[] = [
    { value: '1x1', label: '1\u00D71', icon: SIZE_ICON_1x1 },
    { value: '2x1', label: '2\u00D71', icon: SIZE_ICON_2x1 },
    { value: '2x0.5', label: '2\u00D7\u00BD', icon: SIZE_ICON_2xHalf },
];

/**
 * Size options of widgets that can also be shown as a small 1\u00D7\u00BD tile: one column wide, symbol on
 * the left (see `widgetSupportsSmallSize`).
 */
export const SIZE_OPTIONS_WITH_SMALL: { value: string; label: string; icon?: string }[] = [
    SIZE_OPTIONS[0],
    { value: '1x0.5', label: '1\u00D7\u00BD', icon: SIZE_ICON_1xHalf },
    ...SIZE_OPTIONS.slice(1),
];

const fullIcon = (h: number): string =>
    `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="${h + 2}" viewBox="0 0 46 ${h + 2}"><rect x="1" y="1" width="44" height="${h}" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 ${h / 2 + 1}h30M12 ${h / 2 - 2}l-4 3 4 3M34 ${h / 2 - 2}l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    )}`;

/**
 * Sizes that span the whole row, whatever the number of columns: ½ (as high as a 2\u00D7\u00BD tile),
 * one or two rows. Only widgets that fill any box offer them; see `WidgetGeneric.renderFull`.
 */
export const FULL_WIDTH_SIZE_OPTIONS: { value: string; label: string; icon?: string }[] = [
    { value: 'fullx0.5', label: '\u2194\u00D7\u00BD', icon: fullIcon(10) },
    { value: 'fullx1', label: '\u2194\u00D71', icon: fullIcon(16) },
    { value: 'fullx2', label: '\u2194\u00D72', icon: fullIcon(30) },
];

/**
 * Height of a full-width size in rows, or 0 for the other sizes
 *
 * @param size Size of the tile
 * @returns 0.5, 1 or 2 for `fullx0.5`, `fullx1`, `fullx2`, 0 otherwise
 */
export function getFullWidthRows(size: string | undefined): 0 | 0.5 | 1 | 2 {
    switch (size) {
        case 'fullx0.5':
            return 0.5;
        case 'fullx1':
            return 1;
        case 'fullx2':
            return 2;
        default:
            return 0;
    }
}

/** Extended size options for widgets that also support a 2\u00D72 (square, double) tile (iFrame, EnergyFlow). */
export const SIZE_OPTIONS_WITH_2X2: { value: string; label: string; icon?: string }[] = [
    ...SIZE_OPTIONS,
    { value: '2x2', label: '2\u00D72', icon: SIZE_ICON_2x2 },
];

/** Base config items (size + colors) automatically prepended to every custom widget schema */
export const BASE_WIDGET_ITEMS: Record<string, ConfigItemAny> = {
    size: {
        type: 'select',
        label: 'wm_Size',
        options: SIZE_OPTIONS,
        default: '1x1',
        format: 'radio',
        horizontal: true,
        noTranslation: true,
    },
    colorActive: { type: 'color', label: 'wm_Active color', sm: 6 },
    color: { type: 'color', label: 'wm_Color inactive', sm: 6 },
};

/**
 * Helper for widget `getConfigSchema()` implementations: returns a partial items map that
 * overrides selected BASE_WIDGET_ITEMS entries with `hidden: true`. Spread it into the
 * widget's own `items` so the merge `{ ...BASE_WIDGET_ITEMS, ...widget.items }` keeps the
 * base item's structure but flags it as hidden in the json-config UI.
 *
 * Example for a widget without active state (Clock, Iframe):
 * ```ts
 * items: {
 *     ...hideBaseFields('colorActive', 'color'),
 *     // ... widget-specific items
 * }
 * ```
 */
export function hideBaseFields(...keys: (keyof typeof BASE_WIDGET_ITEMS)[]): Record<string, ConfigItemAny> {
    const result: Record<string, ConfigItemAny> = {};
    for (const key of keys) {
        const base = BASE_WIDGET_ITEMS[key];
        if (base) {
            result[key] = { ...base, hidden: true };
        } else {
            // Allow hiding fields that the WidgetSettingsDialog adds outside BASE_WIDGET_ITEMS
            // (e.g. `iconActive` / `icon` for alarm widgets, `name`, etc.).
            result[key] = { type: 'text', hidden: true };
        }
    }
    return result;
}
