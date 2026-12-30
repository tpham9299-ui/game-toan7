/* tests/verify-math.mjs — kiểm định chéo toán học cho 5 ải (Phiên 5)
   Chạy: node tests/verify-math.mjs
   Cách làm: dùng bộ đa thức ĐỘC LẬP (viết riêng trong tệp này, không dùng MathEngine để tính đáp án)
   rồi đối chiếu với dữ liệu trong js/stages-data.js và với MathEngine. */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const M = require(path.join(root, 'js/math-engine.js'));
const sandbox = { window: {}, MathEngine: M, console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'js/stages-data.js'), 'utf8'), sandbox);
const STAGES = sandbox.window.STAGES;

let errors = 0, checks = 0;
const bad = (m) => { errors++; console.log('  ✗ ' + m); };
const ok = (c, m) => { checks++; if (!c) bad(m); };

/* ---------- bộ đa thức độc lập: mảng hệ số, chỉ số = bậc ---------- */
const norm = (p) => { p = p.slice(); while (p.length && p[p.length - 1] === 0) p.pop(); return p; };
const eq = (a, b) => { a = norm(a); b = norm(b); return a.length === b.length && a.every((v, i) => v === b[i]); };
const add = (a, b) => { const r = []; for (let i = 0; i < Math.max(a.length, b.length); i++) r[i] = (a[i] || 0) + (b[i] || 0); return norm(r); };
const neg = (a) => a.map(v => -v);
const sub = (a, b) => add(a, neg(b));
const mul = (a, b) => { const r = Array(a.length + b.length).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return norm(r); };
const val = (p, x) => p.reduce((s, c, i) => s + c * Math.pow(x, i), 0);
const deg = (p) => norm(p).length - 1;
// chia có dư (hệ số hữu tỉ dùng số thực, kiểm tra bằng sai số nhỏ)
const divmod = (n, d) => { n = norm(n); d = norm(d); const q = Array(Math.max(n.length - d.length + 1, 1)).fill(0); let r = n.slice();
    while (r.length >= d.length && r.length) { const k = r.length - d.length, c = r[r.length - 1] / d[d.length - 1]; q[k] = c; for (let i = 0; i < d.length; i++) r[i + k] -= c * d[i]; r = norm(r.map(v => Math.abs(v) < 1e-12 ? 0 : v)); }
    return { q: norm(q), r }; };
// đọc "3x^2-2x+5", "x^2", "-x", "2x^2 + 3" (không dấu cách cũng được)
const parse = (s) => { s = s.replace(/\s+/g, '').replace(/−/g, '-'); const out = [];
    const re = /([+-]?)(\d*\.?\d*)(x(?:\^(\d+))?)?/y; let pos = 0;
    while (pos < s.length) { re.lastIndex = pos; const m = re.exec(s); if (!m || m[0] === '') throw new Error('Không đọc được: ' + s);
        const hasX = !!m[3]; let c = m[2] === '' ? (hasX ? 1 : NaN) : parseFloat(m[2]); if (m[1] === '-') c = -c;
        const d = hasX ? (m[4] ? +m[4] : 1) : 0; out[d] = (out[d] || 0) + c; pos = re.lastIndex; }
    return norm(Array.from(out, v => v || 0)); };
const show = (p) => JSON.stringify(norm(p));
const termsOf = (p) => { const t = []; for (let d = p.length - 1; d >= 0; d--) if (p[d]) t.push(p[d] + 'x^' + d); return t; };

/* hạng tử của dữ liệu → đa thức độc lập; tray: hand ghép được đáp án? */
const tkey = (t) => t.c + 'x^' + t.d;
const canBuild = (answerPoly, hand) => { const pool = {}; hand.forEach(t => { pool[tkey(t)] = (pool[tkey(t)] || 0) + 1; });
    return termsOf(answerPoly).every(k => { const [c, d] = k.split('x^'); const key = c + 'x^' + d; if (pool[key] > 0) { pool[key]--; return true; } return false; }); };
const uniq = (arr) => new Set(arr.map(String)).size === arr.length;
const rootsIn = (p, list) => list.filter(a => Math.abs(val(p, a)) < 1e-9);
// đa thức bậc ≤ 2 có nghiệm thực không (để kiểm "vô nghiệm")
const hasRealRoot = (p) => { p = norm(p); if (p.length <= 1) return p.length === 0; if (p.length === 2) return true; if (p.length === 3) return p[1] * p[1] - 4 * p[2] * p[0] >= 0; return true; };

/* ---------- KIỂM DỮ LIỆU 5 ẢI ---------- */
const stageOf = (id) => STAGES.find(s => s.id === id);
ok(STAGES.length === 5 && STAGES.every((s, i) => s.id === i + 1), 'Phải có đúng 5 ải theo thứ tự 1..5');

const checkTray = (st, r, tag) => {
    const pb = r.pb, ans = M.solve(pb);
    let exp;
    if (pb.op === 'sum') { const acc = []; pb.terms.forEach(t => { acc[t.d] = (acc[t.d] || 0) + t.c; }); exp = norm(Array.from(acc, v => v || 0)); }
    else if (pb.op === '+') exp = add(pb.A, pb.B);
    else if (pb.op === '-') exp = sub(pb.A, pb.B);
    else if (pb.op === '×') exp = mul(pb.A, pb.B);
    else if (pb.op === '÷') { const d = divmod(pb.A, pb.B); ok(d.r.length === 0, `${tag}: phép chia phải chia hết (dư ${show(d.r)})`); exp = d.q; }
    ok(eq(ans, exp), `${tag}: MathEngine.solve ${show(ans)} ≠ độc lập ${show(exp)}`);
    ok(canBuild(exp, r.hand), `${tag}: thẻ trong tay không ghép được đáp án ${show(exp)}`);
};

STAGES.forEach(st => {
    console.log(`Ải ${st.id}: ${st.name}`);
    const tag = (r, i, ph) => `Ải ${st.id} ${ph}[${i}]`;
    [...st.explore.map((r, i) => [r, i, 'explore']), ...st.battle.map((r, i) => [r, i, 'battle'])].forEach(([r, i, ph]) => {
        const T = tag(r, i, ph);
        if (r.type === 'forge') {
            const a = r.poly[1], b = r.poly[0];
            ok(r.hand.some(h => h.v === a) && r.hand.some(h => h.v === b) && r.hand.some(h => h.x), `${T}: tay phải có hệ số ${a}, hằng ${b} và thẻ x`);
            ok(r.turns.length >= 2 && uniq(r.turns), `${T}: các lượt x phải khác nhau`);
            if (r.fixed) { const x0 = r.turns[0], right = a * x0 + b; ok(r.fixedOpts.includes(right), `${T}: thẻ số cố định thiếu đáp án ${right}`); ok(uniq(r.fixedOpts), `${T}: thẻ cố định trùng`); }
        } else if (r.type === 'eval') {
            const right = val(r.poly, r.x), hit = r.opts.filter(o => o === right).length;
            ok(hit === 1, `${T}: đáp án ${right} xuất hiện ${hit} lần trong opts ${r.opts}`);
            ok(uniq(r.opts), `${T}: opts trùng nhau`);
        } else if (r.type === 'tray') checkTray(st, r, T);
        else if (r.type === 'merge') {
            const total = []; r.terms.forEach(t => { total[t.d] = (total[t.d] || 0) + t.c; });
            ok(eq(M.solve(r.pb), Array.from(total, v => v || 0)), `${T}: kết quả merge không khớp`);
            const degs = r.terms.map(t => t.d); ok(degs.some((d, i) => degs.indexOf(d) !== i), `${T}: không có cặp cùng bậc để gộp`);
        } else if (r.type === 'flip') {
            const exp = sub(r.pb.A, r.pb.B); ok(eq(M.solve(r.pb), exp), `${T}: A − B sai`);
            const x = 2; ok(val(exp, x) === val(r.pb.A, x) - val(r.pb.B, x), `${T}: Gương Thử Số tại x = 2 lệch`);
        } else if (r.type === 'area') {
            const exp = mul(r.pb.A, r.pb.B); const good = r.finals.filter(f => eq(parse(f), exp));
            ok(good.length === 1, `${T}: đáp án ${show(exp)} có ${good.length} lần trong finals ${r.finals}`);
            ok(uniq(r.finals.map(f => show(parse(f)))), `${T}: finals có hai phương án cùng giá trị`);
            // diện tích các ô cộng lại = tích
            const cells = []; norm(r.pb.A).forEach((x, i) => { if (x) norm(r.pb.B).forEach((y, j) => { if (y) { const c = []; c[i + j] = x * y; cells.push(Array.from(c, v => v || 0)); } }); });
            ok(eq(cells.reduce(add, []), exp), `${T}: tổng diện tích các ô ≠ tích`);
            ok(val(exp, 2) === val(r.pb.A, 2) * val(r.pb.B, 2), `${T}: Gương tại x = 2 lệch`);
        } else if (r.type === 'divq') {
            const d = divmod(r.pb.A, r.pb.B);
            ok(eq(add(mul(d.q, r.pb.B), d.r), r.pb.A), `${T}: B·Q + R ≠ A`);
            ok(d.r.length === 0 || deg(d.r) < deg(r.pb.B), `${T}: bậc dư chưa nhỏ hơn bậc chia`);
            ok(r.rem ? d.r.length > 0 : d.r.length === 0, `${T}: cờ rem=${r.rem} không khớp dư ${show(d.r)}`);
            ok(canBuild(d.q, r.hand), `${T}: thẻ không ghép được thương ${show(d.q)}`);
            if (d.r.length) ok(canBuild(d.r, r.hand), `${T}: thẻ không ghép được dư ${show(d.r)}`);
            const m = M.divRem(r.pb.A, r.pb.B); ok(eq(m.q, d.q) && eq(m.r, d.r), `${T}: MathEngine.divRem lệch (${show(m.q)} dư ${show(m.r)})`);
        } else if (r.type === 'seal') {
            const found = rootsIn(r.poly, r.gems);
            ok(found.length === r.need, `${T}: số nghiệm trong ngọc = ${found.length}, cần ${r.need}`);
            if (r.need === 0) ok(!hasRealRoot(r.poly), `${T}: đa thức "vô nghiệm" lại có nghiệm thực`);
            ok(uniq(r.gems), `${T}: ngọc trùng`);
        } else if (r.type === 'rootpick') {
            if (r.mode === 'none') {
                const flags = r.polys.map(hasRealRoot);
                ok(flags.filter(f => !f).length === 1, `${T}: phải có đúng 1 đa thức vô nghiệm, đang có ${flags.filter(f => !f).length}`);
            } else {
                const found = rootsIn(r.poly, r.opts);
                ok(found.length === r.need, `${T}: ${found.length} nghiệm trong opts, cần ${r.need}`);
                ok(uniq(r.opts), `${T}: opts trùng`);
                // nghiệm thực của bậc ≤ 2 đều nằm trong opts (không thiếu nghiệm hợp lệ)
                if (r.poly.length === 2) ok(r.opts.includes(-r.poly[0] / r.poly[1]), `${T}: thiếu nghiệm`);
            }
        } else bad(`${T}: loại round lạ '${r.type}'`);
    });

    (st.claims || []).forEach((c, i) => {
        const T = `Ải ${st.id} claim[${i}]`;
        const L = M.solve(c.left.op === 'sum' ? c.left : c.left);
        ok(!eq(L, c.right), `${T}: vế trái = vế phải thì không bác bỏ được`);
        ok(c.xs.some(x => val(L, x) !== val(c.right, x)), `${T}: không có x nào làm hai vế lệch`);
    });
    (st.finale || []).forEach((f, i) => {
        const T = `Ải ${st.id} finale[${i}]`;
        if (f.kind === 'trap') {
            ok(val(f.left, f.x) !== val(f.right, f.x), `${T}: hai vế bằng nhau tại x = ${f.x}`);
            ok(f.statements.filter(s => s.ok).length === 1, `${T}: phải có đúng 1 phát biểu đúng`);
            ok(uniq(f.statements.map(s => s.t)), `${T}: phát biểu trùng`);
        }
        if (f.kind === 'deg') {
            const acc = []; f.terms.forEach(t => { acc[t.d] = (acc[t.d] || 0) + t.c; }); const red = norm(Array.from(acc, v => v || 0));
            const nomaxD = Math.max(...f.terms.map(t => t.d));
            ok(deg(red) !== nomaxD, `${T}: bậc sau thu gọn (${deg(red)}) trùng bậc hạng tử lớn nhất — không thành bẫy`);
            console.log(`   (bẫy bậc: thu gọn = ${show(red)}, bậc ${deg(red)}, hệ số cao nhất ${red[red.length - 1]})`);
        }
    });

    // phát biểu Pha 2
    const f = st.formulate, blanks = f.text.filter(x => typeof x === 'number');
    ok(blanks.length === f.answer.length && blanks.every((b, i) => b === i), `Ải ${st.id} formulate: số chỗ trống ≠ số đáp án`);
    ok(f.extra.every(e => !f.answer.includes(e)) || st.id === 5, `Ải ${st.id} formulate: nhiễu trùng đáp án`);
});

/* ---------- 10 CÂU POST-QUIZ: đáp án độc lập ---------- */
// mỗi mục: [ải, chỉ số, chuỗi câu hỏi phải chứa, đáp án độc lập (số | đa thức | văn bản lựa chọn)]
const KEY = [
    [1, 0, '2x² − 3x + 1', val(parse('2x^2-3x+1'), 3)],
    [1, 1, '5 − 2x', 'val:' + val(parse('5-2x'), -1)],
    [2, 0, '5x² − 3x + 2x² + 7x', parse('5x^2-3x+2x^2+7x')],
    [2, 1, '6x⁴ + 2x² − 6x⁴ + x', 'val:' + deg(parse('6x^4+2x^2-6x^4+x'))],
    [4, 0, '(6x² + x − 3) − (2x² − 4x + 5)', sub(parse('6x^2+x-3'), parse('2x^2-4x+5'))],
    [4, 1, '−(x³ − 2x + 7)', 'txt:−x³ + 2x − 7'],
    [5, 0, '(x + 5)(x − 2)', mul(parse('x+5'), parse('x-2'))],
    [5, 1, '(x² + 7x + 10) : (x + 5)', 'txt:x + 2'],
    [3, 0, '4x − 20', 5],
    [3, 1, 'x² + x − 6', 'txt:2'],
];
const plain = (s) => String(s).replace(/−/g, '-');
KEY.forEach(([sid, qi, frag, exp]) => {
    const q = stageOf(sid).quiz[qi], T = `Quiz Ải ${sid} câu ${qi + 1}`;
    if (!q) return bad(`${T}: thiếu câu`);
    if (frag.startsWith('(') || /[xq]/.test(frag) || frag.length) ok(q.q.includes(frag), `${T}: câu hỏi không chứa "${frag}": ${q.q}`);
    if (q.type === 'number') { ok(q.a === exp, `${T}: đáp án ${q.a} ≠ độc lập ${exp}`); }
    else if (q.type === 'poly') { ok(eq(parse(q.a), exp), `${T}: đáp án ${q.a} ≠ độc lập ${show(exp)}`); ok(!M.reducedFormError(q.a), `${T}: đáp án chưa ở dạng thu gọn`); }
    else {
        ok(uniq(q.o) && q.a >= 0 && q.a < q.o.length, `${T}: lựa chọn trùng hoặc chỉ số đáp án sai`);
        const right = q.o[q.a];
        if (typeof exp === 'string' && exp.startsWith('val:')) ok(plain(right) === exp.slice(4), `${T}: đáp án "${right}" ≠ độc lập ${exp.slice(4)}`);
        else ok(plain(right) === plain(exp.slice(4)), `${T}: đáp án "${right}" ≠ "${exp.slice(4)}"`);
        // không có phương án nhiễu nào cùng giá trị với đáp án
        const dup = q.o.filter((o, j) => j !== q.a && plain(o) === plain(right)); ok(dup.length === 0, `${T}: nhiễu trùng đáp án`);
    }
    // kiểm giá trị trực tiếp cho câu 'Q(x) = x² + x − 6' : đúng 1 trong 4 số là nghiệm
    if (sid === 3 && qi === 1) { const rts = q.o.filter(o => val(parse('x^2+x-6'), +plain(o)) === 0); ok(rts.length === 1, `${T}: có ${rts.length} lựa chọn là nghiệm`); }
    if (sid === 1 && qi === 1) { /* 5 − 2x tại −1 = 7 */ }
    if (sid === 5 && qi === 1) { const d = divmod(parse('x^2+7x+10'), parse('x+5')); ok(show(d.q) === show(parse('x+2')) && d.r.length === 0, `${T}: lệch`); }
});
ok(STAGES.every(s => s.quiz.length === 2), 'Mỗi ải phải có đúng 2 câu hậu kiểm (tổng 10)');
ok(STAGES.reduce((n, s) => n + s.quiz.length, 0) === 10, 'Tổng số câu hậu kiểm phải là 10');

// Đối chiếu thêm với chính engine của game cho câu poly (cách học sinh gõ vào)
STAGES.forEach(st => st.quiz.filter(q => q.type === 'poly').forEach(q => {
    const r = M.parseAnswer(q.a.replace(/-/g, M.MINUS || '−'));
    ok(!r.error && eq(r.poly, parse(q.a)), `Quiz Ải ${st.id}: parseAnswer("${q.a}") không đọc ra đúng đa thức`);
}));

/* ---------- chính tả tiếng Việt: các lỗi gõ phổ biến ---------- */
const TYPO = [/\bkhông\s+không\b/i, /\bnhư\s+như\b/i, /\bcủa\s+của\b/i, /\bvà\s+và\b/i, /\bthì\s+thì\b/i, /\bđược\s+được\b/i, /\bchia hết cho cho\b/i, /\bđa thúc\b/i, /\bnghiệm\s+nghiệm\b/i, /\bbiểu thúc\b/i, /\bthay thế\s+thế\b/i, /\bcoefficient\b/i];
const flat = JSON.stringify(STAGES);
TYPO.forEach(re => ok(!re.test(flat), 'Nghi lỗi chính tả/lặp từ: ' + re));

console.log(`\n${checks} phép kiểm, ${errors} lỗi.`);
process.exit(errors ? 1 : 0);
