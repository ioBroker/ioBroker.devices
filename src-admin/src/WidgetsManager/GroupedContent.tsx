import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, ButtonBase, Collapse, IconButton, Tooltip, Typography } from '@mui/material';
import { ArrowBack, ExpandMore, Lightbulb, LightbulbOutlined } from '@mui/icons-material';
import {
    DndContext,
    DragOverlay,
    closestCenter,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragStartEvent,
    type DragEndEvent,
    type DragOverEvent,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { I18n } from '@iobroker/gui-components';
import type StateContext from './StateContext';
import { AclContext } from './AclContext';
import { writeWithFeedback } from './writeFeedback';
import {
    moveWidgetToGroup,
    findWidgetGroup,
    setGroupCollapsed,
    applyCollapsedFromStorage,
    type WidgetGroup,
} from './groupUtils';
import { getGroupIcon } from './groupIcons';
import type {
    WidgetSettingsBase,
    CustomWidgetBase,
    CategoryInfo,
    WidgetInfo,
} from '../../../packages/dm-widgets/src/index';
import { AURA_STAGGER } from './auraTheme';
import {
    DRAG_OVERLAY_SX,
    DroppableCategoryTile,
    GroupSortableGrid,
    type GridHost,
    type OrderedItem,
} from './CategoryGrid';
import { FAVORITES_CATEGORY } from './categoryIds';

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
        for (const ctrl of lightControls) {
            void writeWithFeedback(stateContext, { id: ctrl.widgetId, name: '' }, ctrl.setId, newState);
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

export function GroupedContent(props: {
    category: GridHost;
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
