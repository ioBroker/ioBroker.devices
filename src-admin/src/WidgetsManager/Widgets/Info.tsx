import React from 'react';
import { Box, Typography } from '@mui/material';
import { ElectricMeter } from '@mui/icons-material';

import WidgetGeneric, {
    formatFloat,
    resolveTranslated,
    isNeumorphicTheme,
    type TileReading,
    type WidgetGenericProps,
    type WidgetGenericState,
} from './Generic';
import { hideBaseFields } from '../configUtils';
import { getIconForRole } from '../../Components/helpers/roleIcons';
import type { ConfigItemPanel } from '@iobroker/json-config';

/** State names that carry the reading of a measuring device */
const VALUE_STATE_NAMES = new Set(['ACTUAL', 'PRESSURE', 'FLOW', 'AQI']);

/**
 * A device that only meters electricity has no reading outside this list, and every one of them is
 * also an extra-info row. Used only when nothing else is available, so the tile is never blank —
 * the value then appears both on the face and in the dialog, which beats an empty tile.
 */
const METER_STATE_NAMES = ['ELECTRIC_POWER', 'CONSUMPTION', 'CURRENT', 'VOLTAGE', 'FREQUENCY'];

interface InfoState {
    id: string;
    role: string;
    unit: string;
    name: string;
    value: string | number | boolean | null;
}

interface WidgetInfoState extends WidgetGenericState {
    infoStates: InfoState[];
}

export class WidgetInfo extends WidgetGeneric<WidgetInfoState> {
    /** Uses the shared tile frame in the ioBroker themes (see `WidgetGeneric.usesIoBrokerFrame`) */
    static iobFrame = true;

    static override getConfigSchema(): { name: string; schema: ConfigItemPanel } {
        return {
            name: 'Info',
            schema: { type: 'panel', items: { ...hideBaseFields('colorActive', 'color') } },
        };
    }

    private readonly stateIds: { id: string; role: string }[];

    constructor(props: WidgetGenericProps) {
        super(props);
        const states = props.widget.control.states;
        // `info` names every reading ACTUAL and allows several of them. The sensor types that used to
        // be detected as `info` name their reading after the quantity instead, so accept those names
        // too — otherwise such a device has nothing to show.
        const readings = states.filter(s => VALUE_STATE_NAMES.has(s.name) && s.id);
        if (!readings.length) {
            const meter = METER_STATE_NAMES.map(name => states.find(s => s.name === name && s.id)).find(Boolean);
            if (meter) {
                readings.push(meter);
            }
        }
        this.stateIds = readings.map(s => ({ id: s.id, role: s.stateRole || '' }));

        this.state = {
            ...this.state,
            infoStates: [],
        };
    }

    async componentDidMount(): Promise<void> {
        super.componentDidMount();

        // Load object metadata (name, unit) for each state, then subscribe
        const infoStates: InfoState[] = [];
        for (const entry of this.stateIds) {
            let unit = '';
            let name = '';
            let role = entry.role;
            try {
                const obj = await this.props.stateContext.getObject<ioBroker.StateObject>(entry.id);
                if (obj?.common) {
                    unit = obj.common.unit || '';
                    name = resolveTranslated(obj.common.name, this.props.stateContext.language);
                    role = obj.common.role || role;
                }
            } catch {
                // ignore
            }
            infoStates.push({ id: entry.id, role, unit, name, value: null });
        }

        this.setState({ infoStates });
        // Only now: `onStateChange` updates the entries, so a value that came earlier would be lost
        for (const entry of this.stateIds) {
            this.props.stateContext.getState(entry.id, this.onStateChange);
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount();
        for (const entry of this.stateIds) {
            this.props.stateContext.removeState(entry.id, this.onStateChange);
        }
    }

    private onStateChange = (id: string, state: ioBroker.State): void => {
        this.setState(prev => ({
            infoStates: prev.infoStates.map(s => (s.id === id ? { ...s, value: state.val } : s)),
        }));
    };

    protected getHistoryIds(): { id: string; color: string }[] {
        const colors = ['#2196f3', '#ff9800', '#4caf50', '#f44336', '#9c27b0', '#00bcd4'];
        return this.stateIds.map((entry, i) => ({
            id: entry.id,
            color: colors[i % colors.length],
        }));
    }

    protected isTileActive(): boolean {
        return this.state.infoStates.some(s => s.value != null);
    }

    private formatValue(val: string | number | boolean | null, unit: string): string {
        if (val == null) {
            return '—';
        }
        if (typeof val === 'number') {
            // Show reasonable precision
            const str = Number.isInteger(val) ? String(val) : formatFloat(val, 1, this.props.stateContext.isFloatComma);
            return unit ? `${str} ${unit}` : str;
        }
        if (typeof val === 'boolean') {
            return val ? 'ON' : 'OFF';
        }
        return unit ? `${val} ${unit}` : String(val);
    }

    /** Only numbers: a text ("light rain") needs the full width of the status line */
    protected getTileReading(): TileReading | null {
        const [first, second] = this.state.infoStates;
        if (!first || (first.value != null && typeof first.value !== 'number')) {
            return null;
        }
        return {
            value: this.formatValue(first.value, ''),
            unit: first.value == null ? '' : first.unit,
            secondary: second ? this.renderSecondaryNote(second) : null,
        };
    }

    /** The second value of the device, as a quiet note next to the first one */
    private renderSecondaryNote(s: InfoState): React.JSX.Element {
        return (
            <Typography
                variant="caption"
                sx={{
                    fontWeight: 500,
                    color: 'text.secondary',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px',
                }}
            >
                {WidgetInfo.getStateIcon(s, 12)}
                {this.formatValue(s.value, s.unit)}
            </Typography>
        );
    }

    static getStateIcon(s: InfoState, fontSize: number): React.JSX.Element | null {
        const IconComp = getIconForRole(s.role, s.unit);
        if (!IconComp) {
            return null;
        }
        return <IconComp sx={{ fontSize, color: 'text.secondary', flexShrink: 0 }} />;
    }

    // --- Tile icon (1-2 states: role icon like Humidity/Temperature) ---

    protected renderTileIcon(): React.JSX.Element {
        const baseIcon = super.renderTileIcon();
        if (baseIcon) {
            return baseIcon;
        }

        const { infoStates } = this.state;
        // For 1-2 states: show role-based icon in center (like Humidity widget)
        if (infoStates.length >= 1 && infoStates.length <= 2 && infoStates[0]) {
            const IconComp = getIconForRole(infoStates[0].role, infoStates[0].unit);
            if (IconComp) {
                return (
                    <IconComp
                        sx={{
                            color: infoStates[0].value != null ? '#2196f3' : 'text.disabled',
                            transition: 'color 0.25s ease',
                        }}
                    />
                );
            }
        }

        return <ElectricMeter sx={{ color: 'text.disabled' }} />;
    }

    // --- Tile status (below name, 1x1 only — value like Humidity shows "65%") ---

    protected renderTileStatus(): React.JSX.Element | null {
        if (!this.showsStatusLine()) {
            return null;
        }

        const { infoStates } = this.state;
        const count = infoStates.length;

        if (count === 1 && infoStates[0]) {
            // Single state: show value below name
            const s = infoStates[0];
            return (
                <Typography
                    variant="caption"
                    sx={{
                        fontWeight: 600,
                        fontSize: '1.1rem',
                        lineHeight: 1.2,
                        color: 'text.primary',
                    }}
                >
                    {this.formatValue(s.value, s.unit)}
                </Typography>
            );
        }

        if (count === 2 && infoStates[0] && infoStates[1]) {
            // Two states: first value big, second smaller with icon
            const s0 = infoStates[0];
            const s1 = infoStates[1];
            return (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Typography
                        variant="caption"
                        sx={{
                            fontWeight: 600,
                            fontSize: '1.1rem',
                            lineHeight: 1.2,
                            color: 'text.primary',
                        }}
                    >
                        {this.formatValue(s0.value, s0.unit)}
                    </Typography>
                    {this.renderSecondaryNote(s1)}
                </Box>
            );
        }

        return null;
    }

    // --- Wide / WideTall action area ---

    protected renderTileAction(): React.JSX.Element {
        const { infoStates } = this.state;
        const count = infoStates.length;

        if (count <= 2) {
            return (
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, flexWrap: 'wrap' }}>
                    {infoStates.map((s, i) => {
                        const icon = WidgetInfo.getStateIcon(s, i === 0 ? 18 : 14);
                        return (
                            <Box
                                key={s.id}
                                sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                            >
                                {icon}
                                <Typography
                                    variant={i === 0 ? 'h5' : 'body2'}
                                    sx={{
                                        fontWeight: i === 0 ? 700 : 500,
                                        whiteSpace: 'nowrap',
                                        color: i === 0 ? 'text.primary' : 'text.secondary',
                                    }}
                                >
                                    {this.formatValue(s.value, s.unit)}
                                </Typography>
                            </Box>
                        );
                    })}
                </Box>
            );
        }

        // 3+ states: render as compact table
        return (
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr',
                    gap: '2px 8px',
                    alignItems: 'center',
                    overflow: 'auto',
                    maxHeight: '100%',
                }}
            >
                {infoStates.map(s => {
                    const icon = WidgetInfo.getStateIcon(s, 14);
                    return (
                        <React.Fragment key={s.id}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                                {icon}
                                <Typography
                                    variant="caption"
                                    sx={{
                                        color: 'text.secondary',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                    }}
                                >
                                    {s.name}
                                </Typography>
                            </Box>
                            <Typography
                                variant="body2"
                                sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}
                            >
                                {this.formatValue(s.value, s.unit)}
                            </Typography>
                        </React.Fragment>
                    );
                })}
            </Box>
        );
    }

    // --- 1x1 override for 3+ states: show table instead of icon ---

    renderCompact(): React.JSX.Element {
        if (this.state.infoStates.length <= 2) {
            return super.renderCompact();
        }
        const { infoStates } = this.state;

        // 3+ states: replace icon area with a table
        const { name } = this.state;
        const isActive = this.isTileActive();
        const indicators = this.renderIndicators();
        const chartClickable = this.hasChartAction();

        return (
            <Box
                id={String(this.props.widget.id)}
                className={this.getWidgetClass()}
                sx={theme => WidgetGeneric.getStyleCompact(theme)}
            >
                <Box
                    onClick={chartClickable ? () => this.setState({ chartDialogOpen: true }) : undefined}
                    sx={theme => ({
                        display: 'flex',
                        flexDirection: 'column',
                        cursor: chartClickable ? 'pointer' : 'default',
                        justifyContent: 'space-between',
                        alignItems: 'stretch',
                        width: '100%',
                        aspectRatio: '1',
                        textAlign: 'left',
                        overflow: 'hidden',
                        ...this.applyTileStyles(theme, isActive),
                        padding: 'max(12px, 8cqi)',
                    })}
                >
                    {indicators}

                    {/* Table of all values */}
                    <Box
                        sx={{
                            flex: 1,
                            display: 'grid',
                            gridTemplateColumns: 'auto 1fr',
                            gap: '1px 6px',
                            alignContent: 'center',
                            alignItems: 'center',
                            overflow: 'hidden',
                            minHeight: 0,
                        }}
                    >
                        {infoStates.map(s => {
                            const icon = WidgetInfo.getStateIcon(s, 12);
                            return (
                                <React.Fragment key={s.id}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                        {icon}
                                        <Typography
                                            variant="caption"
                                            sx={{
                                                color: 'text.secondary',
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                fontSize: 'max(0.65rem, 6cqi)',
                                                lineHeight: 1.3,
                                            }}
                                        >
                                            {s.name}
                                        </Typography>
                                    </Box>
                                    <Typography
                                        variant="caption"
                                        sx={{
                                            fontWeight: 600,
                                            whiteSpace: 'nowrap',
                                            fontSize: 'max(0.7rem, 7cqi)',
                                            lineHeight: 1.3,
                                        }}
                                    >
                                        {this.formatValue(s.value, s.unit)}
                                    </Typography>
                                </React.Fragment>
                            );
                        })}
                    </Box>

                    {/* Name */}
                    <Typography
                        variant="body2"
                        sx={theme => ({
                            fontWeight: 600,
                            lineHeight: 1.3,
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                            fontSize: 'max(0.875rem, 9cqi)',
                            textOverflow: 'ellipsis',
                            ...(isNeumorphicTheme(theme)
                                ? {
                                      textTransform: 'uppercase' as const,
                                      letterSpacing: '0.08em',
                                      fontSize: 'max(0.6rem, 6cqi)',
                                  }
                                : {}),
                        })}
                    >
                        {this.props.settings?.name || name || '...'}
                    </Typography>
                    {this.renderMinMax()}
                </Box>
                {this.renderSettingsButton()}
                {this.renderChart()}
            </Box>
        );
    }
}

export default WidgetInfo;
