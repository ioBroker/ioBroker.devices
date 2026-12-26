const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** Transpiled and loaded here like `acl.ts` in acl.test.js; of the type detector it needs the types only */
function load(name) {
    const file = join(__dirname, '..', 'src-admin', 'src', 'WidgetsManager', `${name}.ts`);
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod.paths = module.paths;
    mod._compile(outputText, file);
    return mod.exports;
}

const { removeWidgetFromLayout } = load('groupUtils');

const layout = () => ({
    customWidgets: [{ id: 'custom_clock' }, { id: 'custom_flow', favorite: true }],
    widgetOrder: ['alias.0.Lamp', 'custom_flow', 'custom_clock'],
    widgetGroups: [
        { id: 'lights', name: 'wm_group_Lights', widgetIds: ['alias.0.Lamp'] },
        { id: 'widgets', name: 'wm_group_Widgets', widgetIds: ['custom_flow', 'custom_clock'] },
    ],
});

describe('removeWidgetFromLayout', () => {
    it('takes a custom widget out of the widgets, the order and the groups at once', () => {
        assert.deepEqual(removeWidgetFromLayout(layout(), 'custom_flow'), {
            customWidgets: [{ id: 'custom_clock' }],
            widgetOrder: ['alias.0.Lamp', 'custom_clock'],
            widgetGroups: [
                { id: 'lights', name: 'wm_group_Lights', widgetIds: ['alias.0.Lamp'] },
                { id: 'widgets', name: 'wm_group_Widgets', widgetIds: ['custom_clock'] },
            ],
        });
    });

    it('returns only the parts that change', () => {
        assert.deepEqual(removeWidgetFromLayout({ ...layout(), widgetGroups: undefined }, 'alias.0.Lamp'), {
            widgetOrder: ['custom_flow', 'custom_clock'],
        });
        // a new widget has no place in the order and the groups yet
        assert.deepEqual(removeWidgetFromLayout({ customWidgets: [{ id: 'custom_new' }] }, 'custom_new'), {
            customWidgets: [],
        });
    });

    it('returns null for a widget the category does not know', () => {
        assert.equal(removeWidgetFromLayout(layout(), 'custom_other'), null);
        assert.equal(removeWidgetFromLayout({}, 'custom_other'), null);
    });

    it('leaves the given layout untouched', () => {
        const before = layout();
        removeWidgetFromLayout(before, 'custom_flow');
        assert.deepEqual(before, layout());
    });
});

describe('autoGroupItems', () => {
    const { autoGroupItems } = load('groupUtils');
    const widget = (id, type) => ({ type: 'widget', id, data: { control: { type } } });

    it('puts a presence sensor into the group of the motion sensors', () => {
        const groups = autoGroupItems([widget('a', 'motion'), widget('b', 'presence'), widget('c', 'light')]);
        const group = groups.find(g => g.widgetIds.includes('b'));
        assert.deepEqual(group.widgetIds, ['a', 'b']);
        assert.notEqual(group.id, 'other');
    });
});
