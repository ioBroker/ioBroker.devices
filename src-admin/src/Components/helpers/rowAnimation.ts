/**
 * Opening and closing of folders in a table. The height of a table row cannot be animated, so the rows of the folder
 * fade while all rows below them slide to their new place, over the rows of the folder.
 *
 * The animations end by themselves or with `cancel`, so no row keeps a compositing layer afterwards: one layer per
 * row makes a long list slow in Safari.
 */

/** Time the rows below the folder need to make room or to close the gap */
const SLIDE_MS = 200;
const SLIDE_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';
const FADE_IN_MS = 200;
const FADE_OUT_MS = 150;
/** The rows of an opened folder come one after the other... */
const STAGGER_MS = 15;
/** ...but a long folder must not take longer than a short one */
const MAX_STAGGERED_ROWS = 10;
const FADE_OFFSET = 'translateY(-8px)';

export function canAnimateRows(): boolean {
    return (
        typeof Element.prototype.animate === 'function' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

/**
 * The background of a sliding row. Rows are transparent, so the text of the folder would be readable through them:
 * put the color of the row on top of the surface the table lies on.
 */
function getOpaqueBackground(row: HTMLTableRowElement, surface: CSSStyleDeclaration | null): PropertyIndexedKeyframes {
    if (!surface) {
        return {};
    }
    const { backgroundColor } = getComputedStyle(row);
    const layers = [`linear-gradient(${backgroundColor}, ${backgroundColor})`];
    if (surface.backgroundImage !== 'none') {
        // In the dark mode MUI lightens a paper with an image
        layers.push(surface.backgroundImage);
    }
    const image = layers.join(', ');
    return {
        backgroundColor: [surface.backgroundColor, surface.backgroundColor],
        backgroundImage: [image, image],
    };
}

/**
 * Animate the rows of opened or closed folders. They must be in the table: just added or not yet removed. Rows that are
 * not in view may be missing, with a gap in their place (a row with `data-space`, see `RowWindow.tsx`).
 *
 * @param body the table body
 * @param isMember tells whether a row belongs to the folders that are opened or closed
 * @param getHiddenHeight the height of those rows of the folders that are missing because of this gap
 * @param opening true if the folders were opened
 * @param onFinish called after the last animation, but not after `cancel`. The closed rows stay invisible until
 * `cancel`, so remove them first and cancel then.
 * @returns cancel function, may be called at any time
 */
export function animateRows(
    body: HTMLTableSectionElement,
    isMember: (row: HTMLTableRowElement) => boolean,
    getHiddenHeight: (gap: HTMLTableRowElement) => number,
    opening: boolean,
    onFinish?: () => void,
): () => void {
    const viewBottom = window.innerHeight;
    const members: HTMLTableRowElement[] = [];
    const movers: { row: HTMLTableRowElement; shift: number; background: PropertyIndexedKeyframes }[] = [];
    const paper = body.closest('.MuiPaper-root');
    const surface = paper && getComputedStyle(paper);

    // Measure everything first: an animation started in between would force a new layout for every row
    let shift = 0;
    for (const row of Array.from(body.rows)) {
        if (row.dataset.space) {
            shift += getHiddenHeight(row);
            continue;
        }
        const { top, bottom, height } = row.getBoundingClientRect();
        if (isMember(row)) {
            shift += height;
            if (bottom > 0 && top < viewBottom) {
                members.push(row);
            }
        } else if (top - shift >= viewBottom) {
            // This row and all that follow are outside the window at both ends of the way
            break;
        } else if (shift && bottom > 0) {
            movers.push({ row, shift, background: getOpaqueBackground(row, surface) });
        }
    }

    const animations = members.map((row, i) =>
        opening
            ? row.animate(
                  { opacity: [0, 1], transform: [FADE_OFFSET, 'none'] },
                  {
                      duration: FADE_IN_MS,
                      delay: Math.min(i, MAX_STAGGERED_ROWS) * STAGGER_MS,
                      easing: 'ease-out',
                      fill: 'backwards',
                  },
              )
            : row.animate(
                  { opacity: [1, 0], transform: ['none', FADE_OFFSET] },
                  { duration: FADE_OUT_MS, easing: 'ease-in', fill: 'forwards' },
              ),
    );
    for (const { row, shift: distance, background } of movers) {
        const away = `translateY(${-distance}px)`;
        animations.push(
            row.animate(
                { ...background, transform: opening ? [away, 'none'] : ['none', away] },
                { duration: SLIDE_MS, easing: SLIDE_EASING, fill: opening ? 'none' : 'forwards' },
            ),
        );
    }

    let canceled = false;
    Promise.all(animations.map(animation => animation.finished))
        .then(() => {
            if (!canceled) {
                onFinish?.();
            }
        })
        // `finished` is rejected by `cancel`
        .catch(() => {});

    return () => {
        canceled = true;
        animations.forEach(animation => animation.cancel());
    };
}
