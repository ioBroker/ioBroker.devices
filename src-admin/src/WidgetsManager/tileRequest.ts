/**
 * One widget alone on a page, `tile.html`: how an app that draws the rooms and devices itself shows the widgets
 * that exist only in the browser - web components, plugins, gauges … Each of them gets a WebView of its own, that
 * has exactly the size of the tile.
 *
 * What to show stands in the hash as JSON (it never reaches a server log), see {@link TileRequest}. The page tells
 * the app through `window.DevicesAndroid.postMessage` (iOS: `webkit.messageHandlers.devices`) what happens:
 *
 * - `{"type": "ready"}`: the widget is drawn
 * - `{"type": "error", "message"}`: there is nothing to draw
 * - `{"type": "dialog", "open"}`: a dialog opened or closed; it needs more room than a tile has
 * - `{"type": "navigate", "category"}`: the widget wants another category shown
 */
/** The widget to show */
export interface TileRequest {
    /** Instance of devices, like `devices.0` */
    instance: string;
    /** ID of the category the widget belongs to */
    category: string;
    /** ID of the custom widget */
    widget: string;
    /** Number of grid columns the page is wide: the span of the tile, or all of the screen for a full-width one */
    columns: number;
    theme?: 'light' | 'dark';
}

type TileMessage =
    | { type: 'ready' }
    | { type: 'error'; message: string }
    | { type: 'dialog'; open: boolean }
    | { type: 'navigate'; category: string };

/**
 * Read the request from the hash
 *
 * @param hash `window.location.hash`
 * @returns The request, or null if it is none
 */
export function parseTileRequest(hash: string): TileRequest | null {
    try {
        const request: Partial<TileRequest> = JSON.parse(decodeURIComponent(hash.replace(/^#/, '')));
        if (typeof request.category !== 'string' || typeof request.widget !== 'string') {
            return null;
        }
        return {
            instance: /^devices\.\d+$/.test(String(request.instance)) ? request.instance! : 'devices.0',
            category: request.category,
            widget: request.widget,
            columns: Math.min(24, Math.max(1, Math.round(Number(request.columns)) || 1)),
            theme: request.theme === 'dark' || request.theme === 'light' ? request.theme : undefined,
        };
    } catch {
        return null;
    }
}

/** Tell the app around the page what happened; nothing happens in a browser */
export function notifyTileApp(message: TileMessage): void {
    const app = window as unknown as {
        DevicesAndroid?: { postMessage: (json: string) => void };
        webkit?: { messageHandlers?: { devices?: { postMessage: (json: string) => void } } };
    };
    const json = JSON.stringify(message);
    app.DevicesAndroid?.postMessage(json);
    app.webkit?.messageHandlers?.devices?.postMessage(json);
}
