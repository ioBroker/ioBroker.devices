import { type Theme, type ThemeOptions, createTheme } from '@mui/material/styles';
import type { TileStyleId } from './CategorySettingsDialog';
import { AURA_FONT_FAMILY, getAuraComponents, getAuraTokens } from './auraTheme';
import { IOBROKER_BRAND_BLUE, IOBROKER_FONT_FAMILY, getIoBrokerComponents, getIoBrokerTokens } from './iobrokerTheme';

const WM_FONT_FAMILY = '"Inter", "Roboto", "Helvetica Neue", Arial, sans-serif';

interface WmThemePreset {
    mode: 'dark' | 'light';
    primary: string;
    secondary: string;
    bgDefault: string;
    bgPaper: string;
    textPrimary: string;
    textSecondary: string;
    textDisabled: string;
    /** Status colours, when the preset has its own (MUI defaults otherwise) */
    error?: string;
    warning?: string;
    success?: string;
    /** Font stack, when it differs from {@link WM_FONT_FAMILY} */
    fontFamily?: string;
    /** `shape.borderRadius` of inputs, cards and web components (MUI default 4 otherwise) */
    borderRadius?: number;
}

// Default GUI background: pure black for dark themes, pure white for light. If the user
// sets a per-category backgroundColor, that takes precedence; otherwise this is the page bg.
// Default text colour mirrors that: pure white on dark themes, pure black on light.
export const WM_THEME_PRESETS: Record<string, WmThemePreset> = {
    dark: {
        mode: 'dark',
        primary: '#90caf9',
        secondary: '#ce93d8',
        bgDefault: '#000000',
        bgPaper: '#1e1e1e',
        textPrimary: '#ffffff',
        textSecondary: 'rgba(255,255,255,0.7)',
        textDisabled: 'rgba(255,255,255,0.5)',
    },
    light: {
        mode: 'light',
        primary: '#1976d2',
        secondary: '#9c27b0',
        bgDefault: '#ffffff',
        bgPaper: '#ffffff',
        textPrimary: '#000000',
        textSecondary: 'rgba(0,0,0,0.6)',
        textDisabled: 'rgba(0,0,0,0.38)',
    },
    orangeDark: {
        mode: 'dark',
        primary: '#f5a623',
        secondary: '#ff7043',
        bgDefault: '#000000',
        bgPaper: '#2c2c2e',
        textPrimary: '#f5f5f5',
        textSecondary: 'rgba(245,245,245,0.65)',
        textDisabled: 'rgba(245,245,245,0.4)',
    },
    // Neon outline look: the page and the tiles share almost the same dark blue, and a tile is set
    // apart by a lit blue ring rather than by a lighter surface. Deliberately flatter and colder
    // than `blueDark`, which lifts its tiles out of the page instead.
    //
    // The two surfaces stay close to each other on purpose — but not near-black. At R4/G9/B16 the
    // page read as plain black and the theme lost the colour it is named after, so both are lifted
    // far enough for the blue to be visible while the gap between them stays small.
    techBlue: {
        mode: 'dark',
        primary: '#2f9bff',
        secondary: '#35e0ff',
        bgDefault: '#0a1526',
        bgPaper: '#0f1e33',
        textPrimary: '#e9f2ff',
        textSecondary: 'rgba(233,242,255,0.6)',
        textDisabled: 'rgba(233,242,255,0.35)',
    },
    // Deep navy, close to the mobile app look: near-black blue page, slightly lifted navy tiles.
    blueDark: {
        mode: 'dark',
        primary: '#3d9bfd',
        secondary: '#7bb8ff',
        bgDefault: '#070c18',
        bgPaper: '#0d1726',
        textPrimary: '#e8eef7',
        textSecondary: 'rgba(232,238,247,0.6)',
        textDisabled: 'rgba(232,238,247,0.38)',
    },
    // White cards on a light grey page. The one preset whose page is NOT the same colour as its
    // tiles — that difference is what makes a card read as a card here, since the soft drop shadow
    // such a look normally leans on is clipped away by the tile wrapper.
    cleanLight: {
        mode: 'light',
        primary: '#2f7ef5',
        secondary: '#34c759',
        bgDefault: '#eef0f4',
        bgPaper: '#ffffff',
        textPrimary: '#1b1f24',
        textSecondary: 'rgba(27,31,36,0.6)',
        textDisabled: 'rgba(27,31,36,0.35)',
    },
    'styling-grey': {
        mode: 'dark',
        primary: '#a0a0a0',
        secondary: '#78909c',
        bgDefault: '#000000',
        bgPaper: '#1c1c1e',
        textPrimary: '#e8e8e8',
        textSecondary: 'rgba(232,232,232,0.55)',
        textDisabled: 'rgba(232,232,232,0.35)',
    },
    // Soft neumorphic panels with a copper accent (see auraTheme.ts). Page and tiles are one
    // material; the tiles stand out by their shadow, not by a different colour. The paper colour
    // is the middle of the convex gradient the tiles are painted with.
    auraDark: {
        mode: 'dark',
        primary: getAuraTokens('dark').accent,
        secondary: getAuraTokens('dark').aqua,
        bgDefault: getAuraTokens('dark').base,
        bgPaper: '#1e232b',
        textPrimary: getAuraTokens('dark').ink,
        textSecondary: getAuraTokens('dark').muted,
        textDisabled: getAuraTokens('dark').symbol,
        error: getAuraTokens('dark').bad,
        warning: getAuraTokens('dark').warn,
        success: getAuraTokens('dark').good,
        fontFamily: AURA_FONT_FAMILY,
        borderRadius: 12,
    },
    auraLight: {
        mode: 'light',
        primary: getAuraTokens('light').accent,
        secondary: getAuraTokens('light').aqua,
        bgDefault: getAuraTokens('light').base,
        bgPaper: '#eceff2',
        textPrimary: getAuraTokens('light').ink,
        textSecondary: getAuraTokens('light').muted,
        textDisabled: getAuraTokens('light').symbol,
        error: getAuraTokens('light').bad,
        warning: getAuraTokens('light').warn,
        success: getAuraTokens('light').good,
        fontFamily: AURA_FONT_FAMILY,
        borderRadius: 12,
    },
    // Brand colours of iobroker.com (see iobrokerTheme.ts): calm surfaces rising out of the page in
    // steps, a tile that is on tinted in the colour of its kind.
    iobrokerDark: {
        mode: 'dark',
        primary: IOBROKER_BRAND_BLUE,
        secondary: '#7EC3F3',
        bgDefault: getIoBrokerTokens('dark').canvas,
        bgPaper: getIoBrokerTokens('dark').surface,
        textPrimary: getIoBrokerTokens('dark').text,
        textSecondary: getIoBrokerTokens('dark').muted,
        textDisabled: getIoBrokerTokens('dark').disabled,
        error: getIoBrokerTokens('dark').error,
        warning: getIoBrokerTokens('dark').warning,
        success: getIoBrokerTokens('dark').success,
        fontFamily: IOBROKER_FONT_FAMILY,
        borderRadius: 10,
    },
    // Text in the light variant is the dark brand blue: opacity steps of black would fall below
    // 4.5:1 on the blue-grey surfaces.
    iobrokerLight: {
        mode: 'light',
        primary: '#005894',
        secondary: IOBROKER_BRAND_BLUE,
        bgDefault: getIoBrokerTokens('light').canvas,
        bgPaper: getIoBrokerTokens('light').surface,
        textPrimary: getIoBrokerTokens('light').text,
        textSecondary: getIoBrokerTokens('light').subtle,
        textDisabled: getIoBrokerTokens('light').disabled,
        error: getIoBrokerTokens('light').error,
        warning: getIoBrokerTokens('light').warning,
        success: getIoBrokerTokens('light').success,
        fontFamily: IOBROKER_FONT_FAMILY,
        borderRadius: 10,
    },
};

/** Accent of the Tech Blue preset, repeated here because component overrides get no theme. */
const TECH_BLUE_ACCENT = '47,155,255';

/**
 * Component overrides that carry the Tech Blue look past the tiles.
 *
 * The tiles are styled in `getTileStyles`, but a dialog or a slider opened on top of them would
 * fall back to the plain MUI dark surface and break the illusion — so everything with a surface
 * of its own gets the same hairline ring and blue glow.
 */
const TECH_BLUE_COMPONENTS: ThemeOptions['components'] = {
    MuiDialog: {
        styleOverrides: {
            paper: {
                borderRadius: '16px',
                backgroundImage: `linear-gradient(to bottom, rgba(${TECH_BLUE_ACCENT},0.1), transparent 40%)`,
                border: `1px solid rgba(${TECH_BLUE_ACCENT},0.35)`,
                boxShadow: `0 24px 60px rgba(0,0,0,0.7), 0 0 24px rgba(${TECH_BLUE_ACCENT},0.18)`,
            },
        },
    },
    MuiDialogTitle: {
        styleOverrides: {
            root: {
                fontSize: '1rem',
                fontWeight: 600,
                letterSpacing: '0.02em',
            },
        },
    },
    MuiDialogContent: {
        styleOverrides: {
            root: {
                '&::-webkit-scrollbar': { width: 6 },
                '&::-webkit-scrollbar-thumb': {
                    background: `rgba(${TECH_BLUE_ACCENT},0.35)`,
                    borderRadius: 3,
                },
            },
        },
    },
    MuiButton: {
        styleOverrides: {
            outlined: {
                borderRadius: '10px',
                borderColor: `rgba(${TECH_BLUE_ACCENT},0.4)`,
                '&:hover': {
                    borderColor: `rgb(${TECH_BLUE_ACCENT})`,
                    background: `rgba(${TECH_BLUE_ACCENT},0.08)`,
                },
            },
            contained: {
                borderRadius: '10px',
                boxShadow: `0 0 14px rgba(${TECH_BLUE_ACCENT},0.35)`,
            },
        },
    },
    MuiIconButton: {
        styleOverrides: {
            root: {
                '&:hover': { background: `rgba(${TECH_BLUE_ACCENT},0.1)` },
            },
        },
    },
    MuiSwitch: {
        styleOverrides: {
            root: {
                '& .Mui-checked + .MuiSwitch-track': {
                    boxShadow: `0 0 8px rgba(${TECH_BLUE_ACCENT},0.35)`,
                },
            },
        },
    },
    MuiSlider: {
        styleOverrides: {
            root: {
                '& .MuiSlider-track': { border: 'none', boxShadow: '0 0 10px currentColor' },
                '& .MuiSlider-thumb': { boxShadow: `0 0 12px rgba(${TECH_BLUE_ACCENT},0.7)` },
                '& .MuiSlider-rail': { opacity: 0.25 },
            },
        },
    },
    MuiDivider: {
        styleOverrides: {
            root: { borderColor: `rgba(${TECH_BLUE_ACCENT},0.18)` },
        },
    },
};

/**
 * Component overrides of the neumorphic Styling Grey preset: soft, rounded, shadow-driven
 * surfaces so a dialog matches the tiles instead of falling back to the plain MUI dark paper.
 */
const STYLING_GREY_COMPONENTS: ThemeOptions['components'] = {
    MuiDialog: {
        styleOverrides: {
            paper: {
                borderRadius: '28px',
                background: 'linear-gradient(145deg, #222224, #1a1a1c)',
                border: '1px solid rgba(255,255,255,0.04)',
                boxShadow: '0 24px 48px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.03)',
            },
        },
    },
    MuiDialogTitle: {
        styleOverrides: {
            root: {
                fontSize: '1rem',
                fontWeight: 600,
            },
        },
    },
    MuiDialogContent: {
        styleOverrides: {
            root: {
                '&::-webkit-scrollbar': { width: 6 },
                '&::-webkit-scrollbar-thumb': {
                    background: 'rgba(255,255,255,0.1)',
                    borderRadius: 3,
                },
            },
        },
    },
    MuiButton: {
        styleOverrides: {
            outlined: {
                borderColor: 'rgba(255,255,255,0.1)',
                borderRadius: '14px',
                '&:hover': {
                    borderColor: 'rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.04)',
                },
            },
            contained: {
                borderRadius: '14px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            },
        },
    },
    MuiIconButton: {
        styleOverrides: {
            root: {
                '&:hover': {
                    background: 'rgba(255,255,255,0.06)',
                },
            },
        },
    },
    MuiSlider: {
        styleOverrides: {
            root: {
                '& .MuiSlider-track': {
                    boxShadow: '0 0 8px currentColor',
                },
                '& .MuiSlider-thumb': {
                    boxShadow: '0 0 10px rgba(0,0,0,0.5)',
                },
            },
        },
    },
};

/** Accent of the Clean Light preset, repeated here because component overrides get no theme. */
const CLEAN_LIGHT_ACCENT = '47,126,245';

/**
 * Component overrides that carry the Clean Light look past the tiles.
 *
 * Everything with a surface of its own gets the same recipe as a tile: white paper, a hairline a
 * shade darker than the page, a wide soft shadow — and no borrowed MUI elevation, whose grey
 * layering would muddy the white.
 */
const CLEAN_LIGHT_COMPONENTS: ThemeOptions['components'] = {
    MuiDialog: {
        styleOverrides: {
            paper: {
                borderRadius: '16px',
                border: '1px solid rgba(0,0,0,0.08)',
                boxShadow: '0 18px 48px rgba(27,31,36,0.16), 0 2px 6px rgba(27,31,36,0.06)',
                backgroundImage: 'none',
            },
        },
    },
    MuiDialogTitle: {
        styleOverrides: {
            root: { fontSize: '1rem', fontWeight: 600 },
        },
    },
    MuiDialogContent: {
        styleOverrides: {
            root: {
                '&::-webkit-scrollbar': { width: 6 },
                '&::-webkit-scrollbar-thumb': { background: 'rgba(0,0,0,0.18)', borderRadius: 3 },
            },
        },
    },
    MuiButton: {
        styleOverrides: {
            outlined: {
                borderRadius: '10px',
                borderColor: 'rgba(0,0,0,0.14)',
                '&:hover': {
                    borderColor: `rgb(${CLEAN_LIGHT_ACCENT})`,
                    background: `rgba(${CLEAN_LIGHT_ACCENT},0.06)`,
                },
            },
            // A flat filled button: the design gets its hierarchy from colour, not from elevation.
            contained: { borderRadius: '10px', boxShadow: 'none' },
        },
    },
    MuiIconButton: {
        styleOverrides: {
            root: { '&:hover': { background: 'rgba(0,0,0,0.05)' } },
        },
    },
    MuiPaper: {
        styleOverrides: {
            root: { backgroundImage: 'none' },
        },
    },
    MuiDivider: {
        styleOverrides: {
            root: { borderColor: 'rgba(0,0,0,0.08)' },
        },
    },
};

/** Presets that restyle MUI components on top of their palette. Others use the MUI defaults. */
const PRESET_COMPONENTS: Record<string, ThemeOptions['components']> = {
    techBlue: TECH_BLUE_COMPONENTS,
    cleanLight: CLEAN_LIGHT_COMPONENTS,
    'styling-grey': STYLING_GREY_COMPONENTS,
    auraDark: getAuraComponents('dark'),
    auraLight: getAuraComponents('light'),
    iobrokerDark: getIoBrokerComponents('dark'),
    iobrokerLight: getIoBrokerComponents('light'),
};

/**
 * The theme of the widget GUI
 *
 * @param themeId One of the presets, or `dark` / `light` for the theme around the GUI
 * @param tileStyle Surface of the tiles
 * @param outerTheme The theme around the GUI
 */
export function createWidgetTheme(themeId: string, tileStyle: TileStyleId, outerTheme: Theme): Theme {
    let theme: Theme;
    const preset = WM_THEME_PRESETS[themeId];
    if (preset) {
        theme = createTheme({
            palette: {
                mode: preset.mode,
                primary: { main: preset.primary },
                secondary: { main: preset.secondary },
                background: {
                    default: preset.bgDefault,
                    paper: preset.bgPaper,
                },
                text: {
                    primary: preset.textPrimary,
                    secondary: preset.textSecondary,
                    disabled: preset.textDisabled,
                },
                ...(preset.error ? { error: { main: preset.error } } : {}),
                ...(preset.warning ? { warning: { main: preset.warning } } : {}),
                ...(preset.success ? { success: { main: preset.success } } : {}),
            },
            typography: { fontFamily: preset.fontFamily || WM_FONT_FAMILY },
            ...(preset.borderRadius ? { shape: { borderRadius: preset.borderRadius } } : {}),
            ...(PRESET_COMPONENTS[themeId] ? { components: PRESET_COMPONENTS[themeId] } : {}),
        });
        // Store preset ID on theme so widgets can detect styling variants
        (theme as Theme & { wmPreset?: string }).wmPreset = themeId;
    } else {
        theme = createTheme(outerTheme, {
            typography: { fontFamily: WM_FONT_FAMILY },
        });
    }
    // Rides on the theme like the preset does, so every widget picks it up without threading
    // another prop through the whole tree
    (theme as Theme & { wmTileStyle?: TileStyleId }).wmTileStyle = tileStyle;
    return theme;
}
