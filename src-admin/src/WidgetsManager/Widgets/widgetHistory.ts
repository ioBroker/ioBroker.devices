import type StateContext from '../StateContext';
import type { MinMaxValues } from './widgetTypes';

export type HistoryPoint = { ts: number; val: number };

/** The points of an answer of the history adapter that carry a number */
export function getPoints(result: unknown): HistoryPoint[] {
    const points: HistoryPoint[] = [];
    if (Array.isArray(result)) {
        for (const p of result as { ts: number; val: ioBroker.StateValue }[]) {
            if (p.val != null && !isNaN(Number(p.val))) {
                points.push({ ts: p.ts, val: Number(p.val) });
            }
        }
    }
    return points;
}

/** Where a value is heading, `null` if the points do not tell it */
export function getTrend(points: HistoryPoint[]): 'up' | 'down' | 'stable' | null {
    if (points.length < 2) {
        return null;
    }

    // Least-squares linear regression for robust trend detection
    const n = points.length;
    const t0 = points[0].ts;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    for (const p of points) {
        const x = (p.ts - t0) / 60_000; // minutes
        sumX += x;
        sumY += p.val;
        sumXY += x * p.val;
        sumX2 += x * x;
    }
    const det = n * sumX2 - sumX * sumX;
    if (Math.abs(det) < 1e-12) {
        return null;
    }
    const slope = (n * sumXY - sumY * sumX) / det; // value per minute
    const intercept = (sumY - slope * sumX) / n;
    const timeSpan = (points[n - 1].ts - t0) / 60_000;
    const totalChange = slope * timeSpan;

    // Standard deviation of residuals (noise level)
    let ssRes = 0;
    for (const p of points) {
        const x = (p.ts - t0) / 60_000;
        const res = p.val - (slope * x + intercept);
        ssRes += res * res;
    }
    const noiseStd = Math.sqrt(ssRes / Math.max(n - 2, 1));

    // Trend is significant if |totalChange| exceeds 2× noise and a minimum absolute threshold
    return Math.abs(totalChange) > Math.max(noiseStd * 2, 0.01) ? (totalChange > 0 ? 'up' : 'down') : 'stable';
}

/** The lowest and the highest point, `null` without points */
export function getMinMax(points: HistoryPoint[]): MinMaxValues | null {
    let minMax: MinMaxValues | null = null;
    for (const p of points) {
        const { val } = p;
        if (!minMax) {
            minMax = { min: val, max: val, minTs: p.ts, maxTs: p.ts };
        } else if (val < minMax.min) {
            minMax.min = val;
            minMax.minTs = p.ts;
        } else if (val > minMax.max) {
            minMax.max = val;
            minMax.maxTs = p.ts;
        }
    }
    return minMax;
}

/** Reads the history of the states of one widget */
export class WidgetHistory {
    /** The history adapter; '' when none is configured, `null` before the first use */
    instance: string | null = null;
    /** Cache for resolved history IDs — avoids repeated object lookups on every chart refresh */
    private ids: Record<string, string | null> = {};
    private readonly getContext: () => StateContext;

    constructor(getContext: () => StateContext) {
        this.getContext = getContext;
    }

    /** Resolve (and cache) the default history instance. Returns '' when no history adapter is configured. */
    async ensureInstance(): Promise<string> {
        if (this.instance === null) {
            const { defaultHistory } = this.getContext();
            if (defaultHistory) {
                this.instance = defaultHistory;
            } else {
                try {
                    const sysConfig = await this.getContext().getObject<ioBroker.SystemConfigObject>('system.config');
                    this.instance = sysConfig?.common?.defaultHistory || '';
                } catch {
                    this.instance = '';
                }
            }
        }
        return this.instance;
    }

    /** Returns the ID to use for history queries, resolving aliases if needed */
    async resolveId(stateId: string): Promise<string | null> {
        if (stateId in this.ids) {
            return this.ids[stateId];
        }
        try {
            const obj = await this.getContext().getObject<ioBroker.StateObject>(stateId);
            if (!obj) {
                this.ids[stateId] = null;
                return null;
            }
            if (obj.common?.custom?.[this.instance!]?.enabled) {
                this.ids[stateId] = stateId;
                return stateId;
            }
            // Follow alias to target
            const aliasId = obj.common?.alias?.id;
            if (aliasId) {
                const targetId = typeof aliasId === 'object' ? aliasId.read : aliasId;
                if (targetId && targetId !== stateId) {
                    const targetObj = await this.getContext().getObject<ioBroker.StateObject>(targetId);
                    if (targetObj?.common?.custom?.[this.instance!]?.enabled) {
                        this.ids[stateId] = targetId;
                        return targetId;
                    }
                }
            }
        } catch {
            // ignore
        }
        this.ids[stateId] = null;
        return null;
    }

    /** Points of a history, as the adapter returns them */
    read(historyId: string, options: Partial<ioBroker.GetHistoryOptions>): Promise<unknown> {
        return this.getContext()
            .getSocket()
            .getHistory(historyId, {
                instance: this.instance!,
                from: false,
                ack: false,
                q: false,
                addId: false,
                returnNewestEntries: true,
                ...options,
            });
    }
}
