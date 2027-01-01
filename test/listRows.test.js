const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { expect } = require('chai');
const ts = require('typescript');

function load(name) {
    const source = readFileSync(join(__dirname, '../src-admin/src/Components/helpers', name), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const module = { exports: {} };
    new Function('module', 'exports', 'require', outputText)(module, module.exports, require);
    return module.exports;
}

const { getRows, getTops, getRange, getPieces, learnHeights, getLongest, NO_HEIGHTS } = load('listRows.ts');

const item = (id, parent = null, other = {}) => ({
    id,
    parent,
    type: 'folder',
    visible: true,
    hasVisibleChildren: 0,
    ...other,
});
const ids = rows => rows.map(row => row.item.id);

describe('listRows: lines of the table', () => {
    const items = [
        item('b'),
        item('a'),
        item('a.1', 'a', { type: 'channel' }),
        item('a.x', 'a'),
        item('a.x.2', 'a.x', { type: 'channel' }),
        item('b.3', 'b', { type: 'channel' }),
    ];

    it('children follow their open folder, in the order of the list', () => {
        const rows = getRows(items, ({ id }) => id !== 'b');
        expect(ids(rows)).to.deep.equal(['b', 'a', 'a.1', 'a.x', 'a.x.2']);
        expect(rows.map(row => row.children)).to.deep.equal([1, 2, 0, 1, 0]);
        expect(rows.map(row => row.expanded)).to.deep.equal([false, true, false, true, false]);
    });

    it('nothing below a closed folder, whatever is open in it', () => {
        expect(ids(getRows(items, ({ id }) => id === 'a.x'))).to.deep.equal(['b', 'a']);
    });

    it('the children of a closing folder stay, but it is shown closed', () => {
        const rows = getRows(items, () => false, ['a']);
        expect(ids(rows)).to.deep.equal(['b', 'a', 'a.1', 'a.x']);
        expect(rows[1].expanded).to.equal(false);
    });

    it('leaves out what the filter hides, but not a folder with a hit in it', () => {
        const filtered = [
            item('a', null, { visible: false, hasVisibleChildren: 1 }),
            item('a.1', 'a', { visible: false }),
            item('a.2', 'a'),
            item('b', null, { visible: false }),
            item('b.1', 'b'),
        ];
        expect(ids(getRows(filtered, () => true))).to.deep.equal(['a', 'a.2']);
    });

    it('the folders for detected and linked devices are only there with devices', () => {
        const virtual = [item('alias.0.automatically_detected'), item('alias.0.linked_devices'), item('empty')];
        expect(ids(getRows(virtual, () => true))).to.deep.equal(['empty']);
        virtual.push(item('x', 'alias.0.linked_devices'));
        expect(ids(getRows(virtual, () => true))).to.deep.equal(['alias.0.linked_devices', 'x', 'empty']);
    });
});

describe('listRows: what is drawn', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, kind: i % 5 ? 'device' : 'folder' }));
    const heights = {
        kinds: new Map([
            ['folder', 30],
            ['device', 40],
        ]),
        rows: new Map([['r2', 100]]),
    };

    it('positions follow the known heights', () => {
        expect(getTops(rows, heights)).to.deep.equal([0, 30, 70, 170, 210, 250, 280, 320, 360, 400, 440]);
        expect(getTops([], heights)).to.deep.equal([0]);
        expect(getTops(rows.slice(0, 2), NO_HEIGHTS)).to.deep.equal([0, 45, 90]);
    });

    it('takes every line that is at least partly in the range', () => {
        const tops = getTops(rows, heights);
        expect(getRange(tops, 0, 30)).to.deep.equal([0, 1]);
        expect(getRange(tops, 29, 71)).to.deep.equal([0, 3]);
        expect(getRange(tops, 30, 70)).to.deep.equal([1, 2]);
        expect(getRange(tops, -500, 1000)).to.deep.equal([0, 10]);
        expect(getRange(tops, 1000, 2000)).to.deep.equal([10, 10]);
        expect(getRange(tops, -100, -50)).to.deep.equal([0, 0]);
        expect(getRange([0], 0, 100)).to.deep.equal([0, 0]);
    });

    it('gaps take the place of all other lines', () => {
        expect(getPieces(10, [3, 5])).to.deep.equal([{ from: 0, to: 3 }, 3, 4, { from: 5, to: 10 }]);
        expect(getPieces(3, [0, 3])).to.deep.equal([0, 1, 2]);
        expect(getPieces(0, [0, 0])).to.deep.equal([]);
    });

    it('other lines can be kept, each of them once and only if it exists', () => {
        expect(getPieces(10, [3, 5], [8, 4, 0, 12, -1])).to.deep.equal([
            0,
            { from: 1, to: 3 },
            3,
            4,
            { from: 5, to: 8 },
            8,
            { from: 9, to: 10 },
        ]);
    });

    it('every line is either drawn or in a gap', () => {
        for (let first = 0; first <= 10; first++) {
            for (let last = first; last <= 10; last++) {
                const covered = getPieces(10, [first, last], [2, 7]).flatMap(piece =>
                    typeof piece === 'number'
                        ? [piece]
                        : Array.from({ length: piece.to - piece.from }, (_, i) => piece.from + i),
                );
                expect(covered).to.deep.equal([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
            }
        }
    });
});

describe('listRows: heights', () => {
    it('the first line stands for its kind, the others are remembered only if they differ', () => {
        const first = learnHeights(NO_HEIGHTS, [
            { id: 'a', kind: 'device', height: 45 },
            { id: 'b', kind: 'device', height: 45.2 },
            { id: 'c', kind: 'device', height: 60 },
            { id: 'd', kind: 'folder', height: 37 },
        ]);
        expect([...first.kinds]).to.deep.equal([
            ['device', 45],
            ['folder', 37],
        ]);
        expect([...first.rows]).to.deep.equal([['c', 60]]);
        expect(NO_HEIGHTS.kinds.size + NO_HEIGHTS.rows.size).to.equal(0);
    });

    it('returns the same object if nothing is new, so nothing is drawn again', () => {
        const heights = learnHeights(NO_HEIGHTS, [{ id: 'a', kind: 'device', height: 45 }]);
        expect(learnHeights(heights, [{ id: 'b', kind: 'device', height: 45 }])).to.equal(heights);
        expect(learnHeights(heights, [])).to.equal(heights);
        // A row that is not laid out, e.g. in a hidden tab
        expect(learnHeights(heights, [{ id: 'c', kind: 'folder', height: 0 }])).to.equal(heights);
    });

    it('a line can change its height', () => {
        const kinds = new Map([['device', 45]]);
        const changed = learnHeights({ kinds, rows: new Map([['a', 60]]) }, [{ id: 'a', kind: 'device', height: 45 }]);
        expect(getTops([{ id: 'a', kind: 'device' }], changed)).to.deep.equal([0, 45]);
    });
});

describe('listRows: longest texts', () => {
    it('each text once, the longest first, without empty ones', () => {
        const values = ['aa', '', 'b', 'aa', 'cccc', 'ddd'].map((text, i) => ({ text, i }));
        expect(getLongest(values, ({ text }) => text, 3).map(({ i }) => i)).to.deep.equal([4, 5, 0]);
        expect(getLongest([], String, 3)).to.deep.equal([]);
    });
});
