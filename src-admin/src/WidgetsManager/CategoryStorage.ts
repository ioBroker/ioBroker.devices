/**
 * Writes what is changed in the widget GUI: into the objects of rooms and devices (`common.custom[instance]`) and into the
 * configuration of the GUI.
 *
 * Every function reads the object, changes its part and writes it once. The page shows the change already, so an error is
 * only logged.
 */
import type { Connection } from '@iobroker/gui-components';
import type { WidgetSettingsBase } from '../../../packages/dm-widgets/src/index';
import type { WmAcl } from './acl';
import { ROOT_CATEGORY } from './categoryIds';
import type { CategoryLayout } from './categorySettings';
import type { CategorySettings } from './CategorySettingsDialog';
import type { GuiConfig } from './guiConfig';
import { writeRoomAcl, writeRoomCustom } from './roomSettings';
import { isNewName, writeWidgetSettings } from './widgetSettings';

export interface StorageTarget {
    socket: Connection;
    /** Instance of the adapter devices, like `devices.0` */
    instanceId: string;
    language: ioBroker.Languages;
}

/** Id of a new room: a folder in another one, or in `alias.0` if it is made on the start page */
export function getNewCategoryId(parentId: string, name: string): string {
    // Sanitize name for object ID (replace spaces/special chars)
    const safeName = name.replace(/[.\s/\\]+/g, '_').replace(/[^a-zA-Z0-9_äöüÄÖÜß-]/g, '');
    return `${parentId === ROOT_CATEGORY ? 'alias.0' : parentId}.${safeName}`;
}

export class CategoryStorage {
    private readonly getTarget: () => StorageTarget;

    constructor(getTarget: () => StorageTarget) {
        this.getTarget = getTarget;
    }

    /** Change an object, if it exists */
    private async change(id: string, what: string, change: (obj: ioBroker.Object) => void): Promise<void> {
        const { socket } = this.getTarget();
        try {
            const obj = await socket.getObject(id);
            if (obj) {
                change(obj);
                await socket.setObject(id, obj);
            }
        } catch (err) {
            console.error(`Failed to save ${what}:`, err);
        }
    }

    /** Change only `common.custom[instance]` of an object */
    private changeCustom(
        id: string,
        what: string,
        change: (custom: Record<string, any> | null | undefined) => Record<string, any> | null,
    ): Promise<void> {
        const { instanceId } = this.getTarget();
        return this.change(id, what, obj => {
            obj.common ||= {} as ioBroker.StateCommon;
            const common = obj.common as ioBroker.StateCommon;
            common.custom ||= {};
            common.custom[instanceId] = change(common.custom[instanceId]);
        });
    }

    /** Write only the permissions of a room, e.g. from the overview matrix */
    saveCategoryAcl(categoryId: string, acl: WmAcl | undefined): Promise<void> {
        return this.changeCustom(categoryId, 'the permissions of the category', custom => writeRoomAcl(custom, acl));
    }

    /** Write the settings of a room; its permissions only if they were changed, see {@link writeRoomCustom} */
    saveCategorySettings(categoryId: string, settings: CategorySettings, aclChanged: boolean): Promise<void> {
        const { instanceId, language } = this.getTarget();
        return this.change(categoryId, 'category settings', obj => {
            const common = (obj.common || {}) as ioBroker.StateCommon;
            // name, color and icon go to common
            if (isNewName(common.name, settings.name, language)) {
                common.name = settings.name;
            }
            common.color = settings.color || '';
            if (settings.icon) {
                common.icon = settings.icon;
            } else {
                delete common.icon;
            }
            // all others go to common.custom[instance]
            common.custom ||= {};
            const custom = writeRoomCustom(common.custom[instanceId], settings);
            common.custom[instanceId] = aclChanged ? writeRoomAcl(custom, settings.acl) : custom;
        });
    }

    /** Write the given parts of the layout of a room, all at once; `undefined` clears a part */
    saveLayout(categoryId: string, layout: CategoryLayout): Promise<void> {
        const parts = Object.fromEntries(Object.entries(layout).map(([key, value]) => [key, value ?? null]));
        return this.changeCustom(categoryId, 'the widgets of the category', custom => ({ ...custom, ...parts }));
    }

    /** Show a widget in another room than the one its device belongs to */
    saveWidgetParent(widgetId: string, categoryId: string): Promise<void> {
        return this.changeCustom(widgetId, 'widget parent override', custom => ({ ...custom, parent: categoryId }));
    }

    saveWidgetSettings(widgetId: string, settings: WidgetSettingsBase, defaults: WidgetSettingsBase): Promise<void> {
        const { instanceId, language } = this.getTarget();
        return this.change(widgetId, 'widget settings', obj =>
            writeWidgetSettings(obj.common as ioBroker.StateCommon, instanceId, settings, defaults, language),
        );
    }

    /** Take everything that the GUI stores from the object of a device. Without the `false` it could show it by itself */
    removeWidget(widgetId: string): Promise<void> {
        return this.changeCustom(widgetId, 'the removal of the widget', () => ({ enabled: false }));
    }

    saveGuiConfig(configId: string, guiConfig: GuiConfig): Promise<void> {
        return this.change(configId, 'root settings', obj => {
            obj.native = guiConfig;
        });
    }

    /** Create a folder that is shown as a room although it is empty. An error is for the caller */
    async createCategory(parentId: string, name: string): Promise<void> {
        const { socket, instanceId } = this.getTarget();
        const id = getNewCategoryId(parentId, name);
        await socket.setObject(id, {
            _id: id,
            type: 'folder',
            common: { name, custom: { [instanceId]: { showEmpty: true } } } as ioBroker.ObjectCommon,
            native: {},
        });
    }
}
