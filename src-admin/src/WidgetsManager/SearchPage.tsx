/**
 * The search over all rooms. It takes the place of the shown room, and its results are the real tiles, so a found
 * light can be switched right here. What is found is decided in `search.ts`.
 */
import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, ButtonBase, Chip, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import { ArrowBack, ChevronRight, Close, Search } from '@mui/icons-material';

import { I18n, IconRoom } from '@iobroker/gui-components';

import type {
    CategoryInfo,
    CustomWidgetBase,
    CustomWidgetPlugin,
    CustomWidgetWebComponent,
    WidgetInfo,
    WidgetSettingsBase,
} from '../../../packages/dm-widgets/src/index';
import { customTileLevel, type AclResolver } from './acl';
import { AclContext } from './AclContext';
import { WM_CONTENT_CLASS } from './Category';
import type { CategorySettings } from './CategorySettingsDialog';
import { CUSTOM_WIDGET_CONFIGS } from './CustomWidgetConfigs';
import { getGroupIcon } from './groupIcons';
import { getGroupOfType, GROUP_ORDER } from './groupUtils';
import { getRoomTileProps } from './roomTransition';
import { isEmptySearch, searchTiles, type SearchRequest, type SearchRoom, type SearchTile } from './search';
import type StateContext from './StateContext';
import { normalizeColor } from './Utils';
import { resolveTranslated } from './Widgets/Generic';

/** ID of the text field, to come back to it with the keyboard */
export const SEARCH_FIELD_ID = 'wm-search';

/** The results follow the typing after this time, in ms */
const TYPING_DELAY = 250;

/** So many tiles at once: one letter may fit nearly every device, and every tile asks for its values */
const PAGE_SIZE = 40;

/** Where the results were left, for the way back from a found room */
let lastPosition = { key: '', top: 0, limit: PAGE_SIZE };

interface SearchPageProps {
    search: SearchRequest;
    onChange: (search: SearchRequest) => void;
    onClose: () => void;
    /** Go to a found room */
    onOpenRoom: (category: CategoryInfo) => void;
    categories: CategoryInfo[];
    widgets: WidgetInfo[];
    widgetSettings: Record<string, WidgetSettingsBase>;
    categorySettings: Record<string, CategorySettings>;
    stateContext: StateContext;
    getCategoryName: (category: CategoryInfo) => string;
    /** Show some tiles of a category, without its header */
    renderTiles: (category: CategoryInfo, only: ReadonlySet<string>) => React.ReactNode;
}

function getCustomKind(widget: CustomWidgetBase): string {
    const label = CUSTOM_WIDGET_CONFIGS[widget.type]?.label;
    const { pluginAdapter, pluginComponent } = widget as CustomWidgetPlugin;
    const { wcAdapter, wcTag } = widget as CustomWidgetWebComponent;
    return [typeof label === 'string' ? I18n.t(label) : '', pluginAdapter, pluginComponent, wcAdapter, wcTag]
        .filter(part => part)
        .join(' ');
}

/** All rooms and tiles that the user may see */
function collectAll(
    props: Pick<
        SearchPageProps,
        'categories' | 'widgets' | 'widgetSettings' | 'categorySettings' | 'stateContext' | 'getCategoryName'
    >,
    acl: AclResolver,
): { rooms: SearchRoom[]; tiles: SearchTile[] } {
    const { categories, widgets, widgetSettings, categorySettings, stateContext, getCategoryName } = props;
    const rooms = categories
        .filter(category => acl.categoryLevel(String(category.id)) !== 'hidden')
        .map(category => ({
            id: String(category.id),
            name: categorySettings[String(category.id)]?.name || getCategoryName(category),
            parent: category.parent ? String(category.parent) : undefined,
        }));
    const roomIds = new Set(rooms.map(({ id }) => id));

    const tiles: SearchTile[] = [];
    for (const widget of widgets) {
        const id = String(widget.id);
        const settings = widgetSettings[id];
        // A device of a hidden room may be shown in another one too
        const roomId = [widget.parent, ...(settings?.extraParents || [])].find(
            parent => parent && roomIds.has(parent) && acl.widgetLevel(settings?.acl, parent) !== 'hidden',
        );
        if (roomId) {
            const type = widget.control?.type;
            tiles.push({
                id,
                roomId,
                name:
                    settings?.name ||
                    resolveTranslated(widget.name as ioBroker.StringOrTranslated, stateContext.language) ||
                    id.split('.').pop() ||
                    '',
                kind: type ? I18n.t(`type-${type}`) : '',
                group: getGroupOfType(type),
            });
        }
    }
    for (const { id: roomId } of rooms) {
        for (const widget of categorySettings[roomId]?.customWidgets || []) {
            if (widget.type !== 'newline' && customTileLevel(acl, widget, roomId) !== 'hidden') {
                tiles.push({
                    id: widget.id,
                    roomId,
                    name: widget.name || '',
                    kind: getCustomKind(widget),
                    group: 'widgets',
                });
            }
        }
    }
    return { rooms, tiles };
}

export default function SearchPage(props: SearchPageProps): React.JSX.Element {
    const { search, categories, widgets, widgetSettings, categorySettings, stateContext, getCategoryName } = props;
    const acl = useContext(AclContext);
    const inputRef = useRef<HTMLInputElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    // The text field is ahead of the search by the typing delay
    const [text, setText] = useState(search.text);
    const sentText = useRef(search.text);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const stopTimer = (): void => {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
    };
    useEffect(() => stopTimer, []);
    useEffect(() => {
        // Changed from outside, by the "back" of the browser
        if (search.text !== sentText.current) {
            stopTimer();
            sentText.current = search.text;
            setText(search.text);
        }
    }, [search.text]);

    const send = (request: SearchRequest): void => {
        stopTimer();
        sentText.current = request.text;
        props.onChange(request);
    };
    const onType = (value: string, atOnce?: boolean): void => {
        setText(value);
        stopTimer();
        if (atOnce) {
            send({ ...search, text: value });
        } else {
            timer.current = setTimeout(() => send({ ...search, text: value }), TYPING_DELAY);
        }
    };

    const all = useMemo(
        () => collectAll({ categories, widgets, widgetSettings, categorySettings, stateContext, getCategoryName }, acl),
        [categories, widgets, widgetSettings, categorySettings, stateContext, getCategoryName, acl],
    );
    const groups = useMemo(() => {
        const used = new Set(all.tiles.map(({ group }) => group));
        return GROUP_ORDER.filter(({ id }) => used.has(id));
    }, [all]);

    const key = `${search.group}/${search.text}`;
    const [more, setMore] = useState({ key: lastPosition.key, limit: lastPosition.limit });
    const limit = more.key === key ? more.limit : PAGE_SIZE;
    const result = useMemo(() => searchTiles(all.rooms, all.tiles, search, limit), [all, search, limit]);
    const shown = result.rooms.reduce((sum, { tileIds }) => sum + tileIds.length, 0);

    // Before the browser takes the picture of the page for the change between the rooms
    useLayoutEffect(() => {
        if (contentRef.current) {
            contentRef.current.scrollTop = lastPosition.key === key ? lastPosition.top : 0;
        }
        lastPosition = { key, limit, top: contentRef.current?.scrollTop || 0 };
        // More tiles must not move those that are there
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    return (
        <Box
            role="search"
            onKeyDown={e => {
                // A dialog of a tile is a child of this page only for React
                if (e.key === 'Escape' && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) {
                    props.onClose();
                }
            }}
            sx={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}
        >
            <Box sx={{ flexShrink: 0, px: 1, pt: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                    <IconButton
                        aria-label={I18n.t('wm_Back')}
                        onClick={props.onClose}
                        sx={{ ml: -0.5 }}
                    >
                        <ArrowBack />
                    </IconButton>
                    <TextField
                        id={SEARCH_FIELD_ID}
                        inputRef={inputRef}
                        // Not on the way back from a room: the keyboard of a phone would cover the results
                        autoFocus={isEmptySearch(search)}
                        size="small"
                        value={text}
                        placeholder={I18n.t('wm_search_title')}
                        onChange={e => onType(e.target.value)}
                        onKeyDown={e => {
                            if (e.key === 'Enter') {
                                onType(text, true);
                                // Takes away the keyboard of a phone
                                inputRef.current?.blur();
                            }
                        }}
                        sx={{ flex: 1, maxWidth: 520 }}
                        slotProps={{
                            input: {
                                sx: { borderRadius: '10px' },
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <Search fontSize="small" />
                                    </InputAdornment>
                                ),
                                endAdornment: text ? (
                                    <InputAdornment position="end">
                                        <IconButton
                                            size="small"
                                            edge="end"
                                            aria-label={I18n.t('wm_Clear')}
                                            onClick={() => {
                                                onType('', true);
                                                inputRef.current?.focus();
                                            }}
                                        >
                                            <Close fontSize="small" />
                                        </IconButton>
                                    </InputAdornment>
                                ) : null,
                            },
                            htmlInput: {
                                'aria-label': I18n.t('wm_search_title'),
                                autoComplete: 'off',
                                enterKeyHint: 'search',
                            },
                        }}
                    />
                </Box>
                <Box
                    sx={{
                        display: 'flex',
                        flexWrap: { xs: 'nowrap', sm: 'wrap' },
                        gap: 1,
                        mx: -1,
                        px: 1.5,
                        pb: 1,
                        overflowX: 'auto',
                        scrollbarWidth: 'none',
                    }}
                >
                    {groups.map(({ id, name }) => {
                        const active = search.group === id;
                        return (
                            <Chip
                                key={id}
                                icon={getGroupIcon(id) || undefined}
                                label={I18n.t(name)}
                                aria-pressed={active}
                                color={active ? 'primary' : 'default'}
                                variant={active ? 'filled' : 'outlined'}
                                onClick={() => send({ text, group: active ? '' : id })}
                            />
                        );
                    })}
                </Box>
            </Box>

            <Box
                ref={contentRef}
                className={WM_CONTENT_CLASS}
                onScroll={e => (lastPosition = { key, limit, top: e.currentTarget.scrollTop })}
                sx={{ flex: 1, overflow: 'auto', px: 1.5, pb: 2 }}
            >
                <Typography
                    role="status"
                    variant="body2"
                    sx={{ color: 'text.secondary', mb: 1 }}
                >
                    {isEmptySearch(search)
                        ? I18n.t('wm_search_hint')
                        : result.rooms.length
                          ? I18n.t('wm_search_count', result.total)
                          : I18n.t('wm_search_nothing')}
                </Typography>
                {result.rooms.map(({ roomId, path, tileIds }) => {
                    const category = categories.find(({ id }) => String(id) === roomId)!;
                    const icon = typeof category.icon === 'string' ? stateContext.getImagePath(category.icon) : null;
                    const color = normalizeColor(
                        typeof category.color === 'string' ? category.color : categorySettings[roomId]?.color,
                    );
                    return (
                        <Box
                            key={roomId}
                            sx={{ mb: 2 }}
                        >
                            <ButtonBase
                                {...getRoomTileProps(roomId)}
                                onClick={() => props.onOpenRoom(category)}
                                sx={{
                                    gap: 1,
                                    maxWidth: '100%',
                                    minHeight: 40,
                                    px: 1,
                                    ml: -1,
                                    borderRadius: 2,
                                    '&:hover': { backgroundColor: 'action.hover' },
                                }}
                            >
                                <Box
                                    component="span"
                                    sx={{ display: 'flex', flexShrink: 0, color: color || 'text.secondary' }}
                                >
                                    <IconRoom
                                        name={path[path.length - 1]}
                                        id={roomId}
                                        icon={icon}
                                        size={22}
                                    />
                                </Box>
                                <Typography
                                    component="span"
                                    noWrap
                                    sx={{ fontWeight: 600 }}
                                >
                                    {path.join(' › ')}
                                </Typography>
                                <ChevronRight sx={{ fontSize: 20, color: 'text.secondary' }} />
                            </ButtonBase>
                            {tileIds.length ? props.renderTiles(category, new Set(tileIds)) : null}
                        </Box>
                    );
                })}
                {shown < result.total ? (
                    <Button
                        variant="outlined"
                        onClick={() => {
                            lastPosition = { ...lastPosition, key, limit: limit + PAGE_SIZE };
                            setMore({ key, limit: limit + PAGE_SIZE });
                        }}
                    >
                        {I18n.t('wm_search_more', result.total - shown)}
                    </Button>
                ) : null}
            </Box>
        </Box>
    );
}
