import React from 'react';
import { Box, Tooltip } from '@mui/material';
import { ArrowDownward, ArrowUpward, TrendingDown, TrendingFlat, TrendingUp } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';
import moment from 'moment/min/moment-with-locales';
import type { MinMaxPeriod } from '../../../../packages/dm-widgets/src/index';
import { formatFloat } from './format';
import { type ChartLineType, type SmoothingWindow, type SmoothingMethod, smoothData } from './ChartDialog';
import type { ChartSeries, MinMaxValues } from './widgetTypes';

/**
 * The course of the last hours at the bottom of a tile
 *
 * @param props Properties
 * @param props.series The lines
 * @param props.hours Hours that are shown
 * @param props.type Shape of the lines
 * @param props.smoothing Smoothing window in seconds
 * @param props.smoothingMethod How the values of a window are put together
 */
export function TileChart(props: {
    series: ChartSeries[];
    hours: number;
    type: ChartLineType;
    smoothing: SmoothingWindow;
    smoothingMethod: SmoothingMethod;
}): React.JSX.Element | null {
    const { series, hours, type, smoothing, smoothingMethod } = props;
    const end = Date.now();
    const start = end - hours * 3_600_000;
    const W = 200;
    const H = 60;

    const paths: React.JSX.Element[] = [];
    for (let i = 0; i < series.length; i++) {
        const s = series[i];
        if (s.data.length < 2) {
            continue;
        }
        const smoothed = smoothing > 0 ? smoothData(s.data, smoothing, smoothingMethod) : s.data;
        let min = Infinity;
        let max = -Infinity;
        for (const p of smoothed) {
            if (p.val < min) {
                min = p.val;
            }
            if (p.val > max) {
                max = p.val;
            }
        }
        const range = max - min || 1;
        const padMin = min - range * 0.1;
        const padRange = max + range * 0.1 - padMin;

        const pts = smoothed.map(p => ({
            x: ((p.ts - start) / (end - start)) * W,
            y: H - ((p.val - padMin) / padRange) * H,
        }));

        let line: string;
        if (type === 'step-start') {
            line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
            for (let j = 1; j < pts.length; j++) {
                line += `V${pts[j].y.toFixed(1)}H${pts[j].x.toFixed(1)}`;
            }
        } else if (type === 'step-end') {
            line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
            for (let j = 1; j < pts.length; j++) {
                line += `H${pts[j].x.toFixed(1)}V${pts[j].y.toFixed(1)}`;
            }
        } else {
            line = pts.map((p, j) => `${j === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
        }
        const lastX = pts[pts.length - 1].x.toFixed(1);
        const firstX = pts[0].x.toFixed(1);

        paths.push(
            <React.Fragment key={i}>
                <path
                    d={`${line} L${lastX},${H} L${firstX},${H} Z`}
                    fill={s.color}
                    opacity={0.15}
                />
                <path
                    d={line}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="1.5"
                    opacity={0.4}
                />
            </React.Fragment>,
        );
    }

    if (!paths.length) {
        return null;
    }

    return (
        <Box
            sx={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: '40%',
                overflow: 'hidden',
                pointerEvents: 'none',
            }}
        >
            <svg
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="none"
                style={{ width: '100%', height: '100%', display: 'block' }}
            >
                {paths}
            </svg>
        </Box>
    );
}

/**
 * The "▼ min ▲ max" line below the status of a tile
 *
 * @param props Properties
 * @param props.minMax The values
 * @param props.period Period they are from
 * @param props.unit Unit of the values
 * @param props.isFloatComma Decimal separator is a comma
 * @param props.language Language of the times
 */
export function MinMaxLine(props: {
    minMax: MinMaxValues;
    period: MinMaxPeriod;
    unit: string;
    isFloatComma: boolean;
    language: ioBroker.Languages;
}): React.JSX.Element {
    const { minMax, period, unit, isFloatComma, language } = props;
    const decimals = Math.max(Math.abs(minMax.min), Math.abs(minMax.max)) >= 100 ? 0 : 1;
    const format = (value: number): string => `${formatFloat(value, decimals, isFloatComma)}${unit ? ` ${unit}` : ''}`;
    const time = (ts: number): string => moment(ts).locale(language).format('LT');
    const periodLabel = I18n.t(period === 'today' ? 'wm_Today' : 'wm_Last 24h');

    return (
        <Tooltip
            title={`${periodLabel}: ${I18n.t('wm_Minimum')} ${format(minMax.min)} (${time(minMax.minTs)}), ${I18n.t(
                'wm_Maximum',
            )} ${format(minMax.max)} (${time(minMax.maxTs)})`}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            <Box
                sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    color: 'text.secondary',
                    fontSize: '0.7rem',
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px' }}>
                    <ArrowDownward sx={{ fontSize: '1em', color: 'info.main' }} />
                    {format(minMax.min)}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px' }}>
                    <ArrowUpward sx={{ fontSize: '1em', color: 'warning.main' }} />
                    {format(minMax.max)}
                </Box>
            </Box>
        </Tooltip>
    );
}

/**
 * Whether the value is rising or falling
 *
 * @param props Properties
 * @param props.trend Direction
 * @param props.minutes Period from which it was found
 */
export function TrendArrow(props: { trend: 'up' | 'down' | 'stable'; minutes: number }): React.JSX.Element {
    const { trend, minutes } = props;
    const sz = 28;
    let icon: React.JSX.Element;
    if (trend === 'up') {
        icon = <TrendingUp sx={{ fontSize: sz, color: 'success.main' }} />;
    } else if (trend === 'down') {
        icon = <TrendingDown sx={{ fontSize: sz, color: 'error.main' }} />;
    } else {
        icon = <TrendingFlat sx={{ fontSize: sz, color: 'text.secondary' }} />;
    }

    const label =
        trend === 'up'
            ? I18n.t('wm_Trend rising')
            : trend === 'down'
              ? I18n.t('wm_Trend falling')
              : I18n.t('wm_Trend stable');

    return (
        <Tooltip
            title={`${label} (${minutes} min)`}
            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
        >
            {icon}
        </Tooltip>
    );
}
