const { expect } = require('chai');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Module } = require('node:module');
const ts = require('typescript');

/** `fallbackSelector.ts` imports nothing, so it is transpiled and loaded like `acl.ts` in acl.test.js */
function load() {
    const file = join(__dirname, '..', 'src', 'lib', 'fallbackSelector.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        fileName: file,
    });
    const mod = new Module(file);
    mod.filename = file;
    mod._compile(outputText, file);
    return mod.exports;
}

const { FallbackSelector } = load();

const MINUTE = 60_000;
const A = 0;
const B = 1;
const sources = [
    { id: 'a.0.temperature', maxAgeMs: 5 * MINUTE },
    { id: 'b.0.temperature', maxAgeMs: 5 * MINUTE },
];

/** Reports are made at the given minute, so that the tests read like the issue */
function create(list = sources, recovery = 2 * MINUTE, active) {
    const selector = new FallbackSelector(list, recovery, active);
    return {
        report: (index, val, minute, state) =>
            selector.report(index, { val, ts: minute * MINUTE, ack: true, q: 0, ...state }, minute * MINUTE),
        block: (index, reason, minute) => selector.block(index, reason, minute * MINUTE),
        select: minute => selector.select(minute * MINUTE),
        raw: selector,
    };
}

describe('FallbackSelector (#782)', () => {
    it('takes the first source, and the second with its own timestamp when the first gets too old', () => {
        const s = create();
        s.report(A, 21, 0);
        s.report(B, 20, 4);
        let selection = s.select(4);
        expect(selection.active).to.equal(A);
        expect(selection.report.val).to.equal(21);
        expect(selection.states).to.deep.equal([null, null]);
        // looks again when A gets too old
        expect(selection.checkAt).to.equal(5 * MINUTE + 1);

        selection = s.raw.select(selection.checkAt);
        expect(selection.active).to.equal(B);
        expect(selection.report).to.deep.include({ val: 20, ts: 4 * MINUTE });
        expect(selection.states).to.deep.equal(['tooOld', null]);
    });

    it('does not switch back for a single packet, but after a stable recovery', () => {
        const s = create();
        s.report(A, 21, 0);
        s.report(B, 20, 5);
        expect(s.select(6).active).to.equal(B);

        s.report(A, 21.5, 7);
        expect(s.select(7).states).to.deep.equal(['recovering', null]);
        s.report(B, 20, 9);
        // the recovery time is over, but A has said nothing since then
        expect(s.select(9.5).active).to.equal(B);
        s.report(B, 20, 12);
        expect(s.select(12.5).states).to.deep.equal(['tooOld', null]);

        // the time starts again after the interruption
        s.report(A, 21.6, 13);
        s.report(A, 21.7, 14);
        expect(s.select(14).active).to.equal(B);
        s.report(A, 21.8, 15);
        const selection = s.select(15);
        expect(selection.active).to.equal(A);
        expect(selection.report.val).to.equal(21.8);
    });

    it('does not count an interruption that nobody looked at', () => {
        const s = create();
        s.report(B, 20, 0);
        s.report(A, 21, 1);
        s.report(B, 20, 5);
        s.select(5);
        const other = create(sources, 2 * MINUTE, B);
        other.report(B, 20, 0);
        other.report(A, 21, 0);
        other.report(B, 20, 5);
        // A was too old between minute 5 and 9, without a call of select()
        other.report(A, 21, 9);
        expect(other.select(9).active).to.equal(B);
    });

    it('has no value when all sources fail, and takes the first that comes back at once', () => {
        const s = create();
        s.report(A, 21, 0);
        s.report(B, 20, 0);
        const failed = s.select(6);
        expect(failed).to.deep.equal({ active: -1, report: null, states: ['tooOld', 'tooOld'], checkAt: null });

        s.report(B, 19, 7);
        expect(s.select(7).active).to.equal(B);
        s.report(A, 21, 8);
        expect(s.select(8).active).to.equal(B);
        // the active one fails: a source that recovers is better than none
        s.block(B, 'notRunning', 9);
        expect(s.select(9).active).to.equal(A);
    });

    it('takes 0 as a value and an equal value with a new timestamp as fresh', () => {
        const s = create();
        s.report(A, 0, 0);
        s.report(B, 20, 0);
        expect(s.select(1).report.val).to.equal(0);
        s.report(A, 0, 4);
        s.report(B, 20, 4);
        const selection = s.select(8);
        expect(selection.active).to.equal(A);
        expect(selection.report.ts).to.equal(4 * MINUTE);
    });

    it('tells why a source cannot be used', () => {
        const s = create([{ id: 'a.0.t', maxAgeMs: MINUTE, min: -20, max: 50 }]);
        const problem = () => s.select(0).states[0];
        expect(problem()).to.equal('noValue');
        s.report(A, null, 0);
        expect(problem()).to.equal('noValue');
        s.report(A, '21', 0);
        expect(problem()).to.equal('type');
        s.report(A, NaN, 0);
        expect(problem()).to.equal('type');
        s.report(A, 21, 0, { ack: false });
        expect(problem()).to.equal('ack');
        s.report(A, 21, 0, { q: 0x42 });
        expect(problem()).to.equal('quality');
        s.report(A, 85, 0);
        expect(problem()).to.equal('range');
        s.report(A, -20, 0);
        expect(problem()).to.equal(null);
        s.block(A, 'unit', 0);
        expect(problem()).to.equal('unit');
        s.block(A, null, 0);
        expect(problem()).to.equal(null);
        s.raw.report(A, null, 0);
        expect(problem()).to.equal('noValue');
    });

    it('never gets too old without a limit, and needs no timer then', () => {
        const s = create([{ id: 'a.0.t' }, { id: 'b.0.t', maxAgeMs: 0 }]);
        s.report(A, 1, 0);
        const selection = s.select(1_000_000);
        expect(selection.active).to.equal(A);
        expect(selection.checkAt).to.equal(null);
    });

    it('keeps the source that was used before a restart', () => {
        const s = create(sources, 2 * MINUTE, B);
        s.report(A, 21, 0);
        s.report(B, 20, 0);
        expect(s.select(0).active).to.equal(B);
        s.report(A, 21, 2);
        expect(s.select(2).active).to.equal(A);
        expect(create(sources, 0, 7).select(0).active).to.equal(-1);
    });

    it('switches back at once without a recovery time', () => {
        const s = create(sources, 0);
        s.report(B, 20, 0);
        expect(s.select(0).active).to.equal(B);
        s.report(A, 21, 1);
        expect(s.select(1).active).to.equal(A);
    });
});
