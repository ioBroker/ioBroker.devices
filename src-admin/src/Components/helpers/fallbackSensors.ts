/**
 * Sensors with fallback sources (#782) as the admin sees them. The work is done by the adapter, see
 * `src/lib/fallbackSensors.ts`; the configuration is in `native` of the channel `devices.<n>.fallback.<name>`.
 */
export interface FallbackSource {
    id: string;
    maxAgeMs?: number;
    min?: number;
    max?: number;
    connectionId?: string;
    connectionInverted?: boolean;
}

export interface FallbackConfig {
    sources: FallbackSource[];
    recoveryMs: number;
    unit?: string;
    role?: string;
}

/** A source while it is edited: the fields keep what the user types */
export interface SourceRow {
    key: number;
    id: string;
    /** in minutes */
    maxAge: string;
    min: string;
    max: string;
    connectionId: string;
    connectionInverted: boolean;
}

const MINUTE = 60_000;
export const DEFAULT_MAX_AGE = '60';
export const DEFAULT_RECOVERY = '2';

let nextKey = 0;

/** The number in a text field; a decimal comma is one, too. `undefined` if it is empty, NaN if it is no number */
export function parseNumber(text: string): number | undefined {
    const trimmed = text.trim().replace(',', '.');
    return trimmed ? Number(trimmed) : undefined;
}

const toMinutes = (ms: number | undefined): string => (ms ? String(ms / MINUTE) : '');
const toText = (value: number | undefined): string => (value === undefined ? '' : String(value));

export function toRow(source?: FallbackSource): SourceRow {
    return {
        key: nextKey++,
        id: source?.id || '',
        maxAge: source ? toMinutes(source.maxAgeMs) : DEFAULT_MAX_AGE,
        min: toText(source?.min),
        max: toText(source?.max),
        connectionId: source?.connectionId || '',
        connectionInverted: !!source?.connectionInverted,
    };
}

/** Empty or not negative */
export const isTime = (text: string): boolean => (parseNumber(text) ?? 0) >= 0;
export const isNumber = (text: string): boolean => !Number.isNaN(parseNumber(text));

export function isValidRow(row: SourceRow): boolean {
    return (
        !!row.id.trim() &&
        isTime(row.maxAge) &&
        isNumber(row.min) &&
        isNumber(row.max) &&
        (parseNumber(row.min) ?? -Infinity) <= (parseNumber(row.max) ?? Infinity)
    );
}

export function toConfig(rows: SourceRow[], recovery: string): FallbackConfig {
    return {
        sources: rows.map(row => {
            const connectionId = row.connectionId.trim();
            return {
                id: row.id.trim(),
                maxAgeMs: Math.round((parseNumber(row.maxAge) || 0) * MINUTE),
                min: parseNumber(row.min),
                max: parseNumber(row.max),
                ...(connectionId ? { connectionId, connectionInverted: row.connectionInverted } : undefined),
            };
        }),
        recoveryMs: Math.round((parseNumber(recovery) || 0) * MINUTE),
    };
}

/** The state `reason`: `<id>: <code>; <id>: <code>` */
export function parseReason(reason: ioBroker.StateValue | undefined): { id: string; code: string }[] {
    return String(reason || '')
        .split('; ')
        .filter(Boolean)
        .map(part => {
            const pos = part.lastIndexOf(': ');
            return { id: part.slice(0, pos), code: part.slice(pos + 2) };
        });
}

/** The state `lastSwitch` */
export function parseSwitch(
    value: ioBroker.StateValue | undefined,
): { ts: number; from: string; to: string; reason: string } | null {
    try {
        const last = JSON.parse(String(value || 'null'));
        return last?.ts ? last : null;
    } catch {
        return null;
    }
}
