import React, { Component } from 'react';

import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';

import { detectBrowser } from './SidePanelInstallDialog';

import type StateContext from './StateContext';
import type { CategorySettings, StatusCandidates } from './CategorySettingsDialog';
import {
    computeStatus,
    DEFAULT_CATEGORY_STATUS,
    getStatusCandidates,
    getStatusSources,
    getStatusSubscriptions,
    type CategoryStatus,
    type StatusSubscription,
} from './categoryStatus';
import { getWidgetComponent } from './widgetComponents';
import { HeaderStatus, StatusChips } from './CategoryStatusView';
import { CategoryTile, RoomCard } from './CategoryTile';
import { getGridColumn, GridCell, SortableGrid, type OrderedItem } from './CategoryGrid';
import { CategoryHeader, ModeButtons } from './CategoryHeader';
import { GroupedContent } from './GroupedContent';
import { CustomWidgetTile } from './CustomWidgetTile';
import { UnsupportedWidgetTile } from './UnsupportedWidgetTile';
import { normalizeColor } from './Utils';
import { AclContext } from './AclContext';
import { customTileLevel, tileLevel, type AclLevel, type WmAcl } from './acl';
import { TilePage } from './tilePage';
import { setAllGroupsCollapsed, type WidgetGroup } from './groupUtils';
import type {
    WidgetSettingsBase,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
} from '../../../packages/dm-widgets/src/index';
import { AuraPointerLight, isAuraTheme } from './auraTheme';
import { isIoBrokerPreset } from './iobrokerTheme';
import { FAVORITES_CATEGORY, ROOT_CATEGORY } from './categoryIds';

/** The tiles of a page, without its header */
export const WM_CONTENT_CLASS = 'wm-content';

interface CategoryProps {
    category: CategoryInfo;
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    stateContext: StateContext;
    onNavigate: (category: CategoryInfo) => void;
    widgetSettings: Record<string, WidgetSettingsBase>;
    onOpenSettings?: (widgetId: string | number) => void;
    /** Persist settings a widget changes from its own UI */
    onSaveWidgetSettings?: (widgetId: string, patch: Partial<WidgetSettingsBase>) => void;
    categorySettings: Record<string, CategorySettings>;
    onOpenCategorySettings?: (categoryId: string, candidates: StatusCandidates) => void;
    onAddCustomWidget?: (categoryId: string) => void;
    onRemoveCustomWidget?: (categoryId: string, widgetId: string) => void;
    onOpenCustomWidgetSettings?: (categoryId: string, widgetId: string) => void;
    onWidgetOrderChange?: (categoryId: string, widgetOrder: string[]) => void;
    onWidgetGroupsChange?: (categoryId: string, groups: WidgetGroup[]) => void;
    onToggleGrouping?: (
        categoryId: string,
        orderedItems: Array<{ type: 'category' | 'widget' | 'custom'; id: string; data: unknown }>,
    ) => void;
    /** Whether config/editing mode is active */
    configMode?: boolean;
    /** Toggle between config and play mode. If undefined, no toggle button is shown. */
    onToggleConfigMode?: () => void;
    /** "View as …" selector, rendered in the header while in config mode */
    viewAsSelect?: React.ReactNode;
    /** Open the "Install as Side Panel" dialog */
    onInstallSidePanel?: () => void;
    /** Move a widget to a different category (drag & drop between groups) */
    onMoveWidgetToCategory?: (widgetId: string, targetCategoryId: string) => void;
    /** Delete a widget by ID (for unsupported widget types) */
    onDeleteWidgetById?: (widgetId: string | number) => void;
    /** Toggle favorite star on a widget */
    onToggleFavorite?: (widgetId: string) => void;
    /** Toggle favorite on a custom widget */
    onToggleCustomWidgetFavorite?: (widgetId: string) => void;
    /** Callback to go back to the device list (admin split-screen narrow mode) */
    onBackToDevices?: () => void;
    /** Widget dialog ID to auto-open (from hash) */
    openDialogId?: string | null;
    /** Callback to persist an opened widget dialog in the hash */
    onOpenWidgetDialog?: (dialogId: string) => void;
    /** Callback to clear the widget dialog from the hash */
    onCloseWidgetDialog?: () => void;
    /** Show nothing but this custom widget, on a page of so many grid columns; see `tilePage.tsx` */
    tile?: { widget: string; columns: number };
    /** Show only these tiles, without the header: the hits of the search in this category, see `SearchPage.tsx` */
    only?: ReadonlySet<string>;
    /** Open the search over all rooms */
    onSearch?: () => void;
    /** Save the current state of the devices in this category as a scene */
    onSaveScene?: (categoryId: string) => void;
    /** Open the settings of this device as a tablet on the wall */
    onOpenWallTablet?: () => void;
    /** This device is a tablet on the wall */
    wallTablet?: boolean;
    /** Below the tiles, or in the middle of the page if there are none */
    hint?: React.ReactNode;
}

interface CategoryState {
    names: { [categoryId: string]: string };
    icons: { [categoryId: string]: string };
    colors: { [categoryId: string]: string };
    categoryStatus: CategoryStatus;
    /** Status summaries for each subcategory (keyed by category ID) */
    subCategoryStatuses: Record<string, CategoryStatus>;
    /** Widget grid min-size scale (percent, from localStorage) */
    widgetScale: number;
    /** IDs of widgets that are currently marked as hidden */
    hidden: { [id: string]: boolean };
    /**
     * Bumped when expand-all / collapse-all is clicked to signal GroupedContent to re-read
     *  collapsed state from localStorage.
     */
    collapseVersion: number;
}

/** Width a category tile wants for itself; see `Category.categoryGridColumns`. */
const CATEGORY_MIN_PX = 560;

/** Width of a room card in the ioBroker themes: two fit on a 390px phone */
const IOB_ROOM_MIN_PX = 160;

/** Gap between tiles: `gap: 1.5` of the grids, in px */
const GRID_GAP_PX = 12;

/** Below this width of the grid (a phone) widgets stand two to a row; see `Category.gridColumns` */
const PHONE_GRID_MAX_PX = 600;

/** The color or the icon that a state stands for: mapped if there is a mapping, else the value itself */
function getMappedValue(source: { mapping?: Record<string | number, string> }, state: ioBroker.State): string {
    return source.mapping?.[state.val as string] || (state.val as string | null | undefined) || '';
}

export default class Category extends Component<CategoryProps, CategoryState> {
    static contextType = AclContext;
    declare context: React.ContextType<typeof AclContext>;

    private internalValues: {
        names: { [categoryId: string]: string };
        icons: { [categoryId: string]: string };
        colors: { [categoryId: string]: string };
    } = {
        names: {},
        icons: {},
        colors: {},
    };

    /** Subscriptions for room status sensors */
    private statusSubs: StatusSubscription[] = [];
    /** Raw values keyed by stateId for recalculation */
    private statusValues: Record<string, ioBroker.StateValue> = {};

    private scrollRef = React.createRef<HTMLDivElement>();
    private parallaxRef = React.createRef<HTMLDivElement>();
    private scrollSaveTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(props: CategoryProps) {
        super(props);
        this.state = {
            names: {},
            icons: {},
            colors: {},
            categoryStatus: { ...DEFAULT_CATEGORY_STATUS },
            subCategoryStatuses: {},
            widgetScale: Number(localStorage.getItem('wm_widgetScale')) || 100,
            hidden: {},
            collapseVersion: 0,
        };
    }

    private get widgets(): WidgetInfo[] {
        const categoryId = this.props.category.id;
        return this.props.widgets.filter(
            w =>
                w.parent === categoryId ||
                // A widget may be shown in further categories — used to lift a single device into
                // an otherwise restricted view without moving it out of its own room.
                (w.parent !== categoryId &&
                    this.props.widgetSettings[String(w.id)]?.extraParents?.includes(String(categoryId))),
        );
    }

    private get subCategories(): CategoryInfo[] {
        return this.props.categories.filter(c => c.parent === this.props.category.id);
    }

    readCategorySettings(
        category: CategoryInfo,
        state: {
            names: { [categoryId: string]: string };
            icons: { [categoryId: string]: string | null };
            colors: { [categoryId: string]: string };
        },
    ): void {
        if (category.name && typeof category.name === 'object') {
            if ((category.name as { objectId: string; property: string }).objectId) {
                this.props.stateContext.getObjectProperty(
                    (category.name as { objectId: string; property: string }).objectId,
                    (category.name as { objectId: string; property: string }).property,
                    this.onNameChange,
                );
            } else {
                state.names[category.id] = this.getText(category.name as ioBroker.Translated);
            }
        } else if (typeof typeof category.name === 'string') {
            state.names[category.id] = category.name;
        }
        state.names[category.id] ||=
            category.id === ROOT_CATEGORY ? 'ioBroker' : category.id.toString().split('.').pop() || '';

        if (category.icon && typeof category.icon === 'object') {
            if (category.icon.stateId) {
                this.props.stateContext.getState(category.icon.stateId, this.onIconChange);
            }
        } else {
            state.icons[category.id] = this.props.stateContext.getImagePath(category.icon);
        }

        if (category.color && typeof category.color === 'object') {
            if (category.color.stateId) {
                this.props.stateContext.getState(category.color.stateId, this.onColorChange);
            }
        } else if (typeof category.color === 'string') {
            state.colors[category.id] = category.color;
        }
    }

    componentDidMount(): void {
        // Listen for widget scale changes from settings dialog
        window.addEventListener('wm_widgetScaleChanged', this.onWidgetScaleChanged);

        // The name, the state and the scroll position belong to the page of the category
        if (this.props.only) {
            return;
        }
        this.internalValues = {
            names: {},
            icons: {},
            colors: {},
        };
        this.readCategorySettings(this.props.category, this.internalValues);
        this.subCategories.forEach(c => this.readCategorySettings(c, this.internalValues));
        this.setState({ ...this.internalValues });

        // Subscribe to room-status sensors
        this.subscribeCategoryStatus();

        // Restore scroll position: at once for the picture the browser takes of the new page for the
        // room transition, and in the next frame, when the DOM is complete
        this.restoreScrollPosition();
        requestAnimationFrame(() => this.restoreScrollPosition());
    }

    componentWillUnmount(): void {
        // Save scroll position before leaving
        this.saveScrollPosition();
        if (this.scrollSaveTimer) {
            clearTimeout(this.scrollSaveTimer);
        }
        for (const sub of this.statusSubs) {
            this.props.stateContext.removeState(sub.stateId, this.onStatusChange);
        }
        window.removeEventListener('wm_widgetScaleChanged', this.onWidgetScaleChanged);
    }

    private onWidgetScaleChanged = (): void => {
        const scale = Number(localStorage.getItem('wm_widgetScale')) || 100;
        if (scale !== this.state.widgetScale) {
            this.setState({ widgetScale: scale });
        }
    };

    // eslint-disable-next-line react/no-unused-class-component-methods
    get gridColumns(): string {
        const minPx = Math.round(135 * (this.state.widgetScale / 100));
        // On a phone (grid narrower than PHONE_GRID_MAX_PX) exactly two columns: with the 135px
        // unit a phone of 430-600px got three, so a 2×1 widget filled only two thirds of the
        // width, squeezed its content and left an empty strip beside it, while the room cards
        // below stood two to a row. The last term is huge below the threshold and negative above
        // it, so the column is half the row on a phone and the usual unit everywhere else.
        const half = `calc(50% - ${GRID_GAP_PX / 2}px)`;
        const phone = `calc((${PHONE_GRID_MAX_PX}px - 100%) * 1000)`;
        return `repeat(auto-fill, minmax(max(${minPx}px, min(${half}, ${phone})), 1fr))`;
    }

    /**
     * Columns for a row of category tiles. A category carries an icon, a name and a handful of
     * readings — on a wide screen a full-width tile is mostly empty, and three of them fit side by
     * side. The widget grid's 135px column is far too narrow a unit to express that, so a run of
     * categories gets a grid of its own: one tile below ~{@link CATEGORY_MIN_PX}, then two, three,
     * four as the screen grows. The widget scale moves the threshold with everything else.
     */
    /** True while the widget GUI shows one of the ioBroker themes */
    private get iobLook(): boolean {
        return isIoBrokerPreset(this.props.stateContext.wmPreset);
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    get categoryGridColumns(): string {
        // The ioBroker themes show rooms as cards, two side by side on a phone
        const minPx = Math.round((this.iobLook ? IOB_ROOM_MIN_PX : CATEGORY_MIN_PX) * (this.state.widgetScale / 100));
        return `repeat(auto-fill, minmax(min(100%, ${minPx}px), 1fr))`;
    }

    private get scrollStorageKey(): string {
        return `wm_scroll_${String(this.props.category.id)}`;
    }

    private static getOrientation(): 'portrait' | 'landscape' {
        return window.innerHeight >= window.innerWidth ? 'portrait' : 'landscape';
    }

    private saveScrollPosition(): void {
        const el = this.scrollRef.current;
        if (!el) {
            return;
        }
        try {
            localStorage.setItem(
                this.scrollStorageKey,
                JSON.stringify({
                    top: el.scrollTop,
                    orientation: Category.getOrientation(),
                }),
            );
        } catch {
            // ignore
        }
    }

    private restoreScrollPosition(): void {
        const el = this.scrollRef.current;
        if (!el) {
            return;
        }
        try {
            const raw = localStorage.getItem(this.scrollStorageKey);
            if (raw) {
                const { top, orientation } = JSON.parse(raw);
                if (orientation === Category.getOrientation() && typeof top === 'number') {
                    el.scrollTop = top;
                }
            }
        } catch {
            // ignore
        }
    }

    /** Light and tilt of the Aura tile under the mouse */
    private auraLight = new AuraPointerLight();

    private onAuraPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
        this.auraLight.move(e.nativeEvent, e.currentTarget);
    };

    private onAuraPointerLeave = (): void => {
        this.auraLight.reset();
    };

    private onScroll = (): void => {
        // The tile under the mouse moved away from where it was measured
        this.auraLight.reset();
        if (this.scrollSaveTimer) {
            clearTimeout(this.scrollSaveTimer);
        }
        this.scrollSaveTimer = setTimeout(() => {
            this.scrollSaveTimer = null;
            this.saveScrollPosition();
        }, 300);

        // Parallax: shift background slower than content
        if (this.parallaxRef.current && this.scrollRef.current) {
            const scrollTop = this.scrollRef.current.scrollTop;
            this.parallaxRef.current.style.transform = `translateY(${scrollTop * -0.25}px) scale(1.15)`;
        }
    };

    private getWidgetName(w: WidgetInfo): string {
        if (typeof w.name === 'string') {
            return w.name || '';
        }
        if (w.name && typeof w.name === 'object' && (w.name as ioBroker.Translated).en) {
            return this.getText(w.name as ioBroker.Translated);
        }
        return '';
    }

    private subscribeCategoryStatus(): void {
        const getName = (w: WidgetInfo): string => this.getWidgetName(w);
        const { widgets, category } = this.props;
        this.statusValues = {};
        this.statusSubs = [
            // The current category's own widgets (no categoryId tag)
            ...getStatusSubscriptions(
                widgets.filter(w => w.parent === category.id),
                getName,
            ),
            // The widgets of each subcategory (tagged with its ID)
            ...this.subCategories.flatMap(subCat =>
                getStatusSubscriptions(
                    widgets.filter(w => w.parent === subCat.id),
                    getName,
                    String(subCat.id),
                ),
            ),
        ];
        this.statusSubs.forEach(sub => this.props.stateContext.getState(sub.stateId, this.onStatusChange));
    }

    private onStatusChange = (id: string, state: ioBroker.State): void => {
        // state can be null at runtime when ioBroker deletes a state
        this.statusValues[id] = (state as ioBroker.State | null)?.val ?? null;
        this.recalcCategoryStatus();
    };

    /**
     * The detected room-value candidates (power/temperature/humidity) for a category.
     * `categoryId === this.props.category.id` -> the current category's own subs (no categoryId).
     */
    getStatusCandidates(categoryId: string): StatusCandidates {
        const ownId = String(this.props.category.id);
        return getStatusCandidates(
            this.statusSubs.filter(s => (categoryId === ownId ? !s.categoryId : s.categoryId === categoryId)),
        );
    }

    private recalcCategoryStatus(): void {
        const compute = (subs: StatusSubscription[], categoryId: string): CategoryStatus =>
            computeStatus(subs, this.statusValues, getStatusSources(this.props.categorySettings[categoryId]));

        // Status for the current category (subs without categoryId)
        const categoryStatus = compute(
            this.statusSubs.filter(s => !s.categoryId),
            String(this.props.category.id),
        );

        // Status for each subcategory
        const subCategoryStatuses: Record<string, CategoryStatus> = {};
        const catIds = new Set(this.statusSubs.map(s => s.categoryId).filter(Boolean) as string[]);
        for (const catId of catIds) {
            subCategoryStatuses[catId] = compute(
                this.statusSubs.filter(s => s.categoryId === catId),
                catId,
            );
        }

        this.setState({ categoryStatus, subCategoryStatuses });
    }

    onNameChange = (
        id: string,
        property: string,
        value: string | boolean | number | ioBroker.StringOrTranslated,
    ): void => {
        const text = this.getText(typeof value === 'boolean' || typeof value === 'number' ? String(value) : value);
        const { names } = this.internalValues;
        let changed = false;
        for (const category of [this.props.category, ...this.subCategories]) {
            const source = category.name as { objectId?: string; property?: string } | string | undefined;
            if (
                source &&
                typeof source === 'object' &&
                source.objectId === id &&
                source.property === property &&
                text !== names[category.id]
            ) {
                names[category.id] = text;
                changed = true;
            }
        }

        if (changed) {
            this.setState({ names });
        }
    };

    /** A color or an icon of the page or of its places that comes from a state has changed */
    private updateFromState(kind: 'color' | 'icon', id: string, state: ioBroker.State): boolean {
        const values = this.internalValues[kind === 'color' ? 'colors' : 'icons'];
        let changed = false;
        for (const category of [this.props.category, ...this.subCategories]) {
            const source = category[kind];
            if (source && typeof source === 'object' && source.stateId === id) {
                const value = getMappedValue(source, state);
                if (value !== values[category.id]) {
                    values[category.id] = value;
                    changed = true;
                }
            }
        }
        return changed;
    }

    onColorChange = (id: string, state: ioBroker.State): void => {
        if (this.updateFromState('color', id, state)) {
            this.setState({ colors: this.internalValues.colors });
        }
    };

    onIconChange = (id: string, state: ioBroker.State): void => {
        if (this.updateFromState('icon', id, state)) {
            this.setState({ icons: this.internalValues.icons });
        }
    };

    // --- Ordered items for grid ---

    getOrderedItems(): OrderedItem[] {
        const categoryId = String(this.props.category.id);
        const catSettings = this.props.categorySettings[categoryId];
        const customWidgets = catSettings?.customWidgets || [];
        const order = catSettings?.widgetOrder;
        const acl = this.context;

        const items: OrderedItem[] = [
            // Single choke point for what gets rendered — the permissions are applied here and
            // only here. `subscribeCategoryStatus()` deliberately keeps using the unfiltered lists,
            // otherwise the room values would silently drop the hidden devices' contributions.
            ...this.subCategories
                .filter(c => acl.categoryLevel(String(c.id)) !== 'hidden')
                .map(c => ({ type: 'category' as const, id: String(c.id), data: c })),
            ...this.widgets
                .filter(w => acl.widgetLevel(this.props.widgetSettings[String(w.id)]?.acl, categoryId) !== 'hidden')
                .map(w => ({ type: 'widget' as const, id: String(w.id), data: w })),
            ...customWidgets
                .filter(cw => customTileLevel(acl, cw, categoryId) !== 'hidden')
                .map(cw => ({ type: 'custom' as const, id: cw.id, data: cw })),
        ];

        const { only } = this.props;
        const shown = only ? items.filter(i => i.type !== 'category' && only.has(i.id)) : items;
        if (!order?.length) {
            return shown;
        }

        const orderMap = new Map(order.map((id, idx) => [id, idx]));
        const ordered = shown.filter(i => orderMap.has(i.id)).sort((a, b) => orderMap.get(a.id)! - orderMap.get(b.id)!);
        const unordered = shown.filter(i => !orderMap.has(i.id));
        return [...ordered, ...unordered];
    }

    getText(text: ioBroker.StringOrTranslated): string {
        if (typeof text === 'object') {
            return text[this.props.stateContext.language] || text.en;
        }

        return text;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderWidget(widget: WidgetInfo): React.JSX.Element {
        const Widget = getWidgetComponent(widget.control?.type, widget.control?.states);
        const settings = this.props.widgetSettings[String(widget.id)];
        if (!Widget) {
            return (
                <UnsupportedWidgetTile
                    key={widget.id}
                    widget={widget}
                    size={settings?.size || '1x1'}
                    onDelete={this.props.onDeleteWidgetById}
                />
            );
        }

        return (
            <Widget
                key={widget.id}
                stateContext={this.props.stateContext}
                widget={widget}
                settings={settings}
                aclLevel={this.getTileLevel(widget, settings?.acl)}
                onOpenSettings={this.props.onOpenSettings}
                onSaveSettings={this.props.onSaveWidgetSettings}
                openDialogId={this.props.openDialogId}
                onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                onCloseWidgetDialog={this.props.onCloseWidgetDialog}
                onHide={this.hideCb}
            />
        );
    }

    /** What the user may do with the tile of a device here */
    private getTileLevel(widget: WidgetInfo, rules: WmAcl | undefined): AclLevel {
        // The favourites are copies with the virtual category as parent: look for the room of the device
        const own =
            widget.parent === FAVORITES_CATEGORY
                ? this.props.widgets.find(w => w.id === widget.id && w.parent !== FAVORITES_CATEGORY)
                : widget;
        return tileLevel(this.context, rules, own?.parent, String(this.props.category.id));
    }

    /** Find the actual category that owns a custom widget (skip virtual __favorites__) */
    private findCustomWidgetCategory(widgetId: string): string {
        for (const [catId, cs] of Object.entries(this.props.categorySettings)) {
            if (catId === FAVORITES_CATEGORY) {
                continue;
            }
            if (cs.customWidgets?.some(w => w.id === widgetId)) {
                return catId;
            }
        }
        return String(this.props.category.id);
    }

    hideCb = (id: string, hide: boolean): void => {
        if (!!this.state.hidden[id] !== hide) {
            this.setState({ hidden: { ...this.state.hidden, [id]: hide } });
        }
    };

    renderCustomWidget(def: CustomWidgetBase): React.JSX.Element {
        const ownerCategoryId = this.findCustomWidgetCategory(def.id);
        const { onOpenCustomWidgetSettings, onRemoveCustomWidget } = this.props;
        return (
            <CustomWidgetTile
                key={def.id}
                def={def}
                // For the tiles that can write. The others, like a clock, do not get it: a lock on them would only puzzle
                aclLevel={customTileLevel(this.context, def, ownerCategoryId)}
                hidden={!!this.state.hidden[def.id] && !this.props.configMode}
                stateContext={this.props.stateContext}
                categoryId={String(this.props.category.id)}
                categories={this.props.categories}
                widgets={this.props.widgets}
                widgetSettings={this.props.widgetSettings}
                onNavigate={this.props.onNavigate}
                onHide={this.hideCb}
                onOpenSettings={
                    onOpenCustomWidgetSettings ? () => onOpenCustomWidgetSettings(ownerCategoryId, def.id) : undefined
                }
                onRemove={onRemoveCustomWidget ? () => onRemoveCustomWidget(ownerCategoryId, def.id) : undefined}
                openDialogId={this.props.openDialogId}
                onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                onCloseWidgetDialog={this.props.onCloseWidgetDialog}
            />
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderCategoryTile(category: CategoryInfo, isDropTarget?: boolean, isForbidden?: boolean): React.JSX.Element {
        const id = String(category.id);
        const settings = this.props.categorySettings[id];
        // The ioBroker themes show a room as a card
        const Tile = this.iobLook ? RoomCard : CategoryTile;
        return (
            <Tile
                key={category.id}
                category={category}
                name={this.state.names[category.id]}
                icon={this.state.icons[category.id]}
                color={this.state.colors[category.id] || settings?.color}
                image={settings?.image}
                // Look-and-feel setting that lives on the root category next to the theme, so every tile
                // renders its image the same way. Unset means 'fade'.
                imageStyle={this.props.categorySettings[ROOT_CATEGORY]?.imageStyle || 'fade'}
                widgets={this.props.widgets.filter(w => w.parent === category.id)}
                status={this.state.subCategoryStatuses[id]}
                values={this.statusValues}
                widgetSettings={this.props.widgetSettings}
                stateContext={this.props.stateContext}
                scale={this.state.widgetScale / 100}
                isDropTarget={isDropTarget}
                isForbidden={isForbidden}
                onNavigate={this.props.onNavigate}
            />
        );
    }

    renderCategoryStatus(): React.JSX.Element | null {
        const { widgetSettings, stateContext } = this.props;
        return this.iobLook ? (
            <StatusChips
                status={this.state.categoryStatus}
                subStatuses={Object.values(this.state.subCategoryStatuses)}
                widgetSettings={widgetSettings}
                isFloatComma={stateContext.isFloatComma}
            />
        ) : (
            <HeaderStatus
                status={this.state.categoryStatus}
                widgetSettings={widgetSettings}
                isFloatComma={stateContext.isFloatComma}
            />
        );
    }

    /** The page of a single custom widget, for an app that draws everything else itself */
    private renderTilePage(tile: { widget: string; columns: number }): React.JSX.Element {
        const categoryId = String(this.props.category.id);
        const def = this.props.categorySettings[categoryId]?.customWidgets?.find(w => w.id === tile.widget);
        const allowed = def && customTileLevel(this.context, def, categoryId) !== 'hidden';
        return (
            <TilePage columns={tile.columns}>
                {allowed ? (
                    <GridCell
                        gridSpan={getGridColumn({ type: 'custom', id: def.id, data: def }, this.props.widgetSettings)}
                    >
                        {this.renderCustomWidget(def)}
                    </GridCell>
                ) : null}
            </TilePage>
        );
    }

    /** Open or close all groups of the page */
    private onCollapseAll(groups: WidgetGroup[], collapsed: boolean): void {
        setAllGroupsCollapsed(
            String(this.props.category.id),
            groups.map(g => g.id),
            collapsed,
        );
        this.setState({ collapseVersion: this.state.collapseVersion + 1 });
    }

    render(): React.JSX.Element {
        if (this.props.tile) {
            return this.renderTilePage(this.props.tile);
        }
        if (this.props.only) {
            return (
                <Box
                    onPointerMove={this.onAuraPointerMove}
                    onPointerLeave={this.onAuraPointerLeave}
                >
                    <SortableGrid
                        category={this}
                        canDrag={false}
                        categoryId={String(this.props.category.id)}
                        widgetSettings={this.props.widgetSettings}
                    />
                </Box>
            );
        }
        const parentCategory = this.props.category.parent
            ? this.props.categories.find(c => String(c.id) === String(this.props.category.parent))
            : undefined;

        const isRoot = !this.props.category.parent;
        const supportsSidePanel = isRoot && !!detectBrowser();
        const customWidgets = this.props.categorySettings[String(this.props.category.id)]?.customWidgets || [];
        const hasItems = this.subCategories.length > 0 || this.widgets.length > 0 || customWidgets.length > 0;
        const categoryId = String(this.props.category.id);
        const categorySettings = this.props.categorySettings[categoryId];
        // Use the explicit `widgetsGrouped` flag as the source of truth. Fall back to checking
        // widgetGroups for legacy data saved before the flag existed.
        const isGrouped = categorySettings?.widgetsGrouped ?? !!categorySettings?.widgetGroups?.length;
        const widgetGroups = isGrouped ? categorySettings?.widgetGroups : undefined;
        const hasHeader = !!(
            parentCategory ||
            this.state.names[this.props.category.id] ||
            categorySettings?.name ||
            this.props.onOpenCategorySettings
        );
        const storedImage = categorySettings?.image;
        // Stored path has no prefix; add files/ prefix for admin
        const catImage = storedImage ? `${this.props.stateContext.imagePrefix}${storedImage.replace(/^\//, '')}` : '';
        const imageScope = categorySettings?.imageScope || 'header';
        const catColor = normalizeColor(categorySettings?.color);
        const catBgColor = normalizeColor(categorySettings?.backgroundColor);
        const displayName = categorySettings?.name || this.state.names[this.props.category.id] || (isRoot ? '' : '...');

        const rootIconRaw = categorySettings?.rootIcon;
        const rootIcon = rootIconRaw ? `${this.props.stateContext.imagePrefix}${rootIconRaw.replace(/^\//, '')}` : '';
        const isFavorites = categoryId === FAVORITES_CATEGORY;
        const { onAddCustomWidget, onSaveScene, onToggleGrouping, onOpenCategorySettings } = this.props;
        const modeButtons = (
            <ModeButtons
                supportsSidePanel={supportsSidePanel}
                configMode={this.props.configMode}
                viewAsSelect={this.props.viewAsSelect}
                onInstallSidePanel={this.props.onInstallSidePanel}
                onToggleConfigMode={this.props.onToggleConfigMode}
            />
        );

        return (
            <Box
                id={String(this.props.category.id)}
                key={this.props.category.id}
                sx={theme => ({
                    display: 'flex',
                    flexDirection: 'column',
                    height: '100%',
                    overflow: 'hidden',
                    // Per-category override wins; otherwise use the widget theme's bgDefault so
                    // the GUI doesn't fall through to the admin's underlying background.
                    backgroundColor: catBgColor || theme.palette.background.default,
                    position: 'relative',
                })}
            >
                {/* Parallax background layer for page-scope images */}
                {catImage && imageScope === 'page' ? (
                    <>
                        <Box
                            ref={this.parallaxRef}
                            sx={{
                                position: 'absolute',
                                inset: 0,
                                backgroundImage: `url(${catImage})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                                transform: 'scale(1.15)',
                                willChange: 'transform',
                                zIndex: 0,
                            }}
                        />
                        <Box
                            sx={theme => ({
                                position: 'absolute',
                                inset: 0,
                                backgroundColor: alpha(catBgColor || theme.palette.background.default, 0.75),
                                zIndex: 0,
                            })}
                        />
                    </>
                ) : null}
                {/* Floating config toggle — only when no header is shown */}
                {!hasHeader && this.props.onToggleConfigMode ? (
                    <Box sx={{ position: 'absolute', top: 8, right: 8, zIndex: 2, display: 'flex', gap: 0.5 }}>
                        {modeButtons}
                    </Box>
                ) : null}
                {/* Fixed header — hidden for the root category (no parent, no name) */}
                {hasHeader ? (
                    <CategoryHeader
                        category={this.props.category}
                        name={this.state.names[this.props.category.id]}
                        displayName={displayName}
                        icon={(!parentCategory && rootIcon) || this.state.icons[this.props.category.id]}
                        color={catColor}
                        backgroundColor={catBgColor}
                        image={imageScope === 'header' ? catImage : ''}
                        parentCategory={parentCategory}
                        iobLook={this.iobLook}
                        isGrouped={isGrouped}
                        wallTablet={this.props.wallTablet}
                        stateContext={this.props.stateContext}
                        modeButtons={modeButtons}
                        onNavigate={this.props.onNavigate}
                        onSearch={this.props.onSearch}
                        onAddCustomWidget={
                            onAddCustomWidget && !isFavorites ? () => onAddCustomWidget(categoryId) : undefined
                        }
                        onSaveScene={onSaveScene && !isFavorites ? () => onSaveScene(categoryId) : undefined}
                        onOpenWallTablet={this.props.onOpenWallTablet}
                        onToggleGrouping={
                            onToggleGrouping ? () => onToggleGrouping(categoryId, this.getOrderedItems()) : undefined
                        }
                        onOpenSettings={
                            onOpenCategorySettings
                                ? () => onOpenCategorySettings(categoryId, this.getStatusCandidates(categoryId))
                                : undefined
                        }
                        onBackToDevices={this.props.onBackToDevices}
                        onCollapseAll={
                            widgetGroups?.length ? collapsed => this.onCollapseAll(widgetGroups, collapsed) : undefined
                        }
                    >
                        {this.renderCategoryStatus()}
                    </CategoryHeader>
                ) : null}

                {/* Scrollable widgets */}
                {hasItems ? (
                    <Box
                        ref={this.scrollRef}
                        className={WM_CONTENT_CLASS}
                        onScroll={this.onScroll}
                        onPointerMove={this.onAuraPointerMove}
                        onPointerLeave={this.onAuraPointerLeave}
                        sx={theme => ({
                            flex: 1,
                            overflow: 'auto',
                            // Aura tiles throw their shadow outside the tile; the scroll area clips at its
                            // padding, so the tiles along the edge need a little more room
                            p: isAuraTheme(theme) ? 1.5 : 1,
                            pt: hasHeader ? 0.5 : 2,
                            position: 'relative',
                            zIndex: 1,
                        })}
                    >
                        {widgetGroups?.length ? (
                            <GroupedContent
                                category={this}
                                groups={widgetGroups}
                                canDrag={!!this.props.onWidgetOrderChange}
                                categoryId={String(this.props.category.id)}
                                onGroupsChange={this.props.onWidgetGroupsChange}
                                onMoveWidgetToCategory={this.props.onMoveWidgetToCategory}
                                widgetSettings={this.props.widgetSettings}
                                configMode={this.props.configMode}
                                onToggleFavorite={this.props.onToggleFavorite}
                                collapseVersion={this.state.collapseVersion}
                            />
                        ) : (
                            <SortableGrid
                                category={this}
                                canDrag={!!this.props.onWidgetOrderChange}
                                categoryId={String(this.props.category.id)}
                                onOrderChange={this.props.onWidgetOrderChange}
                                onMoveWidgetToCategory={this.props.onMoveWidgetToCategory}
                                widgetSettings={this.props.widgetSettings}
                                onToggleFavorite={this.props.onToggleFavorite}
                            />
                        )}
                        {this.props.hint}
                    </Box>
                ) : this.props.hint ? (
                    <Box sx={{ flex: 1, display: 'flex', overflow: 'auto', position: 'relative', zIndex: 1 }}>
                        {this.props.hint}
                    </Box>
                ) : null}
            </Box>
        );
    }
}
