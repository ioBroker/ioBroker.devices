/**
 * Settings of a room (category) as they are stored in `common.custom[instance]` of its object.
 *
 * Pure logic (type-only imports), so it can be tested without a browser: see `test/roomSettings.test.js`. Reading and
 * writing stand next to each other on purpose: the permissions of a room were once edited in the dialog, but neither
 * written nor read, and were gone after a reload.
 */
import type { CategoryInfo, WmAcl } from '../../../packages/dm-widgets/src/types';
import type { CategorySettings } from './CategorySettingsDialog';

type RoomCustom = NonNullable<CategoryInfo['custom']>;

/** What the settings of a room take from its object besides the name, the color and the icon */
export function readRoomCustom(custom: RoomCustom | undefined): Omit<CategorySettings, 'name' | 'color' | 'icon'> {
    return {
        acl: custom?.acl || undefined,
        backgroundColor: custom?.backgroundColor || '',
        image: custom?.image || '',
        imageScope: custom?.imageScope || 'header',
        customWidgets: custom?.customWidgets,
        widgetOrder: custom?.widgetOrder,
        widgetGroups: custom?.widgetGroups,
        widgetsGrouped: custom?.widgetsGrouped,
        // Source of the room values; an empty string means the default (sum or first)
        powerSource: custom?.powerSource || undefined,
        temperatureSource: custom?.temperatureSource || undefined,
        humiditySource: custom?.humiditySource || undefined,
    };
}

/**
 * Change only the permissions of a room
 *
 * @param previous What the object of the room holds now
 * @param acl New rules, undefined to clear them
 */
export function writeRoomAcl(previous: RoomCustom | null | undefined, acl: WmAcl | undefined): RoomCustom {
    const result = { enabled: true, ...previous };
    if (acl && Object.keys(acl).length) {
        result.acl = acl;
    } else {
        delete result.acl;
    }
    return result;
}

/**
 * Write what the settings dialog of a room edits. The permissions are not among it: they are written with
 * {@link writeRoomAcl}, and only if they were changed. A page that was opened before somebody else set them does not
 * know them and would clear them with a new color.
 *
 * @param previous What the object of the room holds now
 * @param settings Settings of the dialog
 */
export function writeRoomCustom(previous: RoomCustom | null | undefined, settings: CategorySettings): RoomCustom {
    const result = {
        enabled: true,
        ...previous,
        backgroundColor: settings.backgroundColor || '',
        image: settings.image || '',
        imageScope: settings.imageScope || 'header',
        powerSource: settings.powerSource || '',
        temperatureSource: settings.temperatureSource || '',
        humiditySource: settings.humiditySource || '',
    };
    if (settings.widgetOrder) {
        result.widgetOrder = settings.widgetOrder;
    }
    return result;
}

/** Whether two sets of rules say the same */
export function isSameAcl(a: WmAcl | undefined, b: WmAcl | undefined): boolean {
    return JSON.stringify(a || {}) === JSON.stringify(b || {});
}
