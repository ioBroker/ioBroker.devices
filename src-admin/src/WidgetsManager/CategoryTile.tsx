import React from 'react';
import { Box, ButtonBase, Tooltip, Typography } from '@mui/material';
import { ChevronRight } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { I18n, IconRoom, getIconRoomColor, getIconRoomLook } from '@iobroker/gui-components';
import { formatFloat } from './Widgets';
import type StateContext from './StateContext';
import type { CategorySettings } from './CategorySettingsDialog';
import { formatPower, type CategoryStatus } from './categoryStatus';
import { normalizeColor } from './Utils';
import { getRoomTileProps } from './roomTransition';
import type { WidgetSettingsBase, CategoryInfo, WidgetInfo } from '../../../packages/dm-widgets/src/index';
import { getTileStyles } from './Widgets/Generic';
import { AURA_PIT_RESET } from './auraTheme';
import { getIoBrokerTokens } from './iobrokerTheme';
import { getGoodStateText, getOpeningTooltip, isOpenGood, TileStatus } from './CategoryStatusView';

export interface CategoryTileProps {
    category: CategoryInfo;
    /** The name to show; without one yet the tile shows dots */
    name: string | undefined;
    icon: string | null | undefined;
    color: string | undefined;
    /** Background image, without the prefix of the files */
    image: string | undefined;
    /** How the tiles show their images, a setting of the whole GUI */
    imageStyle: NonNullable<CategorySettings['imageStyle']>;
    /** Widgets of this category */
    widgets: WidgetInfo[];
    /** State of the place, as far as it is known */
    status: CategoryStatus | undefined;
    /** Values of the states of its widgets */
    values: Record<string, ioBroker.StateValue>;
    widgetSettings: Record<string, WidgetSettingsBase>;
    stateContext: StateContext;
    /** Size of the tiles, 1 = 100% */
    scale: number;
    /** A widget is dragged over the tile … */
    isDropTarget?: boolean;
    /** … and may not be dropped there */
    isForbidden?: boolean;
    onNavigate: (category: CategoryInfo) => void;
}

/**
 * The icon of a room from gui-components: a picture, file or emoji that the user picked stays;
 * otherwise the room gets the line icon of its kind, found from its name and ID. The dated inline
 * SVGs that the admin offers for rooms give way to it too. Draws in `currentColor`.
 *
 * @param props Properties
 * @param props.categoryId ID of the room
 * @param props.name Name of the room
 * @param props.icon Own icon of the room
 * @param props.size Size in pixels
 * @param props.color Color, by default that of the text
 */
export function RoomSymbol(props: {
    categoryId: string | number;
    name: string | undefined;
    icon: string | null | undefined;
    size: number;
    color?: string;
}): React.JSX.Element {
    const { categoryId, name, icon, size, color } = props;
    return (
        <IconRoom
            name={name}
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
export function getRoomKindColor(
    categoryId: string | number,
    name: string | undefined,
    mode: 'dark' | 'light',
): string | undefined {
    const look = getIconRoomLook(name, String(categoryId));
    return look ? getIconRoomColor(look, mode) : undefined;
}

/**
 * A room as a card (ioBroker themes): its symbol on a plate in the room colour, dots for what
 * needs a look (open window, motion, weak battery), the name and one line of state below.
 *
 * @param props Properties of the tile
 */
export function RoomCard(props: CategoryTileProps): React.JSX.Element {
    const {
        category,
        name,
        icon,
        widgets,
        status,
        widgetSettings,
        stateContext,
        isDropTarget,
        isForbidden,
        onNavigate,
    } = props;
    const tileColor = normalizeColor(props.color);
    const deviceCount = widgets.length;
    const isFloatComma = stateContext.isFloatComma;
    const open = status ? status.openings.filter(o => o.state !== 0 && !isOpenGood(o, widgetSettings)) : [];
    // Closed although open is their good state: no shore power …
    const missing = status ? status.openings.filter(o => o.state === 0 && isOpenGood(o, widgetSettings)) : [];

    const parts: string[] = [];
    if (status?.temperature != null) {
        parts.push(`${formatFloat(status.temperature, 1, isFloatComma)}°`);
    }
    if (status?.humidity != null) {
        parts.push(`${Math.round(status.humidity)} %`);
    }
    if (status?.power != null) {
        parts.push(formatPower(status.power, isFloatComma));
    }
    const lights = status?.lightsOn.length || 0;
    if (lights) {
        parts.push(lights === 1 ? I18n.t('wm_one_light_on') : I18n.t('wm_n_lights_on', lights.toString()));
    }
    if (open.length) {
        parts.push(open.length === 1 ? I18n.t('wm_Open') : `${open.length} × ${I18n.t('wm_Open')}`);
    }
    for (const sensor of missing) {
        parts.push(getGoodStateText(sensor, widgetSettings));
    }
    if (!parts.length && deviceCount) {
        parts.push(deviceCount === 1 ? I18n.t('wm_one_device') : I18n.t('wm_n_devices', deviceCount.toString()));
    }
    const dots: { key: string; color: 'alert' | 'light'; label: string }[] = [];
    if (status && lights) {
        dots.push({ key: 'l', color: 'light', label: status.lightsOn.join(', ') });
    }
    if (open.length || missing.length) {
        dots.push({
            key: 'o',
            color: 'alert',
            label: [
                ...open.map(o => getOpeningTooltip(o)),
                ...missing.map(o => getGoodStateText(o, widgetSettings)),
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
            {...getRoomTileProps(category.id)}
            component="div"
            onClick={() => onNavigate(category)}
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
                            getRoomKindColor(category.id, name, theme.palette.mode === 'dark' ? 'dark' : 'light') ||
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
                    <RoomSymbol
                        categoryId={category.id}
                        name={name}
                        icon={icon}
                        size={22}
                    />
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
                                        const t = getIoBrokerTokens(theme.palette.mode === 'dark' ? 'dark' : 'light');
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
                    {name ?? '...'}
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

/**
 * A room as a row across the grid: its symbol, its name and its state, over its picture if it has one
 *
 * @param props Properties of the tile
 */
export function CategoryTile(props: CategoryTileProps): React.JSX.Element {
    const {
        category,
        name,
        icon,
        image,
        imageStyle,
        widgets,
        scale,
        stateContext,
        isDropTarget,
        isForbidden,
        onNavigate,
    } = props;
    const tileColor = normalizeColor(props.color);
    const tileImage = image ? `/${stateContext.imagePrefix}${image.replace(/^\//, '')}` : '';

    return (
        <ButtonBase
            id={String(category.id)}
            {...getRoomTileProps(category.id)}
            component="div"
            onClick={() => onNavigate(category)}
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
                ...(tileImage && imageStyle === 'scrim'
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
                              ...(imageStyle === 'scrim'
                                  ? // Flat dimming layer over the full-bleed image on the tile
                                    { backgroundColor: alpha(theme.palette.background.default, 0.75) }
                                  : imageStyle === 'texture'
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
                    <RoomSymbol
                        categoryId={category.id}
                        name={name}
                        icon={icon}
                        size={Math.round(24 * scale)}
                        color={tileColor || undefined}
                    />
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
                    {name ?? '...'}
                </Typography>
                <TileStatus
                    status={props.status}
                    widgets={widgets}
                    values={props.values}
                    widgetSettings={props.widgetSettings}
                    stateContext={stateContext}
                />
            </Box>

            <ChevronRight sx={{ color: 'text.secondary', flexShrink: 0, position: 'relative', zIndex: 1 }} />
        </ButtonBase>
    );
}
