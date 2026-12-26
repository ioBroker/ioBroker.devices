/**
 * Device passports (#781) as the admin sees them. The work is done by the adapter, see `src/lib/passports.ts`; only
 * administrators get an answer.
 */
export type PassportStatus = 'ok' | 'unverified' | 'exchange' | 'noDevice' | 'replaced';

/** What the user has entered */
export interface PassportData {
    name?: string;
    manufacturer?: string;
    model?: string;
    serial?: string;
    place?: string;
    purchaseDate?: string;
    warrantyEnd?: string;
    batteryType?: string;
    batteryCount?: number;
    manualUrl?: string;
    notes?: string;
}

export interface PassportLink {
    id: string;
    name: ioBroker.StringOrTranslated;
    manual?: boolean;
    verified: boolean;
    missing?: number;
    exchange?: { kind: string; value: string }[];
}

export interface PassportEvent {
    ts: number;
    type: string;
    id?: string;
    from?: string;
    auto?: boolean;
}

export interface LogEntry {
    id: string;
    type: 'battery' | 'maintenance';
    date: string;
    text: string;
    user: string;
}

export interface Passport {
    id: string;
    status: PassportStatus;
    created: number;
    manual: PassportData;
    detected?: {
        name?: ioBroker.StringOrTranslated;
        manufacturer?: string;
        model?: string;
        serial?: string;
        from: string;
    };
    links: PassportLink[];
    identifiers: string[];
    rooms: ioBroker.StringOrTranslated[];
    suggestions: string[];
    log: LogEntry[];
    invoices: { file: string; name: string; size: number }[];
    history: PassportEvent[];
    replaces?: string;
    replacedBy?: string;
}

export interface PassportDevice {
    id: string;
    name: ioBroker.StringOrTranslated;
    model?: string;
    passport?: string;
}

export interface PassportList {
    passports: Passport[];
    devices: PassportDevice[];
    targets?: string[];
}

export const MAX_FILE = 5 * 1024 * 1024;

/** All fields as texts, as they are while the user edits them */
export type PassportForm = Record<keyof PassportData, string>;

const FIELDS: (keyof PassportData)[] = [
    'name',
    'manufacturer',
    'model',
    'serial',
    'place',
    'purchaseDate',
    'warrantyEnd',
    'batteryType',
    'batteryCount',
    'manualUrl',
    'notes',
];

export const toForm = (data: PassportData): PassportForm =>
    Object.fromEntries(FIELDS.map(field => [field, String(data[field] ?? '')])) as PassportForm;

export const isSameForm = (a: PassportForm, b: PassportForm): boolean =>
    FIELDS.every(field => a[field].trim() === b[field].trim());

/** Empty or a whole number from 0 to 99 */
export const isCount = (text: string): boolean => /^\d{0,2}$/.test(text.trim());

/** Empty or a web address: nothing else may become a link */
export const isWebUrl = (text: string): boolean => !text.trim() || /^https?:\/\/[^\s/]+/i.test(text.trim());

export function getText(text: ioBroker.StringOrTranslated | undefined, lang: ioBroker.Languages): string {
    return (typeof text === 'object' ? text?.[lang] || text?.en : text) || '';
}

export function getPassportName(passport: Passport, lang: ioBroker.Languages): string {
    return passport.manual.name || getText(passport.detected?.name, lang) || passport.id;
}

/** What needs an answer first, then those without a device, then by name */
export function sortPassports(passports: Passport[], lang: ioBroker.Languages): Passport[] {
    const order: Record<PassportStatus, number> = { exchange: 0, noDevice: 1, ok: 2, unverified: 2, replaced: 3 };
    return [...passports].sort(
        (a, b) =>
            order[a.status] - order[b.status] ||
            getPassportName(a, lang).localeCompare(getPassportName(b, lang), lang, { numeric: true }),
    );
}

/** Whether the text is anywhere in the passport */
export function matchesPassport(passport: Passport, filter: string, lang: ioBroker.Languages): boolean {
    const { manual, detected, links, rooms } = passport;
    const text = [
        getPassportName(passport, lang),
        ...Object.values(manual),
        detected?.manufacturer,
        detected?.model,
        detected?.serial,
        ...links.map(link => link.id),
        ...rooms.map(room => getText(room, lang)),
    ];
    return text.join('\n').toLowerCase().includes(filter.trim().toLowerCase());
}

/** The passports of an object: those of the devices behind it */
export const passportsOf = ({ passports, targets }: PassportList): Passport[] =>
    passports.filter(passport => passport.links.some(link => targets?.includes(link.id)));

/** Today in the time zone of the user as YYYY-MM-DD */
export function today(now = new Date()): string {
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}

/** A day is no point in time: it must not become the day before in another time zone */
export function formatDate(date: string, lang: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString(lang, { timeZone: 'UTC' });
}
