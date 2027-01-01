const { strict: assert } = require('node:assert');
const loadSource = require('./loadSource');

const { computeStatus, formatPower, getStatusCandidates, getStatusSources, getStatusSubscriptions } =
    loadSource('categoryStatus');

const widget = (id, type, states, extra = {}) => ({
    id,
    type: 'widget',
    name: id,
    control: { type, states: Object.entries(states).map(([name, s]) => ({ name, id: `${id}.${name}`, ...s })) },
    ...extra,
});
const subscribe = (...widgets) => getStatusSubscriptions(widgets, w => `Name of ${w.id}`);
const status = (widgets, values, sources) => computeStatus(subscribe(...widgets), values, sources);

describe('WidgetsManager state of a room', () => {
    const kitchen = widget('kitchen', 'temperature', { ACTUAL: {}, SECOND: {} });
    const bath = widget('bath', 'temperature', { ACTUAL: {} });

    it('takes the first temperature, the average or that of one sensor', () => {
        const values = { 'kitchen.ACTUAL': 20, 'kitchen.SECOND': 55, 'bath.ACTUAL': '24' };
        assert.equal(status([kitchen, bath], values).temperature, 20);
        assert.equal(status([kitchen, bath], values).humidity, 55);
        assert.equal(status([kitchen, bath], values, { temperature: 'avg' }).temperature, 22);
        assert.equal(status([kitchen, bath], values, { temperature: 'bath.ACTUAL' }).temperature, 24);
        assert.equal(status([kitchen, bath], values, { temperature: 'hidden' }).temperature, null);
        assert.equal(status([kitchen, bath], values, { temperature: 'gone.ACTUAL' }).temperature, 20);
    });

    it('shows no value for a sensor that has not reported yet', () => {
        assert.equal(status([kitchen, bath], { 'kitchen.ACTUAL': null, 'bath.ACTUAL': 24 }).temperature, 24);
        assert.equal(status([kitchen, bath], {}).temperature, null);
        assert.equal(
            status([kitchen], { 'kitchen.ACTUAL': null }, { temperature: 'kitchen.ACTUAL' }).temperature,
            null,
        );
    });

    it('takes the values of a thermostat after those of the sensors, and never its set point', () => {
        const heater = widget('heater', 'thermostat', { SET: {}, ACTUAL: {}, HUMIDITY: {} });
        const values = { 'heater.SET': 23, 'heater.ACTUAL': 21, 'heater.HUMIDITY': 48, 'bath.ACTUAL': 24 };
        assert.equal(status([heater], values).temperature, 21);
        assert.equal(status([heater], values).humidity, 48);
        assert.equal(status([heater, bath], values).temperature, 24);
        assert.equal(status([heater, bath], values).humidity, 48);
        assert.equal(status([heater, bath], values, { temperature: 'heater.ACTUAL' }).temperature, 21);
        const simple = widget('simple', 'airCondition', { SET: {} });
        assert.equal(status([simple], { 'simple.SET': 23 }).temperature, null);
    });

    it('adds up the power in watts, but neither energy nor a power factor', () => {
        const socket = widget('socket', 'socket', {
            SET: {},
            ELECTRIC_POWER: { stateRole: 'value.power', unit: 'W' },
            CONSUMPTION: { stateRole: 'value.power.consumption', unit: 'kWh' },
            FACTOR: { stateRole: 'value.power.factor' },
        });
        const heater = widget('heater', 'socket', {
            SET: {},
            ELECTRIC_POWER: { stateRole: 'value.power', unit: 'kW' },
        });
        const values = {
            'socket.ELECTRIC_POWER': 150,
            'socket.CONSUMPTION': 9000,
            'socket.FACTOR': 0.9,
            'heater.ELECTRIC_POWER': 1.5,
        };
        assert.equal(status([socket, heater], values).power, 1650);
        assert.equal(status([socket, heater], values, { power: 'heater.ELECTRIC_POWER' }).power, 1500);
        assert.equal(status([socket, heater], values, { power: 'hidden' }).power, null);
        assert.equal(formatPower(850), '850 W');
        assert.equal(formatPower(1650, true), '1,6 kW');
    });

    it('tells closed, tilted and open windows apart', () => {
        const windows = ['a', 'b', 'c', 'd', 'e'].map(id =>
            widget(id, 'window', { ACTUAL: {} }, { icon: `${id}.svg` }),
        );
        const { openings } = status(windows, { 'a.ACTUAL': 0, 'b.ACTUAL': 1, 'c.ACTUAL': 2, 'd.ACTUAL': true });
        assert.deepEqual(
            openings.map(o => o.state),
            [0, 1, 2, 2, 0],
        );
        assert.deepEqual(openings[0], {
            stateId: 'a.ACTUAL',
            kind: 'window',
            name: 'Name of a',
            state: 0,
            icon: 'a.svg',
            widgetId: 'a',
        });
    });

    it('counts a light by its feedback, otherwise by its brightness', () => {
        const lights = [
            widget('on', 'light', { SET: {}, ON_ACTUAL: {} }),
            widget('off', 'light', { SET: {}, ON_ACTUAL: {} }),
            widget('dimmed', 'dimmer', { SET: {} }),
            widget('dark', 'dimmer', { SET: {} }),
            widget('socket', 'socket', { SET: {} }),
        ];
        const values = {
            'on.ON_ACTUAL': true,
            'off.ON_ACTUAL': false,
            'off.SET': true,
            'dimmed.SET': 30,
            'dark.SET': 0,
        };
        values['socket.SET'] = true;
        assert.deepEqual(status(lights, values).lightsOn, ['Name of on', 'Name of dimmed']);
    });

    it('reports a low battery once, and no voltage as a level', () => {
        const both = widget('both', 'motion', { ACTUAL: {}, LOWBAT: {}, BATTERY: { unit: '%' } });
        const level = widget('level', 'motion', { ACTUAL: {}, BATTERY: {} });
        const volt = widget('volt', 'motion', { ACTUAL: {}, BATTERY: { unit: 'V' } });
        const values = { 'both.LOWBAT': true, 'both.BATTERY': 5, 'level.BATTERY': 12.4, 'volt.BATTERY': 2.9 };
        assert.deepEqual(status([both, level, volt], values).lowBatteryDevices, [
            { name: 'Name of both', level: null },
            { name: 'Name of level', level: 12 },
        ]);
        assert.equal(status([both], { 'both.ACTUAL': true }).motionActive, true);
    });

    it('offers every source of a value once', () => {
        assert.deepEqual(getStatusCandidates(subscribe(kitchen, bath, kitchen)), {
            power: [],
            temperature: [
                { id: 'kitchen.ACTUAL', label: 'Name of kitchen' },
                { id: 'bath.ACTUAL', label: 'Name of bath' },
            ],
            humidity: [{ id: 'kitchen.SECOND', label: 'Name of kitchen' }],
        });
        assert.deepEqual(getStatusSources({ powerSource: 'a', temperatureSource: 'avg' }), {
            power: 'a',
            temperature: 'avg',
            humidity: undefined,
        });
    });
});
