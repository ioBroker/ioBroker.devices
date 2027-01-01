/** The part of the socket that is needed to bring objects back */
export interface UndoSocket {
    getObject: (id: string) => Promise<ioBroker.Object | null | undefined>;
    setObject: (id: string, obj: ioBroker.SettableObject) => Promise<unknown>;
    delObjects: (id: string, maintenance: boolean) => Promise<unknown>;
}

/** Everything a deletion takes away: the objects and their rooms and functions */
export interface RemovedObjects {
    objects: ioBroker.Object[];
    /** For every enum the members that are lost with the objects */
    members: Record<string, string[]>;
}

/**
 * Note down what the deletion of a device or folder takes away. To be called before it.
 *
 * @param objects All known objects
 * @param enumIDs IDs of the rooms and functions
 * @param rootId The device or folder; everything below it belongs to it
 * @param stateIds States of the device, which may lie outside of it
 */
export function collectRemoved(
    objects: Record<string, ioBroker.Object>,
    enumIDs: string[],
    rootId: string,
    stateIds: string[] = [],
): RemovedObjects {
    const ids = new Set(stateIds.filter(id => objects[id]));
    for (const id of Object.keys(objects)) {
        if (id === rootId || id.startsWith(`${rootId}.`)) {
            ids.add(id);
        }
    }

    const members: Record<string, string[]> = {};
    for (const enumId of enumIDs) {
        const lost = ((objects[enumId] as ioBroker.EnumObject)?.common?.members || []).filter(
            id => id === rootId || ids.has(id),
        );
        if (lost.length) {
            members[enumId] = lost;
        }
    }

    return {
        // The parents come first
        objects: [...ids].sort().map(id => JSON.parse(JSON.stringify(objects[id])) as ioBroker.Object),
        members,
    };
}

/**
 * Write deleted objects back. What exists again in the meantime is left as it is.
 *
 * @param socket Connection to ioBroker
 * @param removed What `collectRemoved` noted down
 * @returns IDs that could not be restored
 */
export async function restoreRemoved(socket: UndoSocket, removed: RemovedObjects): Promise<string[]> {
    const failed: string[] = [];
    for (const obj of removed.objects) {
        try {
            if (!(await socket.getObject(obj._id))) {
                await socket.setObject(obj._id, obj);
            }
        } catch (e) {
            console.error(`Cannot restore ${obj._id}: ${e}`);
            failed.push(obj._id);
        }
    }

    for (const [enumId, members] of Object.entries(removed.members)) {
        try {
            // Read again: other members may have come or gone since then
            const obj = (await socket.getObject(enumId)) as ioBroker.EnumObject | null | undefined;
            if (!obj) {
                continue;
            }
            const current = obj.common.members || [];
            const missing = members.filter(id => !failed.includes(id) && !current.includes(id));
            if (missing.length) {
                obj.common.members = [...current, ...missing].sort();
                await socket.setObject(enumId, obj);
            }
        } catch (e) {
            console.error(`Cannot restore the members of ${enumId}: ${e}`);
            failed.push(enumId);
        }
    }
    return failed;
}

/**
 * Remove the copy a move has created, with its places in rooms and functions
 *
 * @param socket Connection to ioBroker
 * @param enumIDs IDs of the rooms and functions
 * @param copyId The new place of the device
 */
export async function removeCopy(socket: UndoSocket, enumIDs: string[], copyId: string): Promise<void> {
    const belongsToCopy = (id: string): boolean => id === copyId || id.startsWith(`${copyId}.`);
    for (const enumId of enumIDs) {
        const obj = (await socket.getObject(enumId)) as ioBroker.EnumObject | null | undefined;
        if (obj?.common?.members?.some(belongsToCopy)) {
            obj.common.members = obj.common.members.filter(id => !belongsToCopy(id));
            await socket.setObject(enumId, obj);
        }
    }
    await socket.delObjects(copyId, true);
}
