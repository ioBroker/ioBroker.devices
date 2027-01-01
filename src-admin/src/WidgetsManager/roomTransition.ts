import { flushSync } from 'react-dom';

/**
 * Change of the shown room: its tile grows into the header of the room, and on the way back the
 * header shrinks into the tile. The browser does it (View Transitions); where it cannot, or the user
 * wants less motion, the page changes at once.
 */

/** Marks the tile of a room, the value is the ID of the room */
const TILE_ATTRIBUTE = 'data-wm-room';
/** Marks the header of the shown room */
const HEADER_ATTRIBUTE = 'data-wm-room-header';
/** Name under which the browser recognises the tile and the header as one element */
const TRANSITION_NAME = 'wm-room';

export const getRoomTileProps = (roomId: string | number): Record<string, string> => ({
    [TILE_ATTRIBUTE]: String(roomId),
});

export const ROOM_HEADER_PROPS: Record<string, string> = { [HEADER_ATTRIBUTE]: 'true' };

const DURATION = '320ms';
const EASING = 'cubic-bezier(0.2, 0, 0, 1)';

/** Global styles of the transition */
export const ROOM_TRANSITION_STYLES = {
    [`::view-transition-group(${TRANSITION_NAME})`]: {
        animationDuration: DURATION,
        animationTimingFunction: EASING,
    },
    // The tile is narrow and the header wide: both keep their size and their left edge, where the
    // symbol and the name are, instead of being stretched to the size of the other one
    [`::view-transition-old(${TRANSITION_NAME}), ::view-transition-new(${TRANSITION_NAME})`]: {
        width: '100%',
        height: '100%',
        objectFit: 'none',
        objectPosition: 'left center',
        overflow: 'clip',
        animationDuration: DURATION,
    },
    '::view-transition-old(root), ::view-transition-new(root)': {
        animationDuration: '220ms',
    },
} as const;

/** Whether the element is on the screen. One that is not would fly in from outside */
function isOnScreen(element: HTMLElement): boolean {
    const { width, height, top, bottom } = element.getBoundingClientRect();
    return width > 0 && height > 0 && bottom > 0 && top < window.innerHeight;
}

function canAnimate(): boolean {
    return (
        typeof document.startViewTransition === 'function' &&
        !document.hidden &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
}

/**
 * Change the shown room
 *
 * @param roomId The room that is opened or left
 * @param opening True to go into the room, false to go back to the page with its tile
 * @param update Changes the state of React
 */
export function changeRoom(roomId: string, opening: boolean, update: () => void): void {
    if (!canAnimate()) {
        update();
        return;
    }

    let named: HTMLElement | null = null;
    const unname = (): void => {
        named?.style.removeProperty('view-transition-name');
        named = null;
    };
    const nameElement = (tile: boolean): void => {
        const element = document.querySelector<HTMLElement>(
            tile ? `[${TILE_ATTRIBUTE}="${CSS.escape(roomId)}"]` : `[${HEADER_ATTRIBUTE}]`,
        );
        if (element && isOnScreen(element)) {
            element.style.setProperty('view-transition-name', TRANSITION_NAME);
            named = element;
        }
    };

    nameElement(opening);
    const transition = document.startViewTransition(() => {
        unname();
        // The browser takes the picture of the new page as soon as this function returns
        flushSync(update);
        nameElement(!opening);
    });
    // Rejected if the browser skips the animation, e.g. because the next room is opened already
    transition.ready.catch(() => {});
    void transition.finished.catch(() => {}).then(unname);
}
