/**
 * The settings of all categories as the page needs them (pure logic): read from the configuration of the GUI and from the
 * objects of the rooms, without the tiles that no longer exist.
 */
import type { CategoryInfo, CustomWidgetBase, WidgetInfo } from '../../../packages/dm-widgets/src/index';
import type { CategorySettings } from './CategorySettingsDialog';
import { FAVORITES_CATEGORY, ROOT_CATEGORY } from './categoryIds';
import { stripCollapsed, type WidgetLayout } from './groupUtils';
import { favoritesConfigToSettings, rootConfigToSettings, type GuiConfig } from './guiConfig';
import { readRoomCustom } from './roomSettings';

/** What a category stores about its tiles */
export type CategoryLayout = WidgetLayout<CustomWidgetBase> & Pick<CategorySettings, 'widgetsGrouped'>;

/** The settings that are in the configuration of the GUI: those of the start page and of the favorites */
export function readGuiSettings(guiConfig: GuiConfig | undefined): Record<string, CategorySettings> {
    const result: Record<string, CategorySettings> = {};
    if (guiConfig?.root) {
        result[ROOT_CATEGORY] = rootConfigToSettings(guiConfig.root);
    }
    if (guiConfig?.favorites) {
        result[FAVORITES_CATEGORY] = favoritesConfigToSettings(guiConfig.favorites);
    }
    return result;
}

/**
 * The settings of all categories
 *
 * @param categories The categories
 * @param guiConfig Configuration of the GUI
 * @param getName Name of a category in the language of the user
 */
export function readCategorySettings(
    categories: CategoryInfo[],
    guiConfig: GuiConfig | undefined,
    getName: (category: CategoryInfo) => string,
): Record<string, CategorySettings> {
    const result = readGuiSettings(guiConfig);
    for (const category of categories) {
        const id = String(category.id);
        if (id !== ROOT_CATEGORY) {
            // name, color and icon come from common (category fields), all others from custom
            result[id] = {
                ...readRoomCustom(category.custom),
                name: getName(category),
                color: typeof category.color === 'string' ? category.color : '',
                icon: typeof category.icon === 'string' ? category.icon : '',
            };
        }
    }
    return result;
}

/**
 * Take tiles that no longer exist out of the order and the groups of the categories
 *
 * @param settings Settings of the categories, they are changed
 * @param categories All categories
 * @param widgets All widgets
 * @returns The changed layouts by category
 */
export function removeUnknownTiles(
    settings: Record<string, CategorySettings>,
    categories: CategoryInfo[],
    widgets: WidgetInfo[],
): Record<string, CategoryLayout> {
    const known = new Set<string>([...widgets, ...categories].map(item => String(item.id)));
    // The favorites are never among `categories`, but have their place in the order of the start page. Without this
    // line every reload would take it from them, and their tile would end up behind all others.
    known.add(FAVORITES_CATEGORY);
    for (const { customWidgets } of Object.values(settings)) {
        customWidgets?.forEach(widget => known.add(widget.id));
    }

    const changes: Record<string, CategoryLayout> = {};
    for (const [id, category] of Object.entries(settings)) {
        const { widgetOrder, widgetGroups } = category;
        if (
            widgetOrder?.every(tile => known.has(tile)) !== false &&
            widgetGroups?.every(group => group.widgetIds.every(tile => known.has(tile))) !== false
        ) {
            continue;
        }
        const layout: CategoryLayout = {};
        if (widgetOrder) {
            category.widgetOrder = widgetOrder.filter(tile => known.has(tile));
            layout.widgetOrder = category.widgetOrder;
        }
        if (widgetGroups) {
            category.widgetGroups = widgetGroups.map(group =>
                group.widgetIds.every(tile => known.has(tile))
                    ? group
                    : { ...group, widgetIds: group.widgetIds.filter(tile => known.has(tile)) },
            );
            layout.widgetGroups = stripCollapsed(category.widgetGroups);
        }
        changes[id] = layout;
    }
    return changes;
}
