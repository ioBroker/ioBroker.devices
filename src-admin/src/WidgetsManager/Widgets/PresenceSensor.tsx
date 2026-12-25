import { SensorOccupied, type DirectionsRun } from '@mui/icons-material';
import { I18n } from '@iobroker/gui-components';

import { WidgetMotion } from './Motion';

/**
 * Presence sensor (role `sensor.presence`, e.g. mmWave radar) or the presence of a person.
 *
 * The states are those of a motion sensor, only the symbol and the texts differ. Not to be confused with
 * `WidgetPresence`, the custom widget that shows a person with a picture.
 */
export class WidgetPresenceSensor extends WidgetMotion {
    protected readonly DetectedIcon: typeof DirectionsRun = SensorOccupied;

    // eslint-disable-next-line class-methods-use-this
    protected getActiveText(): string {
        return I18n.t('wm_Present');
    }

    // eslint-disable-next-line class-methods-use-this
    protected getInactiveText(): string {
        return I18n.t('wm_Not present');
    }
}

export default WidgetPresenceSensor;
