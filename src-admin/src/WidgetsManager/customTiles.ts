/**
 * New tiles that do not belong to a device (pure logic). They are stored in their category, see `categorySettings.ts`.
 */
import type {
    CustomWidgetBase,
    CustomWidgetType,
    CustomWidgetWebComponent,
} from '../../../packages/dm-widgets/src/index';
import { getConfigDefault } from './configUtils';
import { CUSTOM_WIDGET_CONFIGS } from './CustomWidgetConfigs';

/** The tile that the adapter "scenes" brings */
export const SCENE_WIDGET = 'ScenesWidget';

const getId = (kind: string): string => `custom_${kind}_${Date.now().toString(36)}`;

/** A tile of the GUI itself. With the defaults of its settings, so it has the right size at once */
export function createTile(type: CustomWidgetType): CustomWidgetBase {
    const defaults: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(CUSTOM_WIDGET_CONFIGS[type]?.items || {})) {
        defaults[key] = getConfigDefault(item);
    }
    return { id: getId(type), type, ...defaults } as CustomWidgetBase;
}

/**
 * A tile that another adapter brings
 *
 * @param adapter Name of the adapter
 * @param component Name of the widget
 * @param url File with the widgets of the adapter
 * @param settings Settings of the tile
 */
export function createPluginTile(
    adapter: string,
    component: string,
    url: string,
    settings?: Record<string, unknown>,
): CustomWidgetBase {
    return {
        id: getId(`plugin_${adapter}_${component}`),
        type: 'plugin',
        pluginAdapter: adapter,
        pluginComponent: component,
        pluginUrl: url,
        size: '1x1',
        ...settings,
    } as unknown as CustomWidgetBase;
}

/** A tile with a web component of another adapter */
export function createWebComponentTile(adapter: string, tag: string, size: string): CustomWidgetWebComponent {
    return {
        id: getId(`wc_${tag}`),
        type: 'webComponent',
        wcAdapter: adapter,
        wcTag: tag,
        size,
    } as unknown as CustomWidgetWebComponent;
}
