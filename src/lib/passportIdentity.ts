/**
 * How a device passport (#781) finds its device again: what identifies a device, and which passport belongs to which
 * objects. Pure logic without a database, see `passports.ts` for the rest.
 *
 * The ID of an object is no identity: some adapters build it from an IP address, a node number or a name that the user
 * can change. So a passport has its own ID, and it knows the fixed identifiers of the device (MAC, IEEE address, ...)
 * and links to objects. Only a fixed identifier assigns a device without asking.
 */
export type IdentifierKind = 'mac' | 'ieee' | 'address' | 'serial' | 'uuid';

export interface Identifier {
    kind: IdentifierKind;
    value: string;
    /** Where the value is unique, e.g. a serial number only within its adapter. Empty for MAC and IEEE address */
    scope: string;
}

/** What an adapter tells about a device */
export interface DeviceInfo {
    id: string;
    adapter: string;
    name: ioBroker.StringOrTranslated;
    manufacturer?: string;
    model?: string;
    serial?: string;
    identifiers: Identifier[];
    /** The identifiers may be those of a gateway, so they count only if no other device of the adapter has them */
    mayBeShared?: boolean;
}

export interface PassportLink {
    /** ID of the object */
    id: string;
    /** The user has set it */
    manual?: boolean;
    /** The identifiers that the device had, as keys */
    ids: string[];
    since: number;
    /** Since when the object does not exist */
    missing?: number;
    /** The device has these identifiers now, and none of the known ones: it was probably replaced */
    exchange?: Identifier[];
    /** What an alias points to: a renamed one is found again with it */
    targets?: string;
}

export interface PassportEvent {
    ts: number;
    type: 'created' | 'linked' | 'moved' | 'unlinked' | 'confirmed' | 'replaced';
    /** ID of the object */
    id?: string;
    /** ID it had before */
    from?: string;
    auto?: boolean;
}

/** The part of a passport that is about the assignment */
export interface PassportIdentity {
    identifiers: Identifier[];
    links: PassportLink[];
    /** Objects that the user has removed: they are not linked automatically again */
    ignore: string[];
    history: PassportEvent[];
    /** Passport of the device that has replaced this one */
    replacedBy?: string;
}

export type PassportStatus = 'ok' | 'unverified' | 'exchange' | 'noDevice' | 'replaced';

export interface World {
    devices: Map<string, DeviceInfo>;
    /** Every linked object that exists, also if it is no device */
    existing: Set<string>;
    /** The channels with aliases and what they point to */
    aliases: Map<string, string>;
}

const MAX_HISTORY = 50;

export const keyOf = ({ kind, scope, value }: Identifier): string => `${kind}:${scope}:${value}`;

const isFiller = (text: string): boolean => /^(.)\1*$/.test(text);

/**
 * A MAC address without separators, or undefined if it does not identify a device: multicast, or assigned locally and
 * thus possibly random
 *
 * @param value the text of the adapter
 */
export function normalizeMac(value: unknown): string | undefined {
    const mac = typeof value === 'string' ? value.toLowerCase().replace(/[:\-.\s]/g, '') : '';
    if (!/^[0-9a-f]{12}$/.test(mac) || isFiller(mac) || parseInt(mac.slice(0, 2), 16) & 0x03) {
        return undefined;
    }
    return mac;
}

/**
 * The IEEE address of a Zigbee device
 *
 * @param value the text of the adapter
 */
export function normalizeIeee(value: unknown): string | undefined {
    const ieee =
        typeof value === 'string'
            ? value
                  .toLowerCase()
                  .replace(/^0x/, '')
                  .replace(/[:\-\s]/g, '')
            : '';
    return /^[0-9a-f]{16}$/.test(ieee) && !isFiller(ieee) ? ieee : undefined;
}

/**
 * A serial number, or undefined if it is only a placeholder
 *
 * @param value the text of the adapter
 */
export function normalizeSerial(value: unknown): string | undefined {
    const serial = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
    const plain = serial.replace(/[\s\-_.:]/g, '');
    if (
        plain.length < 4 ||
        isFiller(plain) ||
        /^(unknown|undefined|null|none|default|test|serial(number)?|0?123456789?0?|0?12345678?)$/i.test(plain)
    ) {
        return undefined;
    }
    return serial;
}

const text = (...values: unknown[]): string | undefined =>
    values.find((value): value is string => typeof value === 'string' && !!value.trim())?.trim();

/**
 * The Shelly adapter writes no model for its Bluetooth devices, but they have only the states that they have sent. The
 * icon tells less: it is chosen after the first message, and that may be only the button of a motion sensor.
 */
const SHELLY_BLE: [state: string, model: string][] = [
    ['gust_speed', 'BLU Outdoor Weather Station'],
    ['motion', 'BLU Motion'],
    ['window', 'BLU Door/Window'],
    ['humidity', 'BLU H&T'],
    // also the wall switch, which sends the same
    ['button_4', 'BLU RC Button 4'],
    // Button1 and Button Tough 1
    ['button_1', 'BLU Button'],
];

type Extracted = Pick<DeviceInfo, 'manufacturer' | 'model' | 'serial' | 'mayBeShared'> & {
    identifiers: (Identifier | undefined)[];
};

const mac = (value: unknown): Identifier | undefined => {
    const normalized = normalizeMac(value);
    return normalized ? { kind: 'mac', scope: '', value: normalized } : undefined;
};
const scoped = (kind: IdentifierKind, scope: string, value: unknown): Identifier | undefined => {
    const normalized = normalizeSerial(value);
    return normalized ? { kind, scope, value: normalized } : undefined;
};

/**
 * What the adapters tell, each in its own way. `path` is the ID without the instance. `null`: no physical device
 */
const ADAPTERS: Record<
    string,
    (
        path: string,
        native: Record<string, any>,
        common: Record<string, any>,
        macState: unknown,
        states: string[],
    ) => Extracted | null
> = {
    zigbee: (path, native, common) => {
        const ieee = normalizeIeee(path) || normalizeIeee(native.id);
        return path.startsWith('group_')
            ? null
            : { identifiers: [ieee ? { kind: 'ieee', scope: '', value: ieee } : undefined], model: text(common.type) };
    },
    'hm-rpc': (path, native) => {
        const address = text(native.ADDRESS) || path;
        // the virtual remote control of the CCU and the devices of CUxD have an address that is not unique
        const real = /^[A-Z0-9]{8,14}$/i.test(address) && !/^(BidCoS|CUX)/i.test(address);
        return {
            identifiers: [real ? scoped('address', 'hm-rpc', address.toUpperCase()) : undefined],
            model: text(native.TYPE),
            serial: real ? address : undefined,
        };
    },
    // the ID contains the MQTT client ID, which the user can change; the MAC is in a state
    shelly: (path, _native, _common, macState, states) =>
        path.startsWith('ble.')
            ? {
                  identifiers: [mac(path.slice(4))],
                  manufacturer: 'Shelly',
                  model: SHELLY_BLE.find(([state]) => states.includes(state))?.[1],
              }
            : { identifiers: [mac(macState)], manufacturer: 'Shelly', model: text(path.split('#')[0]) },
    // a device behind a gateway may have the MAC of the gateway
    tuya: (_path, native) => ({
        identifiers: [scoped('uuid', 'tuya', native.uuid), mac(native.mac)],
        model: text(native.productName, native.model),
        mayBeShared: true,
    }),
    // the ID is the number of the node, which is a new one after pairing
    matter: (_path, native) => ({
        identifiers: [scoped('serial', `matter/${String(native.vendorId ?? '')}`, native.serialNumber)],
        manufacturer: text(native.vendorName),
        model: text(native.productId, native.productLabel),
        serial: normalizeSerial(native.serialNumber),
    }),
    hue: (_path, native) => ({
        identifiers: [mac(native.mac)],
        manufacturer: text(native.data?.product_data?.manufacturer_name),
        model: text(native.data?.product_data?.model_id, native.modelid),
        mayBeShared: true,
    }),
    // other addresses than the public ones may be random
    ble: (_path, native) => ({ identifiers: [native.addressType === 'public' ? mac(native.address) : undefined] }),
};

/**
 * What identifies a device and what is known about it
 *
 * @param id ID of the object, e.g. `zigbee.0.00158d0001a2b3c4`
 * @param obj the object
 * @param macState value of the state `mac` of a Shelly
 * @param states names of the states of a Bluetooth device of Shelly
 * @returns null if it is no physical device
 */
export function describeDevice(
    id: string,
    obj: ioBroker.Object,
    macState?: unknown,
    states: string[] = [],
): DeviceInfo | null {
    const [adapter, , ...rest] = id.split('.');
    const native = obj.native || {};
    const common = (obj.common || {}) as Record<string, any>;
    const extract = Object.prototype.hasOwnProperty.call(ADAPTERS, adapter) ? ADAPTERS[adapter] : undefined;
    const extracted: Extracted | null = extract
        ? extract(rest.join('.'), native, common, macState, states)
        : {
              identifiers: [
                  mac(native.mac ?? native.MAC ?? native.macAddress),
                  scoped('serial', adapter, native.serialNumber ?? native.serial),
              ],
              manufacturer: text(native.manufacturer, common.manufacturer),
              model: text(native.model, common.model),
              serial: normalizeSerial(native.serialNumber ?? native.serial),
              mayBeShared: true,
          };
    return (
        extracted && {
            ...extracted,
            id,
            adapter,
            name: common.name || id,
            identifiers: extracted.identifiers.filter((item): item is Identifier => !!item),
        }
    );
}

/**
 * Takes away the identifiers that several devices of an adapter have, e.g. all behind the same gateway
 *
 * @param devices all devices
 */
export function dropShared(devices: Iterable<DeviceInfo>): Map<string, DeviceInfo> {
    const list = [...devices];
    const count = new Map<string, number>();
    const key = (device: DeviceInfo, item: Identifier): string => `${device.adapter} ${keyOf(item)}`;
    for (const device of list) {
        for (const item of device.identifiers) {
            count.set(key(device, item), (count.get(key(device, item)) || 0) + 1);
        }
    }
    return new Map(
        list.map(device => [
            device.id,
            device.mayBeShared
                ? { ...device, identifiers: device.identifiers.filter(item => count.get(key(device, item)) === 1) }
                : device,
        ]),
    );
}

const adapterOf = (id: string): string => id.split('.')[0];

export function addEvent(passport: PassportIdentity, event: PassportEvent): void {
    passport.history = [...passport.history, event].slice(-MAX_HISTORY);
}

/** Adds the identifiers that the passport does not have yet */
export function learn(passport: PassportIdentity, identifiers: Identifier[]): void {
    const known = new Set(passport.identifiers.map(keyOf));
    passport.identifiers = [...passport.identifiers, ...identifiers.filter(item => !known.has(keyOf(item)))];
}

/** Takes away the identifiers that came only from this link */
export function forget(passport: PassportIdentity, link: PassportLink): void {
    const others = new Set(passport.links.filter(item => item !== link).flatMap(item => item.ids));
    passport.identifiers = passport.identifiers.filter(
        item => !link.ids.includes(keyOf(item)) || others.has(keyOf(item)),
    );
}

/**
 * Brings the links of all passports up to date. Changes the given passports.
 *
 * @param passports all passports by their ID
 * @param world the objects now
 * @param now the time
 */
export function reconcile(passports: Map<string, PassportIdentity>, world: World, now: number): void {
    const holders = new Map<string, Set<PassportIdentity>>();
    const owner = new Map<string, PassportIdentity>();
    for (const passport of passports.values()) {
        for (const item of passport.identifiers) {
            const key = keyOf(item);
            holders.set(key, (holders.get(key) || new Set()).add(passport));
        }
        for (const link of passport.links) {
            owner.set(link.id, passport);
        }
    }

    for (const device of world.devices.values()) {
        const keys = device.identifiers.map(keyOf);
        const matching = new Set(keys.flatMap(key => [...(holders.get(key) || [])]));
        if (matching.size > 1) {
            // two passports claim this device: only the user can tell
            continue;
        }
        const [match] = matching;
        const current = owner.get(device.id);
        const link = current?.links.find(item => item.id === device.id);
        if (link && !keys.length) {
            // it cannot be checked now
            delete link.exchange;
        } else if (match && link && match === current) {
            link.ids = keys;
            delete link.exchange;
            learn(match, device.identifiers);
        } else if (match) {
            if (match.ignore.includes(device.id) || (link?.manual && !link.ids.length)) {
                // the user has decided otherwise
                continue;
            }
            if (link && current) {
                current.links = current.links.filter(item => item !== link);
                addEvent(current, { ts: now, type: 'unlinked', id: device.id, auto: true });
            }
            match.links = [...match.links, { id: device.id, ids: keys, since: now }];
            owner.set(device.id, match);
            learn(match, device.identifiers);
            addEvent(match, { ts: now, type: 'linked', id: device.id, auto: true });
        } else if (link && current && keys.length) {
            if (link.ids.length) {
                link.exchange = device.identifiers;
            } else {
                link.ids = keys;
                learn(current, device.identifiers);
            }
        }
    }

    for (const passport of passports.values()) {
        for (const link of passport.links) {
            const targets = world.aliases.get(link.id);
            if (world.existing.has(link.id) || world.devices.has(link.id) || targets !== undefined) {
                delete link.missing;
                if (targets) {
                    link.targets = targets;
                }
                continue;
            }
            link.missing ??= now;
            delete link.exchange;
            if (link.targets) {
                const same = [...world.aliases].filter(([id, value]) => value === link.targets && !owner.has(id));
                if (same.length === 1) {
                    const from = link.id;
                    owner.delete(from);
                    link.id = same[0][0];
                    owner.set(link.id, passport);
                    delete link.missing;
                    addEvent(passport, { ts: now, type: 'moved', id: link.id, from, auto: true });
                }
            }
        }
        // the same device has a new ID in the same adapter: the old one is not needed anymore
        for (const old of passport.links.filter(link => link.missing)) {
            const next = passport.links.find(
                link =>
                    !link.missing &&
                    adapterOf(link.id) === adapterOf(old.id) &&
                    link.ids.some(key => old.ids.includes(key)),
            );
            if (next) {
                passport.links = passport.links.filter(link => link !== old);
                addEvent(passport, { ts: now, type: 'moved', id: next.id, from: old.id, auto: true });
            }
        }
    }
}

/** A link counts as checked if the device has one of the identifiers it is known for */
export const isVerified = (link: PassportLink, world: World): boolean =>
    !link.missing &&
    !link.exchange &&
    !!world.devices.get(link.id)?.identifiers.some(item => link.ids.includes(keyOf(item)));

export function statusOf(passport: PassportIdentity, world: World): PassportStatus {
    const present = passport.links.filter(link => !link.missing);
    if (present.some(link => link.exchange)) {
        return 'exchange';
    }
    if (!present.length) {
        return passport.replacedBy ? 'replaced' : 'noDevice';
    }
    return present.some(link => isVerified(link, world)) ? 'ok' : 'unverified';
}

/**
 * The devices that an object belongs to: the device above it, or for an alias those of its targets
 *
 * @param id ID of a device, channel or state
 * @param world the objects now
 * @param linked every object with a passport
 */
export function devicesOf(id: string, world: World, linked: Set<string>): string[] {
    const above = (target: string): string | undefined => {
        const parts = target.split('.');
        const ids = parts.map((_part, index) => parts.slice(0, index + 1).join('.')).slice(1);
        // what has a passport already, the closest one first; else the uppermost device
        return [...ids].reverse().find(item => linked.has(item)) || ids.find(item => world.devices.has(item));
    };
    const targets = world.aliases.get(id);
    const found = targets ? targets.split('\n').map(above) : [above(id)];
    return [...new Set(found.filter((item): item is string => !!item && item !== id))].concat(
        !targets && (world.devices.has(id) || linked.has(id)) ? [id] : [],
    );
}
