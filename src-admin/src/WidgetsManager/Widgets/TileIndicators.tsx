import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import {
    ArrowDownward,
    ArrowUpward,
    BatteryAlert,
    Battery20,
    Battery50,
    Battery80,
    BatteryFull,
    Build,
    Error as ErrorIcon,
    LinkOff,
    Lock,
    Sync,
    DeleteSweep,
    FilterAlt,
    NotificationsOff,
    Opacity,
    Science,
    SensorWindow,
    SignalCellular1Bar,
    SignalCellular2Bar,
    SignalCellular3Bar,
    SignalCellular4Bar,
    type SvgIconComponent,
} from '@mui/icons-material';
import { I18n, IconConnectionState } from '@iobroker/gui-components';
import type { IndicatorName } from './indicatorValues';
import type { IndicatorValues } from './widgetTypes';
import { isNeumorphicTheme, TILE_INDICATORS_CLASS } from './tileStyles';

const INDICATOR_ICON_SIZE = 14;

/**
 * Plain boolean indicators. Slot, label and icon in one table so a name cannot be added to the
 * central list and then forgotten in one of the places that render it.
 */
const BOOLEAN_INDICATORS = {
    FILTER_CHANGE: { key: 'filterChange', label: 'wm_Change filter', Icon: FilterAlt },
    WASTE_ALARM: { key: 'wasteAlarm', label: 'wm_Waste container full', Icon: DeleteSweep },
    WATER_ALARM: { key: 'waterAlarm', label: 'wm_Water tank empty', Icon: Opacity },
    MUTED: { key: 'muted', label: 'wm_Alarm muted', Icon: NotificationsOff },
    TEST: { key: 'test', label: 'wm_Test mode', Icon: Science },
    WINDOW: { key: 'windowOpen', label: 'wm_Window open', Icon: SensorWindow },
} as const satisfies Record<string, { key: keyof IndicatorValues; label: string; Icon: SvgIconComponent }>;

type BooleanIndicatorName = keyof typeof BOOLEAN_INDICATORS;

/**
 * The small symbols in the corner of a tile: what is wrong with the device or what it is doing
 *
 * @param indicators Values of the indicators
 * @param isReadOnly The user may not work the device
 */
export function getIndicatorIcons(indicators: IndicatorValues, isReadOnly: boolean): React.JSX.Element[] {
    const items: React.JSX.Element[] = [];
    const sz = INDICATOR_ICON_SIZE;

    // Unreachable — red wifi-off
    if (indicators.unreach) {
        items.push(
            <Tooltip
                key="unreach"
                title={I18n.t('wm_Unreachable')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                {/* Same symbol as offline devices in the object browser; the span takes the tooltip ref */}
                <Box
                    component="span"
                    sx={{ display: 'inline-flex', color: 'error.main' }}
                >
                    <IconConnectionState
                        state="disconnected"
                        fontSize={sz}
                    />
                </Box>
            </Tooltip>,
        );
    }

    // Disconnected — show only when false (connected=false means disconnected)
    if (indicators.connected === false) {
        items.push(
            <Tooltip
                key="connected"
                title={I18n.t('wm_Disconnected')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <LinkOff sx={{ fontSize: sz, color: 'error.main' }} />
            </Tooltip>,
        );
    }

    // Error
    if (indicators.error) {
        items.push(
            <Tooltip
                key="error"
                title={indicators.error}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <ErrorIcon sx={{ fontSize: sz, color: 'error.main' }} />
            </Tooltip>,
        );
    }

    // Low-battery indicator (boolean)
    if (indicators.lowbat) {
        items.push(
            <Tooltip
                key="lowbat"
                title={I18n.t('wm_Low battery')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <BatteryAlert sx={{ fontSize: sz, color: 'warning.main' }} />
            </Tooltip>,
        );
    }

    // Battery level (numeric) — always show if available (skip if lowbat already shown)
    if (indicators.battery != null && !indicators.lowbat) {
        const pct = Math.round(indicators.battery);
        const batteryIcon =
            pct <= 10 ? (
                <BatteryAlert sx={{ fontSize: sz, color: 'error.main' }} />
            ) : pct <= 30 ? (
                <Battery20 sx={{ fontSize: sz, color: 'warning.main' }} />
            ) : pct <= 60 ? (
                <Battery50 sx={{ fontSize: sz, color: 'success.main' }} />
            ) : pct <= 90 ? (
                <Battery80 sx={{ fontSize: sz, color: 'success.main' }} />
            ) : (
                <BatteryFull sx={{ fontSize: sz, color: 'success.main' }} />
            );
        items.push(
            <Tooltip
                key="battery"
                title={`${I18n.t('wm_Battery')}: ${pct}%`}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                {batteryIcon}
            </Tooltip>,
        );
    }

    for (const name of Object.keys(BOOLEAN_INDICATORS) as BooleanIndicatorName[]) {
        const { key, label, Icon: IndicatorIcon } = BOOLEAN_INDICATORS[name];
        if (!indicators[key]) {
            continue;
        }
        items.push(
            <Tooltip
                key={key}
                title={I18n.t(label)}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <IndicatorIcon sx={{ fontSize: sz, color: 'warning.main' }} />
            </Tooltip>,
        );
    }

    if (indicators.rssi != null) {
        const dbm = Math.round(indicators.rssi);
        const signalIcon =
            dbm >= -55 ? (
                <SignalCellular4Bar sx={{ fontSize: sz, color: 'success.main' }} />
            ) : dbm >= -67 ? (
                <SignalCellular3Bar sx={{ fontSize: sz, color: 'success.main' }} />
            ) : dbm >= -80 ? (
                <SignalCellular2Bar sx={{ fontSize: sz, color: 'warning.main' }} />
            ) : (
                <SignalCellular1Bar sx={{ fontSize: sz, color: 'error.main' }} />
            );
        items.push(
            <Tooltip
                key="rssi"
                title={`${I18n.t('wm_Signal strength')}: ${dbm} dBm`}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                {signalIcon}
            </Tooltip>,
        );
    }

    // Maintenance
    if (indicators.maintain) {
        items.push(
            <Tooltip
                key="maintain"
                title={I18n.t('wm_Maintenance')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Build sx={{ fontSize: sz, color: 'warning.main' }} />
            </Tooltip>,
        );
    }

    // Direction — boolean: true = up/open, false = down/close (only when working)
    //             enum: 0 = none, 1 = up/open, 2 = down/close, 3 = unknown
    const showBoolDir = typeof indicators.direction === 'boolean' && indicators.working;
    if ((indicators.direction === true && showBoolDir) || indicators.direction === 1) {
        items.push(
            <Tooltip
                key="direction"
                title={I18n.t('wm_Up / Open')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <ArrowUpward sx={{ fontSize: sz, color: 'info.main' }} />
            </Tooltip>,
        );
    } else if ((indicators.direction === false && showBoolDir) || indicators.direction === 2) {
        items.push(
            <Tooltip
                key="direction"
                title={I18n.t('wm_Down / Close')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <ArrowDownward sx={{ fontSize: sz, color: 'info.main' }} />
            </Tooltip>,
        );
    }

    // Working (busy) — spinning sync icon
    if (indicators.working) {
        items.push(
            <Tooltip
                key="working"
                title={I18n.t('wm_Working')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Sync
                    sx={{
                        fontSize: sz,
                        color: 'info.main',
                        animation: 'spin 1.5s linear infinite',
                        '@keyframes spin': {
                            '0%': { transform: 'rotate(0deg)' },
                            '100%': { transform: 'rotate(360deg)' },
                        },
                    }}
                />
            </Tooltip>,
        );
    }

    // Read-only widgets look exactly like operable ones — the write path is blocked in
    // `setValue()`, but nothing tells the user why nudging the slider does nothing.
    if (isReadOnly) {
        items.unshift(
            <Tooltip
                key="readOnly"
                title={I18n.t('wm_acl_read_only')}
                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
            >
                <Lock sx={{ fontSize: INDICATOR_ICON_SIZE, color: 'text.disabled' }} />
            </Tooltip>,
        );
    }

    return items;
}

/**
 * The place of the indicators in the corner of a tile
 *
 * @param props Properties
 * @param props.children The symbols and the buttons
 */
export function IndicatorCluster(props: { children: React.ReactNode }): React.JSX.Element {
    return (
        <Box
            className={TILE_INDICATORS_CLASS}
            sx={theme => ({
                position: 'absolute',
                top: isNeumorphicTheme(theme) ? 'max(4px, 2cqi)' : 'max(4px, 2cqi)',
                right: isNeumorphicTheme(theme) ? 'max(4px, 2cqi)' : 'max(4px, 2cqi)',
                zIndex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: '3px',
                flexWrap: 'wrap',
            })}
        >
            {props.children}
        </Box>
    );
}

/**
 * The indicators of a device in words, for its dialog
 *
 * @param indicators Values of the indicators
 * @param ids Which of them the device has
 */
export function getIndicatorRows(
    indicators: IndicatorValues,
    ids: Partial<Record<IndicatorName, string>>,
): React.JSX.Element[] {
    const rows: React.JSX.Element[] = [];

    const row = (key: string, label: string, value: string, color?: string): void => {
        rows.push(
            <Box
                key={key}
                sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    py: 0.75,
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                }}
            >
                <Typography
                    variant="body2"
                    sx={{ color: 'text.secondary' }}
                >
                    {label}
                </Typography>
                <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, color: color || undefined }}
                >
                    {value}
                </Typography>
            </Box>,
        );
    };

    if (ids.CONNECTED != null) {
        const ok = indicators.connected !== false;
        row(
            'connected',
            I18n.t('wm_Connected'),
            ok ? I18n.t('wm_Yes') : I18n.t('wm_No'),
            ok ? 'success.main' : 'error.main',
        );
    }

    if (ids.UNREACH != null) {
        row(
            'unreach',
            I18n.t('wm_Unreachable'),
            indicators.unreach ? I18n.t('wm_Yes') : I18n.t('wm_No'),
            indicators.unreach ? 'error.main' : 'success.main',
        );
    }

    if (ids.ERROR != null) {
        row(
            'error',
            I18n.t('wm_Error'),
            indicators.error || I18n.t('wm_No'),
            indicators.error ? 'error.main' : 'success.main',
        );
    }

    if (ids.BATTERY != null && indicators.battery != null) {
        const pct = Math.round(indicators.battery);
        const color = pct <= 10 ? 'error.main' : pct <= 30 ? 'warning.main' : 'success.main';
        row('battery', I18n.t('wm_Battery'), `${pct}%`, color);
    }

    if (ids.LOWBAT != null) {
        row(
            'lowbat',
            I18n.t('wm_Low battery'),
            indicators.lowbat ? I18n.t('wm_Yes') : I18n.t('wm_No'),
            indicators.lowbat ? 'warning.main' : 'success.main',
        );
    }

    for (const name of Object.keys(BOOLEAN_INDICATORS) as BooleanIndicatorName[]) {
        if (ids[name] == null) {
            continue;
        }
        const { key, label } = BOOLEAN_INDICATORS[name];
        const on = !!indicators[key];
        row(key, I18n.t(label), on ? I18n.t('wm_Yes') : I18n.t('wm_No'), on ? 'warning.main' : 'success.main');
    }

    if (ids.RSSI != null && indicators.rssi != null) {
        const dbm = Math.round(indicators.rssi);
        // dBm is negative; -67 is the usual threshold for "good enough for streaming", -80 for
        // "barely connected".
        const color = dbm >= -67 ? 'success.main' : dbm >= -80 ? 'warning.main' : 'error.main';
        row('rssi', I18n.t('wm_Signal strength'), `${dbm} dBm`, color);
    }

    if (ids.MAINTAIN != null) {
        row(
            'maintain',
            I18n.t('wm_Maintenance'),
            indicators.maintain ? I18n.t('wm_Yes') : I18n.t('wm_No'),
            indicators.maintain ? 'warning.main' : 'success.main',
        );
    }

    if (ids.WORKING != null) {
        row(
            'working',
            I18n.t('wm_Working'),
            indicators.working ? I18n.t('wm_Yes') : I18n.t('wm_No'),
            indicators.working ? 'info.main' : undefined,
        );
    }

    return rows;
}
