/**
 * Settings of a tablet on the wall and what is due after a time without a touch (pure logic).
 *
 * The settings belong to the device, not to the home: another browser with the same user is no wall tablet. So they are
 * in the localStorage of the device and not in the configuration of the instance.
 */

const STORAGE_KEY = 'wm_wallTablet';

const SCREENSAVERS = ['off', 'clock', 'black'] as const;
export type Screensaver = (typeof SCREENSAVERS)[number];

export interface WallTabletSettings {
    enabled: boolean;
    /** Do not let the display go off */
    keepAwake: boolean;
    /** Minutes without a touch until the start page is shown; 0 = never */
    homeAfter: number;
    screensaver: Screensaver;
    /** Minutes without a touch until the screensaver starts */
    screensaverAfter: number;
}

/** The times offered in the dialog, in minutes */
export const WALL_TABLET_MINUTES = [1, 2, 5, 10, 15, 30, 60];

export const DEFAULT_WALL_TABLET: WallTabletSettings = {
    enabled: false,
    keepAwake: true,
    homeAfter: 2,
    screensaver: 'clock',
    screensaverAfter: 5,
};

/**
 * Read the settings
 *
 * @param stored What the localStorage holds
 * @param query Query of the page. `wallTablet=1` or `=0` switches the mode, for a tablet on which nobody can configure
 * @returns The settings; what is missing or wrong gets its default
 */
export function parseWallTablet(stored: string | null, query: string): WallTabletSettings {
    let raw: Partial<Record<keyof WallTabletSettings, unknown>> = {};
    try {
        raw = (JSON.parse(stored || '{}') as typeof raw | null) || {};
    } catch {
        // Start with the defaults
    }
    const flag = (value: unknown, preset: boolean): boolean => (typeof value === 'boolean' ? value : preset);
    const minutes = (value: unknown, preset: number, never?: boolean): number =>
        typeof value === 'number' && (value > 0 || (never && value === 0)) ? value : preset;
    const requested = new URLSearchParams(query).get('wallTablet');
    const preset = DEFAULT_WALL_TABLET;
    return {
        enabled: requested === null ? flag(raw.enabled, preset.enabled) : !['0', 'false', 'off'].includes(requested),
        keepAwake: flag(raw.keepAwake, preset.keepAwake),
        homeAfter: minutes(raw.homeAfter, preset.homeAfter, true),
        screensaver: SCREENSAVERS.find(type => type === raw.screensaver) ?? preset.screensaver,
        screensaverAfter: minutes(raw.screensaverAfter, preset.screensaverAfter),
    };
}

/**
 * The settings of this device
 *
 * @param query Query of the page
 */
export function loadWallTablet(query: string): WallTabletSettings {
    try {
        return parseWallTablet(window.localStorage.getItem(STORAGE_KEY), query);
    } catch {
        // Storage can be unavailable (private mode, embedded frame)
        return parseWallTablet(null, query);
    }
}

/**
 * Keep the settings on this device
 *
 * @param settings The settings
 */
export function storeWallTablet(settings: WallTabletSettings): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // They apply until the page is loaded again
    }
}

/**
 * What is due after a time without a touch
 *
 * @param settings Settings of the device
 * @param idle Time since the last touch, in ms
 * @returns Whether it is time for the start page and for the screensaver, and in how many ms to look again
 */
export function getDue(
    settings: WallTabletSettings,
    idle: number,
): { home: boolean; screensaver: boolean; next: number | null } {
    const home = settings.homeAfter * 60_000;
    const screensaver = settings.screensaver === 'off' ? 0 : settings.screensaverAfter * 60_000;
    const pending = [home, screensaver].filter(time => time > idle);
    return {
        home: home > 0 && idle >= home,
        screensaver: screensaver > 0 && idle >= screensaver,
        next: pending.length ? Math.min(...pending) - idle : null,
    };
}

/**
 * Place of the clock of the screensaver. It moves every minute, so that nothing burns into the display.
 *
 * @param minute Number of the minute
 * @returns Position in the free space, 0..1 from the left and from the top
 */
export function getClockPlace(minute: number): { x: number; y: number } {
    // Both steps share no divisor with the number of places, so all 11 × 7 are visited in turn
    return { x: ((minute * 4) % 11) / 10, y: ((minute * 3) % 7) / 6 };
}
