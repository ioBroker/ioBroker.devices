const { strict: assert } = require('node:assert');
const loadSource = require('./loadSource');

const stubs = {
    CategorySettingsDialog: {
        DEFAULT_CATEGORY_SETTINGS: { name: '', color: '', backgroundColor: '', image: '', imageScope: 'header' },
    },
};
const ROOT = '__root__';
const FAVORITES = '__favorites__';
const INSTANCE = 'devices.0';

const { changeGuiConfig, rootConfigToSettings, settingsToFavoritesConfig, settingsToRootConfig } = loadSource(
    'guiConfig',
    stubs,
);
const { readCategorySettings, removeUnknownTiles } = loadSource('categorySettings', stubs);
const { readAllWidgetSettings, readWidgetSettings, writeWidgetSettings } = loadSource('widgetSettings', stubs);
const { CategoryStorage, getNewCategoryId } = loadSource('CategoryStorage', stubs);
const { addFavorites, getFavoritesCategory } = loadSource('favorites', stubs);
const { addToHash, findCategoryByPath, getCategoryHash, parseHash } = loadSource('categoryHash', stubs);

const clone = obj => JSON.parse(JSON.stringify(obj));
const room = (id, parent = ROOT, extra = {}) => ({ id, type: 'category', parent, name: id, ...extra });
const widget = (id, parent, extra = {}) => ({ id, type: 'widget', parent, name: id, ...extra });

describe('WidgetsManager configuration of the GUI', () => {
    it('reads back the settings of the start page', () => {
        const settings = { name: 'Home', color: '#111111', wmTheme: 'dark', multiUser: true, rootIcon: 'x.svg' };
        const stored = clone(settingsToRootConfig({ widgetOrder: ['a'], status: true }, settings));
        assert.equal(stored.title, 'Home');
        assert.equal(stored.status, true, 'unknown settings are kept');
        const read = rootConfigToSettings(stored);
        for (const [key, value] of Object.entries(settings)) {
            assert.equal(read[key], value, key);
        }
        assert.deepEqual(read.widgetOrder, ['a']);
        assert.equal(read.imageStyle, 'fade');
    });

    it('takes a setting away when it is cleared', () => {
        const stored = clone(settingsToRootConfig({ wmTheme: 'dark', multiUser: true, color: 'red' }, { name: '' }));
        assert.ok(!('wmTheme' in stored) && !('multiUser' in stored));
        assert.equal(stored.color, '');
    });

    it('changes one part and keeps the others', () => {
        const config = { root: { title: 'Home' }, favorites: { widgetOrder: ['a'] } };
        assert.deepEqual(changeGuiConfig(config, { widgetOrder: ['b'] }), {
            root: { title: 'Home', widgetOrder: ['b'] },
            favorites: { widgetOrder: ['a'] },
        });
        assert.deepEqual(changeGuiConfig(config, undefined, settingsToFavoritesConfig({ name: 'Stars' })).favorites, {
            widgetOrder: ['a'],
            name: 'Stars',
            color: '',
            backgroundColor: '',
            image: '',
            imageScope: 'header',
            icon: '',
        });
        assert.deepEqual(changeGuiConfig(undefined, undefined, { name: 'Stars' }), {
            root: {},
            favorites: { name: 'Stars' },
        });
    });
});

describe('WidgetsManager settings of the categories', () => {
    it('collects them from the configuration and the rooms', () => {
        const settings = readCategorySettings(
            [
                room(ROOT, undefined),
                room('kitchen', ROOT, { color: 'red', icon: { stateId: 'x' }, custom: { image: 'a' } }),
            ],
            { root: { title: 'Home' }, favorites: { name: 'Stars' } },
            category => `Name of ${category.id}`,
        );
        assert.deepEqual(Object.keys(settings).sort(), [FAVORITES, ROOT, 'kitchen'].sort());
        assert.equal(settings[ROOT].name, 'Home');
        assert.equal(settings[FAVORITES].name, 'Stars');
        assert.equal(settings.kitchen.name, 'Name of kitchen');
        assert.equal(settings.kitchen.color, 'red');
        assert.equal(settings.kitchen.icon, '');
        assert.equal(settings.kitchen.image, 'a');
    });

    it('removes tiles that no longer exist, but not the favorites', () => {
        const settings = {
            [ROOT]: { widgetOrder: [FAVORITES, 'kitchen', 'custom_1'], customWidgets: [{ id: 'custom_1' }] },
            kitchen: {
                widgetOrder: ['lamp', 'gone'],
                widgetGroups: [
                    { id: 'a', name: 'A', collapsed: true, widgetIds: ['lamp', 'gone'] },
                    { id: 'b', name: 'B', widgetIds: ['lamp'] },
                ],
            },
            bath: { widgetGroups: [{ id: 'a', name: 'A', widgetIds: ['lamp'] }] },
        };
        const changes = removeUnknownTiles(settings, [room('kitchen'), room('bath')], [widget('lamp', 'kitchen')]);
        assert.deepEqual(Object.keys(changes), ['kitchen']);
        assert.deepEqual(changes.kitchen.widgetOrder, ['lamp']);
        assert.deepEqual(
            changes.kitchen.widgetGroups.map(group => group.widgetIds),
            [['lamp'], ['lamp']],
        );
        assert.ok(!('collapsed' in changes.kitchen.widgetGroups[0]), 'an open group is not stored');
        assert.deepEqual(settings.kitchen.widgetOrder, ['lamp']);
        assert.equal(settings.kitchen.widgetGroups[0].collapsed, true);
    });
});

describe('WidgetsManager settings of a widget', () => {
    const DEFAULTS = { name: '', icon: '', color: '', size: '1x1', favorite: false };

    it('stores only what differs from the defaults, and reads it back', () => {
        const common = { name: { en: 'Lamp', de: 'Lampe' }, custom: { [INSTANCE]: { enabled: true, color: 'red' } } };
        const settings = { ...DEFAULTS, name: 'Lampe', icon: 'x.svg', size: '2x1', pin: '12' };
        writeWidgetSettings(common, INSTANCE, settings, DEFAULTS, 'de');
        assert.deepEqual(common, {
            name: { en: 'Lamp', de: 'Lampe' },
            icon: 'x.svg',
            custom: { [INSTANCE]: { enabled: true, size: '2x1', pin: '12' } },
        });
        const read = readWidgetSettings({ icon: common.icon, custom: common.custom[INSTANCE] }, DEFAULTS);
        assert.deepEqual(read, { ...settings, name: '' });
    });

    it('takes a new name and removes the icon', () => {
        const common = { name: { en: 'Lamp' }, icon: 'x.svg' };
        writeWidgetSettings(common, INSTANCE, { ...DEFAULTS, name: 'Light' }, DEFAULTS, 'en');
        assert.deepEqual(common, { name: 'Light', custom: { [INSTANCE]: {} } });
    });

    it('has no settings for a widget without any', () => {
        const widgets = [widget('a', 'x'), widget('b', 'x', { custom: { enabled: true } }), widget('c', 'x')];
        widgets[2].custom = { favorite: true };
        assert.deepEqual(readAllWidgetSettings(widgets, DEFAULTS), { c: { ...DEFAULTS, favorite: true } });
    });
});

describe('WidgetsManager storage', () => {
    let objects;
    let writes;
    const socket = {
        getObject: id => Promise.resolve(objects[id] ? clone(objects[id]) : null),
        setObject: (id, obj) => {
            writes.push(id);
            objects[id] = clone(obj);
            return Promise.resolve();
        },
    };
    const storage = new CategoryStorage(() => ({ socket, instanceId: INSTANCE, language: 'de' }));
    const custom = id => objects[id].common.custom[INSTANCE];

    beforeEach(() => {
        writes = [];
        objects = {
            kitchen: {
                common: { name: { en: 'Kitchen', de: 'Küche' }, custom: { [INSTANCE]: { widgetOrder: ['a'], x: 1 } } },
            },
            lamp: { common: { name: 'Lamp' } },
            config: { native: { root: { title: 'Home' } } },
        };
    });

    it('changes the layout of a room with one write and keeps the rest', async () => {
        await storage.saveLayout('kitchen', { widgetsGrouped: false, widgetGroups: undefined });
        assert.deepEqual(custom('kitchen'), { widgetOrder: ['a'], x: 1, widgetsGrouped: false, widgetGroups: null });
        assert.deepEqual(writes, ['kitchen']);
    });

    it('keeps the other languages and the permissions of a room', async () => {
        custom('kitchen').acl = { default: 'read' };
        await storage.saveCategorySettings('kitchen', { name: 'Küche', color: 'red', icon: '' }, false);
        assert.deepEqual(objects.kitchen.common.name, { en: 'Kitchen', de: 'Küche' });
        assert.equal(objects.kitchen.common.color, 'red');
        assert.deepEqual(custom('kitchen').acl, { default: 'read' });
        await storage.saveCategorySettings('kitchen', { name: 'Kochen', color: '' }, true);
        assert.equal(objects.kitchen.common.name, 'Kochen');
        assert.ok(!('acl' in custom('kitchen')));
    });

    it('writes into objects without settings of the GUI', async () => {
        await storage.saveWidgetParent('lamp', 'kitchen');
        assert.deepEqual(custom('lamp'), { parent: 'kitchen' });
        await storage.removeWidget('lamp');
        assert.deepEqual(custom('lamp'), { enabled: false });
        await storage.saveGuiConfig('config', { root: { title: 'New' } });
        assert.deepEqual(objects.config.native, { root: { title: 'New' } });
    });

    it('does not create missing objects', async () => {
        await storage.saveLayout('gone', { widgetOrder: [] });
        assert.deepEqual(writes, []);
    });

    it('creates a room in the shown one', async () => {
        assert.equal(getNewCategoryId(ROOT, 'My. new/room!'), 'alias.0.My_new_room');
        await storage.createCategory('alias.0.House', 'Bad');
        assert.equal(objects['alias.0.House.Bad'].type, 'folder');
        assert.deepEqual(custom('alias.0.House.Bad'), { showEmpty: true });
    });
});

describe('WidgetsManager favorites', () => {
    const categories = [room(ROOT, undefined), room('kitchen'), room('secret')];
    const widgets = [widget('lamp', 'kitchen'), widget('safe', 'secret'), widget('fan', 'kitchen')];
    const star = { favorite: true };
    const acl = {
        widgetLevel: (rules, category) => (category === 'secret' ? 'hidden' : rules?.default || 'control'),
        categoryLevel: id => (id === 'secret' ? 'hidden' : 'control'),
    };

    it('has no category without a star', () => {
        const content = { categories, widgets, categorySettings: {} };
        assert.equal(addFavorites(content, { lamp: {} }, acl), content);
        assert.equal(getFavoritesCategory({}, {}), null);
    });

    it('copies the tiles with a star, but none the user may not see', () => {
        const categorySettings = {
            [FAVORITES]: { name: 'Stars' },
            kitchen: { customWidgets: [{ id: 'custom_1', favorite: true }, { id: 'custom_2' }] },
        };
        const content = addFavorites({ categories, widgets, categorySettings }, { lamp: star, safe: star }, acl);
        assert.equal(content.categories.at(-1).id, FAVORITES);
        assert.deepEqual(
            content.widgets.filter(w => w.parent === FAVORITES).map(w => w.id),
            ['lamp'],
        );
        assert.equal(content.widgets.length, 4);
        assert.deepEqual(
            content.categorySettings[FAVORITES].customWidgets.map(w => w.id),
            ['custom_1'],
        );
        assert.ok(!categorySettings[FAVORITES].customWidgets, 'the settings themselves are not changed');
        assert.equal(
            addFavorites({ categories, widgets, categorySettings: {} }, { safe: star }, acl).categories,
            categories,
        );
    });
});

describe('WidgetsManager hash of the page', () => {
    const categories = [room(ROOT, undefined), room('Küche/Essen'), room('Bath'), room('Shower', 'Bath')];
    const getName = category => category.name;
    const find = (path, favorites = null) => findCategoryByPath(path, categories, getName, () => favorites)?.id;

    it('finds the category of its own hash', () => {
        for (const category of categories) {
            const hash = getCategoryHash(category, categories, getName);
            assert.equal(find(parseHash(hash).path), category.id, hash);
        }
        assert.equal(getCategoryHash(categories[3], categories, getName), '#Bath/Shower');
        assert.equal(getCategoryHash(undefined, categories, getName), '#root');
    });

    it('does not find what is not there', () => {
        assert.equal(find(''), ROOT);
        assert.equal(find('Shower'), undefined);
        assert.equal(find('Bath/Sauna'), undefined);
        assert.equal(find('Stars'), undefined);
        assert.equal(find('Stars', room(FAVORITES, ROOT, { name: 'Stars' })), FAVORITES);
    });

    it('carries the search and the open dialog', () => {
        const search = { text: 'lamp & co', group: 'lights' };
        const hash = addToHash('#Bath', 'alias.0.Lamp_info', search);
        assert.deepEqual(parseHash(hash), { path: 'Bath', dialogId: 'alias.0.Lamp_info', search });
        assert.equal(addToHash('#Bath'), '#Bath');
        assert.deepEqual(parseHash('#Bath'), { path: 'Bath', dialogId: null, search: null });
    });
});
