import React from 'react';
import { I18n, type IobTheme } from '@iobroker/gui-components';
import { Types } from '@iobroker/type-detector';

import { getWidgetComponent } from './widgetComponents';
import WidgetSettingsDialog from './WidgetSettingsDialog';
import AclMatrixDialog from './AclMatrixDialog';
import CategorySettingsDialog, {
    DEFAULT_CATEGORY_SETTINGS,
    type CategorySettings,
    type StatusCandidates,
} from './CategorySettingsDialog';
import CustomWidgetDialog from './CustomWidgetDialog';
import CustomWidgetSettingsDialog from './CustomWidgetSettingsDialog';
import { findWidgetGroup } from './groupUtils';
import SidePanelInstallDialog from './SidePanelInstallDialog';
import type {
    WidgetSettingsBase,
    CustomWidgetBase,
    CategoryInfo,
    CustomWidgetType,
    WidgetInfo,
} from '../../../packages/dm-widgets/src/index';
import type { WmAcl } from './acl';
import WidgetGeneric, { widgetSupportsSmallSize } from './Widgets/Generic';
import type StateContext from './StateContext';
import type { LoadedWebComponent } from '@iobroker/web-components';
import { withoutComponentsOfPlugins } from './webComponents';
import { FAVORITES_CATEGORY } from './categoryIds';

/** Widget types whose settings offer a separate icon for the active state */
const ALARM_ICON_TYPES = new Set<Types>([
    Types.floodAlarm,
    Types.fireAlarm,
    Types.motion,
    Types.presence,
    Types.window,
    Types.windowTilt,
    Types.door,
    Types.contact,
    Types.coAlarm,
    Types.warning,
]);

export interface CategoryListDialogsProps {
    // --- Widget settings dialog ---
    settingsWidget: WidgetInfo | null;
    settingsWidgetName: string;
    widgetSettings: Record<string, WidgetSettingsBase>;
    chartAvailable: boolean;
    settingsObjectName: string;
    settingsObjectColor: string;
    onCloseSettings: () => void;
    onSaveSettings: (settings: WidgetSettingsBase) => void;
    onDeleteWidget: () => void;
    /** Default history adapter instance (e.g. "history.0") */
    defaultHistory?: string;

    // --- Category settings dialog ---
    categorySettingsCategoryId: string | null;
    categorySettingsCandidates: StatusCandidates | null;
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    onSetNodeAcl: (kind: 'category' | 'widget', id: string, acl: WmAcl | undefined) => void;
    currentCategory: CategoryInfo;
    categorySettings: Record<string, CategorySettings>;
    rootCategory: string;
    onCloseCategorySettings: () => void;
    onSaveCategorySettings: (settings: CategorySettings) => void;

    // --- Custom widget dialog ---
    customWidgetDialogCategoryId: string | null;
    onCloseCustomWidgetDialog: () => void;
    onAddCustomWidget: (type: CustomWidgetType) => void;
    onCreateCategory?: (name: string) => void;
    adapterWidgets?: Record<string, ioBroker.DevicesWidgets>;
    onAddPluginWidget?: (adapter: string, component: string, url: string, label: string) => void;
    /** Web components of the adapters, for the palette */
    webComponents?: LoadedWebComponent[];
    onAddWebComponent?: (tag: string) => void;

    // --- Custom widget settings dialog ---
    customWidgetSettingsCategoryId: string | null;
    customWidgetSettingsWidgetId: string | null;
    onCloseCustomWidgetSettings: () => void;
    onSaveCustomWidgetSettings: (def: CustomWidgetBase) => void;
    onDeleteCustomWidgetFromSettings: () => void;

    // --- Side panel dialog ---
    sidePanelDialogOpen: boolean;
    onCloseSidePanel: () => void;

    // --- Shared ---
    theme: IobTheme;
    settingsWidgetId: string | number | null;
    onWidgetGroupMove: (categoryId: string, widgetId: string, groupId: string) => void;
    getCategoryName: (category: CategoryInfo) => string;
    stateContext: StateContext;
}

/**
 * State names the widgets feed into their charts — the union of everything the `getHistoryIds()`
 * implementations use. The history switch has to cover all of them, otherwise a temperature widget
 * records its temperature but not its humidity and the second chart line stays empty forever.
 */
const CHARTED_STATE_NAMES = ['ACTUAL', 'SECOND', 'SET', 'HUMIDITY'];

/**
 * All states of a widget that end up in a chart.
 *
 * @param widget The widget whose settings are being edited
 * @returns Deduplicated state IDs, empty when the widget has none
 */
function collectHistoryStateIds(widget: WidgetInfo | null): string[] {
    const states = widget?.control?.states;
    if (!states) {
        return [];
    }
    const ids = states.filter(s => s.id && CHARTED_STATE_NAMES.includes(s.name)).map(s => s.id);
    return [...new Set(ids)];
}

function CategoryListDialogs(props: CategoryListDialogsProps): React.JSX.Element {
    const {
        settingsWidget,
        settingsWidgetName,
        widgetSettings,
        chartAvailable,
        settingsObjectName,
        settingsObjectColor,
        onCloseSettings,
        onSaveSettings,
        onDeleteWidget,
        categorySettingsCategoryId,
        categorySettingsCandidates,
        categories,
        currentCategory,
        categorySettings,
        rootCategory,
        onCloseCategorySettings,
        onSaveCategorySettings,
        customWidgetDialogCategoryId,
        onCloseCustomWidgetDialog,
        onAddCustomWidget,
        customWidgetSettingsCategoryId,
        customWidgetSettingsWidgetId,
        onCloseCustomWidgetSettings,
        onSaveCustomWidgetSettings,
        onDeleteCustomWidgetFromSettings,
        sidePanelDialogOpen,
        onCloseSidePanel,
        theme,
        settingsWidgetId,
        onWidgetGroupMove,
        getCategoryName,
        stateContext,
    } = props;

    const [aclMatrixOpen, setAclMatrixOpen] = React.useState(false);
    // a web component whose adapter brings a plugin of the same name is not offered: the plugin wins
    const offeredWebComponents = React.useMemo(
        () => withoutComponentsOfPlugins(props.webComponents, props.adapterWidgets, stateContext.language),
        [props.webComponents, props.adapterWidgets, stateContext.language],
    );
    const multiUser = !!categorySettings[rootCategory]?.multiUser;

    // Build category options for default-category picker (root settings only)
    const categoryOptions = React.useMemo(() => {
        const opts: Array<{ id: string; label: string; icon?: string }> = [];
        // Add Favorites option
        opts.push({ id: FAVORITES_CATEGORY, label: I18n.t('wm_Favorites'), icon: '⭐' });
        // Add all non-root categories
        for (const cat of categories) {
            if (String(cat.id) === rootCategory) {
                continue;
            }
            const icon = typeof cat.icon === 'string' ? cat.icon : undefined;
            opts.push({ id: String(cat.id), label: getCategoryName(cat), icon });
        }
        return opts;
    }, [categories, rootCategory, getCategoryName]);

    const Widget = settingsWidget
        ? getWidgetComponent(settingsWidget.control?.type, settingsWidget.control?.states)
        : undefined;
    const isAlarmType = settingsWidget?.control?.type ? ALARM_ICON_TYPES.has(settingsWidget.control.type) : false;

    return (
        <>
            <WidgetSettingsDialog
                categoryOptions={categoryOptions}
                multiUser={multiUser}
                open={settingsWidget != null}
                widgetName={settingsWidgetName}
                settings={
                    settingsWidget
                        ? widgetSettings[String(settingsWidget.id)] ||
                          (Widget as any)?.getDefaultSettings?.() ||
                          WidgetGeneric.getDefaultSettings()
                        : WidgetGeneric.getDefaultSettings()
                }
                onClose={onCloseSettings}
                onSave={onSaveSettings}
                onDelete={onDeleteWidget}
                configSchema={(Widget as any)?.getConfigSchema?.()}
                supportsSmallSize={widgetSupportsSmallSize(Widget)}
                showChart={chartAvailable}
                showAlarmFields={isAlarmType}
                showIcon={!!settingsWidget?.control?.type && !isAlarmType}
                stateContext={stateContext}
                historyStateIds={collectHistoryStateIds(settingsWidget)}
                defaultHistory={props.defaultHistory}
                theme={theme}
                objectName={settingsObjectName}
                objectColor={settingsObjectColor}
                availableGroups={categorySettings[String(currentCategory.id)]?.widgetGroups}
                currentGroupId={
                    settingsWidgetId != null && categorySettings[String(currentCategory.id)]?.widgetGroups
                        ? findWidgetGroup(
                              categorySettings[String(currentCategory.id)].widgetGroups!,
                              String(settingsWidgetId),
                          )
                        : undefined
                }
                onGroupChange={
                    settingsWidgetId != null
                        ? (groupId: string) =>
                              onWidgetGroupMove(String(currentCategory.id), String(settingsWidgetId), groupId)
                        : undefined
                }
            />
            <CategorySettingsDialog
                open={categorySettingsCategoryId != null}
                stateContext={stateContext}
                categoryName={
                    categorySettingsCategoryId === rootCategory
                        ? categorySettings[rootCategory]?.name || I18n.t('wm_Settings')
                        : categorySettingsCategoryId
                          ? getCategoryName(
                                categories.find(c => String(c.id) === categorySettingsCategoryId) || currentCategory,
                            )
                          : ''
                }
                categoryId={categorySettingsCategoryId || ''}
                settings={
                    categorySettingsCategoryId
                        ? categorySettings[categorySettingsCategoryId] || DEFAULT_CATEGORY_SETTINGS
                        : DEFAULT_CATEGORY_SETTINGS
                }
                onClose={onCloseCategorySettings}
                onSave={onSaveCategorySettings}
                theme={theme}
                categoryOptions={categoryOptions}
                onOpenAclMatrix={() => setAclMatrixOpen(true)}
                multiUser={multiUser}
                hasPlugins={Object.values(categorySettings).some(cs =>
                    cs.customWidgets?.some(w => w.type === 'plugin'),
                )}
                statusCandidates={categorySettingsCandidates}
            />
            <CustomWidgetDialog
                admin={stateContext.admin}
                open={customWidgetDialogCategoryId != null}
                onClose={onCloseCustomWidgetDialog}
                onAdd={onAddCustomWidget}
                onCreateCategory={props.onCreateCategory}
                adapterWidgets={props.adapterWidgets}
                onAddPlugin={props.onAddPluginWidget}
                webComponents={offeredWebComponents}
                onAddWebComponent={props.onAddWebComponent}
                stateContext={stateContext}
                language={stateContext.language}
            />
            <CustomWidgetSettingsDialog
                multiUser={multiUser}
                open={customWidgetSettingsCategoryId != null}
                widgetDef={
                    customWidgetSettingsCategoryId && customWidgetSettingsWidgetId
                        ? categorySettings[customWidgetSettingsCategoryId]?.customWidgets?.find(
                              w => w.id === customWidgetSettingsWidgetId,
                          ) || null
                        : null
                }
                onClose={onCloseCustomWidgetSettings}
                onSave={onSaveCustomWidgetSettings}
                onDelete={onDeleteCustomWidgetFromSettings}
                theme={theme}
                availableGroups={
                    customWidgetSettingsCategoryId
                        ? categorySettings[customWidgetSettingsCategoryId]?.widgetGroups
                        : undefined
                }
                currentGroupId={
                    customWidgetSettingsCategoryId &&
                    customWidgetSettingsWidgetId &&
                    categorySettings[customWidgetSettingsCategoryId]?.widgetGroups
                        ? findWidgetGroup(
                              categorySettings[customWidgetSettingsCategoryId].widgetGroups,
                              customWidgetSettingsWidgetId,
                          )
                        : undefined
                }
                onGroupChange={
                    customWidgetSettingsCategoryId && customWidgetSettingsWidgetId
                        ? (groupId: string) =>
                              onWidgetGroupMove(customWidgetSettingsCategoryId, customWidgetSettingsWidgetId, groupId)
                        : undefined
                }
                stateContext={stateContext}
            />
            <SidePanelInstallDialog
                open={sidePanelDialogOpen}
                onClose={onCloseSidePanel}
                admin={stateContext.admin}
                socket={stateContext.getSocket()}
            />
            <AclMatrixDialog
                open={aclMatrixOpen}
                onClose={() => setAclMatrixOpen(false)}
                categories={categories}
                widgets={props.widgets}
                categorySettings={categorySettings}
                widgetSettings={widgetSettings}
                onChange={props.onSetNodeAcl}
                stateContext={stateContext}
                getCategoryName={getCategoryName}
                rootCategory={rootCategory}
            />
        </>
    );
}

export default CategoryListDialogs;
