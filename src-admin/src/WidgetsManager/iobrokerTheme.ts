/**
 * "ioBroker" presets of the widget GUI: the brand colours of iobroker.com ("Calm Surfaces").
 *
 * Tiles are calm surfaces that rise out of the page in steps instead of being framed by a line. A
 * device that is off stays neutral; a device that is on tints its tile, its symbol plate and its
 * status line in the colour of its kind (amber for light, teal for shading, orange for heating …),
 * so the state of a room can be read at a glance.
 *
 * The values come from the ioBroker design system (brand page on iobroker.com and the theme of the
 * website). The dark variant is the default of the brand, the light one is equivalent.
 */
import { alpha, type ThemeOptions } from '@mui/material/styles';
// Roboto and Audiowide, bundled: the GUI often runs without internet
import './assets/fonts/fonts.css';

/** IDs of the ioBroker presets, as stored in `wmTheme` */
export const IOBROKER_PRESET_IDS = ['iobrokerDark', 'iobrokerLight'] as const;

/** Corner radius of a tile (`radius-card` of the brand) */
export const IOBROKER_RADIUS = '16px';

/** Body font of the brand */
export const IOBROKER_FONT_FAMILY = '"Roboto", "Helvetica Neue", Arial, sans-serif';

/**
 * Display font of the brand, for page titles only ("Mein Zuhause", a room). Audiowide has no
 * Cyrillic, so Russian and Ukrainian titles fall back to Roboto letter by letter.
 */
export const IOBROKER_DISPLAY_FONT = '"Audiowide", "Roboto", Arial, sans-serif';

/** Markenblau: active elements, focus ring */
export const IOBROKER_BRAND_BLUE = '#1D90CA';

export interface IoBrokerTokens {
    /** Page */
    canvas: string;
    /** Tile, field, panel */
    surface: string;
    /** Hover of a tile, a selected option */
    raised: string;
    /** Menus, tooltips, pressed state */
    overlay: string;
    text: string;
    /** Secondary text */
    muted: string;
    /** Labels, notes, units */
    subtle: string;
    disabled: string;
    /** Inner edge of a tile: an edge light, not a frame */
    edge: string;
    /** Plate behind the symbol of a tile that is off */
    plate: string;
    /** Symbol of a tile that is off */
    symbol: string;
    /** Filled button */
    button: string;
    error: string;
    warning: string;
    success: string;
}

const IOBROKER_TOKENS: Record<'dark' | 'light', IoBrokerTokens> = {
    dark: {
        canvas: '#080B1C',
        surface: '#031D38',
        raised: '#052E57',
        overlay: '#06386B',
        text: '#FFFFFF',
        muted: 'rgba(255,255,255,0.78)',
        subtle: 'rgba(255,255,255,0.55)',
        disabled: 'rgba(255,255,255,0.35)',
        edge: 'rgba(126,195,243,0.08)',
        plate: 'rgba(255,255,255,0.06)',
        symbol: 'rgba(255,255,255,0.55)',
        button: '#005894',
        error: '#FF7A6B',
        warning: '#FFC24B',
        success: '#7BC67E',
    },
    light: {
        canvas: '#FFFFFF',
        surface: '#E6EEF7',
        raised: '#D6E4F2',
        overlay: '#C8DAEC',
        text: '#005894',
        muted: '#005894',
        subtle: '#3A678C',
        disabled: 'rgba(0,88,148,0.38)',
        edge: 'rgba(0,88,148,0.06)',
        plate: 'rgba(0,88,148,0.07)',
        symbol: '#3A678C',
        button: '#005894',
        error: '#B32D22',
        warning: '#8A5200',
        success: '#2E7D32',
    },
};

/**
 * Tokens of the ioBroker variant of this mode.
 *
 * @param mode Palette mode of the widget theme
 * @returns Colours of the dark or the light variant
 */
export function getIoBrokerTokens(mode: 'dark' | 'light'): IoBrokerTokens {
    return IOBROKER_TOKENS[mode];
}

/**
 * Check if a preset ID is one of the ioBroker presets
 *
 * @param preset Preset ID as stored on the theme (`wmPreset`)
 * @returns True for `iobrokerDark` and `iobrokerLight`
 */
export function isIoBrokerPreset(preset: string | undefined | null): boolean {
    return preset === 'iobrokerDark' || preset === 'iobrokerLight';
}

/** Kind of device, which decides the colour of a tile that is on */
type Hue = 'light' | 'shade' | 'heat' | 'cool' | 'alert' | 'switch' | 'energy';

/**
 * Colours of one kind. `ink` is for text and symbols and is legible on the tinted tile; `tint` is
 * the brighter colour that washes over the tile and fills the symbol plate. In the dark variant
 * both are the same, in the light one the ink is a darker shade of the tint.
 */
interface HueColors {
    ink: string;
    tint: string;
}

const HUES: Record<'dark' | 'light', Record<Hue, HueColors>> = {
    dark: {
        light: { ink: '#FFC24B', tint: '#FFC24B' },
        shade: { ink: '#2EC4B6', tint: '#2EC4B6' },
        heat: { ink: '#FF8A3D', tint: '#FF8A3D' },
        cool: { ink: '#7EC3F3', tint: '#7EC3F3' },
        alert: { ink: '#FF7A6B', tint: '#FF7A6B' },
        switch: { ink: '#7EC3F3', tint: IOBROKER_BRAND_BLUE },
        energy: { ink: '#7BC67E', tint: '#7BC67E' },
    },
    light: {
        light: { ink: '#8A5200', tint: '#FFB828' },
        shade: { ink: '#0B6B63', tint: '#2EC4B6' },
        heat: { ink: '#A33A06', tint: '#FF8A3D' },
        cool: { ink: '#005894', tint: '#7EC3F3' },
        alert: { ink: '#B32D22', tint: '#FF7A6B' },
        switch: { ink: '#005894', tint: IOBROKER_BRAND_BLUE },
        energy: { ink: '#2E7D32', tint: '#7BC67E' },
    },
};

/** Device types of `@iobroker/type-detector`, grouped by the colour they light up in */
const TYPE_HUES: Record<string, Hue> = {
    light: 'light',
    dimmer: 'light',
    ct: 'light',
    rgb: 'light',
    rgbSingle: 'light',
    rgbwSingle: 'light',
    hue: 'light',
    cie: 'light',
    blind: 'shade',
    blindButtons: 'shade',
    gate: 'shade',
    thermostat: 'heat',
    airCondition: 'cool',
    airPurifier: 'cool',
    fan: 'cool',
    media: 'cool',
    tv: 'cool',
    volume: 'cool',
    volumeGroup: 'cool',
    // An open window or door, an alarm: something to look at
    window: 'alert',
    windowTilt: 'alert',
    door: 'alert',
    contact: 'alert',
    fireAlarm: 'alert',
    floodAlarm: 'alert',
    coAlarm: 'alert',
    warning: 'alert',
    electricity: 'energy',
    pump: 'energy',
    flow: 'energy',
};

/**
 * Colour of a device type that is on, for text and symbols.
 *
 * @param type Device type from the type detector
 * @param mode Palette mode
 * @returns The ink of the type's kind; types without a kind of their own get the switch blue
 */
export function getIoBrokerTypeAccent(type: string | undefined, mode: 'dark' | 'light'): string {
    const hue = (type && TYPE_HUES[type]) || 'switch';
    return HUES[mode][hue].ink;
}

/**
 * Tint that belongs to an ink colour, for the wash over a tile and the symbol plate.
 *
 * @param ink Colour of text and symbols, usually from {@link getIoBrokerTypeAccent}
 * @param mode Palette mode
 * @returns The brighter tint of that kind, or the ink itself for any other colour (a colour set on
 *     the widget by the user)
 */
export function getIoBrokerTint(ink: string, mode: 'dark' | 'light'): string {
    const lower = ink.toLowerCase();
    for (const colors of Object.values(HUES[mode])) {
        if (colors.ink.toLowerCase() === lower) {
            return colors.tint;
        }
    }
    return ink;
}

/**
 * Whether a tint belongs to light sources, whose symbol plate glows while they are on.
 *
 * @param tint Tint from {@link getIoBrokerTint}
 * @param mode Palette mode
 */
export function isIoBrokerLightTint(tint: string, mode: 'dark' | 'light'): boolean {
    return tint.toLowerCase() === HUES[mode].light.tint.toLowerCase();
}

/**
 * Component overrides that carry the ioBroker look past the tiles: dialogs and menus are surfaces
 * of the same steps, buttons have the brand radius, and nothing borrows the grey MUI elevation.
 *
 * @param mode Palette mode
 * @returns MUI component overrides
 */
export function getIoBrokerComponents(mode: 'dark' | 'light'): ThemeOptions['components'] {
    const t = getIoBrokerTokens(mode);
    const isDark = mode === 'dark';
    const shadow = isDark
        ? 'inset 0 0 0 1px rgba(126,195,243,0.12), 0 12px 28px -12px rgba(0,0,0,0.75)'
        : '0 1px 2px rgba(0,88,148,0.10), 0 14px 32px -16px rgba(0,88,148,0.45)';
    return {
        MuiPaper: {
            styleOverrides: {
                root: { backgroundImage: 'none' },
            },
        },
        MuiDialog: {
            styleOverrides: {
                paper: {
                    borderRadius: IOBROKER_RADIUS,
                    background: t.surface,
                    boxShadow: shadow,
                },
            },
        },
        MuiDialogTitle: {
            styleOverrides: {
                root: { fontSize: '1rem', fontWeight: 700 },
            },
        },
        MuiMenu: {
            styleOverrides: {
                paper: { background: t.overlay, boxShadow: shadow },
            },
        },
        MuiButton: {
            styleOverrides: {
                root: {
                    borderRadius: '10px',
                    textTransform: 'none',
                    fontWeight: 500,
                    variants: [
                        // Only the primary one: an error or success button keeps its own colour
                        {
                            props: { variant: 'contained', color: 'primary' },
                            style: {
                                background: t.button,
                                color: '#FFFFFF',
                                '&:hover': { background: '#006BBC' },
                            },
                        },
                    ],
                },
                contained: { boxShadow: 'none', '&:hover': { boxShadow: 'none' } },
                outlined: {
                    borderColor: isDark ? 'rgba(126,195,243,0.28)' : 'rgba(0,88,148,0.28)',
                    '&:hover': { background: t.raised },
                },
            },
        },
        MuiIconButton: {
            styleOverrides: {
                root: { '&:hover': { background: alpha(isDark ? '#FFFFFF' : '#005894', 0.08) } },
            },
        },
        MuiDivider: {
            styleOverrides: {
                root: { borderColor: isDark ? 'rgba(126,195,243,0.14)' : 'rgba(0,88,148,0.14)' },
            },
        },
    };
}
