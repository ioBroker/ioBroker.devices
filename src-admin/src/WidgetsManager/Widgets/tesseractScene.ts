/**
 * The scene of the tesseract widget: a cube in four dimensions, turning through itself, drawn on a plain
 * 2D canvas.
 *
 * The rooms sit on the corners: the first eight on the outer cube, the next eight on the inner one, and
 * as the cube turns in 4D they travel inwards and out again. An event sends a signal from the corner of
 * its room along the edges, one hop after the other, through the whole hypercube; a small update (a new
 * temperature, a new power reading) only sparks at its corner and twitches the cube a little, which keeps
 * it alive.
 *
 * The scene knows nothing of ioBroker: the widget tells it what the rooms look like and what happened.
 */
import {
    dot3,
    fibonacciSphere,
    geodesic,
    nearestRoom,
    norm3,
    shadePearl,
    smooth,
    waveAt,
    type GeodesicFace,
    type Ripple,
} from './sphereCores';

export type Rgb = readonly [number, number, number];

/** What happened: decides the colour of a signal and of the glow of a corner */
export type TesseractKind = 'light' | 'opening' | 'motion' | 'media' | 'climate' | 'blind' | 'person' | 'update';

/** A kind, or the alarm, which is red in every palette */
export type TesseractTone = TesseractKind | 'alarm';

export type TesseractPaletteId = 'ice' | 'sapphire' | 'aurora' | 'copper' | 'custom';

export interface TesseractPalette {
    /** Edges and corners at rest */
    edge: Rgb;
    /** The glow in the middle */
    heart: Rgb;
    alarm: Rgb;
    kinds: Record<TesseractKind, Rgb>;
}

/** A corner as the widget sees it */
export interface TesseractNodeView {
    /** First line of the hover label */
    name: string;
    /** Second line of the hover label: what is on or open there */
    detail: string;
    /** 0…1: how much is on or open there right now */
    glow: number;
    /** Colour of that glow */
    tone: TesseractTone;
    alarm: boolean;
    /** The corner can be clicked: it opens the room */
    link: boolean;
}

/** What sits in the middle: the hypercube, or one of the spheres */
export type TesseractShape = 'tesseract' | 'pearl' | 'swarm' | 'crystal';

export interface TesseractSceneOptions {
    shape: TesseractShape;
    /** Facets of the crystal */
    facets: 80 | 320 | 1280;
    /** Size of the tile; `full…` spans the whole row, with the cube in the middle */
    layout: '1x1' | '2x1' | '2x2' | 'full0.5' | 'full1' | 'full2';
    /** Light lines on a dark tile, or the other way round */
    dark: boolean;
    reducedMotion: boolean;
    /** Colour of the text on the tile */
    text: Rgb;
    font: string;
    /** Write the last event next to the cube (2×2 only) */
    callouts: boolean;
}

type V3 = [number, number, number];

interface Projected {
    x: number;
    y: number;
    z: number;
}

interface NodeState extends TesseractNodeView {
    /** The glow as it is drawn: follows `glow` softly */
    g: number;
    col: Rgb;
}

interface Signal {
    node: number;
    tone: TesseractTone;
    age: number;
    tiny: boolean;
}

interface Callout {
    node: number;
    title: string;
    text: string;
    tone: TesseractTone;
    age: number;
    sticky: boolean;
}

interface Satellite {
    name: string;
    home: boolean;
    ang: number;
    /** 0 on the inner ring (at home) … 1 on the outer ring (away) */
    r: number;
    speed: number;
    flash: number;
}

interface Shock {
    tone: TesseractTone;
    age: number;
}

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const rgba = (c: Rgb, a: number): string =>
    `rgba(${Math.round(clamp(c[0], 0, 1) * 255)},${Math.round(clamp(c[1], 0, 1) * 255)},${Math.round(clamp(c[2], 0, 1) * 255)},${clamp(a, 0, 1).toFixed(3)})`;

/** Parse `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` and `rgba()`; null for anything else */
export function parseColor(css: string | null | undefined): Rgb | null {
    if (!css) {
        return null;
    }
    const s = css.trim();
    const hex = /^#([0-9a-f]{3,8})$/i.exec(s);
    if (hex) {
        let h = hex[1];
        if (h.length === 3 || h.length === 4) {
            h = h
                .split('')
                .map(c => c + c)
                .join('');
        }
        if (h.length !== 6 && h.length !== 8) {
            return null;
        }
        return [
            parseInt(h.slice(0, 2), 16) / 255,
            parseInt(h.slice(2, 4), 16) / 255,
            parseInt(h.slice(4, 6), 16) / 255,
        ];
    }
    const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
    if (fn) {
        return [Number(fn[1]) / 255, Number(fn[2]) / 255, Number(fn[3]) / 255];
    }
    return null;
}

const hexRgb = (h: string): Rgb => parseColor(h) ?? [1, 1, 1];

interface PaletteDef {
    edge: string;
    heart: string;
    kinds: Record<TesseractKind, string>;
}

/** The presets, for a dark tile. On a light tile the same hues are taken deeper. */
const PALETTES: Record<Exclude<TesseractPaletteId, 'custom'>, PaletteDef> = {
    ice: {
        edge: '#9cd3ff',
        heart: '#3d8bff',
        kinds: {
            light: '#d4efff',
            opening: '#5fe3d6',
            motion: '#7fa8ff',
            media: '#b49cff',
            climate: '#8fd0ff',
            blind: '#6fb6ff',
            person: '#e6f4ff',
            update: '#7cc4ff',
        },
    },
    sapphire: {
        edge: '#8fa6ff',
        heart: '#2f5bff',
        kinds: {
            light: '#c9d6ff',
            opening: '#4fd1ff',
            motion: '#6c7dff',
            media: '#a88bff',
            climate: '#78a9ff',
            blind: '#5a8cff',
            person: '#dfe6ff',
            update: '#7d95ff',
        },
    },
    aurora: {
        edge: '#a6f2e2',
        heart: '#5f7dff',
        kinds: {
            light: '#8ff7c9',
            opening: '#5fd5ff',
            motion: '#c18cff',
            media: '#ff8bd0',
            climate: '#b4ea6a',
            blind: '#74c7ff',
            person: '#eafff8',
            update: '#8ee6d8',
        },
    },
    copper: {
        edge: '#ead0bf',
        heart: '#e39b72',
        kinds: {
            light: '#ffc078',
            opening: '#8fd3c8',
            motion: '#f08a5d',
            media: '#d99bd6',
            climate: '#ffb38a',
            blind: '#e8b48f',
            person: '#fff1e6',
            update: '#e7b9a0',
        },
    },
};

/** Three colours of a preset, for the swatch in the settings */
export function getPaletteSwatch(id: Exclude<TesseractPaletteId, 'custom'>): string[] {
    const p = PALETTES[id];
    return [p.edge, p.heart, p.kinds.opening];
}

const ALARM_DARK: Rgb = hexRgb('#ff4d5e');
const ALARM_LIGHT: Rgb = hexRgb('#d62b3c');
const WHITE: Rgb = [1, 1, 1];

export function getTesseractPalette(
    id: TesseractPaletteId | undefined,
    dark: boolean,
    edgeColor?: string,
    accentColor?: string,
): TesseractPalette {
    const alarm = dark ? ALARM_DARK : ALARM_LIGHT;
    if (id === 'custom') {
        // Own colours are taken as they are, on a light tile too: the user chose them for it
        const edge = parseColor(edgeColor) ?? hexRgb(PALETTES.ice.edge);
        const accent = parseColor(accentColor) ?? hexRgb(PALETTES.ice.heart);
        return {
            edge,
            heart: accent,
            alarm,
            kinds: {
                light: mix(accent, WHITE, 0.45),
                opening: accent,
                motion: mix(accent, edge, 0.5),
                media: mix(accent, WHITE, 0.2),
                climate: mix(accent, edge, 0.25),
                blind: mix(accent, edge, 0.7),
                person: mix(edge, WHITE, 0.5),
                update: mix(accent, edge, 0.35),
            },
        };
    }
    const def = PALETTES[id && id in PALETTES ? id : 'ice'];
    const deep = (c: Rgb, k: number): Rgb => (dark ? c : [c[0] * k, c[1] * k, c[2] * k]);
    const kinds = {} as Record<TesseractKind, Rgb>;
    for (const kind of Object.keys(def.kinds) as TesseractKind[]) {
        kinds[kind] = deep(hexRgb(def.kinds[kind]), 0.62);
    }
    return { edge: deep(hexRgb(def.edge), 0.5), heart: deep(hexRgb(def.heart), 0.85), alarm, kinds };
}

// ─── Geometry ────────────────────────────────────────────────────────────────────────────────────

/** The 16 corners of the hypercube; bit 3 is the fourth axis: 8…15 are the outer cube at rest */
const VERTICES: readonly (readonly [number, number, number, number])[] = Array.from(
    { length: 16 },
    (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1] as const,
);

/** The 32 edges: corners that differ in one axis */
const EDGES: readonly (readonly [number, number])[] = (() => {
    const edges: [number, number][] = [];
    for (let i = 0; i < 16; i++) {
        for (let b = 0; b < 4; b++) {
            const j = i ^ (1 << b);
            if (j > i) {
                edges.push([i, j]);
            }
        }
    }
    return edges;
})();

/** Edges between two corners: how many hops a signal needs */
function hops(i: number, j: number): number {
    let x = i ^ j;
    let n = 0;
    while (x) {
        n += x & 1;
        x >>= 1;
    }
    return n;
}

/** Corner of the n-th room: first the 8 corners of the outer cube, then the 8 of the inner one */
const nodeVertex = (n: number): number => (n < 8 ? 8 + n : n - 8);
const vertexNode = (v: number): number => (v >= 8 ? v - 8 : v + 8);

function rotX(v: V3, a: number): V3 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

function rotY(v: V3, a: number): V3 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

function rotZ(v: V3, a: number): V3 {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** A corner turned in 4D (planes xw and zw) and projected into 3D */
function model(i: number, a: number): V3 {
    let [x, , z, w] = VERTICES[i];
    const y = VERTICES[i][1];
    let c = Math.cos(a);
    let s = Math.sin(a);
    [x, w] = [x * c - w * s, x * s + w * c];
    c = Math.cos(a * 0.62);
    s = Math.sin(a * 0.62);
    [z, w] = [z * c - w * s, z * s + w * c];
    const k = 1.2 / (2.8 - w);
    return [x * k, y * k, z * k];
}

/** The rings around the cube: radius in units of the cube, tilt of their plane and how fast it precesses */
const RINGS = [
    { r: 1.24, tiltX: 1.18, tiltZ: 0.32, speed: 0.07, dash: false, alpha: 0.5 },
    { r: 1.4, tiltX: 1.42, tiltZ: -0.48, speed: -0.05, dash: true, alpha: 0.36 },
    { r: 1.56, tiltX: 0.98, tiltZ: 0.86, speed: 0.035, dash: false, alpha: 0.26 },
] as const;

/** Rings and their radius around the centre, per size of the tile: the cube gets the rest */
const LAYOUT = {
    '1x1': { rings: 1, extent: 1.5, cy: 0.46 },
    '2x1': { rings: 2, extent: 1.48, cy: 0.5 },
    '2x2': { rings: 3, extent: 1.64, cy: 0.5 },
    'full0.5': { rings: 1, extent: 1.42, cy: 0.5 },
    full1: { rings: 2, extent: 1.48, cy: 0.5 },
    full2: { rings: 3, extent: 1.64, cy: 0.5 },
} as const;

/**
 * Half the width of the room a full-width tile keeps free for the cube, in units of its height:
 * the text is on the left of it, the events on the right. Must match `Tesseract.renderFull`.
 */
export const FULL_CUBE_ROOM = 0.62;

/** Towards the light that falls on the spheres: from the upper left, in front */
const LIGHT: V3 = norm3([-0.45, 0.55, 0.7]);
const HALF: V3 = norm3([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const BLACK: Rgb = [0, 0, 0];

/** The turn of a sphere as a matrix, row by row: `view = m · model` */
function viewMatrix(yaw: number, pitch: number): number[] {
    const cols = (
        [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
        ] as V3[]
    ).map(e => rotX(rotY(e, yaw), pitch));
    return [cols[0][0], cols[1][0], cols[2][0], cols[0][1], cols[1][1], cols[2][1], cols[0][2], cols[1][2], cols[2][2]];
}

interface SwarmPoint {
    d: V3;
    room: number;
    near: number;
    seed: number;
    ph: number;
}

const SIGNAL_LIFE = 2.8;
const TINY_LIFE = 0.9;
const CALLOUT_LIFE = 6;

export class TesseractScene {
    private readonly ctx: CanvasRenderingContext2D | null;
    private opts: TesseractSceneOptions;
    private palette: TesseractPalette;

    private w = 0;
    private h = 0;
    private dpr = 1;
    private cx = 0;
    private cy = 0;
    /** Radius of the cube's unit, in CSS pixels */
    private R = 0;

    private running = false;
    private visible = true;
    private raf = 0;
    private last = 0;
    private t = 0;

    private yaw = 0.6;
    private spin4 = 0.35;
    private tiltX = 0;
    private tiltY = 0;
    private pulse = 0;
    private pulseVel = 0;
    /** Recent events: the cube turns faster the more happens */
    private activity = 0.15;
    /** A short boost after an event */
    private flare = 0;
    /** Seconds the 4D spin stays slow, so the corner of an event stays where it is while it is read */
    private hold = 0;
    private alarm = 0;
    private energy = 0;
    private powerLabel = '';

    private nodes: NodeState[] = [];
    private signals: Signal[] = [];
    private callouts: Callout[] = [];
    private satellites: Satellite[] = [];
    private shocks: Shock[] = [];
    private readonly motes: { x: number; y: number; s: number; ph: number }[];

    private scr: Projected[] = [];
    /** Where each room is on the screen: a corner of the cube, a point of the sphere */
    private anchors: Projected[] = [];
    /** Built when the number of rooms or the size changes */
    private dirs: { n: number; dirs: V3[] } = { n: -1, dirs: [] };
    private swarm: { count: number; n: number; pts: SwarmPoint[] } | null = null;
    private crystal: {
        level: number;
        n: number;
        verts: V3[];
        faces: (GeodesicFace & { room: number; near: number })[];
    } | null = null;
    private pearl: {
        size: number;
        canvas: HTMLCanvasElement;
        ctx: CanvasRenderingContext2D | null;
        img: ImageData | null;
        at: number;
    } | null = null;
    private pointer: { x: number; y: number } | null = null;
    private hover = -1;

    private readonly resizeObserver: ResizeObserver | null = null;
    private readonly intersectionObserver: IntersectionObserver | null = null;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        opts: TesseractSceneOptions,
        palette: TesseractPalette,
    ) {
        this.ctx = canvas.getContext('2d');
        this.opts = opts;
        this.palette = palette;
        this.motes = Array.from({ length: 40 }, () => ({
            x: Math.random() * 2 - 1,
            y: Math.random() * 2 - 1,
            s: 0.4 + Math.random() * 1.1,
            ph: Math.random() * TAU,
        }));
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(canvas);
        }
        if (typeof IntersectionObserver !== 'undefined') {
            this.intersectionObserver = new IntersectionObserver(entries => {
                this.visible = entries.some(e => e.isIntersecting);
                this.updateRunning();
            });
            this.intersectionObserver.observe(canvas);
        }
        document.addEventListener('visibilitychange', this.updateRunning);
        this.resize();
        this.updateRunning();
    }

    destroy(): void {
        this.running = false;
        cancelAnimationFrame(this.raf);
        this.resizeObserver?.disconnect();
        this.intersectionObserver?.disconnect();
        document.removeEventListener('visibilitychange', this.updateRunning);
    }

    setOptions(opts: TesseractSceneOptions): void {
        const relayout = opts.layout !== this.opts.layout;
        this.opts = opts;
        if (relayout) {
            this.resize();
        }
    }

    setPalette(palette: TesseractPalette): void {
        this.palette = palette;
    }

    /** All corners at once, e.g. after the rooms changed */
    setNodes(views: TesseractNodeView[]): void {
        this.nodes = views.slice(0, 16).map((v, i) => {
            const old = this.nodes[i];
            return { ...v, g: old ? old.g : v.glow, col: old ? old.col : this.toneColor(v.tone) };
        });
        this.signals = this.signals.filter(s => s.node < this.nodes.length);
        this.callouts = this.callouts.filter(c => c.node < this.nodes.length);
    }

    /** One corner changed */
    updateNode(index: number, view: TesseractNodeView): void {
        const old = this.nodes[index];
        if (old) {
            this.nodes[index] = { ...view, g: old.g, col: old.col };
        }
    }

    setPersons(persons: { name: string; home: boolean }[]): void {
        this.satellites = persons.map((p, i) => {
            const old = this.satellites[i];
            return {
                name: p.name,
                home: p.home,
                ang: old ? old.ang : Math.random() * TAU,
                r: old ? old.r : p.home ? 0 : 1,
                speed: old ? old.speed : 0.16 + Math.random() * 0.12,
                flash: old ? old.flash : 0,
            };
        });
    }

    /** The power draw of the house: brightens the heart and fills the arc; `label` is written at its end */
    setPower(watts: number | null, label: string): void {
        this.energy = watts === null ? 0 : clamp(watts / 4000, 0, 1);
        this.powerLabel = watts === null ? '' : label;
    }

    /** Something happened in a room: a signal runs from its corner through the whole cube */
    signal(node: number, tone: TesseractTone): void {
        if (node < 0 || node >= this.nodes.length) {
            return;
        }
        this.signals.push({ node, tone, age: 0, tiny: false });
        if (this.signals.length > 24) {
            this.signals.shift();
        }
        this.activity = Math.min(1.5, this.activity + 0.22);
        this.flare = Math.min(1, this.flare + 0.5);
        this.hold = 3;
        if (!this.opts.reducedMotion) {
            this.pulseVel += 0.9;
        }
    }

    /** A small update in a room, like a new temperature: a spark at its corner and a twitch of the cube */
    twitch(node: number, tone: TesseractTone = 'update'): void {
        if (node >= 0 && node < this.nodes.length) {
            this.signals.push({ node, tone, age: 0, tiny: true });
            if (this.signals.length > 24) {
                // Drop the oldest small one, the big ones are worth keeping
                const i = this.signals.findIndex(s => s.tiny);
                this.signals.splice(i >= 0 ? i : 0, 1);
            }
        }
        this.activity = Math.min(1.5, this.activity + 0.015);
        if (!this.opts.reducedMotion) {
            this.pulseVel += 0.14;
            this.flare = Math.min(1, this.flare + 0.04);
        }
    }

    /** Somebody came home or left */
    personEvent(index: number): void {
        const s = this.satellites[index];
        if (s) {
            s.flash = 1;
        }
        this.shocks.push({ tone: 'person', age: 0 });
        this.activity = Math.min(1.5, this.activity + 0.2);
        if (!this.opts.reducedMotion) {
            this.pulseVel += 0.6;
        }
    }

    /** Write an event next to the cube (2×2). `node` -1: not bound to a corner. Sticky ones stay until cleared. */
    showCallout(node: number, title: string, text: string, tone: TesseractTone, sticky = false): void {
        this.callouts = this.callouts.filter(c => !(sticky && c.sticky && c.node === node));
        this.callouts.push({ node, title, text, tone, age: 0, sticky });
        // One line of text: the newest wins, except a sticky alarm, which stays on top of the others
        const sticky0 = this.callouts.filter(c => c.sticky);
        const latest = this.callouts.filter(c => !c.sticky).slice(-1);
        this.callouts = [...sticky0.slice(-1), ...latest];
    }

    clearSticky(node: number): void {
        this.callouts = this.callouts.filter(c => !(c.sticky && c.node === node));
    }

    setPointer(x: number, y: number): void {
        this.pointer = { x, y };
    }

    clearPointer(): void {
        this.pointer = null;
        this.hover = -1;
        this.canvas.style.cursor = '';
    }

    /** The room whose corner is at this point of the canvas (CSS pixels), or -1 */
    hitTest(x: number, y: number): number {
        let best = -1;
        let bestD = Math.max(14, this.R * 0.14) ** 2;
        for (let n = 0; n < this.nodes.length; n++) {
            const p = this.anchors[n];
            if (!p || (this.solid && p.z < -0.12)) {
                continue;
            }
            // A corner in front wins over one behind it
            const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z < 0 ? 40 : 0);
            if (d < bestD) {
                bestD = d;
                best = n;
            }
        }
        return best;
    }

    private readonly updateRunning = (): void => {
        const run = this.visible && !document.hidden && this.w > 0;
        if (run && !this.running) {
            this.running = true;
            this.last = performance.now();
            this.raf = requestAnimationFrame(this.frame);
        } else if (!run && this.running) {
            this.running = false;
            cancelAnimationFrame(this.raf);
        }
    };

    private resize(): void {
        const w = this.canvas.clientWidth;
        const h = this.canvas.clientHeight;
        this.dpr = Math.min(2, window.devicePixelRatio || 1);
        this.w = w;
        this.h = h;
        this.canvas.width = Math.max(1, Math.round(w * this.dpr));
        this.canvas.height = Math.max(1, Math.round(h * this.dpr));
        const layout = LAYOUT[this.opts.layout];
        this.cx = w / 2;
        this.cy = h * layout.cy;
        this.R = Math.min(w, h) / 2 / layout.extent;
        this.updateRunning();
        if (!this.running) {
            this.draw();
        }
    }

    private readonly frame = (now: number): void => {
        if (!this.running) {
            return;
        }
        this.raf = requestAnimationFrame(this.frame);
        // A tab that slept or a first frame stamped before `last` must not wind the springs up
        const dt = clamp((now - this.last) / 1000, 0, 0.05);
        this.last = now;
        this.step(dt);
        this.draw();
    };

    private toneColor(tone: TesseractTone): Rgb {
        return tone === 'alarm' ? this.palette.alarm : this.palette.kinds[tone];
    }

    private step(dt: number): void {
        const rm = this.opts.reducedMotion;
        this.t += dt;
        this.activity *= Math.exp(-dt / 10);
        this.flare *= Math.exp(-dt / 0.6);
        this.hold = Math.max(0, this.hold - dt);
        const alarmOn = this.nodes.some(n => n.alarm);
        this.alarm += ((alarmOn ? 1 : 0) - this.alarm) * Math.min(1, dt * 3);

        // Busier house, faster turn through the fourth dimension; slow while an event is being shown
        const spin = rm ? 0.03 : (0.14 + this.activity * 0.45 + this.flare * 0.7) * (this.hold > 0 ? 0.3 : 1);
        this.spin4 += dt * spin;
        this.yaw += dt * (rm ? 0.015 : 0.08);

        // The cube leans towards the pointer a little
        let tx = 0;
        let ty = 0;
        if (this.pointer && !rm && this.w > 0) {
            tx = clamp((this.pointer.x - this.cx) / this.w, -0.5, 0.5) * 0.7;
            ty = clamp((this.pointer.y - this.cy) / this.h, -0.5, 0.5) * 0.45;
        }
        this.tiltX += (tx - this.tiltX) * Math.min(1, dt * 4);
        this.tiltY += (ty - this.tiltY) * Math.min(1, dt * 4);

        if (rm) {
            this.pulse = 0;
            this.pulseVel = 0;
        } else {
            // A spring: an event makes the cube swell and settle again
            this.pulseVel += (-70 * this.pulse - 7.5 * this.pulseVel) * dt;
            this.pulse = clamp(this.pulse + this.pulseVel * dt, -0.25, 0.3);
        }

        for (const n of this.nodes) {
            n.g += (n.glow - n.g) * Math.min(1, dt * 3);
            n.col = mix(n.col, this.toneColor(n.tone), Math.min(1, dt * 4));
        }
        for (const s of this.signals) {
            s.age += dt;
        }
        this.signals = this.signals.filter(s => s.age < (s.tiny ? TINY_LIFE : SIGNAL_LIFE));
        for (const c of this.callouts) {
            c.age += dt;
        }
        this.callouts = this.callouts.filter(c => c.sticky || c.age < CALLOUT_LIFE);
        for (const s of this.shocks) {
            s.age += dt;
        }
        this.shocks = this.shocks.filter(s => s.age < 1.6);
        for (const s of this.satellites) {
            s.ang += dt * s.speed * (rm ? 0.2 : 1) * (s.home ? 1 : 0.45);
            s.r += ((s.home ? 0 : 1) - s.r) * Math.min(1, dt * 1.4);
            s.flash *= Math.exp(-dt / 0.8);
        }

        if (this.pointer) {
            this.hover = this.hitTest(this.pointer.x, this.pointer.y);
            this.canvas.style.cursor = this.hover >= 0 && this.nodes[this.hover]?.link ? 'pointer' : '';
        }
    }

    private ringPoint(ring: (typeof RINGS)[number], ang: number, pitch: number): Projected {
        let p: V3 = [Math.cos(ang) * ring.r, 0, Math.sin(ang) * ring.r];
        p = rotY(rotZ(rotX(p, ring.tiltX), ring.tiltZ), this.t * ring.speed);
        p = rotX(p, pitch);
        return { x: this.cx + p[0] * this.R, y: this.cy - p[1] * this.R, z: p[2] };
    }

    /** A soft round light, added up on a dark tile */
    private glowDot(x: number, y: number, r: number, col: Rgb, a: number): void {
        const ctx = this.ctx;
        if (!ctx || r <= 0 || a <= 0) {
            return;
        }
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(col, a));
        g.addColorStop(0.35, rgba(col, a * 0.45));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
    }

    private draw(): void {
        const ctx = this.ctx;
        if (!ctx || this.w <= 0 || this.h <= 0) {
            return;
        }
        const { dark, layout } = this.opts;
        const pal = this.palette;
        const rm = this.opts.reducedMotion;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.w, this.h);
        const glowMode: GlobalCompositeOperation = dark ? 'lighter' : 'source-over';
        // Line widths follow the size of the cube, within reason
        const k = clamp(this.R / 80, 0.65, 1.5);
        const Rv = this.R * (1 + this.pulse);
        const pitch = 0.42 + this.tiltY + (rm ? 0 : 0.05 * Math.sin(this.t * 0.3));
        const yaw = this.yaw + this.tiltX;

        const edgeCol = mix(pal.edge, pal.alarm, this.alarm * 0.85);
        const heartCol = mix(pal.heart, pal.alarm, this.alarm);

        // Dust far away (the big sizes only)
        if (layout === '2x2' || layout === 'full1' || layout === 'full2') {
            for (const m of this.motes) {
                const tw = rm ? 0.6 : 0.5 + 0.5 * Math.sin(this.t * 0.8 + m.ph);
                ctx.fillStyle = rgba(edgeCol, (dark ? 0.22 : 0.3) * tw);
                const x = this.cx + m.x * this.w * 0.5;
                const y = this.cy + m.y * this.h * 0.5;
                ctx.fillRect(x, y, m.s, m.s);
            }
        }

        this.drawRings(false, pitch, edgeCol, k);

        if (this.opts.shape === 'pearl' || this.opts.shape === 'swarm' || this.opts.shape === 'crystal') {
            this.drawSphere(k, Rv, pitch, yaw, edgeCol, heartCol, glowMode);
        } else {
            this.drawCube(k, Rv, pitch, yaw, edgeCol, heartCol, glowMode);
        }

        this.drawRings(true, pitch, edgeCol, k);
        this.drawShocks(k);
        if (layout !== '1x1') {
            this.drawPower(k, heartCol);
        }
        if (this.alarm > 0.01) {
            this.drawWarning(k);
        }
        if (this.hover >= 0) {
            this.drawHover(this.hover, k);
        }
        if (layout === '2x2' && this.opts.callouts) {
            this.drawCallouts(k);
        } else if (layout.startsWith('full') && this.opts.callouts) {
            this.drawCalloutsBeside(k);
        } else if (layout === '2x1') {
            // The text is written beside the canvas; here only the corner it belongs to is marked
            for (const c of this.callouts) {
                const p = c.node >= 0 ? this.anchors[c.node] : null;
                if (p) {
                    const a = c.sticky ? 1 : clamp((CALLOUT_LIFE - c.age) / 0.6, 0, 1);
                    ctx.strokeStyle = rgba(this.toneColor(c.tone), 0.8 * a);
                    ctx.lineWidth = 1.2 * k;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 7 * k, 0, TAU);
                    ctx.stroke();
                }
            }
        }
    }

    /** A solid core hides the rooms on its far side */
    private get solid(): boolean {
        return this.opts.shape === 'pearl' || this.opts.shape === 'crystal';
    }

    /** Directions of the rooms on the sphere, spread evenly */
    private roomDirs(): V3[] {
        const n = this.nodes.length;
        if (this.dirs.n !== n) {
            this.dirs = { n, dirs: fibonacciSphere(Math.max(1, n)) };
        }
        return this.dirs.dirs;
    }

    /** Glow of a room as it is drawn, brighter under the pointer */
    private glowOfRoom(room: number): number {
        const n = this.nodes[room];
        return n ? Math.min(1, n.g + (this.hover === room ? 0.5 : 0)) : 0;
    }

    /**
     * One of the spheres. The rooms are points spread over it; an event sends a wave over the
     * surface from its room, a small update flashes there. The sphere turns faster when the house
     * is busy and slows down while an event is being read, like the cube.
     */
    private drawSphere(
        k: number,
        Rv: number,
        pitch: number,
        yaw: number,
        edgeCol: Rgb,
        heartCol: Rgb,
        glowMode: GlobalCompositeOperation,
    ): void {
        const dirs = this.roomDirs();
        const m = viewMatrix(yaw + this.spin4 * 0.55, pitch);
        const turn = (d: V3): V3 => [
            m[0] * d[0] + m[1] * d[1] + m[2] * d[2],
            m[3] * d[0] + m[4] * d[1] + m[5] * d[2],
            m[6] * d[0] + m[7] * d[1] + m[8] * d[2],
        ];
        const shake = this.opts.reducedMotion ? 0 : this.alarm * 1.2 * k;
        this.anchors = this.nodes.map((_, n) => {
            const v = turn(dirs[n]);
            return {
                x: this.cx + v[0] * Rv + (shake ? (Math.random() - 0.5) * shake : 0),
                y: this.cy - v[1] * Rv + (shake ? (Math.random() - 0.5) * shake : 0),
                z: v[2],
            };
        });
        const ripples: Ripple[] = this.signals
            .filter(sg => sg.node < dirs.length)
            .map(sg => ({
                d: dirs[sg.node],
                age: sg.age,
                tiny: sg.tiny,
                tinyLife: TINY_LIFE,
                col: this.toneColor(sg.tone),
            }));
        if (this.opts.shape === 'pearl') {
            this.drawPearl(Rv, m, dirs, heartCol, ripples);
        } else if (this.opts.shape === 'swarm') {
            this.drawSwarm(Rv, turn, dirs, heartCol, ripples);
        } else {
            this.drawCrystal(Rv, turn, dirs, heartCol, ripples);
        }
        this.drawRoomMarks(k, edgeCol, glowMode);
    }

    /** Colours of a sphere: where the light falls, and on the far side */
    private sphereColors(): { lit: Rgb; shade: Rgb } {
        const pal = this.palette;
        const dark = this.opts.dark;
        return {
            lit: mix(pal.edge, WHITE, dark ? 0.3 : 0.45),
            shade: mix(pal.heart, BLACK, dark ? 0.45 : 0.15),
        };
    }

    /**
     * The pearl: a shaded sphere with a soft glow inside and a halo around it. The surface is shaded
     * per pixel into a small buffer (at most 30 times a second) and drawn scaled up.
     */
    private drawPearl(Rv: number, m: number[], dirs: V3[], heartCol: Rgb, ripples: Ripple[]): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const dark = this.opts.dark;
        const halo = (dark ? 1 : 0.6) * (0.07 + 0.2 * this.energy + 0.45 * this.alarm + 0.35 * this.flare);
        const hg = ctx.createRadialGradient(this.cx, this.cy, Rv * 0.95, this.cx, this.cy, Rv * 1.32);
        hg.addColorStop(0, rgba(heartCol, halo));
        hg.addColorStop(1, rgba(heartCol, 0));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, Rv * 1.32, 0, TAU);
        ctx.fill();

        const size = Math.round(clamp(this.R * 2 * this.dpr * 0.5, 48, 128));
        if (!this.pearl || this.pearl.size !== size) {
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const pctx = canvas.getContext('2d');
            this.pearl = { size, canvas, ctx: pctx, img: pctx ? pctx.createImageData(size, size) : null, at: -1 };
        }
        const pb = this.pearl;
        if (pb.ctx && pb.img && (pb.at < 0 || this.t < pb.at || this.t - pb.at >= 1 / 30)) {
            const { lit, shade } = this.sphereColors();
            shadePearl(pb.img.data, {
                size,
                m,
                light: LIGHT,
                lit,
                shade,
                mood: heartCol,
                alarmTint: this.alarm * 0.65,
                energy: this.energy,
                flare: this.flare,
                grid: (dark ? 0.1 : 0.07) * (0.4 + Math.min(1, this.activity)),
                t: this.t,
                rooms: this.nodes.map((n, i) => ({ d: dirs[i], g: this.glowOfRoom(i), col: n.col })),
                ripples,
            });
            pb.ctx.putImageData(pb.img, 0, 0);
            pb.at = this.t;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(pb.canvas, this.cx - Rv, this.cy - Rv, Rv * 2, Rv * 2);
    }

    /** The swarm: a sphere of points. Waves are bulges running through it; the pointer pushes it aside. */
    private drawSwarm(Rv: number, turn: (d: V3) => V3, dirs: V3[], heartCol: Rgb, ripples: Ripple[]): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const count = this.R < 70 ? 600 : this.R < 120 ? 1000 : 1400;
        if (!this.swarm || this.swarm.count !== count || this.swarm.n !== dirs.length) {
            this.swarm = {
                count,
                n: dirs.length,
                pts: fibonacciSphere(count).map(d => ({
                    d,
                    ...nearestRoom(d, dirs),
                    seed: Math.random(),
                    ph: Math.random() * TAU,
                })),
            };
        }
        const pal = this.palette;
        const dark = this.opts.dark;
        const rm = this.opts.reducedMotion;
        const t = this.t;
        const { lit } = this.sphereColors();
        const base = mix(mix(dark ? lit : pal.edge, heartCol, 0.25), pal.alarm, this.alarm * 0.7);
        const sizeK = clamp(this.R / 110, 0.6, 1.3);
        const ptr = rm ? null : this.pointer;
        const push = 48 * sizeK;
        const pass = (front: boolean): void => {
            for (const q of this.swarm!.pts) {
                const v = turn(q.d);
                if (v[2] >= 0 !== front) {
                    continue;
                }
                const w = waveAt(q.d, ripples);
                const r =
                    1 +
                    (rm ? 0 : 0.014 * Math.sin(t * 1.3 + q.ph) * (0.5 + this.activity)) +
                    (rm ? 0 : this.alarm * 0.05 * Math.sin(t * 11 + q.ph * 7)) +
                    0.14 * w.hl;
                let x = this.cx + v[0] * Rv * r;
                let y = this.cy - v[1] * Rv * r;
                if (ptr && front) {
                    const dx = x - ptr.x;
                    const dy = y - ptr.y;
                    const dd = Math.hypot(dx, dy);
                    if (dd < push) {
                        const kk = ((1 - dd / push) * 16 * sizeK) / (dd || 1);
                        x += dx * kk;
                        y += dy * kk;
                    }
                }
                const depth = (v[2] + 1) / 2;
                const light = 0.55 + 0.45 * Math.max(0, dot3(v, LIGHT));
                const g = q.room >= 0 ? clamp(this.glowOfRoom(q.room) * q.near, 0, 1) : 0;
                let col = g > 0.005 ? mix(base, this.nodes[q.room].col, g) : base;
                if (w.col && w.hl > 0.01) {
                    col = mix(col, w.col, clamp(w.hl, 0, 1));
                }
                const size = (0.6 + 1.5 * depth + g * 1.3 + w.hl * 1.5) * sizeK;
                ctx.fillStyle = rgba(col, clamp((0.1 + 0.75 * depth ** 1.5) * light * (1 + g * 0.7 + w.hl), 0, 1));
                ctx.fillRect(x - size / 2, y - size / 2, size, size);
            }
        };
        ctx.save();
        if (dark) {
            ctx.globalCompositeOperation = 'lighter';
        }
        pass(false);
        ctx.restore();
        this.drawHeart(Rv, heartCol);
        ctx.save();
        if (dark) {
            ctx.globalCompositeOperation = 'lighter';
        }
        pass(true);
        ctx.restore();
    }

    /**
     * The crystal: a geodesic sphere of 80, 320 or 1280 facets. The facets of a room rise and glow,
     * a wave lifts them as it passes, the pointer raises the ones under it; the heart shows through
     * the gaps.
     */
    private drawCrystal(Rv: number, turn: (d: V3) => V3, dirs: V3[], heartCol: Rgb, ripples: Ripple[]): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const level = this.opts.facets === 80 ? 1 : this.opts.facets === 1280 ? 3 : 2;
        if (!this.crystal || this.crystal.level !== level || this.crystal.n !== dirs.length) {
            const geo = geodesic(level);
            this.crystal = {
                level,
                n: dirs.length,
                verts: geo.verts,
                faces: geo.faces.map(f => ({ ...f, ...nearestRoom(f.c, dirs) })),
            };
        }
        const { verts, faces } = this.crystal;
        const pal = this.palette;
        const dark = this.opts.dark;
        const rm = this.opts.reducedMotion;
        const t = this.t;
        const { lit, shade } = this.sphereColors();
        const V = verts.map(turn);
        const ptr = rm ? null : this.pointer;
        const reach = clamp(this.R * 0.45, 30, 70);
        const items = faces
            .map(fc => {
                const n = turn(fc.c);
                const w = waveAt(fc.c, ripples);
                const g = fc.room >= 0 ? clamp(this.glowOfRoom(fc.room) * fc.near, 0, 1) : 0;
                let lift = g * 0.03 + w.hl * 0.12;
                if (!rm && this.alarm > 0.01 && Math.sin(t * 9 + fc.seed * 40) > 0.8) {
                    lift += 0.08 * this.alarm;
                }
                if (ptr && n[2] > 0) {
                    const dd = Math.hypot(this.cx + n[0] * Rv - ptr.x, this.cy - n[1] * Rv - ptr.y);
                    if (dd < reach) {
                        lift += 0.07 * (1 - dd / reach);
                    }
                }
                const a = V[fc.ix[0]];
                const b = V[fc.ix[1]];
                const c = V[fc.ix[2]];
                const mid: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
                const shrink = 1 - Math.min(0.3, lift * 0.5);
                const pts = [a, b, c].map(p => {
                    const x = mid[0] + (p[0] - mid[0]) * shrink + n[0] * lift;
                    const y = mid[1] + (p[1] - mid[1]) * shrink + n[1] * lift;
                    return [this.cx + x * Rv, this.cy - y * Rv];
                });
                return { fc, n, pts, g, w };
            })
            .sort((p, q) => p.n[2] - q.n[2]);

        // Finer facets, finer seams: otherwise the lines take over the surface
        const seam = [0.8, 0.8, 0.6, 0.45][level];
        const seamAlpha = [1, 1, 0.7, 0.45][level];
        const inner = dark ? mix(shade, BLACK, 0.72) : mix(lit, WHITE, 0.4);
        const path = (pts: number[][]): void => {
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            ctx.lineTo(pts[1][0], pts[1][1]);
            ctx.lineTo(pts[2][0], pts[2][1]);
            ctx.closePath();
        };
        // The inside of the far wall, seen through the gaps
        for (const it of items) {
            if (it.n[2] > 0) {
                break;
            }
            path(it.pts);
            ctx.fillStyle = rgba(inner, 0.96);
            ctx.fill();
            ctx.strokeStyle = rgba(mix(pal.edge, heartCol, 0.4), 0.12 * seamAlpha);
            ctx.lineWidth = seam;
            ctx.stroke();
        }
        this.drawHeart(Rv, heartCol);
        const alarmTint = this.alarm * 0.65;
        for (const it of items) {
            const n = it.n;
            if (n[2] <= 0) {
                continue;
            }
            const wrap = clamp(dot3(n, LIGHT) * 0.5 + 0.5, 0, 1);
            const lum = (0.46 + 0.44 * wrap) * (1 - (1 - n[2]) ** 1.8 * 0.6);
            const spec = Math.max(0, dot3(n, HALF)) ** 40 * 0.5;
            const base = mix(shade, lit, smooth(0.38, 1, wrap));
            const node = it.fc.room >= 0 ? this.nodes[it.fc.room] : null;
            const ch = (i: 0 | 1 | 2, tint: number): number =>
                clamp(
                    (base[i] * lum + spec) * (1 - tint * alarmTint) +
                        (node ? node.col[i] * it.g * 0.5 : 0) +
                        (it.w.col ? it.w.col[i] * it.w.hl * 0.7 : 0) +
                        heartCol[i] * this.flare * 0.15,
                    0,
                    1,
                );
            const col: Rgb = [ch(0, 0), ch(1, 0.58), ch(2, 0.62)];
            path(it.pts);
            ctx.fillStyle = rgba(col, 0.95);
            ctx.fill();
            ctx.strokeStyle = rgba(mix(lit, WHITE, 0.6), (0.08 + 0.3 * wrap ** 3 + it.g * 0.25) * seamAlpha);
            ctx.lineWidth = seam;
            ctx.stroke();
        }
    }

    /** The rooms on a sphere: a dot each, a glow while something is on, a pulsing ring on an alarm */
    private drawRoomMarks(k: number, edgeCol: Rgb, glowMode: GlobalCompositeOperation): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const solid = this.solid;
        const pal = this.palette;
        for (let n = 0; n < this.nodes.length; n++) {
            const p = this.anchors[n];
            const node = this.nodes[n];
            if (!p || !node) {
                continue;
            }
            const front = p.z >= 0;
            if (solid && p.z < -0.05) {
                continue;
            }
            const depth = clamp((p.z + 1) / 2, 0, 1);
            const g = this.glowOfRoom(n);
            if (g > 0.03 && front) {
                ctx.save();
                ctx.globalCompositeOperation = glowMode;
                this.glowDot(p.x, p.y, (6 + g * 10) * k, node.col, 0.5 * g);
                ctx.restore();
            }
            const base = solid ? (this.opts.dark ? WHITE : mix(pal.edge, BLACK, 0.2)) : edgeCol;
            ctx.fillStyle = rgba(mix(base, node.col, g), solid ? 0.55 + 0.4 * depth : 0.3 + 0.6 * depth);
            ctx.beginPath();
            ctx.arc(p.x, p.y, (1.8 + depth * 1.2) * k, 0, TAU);
            ctx.fill();
            if (node.alarm) {
                ctx.strokeStyle = rgba(pal.alarm, 0.55 + 0.4 * Math.sin(this.t * 7));
                ctx.lineWidth = 1.5 * k;
                ctx.beginPath();
                ctx.arc(p.x, p.y, (8 + 3 * Math.sin(this.t * 7)) * k, 0, TAU);
                ctx.stroke();
            }
        }
    }

    /** The glow in the middle: the power draw, brighter on an event or an alarm */
    private drawHeart(Rv: number, heartCol: Rgb): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const strength =
            (this.opts.dark ? 1 : 0.7) * (0.1 + 0.32 * this.energy + 0.45 * this.flare + 0.25 * this.alarm);
        const hg = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, Rv * 0.9);
        hg.addColorStop(0, rgba(heartCol, strength));
        hg.addColorStop(1, rgba(heartCol, 0));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, Rv * 0.9, 0, TAU);
        ctx.fill();
    }

    /** The hypercube: edges behind, the heart, edges in front, the signals along the edges, the corners */
    private drawCube(
        k: number,
        Rv: number,
        pitch: number,
        yaw: number,
        edgeCol: Rgb,
        heartCol: Rgb,
        glowMode: GlobalCompositeOperation,
    ): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const pal = this.palette;
        const dark = this.opts.dark;
        const rm = this.opts.reducedMotion;
        // Corners on the screen
        const shake = rm ? 0 : this.alarm * 1.6 * k;
        this.scr = VERTICES.map((_, i) => {
            const v = rotX(rotY(model(i, this.spin4), yaw), pitch);
            return {
                x: this.cx + v[0] * Rv + (shake ? (Math.random() - 0.5) * shake : 0),
                y: this.cy - v[1] * Rv + (shake ? (Math.random() - 0.5) * shake : 0),
                z: v[2],
            };
        });
        const scr = this.scr;
        this.anchors = this.nodes.map((_, n) => scr[nodeVertex(n)]);
        const depthOf = (z: number): number => clamp((z + 1.3) / 2.6, 0, 1);
        const nodeAt = (v: number): NodeState | null => this.nodes[vertexNode(v)] ?? null;
        const glowOf = (v: number): number => {
            const n = nodeAt(v);
            return n ? Math.min(1, n.g + (this.hover === vertexNode(v) ? 0.5 : 0)) : 0;
        };

        // Edges behind the middle, the heart, then the edges in front
        const edges = EDGES.map(([i, j]) => ({ i, j, z: (scr[i].z + scr[j].z) / 2 })).sort((a, b) => a.z - b.z);
        const drawEdge = (e: { i: number; j: number; z: number }): void => {
            const a = scr[e.i];
            const b = scr[e.j];
            const depth = depthOf(e.z);
            const gi = glowOf(e.i);
            const gj = glowOf(e.j);
            const g = Math.max(gi, gj);
            const lit = g > 0.02 ? nodeAt(gi >= gj ? e.i : e.j) : null;
            const col = lit ? mix(edgeCol, lit.col, g * 0.8) : edgeCol;
            ctx.strokeStyle = rgba(col, (dark ? 0.16 + 0.55 * depth : 0.24 + 0.6 * depth) + g * 0.3);
            ctx.lineWidth = (0.7 + depth * 0.9 + g) * k;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        };
        for (const e of edges) {
            if (e.z < 0) {
                drawEdge(e);
            }
        }

        this.drawHeart(Rv, heartCol);

        for (const e of edges) {
            if (e.z >= 0) {
                drawEdge(e);
            }
        }

        // Signals: from the corner of the room along every edge, one hop after the other
        ctx.save();
        ctx.globalCompositeOperation = glowMode;
        for (const s of this.signals) {
            const src = nodeVertex(s.node);
            const col = this.toneColor(s.tone);
            const p = scr[src];
            if (s.tiny) {
                const f = 1 - s.age / TINY_LIFE;
                this.glowDot(p.x, p.y, (4 + 7 * f) * k, col, 0.75 * f);
                // A short twitch along the edges of the corner
                const reach = (1 - f) * 0.45;
                ctx.strokeStyle = rgba(col, 0.55 * f);
                ctx.lineWidth = 1.2 * k;
                for (let b = 0; b < 4; b++) {
                    const q = scr[src ^ (1 << b)];
                    ctx.beginPath();
                    ctx.moveTo(p.x, p.y);
                    ctx.lineTo(lerp(p.x, q.x, reach), lerp(p.y, q.y, reach));
                    ctx.stroke();
                }
                continue;
            }
            const front = s.age * 2.4;
            const fade = Math.max(0, 1 - s.age / SIGNAL_LIFE);
            if (s.age < 0.6) {
                this.glowDot(p.x, p.y, (3 + 14 * (1 - s.age / 0.6)) * k, col, 0.85 * (1 - s.age / 0.6));
            }
            for (const [i, j] of EDGES) {
                let u = i;
                let v = j;
                let du = hops(src, i);
                let dv = hops(src, j);
                if (du === dv) {
                    continue;
                }
                if (du > dv) {
                    [u, v] = [j, i];
                    [du, dv] = [dv, du];
                }
                const kk = front - du;
                if (kk < 0 || kk > 1) {
                    continue;
                }
                const a = scr[u];
                const b = scr[v];
                const k0 = Math.max(0, kk - 0.35);
                ctx.strokeStyle = rgba(col, 0.75 * fade);
                ctx.lineWidth = 2 * k;
                ctx.beginPath();
                ctx.moveTo(lerp(a.x, b.x, k0), lerp(a.y, b.y, k0));
                ctx.lineTo(lerp(a.x, b.x, kk), lerp(a.y, b.y, kk));
                ctx.stroke();
                this.glowDot(lerp(a.x, b.x, kk), lerp(a.y, b.y, kk), 6 * k, col, fade);
            }
        }
        ctx.restore();

        // Corners: the rooms bigger, glowing with what is on or open there
        for (let v = 0; v < 16; v++) {
            const p = scr[v];
            const node = nodeAt(v);
            const depth = depthOf(p.z);
            if (node) {
                const g = glowOf(v);
                if (g > 0.03) {
                    ctx.save();
                    ctx.globalCompositeOperation = glowMode;
                    this.glowDot(p.x, p.y, (6 + g * 10) * k, node.col, 0.5 * g);
                    ctx.restore();
                }
                ctx.fillStyle = rgba(mix(edgeCol, node.col, g), 0.35 + 0.6 * depth);
                ctx.beginPath();
                ctx.arc(p.x, p.y, (2.1 + depth * 1.3) * k, 0, TAU);
                ctx.fill();
                if (node.alarm) {
                    ctx.strokeStyle = rgba(pal.alarm, 0.55 + 0.4 * Math.sin(this.t * 7));
                    ctx.lineWidth = 1.5 * k;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (8 + 3 * Math.sin(this.t * 7)) * k, 0, TAU);
                    ctx.stroke();
                }
            } else {
                ctx.fillStyle = rgba(edgeCol, 0.25 + 0.5 * depth);
                ctx.beginPath();
                ctx.arc(p.x, p.y, (1.2 + depth) * k, 0, TAU);
                ctx.fill();
            }
        }
    }

    /** Ring halves behind the cube (`front` false) or in front of it, with the people on them */
    private drawRings(front: boolean, pitch: number, edgeCol: Rgb, k: number): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const count = LAYOUT[this.opts.layout].rings;
        const dark = this.opts.dark;
        for (let r = 0; r < count; r++) {
            const ring = RINGS[r];
            ctx.setLineDash(ring.dash ? [3 * k, 5 * k] : []);
            ctx.strokeStyle = rgba(edgeCol, (dark ? ring.alpha : ring.alpha * 1.3) * (front ? 1 : 0.55));
            ctx.lineWidth = 0.8 * k;
            ctx.beginPath();
            let started = false;
            const N = 96;
            for (let i = 0; i <= N; i++) {
                const p = this.ringPoint(ring, (i / N) * TAU, pitch);
                if (p.z >= 0 === front) {
                    if (started) {
                        ctx.lineTo(p.x, p.y);
                    } else {
                        ctx.moveTo(p.x, p.y);
                        started = true;
                    }
                } else {
                    started = false;
                }
            }
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // People: at home on the inner ring, away drifting on the outer one
        const outer = RINGS[Math.min(count, 3) - 1];
        const col = this.palette.kinds.person;
        for (const s of this.satellites) {
            const a = this.ringPoint(RINGS[0], s.ang, pitch);
            const b = this.ringPoint(outer, s.ang * 0.7 + 1.3, pitch);
            const p = { x: lerp(a.x, b.x, s.r), y: lerp(a.y, b.y, s.r), z: lerp(a.z, b.z, s.r) };
            if (p.z >= 0 !== front) {
                continue;
            }
            const alpha = lerp(1, 0.35, s.r) * (front ? 1 : 0.6);
            ctx.save();
            ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
            this.glowDot(p.x, p.y, (7 + 10 * s.flash) * k, col, 0.45 * alpha + 0.4 * s.flash);
            ctx.restore();
            ctx.fillStyle = rgba(col, alpha);
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2.6 * k, 0, TAU);
            ctx.fill();
        }
    }

    /** Rings running outwards when somebody comes or goes */
    private drawShocks(k: number): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        for (const s of this.shocks) {
            const f = s.age / 1.6;
            ctx.strokeStyle = rgba(this.toneColor(s.tone), 0.5 * (1 - f));
            ctx.lineWidth = 1.5 * k;
            ctx.beginPath();
            ctx.arc(this.cx, this.cy, this.R * (0.6 + f * 1.1), 0, TAU);
            ctx.stroke();
        }
    }

    /** The power draw as an arc around the cube, clockwise from the top, full at 4 kW */
    private drawPower(k: number, col: Rgb): void {
        const ctx = this.ctx;
        if (!ctx || !this.powerLabel) {
            return;
        }
        const r = this.R * 1.32;
        const a0 = -Math.PI / 2;
        const a1 = a0 + Math.max(0.02, this.energy) * TAU * 0.85;
        ctx.strokeStyle = rgba(col, 0.75);
        ctx.lineWidth = 1.6 * k;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, r, a0, a1);
        ctx.stroke();
        ctx.lineCap = 'butt';
        const x = this.cx + Math.cos(a1) * r;
        const y = this.cy + Math.sin(a1) * r;
        this.glowDot(x, y, 6 * k, col, 0.6);
        ctx.fillStyle = rgba(col, 1);
        ctx.beginPath();
        ctx.arc(x, y, 2.4 * k, 0, TAU);
        ctx.fill();
        if (this.opts.layout === '2x2') {
            ctx.font = `500 ${Math.round(clamp(this.w / 32, 10, 13))}px ${this.opts.font}`;
            ctx.fillStyle = rgba(this.opts.text, 0.7);
            ctx.textBaseline = 'middle';
            // Beside the end of the arc, outwards; where that leaves the tile, above or below it
            const tw = ctx.measureText(this.powerLabel).width;
            const pad = 8;
            const right = Math.cos(a1) >= 0;
            const gap = 9 * k;
            if (right ? x + gap + tw <= this.w - pad : x - gap - tw >= pad) {
                ctx.textAlign = right ? 'left' : 'right';
                ctx.fillText(this.powerLabel, x + (right ? gap : -gap), y);
            } else {
                ctx.textAlign = 'center';
                const below = y < this.cy;
                ctx.fillText(
                    this.powerLabel,
                    clamp(x, pad + tw / 2, this.w - pad - tw / 2),
                    y + (below ? 1 : -1) * 13 * k,
                );
            }
            ctx.textAlign = 'left';
        }
    }

    /** A red ring that turns and breathes while an alarm is on */
    private drawWarning(k: number): void {
        const ctx = this.ctx;
        if (!ctx) {
            return;
        }
        const col = this.palette.alarm;
        ctx.save();
        ctx.translate(this.cx, this.cy);
        ctx.rotate(this.opts.reducedMotion ? 0 : this.t * 0.4);
        ctx.setLineDash([10 * k, 7 * k]);
        ctx.strokeStyle = rgba(col, 0.7 * this.alarm);
        ctx.lineWidth = 1.6 * k;
        ctx.beginPath();
        ctx.arc(0, 0, this.R * 1.12, 0, TAU);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = rgba(col, (0.25 + 0.25 * Math.sin(this.t * 6)) * this.alarm);
        ctx.lineWidth = 1 * k;
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, this.R * 1.2, 0, TAU);
        ctx.stroke();
    }

    private setFont(weight: number, size: number): void {
        if (this.ctx) {
            this.ctx.font = `${weight} ${Math.round(size)}px ${this.opts.font}`;
        }
    }

    /** Name and state of the corner under the pointer */
    private drawHover(node: number, k: number): void {
        const ctx = this.ctx;
        const n = this.nodes[node];
        const p = this.anchors[node];
        if (!ctx || !n || !p) {
            return;
        }
        const col = n.alarm ? this.palette.alarm : mix(this.palette.edge, n.col, n.g);
        ctx.strokeStyle = rgba(col, 0.9);
        ctx.lineWidth = 1.3 * k;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9 * k, 0, TAU);
        ctx.stroke();

        const size = clamp(this.w / 26, 10, 14);
        const right = p.x < this.w * 0.62;
        const x = p.x + (right ? 14 : -14) * k;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.textBaseline = 'alphabetic';
        ctx.save();
        ctx.shadowColor = this.opts.dark ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.9)';
        ctx.shadowBlur = 6;
        this.setFont(600, size);
        ctx.fillStyle = rgba(this.opts.text, 0.95);
        ctx.fillText(this.fit(n.name, this.w * 0.55), x, p.y - 2);
        if (n.detail) {
            this.setFont(500, size * 0.82);
            ctx.fillStyle = rgba(this.opts.text, 0.65);
            ctx.fillText(this.fit(n.detail, this.w * 0.55), x, p.y + size * 0.95);
        }
        ctx.restore();
        ctx.textAlign = 'left';
    }

    /** Shorten a text with an ellipsis until it fits */
    private fit(text: string, max: number): string {
        const ctx = this.ctx;
        if (!ctx || ctx.measureText(text).width <= max) {
            return text;
        }
        let s = text;
        while (s.length > 1 && ctx.measureText(`${s}…`).width > max) {
            s = s.slice(0, -1);
        }
        return `${s}…`;
    }

    /** The last event, typed out in the top left corner, with a line to the corner of its room */
    private drawCallouts(k: number): void {
        const ctx = this.ctx;
        if (!ctx || !this.callouts.length) {
            return;
        }
        const size = clamp(this.w / 24, 11, 16);
        const x0 = this.w * 0.065;
        let y = this.h * 0.17;
        for (const c of this.callouts) {
            const fadeIn = clamp(c.age / 0.25, 0, 1);
            const fadeOut = c.sticky ? 1 : clamp((CALLOUT_LIFE - c.age) / 0.6, 0, 1);
            const a = fadeIn * fadeOut;
            if (a <= 0) {
                continue;
            }
            const col = this.toneColor(c.tone);
            const chars = this.opts.reducedMotion ? c.text.length : Math.floor(c.age * 45);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.save();
            ctx.shadowColor = this.opts.dark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.85)';
            ctx.shadowBlur = 5;
            this.setFont(600, size * 0.68);
            ctx.fillStyle = rgba(c.tone === 'alarm' ? col : this.opts.text, 0.6 * a);
            const title = this.fit(c.title.toUpperCase(), this.w * 0.6);
            ctx.fillText(title, x0, y);
            this.setFont(600, size);
            ctx.fillStyle = rgba(c.tone === 'alarm' ? col : this.opts.text, a);
            const text = this.fit(c.text, this.w * 0.6);
            ctx.fillText(text.slice(0, chars), x0, y + size * 1.25);
            const tw = Math.max(ctx.measureText(text).width, ctx.measureText(title).width * 0.9);
            ctx.restore();

            const p = c.node >= 0 ? this.anchors[c.node] : null;
            if (p) {
                // From the end of the text along, then down to the corner
                const ly = y + size * 0.85;
                const lx = x0 + Math.min(tw, this.w * 0.6) + 8 * k;
                const bend = Math.max(lx + 6 * k, p.x - Math.abs(p.y - ly) * 0.6);
                ctx.strokeStyle = rgba(col, 0.75 * a);
                ctx.lineWidth = 1 * k;
                ctx.beginPath();
                ctx.moveTo(lx, ly);
                ctx.lineTo(Math.min(bend, p.x), ly);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(p.x, p.y, 5 * k, 0, TAU);
                ctx.stroke();
            }
            y += size * 2.9;
        }
    }

    /**
     * A full-width tile: the events written right of the cube, each with a line to the corner of
     * its room. A high tile stacks them; the low one (½) writes them side by side, and only the
     * nearest gets a line, the others a ring around their corner, so no line crosses a text.
     */
    private drawCalloutsBeside(k: number): void {
        const ctx = this.ctx;
        if (!ctx || !this.callouts.length) {
            return;
        }
        const low = this.opts.layout === 'full0.5';
        const size = low ? 14 : clamp(this.h / 9, 13, 18);
        const x0 = this.cx + this.h * FULL_CUBE_ROOM + 16;
        const room = this.w - x0 - 16;
        if (room < 80) {
            return;
        }
        const n = this.callouts.length;
        const colW = low ? room / n : room;
        const step = size * 2.9;
        const top = low ? this.h / 2 - size * 0.55 : this.h / 2 - (n * step) / 2 + size * 0.95;
        this.callouts.forEach((c, i) => {
            const fadeIn = clamp(c.age / 0.25, 0, 1);
            const fadeOut = c.sticky ? 1 : clamp((CALLOUT_LIFE - c.age) / 0.6, 0, 1);
            const a = fadeIn * fadeOut;
            if (a <= 0) {
                return;
            }
            const x = low ? x0 + i * colW : x0;
            const y = low ? top : top + i * step;
            const max = Math.min(colW - 16, 460);
            const col = this.toneColor(c.tone);
            const chars = this.opts.reducedMotion ? c.text.length : Math.floor(c.age * 45);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            this.setFont(600, size * 0.68);
            ctx.fillStyle = rgba(c.tone === 'alarm' ? col : this.opts.text, 0.6 * a);
            ctx.fillText(this.fit(c.title.toUpperCase(), max), x, y);
            this.setFont(600, size);
            ctx.fillStyle = rgba(c.tone === 'alarm' ? col : this.opts.text, a);
            ctx.fillText(this.fit(c.text, max).slice(0, chars), x, y + size * 1.25);

            const p = c.node >= 0 ? this.anchors[c.node] : null;
            if (!p) {
                return;
            }
            ctx.strokeStyle = rgba(col, 0.75 * a);
            ctx.lineWidth = 1 * k;
            if (i === 0 || !low) {
                // From the start of the text to the left, then along a slant to the corner
                const lx = x - 10 * k;
                const ly = y + size * 0.35;
                const bend = Math.min(lx - 6 * k, p.x + Math.abs(p.y - ly) * 0.6);
                ctx.beginPath();
                ctx.moveTo(lx, ly);
                ctx.lineTo(Math.max(bend, p.x), ly);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, 5 * k, 0, TAU);
            ctx.stroke();
        });
    }
}
