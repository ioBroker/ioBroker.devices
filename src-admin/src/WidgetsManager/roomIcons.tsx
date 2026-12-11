/**
 * Modern symbols for rooms and places: thin round strokes on a 24 grid, the line style of the
 * ioBroker themes. The drawings come from Lucide (https://lucide.dev, ISC license, see
 * assets/icons/LICENSE-lucide.txt); which room gets which symbol and colour is decided here.
 */
import React from 'react';

type IconNode = [string, Record<string, string | number>][];

const ICONS: Record<string, IconNode> = {
    sofa: [
        ['path', { d: 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3' }],
        [
            'path',
            {
                d: 'M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z',
            },
        ],
        ['path', { d: 'M4 18v2' }],
        ['path', { d: 'M20 18v2' }],
        ['path', { d: 'M12 4v9' }],
    ],
    'cooking-pot': [
        ['path', { d: 'M2 12h20' }],
        ['path', { d: 'M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8' }],
        ['path', { d: 'm4 8 16-4' }],
        ['path', { d: 'm8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8' }],
    ],
    utensils: [
        ['path', { d: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2' }],
        ['path', { d: 'M7 2v20' }],
        ['path', { d: 'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7' }],
    ],
    'bed-double': [
        ['path', { d: 'M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8' }],
        ['path', { d: 'M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4' }],
        ['path', { d: 'M12 4v6' }],
        ['path', { d: 'M2 18h20' }],
    ],
    'bed-single': [
        ['path', { d: 'M3 20v-8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8' }],
        ['path', { d: 'M5 10V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4' }],
        ['path', { d: 'M3 18h18' }],
    ],
    'toy-brick': [
        ['rect', { width: '18', height: '12', x: '3', y: '8', rx: '1' }],
        ['path', { d: 'M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3' }],
        ['path', { d: 'M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3' }],
    ],
    bath: [
        ['path', { d: 'M10 4 8 6' }],
        ['path', { d: 'M17 19v2' }],
        ['path', { d: 'M2 12h20' }],
        ['path', { d: 'M7 19v2' }],
        ['path', { d: 'M9 5 7.621 3.621A2.121 2.121 0 0 0 4 5v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5' }],
    ],
    'shower-head': [
        ['path', { d: 'm4 4 2.5 2.5' }],
        ['path', { d: 'M13.5 6.5a4.95 4.95 0 0 0-7 7' }],
        ['path', { d: 'M15 5 5 15' }],
        ['path', { d: 'M14 17v.01' }],
        ['path', { d: 'M10 16v.01' }],
        ['path', { d: 'M13 13v.01' }],
        ['path', { d: 'M16 10v.01' }],
        ['path', { d: 'M11 20v.01' }],
        ['path', { d: 'M17 14v.01' }],
        ['path', { d: 'M20 11v.01' }],
    ],
    toilet: [
        [
            'path',
            {
                d: 'M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18',
            },
        ],
        ['path', { d: 'M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8' }],
    ],
    'lamp-desk': [
        [
            'path',
            {
                d: 'M10.293 2.293a1 1 0 0 1 1.414 0l2.5 2.5 5.994 1.227a1 1 0 0 1 .506 1.687l-7 7a1 1 0 0 1-1.687-.506l-1.227-5.994-2.5-2.5a1 1 0 0 1 0-1.414z',
            },
        ],
        ['path', { d: 'm14.207 4.793-3.414 3.414' }],
        ['path', { d: 'M3 20a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z' }],
        ['path', { d: 'm9.086 6.5-4.793 4.793a1 1 0 0 0-.18 1.17L7 18' }],
    ],
    'door-open': [
        ['path', { d: 'M10 21H2' }],
        ['path', { d: 'M10 3H7a2 2 0 0 0-2 2v16' }],
        ['path', { d: 'M14 12h.01' }],
        ['path', { d: 'M19 21V5a2 2 0 0 0-1.675-1.974l-6.163-1.013A1 1 0 0 0 10 3v18a1 1 0 0 0 1.124.992z' }],
        ['path', { d: 'M22 21h-3' }],
    ],
    footprints: [
        [
            'path',
            {
                d: 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0',
            },
        ],
        [
            'path',
            {
                d: 'M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0',
            },
        ],
        ['path', { d: 'M16 17h4' }],
        ['path', { d: 'M4 13h4' }],
    ],
    warehouse: [
        ['path', { d: 'M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11' }],
        [
            'path',
            {
                d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z',
            },
        ],
        ['path', { d: 'M6 13h12' }],
        ['path', { d: 'M6 17h12' }],
    ],
    package: [
        [
            'path',
            {
                d: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z',
            },
        ],
        ['path', { d: 'M12 22V12' }],
        ['polyline', { points: '3.29 7 12 12 20.71 7' }],
        ['path', { d: 'm7.5 4.27 9 5.15' }],
    ],
    archive: [
        ['rect', { width: '20', height: '5', x: '2', y: '3', rx: '1' }],
        ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8' }],
        ['path', { d: 'M10 12h4' }],
    ],
    car: [
        [
            'path',
            {
                d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2',
            },
        ],
        ['circle', { cx: '7', cy: '17', r: '2' }],
        ['path', { d: 'M9 17h6' }],
        ['circle', { cx: '17', cy: '17', r: '2' }],
    ],
    trees: [
        ['path', { d: 'M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0' }],
        ['path', { d: 'M7 16v6' }],
        ['path', { d: 'M13 19v3' }],
        ['path', { d: 'M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5' }],
    ],
    fence: [
        ['path', { d: 'M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z' }],
        ['path', { d: 'M6 8h4' }],
        ['path', { d: 'M6 18h4' }],
        ['path', { d: 'm12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z' }],
        ['path', { d: 'M14 8h4' }],
        ['path', { d: 'M14 18h4' }],
        ['path', { d: 'm20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z' }],
    ],
    sun: [
        ['circle', { cx: '12', cy: '12', r: '4' }],
        ['path', { d: 'M12 2v2' }],
        ['path', { d: 'M12 20v2' }],
        ['path', { d: 'm4.93 4.93 1.41 1.41' }],
        ['path', { d: 'm17.66 17.66 1.41 1.41' }],
        ['path', { d: 'M2 12h2' }],
        ['path', { d: 'M20 12h2' }],
        ['path', { d: 'm6.34 17.66-1.41 1.41' }],
        ['path', { d: 'm19.07 4.93-1.41 1.41' }],
    ],
    'flower-2': [
        [
            'path',
            {
                d: 'M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1',
            },
        ],
        ['circle', { cx: '12', cy: '8', r: '2' }],
        ['path', { d: 'M12 10v12' }],
        ['path', { d: 'M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5' }],
        ['path', { d: 'M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5' }],
    ],
    'washing-machine': [
        ['path', { d: 'M3 6h3' }],
        ['path', { d: 'M17 6h.01' }],
        ['rect', { width: '18', height: '20', x: '3', y: '2', rx: '2' }],
        ['circle', { cx: '12', cy: '13', r: '5' }],
        ['path', { d: 'M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5' }],
    ],
    shirt: [
        [
            'path',
            {
                d: 'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23',
            },
        ],
    ],
    dumbbell: [
        [
            'path',
            {
                d: 'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z',
            },
        ],
        ['path', { d: 'm2.5 21.5 1.4-1.4' }],
        ['path', { d: 'm20.1 3.9 1.4-1.4' }],
        [
            'path',
            {
                d: 'M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z',
            },
        ],
        ['path', { d: 'm9.6 14.4 4.8-4.8' }],
    ],
    popcorn: [
        ['path', { d: 'M18 8a2 2 0 0 0 0-4 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0-4 0 2 2 0 0 0 0 4' }],
        ['path', { d: 'M10 22 9 8' }],
        ['path', { d: 'm14 22 1-14' }],
        ['path', { d: 'M20 8c.5 0 .9.4.8 1l-2.6 12c-.1.5-.7 1-1.2 1H7c-.6 0-1.1-.4-1.2-1L3.2 9c-.1-.6.3-1 .8-1Z' }],
    ],
    tv: [
        ['path', { d: 'm17 2-5 5-5-5' }],
        ['rect', { width: '20', height: '15', x: '2', y: '7', rx: '2' }],
    ],
    palette: [
        [
            'path',
            {
                d: 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z',
            },
        ],
        ['circle', { cx: '13.5', cy: '6.5', r: '.5', fill: 'currentColor' }],
        ['circle', { cx: '17.5', cy: '10.5', r: '.5', fill: 'currentColor' }],
        ['circle', { cx: '6.5', cy: '12.5', r: '.5', fill: 'currentColor' }],
        ['circle', { cx: '8.5', cy: '7.5', r: '.5', fill: 'currentColor' }],
    ],
    hammer: [
        ['path', { d: 'm15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9' }],
        ['path', { d: 'm18 15 4-4' }],
        [
            'path',
            {
                d: 'm21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5',
            },
        ],
    ],
    server: [
        ['rect', { width: '20', height: '8', x: '2', y: '2', rx: '2', ry: '2' }],
        ['rect', { width: '20', height: '8', x: '2', y: '14', rx: '2', ry: '2' }],
        ['line', { x1: '6', x2: '6.01', y1: '6', y2: '6' }],
        ['line', { x1: '6', x2: '6.01', y1: '18', y2: '18' }],
    ],
    zap: [
        [
            'path',
            {
                d: 'M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z',
            },
        ],
    ],
    heater: [
        ['path', { d: 'M11 8c2-3-2-3 0-6' }],
        ['path', { d: 'M15.5 8c2-3-2-3 0-6' }],
        ['path', { d: 'M6 10h.01' }],
        ['path', { d: 'M6 14h.01' }],
        ['path', { d: 'M10 16v-4' }],
        ['path', { d: 'M14 16v-4' }],
        ['path', { d: 'M18 16v-4' }],
        ['path', { d: 'M20 6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3' }],
        ['path', { d: 'M5 20v2' }],
        ['path', { d: 'M19 20v2' }],
    ],
    flame: [
        ['path', { d: 'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4' }],
    ],
    shield: [
        [
            'path',
            {
                d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
            },
        ],
    ],
    droplets: [
        [
            'path',
            {
                d: 'M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05',
            },
        ],
        ['path', { d: 'M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97' }],
    ],
    refrigerator: [
        ['path', { d: 'M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z' }],
        ['path', { d: 'M5 10h14' }],
        ['path', { d: 'M15 7v6' }],
    ],
    'paw-print': [
        ['circle', { cx: '11', cy: '4', r: '2' }],
        ['circle', { cx: '18', cy: '8', r: '2' }],
        ['circle', { cx: '20', cy: '16', r: '2' }],
        ['path', { d: 'M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045q-.64-2.065-2.7-2.705A3.5 3.5 0 0 1 5.5 10Z' }],
    ],
    'land-plot': [
        ['path', { d: 'm12 8 6-3-6-3v10' }],
        ['path', { d: 'm8 11.99-5.5 3.14a1 1 0 0 0 0 1.74l8.5 4.86a2 2 0 0 0 2 0l8.5-4.86a1 1 0 0 0 0-1.74L16 12' }],
        ['path', { d: 'm6.49 12.85 11.02 6.3' }],
        ['path', { d: 'M17.51 12.85 6.5 19.15' }],
    ],
    layers: [
        [
            'path',
            {
                d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z',
            },
        ],
        ['path', { d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12' }],
        ['path', { d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17' }],
    ],
    house: [
        ['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }],
        [
            'path',
            {
                d: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
            },
        ],
    ],
};

export type RoomKind =
    | 'living'
    | 'kitchen'
    | 'dining'
    | 'pantry'
    | 'bedroom'
    | 'guest'
    | 'nursery'
    | 'bath'
    | 'shower'
    | 'wc'
    | 'laundry'
    | 'dressing'
    | 'office'
    | 'hobby'
    | 'workshop'
    | 'fitness'
    | 'media'
    | 'hall'
    | 'stairs'
    | 'cellar'
    | 'storeroom'
    | 'attic'
    | 'garage'
    | 'shed'
    | 'garden'
    | 'terrace'
    | 'balcony'
    | 'outdoor'
    | 'pool'
    | 'sauna'
    | 'heating'
    | 'energy'
    | 'technik'
    | 'security'
    | 'pets'
    | 'floor'
    | 'house';

type Hue = 'teal' | 'pink' | 'green' | 'amber' | 'blue' | 'violet' | 'orange' | 'slate';

/** Ink of each hue on the dark and on the light surface */
const HUE_INK: Record<Hue, { dark: string; light: string }> = {
    teal: { dark: '#4FD1C5', light: '#0F8F84' },
    pink: { dark: '#E879B9', light: '#C2418A' },
    green: { dark: '#7BC67E', light: '#2F8A3A' },
    amber: { dark: '#FFC24B', light: '#B7791F' },
    blue: { dark: '#5AB8F0', light: '#1D7FC0' },
    violet: { dark: '#A78BFA', light: '#7C5CD6' },
    orange: { dark: '#FF8A3D', light: '#C9551A' },
    slate: { dark: '#8FA9C7', light: '#4A6787' },
};

/**
 * Kinds in the order they are tried: the more specific words come first, so "Waschküche" is a
 * laundry and not a kitchen, "Gartenhaus" a shed and "Schwimmbad" a pool. Words are compared
 * after lower-casing and spelling out the umlauts; words of up to three letters must stand alone.
 */
const KINDS: { kind: RoomKind; icon: string; hue: Hue; words: string[] }[] = [
    {
        kind: 'laundry',
        icon: 'washing-machine',
        hue: 'blue',
        words: [
            'waschkueche',
            'waschraum',
            'hauswirtschaft',
            'hwr',
            'laundry',
            'utility',
            'buegel',
            'прачечн',
            'wasruimte',
            'lavanderia',
            'buanderie',
            'pralnia',
        ],
    },
    {
        kind: 'pool',
        icon: 'droplets',
        hue: 'blue',
        words: ['schwimmbad', 'pool', 'бассейн', 'zwembad', 'piscina', 'piscine', 'basen'],
    },
    { kind: 'sauna', icon: 'flame', hue: 'orange', words: ['sauna', 'баня', 'сауна'] },
    {
        kind: 'shed',
        icon: 'fence',
        hue: 'green',
        words: [
            'gartenhaus',
            'gartenhuette',
            'schuppen',
            'shed',
            'сарай',
            'беседк',
            'tuinhuis',
            'capanno',
            'cobertizo',
            'abri',
            'altana',
        ],
    },
    {
        kind: 'guest',
        icon: 'bed-single',
        hue: 'green',
        words: [
            'gaestezimmer',
            'gastzimmer',
            'guest room',
            'guest',
            'гостев',
            'logeerkamer',
            'camera degli ospiti',
            'habitacion de invitados',
            'chambre d amis',
            'pokoj goscinny',
        ],
    },
    {
        kind: 'wc',
        icon: 'toilet',
        hue: 'blue',
        words: [
            'wc',
            'gaeste wc',
            'toilette',
            'toilet',
            'туалет',
            'уборн',
            'toalett',
            'bagno di servizio',
            'aseo',
            'toaleta',
        ],
    },
    {
        kind: 'shower',
        icon: 'shower-head',
        hue: 'blue',
        words: ['dusche', 'duschbad', 'shower', 'душ', 'douche', 'doccia', 'ducha', 'prysznic'],
    },
    {
        kind: 'bath',
        icon: 'bath',
        hue: 'blue',
        words: [
            'badezimmer',
            'bad',
            'bathroom',
            'bath',
            'ванн',
            'санузел',
            'badkamer',
            'bagno',
            'bano',
            'salle de bain',
            'lazienk',
        ],
    },
    {
        kind: 'nursery',
        icon: 'toy-brick',
        hue: 'amber',
        words: [
            'kinderzimmer',
            'kinder',
            'kind',
            'nursery',
            'kids',
            'kid',
            'child',
            'children',
            'baby',
            'детск',
            'kinderkamer',
            'cameretta',
            'infantil',
            'enfant',
            'dzieci',
            'pokoj dziecka',
        ],
    },
    {
        kind: 'bedroom',
        icon: 'bed-double',
        hue: 'green',
        words: [
            'schlafzimmer',
            'schlafen',
            'bedroom',
            'bed room',
            'спальн',
            'slaapkamer',
            'camera da letto',
            'dormitorio',
            'chambre',
            'sypialnia',
        ],
    },
    {
        kind: 'dining',
        icon: 'utensils',
        hue: 'pink',
        words: [
            'esszimmer',
            'essbereich',
            'essen',
            'dining',
            'столов',
            'eetkamer',
            'sala da pranzo',
            'comedor',
            'salle a manger',
            'jadalnia',
        ],
    },
    {
        kind: 'pantry',
        icon: 'refrigerator',
        hue: 'pink',
        words: [
            'speisekammer',
            'vorratsraum',
            'vorrat',
            'pantry',
            'larder',
            'voorraadkast',
            'dispensa',
            'despensa',
            'garde manger',
            'spizarnia',
        ],
    },
    {
        kind: 'kitchen',
        icon: 'cooking-pot',
        hue: 'pink',
        words: ['kueche', 'kochen', 'kitchen', 'кухн', 'keuken', 'cucina', 'cocina', 'cuisine', 'kuchnia'],
    },
    {
        kind: 'dressing',
        icon: 'shirt',
        hue: 'slate',
        words: [
            'ankleide',
            'ankleidezimmer',
            'garderobe',
            'dressing',
            'closet',
            'wardrobe',
            'гардероб',
            'kleedkamer',
            'cabina armadio',
            'vestidor',
            'garderoba',
        ],
    },
    {
        kind: 'office',
        icon: 'lamp-desk',
        hue: 'violet',
        words: [
            'buero',
            'arbeitszimmer',
            'homeoffice',
            'home office',
            'office',
            'study',
            'кабинет',
            'офис',
            'kantoor',
            'werkkamer',
            'ufficio',
            'studio',
            'oficina',
            'despacho',
            'bureau',
            'biuro',
            'gabinet',
        ],
    },
    {
        kind: 'workshop',
        icon: 'hammer',
        hue: 'orange',
        words: [
            'werkstatt',
            'werkraum',
            'bastelraum',
            'workshop',
            'мастерск',
            'werkplaats',
            'officina',
            'taller',
            'atelier bricolage',
            'warsztat',
        ],
    },
    { kind: 'hobby', icon: 'palette', hue: 'amber', words: ['hobby', 'hobbyraum', 'atelier', 'хобби', 'hobbykamer'] },
    {
        kind: 'fitness',
        icon: 'dumbbell',
        hue: 'orange',
        words: [
            'fitness',
            'fitnessraum',
            'gym',
            'sportraum',
            'sport',
            'тренаж',
            'спортзал',
            'palestra',
            'gimnasio',
            'silownia',
        ],
    },
    {
        kind: 'media',
        icon: 'popcorn',
        hue: 'teal',
        words: ['heimkino', 'kino', 'cinema', 'home theater', 'кинотеатр', 'thuisbioscoop', 'cine'],
    },
    {
        kind: 'media',
        icon: 'tv',
        hue: 'teal',
        words: ['medien', 'media', 'multimedia', 'fernsehen', 'fernsehzimmer', 'tv', 'медиа', 'тв'],
    },
    {
        kind: 'living',
        icon: 'sofa',
        hue: 'teal',
        words: [
            'wohnzimmer',
            'wohnen',
            'wohnbereich',
            'stube',
            'living',
            'lounge',
            'гостин',
            'зал',
            'woonkamer',
            'soggiorno',
            'salotto',
            'salon',
            'sala de estar',
            'sala',
            'salle de sejour',
            'sejour',
            'pokoj dzienny',
        ],
    },
    {
        kind: 'stairs',
        icon: 'footprints',
        hue: 'slate',
        words: [
            'treppenhaus',
            'treppe',
            'stairs',
            'staircase',
            'stairway',
            'лестниц',
            'trappenhuis',
            'trap',
            'scale',
            'escalera',
            'escalier',
            'schody',
        ],
    },
    {
        kind: 'hall',
        icon: 'door-open',
        hue: 'slate',
        words: [
            'flur',
            'diele',
            'eingang',
            'eingangsbereich',
            'windfang',
            'gang',
            'hall',
            'hallway',
            'corridor',
            'entrance',
            'entry',
            'коридор',
            'прихож',
            'холл',
            'gang',
            'hal',
            'ingresso',
            'corridoio',
            'pasillo',
            'entrada',
            'entree',
            'couloir',
            'korytarz',
            'przedpokoj',
        ],
    },
    {
        kind: 'heating',
        icon: 'heater',
        hue: 'orange',
        words: [
            'heizraum',
            'heizungsraum',
            'heizung',
            'boiler',
            'котельн',
            'отоплен',
            'stookruimte',
            'caldaia',
            'calefaccion',
            'chaufferie',
            'kotlownia',
        ],
    },
    {
        kind: 'energy',
        icon: 'zap',
        hue: 'violet',
        words: [
            'energie',
            'strom',
            'zaehler',
            'photovoltaik',
            'solar',
            'energy',
            'power',
            'электр',
            'энерг',
            'energia',
            'energie',
        ],
    },
    {
        kind: 'technik',
        icon: 'server',
        hue: 'violet',
        words: [
            'technik',
            'technikraum',
            'hausanschluss',
            'serverraum',
            'server',
            'netzwerk',
            'technical',
            'network',
            'rack',
            'техни',
            'сервер',
            'techniek',
            'tecnico',
            'tecnica',
            'technique',
            'serwerownia',
        ],
    },
    {
        kind: 'security',
        icon: 'shield',
        hue: 'violet',
        words: [
            'sicherheit',
            'alarm',
            'alarmanlage',
            'security',
            'безопасн',
            'охран',
            'beveiliging',
            'sicurezza',
            'seguridad',
            'securite',
            'bezpieczenstwo',
        ],
    },
    {
        kind: 'cellar',
        icon: 'warehouse',
        hue: 'slate',
        words: [
            'keller',
            'untergeschoss',
            'souterrain',
            'cellar',
            'basement',
            'подвал',
            'погреб',
            'kelder',
            'cantina',
            'seminterrato',
            'sotano',
            'cave',
            'piwnica',
        ],
    },
    {
        kind: 'storeroom',
        icon: 'package',
        hue: 'slate',
        words: [
            'abstellraum',
            'abstellkammer',
            'lager',
            'lagerraum',
            'storeroom',
            'storage',
            'store room',
            'кладов',
            'berging',
            'ripostiglio',
            'trastero',
            'debarras',
            'schowek',
            'komorka',
        ],
    },
    {
        kind: 'attic',
        icon: 'archive',
        hue: 'slate',
        words: [
            'dachboden',
            'speicher',
            'spitzboden',
            'attic',
            'loft',
            'чердак',
            'мансард',
            'zolder',
            'soffitta',
            'desvan',
            'buhardilla',
            'grenier',
            'strych',
        ],
    },
    {
        kind: 'garage',
        icon: 'car',
        hue: 'slate',
        words: ['garage', 'carport', 'tiefgarage', 'stellplatz', 'гараж', 'garaje', 'garaz'],
    },
    {
        kind: 'pets',
        icon: 'paw-print',
        hue: 'amber',
        words: ['haustier', 'hund', 'katze', 'pets', 'pet', 'dog', 'cat', 'питом', 'huisdier', 'animali', 'mascotas'],
    },
    {
        kind: 'terrace',
        icon: 'sun',
        hue: 'amber',
        words: [
            'terrasse',
            'terrace',
            'patio',
            'deck',
            'veranda',
            'wintergarten',
            'террас',
            'веранд',
            'terras',
            'terrazza',
            'terraza',
            'taras',
        ],
    },
    {
        kind: 'balcony',
        icon: 'flower-2',
        hue: 'green',
        words: ['balkon', 'loggia', 'balcony', 'балкон', 'лоджи', 'balcone', 'balcon'],
    },
    {
        kind: 'garden',
        icon: 'trees',
        hue: 'green',
        words: [
            'garten',
            'vorgarten',
            'rasen',
            'garden',
            'yard',
            'lawn',
            'сад',
            'двор',
            'tuin',
            'giardino',
            'jardin',
            'ogrod',
        ],
    },
    {
        kind: 'outdoor',
        icon: 'land-plot',
        hue: 'green',
        words: [
            'aussen',
            'aussenbereich',
            'draussen',
            'hof',
            'grundstueck',
            'outdoor',
            'outside',
            'exterior',
            'улица',
            'снаружи',
            'buiten',
            'esterno',
            'exterieur',
            'zewnatrz',
        ],
    },
    {
        kind: 'floor',
        icon: 'layers',
        hue: 'slate',
        words: [
            'etage',
            'geschoss',
            'stockwerk',
            'erdgeschoss',
            'obergeschoss',
            'dachgeschoss',
            'eg',
            'og',
            'ug',
            'dg',
            'floor',
            'level',
            'storey',
            'этаж',
            'verdieping',
            'planta',
            'pietro',
        ],
    },
    {
        kind: 'house',
        icon: 'house',
        hue: 'slate',
        words: [
            'haus',
            'wohnung',
            'zuhause',
            'home',
            'house',
            'apartment',
            'flat',
            'дом',
            'квартир',
            'huis',
            'casa',
            'maison',
            'dom',
            'mieszkanie',
        ],
    },
];

/** Lower case, umlauts spelled out, accents dropped, separators turned into single spaces */
function normalize(text: string): string {
    return ` ${text
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ł/g, 'l')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()} `;
}

function matches(text: string, word: string): boolean {
    // Short words ("wc", "eg", "tv") only as words of their own, so "og" does not hide in "blog"
    return word.length <= 3 ? text.includes(` ${word} `) : text.includes(word);
}

export interface RoomLook {
    kind: RoomKind;
    icon: string;
    hue: Hue;
}

/**
 * The kind of room, from its name and from the last part of its ID (enum.rooms.living_room):
 * the name decides first, as the user wrote it.
 */
export function getRoomLook(name: string | undefined, id?: string | number): RoomLook | null {
    const texts = [name ? normalize(name) : '', id !== undefined ? normalize(String(id).split('.').pop() || '') : ''];
    for (const text of texts) {
        if (!text.trim()) {
            continue;
        }
        for (const entry of KINDS) {
            if (entry.words.some(word => matches(text, word))) {
                return { kind: entry.kind, icon: entry.icon, hue: entry.hue };
            }
        }
    }
    return null;
}

/** Colour of a room kind on the dark or the light surface */
export function getRoomColor(look: RoomLook, mode: 'dark' | 'light'): string {
    return HUE_INK[look.hue][mode];
}

/**
 * Whether an icon is one that the user picked on purpose and should stay. An empty icon and an
 * inline SVG are not: the room icons that the admin offers are inline SVGs in a detailed, dated
 * drawing style, and they give way to the modern symbol. Pictures, files and emojis stay.
 */
export function isOwnRoomIcon(icon: string | null | undefined): boolean {
    if (!icon) {
        return false;
    }
    return !icon.startsWith('data:image/svg+xml');
}

export function RoomIcon(props: {
    icon: string;
    size?: number;
    color?: string;
    strokeWidth?: number;
    style?: React.CSSProperties;
}): React.JSX.Element | null {
    const node = ICONS[props.icon] || ICONS.house;
    const size = props.size || 24;
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke={props.color || 'currentColor'}
            strokeWidth={props.strokeWidth || 1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ display: 'block', flexShrink: 0, ...props.style }}
        >
            {node.map(([tag, attrs], i) => React.createElement(tag, { key: i, ...attrs }))}
        </svg>
    );
}
