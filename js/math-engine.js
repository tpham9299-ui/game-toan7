/* =====================================================================
   math-engine.js — Động cơ toán học xác định 100% (không phụ thuộc DOM)
   Phần A, B, C trích NGUYÊN VẸN từ dai-chien-dai-so-v2.html.
   Phần D (hiển thị chuẩn, phân loại mã lỗi) là phần mới của V3.
   Đa thức = mảng hệ số, chỉ số là bậc: 3x² − 2x + 5  →  [5, -2, 3]
   Dùng chung cho trình duyệt (window.MathEngine) và Node (module.exports).
   ===================================================================== */
(function (root) {
'use strict';

/* ---------- A. ĐA THỨC BẬC BẤT KỲ (V2) ---------- */
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const toSup = (n) => String(n).split('').map(d => SUP[+d]).join('');
const fromSup = (str) => Array.from(str).map(c => SUP.indexOf(c)).join('');
let DEG_CAP = Infinity; // giới hạn bậc khi nhân (dùng cho Màn 5)

const trimPoly = (p) => {
    let res = [...p];
    while (res.length > 1 && res[res.length - 1] === 0) {
        res.pop();
    }
    return res;
};

const addPoly = (p1, p2) => {
    let len = Math.max(p1.length, p2.length);
    let res = Array(len).fill(0);
    for(let i=0; i<len; i++) {
        res[i] = (p1[i] || 0) + (p2[i] || 0);
    }
    return trimPoly(res);
};

const subPoly = (p1, p2) => {
    let len = Math.max(p1.length, p2.length);
    let res = Array(len).fill(0);
    for(let i=0; i<len; i++) {
        res[i] = (p1[i] || 0) - (p2[i] || 0);
    }
    return trimPoly(res);
};

const mulPoly = (p1, p2) => {
    p1 = trimPoly(p1); p2 = trimPoly(p2);
    if (p1.length === 1 && p1[0] === 0) return [0];
    if (p2.length === 1 && p2[0] === 0) return [0];
    let res = Array(p1.length + p2.length - 1).fill(0);
    for (let i = 0; i < p1.length; i++) {
        for (let j = 0; j < p2.length; j++) {
            res[i + j] += p1[i] * p2[j];
        }
    }
    return trimPoly(res);
};

const divPoly = (num, den) => {
    num = trimPoly(num); den = trimPoly(den);
    if (den.length === 1 && den[0] === 0) return null;
    if (num.length < den.length) return null;
    if (num.length === 1 && num[0] === 0) return [0]; 

    let q = Array(num.length - den.length + 1).fill(0);
    let r = [...num];

    while (r.length >= den.length && !(r.length === 1 && r[0] === 0)) {
        let degR = r.length - 1;
        let degD = den.length - 1;
        let leadR = r[degR];
        let leadD = den[degD];

        if (leadR % leadD !== 0) return null;
        let coef = leadR / leadD;
        let degDiff = degR - degD;
        
        q[degDiff] = coef;
        
        for (let i = 0; i <= degD; i++) {
            r[degDiff + i] -= coef * den[i];
        }
        r = trimPoly(r);
    }
    
    if (r.length > 1 || r[0] !== 0) return null;
    return trimPoly(q);
};

// chia có dư (V3, Màn 5): trả { q, r } với bậc r < bậc đa thức chia; null nếu hệ số không chia hết hoặc chia cho 0
const divRem = (num, den) => {
    num = trimPoly(num); den = trimPoly(den);
    if (den.length === 1 && den[0] === 0) return null;
    let q = Array(Math.max(1, num.length - den.length + 1)).fill(0), r = [...num];
    while (r.length >= den.length && !(r.length === 1 && r[0] === 0)) {
        const degDiff = r.length - den.length, lead = r[r.length - 1], ld = den[den.length - 1];
        if (lead % ld !== 0) return null;
        const coef = lead / ld; q[degDiff] = coef;
        for (let i = 0; i < den.length; i++) r[degDiff + i] -= coef * den[i];
        r = trimPoly(r);
    }
    return { q: trimPoly(q), r: trimPoly(r) };
};

const calculateMath = (p1, p2, op) => {
    if (!p1 || !p2) return null;
    if (op === '+') return addPoly(p1, p2);
    if (op === '-') return subPoly(p1, p2);
    if (op === '×' || op === '*') { const r = mulPoly(p1, p2); return (r.length - 1 > DEG_CAP) ? null : r; }
    if (op === '÷' || op === '/') return divPoly(p1, p2);
    return null;
};

const polyEval = (coeffs, x) => {
    let sum = 0;
    let currentX = 1;
    for (let i = 0; i < coeffs.length; i++) {
        sum += coeffs[i] * currentX;
        currentX *= x;
    }
    return sum;
};

const arraysEqual = (a, b) => {
    a = trimPoly(a); b = trimPoly(b);
    return a.length === b.length && a.every((v, i) => v === b[i]);
};

const formatPoly = (coeffs) => {
    coeffs = trimPoly(coeffs);
    if (coeffs.length === 1 && coeffs[0] === 0) return "0";
    let terms = [];
    for (let i = coeffs.length - 1; i >= 0; i--) {
        let c = coeffs[i];
        if (c === 0) continue;
        let term = "";
        let absC = Math.abs(c);
        if (i === 0) term += absC;
        else if (i === 1) term += (absC === 1 ? "x" : absC + "x");
        else {
            term += (absC === 1 ? "x" : absC + "x") + toSup(i);
        }
        
        if (c < 0) terms.push(terms.length === 0 ? "-" + term : "- " + term);
        else terms.push(terms.length === 0 ? term : "+ " + term);
    }
    return terms.join(" ");
};

const tokenize = (str) => {
    str = str.replace(/\s+/g, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '^' + fromSup(m)).replace(/²/g, '^2').replace(/³/g, '^3').replace(/×/g, '*').replace(/÷/g, '/');
    str = str.replace(/\+\+/g, '+').replace(/--/g, '+').replace(/\+-/g, '-').replace(/-\+/g, '-');
    
    let tokens = [];
    let i = 0;
    while (i < str.length) {
        let char = str[i];
        if (/[0-9]/.test(char)) {
            let num = "";
            while (i < str.length && /[0-9\.]/.test(str[i])) {
                num += str[i];
                i++;
            }
            tokens.push({ type: 'NUM', val: parseFloat(num) });
            continue;
        }
        if (char === 'x' || char === 'X') {
            tokens.push({ type: 'X' });
            i++;
            continue;
        }
        if ("+-*/()^".includes(char)) {
            tokens.push({ type: char });
            i++;
            continue;
        }
        throw new Error("Ký tự không hợp lệ: " + char);
    }
    
    let processed = [];
    for (let j = 0; j < tokens.length; j++) {
        processed.push(tokens[j]);
        if (j < tokens.length - 1) {
            let t1 = tokens[j];
            let t2 = tokens[j+1];
            if ((t1.type === 'NUM' && (t2.type === 'X' || t2.type === '(')) ||
                (t1.type === 'X' && (t2.type === '(' || t2.type === 'X' || t2.type === 'NUM')) ||
                (t1.type === ')' && (t2.type === '(' || t2.type === 'X' || t2.type === 'NUM'))) {
                processed.push({ type: '*' });
            }
        }
    }
    return processed;
};

const parseTokens = (tokens) => {
    let pos = 0;
    const peek = () => pos < tokens.length ? tokens[pos] : null;
    const consume = () => tokens[pos++];
    
    const parseExpr = () => {
        let node = parseTerm();
        while (peek() && (peek().type === '+' || peek().type === '-')) {
            let op = consume().type;
            let right = parseTerm();
            node = op === '+' ? addPoly(node, right) : subPoly(node, right);
        }
        return node;
    };
    
    const parseTerm = () => {
        let node = parseFactor();
        while (peek() && (peek().type === '*' || peek().type === '/')) {
            let op = consume().type;
            let right = parseFactor();
            if (op === '*') {
                node = mulPoly(node, right);
            } else {
                let res = divPoly(node, right);
                if (!res) throw new Error("Phép chia không hợp lệ (có dư hoặc chia cho 0)");
                node = res;
            }
        }
        return node;
    };
    
    const parseFactor = () => {
        let node = parsePrimary();
        if (peek() && peek().type === '^') {
            consume();
            let p = parsePrimary();
            if (p.length > 1 || !Number.isInteger(p[0]) || p[0] < 0) {
                throw new Error("Số mũ không hợp lệ");
            }
            if (p[0] === 0) return [1];
            let res = node;
            for(let i=1; i<p[0]; i++) {
                res = mulPoly(res, node);
            }
            return res;
        }
        return node;
    };
    
    const parsePrimary = () => {
        let t = peek();
        if (!t) throw new Error("Biểu thức chưa hoàn chỉnh");
        if (t.type === '-') { consume(); return subPoly([0], parseFactor()); }
        if (t.type === '+') { consume(); return parseFactor(); }
        if (t.type === 'NUM') { consume(); return [t.val]; }
        if (t.type === 'X') { consume(); return [0, 1]; }
        if (t.type === '(') {
            consume();
            let node = parseExpr();
            let next = consume();
            if (!next || next.type !== ')') throw new Error("Thiếu dấu đóng ngoặc ')'");
            return node;
        }
        throw new Error("Cú pháp không hợp lệ");
    };
    
    let result = parseExpr();
    if (pos < tokens.length) throw new Error("Dư thừa ký tự ở cuối");
    return trimPoly(result);
};

const parsePolyStr = (str) => {
    if (!str) return [0];
    return parseTokens(tokenize(str));
};

/* ---------- B. KIỂM TRA DẠNG THU GỌN (V2) ---------- */
// Kết quả phải ở dạng đã thu gọn: không ngoặc, không × ÷, mỗi bậc chỉ xuất hiện một lần
const reducedFormError = (str) => {
    const s = String(str).replace(/\s+/g, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '^' + fromSup(m));
    if (/[()×÷*\/]/.test(s)) return 'Giá trị đúng rồi, nhưng hãy nhập KẾT QUẢ ĐÃ THU GỌN — không dùng ngoặc hay phép × ÷.';
    const seen = new Set();
    for (const t of s.replace(/^[+-]/, '').split(/[+-]/)) {
        const m = /^(\d*)(x(?:\^(\d+))?)?$/i.exec(t);
        if (!t || !m) return 'Giá trị đúng rồi, nhưng mỗi hạng tử cần viết gọn theo dạng số·xⁿ (ví dụ 3x^2).';
        const deg = m[2] ? (m[3] ? +m[3] : 1) : 0;
        if (seen.has(deg)) return 'Giá trị đúng rồi, nhưng chưa thu gọn — hãy gộp các hạng tử đồng dạng lại.';
        seen.add(deg);
    }
    return null;
};

/* ---------- C. LOGIC BẢNG TÍNH HỖ TRỢ: nhân / chia từng bước (V2) ---------- */
const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const SHEET_MAX = 3;
const polyTerms = (p) => { const t = []; for (let d = p.length - 1; d >= 0; d--) if (p[d] !== 0) t.push({ c: p[d], d }); return t; };
const monoPoly = (c, d) => Array(d).fill(0).concat([c]);
const monoStr = (c, d) => formatPoly(monoPoly(c, d));
const termLabel = (t, first) => (first || t.c < 0 ? '' : '+ ') + monoStr(t.c, t.d);
const toAscii = (str) => String(str).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '^' + fromSup(m));
const polyFromTerms = (ts) => trimPoly(ts.reduce((acc, t) => addPoly(acc, monoPoly(t.c, t.d)), [0]));
const monoDiv = (t1, t2) => (t2.c !== 0 && t1.c % t2.c === 0 && t1.d >= t2.d) ? { c: t1.c / t2.c, d: t1.d - t2.d } : null;

// 3 phương án cho một thương đơn thức (1 đúng + 2 sai hợp lý)
const quotChoices = (q) => {
    const cand = [{ c: q.c, d: q.d + 1 }, { c: q.c + 1, d: q.d }, { c: q.c, d: Math.max(0, q.d - 1) }, { c: q.c - 1, d: q.d }, { c: -q.c, d: q.d }, { c: q.c * 2, d: q.d }];
    const seen = new Set([q.c + ':' + q.d]); const wrong = [];
    for (const x of shuffle(cand)) { const k = x.c + ':' + x.d; if (x.c !== 0 && !seen.has(k)) { seen.add(k); wrong.push(x); if (wrong.length === 2) break; } }
    return shuffle([{ ...q, ok: true }, ...wrong.map(w => ({ ...w, ok: false }))]);
};

// ---- NHÂN: chọn 1 hạng tử của đa thức 1, rồi nhân lần lượt với các hạng tử của đa thức 2 ----
const mulInit = (A, B) => ({ kind: 'mul', A, B, ta: polyTerms(A), tb: polyTerms(B), sel: null, done: {}, parts: [], summed: false });
const mulLeft = (S, i) => S.tb.some((_, j) => !S.done[i + '-' + j]);
const mulReduce = (S, a) => {
    if (a.type === 'selA') return (S.sel === null && mulLeft(S, a.i)) ? { s: { ...S, sel: a.i } } : { s: S };
    if (a.type === 'pickB') {
        if (S.sel === null) return { s: S, msg: 'Hãy nhấp vào một hạng tử của đa thức thứ nhất trước!' };
        const key = S.sel + '-' + a.j;
        if (S.done[key]) return { s: S };
        const ta = S.ta[S.sel], tb = S.tb[a.j];
        const parts = [...S.parts, { i: S.sel, j: a.j, c: ta.c * tb.c, d: ta.d + tb.d }];
        const done = { ...S.done, [key]: true };
        return { s: { ...S, parts, done, sel: mulLeft({ ...S, done }, S.sel) ? S.sel : null } };
    }
    if (a.type === 'all') {
        if (S.sel === null) return { s: S };
        const sel = S.sel; let st = S;
        S.tb.forEach((_, j) => { if (!st.done[sel + '-' + j]) st = mulReduce({ ...st, sel }, { type: 'pickB', j }).s; });
        return { s: { ...st, sel: null } };
    }
    if (a.type === 'sum') return S.parts.length === S.ta.length * S.tb.length ? { s: { ...S, summed: true } } : { s: S };
    return { s: S };
};
const mulResult = (S) => polyFromTerms(S.parts);
const groupParts = (parts) => {
    const m = {}; parts.forEach(p => { (m[p.d] = m[p.d] || []).push(p.c); });
    return Object.keys(m).map(Number).sort((a, b) => b - a).map(d => ({ d, cs: m[d], sum: m[d].reduce((x, y) => x + y, 0) }));
};

// ---- CHIA ----
const divStep = (R, D) => {
    const tr = polyTerms(R)[0], td = polyTerms(D)[0];
    if (!tr || !td) return null;
    const q = monoDiv(tr, td); if (!q) return null;
    const prod = trimPoly(mulPoly(D, monoPoly(q.c, q.d)));
    return { q, prod, next: trimPoly(subPoly(R, prod)) };
};
const divInit = (P, D) => {
    const td = polyTerms(D);
    if (td.length === 1) return { kind: 'dm', P, D, tp: polyTerms(P), td: td[0], next: 0, pend: null, choices: null, qs: [], summed: false };
    return { kind: 'ld', P, D, R: P, phase: 'pickR', hist: [], q: [], step: null, choices: null };
};
// chia cho đơn thức: chia từng hạng tử rồi cộng các thương
const dmReduce = (S, a) => {
    if (a.type === 'pickT') {
        if (S.pend !== null || a.i < S.next) return { s: S };
        if (a.i !== S.next) return { s: S, msg: 'Hãy chọn hạng tử bậc lớn nhất còn lại (từ trái sang phải)!' };
        const q = monoDiv(S.tp[a.i], S.td);
        if (!q) return { s: S, msg: 'Hạng tử này không chia hết cho đơn thức chia.' };
        return { s: { ...S, pend: a.i, choices: quotChoices(q) } };
    }
    if (a.type === 'ans') {
        if (S.pend === null) return { s: S };
        const ch = S.choices[a.j];
        if (!ch.ok) return { s: S, msg: 'Chưa đúng! Chia hệ số cho hệ số, còn số mũ thì trừ đi.' };
        return { s: { ...S, qs: [...S.qs, { c: ch.c, d: ch.d }], next: S.next + 1, pend: null, choices: null } };
    }
    if (a.type === 'sum') return S.next === S.tp.length ? { s: { ...S, summed: true } } : { s: S };
    return { s: S };
};
// chia cho đa thức (đặt tính): chọn bậc lớn nhất của dư → của đa thức chia → chọn thương → nhân ngược, trừ
const ldReduce = (S, a) => {
    if (a.type === 'pickR') {
        if (S.phase !== 'pickR') return { s: S };
        if (a.k !== 0) return { s: S, msg: 'Chưa đúng! Hãy chọn đơn thức có số mũ lớn nhất của đa thức đang chia.' };
        return { s: { ...S, phase: 'pickD' } };
    }
    if (a.type === 'pickD') {
        if (S.phase !== 'pickD') return { s: S };
        if (a.k !== 0) return { s: S, msg: 'Chưa đúng! Hãy chọn đơn thức có số mũ lớn nhất của đa thức chia.' };
        const step = divStep(S.R, S.D);
        if (!step) return { s: S, msg: 'Phép chia này không chia hết ở bước này.' };
        return { s: { ...S, phase: 'quot', step, choices: quotChoices(step.q) } };
    }
    if (a.type === 'ans') {
        if (S.phase !== 'quot') return { s: S };
        const ch = S.choices[a.j];
        if (!ch.ok) return { s: S, msg: 'Chưa đúng! Chia hệ số cho hệ số và trừ số mũ của hai đơn thức bậc lớn nhất.' };
        const R = S.step.next;
        return { s: { ...S, hist: [...S.hist, { prod: S.step.prod, next: R, q: S.step.q }], q: [...S.q, S.step.q], R, step: null, choices: null, phase: (polyTerms(R).length === 0 || R.length < S.D.length) ? 'done' : 'pickR' } };   // V3: dừng khi bậc dư < bậc chia (dư khác 0 cũng dừng)
    }
    return { s: S };
};

/* ---------- D. PHẦN MỚI CỦA V3 ---------- */

// D1. Hiển thị chuẩn: <sup>, dấu trừ "−", không in 1x / -1x / "+ -3"
const MINUS = '\u2212';
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const termHTML = (c, d) => {
    const a = Math.abs(c);
    const num = (d > 0 && a === 1) ? '' : String(a).replace('.', ',');
    const v = d === 0 ? '' : '<i class="vx">x</i>' + (d > 1 ? '<sup>' + d + '</sup>' : '');
    return (c < 0 ? MINUS : '') + num + v;
};
// danh sách hạng tử (giữ nguyên thứ tự, chưa thu gọn) → HTML
const termsHTML = (ts) => ts.length === 0 ? '0' : ts.map((t, i) =>
    i === 0 ? termHTML(t.c, t.d) : (t.c < 0 ? ' ' + MINUS + ' ' : ' + ') + termHTML(Math.abs(t.c), t.d)).join('');
const polyHTML = (p) => termsHTML(polyTerms(trimPoly(p)));
// văn bản thường có x², x^3, dấu "-" giữa hai số hạng → HTML an toàn
// dấu gạch ngắn dùng làm dấu trừ ("x = -7", "5x - 1") khi hiển thị đổi thành dấu trừ chuẩn − (chỉ phần hiển thị, không đụng phép tính)
const trueMinus = (s) => String(s == null ? '' : s).replace(/(\s)-(?=\s)/g, '$1−').replace(/(^|[\s(=:·×+])-(?=[\dx(])/g, '$1−').replace(/([\dx²³)])-(?=[\dx(])/g, '$1−');
const mathText = (s) => esc(trueMinus(s)).replace(/\^(\d+)/g, '<sup>$1</sup>')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, m => '<sup>' + fromSup(m) + '</sup>');
// chữ học sinh gõ → dạng động cơ V2 hiểu được (V2 chưa nhận dấu − U+2212, · và :)
const normalizeInput = (s) => String(s == null ? '' : s).replace(/[\u2212\u2013\u2014]/g, '-').replace(/[·∙]/g, '×').replace(/:/g, '÷').replace(/\s+/g, '');
// phân tích an toàn: trả { poly } hoặc { error } — chặn số mũ khổng lồ làm treo máy
const parseAnswer = (raw) => {
    const s = normalizeInput(raw);
    if (!s) return { error: 'Em chưa nhập gì.' };
    if (s.length > 60 || /\)\^/.test(s) || /\^\d{3,}/.test(s) || /[⁰¹²³⁴⁵⁶⁷⁸⁹]{3,}/.test(s)) return { error: 'Biểu thức quá dài hoặc số mũ quá lớn.' };
    try { return { poly: parsePolyStr(s), text: s }; } catch (e) { return { error: e.message || 'Biểu thức chưa đúng cú pháp.' }; }
};

// D2. Bài toán: { op:'sum', terms:[{c,d}] } | { op:'+'|'-'|'×'|'÷', A, B }
const solve = (pb) => pb.op === 'sum' ? polyFromTerms(pb.terms) : calculateMath(pb.A, pb.B, pb.op);
const problemHTML = (pb) => {
    if (pb.op === 'sum') return termsHTML(pb.terms);
    // một hạng tử không âm thì không cần ngoặc
    const par = (p) => (polyTerms(p).length > 1 || (polyTerms(p)[0] || { c: 0 }).c < 0) ? '(' + polyHTML(p) + ')' : polyHTML(p);
    const sign = { '+': ' + ', '-': ' ' + MINUS + ' ', '×': ' · ', '÷': ' : ' }[pb.op];
    return par(pb.A) + sign + par(pb.B);
};
const evalProblem = (pb, x) => {
    if (pb.op === 'sum') return pb.terms.reduce((s, t) => s + t.c * Math.pow(x, t.d), 0);
    const a = polyEval(pb.A, x), b = polyEval(pb.B, x);
    if (pb.op === '÷') return b === 0 ? null : a / b;          // x làm mẫu bằng 0: không xác định
    return pb.op === '+' ? a + b : pb.op === '-' ? a - b : a * b;
};
// "Gương thử số": tìm x nhỏ gọn làm hai vế khác nhau — phản hồi của MÔI TRƯỜNG, không nói ra quy tắc
const findWitness = (pb, poly) => {
    for (const x of [2, 1, 3, -1, 0, -2, 4, 5]) {
        const l = evalProblem(pb, x); if (l === null) continue;
        const r = polyEval(poly, x); if (l !== r) return { x, left: l, right: r };
    }
    return null;
};

// D3. PHÂN LOẠI MÃ LỖI HỌC SINH (xác định 100%: dựng lại đúng phép sai rồi so khớp)
const ERR = {
    COMBINE_UNLIKE: 'ERR_COMBINE_UNLIKE',           // gộp hạng tử không đồng dạng: 3x² + 2x = 5x³
    ADD_EXPONENT: 'ERR_ADD_EXPONENT',               // cộng cả số mũ khi cộng hạng tử: 2x² + 3x² = 5x⁴
    UNSIMPLIFIED_DEGREE: 'ERR_UNSIMPLIFIED_DEGREE', // chưa thu gọn / xét bậc khi chưa thu gọn
    SIGN_FLIP: 'ERR_SIGN_FLIP',                     // quên đổi dấu
    MISSING_CROSS_TERM: 'ERR_MISSING_CROSS_TERM',   // nhân/chia sót hạng tử
    WRONG_ROOT: 'ERR_WRONG_ROOT'                    // nhận nhầm nghiệm
};
const ERR_LABEL = {
    ERR_COMBINE_UNLIKE: 'Gộp hạng tử không đồng dạng', ERR_ADD_EXPONENT: 'Cộng cả số mũ',
    ERR_UNSIMPLIFIED_DEGREE: 'Chưa thu gọn / sai bậc', ERR_SIGN_FLIP: 'Sai dấu (quên đổi dấu)',
    ERR_MISSING_CROSS_TERM: 'Nhân/chia sót hạng tử', ERR_WRONG_ROOT: 'Sai nghiệm'
};
const groupTerms = (ts) => { const m = {}; ts.forEach(t => { (m[t.d] = m[t.d] || []).push(t.c); }); return m; };
const eachSubset = (n, fn) => { for (let k = 1; k < (1 << Math.min(n, 12)); k++) if (fn(k)) return true; return false; };

const isAddExponent = (ts, stu) => {
    const g = groupTerms(ts), ds = Object.keys(g).map(Number).filter(d => d > 0 && g[d].length > 1);
    return eachSubset(ds.length, (k) => {
        const out = [];
        Object.keys(g).map(Number).forEach(d => {
            const i = ds.indexOf(d), sum = g[d].reduce((a, b) => a + b, 0);
            out.push({ c: sum, d: (i >= 0 && (k >> i & 1)) ? d * g[d].length : d });
        });
        return arraysEqual(polyFromTerms(out), stu);
    });
};
const isCombineUnlike = (right, stu) => {
    const ts = polyTerms(right), n = ts.length;
    if (n < 2) return false;
    return eachSubset(n, (k) => {                             // gộp một nhóm ≥ 2 hạng tử khác bậc thành một
        const grp = ts.filter((_, i) => k >> i & 1), rest = ts.filter((_, i) => !(k >> i & 1));
        if (grp.length < 2) return false;
        const c = grp.reduce((a, t) => a + t.c, 0), dsum = grp.reduce((a, t) => a + t.d, 0);
        for (let d = 0; d <= dsum; d++) if (arraysEqual(polyFromTerms([...rest, { c, d }]), stu)) return true;
        return false;
    });
};
const isSignFlipList = (ts, stu) => eachSubset(ts.length, (k) =>
    arraysEqual(polyFromTerms(ts.map((t, i) => (k >> i & 1) ? { c: -t.c, d: t.d } : t)), stu));

/* classifyError(pb, stu, raw): pb = bài toán, stu = đa thức HS đưa ra (mảng hệ số),
   raw = chuỗi HS gõ HOẶC danh sách hạng tử HS đặt lên bàn (để biết đã thu gọn chưa).
   Trả về một trong 6 mã, hoặc null nếu đúng hay không thuộc loại lỗi nào. */
const classifyError = (pb, stu, raw) => {
    const right = solve(pb);
    if (arraysEqual(stu, right)) {
        if (Array.isArray(raw)) return new Set(raw.map(t => t.d)).size < raw.length ? ERR.UNSIMPLIFIED_DEGREE : null;
        return raw != null && reducedFormError(normalizeInput(raw)) ? ERR.UNSIMPLIFIED_DEGREE : null;
    }
    if (pb.op === 'sum' || pb.op === '+' || pb.op === '-') {
        const a = pb.op === 'sum' ? pb.terms : polyTerms(pb.A);
        const b0 = pb.op === 'sum' ? [] : polyTerms(pb.B);
        const b = pb.op === '-' ? b0.map(t => ({ c: -t.c, d: t.d })) : b0;
        if (pb.op === '-' && isSignFlipList2(a, b, stu)) return ERR.SIGN_FLIP;
        if (isAddExponent([...a, ...b], stu)) return ERR.ADD_EXPONENT;
        if (isCombineUnlike(right, stu)) return ERR.COMBINE_UNLIKE;
        if (isSignFlipList([...a, ...b], stu)) return ERR.SIGN_FLIP;
        return null;
    }
    if (pb.op === '×') {
        const parts = [];
        polyTerms(pb.A).forEach(x => polyTerms(pb.B).forEach(y => parts.push({ c: x.c * y.c, d: x.d + y.d })));
        const n = parts.length, all = (1 << n) - 1;
        if (n <= 12 && eachSubset(n, (k) => k !== all && arraysEqual(polyFromTerms(parts.filter((_, i) => k >> i & 1)), stu))) return ERR.MISSING_CROSS_TERM;
        // đơn thức × đa thức: chỉ nhân hạng tử đầu, chép nguyên hạng tử sau — 2x(x + 3) = 2x² + 3
        const ta = polyTerms(pb.A), tb = polyTerms(pb.B);
        if (ta.length === 1 && eachSubset(tb.length, (k) => arraysEqual(polyFromTerms(tb.map((t, i) => (k >> i & 1) ? t : { c: t.c * ta[0].c, d: t.d + ta[0].d })), stu))) return ERR.MISSING_CROSS_TERM;
        if (n <= 12 && isSignFlipList(parts, stu)) return ERR.SIGN_FLIP;
        if (isAddExponent(parts, stu)) return ERR.ADD_EXPONENT;
        if (isCombineUnlike(right, stu)) return ERR.COMBINE_UNLIKE;
        return null;
    }
    if (pb.op === '÷') {
        const q = polyTerms(right), s = polyTerms(stu);
        // sót hạng tử: thiếu hẳn, hoặc chỉ chia hạng tử đầu rồi giữ nguyên các hạng tử còn lại
        const hit = (t) => q.some(u => u.c === t.c && u.d === t.d);
        if (s.length && s.length < q.length && s.every(hit)) return ERR.MISSING_CROSS_TERM;
        const tp = polyTerms(pb.A), td = polyTerms(pb.B);
        if (td.length === 1 && eachSubset(tp.length, (k) => arraysEqual(polyFromTerms(tp.map((t, i) => (k >> i & 1) ? t : (monoDiv(t, td[0]) || t))), stu))) return ERR.MISSING_CROSS_TERM;
        if (isSignFlipList(q, stu)) return ERR.SIGN_FLIP;
        if (isCombineUnlike(right, stu)) return ERR.COMBINE_UNLIKE;
        return null;
    }
    return null;
};
// trừ: một số hạng tử của số trừ bị giữ nguyên dấu
const isSignFlipList2 = (a, b, stu) => eachSubset(b.length, (k) =>
    arraysEqual(polyFromTerms([...a, ...b.map((t, i) => (k >> i & 1) ? { c: -t.c, d: t.d } : t)]), stu));
// bậc: HS trả lời bậc của hạng tử lớn nhất khi chưa thu gọn
const classifyDegreeError = (terms, answer) => {
    const p = polyFromTerms(terms), deg = p.length - 1;
    if (answer === deg) return null;
    return ERR.UNSIMPLIFIED_DEGREE;
};
const classifyRootError = (poly, x) => polyEval(poly, x) === 0 ? null : ERR.WRONG_ROOT;

const API = {
    SUP, toSup, fromSup, trimPoly, addPoly, subPoly, mulPoly, divPoly, divRem, calculateMath, polyEval, arraysEqual, formatPoly,
    tokenize, parseTokens, parsePolyStr, reducedFormError, shuffle,
    SHEET_MAX, polyTerms, monoPoly, monoStr, termLabel, toAscii, polyFromTerms, monoDiv, quotChoices,
    mulInit, mulLeft, mulReduce, mulResult, groupParts, divStep, divInit, dmReduce, ldReduce,
    MINUS, esc, termHTML, termsHTML, polyHTML, mathText, normalizeInput, parseAnswer,
    solve, problemHTML, evalProblem, findWitness,
    ERR, ERR_LABEL, classifyError, classifyDegreeError, classifyRootError
};
root.MathEngine = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);

