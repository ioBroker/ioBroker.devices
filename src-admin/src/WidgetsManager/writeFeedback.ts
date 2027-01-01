import type { Connection } from '@iobroker/gui-components';

/** What is needed of the `StateContext`; the mirror of it for the plugins has no `reportWriteError` */
interface WriteContext {
    getSocket(): Connection;
    reportWriteError?(widgetName: string, error: unknown): void;
}

/** A write that is answered faster is not shown */
const PULSE_DELAY = 350;

/** The tiles that pulse at the moment, with the number of writes they wait for */
const pulses = new Map<string, { count: number; animation: Animation | undefined }>();

const prefersReducedMotion = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Let the tile of a widget pulse as long as it waits for an answer
 *
 * @param widgetId ID of the widget, which is also the ID of its element
 * @returns Ends the pulse
 */
export function startPulse(widgetId: string): () => void {
    let pulse = pulses.get(widgetId);
    if (!pulse) {
        pulse = {
            count: 0,
            animation: document
                .getElementById(widgetId)
                ?.animate?.(
                    prefersReducedMotion() ? [{ opacity: 0.7 }, { opacity: 0.7 }] : [{ opacity: 1 }, { opacity: 0.55 }],
                    {
                        delay: PULSE_DELAY,
                        duration: 600,
                        iterations: Infinity,
                        direction: 'alternate',
                        easing: 'ease-in-out',
                    },
                ),
        };
        pulses.set(widgetId, pulse);
    }
    pulse.count++;

    let ended = false;
    return () => {
        if (ended) {
            return;
        }
        ended = true;
        if (--pulse.count === 0) {
            pulse.animation?.cancel();
            pulses.delete(widgetId);
        }
    };
}

/** Shake the tile of a widget: what the user did had no effect */
export function shakeTile(widgetId: string): void {
    if (prefersReducedMotion()) {
        return;
    }
    document.getElementById(widgetId)?.animate?.(
        [0, -6, 6, -4, 4, 0].map(x => ({ transform: `translateX(${x}px)` })),
        // On top of the transform a tile may have, e.g. the tilt of the Aura themes
        { duration: 380, easing: 'ease-in-out', composite: 'add' },
    );
}

/**
 * Write a state for a widget: its tile pulses while the answer is missing, and shakes if the value
 * could not be written. The message is shown by the page.
 *
 * @param stateContext Context of the page
 * @param widget The widget
 * @param widget.id Its ID
 * @param widget.name Its name, for the message
 * @param id State to write
 * @param value New value
 * @returns False if the value could not be written
 */
export async function writeWithFeedback(
    stateContext: WriteContext,
    widget: { id: string | number; name: string },
    id: string,
    value: ioBroker.StateValue,
): Promise<boolean> {
    const widgetId = String(widget.id);
    const endPulse = startPulse(widgetId);
    try {
        await stateContext.getSocket().setState(id, value);
        return true;
    } catch (e) {
        console.warn(`Cannot write ${id}: ${e instanceof Error ? e.message : String(e)}`);
        shakeTile(widgetId);
        stateContext.reportWriteError?.(widget.name, e);
        return false;
    } finally {
        endPulse();
    }
}
