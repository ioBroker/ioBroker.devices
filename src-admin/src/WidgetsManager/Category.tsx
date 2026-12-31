import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Box, ButtonBase, Collapse, IconButton, Tooltip, Typography } from '@mui/material';
import {
    Add,
    ArrowBack,
    BatteryAlert,
    Build,
    ChevronRight,
    Close,
    DirectionsRun,
    ElectricBolt,
    DragIndicator,
    ExpandMore,
    Lightbulb,
    LightbulbOutlined,
    LocalFireDepartment,
    PlayArrow,
    SensorDoor,
    SensorOccupied,
    SensorWindow,
    Settings,
    SplitscreenOutlined,
    Star,
    StarBorder,
    Thermostat,
    UnfoldLess,
    UnfoldMore,
    ViewModule,
    Warning,
    WaterDamage,
    WaterDrop,
    Workspaces,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import {
    DndContext,
    DragOverlay,
    closestCenter,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    useDroppable,
    type DragStartEvent,
    type DragEndEvent,
    type DragOverEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, rectSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import { Types } from '@iobroker/type-detector';
import {
    I18n,
    Icon,
    IconResult,
    IconRoom,
    IconTrash,
    getIconRoomColor,
    getIconRoomLook,
} from '@iobroker/gui-components';

import { detectBrowser } from './SidePanelInstallDialog';
import {
    formatFloat,
    resolveTranslated,
    WidgetSwitch,
    WidgetLight,
    WidgetDimmer,
    WidgetFan,
    WidgetTemperature,
    WidgetMotion,
    WidgetWindow,
    WidgetBlind,
    WidgetBlindButtons,
    WidgetButton,
    WidgetButtonSensor,
    WidgetCamera,
    WidgetAirCondition,
    WidgetAirPurifier,
    WidgetAirQuality,
    WidgetWarning,
    WidgetLock,
    WidgetCoAlarm,
    WidgetContact,
    WidgetDoor,
    WidgetElectricity,
    WidgetFloodAlarm,
    WidgetFireAlarm,
    WidgetFlow,
    WidgetHumidity,
    WidgetIlluminance,
    WidgetPressure,
    WidgetThermostat,
    WidgetClock,
    WidgetWeather,
    WidgetVolume,
    WidgetMediaPlayer,
    WidgetTv,
    WidgetColorLight,
    WidgetInfo as WidgetInfoWidget,
    WidgetLocation,
    WidgetSlider,
    WidgetTank,
    WidgetImage,
    WidgetWeatherCurrent,
    WidgetWeatherForecast,
    WidgetIframe,
    WidgetWind,
    WidgetGauge,
    WidgetUniversal,
    WidgetVacuumCleaner,
    WidgetPresence,
    WidgetPresenceSensor,
    WidgetPump,
    WidgetEnergyFlow,
    WidgetTesseract,
    WidgetMarkdown,
    WidgetGate,
    WidgetPlugin,
    WidgetWebComponent,
} from './Widgets';

import type StateContext from './StateContext';
import type { CategorySettings, StatusCandidate, StatusCandidates } from './CategorySettingsDialog';
import { normalizeColor } from './Utils';
import { AclContext } from './AclContext';
import { TilePage } from './tilePage';
import { CUSTOM_WIDGET_CONFIGS, getConfigDefault } from './CustomWidgetConfigs';
import { getFullWidthRows } from './configUtils';
import {
    moveWidgetToGroup,
    findWidgetGroup,
    setGroupCollapsed,
    setAllGroupsCollapsed,
    applyCollapsedFromStorage,
    type WidgetGroup,
} from './groupUtils';
import { getGroupIcon } from './groupIcons';
import type {
    WidgetSettingsBase,
    WidgetSize,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
    DevicesDetectorState,
    CustomWidgetPlugin,
    CustomWidgetWebComponent,
} from '../../../packages/dm-widgets/src/index';
import { WidgetGeneric, getTileStyles } from './Widgets/Generic';
import { AURA_PIT_RESET, AURA_STAGGER, AuraPointerLight, isAuraTheme } from './auraTheme';
import { IOBROKER_DISPLAY_FONT, getIoBrokerTokens, isIoBrokerPreset } from './iobrokerTheme';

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
}

/** Official value.window: 0 = CLOSED, 1 = TILTED, 2 = OPEN */
type OpeningState = 0 | 1 | 2;

interface OpeningSensor {
    stateId: string;
    kind: 'window' | 'door';
    name: string;
    state: OpeningState;
    /** Custom widget icon (from `common.icon`) */
    icon?: string;
    /** Widget ID to look up settings (color, text, etc.) */
    widgetId?: string;
}

interface LowBatteryDevice {
    name: string;
    level: number | null;
}

interface CategoryStatus {
    temperature: number | null;
    power: number | null;
    humidity: number | null;
    motionActive: boolean;
    presenceActive: boolean;
    openings: OpeningSensor[];
    lowBatteryDevices: LowBatteryDevice[];
    /** Names of the lights that are on */
    lightsOn: string[];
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

const DEFAULT_CATEGORY_STATUS: CategoryStatus = {
    temperature: null,
    power: null,
    humidity: null,
    motionActive: false,
    presenceActive: false,
    openings: [],
    lowBatteryDevices: [],
    lightsOn: [],
};

// Match common active-power detector roles (e.g. value.power, level.power, *.power.*, watt).
// The badge shows these in watts, so the matching must stay limited to instantaneous power.
const POWER_ROLE_PATTERN = /(?:^|\.)value\.power(?:\.|$)|(?:^|\.)power(?:\.|$)|watt/i;
// ...but exclude power-family roles whose unit is NOT watts, so we never mislabel them as "W":
//   factor   -> power factor (dimensionless)
//   reactive -> reactive power (var)
//   apparent -> apparent power (VA)
//   consum*/energy/kwh -> energy, not power (kWh)
const NON_WATT_POWER_PATTERN = /factor|reactive|apparent|consum|energy|kwh/i;

type StatusRole =
    | 'temperature'
    | 'power'
    | 'humidity'
    | 'motion'
    | 'presence'
    | 'window'
    | 'door'
    | 'lowbat'
    | 'battery'
    | 'sensor'
    | 'light';

/** Device types that count as a light that is on in the state of a place */
const LIGHT_TYPES: string[] = [
    Types.light,
    Types.dimmer,
    Types.ct,
    Types.rgb,
    Types.rgbSingle,
    Types.rgbwSingle,
    Types.hue,
    Types.cie,
];

/**
 * States that tell whether a light is on, best first: the on/off feedback, the on/off command,
 * then the brightness (on above 0).
 */
const LIGHT_ON_STATES = ['ON_ACTUAL', 'ON', 'ON_SET', 'SWITCH', 'ACTUAL', 'SET', 'DIMMER', 'BRIGHTNESS'];

interface StatusSubscription {
    stateId: string;
    role: StatusRole;
    /** Widget/sensor display name (used for openings and as candidate label in category settings) */
    widgetName?: string;
    /** Custom widget icon (from `common.icon`) */
    widgetIcon?: string;
    /** Widget ID to look up settings */
    widgetId?: string;
    /** Which category this sensor belongs to (for subcategory status) */
    categoryId?: string;
    /** common.unit of the state (used to normalize power to watts) */
    unit?: string;
}

type OrderedItem = {
    type: 'category' | 'widget' | 'custom';
    id: string;
    data: CategoryInfo | WidgetInfo | CustomWidgetBase;
};

interface GridSpan {
    gridColumn?: string;
    gridRow?: string;
    /** A full-width tile: its height in rows. The cell is sized by {@link FullRowCell}. */
    fullRows?: 0.5 | 1 | 2;
}

/**
 * The cell of a full-width tile is a subgrid of the widget grid, so it knows how wide one column
 * is: a hidden sizer one (or two) columns wide and square gives the row the height of a 1×1 (or
 * 2×2) tile, whatever the number of columns the screen has. The tile lies over the whole row and
 * fills that height. ½ is 80px, like a 2×½ tile.
 */
const FULL_ROW_STYLE: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'subgrid' };

function FullRowCell(props: { rows: 0.5 | 1 | 2; children: React.ReactNode }): React.JSX.Element {
    return (
        <>
            <div
                aria-hidden
                style={{
                    gridRow: 1,
                    // From the first line: placed automatically, it would look for a free cell
                    // beside the tile and be cut down to one column
                    gridColumn: props.rows === 2 ? '1 / span 2' : '1 / span 1',
                    pointerEvents: 'none',
                    // An item with an aspect ratio is not stretched by the grid: the width is given
                    width: '100%',
                    ...(props.rows === 0.5 ? { height: 80 } : { aspectRatio: '1' }),
                }}
            />
            {/* A grid itself: the tile comes wrapped (`widget-custom`), and the wrapper has to be
                stretched to the height of the row, or the `height: 100%` of the tile is 0 */}
            <div
                style={{
                    gridRow: 1,
                    gridColumn: '1 / -1',
                    position: 'relative',
                    minWidth: 0,
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gridTemplateRows: 'minmax(0, 1fr)',
                }}
            >
                {props.children}
            </div>
        </>
    );
}

/**
 * The cell of a grid item: its span, and for a full-width tile the subgrid that sizes it
 *
 * @param props Properties
 * @param props.gridSpan Span of the item
 * @param props.children The tile
 */
function GridCell(props: { gridSpan: GridSpan | undefined; children: React.ReactNode }): React.JSX.Element {
    const { gridSpan } = props;
    return gridSpan?.fullRows ? (
        <div style={{ gridColumn: gridSpan.gridColumn, ...FULL_ROW_STYLE }}>
            <FullRowCell rows={gridSpan.fullRows}>{props.children}</FullRowCell>
        </div>
    ) : (
        <div style={{ gridColumn: gridSpan?.gridColumn, gridRow: gridSpan?.gridRow }}>{props.children}</div>
    );
}

/** Width a category tile wants for itself; see `Category.categoryGridColumns`. */
const CATEGORY_MIN_PX = 560;

/** Page title in the ioBroker themes: the display font of the brand, which reads wide, so 22px */
const IOB_TITLE_SX = {
    fontFamily: IOBROKER_DISPLAY_FONT,
    fontWeight: 400,
    fontSize: 22,
    letterSpacing: '-0.02em',
} as const;

/**
 * Logo of the start page in the ioBroker themes. The header there has two lines, the date and
 * the title, and a logo centred on both floats above the title. It sits at the bottom instead and
 * ends with the letters of the title: the title line is 22px * 1.334 high, and its letters end
 * 7.5px above the bottom of the line (half the line gap plus the descent of the display font).
 * 4px more than the gap of the row keep it off the text.
 */
const IOB_ROOT_ICON_STYLE = { alignSelf: 'flex-end', marginBottom: 7.5, marginRight: 4 } as const;

/** Width of a room card in the ioBroker themes: two fit on a 390px phone */
const IOB_ROOM_MIN_PX = 160;

/** Gap between tiles: `gap: 1.5` of the grids, in px */
const GRID_GAP_PX = 12;

/** Below this width of the grid (a phone) widgets stand two to a row; see `Category.gridColumns` */
const PHONE_GRID_MAX_PX = 600;

/**
 * Span of one grid cell. Together with the wrapper element every item is rendered into, this is
 * the ONLY place that decides how much of the grid an item occupies.
 *
 * Widgets must never be direct children of the grid: their root carries `gridColumn: span 2`
 * (see `WidgetGeneric.getStyleWide`/`getStyleHuge`) and would otherwise resize the cell behind
 * this function's back, and the grid's default `align-items: stretch` would blow the root up to
 * the row height — defeating a root `aspect-ratio` and dropping anything anchored to the root's
 * bottom edge below the visible tile. Edit mode always wraps (`SortableItem`); the play-mode
 * branches below must do the same.
 */
function getGridColumn(
    item: OrderedItem,
    widgetSettings: Record<string, WidgetSettingsBase>,
    editing?: boolean,
): GridSpan | undefined {
    if (item.type === 'category') {
        return { gridColumn: '1 / -1' };
    }
    if (item.type === 'custom' && (item.data as CustomWidgetBase).type === 'newline') {
        // In edit mode: normal 1x1 grid item (draggable); play mode: full-row span for line break
        return editing ? undefined : { gridColumn: '1 / -1' };
    }
    let size: WidgetSize;
    if (item.type === 'widget') {
        size = widgetSettings[item.id]?.size || '1x1';
    } else {
        const def = item.data as CustomWidgetBase;
        // Fall back to the config default when size wasn't persisted (older widgets)
        const configDefault = CUSTOM_WIDGET_CONFIGS[def.type]?.items.size;
        size = def.size || (configDefault ? (String(getConfigDefault(configDefault)) as WidgetSize) : '1x1');
    }
    const fullRows = getFullWidthRows(size);
    if (fullRows) {
        return { gridColumn: '1 / -1', fullRows };
    }
    if ((size as string) === '2x2') {
        return { gridColumn: 'span 2', gridRow: 'span 2' };
    }
    if (size === '2x0.5' || size === '2x1') {
        return { gridColumn: 'span 2' };
    }
    return undefined;
}

/**
 * One row holding a run of adjacent category tiles.
 *
 * A category tile is wide and low; inside the widget grid it claims a whole row whatever the screen
 * offers, so on a large display it is mostly empty space. In a grid of its own it shares that row
 * with its neighbours — see `Category.categoryGridColumns`. A lone category keeps the full width:
 * one tile stretched across a third of the screen with nothing beside it looks lost.
 *
 * @param run Adjacent category items, at least one
 * @param categoryGridColumns `grid-template-columns` for a row of categories
 * @param render Renders one item; `inCategoryRow` tells it to drop its full-row span
 */
function renderCategoryRow(
    run: OrderedItem[],
    categoryGridColumns: string,
    render: (item: OrderedItem, inCategoryRow: boolean) => React.ReactNode,
): React.ReactNode {
    if (run.length === 1) {
        return render(run[0], false);
    }
    return (
        <Box
            key={`cats:${run[0].id}`}
            sx={{
                gridColumn: '1 / -1',
                display: 'grid',
                gridTemplateColumns: categoryGridColumns,
                gap: 1.5,
                // Position of each tile for the staggered entrance of the Aura themes
                ...AURA_STAGGER,
            }}
        >
            {run.map(item => render(item, true))}
        </Box>
    );
}

/**
 * Render grid items, putting every run of adjacent category tiles into a row of its own — see
 * {@link renderCategoryRow}.
 *
 * @param items Items in display order
 * @param categoryGridColumns `grid-template-columns` for a row of categories
 * @param render Renders one item; `inCategoryRow` tells it to drop its full-row span
 */
function mapWithCategoryRows(
    items: OrderedItem[],
    categoryGridColumns: string,
    render: (item: OrderedItem, inCategoryRow: boolean) => React.ReactNode,
): React.ReactNode[] {
    const nodes: React.ReactNode[] = [];
    let run: OrderedItem[] = [];

    const flush = (): void => {
        if (run.length) {
            nodes.push(renderCategoryRow(run, categoryGridColumns, render));
            run = [];
        }
    };

    for (const item of items) {
        if (item.type === 'category') {
            run.push(item);
        } else {
            flush();
            nodes.push(render(item, false));
        }
    }
    flush();

    return nodes;
}

/**
 * The copy of a tile that follows the pointer while it is dragged. It is mounted when the drag
 * starts, so without this it would play the entrance of the Aura themes under the pointer.
 */
const DRAG_OVERLAY_SX = {
    opacity: 0.85,
    pointerEvents: 'none',
    '&, & *, & *::before, & *::after': { animation: 'none !important' },
} as const;

/** Thin wrapper so each grid cell is a valid droppable/draggable for dnd-kit */
function SortableItem(props: {
    id: string;
    gridSpan?: GridSpan;
    isDragging: boolean;
    /**
     * True when the user is dragging this item AND hovering a "move-into" target. The
     *  ghost should be hidden because the item is about to leave its current position.
     */
    movingIntoTarget?: boolean;
    /**
     * True when THIS item is the current "move-into" drop target (a category being hovered).
     *  dnd-kit would otherwise translate it as if a sortable swap is about to happen — but
     *  for move-into we want the target to stay put so the user sees a stable drop zone.
     */
    isDropTarget?: boolean;
    favorite?: boolean;
    onToggleFavorite?: (widgetId: string) => void;
    children: React.ReactNode;
}): React.JSX.Element {
    const { id, gridSpan, isDragging, movingIntoTarget, isDropTarget, favorite, onToggleFavorite, children } = props;
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition } = useSortable({ id });

    // `rectSortingStrategy` from dnd-kit computes scaleX/scaleY for displaced items based
    // on the swap partner's rect. With non-uniform tile sizes (categories vs 1x1 widgets,
    // 2x1 widgets, 2x2 widgets) that visibly squashes/stretches items during drag — the
    // user explicitly wants every tile to keep its real size. Strip scale on ALL items
    // (keep translate) so the layout reflows by movement only. Also kill the translate
    // entirely on the move-into target: it should stay anchored as a stable drop zone.
    const adjustedTransform = isDropTarget ? null : transform ? { ...transform, scaleX: 1, scaleY: 1 } : transform;

    const style: React.CSSProperties = {
        position: 'relative',
        gridColumn: gridSpan?.gridColumn || undefined,
        gridRow: gridSpan?.gridRow || undefined,
        ...(gridSpan?.fullRows ? FULL_ROW_STYLE : null),
        // Hide the source ghost completely when about to be re-parented into a category —
        // the widget will disappear from this slot once the drop happens, so the 25 %
        // ghost is misleading. Plain reorder keeps the regular 25 % ghost for feedback.
        opacity: isDragging ? (movingIntoTarget ? 0 : 0.25) : 1,
        transform: CSS.Transform.toString(adjustedTransform),
        // Also kill the transition on the move-into target so it doesn't animate from a
        // stale transform position.
        transition: isDropTarget ? undefined : transition || undefined,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
        >
            <Box
                ref={setActivatorNodeRef}
                {...listeners}
                sx={theme => ({
                    position: 'absolute',
                    top: 2,
                    left: 2,
                    p: '4px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'grab',
                    zIndex: 3,
                    touchAction: 'none',
                    color: theme.palette.text.secondary,
                    opacity: 0.5,
                    transition: 'opacity 0.2s, background-color 0.2s',
                    '&:hover': {
                        opacity: 1,
                        backgroundColor: theme.palette.action.hover,
                    },
                })}
            >
                <DragIndicator sx={{ fontSize: 20 }} />
            </Box>
            {onToggleFavorite ? (
                <Box
                    component="span"
                    role="button"
                    tabIndex={0}
                    onClick={(e: React.MouseEvent) => {
                        e.stopPropagation();
                        onToggleFavorite(id);
                    }}
                    onKeyDown={(e: React.KeyboardEvent) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                            onToggleFavorite(id);
                        }
                    }}
                    sx={theme => ({
                        position: 'absolute',
                        top: 2,
                        left: 28,
                        p: '4px',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        zIndex: 3,
                        color: favorite ? '#ffc107' : theme.palette.text.secondary,
                        opacity: favorite ? 0.9 : 0.4,
                        transition: 'opacity 0.2s, color 0.2s',
                        '&:hover': {
                            opacity: 1,
                        },
                    })}
                >
                    {favorite ? <Star sx={{ fontSize: 16 }} /> : <StarBorder sx={{ fontSize: 16 }} />}
                </Box>
            ) : null}
            {gridSpan?.fullRows ? <FullRowCell rows={gridSpan.fullRows}>{children}</FullRowCell> : children}
        </div>
    );
}

/**
 * Full-row drop slot that wraps the widgets currently between two categories (or at the
 * very top / bottom). Always rendered so its children stay visible; only the frame styling
 * appears while a drag is active and gets stronger on hover. The inner grid uses the same
 * `gridTemplateColumns` as the outer container so child widgets keep their normal sizes.
 */
function DroppableSlot(props: {
    id: string;
    isDragActive: boolean;
    isEmpty: boolean;
    gridColumns: string;
    children?: React.ReactNode;
}): React.JSX.Element {
    const { id, isDragActive, isEmpty, gridColumns, children } = props;
    const { setNodeRef, isOver } = useDroppable({ id });
    const showFrame = isDragActive;
    return (
        <Box
            ref={setNodeRef}
            sx={{
                gridColumn: '1 / -1',
                display: 'grid',
                gridTemplateColumns: gridColumns,
                gap: 1.5,
                // Position of each tile for the staggered entrance of the Aura themes
                ...AURA_STAGGER,
                padding: showFrame ? 1 : 0,
                borderRadius: 2,
                minHeight: showFrame ? (isEmpty ? 56 : 'auto') : 0,
                border: showFrame
                    ? `${isOver ? 2 : 1}px dashed ${isOver ? '#4dabf5' : 'rgba(77, 171, 245, 0.35)'}`
                    : 'none',
                backgroundColor: showFrame
                    ? isOver
                        ? 'rgba(77, 171, 245, 0.15)'
                        : 'rgba(77, 171, 245, 0.04)'
                    : 'transparent',
                transition: 'background-color 0.12s ease, border-color 0.12s ease, padding 0.12s ease',
                boxSizing: 'border-box',
            }}
        >
            {children}
        </Box>
    );
}

/** Wrapper that makes a subcategory tile act as a drop target during widget drag */
function DroppableCategoryTile(props: { id: string; children: React.ReactNode }): React.JSX.Element {
    const { id, children } = props;
    const { setNodeRef, isOver } = useDroppable({ id: `drop-cat:${id}` });
    return (
        <div
            ref={setNodeRef}
            style={{
                borderRadius: 16,
                outline: isOver ? '2px dashed #4dabf5' : 'none',
                outlineOffset: -2,
                backgroundColor: isOver ? 'rgba(77, 171, 245, 0.08)' : undefined,
                transition: 'outline 0.15s ease, background-color 0.15s ease',
            }}
        >
            {children}
        </div>
    );
}

function SortableGrid(props: {
    category: Category;
    canDrag: boolean;
    categoryId: string;
    onOrderChange?: (categoryId: string, widgetOrder: string[]) => void;
    onMoveWidgetToCategory?: (widgetId: string, targetCategoryId: string) => void;
    widgetSettings: Record<string, WidgetSettingsBase>;
    onToggleFavorite?: (widgetId: string) => void;
}): React.JSX.Element {
    const { category, canDrag, categoryId, onOrderChange, onMoveWidgetToCategory, widgetSettings, onToggleFavorite } =
        props;
    const sourceItems = category.getOrderedItems();
    const sourceIds = useMemo(() => sourceItems.map(i => i.id), [sourceItems]);

    // Local order kept in sync with props but updated live during drag
    const [liveOrder, setLiveOrder] = useState<string[]>(sourceIds);
    const [activeId, setActiveId] = useState<string | null>(null);

    // Ref to always access the latest liveOrder inside callbacks (avoids stale closures)
    const liveOrderRef = useRef(liveOrder);
    liveOrderRef.current = liveOrder;

    // Sync liveOrder with props when items are added/removed (not just reordered)
    const prevSourceRef = useRef(sourceIds);
    if (prevSourceRef.current !== sourceIds) {
        prevSourceRef.current = sourceIds;
        // Only reset if the set of IDs changed (add/remove), not just order
        const liveSet = new Set(liveOrder);
        const sourceSet = new Set(sourceIds);
        if (
            liveOrder.length !== sourceIds.length ||
            sourceIds.some(id => !liveSet.has(id)) ||
            liveOrder.some(id => !sourceSet.has(id))
        ) {
            setLiveOrder(sourceIds);
        }
    }

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    );

    // Build item map for fast lookup (must be before callbacks that reference it)
    const itemMap = useMemo(() => {
        const map = new Map<string, OrderedItem>();
        for (const item of sourceItems) {
            map.set(item.id, item);
        }
        return map;
    }, [sourceItems]);

    const [dropCategoryId, setDropCategoryId] = useState<string | null>(null);
    const dropCategoryRef = useRef<string | null>(null);
    dropCategoryRef.current = dropCategoryId;
    // Category over which a drop is *forbidden* (currently only the virtual Favorites tile).
    // We still track it during drag to show a red outline + hide the ghost, but it must NOT
    // trigger any state change on drop.
    const [forbiddenDropId, setForbiddenDropId] = useState<string | null>(null);

    // A reorder moves the widget (into another slot it is even remounted), the grid reflows and
    // dnd-kit reports a new `over` for the same pointer position — often the one the widget just
    // left. Reordering again before the layout settled flips the widget to and fro until React
    // aborts with error #185, so reorders wait one frame for the previous one.
    const reorderLockRef = useRef(false);
    const lockReorder = useCallback((): void => {
        reorderLockRef.current = true;
        requestAnimationFrame(() => {
            reorderLockRef.current = false;
        });
    }, []);

    const handleDragStart = useCallback((event: DragStartEvent) => {
        setActiveId(String(event.active.id));
        setDropCategoryId(null);
        setForbiddenDropId(null);
    }, []);

    // Reorder live during drag so the grid reflows naturally
    const handleDragOver = useCallback(
        (event: DragOverEvent) => {
            const { active, over } = event;
            if (!over || active.id === over.id) {
                setForbiddenDropId(null);
                return;
            }
            const overId = String(over.id);
            const activeEl = itemMap.get(String(active.id));
            const overEl = itemMap.get(overId);

            // Forbidden target — Favorites: signal red outline + hide ghost, but never persist.
            const overIsFavorites = overId === '__favorites__' || overId === 'drop-cat:__favorites__';
            if (overIsFavorites && activeEl && activeEl.type !== 'category') {
                setDropCategoryId(null);
                setForbiddenDropId('__favorites__');
                return;
            }
            setForbiddenDropId(null);

            // Explicit slot drop target (full-row droppables rendered AT category boundaries
            // and at the very top / bottom while a drag is active). They unambiguously mean
            // "reorder to this position" — the category tile itself remains "move INTO".
            if (overId.startsWith('slot:')) {
                const slotK = Number(overId.slice('slot:'.length));
                setDropCategoryId(null);
                if (reorderLockRef.current) {
                    return;
                }
                lockReorder();
                setLiveOrder(prev => {
                    const oldIdx = prev.indexOf(String(active.id));
                    if (oldIdx < 0 || !Number.isFinite(slotK)) {
                        return prev;
                    }
                    // slot:K means "insert before item at index K". When the active was to the
                    // left of K, removing it shifts indices left by one, so the effective
                    // target is K-1. Clamp to a valid arrayMove index.
                    const targetIdx = Math.max(0, Math.min(prev.length - 1, slotK - (oldIdx < slotK ? 1 : 0)));
                    return arrayMove(prev, oldIdx, targetIdx);
                });
                return;
            }

            // Widget/custom dragged over a subcategory tile = move target (not reorder).
            // Skip the virtual Favorites tile — it has no real backend object, so setting a
            // widget's parent to `__favorites__` makes the widget vanish (no category to
            // render it under). Favorites entry is toggled via the star icon, not drag.
            if (
                activeEl &&
                activeEl.type !== 'category' &&
                overEl?.type === 'category' &&
                overId !== '__favorites__' &&
                onMoveWidgetToCategory
            ) {
                console.log(`Drop ${active.id} to category ${over.id}`);
                setDropCategoryId(overId);
                return;
            }

            // Check if hovering over a separate droppable category tile (used in grouped mode)
            if (
                overId.startsWith('drop-cat:') &&
                activeEl &&
                activeEl.type !== 'category' &&
                overId !== 'drop-cat:__favorites__' &&
                onMoveWidgetToCategory
            ) {
                setDropCategoryId(overId.replace('drop-cat:', ''));
                return;
            }

            setDropCategoryId(null);
            if (reorderLockRef.current) {
                return;
            }
            lockReorder();
            setLiveOrder(prev => {
                const oldIdx = prev.indexOf(String(active.id));
                const newIdx = prev.indexOf(overId);
                if (oldIdx < 0 || newIdx < 0) {
                    return prev;
                }
                return arrayMove(prev, oldIdx, newIdx);
            });
        },
        [itemMap, onMoveWidgetToCategory, lockReorder],
    );

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            setActiveId(null);
            const currentDrop = dropCategoryRef.current;
            setDropCategoryId(null);
            setForbiddenDropId(null);
            // If dropped on a category, move the widget there
            if (currentDrop && onMoveWidgetToCategory) {
                onMoveWidgetToCategory(String(event.active.id), currentDrop);
                return;
            }
            // handleDragOver already updated liveOrder during drag,
            // so active.id === over.id is common — always persist if order changed
            const currentOrder = liveOrderRef.current;
            if (currentOrder.some((id, idx) => id !== prevSourceRef.current[idx])) {
                onOrderChange?.(categoryId, currentOrder);
            }
        },
        [categoryId, onOrderChange, onMoveWidgetToCategory],
    );

    const handleDragCancel = useCallback(() => {
        setActiveId(null);
        setDropCategoryId(null);
        setForbiddenDropId(null);
        setLiveOrder(sourceIds);
    }, [sourceIds]);

    const orderedItems = liveOrder.map(id => itemMap.get(id)).filter(Boolean) as OrderedItem[];
    const activeItem = activeId ? itemMap.get(activeId) : null;
    const draggingNewline = activeItem?.type === 'custom' && (activeItem.data as CustomWidgetBase).type === 'newline';
    const draggingCategory = activeItem?.type === 'category';
    // CSS Grid `dense` would let later items backfill empty cells before a newline, breaking
    // the line-break semantics. Fall back to default `row` flow whenever a newline is present.
    const hasNewline = orderedItems.some(i => i.type === 'custom' && (i.data as CustomWidgetBase).type === 'newline');
    const autoFlow = hasNewline ? 'row' : 'dense';

    const renderContent = (item: OrderedItem, isDropTarget?: boolean, isForbidden?: boolean): React.ReactNode => {
        if (item.type === 'category') {
            return category.renderCategoryTile(item.data as CategoryInfo, isDropTarget, isForbidden);
        }
        if (item.type === 'widget') {
            return category.renderWidget(item.data as WidgetInfo);
        }
        return category.renderCustomWidget(item.data as CustomWidgetBase);
    };

    if (!canDrag) {
        return (
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: category.gridColumns,
                    gridAutoFlow: autoFlow,
                    gap: 1.5,
                    // Position of each tile for the staggered entrance of the Aura themes
                    ...AURA_STAGGER,
                }}
            >
                {mapWithCategoryRows(orderedItems, category.categoryGridColumns, (item, inRow) => {
                    const gridSpan = inRow ? undefined : getGridColumn(item, widgetSettings);
                    // A category tile sharing a row with its siblings stays a direct grid child,
                    // so the grid stretches them all to the same height.
                    if (inRow && item.type === 'category') {
                        return <React.Fragment key={item.id}>{renderContent(item)}</React.Fragment>;
                    }
                    return (
                        <GridCell
                            key={item.id}
                            gridSpan={gridSpan}
                        >
                            {renderContent(item)}
                        </GridCell>
                    );
                })}
            </Box>
        );
    }

    // The virtual Favorites category has no real parent to move widgets to — exposing the
    // "Move to parent" drop target there hijacks every in-favourites drag (closestCenter often
    // picks it over individual widgets) and ends up changing the widget's real parent to root.
    const isFavoritesView = categoryId === '__favorites__';
    const parentCatId =
        !isFavoritesView && category.props.category.parent ? String(category.props.category.parent) : null;
    const showParentDrop = !!activeId && !draggingNewline && !!onMoveWidgetToCategory && !!parentCatId;

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
        >
            {/* Parent category drop target */}
            {showParentDrop ? (
                <Box sx={{ mb: 1 }}>
                    <DroppableCategoryTile id={parentCatId}>
                        <Box
                            sx={theme => ({
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                p: 1.5,
                                borderRadius: '16px',
                                backgroundColor:
                                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
                                borderLeft: `3px solid ${theme.palette.info.main}`,
                            })}
                        >
                            <ArrowBack sx={{ fontSize: 20, color: 'info.main' }} />
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, color: 'info.main' }}
                            >
                                {I18n.t('wm_Move to parent')}
                            </Typography>
                        </Box>
                    </DroppableCategoryTile>
                </Box>
            ) : null}
            <SortableContext
                items={liveOrder}
                strategy={rectSortingStrategy}
            >
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns: category.gridColumns,
                        gridAutoFlow: autoFlow,
                        gap: 1.5,
                        // Position of each tile for the staggered entrance of the Aura themes
                        ...AURA_STAGGER,
                    }}
                >
                    {(() => {
                        // Slots act as containers for the widgets currently sitting between
                        // two categories (or before the first / after the last). Always
                        // rendered so the widgets stay visible; the frame styling only shows
                        // up while a drag is active. If the root has no categories at all,
                        // skip the segmentation and render items flat.
                        const isCatItem = (it: OrderedItem): boolean => it.type === 'category';
                        // Slots only help when placing widgets between categories. When the
                        // user drags a category tile, plain sortable arrayMove already works
                        // perfectly — render flat to avoid the visual noise of empty slots.
                        const isDragActive = !!activeId && !draggingNewline && !draggingCategory;
                        const renderItem = (item: OrderedItem, inCategoryRow?: boolean): React.JSX.Element => {
                            const isCw = item.type === 'custom';
                            const isNewline = isCw && (item.data as CustomWidgetBase).type === 'newline';
                            const fav =
                                item.type === 'category' || isNewline
                                    ? undefined
                                    : isCw
                                      ? (item.data as CustomWidgetBase).favorite
                                      : widgetSettings[item.id]?.favorite;
                            const toggleFav =
                                item.type === 'category' || isNewline
                                    ? undefined
                                    : isCw
                                      ? category.props.onToggleCustomWidgetFavorite
                                      : onToggleFavorite;
                            const isCatDropTarget = item.type === 'category' && item.id === dropCategoryId;
                            const isCatForbidden = item.type === 'category' && item.id === forbiddenDropId;
                            return (
                                <SortableItem
                                    key={item.id}
                                    id={item.id}
                                    gridSpan={inCategoryRow ? undefined : getGridColumn(item, widgetSettings, true)}
                                    isDragging={item.id === activeId}
                                    movingIntoTarget={item.id === activeId && (!!dropCategoryId || !!forbiddenDropId)}
                                    isDropTarget={isCatDropTarget || isCatForbidden}
                                    favorite={fav}
                                    onToggleFavorite={toggleFav}
                                >
                                    {renderContent(item, isCatDropTarget, isCatForbidden)}
                                </SortableItem>
                            );
                        };

                        const hasCategories = orderedItems.some(isCatItem);
                        if (!hasCategories) {
                            return orderedItems.map(item => renderItem(item));
                        }

                        // Build alternating list of segments (widget groups) and categories.
                        // `slotIdx` for each segment is the position of its first widget in
                        // `orderedItems` — that is the index `arrayMove` will insert at when
                        // the user drops on the slot.
                        type Segment = { slotIdx: number; widgets: OrderedItem[] };
                        const segments: Segment[] = [];
                        const cats: OrderedItem[] = [];
                        let curWidgets: OrderedItem[] = [];
                        let segStart = 0;
                        orderedItems.forEach((item, idx) => {
                            if (isCatItem(item)) {
                                segments.push({ slotIdx: segStart, widgets: curWidgets });
                                cats.push(item);
                                curWidgets = [];
                                segStart = idx + 1;
                            } else {
                                curWidgets.push(item);
                            }
                        });
                        segments.push({ slotIdx: segStart, widgets: curWidgets });

                        const nodes: React.JSX.Element[] = [];
                        // Categories that follow each other share a row (see `renderCategoryRow`).
                        // While a drag is running they go back to one per row: the slots between
                        // them are the drop targets for that drag and each takes a row of its own.
                        let run: OrderedItem[] = [];
                        const flushRun = (): void => {
                            if (run.length) {
                                nodes.push(
                                    renderCategoryRow(run, category.categoryGridColumns, (item, inRow) =>
                                        renderItem(item, inRow),
                                    ) as React.JSX.Element,
                                );
                                run = [];
                            }
                        };

                        for (let i = 0; i < segments.length; i++) {
                            const seg = segments[i];
                            // An empty slot is a full-width row carrying nothing. Rendered between
                            // two categories it would only keep them apart, so it stays away until a
                            // drag needs it as a drop target.
                            if (seg.widgets.length || isDragActive) {
                                flushRun();
                                nodes.push(
                                    <DroppableSlot
                                        key={`slot:${seg.slotIdx}`}
                                        id={`slot:${seg.slotIdx}`}
                                        isDragActive={isDragActive}
                                        isEmpty={seg.widgets.length === 0}
                                        gridColumns={category.gridColumns}
                                    >
                                        {seg.widgets.map(item => renderItem(item))}
                                    </DroppableSlot>,
                                );
                            }
                            if (i < cats.length) {
                                run.push(cats[i]);
                                if (isDragActive) {
                                    flushRun();
                                }
                            }
                        }
                        flushRun();
                        return nodes;
                    })()}
                </Box>
            </SortableContext>
            <DragOverlay dropAnimation={null}>
                {activeItem ? <Box sx={DRAG_OVERLAY_SX}>{renderContent(activeItem)}</Box> : null}
            </DragOverlay>
        </DndContext>
    );
}

// --- Per-group sortable grid (scoped items, no category.getOrderedItems) ---

/** Simple grid for a single group's items — DndContext is owned by GroupedContent */
function GroupSortableGrid(props: {
    category: Category;
    items: OrderedItem[];
    activeId: string | null;
    dropCategoryId?: string | null;
    canDrag: boolean;
    widgetSettings: Record<string, WidgetSettingsBase>;
    onToggleFavorite?: (widgetId: string) => void;
}): React.JSX.Element {
    const { category, items, activeId, dropCategoryId, canDrag, widgetSettings, onToggleFavorite } = props;

    // Use default `row` flow when a newline is present, so later items can't backfill
    // past the line break (see comment in SortableGrid).
    const hasNewline = items.some(i => i.type === 'custom' && (i.data as CustomWidgetBase).type === 'newline');
    const autoFlow = hasNewline ? 'row' : 'dense';

    const renderContent = (item: OrderedItem): React.ReactNode => {
        if (item.type === 'category') {
            return category.renderCategoryTile(item.data as CategoryInfo);
        }
        if (item.type === 'widget') {
            return category.renderWidget(item.data as WidgetInfo);
        }
        return category.renderCustomWidget(item.data as CustomWidgetBase);
    };

    if (!canDrag) {
        return (
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: category.gridColumns,
                    gridAutoFlow: autoFlow,
                    gap: 1.5,
                    // Position of each tile for the staggered entrance of the Aura themes
                    ...AURA_STAGGER,
                }}
            >
                {items.map(item => {
                    const gridSpan = getGridColumn(item, widgetSettings);
                    return (
                        <GridCell
                            key={item.id}
                            gridSpan={gridSpan}
                        >
                            {renderContent(item)}
                        </GridCell>
                    );
                })}
            </Box>
        );
    }

    return (
        <SortableContext
            items={items.map(i => i.id)}
            strategy={rectSortingStrategy}
        >
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: category.gridColumns,
                    gridAutoFlow: autoFlow,
                    gap: 1.5,
                    // Position of each tile for the staggered entrance of the Aura themes
                    ...AURA_STAGGER,
                }}
            >
                {items.map(item => {
                    const isCw = item.type === 'custom';
                    const isNewline = isCw && (item.data as CustomWidgetBase).type === 'newline';
                    const fav =
                        item.type === 'category' || isNewline
                            ? undefined
                            : isCw
                              ? (item.data as CustomWidgetBase).favorite
                              : widgetSettings[item.id]?.favorite;
                    const toggleFav =
                        item.type === 'category' || isNewline
                            ? undefined
                            : isCw
                              ? category.props.onToggleCustomWidgetFavorite
                              : onToggleFavorite;
                    return (
                        <SortableItem
                            key={item.id}
                            id={item.id}
                            gridSpan={getGridColumn(item, widgetSettings, true)}
                            isDragging={item.id === activeId}
                            movingIntoTarget={item.id === activeId && !!dropCategoryId}
                            favorite={fav}
                            onToggleFavorite={toggleFav}
                        >
                            {renderContent(item)}
                        </SortableItem>
                    );
                })}
            </Box>
        </SortableContext>
    );
}

// --- Lights group ON/OFF control ---

function LightsGroupControl(props: {
    widgetIds: string[];
    widgets: WidgetInfo[];
    stateContext: StateContext;
    widgetSettings: Record<string, WidgetSettingsBase>;
}): React.JSX.Element | null {
    const { widgetIds, widgets, stateContext, widgetSettings } = props;
    // The group header writes to every light at once and so bypasses `WidgetGeneric.setValue()`,
    // the write path that enforces the view permission. Read the level here instead.
    const acl = React.useContext(AclContext);

    // Find controllable lights: resolve SET/ON_SET for control and ACTUAL/ON_ACTUAL for reading
    const lightControls = useMemo(() => {
        const controls: { widgetId: string; setId: string; listenId: string }[] = [];
        for (const wId of widgetIds) {
            const widget = widgets.find(w => String(w.id) === wId);
            if (!widget?.control?.states) {
                continue;
            }
            // Only lights this user may operate. Excluding them here rather than at the write also
            // keeps them out of the on/off count — otherwise one restricted light that is on makes
            // the header offer "turn all off" while the lights the user can reach stay dark.
            if (acl.widgetLevel(widgetSettings[wId]?.acl, widget.parent?.toString()) !== 'control') {
                continue;
            }
            const states = widget.control.states;
            const onSet = states.find(s => s.name === 'ON_SET');
            const on = states.find(s => s.name === 'ON');
            const set = states.find(s => s.name === 'SET');
            const onActual = states.find(s => s.name === 'ON_ACTUAL');
            const actual = states.find(s => s.name === 'ACTUAL');

            const setId = onSet?.id ?? on?.id ?? set?.id;
            const listenId = onActual?.id ?? onSet?.id ?? on?.id ?? actual?.id ?? setId;

            if (setId && listenId) {
                controls.push({ widgetId: wId, setId, listenId });
            }
        }
        return controls;
    }, [widgetIds, widgets, acl, widgetSettings]);

    const [onCount, setOnCount] = useState(0);
    const statesRef = useRef<Record<string, boolean>>({});

    useEffect(() => {
        if (!lightControls.length) {
            return;
        }

        const handlers: { id: string; handler: (id: string, state: ioBroker.State) => void }[] = [];
        statesRef.current = {};

        for (const ctrl of lightControls) {
            const handler = (_id: string, state: ioBroker.State | null | undefined): void => {
                const isOn = !!state?.val;
                if (statesRef.current[ctrl.widgetId] !== isOn) {
                    statesRef.current[ctrl.widgetId] = isOn;
                    const count = Object.values(statesRef.current).filter(v => v).length;
                    setOnCount(count);
                }
            };
            stateContext.getState(ctrl.listenId, handler);
            handlers.push({ id: ctrl.listenId, handler });
        }

        return () => {
            for (const h of handlers) {
                stateContext.removeState(h.id, h.handler);
            }
            statesRef.current = {};
        };
    }, [lightControls, stateContext]);

    if (lightControls.length === 0) {
        return null;
    }

    const someOn = onCount > 0;

    const handleToggle = (e: React.MouseEvent): void => {
        e.stopPropagation();
        const newState = !someOn;
        const socket = stateContext.getSocket();
        for (const ctrl of lightControls) {
            void socket.setState(ctrl.setId, newState);
        }
    };

    return (
        <Tooltip
            title={someOn ? I18n.t('wm_Turn all off') : I18n.t('wm_Turn all on')}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            <IconButton
                onClick={handleToggle}
                size="small"
                sx={{ ml: 'auto', p: 0.5 }}
            >
                {someOn ? (
                    <Lightbulb sx={{ fontSize: 20, color: 'warning.main' }} />
                ) : (
                    <LightbulbOutlined sx={{ fontSize: 20, color: 'text.disabled' }} />
                )}
            </IconButton>
        </Tooltip>
    );
}

// --- Grouped content: renders subcategories + collapsible widget groups ---
// Uses a single DndContext so widgets can be dragged between groups.

function GroupedContent(props: {
    category: Category;
    groups: WidgetGroup[];
    canDrag: boolean;
    categoryId: string;
    onGroupsChange?: (categoryId: string, groups: WidgetGroup[]) => void;
    onMoveWidgetToCategory?: (widgetId: string, targetCategoryId: string) => void;
    widgetSettings: Record<string, WidgetSettingsBase>;
    configMode?: boolean;
    onToggleFavorite?: (widgetId: string) => void;
    /** Bumped by parent on expand-all/collapse-all to trigger re-sync from localStorage. */
    collapseVersion?: number;
}): React.JSX.Element {
    const {
        category,
        groups,
        canDrag,
        categoryId,
        onGroupsChange,
        onMoveWidgetToCategory,
        widgetSettings,
        configMode,
        onToggleFavorite,
        collapseVersion,
    } = props;
    const allItems = category.getOrderedItems();
    const itemMap = useMemo(() => {
        const map = new Map<string, OrderedItem>();
        for (const item of allItems) {
            map.set(item.id, item);
        }
        return map;
    }, [allItems]);

    const categoryItems = allItems.filter(i => i.type === 'category');

    const [activeId, setActiveId] = useState<string | null>(null);
    const [dropCategoryId, setDropCategoryId] = useState<string | null>(null);
    const dropCategoryRef = useRef<string | null>(null);
    dropCategoryRef.current = dropCategoryId;

    // Keep a live copy of groups for cross-group moves during drag. Collapsed state is read
    // from localStorage (not the object), so we layer it on top of incoming groups here.
    const [liveGroups, setLiveGroups] = useState(() => applyCollapsedFromStorage(categoryId, groups));
    const prevGroupsRef = useRef(groups);
    if (prevGroupsRef.current !== groups) {
        prevGroupsRef.current = groups;
        setLiveGroups(applyCollapsedFromStorage(categoryId, groups));
    }
    const liveGroupsRef = useRef(liveGroups);
    liveGroupsRef.current = liveGroups;

    // Re-sync collapsed state from localStorage when parent signals expand-all / collapse-all.
    // The version is bumped by the parent; the groups data itself does not change.
    const lastCollapseVersionRef = useRef(collapseVersion);
    if (collapseVersion !== undefined && lastCollapseVersionRef.current !== collapseVersion) {
        lastCollapseVersionRef.current = collapseVersion;
        setLiveGroups(prev => applyCollapsedFromStorage(categoryId, prev));
    }

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    );

    // Collapsed state is persisted in localStorage, not in the object. We update liveGroups
    // locally and skip onGroupsChange so the object is not written for this UI-only preference.
    const handleToggleCollapse = (groupId: string): void => {
        const target = liveGroupsRef.current.find(g => g.id === groupId);
        const newCollapsed = !target?.collapsed;
        setGroupCollapsed(categoryId, groupId, newCollapsed);
        setLiveGroups(prev => prev.map(g => (g.id === groupId ? { ...g, collapsed: newCollapsed } : g)));
    };

    // Collect any widgets not in any group
    const groupedIds = new Set(liveGroups.flatMap(g => g.widgetIds));
    const ungrouped = allItems.filter(i => i.type !== 'category' && !groupedIds.has(i.id));

    // Same guard as in `SortableGrid`: a move to another group reflows the layout, and moving
    // again before it settled flips the widget between the groups until React aborts (#185)
    const reorderLockRef = useRef(false);
    const lockReorder = useCallback((): void => {
        reorderLockRef.current = true;
        requestAnimationFrame(() => {
            reorderLockRef.current = false;
        });
    }, []);

    const handleDragStart = useCallback((event: DragStartEvent) => {
        setActiveId(String(event.active.id));
        setDropCategoryId(null);
    }, []);

    const handleDragOver = useCallback(
        (event: DragOverEvent) => {
            const { active, over } = event;
            if (!over || active.id === over.id) {
                return;
            }
            const overId = String(over.id);
            const activeIdStr = String(active.id);

            // Check if hovering over a droppable category tile. Skip when:
            //   - the target is the virtual Favorites tile (no real parent to move into), or
            //   - the active item is itself a category (Favorites or otherwise — categories
            //     are reordered, never re-parented via drag).
            const activeIsCategory = itemMap.get(activeIdStr)?.type === 'category';
            if (
                overId.startsWith('drop-cat:') &&
                !activeIsCategory &&
                overId !== 'drop-cat:__favorites__' &&
                onMoveWidgetToCategory
            ) {
                setDropCategoryId(overId.replace('drop-cat:', ''));
                return;
            }
            setDropCategoryId(null);
            if (reorderLockRef.current) {
                return;
            }

            // Find which groups the active and over items belong to
            const currentGroups = liveGroupsRef.current;
            const activeGroup = findWidgetGroup(currentGroups, activeIdStr);
            const overGroup = findWidgetGroup(currentGroups, overId);

            if (activeGroup && overGroup && activeGroup !== overGroup) {
                // Cross-group move: move widget to target group
                const moved = moveWidgetToGroup(currentGroups, activeIdStr, overGroup);
                // Insert at the position of the over item
                const targetGroup = moved.find(g => g.id === overGroup);
                if (targetGroup) {
                    const overIdx = targetGroup.widgetIds.indexOf(overId);
                    const activeIdx = targetGroup.widgetIds.indexOf(activeIdStr);
                    if (overIdx >= 0 && activeIdx >= 0 && overIdx !== activeIdx) {
                        targetGroup.widgetIds = arrayMove(targetGroup.widgetIds, activeIdx, overIdx);
                    }
                }
                lockReorder();
                setLiveGroups(moved);
            } else if (activeGroup && activeGroup === overGroup) {
                // Within same group: reorder
                lockReorder();
                setLiveGroups(prev =>
                    prev.map(g => {
                        if (g.id !== activeGroup) {
                            return g;
                        }
                        const oldIdx = g.widgetIds.indexOf(activeIdStr);
                        const newIdx = g.widgetIds.indexOf(overId);
                        if (oldIdx < 0 || newIdx < 0) {
                            return g;
                        }
                        return { ...g, widgetIds: arrayMove(g.widgetIds, oldIdx, newIdx) };
                    }),
                );
            }
        },
        [itemMap, onMoveWidgetToCategory, lockReorder],
    );

    const handleDragEnd = useCallback(
        (event: DragEndEvent) => {
            setActiveId(null);
            const currentDrop = dropCategoryRef.current;
            setDropCategoryId(null);
            if (currentDrop && onMoveWidgetToCategory) {
                onMoveWidgetToCategory(String(event.active.id), currentDrop);
                return;
            }
            // Persist the updated groups
            if (onGroupsChange) {
                onGroupsChange(categoryId, liveGroupsRef.current);
            }
        },
        [categoryId, onGroupsChange, onMoveWidgetToCategory],
    );

    const handleDragCancel = useCallback(() => {
        setActiveId(null);
        setDropCategoryId(null);
        setLiveGroups(prevGroupsRef.current);
    }, []);

    // Render active item overlay
    const activeItem = activeId ? itemMap.get(activeId) : null;
    const renderOverlayContent = (item: OrderedItem): React.ReactNode => {
        if (item.type === 'widget') {
            return category.renderWidget(item.data as WidgetInfo);
        }
        return category.renderCustomWidget(item.data as CustomWidgetBase);
    };

    const showCatDropTargets = !!activeId && !!onMoveWidgetToCategory;
    const parentCategoryId = category.props.category.parent ? String(category.props.category.parent) : null;

    const groupContent = (
        <>
            {/* Sub-categories */}
            {categoryItems.length > 0 ? (
                <Box
                    sx={{
                        display: 'grid',
                        gridTemplateColumns:
                            categoryItems.length > 1 ? category.categoryGridColumns : category.gridColumns,
                        gridAutoFlow: 'dense',
                        gap: 1.5,
                        // Position of each tile for the staggered entrance of the Aura themes
                        ...AURA_STAGGER,
                        mb: 2,
                    }}
                >
                    {categoryItems.map(item => (
                        <div
                            key={item.id}
                            style={categoryItems.length > 1 ? undefined : { gridColumn: '1 / -1' }}
                        >
                            {category.renderCategoryTile(item.data as CategoryInfo)}
                        </div>
                    ))}
                </Box>
            ) : null}

            {/* Droppable category tiles when dragging */}
            {showCatDropTargets ? (
                <Box sx={{ mb: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {/* Parent category as drop target */}
                    {parentCategoryId ? (
                        <DroppableCategoryTile
                            key="drop-parent"
                            id={parentCategoryId}
                        >
                            <Box
                                sx={theme => ({
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1,
                                    p: 1.5,
                                    borderRadius: '16px',
                                    backgroundColor:
                                        theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
                                    borderLeft: `3px solid ${theme.palette.info.main}`,
                                })}
                            >
                                <ArrowBack sx={{ fontSize: 20, color: 'info.main' }} />
                                <Typography
                                    variant="body2"
                                    sx={{ fontWeight: 600, color: 'info.main' }}
                                >
                                    {I18n.t('wm_Move to parent')}
                                </Typography>
                            </Box>
                        </DroppableCategoryTile>
                    ) : null}
                    {categoryItems.map(item => (
                        <DroppableCategoryTile
                            key={`drop-${item.id}`}
                            id={item.id}
                        >
                            {category.renderCategoryTile(item.data as CategoryInfo)}
                        </DroppableCategoryTile>
                    ))}
                </Box>
            ) : null}

            {/* Groups */}
            {liveGroups.map(group => {
                const groupItems = group.widgetIds.map(id => itemMap.get(id)).filter(Boolean) as OrderedItem[];
                if (groupItems.length === 0) {
                    return null;
                }

                return (
                    <Box
                        key={group.id}
                        sx={{
                            mb: 1.5,
                            ...(!configMode &&
                                !group.collapsed && {
                                    '&:not(:has([class^="widget-"]))': { display: 'none' },
                                }),
                        }}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', mb: group.collapsed ? 0 : 0.5 }}>
                            <ButtonBase
                                onClick={() => handleToggleCollapse(group.id)}
                                sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 0.5,
                                    flex: 1,
                                    justifyContent: 'flex-start',
                                    py: 0.5,
                                    px: 1,
                                    borderRadius: 1,
                                }}
                            >
                                <ExpandMore
                                    sx={{
                                        fontSize: 18,
                                        color: 'text.secondary',
                                        transform: group.collapsed ? 'rotate(-90deg)' : 'rotate(0)',
                                        transition: 'transform 0.2s',
                                    }}
                                />
                                {(() => {
                                    const icon = getGroupIcon(group.id);
                                    return icon
                                        ? React.cloneElement(icon, { sx: { fontSize: 18, color: 'text.secondary' } })
                                        : null;
                                })()}
                                <Typography
                                    variant="subtitle2"
                                    sx={{ fontWeight: 600, color: 'text.secondary' }}
                                >
                                    {I18n.t(group.name)}
                                </Typography>
                                <Typography
                                    variant="caption"
                                    sx={{ ml: 0.5, opacity: 0.5, color: 'text.secondary' }}
                                >
                                    ({groupItems.length})
                                </Typography>
                            </ButtonBase>
                            {group.id === 'lights' ? (
                                <LightsGroupControl
                                    widgetIds={group.widgetIds}
                                    widgets={category.props.widgets}
                                    stateContext={category.props.stateContext}
                                    widgetSettings={widgetSettings}
                                />
                            ) : null}
                        </Box>
                        {/* The widgets slide out from under the header; a closed group is still unmounted */}
                        <Collapse
                            in={!group.collapsed}
                            timeout={200}
                            unmountOnExit
                        >
                            <GroupSortableGrid
                                category={category}
                                items={groupItems}
                                activeId={activeId}
                                dropCategoryId={dropCategoryId}
                                canDrag={canDrag}
                                widgetSettings={widgetSettings}
                                onToggleFavorite={onToggleFavorite}
                            />
                        </Collapse>
                    </Box>
                );
            })}

            {/* Ungrouped widgets */}
            {ungrouped.length > 0 ? (
                <Box sx={{ mb: 1.5 }}>
                    <Typography
                        variant="subtitle2"
                        sx={{ fontWeight: 600, color: 'text.secondary', px: 1, py: 0.5 }}
                    >
                        {I18n.t('wm_group_Other')}
                    </Typography>
                    <GroupSortableGrid
                        category={category}
                        items={ungrouped}
                        activeId={activeId}
                        dropCategoryId={dropCategoryId}
                        canDrag={canDrag}
                        widgetSettings={widgetSettings}
                        onToggleFavorite={onToggleFavorite}
                    />
                </Box>
            ) : null}
        </>
    );

    if (!canDrag) {
        return groupContent;
    }

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
        >
            {groupContent}
            <DragOverlay dropAnimation={null}>
                {activeItem ? <Box sx={DRAG_OVERLAY_SX}>{renderOverlayContent(activeItem)}</Box> : null}
            </DragOverlay>
        </DndContext>
    );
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
            category.id === '__root__' ? 'ioBroker' : category.id.toString().split('.').pop() || '';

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

        // Restore scroll position (next frame so DOM is ready)
        requestAnimationFrame(() => this.restoreScrollPosition());

        // Listen for widget scale changes from settings dialog
        window.addEventListener('wm_widgetScaleChanged', this.onWidgetScaleChanged);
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

    private subscribeWidgetsForStatus(widgets: WidgetInfo[], categoryId?: string): void {
        // Climate devices also provide room values, but dedicated sensors have priority ("first sensor"),
        // so process the climate devices last.
        const isClimate = (w: WidgetInfo): boolean =>
            w.control?.type === Types.thermostat || w.control?.type === Types.airCondition;
        const sortedWidgets = [...widgets.filter(w => !isClimate(w)), ...widgets.filter(isClimate)];

        for (const w of sortedWidgets) {
            const type = w.control?.type;
            if (!type) {
                continue;
            }
            const wName = this.getWidgetName(w);

            // Power can live in ANY state of a widget (e.g. a socket/light that also exposes a
            // power-measurement state), so scan every state for an active-power role — not just
            // ACTUAL. Each matching state becomes its own selectable power source. Run this first
            // so a power state is claimed as 'power' before the sensor fallback below subscribes it.
            for (const st of w.control.states) {
                const stRole = typeof st.stateRole === 'string' ? st.stateRole : '';
                if (
                    st.id &&
                    stRole &&
                    POWER_ROLE_PATTERN.test(stRole) &&
                    !NON_WATT_POWER_PATTERN.test(stRole) &&
                    !this.statusSubs.some(s => s.stateId === st.id && s.categoryId === categoryId)
                ) {
                    this.statusSubs.push({
                        stateId: st.id,
                        role: 'power',
                        widgetName: wName,
                        unit: typeof st.unit === 'string' ? st.unit : undefined,
                        categoryId,
                    });
                    this.props.stateContext.getState(st.id, this.onStatusChange);
                }
            }

            let role: StatusRole | null = null;
            if (type === Types.temperature) {
                role = 'temperature';
            } else if (type === Types.humidity) {
                role = 'humidity';
            } else if (type === Types.motion) {
                role = 'motion';
            } else if (type === Types.presence) {
                role = 'presence';
            } else if (type === Types.window || type === Types.windowTilt) {
                role = 'window';
            } else if (type === Types.door) {
                role = 'door';
            }
            if (role) {
                const actual = w.control.states.find(s => s.name === 'ACTUAL');
                if (actual?.id && !this.statusSubs.some(s => s.stateId === actual.id && s.categoryId === categoryId)) {
                    const isOpening = role === 'window' || role === 'door';
                    this.statusSubs.push({
                        stateId: actual.id,
                        role,
                        widgetName: wName,
                        widgetIcon: isOpening ? (typeof w.icon === 'string' ? w.icon : undefined) : undefined,
                        widgetId: isOpening ? String(w.id) : undefined,
                        categoryId,
                    });
                    this.props.stateContext.getState(actual.id, this.onStatusChange);
                }

                // Temperature sensor may have a SECOND state with humidity
                if (type === Types.temperature) {
                    const second = w.control.states.find(s => s.name === 'SECOND');
                    if (
                        second?.id &&
                        !this.statusSubs.some(s => s.stateId === second.id && s.categoryId === categoryId)
                    ) {
                        this.statusSubs.push({ stateId: second.id, role: 'humidity', widgetName: wName, categoryId });
                        this.props.stateContext.getState(second.id, this.onStatusChange);
                    }
                }
            } else {
                // Subscribe ACTUAL/SET state for all other alarm/sensor widget types
                // so that renderWidgetIconPreviews can determine active state
                const sensorState =
                    w.control.states.find(s => s.name === 'ACTUAL') ||
                    w.control.states.find(s => s.name === 'SET') ||
                    w.control.states.find(s => s.name === 'ON');
                if (
                    sensorState?.id &&
                    !this.statusSubs.some(s => s.stateId === sensorState.id && s.categoryId === categoryId)
                ) {
                    this.statusSubs.push({
                        stateId: sensorState.id,
                        // Only the measured temperature is a room value, never the set point
                        role: isClimate(w) && sensorState.name === 'ACTUAL' ? 'temperature' : 'sensor',
                        widgetName: wName,
                        widgetId: String(w.id),
                        categoryId,
                    });
                    this.props.stateContext.getState(sensorState.id, this.onStatusChange);
                }

                // Thermostats and air conditioners may also measure the humidity
                if (isClimate(w)) {
                    const humidity = w.control.states.find(s => s.name === 'HUMIDITY');
                    if (
                        humidity?.id &&
                        !this.statusSubs.some(s => s.stateId === humidity.id && s.categoryId === categoryId)
                    ) {
                        this.statusSubs.push({ stateId: humidity.id, role: 'humidity', widgetName: wName, categoryId });
                        this.props.stateContext.getState(humidity.id, this.onStatusChange);
                    }
                }
            }

            // Lights: whether they are on, for "3 lights on" in the state of the place. An extra
            // subscription next to the 'sensor' one above, which the icon previews read.
            if (LIGHT_TYPES.includes(type)) {
                let onState: { id?: string } | undefined;
                for (const name of LIGHT_ON_STATES) {
                    onState = w.control.states.find(s => s.name === name && s.id);
                    if (onState) {
                        break;
                    }
                }
                if (
                    onState?.id &&
                    !this.statusSubs.some(
                        s => s.stateId === onState.id && s.categoryId === categoryId && s.role === 'light',
                    )
                ) {
                    this.statusSubs.push({ stateId: onState.id, role: 'light', widgetName: wName, categoryId });
                    this.props.stateContext.getState(onState.id, this.onStatusChange);
                }
            }

            // Subscribe to battery indicators for ALL widget types
            const lowbatState = w.control.states.find(s => s.name === 'LOWBAT');
            if (
                lowbatState?.id &&
                !this.statusSubs.some(s => s.stateId === lowbatState.id && s.categoryId === categoryId)
            ) {
                this.statusSubs.push({ stateId: lowbatState.id, role: 'lowbat', widgetName: wName, categoryId });
                this.props.stateContext.getState(lowbatState.id, this.onStatusChange);
            }
            const batteryState = w.control.states.find(s => s.name === 'BATTERY');
            if (
                batteryState?.id &&
                !this.statusSubs.some(s => s.stateId === batteryState.id && s.categoryId === categoryId)
            ) {
                this.statusSubs.push({ stateId: batteryState.id, role: 'battery', widgetName: wName, categoryId });
                this.props.stateContext.getState(batteryState.id, this.onStatusChange);
            }
        }
    }

    private subscribeCategoryStatus(): void {
        this.statusSubs = [];
        this.statusValues = {};

        // Subscribe for current category's own widgets (no categoryId tag)
        const currentWidgets = this.props.widgets.filter(w => w.parent === this.props.category.id);
        this.subscribeWidgetsForStatus(currentWidgets);

        // Subscribe for each subcategory's widgets (tagged with subcategory ID)
        for (const subCat of this.subCategories) {
            const subWidgets = this.props.widgets.filter(w => w.parent === subCat.id);
            this.subscribeWidgetsForStatus(subWidgets, String(subCat.id));
        }
    }

    private onStatusChange = (id: string, state: ioBroker.State): void => {
        // state can be null at runtime when ioBroker deletes a state
        this.statusValues[id] = (state as ioBroker.State | null)?.val ?? null;
        this.recalcCategoryStatus();
    };

    private static toOpeningState(val: ioBroker.StateValue): OpeningState {
        if (typeof val === 'number') {
            // value.window: 0=CLOSED, 1=TILTED, 2=OPEN
            if (val === 1) {
                return 1;
            }
            return val ? 2 : 0;
        }
        // sensor.window boolean: true = OPEN, false = CLOSED
        return val ? 2 : 0;
    }

    /** Normalize a power state value to watts using its unit (kW-style -> *1000). */
    private static normalizeWatts(val: ioBroker.StateValue, unit?: string): number | null {
        if (val == null) {
            return null;
        }
        const n = Number(val);
        if (isNaN(n)) {
            return null;
        }
        return /kw/i.test(unit || '') ? n * 1000 : n;
    }

    /** Format a watt value as "850 W" or "1.4 kW" (auto switch at 1000 W). */
    private static formatPower(watts: number, isFloatComma?: boolean): string {
        return Math.abs(watts) >= 1000
            ? `${formatFloat(watts / 1000, 1, isFloatComma)} kW`
            : `${formatFloat(watts, 0, isFloatComma)} W`;
    }

    /**
     * Resolve a scalar metric (temperature/humidity) honoring the per-category source:
     *  - a concrete stateId (still present) -> that state's value
     *  - 'avg' -> mean of all non-null values
     *  - 'first'/undefined/stale id -> first non-null value
     */
    private static resolveScalar(
        subs: StatusSubscription[],
        values: Record<string, ioBroker.StateValue>,
        source?: string,
    ): number | null {
        if (source && source !== 'first' && source !== 'avg' && subs.some(s => s.stateId === source)) {
            const n = Number(values[source]);
            return values[source] != null && !isNaN(n) ? n : null;
        }
        const nums: number[] = [];
        for (const sub of subs) {
            const val = values[sub.stateId];
            if (val == null) {
                continue;
            }
            const n = Number(val);
            if (!isNaN(n)) {
                nums.push(n);
            }
        }
        if (!nums.length) {
            return null;
        }
        if (source === 'avg') {
            return nums.reduce((a, b) => a + b, 0) / nums.length;
        }
        return nums[0];
    }

    /**
     * Resolve the power room value (in watts) honoring the per-category source:
     *  - a concrete stateId (still present) -> that consumer's value
     *  - 'sum'/undefined/stale id -> sum of all detected consumers
     */
    private static resolvePower(
        subs: StatusSubscription[],
        values: Record<string, ioBroker.StateValue>,
        source?: string,
    ): number | null {
        if (source && source !== 'sum') {
            const sub = subs.find(s => s.stateId === source);
            if (sub) {
                return Category.normalizeWatts(values[sub.stateId], sub.unit);
            }
        }
        let total: number | null = null;
        for (const sub of subs) {
            const w = Category.normalizeWatts(values[sub.stateId], sub.unit);
            if (w != null) {
                total = (total ?? 0) + w;
            }
        }
        return total;
    }

    private static computeStatus(
        subs: StatusSubscription[],
        values: Record<string, ioBroker.StateValue>,
        sources?: { power?: string; temperature?: string; humidity?: string },
    ): CategoryStatus {
        // 'hidden' source => the metric badge is suppressed for this category.
        const temperature =
            sources?.temperature === 'hidden'
                ? null
                : Category.resolveScalar(
                      subs.filter(s => s.role === 'temperature'),
                      values,
                      sources?.temperature,
                  );
        const humidity =
            sources?.humidity === 'hidden'
                ? null
                : Category.resolveScalar(
                      subs.filter(s => s.role === 'humidity'),
                      values,
                      sources?.humidity,
                  );
        const power =
            sources?.power === 'hidden'
                ? null
                : Category.resolvePower(
                      subs.filter(s => s.role === 'power'),
                      values,
                      sources?.power,
                  );

        let motionActive = false;
        let presenceActive = false;
        const openings: OpeningSensor[] = [];
        const lowBatteryDevices: LowBatteryDevice[] = [];
        // Track which device names already flagged as low battery (avoid duplicates from LOWBAT + BATTERY)
        const lowBatNames = new Set<string>();
        const lightsOn: string[] = [];

        for (const sub of subs) {
            const val = values[sub.stateId];
            switch (sub.role) {
                case 'motion':
                    if (val) {
                        motionActive = true;
                    }
                    break;
                case 'presence':
                    if (val) {
                        presenceActive = true;
                    }
                    break;
                case 'window':
                case 'door':
                    openings.push({
                        stateId: sub.stateId,
                        kind: sub.role === 'door' ? 'door' : 'window',
                        name: sub.widgetName || '',
                        state: val != null ? Category.toOpeningState(val) : 0,
                        icon: sub.widgetIcon,
                        widgetId: sub.widgetId,
                    });
                    break;
                case 'light':
                    // Boolean on/off, or a brightness above 0
                    if (val === true || (typeof val === 'number' && val > 0) || val === 'true') {
                        lightsOn.push(sub.widgetName || sub.stateId);
                    }
                    break;
                case 'lowbat':
                    if (val && sub.widgetName && !lowBatNames.has(sub.widgetName)) {
                        lowBatNames.add(sub.widgetName);
                        lowBatteryDevices.push({ name: sub.widgetName, level: null });
                    }
                    break;
                case 'battery': {
                    const level = val != null ? Number(val) : null;
                    if (
                        level != null &&
                        !isNaN(level) &&
                        level < 30 &&
                        sub.widgetName &&
                        !lowBatNames.has(sub.widgetName)
                    ) {
                        lowBatNames.add(sub.widgetName);
                        lowBatteryDevices.push({ name: sub.widgetName, level: Math.round(level) });
                    }
                    break;
                }
            }
        }

        return { temperature, power, humidity, motionActive, presenceActive, openings, lowBatteryDevices, lightsOn };
    }

    /** Extract the per-metric room-value source settings for a category. */
    private statusSources(categoryId: string): { power?: string; temperature?: string; humidity?: string } {
        const cs = this.props.categorySettings[categoryId];
        return { power: cs?.powerSource, temperature: cs?.temperatureSource, humidity: cs?.humiditySource };
    }

    /**
     * Collect the detected room-value candidates (power/temperature/humidity) for a category,
     * used to populate the selectors in the category settings dialog.
     * `categoryId === this.props.category.id` -> the current category's own subs (no categoryId).
     */
    getStatusCandidates(categoryId: string): StatusCandidates {
        const ownId = String(this.props.category.id);
        const relevant = this.statusSubs.filter(s =>
            categoryId === ownId ? !s.categoryId : s.categoryId === categoryId,
        );
        const collect = (roleName: StatusRole): StatusCandidate[] => {
            const out: StatusCandidate[] = [];
            const seen = new Set<string>();
            for (const s of relevant) {
                if (s.role === roleName && !seen.has(s.stateId)) {
                    seen.add(s.stateId);
                    out.push({ id: s.stateId, label: s.widgetName || s.stateId.split('.').pop() || s.stateId });
                }
            }
            return out;
        };
        return { power: collect('power'), temperature: collect('temperature'), humidity: collect('humidity') };
    }

    private recalcCategoryStatus(): void {
        // Compute status for the current category (subs without categoryId)
        const currentSubs = this.statusSubs.filter(s => !s.categoryId);
        const categoryStatus = Category.computeStatus(
            currentSubs,
            this.statusValues,
            this.statusSources(String(this.props.category.id)),
        );

        // Compute status for each subcategory
        const subCategoryStatuses: Record<string, CategoryStatus> = {};
        const catIds = new Set(this.statusSubs.map(s => s.categoryId).filter(Boolean) as string[]);
        for (const catId of catIds) {
            const catSubs = this.statusSubs.filter(s => s.categoryId === catId);
            subCategoryStatuses[catId] = Category.computeStatus(catSubs, this.statusValues, this.statusSources(catId));
        }

        this.setState({ categoryStatus, subCategoryStatuses });
    }

    onNameChange = (
        id: string,
        property: string,
        value: string | boolean | number | ioBroker.StringOrTranslated,
    ): void => {
        const text = this.getText(typeof value === 'boolean' || typeof value === 'number' ? String(value) : value);
        const struct = this.props.category.name as { objectId: string; property: string };
        let changed = false;
        if (this.props.category.name && typeof this.props.category.name === 'object' && struct.objectId) {
            if (
                struct.objectId === id &&
                struct.property === property &&
                text !== this.internalValues.names[this.props.category.id]
            ) {
                this.internalValues.names[this.props.category.id] = text;
                changed = true;
            }
        }

        this.subCategories.forEach(c => {
            if (c.name && typeof c.name === 'object') {
                const struct = c.name as { objectId: string; property: string };
                if (
                    struct.objectId === id &&
                    struct.property === property &&
                    text !== this.internalValues.names[c.id]
                ) {
                    this.internalValues.names[c.id] = text;
                    changed = true;
                }
            }
        });

        if (changed) {
            this.setState({ names: this.internalValues.names });
        }
    };

    onColorChange = (id: string, state: ioBroker.State): void => {
        let changed = false;

        if (this.props.category.color && typeof this.props.category.color === 'object') {
            const struct = this.props.category.color as { stateId?: string; mapping?: Record<string | number, string> };
            if (struct.stateId === id) {
                let color = '';
                if (struct.mapping && struct.mapping[state.val as string]) {
                    color = struct.mapping[state.val as string];
                } else if (state.val !== undefined && state.val !== null) {
                    color = (state.val as string) || '';
                }
                if (color !== this.internalValues.colors[this.props.category.id]) {
                    this.internalValues.colors[this.props.category.id] = color;
                    changed = true;
                }
            }
        }

        this.subCategories.forEach(c => {
            if (c.color && typeof c.color === 'object') {
                const struct = c.color as { stateId?: string; mapping?: Record<string | number, string> };
                if (struct.stateId === id) {
                    let color = '';
                    if (struct.mapping && struct.mapping[state.val as string]) {
                        color = struct.mapping[state.val as string];
                    } else if (state.val !== undefined && state.val !== null) {
                        color = (state.val as string) || '';
                    }
                    if (color !== this.internalValues.colors[c.id]) {
                        this.internalValues.colors[c.id] = color;
                        changed = true;
                    }
                }
            }
        });

        if (changed) {
            this.setState({ colors: this.internalValues.colors });
        }
    };

    onIconChange = (id: string, state: ioBroker.State): void => {
        let changed = false;

        if (this.props.category.icon && typeof this.props.category.icon === 'object') {
            const struct = this.props.category.icon as { stateId?: string; mapping?: Record<string | number, string> };
            if (struct.stateId === id) {
                let iconValue = '';
                if (struct.mapping?.[state.val as string]) {
                    iconValue = struct.mapping[state.val as string];
                } else if (state.val !== undefined && state.val !== null) {
                    iconValue = (state.val as string) || '';
                }
                if (iconValue !== this.internalValues.icons[this.props.category.id]) {
                    this.internalValues.icons[this.props.category.id] = iconValue;
                    changed = true;
                }
            }
        }

        this.subCategories.forEach(c => {
            if (c.icon && typeof c.icon === 'object') {
                const struct = c.icon as { stateId?: string; mapping?: Record<string | number, string> };
                if (struct.stateId === id) {
                    let iconValue = '';
                    if (struct.mapping && struct.mapping[state.val as string]) {
                        iconValue = struct.mapping[state.val as string];
                    } else if (state.val !== undefined && state.val !== null) {
                        iconValue = (state.val as string) || '';
                    }
                    if (iconValue !== this.internalValues.icons[c.id]) {
                        this.internalValues.icons[c.id] = iconValue;
                        changed = true;
                    }
                }
            }
        });

        if (changed) {
            this.setState({ icons: this.internalValues.icons });
        }
    };

    // --- Ordered items for grid ---

    getOrderedItems(): Array<{
        type: 'category' | 'widget' | 'custom';
        id: string;
        data: CategoryInfo | WidgetInfo | CustomWidgetBase;
    }> {
        const categoryId = String(this.props.category.id);
        const catSettings = this.props.categorySettings[categoryId];
        const customWidgets = catSettings?.customWidgets || [];
        const order = catSettings?.widgetOrder;
        const acl = this.context;

        const items: Array<{
            type: 'category' | 'widget' | 'custom';
            id: string;
            data: CategoryInfo | WidgetInfo | CustomWidgetBase;
        }> = [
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
                .filter(cw => acl.widgetLevel(cw.acl, categoryId) !== 'hidden')
                .map(cw => ({ type: 'custom' as const, id: cw.id, data: cw })),
        ];

        if (!order?.length) {
            return items;
        }

        const orderMap = new Map(order.map((id, idx) => [id, idx]));
        const ordered = items.filter(i => orderMap.has(i.id)).sort((a, b) => orderMap.get(a.id)! - orderMap.get(b.id)!);
        const unordered = items.filter(i => !orderMap.has(i.id));
        return [...ordered, ...unordered];
    }

    getText(text: ioBroker.StringOrTranslated): string {
        if (typeof text === 'object') {
            return text[this.props.stateContext.language] || text.en;
        }

        return text;
    }

    static getWidgetComponent(
        type?: Types,
        states?: DevicesDetectorState[],
    ): typeof WidgetGeneric<any, any> | undefined {
        let Widget: typeof WidgetGeneric<any, any> | undefined;
        if (type === Types.socket) {
            Widget = WidgetSwitch;
        } else if (type === Types.light) {
            Widget = WidgetLight;
        } else if (type === Types.dimmer) {
            Widget = WidgetDimmer;
        } else if (type === Types.temperature) {
            Widget = WidgetTemperature;
        } else if (type === Types.motion) {
            Widget = WidgetMotion;
        } else if (type === Types.presence) {
            Widget = WidgetPresenceSensor;
        } else if (type === Types.window || type === Types.windowTilt) {
            Widget = WidgetWindow;
        } else if (type === Types.gate) {
            Widget = WidgetGate;
        } else if (type === Types.blind) {
            Widget = WidgetBlind;
        } else if (type === Types.blindButtons) {
            Widget = WidgetBlindButtons;
        } else if (type === Types.button) {
            Widget = WidgetButton;
        } else if (type === Types.buttonSensor) {
            Widget = WidgetButtonSensor;
        } else if (type === Types.camera) {
            Widget = WidgetCamera;
        } else if (type === Types.vacuumCleaner) {
            Widget = WidgetVacuumCleaner;
        } else if (type === Types.contact) {
            Widget = WidgetContact;
        } else if (type === Types.coAlarm) {
            Widget = WidgetCoAlarm;
        } else if (type === Types.pressure) {
            Widget = WidgetPressure;
        } else if (type === Types.flow) {
            Widget = WidgetFlow;
        } else if (type === Types.electricity) {
            Widget = WidgetElectricity;
        } else if (type === Types.airQuality) {
            Widget = WidgetAirQuality;
        } else if (type === Types.lock) {
            Widget = WidgetLock;
        } else if (type === Types.door) {
            Widget = WidgetDoor;
        } else if (type === Types.floodAlarm) {
            Widget = WidgetFloodAlarm;
        } else if (type === Types.fireAlarm) {
            Widget = WidgetFireAlarm;
        } else if (type === Types.humidity) {
            Widget = WidgetHumidity;
        } else if (type === Types.illuminance) {
            Widget = WidgetIlluminance;
        } else if (type === Types.thermostat) {
            Widget = WidgetThermostat;
        } else if (type === Types.airCondition) {
            Widget = WidgetAirCondition;
        } else if (type === Types.fan) {
            Widget = WidgetFan;
        } else if (type === Types.airPurifier) {
            Widget = WidgetAirPurifier;
        } else if (type === Types.pump) {
            Widget = WidgetPump;
        } else if (type === Types.warning) {
            Widget = WidgetWarning;
        } else if (type === Types.volume || type === Types.volumeGroup) {
            Widget = WidgetVolume;
        } else if (type === Types.media) {
            Widget = WidgetMediaPlayer;
        } else if (type === Types.tv) {
            Widget = WidgetTv;
        } else if (type === Types.fillLevel) {
            Widget = WidgetTank;
        } else if (type === Types.slider || type === Types.percentage || type === Types.modeSelect) {
            // With `common.states` the slider is a mode selector, and a `modeSelect` always has them
            Widget = WidgetSlider;
        } else if (
            type === Types.info &&
            states?.some(s => s.name === 'ACTUAL' && /value\.fill|level\.tank|tank/i.test(s.stateRole || ''))
        ) {
            Widget = WidgetTank;
        } else if (type === Types.image) {
            Widget = WidgetImage;
        } else if (type === Types.info) {
            Widget = WidgetInfoWidget;
        } else if (type === Types.location || type === Types.locationOne) {
            Widget = WidgetLocation;
        } else if (type === Types.weatherCurrent) {
            Widget = WidgetWeatherCurrent;
        } else if (type === Types.weatherForecast) {
            Widget = WidgetWeatherForecast;
        } else if (
            type === Types.rgbSingle ||
            type === Types.rgbwSingle ||
            type === Types.rgb ||
            type === Types.hue ||
            type === Types.cie ||
            type === Types.ct
        ) {
            Widget = WidgetColorLight;
        }

        return Widget;
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderWidget(widget: WidgetInfo): React.JSX.Element {
        const Widget = Category.getWidgetComponent(widget.control?.type, widget.control?.states);
        if (!Widget) {
            const settings = this.props.widgetSettings[String(widget.id)];
            const size = settings?.size || '1x1';
            const typeName = widget.control?.type || '?';

            return (
                <Box
                    key={widget.id}
                    id={String(widget.id)}
                    sx={theme => ({
                        position: 'relative',
                        ...(size === '2x0.5'
                            ? { gridColumn: 'span 2', height: 80 }
                            : size === '1x0.5'
                              ? { height: 80 }
                              : size === '2x1'
                                ? { gridColumn: 'span 2', aspectRatio: '2' }
                                : { aspectRatio: '1' }),
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 1,
                        p: 2,
                        borderRadius: 3,
                        border: '2px dashed',
                        borderColor: 'error.main',
                        backgroundColor: alpha(theme.palette.error.main, 0.08),
                        textAlign: 'center',
                        overflow: 'hidden',
                    })}
                >
                    {/* The cross draws itself and shakes once */}
                    <IconResult
                        type="error"
                        fontSize={32}
                        style={{ opacity: 0.7 }}
                    />
                    <Typography
                        variant="caption"
                        sx={{ color: 'error.main', fontWeight: 500, lineHeight: 1.3 }}
                    >
                        {I18n.t('wm_Widget type not supported').replace('%s', typeName)}
                    </Typography>
                    {this.props.onDeleteWidgetById ? (
                        <Tooltip
                            title={I18n.t('wm_Delete')}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <IconButton
                                size="small"
                                color="error"
                                onClick={() => this.props.onDeleteWidgetById!(widget.id)}
                            >
                                <IconTrash fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    ) : null}
                </Box>
            );
        }

        const settings = this.props.widgetSettings[String(widget.id)];
        return (
            <Widget
                key={widget.id}
                stateContext={this.props.stateContext}
                widget={widget}
                settings={settings}
                onOpenSettings={this.props.onOpenSettings}
                onSaveSettings={this.props.onSaveWidgetSettings}
                openDialogId={this.props.openDialogId}
                onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                onCloseWidgetDialog={this.props.onCloseWidgetDialog}
                onHide={this.hideCb}
            />
        );
    }

    /** Find the actual category that owns a custom widget (skip virtual __favorites__) */
    private findCustomWidgetCategory(widgetId: string): string {
        for (const [catId, cs] of Object.entries(this.props.categorySettings)) {
            if (catId === '__favorites__') {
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

    /** Build a minimal WidgetInfo for a custom widget so it can use WidgetGeneric's lifecycle */
    private static buildCustomWidgetInfo(def: CustomWidgetBase): WidgetInfo {
        return {
            type: 'widget',
            id: def.id,
            name: def.name || '',
            control: {
                states: [],
                type: Types.info,
                storeId: '',
                parentId: '',
                deviceId: '',
                channelId: '',
            },
        };
    }

    renderCustomWidget(def: CustomWidgetBase): React.JSX.Element | null {
        const ownerCategoryId = this.findCustomWidgetCategory(def.id);
        // WidgetGenericProps-compatible callback (accepts widget id)
        const settingsCb = this.props.onOpenCustomWidgetSettings
            ? (_widgetId: string | number) => this.props.onOpenCustomWidgetSettings!(ownerCategoryId, def.id)
            : undefined;
        const removeCb = this.props.onRemoveCustomWidget
            ? () => this.props.onRemoveCustomWidget!(ownerCategoryId, def.id)
            : undefined;

        let content: React.JSX.Element | null;

        switch (def.type) {
            case 'clock':
                content = (
                    <WidgetClock
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'weather':
                content = (
                    <WidgetWeather
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'iframe':
                content = (
                    <WidgetIframe
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                        openDialogId={this.props.openDialogId}
                        onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                        onCloseWidgetDialog={this.props.onCloseWidgetDialog}
                    />
                );
                break;
            case 'wind':
                content = (
                    <WidgetWind
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'gauge':
                content = (
                    <WidgetGauge
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'universal': {
                content = (
                    <WidgetUniversal
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            }
            case 'presence':
                content = (
                    <WidgetPresence
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'markdown':
                content = (
                    <WidgetMarkdown
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                        openDialogId={this.props.openDialogId}
                        onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                        onCloseWidgetDialog={this.props.onCloseWidgetDialog}
                    />
                );
                break;
            case 'energyFlow':
                content = (
                    <WidgetEnergyFlow
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'tesseract':
                content = (
                    <WidgetTesseract
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onHide={this.hideCb}
                        categoryId={String(this.props.category.id)}
                        categories={this.props.categories}
                        widgets={this.props.widgets}
                        widgetSettings={this.props.widgetSettings}
                        onNavigate={this.props.onNavigate}
                    />
                );
                break;
            case 'plugin':
                content = (
                    <WidgetPlugin
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def as CustomWidgetPlugin}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onRemove={removeCb}
                        onHide={this.hideCb}
                        openDialogId={this.props.openDialogId}
                        onOpenWidgetDialog={this.props.onOpenWidgetDialog}
                        onCloseWidgetDialog={this.props.onCloseWidgetDialog}
                    />
                );
                break;
            case 'webComponent':
                content = (
                    <WidgetWebComponent
                        key={def.id}
                        widget={Category.buildCustomWidgetInfo(def)}
                        settings={def as CustomWidgetWebComponent}
                        stateContext={this.props.stateContext}
                        onOpenSettings={settingsCb}
                        onRemove={removeCb}
                        onHide={this.hideCb}
                    />
                );
                break;
            case 'newline':
                content = removeCb ? (
                    <Box
                        key={def.id}
                        sx={theme => WidgetGeneric.getStyleCompact(theme)}
                    >
                        <Box
                            sx={theme => ({
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxSizing: 'border-box',
                                width: '100%',
                                aspectRatio: '1',
                                border: '2px dashed',
                                borderColor:
                                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)',
                                borderRadius: 'inherit',
                                gap: 0.5,
                            })}
                        >
                            <Typography sx={{ fontSize: 'max(36px, 20cqi)', lineHeight: 1, opacity: 0.4 }}>
                                ⏎
                            </Typography>
                            <Typography
                                variant="caption"
                                sx={{ opacity: 0.3, userSelect: 'none', fontSize: 'max(0.6rem, 3cqi)' }}
                            >
                                {I18n.t('wm_New line')}
                            </Typography>
                        </Box>
                        <IconButton
                            size="small"
                            onClick={() => removeCb()}
                            sx={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                p: '3px',
                                opacity: 0,
                                '&:hover': { opacity: 1 },
                                '.MuiBox-root:hover > &': { opacity: 0.7 },
                            }}
                        >
                            <Close sx={{ fontSize: 16 }} />
                        </IconButton>
                    </Box>
                ) : (
                    <Box key={def.id} />
                );
                break;
            default:
                content = null;
        }

        // Wrap in a div with "widget-custom" class so the GroupedContent CSS
        // :has([class^="widget-"]) selector finds it (otherwise the group is hidden in play mode)
        return content ? (
            <div
                className="widget-custom"
                style={this.state.hidden[def.id] && !this.props.configMode ? { display: 'none' } : undefined}
            >
                {content}
            </div>
        ) : null;
    }

    /** Render small alarm/sensor widget icon previews for a subcategory tile (only active ones) */
    private renderWidgetIconPreviews(category: CategoryInfo): React.JSX.Element | null {
        // Only show alarm/sensor types NOT already covered by the status system
        // (window, door, motion, presence are rendered separately via openings/motionActive/presenceActive)
        const ALARM_TYPES = new Set([Types.floodAlarm, Types.fireAlarm, Types.warning]);
        const catWidgets = this.props.widgets.filter(
            w => w.parent === category.id && w.control?.type && ALARM_TYPES.has(w.control.type),
        );
        if (!catWidgets.length) {
            return null;
        }

        // Collect icons (max 8) — only active widgets, with widget colors
        const icons: { id: string | number; src?: string; name: string; type: Types; color?: string }[] = [];
        for (const w of catWidgets) {
            if (icons.length >= 8) {
                break;
            }
            // Check if widget is active via its primary state
            const stateEntry =
                w.control.states.find(s => s.name === 'ACTUAL') ||
                w.control.states.find(s => s.name === 'SET') ||
                w.control.states.find(s => s.name === 'ON');
            if (stateEntry?.id) {
                const val = this.statusValues[stateEntry.id];
                if (!val) {
                    continue; // inactive — skip
                }
            } else {
                continue; // no trackable state — skip
            }
            const wName =
                resolveTranslated(w.name as ioBroker.StringOrTranslated, this.props.stateContext.language) ||
                String(w.id);
            const ws = this.props.widgetSettings[String(w.id)];
            const iconSrc = ws?.iconActive || ws?.icon || (typeof w.icon === 'string' ? w.icon : undefined);
            const color = ws?.color;
            icons.push({ id: w.id, src: iconSrc, name: wName, type: w.control.type, color });
        }

        if (!icons.length) {
            return null;
        }

        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }}>
                {icons.map(ic => (
                    <Tooltip
                        key={ic.id}
                        title={ic.name}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <Box sx={{ display: 'flex' }}>
                            {ic.src ? (
                                <Icon
                                    src={ic.src}
                                    style={{ width: 16, height: 16, color: ic.color || undefined }}
                                />
                            ) : (
                                Category.renderDefaultTypeIcon(ic.type, 16)
                            )}
                        </Box>
                    </Tooltip>
                ))}
            </Box>
        );
    }

    /** Render status summary for a subcategory tile (temperature, power, humidity, openings, motion) */
    private renderSubCategoryStatus(category: CategoryInfo, deviceCount: number): React.JSX.Element {
        const status = this.state.subCategoryStatuses[String(category.id)];
        const activeOpenings = status ? this.getAlertOpenings(status.openings) : [];
        const hasStatus =
            status &&
            (status.temperature !== null ||
                status.power !== null ||
                status.humidity !== null ||
                status.motionActive ||
                status.presenceActive ||
                activeOpenings.length > 0 ||
                status.lowBatteryDevices.length > 0);

        const widgetIcons = this.renderWidgetIconPreviews(category);

        if (!hasStatus) {
            // Show widget icon previews instead of plain device count
            return (
                widgetIcons ||
                (deviceCount > 0 ? (
                    <Typography
                        variant="caption"
                        sx={{ color: 'text.secondary' }}
                    >
                        {deviceCount === 1 ? I18n.t('wm_one_device') : I18n.t('wm_n_devices', deviceCount.toString())}
                    </Typography>
                ) : (
                    <></>
                ))
            );
        }

        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.25 }}>
                {status.temperature !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <Thermostat sx={{ fontSize: 14, color: 'text.secondary' }} />
                        <Typography
                            variant="caption"
                            sx={{ color: 'text.secondary', fontWeight: 500 }}
                        >
                            {formatFloat(status.temperature, 1, this.props.stateContext.isFloatComma)}°
                        </Typography>
                    </Box>
                ) : null}
                {status.power !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <ElectricBolt sx={{ fontSize: 14, color: 'text.secondary' }} />
                        <Typography
                            variant="caption"
                            sx={{ color: 'text.secondary', fontWeight: 500 }}
                        >
                            {Category.formatPower(status.power, this.props.stateContext.isFloatComma)}
                        </Typography>
                    </Box>
                ) : null}
                {status.humidity !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <WaterDrop sx={{ fontSize: 14, color: 'text.secondary' }} />
                        <Typography
                            variant="caption"
                            sx={{ color: 'text.secondary', fontWeight: 500 }}
                        >
                            {Math.round(status.humidity)}%
                        </Typography>
                    </Box>
                ) : null}
                {status.motionActive ? (
                    <Tooltip
                        title={I18n.t('wm_Motion')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <DirectionsRun sx={{ fontSize: 16, color: 'warning.main' }} />
                    </Tooltip>
                ) : null}
                {status.presenceActive ? (
                    <Tooltip
                        title={I18n.t('wm_Present')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <SensorOccupied sx={{ fontSize: 16, color: 'warning.main' }} />
                    </Tooltip>
                ) : null}
                {activeOpenings.length > 0 ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        {activeOpenings.map(sensor => {
                            const ws = sensor.widgetId ? this.props.widgetSettings[sensor.widgetId] : undefined;
                            // Listed closed only when open is its good state (shore power missing)
                            const closed = sensor.state === 0;
                            const customIcon = ws ? (closed ? ws.icon : ws.iconActive || ws.icon) : undefined;
                            const iconSrc = customIcon || sensor.icon;
                            const customColor = ws?.color;
                            const fallbackColor = closed ? 'error.main' : Category.getOpeningColor(sensor);
                            const color = customColor || fallbackColor;
                            const customText = closed ? ws?.text : ws?.textActive;
                            const tooltip = customText
                                ? `${sensor.name}: ${customText}`
                                : Category.getOpeningTooltip(sensor);

                            return (
                                <Tooltip
                                    key={sensor.stateId}
                                    title={tooltip}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    {iconSrc ? (
                                        <Box sx={{ display: 'flex' }}>
                                            <Icon
                                                src={iconSrc}
                                                style={{ width: 16, height: 16, color }}
                                            />
                                        </Box>
                                    ) : sensor.kind === 'door' ? (
                                        <SensorDoor sx={{ fontSize: 16, color, transition: 'color 0.25s ease' }} />
                                    ) : (
                                        <SensorWindow
                                            sx={{
                                                fontSize: 16,
                                                color,
                                                transform: sensor.state === 1 ? 'rotate(15deg)' : undefined,
                                                transition: 'color 0.25s ease',
                                            }}
                                        />
                                    )}
                                </Tooltip>
                            );
                        })}
                    </Box>
                ) : null}
                {status.lowBatteryDevices.length > 0 ? (
                    <Tooltip
                        title={status.lowBatteryDevices
                            .map(d => `${d.name}${d.level != null ? `: ${d.level}%` : ''}`)
                            .join(', ')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                            <BatteryAlert sx={{ fontSize: 16, color: 'error.main' }} />
                            {status.lowBatteryDevices.length > 1 ? (
                                <Typography
                                    variant="caption"
                                    sx={{ color: 'error.main', fontWeight: 600 }}
                                >
                                    {status.lowBatteryDevices.length}
                                </Typography>
                            ) : null}
                        </Box>
                    </Tooltip>
                ) : null}
                {widgetIcons}
            </Box>
        );
    }

    /**
     * The icon of a room from gui-components: a picture, file or emoji that the user picked stays;
     * otherwise the room gets the line icon of its kind, found from its name and ID. The dated inline
     * SVGs that the admin offers for rooms give way to it too. Draws in `currentColor`.
     */
    private renderRoomSymbol(
        categoryId: string | number,
        icon: string | null | undefined,
        size: number,
        color?: string,
    ): React.JSX.Element {
        return (
            <IconRoom
                name={this.state.names[categoryId]}
                id={String(categoryId)}
                icon={icon}
                size={size}
                // the stroke of the room cards in the design
                strokeWidth={1.8}
                style={color ? { color } : undefined}
            />
        );
    }

    /** Colour of a room without a colour of its own in the ioBroker themes: the hue of its kind */
    private getRoomKindColor(categoryId: string | number, mode: 'dark' | 'light'): string | undefined {
        const look = getIconRoomLook(this.state.names[categoryId], String(categoryId));
        return look ? getIconRoomColor(look, mode) : undefined;
    }

    /**
     * A room as a card (ioBroker themes): its symbol on a plate in the room colour, dots for what
     * needs a look (open window, motion, weak battery), the name and one line of state below.
     */
    private renderIobRoomCard(
        category: CategoryInfo,
        isDropTarget?: boolean,
        isForbidden?: boolean,
    ): React.JSX.Element {
        const icon = this.state.icons[category.id];
        const name = this.state.names[category.id] ?? '...';
        const tileCatSettings = this.props.categorySettings[String(category.id)];
        const tileColor = normalizeColor(this.state.colors[category.id] || tileCatSettings?.color);
        const deviceCount = this.props.widgets.filter(w => w.parent === category.id).length;
        const status = this.state.subCategoryStatuses[String(category.id)];
        const isFloatComma = this.props.stateContext.isFloatComma;
        const open = status ? status.openings.filter(o => o.state !== 0 && !this.isOpenGood(o)) : [];
        // Closed although open is their good state: no shore power …
        const missing = status ? status.openings.filter(o => o.state === 0 && this.isOpenGood(o)) : [];

        const parts: string[] = [];
        if (status?.temperature != null) {
            parts.push(`${formatFloat(status.temperature, 1, isFloatComma)}°`);
        }
        if (status?.humidity != null) {
            parts.push(`${Math.round(status.humidity)} %`);
        }
        if (status?.power != null) {
            parts.push(Category.formatPower(status.power, isFloatComma));
        }
        const lights = status?.lightsOn.length || 0;
        if (lights) {
            parts.push(lights === 1 ? I18n.t('wm_one_light_on') : I18n.t('wm_n_lights_on', lights.toString()));
        }
        if (open.length) {
            parts.push(open.length === 1 ? I18n.t('wm_Open') : `${open.length} × ${I18n.t('wm_Open')}`);
        }
        for (const sensor of missing) {
            parts.push(this.getGoodStateText(sensor));
        }
        if (!parts.length && deviceCount) {
            parts.push(deviceCount === 1 ? I18n.t('wm_one_device') : I18n.t('wm_n_devices', deviceCount.toString()));
        }
        const dots: { key: string; color: 'alert' | 'light'; label: string }[] = [];
        if (lights) {
            dots.push({ key: 'l', color: 'light', label: status.lightsOn.join(', ') });
        }
        if (open.length || missing.length) {
            dots.push({
                key: 'o',
                color: 'alert',
                label: [
                    ...open.map(o => Category.getOpeningTooltip(o)),
                    ...missing.map(o => this.getGoodStateText(o)),
                ].join(', '),
            });
        }
        if (status?.motionActive) {
            dots.push({ key: 'm', color: 'light', label: I18n.t('wm_Motion') });
        }
        if (status?.presenceActive) {
            dots.push({ key: 'p', color: 'light', label: I18n.t('wm_Present') });
        }
        if (status?.lowBatteryDevices.length) {
            dots.push({
                key: 'b',
                color: 'alert',
                label: status.lowBatteryDevices.map(d => d.name).join(', '),
            });
        }

        return (
            <ButtonBase
                id={String(category.id)}
                key={category.id}
                component="div"
                onClick={() => this.props.onNavigate(category)}
                sx={theme => ({
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    justifyContent: 'space-between',
                    gap: 1.5,
                    width: '100%',
                    minHeight: 112,
                    textAlign: 'left',
                    overflow: 'hidden',
                    position: 'relative',
                    ...getTileStyles(theme, false),
                    p: '14px',
                    outline: isForbidden ? '2px dashed #f44336' : isDropTarget ? '2px dashed #4dabf5' : 'none',
                    outlineOffset: -2,
                })}
            >
                <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                    <Box
                        sx={theme => {
                            const c =
                                tileColor ||
                                this.getRoomKindColor(category.id, theme.palette.mode === 'dark' ? 'dark' : 'light') ||
                                theme.palette.primary.main;
                            return {
                                width: 44,
                                height: 44,
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: alpha(c, theme.palette.mode === 'dark' ? 0.18 : 0.16),
                                color: c,
                            };
                        }}
                    >
                        {this.renderRoomSymbol(category.id, icon, 22)}
                    </Box>
                    {dots.length ? (
                        <Box sx={{ display: 'flex', gap: '4px', pt: 0.5 }}>
                            {dots.map(dot => (
                                <Tooltip
                                    key={dot.key}
                                    title={dot.label}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <Box
                                        aria-label={dot.label}
                                        sx={theme => {
                                            const t = getIoBrokerTokens(
                                                theme.palette.mode === 'dark' ? 'dark' : 'light',
                                            );
                                            return {
                                                width: 8,
                                                height: 8,
                                                borderRadius: '50%',
                                                background: dot.color === 'alert' ? t.error : '#FFC24B',
                                            };
                                        }}
                                    />
                                </Tooltip>
                            ))}
                        </Box>
                    ) : null}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                    <Typography
                        sx={{
                            fontSize: 15,
                            fontWeight: 700,
                            lineHeight: 1.3,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {name}
                    </Typography>
                    {parts.length ? (
                        <Typography
                            sx={{
                                fontSize: 13,
                                lineHeight: 1.35,
                                color: 'text.secondary',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            {parts.join(' · ')}
                        </Typography>
                    ) : null}
                </Box>
            </ButtonBase>
        );
    }

    // eslint-disable-next-line react/no-unused-class-component-methods
    renderCategoryTile(category: CategoryInfo, isDropTarget?: boolean, isForbidden?: boolean): React.JSX.Element {
        if (this.iobLook) {
            return this.renderIobRoomCard(category, isDropTarget, isForbidden);
        }
        const icon = this.state.icons[category.id];
        const name = this.state.names[category.id] ?? '...';
        const tileCatSettings = this.props.categorySettings[String(category.id)];
        const tileColor = normalizeColor(this.state.colors[category.id] || tileCatSettings?.color);
        const tileStoredImage = tileCatSettings?.image;
        const tileImage = tileStoredImage
            ? `/${this.props.stateContext.imagePrefix}${tileStoredImage.replace(/^\//, '')}`
            : '';
        // Look-and-feel setting that lives on the root category next to the theme, so every tile
        // renders its image the same way. Unset means 'fade'.
        const tileImageStyle = this.props.categorySettings.__root__?.imageStyle || 'fade';
        const deviceCount = this.props.widgets.filter(w => w.parent === category.id).length;
        const scale = this.state.widgetScale / 100;

        return (
            <ButtonBase
                id={String(category.id)}
                key={category.id}
                component="div"
                onClick={() => this.props.onNavigate(category)}
                sx={theme => ({
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    width: '100%',
                    textAlign: 'left',
                    overflow: 'hidden',
                    position: 'relative',
                    // Same panel as the widget tiles, so a category row does not read as a
                    // different material sitting in the same grid.
                    ...getTileStyles(theme, false, tileColor || undefined, true, tileColor || undefined),
                    p: `${Math.round(16 * scale)}px`,
                    // Drag feedback has to win over the panel background
                    ...(isForbidden || isDropTarget
                        ? {
                              backgroundColor: isForbidden ? 'rgba(244, 67, 54, 0.15)' : 'rgba(77, 171, 245, 0.15)',
                              backgroundImage: 'none',
                          }
                        : null),
                    borderLeft: `3px solid ${tileColor || theme.palette.primary.main}`,
                    // Drop-target / forbidden outline lives on the tile itself, so it always
                    // inherits the full-row gridColumn — wrapping the tile in another <div>
                    // would lose it during dnd-kit reorder transforms and shrink the highlight.
                    outline: isForbidden ? '2px dashed #f44336' : isDropTarget ? '2px dashed #4dabf5' : 'none',
                    outlineOffset: -2,
                    // Only the full-bleed variant paints the image onto the tile itself; the other
                    // two layer it in ::before so the panel gradient below stays visible.
                    ...(tileImage && tileImageStyle === 'scrim'
                        ? {
                              backgroundImage: `url(${tileImage})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                          }
                        : {}),
                    '&:hover': {
                        backgroundColor: isForbidden
                            ? 'rgba(244, 67, 54, 0.2)'
                            : isDropTarget
                              ? 'rgba(77, 171, 245, 0.2)'
                              : theme.palette.mode === 'dark'
                                ? 'rgba(255,255,255,0.07)'
                                : 'rgba(0,0,0,0.04)',
                    },
                    '&:active': {
                        transform: 'scale(0.99)',
                    },
                    // A tile with a background image gives up the panel's corner light (also
                    // ::before) for its image layer. ::after is not an option: it paints after the
                    // children and would grey out the icon and the label.
                    ...(tileImage
                        ? {
                              '&::before': {
                                  // The Aura entrance draws its dimple on ::before as well
                                  ...AURA_PIT_RESET,
                                  content: '""',
                                  position: 'absolute',
                                  inset: 0,
                                  borderRadius: 'inherit',
                                  pointerEvents: 'none',
                                  ...(tileImageStyle === 'scrim'
                                      ? // Flat dimming layer over the full-bleed image on the tile
                                        { backgroundColor: alpha(theme.palette.background.default, 0.75) }
                                      : tileImageStyle === 'texture'
                                        ? // Image kept far back, reading as a tint rather than a photo
                                          {
                                              backgroundImage: `url(${tileImage})`,
                                              backgroundSize: 'cover',
                                              backgroundPosition: 'center',
                                              opacity: 0.14,
                                          }
                                        : // fade: image on the trailing edge, running out towards the
                                          // label so it stays legible without dimming the whole photo
                                          {
                                              backgroundImage: `url(${tileImage})`,
                                              backgroundSize: 'cover',
                                              backgroundPosition: 'center right',
                                              opacity: 0.85,
                                              maskImage:
                                                  'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 35%, transparent 78%)',
                                              WebkitMaskImage:
                                                  'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 35%, transparent 78%)',
                                          }),
                              },
                          }
                        : {}),
                })}
            >
                {/* The icon sits in a round badge tinted with the category colour, so the rows read
                    as a list of distinguishable places instead of a column of loose glyphs. */}
                <Box
                    sx={theme => {
                        const badge = tileColor || theme.palette.primary.main;
                        const size = Math.round(44 * scale);
                        return {
                            width: size,
                            height: size,
                            flexShrink: 0,
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                            zIndex: 1,
                            background: `linear-gradient(145deg, ${alpha(badge, 0.3)}, ${alpha(badge, 0.1)})`,
                            border: `1px solid ${alpha(badge, 0.25)}`,
                        };
                    }}
                >
                    <Box
                        component="span"
                        sx={theme => ({ display: 'flex', color: tileColor || theme.palette.primary.main })}
                    >
                        {this.renderRoomSymbol(category.id, icon, Math.round(24 * scale), tileColor || undefined)}
                    </Box>
                </Box>

                <Box sx={{ flex: 1, minWidth: 0, position: 'relative', zIndex: 1 }}>
                    <Typography
                        variant="body1"
                        sx={{
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            color: tileColor || undefined,
                            fontSize: `${scale}rem`,
                        }}
                    >
                        {name}
                    </Typography>
                    {this.renderSubCategoryStatus(category, deviceCount)}
                </Box>

                <ChevronRight sx={{ color: 'text.secondary', flexShrink: 0, position: 'relative', zIndex: 1 }} />
            </ButtonBase>
        );
    }

    private static getOpeningTooltip(sensor: OpeningSensor): string {
        const label = sensor.name || (sensor.kind === 'door' ? I18n.t('wm_Door') : I18n.t('wm_Window'));
        if (sensor.state === 0) {
            return `${label}: ${I18n.t('wm_Closed')}`;
        }
        if (sensor.state === 1) {
            return `${label}: ${I18n.t('wm_Tilted')}`;
        }
        return `${label}: ${I18n.t('wm_Open')}`;
    }

    /** Whether the widget of the sensor says that "open" is its good state (shore power on …) */
    private isOpenGood(sensor: OpeningSensor): boolean {
        const ws = sensor.widgetId ? this.props.widgetSettings[sensor.widgetId] : undefined;
        return !!(ws as { openIsGood?: boolean } | undefined)?.openIsGood;
    }

    /** Openings that need a look: open ones, and closed ones whose good state is open */
    private getAlertOpenings(openings: OpeningSensor[]): OpeningSensor[] {
        return openings.filter(o => (this.isOpenGood(o) ? o.state === 0 : o.state !== 0));
    }

    /** Text of a sensor whose good state is open: the active or inactive text of its widget, else its name */
    private getGoodStateText(sensor: OpeningSensor): string {
        const ws = sensor.widgetId ? this.props.widgetSettings[sensor.widgetId] : undefined;
        const label = sensor.name || (sensor.kind === 'door' ? I18n.t('wm_Door') : I18n.t('wm_Window'));
        return (sensor.state !== 0 ? ws?.textActive : ws?.text) || label;
    }

    /** Symbol of a sensor in a chip: the icon of its widget, else a door or a window */
    private renderOpeningChipIcon(sensor: OpeningSensor): React.JSX.Element {
        const ws = sensor.widgetId ? this.props.widgetSettings[sensor.widgetId] : undefined;
        const src = (sensor.state !== 0 ? ws?.iconActive || ws?.icon : ws?.icon) || sensor.icon;
        if (src) {
            return (
                <Icon
                    src={src}
                    style={{ width: 16, height: 16 }}
                />
            );
        }
        return sensor.kind === 'door' ? <SensorDoor /> : <SensorWindow />;
    }

    /** Render a default MUI icon for a widget type (used when no custom icon is set) */
    private static renderDefaultTypeIcon(type: Types, size: number): React.JSX.Element {
        const sx = { fontSize: size, color: 'grey' };
        switch (type) {
            case Types.window:
            case Types.windowTilt:
                return <SensorWindow sx={sx} />;
            case Types.door:
                return <SensorDoor sx={sx} />;
            case Types.fireAlarm:
                return <LocalFireDepartment sx={sx} />;
            case Types.floodAlarm:
                return <WaterDamage sx={sx} />;
            case Types.motion:
                return <DirectionsRun sx={sx} />;
            case Types.presence:
                return <SensorOccupied sx={sx} />;
            case Types.warning:
                return <Warning sx={sx} />;
            default:
                return <Build sx={sx} />;
        }
    }

    private static getOpeningColor(sensor: OpeningSensor): string {
        if (sensor.state === 0) {
            return 'text.disabled';
        }
        if (sensor.state === 1) {
            return 'info.main';
        }
        return 'warning.main';
    }

    /**
     * The state of the place as a row of chips (ioBroker themes): plain values neutral, what needs a
     * look in its colour — an open window, motion, a weak battery.
     */
    private renderIobStatusChips(): React.JSX.Element | null {
        const own = this.state.categoryStatus;
        const { temperature, power, humidity } = own;
        // What needs a look counts for the places on this page too: the start page then says
        // "3 lights on" for the whole home, not only for the devices placed on it directly
        const all = [own, ...Object.values(this.state.subCategoryStatuses)];
        const motionActive = all.some(st => st.motionActive);
        const presenceActive = all.some(st => st.presenceActive);
        const openings = all.flatMap(st => st.openings);
        const lowBatteryDevices = all.flatMap(st => st.lowBatteryDevices);
        const lightsOn = all.flatMap(st => st.lightsOn);
        const isFloatComma = this.props.stateContext.isFloatComma;
        const open = openings.filter(o => o.state !== 0 && !this.isOpenGood(o));
        // A sensor whose good state is open (shore power) gets a chip of its own: green while open, red while closed
        const goodState = new Map<string, OpeningSensor>();
        for (const o of openings) {
            if (this.isOpenGood(o)) {
                goodState.set(o.stateId, o);
            }
        }
        const chips: { key: string; icon?: React.ReactNode; text: string; color?: string; tooltip?: string }[] = [];
        if (temperature !== null) {
            chips.push({ key: 't', icon: <Thermostat />, text: `${formatFloat(temperature, 1, isFloatComma)}°` });
        }
        if (humidity !== null) {
            chips.push({ key: 'h', icon: <WaterDrop />, text: `${Math.round(humidity)} %` });
        }
        if (power !== null) {
            chips.push({ key: 'p', icon: <ElectricBolt />, text: Category.formatPower(power, isFloatComma) });
        }
        if (lightsOn.length) {
            chips.push({
                key: 'l',
                icon: <Lightbulb />,
                text:
                    lightsOn.length === 1
                        ? I18n.t('wm_one_light_on')
                        : I18n.t('wm_n_lights_on', lightsOn.length.toString()),
                color: 'light',
                tooltip: lightsOn.join(', '),
            });
        }
        for (const sensor of goodState.values()) {
            chips.push({
                key: `g-${sensor.stateId}`,
                icon: this.renderOpeningChipIcon(sensor),
                text: this.getGoodStateText(sensor),
                color: sensor.state !== 0 ? 'ok' : 'alert',
                tooltip: sensor.name || undefined,
            });
        }
        if (open.length) {
            chips.push({
                key: 'o',
                icon: open[0].kind === 'door' ? <SensorDoor /> : <SensorWindow />,
                text: open.length === 1 ? open[0].name || I18n.t('wm_Open') : `${open.length} × ${I18n.t('wm_Open')}`,
                color: 'alert',
                tooltip: open.map(o => Category.getOpeningTooltip(o)).join(', '),
            });
        }
        if (motionActive) {
            chips.push({ key: 'm', icon: <DirectionsRun />, text: I18n.t('wm_Motion'), color: 'light' });
        }
        if (presenceActive) {
            chips.push({ key: 'pr', icon: <SensorOccupied />, text: I18n.t('wm_Present'), color: 'light' });
        }
        if (lowBatteryDevices.length) {
            chips.push({
                key: 'b',
                icon: <BatteryAlert />,
                text: lowBatteryDevices.length > 1 ? String(lowBatteryDevices.length) : lowBatteryDevices[0].name,
                color: 'alert',
                tooltip: lowBatteryDevices.map(d => `${d.name}${d.level != null ? `: ${d.level}%` : ''}`).join(', '),
            });
        }
        if (!chips.length) {
            return null;
        }
        return (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2, px: 0.5 }}>
                {chips.map(chip => {
                    const el = (
                        <Box
                            key={chip.key}
                            sx={theme => {
                                const dark = theme.palette.mode === 'dark';
                                const t = getIoBrokerTokens(dark ? 'dark' : 'light');
                                const ink =
                                    chip.color === 'alert'
                                        ? t.error
                                        : chip.color === 'light'
                                          ? t.warning
                                          : chip.color === 'ok'
                                            ? t.success
                                            : theme.palette.text.primary;
                                return {
                                    height: 36,
                                    px: 1.5,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 0.75,
                                    borderRadius: '999px',
                                    fontSize: 13,
                                    fontWeight: 500,
                                    whiteSpace: 'nowrap',
                                    color: ink,
                                    background: chip.color ? alpha(ink, dark ? 0.16 : 0.12) : t.surface,
                                    '& .MuiSvgIcon-root': {
                                        fontSize: 16,
                                        color: chip.color ? ink : dark ? '#7EC3F3' : '#3A678C',
                                    },
                                };
                            }}
                        >
                            {chip.icon}
                            {chip.text}
                        </Box>
                    );
                    return chip.tooltip ? (
                        <Tooltip
                            key={chip.key}
                            title={chip.tooltip}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            {el}
                        </Tooltip>
                    ) : (
                        el
                    );
                })}
            </Box>
        );
    }

    renderCategoryStatus(): React.JSX.Element | null {
        if (this.iobLook) {
            return this.renderIobStatusChips();
        }
        const { temperature, power, humidity, motionActive, presenceActive, openings, lowBatteryDevices } =
            this.state.categoryStatus;
        // Only the openings that need a look: open ones, closed ones whose good state is open
        const activeOpenings = this.getAlertOpenings(openings);
        const hasAny =
            temperature !== null ||
            power !== null ||
            humidity !== null ||
            motionActive ||
            presenceActive ||
            activeOpenings.length > 0 ||
            lowBatteryDevices.length > 0;
        if (!hasAny) {
            return null;
        }

        return (
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    mb: 1.5,
                    px: 0.5,
                    flexWrap: 'wrap',
                }}
            >
                {temperature !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <Thermostat sx={{ fontSize: 18, color: 'text.secondary' }} />
                        <Typography
                            variant="body2"
                            sx={{ fontWeight: 500, color: 'text.secondary' }}
                        >
                            {formatFloat(temperature, 1, this.props.stateContext.isFloatComma)}°
                        </Typography>
                    </Box>
                ) : null}
                {power !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <ElectricBolt sx={{ fontSize: 18, color: 'text.secondary' }} />
                        <Typography
                            variant="body2"
                            sx={{ fontWeight: 500, color: 'text.secondary' }}
                        >
                            {Category.formatPower(power, this.props.stateContext.isFloatComma)}
                        </Typography>
                    </Box>
                ) : null}
                {humidity !== null ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <WaterDrop sx={{ fontSize: 18, color: 'text.secondary' }} />
                        <Typography
                            variant="body2"
                            sx={{ fontWeight: 500, color: 'text.secondary' }}
                        >
                            {Math.round(humidity)}%
                        </Typography>
                    </Box>
                ) : null}
                {motionActive ? (
                    <Tooltip
                        title={I18n.t('wm_Motion')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <DirectionsRun sx={{ fontSize: 20, color: 'warning.main' }} />
                    </Tooltip>
                ) : null}
                {presenceActive ? (
                    <Tooltip
                        title={I18n.t('wm_Present')}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        <SensorOccupied sx={{ fontSize: 20, color: 'warning.main' }} />
                    </Tooltip>
                ) : null}
                {activeOpenings.length > 0 ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        {activeOpenings.map(sensor => {
                            const ws = sensor.widgetId ? this.props.widgetSettings[sensor.widgetId] : undefined;
                            // Listed closed only when open is its good state (shore power missing)
                            const closed = sensor.state === 0;
                            const customIcon = ws ? (closed ? ws.icon : ws.iconActive || ws.icon) : undefined;
                            const iconSrc = customIcon || sensor.icon;
                            const customColor = ws?.color;
                            const fallbackColor = closed ? 'error.main' : Category.getOpeningColor(sensor);
                            const color = customColor || fallbackColor;
                            const customText = closed ? ws?.text : ws?.textActive;
                            const tooltip = customText
                                ? `${sensor.name}: ${customText}`
                                : Category.getOpeningTooltip(sensor);

                            return (
                                <Tooltip
                                    key={sensor.stateId}
                                    title={tooltip}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    {iconSrc ? (
                                        <Box sx={{ display: 'flex' }}>
                                            <Icon
                                                src={iconSrc}
                                                style={{ width: 20, height: 20, color }}
                                            />
                                        </Box>
                                    ) : sensor.kind === 'door' ? (
                                        <SensorDoor
                                            sx={{
                                                fontSize: 20,
                                                color,
                                                transition: 'color 0.25s ease',
                                            }}
                                        />
                                    ) : (
                                        <SensorWindow
                                            sx={{
                                                fontSize: 20,
                                                color,
                                                transform: sensor.state === 1 ? 'rotate(15deg)' : undefined,
                                                transition: 'color 0.25s ease, transform 0.25s ease',
                                            }}
                                        />
                                    )}
                                </Tooltip>
                            );
                        })}
                    </Box>
                ) : null}
                {lowBatteryDevices.length > 0 ? (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        {lowBatteryDevices.map(dev => (
                            <Tooltip
                                key={dev.name}
                                title={`${dev.name}${dev.level != null ? `: ${dev.level}%` : ''}`}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <BatteryAlert sx={{ fontSize: 20, color: 'error.main' }} />
                            </Tooltip>
                        ))}
                    </Box>
                ) : null}
            </Box>
        );
    }

    /** The page of a single custom widget, for an app that draws everything else itself */
    private renderTilePage(tile: { widget: string; columns: number }): React.JSX.Element {
        const categoryId = String(this.props.category.id);
        const def = this.props.categorySettings[categoryId]?.customWidgets?.find(w => w.id === tile.widget);
        const allowed = def && this.context.widgetLevel(def.acl, categoryId) !== 'hidden';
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

    render(): React.JSX.Element {
        if (this.props.tile) {
            return this.renderTilePage(this.props.tile);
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

        const bgImageSx = catImage
            ? {
                  backgroundImage: `url(${catImage})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
              }
            : {};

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
                        {supportsSidePanel && this.props.configMode && this.props.onInstallSidePanel ? (
                            <Tooltip
                                title={I18n.t('wm_Install as Side Panel')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={this.props.onInstallSidePanel}
                                    sx={{ opacity: 0.35, '&:hover': { opacity: 1 } }}
                                >
                                    <SplitscreenOutlined
                                        fontSize="small"
                                        sx={{ fontSize: 18 }}
                                    />
                                </IconButton>
                            </Tooltip>
                        ) : null}
                        {this.props.configMode ? this.props.viewAsSelect : null}
                        {this.props.onToggleConfigMode ? (
                            <Tooltip
                                title={I18n.t(this.props.configMode ? 'wm_Play mode' : 'wm_Config mode')}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                <IconButton
                                    size="small"
                                    onClick={this.props.onToggleConfigMode}
                                    sx={{
                                        opacity: this.props.configMode ? 0.5 : 0.35,
                                        '&:hover': { opacity: 1 },
                                    }}
                                >
                                    {this.props.configMode ? (
                                        <PlayArrow
                                            fontSize="small"
                                            sx={{ color: '#4caf50' }}
                                        />
                                    ) : (
                                        <Build
                                            fontSize="small"
                                            sx={{ fontSize: 18 }}
                                        />
                                    )}
                                </IconButton>
                            </Tooltip>
                        ) : null}
                    </Box>
                ) : null}
                {/* Fixed header — hidden for the root category (no parent, no name) */}
                {hasHeader ? (
                    <Box
                        sx={theme => ({
                            flexShrink: 0,
                            p: 1,
                            pb: 0,
                            position: 'relative',
                            zIndex: 1,
                            ...(catImage && imageScope === 'header'
                                ? {
                                      ...bgImageSx,
                                      borderRadius: '0 0 16px 16px',
                                      '&::before': {
                                          content: '""',
                                          position: 'absolute',
                                          inset: 0,
                                          backgroundColor: alpha(catBgColor || theme.palette.background.default, 0.7),
                                          borderRadius: 'inherit',
                                      },
                                  }
                                : {}),
                        })}
                    >
                        {/* Room name */}
                        <Box
                            sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, px: 0.5, position: 'relative' }}
                        >
                            {parentCategory ? (
                                <Box
                                    onClick={() => this.props.onNavigate(parentCategory)}
                                    sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 1,
                                        flex: 1,
                                        minWidth: 0,
                                        cursor: 'pointer',
                                        ml: -0.5,
                                    }}
                                >
                                    <ArrowBack sx={{ color: catColor || undefined, fontSize: 24 }} />
                                    {(() => {
                                        const headerIcon = this.state.icons[this.props.category.id];
                                        // The modern symbol in the ioBroker themes; the classic looks
                                        // keep a header without a symbol when the room has no icon
                                        return headerIcon || this.iobLook ? (
                                            <Box
                                                component="span"
                                                sx={theme => ({
                                                    display: 'flex',
                                                    color:
                                                        catColor ||
                                                        (this.iobLook
                                                            ? this.getRoomKindColor(
                                                                  this.props.category.id,
                                                                  theme.palette.mode === 'dark' ? 'dark' : 'light',
                                                              )
                                                            : undefined) ||
                                                        'inherit',
                                                })}
                                            >
                                                {this.renderRoomSymbol(
                                                    this.props.category.id,
                                                    headerIcon,
                                                    28,
                                                    catColor || undefined,
                                                )}
                                            </Box>
                                        ) : null;
                                    })()}
                                    <Typography
                                        variant="h5"
                                        sx={{
                                            fontWeight: 700,
                                            flex: 1,
                                            ...(this.iobLook ? IOB_TITLE_SX : {}),
                                            color: catColor || undefined,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {displayName}
                                    </Typography>
                                </Box>
                            ) : (
                                <>
                                    {(() => {
                                        const rootIconRaw = categorySettings?.rootIcon;
                                        const rootIcon = rootIconRaw
                                            ? `${this.props.stateContext.imagePrefix}${rootIconRaw.replace(/^\//, '')}`
                                            : '';
                                        const headerIcon = rootIcon || this.state.icons[this.props.category.id];
                                        return headerIcon ? (
                                            <Icon
                                                src={headerIcon}
                                                style={{
                                                    width: 28,
                                                    height: 28,
                                                    color: catColor || undefined,
                                                    ...(this.iobLook ? IOB_ROOT_ICON_STYLE : {}),
                                                }}
                                                // Emoji icons are rendered by `Icon` as a span with a
                                                // hard-coded `marginTop: -8`, lifting the glyph off
                                                // the header baseline.
                                                styleUTF8={{
                                                    marginTop: 0,
                                                    height: 'auto',
                                                    lineHeight: 1,
                                                    fontSize: 28,
                                                }}
                                            />
                                        ) : null;
                                    })()}
                                    <Box sx={{ flex: 1, minWidth: 0 }}>
                                        {this.iobLook ? (
                                            <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>
                                                {new Date().toLocaleDateString(this.props.stateContext.language, {
                                                    weekday: 'long',
                                                    day: 'numeric',
                                                    month: 'long',
                                                })}
                                            </Typography>
                                        ) : null}
                                        <Typography
                                            variant="h5"
                                            sx={{
                                                fontWeight: 700,
                                                flex: 1,
                                                ...(this.iobLook ? IOB_TITLE_SX : {}),
                                                color: catColor || undefined,
                                            }}
                                        >
                                            {displayName}
                                        </Typography>
                                    </Box>
                                </>
                            )}
                            {this.props.onAddCustomWidget && categoryId !== '__favorites__' ? (
                                <Tooltip
                                    title={I18n.t('wm_Add widget')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={() => this.props.onAddCustomWidget!(categoryId)}
                                        sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                    >
                                        <Add fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                            {this.props.onToggleGrouping ? (
                                <Tooltip
                                    title={I18n.t(isGrouped ? 'wm_Ungroup widgets' : 'wm_Group by type')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={() => this.props.onToggleGrouping!(categoryId, this.getOrderedItems())}
                                        sx={{ opacity: isGrouped ? 0.7 : 0.5, '&:hover': { opacity: 1 } }}
                                    >
                                        {isGrouped ? (
                                            <ViewModule fontSize="small" />
                                        ) : (
                                            <Workspaces sx={{ fontSize: 18 }} />
                                        )}
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                            {this.props.onOpenCategorySettings ? (
                                <Tooltip
                                    title={I18n.t('wm_Category settings')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={() =>
                                            this.props.onOpenCategorySettings!(
                                                categoryId,
                                                this.getStatusCandidates(categoryId),
                                            )
                                        }
                                        sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                    >
                                        <Settings fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                            {supportsSidePanel && this.props.configMode && this.props.onInstallSidePanel ? (
                                <Tooltip
                                    title={I18n.t('wm_Install as Side Panel')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={this.props.onInstallSidePanel}
                                        sx={{ opacity: 0.35, '&:hover': { opacity: 1 } }}
                                    >
                                        <SplitscreenOutlined
                                            fontSize="small"
                                            sx={{ fontSize: 18 }}
                                        />
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                            {this.props.configMode ? this.props.viewAsSelect : null}
                            {this.props.onToggleConfigMode ? (
                                <Tooltip
                                    title={I18n.t(this.props.configMode ? 'wm_Play mode' : 'wm_Config mode')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={this.props.onToggleConfigMode}
                                        sx={{
                                            opacity: this.props.configMode ? 0.5 : 0.35,
                                            '&:hover': { opacity: 1 },
                                        }}
                                    >
                                        {this.props.configMode ? (
                                            <PlayArrow
                                                fontSize="small"
                                                sx={{ color: '#4caf50' }}
                                            />
                                        ) : (
                                            <Build
                                                fontSize="small"
                                                sx={{ fontSize: 18 }}
                                            />
                                        )}
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                            {this.props.onBackToDevices ? (
                                <Tooltip
                                    title={I18n.t('wm_Back to devices')}
                                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                >
                                    <IconButton
                                        size="small"
                                        onClick={this.props.onBackToDevices}
                                        sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                    >
                                        <ArrowBack fontSize="small" />
                                    </IconButton>
                                </Tooltip>
                            ) : null}
                        </Box>

                        {/* Room status summary */}
                        <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <Box sx={{ flex: 1 }}>{this.renderCategoryStatus()}</Box>
                            {widgetGroups?.length ? (
                                <Box sx={{ display: 'flex', ml: 'auto' }}>
                                    <Tooltip
                                        title={I18n.t('wm_Expand all')}
                                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                    >
                                        <IconButton
                                            size="small"
                                            onClick={() => {
                                                setAllGroupsCollapsed(
                                                    categoryId,
                                                    widgetGroups.map(g => g.id),
                                                    false,
                                                );
                                                this.setState({ collapseVersion: this.state.collapseVersion + 1 });
                                            }}
                                            sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                        >
                                            <UnfoldMore sx={{ fontSize: 18 }} />
                                        </IconButton>
                                    </Tooltip>
                                    <Tooltip
                                        title={I18n.t('wm_Collapse all')}
                                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                                    >
                                        <IconButton
                                            size="small"
                                            onClick={() => {
                                                setAllGroupsCollapsed(
                                                    categoryId,
                                                    widgetGroups.map(g => g.id),
                                                    true,
                                                );
                                                this.setState({ collapseVersion: this.state.collapseVersion + 1 });
                                            }}
                                            sx={{ opacity: 0.5, '&:hover': { opacity: 1 } }}
                                        >
                                            <UnfoldLess sx={{ fontSize: 18 }} />
                                        </IconButton>
                                    </Tooltip>
                                </Box>
                            ) : null}
                        </Box>
                    </Box>
                ) : null}

                {/* Scrollable widgets */}
                {hasItems ? (
                    <Box
                        ref={this.scrollRef}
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
                    </Box>
                ) : null}
            </Box>
        );
    }
}
