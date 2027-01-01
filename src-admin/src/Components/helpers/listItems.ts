/** From the objects to the lines of the device list: what a device and a folder is called, and where it stands */
import type React from 'react';
import { I18n, Utils } from '@iobroker/gui-components';

import type { ListItem, PatternControlEx } from '../../types';
import LocalUtils from './LocalUtils';
import { findMainStateId, getLastPart, getParentId } from './utils';

const ALIAS = 'alias.';
const LINKEDDEVICES = 'linkeddevices.';

interface InternalObject {
    common: {
        name: string;
        nondeletable?: boolean;
        color?: string | null;
        icon?: string | null | React.JSX.Element;
        noEdit?: boolean;
        showId?: boolean;
        importer?: boolean;
    };
    native?: {
        originalId?: string;
    };
    obj?: ioBroker.Object;
    type?: ioBroker.ObjectType;
    role?: string | null;
}

function prepareList(
    data: Record<string, InternalObject>,
    root: string | null,
    objects: Record<string, ioBroker.Object>,
): ListItem[] {
    const result: ListItem[] = [];
    const ids: string[] = Object.keys(data);
    root ||= '';

    // place common and global scripts at the end
    ids.sort();

    for (let i = 0; i < ids.length; i++) {
        const obj = data[ids[i]];
        const parts = ids[i].split('.');
        parts.pop();

        let icon = obj.common.icon || null;
        if (icon && typeof icon === 'string' && !icon.includes('/')) {
            icon = `../../adapter/${(obj.obj?._id || ids[i]).split('.')[0]}/${icon}`;
        }

        result.push({
            id: obj.obj?._id || ids[i],
            title: Utils.getObjectName(data as unknown as Record<string, ioBroker.Object>, ids[i], I18n.getLanguage()),
            icon,
            color: obj.common.color || null,
            depth: parts.length - 1,
            type: obj.type,
            role: obj.role,
            obj: obj.obj,
            noEdit: !!obj?.common.noEdit,
            showId: !!obj?.common.showId,
            importer: !!obj?.common.importer,
            originalId: obj?.native?.originalId || null,
            parent: parts.length > 2 ? parts.join('.') : null,
            // instance: obj.common?.engine ? parseInt(obj.common.engine.split('.').pop(), 10) || 0 : null,
            index: 0,
        });
    }

    // Place all folder-less items at start
    result
        .sort((a, b) => {
            if (a.title === b.title) {
                return 0;
            }
            return a.title > b.title ? 1 : -1;
        })
        .sort((a, b) => {
            if (a.id === 'alias.0.automatically_detected' && b.type === 'folder') {
                return 1;
            }
            if (b.id === 'alias.0.automatically_detected' && a.type !== 'folder') {
                return -1;
            }
            if (b.id === 'alias.0.automatically_detected' && a.type === 'folder') {
                return -1;
            }
            if (a.id === 'alias.0.linked_devices' && b.type === 'folder') {
                return 1;
            }
            if (b.id === 'alias.0.linked_devices' && a.type !== 'folder') {
                return -1;
            }
            if (b.id === 'alias.0.linked_devices' && a.type === 'folder') {
                return -1;
            }
            return 0;
        })
        .sort((a, b) => {
            if (!a.parent && a.type !== 'folder' && !b.parent && b.type !== 'folder') {
                if (a.title === b.title) {
                    return 0;
                }
                return a.title > b.title ? 1 : -1;
            }
            if (!a.parent && a.type !== 'folder') {
                return 1;
            }
            if (!b.parent && b.type !== 'folder') {
                return -1;
            }
            return 0;
        });

    // Fill all indexes
    result.forEach((item, i) => (item.index = i));

    const known = new Map<string, ListItem>();
    const addKnown = (item: ListItem): void => {
        if (!known.has(item.id)) {
            known.set(item.id, item);
        }
    };
    result.forEach(addKnown);

    let modified: boolean;
    const regEx = new RegExp(`^${root.replace(/\./g, '\\.')}`);
    do {
        modified = false;

        // check if all parents exist
        result.forEach(item => {
            if (item.parent) {
                if (!known.has(item.parent)) {
                    let obj: ioBroker.Object = { common: {} } as ioBroker.Object;
                    if (item.id.startsWith('linkeddevices.')) {
                        obj = objects[getParentId(item.id)];
                    }
                    const parts = item.parent.split('.');
                    parts.pop();
                    const parent: ListItem = {
                        id: item.parent,
                        title: root ? item.parent.replace(regEx, '') : item.parent.split('.').pop() || '',
                        depth: parts.length - 1,
                        type: 'folder',
                        obj,
                        noEdit: false,
                        showId: false,
                        originalId: obj?.native?.originalId || null,
                        importer: false,
                        parent: parts.length >= 2 ? parts.join('.') : null,
                    };
                    result.push(parent);
                    addKnown(parent);
                    modified = true;
                }
            }
        });
    } while (modified);

    // Fill all parentIndex
    result.forEach(item => {
        if (item.parent) {
            const parent = known.get(item.parent);
            if (parent) {
                item.parentIndex = parent.index;
            }
        }
    });

    return result;
}

/** The icon of a channel, or of the closest channel or device above it */
export function searchIcon(objects: Record<string, ioBroker.Object>, channelId: string): string | null {
    if (!objects) {
        return null;
    }
    let icon = null;
    if (channelId) {
        // check the parent
        if (channelId && channelId.split('.').length > 2) {
            const channelObj = objects[channelId];
            if (
                channelObj &&
                (channelObj.type === 'channel' || channelObj.type === 'device' || channelObj.type === 'state')
            ) {
                if (channelObj.common?.icon) {
                    icon = channelObj.common?.icon;
                } else {
                    // check the parent
                    const deviceId = getParentId(channelId);
                    if (deviceId && deviceId.split('.').length > 2) {
                        const arrayParent = deviceId.split('.');
                        let parentId: string | null = deviceId;
                        for (let i = 0; i < arrayParent.length - 2; i++) {
                            if (parentId) {
                                const deviceObj = objects[parentId];
                                if (deviceObj && (deviceObj.type === 'channel' || deviceObj.type === 'device')) {
                                    if (deviceObj.common?.icon) {
                                        icon = deviceObj.common?.icon;
                                        break;
                                    }
                                }
                                parentId = getParentId(parentId);
                            }
                        }
                    }
                }
            }
        }
    }

    const imagePrefix = '../..';

    const cIcon = icon;
    const id = channelId;

    if (cIcon?.includes('.') && !cIcon.includes('data:image/')) {
        let instance;
        if (objects[id].type === 'instance' || objects[id].type === 'adapter') {
            icon = `${imagePrefix}/adapter/${objects[id].common.name}/${cIcon}`;
        } else if (id && id.startsWith('system.adapter.')) {
            instance = id.split('.', 3);
            if (cIcon[0] === '/') {
                instance[2] += cIcon;
            } else {
                instance[2] += `/${cIcon}`;
            }
            icon = `${imagePrefix}/adapter/${instance[2]}`;
        } else {
            instance = id.split('.', 2);
            if (cIcon[0] === '/') {
                instance[0] += cIcon;
            } else {
                instance[0] += `/${cIcon}`;
            }
            icon = `${imagePrefix}/adapter/${instance[0]}`;
        }
    }
    return icon;
}

/**
 * Fill in the channel id, enums, name and icon of one detected device.
 *
 * @param device Detected device
 * @param objects All objects
 * @param enumIDs All enums
 * @param funcEnums Function enum ids; read from `enumIDs` when not passed
 * @param roomsEnums Room enum ids; read from `enumIDs` when not passed
 * @returns whether the device could be described. Everything below the channel — enums, name,
 * icon — is derived from the mandatory state, so a device without one cannot be listed and the
 * caller drops it.
 */
export function describeDevice(
    device: PatternControlEx,
    objects: Record<string, ioBroker.Object>,
    enumIDs: string[],
    funcEnums?: string[] | null,
    roomsEnums?: string[] | null,
): boolean {
    funcEnums ||= enumIDs.filter(id => id.startsWith('enum.functions.'));
    roomsEnums ||= enumIDs.filter(id => id.startsWith('enum.rooms.'));
    if (!device) {
        return false;
    }
    const mainStateId = findMainStateId(device);
    if (!mainStateId) {
        // Reachable: `chart` is the one type-detector pattern that declares no mandatory state
        // at all, so an echarts object that is a member of a room or function is detected and
        // arrives here. Throwing aborted the whole list rebuild before `loading` was cleared,
        // and `onObjectChanged` returns early while `loading` is set, so nothing retried: the
        // devices tab stayed on its loading spinner for good — including every device already
        // processed. The backend twin `resolveChannelId` (src/lib/WidgetsManagement.ts) skips
        // such a device instead, and this now does the same.
        return false;
    }

    const statesCount = device.states.filter(state => state.id).length;
    let channelId = mainStateId;
    if (
        mainStateId.includes('.') &&
        (statesCount > 1 || channelId.startsWith(ALIAS) || channelId.startsWith(LINKEDDEVICES))
    ) {
        channelId = getParentId(mainStateId);
        if (
            !objects[channelId]?.common ||
            (objects[channelId].type !== 'channel' &&
                objects[channelId].type !== 'device' &&
                objects[channelId].type !== 'folder')
        ) {
            channelId = mainStateId;
        }
    }

    device.channelId = channelId;

    const functions = funcEnums.filter(id => {
        const obj = objects[id];
        return (
            obj?.common?.members &&
            (obj.common.members.includes(device.channelId) || (mainStateId && obj.common.members.includes(mainStateId)))
        );
    });

    const rooms = roomsEnums.filter(id => {
        const obj = objects[id];
        return (
            obj?.common?.members &&
            (obj.common.members.includes(device.channelId) || (mainStateId && obj.common.members.includes(mainStateId)))
        );
    });

    device.functions = functions;
    device.functionsNames = functions
        .map(id => Utils.getObjectNameFromObj(objects[id], null, { language: I18n.getLanguage() }))
        .join(', ');
    device.rooms = rooms;
    device.roomsNames = rooms
        .map(id => Utils.getObjectNameFromObj(objects[id], null, { language: I18n.getLanguage() }))
        .join(', ');
    device.name = LocalUtils.getObjectName(objects, device.channelId, null, null, enumIDs);

    device.icon =
        Utils.getObjectIcon(device.channelId, objects[device.channelId]) || searchIcon(objects, device.channelId);

    device.color = objects[device.channelId]?.common?.color || null;

    if (!device.icon) {
        const parts = device.channelId.split('.');
        parts.pop();
        const deviceId = parts.join('.');

        if (objects[deviceId] && (objects[deviceId].type === 'channel' || objects[deviceId].type === 'device')) {
            device.icon = Utils.getObjectIcon(deviceId, objects[deviceId]) || searchIcon(objects, device.channelId);
        }
    }
    // all new created or modified objects will be reported to onObjectChange and there is no need to update
    return true;
}

/**
 * The lines of the list by folder
 *
 * @param objects All objects
 * @param devices The devices found in them
 * @param options What the list needs besides
 * @param options.prefix Where the list begins, e.g. `alias.0`
 * @param options.instances The adapters, for their icons
 * @param options.linkedIcon The icon of the folder "Linked devices"; without it the folder is not shown
 */
export function getListItems(
    objects: Record<string, ioBroker.Object>,
    devices: PatternControlEx[],
    options: { prefix: string; instances: ioBroker.AdapterObject[]; linkedIcon: React.JSX.Element | null },
): ListItem[] {
    const { instances, linkedIcon } = options;
    const keys = Object.keys(objects).sort();

    const prefix = options.prefix.startsWith('alias.') ? options.prefix.replace(/\d+$/, '') : options.prefix; // alias.0 => alias.

    const ids = new Set<string>();

    for (let j = 0; j < keys.length; j++) {
        const id = keys[j];
        if (id < prefix) {
            // skip all before prefix
        } else if (
            id.startsWith(prefix) &&
            objects[id]?.common &&
            (objects[id].type === 'channel' || objects[id].type === 'device' || objects[id].type === 'folder')
        ) {
            let parentId;
            // getParentId
            if (objects[id].type === 'channel' || objects[id].type === 'device' || objects[id].type === 'folder') {
                parentId = id;
            } else {
                parentId = getParentId(id);
            }

            if (parentId) {
                ids.add(parentId);
            }
        } else if (id > `${prefix}\u9999`) {
            // stop after prefix
            break;
        }
    }

    const stateIds: Record<string, InternalObject> = {};
    const language = I18n.getLanguage();

    ids.forEach(id => {
        let icon = objects[id]?.common?.icon || searchIcon(objects, id);
        if (icon && !icon.includes('/')) {
            // add adapter prefix
            const parts = id.split('.');
            icon = `../../adapter/${parts[0]}/${icon}`;
        }

        stateIds[id] = {
            common: {
                name: objects[id]?.type === 'folder' ? Utils.getObjectName(objects, id, language) : getLastPart(id),
                nondeletable: true,
                color: objects[id]?.common?.color || undefined,
                icon,
            },
            obj: objects[id],
            type: objects[id].type,
            role: objects[id].type !== 'folder' && objects[id].common ? objects[id].common.role || null : null,
        };
    });

    stateIds[`${options.prefix}.automatically_detected`] = {
        common: {
            name: I18n.t('Automatically detected'),
            nondeletable: true,
            noEdit: true,
            showId: true,
        },
        type: 'folder',
    };

    const devicesArr = devices.filter(
        ({ channelId }) => !channelId.startsWith('alias.0') && !channelId.startsWith('linkeddevices.0'),
    );

    devicesArr.forEach(device => {
        const [adapter, instance] = device.channelId.split('.');
        const name = `${adapter}-${instance}`;
        if (!stateIds[`${options.prefix}.automatically_detected.${name}`]) {
            const adapterObj = instances.find(inst => inst._id.replace('system.adapter.', '') === adapter);
            stateIds[`${options.prefix}.automatically_detected.${name}`] = {
                common: {
                    name,
                    nondeletable: true,
                    icon: adapterObj?.common?.extIcon || searchIcon(objects, device.channelId),
                    noEdit: true,
                    showId: true,
                    importer: true,
                },
                // obj: instances,
                type: 'folder',
            };
        }
    });

    devicesArr.forEach(device => {
        const [adapter, instance] = device.channelId.split('.');
        const name = `${adapter}-${instance}`;
        stateIds[`${options.prefix}.automatically_detected.${name}.${device.channelId.replace(/[\s.,%]/g, '')}`] = {
            common: {
                name: Utils.getObjectName(objects, device.channelId, language),
                nondeletable: true,
                color: objects[device.channelId]?.common?.color || undefined,
                icon: objects[device.channelId]?.common?.icon || searchIcon(objects, device.channelId),
            },
            obj: objects[device.channelId],
            type: objects[device.channelId]?.type,
            role: device.type,
        };
    });

    if (linkedIcon) {
        const devicesArrLinkeddevices = devices.filter(({ channelId }) => channelId.startsWith('linkeddevices.0'));

        stateIds[`${options.prefix}.linked_devices`] = {
            common: {
                name: I18n.t('Linked devices'),
                nondeletable: true,
                noEdit: true,
                showId: true,
                icon: linkedIcon,
            },
            type: 'folder',
        };

        devicesArrLinkeddevices.forEach(device => {
            let icon = objects[device.channelId]?.common?.icon
                ? objects[device.channelId].common.icon
                : searchIcon(objects, device.channelId);
            if (icon && !icon.includes('/')) {
                // add adapter prefix
                const parts = device.channelId.split('.');
                icon = `../../adapter/${parts[0]}/${icon}`;
            }

            stateIds[`${options.prefix}.linked_devices.${device.channelId.replace('linkeddevices.0.', '')}`] = {
                common: {
                    name: Utils.getObjectName(objects, device.channelId, language),
                    nondeletable: true,
                    color: objects[device.channelId]?.common?.color || undefined,
                    icon,
                },
                obj: objects[device.channelId],
                type: objects[device.channelId]?.type,
                role: device.type,
            };
        });
    }

    return prepareList(stateIds, null, objects);
}
