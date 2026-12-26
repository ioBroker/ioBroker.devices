import React from 'react';
import { Box, Typography } from '@mui/material';
import { I18n } from '@iobroker/gui-components';
import { Types } from '@iobroker/type-detector';

import type { ConfigItemPanel, ConfigItemTable } from '@iobroker/json-config';

import WidgetGeneric, {
    formatFloat,
    resolveTranslated,
    type WidgetGenericProps,
    type WidgetGenericState,
} from './Generic';
import { FULL_WIDTH_SIZE_OPTIONS, SIZE_OPTIONS_WITH_2X2, hideBaseFields } from '../configUtils';
import type {
    CategoryInfo,
    CustomWidgetBase,
    DevicesDetectorState,
    WidgetInfo,
    WidgetSettingsBase,
} from '../../../../packages/dm-widgets/src/index';
import {
    FULL_CUBE_ROOM,
    TesseractScene,
    getPaletteSwatch,
    getTesseractPalette,
    parseColor,
    type Rgb,
    type TesseractNodeView,
    type TesseractPalette,
    type TesseractPaletteId,
    type TesseractSceneOptions,
    type TesseractShape,
    type TesseractTone,
} from './tesseractScene';

export interface WidgetTesseractPerson {
    name?: string;
    /** Presence: true means at home */
    stateId?: string;
}

export interface WidgetTesseractSettings extends CustomWidgetBase {
    /** What sits in the middle: the cube in four dimensions (default), the pearl, the swarm or the crystal */
    shape?: TesseractShape;
    /** Facets of the crystal */
    facets?: 80 | 320 | 1280;
    /** One of the presets, or 'custom' with `edgeColor` and `accentColor` */
    palette?: TesseractPaletteId;
    edgeColor?: string;
    accentColor?: string;
    /** Write the last event next to the core */
    showEvents?: boolean;
    /** Let every update of a sensor twitch the core a little, e.g. a new temperature */
    smallUpdates?: boolean;
    /** Power draw of the house in W or kW: brightens the middle and fills the arc around the cube */
    powerStateId?: string;
    /** People at home circle close to the cube, the others drift on the outer ring */
    persons?: WidgetTesseractPerson[];
}

interface WidgetTesseractProps extends WidgetGenericProps<WidgetTesseractSettings> {
    /** Category the widget is shown in: its rooms become the corners, in a room its devices */
    categoryId?: string;
    categories?: CategoryInfo[];
    widgets?: WidgetInfo[];
    widgetSettings?: Record<string, WidgetSettingsBase>;
    /** Opens a room when its corner is clicked */
    onNavigate?: (category: CategoryInfo) => void;
}

interface WidgetTesseractState extends WidgetGenericState {
    status: string;
    telemetry: string;
    alarm: boolean;
    lastEvent: { title: string; text: string; alarm: boolean } | null;
    empty: boolean;
}

/** What a device does, as far as the cube is concerned */
type DeviceKind = 'light' | 'opening' | 'motion' | 'alarm' | 'media' | 'climate' | 'blind' | 'sensor';

const KIND_OF_TYPE: Partial<Record<Types, DeviceKind>> = {
    [Types.light]: 'light',
    [Types.dimmer]: 'light',
    [Types.ct]: 'light',
    [Types.rgb]: 'light',
    [Types.rgbSingle]: 'light',
    [Types.rgbwSingle]: 'light',
    [Types.hue]: 'light',
    [Types.cie]: 'light',
    [Types.socket]: 'light',
    [Types.window]: 'opening',
    [Types.windowTilt]: 'opening',
    [Types.door]: 'opening',
    [Types.lock]: 'opening',
    [Types.gate]: 'opening',
    [Types.motion]: 'motion',
    [Types.presence]: 'motion',
    [Types.fireAlarm]: 'alarm',
    [Types.floodAlarm]: 'alarm',
    [Types.coAlarm]: 'alarm',
    [Types.media]: 'media',
    [Types.tv]: 'media',
    [Types.thermostat]: 'climate',
    [Types.airCondition]: 'climate',
    [Types.fan]: 'climate',
    [Types.airPurifier]: 'climate',
    [Types.blind]: 'blind',
    [Types.temperature]: 'sensor',
    [Types.humidity]: 'sensor',
    [Types.illuminance]: 'sensor',
    [Types.pressure]: 'sensor',
    [Types.airQuality]: 'sensor',
    [Types.percentage]: 'sensor',
    [Types.fillLevel]: 'sensor',
    [Types.flow]: 'sensor',
    [Types.electricity]: 'sensor',
    [Types.info]: 'sensor',
};

/** The state that tells whether a device is on or open, or what it is set to: the first one present */
const MAIN_STATES: Record<DeviceKind, string[]> = {
    light: ['ON_ACTUAL', 'ON', 'SET', 'ACTUAL', 'ON_SET', 'DIMMER', 'BRIGHTNESS'],
    opening: ['ACTUAL', 'SET'],
    motion: ['ACTUAL'],
    alarm: ['ACTUAL'],
    media: ['STATE', 'PLAY'],
    climate: ['SET'],
    blind: ['ACTUAL', 'SET'],
    sensor: [],
};

/** States whose updates only twitch the cube */
const UPDATE_STATES: Partial<Record<DeviceKind, string[]>> = {
    climate: ['ACTUAL', 'HUMIDITY'],
    sensor: ['ACTUAL', 'SECOND'],
};

/** Colour of the signal a device sends */
const TONE_OF_KIND: Record<DeviceKind, TesseractTone> = {
    light: 'light',
    opening: 'opening',
    motion: 'motion',
    alarm: 'alarm',
    media: 'media',
    climate: 'climate',
    blind: 'blind',
    sensor: 'update',
};

/** Same as the room badges of the category: a state with the power draw in W */
const POWER_ROLE_PATTERN = /(?:^|\.)value\.power(?:\.|$)|(?:^|\.)power(?:\.|$)|watt/i;
const NON_WATT_POWER_PATTERN = /factor|reactive|apparent|consum|energy|kwh/i;

/** A small update of the same state twitches the cube at most this often */
const SMALL_UPDATE_GAP = 1500;
/** A blind reports every step on its way: only the first one is an event, the rest twitch */
const BLIND_EVENT_GAP = 5000;
/** Events in this time decide whether the house is calm or busy */
const BUSY_WINDOW = 5 * 60_000;

interface TesseractDevice {
    name: string;
    kind: DeviceKind;
    node: number;
    /** State that tells whether it is on or open, or what it is set to */
    main?: string;
    mainUnit?: string;
    /** States whose updates only twitch the cube */
    updates: string[];
}

interface TesseractNode {
    id: string;
    name: string;
    /** Set when the corner is a room: a click opens it */
    category?: CategoryInfo;
    devices: TesseractDevice[];
}

type Watch =
    | { type: 'main' | 'update'; device: TesseractDevice }
    | { type: 'person'; index: number }
    | { type: 'power' };

interface NodeCounts {
    lights: number;
    open: number;
    motion: number;
    media: number;
    alarm: boolean;
}

const NO_COUNTS: NodeCounts = { lights: 0, open: 0, motion: 0, media: 0, alarm: false };

/** Sizes the widget offers: a strip of 2×½ is too flat for a cube */
const TESSERACT_SIZES = [...SIZE_OPTIONS_WITH_2X2.filter(o => o.value !== '2x0.5'), ...FULL_WIDTH_SIZE_OPTIONS];

const PRESETS: Exclude<TesseractPaletteId, 'custom'>[] = ['ice', 'sapphire', 'aurora', 'copper'];

/** Three dots in the colours of a preset, shown next to its name */
function swatchIcon(colors: string[]): string {
    const dots = colors.map((c, i) => `<circle cx="${7 + i * 11}" cy="9" r="5" fill="${c}"/>`).join('');
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="36" height="18" viewBox="0 0 36 18">${dots}</svg>`)}`;
}

function isOn(val: unknown): boolean {
    if (typeof val === 'boolean') {
        return val;
    }
    if (typeof val === 'number') {
        return val > 0;
    }
    if (typeof val === 'string') {
        const s = val.trim().toLowerCase();
        return !['', '0', 'false', 'off', 'closed', 'close', 'stop', 'stopped', 'pause', 'paused', 'idle'].includes(s);
    }
    return false;
}

function isPlaying(val: unknown): boolean {
    if (typeof val === 'string') {
        return ['play', 'playing', '1', 'true'].includes(val.trim().toLowerCase());
    }
    return val === true || val === 1;
}

function sameValue(a: unknown, b: unknown): boolean {
    return a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));
}

function widgetName(
    w: WidgetInfo,
    widgetSettings: Record<string, WidgetSettingsBase> | undefined,
    language: ioBroker.Languages,
): string {
    const own = widgetSettings?.[String(w.id)]?.name;
    if (own) {
        return own;
    }
    if (typeof w.name === 'string' || (w.name && typeof w.name === 'object' && !('objectId' in w.name))) {
        const name = resolveTranslated(w.name, language);
        if (name) {
            return name;
        }
    }
    return String(w.control?.storeId || w.id)
        .split('.')
        .pop()!;
}

function categoryName(c: CategoryInfo, language: ioBroker.Languages): string {
    if (typeof c.name === 'string' || (c.name && typeof c.name === 'object' && !('objectId' in c.name))) {
        const name = resolveTranslated(c.name, language);
        if (name) {
            return name;
        }
    }
    return String(c.id).split('.').pop() || String(c.id);
}

function makeDevice(w: WidgetInfo, name: string, node: number): TesseractDevice | null {
    const kind = w.control?.type ? KIND_OF_TYPE[w.control.type] : undefined;
    if (!kind) {
        return null;
    }
    const states: DevicesDetectorState[] = w.control.states || [];
    let main: DevicesDetectorState | undefined;
    for (const n of MAIN_STATES[kind]) {
        main = states.find(s => s.name === n && s.id);
        if (main) {
            break;
        }
    }
    const updates = new Set<string>();
    for (const n of UPDATE_STATES[kind] || []) {
        const st = states.find(s => s.name === n && s.id);
        if (st && st.id !== main?.id) {
            updates.add(st.id);
        }
    }
    // A plug or a light that also measures its power: every new reading is a small update
    for (const st of states) {
        const role = typeof st.stateRole === 'string' ? st.stateRole : '';
        if (
            st.id &&
            st.id !== main?.id &&
            role &&
            POWER_ROLE_PATTERN.test(role) &&
            !NON_WATT_POWER_PATTERN.test(role)
        ) {
            updates.add(st.id);
        }
    }
    if (!main && !updates.size) {
        return null;
    }
    return { name, kind, node, main: main?.id, mainUnit: main?.unit, updates: [...updates] };
}

/**
 * The corners of the cube: the rooms (subcategories) of the category the widget is in, with the devices
 * in each of them, at most 16. With fewer than two rooms the devices of the category itself become the
 * corners; with fewer than two of those, the rooms of the top category.
 */
export function buildTesseractNodes(
    categoryId: string | undefined,
    categories: CategoryInfo[] | undefined,
    widgets: WidgetInfo[] | undefined,
    widgetSettings: Record<string, WidgetSettingsBase> | undefined,
    language: ioBroker.Languages,
): TesseractNode[] {
    if (!categories?.length || !widgets?.length) {
        return [];
    }
    const children = new Map<string, CategoryInfo[]>();
    for (const c of categories) {
        if (c.parent) {
            const list = children.get(c.parent) || [];
            list.push(c);
            children.set(c.parent, list);
        }
    }
    const subtree = (id: string): Set<string> => {
        const ids = new Set<string>([id]);
        const queue = [id];
        while (queue.length) {
            for (const c of children.get(queue.shift()!) || []) {
                const cid = String(c.id);
                if (!ids.has(cid)) {
                    ids.add(cid);
                    queue.push(cid);
                }
            }
        }
        return ids;
    };
    const widgetsIn = (id: string): WidgetInfo[] => {
        const ids = subtree(id);
        return widgets.filter(
            w => (w.parent && ids.has(w.parent)) || widgetSettings?.[String(w.id)]?.extraParents?.some(p => ids.has(p)),
        );
    };

    const build = (id: string): TesseractNode[] => {
        const rooms: TesseractNode[] = [];
        for (const c of children.get(id) || []) {
            const node = rooms.length;
            const devices = widgetsIn(String(c.id))
                .map(w => makeDevice(w, widgetName(w, widgetSettings, language), node))
                .filter((d): d is TesseractDevice => !!d);
            if (devices.length) {
                rooms.push({ id: String(c.id), name: categoryName(c, language), category: c, devices });
            }
            if (rooms.length === 16) {
                break;
            }
        }
        if (rooms.length >= 2) {
            return rooms;
        }
        const devices: TesseractNode[] = [];
        for (const w of widgetsIn(id)) {
            const name = widgetName(w, widgetSettings, language);
            const device = makeDevice(w, name, devices.length);
            if (device) {
                devices.push({ id: String(w.id), name, devices: [device] });
            }
            if (devices.length === 16) {
                break;
            }
        }
        return devices;
    };

    let nodes = categoryId ? build(categoryId) : [];
    if (nodes.length < 2) {
        const root = categories.find(c => !c.parent);
        if (root && String(root.id) !== categoryId) {
            const top = build(String(root.id));
            if (top.length > nodes.length) {
                nodes = top;
            }
        }
    }
    return nodes;
}

function luminance(c: Rgb): number {
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/**
 * A cube in four dimensions, turning through itself: the rooms sit on its corners, and whatever happens
 * in them runs through it as a signal. The colours are presets or the user's own.
 */
export class WidgetTesseract extends WidgetGeneric<WidgetTesseractState, WidgetTesseractSettings> {
    declare readonly props: Readonly<WidgetTesseractProps>;

    static getConfigSchema(): ConfigItemPanel {
        const persons: ConfigItemTable & { attr: string } = {
            type: 'table',
            attr: 'persons',
            label: 'wm_tess_Persons',
            titleAttribute: 'name',
            useCardFor: ['xs', 'sm'],
            items: [
                { attr: 'name', type: 'text', title: 'wm_Name', filter: false, sort: false },
                { attr: 'stateId', type: 'objectId', title: 'wm_Presence state', filter: false, sort: false },
            ],
        };
        const custom = 'data.palette !== "custom"';
        return {
            type: 'panel',
            label: 'wm_Tesseract',
            items: {
                // The cube has its own colours, below
                ...hideBaseFields('colorActive', 'color'),
                size: {
                    type: 'select',
                    label: 'wm_Size',
                    options: TESSERACT_SIZES,
                    default: '2x2',
                    format: 'radio',
                    horizontal: true,
                    noTranslation: true,
                },
                _info: {
                    type: 'staticText',
                    text: 'wm_tess_info',
                    style: { fontStyle: 'italic' },
                    sm: 12,
                },
                name: { type: 'text', label: 'wm_Name', default: '' },
                shape: {
                    type: 'select',
                    label: 'wm_tess_Shape',
                    options: (['tesseract', 'pearl', 'swarm', 'crystal'] as const).map(id => ({
                        value: id,
                        label: `wm_tess_shape_${id}`,
                    })),
                    default: 'tesseract',
                    newLine: true,
                    sm: 6,
                },
                facets: {
                    type: 'select',
                    label: 'wm_tess_Facets',
                    options: [80, 320, 1280].map(n => ({ value: n, label: String(n) })),
                    noTranslation: true,
                    default: 320,
                    sm: 6,
                    hidden: 'data.shape !== "crystal"',
                },
                palette: {
                    type: 'select',
                    label: 'wm_tess_Colors',
                    options: [
                        ...PRESETS.map(id => ({
                            value: id,
                            label: `wm_tess_palette_${id}`,
                            icon: swatchIcon(getPaletteSwatch(id)),
                        })),
                        { value: 'custom', label: 'wm_tess_palette_custom' },
                    ],
                    default: 'ice',
                    newLine: true,
                    sm: 12,
                },
                edgeColor: { type: 'color', label: 'wm_tess_Edge color', default: '#9cd3ff', sm: 6, hidden: custom },
                accentColor: {
                    type: 'color',
                    label: 'wm_tess_Signal color',
                    default: '#3d8bff',
                    sm: 6,
                    hidden: custom,
                },
                showEvents: { type: 'checkbox', label: 'wm_tess_Show events', default: true, newLine: true, sm: 12 },
                smallUpdates: { type: 'checkbox', label: 'wm_tess_Small updates', default: true, sm: 12 },
                powerStateId: {
                    type: 'objectId',
                    label: 'wm_tess_Power state',
                    help: 'wm_tess_Power state help',
                    sm: 12,
                },
                _persons: {
                    type: 'panel',
                    collapsable: true,
                    label: 'wm_tess_Persons',
                    xs: 12,
                    items: { persons },
                },
            },
        };
    }

    private scene: TesseractScene | null = null;
    private canvas: HTMLCanvasElement | null = null;
    private dark = true;
    private textColor: Rgb = [1, 1, 1];
    private font = 'sans-serif';

    private nodes: TesseractNode[] = [];
    private counts: NodeCounts[] = [];
    private watches = new Map<string, Watch[]>();
    private values = new Map<string, ioBroker.StateValue>();
    private seen = new Set<string>();
    private lastSmall = new Map<string, number>();
    private lastBig = new Map<string, number>();
    private eventTimes: number[] = [];
    private persons: { name: string; home: boolean }[] = [];
    private watts: number | null = null;
    /** Multiplier from the unit of the power state to W */
    private powerFactor = 1;
    private signature = '';
    private statusTimer: ReturnType<typeof setInterval> | null = null;
    private statusPending: ReturnType<typeof setTimeout> | null = null;
    private mounted = false;

    constructor(props: WidgetTesseractProps) {
        super(props);
        this.state = {
            ...this.state,
            status: '',
            telemetry: '',
            alarm: false,
            lastEvent: null,
            empty: false,
        };
    }

    componentDidMount(): void {
        super.componentDidMount();
        this.mounted = true;
        this.subscribe();
        // The house calms down over time, without an event to say so
        this.statusTimer = setInterval(() => this.updateStatus(), 15_000);
    }

    componentDidUpdate(prev: Readonly<WidgetTesseractProps>): void {
        super.componentDidUpdate(prev);
        const p = this.props;
        if (
            prev.categoryId !== p.categoryId ||
            prev.categories !== p.categories ||
            prev.widgets !== p.widgets ||
            prev.widgetSettings !== p.widgetSettings ||
            prev.settings.persons !== p.settings.persons ||
            prev.settings.powerStateId !== p.settings.powerStateId ||
            prev.settings.smallUpdates !== p.settings.smallUpdates
        ) {
            this.subscribe();
        }
        if (this.canvas && this.scene) {
            this.readTheme(this.canvas);
            this.scene.setOptions(this.sceneOptions());
            this.scene.setPalette(this.getPalette());
            if (!!prev.onOpenSettings !== !!p.onOpenSettings) {
                // In the edit mode a click on a corner does not open the room
                this.nodes.forEach((_, i) => this.scene?.updateNode(i, this.nodeView(i)));
            }
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        this.mounted = false;
        this.unsubscribe();
        this.scene?.destroy();
        this.scene = null;
        if (this.statusTimer) {
            clearInterval(this.statusTimer);
            this.statusTimer = null;
        }
        if (this.statusPending) {
            clearTimeout(this.statusPending);
            this.statusPending = null;
        }
    }

    // ─── Data ────────────────────────────────────────────────────────────────────────────────────

    /** (Re)build the corners and subscribe their states; does nothing while they stay the same */
    private subscribe(): void {
        const p = this.props;
        const s = p.settings;
        const nodes = buildTesseractNodes(
            p.categoryId,
            p.categories,
            p.widgets,
            p.widgetSettings,
            p.stateContext.language,
        );
        const persons = (s.persons || []).filter(x => x.stateId);
        const small = s.smallUpdates !== false;
        const signature = JSON.stringify([
            nodes.map(n => [n.id, n.name, n.devices.map(d => [d.name, d.main, small ? d.updates : []])]),
            persons.map(x => [x.name, x.stateId]),
            s.powerStateId || '',
        ]);
        if (signature === this.signature) {
            return;
        }
        this.unsubscribe();
        this.signature = signature;
        this.nodes = nodes;
        this.counts = nodes.map(() => ({ ...NO_COUNTS }));
        this.persons = persons.map(x => ({ name: x.name || String(x.stateId).split('.').pop() || '', home: false }));
        this.watts = null;

        const add = (id: string | undefined, w: Watch): void => {
            if (!id) {
                return;
            }
            const list = this.watches.get(id) || [];
            list.push(w);
            this.watches.set(id, list);
        };
        for (const node of nodes) {
            for (const device of node.devices) {
                add(device.main, { type: 'main', device });
                if (small) {
                    for (const id of device.updates) {
                        add(id, { type: 'update', device });
                    }
                }
            }
        }
        persons.forEach((x, index) => add(x.stateId, { type: 'person', index }));
        if (s.powerStateId) {
            add(s.powerStateId, { type: 'power' });
            const powerId = s.powerStateId;
            void p.stateContext
                .getObject<ioBroker.StateObject>(powerId)
                .then(obj => {
                    const unit = (obj?.common?.unit || '').trim();
                    this.powerFactor = unit === 'kW' ? 1000 : unit === 'mW' ? 0.001 : unit === 'MW' ? 1_000_000 : 1;
                    if (this.watts !== null && this.props.settings.powerStateId === powerId) {
                        this.onPower(this.values.get(powerId) ?? null);
                    }
                })
                .catch(() => {
                    // Without the object the value is taken as W
                });
        }
        for (const id of this.watches.keys()) {
            p.stateContext.getState(id, this.onState);
        }

        if (this.scene) {
            this.scene.setNodes(nodes.map((_, i) => this.nodeView(i)));
            this.scene.setPersons(this.persons);
            this.scene.setPower(null, '');
        }
        this.setState({ empty: nodes.length === 0 });
        this.scheduleStatus();
    }

    private unsubscribe(): void {
        for (const id of this.watches.keys()) {
            this.props.stateContext.removeState(id, this.onState);
        }
        this.watches.clear();
        this.values.clear();
        this.seen.clear();
        this.signature = '';
    }

    private readonly onState = (id: string, state: ioBroker.State): void => {
        // A deleted state comes as null
        const val = (state as ioBroker.State | null)?.val ?? null;
        const first = !this.seen.has(id);
        this.seen.add(id);
        const prev = this.values.get(id);
        this.values.set(id, val);
        const small = this.props.settings.smallUpdates !== false;

        for (const w of this.watches.get(id) || []) {
            if (w.type === 'person') {
                this.onPerson(w.index, val, first);
            } else if (w.type === 'power') {
                this.onPower(val);
                if (!first && small) {
                    this.twitch(id, -1, 'update');
                }
            } else if (w.type === 'main') {
                this.refreshNode(w.device.node);
                if (first) {
                    continue;
                }
                if (!sameValue(prev, val)) {
                    this.onDeviceEvent(w.device, id, val);
                } else if (small) {
                    this.onSmallUpdate(w.device, id);
                }
            } else if (!first && small) {
                this.onSmallUpdate(w.device, id);
            }
        }
    };

    private onSmallUpdate(device: TesseractDevice, id: string): void {
        this.twitch(id, device.node, device.kind === 'climate' ? 'climate' : 'update');
    }

    /** A spark at the corner (-1: only the twitch), at most every SMALL_UPDATE_GAP per state */
    private twitch(id: string, node: number, tone: TesseractTone): void {
        const now = Date.now();
        if (now - (this.lastSmall.get(id) || 0) < SMALL_UPDATE_GAP) {
            return;
        }
        this.lastSmall.set(id, now);
        this.scene?.twitch(node, tone);
    }

    private onDeviceEvent(device: TesseractDevice, id: string, val: ioBroker.StateValue): void {
        const node = this.nodes[device.node];
        if (!node) {
            return;
        }
        let tone = TONE_OF_KIND[device.kind];
        let text: string;
        switch (device.kind) {
            case 'light':
                text = I18n.t(isOn(val) ? 'wm_tess_on' : 'wm_tess_off');
                break;
            case 'opening':
                text = I18n.t(isOn(val) ? 'wm_tess_opened' : 'wm_tess_closed');
                break;
            case 'motion':
                if (!isOn(val)) {
                    // The end of a motion is only a small update
                    this.onSmallUpdate(device, id);
                    return;
                }
                text = I18n.t('wm_tess_motion');
                break;
            case 'alarm':
                if (isOn(val)) {
                    text = I18n.t('wm_tess_ALARM');
                } else {
                    text = I18n.t('wm_tess_all clear');
                    tone = 'opening';
                }
                break;
            case 'media':
                text = I18n.t(isPlaying(val) ? 'wm_tess_playing' : 'wm_tess_stopped');
                break;
            case 'blind': {
                const now = Date.now();
                const last = this.lastBig.get(id) || 0;
                this.lastBig.set(id, now);
                if (now - last < BLIND_EVENT_GAP) {
                    this.onSmallUpdate(device, id);
                    return;
                }
                text = this.formatValue(val, device.mainUnit || '%');
                break;
            }
            default:
                text = this.formatValue(val, device.mainUnit);
        }

        const time = new Date().toLocaleTimeString(this.props.stateContext.language, {
            hour: '2-digit',
            minute: '2-digit',
        });
        // A corner that is a room names the device; a corner that is a device names only its state
        const isRoom = !!node.category;
        const title = `${node.name} · ${time}`;
        const line = isRoom ? `${device.name}: ${text}` : text;
        const alarmOn = device.kind === 'alarm' && isOn(val);

        this.scene?.signal(device.node, tone);
        if (device.kind === 'alarm' && !this.counts[device.node]?.alarm) {
            this.scene?.clearSticky(device.node);
        }
        if (this.props.settings.showEvents !== false) {
            this.scene?.showCallout(device.node, title, line, tone, alarmOn);
        }
        this.eventTimes.push(Date.now());
        this.setState({ lastEvent: { title, text: line, alarm: alarmOn } });
        this.scheduleStatus();
    }

    private onPerson(index: number, val: ioBroker.StateValue, first: boolean): void {
        const person = this.persons[index];
        if (!person) {
            return;
        }
        const home = isOn(val);
        if (person.home === home && !first) {
            return;
        }
        person.home = home;
        this.scene?.setPersons(this.persons);
        if (!first) {
            this.scene?.personEvent(index);
            const text = I18n.t(home ? 'wm_tess_%s is home' : 'wm_tess_%s has left', person.name);
            const time = new Date().toLocaleTimeString(this.props.stateContext.language, {
                hour: '2-digit',
                minute: '2-digit',
            });
            if (this.props.settings.showEvents !== false) {
                this.scene?.showCallout(-1, time, text, 'person');
            }
            this.eventTimes.push(Date.now());
            this.setState({ lastEvent: { title: time, text, alarm: false } });
        }
        this.scheduleStatus();
    }

    private onPower(val: ioBroker.StateValue): void {
        const n = typeof val === 'number' ? val : parseFloat(String(val));
        this.watts = Number.isFinite(n) ? n * this.powerFactor : null;
        this.scene?.setPower(this.watts, this.powerLabel());
        this.scheduleStatus();
    }

    private powerLabel(): string {
        const w = this.watts;
        if (w === null) {
            return '';
        }
        const comma = this.props.stateContext.isFloatComma;
        return Math.abs(w) >= 1000 ? `${formatFloat(w / 1000, 2, comma)} kW` : `${Math.round(w)} W`;
    }

    private formatValue(val: ioBroker.StateValue, unit?: string): string {
        if (typeof val === 'number') {
            const text = formatFloat(val, Number.isInteger(val) ? 0 : 1, this.props.stateContext.isFloatComma);
            return unit ? `${text} ${unit}` : text;
        }
        if (typeof val === 'boolean') {
            return I18n.t(val ? 'wm_tess_on' : 'wm_tess_off');
        }
        return val === null ? '–' : String(val);
    }

    /** Count what is on and open in a room and hand the corner to the scene */
    private refreshNode(index: number): void {
        const node = this.nodes[index];
        if (!node) {
            return;
        }
        const c: NodeCounts = { ...NO_COUNTS };
        for (const d of node.devices) {
            if (!d.main) {
                continue;
            }
            const v = this.values.get(d.main);
            if (d.kind === 'light' && isOn(v)) {
                c.lights++;
            } else if (d.kind === 'opening' && isOn(v)) {
                c.open++;
            } else if (d.kind === 'motion' && isOn(v)) {
                c.motion++;
            } else if (d.kind === 'media' && isPlaying(v)) {
                c.media++;
            } else if (d.kind === 'alarm' && isOn(v)) {
                c.alarm = true;
            }
        }
        this.counts[index] = c;
        this.scene?.updateNode(index, this.nodeView(index));
        this.scheduleStatus();
    }

    private nodeView(index: number): TesseractNodeView {
        const node = this.nodes[index];
        const c = this.counts[index] || NO_COUNTS;
        const parts: string[] = [];
        if (c.alarm) {
            parts.push(I18n.t('wm_tess_ALARM'));
        }
        if (c.lights) {
            parts.push(`${I18n.t('wm_tess_Lights')} ${c.lights}`);
        }
        if (c.open) {
            parts.push(`${I18n.t('wm_tess_Open')} ${c.open}`);
        }
        if (c.media) {
            parts.push(I18n.t('wm_tess_playing'));
        }
        if (c.motion) {
            parts.push(I18n.t('wm_tess_motion'));
        }
        let tone: TesseractTone = 'update';
        if (c.alarm) {
            tone = 'alarm';
        } else if (c.open) {
            tone = 'opening';
        } else if (c.lights) {
            tone = 'light';
        } else if (c.media) {
            tone = 'media';
        } else if (c.motion) {
            tone = 'motion';
        }
        return {
            name: node?.name || '',
            detail: parts.join(' · ') || I18n.t('wm_tess_calm'),
            glow: Math.min(1, c.lights * 0.3 + c.open * 0.45 + c.motion * 0.5 + c.media * 0.35 + (c.alarm ? 1 : 0)),
            tone,
            alarm: c.alarm,
            link: !!node?.category && !!this.props.onNavigate && !this.props.onOpenSettings,
        };
    }

    /** Status and the line of figures, at most every 200 ms: the first values all come at once */
    private scheduleStatus(): void {
        if (!this.statusPending) {
            this.statusPending = setTimeout(() => {
                this.statusPending = null;
                this.updateStatus();
            }, 200);
        }
    }

    private updateStatus(): void {
        if (!this.mounted) {
            return;
        }
        const now = Date.now();
        this.eventTimes = this.eventTimes.filter(t => now - t < BUSY_WINDOW);
        const alarmIndex = this.counts.findIndex(c => c.alarm);
        let status: string;
        if (alarmIndex >= 0) {
            status = I18n.t('wm_tess_Alarm in %s', this.nodes[alarmIndex]?.name || '');
        } else if (this.eventTimes.length < 3) {
            status = I18n.t('wm_tess_calm');
        } else if (this.eventTimes.length < 10) {
            status = I18n.t('wm_tess_busy');
        } else {
            status = I18n.t('wm_tess_buzzing');
        }
        const lights = this.counts.reduce((sum, c) => sum + c.lights, 0);
        const open = this.counts.reduce((sum, c) => sum + c.open, 0);
        const parts = [`${I18n.t('wm_tess_Lights')} ${lights}`, `${I18n.t('wm_tess_Open')} ${open}`];
        if (this.persons.length) {
            parts.push(`${I18n.t('wm_tess_Home')} ${this.persons.filter(x => x.home).length}/${this.persons.length}`);
        }
        const power = this.powerLabel();
        if (power) {
            parts.push(power);
        }
        const telemetry = parts.join(' · ');
        const alarm = alarmIndex >= 0;
        if (status !== this.state.status || telemetry !== this.state.telemetry || alarm !== this.state.alarm) {
            this.setState({
                status,
                telemetry,
                alarm,
                // The alarm text stays up as long as the alarm does, and goes with it
                lastEvent: !alarm && this.state.lastEvent?.alarm ? null : this.state.lastEvent,
            });
        }
    }

    // ─── Canvas ──────────────────────────────────────────────────────────────────────────────────

    private readTheme(el: HTMLElement): void {
        const cs = getComputedStyle(el);
        this.textColor = parseColor(cs.color) || [1, 1, 1];
        // Light text on the tile: a dark tile
        this.dark = luminance(this.textColor) > 0.5;
        this.font = cs.fontFamily || 'sans-serif';
    }

    private getPalette(): TesseractPalette {
        const s = this.props.settings;
        return getTesseractPalette(s.palette, this.dark, s.edgeColor, s.accentColor);
    }

    private sceneOptions(): TesseractSceneOptions {
        const size = this.props.settings.size;
        return {
            layout:
                size === 'fullx0.5'
                    ? 'full0.5'
                    : size === 'fullx1'
                      ? 'full1'
                      : size === 'fullx2'
                        ? 'full2'
                        : size === '2x2'
                          ? '2x2'
                          : size === '2x1'
                            ? '2x1'
                            : '1x1',
            dark: this.dark,
            reducedMotion:
                typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
            text: this.textColor,
            font: this.font,
            callouts: this.props.settings.showEvents !== false,
            shape: this.props.settings.shape || 'tesseract',
            facets:
                Number(this.props.settings.facets) === 80
                    ? 80
                    : Number(this.props.settings.facets) === 1280
                      ? 1280
                      : 320,
        };
    }

    /** Every size renders its own canvas: the scene moves with it */
    private readonly canvasRef = (el: HTMLCanvasElement | null): void => {
        if (el === this.canvas) {
            return;
        }
        this.scene?.destroy();
        this.scene = null;
        this.canvas = el;
        if (el) {
            this.readTheme(el);
            this.scene = new TesseractScene(el, this.sceneOptions(), this.getPalette());
            this.scene.setNodes(this.nodes.map((_, i) => this.nodeView(i)));
            this.scene.setPersons(this.persons);
            this.scene.setPower(this.watts, this.powerLabel());
        }
    };

    private onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
        const r = e.currentTarget.getBoundingClientRect();
        this.scene?.setPointer(e.clientX - r.left, e.clientY - r.top);
    };

    private onPointerLeave = (): void => this.scene?.clearPointer();

    private onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>): void => {
        if (!this.scene || this.props.onOpenSettings) {
            return;
        }
        const r = e.currentTarget.getBoundingClientRect();
        const category = this.nodes[this.scene.hitTest(e.clientX - r.left, e.clientY - r.top)]?.category;
        if (category && this.props.onNavigate) {
            e.stopPropagation();
            this.props.onNavigate(category);
        }
    };

    private renderCanvas(): React.JSX.Element {
        return (
            <canvas
                ref={this.canvasRef}
                role="img"
                aria-label={[this.props.settings.name, this.state.status, this.state.telemetry]
                    .filter(Boolean)
                    .join(', ')}
                onPointerMove={this.onPointerMove}
                onPointerLeave={this.onPointerLeave}
                onClick={this.onCanvasClick}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
            />
        );
    }

    private renderEmpty(): React.JSX.Element | null {
        return this.state.empty ? (
            <Typography
                variant="caption"
                sx={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    p: 2,
                    opacity: 0.7,
                    pointerEvents: 'none',
                }}
            >
                {I18n.t('wm_tess_No rooms')}
            </Typography>
        ) : null;
    }

    private renderLabel(): React.JSX.Element | null {
        const name = this.props.settings.name;
        return name ? (
            <Typography
                variant="caption"
                noWrap
                sx={{
                    position: 'absolute',
                    top: 'clamp(12px, 5cqi, 18px)',
                    left: 'clamp(14px, 6cqi, 20px)',
                    right: 40,
                    fontSize: 'clamp(0.62rem, 2.6cqi, 0.78rem)',
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    opacity: 0.6,
                    pointerEvents: 'none',
                }}
            >
                {name}
            </Typography>
        ) : null;
    }

    private renderStatus(compact: boolean): React.JSX.Element {
        return (
            <Box
                sx={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: compact ? 'clamp(8px, 4cqi, 14px)' : 'clamp(12px, 3.5cqi, 18px)',
                    textAlign: 'center',
                    pointerEvents: 'none',
                    px: 1,
                }}
            >
                <Typography
                    noWrap
                    title={this.state.status}
                    sx={theme => ({
                        fontSize: compact ? 'clamp(0.7rem, 5cqi, 0.85rem)' : 'clamp(0.85rem, 3.4cqi, 1.05rem)',
                        fontWeight: 500,
                        lineHeight: 1.3,
                        color: this.state.alarm ? theme.palette.error.main : undefined,
                    })}
                >
                    {this.state.status}
                </Typography>
                {!compact && this.state.telemetry ? (
                    <Typography
                        noWrap
                        sx={{
                            fontSize: 'clamp(0.6rem, 2.3cqi, 0.72rem)',
                            letterSpacing: '0.12em',
                            textTransform: 'uppercase',
                            opacity: 0.55,
                            lineHeight: 1.6,
                        }}
                    >
                        {this.state.telemetry}
                    </Typography>
                ) : null}
            </Box>
        );
    }

    renderCompact(): React.JSX.Element {
        const indicators = this.renderIndicators(this.renderSettingsButton());
        return (
            <Box sx={theme => WidgetGeneric.getStyleCompact(theme)}>
                <Box
                    sx={theme => ({
                        width: '100%',
                        aspectRatio: '1',
                        position: 'relative',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, false, { interactive: false }),
                        padding: 0,
                    })}
                >
                    {this.renderCanvas()}
                    {this.renderLabel()}
                    {this.renderStatus(true)}
                    {this.renderEmpty()}
                    {indicators}
                </Box>
            </Box>
        );
    }

    renderWideTall(): React.JSX.Element {
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const { status, telemetry, lastEvent, alarm } = this.state;
        return (
            <Box sx={theme => WidgetGeneric.getStyleWideTall(theme)}>
                {/* Sizer: one column wide and square, like a 1×1 tile */}
                <Box sx={{ width: 'calc(50% - 6px)', aspectRatio: '1' }} />
                <Box
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, false, { interactive: false }),
                        padding: 0,
                    })}
                >
                    <Box
                        sx={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            p: 'clamp(14px, 5cqi, 20px)',
                            pr: 0,
                        }}
                    >
                        <Typography
                            noWrap
                            sx={{
                                fontSize: 'clamp(0.62rem, 2.6cqi, 0.78rem)',
                                letterSpacing: '0.14em',
                                textTransform: 'uppercase',
                                opacity: 0.6,
                                minHeight: '1em',
                            }}
                        >
                            {this.props.settings.name || ''}
                        </Typography>
                        <Box sx={{ minWidth: 0 }}>
                            <Typography
                                noWrap
                                title={status}
                                sx={theme => ({
                                    fontSize: 'clamp(1rem, 5cqi, 1.35rem)',
                                    fontWeight: 600,
                                    lineHeight: 1.2,
                                    color: alarm ? theme.palette.error.main : undefined,
                                })}
                            >
                                {status}
                            </Typography>
                            {lastEvent ? (
                                <Box sx={{ mt: 1, minWidth: 0 }}>
                                    <Typography
                                        noWrap
                                        sx={{
                                            fontSize: 'clamp(0.6rem, 2.4cqi, 0.72rem)',
                                            letterSpacing: '0.1em',
                                            textTransform: 'uppercase',
                                            opacity: 0.55,
                                        }}
                                    >
                                        {lastEvent.title}
                                    </Typography>
                                    <Typography
                                        noWrap
                                        sx={theme => ({
                                            fontSize: 'clamp(0.8rem, 3.4cqi, 1rem)',
                                            fontWeight: 500,
                                            color: lastEvent.alarm ? theme.palette.error.main : undefined,
                                        })}
                                    >
                                        {lastEvent.text}
                                    </Typography>
                                </Box>
                            ) : null}
                        </Box>
                        <Typography
                            noWrap
                            sx={{
                                fontSize: 'clamp(0.58rem, 2.3cqi, 0.72rem)',
                                letterSpacing: '0.12em',
                                textTransform: 'uppercase',
                                opacity: 0.55,
                            }}
                        >
                            {telemetry}
                        </Typography>
                    </Box>
                    <Box sx={{ position: 'relative', height: '100%', aspectRatio: '1', flexShrink: 0 }}>
                        {this.renderCanvas()}
                        {this.renderEmpty()}
                    </Box>
                    {indicators}
                </Box>
            </Box>
        );
    }

    renderHuge(): React.JSX.Element {
        const indicators = this.renderIndicators(this.renderSettingsButton());
        return (
            <Box sx={theme => WidgetGeneric.getStyleHuge(theme)}>
                <Box
                    sx={theme => ({
                        width: '100%',
                        aspectRatio: '1',
                        position: 'relative',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, false, { interactive: false }),
                        padding: 0,
                    })}
                >
                    {this.renderCanvas()}
                    {this.renderLabel()}
                    {this.renderStatus(false)}
                    {this.renderEmpty()}
                    {indicators}
                </Box>
            </Box>
        );
    }

    /**
     * The whole row: the text on the left, the cube in the middle, the events on the right (drawn
     * by the scene). The canvas lies under all of it, so the cube and its lines may reach anywhere.
     */
    renderFull(rows: 0.5 | 1 | 2): React.JSX.Element {
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const { status, telemetry, alarm } = this.state;
        const low = rows === 0.5;
        const name = this.props.settings.name;
        const caps = {
            letterSpacing: '0.13em',
            textTransform: 'uppercase',
            opacity: 0.55,
            lineHeight: 1.5,
        } as const;
        return (
            <Box sx={theme => ({ ...WidgetGeneric.getStyleCompact(theme), height: '100%' })}>
                <Box
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, false, { interactive: false }),
                        padding: 0,
                    })}
                >
                    {this.renderCanvas()}
                    <Box
                        sx={{
                            position: 'relative',
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: low ? 'center' : 'space-between',
                            px: low ? 2 : 3,
                            py: low ? 1 : rows === 2 ? 3 : 2,
                            pointerEvents: 'none',
                        }}
                    >
                        {name || !low ? (
                            <Typography
                                noWrap
                                sx={{ ...caps, fontSize: low ? '0.6rem' : '0.7rem', minHeight: '1em' }}
                            >
                                {name || ''}
                            </Typography>
                        ) : null}
                        <Typography
                            noWrap={low}
                            sx={theme => ({
                                fontSize: low ? '1rem' : rows === 2 ? '1.7rem' : '1.3rem',
                                fontWeight: 600,
                                lineHeight: 1.2,
                                color: alarm ? theme.palette.error.main : undefined,
                            })}
                        >
                            {status}
                        </Typography>
                        <Typography
                            noWrap
                            sx={{ ...caps, fontSize: low ? '0.6rem' : '0.68rem' }}
                        >
                            {telemetry}
                        </Typography>
                    </Box>
                    {/* The room of the cube, in the middle; FULL_CUBE_ROOM in the scene is half of it */}
                    <Box sx={{ height: '100%', aspectRatio: String(FULL_CUBE_ROOM * 2), flexShrink: 0 }} />
                    {/* The events: the scene writes them here */}
                    <Box sx={{ flex: 1, minWidth: 0 }} />
                    {this.renderEmpty()}
                    {indicators}
                </Box>
            </Box>
        );
    }

    /** 2×½ is not offered: a tile of that size from an old setting shows the 2×1 one */
    renderWide(): React.JSX.Element {
        return this.renderWideTall();
    }
}
