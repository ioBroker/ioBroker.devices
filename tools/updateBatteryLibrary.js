/**
 * Writes `src-admin/src/assets/batteryLibrary.json`: which batteries a device needs, by its model. Run it with
 * `npm run update-batteries` now and then, e.g. before a release.
 *
 * The data come from the community library of Battery Notes for Home Assistant (MIT License, see "Third-party notices"
 * in README.md). They are a part of the adapter: so nobody learns which devices an installation has, and it works
 * without the internet.
 */
const { mkdirSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const prettier = require('prettier');

const SOURCE = 'https://raw.githubusercontent.com/andrew-codechimp/HA-Battery-Notes/main/library/library.json';
const TARGET = join(__dirname, '..', 'src-admin', 'src', 'assets', 'batteryLibrary.json');

/** Different names of the same battery. `null`: tells nothing about the battery */
const TYPES = {
    manual: null,
    solar: null,
    'usb-c rechargeable': 'Rechargeable',
    cr123: 'CR123A',
    'cr123a-3v': 'CR123A',
    'cr123a lithium': 'CR123A',
    lr6: 'AA',
    lr03: 'AAA',
    lr14: 'C',
    lr20: 'D',
    pp3: '9V',
    '9v': '9V',
    a23: '23A',
    lr23a: '23A',
};

/** How ioBroker calls devices that have only their trade name in the library: manufacturer, trade name, names here */
const ALIASES = [
    ['Shelly', 'Shelly H&T Gen3', ['shellyhtg3']],
    ['Shelly', 'Shelly Plus H&T', ['shellyplusht']],
    ['Shelly', 'Shelly Plus Smoke', ['shellyplussmoke']],
    ['Shelly', 'Flood Gen4', ['shellyfloodg4']],
    ['Shelly', 'Shelly Flood', ['SHWT-1']],
    ['Shelly', 'Shelly Door/Window 2', ['SHDW-2']],
    ['Shelly', 'Shelly Motion', ['SHMOS-01']],
    ['Shelly', 'Shelly Motion 2', ['SHMOS-02']],
    ['Shelly', 'Shelly Valve', ['SHTRV-01']],
];

/** What is missing in the library: manufacturer, names, type, count. Only with the page of the manufacturer as proof */
const ADDITIONS = [
    // https://www.shelly.com/blogs/documentation/shelly-blu-h-t
    ['Shelly', ['BLU H&T', 'SBHT-003C'], 'CR2032', 1],
    // https://www.shelly.com/blogs/documentation/shelly-blu-rc-button-4
    ['Shelly', ['BLU RC Button 4'], 'CR2032', 1],
    // https://www.shelly.com/blogs/documentation/shelly-blu-button-tough-1
    ['Shelly', ['BLU Button Tough 1'], 'CR2032', 1],
    // the adapter can not tell Button1 (in the library) and Button Tough 1 apart
    ['Shelly', ['BLU Button'], 'CR2032', 1],
];

const clean = text =>
    String(text ?? '')
        .replace(/\s+/g, ' ')
        .trim();

function toEntry({ manufacturer, model, model_id: modelId, battery_type: batteryType, battery_quantity: quantity }) {
    const raw = clean(batteryType);
    const type = raw.toLowerCase() in TYPES ? TYPES[raw.toLowerCase()] : raw.replace(/^(cr|lr|er)(\d+)a$/i, '$1$2A');
    // "Motion sensor (RTCGQ11LM)": the adapters know only the code
    const code = /\(([^\s()]{4,})\)$/.exec(clean(model))?.[1];
    const names = [clean(model), clean(modelId), code].filter(Boolean);
    return type && names.length ? [clean(manufacturer), names, type, quantity || 1] : null;
}

async function main() {
    const response = await fetch(SOURCE);
    if (!response.ok) {
        throw new Error(`${SOURCE}: ${response.status}`);
    }
    const { devices } = await response.json();
    // the others match by the beginning of a name: phones and tablets
    const entries = devices
        .filter(device => !device.model_match_method)
        .map(toEntry)
        .filter(Boolean);
    for (const [manufacturer, model, names] of ALIASES) {
        const entry = entries.find(item => item[0] === manufacturer && item[1].includes(model));
        if (!entry) {
            throw new Error(`"${model}" is not in the library any more`);
        }
        entry[1].push(...names);
    }
    entries.push(...ADDITIONS);

    /** One line for every manufacturer and battery: many models have the same */
    const groups = new Map();
    for (const [manufacturer, names, type, count] of entries) {
        const key = JSON.stringify([manufacturer, type, count]);
        const group = groups.get(key) || { manufacturer, type, count, models: new Set() };
        names.forEach(name => group.models.add(name));
        groups.set(key, group);
    }
    const library = [...groups.values()]
        .map(group => ({ ...group, models: [...group.models].sort() }))
        .sort(
            (a, b) =>
                a.manufacturer.localeCompare(b.manufacturer, 'en') ||
                a.type.localeCompare(b.type, 'en') ||
                a.count - b.count,
        );
    if (library.length < 300) {
        throw new Error(`Only ${library.length} lines: has the format of the library changed?`);
    }
    const options = await prettier.resolveConfig(TARGET);
    mkdirSync(dirname(TARGET), { recursive: true });
    writeFileSync(TARGET, await prettier.format(JSON.stringify(library), { ...options, parser: 'json' }));
    console.log(`${entries.length} devices, ${library.length} lines`);
}

main().catch(e => {
    console.error(e);
    process.exit(1);
});
