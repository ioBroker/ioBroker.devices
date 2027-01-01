const { expect } = require('chai');
const { join } = require('node:path');
const loadSource = require('./loadSource');

const { proposeBatteries } = loadSource('../Components/helpers/batteryLibrary');
const library = require(join('..', 'src-admin', 'src', 'assets', 'batteryLibrary.json'));

const entry = (manufacturer, type, count, ...models) => ({ manufacturer, type, count, models });

describe('Battery library', () => {
    const small = [
        entry('eQ-3', 'AAA', 1, 'HmIP-SWDO'),
        entry('Homematic', 'AAA', 1, 'HMIP-SWDO'),
        entry('Shelly', 'CR2477', 1, 'Shelly BLU Motion', 'Motion sensor'),
        entry('Signify Netherlands B.V.', 'AAA', 2, 'Motion sensor', 'SML001'),
        entry('Shelly', 'Rechargeable', 1, 'SHMOS-01'),
        entry('Tuya', 'AAA', 2, 'TS0202', 'TS0601'),
        entry('_TZ3000', 'CR2450', 1, 'TS0202', 'TS0601'),
        entry('Other', 'CR2032', 1, 'TS0601'),
        entry('Another', 'CR2', 1, 'TS0601'),
    ];

    it('finds a code without the manufacturer, in any notation', () => {
        expect(proposeBatteries(small, undefined, ' hmip-swdo ')).to.deep.equal([{ type: 'AAA', count: 1 }]);
    });

    it('finds a trade name only for its manufacturer', () => {
        expect(proposeBatteries(small, undefined, 'Motion sensor')).to.deep.equal([]);
        expect(proposeBatteries(small, 'IKEA', 'Motion sensor')).to.deep.equal([]);
        expect(proposeBatteries(small, 'Signify', 'Motion sensor')).to.deep.equal([{ type: 'AAA', count: 2 }]);
        expect(proposeBatteries(small, 'Shelly', 'motion  sensor')).to.deep.equal([{ type: 'CR2477', count: 1 }]);
    });

    it('does not need the brand in the name', () => {
        const expected = [{ type: 'CR2477', count: 1 }];
        expect(proposeBatteries(small, 'Shelly', 'BLU Motion')).to.deep.equal(expected);
        expect(proposeBatteries(small, 'shelly', 'Shelly BLU Motion')).to.deep.equal(expected);
    });

    it('offers a few possibilities, but nothing for a collective name', () => {
        expect(proposeBatteries(small, undefined, 'TS0202')).to.have.length(2);
        expect(proposeBatteries(small, 'Tuya', 'TS0202')).to.deep.equal([{ type: 'AAA', count: 2 }]);
        expect(proposeBatteries(small, undefined, 'TS0601')).to.deep.equal([]);
    });

    it('tells no number for a device that is charged', () => {
        expect(proposeBatteries(small, 'Shelly', 'SHMOS-01')).to.deep.equal([{ type: 'Rechargeable' }]);
    });

    it('proposes nothing without a model', () => {
        expect(proposeBatteries(small, 'Shelly', undefined)).to.deep.equal([]);
        expect(proposeBatteries(small, 'Shelly', ' ')).to.deep.equal([]);
        expect(proposeBatteries([], 'Shelly', 'BLU Motion')).to.deep.equal([]);
    });

    it('has the devices as the adapters name them', () => {
        const one = (type, count) => [{ type, count }];
        expect(proposeBatteries(library, 'Shelly', 'BLU Door/Window')).to.deep.equal(one('CR2032', 1));
        expect(proposeBatteries(library, 'Shelly', 'BLU Motion')).to.deep.equal(one('CR2477', 1));
        expect(proposeBatteries(library, 'Shelly', 'BLU H&T')).to.deep.equal(one('CR2032', 1));
        expect(proposeBatteries(library, 'Shelly', 'BLU RC Button 4')).to.deep.equal(one('CR2032', 1));
        expect(proposeBatteries(library, 'Shelly', 'BLU Button')).to.deep.equal(one('CR2032', 1));
        expect(proposeBatteries(library, 'Shelly', 'shellyhtg3')).to.deep.equal(one('AA', 4));
        expect(proposeBatteries(library, undefined, 'HM-CC-RT-DN')).to.deep.equal(one('AA', 2));
        expect(proposeBatteries(library, undefined, 'RTCGQ11LM')).to.deep.equal(one('CR2450', 1));
        expect(proposeBatteries(library, 'Shelly', 'shelly1g4')).to.deep.equal([]);
    });

    it('is complete', () => {
        for (const { manufacturer, type, count, models } of library) {
            expect(manufacturer && type, models[0]).to.be.ok;
            expect(count, models[0]).to.be.within(1, 99);
            expect(models).to.not.be.empty;
        }
    });
});
