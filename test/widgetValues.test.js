const { strict: assert } = require('node:assert');
const loadSource = require('./loadSource');

const { formatFloat, getNumberWidthEm, resolveTranslated, toNumberOrNull } = loadSource('Widgets/format');
const { DEFAULT_INDICATORS, formatExtraInfoValue, updateIndicator } = loadSource('Widgets/indicatorValues');
const { getMinMax, getPoints, getTrend, WidgetHistory } = loadSource('Widgets/widgetHistory');

describe('WidgetsManager values of a tile', () => {
    it('formats numbers and names', () => {
        assert.equal(formatFloat(21.456, 1, true), '21,5');
        assert.equal(formatFloat(21.456, 1), '21.5');
        assert.equal(resolveTranslated({ en: 'Lamp', de: 'Lampe' }, 'de'), 'Lampe');
        assert.equal(resolveTranslated({ en: 'Lamp' }, 'fr'), 'Lamp');
        assert.equal(resolveTranslated({ it: 'Lampada' }, 'fr'), 'Lampada');
        assert.equal(resolveTranslated(null), '');
        assert.ok(getNumberWidthEm('100,0') > getNumberWidthEm('1,0'));
    });

    it('does not take a missing value for zero', () => {
        for (const value of [null, undefined, '', 'abc']) {
            assert.equal(toNumberOrNull(value), null);
        }
        assert.equal(toNumberOrNull('12.5'), 12.5);
        assert.equal(toNumberOrNull(0), 0);
        assert.equal(updateIndicator(DEFAULT_INDICATORS, 'BATTERY', null, null).battery, null);
    });

    it('changes an indicator only with a new value', () => {
        const unreach = updateIndicator(DEFAULT_INDICATORS, 'UNREACH', true, null);
        assert.equal(unreach.unreach, true);
        assert.equal(DEFAULT_INDICATORS.unreach, null);
        assert.equal(updateIndicator(unreach, 'UNREACH', 1, null), unreach);
        assert.equal(updateIndicator(unreach, 'WINDOW', true, null).windowOpen, true);
        assert.equal(updateIndicator(unreach, 'DIRECTION_ENUM', 2, null).direction, 2);
        assert.equal(updateIndicator(unreach, 'DIRECTION', false, null).direction, false);
    });

    it('reads an error as a flag, a code or a text', () => {
        const error = (value, texts = null) => updateIndicator(DEFAULT_INDICATORS, 'ERROR', value, texts).error;
        assert.equal(error(true), 'wm_Error');
        assert.equal(error(false), null);
        assert.equal(error(0), null);
        assert.equal(error(7), 'wm_Error 7');
        assert.equal(error(7, { 7: 'Blocked' }), 'Blocked');
        assert.equal(error('Motor'), 'Motor');
        assert.equal(error(''), null);
    });

    it('shows small numbers with more digits', () => {
        const text = (value, unit = 'V') => formatExtraInfoValue({ value, unit }, true);
        assert.equal(text(230.4), '230 V');
        assert.equal(text(12.34), '12,3 V');
        assert.equal(text(0.456, ''), '0,46');
        assert.equal(text('on', ''), 'on');
        assert.equal(text(null), '—');
    });
});

describe('WidgetsManager history of a tile', () => {
    const MINUTE = 60_000;
    const line = (...values) => values.map((val, i) => ({ ts: i * MINUTE, val }));

    it('leaves out points without a number', () => {
        const result = [
            { ts: 1, val: null },
            { ts: 2, val: '3.5' },
            { ts: 3, val: 'x' },
            { ts: 4, val: true },
        ];
        assert.deepEqual(getPoints(result), [
            { ts: 2, val: 3.5 },
            { ts: 4, val: 1 },
        ]);
        assert.deepEqual(getPoints(undefined), []);
    });

    it('tells the trend only if it is more than noise', () => {
        assert.equal(getTrend(line(20, 20.5, 21, 21.5)), 'up');
        assert.equal(getTrend(line(21.5, 21, 20.4, 20)), 'down');
        assert.equal(getTrend(line(20, 20, 20)), 'stable');
        assert.equal(getTrend(line(20, 25, 19, 24, 20.5)), 'stable');
        assert.equal(getTrend(line(20)), null);
        assert.equal(getTrend([...line(20), ...line(21)]), null);
    });

    it('finds the lowest and the highest value with their times', () => {
        assert.deepEqual(getMinMax(line(3, 1, 5, 1, 5)), { min: 1, max: 5, minTs: MINUTE, maxTs: 2 * MINUTE });
        assert.equal(getMinMax([]), null);
    });

    it('looks for the history of an alias in its source', async () => {
        const enabled = { custom: { 'history.0': { enabled: true } } };
        const objects = {
            'system.config': { common: { defaultHistory: 'history.0' } },
            own: { common: enabled },
            alias: { common: { alias: { id: 'own' } } },
            split: { common: { alias: { id: { read: 'own', write: 'none' } } } },
            none: { common: {} },
        };
        let reads = 0;
        const history = new WidgetHistory(() => ({
            defaultHistory: null,
            getObject: id => {
                reads++;
                return Promise.resolve(objects[id]);
            },
        }));
        assert.equal(await history.ensureInstance(), 'history.0');
        const ids = ['own', 'alias', 'split', 'none', 'missing'];
        const expected = ['own', 'own', 'own', null, null];
        assert.deepEqual(await Promise.all(ids.map(id => history.resolveId(id))), expected);
        const before = reads;
        assert.deepEqual(await Promise.all(ids.map(id => history.resolveId(id))), expected);
        assert.equal(reads, before, 'the answers are kept');
    });
});
