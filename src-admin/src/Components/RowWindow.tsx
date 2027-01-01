import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDndContext } from '@dnd-kit/core';

import { TableBody } from '@mui/material';

import {
    getPieces,
    getRange,
    getTops,
    learnHeights,
    NO_HEIGHTS,
    type Piece,
    type RowHeights,
} from './helpers/listRows';
import { canAnimateRows } from './helpers/rowAnimation';

/** The lines are drawn that far above and below the view, in pixels */
const OVERSCAN = 300;
/** The drawn lines change only after scrolling that far, in pixels */
const STEP = 150;

export interface WindowRow {
    /** Also the ID of the first cell, with the prefix `td_` */
    id: string;
    /** Lines of the same kind usually have the same height */
    kind: string;
    /** Whether it slides in when it is new in the list */
    slideIn: boolean;
}

export interface RowWindowHandle {
    /** The IDs of the lines in view: of the current ones, or of others that would be shown instead of them */
    getRowsInView: (rows?: WindowRow[]) => string[];
    /** Bring a line to the middle of the view */
    scrollToRow: (id: string, smooth: boolean) => void;
    /** The height of those lines which are not drawn because of this gap (a row with `data-space`) */
    getHiddenHeight: (gap: HTMLTableRowElement, isWanted: (id: string) => boolean) => number;
}

interface RowWindowProps<Row extends WindowRow> {
    ref?: React.Ref<RowWindowHandle>;
    bodyRef: React.RefObject<HTMLTableSectionElement | null>;
    /** A row that is always there, before all others */
    header: React.JSX.Element;
    rows: Row[];
    /** Must return the same element as long as nothing has changed in the line, so scrolling draws only the new ones */
    renderRow: (row: Row) => React.JSX.Element;
    /** Lines that are drawn although they are not in view */
    keep: string[];
}

/** The element that scrolls the table */
function getScroller(body: HTMLElement | null): HTMLElement | null {
    let el = body?.parentElement;
    while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY)) {
        el = el.parentElement;
    }
    return el || null;
}

/** Position of the view in the table body, as it is or as it would be with another height of all lines */
function getView(body: HTMLElement | null, height?: number): { top: number; height: number } {
    const scroller = getScroller(body);
    if (!body || !scroller) {
        return { top: 0, height: window.innerHeight };
    }
    const bodyRect = body.getBoundingClientRect();
    const top = scroller.getBoundingClientRect().top + scroller.clientTop - bodyRect.top;
    if (height === undefined) {
        return { top, height: scroller.clientHeight };
    }
    // A shorter list cannot be scrolled that far
    const maxScroll = Math.max(0, scroller.scrollHeight - bodyRect.height + height - scroller.clientHeight);
    return { top: top - Math.max(0, scroller.scrollTop - maxScroll), height: scroller.clientHeight };
}

/** The body of a long table: only the lines in view are in the DOM, rows without content take the place of the others */
export default function RowWindow<Row extends WindowRow>(props: RowWindowProps<Row>): React.JSX.Element {
    const { ref, bodyRef, header, rows, renderRow, keep } = props;
    const [top, setTop] = useState(0);
    const [height, setHeight] = useState(window.innerHeight);
    const [heights, setHeights] = useState<RowHeights>(NO_HEIGHTS);
    const width = useRef(0);
    /** All lines of the last rendering, also those that were not drawn */
    const known = useRef<ReadonlySet<string>>(new Set());
    // The dragged line has to stay, else it could not be dropped after scrolling
    const dragged = useDndContext().active?.id;

    const tops = useMemo(() => getTops(rows, heights), [rows, heights]);

    const pieces = useMemo((): Piece[] => {
        const range = getRange(tops, top - OVERSCAN, top + STEP + height + OVERSCAN);
        const ids = new Set(keep);
        const kept: number[] = [];
        if (ids.size || dragged) {
            rows.forEach(({ id }, i) => (ids.has(id) || `drag-${id}` === dragged) && kept.push(i));
        }
        return getPieces(rows.length, range, kept);
    }, [rows, tops, top, height, keep, dragged]);

    const updateView = useCallback((): void => {
        const view = getView(bodyRef.current);
        setTop(Math.floor(view.top / STEP) * STEP);
        setHeight(view.height);
    }, [bodyRef]);

    useEffect(() => {
        const scroller = getScroller(bodyRef.current);
        if (!scroller) {
            return undefined;
        }
        const onResize = (): void => {
            if (width.current !== scroller.clientWidth) {
                // Other columns or line breaks
                width.current = scroller.clientWidth;
                setHeights(NO_HEIGHTS);
            }
            updateView();
        };
        const observer = new ResizeObserver(onResize);
        observer.observe(scroller);
        scroller.addEventListener('scroll', updateView, { passive: true });
        return () => {
            observer.disconnect();
            scroller.removeEventListener('scroll', updateView);
        };
    }, [bodyRef, updateView]);

    // Before the browser paints, so a wrong guess is never seen
    useLayoutEffect(() => {
        const measured: { id: string; kind: string; height: number }[] = [];
        const added: HTMLTableRowElement[] = [];
        const drawn = new Map<string, HTMLTableRowElement>();
        for (const row of Array.from(bodyRef.current?.rows || [])) {
            drawn.set(row.cells[0]?.id.substring('td_'.length), row);
        }
        for (const piece of pieces) {
            const row = typeof piece === 'number' ? rows[piece] : null;
            const el = row && drawn.get(row.id);
            if (el) {
                measured.push({ id: row.id, kind: row.kind, height: el.getBoundingClientRect().height });
                if (row.slideIn && !known.current.has(row.id)) {
                    added.push(el);
                }
            }
        }
        setHeights(learnHeights(heights, measured));
        updateView();

        // New lines slide in, e.g. when the list is loaded or the filter changes, but not those that only come into
        // view. For the lines of an opened or closed folder `animateRows` takes over
        if (added.length && canAnimateRows()) {
            added.forEach(el =>
                el.animate(
                    { opacity: [0, 1], transform: ['translateY(-8px)', 'none'] },
                    { duration: 200, easing: 'ease-out' },
                ),
            );
        }
        known.current = new Set(rows.map(({ id }) => id));
    }, [bodyRef, rows, pieces, heights, updateView]);

    useImperativeHandle(
        ref,
        () => ({
            getRowsInView: (others = rows) => {
                const otherTops = getTops(others, heights);
                const view = getView(bodyRef.current, otherTops[others.length]);
                const [first, last] = getRange(otherTops, view.top, view.top + view.height);
                return others.slice(first, last).map(({ id }) => id);
            },
            scrollToRow: (id, smooth) => {
                const scroller = getScroller(bodyRef.current);
                const index = rows.findIndex(row => row.id === id);
                if (scroller && index !== -1) {
                    const middle = (tops[index] + tops[index + 1]) / 2;
                    const view = getView(bodyRef.current);
                    scroller.scrollTo({
                        top: scroller.scrollTop + middle - view.top - view.height / 2,
                        behavior: smooth ? 'smooth' : 'auto',
                    });
                }
            },
            getHiddenHeight: (gap, isWanted) => {
                const [from, to] = (gap.dataset.space || '0-0').split('-').map(Number);
                let sum = 0;
                for (let i = from; i < to && i < rows.length; i++) {
                    if (isWanted(rows[i].id)) {
                        sum += tops[i + 1] - tops[i];
                    }
                }
                return sum;
            },
        }),
        [bodyRef, rows, tops, heights],
    );

    let gaps = 0;
    return (
        <TableBody ref={bodyRef}>
            {header}
            {pieces.map(piece => {
                if (typeof piece === 'number') {
                    return renderRow(rows[piece]);
                }
                const space = tops[piece.to] - tops[piece.from];
                return (
                    <tr
                        key={`space_${gaps++}`}
                        aria-hidden="true"
                        data-space={`${piece.from}-${piece.to}`}
                        // The browser keeps what is in view in its place. It must not do so with a gap, which becomes
                        // another one after a jump
                        style={{ height: space, overflowAnchor: 'none' }}
                    >
                        <td style={{ padding: 0, border: 0, height: space }} />
                    </tr>
                );
            })}
        </TableBody>
    );
}
