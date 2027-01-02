/**
 * Which devices the widget GUI shows (pure logic without imports of code). The one file that both build roots use: the
 * backend decides with it what the GUI gets, and the device list what its switch "Show device in GUI" stands at.
 *
 * `common.custom[instance].enabled` is the decision of the user. Without one it depends on `native.root.newDevices` of
 * the object `<instance>.config`.
 */

/** What happens with a device nobody has decided about */
export type NewDevices = 'show' | 'hide';

export interface VisibleDevice {
    /** The object with the settings of the device */
    id: string;
    type: string;
    /** The state that makes the device what it is */
    mainStateId?: string;
}

/** They tell something about a device or an adapter, but are none that someone operates */
const NO_DEVICES = ['info', 'unknown', 'instance'];

/** Devices that the user has created with this adapter */
export const isOwnDevice = (id: string): boolean => id.startsWith('alias.') || id.startsWith('linkeddevices.');

/**
 * Read what happens with new devices
 *
 * @param config The object `<instance>.config`
 */
export function getNewDevices(config: { native?: Record<string, any> } | null | undefined): NewDevices {
    return config?.native?.root?.newDevices === 'show' ? 'show' : 'hide';
}

/**
 * The states behind the devices that the user has created
 *
 * @param objects All objects
 * @param stateIds The states of all devices
 */
export function getAliasSources(objects: Record<string, ioBroker.Object>, stateIds: Iterable<string>): Set<string> {
    const sources = new Set<string>();
    for (const id of stateIds) {
        if (isOwnDevice(id)) {
            const source = (objects[id]?.common as ioBroker.StateCommon | undefined)?.alias?.id;
            for (const item of typeof source === 'object' ? [source?.read, source?.write] : [source]) {
                if (item) {
                    sources.add(item);
                }
            }
        }
    }
    return sources;
}

/**
 * Whether the GUI shows a device
 *
 * @param device The device
 * @param custom Its settings in the GUI
 * @param newDevices What happens with a device nobody has decided about
 * @param aliasSources The result of `getAliasSources`: a device that has an alias is shown once, as this alias
 */
export function isDeviceShown(
    device: VisibleDevice,
    custom: Record<string, any> | null | undefined,
    newDevices: NewDevices,
    aliasSources: ReadonlySet<string>,
): boolean {
    const decision: unknown = custom?.enabled;
    if (decision !== undefined && decision !== null) {
        return !!decision;
    }
    if (newDevices === 'hide') {
        return false;
    }
    return (
        isOwnDevice(device.id) ||
        (!NO_DEVICES.includes(device.type) && !(device.mainStateId && aliasSources.has(device.mainStateId)))
    );
}
