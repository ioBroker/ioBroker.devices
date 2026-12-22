/**
 * The page of a single widget, `tile.html`; what the app asks for and is told: `tileRequest.ts`
 */
import React, { useEffect, useRef, useState } from 'react';

import { notifyTileApp } from './tileRequest';

/** The app gives up on a widget after this time, in ms: the settings of a category come after its devices */
const MISSING_AFTER = 5000;

/** An open dialog or menu of MUI; one that is kept in the page while it is closed does not count */
function hasDialog(): boolean {
    return !!document.querySelector('body > .MuiModal-root:not(.MuiModal-hidden)');
}

/**
 * The page around the widget: a grid with the columns of the app, so that the widget gets the same size as there
 *
 * @param props Properties
 * @param props.columns Number of columns
 * @param props.children The widget in its grid cell, or null if it is not there (yet)
 */
export function TilePage(props: { columns: number; children: React.ReactNode }): React.JSX.Element {
    const box = useRef<HTMLDivElement>(null);
    // While a dialog is open, the app gives the page the whole screen; the widget behind it keeps its size
    const [frozenWidth, setFrozenWidth] = useState<number | null>(null);
    const found = !!props.children;

    useEffect(() => {
        if (found) {
            notifyTileApp({ type: 'ready' });
            return undefined;
        }
        const timer = setTimeout(() => notifyTileApp({ type: 'error', message: 'not found' }), MISSING_AFTER);
        return () => clearTimeout(timer);
    }, [found]);

    useEffect(() => {
        let open = false;
        const check = (): void => {
            const now = hasDialog();
            if (now !== open) {
                open = now;
                setFrozenWidth(now ? box.current?.offsetWidth || null : null);
                notifyTileApp({ type: 'dialog', open: now });
            }
        };
        const observer = new MutationObserver(check);
        // The dialogs are children of the body; closing one that is kept only changes its class
        observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    return (
        <div
            ref={box}
            style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))`,
                gap: 12,
                width: frozenWidth ?? '100%',
                // Not in the corner of the screen behind the dialog, which is a child of the body
                visibility: frozenWidth === null ? undefined : 'hidden',
            }}
        >
            {props.children}
        </div>
    );
}
