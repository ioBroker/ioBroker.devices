import React from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import {
    Add,
    ArrowBack,
    Build,
    Movie,
    PlayArrow,
    Search,
    Settings,
    SplitscreenOutlined,
    Tablet,
    UnfoldLess,
    UnfoldMore,
    ViewModule,
    Workspaces,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { I18n, Icon } from '@iobroker/gui-components';
import type StateContext from './StateContext';
import { getRoomKindColor, RoomSymbol } from './CategoryTile';
import { ROOM_HEADER_PROPS } from './roomTransition';
import type { CategoryInfo } from '../../../packages/dm-widgets/src/index';
import { IOBROKER_DISPLAY_FONT } from './iobrokerTheme';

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

/**
 * A button of the header; dimmed until the mouse is over it
 *
 * @param props Properties
 * @param props.title Tooltip; it is also the name of the button for a screen reader
 * @param props.opacity Opacity without the mouse
 * @param props.color Color of the icon
 * @param props.onClick Called with a click
 * @param props.children The icon
 */
function HeaderButton(props: {
    title: string;
    opacity: number;
    color?: 'primary' | 'default';
    onClick: () => void;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <Tooltip
            title={props.title}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            <IconButton
                size="small"
                color={props.color}
                onClick={props.onClick}
                sx={{ opacity: props.opacity, '&:hover': { opacity: 1 } }}
            >
                {props.children}
            </IconButton>
        </Tooltip>
    );
}

interface ModeButtonsProps {
    /** The page can be installed as a side panel of the browser */
    supportsSidePanel: boolean;
    /** The page is being configured */
    configMode?: boolean;
    /** "View as …" selector */
    viewAsSelect?: React.ReactNode;
    onInstallSidePanel?: () => void;
    onToggleConfigMode?: () => void;
}

/**
 * Side panel, "view as …" and the switch between playing and configuring
 *
 * @param props Properties
 */
export function ModeButtons(props: ModeButtonsProps): React.JSX.Element {
    const { configMode, onInstallSidePanel, onToggleConfigMode } = props;
    return (
        <>
            {props.supportsSidePanel && configMode && onInstallSidePanel ? (
                <HeaderButton
                    title={I18n.t('wm_Install as Side Panel')}
                    opacity={0.35}
                    onClick={onInstallSidePanel}
                >
                    <SplitscreenOutlined
                        fontSize="small"
                        sx={{ fontSize: 18 }}
                    />
                </HeaderButton>
            ) : null}
            {configMode ? props.viewAsSelect : null}
            {onToggleConfigMode ? (
                <HeaderButton
                    title={I18n.t(configMode ? 'wm_Play mode' : 'wm_Config mode')}
                    opacity={configMode ? 0.5 : 0.35}
                    onClick={onToggleConfigMode}
                >
                    {configMode ? (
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
                </HeaderButton>
            ) : null}
        </>
    );
}

interface CategoryHeaderProps {
    category: CategoryInfo;
    /** Detected name of the room; its kind is found from it */
    name: string | undefined;
    displayName: string;
    icon: string | null | undefined;
    color: string | undefined;
    backgroundColor: string | undefined;
    /** Picture behind the header */
    image: string;
    /** The page above this one; the start page has none */
    parentCategory: CategoryInfo | undefined;
    iobLook: boolean;
    isGrouped: boolean;
    wallTablet?: boolean;
    stateContext: StateContext;
    /** The buttons of {@link ModeButtons} */
    modeButtons: React.ReactNode;
    onNavigate: (category: CategoryInfo) => void;
    onSearch?: () => void;
    onAddCustomWidget?: () => void;
    onSaveScene?: () => void;
    onOpenWallTablet?: () => void;
    onToggleGrouping?: () => void;
    onOpenSettings?: () => void;
    onBackToDevices?: () => void;
    /** Only with groups */
    onCollapseAll?: (collapsed: boolean) => void;
    /** State of the place */
    children: React.ReactNode;
}

/**
 * The header of a page: way back, symbol, name and buttons, and below them the state of the place
 *
 * @param props Properties
 */
export function CategoryHeader(props: CategoryHeaderProps): React.JSX.Element {
    const {
        category,
        displayName,
        icon,
        color: catColor,
        backgroundColor: catBgColor,
        image,
        parentCategory,
        iobLook,
        isGrouped,
        wallTablet,
        stateContext,
        onNavigate,
        onSearch,
        onAddCustomWidget,
        onSaveScene,
        onOpenWallTablet,
        onToggleGrouping,
        onOpenSettings,
        onBackToDevices,
        onCollapseAll,
    } = props;
    return (
        <Box
            {...ROOM_HEADER_PROPS}
            sx={theme => ({
                flexShrink: 0,
                p: 1,
                pb: 0,
                position: 'relative',
                zIndex: 1,
                ...(image
                    ? {
                          backgroundImage: `url(${image})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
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
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, px: 0.5, position: 'relative' }}>
                {parentCategory ? (
                    <Box
                        onClick={() => onNavigate(parentCategory)}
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
                        {/* The modern symbol in the ioBroker themes; the classic looks keep a header
                            without a symbol when the room has no icon */}
                        {icon || iobLook ? (
                            <Box
                                component="span"
                                sx={theme => ({
                                    display: 'flex',
                                    color:
                                        catColor ||
                                        (iobLook
                                            ? getRoomKindColor(
                                                  category.id,
                                                  props.name,
                                                  theme.palette.mode === 'dark' ? 'dark' : 'light',
                                              )
                                            : undefined) ||
                                        'inherit',
                                })}
                            >
                                <RoomSymbol
                                    categoryId={category.id}
                                    name={props.name}
                                    icon={icon}
                                    size={28}
                                    color={catColor || undefined}
                                />
                            </Box>
                        ) : null}
                        <Typography
                            variant="h5"
                            sx={{
                                fontWeight: 700,
                                flex: 1,
                                ...(iobLook ? IOB_TITLE_SX : {}),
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
                        {icon ? (
                            <Icon
                                src={icon}
                                style={{
                                    width: 28,
                                    height: 28,
                                    color: catColor || undefined,
                                    ...(iobLook ? IOB_ROOT_ICON_STYLE : {}),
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
                        ) : null}
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            {iobLook ? (
                                <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.4 }}>
                                    {new Date().toLocaleDateString(stateContext.language, {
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
                                    ...(iobLook ? IOB_TITLE_SX : {}),
                                    color: catColor || undefined,
                                }}
                            >
                                {displayName}
                            </Typography>
                        </Box>
                    </>
                )}
                {onSearch ? (
                    <HeaderButton
                        title={I18n.t('wm_search_title')}
                        opacity={0.7}
                        onClick={onSearch}
                    >
                        <Search />
                    </HeaderButton>
                ) : null}
                {onAddCustomWidget ? (
                    <HeaderButton
                        title={I18n.t('wm_Add widget')}
                        opacity={0.5}
                        onClick={onAddCustomWidget}
                    >
                        <Add fontSize="small" />
                    </HeaderButton>
                ) : null}
                {onSaveScene ? (
                    <HeaderButton
                        title={I18n.t('wm_scene_save')}
                        opacity={0.5}
                        onClick={onSaveScene}
                    >
                        <Movie fontSize="small" />
                    </HeaderButton>
                ) : null}
                {onOpenWallTablet ? (
                    <HeaderButton
                        title={I18n.t('wm_tablet_title')}
                        opacity={wallTablet ? 1 : 0.5}
                        color={wallTablet ? 'primary' : 'default'}
                        onClick={onOpenWallTablet}
                    >
                        <Tablet fontSize="small" />
                    </HeaderButton>
                ) : null}
                {onToggleGrouping ? (
                    <HeaderButton
                        title={I18n.t(isGrouped ? 'wm_Ungroup widgets' : 'wm_Group by type')}
                        opacity={isGrouped ? 0.7 : 0.5}
                        onClick={onToggleGrouping}
                    >
                        {isGrouped ? <ViewModule fontSize="small" /> : <Workspaces sx={{ fontSize: 18 }} />}
                    </HeaderButton>
                ) : null}
                {onOpenSettings ? (
                    <HeaderButton
                        title={I18n.t('wm_Category settings')}
                        opacity={0.5}
                        onClick={onOpenSettings}
                    >
                        <Settings fontSize="small" />
                    </HeaderButton>
                ) : null}
                {props.modeButtons}
                {onBackToDevices ? (
                    <HeaderButton
                        title={I18n.t('wm_Back to devices')}
                        opacity={0.5}
                        onClick={onBackToDevices}
                    >
                        <ArrowBack fontSize="small" />
                    </HeaderButton>
                ) : null}
            </Box>

            {/* Room status summary */}
            <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Box sx={{ flex: 1 }}>{props.children}</Box>
                {onCollapseAll ? (
                    <Box sx={{ display: 'flex', ml: 'auto' }}>
                        <HeaderButton
                            title={I18n.t('wm_Expand all')}
                            opacity={0.5}
                            onClick={() => onCollapseAll(false)}
                        >
                            <UnfoldMore sx={{ fontSize: 18 }} />
                        </HeaderButton>
                        <HeaderButton
                            title={I18n.t('wm_Collapse all')}
                            opacity={0.5}
                            onClick={() => onCollapseAll(true)}
                        >
                            <UnfoldLess sx={{ fontSize: 18 }} />
                        </HeaderButton>
                    </Box>
                ) : null}
            </Box>
        </Box>
    );
}
