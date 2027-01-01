import type React from 'react';
import type { SxProps } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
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
    isIoBrokerLightTint,
    isIoBrokerPreset,
} from '../iobrokerTheme';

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

/**
 * Shadow stack shared by the dark presets: a lit hairline along the top edge, a faint vignette
 * towards the bottom and — while active — an accent ring with a glow bleeding in from the top.
 *
 * All depth is built from *inset* shadows on purpose: a tile is rendered inside a wrapper with
 * `overflow: hidden` (see {@link getTileStyleCompact}) that clips everything painted
 * beyond the tile bounds, so an outer drop shadow would never become visible. `outer` is still
 * accepted for the few places that render a tile without that wrapper.
 */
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
     * other presets the depth comes from an OUTER shadow, so {@link getTileStyleCompact}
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

/** The element around a tile of one column: its corners and what it clips */
export function getTileStyleCompact(theme: Theme): React.CSSProperties {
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

/** The same for a tile of two columns */
export function getTileStyleWide(theme: Theme): React.CSSProperties {
    const style = getTileStyleCompact(theme);
    style.gridColumn = 'span 2';
    return style;
}

/** 2×2: spans 2 columns AND 2 rows, so the tile occupies a square double-cell area. */
export function getTileStyleHuge(theme: Theme): React.CSSProperties {
    const style = getTileStyleCompact(theme);
    style.gridColumn = 'span 2';
    style.gridRow = 'span 2';
    return style;
}

/** The button that opens the settings of a tile */
export function getSettingButtonStyle(): SxProps<Theme> {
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
