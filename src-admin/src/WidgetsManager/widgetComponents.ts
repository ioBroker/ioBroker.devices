import { Types } from '@iobroker/type-detector';

import {
    WidgetSwitch,
    WidgetLight,
    WidgetDimmer,
    WidgetFan,
    WidgetTemperature,
    WidgetMotion,
    WidgetWindow,
    WidgetBlind,
    WidgetBlindButtons,
    WidgetButton,
    WidgetButtonSensor,
    WidgetCamera,
    WidgetAirCondition,
    WidgetAirPurifier,
    WidgetAirQuality,
    WidgetWarning,
    WidgetLock,
    WidgetCoAlarm,
    WidgetContact,
    WidgetDoor,
    WidgetElectricity,
    WidgetFloodAlarm,
    WidgetFireAlarm,
    WidgetFlow,
    WidgetHumidity,
    WidgetIlluminance,
    WidgetPressure,
    WidgetThermostat,
    WidgetVolume,
    WidgetMediaPlayer,
    WidgetTv,
    WidgetColorLight,
    WidgetInfo as WidgetInfoWidget,
    WidgetLocation,
    WidgetSlider,
    WidgetTank,
    WidgetImage,
    WidgetWeatherCurrent,
    WidgetWeatherForecast,
    WidgetVacuumCleaner,
    WidgetPresenceSensor,
    WidgetPump,
    WidgetGate,
} from './Widgets';
import type { WidgetGeneric } from './Widgets/Generic';
import type { DevicesDetectorState } from '../../../packages/dm-widgets/src/index';

/** The widget that shows a type of device */
type WidgetComponent = typeof WidgetGeneric<any, any>;

const WIDGETS: Partial<Record<Types, WidgetComponent>> = {
    [Types.socket]: WidgetSwitch,
    [Types.light]: WidgetLight,
    [Types.dimmer]: WidgetDimmer,
    [Types.temperature]: WidgetTemperature,
    [Types.motion]: WidgetMotion,
    [Types.presence]: WidgetPresenceSensor,
    [Types.window]: WidgetWindow,
    [Types.windowTilt]: WidgetWindow,
    [Types.gate]: WidgetGate,
    [Types.blind]: WidgetBlind,
    [Types.blindButtons]: WidgetBlindButtons,
    [Types.button]: WidgetButton,
    [Types.buttonSensor]: WidgetButtonSensor,
    [Types.camera]: WidgetCamera,
    [Types.vacuumCleaner]: WidgetVacuumCleaner,
    [Types.contact]: WidgetContact,
    [Types.coAlarm]: WidgetCoAlarm,
    [Types.pressure]: WidgetPressure,
    [Types.flow]: WidgetFlow,
    [Types.electricity]: WidgetElectricity,
    [Types.airQuality]: WidgetAirQuality,
    [Types.lock]: WidgetLock,
    [Types.door]: WidgetDoor,
    [Types.floodAlarm]: WidgetFloodAlarm,
    [Types.fireAlarm]: WidgetFireAlarm,
    [Types.humidity]: WidgetHumidity,
    [Types.illuminance]: WidgetIlluminance,
    [Types.thermostat]: WidgetThermostat,
    [Types.airCondition]: WidgetAirCondition,
    [Types.fan]: WidgetFan,
    [Types.airPurifier]: WidgetAirPurifier,
    [Types.pump]: WidgetPump,
    [Types.warning]: WidgetWarning,
    [Types.volume]: WidgetVolume,
    [Types.volumeGroup]: WidgetVolume,
    [Types.media]: WidgetMediaPlayer,
    [Types.tv]: WidgetTv,
    [Types.fillLevel]: WidgetTank,
    [Types.slider]: WidgetSlider,
    [Types.percentage]: WidgetSlider,
    // With `common.states` the slider is a mode selector, and a `modeSelect` always has them
    [Types.modeSelect]: WidgetSlider,
    [Types.image]: WidgetImage,
    [Types.info]: WidgetInfoWidget,
    [Types.location]: WidgetLocation,
    [Types.locationOne]: WidgetLocation,
    [Types.weatherCurrent]: WidgetWeatherCurrent,
    [Types.weatherForecast]: WidgetWeatherForecast,
    [Types.rgbSingle]: WidgetColorLight,
    [Types.rgbwSingle]: WidgetColorLight,
    [Types.rgb]: WidgetColorLight,
    [Types.hue]: WidgetColorLight,
    [Types.cie]: WidgetColorLight,
    [Types.ct]: WidgetColorLight,
};

/**
 * The widget for a device, `undefined` if its type is not supported
 *
 * @param type Detected type of the device
 * @param states Detected states of the device
 */
export function getWidgetComponent(type?: Types, states?: DevicesDetectorState[]): WidgetComponent | undefined {
    if (
        type === Types.info &&
        states?.some(s => s.name === 'ACTUAL' && /value\.fill|level\.tank|tank/i.test(s.stateRole || ''))
    ) {
        return WidgetTank;
    }
    return type ? WIDGETS[type] : undefined;
}
