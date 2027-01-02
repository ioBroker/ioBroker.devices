import { readFileSync } from 'node:fs';
import { Adapter, type AdapterOptions } from '@iobroker/adapter-core';
import DevicesWidgetsManagement from './lib/WidgetsManagement';
import DevicesDeviceManagement from './lib/DeviceManagement';
import type { NewDevices } from './lib/deviceVisibility';
import { ConfigError, FallbackSensors, type SaveRequest } from './lib/fallbackSensors';
import { ADMIN_ACL, DevicePassports, PassportError } from './lib/passports';

/** Uploaded with the first start, so it can be chosen as a picture */
const LOGO = 'ioBrokerLogo.png';

export default class DevicesAdapter extends Adapter {
    private widgetsManagement: DevicesWidgetsManagement | null = null;
    private deviceManagement: DevicesDeviceManagement | null = null;
    private fallbackSensors: FallbackSensors | null = null;
    private passports: DevicePassports | null = null;
    public language: ioBroker.Languages = 'en';

    public constructor(options: Partial<AdapterOptions> = {}) {
        super({
            ...options,
            name: 'devices',
            objectChange: (id: string, obj: ioBroker.Object | null | undefined): void => {
                this.widgetsManagement?.objectChange(id, obj);
                this.fallbackSensors?.onObjectChange(id, obj);
                this.passports?.onObjectChange(id, obj);
            },
            stateChange: (id: string, state: ioBroker.State | null | undefined): void => {
                this.fallbackSensors?.onStateChange(id, state);
                this.passports?.onStateChange(id, state);
            },
            message: (obj: ioBroker.Message): void => this.onOwnMessage(obj),
            ready: () => this.main(),
            unload: cb => this.unload(cb),
            install: () => this.onInstall(),
        });
    }

    private createFallbackSensors(): FallbackSensors {
        const as = (user?: string): { user?: ioBroker.ObjectIDs.User } =>
            user ? { user: user as ioBroker.ObjectIDs.User } : {};
        return new FallbackSensors({
            namespace: this.namespace,
            log: this.log,
            now: () => Date.now(),
            setTimeout: (callback, ms) => this.setTimeout(callback, ms),
            clearTimeout: timer => this.clearTimeout(timer as ioBroker.Timeout),
            getObject: (id, user) => this.getForeignObjectAsync(id, as(user)),
            getState: (id, user) => this.getForeignStateAsync(id, as(user)),
            listChannels: () => this.getForeignObjectsAsync(`${this.namespace}.fallback.*`, 'channel'),
            setObject: (id, obj) => this.setForeignObjectAsync(id, obj),
            delObject: id => this.delForeignObjectAsync(id, { recursive: true }),
            setState: (id, state) => this.setForeignStateAsync(id, state),
            subscribe: id => this.subscribeForeignStatesAsync(id),
            unsubscribe: id => this.unsubscribeForeignStatesAsync(id),
            mayWriteObjects: user => this.mayWriteObjects(user),
        });
    }

    private createPassports(): DevicePassports {
        const storage = `${this.namespace}.passportFiles`;
        const { owner, ownerGroup, object } = ADMIN_ACL;
        return new DevicePassports({
            namespace: this.namespace,
            log: this.log,
            now: () => Date.now(),
            setTimeout: (callback, ms) => this.setTimeout(callback, ms),
            clearTimeout: timer => this.clearTimeout(timer as ioBroker.Timeout),
            getObject: id => this.getForeignObjectAsync(id),
            listObjects: async (type, prefix) => {
                const { rows } = await this.getObjectViewAsync('system', type, {
                    startkey: prefix,
                    endkey: `${prefix}\u9999`,
                });
                return Object.fromEntries(rows.filter(row => row.value).map(row => [row.id, row.value]));
            },
            getStates: pattern => this.getForeignStatesAsync(pattern),
            subscribeStates: pattern => this.subscribeForeignStatesAsync(pattern),
            setObject: (id, obj) => this.setForeignObjectAsync(id, obj),
            delObject: id => this.delForeignObjectAsync(id),
            isAdministrator: async user => {
                if (user === owner) {
                    return true;
                }
                const group = await this.getForeignObjectAsync(ownerGroup);
                return !!group?.common?.members?.includes(user as ioBroker.ObjectIDs.User);
            },
            writeFile: async (name, data) => {
                await this.setForeignObjectNotExistsAsync(storage, {
                    type: 'meta',
                    common: { name: 'Files of the device passports', type: 'meta.user' },
                    native: {},
                    acl: { ...ADMIN_ACL },
                });
                // the rights from the first moment on, not afterwards with chmod
                const options = { user: owner, group: ownerGroup, mode: object };
                await this.writeFileAsync(storage, name, data, options);
            },
            readFile: async name => {
                const { file } = await this.readFileAsync(storage, name);
                return Buffer.isBuffer(file) ? file : Buffer.from(file || '');
            },
            deleteFile: async name => {
                if (await this.fileExistsAsync(storage, name)) {
                    await this.delFileAsync(storage, name);
                }
            },
        });
    }

    private async mayWriteObjects(user: string): Promise<boolean> {
        const rights = await this.calculatePermissionsAsync(user, {
            save: { type: 'object', operation: 'write' },
        });
        return !!rights.object?.write;
    }

    /** The devices that are in no room, for those who may put them into one */
    private async getDevicesWithoutRoom(user: string | undefined): Promise<unknown> {
        if (user && !(await this.mayWriteObjects(user))) {
            return { error: 'permission' };
        }
        return this.widgetsManagement!.getDevicesWithoutRoom();
    }

    /**
     * Decide whether the GUI shows new devices by itself, if it is not decided yet. The user can change it in the
     * settings of the start page.
     *
     * @param namespace Instance of this adapter
     * @param isNew Whether the instance was never used
     */
    private async initNewDevices(namespace: string, isNew: () => Promise<boolean>): Promise<void> {
        const id = `${namespace}.config`;
        const config = await this.getForeignObjectAsync(id);
        if (config?.native?.root?.newDevices) {
            return;
        }
        const newDevices: NewDevices = (await isNew()) ? 'show' : 'hide';
        if (config) {
            await this.extendForeignObjectAsync(id, { native: { root: { newDevices } } });
        } else {
            await this.setForeignObjectAsync(id, {
                type: 'channel',
                common: { name: 'Stores the configuration of the GUI' },
                native: { root: { newDevices } },
            });
        }
    }

    /**
     * A new instance shows the devices by itself. One that was there before must not change what it shows: it has
     * settings, the picture that every start uploads, or devices that were switched on for the GUI.
     */
    private async isNewInstance(): Promise<boolean> {
        try {
            const config = await this.getObjectAsync('config');
            if (Object.keys(config?.native || {}).length || (await this.fileExistsAsync(this.namespace, LOGO))) {
                return false;
            }
            const { rows } = await this.getObjectViewAsync('system', 'custom', {});
            return !rows.some(row => (row.value as Record<string, unknown> | null)?.[this.namespace]);
        } catch (e: unknown) {
            this.log.debug(`Cannot check whether this instance is new: ${e as Error}`);
            return false;
        }
    }

    /**
     * The commands of the sensors with fallback sources, of the device passports, of the system health and of the devices
     * without a room. `dm:*` is answered by the widgets manager and the device manager, which listen on their own.
     *
     * @param obj the message
     */
    private onOwnMessage(obj: ioBroker.Message): void {
        const answer = (promise: Promise<unknown>): void => {
            void promise
                .catch((e: unknown) =>
                    e instanceof ConfigError || e instanceof PassportError
                        ? { error: e.code, id: e.id }
                        : { error: 'failed', text: String(e) },
                )
                .then(result => obj.callback && this.sendTo(obj.from, obj.command, result, obj.callback));
        };
        const user = (obj as { user?: string }).user;
        if (obj.command === 'rooms:devicesWithout') {
            answer(this.getDevicesWithoutRoom(user));
            return;
        }
        const sensors = this.fallbackSensors;
        if (!sensors) {
            return;
        }
        if (obj.command === 'fallback:save') {
            answer(sensors.save(obj.message as SaveRequest, user).then(id => ({ id })));
        } else if (obj.command === 'fallback:delete') {
            const { id } = (obj.message || {}) as { id: string };
            answer(sensors.delete(id, user).then(() => ({ id })));
        } else if (obj.command === 'getHealth') {
            answer(Promise.resolve([...sensors.health(), ...(this.passports?.health() || [])]));
        } else if (this.passports && obj.command?.startsWith('passport:')) {
            answer(this.passports.onMessage(obj.command, obj.message, user));
        }
    }

    private async onInstall(noTerminate?: boolean): Promise<void> {
        // DB ist hier nutzbar → bestehendes Objekt anpassen
        const instances = await this.getObjectViewAsync('system', 'instance', {
            startkey: 'system.adapter.devices.',
            endkey: 'system.adapter.devices.香',
        });
        if (instances.rows) {
            for (const instance of instances.rows) {
                if (instance.value?.common?.mode !== 'daemon') {
                    instance.value.common.mode = 'daemon';
                    await this.setForeignObjectAsync(instance.value._id, instance.value);
                    // An old version that never ran and so left no other trace
                    await this.initNewDevices(instance.value._id.substring('system.adapter.'.length), () =>
                        Promise.resolve(false),
                    );
                }
                await this.ensureInstanceIndicatorObjects(instance.value._id);
            }
        }
        if (!noTerminate) {
            this.terminate?.('install finished', 0);
        }
    }

    /**
     * Recreate the instance indicator objects (`alive`, `connected`, `cpu`, …) if they are missing.
     *
     * This adapter used to be `common.mode: "none"`, and js-controller creates the daemon monitoring
     * objects only when an instance is created — never for a `none` instance. `onInstall()` flips the
     * mode of pre-existing instances to `daemon`, but nobody creates the missing child objects. The
     * heartbeat keeps writing the *state values* (the states DB does not need an object), so the admin
     * "Instances" tab shows the instance red for a few seconds on every load: its object-driven state
     * snapshot skips the object-less states, and `!alive || !connected` evaluates to red until the live
     * subscription delivers a heartbeat (issue #603).
     *
     * The definitions mirror `getInstanceIndicatorObjects()` from js-controller. `setForeignObjectNotExists`
     * is idempotent, so healthy instances stay untouched and no state value is lost.
     *
     * @param instanceId Instance object ID, e.g. `system.adapter.devices.0`
     */
    private async ensureInstanceIndicatorObjects(instanceId: string): Promise<void> {
        const namespace = instanceId.substring('system.adapter.'.length);
        const indicators: { id: string; common: ioBroker.StateCommon }[] = [
            {
                id: 'alive',
                common: {
                    name: `${namespace} alive`,
                    type: 'boolean',
                    read: true,
                    write: true,
                    role: 'indicator.state',
                },
            },
            {
                id: 'connected',
                common: {
                    name: `${namespace} is connected`,
                    type: 'boolean',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                },
            },
            {
                id: 'compactMode',
                common: {
                    name: `${namespace}.compactMode`,
                    type: 'boolean',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                },
            },
            {
                id: 'cpu',
                common: {
                    name: `${namespace}.cpu`,
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: '% of one core',
                },
            },
            {
                id: 'cputime',
                common: {
                    name: `${namespace}.cputime`,
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: 'seconds',
                },
            },
            {
                id: 'memHeapUsed',
                common: {
                    name: `${namespace} heap actually Used`,
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: 'MB',
                },
            },
            {
                id: 'memHeapTotal',
                common: {
                    name: `${namespace} total Size of the Heap`,
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: 'MB',
                },
            },
            {
                id: 'memRss',
                common: {
                    name: `${namespace} resident Set Size`,
                    desc: 'Resident set size',
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: 'MB',
                },
            },
            {
                id: 'uptime',
                common: {
                    name: `${namespace} uptime`,
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'indicator.state',
                    unit: 'seconds',
                },
            },
            {
                id: 'inputCount',
                common: {
                    name: `${namespace} events input counter`,
                    desc: "State's inputs in 15 seconds",
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'state',
                    unit: 'events/15 seconds',
                },
            },
            {
                id: 'outputCount',
                common: {
                    name: `${namespace} events output counter`,
                    desc: "State's outputs in 15 seconds",
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'state',
                    unit: 'events/15 seconds',
                },
            },
            {
                id: 'eventLoopLag',
                common: {
                    name: `${namespace} Node.js event loop lag`,
                    desc: 'Node.js event loop lag in ms averaged over 15 seconds',
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'state',
                    unit: 'ms',
                },
            },
            {
                id: 'sigKill',
                common: {
                    name: `${namespace} kill signal`,
                    desc: 'Process id that must survive. All other IDs must terminate itself',
                    type: 'number',
                    read: true,
                    write: false,
                    role: 'state',
                },
            },
            {
                id: 'logLevel',
                common: {
                    name: `${namespace} loglevel`,
                    desc: 'Loglevel of the adapter. Will be set on start with defined value but can be overridden during runtime',
                    type: 'string',
                    read: true,
                    write: true,
                    role: 'state',
                },
            },
        ];

        const created: string[] = [];
        for (const { id, common } of indicators) {
            const fullId = `${instanceId}.${id}`;
            try {
                if (await this.getForeignObjectAsync(fullId)) {
                    continue;
                }
                await this.setForeignObjectAsync(fullId, { type: 'state', common, native: {} });
                created.push(id);
            } catch (error) {
                this.log.warn(`Cannot create ${fullId}: ${error as Error}`);
            }
        }

        if (created.length) {
            this.log.info(
                `Recreated missing instance objects for ${instanceId}: ${created.join(', ')}. ` +
                    `They were never created because the instance predates the switch to "daemon" mode.`,
            );
        }
    }

    unload(cb: () => void): void {
        // `DeviceManagement` has no teardown of its own — it only listens on the adapter's
        // message event, which goes away with the adapter.
        this.widgetsManagement?.destroy();
        this.fallbackSensors?.close();
        this.passports?.close();
        cb?.();
    }

    async main(): Promise<void> {
        this.widgetsManagement = new DevicesWidgetsManagement(this, true);
        // Presents the same detected devices in the ioBroker Device Manager. io-package.json
        // advertises `supportedMessages.deviceManager`, so Admin sends `dm:*` commands for this
        // instance; without this they were never answered.
        this.deviceManagement = new DevicesDeviceManagement(this, this.widgetsManagement);
        const systemConfig = await this.getForeignObjectAsync('system.config');
        this.language = systemConfig?.common?.language || 'en';
        this.subscribeForeignObjects('*');
        // Migrates `common.mode` of pre-existing instances and repairs their missing monitoring
        // objects (see #603), so the admin does not show us red.
        await this.onInstall(true);

        this.fallbackSensors = this.createFallbackSensors();
        await this.fallbackSensors
            .start()
            .catch((e: unknown) => this.log.error(`Cannot start the sensors with fallback: ${e as Error}`));
        this.passports = this.createPassports();
        await this.passports
            .start()
            .catch((e: unknown) => this.log.error(`Cannot start the device passports: ${e as Error}`));

        // Before the upload of the picture, which is the sign of an instance that was started before
        await this.initNewDevices(this.namespace, () => this.isNewInstance()).catch((e: unknown) =>
            this.log.error(`Cannot save how new devices are handled: ${e as Error}`),
        );

        // Upload one picture to devices.0, so it will be available in the File selector
        try {
            if (!(await this.fileExistsAsync(this.namespace, LOGO))) {
                const image = readFileSync(`${__dirname}/../img/${LOGO}`);
                await this.writeFileAsync(this.namespace, LOGO, image);
            }
        } catch (error) {
            this.log.error(`Unable to upload default image: ${error}`);
        }

        // Warn if any installed `web` adapter instance is misconfigured for the devices GUI.
        // The widget manager backend talks to the GUI via socket.io sendTo; with the legacy
        // built-in socket.io transport on `web` this hangs (no router for our namespace), so
        // the instance must either run `usePureWebSockets` or delegate the socket layer to a
        // `ws.X` adapter instance via `native.socketio`.
        await this.checkWebInstances();
    }

    private async checkWebInstances(): Promise<void> {
        try {
            let found = false;
            let webInstances = 0;
            const res = await this.getObjectViewAsync('system', 'instance', {
                startkey: 'system.adapter.web.',
                endkey: 'system.adapter.web.香',
            });
            for (const row of res?.rows || []) {
                const id = row.id;
                // Skip ws.* / other adapters that happen to alphabetically fall in this range
                if (!/^system\.adapter\.web\.\d+$/.test(id)) {
                    continue;
                }
                webInstances++;
                const native = (row.value?.native || {}) as { usePureWebSockets?: boolean; socketio?: string };
                if (!native.socketio && native.usePureWebSockets) {
                    found = true;
                    break;
                }
                if (typeof native.socketio === 'string' && /^ws\.\d+$/.test(native.socketio)) {
                    found = true;
                    break;
                }
            }
            // Nothing to configure on a system that has no web instance at all — the warning
            // would name a setting the user cannot reach.
            if (webInstances && !found) {
                this.log.warn(
                    `web instance is not configured for the devices GUI — enable "Pure Web Sockets" or set "Socket.io adapter" to a "ws.X" instance, otherwise the widget view will hang.`,
                );
            }
        } catch (error) {
            this.log.debug(`Could not check web instance configuration: ${error as Error}`);
        }
    }
}

if (require.main !== module) {
    // Export the constructor in compact mode
    module.exports = (options: Partial<AdapterOptions> | undefined) => new DevicesAdapter(options);
} else {
    // otherwise start the instance directly
    (() => new DevicesAdapter())();
}
