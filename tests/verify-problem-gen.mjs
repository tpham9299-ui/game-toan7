import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const M = require('../js/math-engine.js');
require('../js/problem-gen.js');
require('../js/stages-data.js');

const codes = new Set();
let checks = 0;
const eq = (actual, expected) => { assert.deepEqual(actual, expected); checks++; };
const ok = condition => { assert.ok(condition); checks++; };
const trim = p => {
    const result = Array.from(p, n => n || 0);
    while (result.length > 1 && result.at(-1) === 0) result.pop();
    return result;
};
const val = (p, x) => p.reduce((total, c, d) => total + c * x ** d, 0);
const mul = (A, B) => {
    const p = Array(A.length + B.length - 1).fill(0);
    A.forEach((a, i) => B.forEach((b, j) => { p[i + j] += a * b; }));
    return trim(p);
};
function independent(pb) {
    if (pb.op === 'sum') {
        const p = Array(1 + Math.max(...pb.terms.map(t => t.d))).fill(0);
        pb.terms.forEach(t => { p[t.d] += t.c; });
        return trim(p);
    }
    const { A, B, op } = pb;
    if (op === '×') return mul(A, B);
    if (op === '÷') {
        const r = A.slice(), q = Array(A.length - B.length + 1).fill(0);
        for (let i = q.length - 1; i >= 0; i--) {
            q[i] = r[i + B.length - 1] / B.at(-1);
            B.forEach((c, j) => { r[i + j] -= c * q[i]; });
        }
        return { q: trim(q), r: trim(r) };
    }
    return trim(Array.from({ length: Math.max(A.length, B.length) }, (_, i) =>
        (A[i] || 0) + (op === '-' ? -1 : 1) * (B[i] || 0)));
}
const asKey = JSON.stringify;
function checkOptions(options, correct, count = 4, error) {
    eq(options.length, count);
    eq(new Set(options.map(o => asKey(o.v))).size, count);
    for (const o of options) {
        eq(Boolean(o.ok), correct(o.v));
        if (o.code) {
            ok(!o.ok && Object.values(M.ERR).includes(o.code));
            if (error) eq(o.code, error(o.v));
            codes.add(o.code);
        }
    }
}
function single(options, answer, error) {
    checkOptions(options, v => asKey(v) === asKey(answer), 4, error);
    eq(options.filter(o => o.ok).length, 1);
}
const roots = p => {
    if (p.length === 2) return [-p[0] / p[1]];
    eq(p.slice(1), [0, 1]);
    if (p[0] > 0) return [];
    const k = Math.sqrt(-p[0]);
    ok(Number.isInteger(k) && k >= 1 && k <= 4);
    return [-k, k];
};
function verifyRound(round) {
    const { type, pb, poly, x, options } = round;
    let result;
    if (pb) {
        result = independent(pb);
        const division = pb.op === '÷';
        if (division) {
            eq(M.divRem(pb.A, pb.B), result);
            ok(result.q.every(Number.isInteger) && result.r.every(Number.isInteger));
            ok(asKey(result.r) === '[0]' || result.r.length < pb.B.length);
            if (type === 'tray') eq(result.r, [0]);
        } else eq(M.solve(pb), result);
        if (round.hand) {
            const needed = division && type === 'divq' ? [result.q, result.r] : [division ? result.q : result];
            const hand = round.hand.slice();
            for (const p of needed) p.forEach((c, d) => {
                if (!c) return;
                const i = hand.findIndex(card => card.c === c && card.d === d);
                ok(i >= 0); hand.splice(i, 1);
            });
        }
    }
    if (type === 'eval' || type === 'forge') {
        const test = type === 'forge' ? round.turns : [x];
        ok(poly[1] >= 2 && poly[1] <= 5 && Math.abs(poly[0]) >= 1 && Math.abs(poly[0]) <= 7);
        for (const n of test) eq(M.polyEval(poly, n), val(poly, n));
        if (round.fixed) single(round.fixedChoices, val(poly, test[0]));
        if (options) single(options, val(poly, x));
        if (type === 'forge') {
            ok(round.hand.some(c => c.x));
            const cards = round.hand.map(c => c.v);
            const i = cards.indexOf(poly[1]);
            ok(i >= 0); cards.splice(i, 1); ok(cards.includes(poly[0]));
        }
    }
    if (type === 'merge' || type === 'flip') {
        const terms = type === 'merge' ? round.terms : [...M.polyTerms(pb.A), ...M.polyTerms(pb.B).map(t => ({ ...t, c: -t.c }))];
        terms.forEach((a, i) => terms.slice(i + 1).filter(b => a.d === b.d).forEach(b => {
            const options = ProblemGen.mergeOptions(a, b, round.choiceSeed);
            const expected = independent({ op: 'sum', terms: [a, b] });
            single(options, expected, v => M.classifyError({ op: 'sum', terms: [a, b] }, v));
            eq(options, ProblemGen.mergeOptions(b, a, round.choiceSeed));
        }));
    }
    if (type === 'area') {
        eq(round.cells.length, M.polyTerms(pb.A).length * M.polyTerms(pb.B).length);
        for (const cell of round.cells) {
            const answer = independent(cell.pb);
            eq(cell.answer, answer);
            single(cell.options, answer);
            for (const o of cell.options.filter(o => !o.ok)) {
                const witness = M.findWitness(cell.pb, o.v);
                eq(witness.left, val(cell.pb.A, witness.x) * val(cell.pb.B, witness.x));
                eq(witness.right, val(o.v, witness.x));
                ok(witness.left !== witness.right);
            }
        }
        single(options, result, v => M.classifyError(pb, v));
        eq(round.finals.map(M.parsePolyStr), options.map(o => o.v));
    }
    if (type === 'seal' || type === 'rootpick') {
        if (round.mode === 'none') checkOptions(options, p => !roots(p).length, 4, () => M.ERR.WRONG_ROOT);
        else {
            const expected = roots(poly);
            eq(round.need, expected.length);
            eq(options.filter(o => o.ok).map(o => o.v).sort((a, b) => a - b), expected.sort((a, b) => a - b));
            checkOptions(options, n => val(poly, n) === 0, type === 'seal' ? 7 : 4, n => M.classifyRootError(poly, n));
            for (const o of options) eq(M.polyEval(poly, o.v), val(poly, o.v));
        }
    }
}
function verifyQuiz(q) {
    const { pb, poly, x, root, noRoot, degree, remainder } = q.task;
    let expected;
    if (pb) {
        expected = independent(pb);
        if (degree) expected = expected.length - 1;
        if (pb.op === '÷' && !remainder) expected = expected.q;
    } else if (!root && !noRoot) expected = val(poly, x);
    if (q.type === 'poly') eq(M.parsePolyStr(q.a), expected);
    else if (q.type === 'number') eq(q.a, roots(poly)[0]);
    else {
        if (root) expected = roots(poly).find(n => q.options.some(o => o.v === n));
        if (noRoot) expected = q.options.find(o => !roots(o.v).length).v;
        single(q.options, expected);
        eq(new Set(q.o).size, 4);
        eq(q.a, q.options.findIndex(o => asKey(o.v) === asKey(expected)));
        if (noRoot) eq(q.options.filter(o => !roots(o.v).length).length, 1);
        if (root) eq(q.options.filter(o => val(poly, o.v) === 0).length, 1);
        for (let i = 0; i < q.o.length; i++) {
            if (remainder) {
                const [, quotient, rest] = q.o[i].match(/^thương (.+), dư (.+)$/);
                eq({ q: M.parsePolyStr(quotient), r: M.parsePolyStr(rest) }, q.options[i].v);
            } else eq(M.parsePolyStr(q.o[i]), Array.isArray(q.options[i].v) ? q.options[i].v : [q.options[i].v]);
        }
    }
}

for (let id = 1; id <= 5; id++) {
    const signatures = new Set();
    let previous;
    for (let n = 1; n <= 20; n++) {
        const code = 'HS' + String(n).padStart(2, '0');
        const stage = generateStage(id, code, '7A', 1);
        try {
            eq(stage, generateStage(id, code, '7A', 1));
            const { explore, battle, quiz, claims, finale = [] } = stage;
            const rounds = [...explore, ...battle];
            eq(rounds.map(r => r.type), [...STAGES[id - 1].explore, ...STAGES[id - 1].battle].map(r => r.type));
            const signature = asKey([rounds.map(r => [r.pb, r.poly, r.x, r.turns, r.polys?.slice().sort()]), quiz.map(q => q.task)]);
            ok(!signatures.has(signature)); signatures.add(signature);
            ok(asKey(stage) !== asKey(generateStage(id, code, '7A', 2)));
            ok(asKey(stage) !== asKey(generateStage(id, code, '7B', 1)));
            rounds.forEach(verifyRound);
            for (const claim of claims) {
                const lhs = independent(claim.left);
                ok(claim.xs.some(x => val(lhs, x) !== val(claim.right, x)));
                for (const x of claim.xs) eq(M.evalProblem(claim.left, x), val(lhs, x));
                const error = M.classifyError(claim.left, claim.right);
                eq(error, M.ERR.ADD_EXPONENT); codes.add(error);
            }
            for (const task of finale) {
                if (task.kind === 'trap') {
                    ok(val(task.left, task.x) !== val(task.right, task.x));
                    eq(task.statements.filter(s => s.ok).length, 1);
                    eq(task.statements.find(s => s.code)?.code, M.ERR.COMBINE_UNLIKE);
                } else {
                    const reduced = independent({ op: 'sum', terms: task.terms });
                    single(task.degreeOptions, reduced.length - 1);
                    single(task.leadOptions, reduced.at(-1));
                    ok(Math.max(...task.terms.map(t => t.d)) > reduced.length - 1);
                }
            }
            eq(quiz.length, 2); quiz.forEach(verifyQuiz);
            eq(new Set(quiz.map(q => q.q)).size, 2);
            for (const { task } of quiz) {
                if (task.pb) ok(!rounds.some(r => asKey(r.pb) === asKey(task.pb)));
                if (task.poly) ok(!rounds.some(r => asKey(r.poly) === asKey(task.poly)));
            }
            if (id === 5) ok(asKey(independent(quiz[0].task.pb)) !== '[6,5,1]');
            if (id === 3) ok(asKey(quiz[0].task.poly) !== '[-6,2]');
            if (previous) for (let i = 0; i < quiz.length; i++) {
                if (quiz[i].type === 'choice') ok(quiz[i].a !== previous.quiz[i].a);
            }
            if (previous && id === 1) {
                const inputs = s => [...s.explore, ...s.battle, ...s.quiz.map(q => q.task)];
                inputs(stage).forEach((r, i) => {
                    const peer = inputs(previous)[i];
                    ok(r.poly.every((coefficient, j) => coefficient !== peer.poly[j]));
                    if (r.turns) ok(r.turns.every((x, j) => x !== peer.turns[j]));
                    else ok(r.x !== peer.x);
                });
            }
            previous = stage;
        } catch (error) {
            throw new Error(`${code}, ải ${id}`, { cause: error });
        }
    }
    eq(signatures.size, 20);
    console.log(`Ải ${id}: 20/20 bộ đề khác nhau, 0 lỗi`);
}
eq([...codes].sort(), Object.values(M.ERR).sort());
console.log(`100 bộ đề, 200 câu hậu kiểm, ${checks} phép kiểm, đủ 6 mã lỗi, 0 lỗi.`);
