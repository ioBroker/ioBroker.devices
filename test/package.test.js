const path = require('node:path');
const { tests } = require('@iobroker/testing');

// Validate the package files
tests.packageFiles(path.join(__dirname, '..'));

const assert = require('node:assert');
const { instanceObjects } = require('../io-package.json');

describe('instanceObjects in io-package.json', () => {
    // dm-utils creates `info.deviceManager` and `info.widgetManager`, but not the channel above them
    it('have the channel "info"', () => {
        assert.strictEqual(instanceObjects.find(obj => obj._id === 'info')?.type, 'channel');
    });
});
