/**
 * What is shown, as the hash of the page (pure logic): `#Room/SubRoom?search=...&dialog=...`. The start page is `#root`.
 */
import type { CategoryInfo } from '../../../packages/dm-widgets/src/index';
import { ROOT_CATEGORY } from './categoryIds';
import { parseSearchQuery, toSearchQuery, type SearchRequest } from './search';

type GetName = (category: CategoryInfo) => string;

/** The parts of a hash: the path of the category, the open dialog of a widget and the search */
export function parseHash(hash: string): { path: string; dialogId: string | null; search: SearchRequest | null } {
    const raw = hash.startsWith('#') ? hash.substring(1) : hash;
    const qIdx = raw.indexOf('?');
    if (qIdx < 0) {
        return { path: raw, dialogId: null, search: null };
    }
    const path = raw.substring(0, qIdx);
    const params = new URLSearchParams(raw.substring(qIdx + 1));
    return { path, dialogId: params.get('dialog'), search: parseSearchQuery(params) };
}

/** The path of a category by the names from the start page down to it, empty for the start page itself */
function getPath(category: CategoryInfo | undefined, categories: CategoryInfo[], getName: GetName): string {
    const segments: string[] = [];
    let current = category;
    while (current && String(current.id) !== ROOT_CATEGORY) {
        segments.unshift(encodeURIComponent(getName(current)));
        const parent = String(current.parent);
        current = categories.find(c => String(c.id) === parent);
    }
    return segments.join('/');
}

/**
 * The hash of a category, without dialog and search
 *
 * @param category The category, the start page if it is missing
 * @param categories All categories
 * @param getName Name of a category
 */
export function getCategoryHash(
    category: CategoryInfo | undefined,
    categories: CategoryInfo[],
    getName: GetName,
): string {
    return `#${getPath(category, categories, getName) || 'root'}`;
}

/** Add the search and the open dialog to the hash of a category */
export function addToHash(categoryHash: string, dialogId?: string | null, search?: SearchRequest | null): string {
    const query: string[] = [];
    if (search) {
        query.push(toSearchQuery(search));
    }
    if (dialogId) {
        query.push(`dialog=${encodeURIComponent(dialogId)}`);
    }
    return query.length ? `${categoryHash}?${query.join('&')}` : categoryHash;
}

/**
 * Find a category by its path
 *
 * @param path Path as in the hash, without `#`
 * @param categories All categories
 * @param getName Name of a category
 * @param getFavorites The category of the favorites, which is not among the others
 */
export function findCategoryByPath(
    path: string,
    categories: CategoryInfo[],
    getName: GetName,
    getFavorites: () => CategoryInfo | null,
): CategoryInfo | undefined {
    if (!path || path === 'root') {
        return categories.find(c => String(c.id) === ROOT_CATEGORY);
    }

    // Walk down from root matching names at each level
    let parentId = ROOT_CATEGORY;
    let found: CategoryInfo | undefined;
    for (const segment of path.split('/').map(s => decodeURIComponent(s))) {
        found = categories.find(c => String(c.parent) === parentId && getName(c) === segment);
        if (!found && parentId === ROOT_CATEGORY) {
            const favorites = getFavorites();
            found = favorites && getName(favorites) === segment ? favorites : undefined;
        }
        if (!found) {
            return undefined;
        }
        parentId = String(found.id);
    }
    return found;
}
