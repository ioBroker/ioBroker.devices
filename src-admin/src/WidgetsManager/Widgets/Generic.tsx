import React from 'react';
import {
    Box,
    Button,
    ButtonBase,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    type SxProps,
    TextField,
    Tooltip,
    Typography,
} from '@mui/material';
import {
    ArrowDownward,
    ArrowUpward,
    Backspace,
    BatteryAlert,
    Battery20,
    Battery50,
    Battery80,
    BatteryFull,
    Build,
    Close,
    Error as ErrorIcon,
    InfoOutlined,
    LinkOff,
    Lock,
    Settings,
    Sync,
    TrendingDown,
    TrendingFlat,
    TrendingUp,
    DeleteSweep,
    FilterAlt,
    NotificationsOff,
    Opacity,
    Science,
    SensorWindow,
    SignalCellular1Bar,
    SignalCellular2Bar,
    SignalCellular3Bar,
    SignalCellular4Bar,
    type SvgIconComponent,
} from '@mui/icons-material';
import { alpha, type Theme } from '@mui/material/styles';
import { I18n, Icon, IconConnectionState } from '@iobroker/gui-components';
import moment from 'moment/min/moment-with-locales';

import {
    WidgetGeneric as WidgetGenericBase,
    type MinMaxPeriod,
    type WidgetGenericProps as WidgetGenericPropsBase,
    type WidgetSettingsBase,
} from '../../../../packages/dm-widgets/src/index';
import type StateContext from '../StateContext';
import { normalizeColor } from '../Utils';
import { getFullWidthRows } from '../configUtils';
import { AclContext } from '../AclContext';
import type { AclLevel } from '../acl';
import {
    AURA_CONTENT_DELAY,
    AURA_RADIUS,
    AURA_TILE_DELAY,
    auraConcave,
    auraConvex,
    auraEmerge,
    auraEmergeIn,
    auraPit,
    auraRaised,
    auraSunken,
    getAuraTokens,
    isAuraTheme,
} from '../auraTheme';
import {
    IOBROKER_RADIUS,
    getIoBrokerTint,
    getIoBrokerTokens,
    getIoBrokerTypeAccent,
    isIoBrokerLightTint,
    isIoBrokerPreset,
} from '../iobrokerTheme';
import ChartDialog, { type ChartLineType, type SmoothingWindow, type SmoothingMethod, smoothData } from './ChartDialog';

/** Generic settings used by WidgetGeneric base class */
export interface WidgetGenericSettings extends WidgetSettingsBase {
    /** Show trend arrow indicator based on recent history data */
    showTrendArrow?: boolean;
    /** Trend calculation period in minutes (default 30) */
    trendMinutes?: number;
    /** Show min/max values from history: 'off' (default), last 24 hours or since midnight */
    minMaxPeriod?: MinMaxPeriod;
}

export interface WidgetGenericProps<
    TSettings extends WidgetSettingsBase = WidgetGenericSettings,
> extends WidgetGenericPropsBase<TSettings> {
    /** Host's StateContext (superset of IStateContext) */
    stateContext: StateContext;
}

/** Resolve an ioBroker StringOrTranslated value to a plain string */
export function resolveTranslated(
    text: ioBroker.StringOrTranslated | undefined | null,
    language?: ioBroker.Languages,
): string {
    if (!text) {
        return '';
    }
    if (typeof text === 'string') {
        return text;
    }
    return (language && text[language]) || text.en || Object.values(text)[0] || '';
}

/**
 * Format a number for display, replacing '.' with ',' when isFloatComma is true.
 * Use ONLY for user-visible text — never for SVG paths, API calls, or CSS values.
 */
export function formatFloat(value: number, decimals: number, isFloatComma?: boolean): string {
    const str = value.toFixed(decimals);
    return isFloatComma ? str.replace('.', ',') : str;
}

/** Reading of a sensor, split so the number can be shown big and its unit small */
export interface TileReading {
    /** The formatted number without its unit, `—` while unknown */
    value: string;
    /** Unit as declared by the device; empty when there is none */
    unit?: string;
    /** Second reading (the humidity of a temperature sensor), a quiet line below the name */
    secondary?: React.ReactNode;
}

/**
 * Font size of the symbol beside a reading. From 160px on it is that of every other tile; on a
 * narrower tile it gives way, because there the number needs the room.
 */
const READING_SYMBOL_SIZE = 'clamp(28px, 45cqi - 32px, max(40px, min(24cqi, 52px)))';

/** Longest number (in em) that stands beside the symbol; a longer one gets the full width below */
const READING_MAX_EM = 4.2;

/**
 * Width of a formatted number in em, for the bold even digits of the ioBroker frame. Lets the font
 * size follow the text in plain CSS, without measuring the rendered tile.
 */
function getNumberWidthEm(text: string): number {
    let width = 0;
    for (const char of text) {
        if (char === '.' || char === ',' || char === ' ') {
            width += 0.3;
        } else if (char === '-' || char === '°') {
            width += 0.42;
        } else {
            width += 0.59;
        }
    }
    return Math.max(width, 0.59);
}

export interface IndicatorValues {
    working: boolean | null;
    unreach: boolean | null;
    lowbat: boolean | null;
    maintain: boolean | null;
    error: string | null;
    direction: boolean | number | null;
    connected: boolean | null;
    battery: number | null;
    /** Radio signal strength in dBm — negative, closer to zero is better */
    rssi: number | null;
    filterChange: boolean | null;
    wasteAlarm: boolean | null;
    waterAlarm: boolean | null;
    /** An alarm device whose siren the user silenced — it is still in alarm */
    muted: boolean | null;
    test: boolean | null;
    /** Open-window contact of a thermostat, which is why it stopped heating */
    windowOpen: boolean | null;
}

export interface ChartSeries {
    data: { ts: number; val: number }[];
    color: string;
    name?: string;
    unit?: string;
}

/** Min/max values of the primary state over the configured period, read from the history adapter */
export interface MinMaxValues {
    min: number;
    max: number;
    /** Timestamp of the minimum */
    minTs: number;
    /** Timestamp of the maximum */
    maxTs: number;
}

export interface ExtraInfoEntry {
    id: string;
    stateName: string;
    label: string;
    unit: string;
    value: number | string | null;
    /** Resolved history ID if history is available, null otherwise */
    historyId: string | null;
}

export interface WidgetGenericState {
    name: string | null;
    icon: string | null;
    color: string | null;
    indicators: IndicatorValues;
    chartSeries: ChartSeries[];
    extraInfo: ExtraInfoEntry[];
    infoDialogOpen: boolean;
    chartDialogOpen: boolean;
    /** Trend direction based on recent history: 'up', 'down', 'stable', or null if unknown */
    trend: 'up' | 'down' | 'stable' | null;
    /** Min/max values over the configured period, or null if disabled/unknown */
    minMax: MinMaxValues | null;
    /** Seconds after which the device switches itself off, `null` when it has no such state */
    onTime: number | null;
    /** What the user has typed into the auto-off field but not committed yet */
    onTimeDraft: string | null;
    /** Chart line type synced from chart dialog settings */
    chartType: ChartLineType;
    /** Smoothing window synced from chart dialog settings */
    chartSmoothing: SmoothingWindow;
    /** Smoothing method synced from chart dialog settings */
    chartSmoothingMethod: SmoothingMethod;
    /** Extra info entry whose chart dialog is currently open */
    infoChartEntry: ExtraInfoEntry | null;
    /** PinPad dialog state */
    pinPadOpen: boolean;
    pinPadPin: string;
    /** Confirmation dialog state */
    confirmDialogOpen: boolean;
    confirmDialogMode: 'dialog' | 'pin';
    confirmDialogPin: string;
    confirmDialogText: string;
}

export const INDICATOR_NAMES = [
    'WORKING',
    'UNREACH',
    'LOWBAT',
    'MAINTAIN',
    'ERROR',
    'DIRECTION',
    'DIRECTION_ENUM',
    'CONNECTED',
    'BATTERY',
    'RSSI',
    'FILTER_CHANGE',
    'WASTE_ALARM',
    'WATER_ALARM',
    'MUTED',
    'TEST',
    'WINDOW',
] as const;

const INDICATOR_ICON_SIZE = 14;

/**
 * Plain boolean indicators. Slot, label and icon in one table so a name cannot be added to the
 * central list and then forgotten in one of the places that render it.
 */
const BOOLEAN_INDICATORS = {
    FILTER_CHANGE: { key: 'filterChange', label: 'wm_Change filter', Icon: FilterAlt },
    WASTE_ALARM: { key: 'wasteAlarm', label: 'wm_Waste container full', Icon: DeleteSweep },
    WATER_ALARM: { key: 'waterAlarm', label: 'wm_Water tank empty', Icon: Opacity },
    MUTED: { key: 'muted', label: 'wm_Alarm muted', Icon: NotificationsOff },
    TEST: { key: 'test', label: 'wm_Test mode', Icon: Science },
    WINDOW: { key: 'windowOpen', label: 'wm_Window open', Icon: SensorWindow },
} as const satisfies Record<string, { key: keyof IndicatorValues; label: string; Icon: SvgIconComponent }>;

type BooleanIndicatorName = keyof typeof BOOLEAN_INDICATORS;

export function toNumberOrNull(value: ioBroker.StateValue): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const num = Number(value);
    return isNaN(num) ? null : num;
}

/**
 * Extra info state names — shown in "i" dialog when present on a device.
 *
 * A reading that belongs to the device as a whole rather than to what its tile controls goes here
 * instead of onto the tile face: the electricity readings, and the wear and maintenance levels of a
 * vacuum. They arrive with a unit, a history and a chart for free.
 */
export const EXTRA_INFO_NAMES = [
    'ELECTRIC_POWER',
    'CURRENT',
    'VOLTAGE',
    'CONSUMPTION',
    'FREQUENCY',
    'FILTER',
    'BRUSH',
    'SIDE_BRUSH',
    'SENSORS',
    'VALVE',
    'FILTER_CONDITION',
    'FILTER_CONDITION_CARBON',
] as const;

const EXTRA_INFO_LABELS: Record<string, string> = {
    ELECTRIC_POWER: 'wm_Power',
    CURRENT: 'wm_Current',
    VOLTAGE: 'wm_Voltage',
    CONSUMPTION: 'wm_Consumption',
    FREQUENCY: 'wm_Frequency',
    FILTER: 'wm_Filter',
    BRUSH: 'wm_Brush',
    SIDE_BRUSH: 'wm_Side brush',
    SENSORS: 'wm_Sensors',
    VALVE: 'wm_Valve',
    FILTER_CONDITION: 'wm_Filter condition',
    FILTER_CONDITION_CARBON: 'wm_Carbon filter condition',
};

/** Check if the current theme is the neumorphic "styling-grey" preset */
export function isNeumorphicTheme(theme: Theme): boolean {
    return (theme as Theme & { wmPreset?: string }).wmPreset === 'styling-grey';
}

/** Check if the current theme is the deep-navy "blueDark" preset */
export function isBlueDarkTheme(theme: Theme): boolean {
    return (theme as Theme & { wmPreset?: string }).wmPreset === 'blueDark';
}

/** Check if the current theme is the warm "orangeDark" preset */
export function isOrangeDarkTheme(theme: Theme): boolean {
    return (theme as Theme & { wmPreset?: string }).wmPreset === 'orangeDark';
}

/** Check if the current theme is the neon-outline "techBlue" preset */
export function isTechBlueTheme(theme: Theme): boolean {
    return (theme as Theme & { wmPreset?: string }).wmPreset === 'techBlue';
}

/**
 * Marks the indicator cluster (battery, unreachable, error, settings gear …) of a tile.
 *
 * A theme that restyles the symbols inside a tile — Tech Blue repaints them in its blue and puts
 * a halo around them — must be able to leave those small badges alone: they are the only place in
 * the tile where colour still means something (red error, orange low battery).
 */
export const TILE_INDICATORS_CLASS = 'wm-tile-indicators';

/**
 * Marks the symbol of a tile. The ioBroker presets put a round plate behind it and paint it in the
 * colour of the device kind; the other presets leave it as it is.
 */
export const TILE_ICON_CLASS = 'wm-tile-icon';

/** Marks the status line of a tile, which the ioBroker presets paint in the colour of the kind while on */
export const TILE_STATUS_CLASS = 'wm-tile-status';

/** Check if the current theme is one of the ioBroker presets ("iobrokerDark", "iobrokerLight") */
export function isIoBrokerTheme(theme: Theme): boolean {
    return isIoBrokerPreset((theme as Theme & { wmPreset?: string }).wmPreset);
}

/** Check if the current theme is the light card preset "cleanLight" */
export function isCleanLightTheme(theme: Theme): boolean {
    return (theme as Theme & { wmPreset?: string }).wmPreset === 'cleanLight';
}

/** Corner radius of a Tech Blue tile — tighter than the panel presets, the outline stays crisp. */
const TECH_BLUE_RADIUS = '12px';

/** Corner radius of a Clean Light card — wide enough to read as paper, not as a button. */
const CLEAN_LIGHT_RADIUS = '14px';

/**
 * Shadow stack shared by the dark presets: a lit hairline along the top edge, a faint vignette
 * towards the bottom and — while active — an accent ring with a glow bleeding in from the top.
 *
 * All depth is built from *inset* shadows on purpose: a tile is rendered inside a wrapper with
 * `overflow: hidden` (see {@link WidgetGeneric.getStyleCompact}) that clips everything painted
 * beyond the tile bounds, so an outer drop shadow would never become visible. `outer` is still
 * accepted for the few places that render a tile without that wrapper.
 */
/** How a tile paints its surface — a look-and-feel choice made once on the root category. */
export type TileStyleId = 'gradient' | 'flat' | 'glass';

/**
 * Tile surface configured for this installation.
 *
 * Travels on the theme like {@link isNeumorphicTheme}'s preset does, so every widget picks it up
 * without another prop being threaded through the tree.
 *
 * @param theme Current widget theme
 * @returns The configured style, `gradient` when unset
 */
export function getTileStyleId(theme: Theme): TileStyleId {
    return (theme as Theme & { wmTileStyle?: TileStyleId }).wmTileStyle || 'gradient';
}

function getPanelCornerLight(theme: Theme, strength: number): Record<string, unknown> {
    const white = theme.palette.common.white;
    return {
        '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            padding: '1px',
            pointerEvents: 'none',
            background: `linear-gradient(to bottom right, ${alpha(white, strength)}, ${alpha(white, strength * 0.2)} 28%, transparent 55%)`,
            // Paint the gradient in the 1px padding ring only: two masks, the inner one limited to
            // the content box, subtracted from the outer one.
            WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
            WebkitMaskComposite: 'xor',
            maskComposite: 'exclude',
        },
    };
}

function getPanelShadow(theme: Theme, isActive: boolean, accent: string, outer?: string): string {
    const layers = [
        `inset 0 1px 0 ${alpha(theme.palette.common.white, isActive ? 0.1 : 0.07)}`,
        `inset 0 -20px 34px -26px ${alpha(theme.palette.common.black, 0.75)}`,
    ];
    if (isActive) {
        layers.push(`inset 0 0 0 1px ${alpha(accent, 0.35)}`, `inset 0 24px 40px -30px ${alpha(accent, 0.9)}`);
    }
    if (outer) {
        layers.push(outer);
    }
    return layers.join(', ');
}

export function getTileStyles(
    theme: Theme,
    isActive: boolean,
    accentColor?: string,
    interactive = true,
    inactiveColor?: string,
): Record<string, unknown> {
    const accent = accentColor || theme.palette.primary.main;
    const isDark = theme.palette.mode === 'dark';
    const white = theme.palette.common.white;

    const black = theme.palette.common.black;

    /**
     * Idle surface: a diagonal ramp from a lit top-left corner down into shadow at the bottom
     * right, which is what gives the tile its depth — a single flat fill reads as a sticker.
     * Three layers stack over the paper colour: the white highlight, a tint, and the falloff.
     *
     * A colour configured on the widget drives the tint but must not replace the whole stack,
     * otherwise every tile that has a colour set (most of them) would drop out of the panel look.
     */
    const tileStyle = getTileStyleId(theme);
    const idleSheen = (base: string, tint: string): string => {
        // `flat` keeps only the colour tint — without it a widget colour would stop being visible
        // at all, which is a different setting's job to control.
        if (tileStyle === 'flat') {
            return inactiveColor
                ? `linear-gradient(${alpha(inactiveColor, 0.12)}, ${alpha(inactiveColor, 0.12)}), ${base}`
                : base;
        }
        return [
            `linear-gradient(to bottom right, ${alpha(white, 0.14)}, ${alpha(white, 0.02)} 42%, transparent 62%)`,
            `linear-gradient(to bottom right, ${alpha(inactiveColor || tint, inactiveColor ? 0.22 : 0.12)}, transparent 50%)`,
            `linear-gradient(to bottom right, transparent 45%, ${alpha(black, 0.4)})`,
            base,
        ].join(', ');
    };

    /**
     * `glass` trades the opaque paper for a translucent, blurred pane so a page background shows
     * through; `flat` and `gradient` keep the tile opaque.
     *
     * Takes a plain colour only — `alpha()` parses its argument as a colour and throws on anything
     * else, so a caller whose base is a gradient has to build its translucent variant from the
     * stops instead of passing the whole gradient in here.
     */
    const surface = (paperColor: string): string => (tileStyle === 'glass' ? alpha(paperColor, 0.55) : paperColor);

    const glassExtras: Record<string, unknown> =
        tileStyle === 'glass' ? { backdropFilter: 'blur(14px) saturate(140%)' } : {};

    // The corner light belongs to the raised look; a flat surface must not carry a lit rim
    const cornerLight = (strength: number): Record<string, unknown> =>
        tileStyle === 'flat' ? {} : getPanelCornerLight(theme, strength);

    /**
     * "Aura": every tile is a soft panel pressed out of the page material — a convex surface, a
     * white rim along its lit edge and a double shadow (light up-left, dark down-right). Unlike the
     * other presets the depth comes from an OUTER shadow, so {@link WidgetGeneric.getStyleCompact}
     * lets the wrapper of an Aura tile overflow; the tile still clips its own content.
     *
     * A device that is on keeps the panel and gets a copper wash from the left plus a copper rim,
     * the way a lamp would warm the surface it stands on. A widget colour replaces the copper; a
     * colour set for the idle state only tints the panel faintly.
     */
    if (isAuraTheme(theme)) {
        const t = getAuraTokens(isDark ? 'dark' : 'light');
        let panel: string;
        if (tileStyle === 'flat') {
            panel = theme.palette.background.paper;
        } else if (tileStyle === 'glass') {
            // Built from the stops: `alpha()` cannot take the whole gradient
            panel = `linear-gradient(145deg, ${alpha(t.high, 0.55)}, ${alpha(t.low, 0.55)})`;
        } else {
            panel = auraConvex(t);
        }
        // The designed copper wash for the default accent; a colour of the widget mixes its own
        const wash = accentColor ? alpha(accentColor, isDark ? 0.24 : 0.2) : t.wash;
        const surface = isActive
            ? `linear-gradient(105deg, ${wash}, transparent 62%), ${panel}`
            : inactiveColor
              ? `linear-gradient(145deg, ${alpha(inactiveColor, isDark ? 0.16 : 0.14)}, transparent 60%), ${panel}`
              : panel;

        let borderColor = t.edge;
        if (isActive) {
            borderColor = alpha(accent, isDark ? 0.3 : 0.35);
        } else if (inactiveColor) {
            borderColor = alpha(inactiveColor, 0.3);
        }

        return {
            borderRadius: AURA_RADIUS,
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'transform 0.24s ease, box-shadow 0.24s ease, background 0.3s, border-color 0.3s',
            background: surface,
            border: `1px solid ${borderColor}`,
            // `flat` drops the lit rim on top, the shape still comes from the two shadows
            boxShadow: tileStyle === 'flat' ? `-4px -4px 9px ${t.lift}, 5px 6px 12px ${t.drop}` : auraRaised(t, 'sm'),
            ...glassExtras,
            // Marks the tile for `AuraPointerLight`, which moves the light and the tilt below
            '--wm-aura-tile': '1',
            // Own stacking context: the light on `::after` sits at z-index -1, above the panel
            // and below the content, instead of covering the icon and the label
            isolation: 'isolate',
            '&::after': {
                content: '""',
                position: 'absolute',
                inset: 0,
                zIndex: -1,
                borderRadius: 'inherit',
                pointerEvents: 'none',
                background: `radial-gradient(ellipse at var(--wm-light-x, 20%) var(--wm-light-y, 8%), ${t.glint}, transparent 56%)`,
                opacity: 0,
                transition: 'opacity 0.27s',
            },
            // Only for a real pointer — on a touch screen the hover state sticks to the last tile tapped
            '@media (hover: hover) and (pointer: fine)': {
                '&:hover::after': { opacity: 1 },
            },
            // The panel leans towards the pointer. Not while it is pressed: then the press
            // feedback below (or a widget's own `&:active`) decides.
            '@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)': {
                '&:hover:not(:active)': {
                    transform:
                        'perspective(780px) translateY(-2px) rotateX(var(--wm-tilt-x, 0deg)) rotateY(var(--wm-tilt-y, 0deg))',
                },
            },
            // Entrance: the panel grows out of a dimple (`::before`), then the content fades in
            '@media (prefers-reduced-motion: no-preference)': {
                animation: `${auraEmerge} 0.95s cubic-bezier(0.45, 0.05, 0.2, 1) backwards`,
                animationDelay: AURA_TILE_DELAY,
                '&::before': {
                    content: '""',
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: 50,
                    height: 50,
                    margin: '-25px',
                    borderRadius: '50%',
                    zIndex: 4,
                    pointerEvents: 'none',
                    background: auraConcave(t),
                    boxShadow: `${auraSunken(t)}, inset 0 0 0 1px ${alpha(t.hot, 0.18)}`,
                    animation: `${auraPit} 0.95s cubic-bezier(0.3, 0.7, 0.3, 1) both`,
                    animationDelay: AURA_TILE_DELAY,
                },
                // `:where()` keeps this at the specificity of nothing, so a child with an
                // animation of its own (a spinner, a pulsing sensor) keeps it
                ':where(&) > *': {
                    animation: `${auraEmergeIn} 0.5s ease-out backwards`,
                    animationDelay: AURA_CONTENT_DELAY,
                },
                // The badges (battery, error, settings) sit next to the tile, not in it
                [`& ~ .${TILE_INDICATORS_CLASS}`]: {
                    animation: `${auraEmergeIn} 0.5s ease-out backwards`,
                    animationDelay: AURA_CONTENT_DELAY,
                },
            },
            ...(interactive ? { '&:active': { transform: 'scale(0.982)' } } : {}),
        };
    }

    /**
     * "ioBroker": calm surfaces of the brand. A tile is set apart from the page by its surface, not
     * by a line; the inner edge light is all there is of a frame. A device that is on tints its tile
     * and gets a ring in the colour of its kind (see `getIoBrokerTypeAccent`), its symbol sits on a
     * plate of that colour and its status line takes the colour too. A device that is off stays
     * neutral, so what is on stands out.
     *
     * `accent` is the ink (text, symbols); the wash and the plate use the brighter tint of the same
     * kind, which in the light variant differs from the ink.
     */
    if (isIoBrokerTheme(theme)) {
        const mode = isDark ? 'dark' : 'light';
        const t = getIoBrokerTokens(mode);
        const tint = getIoBrokerTint(accent, mode);
        const paper = surface(t.surface);
        const wash = alpha(tint, isDark ? 0.12 : 0.24);
        // In the light variant the blue-grey surface would mix into the wash and turn amber or red
        // into a muddy grey: a tile that is on is tinted on white instead, its ring sets it apart
        // from the white page.
        const activePaper = isDark ? paper : surface(t.canvas);
        const idleWash = inactiveColor ? alpha(inactiveColor, isDark ? 0.1 : 0.14) : null;
        // `gradient` (the default) adds a faint light along the top edge, `flat` keeps the bare surface
        const topLight = tileStyle === 'flat' ? [] : [`inset 0 1px 0 ${alpha(white, isDark ? 0.06 : 0.5)}`];
        let ring: string;
        if (isActive) {
            ring = alpha(tint, isDark ? 0.35 : 0.5);
        } else if (inactiveColor) {
            ring = alpha(inactiveColor, 0.3);
        } else {
            ring = t.edge;
        }

        return {
            borderRadius: IOBROKER_RADIUS,
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'background 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease',
            background: isActive
                ? `linear-gradient(${wash}, ${wash}), ${activePaper}`
                : idleWash
                  ? `linear-gradient(${idleWash}, ${idleWash}), ${paper}`
                  : paper,
            border: 'none',
            boxShadow: [`inset 0 0 0 1px ${ring}`, ...topLight].join(', '),
            ...glassExtras,
            [`& .${TILE_ICON_CLASS}`]: {
                fontSize: '0.62em',
                padding: '0.42em',
                borderRadius: '50%',
                background: isActive ? alpha(tint, isDark ? 0.22 : 0.32) : t.plate,
                boxShadow:
                    isActive && isIoBrokerLightTint(tint, mode)
                        ? `0 0 18px ${alpha(tint, isDark ? 0.45 : 0.4)}`
                        : 'none',
                transition: 'background 0.2s ease, box-shadow 0.2s ease',
            },
            // `:not()` outranks the colour a widget sets on its own symbol, so no `!important` is
            // needed, and the indicator badges keep their own colours.
            [`& .${TILE_ICON_CLASS} .MuiSvgIcon-root:not(.${TILE_INDICATORS_CLASS} *)`]: {
                color: isActive ? accent : t.symbol,
            },
            ...(isActive
                ? {
                      // The first line only: a second one ("6 minutes ago", humidity) stays a quiet note
                      [`& .${TILE_STATUS_CLASS} .MuiTypography-root:first-of-type:not(.${TILE_INDICATORS_CLASS} *)`]: {
                          color: accent,
                      },
                  }
                : {}),
            ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
        };
    }

    // Neumorphic styling for styling-grey theme
    if (isNeumorphicTheme(theme)) {
        // The grey base is a gradient, so its translucent variant is built from the stops —
        // `surface()` would choke on the whole gradient string.
        const grey =
            tileStyle === 'glass'
                ? `linear-gradient(to bottom right, ${alpha('#232326', 0.55)}, ${alpha('#191a1c', 0.55)})`
                : 'linear-gradient(to bottom right, #232326, #191a1c)';
        return {
            borderRadius: '24px',
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isActive
                ? `linear-gradient(to bottom right, ${alpha(accent, 0.16)}, ${alpha(accent, 0.04)} 50%, transparent 70%), linear-gradient(to bottom right, transparent 45%, ${alpha(black, 0.35)}), ${grey}`
                : idleSheen(grey, white),
            border: `1px solid ${isActive ? alpha(white, 0.09) : inactiveColor ? alpha(inactiveColor, 0.28) : alpha(white, 0.055)}`,
            boxShadow: getPanelShadow(
                theme,
                isActive,
                accent,
                '6px 6px 16px rgba(0,0,0,0.5), -3px -3px 10px rgba(255,255,255,0.025)',
            ),
            ...cornerLight(isActive ? 0.3 : 0.22),
            ...glassExtras,
            ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
        };
    }

    // Deep-navy / warm-dark styling: the tile is a lifted panel rather than a white overlay, so it
    // keeps the colour cast of the page instead of turning grey. Both presets share the frame and
    // differ only in the paper colour and the primary they tint the hairline border with.
    if (isBlueDarkTheme(theme) || isOrangeDarkTheme(theme)) {
        const paper = theme.palette.background.paper;
        const idleBorder = inactiveColor ? alpha(inactiveColor, 0.32) : alpha(theme.palette.primary.main, 0.16);
        return {
            borderRadius: '16px',
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isActive
                ? `linear-gradient(to bottom right, ${alpha(white, 0.12)}, transparent 45%), linear-gradient(to bottom right, ${alpha(accent, 0.3)}, ${alpha(accent, 0.07)} 52%, transparent 72%), linear-gradient(to bottom right, transparent 45%, ${alpha(black, 0.4)}), ${surface(paper)}`
                : idleSheen(surface(paper), theme.palette.primary.main),
            border: `1px solid ${isActive ? alpha(accent, 0.38) : idleBorder}`,
            boxShadow: getPanelShadow(theme, isActive, accent, '0 6px 20px rgba(0,0,0,0.45)'),
            ...cornerLight(isActive ? 0.4 : 0.3),
            ...glassExtras,
            ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
        };
    }

    /**
     * "Tech Blue": the tile is not a raised panel but a lit outline. It keeps almost the page
     * colour and gets its shape from a hairline ring — plain while idle, and only when the device
     * is on does the ring brighten and bleed a narrow halo inwards. That halo has to be *inset*
     * for the same reason the panel presets build their depth from inset shadows: the wrapper
     * clips anything painted outside the tile.
     *
     * Every value here is deliberately low: the accent is a saturated blue on a near-black page,
     * so tints that read as subtle on paper turn into a lamp on screen. Off is genuinely dark —
     * that contrast is what makes a lit tile read as lit.
     *
     * The theme is monochrome: every symbol in a tile is repainted in the tile's own colour,
     * bright while active and dimmed while idle. Only the indicator cluster is left alone,
     * because a red error or an orange low battery must not blend into the blue.
     */
    if (isTechBlueTheme(theme)) {
        const paper = theme.palette.background.paper;
        // The ring is the theme's signature. A widget colour drives it, otherwise the accent does.
        const ring = inactiveColor || theme.palette.primary.main;
        const idleSurface =
            tileStyle === 'flat'
                ? inactiveColor
                    ? `linear-gradient(${alpha(inactiveColor, 0.1)}, ${alpha(inactiveColor, 0.1)}), ${surface(paper)}`
                    : surface(paper)
                : `linear-gradient(to bottom, ${alpha(ring, 0.06)}, transparent 60%), ${surface(paper)}`;

        return {
            borderRadius: TECH_BLUE_RADIUS,
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isActive
                ? `linear-gradient(to bottom, ${alpha(accent, 0.11)}, ${alpha(accent, 0.03)} 50%, transparent 80%), ${surface(paper)}`
                : idleSurface,
            border: `1px solid ${isActive ? alpha(accent, 0.5) : alpha(ring, 0.22)}`,
            boxShadow: isActive
                ? // A narrow halo hugging the edge: wide blur pulled back by an equally large
                  // negative spread, so the light stays at the rim instead of washing the tile.
                  `inset 0 0 30px -20px ${alpha(accent, 0.8)}, 0 0 10px ${alpha(accent, 0.16)}`
                : `inset 0 1px 0 ${alpha(white, 0.04)}`,
            // No corner light: the outline is the only light source in this theme, a lit rim on
            // top of it would read as a second one.
            ...glassExtras,
            // Monochrome pass. `:not(indicators *)` outranks the colour a widget sets on its own
            // icon — `:not()` adds the specificity of its argument — so no `!important` is needed
            // to win, and the status badges stay excluded instead of being overridden back.
            //
            // The halo is spelled out with an alpha instead of `currentColor`: at full opacity it
            // doubles the icon's own brightness and the symbol blooms.
            [`& .MuiSvgIcon-root:not(.${TILE_INDICATORS_CLASS} *)`]: {
                color: isActive ? accent : alpha(ring, 0.55),
                // An idle tile stays unlit — only what is switched on glows.
                filter: isActive ? `drop-shadow(0 0 6px ${alpha(accent, 0.4)})` : 'none',
            },
            ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
        };
    }

    /**
     * "Clean Light": white cards on a light grey page. The separation comes from the page being
     * grey while the card stays pure white, plus a hairline a shade darker than the page — the
     * classic soft drop shadow under such a card is painted outside the tile and the wrapper clips
     * it, so it cannot be what carries the look here.
     *
     * State is deliberately carried by the CONTENT, not by the surface: a card whose device is on
     * keeps its white paper and only picks up a blue rim, while the label, the toggle and the
     * chevrons inside turn accent-coloured. Washing the whole tile blue — what every other preset
     * does — would flatten the calm this design lives on.
     *
     * And no monochrome pass: unlike Tech Blue directly above, the coloured icons ARE the design
     * here (a yellow bulb, a red thermometer), so nothing repaints them.
     */
    if (isCleanLightTheme(theme)) {
        const paper = theme.palette.background.paper;
        // A widget colour tints the hairline and a whisper of the surface — never floods it.
        const tint = inactiveColor;
        const idleSurface = tint
            ? `linear-gradient(${alpha(tint, 0.06)}, ${alpha(tint, 0.06)}), ${surface(paper)}`
            : surface(paper);

        let borderColor: string;
        if (isActive) {
            borderColor = alpha(accent, 0.35);
        } else if (tint) {
            borderColor = alpha(tint, 0.3);
        } else {
            borderColor = alpha(black, 0.08);
        }

        return {
            borderRadius: CLEAN_LIGHT_RADIUS,
            boxSizing: 'border-box',
            padding: theme.spacing(2),
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isActive
                ? `linear-gradient(${alpha(accent, 0.05)}, ${alpha(accent, 0.02)}), ${surface(paper)}`
                : idleSurface,
            border: `1px solid ${borderColor}`,
            // The inset half survives the wrapper's clip and does the work; the outer half only
            // pays off where a tile is rendered without that wrapper. `flat` opts out of both.
            boxShadow:
                tileStyle === 'flat'
                    ? 'none'
                    : isActive
                      ? `inset 0 0 0 1px ${alpha(accent, 0.1)}, 0 2px 8px ${alpha(accent, 0.18)}`
                      : `inset 0 -1px 0 ${alpha(black, 0.035)}, 0 1px 3px ${alpha(black, 0.07)}`,
            ...glassExtras,
            ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
        };
    }

    let bgInactive: string;
    let borderInactive: string;
    if (inactiveColor) {
        bgInactive = alpha(inactiveColor, 0.12);
        borderInactive = alpha(inactiveColor, 0.3);
    } else {
        bgInactive = isDark ? alpha(white, 0.06) : alpha(theme.palette.common.black, 0.035);
        borderInactive = isDark ? alpha(white, 0.08) : alpha(theme.palette.common.black, 0.08);
    }

    return {
        borderRadius: '16px',
        boxSizing: 'border-box',
        padding: theme.spacing(2),
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        backgroundColor: isActive ? alpha(accent, 0.12) : bgInactive,
        border: `1.5px solid ${isActive ? alpha(accent, 0.3) : borderInactive}`,
        ...glassExtras,
        ...(interactive ? { '&:active': { transform: 'scale(0.97)' } } : {}),
    };
}

/**
 * Visual cue for a read-only widget: dimmed and without the pressed-state animation, so a tile
 * that cannot be operated does not pretend otherwise. Spread after {@link getTileStyles}.
 */
export function getReadOnlyTileStyles(): Record<string, unknown> {
    return {
        opacity: 0.72,
        cursor: 'default',
        '&:active': { transform: 'none' },
    };
}

// --- Standalone dialog components (usable outside WidgetGeneric hierarchy) ---

export interface PinPadDialogProps {
    open: boolean;
    pin: string;
    onSuccess: () => void;
    onClose: () => void;
}

/**
 * PinPad dialog with a numeric keypad for PIN entry.
 * Can be used standalone in any widget.
 */
export function PinPadDialog(props: PinPadDialogProps): React.JSX.Element | null {
    const { open, pin, onSuccess, onClose } = props;
    const [pinInput, setPinInput] = React.useState('');
    const [pinError, setPinError] = React.useState(false);

    // Reset state when dialog opens
    React.useEffect(() => {
        if (open) {
            setPinInput('');
            setPinError(false);
        }
    }, [open]);

    if (!open) {
        return null;
    }

    const pinLength = pin.length || 4;
    const dots = Array.from({ length: pinLength }, (_, i) => i < pinInput.length);

    const onDigit = (digit: string): void => {
        const next = pinInput + digit;
        if (next.length >= pin.length) {
            if (next === pin) {
                setPinInput('');
                setPinError(false);
                onSuccess();
            } else {
                setPinInput('');
                setPinError(true);
                setTimeout(() => setPinError(false), 600);
            }
        } else {
            setPinInput(next);
            setPinError(false);
        }
    };

    const onBackspace = (): void => {
        setPinInput(prev => prev.slice(0, -1));
        setPinError(false);
    };

    const keys = [
        ['1', '2', '3'],
        ['4', '5', '6'],
        ['7', '8', '9'],
        ['', '0', 'back'],
    ];

    return (
        <Dialog
            open
            onClose={onClose}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
            slotProps={{
                paper: {
                    sx: {
                        borderRadius: '24px',
                        p: 3,
                        minWidth: 280,
                        maxWidth: 320,
                    },
                },
            }}
        >
            <Typography
                variant="h6"
                sx={{ textAlign: 'center', mb: 3, fontWeight: 600 }}
            >
                {I18n.t('wm_Enter PIN')}
            </Typography>

            {/* PIN dots */}
            <Box
                sx={{
                    display: 'flex',
                    justifyContent: 'center',
                    gap: 1.5,
                    mb: 3,
                    animation: pinError ? 'wmShake 0.4s ease' : undefined,
                    '@keyframes wmShake': {
                        '0%, 100%': { transform: 'translateX(0)' },
                        '20%, 60%': { transform: 'translateX(-8px)' },
                        '40%, 80%': { transform: 'translateX(8px)' },
                    },
                }}
            >
                {dots.map((filled, i) => (
                    <Box
                        key={i}
                        sx={theme => ({
                            width: 16,
                            height: 16,
                            borderRadius: '50%',
                            border: `2px solid ${pinError ? theme.palette.error.main : theme.palette.primary.main}`,
                            backgroundColor: filled
                                ? pinError
                                    ? theme.palette.error.main
                                    : theme.palette.primary.main
                                : 'transparent',
                            transition: 'all 0.15s ease',
                        })}
                    />
                ))}
            </Box>

            {/* Keypad */}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center' }}>
                {keys.map((row, ri) => (
                    <Box
                        key={ri}
                        sx={{ display: 'flex', gap: 1 }}
                    >
                        {row.map((key, ki) => {
                            if (key === '') {
                                return (
                                    <Box
                                        key={ki}
                                        sx={{ width: 64, height: 64 }}
                                    />
                                );
                            }
                            if (key === 'back') {
                                return (
                                    <IconButton
                                        key={ki}
                                        onClick={onBackspace}
                                        disabled={pinInput.length === 0}
                                        sx={theme => ({
                                            width: 64,
                                            height: 64,
                                            color: theme.palette.text.secondary,
                                        })}
                                    >
                                        <Backspace />
                                    </IconButton>
                                );
                            }
                            return (
                                <Button
                                    key={ki}
                                    variant="text"
                                    onClick={() => onDigit(key)}
                                    sx={theme => ({
                                        width: 64,
                                        height: 64,
                                        minWidth: 0,
                                        borderRadius: '50%',
                                        fontSize: '1.5rem',
                                        fontWeight: 500,
                                        color: theme.palette.text.primary,
                                        backgroundColor: theme.palette.action.hover,
                                        '&:hover': {
                                            backgroundColor: theme.palette.action.selected,
                                        },
                                    })}
                                >
                                    {key}
                                </Button>
                            );
                        })}
                    </Box>
                ))}
            </Box>

            <Button
                variant="text"
                onClick={onClose}
                sx={{ mt: 2, alignSelf: 'center', textTransform: 'none' }}
            >
                {I18n.t('wm_Cancel')}
            </Button>
        </Dialog>
    );
}

export interface ConfirmDialogProps {
    open: boolean;
    mode: 'dialog' | 'pin';
    pin?: string;
    text?: string;
    onSuccess: () => void;
    onClose: () => void;
}

/**
 * Confirmation dialog — either a simple OK/Cancel or with PIN input.
 * Can be used standalone in any widget.
 */
export function ConfirmDialog(props: ConfirmDialogProps): React.JSX.Element | null {
    const { open, mode, pin = '', text, onSuccess, onClose } = props;
    const [pinInput, setPinInput] = React.useState('');
    const [pinError, setPinError] = React.useState(false);

    React.useEffect(() => {
        if (open) {
            setPinInput('');
            setPinError(false);
        }
    }, [open]);

    if (!open) {
        return null;
    }

    const title = text || I18n.t(mode === 'pin' ? 'wm_Enter PIN' : 'wm_Are you sure');

    const handleConfirm = (): void => {
        if (mode === 'pin') {
            if (pinInput === pin) {
                setPinInput('');
                setPinError(false);
                onSuccess();
            } else {
                setPinError(true);
            }
        } else {
            onSuccess();
        }
    };

    return (
        <Dialog
            open
            onClose={onClose}
            maxWidth="xs"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
        >
            <DialogTitle>{title}</DialogTitle>
            {mode === 'pin' ? (
                <DialogContent>
                    <TextField
                        autoFocus
                        type="password"
                        inputMode="numeric"
                        value={pinInput}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                            setPinInput(e.target.value);
                            setPinError(false);
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter') {
                                handleConfirm();
                            }
                        }}
                        error={pinError}
                        helperText={pinError ? I18n.t('wm_Wrong PIN') : undefined}
                        fullWidth
                        size="small"
                        sx={{ mt: 1 }}
                    />
                </DialogContent>
            ) : null}
            <DialogActions>
                <Button
                    variant="contained"
                    onClick={handleConfirm}
                    disabled={mode === 'pin' && !pinInput}
                >
                    {I18n.t('wm_OK')}
                </Button>
                <Button onClick={onClose}>{I18n.t('wm_Cancel')}</Button>
            </DialogActions>
        </Dialog>
    );
}

const DEFAULT_INDICATORS: IndicatorValues = {
    working: null,
    unreach: null,
    lowbat: null,
    maintain: null,
    error: null,
    direction: null,
    connected: null,
    battery: null,
    rssi: null,
    filterChange: null,
    wasteAlarm: null,
    waterAlarm: null,
    muted: null,
    test: null,
    windowOpen: null,
};

/** Pointer handlers a widget hands the tile of the ioBroker frame, see `getIobTileGesture` */
export interface IobTileGesture {
    ref: (el: HTMLElement | null) => void;
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    /** CSS cursor while hovering the tile, e.g. `ns-resize` */
    cursor: string;
    /** CSS touch-action, so the browser still scrolls the page along the other axis */
    touchAction: string;
}

export class WidgetGeneric<
    TState extends WidgetGenericState = WidgetGenericState,
    TSettings extends WidgetGenericSettings = WidgetGenericSettings,
> extends WidgetGenericBase<TState, TSettings> {
    static contextType = AclContext;
    declare context: React.ContextType<typeof AclContext>;

    /** Indicator state IDs mapped by name */
    private readonly indicatorIds: Partial<Record<(typeof INDICATOR_NAMES)[number], string>> = {};
    /** Extra info state IDs (ELECTRIC_POWER, CURRENT, etc.) */
    private readonly extraInfoIds: { id: string; stateName: string }[] = [];
    /** common.states mapping for the ERROR indicator (numeric error codes → text) */
    private errorStatesMap: Record<string, string> | null = null;
    /** `level.timer.off` — seconds after which the device switches itself off. 0 disables it. */
    private readonly onTimeId: string | null;
    private historyInstance: string | null = null;
    private chartTimer: ReturnType<typeof setInterval> | null = null;
    private trendTimer: ReturnType<typeof setInterval> | null = null;
    private minMaxTimer: ReturnType<typeof setInterval> | null = null;
    /** `common.unit` of the primary history state — resolved lazily for the min/max display */
    private minMaxUnit: string | null = null;
    protected nameRef = React.createRef<HTMLSpanElement>();

    constructor(props: WidgetGenericProps<TSettings>) {
        super(props);
        this.state = {
            name: null,
            icon: null,
            color: null,
            indicators: { ...DEFAULT_INDICATORS },
            chartSeries: [] as ChartSeries[],
            extraInfo: [] as ExtraInfoEntry[],
            infoDialogOpen: props.openDialogId === `${props.widget.id}_info`,
            chartDialogOpen: props.openDialogId === `${props.widget.id}_chart`,
            trend: null,
            minMax: null,
            chartType: 'line',
            chartSmoothing: 0,
            chartSmoothingMethod: 'average' as SmoothingMethod,
            infoChartEntry: null,
            pinPadOpen: false,
            pinPadPin: '',
            confirmDialogOpen: false,
            confirmDialogMode: 'dialog' as const,
            confirmDialogPin: '',
            confirmDialogText: '',
            onTime: null,
            onTimeDraft: null,
        } as unknown as TState;

        this.onTimeId = props.widget.control?.states?.find(s => s.name === 'ON_TIME' && s.id)?.id ?? null;

        // Collect indicator state IDs from control.states
        if (props.widget.control?.states) {
            for (const s of props.widget.control.states) {
                // A user-added state carries its object name, not a pattern tag: a datapoint someone
                // happened to call "BATTERY" is not the battery slot of the type.
                if (s.extra) {
                    continue;
                }
                if ((INDICATOR_NAMES as readonly string[]).includes(s.name) && s.id) {
                    this.indicatorIds[s.name as (typeof INDICATOR_NAMES)[number]] = s.id;
                }
                if ((EXTRA_INFO_NAMES as readonly string[]).includes(s.name) && s.id) {
                    this.extraInfoIds.push({ id: s.id, stateName: s.name });
                }
            }
        }
    }

    componentDidMount(): void {
        let state: Partial<WidgetGenericState> | undefined;
        if (this.props.widget.name && typeof this.props.widget.name === 'object') {
            if ((this.props.widget.name as ioBroker.Translated).en) {
                state = {};
                state.name = this.getText(this.props.widget.name as ioBroker.Translated);
            } else if ((this.props.widget.name as { objectId: string; property: string }).objectId) {
                this.props.stateContext.getObjectProperty(
                    (this.props.widget.name as { objectId: string; property: string }).objectId,
                    (this.props.widget.name as { objectId: string; property: string }).property,
                    this.onNameChange,
                );
            }
        } else {
            state = {};
            state.name = this.props.widget.name || '';
        }

        if (this.props.widget.icon && typeof this.props.widget.icon === 'object') {
            if (this.props.widget.icon.stateId) {
                this.props.stateContext.getState(this.props.widget.icon.stateId, this.onIconChange);
            }
        } else if (typeof this.props.widget.icon === 'string') {
            state ||= {};
            state.icon = this.props.widget.icon;
        }

        if (this.props.widget.color && typeof this.props.widget.color === 'object') {
            if (this.props.widget.color.stateId) {
                this.props.stateContext.getState(this.props.widget.color.stateId, this.onColorChange);
            }
        } else if (typeof this.props.widget.color === 'string') {
            state ||= {};
            state.color = this.props.widget.color;
        }

        if (state) {
            this.setState(state as WidgetGenericState & TState);
        }

        // Subscribe to all indicator states
        for (const name of INDICATOR_NAMES) {
            const id = this.indicatorIds[name];
            if (id) {
                this.props.stateContext.getState(id, this.onIndicatorChange);
            }
        }

        // Load common.states mapping for ERROR indicator (numeric error codes)
        const errorId = this.indicatorIds.ERROR;
        if (errorId) {
            void this.props.stateContext
                .getSocket()
                .getObject(errorId)
                .then(obj => {
                    const statesMap = (obj as ioBroker.StateObject | null)?.common?.states;
                    if (statesMap && typeof statesMap === 'object') {
                        this.errorStatesMap = statesMap as Record<string, string>;
                    }
                });
        }

        // Load extra info states (ELECTRIC_POWER, CURRENT, etc.)
        if (this.extraInfoIds.length > 0) {
            void this.loadExtraInfoMetadata();
        }

        if (this.onTimeId) {
            this.props.stateContext.getState(this.onTimeId, this.onOnTimeChange);
        }

        // Start chart data loading if configured
        this.startChartRefresh();
        this.startTrendRefresh();
        this.startMinMaxRefresh();
        this.adjustNameFontSize();
        this.loadChartType();
    }

    componentWillUnmount(): void {
        if (this.chartTimer) {
            clearInterval(this.chartTimer);
            this.chartTimer = null;
        }
        if (this.trendTimer) {
            clearInterval(this.trendTimer);
            this.trendTimer = null;
        }
        if (this.minMaxTimer) {
            clearInterval(this.minMaxTimer);
            this.minMaxTimer = null;
        }
        for (const name of INDICATOR_NAMES) {
            const id = this.indicatorIds[name];
            if (id) {
                this.props.stateContext.removeState(id, this.onIndicatorChange);
            }
        }
        for (const entry of this.extraInfoIds) {
            this.props.stateContext.removeState(entry.id, this.onExtraInfoChange);
        }
        if (this.onTimeId) {
            this.props.stateContext.removeState(this.onTimeId, this.onOnTimeChange);
        }
    }

    componentDidUpdate(prevProps: Readonly<WidgetGenericProps<TSettings>>): void {
        const prevHours = prevProps.settings?.chartHours ?? 12;
        const newHours = this.props.settings?.chartHours ?? 12;
        if (prevHours !== newHours) {
            this.startChartRefresh();
        }
        if (
            !!prevProps.settings?.showTrendArrow !== !!this.props.settings?.showTrendArrow ||
            (prevProps.settings?.trendMinutes ?? 30) !== (this.props.settings?.trendMinutes ?? 30)
        ) {
            this.startTrendRefresh();
        }
        if ((prevProps.settings?.minMaxPeriod || 'off') !== (this.props.settings?.minMaxPeriod || 'off')) {
            this.startMinMaxRefresh();
        }

        // Sync name/icon/color from widget props when they change
        const state: Partial<WidgetGenericState> = {};
        if (prevProps.widget.name !== this.props.widget.name) {
            if (this.props.widget.name && typeof this.props.widget.name === 'object') {
                if ((this.props.widget.name as ioBroker.Translated).en) {
                    state.name = this.getText(this.props.widget.name as ioBroker.Translated);
                }
            } else {
                state.name = this.props.widget.name || '';
            }
        }
        if (prevProps.widget.icon !== this.props.widget.icon) {
            if (typeof this.props.widget.icon === 'string') {
                state.icon = this.props.widget.icon || null;
            }
        }
        if (prevProps.widget.color !== this.props.widget.color) {
            if (typeof this.props.widget.color === 'string') {
                state.color = this.props.widget.color || null;
            }
        }
        // Sync from settings when they change (for plugin widgets where widget is synthetic)
        if (prevProps.settings !== this.props.settings) {
            if (this.props.settings?.name && this.props.settings.name !== prevProps.settings?.name) {
                state.name = this.props.settings.name;
            }
            if (this.props.settings?.color && this.props.settings.color !== prevProps.settings?.color) {
                state.color = this.props.settings.color;
            }
        }

        if (Object.keys(state).length) {
            this.setState(state as TState);
        }

        this.adjustNameFontSize();
    }

    static getDefaultSettings(): WidgetSettingsBase {
        return {
            size: '1x1',
            chartHours: 12,
            name: '',
            color: '',
            colorActive: '',
            showTrendArrow: false,
            trendMinutes: 30,
            minMaxPeriod: 'off',
            favorite: false,
            icon: '',
            iconActive: '',
            text: '',
            textActive: '',
        };
    }

    /** Override in subclasses to provide widget-specific settings schema items */
    // Return type uses `any` because ConfigItemPanel from @iobroker/json-config and @iobroker/dm-utils are structurally equivalent but TypeScript treats them as different types
    static override getConfigSchema(): any {
        return {
            name: 'Generic',
            schema: {
                type: 'panel',
                items: {},
            },
        };
    }

    /** Shrink the name font so it fits on one line without truncation */
    protected adjustNameFontSize(): void {
        const el = this.nameRef.current;
        if (!el) {
            return;
        }
        // Reset to CSS-defined size before measuring
        el.style.fontSize = '';
        // With overflow:hidden, scrollWidth is the full content width, clientWidth is the visible area
        if (el.scrollWidth > el.clientWidth && el.clientWidth > 0) {
            const current = parseFloat(getComputedStyle(el).fontSize);
            el.style.fontSize = `${Math.floor(current * (el.clientWidth / el.scrollWidth))}px`;
        }
    }

    private onIndicatorChange = (id: string, state: ioBroker.State): void => {
        const indicators = { ...this.state.indicators };
        let changed = false;

        for (const name of INDICATOR_NAMES) {
            if (this.indicatorIds[name] !== id) {
                continue;
            }
            switch (name) {
                case 'WORKING': {
                    const val = !!state.val;
                    if (indicators.working !== val) {
                        indicators.working = val;
                        changed = true;
                    }
                    break;
                }
                case 'UNREACH': {
                    const val = !!state.val;
                    if (indicators.unreach !== val) {
                        indicators.unreach = val;
                        changed = true;
                    }
                    break;
                }
                case 'LOWBAT': {
                    const val = !!state.val;
                    if (indicators.lowbat !== val) {
                        indicators.lowbat = val;
                        changed = true;
                    }
                    break;
                }
                case 'MAINTAIN': {
                    const val = !!state.val;
                    if (indicators.maintain !== val) {
                        indicators.maintain = val;
                        changed = true;
                    }
                    break;
                }
                case 'ERROR': {
                    const raw = state.val;
                    let val: string | null = null;
                    if (typeof raw === 'boolean') {
                        // boolean: true = error, false = ok
                        val = raw ? I18n.t('wm_Error') : null;
                    } else if (typeof raw === 'number') {
                        // number: 0 = no error, any other = error code
                        if (raw !== 0) {
                            val =
                                (this.errorStatesMap && this.errorStatesMap[String(raw)]) ||
                                `${I18n.t('wm_Error')} ${raw}`;
                        }
                    } else if (typeof raw === 'string') {
                        // string: non-empty = error text
                        val = raw || null;
                    }
                    if (indicators.error !== val) {
                        indicators.error = val;
                        changed = true;
                    }
                    break;
                }
                // A device may report direction as a flag or as an enum, under two different names,
                // and both feed the one arrow the tile shows.
                case 'DIRECTION':
                case 'DIRECTION_ENUM': {
                    const val = typeof state.val === 'number' ? state.val : !!state.val;
                    if (indicators.direction !== val) {
                        indicators.direction = val;
                        changed = true;
                    }
                    break;
                }
                case 'CONNECTED': {
                    // inverted: true value = reachable (good)
                    const val = !!state.val;
                    if (indicators.connected !== val) {
                        indicators.connected = val;
                        changed = true;
                    }
                    break;
                }
                // A state that cannot be read yet is delivered as `val: null`, and `Number(null)`
                // is 0 — which would read as an empty battery and as a perfect signal.
                case 'BATTERY': {
                    const battery = toNumberOrNull(state.val);
                    if (indicators.battery !== battery) {
                        indicators.battery = battery;
                        changed = true;
                    }
                    break;
                }
                case 'RSSI': {
                    const rssi = toNumberOrNull(state.val);
                    if (indicators.rssi !== rssi) {
                        indicators.rssi = rssi;
                        changed = true;
                    }
                    break;
                }
                case 'FILTER_CHANGE':
                case 'WASTE_ALARM':
                case 'WATER_ALARM':
                case 'MUTED':
                case 'TEST':
                case 'WINDOW': {
                    const { key } = BOOLEAN_INDICATORS[name];
                    const val = !!state.val;
                    if (indicators[key] !== val) {
                        indicators[key] = val;
                        changed = true;
                    }
                    break;
                }
            }
        }

        if (changed) {
            this.setState({ indicators } as Partial<TState> as TState);
        }
    };

    onNameChange = (
        id: string,
        property: string,
        value: string | boolean | number | ioBroker.StringOrTranslated,
    ): void => {
        const text = this.getText(typeof value === 'boolean' || typeof value === 'number' ? String(value) : value);
        const struct = this.props.widget.name as { objectId: string; property: string };
        if (this.props.widget.name && typeof this.props.widget.name === 'object' && struct.objectId) {
            if (struct.objectId === id && struct.property === property && text !== this.state.name) {
                this.setState({ name: text });
            }
        }
    };

    onColorChange = (id: string, state: ioBroker.State): void => {
        if (this.props.widget.color && typeof this.props.widget.color === 'object') {
            const struct = this.props.widget.color as { stateId?: string; mapping?: Record<string | number, string> };
            if (struct.stateId === id) {
                let color = '';
                if (struct.mapping && struct.mapping[state.val as string]) {
                    color = struct.mapping[state.val as string];
                } else if (state.val !== undefined && state.val !== null) {
                    color = (state.val as string) || '';
                }
                if (color !== this.state.color) {
                    this.setState({ color });
                }
            }
        }
    };

    onIconChange = (id: string, state: ioBroker.State): void => {
        if (this.props.widget.icon && typeof this.props.widget.icon === 'object') {
            const struct = this.props.widget.icon as { stateId?: string; mapping?: Record<string | number, string> };
            if (struct.stateId === id) {
                let iconValue = '';
                if (struct.mapping && struct.mapping[state.val as string]) {
                    iconValue = struct.mapping[state.val as string];
                } else if (state.val !== undefined && state.val !== null) {
                    iconValue = (state.val as string) || '';
                }
                if (iconValue !== this.state.icon) {
                    this.setState({ icon: iconValue });
                }
            }
        }
    };

    getText(text: ioBroker.StringOrTranslated): string {
        return resolveTranslated(text, this.props.stateContext.language);
    }

    // --- Extra info (ELECTRIC_POWER, CURRENT, VOLTAGE, etc.) ---

    /** Resolve (and cache) the default history instance. Returns '' when no history adapter is configured. */
    private async ensureHistoryInstance(): Promise<string> {
        if (this.historyInstance === null) {
            if (this.props.stateContext.defaultHistory) {
                this.historyInstance = this.props.stateContext.defaultHistory;
            } else {
                try {
                    const sysConfig =
                        await this.props.stateContext.getObject<ioBroker.SystemConfigObject>('system.config');
                    this.historyInstance = sysConfig?.common?.defaultHistory || '';
                } catch {
                    this.historyInstance = '';
                }
            }
        }
        return this.historyInstance;
    }

    private async loadExtraInfoMetadata(): Promise<void> {
        // Ensure history instance is resolved before checking history availability
        await this.ensureHistoryInstance();

        const entries: ExtraInfoEntry[] = [];
        for (const { id, stateName } of this.extraInfoIds) {
            const label = I18n.t(EXTRA_INFO_LABELS[stateName] || stateName);
            let unit = '';
            try {
                const obj = (await this.props.stateContext.getSocket().getObject(id)) as
                    | ioBroker.StateObject
                    | null
                    | undefined;
                if (obj?.common) {
                    unit = obj.common.unit || '';
                }
            } catch {
                // ignore
            }
            let historyId: string | null = null;
            if (this.historyInstance) {
                historyId = await this.resolveHistoryId(id);
            }
            entries.push({ id, stateName, label, unit, value: null, historyId });
            this.props.stateContext.getState(id, this.onExtraInfoChange);
        }
        if (entries.length > 0) {
            this.setState({ extraInfo: entries } as Partial<TState> as TState);
        }
    }

    private onOnTimeChange = (_id: string, state: ioBroker.State): void => {
        const onTime = toNumberOrNull(state.val);
        if (onTime !== this.state.onTime) {
            this.setState({ onTime } as Partial<TState> as TState);
        }
    };

    /**
     * Commit the auto-off delay the user typed. Writing per keystroke would send 6, then 60, then 600
     * on the way to "600" — and an emptied field would send 0, which switches the timer off.
     */
    protected commitOnTime(): void {
        const draft = this.state.onTimeDraft;
        if (!this.onTimeId || draft === null) {
            return;
        }
        const seconds = draft.trim() === '' ? null : Math.max(0, Math.round(Number(draft)));
        if (seconds === null || isNaN(seconds)) {
            // Nothing usable typed — drop the draft and show the device value again
            this.setState({ onTimeDraft: null } as Partial<TState> as TState);
            return;
        }
        this.setState({ onTimeDraft: null } as Partial<TState> as TState);
        if (seconds === this.state.onTime) {
            return;
        }
        // No optimistic update: the subscription reports what the device accepted, and a rejected
        // write would otherwise leave the field showing a value the device never took.
        this.setValue(this.onTimeId, seconds).catch(e =>
            console.warn(`Cannot write ${this.onTimeId}: ${e instanceof Error ? e.message : e}`),
        );
    }

    private renderOnTimeRow(): React.JSX.Element | null {
        if (!this.onTimeId) {
            return null;
        }
        return (
            <Box
                sx={theme => ({
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    py: 0.75,
                    px: 1,
                    mx: -1,
                    borderBottom: '1px solid',
                    borderColor: theme.palette.divider,
                })}
            >
                <Typography variant="body2">{I18n.t('wm_Switch off after')}</Typography>
                <TextField
                    variant="standard"
                    type="number"
                    size="small"
                    disabled={this.isReadOnly}
                    value={this.state.onTimeDraft ?? this.state.onTime ?? ''}
                    onChange={e => this.setState({ onTimeDraft: e.target.value } as Partial<TState> as TState)}
                    onBlur={() => this.commitOnTime()}
                    onKeyDown={e => {
                        if (e.key === 'Enter') {
                            this.commitOnTime();
                        }
                    }}
                    slotProps={{ htmlInput: { min: 0, style: { textAlign: 'right', width: 80 } } }}
                    helperText={I18n.t('wm_seconds, 0 = off')}
                />
            </Box>
        );
    }

    private onExtraInfoChange = (id: string, state: ioBroker.State): void => {
        this.setState(prev => ({
            extraInfo: prev.extraInfo.map(e =>
                e.id === id ? { ...e, value: state.val as number | string | null } : e,
            ),
        }));
    };

    private formatExtraInfoValue(entry: ExtraInfoEntry): string {
        if (entry.value == null) {
            return '—';
        }
        if (typeof entry.value === 'number') {
            const abs = Math.abs(entry.value);
            const str =
                abs >= 100
                    ? Math.round(entry.value).toString()
                    : abs >= 10
                      ? formatFloat(entry.value, 1, this.props.stateContext.isFloatComma)
                      : formatFloat(entry.value, 2, this.props.stateContext.isFloatComma);
            return entry.unit ? `${str} ${entry.unit}` : str;
        }
        return entry.unit ? `${entry.value} ${entry.unit}` : String(entry.value);
    }

    /** Whether the "i" dialog would have anything to show. */
    protected hasInfoDialogContent(): boolean {
        return Object.keys(this.indicatorIds).length > 0 || !!this.onTimeId;
    }

    private renderIndicatorRows(): React.JSX.Element[] {
        const { indicators } = this.state;
        const ids = this.indicatorIds;
        const rows: React.JSX.Element[] = [];

        const row = (key: string, label: string, value: string, color?: string): void => {
            rows.push(
                <Box
                    key={key}
                    sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        py: 0.75,
                        borderBottom: '1px solid',
                        borderColor: 'divider',
                    }}
                >
                    <Typography
                        variant="body2"
                        sx={{ color: 'text.secondary' }}
                    >
                        {label}
                    </Typography>
                    <Typography
                        variant="body2"
                        sx={{ fontWeight: 600, color: color || undefined }}
                    >
                        {value}
                    </Typography>
                </Box>,
            );
        };

        if (ids.CONNECTED != null) {
            const ok = indicators.connected !== false;
            row(
                'connected',
                I18n.t('wm_Connected'),
                ok ? I18n.t('wm_Yes') : I18n.t('wm_No'),
                ok ? 'success.main' : 'error.main',
            );
        }

        if (ids.UNREACH != null) {
            row(
                'unreach',
                I18n.t('wm_Unreachable'),
                indicators.unreach ? I18n.t('wm_Yes') : I18n.t('wm_No'),
                indicators.unreach ? 'error.main' : 'success.main',
            );
        }

        if (ids.ERROR != null) {
            row(
                'error',
                I18n.t('wm_Error'),
                indicators.error || I18n.t('wm_No'),
                indicators.error ? 'error.main' : 'success.main',
            );
        }

        if (ids.BATTERY != null && indicators.battery != null) {
            const pct = Math.round(indicators.battery);
            const color = pct <= 10 ? 'error.main' : pct <= 30 ? 'warning.main' : 'success.main';
            row('battery', I18n.t('wm_Battery'), `${pct}%`, color);
        }

        if (ids.LOWBAT != null) {
            row(
                'lowbat',
                I18n.t('wm_Low battery'),
                indicators.lowbat ? I18n.t('wm_Yes') : I18n.t('wm_No'),
                indicators.lowbat ? 'warning.main' : 'success.main',
            );
        }

        for (const name of Object.keys(BOOLEAN_INDICATORS) as BooleanIndicatorName[]) {
            if (ids[name] == null) {
                continue;
            }
            const { key, label } = BOOLEAN_INDICATORS[name];
            const on = !!indicators[key];
            row(key, I18n.t(label), on ? I18n.t('wm_Yes') : I18n.t('wm_No'), on ? 'warning.main' : 'success.main');
        }

        if (ids.RSSI != null && indicators.rssi != null) {
            const dbm = Math.round(indicators.rssi);
            // dBm is negative; -67 is the usual threshold for "good enough for streaming", -80 for
            // "barely connected".
            const color = dbm >= -67 ? 'success.main' : dbm >= -80 ? 'warning.main' : 'error.main';
            row('rssi', I18n.t('wm_Signal strength'), `${dbm} dBm`, color);
        }

        if (ids.MAINTAIN != null) {
            row(
                'maintain',
                I18n.t('wm_Maintenance'),
                indicators.maintain ? I18n.t('wm_Yes') : I18n.t('wm_No'),
                indicators.maintain ? 'warning.main' : 'success.main',
            );
        }

        if (ids.WORKING != null) {
            row(
                'working',
                I18n.t('wm_Working'),
                indicators.working ? I18n.t('wm_Yes') : I18n.t('wm_No'),
                indicators.working ? 'info.main' : undefined,
            );
        }

        return rows;
    }

    private renderInfoChartDialog(): React.JSX.Element | null {
        const entry = this.state.infoChartEntry;
        if (!entry?.historyId || !this.historyInstance) {
            return null;
        }
        return (
            <ChartDialog
                open
                onClose={() => {
                    this.setState({ infoChartEntry: null } as Partial<TState> as TState);
                    this.loadChartType();
                }}
                title={entry.label}
                historyIds={[{ id: entry.historyId, color: this.getAccentColor() || '#2196f3', name: entry.label }]}
                historyInstance={this.historyInstance}
                socket={this.props.stateContext.getSocket()}
                unit={entry.unit}
                isFloatComma={this.props.stateContext.isFloatComma}
                widgetId={String(this.props.widget.id)}
                instanceId={this.props.stateContext.instanceId}
            />
        );
    }

    protected renderInfoDialog(): React.JSX.Element | null {
        const hasExtra = this.state.extraInfo.length > 0;
        const hasIndicators = this.hasInfoDialogContent();
        if (!this.state.infoDialogOpen || (!hasExtra && !hasIndicators)) {
            return this.renderInfoChartDialog();
        }
        const indicatorRows = this.renderIndicatorRows();

        return (
            <>
                <Dialog
                    open
                    onClose={() => this.closeWidgetDialog('info')}
                    maxWidth="xs"
                    fullWidth
                >
                    <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
                        {this.props.settings?.name || this.state.name || '...'}
                        <IconButton
                            size="small"
                            onClick={() => this.closeWidgetDialog('info')}
                        >
                            <Close />
                        </IconButton>
                    </DialogTitle>
                    <DialogContent>
                        {this.state.extraInfo.map(entry => {
                            const hasHistory = !!entry.historyId;
                            return (
                                <Box
                                    key={entry.id}
                                    data-state-id={entry.id}
                                    onClick={
                                        hasHistory
                                            ? () =>
                                                  this.setState({ infoChartEntry: entry } as Partial<TState> as TState)
                                            : undefined
                                    }
                                    sx={theme => ({
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        py: 0.75,
                                        px: 1,
                                        mx: -1,
                                        borderBottom: '1px solid',
                                        borderColor: 'divider',
                                        ...(hasHistory
                                            ? {
                                                  cursor: 'pointer',
                                                  borderRadius: '8px',
                                                  transition: 'background-color 0.15s',
                                                  '&:hover': {
                                                      backgroundColor: alpha(theme.palette.primary.main, 0.08),
                                                  },
                                              }
                                            : {}),
                                    })}
                                >
                                    <Box>
                                        <Typography
                                            variant="body2"
                                            sx={theme => ({
                                                color: hasHistory ? theme.palette.primary.main : 'text.secondary',
                                                fontWeight: hasHistory ? 600 : 400,
                                            })}
                                        >
                                            {entry.label}
                                            {hasHistory ? ' ›' : ''}
                                        </Typography>
                                        <Typography
                                            variant="caption"
                                            sx={{
                                                color: 'text.disabled',
                                                fontSize: '0.6rem',
                                                lineHeight: 1,
                                                display: 'block',
                                            }}
                                        >
                                            {entry.id}
                                        </Typography>
                                    </Box>
                                    <Typography
                                        variant="body2"
                                        sx={{ fontWeight: 600 }}
                                    >
                                        {this.formatExtraInfoValue(entry)}
                                    </Typography>
                                </Box>
                            );
                        })}
                        {indicatorRows}
                        {this.renderOnTimeRow()}
                    </DialogContent>
                </Dialog>
                {this.renderInfoChartDialog()}
            </>
        );
    }

    /** CSS class for the widget outer container, e.g. "widget-slider" */
    protected getWidgetClass(): string {
        const type = this.props.widget.control?.type || 'unknown';
        return `widget-${type}`;
    }

    // --- Overridable tile methods ---

    // eslint-disable-next-line class-methods-use-this
    protected isTileActive(): boolean {
        return false;
    }

    /** Open a dialog and persist it in the URL hash */
    protected openWidgetDialog(type: 'chart' | 'info'): void {
        const dialogId = `${this.props.widget.id}_${type}`;
        this.props.onOpenWidgetDialog?.(dialogId);
        if (type === 'chart') {
            this.setState({ chartDialogOpen: true } as Partial<TState> as TState);
        } else {
            this.setState({ infoDialogOpen: true } as Partial<TState> as TState);
        }
    }

    /** Close a dialog and remove it from the URL hash */
    protected closeWidgetDialog(type: 'chart' | 'info'): void {
        this.props.onCloseWidgetDialog?.();
        if (type === 'chart') {
            this.setState({ chartDialogOpen: false } as Partial<TState> as TState);
        } else {
            this.setState({ infoDialogOpen: false } as Partial<TState> as TState);
        }
    }

    protected getAccentColor(): string | undefined {
        const configured = normalizeColor(this.props.settings?.colorActive || this.state.color || undefined);
        if (configured) {
            return configured;
        }
        // The ioBroker presets colour a device by its kind: amber light, teal blinds, orange heating …
        const ctx = this.props.stateContext as unknown as StateContext | undefined;
        if (ctx && isIoBrokerPreset(ctx.wmPreset)) {
            return getIoBrokerTypeAccent(this.props.widget.control?.type, ctx.wmMode);
        }
        return undefined;
    }

    protected getInactiveColor(): string | undefined {
        return normalizeColor(this.props.settings?.color || undefined);
    }

    /**
     * Canonical wrapper around `getTileStyles`. Widgets should call this instead of the raw
     * `getTileStyles` function — changes to the call signature (extra theming params, different
     * defaults, etc.) propagate everywhere automatically. Overrides only what the widget needs.
     */
    protected applyTileStyles(
        theme: Theme,
        isActive: boolean,
        opts: { interactive?: boolean; accent?: string; inactiveColor?: string } = {},
    ): Record<string, unknown> {
        const { interactive = true, accent, inactiveColor } = opts;
        const styles = getTileStyles(
            theme,
            isActive,
            accent !== undefined ? accent : this.getAccentColor(),
            interactive,
            inactiveColor !== undefined ? inactiveColor : this.getInactiveColor(),
        );
        return this.isReadOnly ? { ...styles, ...getReadOnlyTileStyles() } : styles;
    }

    // --- Permissions ---

    /** View permission the current user has on this widget. */
    protected get aclLevel(): AclLevel {
        return this.context.widgetLevel(this.props.settings?.acl, this.props.widget.parent);
    }

    /** True when the widget may be shown but not operated. */
    protected get isReadOnly(): boolean {
        return this.aclLevel === 'read';
    }

    /**
     * Write a state on behalf of this widget.
     *
     * The single write path of every widget, so that `read` cannot be circumvented by any control
     * — whichever slider, button or dialog triggered it.
     *
     * @param id State to write
     * @param value New value
     */
    protected async setValue(id: string, value: ioBroker.StateValue): Promise<void> {
        if (this.isReadOnly) {
            console.warn(`Ignored write to ${id}: widget ${String(this.props.widget.id)} is read-only`);
            return;
        }
        await this.props.stateContext.getSocket().setState(id, value);
    }

    /** True when clicking the tile triggers its action — never in read-only mode. */
    protected tileClickable(): boolean {
        return this.hasTileAction() && !this.isReadOnly;
    }

    /** Format a timestamp as a localized "time ago" string using moment */
    protected fromNow(ts: number): string {
        return moment(ts).locale(this.props.stateContext.language).fromNow();
    }

    // eslint-disable-next-line class-methods-use-this
    protected hasTileAction(): boolean {
        return false;
    }

    /** Whether this widget can open chart dialog on click (non-controllable with chart data) */
    protected hasChartAction(): boolean {
        return !this.hasTileAction() && this.state.chartSeries.length > 0;
    }

    // eslint-disable-next-line class-methods-use-this
    protected onTileClick(): void {
        // noop by default
    }

    /**
     * Returns the custom device icon if one is set, otherwise null.
     *  Subclasses that override renderTileIcon can call this to get the custom icon.
     */
    protected renderBaseIcon(): React.JSX.Element | null {
        const { icon } = this.state;
        const isActive = this.isTileActive();

        if (icon) {
            const accent = this.getAccentColor();
            const inactiveColor = this.getInactiveColor();
            return (
                <Icon
                    src={icon}
                    style={{
                        width: '1em',
                        height: '1em',
                        color: isActive ? accent || '#1976d2' : inactiveColor || 'grey',
                        transition: 'color 0.25s ease',
                    }}
                />
            );
        }
        return null;
    }

    protected renderTileIcon(): React.JSX.Element | null {
        return this.renderBaseIcon();
    }

    /**
     * The symbol of the tile inside its plate (see {@link TILE_ICON_CLASS}). Only the ioBroker
     * presets draw the plate; for the others the wrapper is invisible.
     */
    protected renderTileIconPlate(): React.JSX.Element | null {
        const icon = this.renderTileIcon();
        if (!icon) {
            return null;
        }
        return (
            <Box
                component="span"
                className={TILE_ICON_CLASS}
                sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
                {icon}
            </Box>
        );
    }

    /**
     * Widgets that draw their own tile set this to use the frame of this class in the ioBroker
     * themes instead (see {@link usesIoBrokerFrame}). Widgets without a frame of their own use it
     * anyway; content widgets (camera, weather, clock …) keep their own drawing.
     */
    static iobFrame = false;

    /** True while the widget GUI shows one of the ioBroker themes */
    protected get iobLook(): boolean {
        const ctx = this.props.stateContext as unknown as StateContext | undefined;
        return !!ctx && isIoBrokerPreset(ctx.wmPreset);
    }

    /**
     * Whether this tile is drawn with the shared frame of the ioBroker themes: symbol on a plate,
     * name, status, a big value and a row of controls, the same for every kind of device.
     */
    protected usesIoBrokerFrame(): boolean {
        if (!this.iobLook) {
            return false;
        }
        const Widget = this.constructor as typeof WidgetGeneric;
        return Widget.iobFrame || Widget.prototype.renderCompact === WidgetGeneric.prototype.renderCompact;
    }

    /**
     * The big value of the ioBroker frame (28px): brightness, position, temperature. Shown on the
     * right of the 2×1 tile and above the name of the 1×1 tile. `null` = the tile has none.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileValue(): React.ReactNode {
        return null;
    }

    /**
     * Reading of a sensor for the 1×1 tile of the ioBroker frame. A tile that only measures has no
     * use for the free space beside its symbol, so the number stands there as big as it fits and
     * the status line is left out. `null` = the tile keeps {@link renderTileValue} and its status.
     */
    // eslint-disable-next-line class-methods-use-this
    protected getTileReading(): TileReading | null {
        return null;
    }

    /**
     * Whether the status line says the same as the big value ("65 %" twice), so the ioBroker frame
     * leaves it out where it shows the value. A widget whose status adds something (the weather
     * next to the temperature) returns false.
     */
    // eslint-disable-next-line class-methods-use-this
    protected statusRepeatsValue(): boolean {
        return true;
    }

    /**
     * Row of controls at the bottom of the 2×1 and 2×2 tile of the ioBroker frame: on/off, a bar to
     * dim, up/stop/down, −/+ … Its buttons must stop the click from reaching the tile.
     * `null` = the tile shows `renderTileAction` in its header instead.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileControls(): React.JSX.Element | null {
        return null;
    }

    /**
     * Whether the values of the tile go into its status line. True for 1×1 and 1×½; the wide sizes
     * show them through `renderTileAction` instead.
     */
    protected showsStatusLine(): boolean {
        const size = this.props.settings?.size || '1x1';
        return size === '1x1' || size === '1x0.5';
    }

    // eslint-disable-next-line class-methods-use-this
    protected renderTileStatus(): React.JSX.Element | null {
        return null;
    }

    // eslint-disable-next-line class-methods-use-this
    protected renderTileAction(): React.JSX.Element | null {
        return null;
    }

    // --- Indicators ---

    protected renderIndicators(
        settingsButton?: React.JSX.Element | null,
        extraStates?: React.JSX.Element | null,
    ): React.JSX.Element | null {
        const { indicators } = this.state;
        const items: React.JSX.Element[] = [];
        const sz = INDICATOR_ICON_SIZE;

        // Unreachable — red wifi-off
        if (indicators.unreach) {
            items.push(
                <Tooltip
                    key="unreach"
                    title={I18n.t('wm_Unreachable')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    {/* Same symbol as offline devices in the object browser; the span takes the tooltip ref */}
                    <Box
                        component="span"
                        sx={{ display: 'inline-flex', color: 'error.main' }}
                    >
                        <IconConnectionState
                            state="disconnected"
                            fontSize={sz}
                        />
                    </Box>
                </Tooltip>,
            );
        }

        // Disconnected — show only when false (connected=false means disconnected)
        if (indicators.connected === false) {
            items.push(
                <Tooltip
                    key="connected"
                    title={I18n.t('wm_Disconnected')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <LinkOff sx={{ fontSize: sz, color: 'error.main' }} />
                </Tooltip>,
            );
        }

        // Error
        if (indicators.error) {
            items.push(
                <Tooltip
                    key="error"
                    title={indicators.error}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <ErrorIcon sx={{ fontSize: sz, color: 'error.main' }} />
                </Tooltip>,
            );
        }

        // Low-battery indicator (boolean)
        if (indicators.lowbat) {
            items.push(
                <Tooltip
                    key="lowbat"
                    title={I18n.t('wm_Low battery')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <BatteryAlert sx={{ fontSize: sz, color: 'warning.main' }} />
                </Tooltip>,
            );
        }

        // Battery level (numeric) — always show if available (skip if lowbat already shown)
        if (indicators.battery != null && !indicators.lowbat) {
            const pct = Math.round(indicators.battery);
            const batteryIcon =
                pct <= 10 ? (
                    <BatteryAlert sx={{ fontSize: sz, color: 'error.main' }} />
                ) : pct <= 30 ? (
                    <Battery20 sx={{ fontSize: sz, color: 'warning.main' }} />
                ) : pct <= 60 ? (
                    <Battery50 sx={{ fontSize: sz, color: 'success.main' }} />
                ) : pct <= 90 ? (
                    <Battery80 sx={{ fontSize: sz, color: 'success.main' }} />
                ) : (
                    <BatteryFull sx={{ fontSize: sz, color: 'success.main' }} />
                );
            items.push(
                <Tooltip
                    key="battery"
                    title={`${I18n.t('wm_Battery')}: ${pct}%`}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    {batteryIcon}
                </Tooltip>,
            );
        }

        for (const name of Object.keys(BOOLEAN_INDICATORS) as BooleanIndicatorName[]) {
            const { key, label, Icon: IndicatorIcon } = BOOLEAN_INDICATORS[name];
            if (!indicators[key]) {
                continue;
            }
            items.push(
                <Tooltip
                    key={key}
                    title={I18n.t(label)}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <IndicatorIcon sx={{ fontSize: sz, color: 'warning.main' }} />
                </Tooltip>,
            );
        }

        if (indicators.rssi != null) {
            const dbm = Math.round(indicators.rssi);
            const signalIcon =
                dbm >= -55 ? (
                    <SignalCellular4Bar sx={{ fontSize: sz, color: 'success.main' }} />
                ) : dbm >= -67 ? (
                    <SignalCellular3Bar sx={{ fontSize: sz, color: 'success.main' }} />
                ) : dbm >= -80 ? (
                    <SignalCellular2Bar sx={{ fontSize: sz, color: 'warning.main' }} />
                ) : (
                    <SignalCellular1Bar sx={{ fontSize: sz, color: 'error.main' }} />
                );
            items.push(
                <Tooltip
                    key="rssi"
                    title={`${I18n.t('wm_Signal strength')}: ${dbm} dBm`}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    {signalIcon}
                </Tooltip>,
            );
        }

        // Maintenance
        if (indicators.maintain) {
            items.push(
                <Tooltip
                    key="maintain"
                    title={I18n.t('wm_Maintenance')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <Build sx={{ fontSize: sz, color: 'warning.main' }} />
                </Tooltip>,
            );
        }

        // Direction — boolean: true = up/open, false = down/close (only when working)
        //             enum: 0 = none, 1 = up/open, 2 = down/close, 3 = unknown
        const showBoolDir = typeof indicators.direction === 'boolean' && indicators.working;
        if ((indicators.direction === true && showBoolDir) || indicators.direction === 1) {
            items.push(
                <Tooltip
                    key="direction"
                    title={I18n.t('wm_Up / Open')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <ArrowUpward sx={{ fontSize: sz, color: 'info.main' }} />
                </Tooltip>,
            );
        } else if ((indicators.direction === false && showBoolDir) || indicators.direction === 2) {
            items.push(
                <Tooltip
                    key="direction"
                    title={I18n.t('wm_Down / Close')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <ArrowDownward sx={{ fontSize: sz, color: 'info.main' }} />
                </Tooltip>,
            );
        }

        // Working (busy) — spinning sync icon
        if (indicators.working) {
            items.push(
                <Tooltip
                    key="working"
                    title={I18n.t('wm_Working')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <Sync
                        sx={{
                            fontSize: sz,
                            color: 'info.main',
                            animation: 'spin 1.5s linear infinite',
                            '@keyframes spin': {
                                '0%': { transform: 'rotate(0deg)' },
                                '100%': { transform: 'rotate(360deg)' },
                            },
                        }}
                    />
                </Tooltip>,
            );
        }

        // Read-only widgets look exactly like operable ones — the write path is blocked in
        // `setValue()`, but nothing tells the user why nudging the slider does nothing.
        if (this.isReadOnly) {
            items.unshift(
                <Tooltip
                    key="readOnly"
                    title={I18n.t('wm_acl_read_only')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <Lock sx={{ fontSize: INDICATOR_ICON_SIZE, color: 'text.disabled' }} />
                </Tooltip>,
            );
        }

        if (!items.length && !extraStates && !settingsButton) {
            return null;
        }

        return (
            <Box
                className={TILE_INDICATORS_CLASS}
                sx={theme => ({
                    position: 'absolute',
                    top: isNeumorphicTheme(theme) ? 'max(4px, 2cqi)' : 'max(4px, 2cqi)',
                    right: isNeumorphicTheme(theme) ? 'max(4px, 2cqi)' : 'max(4px, 2cqi)',
                    zIndex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    flexWrap: 'wrap',
                })}
            >
                {items}
                {extraStates}
                {settingsButton}
            </Box>
        );
    }

    /** Renders a standalone trend arrow, bigger than indicators, intended for right-side vertical centering */
    protected renderTrendArrow(): React.JSX.Element | null {
        const { trend } = this.state;
        if (!trend) {
            return null;
        }

        const sz = 28;
        let icon: React.JSX.Element;
        if (trend === 'up') {
            icon = <TrendingUp sx={{ fontSize: sz, color: 'success.main' }} />;
        } else if (trend === 'down') {
            icon = <TrendingDown sx={{ fontSize: sz, color: 'error.main' }} />;
        } else {
            icon = <TrendingFlat sx={{ fontSize: sz, color: 'text.secondary' }} />;
        }

        const minutes = this.props.settings?.trendMinutes || 30;
        const label =
            trend === 'up'
                ? I18n.t('wm_Trend rising')
                : trend === 'down'
                  ? I18n.t('wm_Trend falling')
                  : I18n.t('wm_Trend stable');

        return (
            <Tooltip
                title={`${label} (${minutes} min)`}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                {icon}
            </Tooltip>
        );
    }

    // --- Chart ---

    /** Override in subclasses to provide state IDs for chart display */
    // eslint-disable-next-line class-methods-use-this
    protected getHistoryIds(): { id: string; color: string; name?: string }[] {
        return [];
    }

    /** Override in subclasses to provide the unit for chart tooltip */
    // eslint-disable-next-line class-methods-use-this
    protected getChartUnit(): string | undefined {
        return undefined;
    }

    private loadChartType(): void {
        const widgetId = String(this.props.widget.id);
        const instanceId = this.props.stateContext.instanceId;
        if (!widgetId || !instanceId) {
            return;
        }
        void this.props.stateContext
            .getSocket()
            .getObject(widgetId)
            .then(obj => {
                const custom = (obj?.common as Record<string, unknown>)?.custom as
                    | Record<string, Record<string, unknown>>
                    | undefined;
                const settings = custom?.[instanceId];
                const update: Partial<WidgetGenericState> = {};
                const ct = settings?.chartType;
                if (ct && ['line', 'step-start', 'step-end'].includes(ct as string)) {
                    update.chartType = ct as ChartLineType;
                }
                const cs = settings?.chartSmoothing;
                if (typeof cs === 'number' && [0, 30, 60, 300, 600].includes(cs)) {
                    update.chartSmoothing = cs as SmoothingWindow;
                }
                const cm = settings?.chartSmoothingMethod;
                if (cm && ['average', 'min', 'max', 'median'].includes(cm as string)) {
                    update.chartSmoothingMethod = cm as SmoothingMethod;
                }
                if (Object.keys(update).length) {
                    this.setState(update as Partial<TState> as TState);
                }
            })
            .catch(() => {
                // ignore
            });
    }

    /** (Re)start loading the background chart, e.g. after the states of `getHistoryIds()` changed */
    protected startChartRefresh(): void {
        if (this.chartTimer) {
            clearInterval(this.chartTimer);
            this.chartTimer = null;
        }
        const chartHours = this.props.settings?.chartHours ?? 12;
        const historyIds = this.getHistoryIds();
        if (chartHours > 0 && historyIds.length) {
            void this.loadChartData(historyIds);
            this.chartTimer = setInterval(() => void this.loadChartData(), 60_000);
        } else if (this.state.chartSeries.length) {
            this.setState({ chartSeries: [] as ChartSeries[] } as unknown as TState);
        }
    }

    /** Cache for resolved history IDs — avoids repeated object lookups on every chart refresh */
    private resolvedHistoryIds: Record<string, string | null> = {};

    /** Returns the ID to use for history queries, resolving aliases if needed */
    private async resolveHistoryId(stateId: string): Promise<string | null> {
        if (stateId in this.resolvedHistoryIds) {
            return this.resolvedHistoryIds[stateId];
        }
        try {
            const obj = await this.props.stateContext.getObject<ioBroker.StateObject>(stateId);
            if (!obj) {
                this.resolvedHistoryIds[stateId] = null;
                return null;
            }
            if (obj.common?.custom?.[this.historyInstance!]?.enabled) {
                this.resolvedHistoryIds[stateId] = stateId;
                return stateId;
            }
            // Follow alias to target
            const aliasId = obj.common?.alias?.id;
            if (aliasId) {
                const targetId = typeof aliasId === 'object' ? aliasId.read : aliasId;
                if (targetId && targetId !== stateId) {
                    const targetObj = await this.props.stateContext.getObject<ioBroker.StateObject>(targetId);
                    if (targetObj?.common?.custom?.[this.historyInstance!]?.enabled) {
                        this.resolvedHistoryIds[stateId] = targetId;
                        return targetId;
                    }
                }
            }
        } catch {
            // ignore
        }
        this.resolvedHistoryIds[stateId] = null;
        return null;
    }

    private async loadChartData(historyIds?: { id: string; color: string; name?: string }[]): Promise<void> {
        historyIds ||= this.getHistoryIds();
        const chartHours = this.props.settings?.chartHours ?? 12;
        if (!historyIds.length || chartHours <= 0) {
            return;
        }

        const socket = this.props.stateContext.getSocket();

        const instance = await this.ensureHistoryInstance();
        if (!instance) {
            return;
        }

        const end = Date.now();
        const start = end - chartHours * 3_600_000;
        const aggregate = chartHours > 6 ? 'minmax' : 'none';

        const series: ChartSeries[] = [];
        for (const { id, color, name } of historyIds) {
            try {
                // Resolve alias: if state has no history, check alias target
                const historyId = await this.resolveHistoryId(id);
                if (!historyId) {
                    continue;
                }
                const result = await socket.getHistory(historyId, {
                    instance,
                    start,
                    end,
                    from: false,
                    ack: false,
                    q: false,
                    addId: false,
                    aggregate,
                    returnNewestEntries: true,
                });
                const data: { ts: number; val: number }[] = [];
                if (Array.isArray(result)) {
                    for (const p of result) {
                        if (p.val != null && !isNaN(Number(p.val))) {
                            data.push({ ts: p.ts, val: Number(p.val) });
                        }
                    }
                }
                series.push({ data, color, name });
            } catch (e) {
                console.warn(`Failed to load history for ${id}:`, e);
            }
        }

        this.setState({ chartSeries: series } as Partial<TState> as TState);
    }

    // --- Trend arrow ---

    private startTrendRefresh(): void {
        if (this.trendTimer) {
            clearInterval(this.trendTimer);
            this.trendTimer = null;
        }
        if (!this.props.settings?.showTrendArrow) {
            if (this.state.trend != null) {
                this.setState({ trend: null } as Partial<TState> as TState);
            }
            return;
        }
        const historyIds = this.getHistoryIds();
        if (!historyIds.length) {
            return;
        }
        void this.loadTrend(historyIds[0].id);
        this.trendTimer = setInterval(() => void this.loadTrend(historyIds[0].id), 120_000);
    }

    /** Load recent history for the primary state and compute trend direction */
    private async loadTrend(stateId: string): Promise<void> {
        // Ensure history instance is resolved
        const instance = await this.ensureHistoryInstance();
        if (!instance) {
            return;
        }

        const historyId = await this.resolveHistoryId(stateId);
        if (!historyId) {
            return;
        }

        const end = Date.now();
        const minutes = this.props.settings?.trendMinutes || 30;
        const start = end - minutes * 60_000;
        try {
            const result = await this.props.stateContext.getSocket().getHistory(historyId, {
                instance,
                start,
                end,
                from: false,
                ack: false,
                q: false,
                addId: false,
                aggregate: 'none',
                returnNewestEntries: true,
            });
            if (!Array.isArray(result) || result.length < 2) {
                return;
            }

            // Collect valid numeric points
            const points: { ts: number; val: number }[] = [];
            for (const p of result) {
                if (p.val != null && !isNaN(Number(p.val))) {
                    points.push({ ts: p.ts, val: Number(p.val) });
                }
            }
            if (points.length < 2) {
                return;
            }

            // Least-squares linear regression for robust trend detection
            const n = points.length;
            const t0 = points[0].ts;
            let sumX = 0;
            let sumY = 0;
            let sumXY = 0;
            let sumX2 = 0;
            for (const p of points) {
                const x = (p.ts - t0) / 60_000; // minutes
                sumX += x;
                sumY += p.val;
                sumXY += x * p.val;
                sumX2 += x * x;
            }
            const det = n * sumX2 - sumX * sumX;
            if (Math.abs(det) < 1e-12) {
                return;
            }
            const slope = (n * sumXY - sumY * sumX) / det; // value per minute
            const intercept = (sumY - slope * sumX) / n;
            const timeSpan = (points[n - 1].ts - t0) / 60_000;
            const totalChange = slope * timeSpan;

            // Standard deviation of residuals (noise level)
            let ssRes = 0;
            for (const p of points) {
                const x = (p.ts - t0) / 60_000;
                const res = p.val - (slope * x + intercept);
                ssRes += res * res;
            }
            const noiseStd = Math.sqrt(ssRes / Math.max(n - 2, 1));

            // Trend is significant if |totalChange| exceeds 2× noise and a minimum absolute threshold
            let trend: 'up' | 'down' | 'stable';
            if (Math.abs(totalChange) > Math.max(noiseStd * 2, 0.01)) {
                trend = totalChange > 0 ? 'up' : 'down';
            } else {
                trend = 'stable';
            }

            if (trend !== this.state.trend) {
                this.setState({ trend } as Partial<TState> as TState);
            }
        } catch {
            // ignore
        }
    }

    // --- Min/Max ---

    /** Start/stop the periodic min/max refresh according to the `minMaxPeriod` setting */
    private startMinMaxRefresh(): void {
        if (this.minMaxTimer) {
            clearInterval(this.minMaxTimer);
            this.minMaxTimer = null;
        }
        const period = this.props.settings?.minMaxPeriod || 'off';
        if (period === 'off') {
            if (this.state.minMax) {
                this.setState({ minMax: null } as Partial<TState> as TState);
            }
            return;
        }
        const historyIds = this.getHistoryIds();
        if (!historyIds.length) {
            return;
        }
        void this.loadMinMax(historyIds[0].id);
        this.minMaxTimer = setInterval(() => void this.loadMinMax(historyIds[0].id), 300_000);
    }

    /** Begin of the min/max period: midnight for 'today', 24 hours back otherwise */
    private getMinMaxStart(): number {
        if (this.props.settings?.minMaxPeriod === 'today') {
            const midnight = new Date();
            midnight.setHours(0, 0, 0, 0);
            return midnight.getTime();
        }
        return Date.now() - 24 * 3_600_000;
    }

    /** Read the minimum and maximum of the primary state over the configured period from history */
    private async loadMinMax(stateId: string): Promise<void> {
        const instance = await this.ensureHistoryInstance();
        if (!instance) {
            return;
        }
        const historyId = await this.resolveHistoryId(stateId);
        if (!historyId) {
            return;
        }

        if (this.minMaxUnit === null) {
            try {
                const obj = await this.props.stateContext.getObject<ioBroker.StateObject>(stateId);
                this.minMaxUnit = obj?.common?.unit || '';
            } catch {
                this.minMaxUnit = '';
            }
        }

        try {
            // 'minmax' keeps the extremes of every interval, so the true min/max survives the aggregation
            const result = await this.props.stateContext.getSocket().getHistory(historyId, {
                instance,
                start: this.getMinMaxStart(),
                end: Date.now(),
                from: false,
                ack: false,
                q: false,
                addId: false,
                aggregate: 'minmax',
                count: 500,
                returnNewestEntries: true,
            });
            if (!Array.isArray(result)) {
                return;
            }

            let minMax: MinMaxValues | null = null;
            for (const p of result) {
                if (p.val == null || isNaN(Number(p.val))) {
                    continue;
                }
                const val = Number(p.val);
                if (!minMax) {
                    minMax = { min: val, max: val, minTs: p.ts, maxTs: p.ts };
                } else if (val < minMax.min) {
                    minMax.min = val;
                    minMax.minTs = p.ts;
                } else if (val > minMax.max) {
                    minMax.max = val;
                    minMax.maxTs = p.ts;
                }
            }
            if (!minMax) {
                return;
            }

            const current = this.state.minMax;
            if (
                !current ||
                current.min !== minMax.min ||
                current.max !== minMax.max ||
                current.minTs !== minMax.minTs ||
                current.maxTs !== minMax.maxTs
            ) {
                this.setState({ minMax } as Partial<TState> as TState);
            }
        } catch {
            // ignore
        }
    }

    /** Renders the "▼ min ▲ max" line below the tile status. Returns null when disabled or not loaded yet. */
    protected renderMinMax(): React.JSX.Element | null {
        const period = this.props.settings?.minMaxPeriod || 'off';
        const minMax = this.state.minMax;
        if (period === 'off' || !minMax) {
            return null;
        }

        const unit = this.getChartUnit() ?? this.minMaxUnit ?? '';
        const decimals = Math.max(Math.abs(minMax.min), Math.abs(minMax.max)) >= 100 ? 0 : 1;
        const format = (value: number): string =>
            `${formatFloat(value, decimals, this.props.stateContext.isFloatComma)}${unit ? ` ${unit}` : ''}`;
        const time = (ts: number): string => moment(ts).locale(this.props.stateContext.language).format('LT');
        const periodLabel = I18n.t(period === 'today' ? 'wm_Today' : 'wm_Last 24h');

        return (
            <Tooltip
                title={`${periodLabel}: ${I18n.t('wm_Minimum')} ${format(minMax.min)} (${time(minMax.minTs)}), ${I18n.t(
                    'wm_Maximum',
                )} ${format(minMax.max)} (${time(minMax.maxTs)})`}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.75,
                        color: 'text.secondary',
                        fontSize: '0.7rem',
                        lineHeight: 1.3,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                    }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px' }}>
                        <ArrowDownward sx={{ fontSize: '1em', color: 'info.main' }} />
                        {format(minMax.min)}
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px' }}>
                        <ArrowUpward sx={{ fontSize: '1em', color: 'warning.main' }} />
                        {format(minMax.max)}
                    </Box>
                </Box>
            </Tooltip>
        );
    }

    protected renderChartDialog(): React.JSX.Element | null {
        if (!this.state.chartDialogOpen || !this.historyInstance) {
            return null;
        }
        const historyIds = this.getHistoryIds();
        if (!historyIds.length) {
            return null;
        }
        return (
            <ChartDialog
                open
                onClose={() => {
                    this.closeWidgetDialog('chart');
                    this.loadChartType();
                }}
                title={this.props.settings?.name || (this.state.name ?? '') || String(this.props.widget.id)}
                historyIds={historyIds}
                historyInstance={this.historyInstance}
                socket={this.props.stateContext.getSocket()}
                unit={this.getChartUnit()}
                isFloatComma={this.props.stateContext.isFloatComma}
                widgetId={String(this.props.widget.id)}
                instanceId={this.props.stateContext.instanceId}
            />
        );
    }

    protected renderChart(): React.JSX.Element | null {
        const { chartSeries } = this.state;
        if (!chartSeries?.length) {
            return null;
        }
        const chartHours = this.props.settings?.chartHours ?? 12;
        if (chartHours <= 0) {
            return null;
        }

        const end = Date.now();
        const start = end - chartHours * 3_600_000;
        const W = 200;
        const H = 60;

        const { chartSmoothing, chartSmoothingMethod } = this.state;

        const paths: React.JSX.Element[] = [];
        for (let i = 0; i < chartSeries.length; i++) {
            const s = chartSeries[i];
            if (s.data.length < 2) {
                continue;
            }
            const smoothed = chartSmoothing > 0 ? smoothData(s.data, chartSmoothing, chartSmoothingMethod) : s.data;
            let min = Infinity;
            let max = -Infinity;
            for (const p of smoothed) {
                if (p.val < min) {
                    min = p.val;
                }
                if (p.val > max) {
                    max = p.val;
                }
            }
            const range = max - min || 1;
            const padMin = min - range * 0.1;
            const padRange = max + range * 0.1 - padMin;

            const pts = smoothed.map(p => ({
                x: ((p.ts - start) / (end - start)) * W,
                y: H - ((p.val - padMin) / padRange) * H,
            }));

            const ct = this.state.chartType;
            let line: string;
            if (ct === 'step-start') {
                line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
                for (let j = 1; j < pts.length; j++) {
                    line += `V${pts[j].y.toFixed(1)}H${pts[j].x.toFixed(1)}`;
                }
            } else if (ct === 'step-end') {
                line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
                for (let j = 1; j < pts.length; j++) {
                    line += `H${pts[j].x.toFixed(1)}V${pts[j].y.toFixed(1)}`;
                }
            } else {
                line = pts.map((p, j) => `${j === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
            }
            const lastX = pts[pts.length - 1].x.toFixed(1);
            const firstX = pts[0].x.toFixed(1);

            paths.push(
                <React.Fragment key={i}>
                    <path
                        d={`${line} L${lastX},${H} L${firstX},${H} Z`}
                        fill={s.color}
                        opacity={0.15}
                    />
                    <path
                        d={line}
                        fill="none"
                        stroke={s.color}
                        strokeWidth="1.5"
                        opacity={0.4}
                    />
                </React.Fragment>,
            );
        }

        if (!paths.length) {
            return null;
        }

        return (
            <Box
                sx={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: '40%',
                    overflow: 'hidden',
                    pointerEvents: 'none',
                }}
            >
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    preserveAspectRatio="none"
                    style={{ width: '100%', height: '100%', display: 'block' }}
                >
                    {paths}
                </svg>
            </Box>
        );
    }

    // --- PinPad ---

    /**
     * Open the PinPad dialog.
     * On correct PIN entry, `onPinPadSuccess()` is called.
     */
    protected showPinPad(pin: string): void {
        this.setState({ pinPadOpen: true, pinPadPin: pin } as Partial<TState> as TState);
    }

    /** Override in subclass to handle successful PIN entry */
    // eslint-disable-next-line class-methods-use-this
    protected onPinPadSuccess(): void {
        // override in subclass
    }

    protected renderPinPad(): React.JSX.Element | null {
        return (
            <PinPadDialog
                open={this.state.pinPadOpen}
                pin={this.state.pinPadPin}
                onSuccess={() => {
                    this.setState({ pinPadOpen: false } as Partial<TState> as TState);
                    this.onPinPadSuccess();
                }}
                onClose={() => this.setState({ pinPadOpen: false } as Partial<TState> as TState)}
            />
        );
    }

    // --- Confirmation Dialog ---

    /**
     * Open a confirmation dialog.
     * On success, `onConfirmDialogSuccess()` is called.
     */
    protected showConfirmDialog(mode: 'dialog' | 'pin', pin?: string, text?: string): void {
        this.setState({
            confirmDialogOpen: true,
            confirmDialogMode: mode,
            confirmDialogPin: pin || '',
            confirmDialogText: text || '',
        } as Partial<TState> as TState);
    }

    /** Override in subclass to handle successful confirmation */
    // eslint-disable-next-line class-methods-use-this
    protected onConfirmDialogSuccess(): void {
        // override in subclass
    }

    /** Override in subclass to handle a cancelled/dismissed confirmation */
    // eslint-disable-next-line class-methods-use-this
    protected onConfirmDialogCancel(): void {
        // override in subclass
    }

    protected renderConfirmDialog(): React.JSX.Element | null {
        return (
            <ConfirmDialog
                open={this.state.confirmDialogOpen}
                mode={this.state.confirmDialogMode}
                pin={this.state.confirmDialogPin}
                text={this.state.confirmDialogText}
                onSuccess={() => {
                    this.setState({ confirmDialogOpen: false } as Partial<TState> as TState);
                    this.onConfirmDialogSuccess();
                }}
                onClose={() => {
                    this.setState({ confirmDialogOpen: false } as Partial<TState> as TState);
                    this.onConfirmDialogCancel();
                }}
            />
        );
    }

    // --- Settings button ---

    protected renderSettingsButton(): React.JSX.Element | null {
        const hasSettings = !!this.props.onOpenSettings;
        const hasInfo = this.state.extraInfo.length || this.hasInfoDialogContent();

        if (!hasSettings && !hasInfo) {
            return null;
        }

        return (
            <>
                {hasInfo ? (
                    <Box
                        component="span"
                        role="button"
                        tabIndex={0}
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            this.openWidgetDialog('info');
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                this.openWidgetDialog('info');
                            }
                        }}
                        sx={theme => ({
                            p: '3px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            zIndex: 1,
                            color: theme.palette.info.main,
                            opacity: 0.5,
                            transition: 'opacity 0.2s, background-color 0.2s',
                            '&:hover': {
                                opacity: 1,
                                backgroundColor: theme.palette.action.hover,
                            },
                        })}
                    >
                        <InfoOutlined sx={{ fontSize: 16 }} />
                    </Box>
                ) : null}
                {hasSettings ? (
                    <Box
                        component="span"
                        role="button"
                        tabIndex={0}
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            this.props.onOpenSettings!(this.props.widget.id);
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                this.props.onOpenSettings!(this.props.widget.id);
                            }
                        }}
                        sx={WidgetGeneric.getSettingButtonStyle()}
                    >
                        <Settings sx={{ fontSize: 16 }} />
                    </Box>
                ) : null}
                {this.renderInfoDialog()}
            </>
        );
    }

    static getStyleCompact(theme: Theme): React.CSSProperties {
        let borderRadius = '16px';
        if (isNeumorphicTheme(theme)) {
            borderRadius = '24px';
        } else if (isTechBlueTheme(theme)) {
            borderRadius = TECH_BLUE_RADIUS;
        } else if (isCleanLightTheme(theme)) {
            borderRadius = CLEAN_LIGHT_RADIUS;
        } else if (isAuraTheme(theme)) {
            borderRadius = AURA_RADIUS;
        } else if (isIoBrokerTheme(theme)) {
            borderRadius = IOBROKER_RADIUS;
        }
        // Must match the tile's own radius — the wrapper clips it, and a wider clip leaves the
        // corners of the lit outline squared off.
        return {
            position: 'relative',
            containerType: 'inline-size',
            // Aura builds its depth from a shadow OUTSIDE the tile, which the clip would cut off.
            // The tile itself still clips its content, so nothing else gets out.
            overflow: isAuraTheme(theme) ? 'visible' : 'hidden',
            borderRadius,
        };
    }

    static getStyleWide(theme: Theme): React.CSSProperties {
        const style = WidgetGeneric.getStyleCompact(theme);
        style.gridColumn = 'span 2';
        return style;
    }

    static getStyleWideTall(theme: Theme): React.CSSProperties {
        return WidgetGeneric.getStyleWide(theme);
    }

    /** 2×2: spans 2 columns AND 2 rows, so the tile occupies a square double-cell area. */
    static getStyleHuge(theme: Theme): React.CSSProperties {
        const style = WidgetGeneric.getStyleCompact(theme);
        style.gridColumn = 'span 2';
        style.gridRow = 'span 2';
        return style;
    }

    static getSettingButtonStyle(): SxProps<Theme> {
        return (theme: Theme) => ({
            p: '3px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            zIndex: 2,
            color: theme.palette.primary.main,
            opacity: 0.6,
            transition: 'opacity 0.2s, background-color 0.2s',
            '&:hover': {
                opacity: 1,
                backgroundColor: theme.palette.action.hover,
            },
        });
    }
    // --- Frame rendering ---

    renderCompact(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => {
                        const neu = isNeumorphicTheme(theme);
                        const pad = neu ? 'max(12px, 8cqi)' : 'max(16px, 10cqi)';
                        return {
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            alignItems: 'stretch',
                            width: '100%',
                            aspectRatio: '1',
                            textAlign: 'left',
                            overflow: 'hidden',
                            cursor: clickable ? 'pointer' : 'default',
                            ...this.applyTileStyles(theme, isActive),
                            ...(!clickable && { '&:active': { transform: 'none' } }),
                            padding: pad,
                        };
                    }}
                >
                    {trendArrow ? (
                        <Box
                            sx={{
                                position: 'absolute',
                                right: 'max(8px, 5cqi)',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                zIndex: 1,
                                opacity: 0.85,
                                '& .MuiSvgIcon-root': { fontSize: 'max(24px, 16cqi) !important' },
                            }}
                        >
                            {trendArrow}
                        </Box>
                    ) : null}

                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flex: 1,
                            fontSize: 'max(48px, 32cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                fontSize: 'max(0.875rem, 9cqi)',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.7rem, 7cqi)',
                                      }
                                    : {}),
                            })}
                        >
                            {this.props.settings?.name || name || '...'}
                        </Typography>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>
                    {this.renderChart()}
                </ButtonBase>
                {/* Indicators rendered OUTSIDE the ButtonBase so they remain clickable even when
                    ButtonBase is disabled (which applies `pointer-events: none` to all descendants). */}
                {indicators}
            </Box>
        );
    }

    renderWide(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleWide(theme)}
            >
                <Box
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        width: '100%',
                        height: 80,
                        position: 'relative',
                        cursor: clickable ? 'pointer' : 'default',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                    })}
                >
                    <Box
                        sx={{
                            flexShrink: 0,
                            fontSize: 'max(32px, 10cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Typography
                                ref={this.nameRef}
                                variant="body2"
                                sx={theme => ({
                                    fontWeight: 600,
                                    overflow: 'hidden',
                                    whiteSpace: 'nowrap',
                                    ...(isNeumorphicTheme(theme)
                                        ? {
                                              textTransform: 'uppercase' as const,
                                              letterSpacing: '0.08em',
                                              fontSize: '0.75rem',
                                          }
                                        : {}),
                                })}
                            >
                                {this.props.settings?.name || name || '...'}
                            </Typography>
                            {indicators}
                        </Box>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>

                    {trendArrow ? (
                        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', opacity: 0.85 }}>
                            {trendArrow}
                        </Box>
                    ) : null}
                    {this.renderTileAction()}
                    {this.renderChart()}
                </Box>
            </Box>
        );
    }

    renderWideTall(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleWideTall(theme)}
            >
                {/* Sizer: exactly 1 column wide with aspect-ratio 1 to match 1x1 tile height */}
                <Box sx={{ width: 'calc(50% - 6px)', aspectRatio: '1' }} />
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 2,
                        width: '100%',
                        height: '100%',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: clickable ? 'pointer' : 'default',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                        padding: isNeumorphicTheme(theme) ? 'max(12px, 4cqi)' : 'max(16px, 5cqi)',
                    })}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontSize: 'max(48px, 16cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                fontSize: 'max(0.875rem, 4.5cqi)',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.7rem, 3.5cqi)',
                                      }
                                    : {}),
                            })}
                        >
                            {this.props.settings?.name || name || '...'}
                        </Typography>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>

                    {trendArrow ? (
                        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', opacity: 0.85 }}>
                            {trendArrow}
                        </Box>
                    ) : null}
                    {this.renderTileAction()}
                    {this.renderChart()}
                </ButtonBase>
                {/* Indicators rendered OUTSIDE the ButtonBase so they remain clickable even when
                    ButtonBase is disabled (which applies `pointer-events: none` to all descendants). */}
                {indicators}
            </Box>
        );
    }

    /** Big value of the ioBroker frame, in the type scale of the brand: 28px bold, even digits */
    private renderIobValue(align: 'left' | 'right'): React.JSX.Element | null {
        const value = this.renderTileValue();
        if (value === null || value === undefined || value === false) {
            return null;
        }
        return (
            <Typography
                component="div"
                sx={{
                    fontSize: 28,
                    fontWeight: 700,
                    lineHeight: 1.1,
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    textAlign: align,
                    flexShrink: 0,
                    color: this.isTileActive() ? this.getAccentColor() || 'text.primary' : 'text.secondary',
                    transition: 'color 0.2s ease',
                }}
            >
                {value}
            </Typography>
        );
    }

    /**
     * Number of {@link getTileReading} beside the symbol, right-aligned, with its unit below. It is
     * sized to fit and never cut off: "101…" would be read as another value.
     *
     * @param reading Reading of the sensor
     * @param belowBadges Whether to keep clear of the badges in the top right corner of the tile
     */
    private renderIobReading(reading: TileReading, belowBadges: boolean): React.JSX.Element {
        // What the paddings of the tile, the symbol on its plate (1.14 × its font size) and the gap leave
        const room = `(100cqi - 42px - 1.14 * ${READING_SYMBOL_SIZE})`;
        const fontSize = `max(11px, min(max(34px, 20cqi), calc(${room} / ${getNumberWidthEm(reading.value).toFixed(2)})))`;
        return (
            <Box
                sx={{
                    flex: 1,
                    minWidth: 0,
                    // As high as the plate, so a number without a unit stands in line with the symbol
                    minHeight: '1.14em',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    textAlign: 'right',
                    pt: belowBadges ? '10px' : 0,
                }}
            >
                <Typography
                    component="div"
                    sx={{
                        fontSize,
                        fontWeight: 700,
                        lineHeight: 1,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        color: this.isTileActive() ? this.getAccentColor() || 'text.primary' : 'text.secondary',
                        transition: 'color 0.2s ease',
                    }}
                >
                    {reading.value}
                </Typography>
                {reading.unit ? (
                    <Typography
                        component="div"
                        noWrap
                        sx={{ fontSize: 13, fontWeight: 500, lineHeight: 1.2, color: 'text.secondary' }}
                    >
                        {reading.unit}
                    </Typography>
                ) : null}
            </Box>
        );
    }

    /**
     * Name and status in the type scale of the brand: name 15px, status 13px, one line each.
     * Without the status when the tile shows a big value: it would say the same twice ("65 %").
     *
     * @param withStatus Whether to show the status line of the widget
     * @param note Quiet line below the name instead, e.g. the second reading of a sensor
     */
    private renderIobText(withStatus: boolean, note?: React.ReactNode): React.JSX.Element {
        return (
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                    component="div"
                    sx={{
                        fontSize: 15,
                        fontWeight: 600,
                        lineHeight: 1.3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    }}
                >
                    {this.props.settings?.name || this.state.name || '...'}
                </Typography>
                {withStatus ? (
                    <Box
                        className={TILE_STATUS_CLASS}
                        sx={{
                            '& .MuiTypography-root': {
                                display: 'block',
                                fontSize: 13,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                            },
                        }}
                    >
                        {this.renderTileStatus()}
                    </Box>
                ) : null}
                {note ? (
                    <Box sx={{ '& .MuiTypography-root': { fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden' } }}>
                        {note}
                    </Box>
                ) : null}
                {this.renderMinMax()}
            </Box>
        );
    }

    /**
     * Pointer handlers for the whole tile in the ioBroker frame (1×1 and 1×½), for widgets that are
     * worked by dragging over the tile, like a blind: drag to set the position, tap to run it. The
     * handlers then take the place of the click: a tap must be told apart from a drag by them.
     * Null (the default) keeps the plain click of {@link onTileClick}.
     */
    // eslint-disable-next-line class-methods-use-this
    protected getIobTileGesture(): IobTileGesture | null {
        return null;
    }

    /**
     * Fill behind the content of the 1×1 and 1×½ tiles in the ioBroker frame, for widgets whose
     * value is a share of the tile, like the position of a blind. It is drawn first, absolutely
     * positioned in the tile, under the symbol and the texts. Null (the default) draws none.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileFill(): React.ReactNode {
        return null;
    }

    /**
     * 1×1 in the ioBroker frame: the symbol on its plate top left, the badges top right; at the
     * bottom the big value (if any), the name and the status. A sensor shows its reading beside the
     * symbol instead (see {@link getTileReading}).
     */
    renderIobCompact(): React.JSX.Element {
        const isActive = this.isTileActive();
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const chartAction = this.hasChartAction();
        const gesture = this.getIobTileGesture();
        const clickable = !gesture && (this.tileClickable() || chartAction);
        const sensor = this.getTileReading();
        const reading = sensor && getNumberWidthEm(sensor.value) <= READING_MAX_EM ? sensor : null;
        const value = reading ? null : this.renderIobValue('left');

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    ref={gesture?.ref}
                    onPointerDown={gesture?.onPointerDown}
                    onPointerMove={gesture?.onPointerMove}
                    onPointerUp={gesture?.onPointerUp}
                    onPointerCancel={gesture?.onPointerCancel}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        width: '100%',
                        aspectRatio: '1',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: gesture ? gesture.cursor : clickable ? 'pointer' : 'default',
                        ...(gesture && { touchAction: gesture.touchAction, userSelect: 'none' }),
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && !gesture && { '&:active': { transform: 'none' } }),
                        padding: '16px',
                    })}
                >
                    {this.renderTileFill()}
                    <Box
                        sx={{
                            // Positioned, so it stays above the fill of `renderTileFill`
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '10px',
                            fontSize: reading ? READING_SYMBOL_SIZE : 'clamp(40px, 24cqi, 52px)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                        {reading ? this.renderIobReading(reading, !!indicators) : null}
                    </Box>
                    <Box sx={{ position: 'relative', zIndex: 1 }}>
                        {value}
                        {this.renderIobText(!reading && (!value || !this.statusRepeatsValue()), reading?.secondary)}
                    </Box>
                    {this.renderChart()}
                </ButtonBase>
                {indicators}
            </Box>
        );
    }

    /**
     * 2×1 (and 2×2 with `huge`) in the ioBroker frame: a header with the symbol, name, status and
     * the big value; below it the row of controls of the widget. A widget without controls shows
     * its action in the header instead of the value.
     */
    renderIobMedium(huge: boolean): React.JSX.Element {
        const isActive = this.isTileActive();
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;
        const controls = this.renderTileControls();
        const value = controls ? this.renderIobValue('right') : null;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => (huge ? WidgetGeneric.getStyleHuge(theme) : WidgetGeneric.getStyleWideTall(theme))}
            >
                {/* Sizer: as high as a 1×1 tile, or as high as wide for 2×2 */}
                <Box sx={huge ? { width: '100%', aspectRatio: '1' } : { width: 'calc(50% - 6px)', aspectRatio: '1' }} />
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        gap: 1.5,
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: clickable ? 'pointer' : 'default',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                        padding: '16px',
                    })}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.5,
                            pr: indicators ? 3 : 0,
                            position: 'relative',
                            zIndex: 1,
                        }}
                    >
                        <Box
                            sx={{
                                display: 'flex',
                                flexShrink: 0,
                                fontSize: 36,
                                '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                                '& img': { width: '1em !important', height: '1em !important' },
                            }}
                        >
                            {this.renderTileIconPlate()}
                        </Box>
                        {this.renderIobText(!value || !this.statusRepeatsValue())}
                        {controls ? value : <Box sx={{ flexShrink: 0 }}>{this.renderTileAction()}</Box>}
                    </Box>
                    {controls ? (
                        <Box
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                            sx={{ position: 'relative', zIndex: 1 }}
                        >
                            {controls}
                        </Box>
                    ) : null}
                    {this.renderChart()}
                </ButtonBase>
                {indicators}
            </Box>
        );
    }

    /** Padding of the 1×½ tile: room on the right for the column of badges, so they never cover the name */
    // eslint-disable-next-line class-methods-use-this
    protected getSmallTilePadding(withIndicators: boolean): string {
        return withIndicators ? '0 34px 0 12px' : '0 12px';
    }

    /**
     * Inside of the 1×½ tile: the symbol on its plate, name and status. Shared by {@link renderSmall}
     * and the widgets with a 1×½ tile of their own (dimmer), so they look the same.
     */
    protected renderSmallContent(): React.JSX.Element {
        const { name } = this.state;
        return (
            <>
                <Box
                    sx={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        // The ioBroker plate shrinks the symbol to 0.62em: 22px in a 44px plate
                        fontSize: 36,
                        '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                        '& img': { width: '1em !important', height: '1em !important' },
                    }}
                >
                    {this.renderTileIconPlate()}
                </Box>

                <Box sx={{ position: 'relative', flex: 1, minWidth: 0 }}>
                    {/* No `nameRef`: the name is not shrunk to fit like in the square tile, it ends in "…" */}
                    <Typography
                        variant="body2"
                        sx={theme => ({
                            fontWeight: 600,
                            lineHeight: 1.3,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            ...(isNeumorphicTheme(theme)
                                ? {
                                      textTransform: 'uppercase' as const,
                                      letterSpacing: '0.08em',
                                      fontSize: '0.75rem',
                                  }
                                : {}),
                        })}
                    >
                        {this.props.settings?.name || name || '...'}
                    </Typography>
                    <Box
                        className={TILE_STATUS_CLASS}
                        sx={{
                            '& .MuiTypography-root': {
                                display: 'block',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                            },
                        }}
                    >
                        {this.renderTileStatus()}
                    </Box>
                </Box>
            </>
        );
    }

    /**
     * Badges of the 1×½ tile, outside of its control so they stay clickable — stacked in a column on
     * the right edge, beside the text instead of over the name.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderSmallIndicators(indicators: React.JSX.Element | null): React.JSX.Element | null {
        if (!indicators) {
            return null;
        }
        return (
            <Box
                sx={{
                    [`& .${TILE_INDICATORS_CLASS}`]: {
                        top: '50%',
                        right: 8,
                        transform: 'translateY(-50%)',
                        flexDirection: 'column',
                        flexWrap: 'nowrap',
                    },
                }}
            >
                {indicators}
            </Box>
        );
    }

    /**
     * 1×½: one column wide and as low as a 2×½ tile. Symbol on the left, name and status on the
     * right — the small tile that lets a phone show many devices at once.
     *
     * Offered only by widgets that keep the frame of this class (see {@link widgetSupportsSmallSize}):
     * the tile shows what `renderTileIcon` and `renderTileStatus` return, without the action and the
     * chart of the larger sizes, for which there is no room.
     */
    renderSmall(): React.JSX.Element {
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const chartAction = this.hasChartAction();
        const gesture = this.getIobTileGesture();
        const clickable = !gesture && (this.tileClickable() || chartAction);

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    ref={gesture?.ref}
                    onPointerDown={gesture?.onPointerDown}
                    onPointerMove={gesture?.onPointerMove}
                    onPointerUp={gesture?.onPointerUp}
                    onPointerCancel={gesture?.onPointerCancel}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: 1.5,
                        width: '100%',
                        height: 80,
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: gesture ? gesture.cursor : clickable ? 'pointer' : 'default',
                        ...(gesture && { touchAction: gesture.touchAction, userSelect: 'none' }),
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && !gesture && { '&:active': { transform: 'none' } }),
                        padding: this.getSmallTilePadding(!!indicators),
                    })}
                >
                    {/* The parts of renderSmallContent are positioned, so they stay above the fill */}
                    {this.renderTileFill()}
                    {this.renderSmallContent()}
                </ButtonBase>
                {this.renderSmallIndicators(indicators)}
            </Box>
        );
    }

    /**
     * Override in subclasses that opt into the 2×2 size. Defaults to renderWideTall (2×1) so widgets
     *  that don't customize 2×2 don't blow up if they ever receive that size — but normally only
     *  iFrame and EnergyFlow expose this option in their schema.
     */
    renderHuge(): React.JSX.Element {
        return this.renderWideTall();
    }

    /**
     * Full-width tile (`fullx0.5`, `fullx1`, `fullx2`): spans the whole row and must fill the
     * height of the cell `Category` sizes for it (`height: 100%`). Only widgets that offer these
     * sizes in their schema override it; the others show their 2-column look.
     *
     * @param rows Height in rows: ½ (80px), one or two
     */
    renderFull(rows: 0.5 | 1 | 2): React.JSX.Element {
        if (rows === 2) {
            return this.renderHuge();
        }
        return rows === 1 ? this.renderWideTall() : this.renderWide();
    }

    render(): React.JSX.Element {
        const size = this.props.settings?.size || '1x1';
        const fullRows = getFullWidthRows(size);
        let widget: React.JSX.Element;
        const iob = this.usesIoBrokerFrame();
        if (fullRows) {
            widget = this.renderFull(fullRows);
        } else if (iob && size === '2x0.5') {
            widget = WidgetGeneric.prototype.renderWide.call(this);
        } else if (iob && (size === '2x1' || size === '2x2')) {
            widget = this.renderIobMedium(size === '2x2');
        } else if (iob && size !== '1x0.5') {
            widget = this.renderIobCompact();
        } else if (size === '1x0.5') {
            widget = this.renderSmall();
        } else if (size === '2x0.5') {
            widget = this.renderWide();
        } else if (size === '2x1') {
            widget = this.renderWideTall();
        } else if (size === '2x2') {
            widget = this.renderHuge();
        } else {
            widget = this.renderCompact();
        }
        const chartDialog = this.renderChartDialog();
        const pinPad = this.renderPinPad();
        const confirmDialog = this.renderConfirmDialog();
        if (chartDialog || pinPad || confirmDialog) {
            return (
                <>
                    {widget}
                    {chartDialog}
                    {pinPad}
                    {confirmDialog}
                </>
            );
        }
        return widget;
    }
}

/**
 * Whether a widget class can be shown as a 1×½ tile.
 *
 * Only widgets that keep the frame of {@link WidgetGeneric} — they fill it through `renderTileIcon`
 * and `renderTileStatus` — get the small layout. A widget that draws its own frame (`render` or
 * `renderCompact` of its own) would ignore the size or squeeze a square layout into 80px.
 *
 * @param Widget Widget class, as returned by `Category.getWidgetComponent`
 */
export function widgetSupportsSmallSize(Widget: unknown): boolean {
    // A widget with a frame of its own can still opt in, when its `render` ends in the one of this
    // class and its `renderTileIcon` / `renderTileStatus` make sense on a low tile (dimmer, color light)
    const flags = Widget as { supportsSmallSize?: boolean; iobFrame?: boolean } | undefined;
    if (flags?.supportsSmallSize === true || flags?.iobFrame === true) {
        return true;
    }
    const proto = (Widget as { prototype?: unknown } | undefined)?.prototype;
    if (!proto || !(proto instanceof WidgetGeneric)) {
        return false;
    }
    return (
        proto.render === WidgetGeneric.prototype.render && proto.renderCompact === WidgetGeneric.prototype.renderCompact
    );
}

export default WidgetGeneric;
