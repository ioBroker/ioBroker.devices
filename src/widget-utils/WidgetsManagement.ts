/**
 * The idea of a widgets manager to minimize the communication between GUI and backend.
 * All items will be detected in the backend, and GUI must not load ALL objects.
 */

import type { AdapterInstance } from '@iobroker/adapter-core';
import type { WidgetInfo, CategoryInfo, DeviceStatus } from '@iobroker/dm-widgets';
import type { RetVal, BackendToGuiCommand } from './types';
import type { WmResponseItems, WmWebComponentInstance } from './types/api';
import { canReadObject, itemsForUser, type ObjectReader } from './itemsForUser';
import { getWebComponentFiles } from './webComponentFiles';

export abstract class WidgetsManagement<TAdapter extends AdapterInstance = AdapterInstance> {
    protected widgets?: Map<string, WidgetInfo>;
    protected categories?: Map<string, CategoryInfo>;
    private readonly communicationStateId: string = '';
    protected adapter: AdapterInstance;

    constructor(adapter: TAdapter, communicationStateId?: string | boolean) {
        adapter.on('message', this.onMessage.bind(this));
        this.adapter = adapter;
        if (communicationStateId === true) {
            // use standard ID `info.deviceManager`
            this.communicationStateId = 'info.widgetManager';
        } else if (communicationStateId) {
            this.communicationStateId = communicationStateId;
        }
        if (this.communicationStateId) {
            this.ensureCommunicationState().catch(e => this.log.error(`Cannot initialize communication state: ${e}`));
        }
    }

    private async ensureCommunicationState(): Promise<void> {
        let stateObj = await this.adapter.getObjectAsync(this.communicationStateId);
        if (!stateObj) {
            stateObj = {
                _id: this.communicationStateId,
                type: 'state',
                common: {
                    expert: true,
                    name: 'Communication with GUI for device manager',
                    type: 'string',
                    role: 'state',
                    def: '',
                    read: true,
                    write: false,
                },
                native: {},
            };
            await this.adapter.setObjectAsync(this.communicationStateId, stateObj);
        }
    }

    protected async sendCommandToGui(command: BackendToGuiCommand): Promise<void> {
        if (this.communicationStateId) {
            await this.adapter.setState(this.communicationStateId, JSON.stringify(command), true);
        } else {
            throw new Error('Communication state not found');
        }
    }

    protected get log(): ioBroker.Log {
        return this.adapter.log;
    }

    protected abstract loadItems(): RetVal<void>;

    /**
     * An object as the adapter knows it. Has to follow changes of the ACLs, see `itemsForUser`.
     *
     * @param id the ID of the object
     */
    public abstract getCachedObject(id: string): ioBroker.Object | undefined;

    /**
     * Who sent this message, as far as it matters for the answer.
     *
     * The socket names the user with the message, a js-controller older than 7.2.5 does not pass it on. A message
     * without a user comes from a script, another adapter or an old controller, and gets the whole list as ever.
     * Rights that cannot be found out count as none: better an empty list than one that says too much.
     *
     * @param msg the message
     * @returns who has to be checked, null if there is nothing to check
     */
    private async readerOf(msg: ioBroker.Message): Promise<ObjectReader | null> {
        const user = (msg as ioBroker.Message & { user?: string }).user;
        if (!user) {
            return null;
        }
        try {
            const acl = await this.adapter.calculatePermissionsAsync(user, {
                getObject: { type: 'object', operation: 'read' },
            });
            return { user, groups: acl.groups || [], mayReadObjects: !!acl.object?.read };
        } catch (e) {
            this.log.warn(`Cannot find out the rights of ${user}: ${e}`);
            return { user, groups: [], mayReadObjects: false };
        }
    }

    protected getWidgetStatus(_itemId: string): RetVal<DeviceStatus | DeviceStatus[]> {
        throw new Error('Do not send "statusUpdate" command without implementing getDeviceStatus method!');
    }

    private onMessage(obj: ioBroker.Message): void {
        if (!obj.command.startsWith('dm:')) {
            return;
        }
        void this.handleMessage(obj).catch(this.log.error);
    }

    private async handleMessage(msg: ioBroker.Message): Promise<void> {
        this.log.debug(`DeviceManagement received: ${JSON.stringify(msg)}`);
        switch (msg.command) {
            case 'dm:loadItems': {
                const reader = await this.readerOf(msg);
                const [, { adapterWidgets, webComponents }] = await Promise.all([
                    this.loadItems(),
                    this.loadCustomWidgets(reader),
                ]);
                const response: WmResponseItems = {
                    categories: [...this.categories!.values()],
                    widgets: [...this.widgets!.values()],
                };
                if (Object.keys(adapterWidgets).length) {
                    response.adapterWidgets = adapterWidgets;
                }
                if (webComponents.length) {
                    response.webComponents = webComponents;
                }
                this.sendReply<WmResponseItems>(
                    reader ? itemsForUser(response, id => canReadObject(this.getCachedObject(id), reader)) : response,
                    msg,
                );
                return;
            }
        }
    }

    /**
     * Read all adapter instances that have `common.deviceWidgets` or `common.webComponents`.
     *
     * `adapterWidgets` comes as `{ adapterName: { widget1: any, widget2: any } }`, `webComponents` as one instance
     * per adapter - the frontend resolves the URLs, because only it knows where it is served from.
     *
     * @param reader who asks: only the instances this user can read count. Null for no restriction
     */
    private async loadCustomWidgets(reader: ObjectReader | null): Promise<{
        adapterWidgets: Record<string, ioBroker.DevicesWidgets>;
        webComponents: WmWebComponentInstance[];
    }> {
        const result: Record<string, ioBroker.DevicesWidgets> = {};
        const webComponents: WmWebComponentInstance[] = [];
        try {
            const instances = await this.adapter.getObjectViewAsync('system', 'instance', {
                startkey: 'system.adapter.',
                endkey: 'system.adapter.\u9999',
            });
            if (instances?.rows) {
                for (const row of instances.rows) {
                    if (reader && !canReadObject(row.value, reader)) {
                        continue;
                    }
                    const common = row.value?.common;
                    if (common?.deviceWidgets && typeof common.deviceWidgets === 'object') {
                        // Extract adapter name from "system.adapter.adapterName.0"
                        const parts = row.id.split('.');
                        const adapterName = parts[2];
                        if (adapterName) {
                            result[adapterName] = common.deviceWidgets;
                        }
                    }
                    // not in the types of js-controller (yet); paths or the short forms of the manifests, the frontend
                    // gets the paths
                    const urls = getWebComponentFiles(
                        (common as { webComponents?: unknown } | undefined)?.webComponents,
                    );
                    const adapterName = row.id.split('.')[2];
                    // every instance of an adapter lists the same files
                    if (urls.length && !webComponents.some(other => other._id.split('.')[2] === adapterName)) {
                        webComponents.push({
                            _id: row.id,
                            common: { version: common?.version, webComponents: urls },
                        });
                    }
                }
            }
        } catch (e) {
            this.log.error(`Cannot load custom widgets from instances: ${e}`);
        }
        return { adapterWidgets: result, webComponents };
    }

    private sendReply<T>(reply: T, msg: ioBroker.Message): void {
        this.adapter.sendTo(msg.from, msg.command, reply, msg.callback);
    }

    public destroy(): void {
        // do nothing
    }
}
