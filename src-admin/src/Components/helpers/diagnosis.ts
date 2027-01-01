import type { PatternControlEx } from '../../types';
import type { Passport } from './passports';

/** What is wrong with a device */
export type DiagnosisCheck = 'source' | 'unreach' | 'battery' | 'silent';

/** In the order they are shown */
export const DIAGNOSIS_CHECKS: DiagnosisCheck[] = ['source', 'unreach', 'battery', 'silent'];

export interface Finding {
    /** The same problem of the same device has the same key the next time */
    key: string;
    check: DiagnosisCheck;
    deviceId: string;
    /** Other aliases of the same physical device: they have the same problem and are not listed on their own */
    also: string[];
    /** `source`: the alias states with the sources that do not exist; none if no source is set */
    states?: { id: string; missing: string[] }[];
    /** `battery`: the level in percent, if the device reports one */
    level?: number;
    /** `unreach`: when it was lost, `silent`: the last value; `null` if there was never one */
    since?: number | null;
    /** The states of the physical device behind the finding */
    sourceIds: string[];
}

type Objects = Record<string, ioBroker.Object>;
type States = Record<string, ioBroker.State | null | undefined>;
type Device = Pick<PatternControlEx, 'channelId' | 'states'>;

/** Below this level the widgets show a battery as low, too */
const LOW_BATTERY = 30;

/** Sensors that report regularly. A contact or a switch may be silent for months without a defect */
const MEASURED_ROLE = /^value\.(temperature|humidity|pressure|brightness|co2)$/;

const ALIAS_PREFIX = 'alias.';

const isOwn = (id: string): boolean => id.startsWith(ALIAS_PREFIX) || id.startsWith('linkeddevices.');

const getCommon = (objects: Objects, id: string): ioBroker.StateCommon | undefined =>
    (objects[id] as ioBroker.StateObject | undefined)?.common;

/** The sources of an alias state, without the empty ones */
function getSources(objects: Objects, id: string): string[] {
    const source = getCommon(objects, id)?.alias?.id;
    const ids = typeof source === 'object' ? [source?.read, source?.write] : [source];
    return [...new Set(ids.filter((item): item is string => !!item))];
}

/** The state of the physical device behind an alias; an alias may point to another one */
function resolveSource(objects: Objects, id: string): string {
    let current = id;
    for (let i = 0; i < 5; i++) {
        const next = getSources(objects, current)[0];
        if (!next) {
            break;
        }
        current = next;
    }
    return current;
}

const isMeasured = (objects: Objects, id: string): boolean => {
    const common = getCommon(objects, id);
    return common?.type === 'number' && MEASURED_ROLE.test(common.role || '');
};

const getStateIds = (device: Device): string[] =>
    device.states.map(state => state.id).filter((id): id is string => !!id);

const findState = (device: Device, name: string): string | undefined =>
    device.states.find(state => state.name === name && state.id)?.id;

/** All sources of aliases that are not among the known objects. The server has the last word on them */
export function getUnknownSources(objects: Objects): string[] {
    const unknown = new Set<string>();
    for (const [id, obj] of Object.entries(objects)) {
        if (id.startsWith(ALIAS_PREFIX) && obj?.type === 'state') {
            getSources(objects, id).forEach(source => !objects[source] && unknown.add(source));
        }
    }
    return [...unknown];
}

/** The states whose values are needed for `diagnose` */
export function getStatesToRead(devices: Device[], objects: Objects): string[] {
    const ids = new Set<string>();
    for (const device of devices) {
        const own = getStateIds(device);
        if (own.some(id => isMeasured(objects, id))) {
            own.forEach(id => ids.add(id));
        }
        for (const name of ['LOWBAT', 'BATTERY', 'UNREACH', 'CONNECTED']) {
            const id = findState(device, name);
            if (id) {
                ids.add(id);
            }
        }
    }
    return [...ids];
}

export interface DiagnosisInput {
    objects: Objects;
    devices: Device[];
    /** Values of `getStatesToRead` */
    states: States;
    /** Those of `getUnknownSources` that do not exist on the server either */
    missingSources: string[];
    now: number;
    /** A sensor without a value for longer than this is reported */
    silentAfter: number;
}

/** Look for devices that need attention */
export function diagnose(input: DiagnosisInput): Finding[] {
    const { objects, states, now, silentAfter } = input;
    // The aliases first: what they have reported is not reported once more for the device behind them
    const devices = [...input.devices].sort((a, b) => Number(isOwn(b.channelId)) - Number(isOwn(a.channelId)));
    const findings: Finding[] = [];
    const bySource = new Map<string, Finding>();

    /** One finding for a device and check, and one for all aliases of a physical device */
    const add = (check: DiagnosisCheck, deviceId: string, stateId: string, extra: Partial<Finding>): void => {
        const source = resolveSource(objects, stateId);
        const key = `${check}:${deviceId}`;
        const known = findings.find(item => item.key === key) || bySource.get(`${check}:${source}`);
        if (!known) {
            const finding: Finding = { key, check, deviceId, also: [], sourceIds: [source], ...extra };
            findings.push(finding);
            bySource.set(`${check}:${source}`, finding);
            return;
        }
        if (!known.sourceIds.includes(source)) {
            known.sourceIds.push(source);
            bySource.set(`${check}:${source}`, known);
        }
        known.level ??= extra.level;
        if (known.deviceId !== deviceId && isOwn(deviceId) && !known.also.includes(deviceId)) {
            known.also.push(deviceId);
        }
    };

    findings.push(...findMissingSources(input));

    const unreachable = new Set<string>();
    for (const device of devices) {
        const id = device.channelId;

        const unreach = findState(device, 'UNREACH');
        const connected = findState(device, 'CONNECTED');
        const lost =
            unreach && states[unreach]?.val ? unreach : connected && states[connected]?.val === false ? connected : '';
        if (lost) {
            add('unreach', id, lost, { since: states[lost]?.lc ?? null });
            unreachable.add(id);
        }

        const lowBattery = findState(device, 'LOWBAT');
        if (lowBattery && states[lowBattery]?.val) {
            add('battery', id, lowBattery, {});
        }
        const battery = findState(device, 'BATTERY');
        const level = battery ? states[battery]?.val : null;
        if (battery && typeof level === 'number' && isPercent(objects, battery) && level < LOW_BATTERY) {
            add('battery', id, battery, { level });
        }
    }

    // The aliases whose source is gone have no value for this reason, and the lost devices for the other
    const withoutSource = new Set(findings.filter(item => item.check === 'source').map(item => item.deviceId));
    for (const device of devices) {
        const ids = getStateIds(device);
        const measured = ids.find(id => isMeasured(objects, id));
        if (!measured || unreachable.has(device.channelId) || withoutSource.has(device.channelId)) {
            continue;
        }
        const last = Math.max(0, ...ids.map(id => states[id]?.ts || 0));
        if (now - last > silentAfter) {
            add('silent', device.channelId, measured, { since: last || null });
        }
    }

    return findings.sort(
        (a, b) =>
            DIAGNOSIS_CHECKS.indexOf(a.check) - DIAGNOSIS_CHECKS.indexOf(b.check) ||
            a.deviceId.localeCompare(b.deviceId, undefined, { numeric: true }),
    );
}

/** Some devices report the voltage of the battery instead of its level */
function isPercent(objects: Objects, id: string): boolean {
    const unit = getCommon(objects, id)?.unit || getCommon(objects, resolveSource(objects, id))?.unit;
    return !unit || unit === '%';
}

function findMissingSources({ objects, devices, missingSources }: DiagnosisInput): Finding[] {
    const missing = new Set(missingSources);
    const deviceOfState = new Map<string, string>();
    for (const device of devices) {
        getStateIds(device).forEach(id => deviceOfState.set(id, device.channelId));
    }

    const findings = new Map<string, Finding>();
    for (const [id, obj] of Object.entries(objects)) {
        if (!id.startsWith(ALIAS_PREFIX) || obj?.type !== 'state' || !obj.common.alias) {
            continue;
        }
        const sources = getSources(objects, id);
        const gone = sources.filter(source => missing.has(source));
        if (sources.length && !gone.length) {
            continue;
        }
        const deviceId = deviceOfState.get(id) || id.substring(0, id.lastIndexOf('.'));
        const key = `source:${deviceId}`;
        let finding = findings.get(key);
        if (!finding) {
            finding = { key, check: 'source', deviceId, also: [], sourceIds: [], states: [] };
            findings.set(key, finding);
        }
        finding.states!.push({ id, missing: gone });
        finding.sourceIds.push(...gone.filter(source => !finding.sourceIds.includes(source)));
    }
    return [...findings.values()];
}

/** The passport of the device with the empty battery; it knows which battery is needed */
export function findBatteryPassport(finding: Finding, passports: Passport[]): Passport | undefined {
    const ids = [finding.deviceId, ...finding.also];
    return passports.find(
        passport =>
            passport.status !== 'replaced' &&
            passport.links.some(
                link =>
                    ids.includes(link.id) ||
                    finding.sourceIds.some(source => source === link.id || source.startsWith(`${link.id}.`)),
            ),
    );
}

/** The shopping list: how many batteries of which type are needed */
export function countBatteries(findings: Finding[], passports: Passport[]): { type: string; count: number }[] {
    const counted = new Set<string>();
    const batteries = new Map<string, number>();
    for (const finding of findings) {
        const passport = finding.check === 'battery' ? findBatteryPassport(finding, passports) : undefined;
        const type = passport?.manual.batteryType?.trim();
        if (passport && type && !counted.has(passport.id)) {
            counted.add(passport.id);
            batteries.set(type, (batteries.get(type) || 0) + (passport.manual.batteryCount || 1));
        }
    }
    return [...batteries]
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => a.type.localeCompare(b.type, undefined, { numeric: true }));
}
