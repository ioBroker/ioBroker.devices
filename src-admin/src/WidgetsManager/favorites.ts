/**
 * The category with the favorites (pure logic). It has no object: its tiles are copies of those that are placed elsewhere.
 */
import { I18n } from '@iobroker/gui-components';
import type {
    CategoryInfo,
    CustomWidgetBase,
    WidgetInfo,
    WidgetSettingsBase,
} from '../../../packages/dm-widgets/src/index';
import { customTileLevel, type AclResolver } from './acl';
import { FAVORITES_CATEGORY, ROOT_CATEGORY } from './categoryIds';
import type { CategorySettings } from './CategorySettingsDialog';

/** The category of the favorites, or `null` if nothing has a star */
export function getFavoritesCategory(
    widgetSettings: Record<string, WidgetSettingsBase>,
    categorySettings: Record<string, CategorySettings>,
): CategoryInfo | null {
    const hasFavorites =
        Object.values(widgetSettings).some(settings => settings.favorite) ||
        Object.values(categorySettings).some(settings => settings.customWidgets?.some(widget => widget.favorite));
    return hasFavorites
        ? {
              id: FAVORITES_CATEGORY,
              type: 'category',
              parent: ROOT_CATEGORY,
              name: I18n.t('wm_Favorites'),
              icon: '⭐',
          }
        : null;
}

/** What is shown: the categories with their tiles and settings */
export interface PageContent {
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    categorySettings: Record<string, CategorySettings>;
}

/**
 * Add the category of the favorites and its tiles.
 *
 * The permissions of a tile are resolved in its real category: one with a star from a hidden room must not appear here
 * again. The category itself has no rules; if nothing remains, it is not there at all.
 *
 * @param content Everything without the favorites
 * @param widgetSettings Settings of the widgets
 * @param acl Permissions of the user
 */
export function addFavorites(
    content: PageContent,
    widgetSettings: Record<string, WidgetSettingsBase>,
    acl: AclResolver,
): PageContent {
    const { categories, widgets, categorySettings } = content;
    const widgetById = new Map(widgets.map(widget => [String(widget.id), widget]));
    const ids = new Set<string>();
    for (const [id, settings] of Object.entries(widgetSettings)) {
        if (settings.favorite) {
            const parent = widgetById.get(id)?.parent;
            if (acl.widgetLevel(settings.acl, parent ? String(parent) : undefined) !== 'hidden') {
                ids.add(id);
            }
        }
    }
    const customWidgets: CustomWidgetBase[] = [];
    for (const [id, settings] of Object.entries(categorySettings)) {
        for (const widget of settings.customWidgets || []) {
            if (widget.favorite && customTileLevel(acl, widget, id) !== 'hidden') {
                customWidgets.push(widget);
            }
        }
    }

    const category = ids.size || customWidgets.length ? getFavoritesCategory(widgetSettings, categorySettings) : null;
    if (!category) {
        return content;
    }
    const favorites = categorySettings[FAVORITES_CATEGORY];
    return {
        categories: [...categories, category],
        widgets: ids.size
            ? [
                  ...widgets,
                  ...widgets.filter(w => ids.has(String(w.id))).map(w => ({ ...w, parent: FAVORITES_CATEGORY })),
              ]
            : widgets,
        categorySettings: customWidgets.length
            ? {
                  ...categorySettings,
                  [FAVORITES_CATEGORY]: {
                      ...favorites,
                      customWidgets: [...(favorites?.customWidgets || []), ...customWidgets],
                  },
              }
            : categorySettings,
    };
}
