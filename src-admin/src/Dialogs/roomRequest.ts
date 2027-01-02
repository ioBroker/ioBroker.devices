import { I18n, type Connection } from '@iobroker/gui-components';

import type { RoomSearchResult } from '../Components/helpers/roomSuggestions';

/** The adapter looks through all objects, which takes some seconds in a large system */
const ANSWER_TIMEOUT = 60_000;

/**
 * Ask the adapter for the devices that are in no room, see `src/lib/devicesWithoutRoom.ts`
 *
 * @param socket Connection to ioBroker
 * @param instance Instance of this adapter, e.g. `devices.0`
 */
export async function requestRooms(socket: Connection, instance: string): Promise<RoomSearchResult> {
    const alive = await socket.getState(`system.adapter.${instance}.alive`).catch(() => null);
    if (alive && !alive.val) {
        throw new Error(I18n.t('rooms_error_noAnswer', instance));
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const noAnswer = new Promise<{ error: string }>(resolve => {
        timer = setTimeout(() => resolve({ error: 'noAnswer' }), ANSWER_TIMEOUT);
    });
    try {
        const answer = await Promise.race([socket.sendTo(instance, 'rooms:devicesWithout', {}), noAnswer]);
        if (!Array.isArray(answer?.devices)) {
            const error = String(answer?.error || 'noAnswer');
            if (error === 'permission') {
                throw new Error(I18n.t('rooms_error_permission'));
            }
            throw new Error(answer?.text || I18n.t('rooms_error_noAnswer', instance));
        }
        return answer as RoomSearchResult;
    } finally {
        clearTimeout(timer);
    }
}
