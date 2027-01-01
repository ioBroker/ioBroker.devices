/**
 * Device passports (#781): battery type, purchase data and a maintenance log of a physical device, in
 * `devices.<n>.passports.<uuid>`. They are outside of the objects of the device, because an adapter deletes those when
 * the device is paired again. Which device a passport belongs to: see `passportIdentity.ts`.
 *
 * Only administrators may read them: the objects have rights of their own, the invoices are in a file storage of their
 * own, and every message is checked for its user.
 */
import { randomUUID } from 'node:crypto';
import {
    addEvent,
    describeDevice,
    devicesOf,
    dropShared,
    forget,
    isVerified,
    keyOf,
    learn,
    reconcile,
    statusOf,
    type DeviceInfo,
    type PassportIdentity,
    type PassportLink,
    type PassportStatus,
    type World,
} from './passportIdentity';
import type { HealthFinding } from './fallbackHealth';

/** What the user has entered. It is never overwritten by detected data */
export interface PassportData {
    name?: string;
    manufacturer?: string;
    model?: string;
    serial?: string;
    place?: string;
    /** YYYY-MM-DD */
    purchaseDate?: string;
    /** YYYY-MM-DD, never derived from the date of purchase */
    warrantyEnd?: string;
    batteryType?: string;
    batteryCount?: number;
    manualUrl?: string;
    notes?: string;
}

export interface DetectedData {
    name?: ioBroker.StringOrTranslated;
    manufacturer?: string;
    model?: string;
    serial?: string;
    /** The object it comes from */
    from: string;
}

export interface LogEntry {
    id: string;
    type: 'battery' | 'maintenance';
    /** YYYY-MM-DD */
    date: string;
    text: string;
    user: string;
}

export interface Invoice {
    file: string;
    name: string;
    size: number;
}

export interface Passport extends PassportIdentity {
    created: number;
    manual: PassportData;
    detected?: DetectedData;
    log: LogEntry[];
    invoices: Invoice[];
    /** Passport of the device before */
    replaces?: string;
}

export interface PassportView extends Omit<Passport, 'links' | 'identifiers' | 'ignore'> {
    id: string;
    status: PassportStatus;
    links: (Omit<PassportLink, 'ids' | 'targets'> & { name: ioBroker.StringOrTranslated; verified: boolean })[];
    identifiers: string[];
    /** Names of the rooms of its devices */
    rooms: ioBroker.StringOrTranslated[];
    /** Devices that could be the lost one */
    suggestions: string[];
}

export interface DeviceView {
    id: string;
    name: ioBroker.StringOrTranslated;
    model?: string;
    /** ID of its passport */
    passport?: string;
}

export interface PassportList {
    passports: PassportView[];
    devices: DeviceView[];
    /** The devices of the object that was asked for */
    targets?: string[];
}

export type PassportErrorCode =
    | 'permission'
    | 'noUser'
    | 'notFound'
    | 'noObject'
    | 'taken'
    | 'sameDevice'
    | 'noExchange'
    | 'date'
    | 'number'
    | 'url'
    | 'fileType'
    | 'fileSize'
    | 'unknown';

export class PassportError extends Error {
    constructor(
        readonly code: PassportErrorCode,
        readonly id = '',
    ) {
        super(id ? `${id}: ${code}` : code);
    }
}

/** What this module needs of the adapter */
export interface PassportHost {
    namespace: string;
    log: Pick<ioBroker.Logger, 'info' | 'warn' | 'error' | 'debug'>;
    now: () => number;
    setTimeout: (callback: () => void, ms: number) => unknown;
    clearTimeout: (timer: unknown) => void;
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    /** All objects of a type with an ID that starts with the prefix */
    listObjects: (type: ioBroker.ObjectType, prefix: string) => Promise<Record<string, ioBroker.Object>>;
    getStates: (pattern: string) => Promise<Record<string, ioBroker.State | null | undefined>>;
    subscribeStates: (pattern: string) => Promise<unknown>;
    setObject: (id: string, obj: ioBroker.SettableObject) => Promise<unknown>;
    delObject: (id: string) => Promise<unknown>;
    isAdministrator: (user: string) => Promise<boolean>;
    /** Files that only administrators may read; `name` is relative to the storage of the passports */
    writeFile: (name: string, data: Buffer) => Promise<unknown>;
    readFile: (name: string) => Promise<Buffer>;
    deleteFile: (name: string) => Promise<unknown>;
}

/** Rights of everything that belongs to a passport */
export const ADMIN_ACL = {
    owner: 'system.user.admin',
    ownerGroup: 'system.group.administrator',
    object: 0x660,
} as const;

/** The MAC addresses of the Shellys are only in states */
export const MAC_STATES = 'shelly.*.mac';
/** What a Bluetooth device of Shelly is can only be seen by its states */
const BLE_STATES = 'shelly.*.ble.*';
/** After a change of an object: pairing writes many of them */
const SCAN_DELAY = 5_000;
const MAX_TEXT = 200;
const MAX_NOTES = 5_000;
const MAX_LOG = 500;
const MAX_FILE = 5 * 1024 * 1024;
const DATA_FILES = ['passport.json', 'passport.copy.json'] as const;
const MAX_SUGGESTIONS = 5;
/** Admin takes no more of one instance */
const MAX_FINDINGS = 20;
const FILE_TYPES = /\.(pdf|jpe?g|png|webp)$/i;
const TEXTS = ['name', 'manufacturer', 'model', 'serial', 'place', 'batteryType'] as const;

type Texts = Record<ioBroker.Languages, string>;

const HEALTH_TITLE: Texts = {
    en: 'Device passports',
    de: 'Gerätepässe',
    ru: 'Паспорта устройств',
    pt: 'Passaportes de dispositivos',
    nl: 'Apparaatpaspoorten',
    fr: "Passeports d'appareils",
    it: 'Passaporti dei dispositivi',
    es: 'Pasaportes de dispositivos',
    pl: 'Paszporty urządzeń',
    uk: 'Паспорти пристроїв',
    'zh-cn': '设备护照',
};

const HEALTH_EXCHANGE: Texts = {
    en: '"%s" has another hardware address than before. Was the device replaced?',
    de: '"%s" hat eine andere Hardware-Adresse als bisher. Wurde das Gerät ausgetauscht?',
    ru: 'У "%s" другой аппаратный адрес, чем раньше. Устройство было заменено?',
    pt: '"%s" tem um endereço de hardware diferente do anterior. O dispositivo foi substituído?',
    nl: '"%s" heeft een ander hardware-adres dan voorheen. Is het apparaat vervangen?',
    fr: '"%s" a une autre adresse matérielle qu\'avant. L\'appareil a-t-il été remplacé ?',
    it: '"%s" ha un indirizzo hardware diverso da prima. Il dispositivo è stato sostituito?',
    es: '"%s" tiene una dirección de hardware distinta a la anterior. ¿Se ha sustituido el dispositivo?',
    pl: '"%s" ma inny adres sprzętowy niż wcześniej. Czy urządzenie zostało wymienione?',
    uk: '"%s" має іншу апаратну адресу, ніж раніше. Пристрій було замінено?',
    'zh-cn': '"%s" 的硬件地址与之前不同。设备是否已更换？',
};

function toDate(value: unknown): string | undefined {
    const date = typeof value === 'string' ? value.trim() : '';
    if (!date) {
        return undefined;
    }
    const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
        throw new PassportError('date', date.slice(0, 20));
    }
    return date;
}

/** Takes only what belongs to a passport, and only valid values */
function toData(raw: Partial<Record<keyof PassportData, unknown>> | undefined): PassportData {
    const data: PassportData = {};
    for (const field of TEXTS) {
        const value = typeof raw?.[field] === 'string' ? raw[field].trim().slice(0, MAX_TEXT) : '';
        if (value) {
            data[field] = value;
        }
    }
    const notes = typeof raw?.notes === 'string' ? raw.notes.trim().slice(0, MAX_NOTES) : '';
    if (notes) {
        data.notes = notes;
    }
    const purchaseDate = toDate(raw?.purchaseDate);
    const warrantyEnd = toDate(raw?.warrantyEnd);
    if (purchaseDate) {
        data.purchaseDate = purchaseDate;
    }
    if (warrantyEnd) {
        data.warrantyEnd = warrantyEnd;
    }
    if (raw?.batteryCount !== undefined && raw.batteryCount !== null && raw.batteryCount !== '') {
        const count = Number(raw.batteryCount);
        if (!Number.isInteger(count) || count < 0 || count > 99) {
            throw new PassportError('number');
        }
        data.batteryCount = count;
    }
    const url = typeof raw?.manualUrl === 'string' ? raw.manualUrl.trim() : '';
    if (url) {
        let protocol = '';
        try {
            protocol = new URL(url).protocol;
        } catch {
            // no URL at all
        }
        if (protocol !== 'http:' && protocol !== 'https:') {
            throw new PassportError('url');
        }
        data.manualUrl = url.slice(0, 2_000);
    }
    return data;
}

/** Whether the object is the other one or a part of it */
const isIn = (id: string, parent: string): boolean => id === parent || id.startsWith(`${parent}.`);

const nameText = (name: ioBroker.StringOrTranslated | undefined): string =>
    ((typeof name === 'object' ? name.en || Object.values(name)[0] : name) || '').trim();

export class DevicePassports {
    private readonly root: string;
    /** Everything the passports are linked to, so that not every change of an object starts a scan */
    private linked = new Set<string>();
    private hasPassports = false;
    /** Passports whose files are damaged, to report each of them only once */
    private readonly unreadable = new Set<string>();
    private exchanged: { id: string; name: string }[] = [];
    private timer: unknown = null;
    private subscribed = false;
    /** One after the other */
    private queue: Promise<unknown> = Promise.resolve();
    private closed = false;

    constructor(private readonly host: PassportHost) {
        this.root = `${host.namespace}.passports.`;
    }

    start(): Promise<void> {
        return this.exclusive(async () => {
            await this.scan();
        });
    }

    close(): void {
        this.closed = true;
        if (this.timer) {
            this.host.clearTimeout(this.timer);
            this.timer = null;
        }
    }

    onObjectChange(id: string, obj: ioBroker.Object | null | undefined): void {
        if (
            this.hasPassports &&
            !id.startsWith(this.root) &&
            (this.linked.has(id) || obj?.type === 'device' || (id.startsWith('alias.') && obj?.type !== 'folder'))
        ) {
            this.schedule();
        }
    }

    onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        // a device with the same ID may have another MAC now
        if (this.hasPassports && state?.val && /^shelly\.\d+\.[^.]+\.mac$/.test(id)) {
            this.schedule();
        }
    }

    /** What the system health of admin shows */
    health(): HealthFinding[] {
        return this.exchanged.slice(0, MAX_FINDINGS).map(({ id, name }) => ({
            check: 'passportExchange',
            severity: 'warning',
            lens: 'devices',
            subject: id,
            title: HEALTH_TITLE,
            message: Object.fromEntries(
                Object.entries(HEALTH_EXCHANGE).map(([lang, message]) => [lang, message.replace('%s', () => name)]),
            ) as Texts,
            link: '#tab-devices',
        }));
    }

    /**
     * Answers a message
     *
     * @param command `passport:<name>`
     * @param message the parameters
     * @param user who asks. An old js-controller does not tell it: then nobody can be let in
     */
    async onMessage(command: string, message: any, user: string | undefined): Promise<unknown> {
        if (!user) {
            throw new PassportError('noUser');
        }
        if (!(await this.host.isAdministrator(user))) {
            throw new PassportError('permission');
        }
        const params = (message && typeof message === 'object' ? message : {}) as Record<string, any>;
        const id = String(params.id ?? '');
        const objectId = String(params.objectId ?? '');
        return this.exclusive(async () => {
            switch (command) {
                case 'passport:list':
                    return this.list(objectId);
                case 'passport:save':
                    return id
                        ? this.change(id, passport => void (passport.manual = toData(params.data)))
                        : this.create(params.data, objectId);
                case 'passport:delete':
                    return this.delete(id);
                case 'passport:link':
                    return this.link(id, objectId);
                case 'passport:unlink':
                    return this.change(id, passport => this.unlink(passport, objectId));
                case 'passport:confirm':
                    return this.change(id, passport => this.confirm(passport, objectId));
                case 'passport:replace':
                    return this.replace(id, objectId, String(params.nextId ?? ''));
                case 'passport:addLog':
                    return this.change(id, passport => this.addLog(passport, params, user));
                case 'passport:deleteLog':
                    return this.change(
                        id,
                        passport => void (passport.log = passport.log.filter(entry => entry.id !== params.entry)),
                    );
                case 'passport:addInvoice':
                    return this.addInvoice(id, params);
                case 'passport:getInvoice':
                    return this.getInvoice(id, String(params.file ?? ''));
                case 'passport:deleteInvoice':
                    return this.deleteInvoice(id, String(params.file ?? ''));
                default:
                    throw new PassportError('unknown', command);
            }
        });
    }

    private exclusive<T>(action: () => Promise<T>): Promise<T> {
        const result = this.queue.then(action);
        this.queue = result.catch(() => undefined);
        return result;
    }

    private schedule(): void {
        if (this.timer || this.closed) {
            return;
        }
        this.timer = this.host.setTimeout(() => {
            this.timer = null;
            this.exclusive(() => this.scan()).catch((e: unknown) =>
                this.host.log.error(`Cannot assign the device passports: ${e as Error}`),
            );
        }, SCAN_DELAY);
    }

    /** The second file is the copy for the case that writing the first one was interrupted */
    private async readData(id: string): Promise<Partial<Passport> | null> {
        for (const file of DATA_FILES) {
            try {
                const data = JSON.parse((await this.host.readFile(`${id}/${file}`)).toString()) as Partial<Passport>;
                if (data && typeof data === 'object') {
                    this.unreadable.delete(id);
                    return data;
                }
            } catch {
                // missing or damaged
            }
        }
        if (!this.unreadable.has(id)) {
            this.unreadable.add(id);
            this.host.log.error(`Cannot read the device passport ${id}. Restore it from a backup or delete its object`);
        }
        return null;
    }

    private async load(): Promise<Map<string, Passport>> {
        const passports = new Map<string, Passport>();
        for (const id of Object.keys(await this.host.listObjects('channel', this.root))) {
            const name = id.slice(this.root.length);
            if (name && !name.includes('.')) {
                const data = await this.readData(name);
                if (data) {
                    passports.set(name, {
                        ...data,
                        created: data.created || 0,
                        identifiers: data.identifiers || [],
                        links: data.links || [],
                        ignore: data.ignore || [],
                        history: data.history || [],
                        manual: data.manual || {},
                        log: data.log || [],
                        invoices: data.invoices || [],
                    });
                }
            }
        }
        return passports;
    }

    /**
     * The content is in files: a list of objects (`getObjectView`, `getObjects`) shows also objects without the right to read them.
     * The object says only that there is a passport.
     */
    private async store(id: string, passport: Passport): Promise<void> {
        const data = Buffer.from(JSON.stringify(passport));
        for (const file of DATA_FILES) {
            await this.host.writeFile(`${id}/${file}`, data);
        }
        if (!(await this.host.getObject(`${this.root}${id}`))) {
            await this.host.setObject(`${this.root}${id}`, {
                type: 'channel',
                common: { name: 'Device passport' },
                native: {},
                acl: { ...ADMIN_ACL },
            });
        }
        this.hasPassports = true;
        passport.links.forEach(link => this.linked.add(link.id));
    }

    private async readWorld(passports: Map<string, Passport>): Promise<World> {
        const [objects, macs, bleStates, aliasStates] = await Promise.all([
            this.host.listObjects('device', ''),
            this.host.getStates(MAC_STATES),
            this.host.getStates(BLE_STATES),
            this.host.listObjects('state', 'alias.'),
        ]);
        const namesOfStates: Record<string, string[]> = {};
        for (const id of Object.keys(bleStates)) {
            const pos = id.lastIndexOf('.');
            (namesOfStates[id.slice(0, pos)] ||= []).push(id.slice(pos + 1));
        }
        const devices: DeviceInfo[] = [];
        const isDevice = (id: string): boolean =>
            id.split('.').length > 2 && !/^(system|alias|linkeddevices|devices|0_userdata|enum|script)\./.test(id);
        const hasParent = (id: string): boolean => {
            const parts = id.split('.');
            return parts.some(
                (_part, i) => i > 1 && i < parts.length - 1 && !!objects[parts.slice(0, i + 1).join('.')],
            );
        };
        for (const [id, obj] of Object.entries(objects)) {
            // a device in a device is a part of it
            const info =
                isDevice(id) && !hasParent(id)
                    ? describeDevice(id, obj, macs[`${id}.mac`]?.val, namesOfStates[id])
                    : null;
            if (info) {
                devices.push(info);
            }
        }

        const targets = new Map<string, Set<string>>();
        for (const [id, obj] of Object.entries(aliasStates)) {
            const alias = (obj.common as ioBroker.StateCommon | undefined)?.alias?.id;
            const channel = id.slice(0, id.lastIndexOf('.'));
            for (const target of typeof alias === 'string' ? [alias] : [alias?.read, alias?.write]) {
                if (target) {
                    targets.set(channel, (targets.get(channel) || new Set()).add(target));
                }
            }
        }

        const world: World = {
            devices: dropShared(devices),
            existing: new Set(),
            aliases: new Map([...targets].map(([id, ids]) => [id, [...ids].sort().join('\n')])),
        };
        for (const link of [...passports.values()].flatMap(passport => passport.links)) {
            if (!world.devices.has(link.id) && !world.existing.has(link.id) && (await this.host.getObject(link.id))) {
                world.existing.add(link.id);
            }
        }
        return world;
    }

    /** Brings the assignment up to date and stores what has changed */
    private async scan(withWorld = false): Promise<{ passports: Map<string, Passport>; world: World | null }> {
        const passports = await this.load();
        this.hasPassports = !!passports.size;
        if (!passports.size && !withWorld) {
            this.linked.clear();
            this.exchanged = [];
            return { passports, world: null };
        }
        if (passports.size && !this.subscribed) {
            this.subscribed = true;
            await this.host.subscribeStates(MAC_STATES);
        }
        const before = new Map([...passports].map(([id, passport]) => [id, JSON.stringify(passport)]));
        const world = await this.readWorld(passports);
        reconcile(passports, world, this.host.now());
        const exchanged: { id: string; name: string }[] = [];
        for (const [id, passport] of passports) {
            this.detect(passport, world);
            if (JSON.stringify(passport) !== before.get(id)) {
                await this.store(id, passport);
            }
            if (statusOf(passport, world) === 'exchange') {
                const name = passport.manual.name || nameText(passport.detected?.name) || id;
                exchanged.push({ id: `${this.root}${id}`, name });
                if (!this.exchanged.some(item => item.id === `${this.root}${id}`)) {
                    this.host.log.info(`Passport "${name}": the device has another hardware address than before`);
                }
            }
        }
        this.exchanged = exchanged;
        this.linked = new Set([...passports.values()].flatMap(passport => passport.links.map(link => link.id)));
        return { passports, world };
    }

    private async scanAll(): Promise<{ passports: Map<string, Passport>; world: World }> {
        const { passports, world } = await this.scan(true);
        return { passports, world: world! };
    }

    /** What is known about the device stays when the device has gone */
    private detect(passport: Passport, world: World): void {
        const devices = passport.links
            .filter(link => !link.missing && !link.exchange && world.devices.has(link.id))
            .sort((a, b) => Number(isVerified(b, world)) - Number(isVerified(a, world)))
            .map(link => world.devices.get(link.id)!);
        if (devices.length) {
            const first = (field: 'manufacturer' | 'model' | 'serial'): string | undefined =>
                devices.find(device => device[field])?.[field];
            passport.detected = {
                from: devices[0].id,
                name: devices[0].name,
                manufacturer: first('manufacturer'),
                model: first('model'),
                serial: first('serial'),
            };
        }
    }

    private async list(objectId: string): Promise<PassportList> {
        const { passports, world } = await this.scanAll();
        const rooms = Object.values(await this.host.listObjects('enum', 'enum.rooms.'));
        const owner = new Map<string, string>();
        passports.forEach((passport, id) => passport.links.forEach(link => owner.set(link.id, id)));

        const views: PassportView[] = [];
        for (const [id, passport] of passports) {
            const links: PassportView['links'] = [];
            for (const link of passport.links) {
                const obj = world.devices.has(link.id) ? null : await this.host.getObject(link.id);
                const { ids: _ids, targets: _targets, ...rest } = link;
                links.push({
                    ...rest,
                    name: world.devices.get(link.id)?.name || obj?.common?.name || link.id,
                    verified: isVerified(link, world),
                });
            }
            const status = statusOf(passport, world);
            // an adapter takes the device out of its room when it deletes the objects; the alias stays there
            const places = passport.links.map(link => link.id);
            for (const [channel, targets] of world.aliases) {
                if (targets.split('\n').some(target => passport.links.some(link => isIn(target, link.id)))) {
                    places.push(channel);
                }
            }
            const { ignore: _ignore, ...rest } = passport;
            views.push({
                ...rest,
                id,
                status,
                links,
                identifiers: passport.identifiers.map(({ kind, value }) => `${kind}: ${value}`),
                rooms: rooms
                    .filter(room =>
                        ((room.common as ioBroker.EnumCommon).members || []).some(member =>
                            places.some(place => isIn(member, place)),
                        ),
                    )
                    .map(room => room.common.name || room._id),
                suggestions: status === 'noDevice' ? this.suggest(passport, world, owner) : [],
            });
        }
        return {
            passports: views,
            devices: [...world.devices.values()].map(({ id, name, model }) => ({
                id,
                name,
                model,
                passport: owner.get(id),
            })),
            ...(objectId
                ? {
                      targets: [
                          ...new Set([
                              ...devicesOf(objectId, world, this.linked),
                              ...(this.linked.has(objectId) ? [objectId] : []),
                          ]),
                      ],
                  }
                : undefined),
        };
    }

    /** Devices without a passport with the same name or model: only a hint for the user */
    private suggest(passport: Passport, world: World, owner: Map<string, string>): string[] {
        const names = new Set(
            [passport.manual.name, nameText(passport.detected?.name)].filter(Boolean).map(name => name!.toLowerCase()),
        );
        const { model } = passport.detected || {};
        const score = (device: DeviceInfo): number =>
            Number(names.has(nameText(device.name).toLowerCase())) * 2 + Number(!!model && device.model === model);
        return [...world.devices.values()]
            .filter(device => !owner.has(device.id) && score(device))
            .sort((a, b) => score(b) - score(a))
            .slice(0, MAX_SUGGESTIONS)
            .map(device => device.id);
    }

    private async get(id: string): Promise<Passport> {
        const passport = (await this.load()).get(id);
        if (!passport) {
            throw new PassportError('notFound', id);
        }
        return passport;
    }

    private async change(id: string, action: (passport: Passport) => void): Promise<{ id: string }> {
        const passport = await this.get(id);
        action(passport);
        await this.store(id, passport);
        return { id };
    }

    private async create(raw: any, objectId: string): Promise<{ id: string }> {
        const now = this.host.now();
        const passport: Passport = {
            created: now,
            identifiers: [],
            links: [],
            ignore: [],
            history: [{ ts: now, type: 'created' }],
            manual: toData(raw),
            log: [],
            invoices: [],
        };
        if (objectId) {
            await this.attach(passport, '', objectId, await this.scanAll());
        }
        const id = randomUUID();
        await this.store(id, passport);
        return { id };
    }

    private async delete(id: string): Promise<{ id: string }> {
        const passport = await this.get(id);
        for (const { file } of passport.invoices) {
            await this.host.deleteFile(`${id}/${file}`);
        }
        await this.host.delObject(`${this.root}${id}`);
        for (const file of DATA_FILES) {
            await this.host.deleteFile(`${id}/${file}`);
        }
        return { id };
    }

    /** The device or the alias a part of it belongs to: a single state would never be found again */
    private async wholeDevice(objectId: string, world: World): Promise<string> {
        const parts = objectId.split('.');
        const parents = parts.map((_part, i) => parts.slice(0, parts.length - i).join('.')).slice(0, -2);
        const device = parents.find(parent => world.devices.has(parent));
        if (device) {
            return device;
        }
        const obj = await this.host.getObject(objectId);
        if (!obj) {
            throw new PassportError('noObject', objectId);
        }
        if (obj.type === 'state') {
            for (const parent of parents.slice(1)) {
                const type = (await this.host.getObject(parent))?.type;
                if (type === 'device' || type === 'channel') {
                    return parent;
                }
            }
        }
        return objectId;
    }

    /** An object belongs to one passport only */
    private assertFree(passports: Map<string, Passport>, id: string, objectId: string, keys: string[]): void {
        for (const [otherId, other] of passports) {
            if (
                otherId !== id &&
                (other.links.some(link => link.id === objectId) ||
                    other.identifiers.some(item => keys.includes(keyOf(item))))
            ) {
                throw new PassportError('taken', other.manual.name || nameText(other.detected?.name) || otherId);
            }
        }
    }

    /** Assigns an object by hand */
    private async attach(
        passport: Passport,
        id: string,
        selected: string,
        { passports, world }: { passports: Map<string, Passport>; world: World },
    ): Promise<void> {
        const objectId = await this.wholeDevice(selected, world);
        const device = world.devices.get(objectId);
        const keys = (device?.identifiers || []).map(keyOf);
        this.assertFree(passports, id, objectId, keys);
        if (!passport.links.some(link => link.id === objectId)) {
            const now = this.host.now();
            passport.links = [
                ...passport.links,
                { id: objectId, manual: true, ids: keys, since: now, targets: world.aliases.get(objectId) },
            ];
            passport.ignore = passport.ignore.filter(item => item !== objectId);
            learn(passport, device?.identifiers || []);
            addEvent(passport, { ts: now, type: 'linked', id: objectId });
            this.detect(passport, world);
        }
    }

    private async link(id: string, objectId: string): Promise<{ id: string }> {
        const scanned = await this.scanAll();
        const passport = scanned.passports.get(id);
        if (!passport) {
            throw new PassportError('notFound', id);
        }
        await this.attach(passport, id, objectId, scanned);
        await this.store(id, passport);
        return { id };
    }

    private unlink(passport: Passport, objectId: string): void {
        const link = this.findLink(passport, objectId);
        forget(passport, link);
        passport.links = passport.links.filter(item => item !== link);
        passport.ignore = [...passport.ignore.filter(item => item !== objectId), objectId];
        addEvent(passport, { ts: this.host.now(), type: 'unlinked', id: objectId });
    }

    private findLink(passport: Passport, objectId: string): PassportLink {
        const link = passport.links.find(item => item.id === objectId);
        if (!link) {
            throw new PassportError('notFound', objectId);
        }
        return link;
    }

    /** The device has another address, but it is the same one, e.g. after a repair */
    private confirm(passport: Passport, objectId: string): void {
        const link = this.findLink(passport, objectId);
        if (!link.exchange) {
            throw new PassportError('noExchange', objectId);
        }
        forget(passport, link);
        learn(passport, link.exchange);
        link.ids = link.exchange.map(keyOf);
        delete link.exchange;
        addEvent(passport, { ts: this.host.now(), type: 'confirmed', id: objectId });
    }

    /**
     * Another device is in its place: it gets a passport of its own that refers to this one
     *
     * @param id the passport of the old device
     * @param objectId the old device
     * @param nextId the new device, if it has another object than the old one
     */
    private async replace(id: string, objectId: string, nextId: string): Promise<{ id: string }> {
        const { passports, world } = await this.scanAll();
        const old = passports.get(id);
        if (!old) {
            throw new PassportError('notFound', id);
        }
        const link = this.findLink(old, objectId);
        const nextObject = nextId ? await this.wholeDevice(nextId, world) : objectId;
        const isOther = nextObject !== objectId;
        const identifiers = (!isOther && link.exchange) || world.devices.get(nextObject)?.identifiers || [];
        if (identifiers.some(item => old.identifiers.some(known => keyOf(known) === keyOf(item)))) {
            throw new PassportError('sameDevice', nextObject);
        }
        if (isOther) {
            this.assertFree(passports, '', nextObject, identifiers.map(keyOf));
        }
        const now = this.host.now();
        // what is only known by its ID, e.g. an alias, belongs to the place and not to the device. The old device keeps
        // its passport as long as its object exists
        const moved = old.links.filter(item => (item === link ? !isOther : !item.ids.length));
        const nextPassport = randomUUID();
        const { name, place, batteryType, batteryCount } = old.manual;
        const next: Passport = {
            created: now,
            identifiers: [],
            links: [
                ...(isOther ? [{ id: nextObject, manual: true, ids: identifiers.map(keyOf), since: now }] : []),
                ...moved.map(item => ({
                    id: item.id,
                    manual: item.manual,
                    targets: item.targets,
                    ids: item === link ? identifiers.map(keyOf) : [],
                    since: now,
                })),
            ],
            ignore: [],
            history: [{ ts: now, type: 'created', id: nextObject }],
            manual: { name, place, batteryType, batteryCount },
            log: [],
            invoices: [],
            replaces: id,
        };
        learn(next, identifiers);
        this.detect(next, world);
        old.links = old.links.filter(item => !moved.includes(item));
        old.replacedBy = nextPassport;
        addEvent(old, { ts: now, type: 'replaced', id: nextObject });
        // the new one first: if the second step fails, nothing is lost
        await this.store(nextPassport, next);
        await this.store(id, old);
        return { id: nextPassport };
    }

    private addLog(passport: Passport, params: Record<string, any>, user: string): void {
        const type = params.type === 'battery' ? 'battery' : 'maintenance';
        const date = toDate(params.date) || new Date(this.host.now()).toISOString().slice(0, 10);
        const text = String(params.text ?? '')
            .trim()
            .slice(0, MAX_NOTES);
        const entry: LogEntry = { id: randomUUID(), type, date, text, user: user.replace(/^system\.user\./, '') };
        passport.log = [...passport.log, entry]
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
            .slice(0, MAX_LOG);
    }

    private async addInvoice(id: string, params: Record<string, any>): Promise<{ id: string }> {
        const passport = await this.get(id);
        const name = String(params.name ?? '')
            .replace(/^.*[\\/]/, '')
            .trim()
            .slice(-MAX_TEXT);
        const extension = name.match(FILE_TYPES)?.[0].toLowerCase();
        if (!extension) {
            throw new PassportError('fileType');
        }
        const data = Buffer.from(String(params.data ?? ''), 'base64');
        if (!data.length || data.length > MAX_FILE) {
            throw new PassportError('fileSize');
        }
        const file = `${randomUUID()}${extension}`;
        await this.host.writeFile(`${id}/${file}`, data);
        passport.invoices = [...passport.invoices, { file, name, size: data.length }];
        await this.store(id, passport);
        return { id };
    }

    private async findInvoice(id: string, file: string): Promise<{ passport: Passport; invoice: Invoice }> {
        const passport = await this.get(id);
        const invoice = passport.invoices.find(item => item.file === file);
        if (!invoice) {
            throw new PassportError('notFound', file);
        }
        return { passport, invoice };
    }

    private async getInvoice(id: string, file: string): Promise<{ name: string; data: string }> {
        const { invoice } = await this.findInvoice(id, file);
        return { name: invoice.name, data: (await this.host.readFile(`${id}/${file}`)).toString('base64') };
    }

    private async deleteInvoice(id: string, file: string): Promise<{ id: string }> {
        const { passport, invoice } = await this.findInvoice(id, file);
        await this.host.deleteFile(`${id}/${file}`);
        passport.invoices = passport.invoices.filter(item => item !== invoice);
        await this.store(id, passport);
        return { id };
    }
}
