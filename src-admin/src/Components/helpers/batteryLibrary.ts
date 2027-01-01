/**
 * Which batteries a device needs, by its model: only a proposal for the device passport, nothing is entered by itself.
 * The data (`assets/batteryLibrary.json`) are written by `tools/updateBatteryLibrary.js`.
 */
export interface BatteryEntry {
    manufacturer: string;
    /** `Rechargeable` and `Irreplaceable` are no batteries one can buy */
    type: string;
    count: number;
    models: string[];
}

export interface BatteryProposal {
    type: string;
    /** Not set if there is nothing to change */
    count?: number;
}

/** With more possibilities the model is only a collective name, like TS0601 of Tuya */
const MAX_PROPOSALS = 3;
const NOT_REPLACEABLE = ['Rechargeable', 'Irreplaceable'];

const normalize = (text: string | undefined): string => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** "Shelly BLU Motion" and "BLU Motion" of Shelly are the same */
const withoutBrand = (model: string, manufacturer: string): string =>
    manufacturer && model.startsWith(`${manufacturer} `) ? model.slice(manufacturer.length + 1) : model;

/** A code like "HM-Sec-SCo" or "RTCGQ11LM" stands for one device, but every manufacturer has a "Motion sensor" */
const isCode = (model: string): boolean => /^\S{5,}$/.test(model) && /[\d-]/.test(model);

/** "Signify Netherlands B.V." is also "Signify" */
const isSameBrand = (a: string, b: string): boolean => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);

/**
 * The batteries that the device may need, mostly one or none
 *
 * @param library All known devices
 * @param manufacturer Many adapters do not tell it
 * @param model Model of the device
 */
export function proposeBatteries(
    library: BatteryEntry[],
    manufacturer: string | undefined,
    model: string | undefined,
): BatteryProposal[] {
    const brand = normalize(manufacturer);
    const name = withoutBrand(normalize(model), brand);
    if (!name) {
        return [];
    }
    const found = library.filter(entry => {
        const entryBrand = normalize(entry.manufacturer);
        return entry.models.some(item => withoutBrand(normalize(item), entryBrand) === name);
    });
    const ofBrand = brand ? found.filter(entry => isSameBrand(normalize(entry.manufacturer), brand)) : [];
    const entries = ofBrand.length ? ofBrand : isCode(name) ? found : [];

    const proposals = new Map<string, BatteryProposal>();
    for (const { type, count } of entries) {
        const proposal = NOT_REPLACEABLE.includes(type) ? { type } : { type, count };
        proposals.set(JSON.stringify(proposal), proposal);
    }
    return proposals.size > MAX_PROPOSALS ? [] : [...proposals.values()];
}

let library: Promise<BatteryEntry[]> | undefined;

/** The library is loaded only when a passport is open */
export function loadBatteryLibrary(): Promise<BatteryEntry[]> {
    library ||= import('../../assets/batteryLibrary.json').then(
        module => module.default,
        (e: unknown) => {
            library = undefined;
            throw e;
        },
    );
    return library;
}
