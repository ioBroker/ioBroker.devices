/**
 * Chooses the source of a sensor value with fallback sources (#782): pure logic, no access to ioBroker.
 *
 * - The first source in the list that is valid gives the value.
 * - If it fails, the next valid one takes over at once.
 * - A better source takes over again only after it was valid without interruption for the recovery time and has
 *   reported again after that: a single packet does not switch back.
 *
 * A report is judged by the same rules as `waitForReady()` of the javascript adapter: `ts` tells the age (an equal
 * value with a new timestamp is fresh), the quality must be good, and 0 is a value.
 */

/** The parts of a state that are used here */
export interface Report {
    val: unknown;
    ts: number;
    q?: number;
    ack?: boolean;
}

export interface FallbackSource {
    /** ID of the state */
    id: string;
    /** The last report must not be older. 0 or left out: any age */
    maxAgeMs?: number;
    /** A report outside of this range is invalid */
    min?: number;
    max?: number;
    /** ID of a state of the device that tells whether it can be reached */
    connectionId?: string;
    /** The state is `true` if the device can NOT be reached, e.g. `UNREACH` */
    connectionInverted?: boolean;
}

/** Why a source cannot be used */
export type SourceProblem =
    /** The object of the state does not exist */
    | 'missing'
    /** Another unit than the one of the sensor */
    | 'unit'
    /** The state or its instance could not be read */
    | 'error'
    /** The instance of the state does not run */
    | 'notRunning'
    /** The instance or the device is not connected */
    | 'notConnected'
    | 'noValue'
    /** Not a number */
    | 'type'
    /** A command, not a report */
    | 'ack'
    | 'quality'
    /** Outside of `min` and `max` */
    | 'range'
    | 'tooOld';

/** `recovering`: valid again, but not yet long enough to take over */
export type SourceState = SourceProblem | 'recovering' | null;

export interface Selection {
    /** Index of the source, -1 if no source is valid */
    active: number;
    report: Report | null;
    /** One for each source: null if it can be used */
    states: SourceState[];
    /** When a valid source gets too old, if nothing is reported before; null if this cannot happen */
    checkAt: number | null;
}

interface SourceRuntime {
    report: Report | null;
    blocked: SourceProblem | null;
    /** Since when the source is valid without interruption; null if it was not valid the last time something came */
    validSince: number | null;
    /** It was valid for the recovery time and has reported again after it */
    recovered: boolean;
}

export class FallbackSelector {
    private readonly runtime: SourceRuntime[];
    private active: number;

    /**
     * @param sources the sources, the preferred one first
     * @param recoveryMs how long a better source must be valid without interruption before it takes over again
     * @param active the source that was used before a restart, -1 if not known
     */
    constructor(
        private readonly sources: FallbackSource[],
        private readonly recoveryMs: number,
        active = -1,
    ) {
        this.active = active < sources.length ? active : -1;
        this.runtime = sources.map(() => ({ report: null, blocked: null, validSince: null, recovered: false }));
    }

    /** A new value of the source; null if the state was deleted or has none */
    report(index: number, report: Report | null, now: number): void {
        const runtime = this.runtime[index];
        const wasValid = this.problem(index, now) === null;
        // the same report read a second time says nothing new
        const isNew = report?.ts !== runtime.report?.ts;
        runtime.report = report;
        this.track(runtime, wasValid, this.problem(index, now) === null, now);
        if (isNew && runtime.validSince !== null && now - runtime.validSince >= this.recoveryMs) {
            runtime.recovered = true;
        }
    }

    /** Something apart from the value itself makes the source invalid, e.g. its instance does not run */
    block(index: number, reason: SourceProblem | null, now: number): void {
        const runtime = this.runtime[index];
        const wasValid = this.problem(index, now) === null;
        runtime.blocked = reason;
        this.track(runtime, wasValid, this.problem(index, now) === null, now);
    }

    select(now: number): Selection {
        const problems = this.sources.map((_source, index) => this.problem(index, now));
        const activeIsValid = this.active >= 0 && problems[this.active] === null;
        const next = problems.findIndex(
            (problem, index) =>
                problem === null && (!activeIsValid || index === this.active || this.runtime[index].recovered),
        );
        this.active = next;

        let checkAt: number | null = null;
        problems.forEach((problem, index) => {
            const maxAge = this.sources[index].maxAgeMs;
            if (problem === null && maxAge) {
                const end = this.runtime[index].report!.ts + maxAge + 1;
                checkAt = checkAt === null ? end : Math.min(checkAt, end);
            }
        });

        return {
            active: next,
            report: next < 0 ? null : this.runtime[next].report,
            states: problems.map((problem, index) => (problem === null && index < next ? 'recovering' : problem)),
            checkAt,
        };
    }

    private track(runtime: SourceRuntime, wasValid: boolean, isValid: boolean, now: number): void {
        if (!isValid) {
            runtime.validSince = null;
            runtime.recovered = false;
        } else if (!wasValid || runtime.validSince === null) {
            runtime.validSince = now;
            runtime.recovered = false;
        }
    }

    private problem(index: number, now: number): SourceProblem | null {
        const { report, blocked } = this.runtime[index];
        const { maxAgeMs, min, max } = this.sources[index];
        if (blocked) {
            return blocked;
        }
        if (!report || report.val === null || report.val === undefined) {
            return 'noValue';
        }
        if (typeof report.val !== 'number' || !Number.isFinite(report.val)) {
            return 'type';
        }
        if (!report.ack) {
            return 'ack';
        }
        if (report.q) {
            return 'quality';
        }
        if ((min !== undefined && report.val < min) || (max !== undefined && report.val > max)) {
            return 'range';
        }
        return maxAgeMs && now > report.ts + maxAgeMs ? 'tooOld' : null;
    }
}
