/**
 * Sensor values with fallback sources (#782): `devices.<n>.fallback.<name>.value` shows the value of the first source
 * that can be used, see `fallbackSelector.ts` for the choice. The configuration is in `native` of the channel.
 *
 * Next to the value there are `sourceId`, `sourceTs`, `status`, `reason` and `lastSwitch`. If no source can be used, the
 * value is `null` with a bad quality: no substitute, and no old value with a new timestamp.
 */
import {
    FallbackSelector,
    type FallbackSource,
    type Report,
    type Selection,
    type SourceProblem,
} from './fallbackSelector';
import { fallbackHealth, type FallbackHealthInput, type HealthFinding } from './fallbackHealth';

export type FallbackStatus = 'ok' | 'fallback' | 'unavailable' | 'error';

export interface FallbackConfig {
    /** The preferred source first */
    sources: FallbackSource[];
    /** How long a better source must be valid before it takes over again */
    recoveryMs: number;
    /** Unit of the value and of all sources that have one */
    unit?: string;
    role?: string;
}

/** Why a configuration is not accepted; `id` is the source it is about */
export type ConfigErrorCode =
    | 'noName'
    | 'noSources'
    | 'invalid'
    | 'duplicate'
    | 'notFound'
    | 'notNumber'
    | 'actuator'
    | 'unit'
    | 'circular'
    | 'permission';

export class ConfigError extends Error {
    constructor(
        readonly code: ConfigErrorCode,
        readonly id = '',
    ) {
        super(id ? `${id}: ${code}` : code);
    }
}

/** What this module needs of the adapter. With `user` the rights of this user are checked, and the call may throw */
export interface FallbackHost {
    namespace: string;
    log: Pick<ioBroker.Logger, 'info' | 'warn' | 'error' | 'debug'>;
    now: () => number;
    setTimeout: (callback: () => void, ms: number) => unknown;
    clearTimeout: (timer: unknown) => void;
    getObject: (id: string, user?: string) => Promise<ioBroker.Object | null | undefined>;
    getState: (id: string, user?: string) => Promise<ioBroker.State | null | undefined>;
    /** The channels directly in `<namespace>.fallback` */
    listChannels: () => Promise<Record<string, ioBroker.Object>>;
    setObject: (id: string, obj: ioBroker.SettableObject) => Promise<unknown>;
    /** Deletes the object and everything in it */
    delObject: (id: string) => Promise<unknown>;
    setState: (id: string, state: ioBroker.SettableState) => Promise<unknown>;
    subscribe: (id: string) => Promise<unknown>;
    unsubscribe: (id: string) => Promise<unknown>;
    mayWriteObjects: (user: string) => Promise<boolean>;
}

export interface SaveRequest {
    /** ID of the sensor to change; left out for a new one */
    id?: string;
    name: string;
    config: FallbackConfig;
}

/** General problem, see the quality codes of ioBroker */
const QUALITY_BAD = 0x01;
const MAX_SOURCES = 10;
const MAX_ALIAS_DEPTH = 10;
/** A timer cannot be longer */
const MAX_TIMEOUT = 0x7fffffff;
const DAY = 24 * 3_600_000;

type Names = Record<ioBroker.Languages, string>;

const STATUS_NAMES: Record<string, Names> = {
    sourceId: {
        en: 'ID of the active source',
        de: 'ID der aktiven Quelle',
        ru: 'ID активного источника',
        pt: 'ID da fonte ativa',
        nl: 'ID van de actieve bron',
        fr: 'ID de la source active',
        it: 'ID della fonte attiva',
        es: 'ID de la fuente activa',
        pl: 'ID aktywnego źródła',
        uk: 'ID активного джерела',
        'zh-cn': '当前来源的 ID',
    },
    sourceTs: {
        en: 'Last report of the active source',
        de: 'Letzte Meldung der aktiven Quelle',
        ru: 'Последнее сообщение активного источника',
        pt: 'Último relatório da fonte ativa',
        nl: 'Laatste melding van de actieve bron',
        fr: 'Dernier message de la source active',
        it: 'Ultima segnalazione della fonte attiva',
        es: 'Último informe de la fuente activa',
        pl: 'Ostatni komunikat aktywnego źródła',
        uk: 'Останнє повідомлення активного джерела',
        'zh-cn': '当前来源的最后报告',
    },
    status: {
        en: 'Status',
        de: 'Status',
        ru: 'Статус',
        pt: 'Estado',
        nl: 'Status',
        fr: 'État',
        it: 'Stato',
        es: 'Estado',
        pl: 'Status',
        uk: 'Статус',
        'zh-cn': '状态',
    },
    reason: {
        en: 'Why better sources are not used',
        de: 'Warum bessere Quellen nicht verwendet werden',
        ru: 'Почему лучшие источники не используются',
        pt: 'Porque não são usadas fontes melhores',
        nl: 'Waarom betere bronnen niet worden gebruikt',
        fr: 'Pourquoi de meilleures sources ne sont pas utilisées',
        it: 'Perché le fonti migliori non vengono usate',
        es: 'Por qué no se usan fuentes mejores',
        pl: 'Dlaczego lepsze źródła nie są używane',
        uk: 'Чому кращі джерела не використовуються',
        'zh-cn': '未使用更优来源的原因',
    },
    lastSwitch: {
        en: 'Last change of the source',
        de: 'Letzter Wechsel der Quelle',
        ru: 'Последняя смена источника',
        pt: 'Última mudança de fonte',
        nl: 'Laatste wisseling van bron',
        fr: 'Dernier changement de source',
        it: 'Ultimo cambio di fonte',
        es: 'Último cambio de fuente',
        pl: 'Ostatnia zmiana źródła',
        uk: 'Остання зміна джерела',
        'zh-cn': '上次来源切换',
    },
};

const STATUS_COMMON: Record<string, Partial<ioBroker.StateCommon> & { type: ioBroker.CommonType; role: string }> = {
    sourceId: { type: 'string', role: 'text' },
    sourceTs: { type: 'number', role: 'value.time' },
    status: {
        type: 'string',
        role: 'text',
        states: { ok: 'ok', fallback: 'fallback', unavailable: 'unavailable', error: 'error' },
    },
    reason: { type: 'string', role: 'text' },
    lastSwitch: { type: 'string', role: 'json' },
};

/** `0`, `'false'` and an empty text mean "not connected", as in `waitForReady()` of the javascript adapter */
function isConnected(value: ioBroker.StateValue | undefined): boolean {
    return typeof value === 'string' ? !!value && value !== 'false' && value !== '0' : !!value;
}

const isTime = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isLimit = (value: unknown): boolean =>
    value === undefined || (typeof value === 'number' && Number.isFinite(value));

/** The state an alias reads, or null if the object is no alias */
function aliasTarget(obj: ioBroker.Object | null | undefined): string | null {
    const id = (obj?.common as ioBroker.StateCommon | undefined)?.alias?.id;
    return (typeof id === 'string' ? id : id?.read) || null;
}

/** Everybody may read an object without own rights */
const readableByAll = (acl: Partial<ioBroker.StateACL> | undefined): boolean =>
    ((acl?.object ?? 0x664) & 0x004) !== 0 && ((acl?.state ?? 0x664) & 0x004) !== 0;

/**
 * The rights for the value and for the names of its sources: who may not read a source, must not read it here
 *
 * @param sources the objects of the sources
 * @returns null if everybody may read all sources
 */
export function deriveAcl(sources: (ioBroker.Object | null | undefined)[]): ioBroker.StateACL | null {
    const restricted = sources
        .map(obj => obj?.acl as ioBroker.StateACL | undefined)
        .filter((acl): acl is ioBroker.StateACL => !!acl && !readableByAll(acl));
    if (!restricted.length) {
        return null;
    }
    const { owner, ownerGroup } = restricted[0];
    if (restricted.some(acl => acl.owner !== owner || acl.ownerGroup !== ownerGroup)) {
        // nobody but the administrator surely may read all of them
        return { object: 0x600, state: 0x600, owner: 'system.user.admin', ownerGroup: 'system.group.administrator' };
    }
    return {
        object: restricted.reduce((mode, acl) => mode & (acl.object ?? 0x664), 0x664),
        state: restricted.reduce((mode, acl) => mode & (acl.state ?? 0x664), 0x664),
        owner,
        ownerGroup,
    };
}

/** A sensor while the adapter runs */
interface Sensor {
    id: string;
    name: ioBroker.StringOrTranslated;
    config: FallbackConfig;
    selector: FallbackSelector | null;
    /** Everything it is subscribed to, and what to do with a new value */
    states: Map<string, ((state: ioBroker.State | null | undefined) => void)[]>;
    /** The objects its sources depend on, with the parts that matter */
    objects: Map<string, string>;
    /** Block reasons of each source by where they come from */
    blocks: Map<string, SourceProblem | null>[];
    ready: boolean;
    timer: unknown;
    active: number;
    /** What was written last */
    value: { val: unknown; ts: number | null } | null;
    status: FallbackStatus | null;
    /** Since when it has this status */
    since: number;
    reason: string | null;
    /** When the source changed in the last 24 hours */
    switches: number[];
}

export class FallbackSensors {
    private readonly root: string;
    private readonly sensors = new Map<string, Sensor>();
    private readonly subscriptions = new Map<string, number>();
    /** Changes of the configuration are done one after the other */
    private queue: Promise<unknown> = Promise.resolve();
    private closed = false;

    constructor(private readonly host: FallbackHost) {
        this.root = `${host.namespace}.fallback.`;
    }

    /** Starts all sensors */
    start(): Promise<void> {
        return this.exclusive(async () => {
            for (const [id, obj] of Object.entries(await this.host.listChannels())) {
                if (this.isSensor(id)) {
                    await this.run(id, obj);
                }
            }
        });
    }

    close(): void {
        this.closed = true;
        for (const sensor of this.sensors.values()) {
            this.stopTimer(sensor);
        }
    }

    onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        for (const sensor of this.sensors.values()) {
            const handlers = sensor.states.get(id);
            if (handlers) {
                handlers.forEach(handler => handler(state));
                this.publish(sensor);
            }
        }
    }

    onObjectChange(id: string, obj: ioBroker.Object | null | undefined): void {
        if (this.isSensor(id)) {
            const known = this.sensors.get(id);
            if (!obj && !known) {
                return;
            }
            if (obj && known && JSON.stringify(known.config) === JSON.stringify(obj.native)) {
                known.name = obj.common?.name || known.name;
                return;
            }
            void this.exclusive(async () => {
                // what is stored now counts, not what it was when the change was announced
                const current = await this.host.getObject(id);
                if (!current) {
                    await this.stop(id);
                } else if (JSON.stringify(this.sensors.get(id)?.config) !== JSON.stringify(current.native)) {
                    await this.run(id, current);
                }
            });
            return;
        }
        for (const sensor of this.sensors.values()) {
            const known = sensor.objects.get(id);
            if (known !== undefined && known !== this.signature(obj)) {
                void this.exclusive(async () => {
                    const current = await this.host.getObject(sensor.id);
                    if (current) {
                        await this.run(sensor.id, current);
                    }
                });
            }
        }
    }

    /**
     * Creates or changes a sensor
     *
     * @param request what the user has entered
     * @param user the user who asks for it; without one no rights are checked
     * @returns ID of the channel
     */
    save(request: SaveRequest, user?: string): Promise<string> {
        return this.exclusive(async () => {
            await this.checkWriteRight(user);
            const name = String(request?.name ?? '').trim();
            if (!name) {
                throw new ConfigError('noName');
            }
            if (request.id && !this.isSensor(request.id)) {
                throw new ConfigError('notFound', request.id);
            }
            const id = request.id || (await this.freeId(name));
            const config = await this.validate(id, request.config, user);
            const existing = await this.host.getObject(id);
            await this.host.setObject(id, {
                ...existing,
                type: 'channel',
                common: { ...existing?.common, name },
                native: config,
            } as ioBroker.SettableObject);
            await this.run(id, (await this.host.getObject(id))!);
            return id;
        });
    }

    delete(id: string, user?: string): Promise<void> {
        return this.exclusive(async () => {
            await this.checkWriteRight(user);
            if (!this.isSensor(id) || !(await this.host.getObject(id, user))) {
                throw new ConfigError('notFound', id);
            }
            await this.stop(id);
            await this.host.delObject(id);
        });
    }

    /** What the system health of admin shows */
    health(): HealthFinding[] {
        const now = this.host.now();
        return fallbackHealth(
            [...this.sensors.values()].map((sensor): FallbackHealthInput => {
                sensor.switches = sensor.switches.filter(ts => ts > now - DAY);
                return {
                    id: sensor.id,
                    name: sensor.name,
                    status: sensor.status,
                    sinceMs: now - sensor.since,
                    reason: sensor.reason || '',
                    switches: sensor.switches.length,
                };
            }),
        );
    }

    private isSensor(id: string): boolean {
        return typeof id === 'string' && id.startsWith(this.root) && !!id.slice(this.root.length).match(/^[^.]+$/);
    }

    private exclusive<T>(action: () => Promise<T>): Promise<T> {
        const result = this.queue.then(action);
        this.queue = result.catch((e: unknown) => {
            if (!(e instanceof ConfigError)) {
                this.host.log.error(`Sensor with fallback: ${e as Error}`);
            }
        });
        return result;
    }

    private async checkWriteRight(user: string | undefined): Promise<void> {
        if (user && !(await this.host.mayWriteObjects(user))) {
            throw new ConfigError('permission');
        }
    }

    private async freeId(name: string): Promise<string> {
        const base = `${this.root}${name.replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'sensor'}`;
        let id = base;
        for (let i = 2; await this.host.getObject(id); i++) {
            id = `${base}_${i}`;
        }
        return id;
    }

    /** Checks what was entered; the result has only the known fields */
    private async validate(sensorId: string, raw: FallbackConfig, user?: string): Promise<FallbackConfig> {
        if (!Array.isArray(raw?.sources) || raw.sources.length < 2) {
            throw new ConfigError('noSources');
        }
        if (raw.sources.length > MAX_SOURCES || !isTime(raw.recoveryMs)) {
            throw new ConfigError('invalid');
        }
        const sources: FallbackSource[] = [];
        const targets = new Set<string>();
        let unit = String(raw.unit ?? '').trim();
        let role = '';
        for (const source of raw.sources) {
            const { id, maxAgeMs, min, max, connectionId, connectionInverted } = source || {};
            if (typeof id !== 'string' || !id) {
                throw new ConfigError('invalid');
            }
            if (!isTime(maxAgeMs ?? 0) || !isLimit(min) || !isLimit(max) || (min ?? -Infinity) > (max ?? Infinity)) {
                throw new ConfigError('invalid', id);
            }
            const obj = await this.read(id, user);
            const common = obj.common as ioBroker.StateCommon;
            if (obj.type !== 'state' || (common.type && common.type !== 'number' && common.type !== 'mixed')) {
                throw new ConfigError('notNumber', id);
            }
            if (/^(level|switch|button)(\.|$)/.test(common.role || '')) {
                throw new ConfigError('actuator', id);
            }
            unit ||= common.unit || '';
            if (common.unit && common.unit !== unit) {
                throw new ConfigError('unit', id);
            }
            role ||= common.role?.startsWith('value') ? common.role : '';
            if (await this.dependsOn(id, sensorId)) {
                throw new ConfigError('circular', id);
            }
            const target = await this.realId(id);
            if (targets.has(target)) {
                // the same sensor twice, e.g. a state and its alias
                throw new ConfigError('duplicate', id);
            }
            targets.add(target);
            if (connectionId) {
                await this.read(connectionId, user);
            }
            sources.push({
                id,
                ...(maxAgeMs ? { maxAgeMs } : undefined),
                ...(min !== undefined ? { min } : undefined),
                ...(max !== undefined ? { max } : undefined),
                ...(connectionId ? { connectionId, connectionInverted: !!connectionInverted } : undefined),
            });
        }
        return { sources, recoveryMs: raw.recoveryMs, unit, role: raw.role || role || 'value' };
    }

    /** The object of a state that this user may read, too */
    private async read(id: string, user: string | undefined): Promise<ioBroker.Object> {
        let obj: ioBroker.Object | null | undefined;
        try {
            obj = await this.host.getObject(id, user);
            if (obj && user) {
                await this.host.getState(id, user);
            }
        } catch {
            throw new ConfigError('permission', id);
        }
        if (!obj) {
            throw new ConfigError('notFound', id);
        }
        return obj;
    }

    /** Whether the value of a state comes from this sensor, over aliases and other sensors */
    private async dependsOn(id: string, sensorId: string, seen = new Set<string>()): Promise<boolean> {
        if (id === sensorId || id.startsWith(`${sensorId}.`)) {
            return true;
        }
        if (seen.has(id)) {
            return false;
        }
        seen.add(id);
        const next: string[] = [];
        if (id.startsWith(this.root)) {
            const channel = await this.host.getObject(this.root + id.slice(this.root.length).split('.')[0]);
            next.push(...((channel?.native as FallbackConfig | undefined)?.sources || []).map(source => source.id));
        } else {
            const target = aliasTarget(await this.host.getObject(id));
            if (target) {
                next.push(target);
            }
        }
        for (const target of next) {
            if (await this.dependsOn(target, sensorId, seen)) {
                return true;
            }
        }
        return false;
    }

    /** The state behind an alias */
    private async realId(id: string, objects?: Map<string, string>): Promise<string> {
        for (let i = 0; i < MAX_ALIAS_DEPTH; i++) {
            const obj = await this.host.getObject(id);
            objects?.set(id, this.signature(obj));
            const target = aliasTarget(obj);
            if (!target || target === id) {
                break;
            }
            id = target;
        }
        return id;
    }

    /** The parts of an object that a sensor depends on */
    private signature(obj: ioBroker.Object | null | undefined): string {
        if (!obj) {
            return '';
        }
        const { type, unit, alias, mode } = (obj.common || {}) as ioBroker.StateCommon & { mode?: string };
        return JSON.stringify([obj.type, type, unit, alias?.id, mode, obj.acl]);
    }

    private async run(id: string, obj: ioBroker.Object): Promise<void> {
        const active = this.sensors.get(id)?.active;
        const switches = this.sensors.get(id)?.switches || [];
        await this.stop(id);
        if (this.closed) {
            return;
        }
        const config = obj.native as FallbackConfig;
        const [valueState, statusState, sourceState] = await Promise.all(
            ['value', 'status', 'sourceId'].map(name => this.host.getState(`${id}.${name}`)),
        );
        const sensor: Sensor = {
            id,
            name: obj.common?.name || id,
            config,
            selector: null,
            states: new Map(),
            objects: new Map(),
            blocks: [],
            ready: false,
            timer: null,
            active: active ?? (config.sources || []).findIndex?.(source => source.id === sourceState?.val) ?? -1,
            value: valueState ? { val: valueState.val, ts: valueState.val === null ? null : valueState.ts } : null,
            status: (statusState?.val as FallbackStatus) || null,
            since: statusState?.lc || this.host.now(),
            reason: null,
            switches,
        };
        this.sensors.set(id, sensor);
        try {
            // it could have been changed by hand
            await this.validate(id, config).catch(async (e: unknown) => {
                // a source that is gone for now or has another unit is a problem of this source only
                if (!(e instanceof ConfigError) || (e.code !== 'notFound' && e.code !== 'unit')) {
                    throw e;
                }
                for (const source of config.sources) {
                    if (await this.dependsOn(source.id, id)) {
                        throw new ConfigError('circular', source.id);
                    }
                }
            });
        } catch (e: unknown) {
            const text = e instanceof ConfigError ? e.message : String(e);
            this.host.log.error(`${id}: the configuration is invalid: ${text}`);
            await this.createStates(sensor, []);
            sensor.active = -1;
            this.write(sensor, 'error', text, null);
            return;
        }

        sensor.selector = new FallbackSelector(config.sources, config.recoveryMs, sensor.active);
        const objects = await Promise.all(config.sources.map(source => this.host.getObject(source.id)));
        await this.createStates(sensor, objects);
        for (let index = 0; index < config.sources.length; index++) {
            await this.watchSource(sensor, index, objects[index]);
        }
        // first subscribe, then read: nothing is missed in between
        await Promise.all([...sensor.states.keys()].map(stateId => this.subscribe(stateId)));
        await Promise.all(
            [...sensor.states].map(async ([stateId, handlers]) => {
                const seen = this.watchReads(sensor, stateId);
                try {
                    const state = await this.host.getState(stateId);
                    if (!seen()) {
                        handlers.forEach(handler => handler(state));
                    }
                } catch (e: unknown) {
                    this.host.log.warn(`${id}: cannot read ${stateId}: ${e as Error}`);
                }
            }),
        );
        sensor.ready = true;
        this.publish(sensor);
    }

    /** Whether a change of the state came while it was read: then the change is newer */
    private watchReads(sensor: Sensor, stateId: string): () => boolean {
        let changed = false;
        sensor.states.get(stateId)!.push(() => (changed = true));
        return () => {
            sensor.states.get(stateId)?.pop();
            return changed;
        };
    }

    private async watchSource(sensor: Sensor, index: number, obj: ioBroker.Object | null | undefined): Promise<void> {
        const source = sensor.config.sources[index];
        const blocks = new Map<string, SourceProblem | null>();
        sensor.blocks[index] = blocks;
        const block = (from: string, reason: SourceProblem | null): void => {
            blocks.set(from, reason);
            const reasons = [...blocks.values()].filter(problem => problem !== null);
            sensor.selector?.block(index, reasons[0] ?? null, this.host.now());
        };
        const watch = (id: string, handler: (state: ioBroker.State | null | undefined) => void): void => {
            sensor.states.set(id, [...(sensor.states.get(id) || []), handler]);
        };

        const real = await this.realId(source.id, sensor.objects);
        const unit = (obj?.common as ioBroker.StateCommon | undefined)?.unit;
        block('object', !obj ? 'missing' : unit && unit !== sensor.config.unit ? 'unit' : null);

        const [adapter, number] = real.split('.');
        const instance = `${adapter}.${number}`;
        if (/^\d+$/.test(number) && instance !== this.host.namespace) {
            const instanceId = `system.adapter.${instance}`;
            const instanceObj = await this.host.getObject(instanceId);
            sensor.objects.set(instanceId, this.signature(instanceObj));
            // others run only for a moment, so nothing can be told from that
            if ((instanceObj?.common as { mode?: string } | undefined)?.mode === 'daemon') {
                block('alive', 'notRunning');
                watch(`${instanceId}.alive`, state => block('alive', state?.val ? null : 'notRunning'));
                if (await this.host.getObject(`${instance}.info.connection`)) {
                    watch(`${instance}.info.connection`, state =>
                        block('connection', isConnected(state?.val) ? null : 'notConnected'),
                    );
                }
            }
        }
        if (source.connectionId) {
            watch(source.connectionId, state =>
                // a device that never told it is not blocked
                block(
                    'device',
                    state?.val === null ||
                        state?.val === undefined ||
                        isConnected(state.val) !== !!source.connectionInverted
                        ? null
                        : 'notConnected',
                ),
            );
        }
        watch(source.id, state => sensor.selector?.report(index, (state as Report) || null, this.host.now()));
    }

    private async stop(id: string): Promise<void> {
        const sensor = this.sensors.get(id);
        if (sensor) {
            this.sensors.delete(id);
            sensor.ready = false;
            this.stopTimer(sensor);
            await Promise.all([...sensor.states.keys()].map(stateId => this.unsubscribe(stateId)));
        }
    }

    private stopTimer(sensor: Sensor): void {
        if (sensor.timer !== null) {
            this.host.clearTimeout(sensor.timer);
            sensor.timer = null;
        }
    }

    private async subscribe(id: string): Promise<void> {
        const count = this.subscriptions.get(id) || 0;
        this.subscriptions.set(id, count + 1);
        if (!count) {
            await this.host.subscribe(id);
        }
    }

    private async unsubscribe(id: string): Promise<void> {
        const count = this.subscriptions.get(id) || 0;
        if (count > 1) {
            this.subscriptions.set(id, count - 1);
        } else if (count) {
            this.subscriptions.delete(id);
            await this.host.unsubscribe(id);
        }
    }

    private async createStates(sensor: Sensor, sources: (ioBroker.Object | null | undefined)[]): Promise<void> {
        const acl = deriveAcl(sources);
        const update = async (id: string, obj: { type: string; common: object; native?: object }): Promise<void> => {
            const existing = await this.host.getObject(id);
            // rights that were made stricter by hand stay
            const own = existing?.acl as ioBroker.StateACL | undefined;
            const rights = acl
                ? { ...acl, object: acl.object & (own?.object ?? 0x664), state: acl.state & (own?.state ?? 0x664) }
                : own;
            const next = {
                ...existing,
                ...obj,
                // e.g. the settings for the history stay
                common: { ...existing?.common, ...obj.common },
                native: obj.native || existing?.native || {},
                ...(rights ? { acl: rights } : undefined),
            };
            if (JSON.stringify(existing) !== JSON.stringify(next)) {
                await this.host.setObject(id, next as unknown as ioBroker.SettableObject);
            }
        };

        if (acl) {
            await update(sensor.id, { type: 'channel', common: { name: sensor.name }, native: sensor.config });
        }
        await update(`${sensor.id}.value`, {
            type: 'state',
            common: {
                name: sensor.name,
                type: 'number',
                role: sensor.config.role || 'value',
                ...(sensor.config.unit ? { unit: sensor.config.unit } : undefined),
                read: true,
                write: false,
            },
        });
        for (const [name, common] of Object.entries(STATUS_COMMON)) {
            await update(`${sensor.id}.${name}`, {
                type: 'state',
                common: { ...common, name: STATUS_NAMES[name], read: true, write: false },
            });
        }
    }

    /** Chooses the source and writes what has changed */
    private publish(sensor: Sensor): void {
        if (!sensor.ready || !sensor.selector || this.closed) {
            return;
        }
        this.stopTimer(sensor);
        const now = this.host.now();
        const selection = sensor.selector.select(now);
        const better = selection.active < 0 ? selection.states : selection.states.slice(0, selection.active);
        const reason = better.map((state, index) => `${sensor.config.sources[index].id}: ${state}`).join('; ');
        const status = selection.active < 0 ? 'unavailable' : selection.active ? 'fallback' : 'ok';
        this.write(sensor, status, reason, selection);
        if (selection.checkAt !== null) {
            sensor.timer = this.host.setTimeout(
                () => {
                    sensor.timer = null;
                    this.publish(sensor);
                },
                Math.min(Math.max(selection.checkAt - now, 0), MAX_TIMEOUT),
            );
        }
    }

    private write(sensor: Sensor, status: FallbackStatus, reason: string, selection: Selection | null): void {
        const { host } = this;
        const now = host.now();
        const set = (name: string, state: ioBroker.SettableState): void => {
            host.setState(`${sensor.id}.${name}`, { ...state, ack: true }).catch((e: unknown) =>
                host.log.error(`Cannot write ${sensor.id}.${name}: ${e as Error}`),
            );
        };
        const active = selection?.active ?? -1;
        const report = selection?.report;
        const source = (index: number): string => sensor.config.sources?.[index]?.id || '';
        const switched = active !== sensor.active;
        const first = sensor.reason === null;

        if (report) {
            const val = report.val as number;
            if (!sensor.value || sensor.value.val !== val || sensor.value.ts !== report.ts) {
                sensor.value = { val, ts: report.ts };
                set('value', { val, ts: report.ts, q: 0 });
                set('sourceTs', { val: report.ts });
            }
        } else if (!sensor.value || sensor.value.val !== null) {
            sensor.value = { val: null, ts: null };
            set('value', { val: null, q: QUALITY_BAD });
            set('sourceTs', { val: null });
        }
        if (switched || first) {
            set('sourceId', { val: source(active) });
        }
        if (switched) {
            const from = sensor.active;
            // why the source before is not used anymore; a better one has recovered if that one still works
            const why = from < 0 ? 'available' : (selection?.states[from] ?? (active < 0 ? 'error' : 'recovered'));
            sensor.active = active;
            sensor.switches = [...sensor.switches.filter(ts => ts > now - DAY), now];
            set('lastSwitch', {
                val: JSON.stringify({ ts: now, from: source(from), to: source(active), reason: why }),
            });
            host.log.info(`${sensor.id}: ${source(from) || 'no source'} → ${source(active) || 'no source'} (${why})`);
        }
        if (status !== sensor.status) {
            sensor.status = status;
            sensor.since = now;
            set('status', { val: status });
            if (status === 'unavailable') {
                host.log.warn(`${sensor.id}: no source can be used: ${reason}`);
            }
        }
        if (reason !== sensor.reason) {
            sensor.reason = reason;
            set('reason', { val: reason });
        }
    }
}
