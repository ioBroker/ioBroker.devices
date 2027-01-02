/**
 * Looks for devices that are in no room (pure logic). Without a room or a function the widgets do not know a device of
 * another adapter at all, so nobody would see that it exists.
 */
import { getAliasSources, isDeviceShown, isOwnDevice } from './deviceVisibility';

/** A device as the detection finds it */
export interface DetectedDevice {
    /** The object that stands for the device: a channel, a device or a single state */
    id: string;
    type: string;
    mainStateId?: string;
}

/** What the GUI gets about a device without a room */
export interface DeviceWithoutRoom {
    /** The object that has to be added to the room */
    id: string;
    name: string;
    type: string;
    /** What could tell the room: names of the device and of what it is in, the most exact one first */
    texts: string[];
    /** An alias: the rooms of the device behind it */
    rooms?: string[];
    /** The widgets know it already, as it has a function or is an alias */
    known: boolean;
}

interface SearchOptions {
    objects: Record<string, ioBroker.Object>;
    /** The IDs of all objects, sorted */
    keys: string[];
    /** The devices that the widgets know */
    known: DetectedDevice[];
    /** The states behind the aliases, see `getAliasSources` */
    aliasSources: ReadonlySet<string>;
    /** All devices in an object, the most important one first */
    detect: (id: string) => DetectedDevice[];
    /** The name of an object in the language of the system */
    getName: (obj: ioBroker.Object | undefined) => string;
    /** Called now and then, so the adapter can do something else meanwhile */
    pause: () => Promise<void>;
}

/** Adapters of these types have devices that are in a room. A weather service or a script has none */
const ADAPTER_TYPES = [
    'alarm',
    'climate-control',
    'garden',
    'hardware',
    'household',
    'iot-systems',
    'lighting',
    'multimedia',
    'protocols',
];

/** What can be in a room. A lonely button or number in an object of another adapter is seldom a device */
const ROOM_TYPES = [
    'airCondition',
    'airPurifier',
    'airQuality',
    'blind',
    'blindButtons',
    'buttonSensor',
    'camera',
    'cie',
    'coAlarm',
    'contact',
    'ct',
    'dimmer',
    'door',
    'electricity',
    'fan',
    'fillLevel',
    'fireAlarm',
    'floodAlarm',
    'flow',
    'gate',
    'hue',
    'humidity',
    'illuminance',
    'light',
    'lock',
    'media',
    'motion',
    'presence',
    'pressure',
    'pump',
    'rgb',
    'rgbSingle',
    'rgbwSingle',
    'socket',
    'temperature',
    'thermostat',
    'tv',
    'vacuumCleaner',
    'volumeGroup',
    'window',
    'windowTilt',
];

/** Two of them in one device may be in different rooms. The sensors and buttons of a device are all in its room */
const SEPARATE_TYPES = ['blind', 'cie', 'ct', 'dimmer', 'hue', 'light', 'rgb', 'rgbSingle', 'rgbwSingle', 'thermostat'];

/** For the operation of an adapter or a device, often with a switch in them: no devices, and there are none in them */
const NO_DEVICE =
    /^(admin|ble|bluetooth|cloud|commands?|config(uration)?|control|diagnostics?|eth(ernet)?|history|info|lists?|mqtt|notifications?|playlists?|preferences|record(ing)?|remote|reports?|settings?|statistics|status|sys(tem)?|updates?|wi-?fi|(boolean|button|enum|input|number|text)\d*)$/i;

/** The devices of other systems that Alexa knows: this one has most of them already */
const MIRRORED = /^alexa2\.\d+\.Smart-Home-Devices\./;

/** So many objects are searched before the next pause */
const CHUNK = 25;

const ROOMS = 'enum.rooms.';

/** The ID and everything above it: `a.0.b.c`, `a.0.b`, `a.0` */
function getWithParents(id: string): string[] {
    const ids = [id];
    for (let pos = id.lastIndexOf('.'); pos !== -1; pos = id.lastIndexOf('.', pos - 1)) {
        ids.push(id.substring(0, pos));
    }
    return ids.filter(item => item.includes('.'));
}

/** The given objects and everything above them: whether something is in an object is then one look */
const getAllAbove = (ids: Iterable<string>): Set<string> => new Set([...ids].flatMap(getWithParents));

/** Knows the rooms of every object: that of something above it or in it counts, too */
class Rooms {
    private readonly members = new Map<string, string[]>();
    private readonly above: Set<string>;

    constructor(objects: Record<string, ioBroker.Object>) {
        for (const [id, obj] of Object.entries(objects)) {
            if (id.startsWith(ROOMS) && obj?.type === 'enum') {
                for (const member of obj.common?.members || []) {
                    this.members.set(member, [...(this.members.get(member) || []), id]);
                }
            }
        }
        this.above = getAllAbove(this.members.keys());
    }

    /** The rooms of the object itself or of the next one above it that has some */
    get(id: string): string[] {
        return this.members.get(getWithParents(id).find(item => this.members.has(item)) || '') || [];
    }

    has(id: string): boolean {
        return this.above.has(id) || !!this.get(id).length;
    }
}

/**
 * The instances whose devices are in rooms
 *
 * @param objects All objects
 */
export function getDeviceInstances(objects: Record<string, ioBroker.Object>): Set<string> {
    const instances = new Set<string>();
    for (const [id, obj] of Object.entries(objects)) {
        if (obj?.type === 'instance' && ADAPTER_TYPES.includes((obj.common as { type?: string })?.type || '')) {
            instances.add(id.substring('system.adapter.'.length));
        }
    }
    return instances;
}

/** Index of the first key that is not smaller than `value`, in a sorted array. */
export function lowerBound(sortedKeys: string[], value: string): number {
    let low = 0;
    let high = sortedKeys.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (sortedKeys[mid] < value) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return low;
}

const isDeviceObject = (obj: ioBroker.Object | undefined): boolean => obj?.type === 'device' || obj?.type === 'channel';

/** Homematic IP has three virtual channels for one output. The second and the third one are no devices of their own */
function isVirtualCopy(objects: Record<string, ioBroker.Object>, id: string): boolean {
    const isVirtual = (obj: ioBroker.Object | undefined): boolean =>
        String(obj?.native?.TYPE).endsWith('_VIRTUAL_RECEIVER');
    const pos = id.lastIndexOf('.') + 1;
    return isVirtual(objects[id]) && isVirtual(objects[`${id.substring(0, pos)}${Number(id.substring(pos)) - 1}`]);
}

/** `Relay0` and `Relay1` are the same part, like the channels `1` and `2` of an actuator */
const withoutNumber = (id: string): string => id.replace(/\d+$/, '');

/**
 * All devices that are in no room
 *
 * @param options What is searched, and how
 */
export async function findDevicesWithoutRoom(options: SearchOptions): Promise<DeviceWithoutRoom[]> {
    const { objects, keys, known, aliasSources, getName } = options;
    const rooms = new Rooms(objects);
    const result: DeviceWithoutRoom[] = [];

    const add = (id: string, type: string, isKnown: boolean): DeviceWithoutRoom => {
        // `alias.0` and the instance of an adapter say nothing about the room
        const path = getWithParents(id).filter(item => item.split('.').length > 2);
        const names = path.map(item => getName(objects[item])).filter(Boolean);
        // "On" or "Relay0" says nothing without the name of the device
        const isPart = objects[id]?.type === 'state' || objects[path[1]]?.type === 'device';
        const device = {
            id,
            name:
                (isPart && names[1] && !names[0].includes(names[1]) ? `${names[1]}: ${names[0]}` : names[0]) ||
                id.substring(id.lastIndexOf('.') + 1),
            type,
            texts: [...new Set([...names, id.split('.').slice(2).join(' ')])],
            known: isKnown,
        };
        result.push(device);
        return device;
    };

    /** What the GUI would never show by itself is left out: an entity like a service, or a device with an alias */
    const isCandidate = (device: DetectedDevice): boolean => isDeviceShown(device, null, 'show', aliasSources);

    const listed = new Set<string>();
    for (const device of known) {
        if (!listed.has(device.id) && isCandidate(device) && !rooms.has(device.id)) {
            listed.add(device.id);
            const item = add(device.id, device.type, true);
            if (isOwnDevice(device.id) && device.mainStateId) {
                const sources = [...getAliasSources(objects, [device.mainStateId])].flatMap(id => rooms.get(id));
                if (sources.length) {
                    item.rooms = [...new Set(sources)];
                }
            }
        }
    }

    let count = 0;
    const detect = async (id: string): Promise<DetectedDevice | undefined> => {
        if (++count % CHUNK === 0) {
            await options.pause();
        }
        return options.detect(id).find(device => ROOM_TYPES.includes(device.type) && isCandidate(device));
    };

    const isSkipped = (id: string): boolean =>
        MIRRORED.test(id) ||
        id
            .split('.')
            .slice(2)
            .some(part => NO_DEVICE.test(part)) ||
        isVirtualCopy(objects, id);

    /** The devices and channels in an object */
    const getParts = (id: string): string[] => {
        const prefix = `${id}.`;
        const parts: string[] = [];
        for (let i = lowerBound(keys, prefix); i < keys.length && keys[i].startsWith(prefix); i++) {
            if (isDeviceObject(objects[keys[i]]) && !isSkipped(keys[i])) {
                parts.push(keys[i]);
            }
        }
        return parts;
    };

    /** The parts that may be in different rooms: the relays of an actuator, or the lamps of a bridge */
    const getSeparate = async (parts: string[]): Promise<DetectedDevice[]> => {
        const withParts = new Set(parts.flatMap(id => getWithParents(id).slice(1)));
        const devices: DetectedDevice[] = [];
        for (const id of parts) {
            const device = withParts.has(id) ? undefined : await detect(id);
            if (device) {
                devices.push({ ...device, id });
            }
        }
        // Every switch is a socket, also one for a setting. So they count only if there are several of the same kind
        const sockets = devices.filter(({ type }) => type === 'socket').map(({ id }) => withoutNumber(id));
        return devices.filter(({ id, type }) =>
            type === 'socket'
                ? sockets.filter(item => item === withoutNumber(id)).length > 1
                : SEPARATE_TYPES.includes(type),
        );
    };

    const instances = getDeviceInstances(objects);
    /** Objects in which something is in use already: it is known, has a room or an alias */
    const used = getAllAbove([...known.map(({ id }) => id), ...aliasSources]);
    const isUsed = (id: string): boolean => used.has(id) || rooms.has(id);
    /** Nothing in them is searched any more */
    const done = new Set<string>();
    for (const id of keys) {
        const [adapter, instance, folder] = id.split('.');
        if (
            !folder ||
            !isDeviceObject(objects[id]) ||
            !instances.has(`${adapter}.${instance}`) ||
            getWithParents(id).some(item => done.has(item))
        ) {
            continue;
        }
        if (rooms.get(id).length || isSkipped(id)) {
            done.add(id);
            continue;
        }
        const parts = getParts(id);
        if (parts.some(item => objects[item].type === 'device')) {
            // A bridge or a folder: its devices follow
            continue;
        }
        const isDevice = objects[id].type === 'device' || !parts.length;
        if (isDevice && isUsed(id)) {
            // The user knows the device and has taken from it what is needed
            done.add(id);
            continue;
        }
        const device = await detect(id);
        if (!device) {
            continue;
        }
        const separate = await getSeparate(parts);
        if (separate.length < 2) {
            done.add(id);
            if (!isUsed(id)) {
                add(id, device.type, false);
            }
        } else if (isDevice) {
            done.add(id);
            separate.forEach(item => add(item.id, item.type, false));
        }
    }
    return result;
}
