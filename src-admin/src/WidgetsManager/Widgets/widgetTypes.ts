import type React from 'react';
import type {
    MinMaxPeriod,
    WidgetGenericProps as WidgetGenericPropsBase,
    WidgetSettingsBase,
} from '../../../../packages/dm-widgets/src/index';
import type StateContext from '../StateContext';
import type { AclLevel } from '../acl';
import type { ChartLineType, SmoothingWindow, SmoothingMethod } from './ChartDialog';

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
    /** Permission of the user where the tile is shown. Without it only the rules of the widget and its parent count */
    aclLevel?: AclLevel;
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

/** Pointer handlers a widget hands the tile of the ioBroker frame, see `getIobTileGesture` */
export interface IobTileGesture {
    ref: (el: HTMLElement | null) => void;
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    /** The tile has no click any more, so a widget that is worked with the keyboard handles the keys itself */
    onKeyDown?: (e: React.KeyboardEvent) => void;
    /** CSS cursor while hovering the tile, e.g. `ns-resize` */
    cursor: string;
    /** CSS touch-action, so the browser still scrolls the page along the other axis */
    touchAction: string;
}

/** States that a widget can show as a chart, each with its color */
export type HistoryId = { id: string; color: string; name?: string };
