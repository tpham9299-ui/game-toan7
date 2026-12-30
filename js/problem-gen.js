/* Deterministic, offline stage variants. Templates retain the teaching sequence and reference examples. */
(function (root) {
'use strict';
const M = root.MathEngine;
const { ERR } = M;
const fmt = M.formatPoly;
const value = M.polyEval;
const mono = (c, d) => c === 0 ? [0] : M.monoPoly(c, d);

function rng(parts) {
    let state = 2166136261;
    for (const char of JSON.stringify(parts)) state = Math.imul(state ^ char.codePointAt(0), 16777619);
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let x = Math.imul(state ^ state >>> 15, state | 1);
        x ^= x + Math.imul(x ^ x >>> 7, x | 61);
        return ((x ^ x >>> 14) >>> 0) / 4294967296;
    };
}
function shuffle(items, random) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}
const option = (v, code = null) => ({ v, code });
function choices(answer, distractors, random, slot) {
    const seen = new Set([JSON.stringify(answer)]);
    const wrong = [];
    for (const choice of distractors) {
        const key = JSON.stringify(choice.v);
        if (seen.has(key)) continue;
        seen.add(key);
        wrong.push(choice);
        if (wrong.length === 3) break;
    }
    if (wrong.length !== 3) throw new Error('Cần đủ ba phương án nhiễu khác nhau');
    const out = shuffle(wrong, random);
    out.splice(slot ?? Math.floor(random() * 4), 0, { v: answer, code: null, ok: true });
    return out;
}

// The area widget reuses these choices, including the classifier and the mirror witness.
function areaCell(a, b, random = Math.random) {
    const A = M.monoPoly(a.c, a.d), B = M.monoPoly(b.c, b.d);
    const pb = { op: '×', A, B }, answer = M.solve(pb);
    const { c, d } = M.polyTerms(answer)[0];
    const wrong = [
        option(M.monoPoly(c, Math.max(a.d, b.d))),
        option(M.monoPoly(-c, d), ERR.SIGN_FLIP),
        option(mono(a.c + b.c, d)),
        option(M.monoPoly(c, d + 1)),
        option(M.monoPoly(c + 1, d))
    ];
    return { pb, answer, options: choices(answer, wrong, random) };
}

function mergeOptions(a, b, seed) {
    const terms = [a, b].map(({ c, d }) => ({ c, d }));
    const pb = { op: 'sum', terms };
    const answer = M.solve(pb);
    const d = a.d, c = answer[d] || 0;
    const decoys = [
        option(mono(c, d * 2)),
        ...[Math.abs(a.c) + Math.abs(b.c), a.c * b.c, -c, c + 1, c - 1, c + 2].map(n => option(mono(n, d)))
    ];
    const random = seed ? rng([seed, d, ...terms.map(t => t.c).sort((x, y) => x - y)]) : Math.random;
    return choices(answer, decoys, random).map(item => ({
        ...item, code: M.classifyError(pb, item.v), ...(M.polyTerms(item.v)[0] || { c: 0, d })
    }));
}

function generate(template, studentCode, className, attemptCount) {
    const { mech, contentId } = template;
    const isSub5 = template.id === '5A' || template.id === '5B';
    const seed = isSub5 ? [studentCode, className, attemptCount, contentId, template.id]
        : [studentCode, className, attemptCount, contentId];
    const random = rng(seed);
    const int = (a, b) => a + Math.floor(random() * (b - a + 1));
    const mix = array => shuffle(array, random);
    // Consecutive numeric codes get different correct-button positions for corresponding questions.
    const suffix = String(studentCode).match(/\d+$/)?.[0];
    const offset = suffix ? (Number(suffix.slice(-2)) + attemptCount + contentId) % 4 : int(0, 3);
    let nextSlot = offset;
    const pick = (v, wrong) => choices(v, wrong, random, nextSlot++ % 4);
    const nonzero = (lo, hi) => int(lo, hi) * (int(0, 1) ? 1 : -1);
    const unique = (make, signature = JSON.stringify) => {
        const seen = new Set();
        return () => {
            let result, key;
            do { result = make(); key = signature(result); } while (seen.has(key));
            seen.add(key);
            return result;
        };
    };
    const term = (c, d) => ({ c, d });
    const arithmetic = (op, A, B) => ({ op, A, B });
    const show = pb => pb.op === 'sum'
        ? pb.terms.map(({ c, d }, i) => (i && c > 0 ? '+' : '') + M.monoStr(c, d)).join(' ')
        : `(${fmt(pb.A)}) ${pb.op === '×' ? '·' : pb.op === '÷' ? ':' : pb.op} (${fmt(pb.B)})`;
    const quiz = (q, options, display = String, task = {}) => ({
        type: 'choice', q, o: options.map(item => display(item.v)), a: options.findIndex(item => item.ok), options, task
    });
    const polyQuiz = (prefix, pb) => ({ type: 'poly', q: prefix + show(pb), a: fmt(M.solve(pb)), task: { pb } });
    const tray = (pb, hint) => {
        const correct = M.polyTerms(pb.op === '÷' ? M.divRem(pb.A, pb.B).q : M.solve(pb));
        const decoys = correct.flatMap(t => [term(-t.c, t.d), term(t.c, t.d + 1), term(t.c + 1, t.d)])
            .filter(t => t.c && !correct.some(c => c.c === t.c && c.d === t.d));
        const picked = [...new Map(decoys.map(t => [JSON.stringify(t), t])).values()];
        return { type: 'tray', seeded: true, pb, hand: mix([...correct, ...mix(picked).slice(0, 4)]),
            hint: hint || 'Làm từng phép tính rồi ghép các hạng tử của kết quả.' };
    };
    const update = (explore, battle, quizQuestions, extra = {}) => ({
        ...template, explore, battle, quiz: quizQuestions, ...extra
    });

    if (mech === 'forge') {
        // Two disjoint pools keep corresponding inputs distinct for adjacent numeric codes.
        // Each pool has the same range of tasks, with both positive and negative values.
        const parity = offset % 2;
        const constant = () => (2 * int(1, 3 + parity) - parity) * (int(0, 1) ? 1 : -1);
        const linear = unique(() => [constant(), 2 * int(1, 2) + parity]);
        const pool = [-7, -6, -5, -4, -3, -2, 2, 3, 4, 5, 6, 7].filter(x => Math.abs(x) % 2 === parity);
        const turnsPool = mix(pool), quizPool = mix(pool);
        const evaluation = (poly, x) => {
            const [b, a] = poly;
            return pick(value(poly, x), [
                option(value([0, a + b], x), ERR.COMBINE_UNLIKE),
                option(value([-b, a], x), ERR.SIGN_FLIP),
                option(value([b, -a], x), ERR.SIGN_FLIP),
                option(value([0, a], x)), option(value([b, a + 1], x)),
                option(value([b + 1, a], x)), option(value([b + 2, a], x))
            ]);
        };
        const forge = fixed => {
            const poly = linear(), [b, a] = poly, turns = turnsPool.splice(0, 3);
            const cards = [a, b, ...[...new Set([-b, a + 1, a - 1])].filter(v => v !== a && v !== b)].map(v => ({ v }));
            const fixedChoices = fixed ? evaluation(poly, turns[0]) : [];
            return { type: 'forge', seeded: true, poly, turns, fixed, fixedOpts: fixedChoices.map(o => o.v), fixedChoices,
                hand: mix([...cards, { x: 1 }]), say: `Khiên Golem bằng ${a} lần x rồi ${b > 0 ? 'thêm' : 'bớt'} ${Math.abs(b)}.`,
                hint: 'Nhân x với hệ số, rồi cộng hằng số. “Bớt” tương ứng với hằng số âm.' };
        };
        const explore = [forge(true), forge(false)];
        const evalRound = () => {
            const poly = linear(), x = quizPool.pop(), options = evaluation(poly, x);
            return { type: 'eval', poly, x, options, opts: options.map(o => o.v),
                hint: 'Thay số đã cho vào x. Thực hiện phép nhân trước phép cộng hoặc trừ.' };
        };
        const battle = [evalRound(), evalRound()];
        const questions = Array.from({ length: 2 }, () => {
            const { poly, x, options } = evalRound();
            return quiz(`Tính giá trị của ${fmt(poly)} tại x = ${x}.`, options, String, { poly, x });
        });
        const left = linear(), right = mono(left[0] + left[1], 1), x = quizPool[0];
        const leftValue = value(left, x), rightValue = value(right, x);
        const finale = { ...template.finale[0], left, right, x, text: `${fmt(left)} = ${fmt(right)}`,
            statements: mix([
                { ok: true, t: 'Chỉ gộp được các hạng tử đồng dạng.', why: 'Hằng số và hạng tử chứa x khác bậc nên giữ nguyên.' },
                { t: 'Cộng hằng số vào hệ số của x rồi giữ lại x.', code: ERR.COMBINE_UNLIKE, why: 'Hằng số không chứa x nên không đồng dạng với hạng tử chứa x.' },
                { t: 'Hai vế bằng nhau với mọi x.', code: ERR.COMBINE_UNLIKE, why: `Tại x = ${x}, hai vế lần lượt bằng ${leftValue} và ${rightValue}.` },
                { t: 'Giá trị vế trái không phụ thuộc vào x.', why: `Tại x = ${x + 1}, vế trái bằng ${value(left, x + 1)}.` }
            ]), seeded: true };
        return update(explore, battle, questions, { finale: [finale], formulate: {
            ...template.formulate, nudge: 'Khi Golem đổi x, em tính lại giá trị của cùng một biểu thức như thế nào?'
        } });
    }

    if (mech === 'merge') {
        const sums = unique(() => {
            const a = int(2, 6);
            const terms = [term(a, 3), term(-int(1, 5), 2), term(-a, 3), term(int(6, 8), 2),
                term(nonzero(1, 7), 0), term(nonzero(1, 5), 1)];
            return { op: 'sum', terms };
        });
        // Keep separate pools for the fixed degree/length profiles used in the teaching sequence.
        const makeSum = (degree, count) => ({ op: 'sum', terms: [
            term(int(2, 5), degree), term(-int(1, 4), degree - 1), term(int(1, 4), degree),
            term(int(5, 7), degree - 1), term(nonzero(1, 7), 0), term(nonzero(1, 4), 0)
        ].slice(0, count) });
        const degreeOptions = terms => {
            const degree = M.solve({ op: 'sum', terms }).length - 1;
            const raw = Math.max(...terms.map(t => t.d));
            return pick(degree, [option(raw, M.classifyDegreeError(terms, raw)), option(1), option(4), option(0)]);
        };
        const merge = pb => ({ choiceSeed: seed, type: 'merge', pb, terms: pb.terms,
            hint: 'Chọn các thẻ cùng bậc. Hai hệ số đối nhau có tổng bằng 0.' });
        const first = makeSum(2, 6), second = sums();
        const p = int(2, 4), q = int(2, 5);
        const left = { op: 'sum', terms: [term(p, 2), term(q, 2)] };
        const right = M.monoPoly(M.solve(left)[2], 4);
        const final = sums(), forQuiz = sums(), lead = M.solve(final).at(-1);
        const rawLead = final.terms[0].c;
        return update([merge(first), merge(second)], [tray(sums(), 'Gộp cả cặp hạng tử triệt tiêu rồi mới đọc kết quả.')], [
            polyQuiz('Thu gọn: ', makeSum(2, 5)),
            quiz(`Bậc của đa thức ${show(forQuiz)} là:`, degreeOptions(forQuiz.terms), String, { pb: forQuiz, degree: true })
        ], { claims: [{ kind: 'identity', left, right, xs: mix([0, 1, 2, 3]) }],
            finale: [{ ...template.finale[0], terms: final.terms, degreeOptions: degreeOptions(final.terms),
                leadOptions: pick(lead, [option(rawLead, ERR.UNSIMPLIFIED_DEGREE), option(-lead), option(lead + 1), option(lead + 2), option(lead + 3)]) }],
            formulate: { ...template.formulate, nudge: 'Hạng tử nào còn lại sau khi các thẻ đối nhau triệt tiêu? Hãy đọc số mũ lớn nhất còn lại.' } });
    }

    if (mech === 'flip') {
        const pair = unique(() => [[nonzero(1, 5), -int(1, 5), int(2, 6)], [-int(1, 5), nonzero(1, 5), -int(1, 4)]]);
        const pb = op => arithmetic(op, ...pair());
        const add = pb('+'), sub = pb('-'), minus = pb('-');
        const Q = pair()[0], neg = arithmetic('-', [0], Q);
        const terms = M.polyTerms(Q);
        const wrong = terms.map((_, i) => {
            const v = M.polyFromTerms(terms.map((t, j) => term(i === j ? t.c : -t.c, t.d)));
            return option(v, M.classifyError(neg, v));
        });
        return update([
            { choiceSeed: seed, type: 'merge', pb: add, terms: [...M.polyTerms(add.A), ...M.polyTerms(add.B)], hint: 'Cộng hệ số của các hạng tử cùng bậc.' },
            { choiceSeed: seed, type: 'flip', pb: sub, hint: 'Thử thế x vào hai đa thức rồi so sánh hiệu với biểu thức em vừa tạo.' }
        ], [tray(pb('+')), tray(pb('-')), tray(pb('-'))], [
            polyQuiz('Tính: ', minus),
            quiz(`Bỏ ngoặc −(${fmt(Q)}) ta được:`, pick(M.solve(neg), wrong), fmt, { pb: neg })
        ]);
    }

    if (mech === 'area') {
        const factors = unique(() => {
            const a = nonzero(2, 6);
            const b = nonzero(2, 6);
            return [[a, 1], [b === -a ? -b : b, 1]];
        }, pair => pair.map(fmt).sort().join('|'));
        const product = (A, B) => arithmetic('×', A, B);
        const area = pb => {
            const rows = M.polyTerms(pb.A), cols = M.polyTerms(pb.B);
            const cells = rows.flatMap(a => cols.map(b => areaCell(a, b, random)));
            const parts = cells.map(cell => cell.answer);
            const sum = ps => ps.reduce((a, b) => M.addPoly(a, b), [0]);
            const candidates = [
                ...(parts.length === 4 ? [sum([parts[0], parts[3]])] : []),
                ...parts.map((_, i) => sum(parts.filter((p, j) => i !== j))),
                ...parts.map((_, i) => sum(parts.map((p, j) => i === j ? M.subPoly([0], p) : p)))
            ];
            const options = pick(M.solve(pb), candidates.map(v => option(v, M.classifyError(pb, v))));
            return { type: 'area', pb, cells, options, finals: options.map(o => fmt(o.v)),
                hint: 'Nhân hai hạng tử ở đầu hàng và đầu cột để tìm diện tích ô. Cộng đủ các ô rồi thu gọn.' };
        };
        const division = (B, Q, r = 0) => arithmetic('÷', M.addPoly(M.mulPoly(B, Q), [r]), B);
        const div = (pb, rem, rect = false) => {
            const { r } = M.divRem(pb.A, pb.B);
            const round = tray(pb);
            return { ...round, type: 'divq', rem, rect,
                hand: mix([...round.hand, ...M.polyTerms(r)]),
                hint: 'Chia từ bậc cao nhất. Nhân thương với số chia rồi cộng phần dư để kiểm tra.' };
        };
        const a = int(2, 3), b = 5 - a;
        const first = product([0, a], [nonzero(1, 7), b]);
        const second = product(...factors());
        let qMul;
        do { qMul = product(...factors()); }
        while (M.arraysEqual(M.solve(qMul), [6, 5, 1])); // tránh bài (x + 2)(x + 3) trong phản biện
        const exact = division([nonzero(2, 6), 1], [nonzero(1, 6), int(2, 4)]);
        const rem = division([nonzero(2, 6), 1], [nonzero(1, 5), int(2, 4)], int(1, 5));
        let quizExact;
        do { quizExact = division([nonzero(2, 6), 1], [nonzero(1, 6), 1]); }
        while (M.arraysEqual(quizExact.A, M.solve(second)) && M.arraysEqual(quizExact.B, second.A));
        const q = M.divRem(quizExact.A, quizExact.B).q;
        const partial = M.monoPoly(q[1], 1);

        if (template.id === '5A') {
            const bMono = product([0, -int(2, 5)], [nonzero(1, 5), int(2, 5)]);
            const bPoly = product(...factors());
            let qMono;
            do { qMono = product([0, -int(2, 4)], [nonzero(2, 6), int(2, 4)]); }
            while (M.arraysEqual(M.solve(qMono), M.solve(bMono)) || M.arraysEqual(M.solve(qMono), M.solve(first)));
            const qMonoAns = M.solve(qMono);
            const [c0, c1, c2] = [qMonoAns[0] || 0, qMonoAns[1] || 0, qMonoAns[2] || 0];
            const qMonoWrong = [
                option([c0, -c1, c2], ERR.SIGN_FLIP),
                option([c0, c1, -c2], ERR.SIGN_FLIP),
                option([c1, c2], ERR.ADD_EXPONENT),
                option([c0, 0, c2], ERR.MISSING_CROSS_TERM),
                option([c0, -c1, -c2], ERR.SIGN_FLIP)
            ];
            return update([area(first), area(second)], [tray(bMono), tray(bPoly)], [
                polyQuiz('Tính: ', qMul),
                quiz(`Kết quả của phép nhân ${show(qMono)} là:`, pick(qMonoAns, qMonoWrong), fmt, { pb: qMono })
            ], { formulate: { ...template.formulate, nudge: 'Mỗi ô diện tích là tích của hai hạng tử. Khi nhân hai đơn thức cùng biến x, số mũ thay đổi thế nào?' } });
        }

        if (template.id === '5B') {
            // Kế thừa lưới diện tích từ Chặng 5A cho bài khám phá đầu tiên
            const rectPb = division(second.A, second.B);
            const rectRound = { ...div(rectPb, false, true),
                hint: 'Kế thừa kết quả lưới diện tích từ Chặng 5A: đã biết diện tích tấm đồng và một cạnh, hãy tìm cạnh còn thiếu rồi nhân ngược để kiểm tra.' };
            let exploreRem;
            do { exploreRem = division([nonzero(2, 5), 1], [nonzero(1, 4), int(2, 3)], int(1, 5)); }
            while (M.arraysEqual(exploreRem.A, [4, 5, 2]) && M.arraysEqual(exploreRem.B, [2, 1])); // tránh (2x²+5x+4):(x+2) trong phản biện
            let battleRem;
            do { battleRem = division([nonzero(2, 6), 1], [nonzero(1, 5), int(2, 4)], int(1, 5)); }
            while ((M.arraysEqual(battleRem.A, exploreRem.A) && M.arraysEqual(battleRem.B, exploreRem.B))
                || (M.arraysEqual(battleRem.A, [4, 5, 2]) && M.arraysEqual(battleRem.B, [2, 1])));
            let quizRem, quizRemR;
            do {
                quizRemR = int(1, 6);
                quizRem = division([nonzero(2, 6), 1], [nonzero(1, 5), int(2, 4)], quizRemR);
            } while ((M.arraysEqual(quizRem.A, exploreRem.A) && M.arraysEqual(quizRem.B, exploreRem.B))
                || (M.arraysEqual(quizRem.A, battleRem.A) && M.arraysEqual(quizRem.B, battleRem.B))
                || (M.arraysEqual(quizRem.A, [4, 5, 2]) && M.arraysEqual(quizRem.B, [2, 1])));
            return update([rectRound, div(exploreRem, true, false)], [
                tray(exact), div(battleRem, true)
            ], [
                quiz(`Thương của phép chia ${show(quizExact)} là:`, pick(q, [partial, [q[0], -q[1]], [-q[0], q[1]]]
                    .map(v => option(v, M.classifyError(quizExact, v)))), fmt, { pb: quizExact }),
                { type: 'number', q: `Tìm đa thức dư (một số) của phép chia ${show(quizRem)}.`, a: quizRemR, task: { pb: quizRem, rem: true } }
            ], { formulate: { ...template.formulate, nudge: 'Nhìn lại hai phép chia vừa làm: khi nào phép chia dừng lại? So sánh bậc của phần dư với bậc của đa thức chia.' } });
        }

        return update([area(first), area(second), div(division(second.A, second.B), false, true)], [
            tray(product([0, -int(2, 5)], [nonzero(1, 5), int(2, 5)])), tray(product(...factors())),
            tray(exact), div(rem, true)
        ], [
            polyQuiz('Tính: ', qMul),
            quiz(`Thương của phép chia ${show(quizExact)} là:`, pick(q, [partial, [q[0], -q[1]], [-q[0], q[1]]]
                .map(v => option(v, M.classifyError(quizExact, v)))), fmt, { pb: quizExact })
        ], { formulate: { ...template.formulate, nudge: 'Mỗi ô diện tích là tích của hai hạng tử. Khi chia, hãy so sánh bậc của phần dư với bậc của số chia.' } });
    }

    if (mech !== 'seal') throw new Error('Cơ chế chưa hỗ trợ: ' + mech);
    const linear = unique(() => {
        const a = int(2, 5), x = nonzero(1, 6);
        return [-value([0, a], x), a];
    });
    const squares = mix([1, 2, 3, 4]);
    const quadratic = () => [-value([0, 0, 1], squares.pop()), 0, 1];
    const noRoot = unique(() => [int(1, 12), 0, 1]);
    const numbers = Array.from({ length: 13 }, (_, i) => i - 6);
    const roots = poly => numbers.filter(x => M.classifyRootError(poly, x) === null);
    const rootOptions = (poly, count) => {
        const right = roots(poly);
        const other = mix(numbers.filter(x => M.classifyRootError(poly, x) !== null));
        if (count === 4 && right.length === 1) return pick(right[0], other.map(x => option(x, M.classifyRootError(poly, x))));
        return mix([...right, ...other.slice(0, count - right.length)])
            .map(x => ({ v: x, code: M.classifyRootError(poly, x), ok: right.includes(x) }));
    };
    const seal = poly => {
        const options = rootOptions(poly, 7);
        return { type: 'seal', poly, gems: options.map(o => o.v), options, need: roots(poly).length,
            hint: 'Thế từng giá trị vào đa thức. Với x², em có thể dùng tính chất bình phương không âm.' };
    };
    const rootpick = poly => {
        const options = rootOptions(poly, 4);
        return { type: 'rootpick', poly, opts: options.map(o => o.v), options, need: roots(poly).length,
            hint: 'Một số là nghiệm nếu giá trị của đa thức tại số đó bằng 0.' };
    };
    const none = square => pick(noRoot(), [linear(), square, [0, int(2, 5)]].map(p => option(p, ERR.WRONG_ROOT)));
    const first = seal(linear()), second = seal(quadratic()), third = seal(noRoot());
    const battle = [rootpick(linear()), rootpick(linear()), rootpick(quadratic())];
    const noRootBattle = none(quadratic());
    let q1;
    do { q1 = linear(); } while (M.arraysEqual(q1, [-6, 2])); // tránh P(x) = 2x − 6 trong phản biện
    const q2 = quadratic();
    return update([first, second, third], [...battle, { type: 'rootpick', mode: 'none',
        polys: noRootBattle.map(o => o.v), options: noRootBattle, hint: 'Bình phương của một số luôn không âm.' }], [
        { type: 'number', q: `Tìm nghiệm của P(x) = ${fmt(q1)}.`, a: roots(q1)[0], task: { poly: q1, root: true } },
        quiz(`Số nào sau đây là nghiệm của Q(x) = ${fmt(q2)}?`, pick(roots(q2)[int(0, 1)], mix(numbers)
            .filter(x => M.classifyRootError(q2, x)).map(x => option(x, ERR.WRONG_ROOT))), String, { poly: q2, root: true })
    ], { formulate: { ...template.formulate, nudge: 'Nhìn lại ba đa thức vừa thử. Một đa thức có nhất thiết luôn có đúng một nghiệm không?' } });
}

root.ProblemGen = { generate, areaCell, mergeOptions };
})(typeof globalThis !== 'undefined' ? globalThis : this);
