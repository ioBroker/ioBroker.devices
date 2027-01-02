const { existsSync, readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

const WIDGETS_MANAGER = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager');

/** What the tested files need of the GUI library: texts are not translated */
const GUI = { I18n: { t: (text, ...args) => [text, ...args].join(' '), getLanguage: () => 'en' } };

/**
 * Transpile a file of `src-admin/src/WidgetsManager` together with the files it imports and load it without React and
 * the bundler. Files in other folders are given relative to this one.
 *
 * @param {string} name Path of the file without extension, e.g. `Widgets/format`
 * @param {Record<string, object>} stubs Replacements for components, by the name of their file
 * @returns {any} Exports of the file
 */
module.exports = function loadSource(name, stubs = {}) {
    const loaded = {};

    const load = file => {
        if (loaded[file]) {
            return loaded[file];
        }
        const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
            fileName: file,
        });
        const mod = new Module(file);
        mod.filename = file;
        mod.paths = module.paths;
        mod.require = id => {
            const stub = stubs[id.split('/').pop()];
            if (stub) {
                return stub;
            }
            if (id === '@iobroker/gui-components') {
                return GUI;
            }
            if (!id.startsWith('.')) {
                return require(id);
            }
            const path = `${join(dirname(file), id)}.ts`;
            if (!existsSync(path)) {
                throw new Error(`${file} imports ${id}: give a stub for it`);
            }
            return load(path);
        };
        mod._compile(outputText, file);
        loaded[file] = mod.exports;
        return mod.exports;
    };

    return load(`${join(WIDGETS_MANAGER, name)}.ts`);
};
