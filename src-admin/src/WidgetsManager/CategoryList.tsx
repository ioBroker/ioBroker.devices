import React from 'react';
import { GlobalStyles, LinearProgress } from '@mui/material';
import { type Theme, ThemeProvider } from '@mui/material/styles';
import { ERRORS, I18n, IconConnectionState, IconResult } from '@iobroker/gui-components';
import Category, { WM_CONTENT_CLASS } from './Category';
import type { WmThemeId, TileStyleId } from './CategorySettingsDialog';
import { AclContext } from './AclContext';
import type { AclResolver } from './acl';
import ViewAsSelect from './ViewAsSelect';
import CategoryListDialogs from './CategoryListDialogs';
import WidgetGeneric from './Widgets/Generic';
import { loadDeviceWebComponents } from './webComponents';
import { TilePage } from './tilePage';
import LoadingTiles from './LoadingTiles';
import ConnectionBanner from './ConnectionBanner';
import { changeRoom, ROOM_TRANSITION_STYLES } from './roomTransition';
import { notifyTileApp } from './tileRequest';
import PluginServices from './PluginServices';
import SceneDialog from './SceneDialog';
import SearchPage, { SEARCH_FIELD_ID } from './SearchPage';
import WallTablet, { type WallTabletAlarm } from './WallTablet';
import WallTabletDialog from './WallTabletDialog';
import { storeWallTablet, type WallTabletSettings } from './wallTabletSettings';
import { isSameSearch, type SearchRequest } from './search';
import { findWidgetCategory } from './serviceWidgets';
import type { WidgetSettingsBase, CategoryInfo, WidgetInfo } from '../../../packages/dm-widgets/src/index';
import { WmLoadError } from './protocol/WmProtocol';
import { FAVORITES_CATEGORY, ROOT_CATEGORY, VIRTUAL_CATEGORIES } from './categoryIds';
import { CategoryData, type CategoryListState } from './CategoryData';
import { addToHash, findCategoryByPath, getCategoryHash, parseHash } from './categoryHash';
import { SCENE_WIDGET } from './customTiles';
import { addFavorites, type PageContent } from './favorites';
import type { GuiConfig } from './guiConfig';
import { PageFrame, PageNotice } from './PageFrame';
import { applyPwaIcon } from './pwaIcon';
import { createWidgetTheme, WM_THEME_PRESETS } from './themePresets';
import { readAllWidgetSettings } from './widgetSettings';
import StartHint from './StartHint';
import DialogRooms from '../Dialogs/DialogRooms';

/** Devices whose alarm is shown on the screensaver of a wall tablet and takes it away */
const URGENT_TYPES = ['fireAlarm', 'floodAlarm', 'coAlarm'];

/** A lost connection is shown after this time, in ms */
const OFFLINE_DELAY = 2_000;

interface EditRights {
    /** The user may switch to the edit mode */
    mayConfigure: boolean;
    /** The page is in the edit mode */
    configMode: boolean;
    /** The tiles can be edited */
    editing: boolean;
}

/** The page of the widget GUI: which category is shown, its dialogs and what runs next to it */
export class CategoryList extends CategoryData {
    static fontLoaded = false;

    private lastAliveSubscribe = '';

    /** Prevents concurrent loadItemsList calls */
    private loadingInProgress = false;

    private widgetTheme: Theme | null = null;

    private widgetThemeType = '';

    private communicationStateId = '';

    // --- Hash routing ---

    /** The category of a path in the hash, see `categoryHash.ts` */
    private findCategory(
        path: string,
        categories: CategoryInfo[],
        widgetSettings?: Record<string, WidgetSettingsBase>,
    ): CategoryInfo | undefined {
        return findCategoryByPath(path, categories, this.getCategoryName, () =>
            this.getFavoritesCategory(widgetSettings),
        );
    }

    /**
     * Put what is shown into the hash
     *
     * @param category The shown category
     * @param dialogId The open dialog of a widget
     * @param search The search that is shown instead of the category
     * @param replace Without a new step in the history of the browser
     */
    private updateHash(
        category?: CategoryInfo,
        dialogId?: string | null,
        search: SearchRequest | null = this.state.search,
        replace?: boolean,
    ): void {
        // The hash of the tile page is the request of the app, and the last room of the GUI is none of its business
        if (this.props.tile) {
            return;
        }
        const categoryHash = getCategoryHash(category, this.state.categories, this.getCategoryName);
        const newHash = addToHash(categoryHash, dialogId, search);
        if (window.location.hash !== newHash) {
            if (replace) {
                try {
                    window.history.replaceState(window.history.state, '', newHash);
                } catch {
                    // Safari allows only 100 changes in 10 seconds. The page works without it
                }
            } else {
                window.location.hash = newHash;
            }
        }
        // Persist to localStorage so Android WebView can restore on reopening. Then it starts with the room
        try {
            localStorage.setItem('wm_lastHash', search ? categoryHash : newHash);
        } catch {
            // ignore
        }
    }

    // --- Search ---

    private onOpenSearch = (): void => {
        const search: SearchRequest = { text: '', group: '' };
        this.setState({ search });
        try {
            // Marked, so that closing the search can take this step back
            window.history.pushState({ wmSearch: true }, '');
        } catch {
            // ignore
        }
        this.updateHash(this.state.currentCategory, null, search, true);
    };

    private onChangeSearch = (search: SearchRequest): void => {
        this.setState({ search });
        this.updateHash(this.state.currentCategory, null, search, true);
    };

    private onCloseSearch = (): void => {
        this.setState({ search: null, openDialogId: null });
        if ((window.history.state as { wmSearch?: boolean } | null)?.wmSearch) {
            window.history.back();
        } else {
            this.updateHash(this.state.currentCategory, null, null, true);
        }
    };

    /** Go to a category from the search; "back" leads to the results again */
    private leaveSearch(category: CategoryInfo): void {
        changeRoom(String(category.id), true, () => {
            this.setState({ currentCategory: category, search: null, openDialogId: null });
            this.updateHash(category, null, null);
        });
    }

    /** `/` or Ctrl+K opens the search. Not in admin, where the page has more than the widgets */
    private onKeyDown = (event: KeyboardEvent): void => {
        const opens =
            event.key === '/'
                ? !event.ctrlKey && !event.metaKey && !event.altKey
                : event.key.toLowerCase() === 'k' &&
                  (event.ctrlKey || event.metaKey) &&
                  !event.shiftKey &&
                  !event.altKey;
        if (
            !opens ||
            event.defaultPrevented ||
            this.props.admin ||
            this.props.tile ||
            !this.state.currentCategory ||
            (event.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]') ||
            document.querySelector('[role="dialog"]')
        ) {
            return;
        }
        event.preventDefault();
        if (this.state.search) {
            document.getElementById(SEARCH_FIELD_ID)?.focus();
        } else {
            this.onOpenSearch();
        }
    };

    /** Open a widget dialog and persist it in the hash */
    onOpenWidgetDialog = (dialogId: string): void => {
        this.setState({ openDialogId: dialogId });
        if (this.state.currentCategory) {
            this.updateHash(this.state.currentCategory, dialogId);
        }
    };

    /** A background service wants the category of one of its widgets shown, e.g. of a phone that is ringing */
    private onShowServiceWidget = (widgetId: string): void => {
        this.setState(prev => ({ attention: prev.attention + 1 }));
        const categoryId = findWidgetCategory(this.state.categorySettings, widgetId, VIRTUAL_CATEGORIES);
        const category = categoryId ? this.state.categories.find(c => String(c.id) === categoryId) : undefined;
        if (category && (this.state.search || String(category.id) !== String(this.state.currentCategory?.id))) {
            this.setState({ currentCategory: category, search: null });
            this.updateHash(category, null, null);
        }
    };

    /** Close the widget dialog and remove it from the hash */
    onCloseWidgetDialog = (): void => {
        this.setState({ openDialogId: null });
        if (this.state.currentCategory) {
            this.updateHash(this.state.currentCategory);
        }
    };

    // --- Wall tablet ---

    /** The category that is shown when the page is opened without one, if it is set in the settings */
    private getDefaultCategory(
        categories: CategoryInfo[],
        widgetSettings?: Record<string, WidgetSettingsBase>,
    ): CategoryInfo | undefined {
        const id = this.guiConfigCache?.root?.defaultCategory;
        if (!id) {
            return undefined;
        }
        return id === FAVORITES_CATEGORY
            ? this.getFavoritesCategory(widgetSettings) || undefined
            : categories.find(c => String(c.id) === id);
    }

    /** Nobody touched the wall tablet for a while: the next one finds the start page, without open dialogs */
    private onWallTabletHome = (): void => {
        const { categories, currentCategory, search } = this.state;
        const home = this.getDefaultCategory(categories) || categories.find(c => c.id === ROOT_CATEGORY);
        if (!home) {
            return;
        }
        if (String(home.id) !== String(currentCategory?.id)) {
            this.showCategory(
                home,
                () => {
                    this.setState({ search: null, openDialogId: null });
                    this.updateHash(home, null, null, true);
                },
                !!search,
            );
            return;
        }
        if (search || document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) {
            this.setState(prev => ({ search: null, openDialogId: null, categoryRun: prev.categoryRun + 1 }));
            this.updateHash(home, null, null, true);
        } else {
            document.querySelector(`.${WM_CONTENT_CLASS}`)?.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    private onSaveWallTablet = (wallTablet: WallTabletSettings): void => {
        storeWallTablet(wallTablet);
        this.setState({ wallTablet, wallTabletDialogOpen: false });
    };

    private getUrgentAlarms(acl: AclResolver): WallTabletAlarm[] {
        const { widgets, widgetSettings } = this.state;
        return widgets
            .filter(widget => URGENT_TYPES.includes(widget.control?.type))
            .map(widget => {
                const settings = widgetSettings[String(widget.id)];
                const stateId = widget.control.states.find(state => state.name === 'ACTUAL')?.id;
                return stateId && acl.widgetLevel(settings?.acl, String(widget.parent)) !== 'hidden'
                    ? { stateId, name: settings?.name || this.getWidgetName(widget) }
                    : null;
            })
            .filter((alarm): alarm is WallTabletAlarm => !!alarm);
    }

    /** The browser already animated the step back itself, e.g. after a swipe in Safari */
    private browserAnimates = false;

    /** Comes before `hashchange` */
    private onPopState = (event: PopStateEvent): void => {
        this.browserAnimates = !!event.hasUAVisualTransition;
    };

    /**
     * Show another category. Between a room and the page with its tile the change is animated.
     *
     * @param category The category to show
     * @param andThen Further changes, made together with it
     * @param atOnce Without the animation
     */
    private showCategory(category: CategoryInfo, andThen?: () => void, atOnce?: boolean): void {
        const current = this.state.currentCategory;
        const update = (): void => {
            this.setState({ currentCategory: category });
            andThen?.();
        };
        const opening = !!current && String(category.parent) === String(current.id);
        const closing = !!current && String(current.parent) === String(category.id);
        if (!atOnce && (opening || closing)) {
            changeRoom(String((opening ? category : current).id), opening, update);
        } else {
            update();
        }
    }

    private onHashChange = (): void => {
        if (!this.state.categories.length || this.props.tile) {
            return;
        }
        const { path, dialogId, search } = parseHash(window.location.hash);
        const category = this.findCategory(path, this.state.categories);
        if (category && String(category.id) !== String(this.state.currentCategory?.id)) {
            this.showCategory(category, () => this.setState({ openDialogId: dialogId, search }), this.browserAnimates);
        } else if (dialogId !== this.state.openDialogId || !isSameSearch(search, this.state.search)) {
            this.setState({ openDialogId: dialogId, search });
        }
    };

    async componentDidMount(): Promise<void> {
        void this.loadAclSubject();
        this.rootSettingsStateId = `${this.state.selectedInstance}.${this.props.rootSettingsStateId || 'config'}`;
        const guiConfigState = await this.props.socket.getObject(this.rootSettingsStateId);
        if (guiConfigState) {
            const guiConfig = guiConfigState.native as GuiConfig;
            this.guiConfigCache = guiConfig;
            this.setState({ guiConfig });
            // Apply PWA icon on initial load
            if (guiConfig?.root?.icon) {
                applyPwaIcon(guiConfig.root.icon, this.props.admin);
            }
        }
        await this.props.socket.subscribeObject(this.rootSettingsStateId, this.onConfigChanged);

        if (this.props.communicationStateId) {
            if (this.props.communicationStateId === true) {
                this.communicationStateId = `${this.state.selectedInstance}.info.widgetManager`;
            } else {
                this.communicationStateId = `${this.state.selectedInstance}.${this.communicationStateId}`;
            }
            // ensure that state does exist
            const obj = await this.props.socket.getObject(this.communicationStateId);
            if (!obj) {
                window.alert(
                    `Updates from backend is not available, because state ${this.props.communicationStateId} does not exist`,
                );
            } else {
                await this.props.socket.subscribeState(this.communicationStateId, this.onBackendCommand);
            }
        }
        if (!CategoryList.fontLoaded) {
            CategoryList.fontLoaded = true;
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
            document.head.appendChild(link);
        }

        window.addEventListener('hashchange', this.onHashChange);
        window.addEventListener('popstate', this.onPopState);
        window.addEventListener('keydown', this.onKeyDown);
        this.stateContext.setWriteErrorHandler(this.onWriteError);
        this.props.socket.registerConnectionHandler(this.onConnectionChanged);

        // `loadItemsList` subscribes to the alive state, checks it and requests the data
        // from the backend only if the instance is really running
        this.loadItemsList();

        // Load system settings from system.config
        try {
            const sysConfig = await this.stateContext.getObject<ioBroker.SystemConfigObject>('system.config');
            if (sysConfig?.common) {
                const common = sysConfig.common;
                const update: Partial<CategoryListState> = {};
                if (common.latitude != null && common.longitude != null) {
                    this.stateContext.setCoordinates(common.latitude, common.longitude);
                }
                if (common.isFloatComma != null) {
                    this.stateContext.setFloatComma(!!common.isFloatComma);
                }
                if (common.dateFormat) {
                    this.stateContext.setDateFormat(common.dateFormat);
                }
                this.setState(update as CategoryListState);
            }
        } catch {
            // ignore
        }
    }

    async componentWillUnmount(): Promise<void> {
        window.removeEventListener('hashchange', this.onHashChange);
        window.removeEventListener('popstate', this.onPopState);
        window.removeEventListener('keydown', this.onKeyDown);
        this.stateContext.setWriteErrorHandler(null);
        this.props.socket.unregisterConnectionHandler(this.onConnectionChanged);
        if (this.offlineTimer) {
            clearTimeout(this.offlineTimer);
            this.offlineTimer = null;
        }
        if (this.state.selectedInstance) {
            this.props.socket.unsubscribeState(
                `system.adapter.${this.state.selectedInstance}.alive`,
                this.aliveHandler,
            );
        }

        if (this.communicationStateId) {
            this.props.socket.unsubscribeState(this.communicationStateId, this.onBackendCommand);
        }
        await this.props.socket.unsubscribeObject(this.rootSettingsStateId, this.onConfigChanged);
    }

    private offlineTimer: ReturnType<typeof setTimeout> | null = null;

    /** A short interruption is not worth a message: the values are read again as soon as it is over */
    private onConnectionChanged = (connected: boolean): void => {
        if (this.offlineTimer) {
            clearTimeout(this.offlineTimer);
            this.offlineTimer = null;
        }
        if (!connected) {
            this.offlineTimer = setTimeout(() => {
                this.offlineTimer = null;
                this.setState({ offline: true });
            }, OFFLINE_DELAY);
        } else if (this.state.offline) {
            this.setState({ offline: false });
        }
    };

    private onWriteError = (widgetName: string, error: unknown): void => {
        const reason = error instanceof Error ? error.message : String(error);
        let text: string;
        if (reason === ERRORS.NOT_CONNECTED) {
            text = I18n.t('wm_Not sent, no connection to ioBroker');
        } else if (reason === ERRORS.PERMISSION_ERROR) {
            text = I18n.t('wm_Not sent, no permission');
        } else {
            text = I18n.t('wm_Not sent: %s', reason);
        }
        this.setState({ showToast: widgetName ? `${widgetName}: ${text}` : text });
    };

    onBackendCommand = (id: string, state: ioBroker.State | null | undefined): void => {
        if (id === this.communicationStateId && state?.val) {
            try {
                const command = JSON.parse(state.val as string);
                if (command.command === 'all') {
                    this.loadItemsList();
                }
            } catch (error) {
                console.error(`Cannot parse command "${state.val}": ${error}`);
            }
        }
    };

    aliveHandler: ioBroker.StateChangeHandler = (id: string, state: ioBroker.State | null | undefined): void => {
        if (this.state.selectedInstance && id === `system.adapter.${this.state.selectedInstance}.alive`) {
            const alive = !!state?.val;
            if (alive !== this.state.alive) {
                this.setState({ alive }, () => {
                    if (alive) {
                        this.componentDidMount().catch(console.error);
                    }
                });
            }
        }
    };

    /**
     * Load devices
     */
    override loadItemsList(): void {
        if (this.loadingInProgress) {
            return;
        }
        this.loadingInProgress = true;
        this.setState({ loading: true }, async () => {
            console.log(`Loading items for ${this.state.selectedInstance}...`);

            if (this.state.selectedInstance !== this.lastAliveSubscribe) {
                if (this.lastAliveSubscribe) {
                    // unsubscribe from the old instance
                    this.props.socket.unsubscribeState(
                        `system.adapter.${this.lastAliveSubscribe}.alive`,
                        this.aliveHandler,
                    );
                }

                this.lastAliveSubscribe = this.state.selectedInstance;

                if (this.state.selectedInstance) {
                    this.stateContext.setInstanceId(this.state.selectedInstance);
                    await this.props.socket.subscribeState(
                        `system.adapter.${this.state.selectedInstance}.alive`,
                        this.aliveHandler,
                    );
                }
            }

            // Ask for the current alive state instead of trusting `this.state.alive`:
            // it can be outdated and a `sendTo` to a stopped instance is never answered,
            // so the GUI would stay in the loading state forever
            const alive = await this.isBackendAlive();

            try {
                this.setState({ loading: alive, alive });
                if (!alive) {
                    console.warn(`Instance "${this.state.selectedInstance}" is not running. Items were not requested`);
                    return;
                }

                await this.loadItems(result => {
                    // The settings of the widgets first: they tell whether there are favorites
                    const widgetSettings = readAllWidgetSettings(result.widgets, WidgetGeneric.getDefaultSettings());
                    const startPage = this.getStartPage(result.categories, widgetSettings);

                    this.setState({
                        categories: result.categories,
                        widgets: result.widgets,
                        loading: false,
                        loadError: null,
                        ...startPage,
                        widgetSettings,
                        adapterWidgets: result.adapterWidgets || {},
                    });
                    // the tiles wait for them themselves; the list is for the palette
                    void loadDeviceWebComponents(result.webComponents || []).then(webComponents =>
                        this.setState({ webComponents }),
                    );
                    // Update hash to reflect the resolved category (preserve the dialog and the search if present)
                    this.updateHash(startPage.currentCategory, startPage.openDialogId, startPage.search);
                    console.log(
                        `Loaded ${result.categories.length} categories and ${result.widgets.length} widgets...`,
                    );
                    this.applyCategorySettings(result.categories, result.widgets);
                });
            } catch (error) {
                console.error(error);
                this.setState({
                    loading: false,
                    loadError: error instanceof WmLoadError && error.reason === 'permission' ? 'permission' : 'failed',
                });
            } finally {
                this.loadingInProgress = false;
            }
        });
    }

    /**
     * What is shown after the list was loaded: what the hash says, otherwise the default category. In admin the page
     * without hash always begins with the start page.
     */
    private getStartPage(
        categories: CategoryInfo[],
        widgetSettings: Record<string, WidgetSettingsBase>,
    ): Pick<CategoryListState, 'currentCategory' | 'openDialogId' | 'search'> {
        const root = categories.find(c => c.id === ROOT_CATEGORY) || categories[0];
        if (this.props.tile) {
            const categoryId = this.props.tile.category;
            const currentCategory = categories.find(c => String(c.id) === categoryId) || root;
            return { currentCategory, openDialogId: null, search: null };
        }

        let hash = window.location.hash;
        if (hash.length < 2 && !this.props.admin) {
            // e.g. an Android WebView that was opened again
            try {
                hash = localStorage.getItem('wm_lastHash') || '';
            } catch {
                // ignore
            }
        }
        if (hash.length > 1) {
            const { path, dialogId, search } = parseHash(hash);
            const currentCategory = this.findCategory(path, categories, widgetSettings) || root;
            return { currentCategory, openDialogId: dialogId, search };
        }
        const currentCategory = this.props.admin ? undefined : this.getDefaultCategory(categories, widgetSettings);
        return { currentCategory: currentCategory || root, openDialogId: null, search: null };
    }

    private cachedWmThemeId: WmThemeId | undefined;

    private cachedTileStyle: TileStyleId | undefined;

    private getWidgetTheme(): Theme {
        const rootSettings = this.state.categorySettings[ROOT_CATEGORY];
        const wmThemeId: WmThemeId = rootSettings?.wmTheme || 'auto';
        const tileStyle: TileStyleId = rootSettings?.tileStyle || 'gradient';

        if (
            this.widgetTheme &&
            this.widgetThemeType === this.props.themeType &&
            this.cachedWmThemeId === wmThemeId &&
            this.cachedTileStyle === tileStyle
        ) {
            return this.widgetTheme;
        }
        this.widgetThemeType = this.props.themeType;
        this.cachedWmThemeId = wmThemeId;
        this.cachedTileStyle = tileStyle;

        const resolvedThemeId = wmThemeId === 'auto' ? this.props.themeType : wmThemeId;
        // Widgets that pick colours outside of a style callback (no theme there) read it from here
        this.stateContext.setWmPreset(resolvedThemeId, WM_THEME_PRESETS[resolvedThemeId]?.mode);
        this.widgetTheme = createWidgetTheme(resolvedThemeId, tileStyle, this.props.theme);
        return this.widgetTheme;
    }

    /** A message instead of the page, or null if there is something to show */
    private renderNotice(): React.JSX.Element | null {
        // The app around the tile page has its own words for it, and a widget once drawn stays
        if (this.props.tile && !this.state.categories.length && (this.state.alive === false || this.state.loadError)) {
            return (
                <TilePage
                    key="nothing"
                    columns={1}
                >
                    {null}
                </TilePage>
            );
        }
        if (this.state.alive === false && !this.props.tile) {
            return (
                <PageNotice
                    text={I18n.t('wm_Instance not active')}
                    icon={
                        <IconConnectionState
                            state="disconnected"
                            fontSize="large"
                            style={{ opacity: 0.5 }}
                        />
                    }
                />
            );
        }

        // Only without a list: a failed update must not take away the page that is already shown
        if (this.state.loadError && !this.state.categories.length) {
            return (
                <PageNotice
                    text={I18n.t(
                        this.state.loadError === 'permission'
                            ? 'wm_No permission to load devices'
                            : 'wm_Devices could not be loaded',
                    )}
                    // The mark draws itself and shakes once
                    icon={
                        <IconResult
                            type={this.state.loadError === 'permission' ? 'warning' : 'error'}
                            fontSize="large"
                        />
                    }
                />
            );
        }
        return null;
    }

    /** Before the first list is there, and if it is empty */
    private renderEmpty(): React.JSX.Element {
        // While the devices are still being loaded there is no current category yet.
        // `loading` is `null` before the first load and `true` while loading, becoming
        // `false` only once the load finished. Show placeholders instead of the
        // misleading "Nothing defined" message until loading is actually done.
        if (this.state.loading !== false) {
            return this.props.tile ? (
                <LinearProgress />
            ) : (
                <ThemeProvider theme={this.getWidgetTheme()}>
                    <LoadingTiles />
                </ThemeProvider>
            );
        }

        return <div>{I18n.t('wm_Nothing defined')}</div>;
    }

    /**
     * What the user may do. Only editors may configure — see `editors` on the root category. On top of that,
     * `hideConfigButton` takes configuring away from everybody outside the admin tab, editors
     * included; the admin tab keeps it, because that is the only way to switch it back.
     */
    private getEditRights(acl: AclResolver): EditRights {
        const hiddenInRuntime = !!this.state.categorySettings[ROOT_CATEGORY]?.hideConfigButton && !this.props.admin;
        const mayConfigure = acl.canEdit && !hiddenInRuntime;
        // Force runtime mode for everybody else: localStorage may carry configMode=true from an
        // earlier session, but without the toggle they could not switch back.
        const configMode = this.state.configMode && mayConfigure;
        return { mayConfigure, configMode, editing: !!this.props.showSettingsButton && configMode };
    }

    private onToggleConfigMode = (): void =>
        this.setState(prev => {
            const configMode = !prev.configMode;
            try {
                localStorage.setItem('wm_configMode', JSON.stringify(configMode));
            } catch {
                // ignore
            }
            return { configMode };
        });

    private onNavigate = (category: CategoryInfo): void => {
        if (this.props.tile) {
            notifyTileApp({ type: 'navigate', category: String(category.id) });
        } else if (this.state.search) {
            this.leaveSearch(category);
        } else {
            // The hash together with the category, or its change would start the
            // transition a second time
            this.showCategory(category, () => this.updateHash(category));
        }
    };

    /**
     * The tiles of a category
     *
     * @param category The category
     * @param content Everything there is, with the favorites
     * @param rights What the user may do
     * @param only Show only these tiles, for the search
     */
    private renderCategory(
        category: CategoryInfo,
        content: PageContent,
        rights: EditRights,
        only?: ReadonlySet<string>,
    ): React.JSX.Element {
        const { mayConfigure, configMode, editing } = rights;
        return (
            <Category
                key={`${category.id}_${this.state.categoryRun}`}
                category={category}
                only={only}
                onSearch={this.props.tile ? undefined : this.onOpenSearch}
                categories={content.categories}
                widgets={content.widgets}
                stateContext={this.stateContext}
                tile={this.props.tile}
                onNavigate={this.onNavigate}
                widgetSettings={this.state.widgetSettings}
                onOpenSettings={editing ? this.onOpenSettings : undefined}
                onSaveWidgetSettings={this.onSaveWidgetSettings}
                categorySettings={content.categorySettings}
                onOpenCategorySettings={editing ? this.onOpenCategorySettings : undefined}
                onAddCustomWidget={editing ? this.onOpenCustomWidgetDialog : undefined}
                onSaveScene={editing ? this.onOpenSceneDialog : undefined}
                onOpenWallTablet={
                    editing && !this.props.admin && !this.props.tile && String(category.id) === ROOT_CATEGORY
                        ? () => this.setState({ wallTabletDialogOpen: true })
                        : undefined
                }
                wallTablet={this.state.wallTablet.enabled}
                hint={only ? undefined : this.renderStartHint(category, rights)}
                onRemoveCustomWidget={editing ? this.onRemoveCustomWidget : undefined}
                onOpenCustomWidgetSettings={editing ? this.onOpenCustomWidgetSettings : undefined}
                onWidgetOrderChange={editing ? this.onWidgetOrderChange : undefined}
                onWidgetGroupsChange={this.onWidgetGroupsChange}
                onToggleGrouping={editing ? this.onToggleGrouping : undefined}
                onMoveWidgetToCategory={editing ? this.onMoveWidgetToCategory : undefined}
                configMode={configMode}
                viewAsSelect={
                    mayConfigure && this.state.categorySettings[ROOT_CATEGORY]?.multiUser ? (
                        <ViewAsSelect
                            value={this.state.viewAs}
                            onChange={viewAs => this.setState({ viewAs })}
                            stateContext={this.stateContext}
                        />
                    ) : undefined
                }
                onToggleConfigMode={this.props.showSettingsButton && mayConfigure ? this.onToggleConfigMode : undefined}
                onBackToDevices={this.props.onBackToDevices}
                onInstallSidePanel={() => this.setState({ sidePanelDialogOpen: true })}
                onDeleteWidgetById={editing ? this.onDeleteWidgetById : undefined}
                onToggleFavorite={editing ? this.onToggleFavorite : undefined}
                onToggleCustomWidgetFavorite={this.onToggleCustomWidgetFavorite}
                openDialogId={this.state.openDialogId}
                onOpenWidgetDialog={this.onOpenWidgetDialog}
                onCloseWidgetDialog={this.onCloseWidgetDialog}
            />
        );
    }

    private renderDialogs(
        categories: CategoryInfo[],
        currentCategory: CategoryInfo,
        settingsWidget: WidgetInfo | undefined,
    ): React.JSX.Element {
        // The dialogs of a found tile are about its own category
        const dialogCategory =
            (this.state.search &&
                settingsWidget &&
                categories.find(c => String(c.id) === String(settingsWidget.parent))) ||
            currentCategory;
        return (
            <>
                <CategoryListDialogs
                    settingsWidget={settingsWidget || null}
                    settingsWidgetName={settingsWidget ? this.getWidgetName(settingsWidget) : ''}
                    widgetSettings={this.state.widgetSettings}
                    chartAvailable={this.state.chartAvailable}
                    defaultHistory={this.state.defaultHistory || undefined}
                    settingsObjectName={this.state.settingsObjectName}
                    settingsObjectColor={this.state.settingsObjectColor}
                    onCloseSettings={this.onCloseSettings}
                    onSaveSettings={this.onSaveSettings}
                    onDeleteWidget={this.onDeleteWidget}
                    categorySettingsCategoryId={this.state.categorySettingsCategoryId}
                    categorySettingsCandidates={this.state.categorySettingsCandidates}
                    categories={this.state.categories}
                    widgets={this.state.widgets}
                    onSetNodeAcl={this.onSetNodeAcl}
                    currentCategory={dialogCategory}
                    categorySettings={this.state.categorySettings}
                    rootCategory={ROOT_CATEGORY}
                    onCloseCategorySettings={this.onCloseCategorySettings}
                    onSaveCategorySettings={this.onSaveCategorySettings}
                    customWidgetDialogCategoryId={this.state.customWidgetDialogCategoryId}
                    onCloseCustomWidgetDialog={this.onCloseCustomWidgetDialog}
                    onAddCustomWidget={this.onAddCustomWidget}
                    onCreateCategory={this.onCreateCategory}
                    adapterWidgets={this.state.adapterWidgets}
                    onAddPluginWidget={this.onAddPluginWidget}
                    webComponents={this.state.webComponents}
                    onAddWebComponent={this.onAddWebComponent}
                    customWidgetSettingsCategoryId={this.state.customWidgetSettingsCategoryId}
                    customWidgetSettingsWidgetId={this.state.customWidgetSettingsWidgetId}
                    onCloseCustomWidgetSettings={this.onCloseCustomWidgetSettings}
                    onSaveCustomWidgetSettings={this.onSaveCustomWidgetSettings}
                    onDeleteCustomWidgetFromSettings={this.onDeleteCustomWidgetFromSettings}
                    sidePanelDialogOpen={this.state.sidePanelDialogOpen}
                    onCloseSidePanel={() => this.setState({ sidePanelDialogOpen: false })}
                    theme={this.props.theme}
                    settingsWidgetId={this.state.settingsWidgetId}
                    onWidgetGroupMove={this.onWidgetGroupMove}
                    getCategoryName={this.getCategoryName}
                    stateContext={this.stateContext}
                />
                {this.state.sceneCategoryId ? (
                    <SceneDialog
                        roomName={
                            this.state.sceneCategoryId === ROOT_CATEGORY
                                ? ''
                                : this.getCategoryName(
                                      categories.find(c => String(c.id) === this.state.sceneCategoryId) ||
                                          currentCategory,
                                  )
                        }
                        devices={this.getSceneDevices(this.state.sceneCategoryId)}
                        available={
                            !!this.state.adapterWidgets.scenes?.components?.some(
                                component => component.name === SCENE_WIDGET,
                            )
                        }
                        stateContext={this.stateContext}
                        onClose={() => this.setState({ sceneCategoryId: null })}
                        onSaved={this.onSceneSaved}
                    />
                ) : null}
                {this.state.roomSearch ? (
                    <DialogRooms
                        socket={this.props.socket}
                        instance={this.state.selectedInstance}
                        result={this.state.roomSearch}
                        onClose={(saved, count) => {
                            this.setState({ roomSearch: null });
                            if (saved) {
                                this.setState({ showToast: I18n.t('rooms_saved', count) });
                                // What got a room on an empty page is meant to be seen
                                this.showNewDevices();
                            }
                        }}
                    />
                ) : null}
                {this.state.wallTabletDialogOpen ? (
                    <WallTabletDialog
                        settings={this.state.wallTablet}
                        onClose={() => this.setState({ wallTabletDialogOpen: false })}
                        onSave={this.onSaveWallTablet}
                    />
                ) : null}
            </>
        );
    }

    private showNewDevices(): void {
        if (this.state.guiConfig?.root?.newDevices !== 'show') {
            this.changeCategorySettings(ROOT_CATEGORY, { newDevices: 'show' });
            this.changeGuiConfig({ newDevices: 'show' });
        }
    }

    /** A start page without any tile tells how to get some */
    private renderStartHint(category: CategoryInfo, { mayConfigure }: EditRights): React.JSX.Element | null {
        const { categorySettings, search, selectedInstance, widgets } = this.state;
        if (
            !mayConfigure ||
            this.props.tile ||
            search ||
            widgets.length ||
            String(category.id) !== ROOT_CATEGORY ||
            Object.values(categorySettings).some(settings => settings?.customWidgets?.length)
        ) {
            return null;
        }
        return (
            <StartHint
                socket={this.props.socket}
                instance={selectedInstance}
                onShowAll={() => this.showNewDevices()}
                onRooms={roomSearch => this.setState({ roomSearch })}
            />
        );
    }

    /** What lives next to the category, not in it: it stays while another one is shown */
    private renderServices(acl: AclResolver, editing: boolean): React.JSX.Element {
        return (
            <>
                {this.state.wallTablet.enabled && !this.props.admin && !this.props.tile ? (
                    <WallTablet
                        settings={this.state.wallTablet}
                        paused={editing}
                        attention={this.state.attention}
                        alarms={this.getUrgentAlarms(acl)}
                        offline={this.state.offline}
                        stateContext={this.stateContext}
                        onHome={this.onWallTabletHome}
                    />
                ) : null}

                {/* not on the tile page: a room of ten tiles would start them ten times */}
                {this.props.tile ? null : (
                    <PluginServices
                        adapterWidgets={this.state.adapterWidgets}
                        categorySettings={this.state.categorySettings}
                        virtualCategories={VIRTUAL_CATEGORIES}
                        acl={acl}
                        stateContext={this.stateContext}
                        editMode={editing}
                        admin={this.props.admin}
                        onShowWidget={this.onShowServiceWidget}
                    />
                )}
            </>
        );
    }

    render(): React.JSX.Element {
        const notice = this.renderNotice();
        if (notice) {
            return notice;
        }
        const { categories, widgets, widgetSettings, categorySettings, search, settingsWidgetId, offline } = this.state;
        const currentCategory = this.state.currentCategory || categories.find(c => c.id === ROOT_CATEGORY);
        if (!currentCategory) {
            return this.renderEmpty();
        }

        const acl = this.getAclResolver();
        const rights = this.getEditRights(acl);
        const content = addFavorites({ categories, widgets, categorySettings }, widgetSettings, acl);
        const settingsWidget =
            settingsWidgetId != null ? widgets.find(widget => widget.id === settingsWidgetId) : undefined;
        const isTile = !!this.props.tile;

        return (
            <AclContext.Provider value={acl}>
                <ThemeProvider theme={this.getWidgetTheme()}>
                    <PageFrame
                        transparent={isTile}
                        faded={offline && !isTile}
                    >
                        <GlobalStyles styles={ROOM_TRANSITION_STYLES} />
                        {/* The app around the tile page has its own sign for it */}
                        {isTile ? null : <ConnectionBanner offline={offline} />}
                        {isTile ? null : this.renderSnackbar()}
                        {search ? (
                            <SearchPage
                                search={search}
                                onChange={this.onChangeSearch}
                                onClose={this.onCloseSearch}
                                onOpenRoom={category => this.leaveSearch(category)}
                                categories={categories}
                                widgets={widgets}
                                widgetSettings={widgetSettings}
                                categorySettings={categorySettings}
                                stateContext={this.stateContext}
                                getCategoryName={this.getCategoryName}
                                renderTiles={(category, only) => this.renderCategory(category, content, rights, only)}
                            />
                        ) : (
                            this.renderCategory(currentCategory, content, rights)
                        )}
                        {this.renderDialogs(content.categories, currentCategory, settingsWidget)}
                        {this.renderServices(acl, rights.editing)}
                    </PageFrame>
                </ThemeProvider>
            </AclContext.Provider>
        );
    }
}

export default CategoryList;
