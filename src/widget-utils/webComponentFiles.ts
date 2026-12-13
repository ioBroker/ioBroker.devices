/**
 * The manifest files of `common.webComponents` of an adapter, as the frontend gets them.
 *
 * The contract of `@iobroker/web-components` allows two forms of an entry: the path of the manifest, or its short
 * form, an object with the path in `manifest` and the tag, name, icon and size of the component (written by
 * `iob-web-components sync-io-package`, e.g. by trips, flow or echarts). Only the path is passed on: the frontend
 * reads the manifest itself. Entries without a path are left out.
 *
 * No imports: the test transpiles and loads this file alone.
 *
 * @param list `common.webComponents` of an instance object
 */
export function getWebComponentFiles(list: unknown): string[] {
    const files: string[] = [];
    if (!Array.isArray(list)) {
        return files;
    }
    for (const entry of list) {
        let file: unknown = entry;
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            file = (entry as { manifest?: unknown }).manifest;
        }
        if (typeof file === 'string' && file && !files.includes(file)) {
            files.push(file);
        }
    }
    return files;
}
