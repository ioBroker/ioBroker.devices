import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import {
    BatteryAlert,
    Build,
    DirectionsRun,
    ElectricBolt,
    Lightbulb,
    LocalFireDepartment,
    SensorDoor,
    SensorOccupied,
    SensorWindow,
    Thermostat,
    Warning,
    WaterDamage,
    WaterDrop,
    type SvgIconComponent,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { Types } from '@iobroker/type-detector';
import { I18n, Icon } from '@iobroker/gui-components';
import { formatFloat, resolveTranslated } from './Widgets';
import type StateContext from './StateContext';
import { formatPower, type CategoryStatus, type OpeningSensor } from './categoryStatus';
import type { WidgetSettingsBase, WidgetInfo } from '../../../packages/dm-widgets/src/index';
import { getIoBrokerTokens } from './iobrokerTheme';

/** SettingsById of the devices by their ID: a sensor shows the icon, the text and the color of its widget */
type SettingsById = Record<string, WidgetSettingsBase>;

export function getOpeningTooltip(sensor: OpeningSensor): string {
    const label = sensor.name || (sensor.kind === 'door' ? I18n.t('wm_Door') : I18n.t('wm_Window'));
    if (sensor.state === 0) {
        return `${label}: ${I18n.t('wm_Closed')}`;
    }
    if (sensor.state === 1) {
        return `${label}: ${I18n.t('wm_Tilted')}`;
    }
    return `${label}: ${I18n.t('wm_Open')}`;
}

function getOpeningColor(sensor: OpeningSensor): string {
    if (sensor.state === 0) {
        return 'text.disabled';
    }
    if (sensor.state === 1) {
        return 'info.main';
    }
    return 'warning.main';
}

/** Whether the widget of the sensor says that "open" is its good state (shore power on …) */
export function isOpenGood(sensor: OpeningSensor, widgetSettings: SettingsById): boolean {
    const ws = sensor.widgetId ? widgetSettings[sensor.widgetId] : undefined;
    return !!(ws as { openIsGood?: boolean } | undefined)?.openIsGood;
}

/** Openings that need a look: open ones, and closed ones whose good state is open */
function getAlertOpenings(openings: OpeningSensor[], widgetSettings: SettingsById): OpeningSensor[] {
    return openings.filter(o => (isOpenGood(o, widgetSettings) ? o.state === 0 : o.state !== 0));
}

/** Text of a sensor whose good state is open: the active or inactive text of its widget, else its name */
export function getGoodStateText(sensor: OpeningSensor, widgetSettings: SettingsById): string {
    const ws = sensor.widgetId ? widgetSettings[sensor.widgetId] : undefined;
    const label = sensor.name || (sensor.kind === 'door' ? I18n.t('wm_Door') : I18n.t('wm_Window'));
    return (sensor.state !== 0 ? ws?.textActive : ws?.text) || label;
}

/**
 * Symbol of a sensor in a chip: the icon of its widget, else a door or a window
 *
 * @param props Properties
 * @param props.sensor The sensor
 * @param props.widgetSettings SettingsById of the devices
 */
function OpeningChipIcon(props: { sensor: OpeningSensor; widgetSettings: SettingsById }): React.JSX.Element {
    const { sensor, widgetSettings } = props;
    const ws = sensor.widgetId ? widgetSettings[sensor.widgetId] : undefined;
    const src = (sensor.state !== 0 ? ws?.iconActive || ws?.icon : ws?.icon) || sensor.icon;
    if (src) {
        return (
            <Icon
                src={src}
                style={{ width: 16, height: 16 }}
            />
        );
    }
    return sensor.kind === 'door' ? <SensorDoor /> : <SensorWindow />;
}

/**
 * Render a default MUI icon for a widget type (used when no custom icon is set)
 *
 * @param props Properties
 * @param props.type Type of the device
 * @param props.size Size of the icon
 */
function DefaultTypeIcon(props: { type: Types; size: number }): React.JSX.Element {
    const sx = { fontSize: props.size, color: 'grey' };
    switch (props.type) {
        case Types.window:
        case Types.windowTilt:
            return <SensorWindow sx={sx} />;
        case Types.door:
            return <SensorDoor sx={sx} />;
        case Types.fireAlarm:
            return <LocalFireDepartment sx={sx} />;
        case Types.floodAlarm:
            return <WaterDamage sx={sx} />;
        case Types.motion:
            return <DirectionsRun sx={sx} />;
        case Types.presence:
            return <SensorOccupied sx={sx} />;
        case Types.warning:
            return <Warning sx={sx} />;
        default:
            return <Build sx={sx} />;
    }
}

/** The two sizes in which a state is shown: on the tile of a room and in the header of its page */
const LOOKS = {
    tile: {
        icon: 14,
        symbol: 16,
        gap: '2px',
        openingGap: '3px',
        variant: 'caption',
        text: { color: 'text.secondary', fontWeight: 500 },
        tilt: 'color 0.25s ease',
    },
    header: {
        icon: 18,
        symbol: 20,
        gap: 0.5,
        openingGap: 0.5,
        variant: 'body2',
        text: { fontWeight: 500, color: 'text.secondary' },
        tilt: 'color 0.25s ease, transform 0.25s ease',
    },
} as const;

type Look = (typeof LOOKS)[keyof typeof LOOKS];

/**
 * One value of the place, like its temperature
 *
 * @param props Properties
 * @param props.look Sizes
 * @param props.Icon Symbol of the value
 * @param props.children The value
 */
function Reading(props: { look: Look; Icon: SvgIconComponent; children: React.ReactNode }): React.JSX.Element {
    const { look, Icon } = props;
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: look.gap }}>
            <Icon sx={{ fontSize: look.icon, color: 'text.secondary' }} />
            <Typography
                variant={look.variant}
                sx={look.text}
            >
                {props.children}
            </Typography>
        </Box>
    );
}

/**
 * Temperature, power, humidity, motion and presence, as far as the place has them, and its openings
 * that need a look
 *
 * @param props Properties
 * @param props.look Sizes
 * @param props.status State of the place
 * @param props.openings Openings that need a look
 * @param props.widgetSettings SettingsById of the devices
 * @param props.isFloatComma Decimal separator is a comma
 */
function StatusValues(props: {
    look: Look;
    status: CategoryStatus;
    openings: OpeningSensor[];
    widgetSettings: SettingsById;
    isFloatComma: boolean;
}): React.JSX.Element {
    const { look, status, openings, widgetSettings, isFloatComma } = props;
    return (
        <>
            {status.temperature !== null ? (
                <Reading
                    look={look}
                    Icon={Thermostat}
                >
                    {formatFloat(status.temperature, 1, isFloatComma)}°
                </Reading>
            ) : null}
            {status.power !== null ? (
                <Reading
                    look={look}
                    Icon={ElectricBolt}
                >
                    {formatPower(status.power, isFloatComma)}
                </Reading>
            ) : null}
            {status.humidity !== null ? (
                <Reading
                    look={look}
                    Icon={WaterDrop}
                >
                    {Math.round(status.humidity)}%
                </Reading>
            ) : null}
            {status.motionActive ? (
                <Tooltip
                    title={I18n.t('wm_Motion')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <DirectionsRun sx={{ fontSize: look.symbol, color: 'warning.main' }} />
                </Tooltip>
            ) : null}
            {status.presenceActive ? (
                <Tooltip
                    title={I18n.t('wm_Present')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <SensorOccupied sx={{ fontSize: look.symbol, color: 'warning.main' }} />
                </Tooltip>
            ) : null}
            {openings.length > 0 ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: look.openingGap }}>
                    {openings.map(sensor => {
                        const ws = sensor.widgetId ? widgetSettings[sensor.widgetId] : undefined;
                        // Listed closed only when open is its good state (shore power missing)
                        const closed = sensor.state === 0;
                        const customIcon = ws ? (closed ? ws.icon : ws.iconActive || ws.icon) : undefined;
                        const iconSrc = customIcon || sensor.icon;
                        const customColor = ws?.color;
                        const fallbackColor = closed ? 'error.main' : getOpeningColor(sensor);
                        const color = customColor || fallbackColor;
                        const customText = closed ? ws?.text : ws?.textActive;
                        const tooltip = customText ? `${sensor.name}: ${customText}` : getOpeningTooltip(sensor);

                        return (
                            <Tooltip
                                key={sensor.stateId}
                                title={tooltip}
                                slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                            >
                                {iconSrc ? (
                                    <Box sx={{ display: 'flex' }}>
                                        <Icon
                                            src={iconSrc}
                                            style={{ width: look.symbol, height: look.symbol, color }}
                                        />
                                    </Box>
                                ) : sensor.kind === 'door' ? (
                                    <SensorDoor sx={{ fontSize: look.symbol, color, transition: 'color 0.25s ease' }} />
                                ) : (
                                    <SensorWindow
                                        sx={{
                                            fontSize: look.symbol,
                                            color,
                                            transform: sensor.state === 1 ? 'rotate(15deg)' : undefined,
                                            transition: look.tilt,
                                        }}
                                    />
                                )}
                            </Tooltip>
                        );
                    })}
                </Box>
            ) : null}
        </>
    );
}

// Only alarm/sensor types NOT already covered by the status system
// (window, door, motion, presence are rendered separately via openings/motionActive/presenceActive)
const ALARM_TYPES = new Set([Types.floodAlarm, Types.fireAlarm, Types.warning]);

interface AlarmIcon {
    id: string | number;
    src?: string;
    name: string;
    type: Types;
    color?: string;
}

/**
 * The alarm devices of a place that are active, at most 8, with the colors of their widgets
 *
 * @param widgets Widgets of the place
 * @param values Values of the states
 * @param widgetSettings SettingsById of the devices
 * @param language Language of the names
 */
function getAlarmIcons(
    widgets: WidgetInfo[],
    values: Record<string, ioBroker.StateValue>,
    widgetSettings: SettingsById,
    language: ioBroker.Languages,
): AlarmIcon[] {
    const catWidgets = widgets.filter(w => w.control?.type && ALARM_TYPES.has(w.control.type));
    const icons: AlarmIcon[] = [];
    for (const w of catWidgets) {
        if (icons.length >= 8) {
            break;
        }
        // Check if widget is active via its primary state
        const stateEntry =
            w.control.states.find(s => s.name === 'ACTUAL') ||
            w.control.states.find(s => s.name === 'SET') ||
            w.control.states.find(s => s.name === 'ON');
        if (stateEntry?.id) {
            const val = values[stateEntry.id];
            if (!val) {
                continue; // inactive — skip
            }
        } else {
            continue; // no trackable state — skip
        }
        const wName = resolveTranslated(w.name as ioBroker.StringOrTranslated, language) || String(w.id);
        const ws = widgetSettings[String(w.id)];
        const iconSrc = ws?.iconActive || ws?.icon || (typeof w.icon === 'string' ? w.icon : undefined);
        const color = ws?.color;
        icons.push({ id: w.id, src: iconSrc, name: wName, type: w.control.type, color });
    }
    return icons;
}

/**
 * The state of a place on its tile; without anything to tell the number of its devices
 *
 * @param props Properties
 * @param props.status State of the place
 * @param props.widgets Widgets of the place
 * @param props.values Values of the states
 * @param props.widgetSettings SettingsById of the devices
 * @param props.stateContext Language and number format
 */
export function TileStatus(props: {
    status: CategoryStatus | undefined;
    widgets: WidgetInfo[];
    values: Record<string, ioBroker.StateValue>;
    widgetSettings: SettingsById;
    stateContext: StateContext;
}): React.JSX.Element {
    const { status, widgets, values, widgetSettings, stateContext } = props;
    const deviceCount = widgets.length;
    const activeOpenings = status ? getAlertOpenings(status.openings, widgetSettings) : [];
    const hasStatus =
        status &&
        (status.temperature !== null ||
            status.power !== null ||
            status.humidity !== null ||
            status.motionActive ||
            status.presenceActive ||
            activeOpenings.length > 0 ||
            status.lowBatteryDevices.length > 0);

    const icons = getAlarmIcons(widgets, values, widgetSettings, stateContext.language);
    const widgetIcons = icons.length ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }}>
            {icons.map(ic => (
                <Tooltip
                    key={ic.id}
                    title={ic.name}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <Box sx={{ display: 'flex' }}>
                        {ic.src ? (
                            <Icon
                                src={ic.src}
                                style={{ width: 16, height: 16, color: ic.color || undefined }}
                            />
                        ) : (
                            <DefaultTypeIcon
                                type={ic.type}
                                size={16}
                            />
                        )}
                    </Box>
                </Tooltip>
            ))}
        </Box>
    ) : null;

    if (!hasStatus) {
        // Show widget icon previews instead of plain device count
        return (
            widgetIcons ||
            (deviceCount > 0 ? (
                <Typography
                    variant="caption"
                    sx={{ color: 'text.secondary' }}
                >
                    {deviceCount === 1 ? I18n.t('wm_one_device') : I18n.t('wm_n_devices', deviceCount.toString())}
                </Typography>
            ) : (
                <></>
            ))
        );
    }

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.25 }}>
            <StatusValues
                look={LOOKS.tile}
                status={status}
                openings={activeOpenings}
                widgetSettings={widgetSettings}
                isFloatComma={stateContext.isFloatComma}
            />
            {status.lowBatteryDevices.length > 0 ? (
                <Tooltip
                    title={status.lowBatteryDevices
                        .map(d => `${d.name}${d.level != null ? `: ${d.level}%` : ''}`)
                        .join(', ')}
                    slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <BatteryAlert sx={{ fontSize: 16, color: 'error.main' }} />
                        {status.lowBatteryDevices.length > 1 ? (
                            <Typography
                                variant="caption"
                                sx={{ color: 'error.main', fontWeight: 600 }}
                            >
                                {status.lowBatteryDevices.length}
                            </Typography>
                        ) : null}
                    </Box>
                </Tooltip>
            ) : null}
            {widgetIcons}
        </Box>
    );
}

/**
 * The state of the place as a row of chips (ioBroker themes): plain values neutral, what needs a
 * look in its colour — an open window, motion, a weak battery.
 *
 * @param props Properties
 * @param props.status State of the place itself
 * @param props.subStatuses States of the places within it
 * @param props.widgetSettings SettingsById of the devices
 * @param props.isFloatComma Decimal separator is a comma
 */
export function StatusChips(props: {
    status: CategoryStatus;
    subStatuses: CategoryStatus[];
    widgetSettings: SettingsById;
    isFloatComma: boolean;
}): React.JSX.Element | null {
    const { status: own, subStatuses, widgetSettings, isFloatComma } = props;
    const { temperature, power, humidity } = own;
    // What needs a look counts for the places on this page too: the start page then says
    // "3 lights on" for the whole home, not only for the devices placed on it directly
    const all = [own, ...subStatuses];
    const motionActive = all.some(st => st.motionActive);
    const presenceActive = all.some(st => st.presenceActive);
    const openings = all.flatMap(st => st.openings);
    const lowBatteryDevices = all.flatMap(st => st.lowBatteryDevices);
    const lightsOn = all.flatMap(st => st.lightsOn);
    const open = openings.filter(o => o.state !== 0 && !isOpenGood(o, widgetSettings));
    // A sensor whose good state is open (shore power) gets a chip of its own: green while open, red while closed
    const goodState = new Map<string, OpeningSensor>();
    for (const o of openings) {
        if (isOpenGood(o, widgetSettings)) {
            goodState.set(o.stateId, o);
        }
    }
    const chips: { key: string; icon?: React.ReactNode; text: string; color?: string; tooltip?: string }[] = [];
    if (temperature !== null) {
        chips.push({ key: 't', icon: <Thermostat />, text: `${formatFloat(temperature, 1, isFloatComma)}°` });
    }
    if (humidity !== null) {
        chips.push({ key: 'h', icon: <WaterDrop />, text: `${Math.round(humidity)} %` });
    }
    if (power !== null) {
        chips.push({ key: 'p', icon: <ElectricBolt />, text: formatPower(power, isFloatComma) });
    }
    if (lightsOn.length) {
        chips.push({
            key: 'l',
            icon: <Lightbulb />,
            text:
                lightsOn.length === 1
                    ? I18n.t('wm_one_light_on')
                    : I18n.t('wm_n_lights_on', lightsOn.length.toString()),
            color: 'light',
            tooltip: lightsOn.join(', '),
        });
    }
    for (const sensor of goodState.values()) {
        chips.push({
            key: `g-${sensor.stateId}`,
            icon: (
                <OpeningChipIcon
                    sensor={sensor}
                    widgetSettings={widgetSettings}
                />
            ),
            text: getGoodStateText(sensor, widgetSettings),
            color: sensor.state !== 0 ? 'ok' : 'alert',
            tooltip: sensor.name || undefined,
        });
    }
    if (open.length) {
        chips.push({
            key: 'o',
            icon: open[0].kind === 'door' ? <SensorDoor /> : <SensorWindow />,
            text: open.length === 1 ? open[0].name || I18n.t('wm_Open') : `${open.length} × ${I18n.t('wm_Open')}`,
            color: 'alert',
            tooltip: open.map(o => getOpeningTooltip(o)).join(', '),
        });
    }
    if (motionActive) {
        chips.push({ key: 'm', icon: <DirectionsRun />, text: I18n.t('wm_Motion'), color: 'light' });
    }
    if (presenceActive) {
        chips.push({ key: 'pr', icon: <SensorOccupied />, text: I18n.t('wm_Present'), color: 'light' });
    }
    if (lowBatteryDevices.length) {
        chips.push({
            key: 'b',
            icon: <BatteryAlert />,
            text: lowBatteryDevices.length > 1 ? String(lowBatteryDevices.length) : lowBatteryDevices[0].name,
            color: 'alert',
            tooltip: lowBatteryDevices.map(d => `${d.name}${d.level != null ? `: ${d.level}%` : ''}`).join(', '),
        });
    }
    if (!chips.length) {
        return null;
    }
    return (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2, px: 0.5 }}>
            {chips.map(chip => {
                const el = (
                    <Box
                        key={chip.key}
                        sx={theme => {
                            const dark = theme.palette.mode === 'dark';
                            const t = getIoBrokerTokens(dark ? 'dark' : 'light');
                            const ink =
                                chip.color === 'alert'
                                    ? t.error
                                    : chip.color === 'light'
                                      ? t.warning
                                      : chip.color === 'ok'
                                        ? t.success
                                        : theme.palette.text.primary;
                            return {
                                height: 36,
                                px: 1.5,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0.75,
                                borderRadius: '999px',
                                fontSize: 13,
                                fontWeight: 500,
                                whiteSpace: 'nowrap',
                                color: ink,
                                background: chip.color ? alpha(ink, dark ? 0.16 : 0.12) : t.surface,
                                '& .MuiSvgIcon-root': {
                                    fontSize: 16,
                                    color: chip.color ? ink : dark ? '#7EC3F3' : '#3A678C',
                                },
                            };
                        }}
                    >
                        {chip.icon}
                        {chip.text}
                    </Box>
                );
                return chip.tooltip ? (
                    <Tooltip
                        key={chip.key}
                        title={chip.tooltip}
                        slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                    >
                        {el}
                    </Tooltip>
                ) : (
                    el
                );
            })}
        </Box>
    );
}

/**
 * The state of the place in the header of its page
 *
 * @param props Properties
 * @param props.status State of the place
 * @param props.widgetSettings SettingsById of the devices
 * @param props.isFloatComma Decimal separator is a comma
 */
export function HeaderStatus(props: {
    status: CategoryStatus;
    widgetSettings: SettingsById;
    isFloatComma: boolean;
}): React.JSX.Element | null {
    const { status, widgetSettings, isFloatComma } = props;
    const { temperature, power, humidity, motionActive, presenceActive, openings, lowBatteryDevices } = status;
    // Only the openings that need a look: open ones, closed ones whose good state is open
    const activeOpenings = getAlertOpenings(openings, widgetSettings);
    const hasAny =
        temperature !== null ||
        power !== null ||
        humidity !== null ||
        motionActive ||
        presenceActive ||
        activeOpenings.length > 0 ||
        lowBatteryDevices.length > 0;
    if (!hasAny) {
        return null;
    }

    return (
        <Box
            sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                mb: 1.5,
                px: 0.5,
                flexWrap: 'wrap',
            }}
        >
            <StatusValues
                look={LOOKS.header}
                status={status}
                openings={activeOpenings}
                widgetSettings={widgetSettings}
                isFloatComma={isFloatComma}
            />
            {lowBatteryDevices.length > 0 ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    {lowBatteryDevices.map(dev => (
                        <Tooltip
                            key={dev.name}
                            title={`${dev.name}${dev.level != null ? `: ${dev.level}%` : ''}`}
                            slotProps={{ popper: { sx: { pointerEvents: 'none' } } }}
                        >
                            <BatteryAlert sx={{ fontSize: 20, color: 'error.main' }} />
                        </Tooltip>
                    ))}
                </Box>
            ) : null}
        </Box>
    );
}
