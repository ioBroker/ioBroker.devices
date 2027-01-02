import {
    DEFAULT_CATEGORY_SETTINGS,
    type CategorySettings,
    type WmThemeId,
    type TileStyleId,
} from './CategorySettingsDialog';
import type { WmAcl } from './acl';
import type { NewDevices } from '../../../src/lib/deviceVisibility';
import type { CustomWidgetBase } from '../../../packages/dm-widgets/src/index';

interface SpecialTile {
    type: 'clock';
    size: '1x1' | '1x0.5' | '2x0.5' | '2x1' | '2x2';
}

export interface GuiConfig {
    root: {
        status?: boolean;
        statusFormat?: string;
        tiles?: SpecialTile[];
        title?: string;
        color?: string;
        backgroundColor?: string;
        image?: string;
        imageScope?: 'header' | 'page';
        imageStyle?: 'scrim' | 'fade' | 'texture';
        tileStyle?: TileStyleId;
        /** PWA / Chrome extension icon path */
        icon?: string;
        /** Icon shown before the root name */
        rootIcon?: string;
        /** Widget theme preset */
        wmTheme?: WmThemeId;
        /** Default category ID to show when a page is opened without hash */
        defaultCategory?: string;
        /** Hide the config/play toggle everywhere outside the admin tab */
        hideConfigButton?: boolean;
        /** Whether a device is shown that nobody has decided about, see `src/lib/deviceVisibility.ts` */
        newDevices?: NewDevices;
        /** Master switch for the per-user view permissions */
        multiUser?: boolean;
        /** View permissions of the root category */
        acl?: WmAcl;
        /** Who may configure at all */
        editors?: { groups?: string[]; users?: string[] };
        /** Explicit grouping toggle. true = render a grouped list, false/undefined = sorted list. */
        widgetsGrouped?: boolean;
        customWidgets?: CustomWidgetBase[];
        widgetOrder?: string[];
        widgetGroups?: Array<{ id: string; name: string; collapsed?: boolean; widgetIds: string[] }>;
    };
    /** Settings for the virtual Favorites category (no real ioBroker object exists). */
    favorites?: {
        name?: string;
        color?: string;
        backgroundColor?: string;
        image?: string;
        imageScope?: 'header' | 'page';
        icon?: string;
        widgetsGrouped?: boolean;
        widgetOrder?: string[];
        widgetGroups?: Array<{ id: string; name: string; collapsed?: boolean; widgetIds: string[] }>;
    };
}

type FavoritesConfig = NonNullable<GuiConfig['favorites']>;
/** The root category has no object of its own — its settings live in `guiConfig.root`. */
type RootConfig = NonNullable<GuiConfig['root']>;

/**
 * Mapping between the root category's settings and their persisted form.
 *
 * The single place that pairs the two. Keeping it in one table means a new setting cannot be
 * read but not written (or the other way round) — a mistake that silently drops the value on
 * the next reload and is hard to spot, because saving itself appears to work.
 *
 * `[settings key, config key, fallback when unset]`
 */
const ROOT_SETTING_MAP: [keyof CategorySettings, keyof RootConfig, string | undefined][] = [
    ['name', 'title', ''],
    ['color', 'color', ''],
    ['backgroundColor', 'backgroundColor', ''],
    ['image', 'image', ''],
    ['imageScope', 'imageScope', 'header'],
    ['imageStyle', 'imageStyle', 'fade'],
    ['tileStyle', 'tileStyle', 'gradient'],
    ['icon', 'icon', ''],
    ['rootIcon', 'rootIcon', ''],
    ['wmTheme', 'wmTheme', undefined],
    ['defaultCategory', 'defaultCategory', ''],
    ['hideConfigButton', 'hideConfigButton', undefined],
    ['newDevices', 'newDevices', undefined],
    ['multiUser', 'multiUser', undefined],
    ['acl', 'acl', undefined],
    ['editors', 'editors', undefined],
];

/** Settings owned by other parts of the GUI — read into the dialog, but never written back by it. */
const ROOT_READ_ONLY_KEYS = ['widgetsGrouped', 'customWidgets', 'widgetOrder', 'widgetGroups'] as const;

/**
 * Read the root category's settings out of the persisted GUI config.
 *
 * @param root Persisted root config
 * @returns Settings as the dialogs expect them
 */
export function rootConfigToSettings(root: RootConfig): CategorySettings {
    const settings = { ...DEFAULT_CATEGORY_SETTINGS } as Record<string, unknown>;
    for (const [settingKey, configKey, fallback] of ROOT_SETTING_MAP) {
        const value = (root as Record<string, unknown>)[configKey];
        settings[settingKey] = value === undefined || value === '' ? (fallback ?? value) : value;
    }
    for (const key of ROOT_READ_ONLY_KEYS) {
        settings[key] = (root as Record<string, unknown>)[key];
    }
    return settings as unknown as CategorySettings;
}

/**
 * Write the edited settings back into the persisted GUI config, keeping everything this dialog
 * does not own.
 *
 * @param root Current persisted root config
 * @param settings Edited settings
 * @returns The updated root config
 */
export function settingsToRootConfig(root: RootConfig | undefined, settings: CategorySettings): RootConfig {
    const result = { ...root } as Record<string, unknown>;
    for (const [settingKey, configKey, fallback] of ROOT_SETTING_MAP) {
        const value = (settings as unknown as Record<string, unknown>)[settingKey];
        // Empty strings are only persisted where the reader expects one; otherwise drop the key
        result[configKey] = value || (fallback === '' ? '' : undefined);
    }
    return result;
}

/** Settings of the favorites, as the dialogs expect them */
export function favoritesConfigToSettings(favorites: FavoritesConfig): CategorySettings {
    return {
        name: favorites.name || '',
        color: favorites.color || '',
        backgroundColor: favorites.backgroundColor || '',
        image: favorites.image || '',
        imageScope: favorites.imageScope || 'header',
        icon: favorites.icon || '',
        widgetsGrouped: favorites.widgetsGrouped,
        widgetOrder: favorites.widgetOrder,
        widgetGroups: favorites.widgetGroups,
    };
}

/** What the settings dialog of the favorites edits, in the form it is stored */
export function settingsToFavoritesConfig(settings: CategorySettings): FavoritesConfig {
    return {
        name: settings.name || '',
        color: settings.color || '',
        backgroundColor: settings.backgroundColor || '',
        image: settings.image || '',
        imageScope: settings.imageScope || 'header',
        icon: settings.icon || '',
    };
}

/** The configuration with some changes, everything else is kept */
export function changeGuiConfig(
    config: GuiConfig | undefined,
    root?: Partial<RootConfig>,
    favorites?: FavoritesConfig,
): GuiConfig {
    const result: GuiConfig = { ...config, root: { ...config?.root, ...root } };
    if (favorites) {
        result.favorites = { ...config?.favorites, ...favorites };
    }
    return result;
}
