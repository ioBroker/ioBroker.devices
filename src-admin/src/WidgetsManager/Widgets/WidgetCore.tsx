import React from 'react';
import { I18n } from '@iobroker/gui-components';
import moment from 'moment/min/moment-with-locales';
import { WidgetGeneric as WidgetGenericBase, type WidgetSettingsBase } from '../../../../packages/dm-widgets/src/index';
import type StateContext from '../StateContext';
import { normalizeColor } from '../Utils';
import { AclContext } from '../AclContext';
import type { AclLevel } from '../acl';
import { writeWithFeedback } from '../writeFeedback';
import { getIoBrokerTypeAccent, isIoBrokerPreset } from '../iobrokerTheme';
import { resolveTranslated, toNumberOrNull } from './format';
import type { ChartLineType, SmoothingWindow, SmoothingMethod } from './ChartDialog';
import type {
    ChartSeries,
    ExtraInfoEntry,
    HistoryId,
    WidgetGenericProps,
    WidgetGenericSettings,
    WidgetGenericState,
} from './widgetTypes';
import {
    DEFAULT_INDICATORS,
    EXTRA_INFO_LABELS,
    EXTRA_INFO_NAMES,
    INDICATOR_NAMES,
    updateIndicator,
    type IndicatorName,
} from './indicatorValues';
import { getMinMax, getPoints, getTrend, WidgetHistory } from './widgetHistory';

/**
 * What every tile knows and does, whatever it looks like: name, icon and color, indicators, history,
 * permission and writing. How it is drawn is in {@link WidgetGeneric}, the class that widgets extend.
 */
export class WidgetCore<
    TState extends WidgetGenericState = WidgetGenericState,
    TSettings extends WidgetGenericSettings = WidgetGenericSettings,
> extends WidgetGenericBase<TState, TSettings> {
    static contextType = AclContext;
    declare context: React.ContextType<typeof AclContext>;
    declare readonly props: Readonly<WidgetGenericProps<TSettings>>;
    /** Indicator state IDs mapped by name */
    protected readonly indicatorIds: Partial<Record<IndicatorName, string>> = {};
    /** Extra info state IDs (ELECTRIC_POWER, CURRENT, etc.) */
    private readonly extraInfoIds: { id: string; stateName: string }[] = [];
    /** common.states mapping for the ERROR indicator (numeric error codes → text) */
    private errorStatesMap: Record<string, string> | null = null;
    /** `level.timer.off` — seconds after which the device switches itself off. 0 disables it. */
    protected readonly onTimeId: string | null;
    protected readonly history = new WidgetHistory(() => this.props.stateContext);
    private chartTimer: ReturnType<typeof setInterval> | null = null;
    private trendTimer: ReturnType<typeof setInterval> | null = null;
    private minMaxTimer: ReturnType<typeof setInterval> | null = null;
    /** `common.unit` of the primary history state — resolved lazily for the min/max display */
    protected minMaxUnit: string | null = null;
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
                    this.indicatorIds[s.name as IndicatorName] = s.id;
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
        let indicators = this.state.indicators;
        for (const name of INDICATOR_NAMES) {
            if (this.indicatorIds[name] === id) {
                indicators = updateIndicator(indicators, name, state.val, this.errorStatesMap);
            }
        }

        if (indicators !== this.state.indicators) {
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

    private async loadExtraInfoMetadata(): Promise<void> {
        // Ensure history instance is resolved before checking history availability
        await this.history.ensureInstance();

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
            if (this.history.instance) {
                historyId = await this.history.resolveId(id);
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
        void this.setValue(this.onTimeId, seconds);
    }

    private onExtraInfoChange = (id: string, state: ioBroker.State): void => {
        this.setState(prev => ({
            extraInfo: prev.extraInfo.map(e =>
                e.id === id ? { ...e, value: state.val as number | string | null } : e,
            ),
        }));
    };

    /** Whether the "i" dialog would have anything to show. */
    protected hasInfoDialogContent(): boolean {
        return Object.keys(this.indicatorIds).length > 0 || !!this.onTimeId;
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

    // --- Permissions ---

    /** View permission the current user has on this widget. */
    protected get aclLevel(): AclLevel {
        return this.props.aclLevel || this.context.widgetLevel(this.props.settings?.acl, this.props.widget.parent);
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
     * The tile pulses while the answer is missing, and an error is shown to the user, so callers
     * need no error handling of their own.
     *
     * @param id State to write
     * @param value New value
     * @returns False if the value was not written
     */
    protected async setValue(id: string, value: ioBroker.StateValue): Promise<boolean> {
        const { widget, stateContext } = this.props;
        if (this.isReadOnly) {
            console.warn(`Ignored write to ${id}: widget ${String(widget.id)} is read-only`);
            return false;
        }
        return writeWithFeedback(stateContext, { id: widget.id, name: this.state.name || '' }, id, value);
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

    /** True while the widget GUI shows one of the ioBroker themes */
    protected get iobLook(): boolean {
        const ctx = this.props.stateContext as unknown as StateContext | undefined;
        return !!ctx && isIoBrokerPreset(ctx.wmPreset);
    }

    // --- Chart ---

    /** Override in subclasses to provide state IDs for chart display */
    // eslint-disable-next-line class-methods-use-this
    protected getHistoryIds(): HistoryId[] {
        return [];
    }

    /** Override in subclasses to provide the unit for chart tooltip */
    // eslint-disable-next-line class-methods-use-this
    protected getChartUnit(): string | undefined {
        return undefined;
    }

    protected loadChartType(): void {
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

    private async loadChartData(historyIds?: HistoryId[]): Promise<void> {
        historyIds ||= this.getHistoryIds();
        const chartHours = this.props.settings?.chartHours ?? 12;
        if (!historyIds.length || chartHours <= 0 || !(await this.history.ensureInstance())) {
            return;
        }

        const end = Date.now();
        const start = end - chartHours * 3_600_000;
        const aggregate = chartHours > 6 ? 'minmax' : 'none';

        const series: ChartSeries[] = [];
        for (const { id, color, name } of historyIds) {
            try {
                // Resolve alias: if state has no history, check alias target
                const historyId = await this.history.resolveId(id);
                if (historyId) {
                    const result = await this.history.read(historyId, { start, end, aggregate });
                    series.push({ data: getPoints(result), color, name });
                }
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
        const historyId = (await this.history.ensureInstance()) && (await this.history.resolveId(stateId));
        if (!historyId) {
            return;
        }

        const end = Date.now();
        const start = end - (this.props.settings?.trendMinutes || 30) * 60_000;
        try {
            const trend = getTrend(getPoints(await this.history.read(historyId, { start, end, aggregate: 'none' })));
            if (trend && trend !== this.state.trend) {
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
        const historyId = (await this.history.ensureInstance()) && (await this.history.resolveId(stateId));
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
            const result = await this.history.read(historyId, {
                start: this.getMinMaxStart(),
                end: Date.now(),
                aggregate: 'minmax',
                count: 500,
            });
            const minMax = getMinMax(getPoints(result));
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
}
