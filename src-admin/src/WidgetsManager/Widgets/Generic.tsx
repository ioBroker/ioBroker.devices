import React from 'react';
import { Box, ButtonBase, type SxProps, Typography } from '@mui/material';
import { InfoOutlined, Settings } from '@mui/icons-material';
import type { Theme } from '@mui/material/styles';
import { Icon } from '@iobroker/gui-components';
import { getFullWidthRows } from '../configUtils';
import { formatFloat, getNumberWidthEm, resolveTranslated, toNumberOrNull } from './format';
import ChartDialog from './ChartDialog';

import type {
    ChartSeries,
    ExtraInfoEntry,
    IndicatorValues,
    IobTileGesture,
    MinMaxValues,
    TileReading,
    WidgetGenericProps,
    WidgetGenericSettings,
    WidgetGenericState,
} from './widgetTypes';
import {
    getReadOnlyTileStyles,
    getSettingButtonStyle,
    getTileStyleCompact,
    getTileStyleHuge,
    getTileStyleId,
    getTileStyles,
    getTileStyleWide,
    isBlueDarkTheme,
    isCleanLightTheme,
    isIoBrokerTheme,
    isNeumorphicTheme,
    isOrangeDarkTheme,
    isTechBlueTheme,
    TILE_ICON_CLASS,
    TILE_INDICATORS_CLASS,
    TILE_STATUS_CLASS,
    type TileStyleId,
} from './tileStyles';
import { ConfirmDialog, PinPadDialog } from './ConfirmDialogs';
import { EXTRA_INFO_NAMES, INDICATOR_NAMES } from './indicatorValues';
import { getIndicatorIcons, getIndicatorRows, IndicatorCluster } from './TileIndicators';
import { MinMaxLine, TileChart, TrendArrow } from './TileChart';
import { OnTimeRow, WidgetInfoDialog } from './WidgetInfoDialog';
import { WidgetCore } from './WidgetCore';

// Widgets and plugins take all of this from here
export { formatFloat, resolveTranslated, toNumberOrNull };
export { ConfirmDialog, PinPadDialog };
export { EXTRA_INFO_NAMES, INDICATOR_NAMES };
export {
    getReadOnlyTileStyles,
    getTileStyleId,
    getTileStyles,
    isBlueDarkTheme,
    isCleanLightTheme,
    isIoBrokerTheme,
    isNeumorphicTheme,
    isOrangeDarkTheme,
    isTechBlueTheme,
    TILE_ICON_CLASS,
    TILE_INDICATORS_CLASS,
    TILE_STATUS_CLASS,
};
export type {
    ChartSeries,
    ExtraInfoEntry,
    IndicatorValues,
    IobTileGesture,
    MinMaxValues,
    TileReading,
    TileStyleId,
    WidgetGenericProps,
    WidgetGenericSettings,
    WidgetGenericState,
};

/**
 * Font size of the symbol beside a reading. From 160px on it is that of every other tile; on a
 * narrower tile it gives way, because there the number needs the room.
 */
const READING_SYMBOL_SIZE = 'clamp(28px, 45cqi - 32px, max(40px, min(24cqi, 52px)))';

/** Longest number (in em) that stands beside the symbol; a longer one gets the full width below */
const READING_MAX_EM = 4.2;

export class WidgetGeneric<
    TState extends WidgetGenericState = WidgetGenericState,
    TSettings extends WidgetGenericSettings = WidgetGenericSettings,
> extends WidgetCore<TState, TSettings> {
    private renderOnTimeRow(): React.JSX.Element | null {
        return this.onTimeId ? (
            <OnTimeRow
                value={this.state.onTimeDraft ?? this.state.onTime ?? ''}
                disabled={this.isReadOnly}
                onChange={onTimeDraft => this.setState({ onTimeDraft } as Partial<TState> as TState)}
                onCommit={() => this.commitOnTime()}
            />
        ) : null;
    }

    private renderInfoChartDialog(): React.JSX.Element | null {
        const entry = this.state.infoChartEntry;
        if (!entry?.historyId || !this.history.instance) {
            return null;
        }
        return (
            <ChartDialog
                open
                onClose={() => {
                    this.setState({ infoChartEntry: null } as Partial<TState> as TState);
                    this.loadChartType();
                }}
                title={entry.label}
                historyIds={[{ id: entry.historyId, color: this.getAccentColor() || '#2196f3', name: entry.label }]}
                historyInstance={this.history.instance}
                socket={this.props.stateContext.getSocket()}
                unit={entry.unit}
                isFloatComma={this.props.stateContext.isFloatComma}
                widgetId={String(this.props.widget.id)}
                instanceId={this.props.stateContext.instanceId}
            />
        );
    }

    protected renderInfoDialog(): React.JSX.Element | null {
        const { extraInfo, infoDialogOpen, name } = this.state;
        if (!infoDialogOpen || (!extraInfo.length && !this.hasInfoDialogContent())) {
            return this.renderInfoChartDialog();
        }

        return (
            <>
                <WidgetInfoDialog
                    title={this.props.settings?.name || name || '...'}
                    extraInfo={extraInfo}
                    isFloatComma={this.props.stateContext.isFloatComma}
                    onOpenChart={infoChartEntry => this.setState({ infoChartEntry } as Partial<TState> as TState)}
                    onClose={() => this.closeWidgetDialog('info')}
                >
                    {getIndicatorRows(this.state.indicators, this.indicatorIds)}
                    {this.renderOnTimeRow()}
                </WidgetInfoDialog>
                {this.renderInfoChartDialog()}
            </>
        );
    }

    /** CSS class for the widget outer container, e.g. "widget-slider" */
    protected getWidgetClass(): string {
        const type = this.props.widget.control?.type || 'unknown';
        return `widget-${type}`;
    }

    /**
     * Canonical wrapper around `getTileStyles`. Widgets should call this instead of the raw
     * `getTileStyles` function — changes to the call signature (extra theming params, different
     * defaults, etc.) propagate everywhere automatically. Overrides only what the widget needs.
     */
    protected applyTileStyles(
        theme: Theme,
        isActive: boolean,
        opts: { interactive?: boolean; accent?: string; inactiveColor?: string } = {},
    ): Record<string, unknown> {
        const { interactive = true, accent, inactiveColor } = opts;
        const styles = getTileStyles(
            theme,
            isActive,
            accent !== undefined ? accent : this.getAccentColor(),
            interactive,
            inactiveColor !== undefined ? inactiveColor : this.getInactiveColor(),
        );
        return this.isReadOnly ? { ...styles, ...getReadOnlyTileStyles() } : styles;
    }

    /**
     * Returns the custom device icon if one is set, otherwise null.
     *  Subclasses that override renderTileIcon can call this to get the custom icon.
     */
    protected renderBaseIcon(): React.JSX.Element | null {
        const { icon } = this.state;
        const isActive = this.isTileActive();

        if (icon) {
            const accent = this.getAccentColor();
            const inactiveColor = this.getInactiveColor();
            return (
                <Icon
                    src={icon}
                    style={{
                        width: '1em',
                        height: '1em',
                        color: isActive ? accent || '#1976d2' : inactiveColor || 'grey',
                        transition: 'color 0.25s ease',
                    }}
                />
            );
        }
        return null;
    }

    protected renderTileIcon(): React.JSX.Element | null {
        return this.renderBaseIcon();
    }

    /**
     * The symbol of the tile inside its plate (see {@link TILE_ICON_CLASS}). Only the ioBroker
     * presets draw the plate; for the others the wrapper is invisible.
     */
    protected renderTileIconPlate(): React.JSX.Element | null {
        const icon = this.renderTileIcon();
        if (!icon) {
            return null;
        }
        return (
            <Box
                component="span"
                className={TILE_ICON_CLASS}
                sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
                {icon}
            </Box>
        );
    }

    /**
     * Widgets that draw their own tile set this to use the frame of this class in the ioBroker
     * themes instead (see {@link usesIoBrokerFrame}). Widgets without a frame of their own use it
     * anyway; content widgets (camera, weather, clock …) keep their own drawing.
     */
    static iobFrame = false;

    /**
     * Whether this tile is drawn with the shared frame of the ioBroker themes: symbol on a plate,
     * name, status, a big value and a row of controls, the same for every kind of device.
     */
    protected usesIoBrokerFrame(): boolean {
        if (!this.iobLook) {
            return false;
        }
        const Widget = this.constructor as typeof WidgetGeneric;
        return Widget.iobFrame || Widget.prototype.renderCompact === WidgetGeneric.prototype.renderCompact;
    }

    /**
     * The big value of the ioBroker frame (28px): brightness, position, temperature. Shown on the
     * right of the 2×1 tile and above the name of the 1×1 tile. `null` = the tile has none.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileValue(): React.ReactNode {
        return null;
    }

    /**
     * Reading of a sensor for the 1×1 tile of the ioBroker frame. A tile that only measures has no
     * use for the free space beside its symbol, so the number stands there as big as it fits and
     * the status line is left out. `null` = the tile keeps {@link renderTileValue} and its status.
     */
    // eslint-disable-next-line class-methods-use-this
    protected getTileReading(): TileReading | null {
        return null;
    }

    /**
     * Whether the status line says the same as the big value ("65 %" twice), so the ioBroker frame
     * leaves it out where it shows the value. A widget whose status adds something (the weather
     * next to the temperature) returns false.
     */
    // eslint-disable-next-line class-methods-use-this
    protected statusRepeatsValue(): boolean {
        return true;
    }

    /**
     * Row of controls at the bottom of the 2×1 and 2×2 tile of the ioBroker frame: on/off, a bar to
     * dim, up/stop/down, −/+ … Its buttons must stop the click from reaching the tile.
     * `null` = the tile shows `renderTileAction` in its header instead.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileControls(): React.JSX.Element | null {
        return null;
    }

    /**
     * Whether the values of the tile go into its status line. True for 1×1 and 1×½; the wide sizes
     * show them through `renderTileAction` instead.
     */
    protected showsStatusLine(): boolean {
        const size = this.props.settings?.size || '1x1';
        return size === '1x1' || size === '1x0.5';
    }

    // eslint-disable-next-line class-methods-use-this
    protected renderTileStatus(): React.JSX.Element | null {
        return null;
    }

    // eslint-disable-next-line class-methods-use-this
    protected renderTileAction(): React.JSX.Element | null {
        return null;
    }

    // --- Indicators ---

    protected renderIndicators(
        settingsButton?: React.JSX.Element | null,
        extraStates?: React.JSX.Element | null,
    ): React.JSX.Element | null {
        const items = getIndicatorIcons(this.state.indicators, this.isReadOnly);
        if (!items.length && !extraStates && !settingsButton) {
            return null;
        }

        return (
            <IndicatorCluster>
                {items}
                {extraStates}
                {settingsButton}
            </IndicatorCluster>
        );
    }

    /** Renders a standalone trend arrow, bigger than indicators, intended for right-side vertical centering */
    protected renderTrendArrow(): React.JSX.Element | null {
        const { trend } = this.state;
        return trend ? (
            <TrendArrow
                trend={trend}
                minutes={this.props.settings?.trendMinutes || 30}
            />
        ) : null;
    }

    /** Renders the "▼ min ▲ max" line below the tile status. Returns null when disabled or not loaded yet. */
    protected renderMinMax(): React.JSX.Element | null {
        const period = this.props.settings?.minMaxPeriod || 'off';
        const { minMax } = this.state;
        if (period === 'off' || !minMax) {
            return null;
        }
        const { isFloatComma, language } = this.props.stateContext;
        return (
            <MinMaxLine
                minMax={minMax}
                period={period}
                unit={this.getChartUnit() ?? this.minMaxUnit ?? ''}
                isFloatComma={isFloatComma}
                language={language}
            />
        );
    }

    protected renderChartDialog(): React.JSX.Element | null {
        if (!this.state.chartDialogOpen || !this.history.instance) {
            return null;
        }
        const historyIds = this.getHistoryIds();
        if (!historyIds.length) {
            return null;
        }
        return (
            <ChartDialog
                open
                onClose={() => {
                    this.closeWidgetDialog('chart');
                    this.loadChartType();
                }}
                title={this.props.settings?.name || (this.state.name ?? '') || String(this.props.widget.id)}
                historyIds={historyIds}
                historyInstance={this.history.instance}
                socket={this.props.stateContext.getSocket()}
                unit={this.getChartUnit()}
                isFloatComma={this.props.stateContext.isFloatComma}
                widgetId={String(this.props.widget.id)}
                instanceId={this.props.stateContext.instanceId}
            />
        );
    }

    protected renderChart(): React.JSX.Element | null {
        const { chartSeries, chartType, chartSmoothing, chartSmoothingMethod } = this.state;
        const hours = this.props.settings?.chartHours ?? 12;
        if (!chartSeries?.length || hours <= 0) {
            return null;
        }
        return (
            <TileChart
                series={chartSeries}
                hours={hours}
                type={chartType}
                smoothing={chartSmoothing}
                smoothingMethod={chartSmoothingMethod}
            />
        );
    }

    protected renderPinPad(): React.JSX.Element | null {
        return (
            <PinPadDialog
                open={this.state.pinPadOpen}
                pin={this.state.pinPadPin}
                onSuccess={() => {
                    this.setState({ pinPadOpen: false } as Partial<TState> as TState);
                    this.onPinPadSuccess();
                }}
                onClose={() => this.setState({ pinPadOpen: false } as Partial<TState> as TState)}
            />
        );
    }

    protected renderConfirmDialog(): React.JSX.Element | null {
        return (
            <ConfirmDialog
                open={this.state.confirmDialogOpen}
                mode={this.state.confirmDialogMode}
                pin={this.state.confirmDialogPin}
                text={this.state.confirmDialogText}
                onSuccess={() => {
                    this.setState({ confirmDialogOpen: false } as Partial<TState> as TState);
                    this.onConfirmDialogSuccess();
                }}
                onClose={() => {
                    this.setState({ confirmDialogOpen: false } as Partial<TState> as TState);
                    this.onConfirmDialogCancel();
                }}
            />
        );
    }

    // --- Settings button ---

    protected renderSettingsButton(): React.JSX.Element | null {
        const hasSettings = !!this.props.onOpenSettings;
        const hasInfo = this.state.extraInfo.length || this.hasInfoDialogContent();

        if (!hasSettings && !hasInfo) {
            return null;
        }

        return (
            <>
                {hasInfo ? (
                    <Box
                        component="span"
                        role="button"
                        tabIndex={0}
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            this.openWidgetDialog('info');
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                this.openWidgetDialog('info');
                            }
                        }}
                        sx={theme => ({
                            p: '3px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            zIndex: 1,
                            color: theme.palette.info.main,
                            opacity: 0.5,
                            transition: 'opacity 0.2s, background-color 0.2s',
                            '&:hover': {
                                opacity: 1,
                                backgroundColor: theme.palette.action.hover,
                            },
                        })}
                    >
                        <InfoOutlined sx={{ fontSize: 16 }} />
                    </Box>
                ) : null}
                {hasSettings ? (
                    <Box
                        component="span"
                        role="button"
                        tabIndex={0}
                        onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            this.props.onOpenSettings!(this.props.widget.id);
                        }}
                        onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                this.props.onOpenSettings!(this.props.widget.id);
                            }
                        }}
                        sx={WidgetGeneric.getSettingButtonStyle()}
                    >
                        <Settings sx={{ fontSize: 16 }} />
                    </Box>
                ) : null}
                {this.renderInfoDialog()}
            </>
        );
    }

    static getStyleCompact(theme: Theme): React.CSSProperties {
        return getTileStyleCompact(theme);
    }

    static getStyleWide(theme: Theme): React.CSSProperties {
        return getTileStyleWide(theme);
    }

    static getStyleWideTall(theme: Theme): React.CSSProperties {
        return WidgetGeneric.getStyleWide(theme);
    }

    /** 2×2: spans 2 columns AND 2 rows, so the tile occupies a square double-cell area. */
    static getStyleHuge(theme: Theme): React.CSSProperties {
        return getTileStyleHuge(theme);
    }

    static getSettingButtonStyle(): SxProps<Theme> {
        return getSettingButtonStyle();
    }
    // --- Frame rendering ---

    renderCompact(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => {
                        const neu = isNeumorphicTheme(theme);
                        const pad = neu ? 'max(12px, 8cqi)' : 'max(16px, 10cqi)';
                        return {
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            alignItems: 'stretch',
                            width: '100%',
                            aspectRatio: '1',
                            textAlign: 'left',
                            overflow: 'hidden',
                            cursor: clickable ? 'pointer' : 'default',
                            ...this.applyTileStyles(theme, isActive),
                            ...(!clickable && { '&:active': { transform: 'none' } }),
                            padding: pad,
                        };
                    }}
                >
                    {trendArrow ? (
                        <Box
                            sx={{
                                position: 'absolute',
                                right: 'max(8px, 5cqi)',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                zIndex: 1,
                                opacity: 0.85,
                                '& .MuiSvgIcon-root': { fontSize: 'max(24px, 16cqi) !important' },
                            }}
                        >
                            {trendArrow}
                        </Box>
                    ) : null}

                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flex: 1,
                            fontSize: 'max(48px, 32cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                fontSize: 'max(0.875rem, 9cqi)',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.7rem, 7cqi)',
                                      }
                                    : {}),
                            })}
                        >
                            {this.props.settings?.name || name || '...'}
                        </Typography>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>
                    {this.renderChart()}
                </ButtonBase>
                {/* Indicators rendered OUTSIDE the ButtonBase so they remain clickable even when
                    ButtonBase is disabled (which applies `pointer-events: none` to all descendants). */}
                {indicators}
            </Box>
        );
    }

    renderWide(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleWide(theme)}
            >
                <Box
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        width: '100%',
                        height: 80,
                        position: 'relative',
                        cursor: clickable ? 'pointer' : 'default',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                    })}
                >
                    <Box
                        sx={{
                            flexShrink: 0,
                            fontSize: 'max(32px, 10cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Typography
                                ref={this.nameRef}
                                variant="body2"
                                sx={theme => ({
                                    fontWeight: 600,
                                    overflow: 'hidden',
                                    whiteSpace: 'nowrap',
                                    ...(isNeumorphicTheme(theme)
                                        ? {
                                              textTransform: 'uppercase' as const,
                                              letterSpacing: '0.08em',
                                              fontSize: '0.75rem',
                                          }
                                        : {}),
                                })}
                            >
                                {this.props.settings?.name || name || '...'}
                            </Typography>
                            {indicators}
                        </Box>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>

                    {trendArrow ? (
                        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', opacity: 0.85 }}>
                            {trendArrow}
                        </Box>
                    ) : null}
                    {this.renderTileAction()}
                    {this.renderChart()}
                </Box>
            </Box>
        );
    }

    renderWideTall(): React.JSX.Element {
        const { name } = this.state;
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const trendArrow = this.renderTrendArrow();
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleWideTall(theme)}
            >
                {/* Sizer: exactly 1 column wide with aspect-ratio 1 to match 1x1 tile height */}
                <Box sx={{ width: 'calc(50% - 6px)', aspectRatio: '1' }} />
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 2,
                        width: '100%',
                        height: '100%',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: clickable ? 'pointer' : 'default',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                        padding: isNeumorphicTheme(theme) ? 'max(12px, 4cqi)' : 'max(16px, 5cqi)',
                    })}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            fontSize: 'max(48px, 16cqi)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                    </Box>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                            ref={this.nameRef}
                            variant="body2"
                            sx={theme => ({
                                fontWeight: 600,
                                lineHeight: 1.3,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                                fontSize: 'max(0.875rem, 4.5cqi)',
                                ...(isNeumorphicTheme(theme)
                                    ? {
                                          textTransform: 'uppercase' as const,
                                          letterSpacing: '0.08em',
                                          fontSize: 'max(0.7rem, 3.5cqi)',
                                      }
                                    : {}),
                            })}
                        >
                            {this.props.settings?.name || name || '...'}
                        </Typography>
                        <Box className={TILE_STATUS_CLASS}>{this.renderTileStatus()}</Box>
                        {this.renderMinMax()}
                    </Box>

                    {trendArrow ? (
                        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', opacity: 0.85 }}>
                            {trendArrow}
                        </Box>
                    ) : null}
                    {this.renderTileAction()}
                    {this.renderChart()}
                </ButtonBase>
                {/* Indicators rendered OUTSIDE the ButtonBase so they remain clickable even when
                    ButtonBase is disabled (which applies `pointer-events: none` to all descendants). */}
                {indicators}
            </Box>
        );
    }

    /** Big value of the ioBroker frame, in the type scale of the brand: 28px bold, even digits */
    private renderIobValue(align: 'left' | 'right'): React.JSX.Element | null {
        const value = this.renderTileValue();
        if (value === null || value === undefined || value === false) {
            return null;
        }
        return (
            <Typography
                component="div"
                sx={{
                    fontSize: 28,
                    fontWeight: 700,
                    lineHeight: 1.1,
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    textAlign: align,
                    flexShrink: 0,
                    color: this.isTileActive() ? this.getAccentColor() || 'text.primary' : 'text.secondary',
                    transition: 'color 0.2s ease',
                }}
            >
                {value}
            </Typography>
        );
    }

    /**
     * Number of {@link getTileReading} beside the symbol, right-aligned, with its unit below. It is
     * sized to fit and never cut off: "101…" would be read as another value.
     *
     * @param reading Reading of the sensor
     * @param belowBadges Whether to keep clear of the badges in the top right corner of the tile
     */
    private renderIobReading(reading: TileReading, belowBadges: boolean): React.JSX.Element {
        // What the paddings of the tile, the symbol on its plate (1.14 × its font size) and the gap leave
        const room = `(100cqi - 42px - 1.14 * ${READING_SYMBOL_SIZE})`;
        const fontSize = `max(11px, min(max(34px, 20cqi), calc(${room} / ${getNumberWidthEm(reading.value).toFixed(2)})))`;
        return (
            <Box
                sx={{
                    flex: 1,
                    minWidth: 0,
                    // As high as the plate, so a number without a unit stands in line with the symbol
                    minHeight: '1.14em',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    textAlign: 'right',
                    pt: belowBadges ? '10px' : 0,
                }}
            >
                <Typography
                    component="div"
                    sx={{
                        fontSize,
                        fontWeight: 700,
                        lineHeight: 1,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        color: this.isTileActive() ? this.getAccentColor() || 'text.primary' : 'text.secondary',
                        transition: 'color 0.2s ease',
                    }}
                >
                    {reading.value}
                </Typography>
                {reading.unit ? (
                    <Typography
                        component="div"
                        noWrap
                        sx={{ fontSize: 13, fontWeight: 500, lineHeight: 1.2, color: 'text.secondary' }}
                    >
                        {reading.unit}
                    </Typography>
                ) : null}
            </Box>
        );
    }

    /**
     * Name and status in the type scale of the brand: name 15px, status 13px, one line each.
     * Without the status when the tile shows a big value: it would say the same twice ("65 %").
     *
     * @param withStatus Whether to show the status line of the widget
     * @param note Quiet line below the name instead, e.g. the second reading of a sensor
     */
    private renderIobText(withStatus: boolean, note?: React.ReactNode): React.JSX.Element {
        return (
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                    component="div"
                    sx={{
                        fontSize: 15,
                        fontWeight: 600,
                        lineHeight: 1.3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    }}
                >
                    {this.props.settings?.name || this.state.name || '...'}
                </Typography>
                {withStatus ? (
                    <Box
                        className={TILE_STATUS_CLASS}
                        sx={{
                            '& .MuiTypography-root': {
                                display: 'block',
                                fontSize: 13,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                            },
                        }}
                    >
                        {this.renderTileStatus()}
                    </Box>
                ) : null}
                {note ? (
                    <Box sx={{ '& .MuiTypography-root': { fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden' } }}>
                        {note}
                    </Box>
                ) : null}
                {this.renderMinMax()}
            </Box>
        );
    }

    /**
     * Pointer handlers for the whole tile in the ioBroker frame (1×1 and 1×½), for widgets that are
     * worked by dragging over the tile, like a blind: drag to set the position, tap to run it. The
     * handlers then take the place of the click: a tap must be told apart from a drag by them.
     * Null (the default) keeps the plain click of {@link onTileClick}.
     */
    // eslint-disable-next-line class-methods-use-this
    protected getIobTileGesture(): IobTileGesture | null {
        return null;
    }

    /**
     * Fill behind the content of the 1×1 and 1×½ tiles in the ioBroker frame, for widgets whose
     * value is a share of the tile, like the position of a blind. It is drawn first, absolutely
     * positioned in the tile, under the symbol and the texts. Null (the default) draws none.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderTileFill(): React.ReactNode {
        return null;
    }

    /**
     * 1×1 in the ioBroker frame: the symbol on its plate top left, the badges top right; at the
     * bottom the big value (if any), the name and the status. A sensor shows its reading beside the
     * symbol instead (see {@link getTileReading}).
     */
    renderIobCompact(): React.JSX.Element {
        const isActive = this.isTileActive();
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const chartAction = this.hasChartAction();
        const gesture = this.getIobTileGesture();
        const clickable = !gesture && (this.tileClickable() || chartAction);
        const sensor = this.getTileReading();
        const reading = sensor && getNumberWidthEm(sensor.value) <= READING_MAX_EM ? sensor : null;
        const value = reading ? null : this.renderIobValue('left');

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    ref={gesture?.ref}
                    onPointerDown={gesture?.onPointerDown}
                    onPointerMove={gesture?.onPointerMove}
                    onPointerUp={gesture?.onPointerUp}
                    onPointerCancel={gesture?.onPointerCancel}
                    onKeyDown={gesture?.onKeyDown}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        width: '100%',
                        aspectRatio: '1',
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: gesture ? gesture.cursor : clickable ? 'pointer' : 'default',
                        ...(gesture && { touchAction: gesture.touchAction, userSelect: 'none' }),
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && !gesture && { '&:active': { transform: 'none' } }),
                        padding: '16px',
                    })}
                >
                    {this.renderTileFill()}
                    <Box
                        sx={{
                            // Positioned, so it stays above the fill of `renderTileFill`
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '10px',
                            fontSize: reading ? READING_SYMBOL_SIZE : 'clamp(40px, 24cqi, 52px)',
                            '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                            '& img': { width: '1em !important', height: '1em !important' },
                        }}
                    >
                        {this.renderTileIconPlate()}
                        {reading ? this.renderIobReading(reading, !!indicators) : null}
                    </Box>
                    <Box sx={{ position: 'relative', zIndex: 1 }}>
                        {value}
                        {this.renderIobText(!reading && (!value || !this.statusRepeatsValue()), reading?.secondary)}
                    </Box>
                    {this.renderChart()}
                </ButtonBase>
                {indicators}
            </Box>
        );
    }

    /**
     * 2×1 (and 2×2 with `huge`) in the ioBroker frame: a header with the symbol, name, status and
     * the big value; below it the row of controls of the widget. A widget without controls shows
     * its action in the header instead of the value.
     */
    renderIobMedium(huge: boolean): React.JSX.Element {
        const isActive = this.isTileActive();
        const indicators = this.renderIndicators(this.renderSettingsButton());
        const chartAction = this.hasChartAction();
        const clickable = this.tileClickable() || chartAction;
        const controls = this.renderTileControls();
        const value = controls ? this.renderIobValue('right') : null;

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => (huge ? WidgetGeneric.getStyleHuge(theme) : WidgetGeneric.getStyleWideTall(theme))}
            >
                {/* Sizer: as high as a 1×1 tile, or as high as wide for 2×2 */}
                <Box sx={huge ? { width: '100%', aspectRatio: '1' } : { width: 'calc(50% - 6px)', aspectRatio: '1' }} />
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        gap: 1.5,
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: clickable ? 'pointer' : 'default',
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && { '&:active': { transform: 'none' } }),
                        padding: '16px',
                    })}
                >
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.5,
                            pr: indicators ? 3 : 0,
                            position: 'relative',
                            zIndex: 1,
                        }}
                    >
                        <Box
                            sx={{
                                display: 'flex',
                                flexShrink: 0,
                                fontSize: 36,
                                '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                                '& img': { width: '1em !important', height: '1em !important' },
                            }}
                        >
                            {this.renderTileIconPlate()}
                        </Box>
                        {this.renderIobText(!value || !this.statusRepeatsValue())}
                        {controls ? value : <Box sx={{ flexShrink: 0 }}>{this.renderTileAction()}</Box>}
                    </Box>
                    {controls ? (
                        <Box
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                            sx={{ position: 'relative', zIndex: 1 }}
                        >
                            {controls}
                        </Box>
                    ) : null}
                    {this.renderChart()}
                </ButtonBase>
                {indicators}
            </Box>
        );
    }

    /** Padding of the 1×½ tile: room on the right for the column of badges, so they never cover the name */
    // eslint-disable-next-line class-methods-use-this
    protected getSmallTilePadding(withIndicators: boolean): string {
        return withIndicators ? '0 34px 0 12px' : '0 12px';
    }

    /**
     * Inside of the 1×½ tile: the symbol on its plate, name and status. Shared by {@link renderSmall}
     * and the widgets with a 1×½ tile of their own (dimmer), so they look the same.
     */
    protected renderSmallContent(): React.JSX.Element {
        const { name } = this.state;
        return (
            <>
                <Box
                    sx={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        // The ioBroker plate shrinks the symbol to 0.62em: 22px in a 44px plate
                        fontSize: 36,
                        '& .MuiSvgIcon-root': { fontSize: 'inherit !important' },
                        '& img': { width: '1em !important', height: '1em !important' },
                    }}
                >
                    {this.renderTileIconPlate()}
                </Box>

                <Box sx={{ position: 'relative', flex: 1, minWidth: 0 }}>
                    {/* No `nameRef`: the name is not shrunk to fit like in the square tile, it ends in "…" */}
                    <Typography
                        variant="body2"
                        sx={theme => ({
                            fontWeight: 600,
                            lineHeight: 1.3,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            ...(isNeumorphicTheme(theme)
                                ? {
                                      textTransform: 'uppercase' as const,
                                      letterSpacing: '0.08em',
                                      fontSize: '0.75rem',
                                  }
                                : {}),
                        })}
                    >
                        {this.props.settings?.name || name || '...'}
                    </Typography>
                    <Box
                        className={TILE_STATUS_CLASS}
                        sx={{
                            '& .MuiTypography-root': {
                                display: 'block',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                            },
                        }}
                    >
                        {this.renderTileStatus()}
                    </Box>
                </Box>
            </>
        );
    }

    /**
     * Badges of the 1×½ tile, outside of its control so they stay clickable — stacked in a column on
     * the right edge, beside the text instead of over the name.
     */
    // eslint-disable-next-line class-methods-use-this
    protected renderSmallIndicators(indicators: React.JSX.Element | null): React.JSX.Element | null {
        if (!indicators) {
            return null;
        }
        return (
            <Box
                sx={{
                    [`& .${TILE_INDICATORS_CLASS}`]: {
                        top: '50%',
                        right: 8,
                        transform: 'translateY(-50%)',
                        flexDirection: 'column',
                        flexWrap: 'nowrap',
                    },
                }}
            >
                {indicators}
            </Box>
        );
    }

    /**
     * 1×½: one column wide and as low as a 2×½ tile. Symbol on the left, name and status on the
     * right — the small tile that lets a phone show many devices at once.
     *
     * Offered only by widgets that keep the frame of this class (see {@link widgetSupportsSmallSize}):
     * the tile shows what `renderTileIcon` and `renderTileStatus` return, without the action and the
     * chart of the larger sizes, for which there is no room.
     */
    renderSmall(): React.JSX.Element {
        const isActive = this.isTileActive();
        const settingsButton = this.renderSettingsButton();
        const indicators = this.renderIndicators(settingsButton);
        const chartAction = this.hasChartAction();
        const gesture = this.getIobTileGesture();
        const clickable = !gesture && (this.tileClickable() || chartAction);

        return (
            <Box
                id={String(this.props.widget.id)}
                className={`${this.getWidgetClass()}`}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <ButtonBase
                    component="div"
                    disableRipple={!clickable}
                    ref={gesture?.ref}
                    onPointerDown={gesture?.onPointerDown}
                    onPointerMove={gesture?.onPointerMove}
                    onPointerUp={gesture?.onPointerUp}
                    onPointerCancel={gesture?.onPointerCancel}
                    onKeyDown={gesture?.onKeyDown}
                    onClick={
                        clickable
                            ? () => (chartAction ? this.openWidgetDialog('chart') : this.onTileClick())
                            : undefined
                    }
                    sx={theme => ({
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: 1.5,
                        width: '100%',
                        height: 80,
                        textAlign: 'left',
                        overflow: 'hidden',
                        cursor: gesture ? gesture.cursor : clickable ? 'pointer' : 'default',
                        ...(gesture && { touchAction: gesture.touchAction, userSelect: 'none' }),
                        ...this.applyTileStyles(theme, isActive),
                        ...(!clickable && !gesture && { '&:active': { transform: 'none' } }),
                        padding: this.getSmallTilePadding(!!indicators),
                    })}
                >
                    {/* The parts of renderSmallContent are positioned, so they stay above the fill */}
                    {this.renderTileFill()}
                    {this.renderSmallContent()}
                </ButtonBase>
                {this.renderSmallIndicators(indicators)}
            </Box>
        );
    }

    /**
     * Override in subclasses that opt into the 2×2 size. Defaults to renderWideTall (2×1) so widgets
     *  that don't customize 2×2 don't blow up if they ever receive that size — but normally only
     *  iFrame and EnergyFlow expose this option in their schema.
     */
    renderHuge(): React.JSX.Element {
        return this.renderWideTall();
    }

    /**
     * Full-width tile (`fullx0.5`, `fullx1`, `fullx2`): spans the whole row and must fill the
     * height of the cell `Category` sizes for it (`height: 100%`). Only widgets that offer these
     * sizes in their schema override it; the others show their 2-column look.
     *
     * @param rows Height in rows: ½ (80px), one or two
     */
    renderFull(rows: 0.5 | 1 | 2): React.JSX.Element {
        if (rows === 2) {
            return this.renderHuge();
        }
        return rows === 1 ? this.renderWideTall() : this.renderWide();
    }

    render(): React.JSX.Element {
        const size = this.props.settings?.size || '1x1';
        const fullRows = getFullWidthRows(size);
        let widget: React.JSX.Element;
        const iob = this.usesIoBrokerFrame();
        if (fullRows) {
            widget = this.renderFull(fullRows);
        } else if (iob && size === '2x0.5') {
            widget = WidgetGeneric.prototype.renderWide.call(this);
        } else if (iob && (size === '2x1' || size === '2x2')) {
            widget = this.renderIobMedium(size === '2x2');
        } else if (iob && size !== '1x0.5') {
            widget = this.renderIobCompact();
        } else if (size === '1x0.5') {
            widget = this.renderSmall();
        } else if (size === '2x0.5') {
            widget = this.renderWide();
        } else if (size === '2x1') {
            widget = this.renderWideTall();
        } else if (size === '2x2') {
            widget = this.renderHuge();
        } else {
            widget = this.renderCompact();
        }
        const chartDialog = this.renderChartDialog();
        const pinPad = this.renderPinPad();
        const confirmDialog = this.renderConfirmDialog();
        if (chartDialog || pinPad || confirmDialog) {
            return (
                <>
                    {widget}
                    {chartDialog}
                    {pinPad}
                    {confirmDialog}
                </>
            );
        }
        return widget;
    }
}

/**
 * Whether a widget class can be shown as a 1×½ tile.
 *
 * Only widgets that keep the frame of {@link WidgetGeneric} — they fill it through `renderTileIcon`
 * and `renderTileStatus` — get the small layout. A widget that draws its own frame (`render` or
 * `renderCompact` of its own) would ignore the size or squeeze a square layout into 80px.
 *
 * @param Widget Widget class, as returned by `getWidgetComponent`
 */
export function widgetSupportsSmallSize(Widget: unknown): boolean {
    // A widget with a frame of its own can still opt in, when its `render` ends in the one of this
    // class and its `renderTileIcon` / `renderTileStatus` make sense on a low tile (dimmer, color light)
    const flags = Widget as { supportsSmallSize?: boolean; iobFrame?: boolean } | undefined;
    if (flags?.supportsSmallSize === true || flags?.iobFrame === true) {
        return true;
    }
    const proto = (Widget as { prototype?: unknown } | undefined)?.prototype;
    if (!proto || !(proto instanceof WidgetGeneric)) {
        return false;
    }
    return (
        proto.render === WidgetGeneric.prototype.render && proto.renderCompact === WidgetGeneric.prototype.renderCompact
    );
}

export default WidgetGeneric;
