import type React from 'react';
import { I18n } from '@iobroker/gui-components';
import de from './i18n/de.json';
import en from './i18n/en.json';
import ru from './i18n/ru.json';
import pt from './i18n/pt.json';
import nl from './i18n/nl.json';
import fr from './i18n/fr.json';
import it from './i18n/it.json';
import es from './i18n/es.json';
import pl from './i18n/pl.json';
import uk from './i18n/uk.json';
import zhCn from './i18n/zh-cn.json';
import Communication, { type CommunicationProps, type CommunicationState } from './Communication';
import StateContext from './StateContext';
import { DEFAULT_CATEGORY_SETTINGS, type CategorySettings, type StatusCandidates } from './CategorySettingsDialog';
import {
    ADMIN_USER_ID,
    createAclResolver,
    isEditor,
    ALLOW_ALL,
    type AclSubject,
    type AclResolver,
    type WmAcl,
} from './acl';
import {
    autoGroupItems,
    flattenGroups,
    moveWidgetToGroup,
    removeWidgetFromLayout,
    stripCollapsed,
    type WidgetGroup,
} from './groupUtils';
import WidgetGeneric, { resolveTranslated } from './Widgets/Generic';
import { loadPluginComponent, isPluginLoaded } from './pluginLoader';
import { getLoadedWebComponent, getTileSize } from './webComponents';
import type { TileRequest } from './tileRequest';
import { loadWallTablet, type WallTabletSettings } from './wallTabletSettings';
import type { SearchRequest } from './search';
import { isSameAcl } from './roomSettings';
import type {
    WidgetSettingsBase,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
    CustomWidgetType,
    ItemInfo,
} from '../../../packages/dm-widgets/src/index';
import type { LoadedWebComponent } from '@iobroker/web-components';
import { FAVORITES_CATEGORY, ROOT_CATEGORY } from './categoryIds';
import { CategoryStorage } from './CategoryStorage';
import { readCategorySettings, readGuiSettings, removeUnknownTiles, type CategoryLayout } from './categorySettings';
import { createPluginTile, createTile, createWebComponentTile, SCENE_WIDGET } from './customTiles';
import { getFavoritesCategory } from './favorites';
import { changeGuiConfig, settingsToFavoritesConfig, settingsToRootConfig, type GuiConfig } from './guiConfig';
import { applyPwaIcon } from './pwaIcon';
import { getSceneDevices, type SceneDevice } from './roomScene';
import { readWidgetSettings } from './widgetSettings';
import type { RoomSearchResult } from '../Components/helpers/roomSuggestions';

export interface CategoryListProps extends CommunicationProps {
    /** Instance to upload images to, like `adapterName.X` */
    uploadImagesToInstance?: string;
    /** If this component is used in GUI with own toolbar. `false` if this list is used with multiple instances and true if only with one (in this case, it will monitor alive itself */
    embedded?: boolean;
    /** If embedded, this text is shown in the toolbar */
    title?: string;
    /** Style of a component that displays all devices */
    style?: React.CSSProperties;
    /** To trigger the reload of devices, just change this variable */
    triggerLoad?: number;
    /** If the settings button is shown */
    showSettingsButton?: boolean;
    /** Define a state that will accept commands from the backend */
    communicationStateId?: string | boolean;
    /** Is it runs in admin or in web? */
    admin: boolean;
    /** Define an object that will store root settings of the GUI */
    rootSettingsStateId?: string | boolean;
    /** Callback to go back to a device list (shown in the header when in admin split-screen narrow mode) */
    onBackToDevices?: () => void;
    /** Show only this custom widget (`tile.html`), without the room around it */
    tile?: TileRequest;
}

export interface CategoryListState extends CommunicationState {
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    loading: boolean | null;
    alive: boolean | null;
    /** Why the last loading of the list failed */
    loadError: 'permission' | 'failed' | null;
    /** The connection to ioBroker is lost for longer than two seconds */
    offline: boolean;
    triggerLoad: number;
    currentCategory?: CategoryInfo;
    widgetSettings: Record<string, WidgetSettingsBase>;
    settingsWidgetId: string | number | null;
    chartAvailable: boolean;
    /** Resolved `system.config.common.defaultHistory` ('' when no history adapter is configured) */
    defaultHistory: string;
    /** Logged-in user and groups, or null while the permissions do not apply (admin, no login) */
    aclSubject: AclSubject | null;
    /** Subject currently simulated via "view as …" — local preview only, never persisted */
    viewAs: AclSubject | null;
    settingsObjectName: string;
    /** The category whose current state is being saved as a scene */
    sceneCategoryId: string | null;
    /** The devices that the open dialog puts into rooms */
    roomSearch: RoomSearchResult | null;
    settingsObjectColor: string;
    categorySettings: Record<string, CategorySettings>;
    categorySettingsCategoryId: string | null;
    /** Detected room-value candidates for the category whose settings dialog is open */
    categorySettingsCandidates: StatusCandidates | null;
    customWidgetDialogCategoryId: string | null;
    customWidgetSettingsCategoryId: string | null;
    customWidgetSettingsWidgetId: string | null;
    guiConfig?: GuiConfig;
    /** When true, editing controls are shown; when false, play/runtime mode */
    configMode: boolean;
    /** Side Panel install dialog open */
    sidePanelDialogOpen: boolean;
    /** Widget dialog to auto-open on a load (from hash, e.g. "alias.0.Kitchen.Light_chart") */
    openDialogId: string | null;
    /** The search over all rooms, shown instead of the current category */
    search: SearchRequest | null;
    /** Plugin widgets available from adapter instances */
    adapterWidgets: Record<string, ioBroker.DevicesWidgets>;
    /** Web components of the adapters (`common.webComponents`), once they are loaded */
    webComponents: LoadedWebComponent[];
    /** This device as a tablet on the wall: display, start page and screensaver */
    wallTablet: WallTabletSettings;
    wallTabletDialogOpen: boolean;
    /** Goes up when something is to be seen at once, so the screensaver must go */
    attention: number;
    /** Goes up to draw the category anew, which closes the dialogs of its tiles */
    categoryRun: number;
}

/** What the page knows and how it is changed. What it shows is in {@link CategoryList} */
export class CategoryData extends Communication<CategoryListProps, CategoryListState> {
    static i18nInitialized = false;

    protected static loadConfigMode(admin: boolean): boolean {
        try {
            const stored = localStorage.getItem('wm_configMode');
            if (stored !== null) {
                return JSON.parse(stored) === true;
            }
        } catch {
            // ignore
        }
        // Default: true in admin, false in web
        return !!admin;
    }

    protected stateContext: StateContext = new StateContext({
        socket: this.props.socket,
        admin: this.props.admin,
        dateFormat: this.props.dateFormat,
        isFloatComma: this.props.isFloatComma,
        instanceId: '',
        latitude: null,
        longitude: null,
        defaultHistory: null,
        themeType: this.props.themeType,
    });

    private readonly storage = new CategoryStorage(() => ({
        socket: this.props.socket,
        instanceId: this.state.selectedInstance,
        language: this.stateContext.language,
    }));

    protected rootSettingsStateId = '';

    /** Cached guiConfig — available immediately, unlike this.state.guiConfig which is async */
    protected guiConfigCache: GuiConfig | undefined;

    constructor(props: CategoryListProps) {
        super(props);

        if (!CategoryData.i18nInitialized) {
            CategoryData.i18nInitialized = true;
            I18n.extendTranslations({
                en,
                de,
                ru,
                pt,
                nl,
                fr,
                it,
                es,
                pl,
                uk,
                'zh-cn': zhCn,
            });
        }

        this.state = {
            ...this.state,
            categories: [],
            widgets: [],
            loading: null,
            alive: null,
            loadError: null,
            offline: false,
            widgetSettings: {},
            settingsWidgetId: null,
            chartAvailable: false,
            defaultHistory: '',
            aclSubject: null,
            viewAs: null,
            settingsObjectName: '',
            sceneCategoryId: null,
            roomSearch: null,
            settingsObjectColor: '',
            categorySettings: {},
            categorySettingsCategoryId: null,
            categorySettingsCandidates: null,
            customWidgetDialogCategoryId: null,
            customWidgetSettingsCategoryId: null,
            customWidgetSettingsWidgetId: null,
            configMode: !!this.props.showSettingsButton && CategoryData.loadConfigMode(this.props.admin),
            sidePanelDialogOpen: false,
            openDialogId: null,
            search: null,
            adapterWidgets: {},
            webComponents: [],
            wallTablet: loadWallTablet(window.location.search),
            wallTabletDialogOpen: false,
            attention: 0,
            categoryRun: 0,
        };

        this.stateContext.setInstanceId(this.state.selectedInstance);
    }

    // --- Hash routing ---

    protected getCategoryName = (category: CategoryInfo): string => {
        if (category.name && typeof category.name === 'object' && (category.name as { objectId: string }).objectId) {
            // ValueOrObject pattern — resolved asynchronously elsewhere
            return String(category.id).split('.').pop() || '';
        }
        return (
            resolveTranslated(category.name as ioBroker.StringOrTranslated, this.stateContext.language) ||
            String(category.id).split('.').pop() ||
            ''
        );
    };

    protected getWidgetName(widget: WidgetInfo): string {
        return (
            resolveTranslated(widget.name as ioBroker.StringOrTranslated, this.stateContext.language) ||
            String(widget.id)
        );
    }

    /** The category of the favorites, or `null` if nothing has a star */
    protected getFavoritesCategory(widgetSettings = this.state.widgetSettings): CategoryInfo | null {
        return getFavoritesCategory(widgetSettings, this.state.categorySettings);
    }

    // --- Permissions ---

    /** Cache so the resolver is only rebuilt when its inputs actually change */
    protected aclCache: { categories: unknown; settings: unknown; subject: unknown; resolver: AclResolver } | null =
        null;

    /**
     * Resolver for the current user, built from the category tree and the stored rules.
     *
     * @returns A resolver; {@link ALLOW_ALL} while the permissions do not apply
     */
    protected getAclResolver(): AclResolver {
        const { categories, categorySettings, aclSubject, viewAs } = this.state;
        const subject = viewAs || aclSubject;
        // Off by default: an installation with a single user never sees the concept, and stored
        // rules stay dormant until the switch on the root category is turned on.
        if (!subject || !categorySettings[ROOT_CATEGORY]?.multiUser) {
            return ALLOW_ALL;
        }
        if (
            this.aclCache &&
            this.aclCache.categories === categories &&
            this.aclCache.settings === categorySettings &&
            this.aclCache.subject === subject
        ) {
            return this.aclCache.resolver;
        }
        const nodes = categories.map(c => ({
            id: String(c.id),
            parent: c.parent ? String(c.parent) : undefined,
            acl: categorySettings[String(c.id)]?.acl,
        }));
        const editors = categorySettings[ROOT_CATEGORY]?.editors;
        let resolver = createAclResolver(nodes, subject, editors, ROOT_CATEGORY);
        if (viewAs) {
            // While previewing, the editor keeps their own edit right — otherwise picking a
            // preview would hide the very selector needed to switch back.
            resolver = { ...resolver, canEdit: aclSubject ? isEditor(editors, aclSubject) : true };
        }
        this.aclCache = { categories, settings: categorySettings, subject, resolver };
        return resolver;
    }

    /**
     * Determine the logged-in user and their groups for the permission resolution.
     *
     * In the admin tab the user is an administrator by definition, and without authentication on
     * the `web` instance everybody is `system.user.admin` — in both cases the permissions stay off
     * (`aclSubject` remains null) instead of pretending to have an effect.
     */
    protected async loadAclSubject(): Promise<void> {
        if (this.props.admin) {
            return;
        }
        try {
            const name = await this.props.socket.getCurrentUser();
            const userId = name.startsWith('system.user.') ? name : `system.user.${name}`;
            if (userId === ADMIN_USER_ID) {
                return;
            }
            const groups = await this.props.socket.getGroups();
            const groupIds = groups
                .filter(g => (g.common?.members as string[] | undefined)?.includes(userId))
                .map(g => g._id as string);
            this.setState({ aclSubject: { userId, groupIds } });
        } catch (e) {
            // Without an identity the permissions cannot be applied — stay permissive and say so
            console.warn(`Cannot determine the current user, widget permissions are not applied: ${e as Error}`);
        }
    }

    // --- Changes of the list ---

    override updateItem(update: ItemInfo): void {
        if (update.type === 'category') {
            const category = update as CategoryInfo;
            const exists = this.state.categories.some(c => String(c.id) === String(category.id));
            const categories = exists
                ? this.state.categories.map(c => (String(c.id) === String(category.id) ? category : c))
                : [...this.state.categories, category];

            const stateUpdate: Partial<CategoryListState> = { categories };
            // If the current category was updated, refresh it
            if (this.state.currentCategory && String(this.state.currentCategory.id) === String(category.id)) {
                stateUpdate.currentCategory = category;
            }
            this.setState(stateUpdate as CategoryListState);
        } else {
            const widget = update as WidgetInfo;
            const exists = this.state.widgets.some(w => String(w.id) === String(widget.id));
            const widgets = exists
                ? this.state.widgets.map(w => (String(w.id) === String(widget.id) ? widget : w))
                : [...this.state.widgets, widget];

            // Update widget settings from custom data
            const widgetSettings = { ...this.state.widgetSettings };
            const extracted = readWidgetSettings(widget, WidgetGeneric.getDefaultSettings());
            if (extracted) {
                widgetSettings[String(widget.id)] = extracted;
            } else {
                delete widgetSettings[String(widget.id)];
            }

            this.setState({ widgets, widgetSettings });
        }
    }

    override deleteItem(itemId: string): void {
        const categoryIdx = this.state.categories.findIndex(c => String(c.id) === itemId);
        if (categoryIdx !== -1) {
            const categories = this.state.categories.filter(c => String(c.id) !== itemId);
            const stateUpdate: Partial<CategoryListState> = { categories };
            // If the deleted category was the current one, navigate to parent or root
            if (this.state.currentCategory && String(this.state.currentCategory.id) === itemId) {
                const parent = this.state.currentCategory.parent;
                stateUpdate.currentCategory =
                    categories.find(c => String(c.id) === String(parent)) ||
                    categories.find(c => String(c.id) === ROOT_CATEGORY) ||
                    categories[0];
            }
            this.setState(stateUpdate as CategoryListState);
        } else {
            const widgets = this.state.widgets.filter(w => String(w.id) !== itemId);
            this.setState({ widgets });
        }
    }

    /**
     * Take over the settings of the categories. Tiles that no longer exist are removed from their order and groups,
     * also in the objects.
     *
     * @param categories The loaded categories
     * @param widgets The loaded widgets; the state does not hold them yet
     */
    protected applyCategorySettings(categories: CategoryInfo[], widgets: WidgetInfo[]): void {
        const categorySettings = readCategorySettings(categories, this.state.guiConfig, this.getCategoryName);
        for (const [id, layout] of Object.entries(removeUnknownTiles(categorySettings, categories, widgets))) {
            void this.storage.saveLayout(id, layout);
        }
        this.setState({ categorySettings });
    }

    /** The configuration of the GUI was changed, maybe by another page */
    onConfigChanged = (id: string, obj: ioBroker.Object | null | undefined): void => {
        if (id === this.rootSettingsStateId && obj?.native) {
            const guiConfig = obj.native as GuiConfig;
            this.guiConfigCache = guiConfig;
            if (JSON.stringify(this.state.guiConfig) !== JSON.stringify(guiConfig)) {
                this.setState(prev => ({
                    guiConfig,
                    categorySettings: { ...prev.categorySettings, ...readGuiSettings(guiConfig) },
                }));
                // Apply PWA icon if changed
                if (guiConfig.root?.icon) {
                    applyPwaIcon(guiConfig.root.icon, this.props.admin);
                }
            }
        }
    };

    /** Change the configuration of the GUI on the page and where it is stored */
    protected changeGuiConfig(root?: Partial<GuiConfig['root']>, favorites?: GuiConfig['favorites']): void {
        const guiConfig = changeGuiConfig(this.state.guiConfig, root, favorites);
        this.setState({ guiConfig });
        void this.storage.saveGuiConfig(this.rootSettingsStateId, guiConfig);
    }

    // --- Settings of a widget ---

    protected onOpenSettings = (widgetId: string | number): void => {
        this.setState({ chartAvailable: false, settingsObjectName: '', settingsObjectColor: '' });
        void this.loadObjectSettings(widgetId);
        // The dialog is opened only after the history availability is known: JsonConfigComponent
        // builds its form from the schema when it mounts, so the chart/trend/min-max fields would
        // never appear if `chartAvailable` only turned true afterwards.
        void this.checkChartAvailable(widgetId).finally(() => this.setState({ settingsWidgetId: widgetId }));
    };

    protected async loadObjectSettings(widgetId: string | number): Promise<void> {
        try {
            const obj = await this.stateContext.getObject<ioBroker.Object>(String(widgetId));
            if (obj?.common) {
                const name = resolveTranslated(obj.common.name, this.stateContext.language);
                const color = (obj.common.color as string) || '';
                this.setState({ settingsObjectName: name, settingsObjectColor: color });
            }
        } catch {
            // ignore
        }
    }

    /**
     * Decide whether the history-based options (chart period, trend arrow, min/max) are offered
     * for the widget whose settings dialog is opening, and publish the resolved default history
     * instance so the dialog can render its "record history" switch.
     *
     * The options appear as soon as a history adapter is configured system-wide — not only once
     * recording is already enabled for this very state. Gating them on "already enabled" is a dead
     * end, because the switch that enables recording sits inside the very same dialog.
     */
    protected async checkChartAvailable(widgetId: string | number): Promise<void> {
        if (!this.stateContext.defaultHistory) {
            try {
                const sysConfig = await this.stateContext.getObject<ioBroker.SystemConfigObject>('system.config');
                this.stateContext.setDefaultHistory(sysConfig?.common?.defaultHistory || '');
            } catch {
                this.stateContext.setDefaultHistory('');
            }
        }

        const defaultHistory = this.stateContext.defaultHistory || '';
        if (this.state.defaultHistory !== defaultHistory) {
            this.setState({ defaultHistory });
        }
        if (!defaultHistory) {
            return;
        }

        const widget = this.state.widgets.find(w => String(w.id) === String(widgetId));
        if (widget?.control?.states?.some(s => s.id)) {
            this.setState({ chartAvailable: true });
        }
    }

    protected onSaveSettings = (settings: WidgetSettingsBase): void => {
        const { settingsWidgetId } = this.state;
        if (settingsWidgetId != null) {
            const widgetSettings = { ...this.state.widgetSettings, [String(settingsWidgetId)]: settings };

            // Update the local widget icon when the icon changes (via `icon` for all widget types)
            const widget = this.state.widgets.find(w => String(w.id) === String(settingsWidgetId));
            let widgets = this.state.widgets;
            if (widget) {
                if ((settings.icon || '') !== (widget.icon || '')) {
                    widgets = widgets.map(w =>
                        String(w.id) === String(settingsWidgetId) ? { ...w, icon: settings.icon || undefined } : w,
                    );
                }
            }

            this.setState({ widgetSettings, widgets, settingsWidgetId: null });
            this.saveWidgetSettings(String(settingsWidgetId), settings);
        }
    };

    /** A widget changed some of its settings from its own UI (e.g. color presets) */
    protected onSaveWidgetSettings = (widgetId: string, patch: Partial<WidgetSettingsBase>): void => {
        const id = String(widgetId);
        let current = this.state.widgetSettings[id];
        if (!current) {
            // Without stored settings the icon lives only in common.icon, and saving an empty one would remove it
            const widget = this.state.widgets.find(w => String(w.id) === id);
            const defaults = WidgetGeneric.getDefaultSettings();
            // The icon may also be bound to a state; it is kept as it is, as readWidgetSettings() does
            current = { ...defaults, icon: (widget?.icon as string | undefined) || defaults.icon };
        }
        const updated: WidgetSettingsBase = { ...current, ...patch };
        this.setState(prev => ({ widgetSettings: { ...prev.widgetSettings, [id]: updated } }));
        this.saveWidgetSettings(id, updated);
    };

    protected onToggleFavorite = (widgetId: string): void => {
        const current = this.state.widgetSettings[widgetId] || WidgetGeneric.getDefaultSettings();
        const updated: WidgetSettingsBase = { ...current, favorite: !current.favorite };
        const widgetSettings = { ...this.state.widgetSettings, [widgetId]: updated };
        this.setState({ widgetSettings });
        this.saveWidgetSettings(widgetId, updated);
    };

    protected onCloseSettings = (): void => {
        this.setState({ settingsWidgetId: null });
    };

    /**
     * Write the permissions of an arbitrary node — used by the overview matrix, which edits many
     * nodes at once instead of the one the dialog happens to be about.
     *
     * @param kind Whether `id` names a category or a widget
     * @param id Category or widget ID
     * @param acl New rules, undefined to clear them
     */
    protected onSetNodeAcl = (kind: 'category' | 'widget', id: string, acl: WmAcl | undefined): void => {
        if (kind === 'widget') {
            const settings = {
                ...(this.state.widgetSettings[id] || WidgetGeneric.getDefaultSettings()),
                acl,
            } as WidgetSettingsBase;
            this.setState(prev => ({ widgetSettings: { ...prev.widgetSettings, [id]: settings } }));
            this.saveWidgetSettings(id, settings);
            return;
        }
        this.changeCategorySettings(id, { acl });
        if (id === ROOT_CATEGORY) {
            // The root has no object of its own
            this.changeGuiConfig({ acl });
        } else {
            void this.storage.saveCategoryAcl(id, acl);
        }
    };

    private saveWidgetSettings(widgetId: string, settings: WidgetSettingsBase): void {
        void this.storage.saveWidgetSettings(widgetId, settings, WidgetGeneric.getDefaultSettings());
    }

    /** Take a widget out of the GUI: its settings, and its place in all categories */
    protected onDeleteWidgetById = async (widgetId: string | number): Promise<void> => {
        const id = String(widgetId);
        await this.storage.removeWidget(id);
        const widgetSettings = { ...this.state.widgetSettings };
        delete widgetSettings[id];
        this.setState({ widgetSettings });
        this.removeWidgetFromCategories(Object.keys(this.state.categorySettings), id);
    };

    /** Delete the widget whose settings are open */
    protected onDeleteWidget = async (): Promise<void> => {
        const { settingsWidgetId } = this.state;
        if (settingsWidgetId != null) {
            await this.onDeleteWidgetById(settingsWidgetId);
            this.setState({ settingsWidgetId: null });
        }
    };

    // --- Settings of a category ---

    protected onOpenCategorySettings = (categoryId: string, candidates: StatusCandidates): void => {
        // Room-value source selection is persisted in the category object's common.custom, which
        // only exists for regular categories. Root/Favorites are virtual (stored in GuiConfig) and
        // keep the defaults (sum / first), so don't offer the selectors there.
        const isVirtual = categoryId === ROOT_CATEGORY || categoryId === FAVORITES_CATEGORY;
        this.setState({
            categorySettingsCategoryId: categoryId,
            categorySettingsCandidates: isVirtual ? null : candidates,
        });
    };

    protected onCloseCategorySettings = (): void => {
        this.setState({ categorySettingsCategoryId: null });
    };

    protected onSaveCategorySettings = (settings: CategorySettings): void => {
        const id = this.state.categorySettingsCategoryId;
        if (id == null) {
            return;
        }
        const previousAcl = this.state.categorySettings[id]?.acl;
        this.setState({
            categorySettings: { ...this.state.categorySettings, [id]: settings },
            categorySettingsCategoryId: null,
        });
        if (id === ROOT_CATEGORY) {
            this.changeGuiConfig(settingsToRootConfig(this.state.guiConfig?.root, settings));
            if (settings.icon) {
                applyPwaIcon(settings.icon, this.props.admin);
            }
        } else if (id === FAVORITES_CATEGORY) {
            this.changeGuiConfig(undefined, settingsToFavoritesConfig(settings));
        } else {
            // name, color and icon are in the category itself, all others in custom
            const categories = this.state.categories.map(category =>
                String(category.id) === id
                    ? {
                          ...category,
                          name: settings.name || category.name,
                          color: settings.color || undefined,
                          icon: settings.icon || undefined,
                          custom: {
                              enabled: true,
                              ...category.custom,
                              backgroundColor: settings.backgroundColor || '',
                              image: settings.image || '',
                              imageScope: settings.imageScope || 'header',
                          },
                      }
                    : category,
            );
            this.setState({ categories });
            void this.storage.saveCategorySettings(id, settings, !isSameAcl(previousAcl, settings.acl));
        }
    };

    /** Change some settings of a category on the page, without storing them */
    protected changeCategorySettings(categoryId: string, change: Partial<CategorySettings>): void {
        this.setState(({ categorySettings }) => ({
            categorySettings: {
                ...categorySettings,
                [categoryId]: { ...(categorySettings[categoryId] || DEFAULT_CATEGORY_SETTINGS), ...change },
            },
        }));
    }

    // --- Order and groups of the tiles ---

    /**
     * Change what categories store about their tiles, on the page and where it is stored.
     *
     * One write per object: saved one after another, every part would start from the state before, and the last one
     * would take back the others.
     *
     * @param layouts The changed parts by category
     */
    private changeLayouts(layouts: Record<string, CategoryLayout>): void {
        for (const [id, layout] of Object.entries(layouts)) {
            this.changeCategorySettings(id, layout);
        }
        // The start page and the favorites are stored together in the configuration of the GUI
        const { [ROOT_CATEGORY]: root, [FAVORITES_CATEGORY]: favorites, ...rooms } = layouts;
        if (root || favorites) {
            this.changeGuiConfig(root, favorites);
        }
        if (Object.keys(rooms).length) {
            this.setState(({ categories }) => ({
                categories: categories.map(category =>
                    rooms[String(category.id)]
                        ? { ...category, custom: { ...category.custom, ...rooms[String(category.id)] } }
                        : category,
                ),
            }));
        }
        for (const [id, layout] of Object.entries(rooms)) {
            void this.storage.saveLayout(id, layout);
        }
    }

    protected onWidgetOrderChange = (categoryId: string, widgetOrder: string[]): void =>
        this.changeLayouts({ [categoryId]: { widgetOrder } });

    /** Whether a group is open is kept in this browser, not in the object */
    protected onWidgetGroupsChange = (categoryId: string, widgetGroups: WidgetGroup[]): void =>
        this.changeLayouts({ [categoryId]: { widgetGroups: stripCollapsed(widgetGroups) || widgetGroups } });

    protected onToggleGrouping = (
        categoryId: string,
        orderedItems: Array<{ type: 'category' | 'widget' | 'custom'; id: string; data: unknown }>,
    ): void => {
        const { widgetsGrouped, widgetOrder, widgetGroups } = this.state.categorySettings[categoryId] || {};
        // Settings that were saved before `widgetsGrouped` existed have only the groups
        if (widgetsGrouped ?? !!widgetGroups?.length) {
            this.changeLayouts({
                [categoryId]: {
                    widgetsGrouped: false,
                    widgetGroups: undefined,
                    // The last order of the user, otherwise that of the groups
                    widgetOrder: widgetOrder?.length ? widgetOrder : flattenGroups(widgetGroups || []),
                },
            });
        } else {
            // The order is kept, so the user gets it back without the groups
            this.changeLayouts({
                [categoryId]: { widgetsGrouped: true, widgetGroups: autoGroupItems(orderedItems) },
            });
        }
    };

    protected onWidgetGroupMove = (categoryId: string, widgetId: string, targetGroupId: string): void => {
        const existing = this.state.categorySettings[categoryId];
        if (!existing?.widgetGroups?.length) {
            return;
        }
        const updatedGroups = moveWidgetToGroup(existing.widgetGroups, widgetId, targetGroupId);
        this.onWidgetGroupsChange(categoryId, updatedGroups);
    };

    /** Remove a widget from the custom widgets, the order and the groups of the given categories */
    private removeWidgetFromCategories(categoryIds: string[], widgetId: string): void {
        const layouts: Record<string, CategoryLayout> = {};
        for (const categoryId of categoryIds) {
            const settings = this.state.categorySettings[categoryId];
            const layout = settings && removeWidgetFromLayout(settings, widgetId);
            if (layout) {
                layouts[categoryId] = layout;
            }
        }
        this.changeLayouts(layouts);
    }

    protected onMoveWidgetToCategory = (widgetId: string, targetCategoryId: string): void => {
        if (widgetId.startsWith('custom_')) {
            this.moveCustomWidgetToCategory(widgetId, targetCategoryId);
            return;
        }
        const widgets = this.state.widgets.map(w =>
            String(w.id) === widgetId ? { ...w, parent: targetCategoryId } : w,
        );
        this.setState({ widgets });
        void this.storage.saveWidgetParent(widgetId, targetCategoryId);
    };

    // --- Scenes ---

    /** The devices of a category and of all categories in it that a scene can set and the user may control */
    protected getSceneDevices(categoryId: string): SceneDevice[] {
        return getSceneDevices(
            categoryId,
            this.state,
            this.getAclResolver(),
            room => (room.id === ROOT_CATEGORY ? '' : this.getCategoryName(room)),
            widget => this.getWidgetName(widget),
        );
    }

    protected onOpenSceneDialog = (categoryId: string): void => {
        this.setState({ sceneCategoryId: categoryId });
    };

    /** Show the tile of the new scene in the category it was made of. The adapter "scenes" brings that tile. */
    protected onSceneSaved = (sceneStateId: string, name: string): void => {
        const { sceneCategoryId, adapterWidgets } = this.state;
        this.setState({ sceneCategoryId: null, showToast: I18n.t('wm_scene_saved', name) });
        if (
            sceneCategoryId &&
            !this.getCustomWidgets(sceneCategoryId).some(
                widget => (widget as { sceneStateId?: string }).sceneStateId === sceneStateId,
            )
        ) {
            const url = adapterWidgets.scenes?.url || 'customDevices.js';
            this.addCustomWidget(
                sceneCategoryId,
                createPluginTile('scenes', SCENE_WIDGET, url, { sceneStateId, name }),
            );
        }
    };

    // --- Tiles that do not belong to a device ---

    private getCustomWidgets(categoryId: string): CustomWidgetBase[] {
        return this.state.categorySettings[categoryId]?.customWidgets || [];
    }

    /** The favorites only show tiles of other categories: they have no place to store tiles of their own */
    private changeCustomWidgets(categoryId: string, customWidgets: CustomWidgetBase[]): void {
        if (categoryId === FAVORITES_CATEGORY) {
            this.changeCategorySettings(categoryId, { customWidgets });
        } else {
            this.changeLayouts({ [categoryId]: { customWidgets } });
        }
    }

    private addCustomWidget(categoryId: string, widget: CustomWidgetBase): void {
        this.changeCustomWidgets(categoryId, [...this.getCustomWidgets(categoryId), widget]);
    }

    /** The category that stores a tile; the favorites only show it */
    private findCustomWidget(widgetId: string): { categoryId: string; widget: CustomWidgetBase } | null {
        for (const categoryId of Object.keys(this.state.categorySettings)) {
            const widget =
                categoryId === FAVORITES_CATEGORY
                    ? undefined
                    : this.getCustomWidgets(categoryId).find(w => w.id === widgetId);
            if (widget) {
                return { categoryId, widget };
            }
        }
        return null;
    }

    private moveCustomWidgetToCategory(widgetId: string, targetCategoryId: string): void {
        const found = this.findCustomWidget(widgetId);
        if (found && found.categoryId !== targetCategoryId) {
            const remaining = this.getCustomWidgets(found.categoryId).filter(w => w.id !== widgetId);
            this.changeCustomWidgets(found.categoryId, remaining);
            this.addCustomWidget(targetCategoryId, found.widget);
        }
    }

    protected onOpenCustomWidgetDialog = (categoryId: string): void => {
        this.setState({ customWidgetDialogCategoryId: categoryId });
    };

    protected onCloseCustomWidgetDialog = (): void => {
        this.setState({ customWidgetDialogCategoryId: null });
    };

    protected onAddCustomWidget = (type: CustomWidgetType): void => {
        const categoryId = this.state.customWidgetDialogCategoryId;
        if (!categoryId) {
            return;
        }
        const widget = createTile(type);
        this.addCustomWidget(categoryId, widget);
        this.setState({ customWidgetDialogCategoryId: null });
        // A line break has no settings
        if (type === 'newline') {
            this.onCloseCustomWidgetSettings();
        } else {
            this.onOpenCustomWidgetSettings(categoryId, widget.id);
        }
    };

    protected onAddPluginWidget = (adapter: string, component: string, url: string): void => {
        const categoryId = this.state.customWidgetDialogCategoryId;
        if (!categoryId || categoryId === FAVORITES_CATEGORY) {
            return;
        }
        const widget = createPluginTile(adapter, component, url);
        this.addCustomWidget(categoryId, widget);
        this.setState({ customWidgetDialogCategoryId: null });

        // The settings dialog takes the form from the loaded widget, without it there are only size and color
        const openSettings = (): void => this.onOpenCustomWidgetSettings(categoryId, widget.id);
        if (isPluginLoaded(adapter, component)) {
            openSettings();
        } else {
            loadPluginComponent(url, adapter, component, this.props.admin)
                .catch(err => console.error(`Cannot load plugin ${adapter}/${component}: ${err}`))
                .finally(openSettings);
        }
    };

    /**
     * Add a tile with a web component, in the size nearest to the one its manifest asks for
     *
     * @param tag name of the custom element
     */
    protected onAddWebComponent = (tag: string): void => {
        const categoryId = this.state.customWidgetDialogCategoryId;
        const component = getLoadedWebComponent(tag);
        if (!categoryId || categoryId === FAVORITES_CATEGORY || !component) {
            return;
        }
        const widget = createWebComponentTile(component.adapter, tag, getTileSize(component.manifest));
        this.addCustomWidget(categoryId, widget);
        this.setState({ customWidgetDialogCategoryId: null });
        this.onOpenCustomWidgetSettings(categoryId, widget.id);
    };

    protected onCreateCategory = (name: string): void => {
        const parentId = this.state.customWidgetDialogCategoryId;
        if (parentId) {
            this.storage
                .createCategory(parentId, name)
                .then(() => {
                    this.setState({ customWidgetDialogCategoryId: null });
                    this.loadItemsList();
                })
                .catch(err => console.error('Failed to create category:', err));
        }
    };

    protected onRemoveCustomWidget = (categoryId: string, widgetId: string): void => {
        // a favorite has its place in the order of the favorites too
        this.removeWidgetFromCategories([categoryId, FAVORITES_CATEGORY], widgetId);
    };

    protected onToggleCustomWidgetFavorite = (widgetId: string): void => {
        const categoryId = this.findCustomWidget(widgetId)?.categoryId;
        if (categoryId) {
            this.changeCustomWidgets(
                categoryId,
                this.getCustomWidgets(categoryId).map(w => (w.id === widgetId ? { ...w, favorite: !w.favorite } : w)),
            );
        }
    };

    protected onOpenCustomWidgetSettings = (categoryId: string, widgetId: string): void => {
        this.setState({ customWidgetSettingsCategoryId: categoryId, customWidgetSettingsWidgetId: widgetId });
    };

    protected onCloseCustomWidgetSettings = (): void => {
        this.setState({ customWidgetSettingsCategoryId: null, customWidgetSettingsWidgetId: null });
    };

    protected onSaveCustomWidgetSettings = (widget: CustomWidgetBase): void => {
        const categoryId = this.state.customWidgetSettingsCategoryId;
        if (categoryId && this.state.categorySettings[categoryId]?.customWidgets) {
            this.changeCustomWidgets(
                categoryId,
                this.getCustomWidgets(categoryId).map(w => (w.id === widget.id ? widget : w)),
            );
            this.onCloseCustomWidgetSettings();
        }
    };

    protected onDeleteCustomWidgetFromSettings = (): void => {
        const { customWidgetSettingsCategoryId, customWidgetSettingsWidgetId } = this.state;
        if (customWidgetSettingsCategoryId && customWidgetSettingsWidgetId) {
            this.onRemoveCustomWidget(customWidgetSettingsCategoryId, customWidgetSettingsWidgetId);
        }
        this.setState({ customWidgetSettingsCategoryId: null, customWidgetSettingsWidgetId: null });
    };
}
