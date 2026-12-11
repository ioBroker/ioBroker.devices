/**
 * Geometry and shading of the round cores of the Sphere widget: the pearl, the swarm of points and
 * the crystal. Pure functions, no state: `tesseractScene.ts` keeps the state and draws.
 */

export type V3 = [number, number, number];
export type Rgb3 = readonly [number, number, number];

export const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function norm3(v: V3): V3 {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

export function smooth(a: number, b: number, x: number): number {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
}

/** `n` points spread evenly over the unit sphere (a Fibonacci spiral) */
export function fibonacciSphere(n: number): V3[] {
    const ga = Math.PI * (3 - Math.sqrt(5));
    const out: V3[] = [];
    for (let i = 0; i < n; i++) {
        const y = 1 - ((i + 0.5) / n) * 2;
        const r = Math.sqrt(1 - y * y);
        const th = i * ga;
        out.push([Math.cos(th) * r, y, Math.sin(th) * r]);
    }
    return out;
}

/**
 * The room a point of the sphere belongs to, and how close to the room it is (1 on it, falling off)
 *
 * @param d Point on the unit sphere
 * @param rooms Directions of the rooms
 */
export function nearestRoom(d: V3, rooms: V3[]): { room: number; near: number } {
    let room = -1;
    let best = -2;
    for (let k = 0; k < rooms.length; k++) {
        const c = dot3(d, rooms[k]);
        if (c > best) {
            best = c;
            room = k;
        }
    }
    // Fewer rooms, bigger patches
    const spread = 6 + rooms.length * 1.2;
    return { room, near: room < 0 ? 0 : Math.exp((best - 1) * spread) };
}

export interface GeodesicFace {
    ix: [number, number, number];
    /** Middle of the face, on the sphere */
    c: V3;
    seed: number;
}

/**
 * A geodesic sphere: an icosahedron whose 20 faces are split into four, `level` times over
 *
 * @param level 1: 80 faces, 2: 320, 3: 1280
 */
export function geodesic(level: number): { verts: V3[]; faces: GeodesicFace[] } {
    const g0 = (1 + Math.sqrt(5)) / 2;
    const verts: V3[] = (
        [
            [-1, g0, 0],
            [1, g0, 0],
            [-1, -g0, 0],
            [1, -g0, 0],
            [0, -1, g0],
            [0, 1, g0],
            [0, -1, -g0],
            [0, 1, -g0],
            [g0, 0, -1],
            [g0, 0, 1],
            [-g0, 0, -1],
            [-g0, 0, 1],
        ] as V3[]
    ).map(norm3);
    let tris: [number, number, number][] = [
        [0, 11, 5],
        [0, 5, 1],
        [0, 1, 7],
        [0, 7, 10],
        [0, 10, 11],
        [1, 5, 9],
        [5, 11, 4],
        [11, 10, 2],
        [10, 7, 6],
        [7, 1, 8],
        [3, 9, 4],
        [3, 4, 2],
        [3, 2, 6],
        [3, 6, 8],
        [3, 8, 9],
        [4, 9, 5],
        [2, 4, 11],
        [6, 2, 10],
        [8, 6, 7],
        [9, 8, 1],
    ];
    const cache = new Map<string, number>();
    const mid = (a: number, b: number): number => {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        let i = cache.get(key);
        if (i === undefined) {
            const va = verts[a];
            const vb = verts[b];
            verts.push(norm3([(va[0] + vb[0]) / 2, (va[1] + vb[1]) / 2, (va[2] + vb[2]) / 2]));
            i = verts.length - 1;
            cache.set(key, i);
        }
        return i;
    };
    for (let l = 0; l < level; l++) {
        const next: [number, number, number][] = [];
        for (const [a, b, c] of tris) {
            const ab = mid(a, b);
            const bc = mid(b, c);
            const ca = mid(c, a);
            next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
        }
        tris = next;
    }
    const faces = tris.map(ix => {
        const [a, b, c] = ix.map(i => verts[i]);
        return { ix, c: norm3([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]), seed: Math.random() };
    });
    return { verts, faces };
}

/** A wave running over the sphere from where something happened */
export interface Ripple {
    d: V3;
    age: number;
    /** A small update: a short flash at the room, no wave */
    tiny: boolean;
    tinyLife: number;
    col: Rgb3;
}

/** How strongly the running waves light a point of the sphere, and in which colour */
export function waveAt(d: V3, ripples: Ripple[]): { hl: number; col: Rgb3 | null } {
    let hl = 0;
    let col: Rgb3 | null = null;
    for (const r of ripples) {
        const a = Math.acos(Math.min(1, Math.max(-1, dot3(d, r.d))));
        let band: number;
        if (r.tiny) {
            band = Math.exp(-a * a * 90) * Math.max(0, 1 - r.age / r.tinyLife) * 0.8;
        } else {
            const x = (a - r.age * 1.45) / 0.11;
            band =
                Math.exp(-x * x) * Math.max(0, 1 - r.age / 2.5) + Math.exp(-a * a * 40) * Math.max(0, 1 - r.age * 1.4);
        }
        if (band > hl) {
            hl = band;
            col = r.col;
        }
    }
    return { hl, col };
}

export interface PearlParams {
    /** Side of the square buffer in pixels */
    size: number;
    /** Turn of the sphere, row by row: `view = m · model` */
    m: number[];
    /** Towards the light, in view space */
    light: V3;
    /** Colour where the light falls, and on the far side */
    lit: Rgb3;
    shade: Rgb3;
    /** Colour of the heart: the glow inside and the lines */
    mood: Rgb3;
    alarmTint: number;
    energy: number;
    flare: number;
    /** Brightness of the latitude and longitude lines */
    grid: number;
    t: number;
    rooms: { d: V3; g: number; col: Rgb3 }[];
    ripples: Ripple[];
}

/**
 * Shades the pearl into a square RGBA buffer, the sphere touching its edges. A port of the shader of
 * the prototype, cut down for the CPU: it runs on a small buffer that is drawn scaled up.
 */
export function shadePearl(data: Uint8ClampedArray, p: PearlParams): void {
    const S = p.size;
    const m = p.m;
    const L = p.light;
    const H = norm3([L[0], L[1], L[2] + 1]);
    const rooms = p.rooms.filter(r => r.g > 0.01);
    const ripples = p.ripples;
    const { lit, shade, mood } = p;
    const t = p.t;
    const glowInside = 0.05 + 0.24 * p.energy + 0.45 * p.flare;
    for (let j = 0; j < S; j++) {
        const v = 1 - ((j + 0.5) / S) * 2;
        for (let i = 0; i < S; i++) {
            const u = ((i + 0.5) / S) * 2 - 1;
            const o = (j * S + i) * 4;
            const r2 = u * u + v * v;
            const r = Math.sqrt(r2);
            const inside = Math.min(1, Math.max(0, (1 - r) * S * 0.5 + 0.5));
            if (inside <= 0) {
                data[o + 3] = 0;
                continue;
            }
            const z = Math.sqrt(Math.max(0, 1 - r2));
            // The same point on the turning sphere: the transposed turn
            const nx = m[0] * u + m[3] * v + m[6] * z;
            const ny = m[1] * u + m[4] * v + m[7] * z;
            const nz = m[2] * u + m[5] * v + m[8] * z;

            const wrap = Math.min(1, Math.max(0, (u * L[0] + v * L[1] + z * L[2]) * 0.5 + 0.5));
            const k = smooth(0.38, 1, wrap);
            const lum = 0.46 + 0.44 * wrap;
            const nh = Math.max(0, u * H[0] + v * H[1] + z * H[2]);
            const spec = nh ** 90 * 0.5 + nh ** 12 * 0.08;
            const rim = 1 - (1 - z) ** 1.8 * 0.78;
            let cr = ((shade[0] + (lit[0] - shade[0]) * k) * lum + spec) * rim;
            let cg = ((shade[1] + (lit[1] - shade[1]) * k) * lum + spec * 0.97) * rim;
            let cb = ((shade[2] + (lit[2] - shade[2]) * k) * lum + spec * 0.93) * rim;
            if (p.alarmTint > 0) {
                cg *= 1 - 0.58 * p.alarmTint;
                cb *= 1 - 0.62 * p.alarmTint;
            }

            // Energy inside, seen through the shell: a slow pattern, brighter with the power draw
            const pl =
                0.5 + 0.5 * Math.sin(nx * 3.1 + t * 0.4) * Math.sin(ny * 3.4 - t * 0.3) * Math.sin(nz * 2.7 + t * 0.22);
            const e = smooth(0.55, 0.95, pl) * glowInside * (0.3 + 0.7 * z);
            cr += mood[0] * e;
            cg += mood[1] * e;
            cb += mood[2] * e;

            // Latitude and longitude lines
            if (p.grid > 0) {
                const lat = Math.asin(Math.min(1, Math.max(-1, ny)));
                const lon = Math.atan2(nx, nz);
                const g1 = Math.abs(((((lat / 0.2618 + 0.5) % 1) + 1) % 1) - 0.5);
                const g2 = Math.abs(((((lon / 0.3491 + 0.5) % 1) + 1) % 1) - 0.5);
                const line = Math.max(1 - smooth(0, 0.07, g1), (1 - smooth(0, 0.07, g2)) * Math.cos(lat));
                const gl = line * p.grid * (0.25 + 0.75 * z);
                cr += mood[0] * gl;
                cg += mood[1] * gl;
                cb += mood[2] * gl;
            }

            // Rooms: a glow around each, while something is on there. Screened, not added: on the lit
            // side an added glow only turns white
            for (const room of rooms) {
                const c = nx * room.d[0] + ny * room.d[1] + nz * room.d[2];
                const gl = room.g * (Math.exp((c - 1) * 55) * 0.7 + Math.exp((c - 1) * 8) * 0.12);
                cr = 1 - (1 - Math.min(1, cr)) * (1 - room.col[0] * gl);
                cg = 1 - (1 - Math.min(1, cg)) * (1 - room.col[1] * gl);
                cb = 1 - (1 - Math.min(1, cb)) * (1 - room.col[2] * gl);
            }

            // Waves running over the surface from where something happened
            for (const rip of ripples) {
                const c = Math.min(1, Math.max(-1, nx * rip.d[0] + ny * rip.d[1] + nz * rip.d[2]));
                const a = Math.acos(c);
                let w: number;
                if (rip.tiny) {
                    w = Math.exp(-a * a * 90) * Math.max(0, 1 - rip.age / rip.tinyLife) * 0.7;
                } else {
                    const front = rip.age * 1.45;
                    const fade = Math.max(0, 1 - rip.age / 2.5);
                    const d1 = (a - front) / 0.07;
                    const d2 = (a - front + 0.3) / 0.06;
                    const band = Math.exp(-d1 * d1) + 0.45 * Math.exp(-d2 * d2);
                    const core = Math.exp(-a * a * 45) * Math.max(0, 1 - rip.age * 1.4);
                    w = Math.min(1, band * fade * 0.8 + core * 0.9);
                }
                cr = 1 - (1 - Math.min(1, cr)) * (1 - rip.col[0] * w);
                cg = 1 - (1 - Math.min(1, cg)) * (1 - rip.col[1] * w);
                cb = 1 - (1 - Math.min(1, cb)) * (1 - rip.col[2] * w);
            }

            data[o] = cr * 255;
            data[o + 1] = cg * 255;
            data[o + 2] = cb * 255;
            data[o + 3] = inside * 255;
        }
    }
}
