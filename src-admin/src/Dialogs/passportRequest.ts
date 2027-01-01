import { I18n, type AdminConnection } from '@iobroker/gui-components';

const ANSWER_TIMEOUT = 30_000;

/** The text of an error of the adapter; an unknown one is shown as it is */
function translateError(code: string): string {
    const key = `passport_error_${code}`;
    const text = I18n.t(key);
    return text === key ? code : text;
}

/**
 * Ask the adapter for something about the device passports, see `src/lib/passports.ts`
 *
 * @param socket Connection to ioBroker
 * @param instance Instance of this adapter, e.g. `devices.0`
 * @param command Name without the prefix `passport:`
 * @param data The parameters
 */
export async function requestPassport<T>(
    socket: AdminConnection,
    instance: string,
    command: string,
    data: object,
): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const noAnswer = new Promise<{ error: string; id?: string }>(resolve => {
        timer = setTimeout(() => resolve({ error: 'noAnswer', id: instance }), ANSWER_TIMEOUT);
    });
    try {
        const answer = await Promise.race([socket.sendTo(instance, `passport:${command}`, data), noAnswer]);
        if (!answer || answer.error) {
            const text = answer?.text || translateError(String(answer?.error || 'noAnswer'));
            throw new Error(answer?.id ? `${answer.id}: ${text}` : text);
        }
        return answer as T;
    } finally {
        clearTimeout(timer);
    }
}
