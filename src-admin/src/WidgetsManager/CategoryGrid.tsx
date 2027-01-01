import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { ArrowBack, DragIndicator, Star, StarBorder } from '@mui/icons-material';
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
import { I18n } from '@iobroker/gui-components';
import type StateContext from './StateContext';
import { CUSTOM_WIDGET_CONFIGS, getConfigDefault } from './CustomWidgetConfigs';
import { getFullWidthRows } from './configUtils';
import type {
    WidgetSettingsBase,
    WidgetSize,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
} from '../../../packages/dm-widgets/src/index';
import { AURA_STAGGER } from './auraTheme';
import { FAVORITES_CATEGORY } from './categoryIds';

export type OrderedItem = {
    type: 'category' | 'widget' | 'custom';
    id: string;
    data: CategoryInfo | WidgetInfo | CustomWidgetBase;
};

/** What the grids need of the page that shows them, see `Category` */
export interface GridHost {
    props: {
        category: CategoryInfo;
        widgets: WidgetInfo[];
        stateContext: StateContext;
        onToggleCustomWidgetFavorite?: (widgetId: string) => void;
    };
    /** `grid-template-columns` of the widgets */
    gridColumns: string;
    /** `grid-template-columns` for a row of category tiles */
    categoryGridColumns: string;
    getOrderedItems: () => OrderedItem[];
    renderCategoryTile: (category: CategoryInfo, isDropTarget?: boolean, isForbidden?: boolean) => React.JSX.Element;
    renderWidget: (widget: WidgetInfo) => React.JSX.Element;
    renderCustomWidget: (def: CustomWidgetBase) => React.JSX.Element;
}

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
export function GridCell(props: { gridSpan: GridSpan | undefined; children: React.ReactNode }): React.JSX.Element {
    const { gridSpan } = props;
    return gridSpan?.fullRows ? (
        <div style={{ gridColumn: gridSpan.gridColumn, ...FULL_ROW_STYLE }}>
            <FullRowCell rows={gridSpan.fullRows}>{props.children}</FullRowCell>
        </div>
    ) : (
        <div style={{ gridColumn: gridSpan?.gridColumn, gridRow: gridSpan?.gridRow }}>{props.children}</div>
    );
}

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
export function getGridColumn(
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
export function renderCategoryRow(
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
export function mapWithCategoryRows(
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
export const DRAG_OVERLAY_SX = {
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
export function DroppableCategoryTile(props: { id: string; children: React.ReactNode }): React.JSX.Element {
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

export function SortableGrid(props: {
    category: GridHost;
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
            const overIsFavorites = overId === FAVORITES_CATEGORY || overId === `drop-cat:${FAVORITES_CATEGORY}`;
            if (overIsFavorites && activeEl && activeEl.type !== 'category') {
                setDropCategoryId(null);
                setForbiddenDropId(FAVORITES_CATEGORY);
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
                overId !== FAVORITES_CATEGORY &&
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
                overId !== `drop-cat:${FAVORITES_CATEGORY}` &&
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
    const isFavoritesView = categoryId === FAVORITES_CATEGORY;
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
export function GroupSortableGrid(props: {
    category: GridHost;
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
