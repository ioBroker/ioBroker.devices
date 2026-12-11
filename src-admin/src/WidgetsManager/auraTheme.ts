/**
 * "Aura" presets of the widget GUI: soft, neumorphic panels in one material, lit by one light from the top left,
 * with a copper accent for whatever is switched on.
 *
 * The palette, the shadow recipe and the tile animations are taken from "Aura domu"
 * (https://github.com/krystianokris/aura-domu). Only the look is borrowed: the tokens below are
 * mapped onto the tiles of devices (`getTileStyles`) and onto the MUI components that open on top
 * of them, so a dialog does not fall back to the plain MUI surface.
 */
/*! @license Aura domu - https://github.com/krystianokris/aura-domu
 *
 * MIT License
 *
 * Copyright (c) 2026 krystianokris
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { alpha, keyframes, type Theme, type ThemeOptions } from '@mui/material/styles';

/** IDs of the Aura presets, as stored in `wmTheme` */
export const AURA_PRESET_IDS = ['auraDark', 'auraLight'] as const;

/** Corner radius of an Aura tile */
export const AURA_RADIUS = '22px';

/** Font of the Aura presets: Inter Tight when it is installed, the usual Inter stack otherwise */
export const AURA_FONT_FAMILY = '"Inter Tight", "Inter", "Roboto", "Helvetica Neue", Arial, sans-serif';

export interface AuraTokens {
    /** Page */
    base: string;
    /** Lit and shaded end of the convex surface */
    high: string;
    low: string;
    /** Hairline rim along the edge of every panel */
    edge: string;
    /** Light falling on the panel under the mouse pointer */
    glint: string;
    /** Light and dark half of the drop shadow */
    lift: string;
    drop: string;
    /** Shadow inside a sunken (pressed) surface */
    inset: string;
    ink: string;
    muted: string;
    symbol: string;
    /** Copper for text and symbols of something that is on */
    accent: string;
    /** Brighter copper for fills: slider, thumb */
    hot: string;
    /** Copper tint that washes over a tile that is on */
    wash: string;
    aqua: string;
    good: string;
    warn: string;
    bad: string;
}

const AURA_TOKENS: Record<'dark' | 'light', AuraTokens> = {
    dark: {
        base: '#15181e',
        high: '#242932',
        low: '#191d24',
        edge: 'rgba(255,255,255,0.075)',
        glint: 'rgba(255,255,255,0.11)',
        lift: 'rgba(255,255,255,0.047)',
        drop: 'rgba(0,0,0,0.6)',
        inset: 'rgba(0,0,0,0.53)',
        ink: '#eef0f2',
        muted: '#a8b1b5',
        symbol: '#7b878d',
        accent: '#f6ab8e',
        hot: '#f29a7c',
        wash: '#412e2c',
        aqua: '#a1c6b8',
        good: '#6fcf9b',
        warn: '#e9b45a',
        bad: '#ff9a90',
    },
    light: {
        base: '#e8ebef',
        high: '#f6f8fa',
        low: '#e2e6eb',
        edge: 'rgba(255,255,255,0.7)',
        glint: 'rgba(255,255,255,0.73)',
        lift: 'rgba(255,255,255,0.85)',
        drop: 'rgba(33,49,73,0.21)',
        inset: 'rgba(38,56,78,0.14)',
        ink: '#20252a',
        muted: '#59636b',
        symbol: '#8e989b',
        accent: '#9d4935',
        hot: '#e68768',
        wash: '#fbe6dc',
        aqua: '#4f8a78',
        good: '#2f7f55',
        warn: '#a2670f',
        bad: '#b33c35',
    },
};

/**
 * Tokens of the Aura variant of this mode.
 *
 * @param mode Palette mode of the widget theme
 * @returns Colours of the dark or the light variant
 */
export function getAuraTokens(mode: 'dark' | 'light'): AuraTokens {
    return AURA_TOKENS[mode];
}

/** Check if the current theme is one of the Aura presets */
export function isAuraTheme(theme: Theme): boolean {
    const preset = (theme as Theme & { wmPreset?: string }).wmPreset;
    return preset === 'auraDark' || preset === 'auraLight';
}

/** Surface curving towards the light: lit top left, shaded bottom right */
export function auraConvex(t: AuraTokens): string {
    return `linear-gradient(145deg, ${t.high}, ${t.low})`;
}

/** Surface curving away from the light — a pressed button, a selected option */
export function auraConcave(t: AuraTokens): string {
    return `linear-gradient(145deg, ${t.low}, ${t.high})`;
}

/**
 * Shadow of a raised panel: light thrown up-left, shadow down-right, and a lit hairline on top.
 *
 * The full-size recipe of the original (`-7px -7px 15px`) is meant for 14px gaps and more; the
 * widget grid has 12px, so the tiles use the small one and only dialogs the large one.
 */
export function auraRaised(t: AuraTokens, size: 'lg' | 'sm' | 'xs'): string {
    if (size === 'lg') {
        return `-7px -7px 15px ${t.lift}, 8px 10px 18px ${t.drop}, inset 0 1px 0 ${t.edge}`;
    }
    if (size === 'sm') {
        return `-4px -4px 9px ${t.lift}, 5px 6px 12px ${t.drop}, inset 0 1px 0 ${t.edge}`;
    }
    return `-2px -2px 5px ${t.lift}, 3px 3px 6px ${t.drop}`;
}

/** Shadow of a surface pressed into the material */
export function auraSunken(t: AuraTokens): string {
    return `inset 3px 4px 8px ${t.inset}, inset -3px -3px 7px ${t.lift}`;
}

// --- Motion ---------------------------------------------------------------------------------
//
// A tile appears the way it does in the original: a small dimple is pressed into the middle of
// its place, the panel grows out of it as a circle, and only then its content fades in. The
// tiles of a page follow each other by their position in the grid (`--wm-i`, see
// `AURA_STAGGER`). Under the mouse a panel tilts a little towards the pointer and the light
// follows it (`AuraPointerLight`).

/** The panel grows as a circle out of the dimple */
export const auraEmerge = keyframes`
    0% { clip-path: circle(0 at 50% 50%); }
    28%, 46% { clip-path: circle(27px at 50% 50%); }
    100% { clip-path: circle(140% at 50% 50%); }
`;

/** The dimple: pressed in, held, then widened and gone while the panel grows out of it */
export const auraPit = keyframes`
    0% { transform: scale(0); }
    28%, 46% { transform: scale(1); opacity: 1; }
    72% { transform: scale(2.6); opacity: 0; }
    100% { opacity: 0; }
`;

/** Content of a tile, once the panel is there */
export const auraEmergeIn = keyframes`
    from { opacity: 0; transform: translateY(5px) scale(0.96); }
`;

/** When a tile starts to appear: 55 ms after the one before it */
export const AURA_TILE_DELAY = 'calc(var(--wm-i, 0) * 55ms + 80ms)';

/** When the content of a tile fades in: after its panel has grown out of the dimple */
export const AURA_CONTENT_DELAY = `calc(${AURA_TILE_DELAY} + 520ms)`;

/** Tiles further down than this all appear together, so a long page is not still building up */
const AURA_STAGGER_MAX = 15;

/**
 * Gives every child of a grid its position as `--wm-i`, inherited by the tile inside it, for the
 * stagger of the entrance. Spread into the `sx` of each grid that holds tiles. Harmless in the
 * other themes: nothing reads the variable there.
 */
export const AURA_STAGGER: Record<string, Record<string, string>> = Object.fromEntries([
    ...Array.from({ length: AURA_STAGGER_MAX }, (_, i) => [`& > :nth-child(${i + 1})`, { '--wm-i': String(i) }]),
    [`& > :nth-child(n+${AURA_STAGGER_MAX + 1})`, { '--wm-i': String(AURA_STAGGER_MAX) }],
]);

/**
 * Takes back what the dimple of the entrance sets on `::before`, for a tile that needs that
 * pseudo-element for something else (a category tile paints its photo there). Spread into that
 * `::before`, which has to come after the tile styles.
 */
export const AURA_PIT_RESET: Record<string, string | number> = {
    background: 'none',
    width: 'auto',
    height: 'auto',
    margin: 0,
    zIndex: 'auto',
    boxShadow: 'none',
    animation: 'none',
};

/**
 * Moves the light and the tilt of the Aura tile under the mouse.
 *
 * The tile is found by `--wm-aura-tile`, which only Aura tiles set (see `getTileStyles`); the
 * position goes into custom properties on that tile, read by its `::after` (light) and its hover
 * transform (tilt). With any other theme nothing carries the marker and this does nothing.
 *
 * Only for a mouse: a finger has no hover, and a tile that tilts under a finger would rock while
 * a slider in it is dragged. Nothing moves either while a button is held, or when the system asks
 * for reduced motion.
 */
export class AuraPointerLight {
    private tile: HTMLElement | null = null;

    private bounds: DOMRect | null = null;

    private lastTarget: EventTarget | null = null;

    private readonly reducedMotion =
        typeof window !== 'undefined' && window.matchMedia
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null;

    /**
     * Pointer moved over the page.
     *
     * @param event The native pointer event
     * @param container Element the listener sits on; the search for the tile stops there
     */
    move(event: PointerEvent, container: HTMLElement): void {
        if (event.pointerType !== 'mouse' || event.buttons || this.reducedMotion?.matches) {
            return;
        }
        if (event.target !== this.lastTarget) {
            const tile = AuraPointerLight.findTile(event.target, container);
            if (tile !== this.tile) {
                this.reset();
                this.tile = tile;
                // Measured once on entering: the tilt changes the rectangle of the tile, and
                // measuring it tilted would make the light swim
                this.bounds = tile ? tile.getBoundingClientRect() : null;
            }
            this.lastTarget = event.target;
        }
        if (!this.tile || !this.bounds?.width || !this.bounds.height) {
            return;
        }
        const clamp = (v: number): number => Math.max(0, Math.min(1, v));
        const x = clamp((event.clientX - this.bounds.left) / this.bounds.width);
        const y = clamp((event.clientY - this.bounds.top) / this.bounds.height);
        const style = this.tile.style;
        style.setProperty('--wm-light-x', `${Math.round(x * 100)}%`);
        style.setProperty('--wm-light-y', `${Math.round(y * 100)}%`);
        style.setProperty('--wm-tilt-x', `${(2 - y * 4).toFixed(1)}deg`);
        style.setProperty('--wm-tilt-y', `${(x * 4 - 2).toFixed(1)}deg`);
    }

    /** Pointer left the page, or the page scrolled (the measured rectangle is stale then) */
    reset(): void {
        if (this.tile) {
            for (const name of ['--wm-light-x', '--wm-light-y', '--wm-tilt-x', '--wm-tilt-y']) {
                this.tile.style.removeProperty(name);
            }
        }
        this.tile = null;
        this.bounds = null;
        this.lastTarget = null;
    }

    /**
     * The Aura tile the target lies in.
     *
     * `--wm-aura-tile` is inherited by everything inside a tile, so the tile is the outermost
     * element that carries it. Most targets are not in a tile at all; for them one look is enough.
     */
    private static findTile(target: EventTarget | null, container: HTMLElement): HTMLElement | null {
        if (!(target instanceof Element)) {
            return null;
        }
        let el: Element | null = target;
        if (!window.getComputedStyle(el).getPropertyValue('--wm-aura-tile').trim()) {
            return null;
        }
        let tile: HTMLElement | null = null;
        while (el && el !== container) {
            if (el instanceof HTMLElement && window.getComputedStyle(el).getPropertyValue('--wm-aura-tile').trim()) {
                tile = el;
            } else {
                break;
            }
            el = el.parentElement;
        }
        return tile;
    }
}

/**
 * Component overrides that carry the Aura look past the tiles: dialogs, menus, buttons, switches
 * and sliders are made of the same material — convex while idle, sunken while pressed or selected.
 *
 * @param mode Dark or light variant
 * @returns Overrides for `createTheme`
 */
export function getAuraComponents(mode: 'dark' | 'light'): ThemeOptions['components'] {
    const t = AURA_TOKENS[mode];
    const convex = auraConvex(t);
    const concave = auraConcave(t);
    const raisedXs = auraRaised(t, 'xs');
    const sunken = auraSunken(t);
    const floating =
        mode === 'dark'
            ? `0 24px 60px rgba(0,0,0,0.65), inset 0 1px 0 ${t.edge}`
            : `0 24px 60px rgba(33,49,73,0.22), inset 0 1px 0 ${t.edge}`;

    return {
        MuiPaper: {
            styleOverrides: {
                // MUI lightens dark paper with a white overlay per elevation level, which would
                // turn the copper-tinted surfaces grey
                root: { backgroundImage: 'none' },
            },
        },
        MuiDialog: {
            styleOverrides: {
                // A solid color under the gradient: a dialog that drops the gradient (to match
                // its sticky headers) must not become transparent
                paper: ({ theme }) => ({
                    borderRadius: '26px',
                    background: convex,
                    backgroundColor: theme.palette.background.paper,
                    border: `1px solid ${t.edge}`,
                    boxShadow: floating,
                }),
            },
        },
        MuiDialogTitle: {
            styleOverrides: {
                root: { fontSize: '1.05rem', fontWeight: 600, letterSpacing: '-0.02em' },
            },
        },
        MuiDialogContent: {
            styleOverrides: {
                root: {
                    '&::-webkit-scrollbar': { width: 6 },
                    '&::-webkit-scrollbar-thumb': { background: alpha(t.symbol, 0.4), borderRadius: 3 },
                },
            },
        },
        MuiPopover: {
            styleOverrides: {
                paper: ({ theme }) => ({
                    borderRadius: '16px',
                    background: convex,
                    backgroundColor: theme.palette.background.paper,
                    border: `1px solid ${t.edge}`,
                    boxShadow: floating,
                }),
            },
        },
        MuiButton: {
            styleOverrides: {
                root: {
                    borderRadius: '13px',
                    textTransform: 'none',
                    fontWeight: 500,
                },
                outlined: {
                    background: convex,
                    border: `1px solid ${t.edge}`,
                    color: t.ink,
                    boxShadow: raisedXs,
                    '&:hover': {
                        background: convex,
                        borderColor: alpha(t.hot, 0.45),
                    },
                    '&:active': { boxShadow: sunken },
                },
                contained: {
                    boxShadow: raisedXs,
                    '&:hover': { boxShadow: raisedXs },
                    '&:active': { boxShadow: sunken },
                },
            },
        },
        MuiIconButton: {
            styleOverrides: {
                root: {
                    '&:hover': { background: alpha(t.ink, 0.06) },
                    '&:active': { boxShadow: sunken },
                },
            },
        },
        MuiToggleButton: {
            styleOverrides: {
                root: {
                    textTransform: 'none',
                    borderColor: mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(32,37,42,0.1)',
                    '&.Mui-selected, &.Mui-selected:hover': {
                        background: concave,
                        color: t.accent,
                        boxShadow: `${sunken}, inset 0 0 0 1px ${alpha(t.hot, 0.32)}`,
                    },
                },
            },
        },
        MuiSwitch: {
            styleOverrides: {
                // The track is a groove pressed into the tile, the thumb a pebble sitting in it
                track: {
                    opacity: 1,
                    backgroundColor: t.low,
                    boxShadow: sunken,
                },
                switchBase: {
                    // Only the idle thumb is painted here: a checked thumb keeps the colour a
                    // widget gives it (accent) instead of being covered by the grey pebble. On the
                    // dark material a pebble of the same material would vanish in its groove, so it
                    // is cut from the grey of the symbols there.
                    '&:not(.Mui-checked) .MuiSwitch-thumb': {
                        backgroundImage: mode === 'dark' ? `linear-gradient(145deg, ${t.muted}, ${t.symbol})` : convex,
                    },
                },
                thumb: { boxShadow: raisedXs },
            },
        },
        MuiSlider: {
            styleOverrides: {
                rail: {
                    opacity: 1,
                    backgroundColor: alpha(t.ink, mode === 'dark' ? 0.26 : 0.18),
                    boxShadow: sunken,
                },
                track: { border: 'none' },
                thumb: {
                    border: `2px solid ${t.base}`,
                    boxShadow: raisedXs,
                },
            },
        },
        MuiDivider: {
            styleOverrides: {
                root: { borderColor: mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(32,37,42,0.1)' },
            },
        },
    };
}
