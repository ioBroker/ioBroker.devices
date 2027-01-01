/**
 * The lines of the device list as they are in the table, and which of them have to be drawn. A line costs several
 * milliseconds, so only those in view are in the DOM, see `RowWindow.tsx`. Pure logic with type imports only, so
 * test/listRows.test.js can load this file alone.
 */
import type { ListItem } from '../../types';

/** One line of the table */
export interface ListRow {
    item: ListItem;
    /** Number of direct children, whether they are shown or not */
    children: number;
    /** Whether the children follow */
    expanded: boolean;
}

/** Known heights in pixels. Never changed in place */
export interface RowHeights {
    /** What the lines of one kind have in common */
    kinds: ReadonlyMap<string, number>;
    /** The lines that differ from their kind */
    rows: ReadonlyMap<string, number>;
}

/** A line (its index), or a gap in place of the lines `from` to `to` (not included) */
export type Piece = number | { from: number; to: number };

export const NO_HEIGHTS: RowHeights = { kinds: new Map(), rows: new Map() };

/** Until the first line of a kind is measured */
const DEFAULT_HEIGHT = 45;

/** These folders exist only because of the devices in them */
const VIRTUAL_FOLDERS = ['alias.0.automatically_detected', 'alias.0.linked_devices'];

/**
 * The lines of the table in their order
 *
 * @param items The items of the list, already filtered with `applyListFilter`
 * @param isExpanded Whether an item with children is open
 * @param closing Items that are closed, but whose children are still in the table until their animation is over
 */
export function getRows(
    items: ListItem[],
    isExpanded: (item: ListItem) => boolean,
    closing: readonly string[] = [],
): ListRow[] {
    const childrenOf = new Map<string, ListItem[]>();
    const roots: ListItem[] = [];
    for (const item of items) {
        const siblings = item.parent ? childrenOf.get(item.parent) : roots;
        if (siblings) {
            siblings.push(item);
        } else {
            childrenOf.set(item.parent!, [item]);
        }
    }

    const rows: ListRow[] = [];
    const add = (item: ListItem): void => {
        if (!item.visible && !item.hasVisibleChildren) {
            return;
        }
        const children = childrenOf.get(item.id) || [];
        if (!children.length && VIRTUAL_FOLDERS.includes(item.id)) {
            return;
        }
        const expanded = !!children.length && isExpanded(item);
        rows.push({ item, children: children.length, expanded });
        if (expanded || closing.includes(item.id)) {
            children.forEach(add);
        }
    };
    roots.forEach(add);
    return rows;
}

/** Where every line starts. The last entry is the height of all lines */
export function getTops(rows: { id: string; kind: string }[], heights: RowHeights): number[] {
    const tops = [0];
    rows.forEach(({ id, kind }, i) =>
        tops.push(tops[i] + (heights.rows.get(id) ?? heights.kinds.get(kind) ?? DEFAULT_HEIGHT)),
    );
    return tops;
}

/** The lines between two positions: the first one and the one after the last */
export function getRange(tops: number[], from: number, to: number): [number, number] {
    const count = tops.length - 1;
    /** The first line that ends below `y` */
    const find = (y: number): number => {
        let low = 0;
        let high = count;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (tops[middle + 1] > y) {
                high = middle;
            } else {
                low = middle + 1;
            }
        }
        return low;
    };
    const first = find(from);
    let last = first;
    while (last < count && tops[last] < to) {
        last++;
    }
    return [first, last];
}

/** What to draw: the lines of the range and some others, with gaps in between */
export function getPieces(count: number, [first, last]: [number, number], keep: Iterable<number> = []): Piece[] {
    const indexes = new Set<number>();
    for (let i = first; i < last; i++) {
        indexes.add(i);
    }
    for (const i of keep) {
        if (i >= 0 && i < count) {
            indexes.add(i);
        }
    }
    const pieces: Piece[] = [];
    let next = 0;
    for (const i of [...indexes].sort((a, b) => a - b)) {
        if (i > next) {
            pieces.push({ from: next, to: i });
        }
        pieces.push(i);
        next = i + 1;
    }
    if (next < count) {
        pieces.push({ from: next, to: count });
    }
    return pieces;
}

/**
 * Remember the measured heights
 *
 * @returns the same object if nothing is new, so it can be used as a state
 */
export function learnHeights(
    heights: RowHeights,
    measured: { id: string; kind: string; height: number }[],
): RowHeights {
    let kinds: Map<string, number> | undefined;
    let rows: Map<string, number> | undefined;
    for (const { id, kind, height } of measured) {
        const common = (kinds || heights.kinds).get(kind);
        const known = (rows || heights.rows).get(id) ?? common;
        if (!height || (known !== undefined && Math.abs(known - height) < 0.5)) {
            continue;
        }
        if (common === undefined) {
            kinds ||= new Map(heights.kinds);
            kinds.set(kind, height);
        } else {
            rows ||= new Map(heights.rows);
            rows.set(id, height);
        }
    }
    return kinds || rows ? { kinds: kinds || heights.kinds, rows: rows || heights.rows } : heights;
}

/** The longest texts, each of them once. The widest one is most likely among them */
export function getLongest<T>(values: Iterable<T>, getText: (value: T) => string, count: number): T[] {
    const byText = new Map<string, T>();
    for (const value of values) {
        const text = getText(value);
        if (text && !byText.has(text)) {
            byText.set(text, value);
        }
    }
    return [...byText]
        .sort(([a], [b]) => b.length - a.length)
        .slice(0, count)
        .map(([, value]) => value);
}
