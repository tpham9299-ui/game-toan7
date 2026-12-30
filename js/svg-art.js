/* =====================================================================
   svg-art.js — Bộ tranh SVG đa lớp Chibi-Vector (window.SvgArt)
   - Mỗi bộ phận nhân vật là MỘT tài liệu SVG riêng: <defs> có linearGradient / radialGradient (khối 3D mềm),
     mảng bóng cel-shading + dải sáng ven (rim light) cắt bằng clipPath, viền màu đậm hơn màu nền ~35%
     (không dùng #000), stroke-linecap / linejoin "round".
   - SVG được dựng thành ảnh (data-URI, chạy được qua file://, không cần mạng) rồi lưu vào canvas phụ ở
     độ phân giải ≥ 2× (sắc nét trên Full HD/Retina). Engine 2.5D ghép các bộ phận bằng phép biến đổi khớp
     xương mỗi khung hình (nhún thở, vung trượng, phụ kiện lò xo có độ trễ, bật lùi khi trúng đòn).
   - Ghi đè Art25.drawHero / drawLumi / BOSS[1..5] / portrait mà KHÔNG đổi chữ ký hàm: battle-25d.js,
     rewards.js, duel-2p.js gọi y như cũ. Sprite chưa giải mã xong thì tự dùng bản vẽ Canvas cũ (dự phòng).
   - Văn bản (chữ x, x = …) KHÔNG nằm trong SVG (ảnh SVG không dùng được font của trang) mà vẽ bằng Canvas.
   ===================================================================== */
(function () {
'use strict';
const AR = window.Art25;
if (!AR) return;
const TAU = Math.PI * 2;
const { clamp, lerp, glow, star4 } = AR;
const OLD = { drawHero: AR.drawHero, drawLumi: AR.drawLumi, BOSS: Object.assign({}, AR.BOSS), portrait: AR.portrait };

/* ---------------------------------------------------------------------
   MÀU: sáng / tối / viền (đậm hơn 35% theo độ sáng HSL, cùng tông)
   --------------------------------------------------------------------- */
const hex2 = (h) => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const rgb2hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; };
const hsl2hex = (h, s, l) => { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; if (!s) return toHex(l * 255, l * 255, l * 255); const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return toHex(f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255); };
const mix = AR.mix;
const lit = (c, k) => mix(c, '#ffffff', k);
// tối hơn theo HSL, hơi đẩy bão hoà và ngả lạnh nhẹ để bóng "trong" như tranh anime
const dk = (c, k) => { const [h, s, l] = rgb2hsl(hex2(c)); const hh = h + ((h > .1 && h < .6) ? .012 : -.012) * k; return hsl2hex((hh + 1) % 1, Math.min(1, s * (1 + k * .35) + k * .04), Math.max(.05, l * (1 - k))); };
const ink = (c) => dk(c, .42);
const fx = (v) => Math.round(v * 100) / 100;

/* ---------------------------------------------------------------------
   ĐƯỜNG SVG (chỉ lệnh tuyệt đối M L Q C Z, mọi số đi theo cặp x y):
   nhờ vậy có thể dịch / xoay / co giãn đường, và bao hình của điểm điều khiển luôn chứa trọn đường cong.
   --------------------------------------------------------------------- */
const TOK = /[MLQCZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
const xf = (d, m) => {
    const t = d.match(TOK) || []; let out = '', px = null;
    for (const k of t) {
        if (/[a-z]/i.test(k)) { out += k.toUpperCase() + ' '; continue; }
        if (px === null) { px = +k; continue; }
        const x = px, y = +k; px = null;
        out += fx(m[0] * x + m[2] * y + m[4]) + ' ' + fx(m[1] * x + m[3] * y + m[5]) + ' ';
    }
    return out.trim();
};
// dịch (x,y) · xoay r · co giãn sx, sy (thứ tự: co giãn → xoay → dịch)
const TR = (d, x, y, r, sx, sy) => { r = r || 0; sx = sx == null ? 1 : sx; sy = sy == null ? sx : sy; const c = Math.cos(r), s = Math.sin(r); return xf(d, [c * sx, s * sx, -s * sy, c * sy, x || 0, y || 0]); };
const MIRROR = (d) => TR(d, 0, 0, 0, -1, 1);
const P2 = (x, y) => fx(x) + ' ' + fx(y);
// elip bằng 4 đường cong bậc 3 (để bao hình chính xác)
const E = (cx, cy, rx, ry, rot) => {
    ry = ry == null ? rx : ry; rot = rot || 0;
    const k = .5523, c = Math.cos(rot), s = Math.sin(rot), p = (x, y) => P2(cx + x * c - y * s, cy + x * s + y * c);
    return `M ${p(rx, 0)} C ${p(rx, ry * k)} ${p(rx * k, ry)} ${p(0, ry)} C ${p(-rx * k, ry)} ${p(-rx, ry * k)} ${p(-rx, 0)} C ${p(-rx, -ry * k)} ${p(-rx * k, -ry)} ${p(0, -ry)} C ${p(rx * k, -ry)} ${p(rx, -ry * k)} ${p(rx, 0)} Z`;
};
// nửa elip (top = nửa trên) khép bằng đường thẳng
const EH = (cx, cy, rx, ry, top) => {
    const k = .5523, s = top ? -1 : 1;
    return `M ${P2(cx - rx, cy)} C ${P2(cx - rx, cy + s * ry * k)} ${P2(cx - rx * k, cy + s * ry)} ${P2(cx, cy + s * ry)} C ${P2(cx + rx * k, cy + s * ry)} ${P2(cx + rx, cy + s * ry * k)} ${P2(cx + rx, cy)} Z`;
};
const R = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); return `M ${P2(x + r, y)} L ${P2(x + w - r, y)} Q ${P2(x + w, y)} ${P2(x + w, y + r)} L ${P2(x + w, y + h - r)} Q ${P2(x + w, y + h)} ${P2(x + w - r, y + h)} L ${P2(x + r, y + h)} Q ${P2(x, y + h)} ${P2(x, y + h - r)} L ${P2(x, y + r)} Q ${P2(x, y)} ${P2(x + r, y)} Z`; };
const PG = (a) => { let s = 'M ' + P2(a[0], a[1]); for (let i = 2; i < a.length; i += 2) s += ' L ' + P2(a[i], a[i + 1]); return s + ' Z'; };
// đường khép kín mượt qua trung điểm các điểm điều khiển
const SM = (a) => {
    const n = a.length / 2, mx = (i) => (a[(i % n) * 2] + a[((i + 1) % n) * 2]) / 2, my = (i) => (a[(i % n) * 2 + 1] + a[((i + 1) % n) * 2 + 1]) / 2;
    let s = 'M ' + P2(mx(n - 1), my(n - 1));
    for (let i = 0; i < n; i++) s += ' Q ' + P2(a[i * 2], a[i * 2 + 1]) + ' ' + P2(mx(i), my(i));
    return s + ' Z';
};
// đường mở mượt (cho nét vẽ)
const OP = (a) => {
    if (a.length < 6) return 'M ' + P2(a[0], a[1]) + ' L ' + P2(a[2], a[3]);
    let s = 'M ' + P2(a[0], a[1]);
    for (let i = 2; i < a.length - 2; i += 2) s += ' Q ' + P2(a[i], a[i + 1]) + ' ' + P2((a[i] + a[i + 2]) / 2, (a[i + 1] + a[i + 3]) / 2);
    return s + ' L ' + P2(a[a.length - 2], a[a.length - 1]);
};
const STAR = (cx, cy, r1, r2, n, rot) => { n = n || 5; rot = rot == null ? -Math.PI / 2 : rot; const a = []; for (let i = 0; i < n * 2; i++) { const t = rot + i * Math.PI / n, r = i % 2 ? r2 : r1; a.push(cx + Math.cos(t) * r, cy + Math.sin(t) * r); } return PG(a); };
const HEXP = (cx, cy, rx, ry, rot) => { const a = []; for (let i = 0; i < 6; i++) { const t = (rot == null ? Math.PI / 6 : rot) + i * TAU / 6; a.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * (ry == null ? rx : ry)); } return PG(a); };
const SPARK = (cx, cy, r) => `M ${P2(cx, cy - r)} Q ${P2(cx + r * .16, cy - r * .16)} ${P2(cx + r, cy)} Q ${P2(cx + r * .16, cy + r * .16)} ${P2(cx, cy + r)} Q ${P2(cx - r * .16, cy + r * .16)} ${P2(cx - r, cy)} Q ${P2(cx - r * .16, cy - r * .16)} ${P2(cx, cy - r)} Z`;
const PLUS = (cx, cy, s, w) => PG([cx - w, cy - s, cx + w, cy - s, cx + w, cy - w, cx + s, cy - w, cx + s, cy + w, cx + w, cy + w, cx + w, cy + s, cx - w, cy + s, cx - w, cy + w, cx - s, cy + w, cx - s, cy - w, cx - w, cy - w]);
const join = (...a) => a.join(' ');

/* ---------------------------------------------------------------------
   TÀI LIỆU SVG + tô cel-shading
   --------------------------------------------------------------------- */
class Doc {
    constructor(lx) { this.lx = lx || 1; this.defs = ''; this.out = ''; this.n = 0; this.b = [1e9, 1e9, -1e9, -1e9]; this.pad = 5; }
    uid(p) { return p + (++this.n); }
    track(d, w) {
        w = w || 0; const t = d.match(TOK) || []; let px = null; const b = this.b;
        for (const k of t) { if (/[a-z]/i.test(k)) continue; if (px === null) { px = +k; continue; } const x = px, y = +k; px = null; if (x - w < b[0]) b[0] = x - w; if (y - w < b[1]) b[1] = y - w; if (x + w > b[2]) b[2] = x + w; if (y + w > b[3]) b[3] = y + w; }
        return this;
    }
    stops(st) { return st.map((s, i) => { const o = Array.isArray(s) ? s : [i / Math.max(1, st.length - 1), s]; return `<stop offset="${fx(o[0])}" stop-color="${o[1]}"${o[2] != null ? ` stop-opacity="${o[2]}"` : ''}/>`; }).join(''); }
    lg(st, x1, y1, x2, y2, user) { const id = this.uid('l'); this.defs += `<linearGradient id="${id}" x1="${x1 == null ? 0 : x1}" y1="${y1 == null ? 0 : y1}" x2="${x2 == null ? 0 : x2}" y2="${y2 == null ? 1 : y2}"${user ? ' gradientUnits="userSpaceOnUse"' : ''}>${this.stops(st)}</linearGradient>`; return `url(#${id})`; }
    rg(st, cx, cy, r, fx2, fy2, user) { const id = this.uid('r'); cx = cx == null ? .5 : cx; cy = cy == null ? .5 : cy; this.defs += `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r == null ? .5 : r}" fx="${fx2 == null ? cx : fx2}" fy="${fy2 == null ? cy : fy2}"${user ? ' gradientUnits="userSpaceOnUse"' : ''}>${this.stops(st)}</radialGradient>`; return `url(#${id})`; }
    blur(sd) { const id = this.uid('b'); this.defs += `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`; this.pad = Math.max(this.pad, sd * 3); return `url(#${id})`; }
    // các hàm append
    f(d, fill, extra) { this.track(d); this.out += `<path d="${d}" fill="${fill}"${extra ? ' ' + extra : ''}/>`; return this; }
    s(d, col, w, extra) { this.track(d, (w || 2) / 2 + .5); this.out += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round"${extra ? ' ' + extra : ''}/>`; return this; }
    raw(s) { this.out += s; return this; }
    g(attr, fn) { this.out += `<g ${attr}>`; fn(this); this.out += '</g>'; return this; }
    clip(d, fn) { const id = this.uid('c'); this.defs += `<clipPath id="${id}"><path d="${d}"/></clipPath>`; this.out += `<g clip-path="url(#${id})">`; fn(this); this.out += '</g>'; return this; }
    // quầng sáng mềm bằng radialGradient
    glow(cx, cy, rx, ry, col, op) { return this.f(E(cx, cy, rx, ry), this.rg([[0, col, op == null ? .8 : op], [.45, col, (op == null ? .8 : op) * .35], [1, col, 0]])); }
    /* Tô một khối: nền gradient (thẳng hoặc toả tròn) → mảng tối cel (lệch ngược hướng sáng) →
       dải sáng ven phía nguồn sáng → viền sáng ngược (rim) mép tối → chi tiết bên trong (nếp gấp, hoa văn) → viền màu. */
    c(d, base, o) {
        o = o || {};
        const lx = this.lx, L = o.light || lit(base, .5), D = o.dark || dk(base, .2), K = o.ink || ink(base), lw = o.lw == null ? 2.4 : o.lw;
        const fill = o.fill || (o.rad
            ? this.rg([[0, lit(base, o.hi == null ? .3 : o.hi)], [.55, base], [1, dk(base, .1)]], lx > 0 ? .36 : .64, .3, .78)
            : this.lg([[0, lit(base, o.hi == null ? .2 : o.hi)], [.55, base], [1, dk(base, .08)]], 0, 0, o.gx == null ? 0 : o.gx * lx, 1));
        this.track(d, lw / 2 + .5);
        const cid = this.uid('c'); this.defs += `<clipPath id="${cid}"><path d="${d}"/></clipPath>`;
        let s = `<path d="${d}" fill="${fill}"/>`;
        const sd = o.d == null ? 6 : o.d, sl = o.l == null ? 3 : o.l;
        let inner = '';
        if (sd) inner += `<path d="${d} ${TR(d, -sd * .55 * lx, -sd)}" fill="${D}" fill-rule="evenodd"${o.dOp ? ` opacity="${o.dOp}"` : ''}/>`;
        if (sl) inner += `<path d="${d} ${TR(d, sl * .7 * lx, sl)}" fill="${L}" fill-rule="evenodd" opacity="${o.lOp == null ? .85 : o.lOp}"/>`;
        if (o.rim) inner += `<path d="${d} ${TR(d, -o.rim * lx, o.rim * .25)}" fill="${o.rimCol || '#FFFFFF'}" fill-rule="evenodd" opacity="${o.rimOp == null ? .55 : o.rimOp}"/>`;
        if (o.inner) { const keep = this.out; this.out = ''; o.inner(this); inner += this.out; this.out = keep; }
        s += `<g clip-path="url(#${cid})">${inner}</g>`;
        if (lw) s += `<path d="${d}" fill="none" stroke="${K}" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round"/>`;
        this.out += s; return this;
    }
}

/* ---------------------------------------------------------------------
   DỰNG ẢNH: SVG → Image (data URI) → canvas phụ; đếm số ảnh đang giải mã
   --------------------------------------------------------------------- */
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const QC = () => clamp(DPR() * 2.1, 2.1, 3.4);        // nhân vật (camera cận cảnh phóng tới ~1,9×)
const QS = () => clamp(DPR() * 1.45, 1.4, 2.6);       // bối cảnh
const cache = new Map();
let pending = 0; const waiters = [];
const settle = () => { if (pending > 0) return; const w = waiters.splice(0); w.forEach(f => { try { f(); } catch (e) { console.error('[SvgArt]', e); } }); };
const errors = [];
let FRAME = 0; (function tickF() { FRAME = performance.now(); requestAnimationFrame(tickF); })();
// Giải phóng ảnh của ải khác (Boss + bối cảnh) không vẽ trong 20 s gần nhất — giữ RAM thấp trên máy phòng học
function evict(stageId) {
    const now = performance.now(), keepBoss = 'boss' + stageId + ':';
    cache.forEach((s, k) => {
        const scene = k.startsWith('scene:'), boss = /^boss\d:/.test(k);
        if (!(scene || boss) || (boss && k.startsWith(keepBoss)) || !s.ready || now - (s.u || s.t || 0) < 20000) return;
        s.cv = null; s.ready = false; cache.delete(k);
    });
    bossSets.forEach((set, k) => { if (+k.split('|')[0] !== stageId) bossSets.delete(k); });
}
function sprite(key, build, q) {
    let s = cache.get(key); if (s) return s;
    s = { key, ready: false, failed: false, x0: 0, y0: 0, w: 1, h: 1, cv: null, t: performance.now() };
    cache.set(key, s);
    let doc;
    try { doc = build(); } catch (e) { s.failed = true; errors.push(key + ': ' + e.message); console.error('[SvgArt] build', key, e); return s; }
    const b = doc.b, pad = doc.pad;
    if (!(b[2] > b[0] && b[3] > b[1])) { s.failed = true; return s; }
    const x0 = Math.floor(b[0] - pad), y0 = Math.floor(b[1] - pad), w = Math.ceil(b[2] + pad) - x0, h = Math.ceil(b[3] + pad) - y0;
    let qq = q || QC(); qq = Math.min(qq, 4096 / w, 4096 / h);
    const W = Math.max(1, Math.round(w * qq)), H = Math.max(1, Math.round(h * qq));
    Object.assign(s, { x0, y0, w, h, q: qq });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${x0} ${y0} ${w} ${h}"><defs>${doc.defs}</defs>${doc.out}</svg>`;
    s.bytes = svg.length;
    pending++;
    const img = new Image();
    const done = () => { pending = Math.max(0, pending - 1); settle(); };
    img.onload = () => {
        try { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').drawImage(img, 0, 0, W, H); s.cv = cv; s.ready = true; }
        catch (e) { s.failed = true; errors.push(key + ': ' + e.message); }
        done();
    };
    img.onerror = () => { s.failed = true; errors.push(key + ': decode'); console.error('[SvgArt] decode', key); done(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    if (SvgArt.keepSvg) s.svg = svg;
    return s;
}
// vẽ sprite tại toạ độ gốc của nó trong khung hiện tại
const D = (g, s, a) => {
    if (!s || !s.ready) return false;
    s.u = FRAME;
    if (a != null && a < 1) { if (a <= 0) return true; const k = g.globalAlpha; g.globalAlpha = k * a; g.drawImage(s.cv, s.x0, s.y0, s.w, s.h); g.globalAlpha = k; }
    else g.drawImage(s.cv, s.x0, s.y0, s.w, s.h);
    return true;
};
// vẽ sprite quanh khớp (x,y) với góc xoay r và co giãn
const DP = (g, s, x, y, r, sx, sy, a) => { if (!s || !s.ready) return false; g.save(); g.translate(x, y); if (r) g.rotate(r); if (sx != null && (sx !== 1 || (sy != null && sy !== 1))) g.scale(sx, sy == null ? sx : sy); D(g, s, a); g.restore(); return true; };
// gom một bộ sprite: sẵn sàng khi tất cả đã giải mã
const setOf = (obj) => { Object.defineProperty(obj, 'ready', { value: () => { for (const k in obj) { const v = obj[k]; if (v && v.key && !v.ready && !v.failed) return false; } return true; }, enumerable: false }); return obj; };

/* =====================================================================
   HỌC TRÒ HỌC VIỆN PHÉP THUẬT (đứng trái, nhìn 3/4 sang phải)
   Hệ toạ độ: chân y = 0, cao ~268 (gồm mũ); đầu ~45% chiều cao thân người.
   Khớp: áo choàng sau (-4,-96) · đuôi khăn (-8,-103) · tay sau (-18,-92) · chân (-10|11,-34) ·
         đầu (4,-150) · mũ (2,-38 trong hệ đầu) · chóp mũ (-4,-53 trong hệ mũ) · tay trước (17,-92) · trượng (0,34 trong hệ tay)
   ===================================================================== */
const SKIN = '#FFE2CB', HAIR = '#D18B45', HAIR_HI = '#FFE3A8', WHITE = '#F8FAFF', GOLD = '#F6C445', GOLD_D = '#B9801A', OAK = '#C98E55', BOOT = '#B77442', CARAMEL = '#CF8A4C', PANTS = '#3E4E96', MINT = '#7FE3C8', CYAN = '#4FE4FF', BLUSH = '#FF8FA6';
const IRIS = ['#0B5D72', '#18A7A9', '#9DF6E4'];

const heroKey = (O, lx) => [O.hat, O.scarf, O.robe, lx].join('|');
const heroSets = new Map();
function heroSprites(O, lx) {
    const k = heroKey(O, lx); if (heroSets.has(k)) return heroSets.get(k);
    const hat = O.hat || AR.DEFAULT_OUTFIT.hat, scarf = O.scarf || AR.DEFAULT_OUTFIT.scarf, robe = dk(O.robe || AR.DEFAULT_OUTFIT.robe, .3), lining = lit(O.robe || AR.DEFAULT_OUTFIT.robe, .78);
    const N = (n, fn) => sprite('hero:' + n + ':' + k, () => { const d = new Doc(lx); fn(d); return d; });
    const S = {};
    // --- áo choàng sau: lớp lót sáng + lớp ngoài, mép dưới gợn sóng, nếp vải và viền vàng ---
    S.capeIn = N('capeIn', (d) => d.c('M -16 0 Q -34 30 -48 64 Q -38 72 -28 66 Q -20 74 -10 66 Q 0 72 10 62 Q 8 32 16 0 Z', lining, { d: 5, l: 2, inner: (q) => { q.s('M -6 6 Q -16 34 -26 62', dk(lining, .18), 1.6); q.s('M 4 8 Q 0 36 -6 64', dk(lining, .14), 1.4); } }));
    S.capeOut = N('capeOut', (d) => {
        const p = 'M -17 0 Q -30 28 -37 56 Q -28 64 -19 58 Q -11 66 -2 58 Q 6 64 12 56 Q 9 30 17 0 Z';
        d.c(p, robe, { d: 6, l: 3, rim: 1.6, inner: (q) => { q.s('M -8 4 Q -16 30 -24 56', dk(robe, .25), 2); q.s('M 6 4 Q 4 30 2 56', dk(robe, .22), 1.6); q.s('M -37 55 Q -28 63 -19 57 Q -11 65 -2 57 Q 6 63 12 55', GOLD, 3); } });
    });
    // --- đuôi khăn: 2 khúc (gốc + đuôi) để lắc có độ trễ ---
    const tailRoot = (w, len) => `M 0 ${-w * .5} Q ${-len * .5} ${-w * .9} ${-len} ${-w * .35} L ${-len} ${w * .75} Q ${-len * .5} ${w * 1.05} 0 ${w * .5} Z`;
    const tailEnd = (w, len) => `M 2 ${-w * .4} Q ${-len * .5} ${-w * .55} ${-len} ${-w * .1} L ${-len + 4} ${w * .5} L ${-len + 1} ${w * .95} Q ${-len * .5} ${w * 1.0} 2 ${w * .7} Z`;
    S.tailA1 = N('tA1', (d) => d.c(tailRoot(9.5, 26), scarf, { d: 2.6, l: 1.4, lw: 2 }));
    S.tailA2 = N('tA2', (d) => d.c(tailEnd(9.5, 26), scarf, { d: 2.4, l: 1.3, lw: 2, inner: (q) => { q.s('M -18 -6 L -16 10', GOLD, 2.6); q.s('M -22 -5 L -20 10', GOLD_D, 1.2); } }));
    S.tailB1 = N('tB1', (d) => d.c(tailRoot(8, 22), dk(scarf, .05), { d: 2.4, l: 1.2, lw: 2 }));
    S.tailB2 = N('tB2', (d) => d.c(tailEnd(8, 22), dk(scarf, .05), { d: 2.2, l: 1.2, lw: 2, inner: (q) => q.s('M -15 -5 L -13 9', GOLD, 2.4) }));
    // --- tay (tay áo loe + cổ tay áo trắng viền vàng) ---
    const sleeve = (d, big) => {
        const k = big ? 1.06 : 1;
        d.c(TR('M -7 -3 Q -10 12 -9.5 25 L 9.5 25 Q 10 12 7 -3 Q 0 -7 -7 -3 Z', 0, 0, 0, k), robe, { d: 3, l: 1.6, rim: 1.2, inner: (q) => q.s(TR('M -2 2 Q -4 12 -3 22', 0, 0, 0, k), dk(robe, .22), 1.4) });
        d.c(TR(R(-9.5, 20.5, 19, 7.5, 3.4), 0, 0, 0, k), WHITE, { d: 1.6, l: 0, lw: 1.8, inner: (q) => q.s(TR('M -9 24 L 9 24', 0, 0, 0, k), GOLD, 1.6) });
    };
    S.armB = N('armB', (d) => { sleeve(d, false); d.c(E(0, 33.5, 7, 7), SKIN, { rad: true, d: 2, l: 1, lw: 1.8 }); });
    S.armF = N('armF', (d) => sleeve(d, true));
    S.hand = N('hand', (d) => { d.c(E(0, 0, 8.6, 8.4), SKIN, { rad: true, d: 2.2, l: 1.2, lw: 2 }); d.s('M -6.5 -2.5 Q 0 -4.5 6.5 -3.2', dk(SKIN, .25), 1.3); d.s('M -6.5 2 Q 0 1 6.5 2', dk(SKIN, .25), 1.3); d.f(E(-3, -4.5, 2.6, 1.4), '#FFFFFF', 'opacity=".55"'); });
    // --- chân: quần ngắn + ủng da cổ gập có khoá đồng ---
    const leg = (d) => {
        d.c(R(-7.2, -2, 14.4, 22, 6), PANTS, { d: 2.6, l: 1.4 });
        d.c('M -9 15 L 9 15 Q 10 26 19 28.5 Q 26 31 21 36 L -9 36 Q -11 26 -9 15 Z', BOOT, { d: 3, l: 1.6, rim: 1, inner: (q) => q.f(E(13, 29, 5, 2), '#FFFFFF', 'opacity=".35"') });
        d.c('M -9 33.5 L 21.5 33.5 Q 24 36 20 37.6 L -9 37.6 Z', dk(BOOT, .45), { d: 0, l: 0, lw: 1.4 });
        d.c('M -10.8 11 L 11.2 11 L 10.4 19 Q 0 21.2 -10 19 Z', lit(BOOT, .25), { d: 1.6, l: 1, lw: 1.8 });
        d.c(R(-2.6, 21, 8, 6.2, 1.6), GOLD, { d: 1.2, l: .8, lw: 1.4, inner: (q) => q.f(R(-.6, 22.8, 4, 2.6, .8), dk(GOLD, .35)) });
    };
    S.legB = N('legB', (d) => leg(d));
    S.legF = N('legF', (d) => leg(d));
    // --- thân: áo choàng học viện navy viền vàng, sơ mi trắng, dây đeo + túi da có cuộn giấy, khăn quấn cổ ---
    S.torso = N('torso', (d) => {
        // cuộn giấy công thức buộc nơ đỏ (sau túi)
        const sat = (p) => TR(TR(p, -4, -14, -.5), -30, -50, .12);
        d.c(sat(R(-4.6, -22, 9.2, 25, 3.6)), '#FFF4DC', { d: 1.6, l: 1, lw: 1.8, inner: (q) => q.s(sat('M -3 -14 L 3 -14 M -3 -9 L 2 -9'), '#D8B98A', 1) });
        d.c(sat(E(0, -22, 4.6, 2.4)), '#FFF8EA', { d: 0, l: 0, lw: 1.6 });
        d.c(sat('M -5 -7 L 5 -7 L 5 -4 L -5 -4 Z'), '#E5484D', { d: 1, l: .6, lw: 1.2 });
        d.c(sat('M 0 -5.5 Q 8 -11 9 -4 Q 6 -1 0 -5.5 Z M 0 -5.5 Q -8 -11 -9 -4 Q -6 -1 0 -5.5 Z'), '#F25C62', { d: 1, l: .6, lw: 1.2 });
        // thân áo choàng
        d.c('M -22 -99 Q -31 -62 -40 -31 Q -30 -21 -18 -25 Q -6 -19 6 -24 Q 20 -19 36 -28 Q 31 -63 23 -99 Q 0 -106 -22 -99 Z', robe, {
            d: 6, l: 3, rim: 1.8, rad: true,
            inner: (q) => {
                q.s('M -13 -92 Q -20 -60 -27 -28', dk(robe, .26), 2); q.s('M 17 -90 Q 23 -60 29 -30', dk(robe, .22), 1.8);
                q.s('M -39 -32 Q -30 -23 -18 -27 Q -6 -21 6 -26 Q 20 -21 35 -30', GOLD, 3.4); q.s('M -39 -35 Q -30 -26 -18 -30 Q -6 -24 6 -29 Q 20 -24 35 -33', lit(GOLD, .4), 1);
            }
        });
        // sơ mi trắng + viền vàng + cúc
        d.c('M 3 -97 Q 14 -60 19 -26 Q 10 -23 1 -24 Q -3 -60 -3 -97 Z', WHITE, { d: 2.4, l: 1, lw: 1.8, inner: (q) => q.s('M 1 -90 Q 4 -60 6 -30', '#DCE4F5', 1.4) });
        d.s('M 3 -97 Q 9 -60 19 -25', GOLD, 2.4);
        [[8, -82], [10, -66], [12, -49]].forEach(([x, y]) => { d.c(E(x, y, 3.2, 3.2), GOLD, { rad: true, d: 1, l: .6, lw: 1.2 }); d.f(E(x - .9, y - 1, 1.1, 1.1), '#FFF7D0'); });
        // cổ áo dựng
        d.c('M -23 -98 L -14 -116 L -3 -99 Z', robe, { d: 1.6, l: 1.2, lw: 2, inner: (q) => q.s('M -22 -99 L -14 -114', GOLD, 1.6) });
        d.c('M 22 -98 L 18 -117 L 6 -99 Z', robe, { d: 1.6, l: 1.2, lw: 2, inner: (q) => q.s('M 21 -99 L 18 -115', GOLD, 1.6) });
        // dây đeo chéo có đường chỉ
        d.c('M 17 -99 L 24 -96 L -22 -45 L -30 -49 Z', CARAMEL, { d: 1.6, l: 1, lw: 1.8 });
        d.s('M 19 -97 L -26 -47', lit(CARAMEL, .45), 1, 'stroke-dasharray="3 3"');
        // túi da caramel
        const bag = (p) => TR(p, -30, -50, .12);
        d.c(bag(R(-14, -11, 28, 23, 6.5)), CARAMEL, { d: 3, l: 1.6, rad: true, rim: 1 });
        d.s(bag('M -11 -6 L -11 9 M 11 -6 L 11 9'), lit(CARAMEL, .4), 1, 'stroke-dasharray="2.4 2.4"');
        d.c(bag('M -14.5 -9 Q 0 -15.5 14.5 -9 L 14.5 1 Q 0 6.5 -14.5 1 Z'), dk(CARAMEL, .2), { d: 1.6, l: 1, lw: 1.8 });
        d.c(bag(R(-3.2, -.5, 6.4, 6.4, 1.6)), GOLD, { d: 1, l: .6, lw: 1.3 });
        // khăn quấn cổ màu kem, hoạ tiết viền vàng
        d.c(E(0, -101, 25, 9, -.05), scarf, { d: 2.6, l: 1.3, rad: true, inner: (q) => { q.s('M -23 -96.5 Q 0 -91.5 23 -97.5', GOLD, 2); for (let i = -2; i <= 2; i++) q.f(PG([i * 8.5, -97.4 + Math.abs(i) * .3, i * 8.5 + 2, -95.6 + Math.abs(i) * .3, i * 8.5, -93.8 + Math.abs(i) * .3, i * 8.5 - 2, -95.6 + Math.abs(i) * .3]), GOLD); } });
    });
    // mẩu khăn trước ngực + nút thắt (khớp (13,-98))
    S.scarfFront = N('scarfF', (d) => {
        d.c('M -4 0 Q -6 12 -2.5 21 L 0.5 19 L 2.5 23.5 L 5 20 L 8 22 Q 6.5 10 5 0 Z', scarf, { d: 1.8, l: 1, lw: 1.8, inner: (q) => q.s('M -3 16.5 L 7 15.5', GOLD, 2) });
        d.c(E(0, -1, 5.6, 5.2), scarf, { rad: true, d: 1.4, l: 1, lw: 1.8 });
    });
    // --- đầu (hệ toạ độ tâm đầu (4,-150)) ---
    S.hairBack = N('hairB', (d) => {
        d.c('M -50 4 Q -60 24 -50 40 Q -46 28 -40 22 Q -44 38 -33 47 Q -30 32 -24 24 Z', dk(HAIR, .08), { d: 2.4, l: 1.2 });
        d.c(SM([-52, -4, -46, -40, -10, -57, 32, -49, 53, -20, 51, 8, 34, 17, -30, 21, -55, 16]), HAIR, { d: 4, l: 2, rad: true });
    });
    S.face = N('face', (d) => {
        d.c(E(-39, 9, 8, 10.5), SKIN, { rad: true, d: 2, l: 1, lw: 2, inner: (q) => q.s('M -40 3.5 Q -44.5 10 -40 15.5', dk(SKIN, .3), 1.6) });
        d.c(E(4, 6, 46, 42), SKIN, { rad: true, d: 3.6, l: 2.2, rim: 1.4, rimCol: '#FFF6EC', lw: 2.4, inner: (q) => q.f(EH(4, -30, 46, 14, false), dk(SKIN, .08), 'opacity=".5"') });
        d.glow(-17, 25, 9, 6.5, BLUSH, .55); d.glow(36, 24, 9.5, 7, BLUSH, .55);
        d.s('M 30.5 16.5 Q 32.6 18.6 30.6 20.4', dk(SKIN, .3), 1.3);
    });
    const eyeOpen = (rx, ry, near, mode) => (d) => {
        const sclera = E(0, 0, rx, ry);
        d.f(sclera, d.lg([[0, '#E3ECF6'], [.35, '#FFFFFF'], [1, '#FFFFFF']]));
        d.clip(sclera, (q) => {
            const ir = (mode === 's' ? .62 : .86) * rx, iy = ry * .14, iry = ry * (mode === 's' ? .7 : .94);
            q.f(E(rx * .1, iy, ir, iry), q.lg([[0, IRIS[0]], [.5, IRIS[1]], [1, IRIS[2]]]));
            q.s(E(rx * .1, iy, ir - .6, iry - .6), dk(IRIS[0], .3), 1.1);
            q.f(E(rx * .14, iy + ry * .06, ir * (mode === 'c' ? .3 : .46), iry * .52), '#06333F');
            q.f(EH(rx * .1, iy - iry * .2, ir, iry * .55, true), '#04222C', 'opacity=".28"');
            q.f(E(-rx * .2, iy - ry * .36, rx * .34, rx * .34), '#FFFFFF');
            q.f(E(rx * .4, iy + ry * .36, rx * .16, rx * .16), '#FFFFFF');
            if (mode === 'c') q.f(SPARK(rx * .12, iy, rx * .6), '#FFF6B8', 'opacity=".95"');
        });
        // mí trên dày + đuôi mi cong; mí dưới mảnh
        d.s(`M ${P2(-rx - .6, ry * .05)} Q ${P2(-rx * .7, -ry * 1.12)} ${P2(rx * .2, -ry * 1.06)} Q ${P2(rx * .85, -ry * .98)} ${P2(rx + .8, -ry * .22)}`, '#4A2412', 3.2);
        if (near) d.s(`M ${P2(rx * .75, -ry * .62)} Q ${P2(rx * 1.3, -ry * .85)} ${P2(rx * 1.45, -ry * .48)}`, '#4A2412', 2.4);
        else d.s(`M ${P2(-rx * .85, -ry * .55)} Q ${P2(-rx * 1.25, -ry * .8)} ${P2(-rx * 1.35, -ry * .45)}`, '#4A2412', 2);
        d.s(`M ${P2(-rx * .45, ry * 1.02)} Q ${P2(0, ry * 1.12)} ${P2(rx * .45, ry * 1.0)}`, '#B0775A', 1.2);
    };
    const eyeHappy = (rx, ry) => (d) => { d.s(`M ${P2(-rx, 3)} Q ${P2(0, -ry * 1.2)} ${P2(rx, 3)}`, '#5A2A14', 3.6); };
    const eyeClosed = (rx, ry, near) => (d) => { d.s(`M ${P2(-rx, -1)} Q ${P2(0, ry * .5)} ${P2(rx, -1)}`, '#4A2412', 3.2); if (near) d.s(`M ${P2(rx * .85, -.5)} L ${P2(rx * 1.3, -3)}`, '#4A2412', 2); };
    [['L', 9, 12, false], ['R', 10.5, 13.8, true]].forEach(([s, rx, ry, near]) => {
        ['n', 's', 'c'].forEach(m => { S['eye' + s + m] = N('eye' + s + m, (d) => eyeOpen(rx, ry, near, m)(d)); });
        S['eye' + s + 'h'] = N('eye' + s + 'h', (d) => eyeHappy(rx, ry)(d));
        S['eye' + s + 'x'] = N('eye' + s + 'x', (d) => eyeClosed(rx, ry, near)(d));
    });
    const BROWS = { n: [[-18, -9, -4, -7], [14, -7, 31, -10]], h: [[-18, -10, -3, -12], [14, -12, 31, -11]], s: [[-18, -14, -3, -17], [14, -17, 31, -15]], c: [[-18, -12, -3, -7], [14, -6, 32, -12]] };
    Object.keys(BROWS).forEach(m => { S['brow' + m] = N('brow' + m, (d) => BROWS[m].forEach(b => d.s(`M ${P2(b[0], b[1])} Q ${P2((b[0] + b[2]) / 2, Math.min(b[1], b[3]) - 3)} ${P2(b[2], b[3])}`, '#7A3E1C', 3.2))); });
    S.mouthn = N('mouthn', (d) => d.s('M 7 30 Q 14 33.5 21 29', '#8C3A22', 2.6));
    S.mouthh = N('mouthh', (d) => { d.c('M 5 27 Q 13 42 22 26 Q 13 30 5 27 Z', '#C23F55', { d: 0, l: 0, lw: 2, ink: '#7C2A1A' }); d.f(E(13, 34.5, 4.2, 2.4), '#FF9AAE'); });
    S.mouthc = N('mouthc', (d) => { d.c('M 5 27 Q 13 37 22 26 Q 13 30 5 27 Z', '#C23F55', { d: 0, l: 0, lw: 2, ink: '#7C2A1A' }); d.f('M 7 28 L 20 27.5 L 18 30.4 L 9 31 Z', '#FFFFFF'); });
    S.mouths = N('mouths', (d) => { d.c(E(14, 31, 4.3, 5.5), '#C23F55', { d: 0, l: 0, lw: 2, ink: '#7C2A1A' }); d.f(E(14, 33.5, 2.5, 1.6), '#FF9AAE'); });
    S.bangs = N('bangs', (d) => {
        d.c('M 47 -4 Q 54 12 49 27 Q 44 14 40 0 Z', HAIR, { d: 1.6, l: 1, lw: 2 });
        d.c('M -47 2 Q -50 -40 -6 -47 Q 42 -49 53 -10 Q 50 -2 43 -5 Q 40 -18 31 -15 Q 29 -2 18 -7 Q 13 -22 4 -19 Q -2 -4 -14 -7 Q -18 -20 -28 -15 Q -33 1 -47 2 Z', HAIR, {
            d: 3, l: 1.6, rad: true, rim: 1.2,
            inner: (q) => {
                q.s('M 4 -19 Q 8 -32 1 -44', dk(HAIR, .25), 1.5); q.s('M 31 -15 Q 35 -28 27 -42', dk(HAIR, .25), 1.5); q.s('M -28 -15 Q -26 -30 -17 -42', dk(HAIR, .25), 1.5);
                q.s('M -31 -31 Q -5 -41 26 -35', HAIR_HI, 4.4, 'opacity=".85"'); q.s('M -22 -27 Q -6 -32 8 -30', '#FFFFFF', 1.6, 'opacity=".7"');
            }
        });
        d.c('M -44 0 Q -51 18 -44.5 35 Q -38 25 -36 6 Z', HAIR, { d: 1.6, l: 1, lw: 2 });
    });
    // --- mũ phù thuỷ xanh hoàng gia (hệ mũ (2,-38)) ---
    const hatD = dk(hat, .32);
    S.brimBack = N('brimB', (d) => d.c(EH(2, 2, 64, 14, true), hat, { d: 2, l: 1.6, lw: 2.2, fill: d.lg([[0, lit(hat, .2)], [1, hat]]) }));
    S.hatLow = N('hatL', (d) => {
        d.c('M -42 2 Q -27 -30 -14 -54 Q -4 -58.5 6 -52 Q 20 -24 46 2 Q 2 9 -42 2 Z', hat, {
            d: 6, l: 3.4, rim: 1.6, gx: .4,
            inner: (q) => { q.s('M -21 -42 Q -12 -39 -5 -44', hatD, 1.8); q.s('M 9 -31 Q 17 -27 23 -32', hatD, 1.8); q.s('M -31 -19 Q -21 -14 -13 -19', hatD, 1.6); q.s('M -12 -48 Q -14 -30 -22 -6', lit(hat, .45), 2.2, 'opacity=".6"'); }
        });
        d.c('M -39 -4 Q 2 -14 42 -6 L 44 3 Q 2 -5 -41 4 Z', MINT, { d: 1.6, l: 1, lw: 1.8, inner: (q) => q.s('M -38 -1.5 Q 2 -10 42 -3', lit(MINT, .55), 1) });
    });
    S.hatTip = N('hatT', (d) => d.c('M -11 3 Q -6 -20 -27 -36 Q -31 -38 -32 -34.5 Q -12 -26 0 -14 Q 7 -6 11 3 Z', hat, { d: 3, l: 2, rim: 1.2, inner: (q) => { q.s('M -8 -10 Q -2 -8 3 -12', hatD, 1.6); q.s('M -16 -23 Q -12 -21 -9 -24', hatD, 1.4); } }));
    S.tassel = N('tassel', (d) => {
        d.s('M 0 0 L 0 10', GOLD_D, 2.2);
        d.c('M -5.4 10.5 L 5.4 10.5 L 6.8 23 Q 0 25.5 -6.8 23 Z', GOLD, { d: 1.4, l: 1, lw: 1.6, inner: (q) => { for (let i = -2; i <= 2; i++) q.s(`M ${i * 2.4} 13 L ${i * 2.9} 23.5`, GOLD_D, 1); } });
        d.c(E(0, 8.6, 4.7, 4.7), GOLD, { rad: true, d: 1.2, l: .8, lw: 1.6 });
    });
    S.brimFront = N('brimF', (d) => {
        d.c(EH(2, 2, 64, 14, false), hat, { d: 3, l: 1.6, lw: 2.2, fill: d.lg([[0, hat], [1, dk(hat, .18)]]) });
        d.s('M -61.5 2.5 Q -60 15.5 2 15.6 Q 64 15.5 65.5 2.5', '#FFF0CF', 3.4);
    });
    S.bow = N('bow', (d) => {
        d.c('M 26 -4 L 21.5 8.5 L 26.5 5.5 L 29.5 9.5 L 30 -2.5 Z', MINT, { d: 1, l: .6, lw: 1.4 });
        d.c('M 28 -6 Q 46 -23 51.5 -7 Q 45.5 2.5 28 -6 Z', MINT, { d: 1.6, l: 1, lw: 1.8, inner: (q) => q.s('M 31 -6 Q 42 -13 48 -7', dk(MINT, .2), 1.2) });
        d.c('M 28 -6 Q 14.5 -22 9 -7 Q 17 2.5 28 -6 Z', MINT, { d: 1.6, l: 1, lw: 1.8, inner: (q) => q.s('M 25 -6 Q 16 -13 12 -7', dk(MINT, .2), 1.2) });
        d.c(E(28, -6, 4.8, 4.4), dk(MINT, .1), { rad: true, d: 1, l: .6, lw: 1.6 });
        d.c(STAR(28, -6.5, 7.6, 3.3), GOLD, { d: 1.2, l: .8, lw: 1.3, rad: true });
    });
    // --- quyền trượng gỗ sồi chạm xoắn (hệ bàn tay, thân dọc trục −y) ---
    S.staff = N('staff', (d) => {
        d.c(R(-4.6, -122, 9.2, 188, 4.6), OAK, {
            d: 2.2, l: 1.4, lw: 2,
            inner: (q) => { for (let y = -116; y < 60; y += 13) { q.s(`M -6 ${y + 6} Q 0 ${y + 2.5} 6 ${y - 4}`, dk(OAK, .35), 2); q.s(`M -6 ${y + 9} Q 0 ${y + 5.5} 6 ${y - 1}`, lit(OAK, .5), 1); } }
        });
        d.c(R(-6.6, -126, 13.2, 8.5, 3), GOLD, { d: 1.4, l: 1, lw: 1.6 });
        d.c(R(-6.2, 30, 12.4, 6.5, 2.6), GOLD, { d: 1.2, l: .8, lw: 1.5 });
        d.c('M -5 64 L 5 64 L 3.2 72 Q 0 74 -3.2 72 Z', GOLD, { d: 1.2, l: .8, lw: 1.5 });
        d.c('M -12 -124 Q -17 -140 -6 -151 L -3.6 -146.5 Q -9.5 -136 -5 -126.5 L 5 -126.5 Q 9.5 -136 3.6 -146.5 L 6 -151 Q 17 -140 12 -124 Z', GOLD, { d: 1.8, l: 1.1, lw: 1.6, rim: .8 });
    });
    // pha lê lục giác cyan nhiều mặt cắt (tâm (0,0))
    S.crystal = N('crys', (d) => {
        const out = PG([0, -24, 12.5, -12, 12.5, 9, 0, 21, -12.5, 9, -12.5, -12]);
        d.glow(0, -2, 26, 30, '#9BF4FF', .55);
        d.f(out, CYAN);
        d.f(PG([-12.5, -12, 0, -5, 0, 21, -12.5, 9]), d.lg([[0, '#2FB6E0'], [1, '#1576B8']]));
        d.f(PG([12.5, -12, 0, -5, 0, 21, 12.5, 9]), d.lg([[0, '#9CF6FF'], [1, '#43C9EE']]));
        d.f(PG([0, -24, 12.5, -12, 0, -5, -12.5, -12]), d.lg([[0, '#FFFFFF'], [1, '#B8F8FF']]));
        d.f(PG([-6, -3, 0, -5, 0, 10, -6, 6]), '#FFFFFF', 'opacity=".3"');
        d.s('M 0 -5 L 0 21 M -12.5 -12 L 0 -5 L 12.5 -12', '#FFFFFF', 1.2, 'opacity=".75"');
        d.s(out, '#0E5F8C', 2);
    });
    return heroSets.set(k, setOf(S)).get(k);
}

const EXP = { focused: 'n', happy: 'h', surprised: 's', casting: 'c' };
// vòng nhẫn vàng xoay quanh pha lê: vẽ Canvas (giả 3D bằng elip co theo cos góc quay)
function staffRing(g, cy, ang, tilt, back) {
    const rx = 23 * Math.abs(Math.cos(ang)), front = Math.sin(ang * 2) > 0;
    g.beginPath(); g.ellipse(0, cy, Math.max(1, rx), 23, tilt, back === front ? Math.PI / 2 : -Math.PI / 2, back === front ? Math.PI * 1.5 : Math.PI / 2);
    g.lineCap = 'round'; g.lineWidth = 4.2; g.strokeStyle = back ? '#C98A1C' : '#E8A92A'; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#FFF2B8'; g.stroke();
}
function drawHero(g, P, O) {
    O = Object.assign({}, AR.DEFAULT_OUTFIT, O || {});
    const lx = AR.A.lx < 0 ? -1 : 1, H = heroSprites(O, lx);
    if (!H.ready()) return OLD.drawHero(g, P, O);
    const t = P.t || 0, ex = EXP[P.exp] || 'n', bl = clamp(P.blink || 0, 0, 1);
    g.save(); g.rotate(P.lean || 0); g.scale(P.sx || 1, P.sy || 1);
    // 1. áo choàng sau (2 lớp trễ pha)
    DP(g, H.capeIn, -4, -96, (P.capeB || 0) + .2);
    DP(g, H.capeOut, -4, -96, (P.capeA || 0) + .1);
    // 2. đuôi khăn: khúc gốc theo lò xo, khúc đuôi lắc trễ hơn
    const tail = (s1, s2, a, ph, len) => { g.save(); g.translate(-8, -103); g.rotate(a); D(g, s1); g.translate(-len + 2, 0); g.rotate(Math.sin(t * 5 + ph) * .16 + a * .35); D(g, s2); g.restore(); };
    tail(H.tailB1, H.tailB2, (P.scarfB || 0) + .62, 1.7, 22); tail(H.tailA1, H.tailA2, (P.scarfA || 0) + .36, 0, 26);
    // 3. tay sau · 4. chân
    DP(g, H.armB, -18, -92, P.armB == null ? .25 : P.armB);
    DP(g, H.legB, -10, -34, -(P.legA || 0)); DP(g, H.legF, 11, -34, P.legA || 0);
    // 5. thân + mẩu khăn trước
    D(g, H.torso);
    DP(g, H.scarfFront, 13, -98, (P.scarfA || 0) * -.4 + Math.sin(t * 3) * .05);
    // 6. đầu
    g.save(); g.translate(4, -150); g.rotate(P.headTilt || 0);
    D(g, H.hairBack); D(g, H.face);
    [['L', -10, 8], ['R', 23, 8]].forEach(([s, x, y]) => {
        if (ex === 'h') { DP(g, H['eye' + s + 'h'], x, y); return; }
        if (bl > .62) { DP(g, H['eye' + s + 'x'], x, y); return; }
        DP(g, H['eye' + s + ex], x, y, 0, 1, (ex === 's' ? 1.1 : 1) * (1 - bl * .9));
    });
    if (ex === 'c') star4(g, 25, 9, 6.5, '#FFF6B8', .9, t * 2);
    D(g, H['brow' + ex]); D(g, H['mouth' + ex]);
    if (P.sweat) {
        g.save(); g.globalAlpha = clamp(P.sweat, 0, 1); g.beginPath(); g.moveTo(46, -16); g.quadraticCurveTo(53, -4, 47, 0); g.quadraticCurveTo(40, -4, 46, -16);
        g.fillStyle = '#BFF0FF'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#3B8FC0'; g.stroke(); g.restore();
    }
    D(g, H.bangs);
    // mũ: vành sau → chóp (lò xo) + tua rua → thân mũ + ruy-băng → vành trước → nơ sao
    const tip = P.hatTip || 0;
    g.save(); g.translate(2, -38);
    D(g, H.brimBack);
    g.save(); g.translate(-4, -53); g.rotate(tip * .42); D(g, H.hatTip); g.translate(-28, -36); g.rotate((P.tassel || 0) - tip * .42); D(g, H.tassel); g.restore();
    D(g, H.hatLow); D(g, H.brimFront); D(g, H.bow);
    glow(g, 28, -6, 16 + Math.sin(t * 2.6) * 3, '#FFF1A0', .45);
    g.restore();
    g.restore();
    // 7. tay trước cầm quyền trượng
    const armF = P.armF == null ? -.55 : P.armF;
    g.save(); g.translate(17, -92); g.rotate(armF);
    D(g, H.armF);
    g.save(); g.translate(0, 34); g.rotate(-armF + (P.staffA == null ? .2 : P.staffA));
    const cy = -156 + Math.sin(t * 2.4) * 2.5;
    staffRing(g, cy, t * 1.7, 0, true); staffRing(g, cy, -t * 1.3 + 1, 1.05, true);
    D(g, H.staff);
    glow(g, 0, cy, 40 + Math.sin(t * 3) * 4, '#5EEBFF', .5);
    DP(g, H.crystal, 0, cy);
    star4(g, -4, cy - 11, 5, '#fff', .9, t);
    staffRing(g, cy, t * 1.7, 0, false); staffRing(g, cy, -t * 1.3 + 1, 1.05, false);
    P._tip = g.getTransform().transformPoint(new DOMPoint(0, -156));
    D(g, H.hand);
    g.restore(); g.restore();
    g.restore();
    return P;
}

/* =====================================================================
   LINH THÚ LUMI — cú-cáo tinh thể, 3 cấp tiến hoá (gốc = tâm thân)
   ===================================================================== */
const LW = '#F6FFFC', LMINT = '#8FEFD4', LINK = '#2D7D74';
const lumiSets = new Map();
function lumiSprites(lv, lx) {
    const k = lv + '|' + lx; if (lumiSets.has(k)) return lumiSets.get(k);
    const N = (n, fn) => sprite('lumi:' + n + ':' + k, () => { const d = new Doc(lx); fn(d); return d; });
    const S = {};
    S.wing = N('wing', (d) => d.c('M 0 0 Q 13 -17 27 -9 Q 31 -3 25 1 Q 29 5 23 9 Q 12 11 0 6 Z', LMINT, { d: 1.8, l: 1, lw: 1.6, ink: LINK, inner: (q) => { q.s('M 4 2 Q 14 -4 24 -5', dk(LMINT, .2), 1); q.s('M 4 4 Q 14 2 22 4', dk(LMINT, .2), 1); } }));
    S.earL = N('earL', (d) => { d.c('M -8 1 L -3 -22 L 9 2 Z', LW, { d: 1.6, l: 1, lw: 1.6, ink: LINK }); d.f('M -4 -1 L -2 -15 L 5 -.5 Z', LMINT); });
    S.earR = N('earR', (d) => { d.c('M -9 2 L 3 -22 L 8 1 Z', LW, { d: 1.6, l: 1, lw: 1.6, ink: LINK }); d.f('M -5 -.5 L 2 -15 L 4 -1 Z', LMINT); });
    S.tail = N('tail', (d) => d.c('M 0 -6 Q -20 -19 -33 -5 Q -27 -1 -31 5 Q -16 11 0 6 Z', LW, { d: 2, l: 1, lw: 1.6, ink: LINK, inner: (q) => q.f('M -24 -10 Q -33 -5 -31 5 Q -26 4 -22 2 Q -27 -2 -24 -10 Z', LMINT) }));
    S.body = N('body', (d) => {
        d.c(E(0, 0, 23.5, 21.5), LW, { rad: true, d: 3, l: 1.6, lw: 1.8, ink: LINK, dark: '#C4F2E6', rim: 1.4, rimCol: '#DFFFF8' });
        d.c('M -21 6 Q -29 9 -25 15 Q -22 11 -18 13 Z', LW, { d: 1, l: 0, lw: 1.4, ink: LINK });
        d.c('M 21 6 Q 29 9 25 15 Q 22 11 18 13 Z', LW, { d: 1, l: 0, lw: 1.4, ink: LINK });
        d.f('M -12 8 Q -8 3 -4 8 Q 0 3 4 8 Q 8 3 12 8 Q 14 18 0 20 Q -14 18 -12 8 Z', '#FFFFFF');
        d.c('M -4 -20 Q 0 -31 6 -21 Q 2 -23.5 -4 -20 Z', LMINT, { d: .8, l: .6, lw: 1.2, ink: LINK });
        d.f('M -2 5 L 2 5 L 0 8.2 Z', '#F4A340'); d.glow(-14, 6.5, 5, 3.6, '#FF9CB0', .6); d.glow(14, 6.5, 5, 3.6, '#FF9CB0', .6);
        // nơ cổ vàng
        d.c('M 0 16 L -9.5 11 L -9.5 21 Z', GOLD, { d: 1, l: .6, lw: 1.2 }); d.c('M 0 16 L 9.5 11 L 9.5 21 Z', GOLD, { d: 1, l: .6, lw: 1.2 });
        d.c(E(0, 16, 2.8, 2.8), GOLD, { rad: true, d: 0, l: 0, lw: 1 });
    });
    S.eyes = N('eyes', (d) => [-8, 8].forEach(x => {
        const e = E(x, -2, 5.2, 6.4);
        d.f(e, d.lg([[0, '#0F3F4A'], [.6, '#1A6470'], [1, '#3DB3B0']])); d.s(e, '#0B2E36', 1.2);
        d.f(E(x - 1.6, -4.2, 2.1, 2.1), '#FFFFFF'); d.f(E(x + 1.9, 0, .95, .95), '#FFFFFF');
    }));
    S.eyesH = N('eyesH', (d) => [-8, 8].forEach(x => d.s(`M ${x - 4.5} 0 Q ${x} -6.5 ${x + 4.5} 0`, '#164E5A', 2.6)));
    S.eyesX = N('eyesX', (d) => [-8, 8].forEach(x => d.s(`M ${x - 4.5} -2 Q ${x} 1.5 ${x + 4.5} -2`, '#164E5A', 2.2)));
    if (lv === 2) S.glasses = N('glass', (d) => { [-8, 8].forEach(x => { d.f(E(x, -2, 7.6, 7.6), '#DFFBFF', 'opacity=".25"'); d.s(E(x, -2, 7.6, 7.6), '#C98A2B', 1.9); }); d.s('M -.5 -2 L .5 -2', '#C98A2B', 1.9); });
    if (lv >= 3) {
        S.crown = N('crown', (d) => { d.glow(0, 0, 18, 14, '#C9F6FF', .6); d.c('M -11 5 L -12 -6 L -5 -1 L 0 -10 L 5 -1 L 12 -6 L 11 5 Z', '#BDF4FF', { d: 1.4, l: 1, lw: 1.3, ink: '#2A6A9A' }); d.c(E(0, 1, 2.3, 2.3), '#FF8FB6', { rad: true, d: 0, l: 0, lw: .8 }); });
        S.lwing = N('lwing', (d) => { d.f('M 0 0 Q 30 -46 64 -34 Q 46 -16 56 -4 Q 30 0 0 6 Z', d.lg([[0, '#FFFFFF', .95], [1, '#96F0FF', .15]], 0, 0, 1, -.5)); d.s('M 0 0 Q 30 -46 64 -34 Q 46 -16 56 -4 Q 30 0 0 6 Z', '#78DCFF', 1.3, 'opacity=".9"'); d.s('M 6 0 Q 30 -26 52 -26', '#FFFFFF', 1, 'opacity=".7"'); });
    }
    return lumiSets.set(k, setOf(S)).get(k);
}
function drawLumi(g, P, level) {
    const lv = level || 1, lx = AR.A.lx < 0 ? -1 : 1, S = lumiSprites(lv, lx);
    if (!S.ready()) return OLD.drawLumi(g, P, lv);
    const t = P.t || 0, flap = Math.sin(t * (lv === 3 ? 9 : 12)), bl = P.blink || 0;
    g.save(); g.scale(P.sx || 1, P.sy || 1);
    glow(g, 0, 0, 52, '#CFFFF4', .35, true);
    if (lv >= 2) {          // vòng kí hiệu toán xoay chậm phía sau
        g.save(); g.rotate(t * .6); g.globalAlpha *= .75;
        g.beginPath(); g.arc(0, 0, 38, 0, TAU); g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,214,107,.75)'; g.setLineDash([4, 6]); g.stroke(); g.setLineDash([]);
        ['+', 'x', '−', '='].forEach((s, i) => { const a = i * TAU / 4; AR.glyph(g, s, Math.cos(a) * 38, Math.sin(a) * 38, 11, '#FFE58A', '#b07a10'); });
        g.restore();
    }
    if (lv >= 3) [-1, 1].forEach(sd => { g.save(); g.translate(sd * 10, -4); g.scale(sd, 1); g.rotate(-.5 - flap * .35); g.globalAlpha *= .6; D(g, S.lwing); g.restore(); });
    // đuôi
    g.save(); g.translate(-18, 10); g.rotate(P.tail || 0);
    if (lv >= 2) [0, 1].forEach(k => { const sw = Math.sin(t * 3 + k) * 5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-24, 6 + sw + k * 8, -44, -6 + sw + k * 14); g.lineWidth = 5 - k; g.strokeStyle = k ? 'rgba(255,214,107,.9)' : 'rgba(158,242,216,.95)'; g.lineCap = 'round'; g.stroke(); star4(g, -44, -6 + sw + k * 14, 6, '#FFF3B0', 1, t * 3); });
    else D(g, S.tail);
    g.restore();
    // cánh vỗ nhịp
    [-1, 1].forEach(sd => { g.save(); g.translate(sd * 18, 4); g.scale(sd, 1); g.rotate(-.2 - flap * .55); D(g, S.wing); g.restore(); });
    // tai vỗ nhẹ trễ pha
    DP(g, S.earL, -14, -12, -.08 + Math.sin(t * 4 + .6) * .07); DP(g, S.earR, 14, -12, .08 - Math.sin(t * 4 + 1.1) * .07);
    D(g, S.body);
    if ((P.exp || '') === 'happy') D(g, S.eyesH);
    else if (bl > .6) D(g, S.eyesX);
    else { g.save(); g.translate(0, -2); g.scale(1, 1 - bl * .9); g.translate(0, 2); D(g, S.eyes); g.restore(); }
    if (S.glasses) D(g, S.glasses);
    if (S.crown) DP(g, S.crown, 0, -44 + Math.sin(t * 2.2) * 3);
    g.restore();
}

/* =====================================================================
   5 BOSS CHIBI-FANTASY (~1,5× Học Trò). Vẽ quay PHẢI, engine lật ngang → dựng SVG với lx = −1
   để sau khi lật, nguồn sáng vẫn ở trên-trái giống Học Trò.
   P: { t, sx, sy, atk, rage, dizzy, freed, sA, sB, sC, hand:{x,y}, coreText, beat, blink }
   ===================================================================== */
const bossSets = new Map();
const B = (id, n, lx, fn) => sprite('boss' + id + ':' + n + ':' + lx, () => { const d = new Doc(lx); fn(d); return d; });
// mắt Boss: mở (gradient + 2 đốm sáng), cười (cung), dùng chung khung toạ độ tâm mắt
const bossEye = (d, rx, ry, cols, rimCol, o) => {
    o = o || {};
    if (o.socket) d.f(E(0, 0, rx + 4, ry + 4), o.socket);
    const e = E(0, 0, rx, ry);
    d.f(e, o.white || '#FFFFFF');
    d.clip(e, (q) => {
        q.f(E(rx * .12, ry * .1, rx * (o.iris || .78), ry * .9), q.lg([[0, cols[0]], [.55, cols[1]], [1, cols[2]]]));
        if (o.pupil !== false) q.f(E(rx * .16, ry * .18, rx * .34, ry * .44), o.pupil || dk(cols[0], .5));
        q.f(EH(0, -ry * .2, rx, ry * .5, true), dk(cols[0], .6), 'opacity=".25"');
        q.f(E(-rx * .22, -ry * .34, rx * .32, rx * .32), '#FFFFFF'); q.f(E(rx * .36, ry * .34, rx * .15, rx * .15), '#FFFFFF');
    });
    d.s(`M ${P2(-rx - .5, ry * .1)} Q ${P2(-rx * .6, -ry * 1.15)} ${P2(rx * .2, -ry * 1.05)} Q ${P2(rx * .9, -ry * .9)} ${P2(rx + .6, -ry * .1)}`, rimCol, 2.8);
};
const happyArc = (d, rx, col) => d.s(`M ${P2(-rx, 2)} Q ${P2(0, -rx * 1.25)} ${P2(rx, 2)}`, col, 3.6);
const eyeAt = (g, S, key, x, y, P, sy) => {
    if (P.freed > .5) { DP(g, S[key + 'H'], x, y); return; }
    const bl = clamp(P.blink || 0, 0, 1);
    DP(g, S[key], x, y, 0, 1, (sy || 1) * (1 - bl * .88));
};
const dizzyX = (g, x, y, r) => { g.save(); g.lineCap = 'round'; g.lineWidth = 3.4; g.strokeStyle = '#3a2a5a'; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); g.restore(); };
const dizzyStars = (g, cx, cy, t, rad) => { for (let i = 0; i < 3; i++) { const a = t * 4 + i * TAU / 3; star4(g, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * .35, 8, i === 1 ? '#FFE27A' : '#fff', 1, t * 5); } };
const cline = (g, pts, col, w) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.lineWidth = w; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); };
const ccurve = (g, x0, y0, cx, cy, x1, y1, col, w) => { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.lineWidth = w; g.strokeStyle = col; g.lineCap = 'round'; g.stroke(); };

/* ---------- Ải 1: GOLEM ĐÁ CỔ NGỮ — khối đá đa giác vát cạnh, rêu + hoa, lõi pha lê x, tay đá lơ lửng ---------- */
const ST1 = '#AFC1D4', ST1D = '#8EA3BB', MOSS = '#8FDB6B', EMER = '#3FE0A2', CORE = '#5FF3E0';
function golemSprites(lx) {
    const S = {}, N = (n, fn) => B(1, n, lx, fn);
    const crack = (q, x, y, s) => q.s(TR('M 0 0 L 5 6 L 2 12 L 8 19', x, y, 0, s || 1), dk(ST1, .38), 1.6);
    S.mirror = N('mirror', (d) => {
        const out = PG([0, -54, 38, -38, 54, 0, 38, 38, 0, 54, -38, 38, -54, 0, -38, -38]);
        d.glow(0, 0, 76, 76, '#9FF7FF', .4);
        d.c(out, ST1, { d: 5, l: 2.6, rim: 1.6, inner: (q) => { for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; q.s(TR('M 0 -46 L 0 -40', 0, 0, a), dk(ST1, .3), 2); } } });
        d.f(E(0, 0, 40, 40), dk(ST1, .35));
        d.f(E(0, 0, 37, 37), d.lg([[0, '#F0FFFF'], [.5, '#AEEFFF'], [1, '#62BEEA']], 0, 0, 1, 1));
        d.f(EH(0, 0, 37, 37, true), '#FFFFFF', 'opacity=".18"');
        d.s(E(0, 0, 37, 37), '#2F7FA6', 1.6);
    });
    S.hand = N('hand', (d) => {
        d.c(PG([-34, -4, -47, 6, -41, 19, -28, 12]), ST1D, { d: 2, l: 1.4 });
        d.c(PG([-30, -18, -10, -33, 18, -31, 34, -12, 32, 12, 19, 27, -16, 27, -33, 10]), ST1, { d: 5, l: 3, rim: 1.6, inner: (q) => { q.s('M -14 -26 L -12 -10 M 2 -30 L 3 -12 M 18 -26 L 17 -10', dk(ST1, .3), 2); q.s('M -30 -16 L -10 -10 L 18 -11 L 33 -12', lit(ST1, .5), 1.4); crack(q, 6, 4, .9); } });
        [[-6, 20, .2], [14, 18, -.3]].forEach(([x, y, r]) => { const p = TR(PG([0, -12, 5, -4, 4, 6, -4, 6, -5, -4]), x, y, r); d.f(p, d.lg([[0, '#DFFFFA'], [1, CORE]])); d.s(p, '#1F8C88', 1.4); });
    });
    S.legs = N('legs', (d) => {
        d.c(PG([-78, -84, -22, -88, -16, -42, -20, 0, -80, 0, -84, -44]), ST1D, { d: 5, l: 2, inner: (q) => { q.s('M -82 -44 L -18 -42', dk(ST1D, .25), 1.6); crack(q, -60, -76, 1); } });
        d.c(PG([-86, -14, -14, -16, -10, 2, -90, 2]), dk(ST1D, .12), { d: 2, l: 1.4 });
        d.c(PG([12, -88, 72, -86, 78, -42, 76, 0, 10, 0, 6, -44]), ST1, { d: 5, l: 2.4, rim: 1.4, inner: (q) => { q.s('M 6 -44 L 78 -42', dk(ST1, .25), 1.6); q.s('M 16 -82 L 14 -48', lit(ST1, .5), 1.4); crack(q, 50, -30, 1); } });
        d.c(PG([4, -16, 82, -14, 88, 2, 0, 2]), ST1D, { d: 2, l: 1.4 });
    });
    S.torso = N('torso', (d) => {
        // vai sau
        d.c(PG([-130, -232, -114, -278, -62, -298, -38, -268, -58, -236, -102, -220]), ST1D, { d: 4, l: 2.4, inner: (q) => q.s('M -114 -276 L -88 -248 L -38 -268', dk(ST1D, .22), 1.6) });
        // khối ngực đa giác vát
        const body = PG([-106, -150, -100, -240, -62, -286, 42, -290, 100, -246, 110, -150, 88, -84, -82, -80]);
        d.c(body, ST1, {
            d: 9, l: 4.4, rim: 2, inner: (q) => {
                const plate = PG([-62, -130, -66, -220, -30, -252, 46, -252, 78, -220, 74, -130, 40, -104, -40, -104]);
                q.f(plate, lit(ST1, .14)); q.s(plate, dk(ST1, .28), 1.8);
                [[-106, -150, -62, -130], [-100, -240, -66, -220], [-62, -286, -30, -252], [42, -290, 46, -252], [100, -246, 78, -220], [110, -150, 74, -130], [88, -84, 40, -104], [-82, -80, -40, -104]].forEach(([a, b, c, e]) => q.s(`M ${a} ${b} L ${c} ${e}`, dk(ST1, .28), 1.6));
                q.f(PG([-100, -240, -62, -286, -30, -252, -66, -220]), lit(ST1, .35), 'opacity=".7"');
                q.f(PG([88, -84, 110, -150, 74, -130, 40, -104]), dk(ST1, .22), 'opacity=".8"');
                crack(q, -78, -200, 1.2); crack(q, 60, -150, 1); crack(q, -40, -126, .8);
                q.s('M -88 -178 L -76 -160 L -84 -140 M 92 -200 L 82 -184 L 90 -168', CORE, 2.4, 'opacity=".75"');
            }
        });
        // vai trước
        d.c(PG([38, -272, 70, -300, 120, -282, 130, -236, 96, -220, 56, -240]), ST1, { d: 4, l: 2.6, rim: 1.6, inner: (q) => { q.s('M 70 -298 L 84 -252 L 130 -236', dk(ST1, .22), 1.6); crack(q, 100, -262, .9); } });
        // thảm rêu lượn sóng + giọt rêu rủ
        const moss = (p, hang) => { d.c(p, MOSS, { d: 3, l: 2, rad: true, inner: (q) => { q.s(hang, lit(MOSS, .45), 2.4, 'opacity=".8"'); } }); };
        moss('M -132 -238 Q -128 -262 -112 -268 Q -104 -290 -84 -288 Q -70 -306 -52 -296 Q -36 -296 -36 -280 Q -46 -270 -56 -272 Q -60 -258 -74 -262 Q -80 -248 -92 -256 Q -98 -240 -112 -246 Q -118 -232 -132 -238 Z', 'M -122 -256 Q -100 -280 -60 -290');
        moss('M 36 -276 Q 44 -296 62 -298 Q 74 -314 94 -304 Q 112 -304 120 -290 Q 136 -280 132 -256 Q 124 -246 116 -254 Q 110 -240 100 -250 Q 92 -238 82 -250 Q 72 -242 66 -256 Q 54 -252 50 -266 Q 40 -262 36 -276 Z', 'M 48 -284 Q 80 -304 122 -282');
        [[-110, -246, 10], [-74, -262, 8], [84, -250, 12], [114, -254, 8]].forEach(([x, y, h]) => d.c(`M ${x - 3} ${y} Q ${x - 4} ${y + h} ${x} ${y + h + 3} Q ${x + 4} ${y + h} ${x + 3} ${y} Z`, dk(MOSS, .08), { d: 1, l: 0, lw: 1.4 }));
    });
    const flower = (petal, center) => (d) => {
        d.s('M 0 0 Q 3 -10 0 -22', '#3C8A2E', 2.6);
        d.c('M 0 -9 Q 9 -14 12 -9 Q 6 -5 0 -9 Z', '#6CC85A', { d: 1, l: 0, lw: 1.2 });
        for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; d.c(E(Math.cos(a) * 6, -24 + Math.sin(a) * 6, 5.6, 4.1, a), petal, { d: 1.2, l: .8, lw: 1.2, rad: true }); }
        d.c(E(0, -24, 3.6, 3.6), center, { rad: true, d: 0, l: 0, lw: 1 });
    };
    S.fl1 = N('fl1', flower('#FF9FC4', '#FFD84A')); S.fl2 = N('fl2', flower('#FFE066', '#FF9F43')); S.fl3 = N('fl3', flower('#8FD3FF', '#FFF3A8')); S.fl4 = N('fl4', flower('#FFB8D9', '#FFE27A'));
    S.core = N('core', (d) => {
        d.c(HEXP(0, 0, 42, 40), ST1D, { d: 3, l: 2, inner: (q) => q.s(HEXP(0, 0, 36, 34), dk(ST1D, .3), 1.6) });
        const hx = HEXP(0, 0, 31, 30, 0);
        d.f(hx, d.rg([[0, '#F2FFFD'], [.5, CORE], [1, '#16A49E']], .4, .35, .7));
        for (let i = 0; i < 6; i++) { const a0 = i * TAU / 6, a1 = a0 + TAU / 6; d.f(PG([0, 0, Math.cos(a0) * 31, Math.sin(a0) * 30, Math.cos(a1) * 31, Math.sin(a1) * 30]), i % 2 ? '#FFFFFF' : '#0E6F72', `opacity="${i % 2 ? .22 : .16}"`); }
        d.s(hx, '#0F6F72', 2);
    });
    S.crys = N('crys', (d) => {
        d.glow(0, -20, 54, 40, '#5BF0B0', .45);
        [[-26, 6, -.62, .78], [-13, 0, -.3, 1], [0, -2, 0, 1.24], [14, 0, .32, .96], [27, 6, .64, .74]].forEach(([x, y, r, s]) => {
            const out = TR(PG([0, -38, 12, -14, 9, 12, -9, 12, -12, -14]), x, y, r, s);
            d.f(out, d.lg([[0, '#C8FFE8'], [.5, EMER], [1, '#14936A']]));
            d.f(TR(PG([0, -38, 12, -14, 9, 12, 0, 12]), x, y, r, s), '#0D6B4C', 'opacity=".3"');
            d.f(TR(PG([0, -38, -12, -14, -4, -12]), x, y, r, s), '#FFFFFF', 'opacity=".55"');
            d.s(out, '#0F5A3A', 2);
        });
    });
    S.head = N('head', (d) => {
        d.c(PG([-50, -300, -55, -354, -22, -378, 46, -376, 72, -350, 71, -298, 42, -272, -30, -272]), ST1, {
            d: 7, l: 3.6, rim: 1.8, inner: (q) => {
                q.f(PG([-55, -354, -22, -378, 46, -376, 72, -350, 60, -344, -44, -344]), lit(ST1, .3), 'opacity=".75"');
                q.s('M -55 -354 L -44 -344 L 60 -344 L 72 -350', dk(ST1, .3), 1.8);
                q.f(PG([-34, -340, 58, -340, 56, -296, 34, -282, -24, -282, -36, -298]), dk(ST1, .1));
                q.s('M -50 -300 L -36 -298 M 71 -298 L 56 -296 M -30 -272 L -24 -282 M 42 -272 L 34 -282', dk(ST1, .28), 1.6);
                crack(q, 40, -370, .8);
            }
        });
        d.glow(-20, -304, 9, 6, '#FFB1C8', .6); d.glow(54, -304, 9, 6, '#FFB1C8', .6);
    });
    S.eye = N('eye', (d) => bossEye(d, 9, 12, ['#B8FFF4', '#3FE6D2', '#14A39E'], '#0F5F64', { socket: '#2C4560', white: '#E9FFFB', iris: .7 }));
    S.eyeH = N('eyeH', (d) => happyArc(d, 9, '#0F6F72'));
    return S;
}
function boss1(g, P) {
    const lx = AR.A.lx < 0 ? -1 : 1, S = bossSprites(1, lx);
    if (!S.ready()) return OLD.BOSS[1](g, P);
    const t = P.t, beat = P.beat || 0, h = P.hand || { x: 0, y: 0 }, rage = P.rage || 0;
    // Gương Thử Số
    g.save(); g.translate(-176, -300 + Math.sin(t * 1.3) * 6); g.rotate(Math.sin(t * .7) * .12);
    D(g, S.mirror);
    g.save(); g.beginPath(); g.arc(0, 0, 37, 0, TAU); g.clip(); g.globalAlpha *= .5; g.rotate(.6); g.fillStyle = '#fff'; g.fillRect(-100 + ((t * 34) % 160), -60, 14, 120); g.restore();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + t * .3; AR.glyph(g, ['+', 'x', '=', '−'][i % 4], Math.cos(a) * 46, Math.sin(a) * 46, 9, '#E2FFFB', '#3f7f8a'); }
    if (P.coreText) AR.glyph(g, P.coreText, 0, 1, P.coreText.length > 6 ? 13 : 16, '#14506a', null, '700 ');
    g.restore();
    // tay sau
    const handFx = (x, y, s) => { g.save(); g.translate(x, y); g.scale(s, s); glow(g, 0, 0, 56, '#4FF0D0', .3 + rage * .4, true); g.beginPath(); g.ellipse(0, 36, 34, 8, 0, 0, TAU); g.lineWidth = 2.4; g.strokeStyle = 'rgba(79,240,208,.75)'; g.stroke(); g.beginPath(); g.ellipse(0, 44, 25, 6, 0, 0, TAU); g.lineWidth = 1.5; g.strokeStyle = 'rgba(156,255,240,.55)'; g.stroke(); D(g, S.hand); g.restore(); };
    handFx(-138, -164 + Math.sin(t * 1.6 + 1) * 7, .88);
    D(g, S.legs); D(g, S.torso);
    DP(g, S.fl1, -96, -270, (P.sA || 0) - .15); DP(g, S.fl2, -66, -286, (P.sC || 0) * .8 + .1, .8); DP(g, S.fl3, 80, -294, (P.sB || 0) + .08); DP(g, S.fl4, 110, -276, (P.sA || 0) * .7 + .25, .85);
    // lõi pha lê ngực: đập nhịp tim + tia năng lượng nhỏ
    const cx = 8, cy = -188;
    glow(g, cx, cy, 74 + beat * 26, '#4FF0D0', .5 + beat * .3);
    g.save(); g.translate(cx, cy); g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + t * .5, r0 = 46, r1 = 56 + beat * 10 + Math.sin(t * 4 + i) * 3; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.lineWidth = 2.6; g.strokeStyle = 'rgba(160,255,240,' + (.5 + beat * .4) + ')'; g.stroke(); }
    g.restore();
    DP(g, S.core, cx, cy, 0, 1 + beat * .06);
    AR.glyph(g, 'x', cx, cy - 3, 34, '#ffffff', '#0f8a8a', 'italic 700 ');
    DP(g, S.crys, 14, -374, Math.sin(t * .9) * .03);
    D(g, S.head);
    if (P.dizzy) { dizzyX(g, -2, -320, 8); dizzyX(g, 36, -320, 8); dizzyStars(g, 12, -400, t, 58); }
    else {
        if (P.freed <= .5) { glow(g, -2, -320, 20, '#4FF0D0', .5); glow(g, 36, -320, 20, '#4FF0D0', .5); }
        eyeAt(g, S, 'eye', -2, -320, P); eyeAt(g, S, 'eye', 36, -320, P);
        cline(g, [-14, -340 + (rage ? 4 : 0), 8, -336], '#5f7690', 4.4); cline(g, [26, -336, 48, -340 + (rage ? 4 : 0)], '#5f7690', 4.4);
        ccurve(g, 6, -295, 17, P.freed > .5 ? -284 : -291, 28, -295, '#0f6f72', 3);
    }
    handFx(142 + h.x, -150 + h.y + Math.sin(t * 1.6) * 7, 1);
}

/* ---------- Ải 2: PHÁP SƯ HỖN LOẠN — mũ quá khổ che một mắt, áo choàng oải hương nếp vải, trang sách bay, lọ thuốc ---------- */
const LAV = '#B49BF2', LAVD = '#9A7DE8', CREAM = '#FFF3E4', HATP = '#6C49DE';
function mageSprites(lx) {
    const S = {}, N = (n, fn) => B(2, n, lx, fn);
    S.page = N('page', (d) => {
        d.glow(0, 0, 40, 44, '#E7D2FF', .5);
        d.c('M -19 -25 Q 0 -30 19 -23 Q 22 0 20 23 Q 0 18 -17 25 Q -21 0 -19 -25 Z', '#FFFBEF', { d: 2.4, l: 1.4, lw: 1.8, ink: '#8B6BB8', inner: (q) => { for (let k = 0; k < 4; k++) q.s(`M -12 ${-16 + k * 8} Q 0 ${-18 + k * 8} 12 ${-15 + k * 8 - (k % 2) * 1}`, '#C3A9EE', 1.6); q.f('M 19 -23 Q 22 0 20 23 L 14 20 Q 16 0 13 -21 Z', '#E9DCC8', 'opacity=".7"'); } });
    });
    S.robe = N('robe', (d) => {
        const robe = 'M -40 -214 Q -98 -110 -116 -8 Q -86 6 -58 -4 Q -30 8 0 0 Q 30 10 60 -2 Q 92 6 122 -8 Q 100 -112 40 -214 Z';
        d.c(robe, LAV, {
            d: 8, l: 4, rim: 2, rad: true, inner: (q) => {
                [['M -24 -200 Q -56 -110 -84 -4', .28], ['M -6 -196 Q -20 -100 -30 2', .22], ['M 18 -196 Q 28 -100 30 4', .22], ['M 34 -200 Q 70 -110 94 -2', .26]].forEach(([p, k]) => q.s(p, dk(LAV, k), 2.4));
                q.f('M -20 -190 Q -50 -100 -70 -6 Q -50 -2 -40 -4 Q -30 -100 -14 -188 Z', dk(LAV, .14), 'opacity=".55"');
                q.f('M 30 -190 Q 64 -100 80 -4 Q 70 -2 60 -2 Q 46 -100 24 -190 Z', lit(LAV, .3), 'opacity=".5"');
                q.s('M -114 -10 Q -86 4 -58 -6 Q -30 6 0 -2 Q 30 8 60 -4 Q 92 4 120 -10', '#F6C445', 3.6);
                [[-64, -60], [-24, -112], [32, -42], [70, -100], [-78, -150], [10, -168], [84, -32], [-36, -26], [44, -150]].forEach(([x, y], i) => q.f(STAR(x, y, 7, 3, 5, i * .4), '#FFD84A'));
            }
        });
        d.c('M -76 -124 Q 6 -104 84 -124 L 86 -108 Q 6 -88 -78 -108 Z', '#5F43C4', { d: 2, l: 1.2, lw: 2 });
        d.c('M 2 -120 Q 14 -118 16 -108 Q 14 -98 2 -98 Q 10 -104 10 -110 Q 8 -116 2 -120 Z', '#FFD84A', { d: 1, l: .8, lw: 1.4 });
        // cổ áo lông trắng mềm
        for (let i = 0; i < 7; i++) { const a = Math.PI * (1.05 + i / 6 * .9); d.c(E(Math.cos(a) * 52, -206 - Math.sin(a) * 14 + 4, 17.5, 16), '#FFFFFF', { rad: true, d: 2.4, l: 1.2, lw: 1.8, ink: '#7E73B8' }); }
    });
    const potion = (c) => (d) => {
        d.s('M 0 0 L 0 10', '#C9A44A', 2);
        d.c(R(-4.2, 8, 8.4, 8, 2), '#C98A5A', { d: 1, l: .6, lw: 1.2 });
        const fl = 'M -5 15 Q -16 26 -11 35 Q 0 41 11 35 Q 16 26 5 15 Z';
        d.f(fl, '#EAF8FF', 'opacity=".9"');
        d.clip(fl, (q) => { q.f(R(-18, 23, 36, 22, 2), q.lg([[0, lit(c, .35)], [1, c]])); q.s('M -16 23.5 Q 0 21 16 23.5', lit(c, .6), 1.6); });
        d.s(fl, '#5A72A8', 1.8);
        d.f('M -7 21 Q -10 27 -7 31', 'none'); d.s('M -7 21 Q -10 27 -7 31', '#FFFFFF', 1.8, 'opacity=".85"');
    };
    S.p1 = N('p1', potion('#5BE37D')); S.p2 = N('p2', potion('#FF9E87')); S.p3 = N('p3', potion('#F7E35A'));
    S.arm = N('arm', (d) => {
        d.c('M -15 -6 Q 12 28 6 54 L -22 52 Q -24 20 -15 -6 Z', LAV, { d: 3, l: 2, rim: 1.4, inner: (q) => { q.s('M -6 4 Q 4 28 0 50', dk(LAV, .25), 1.8); q.s('M -22 50 L 6 52', '#F6C445', 2.6); } });
    });
    S.wand = N('wand', (d) => { d.c(R(-3.2, -62, 6.4, 68, 3.2), '#8A5A3A', { d: 1.2, l: .8, lw: 1.6, inner: (q) => q.s('M -2 -56 L -2 0', lit('#8A5A3A', .4), 1) }); d.c(STAR(0, -66, 12, 5.2), '#FFE27A', { rad: true, d: 1.6, l: 1, lw: 1.8 }); });
    S.mitten = N('mitt', (d) => d.c(E(0, 0, 9.5, 9), CREAM, { rad: true, d: 2, l: 1, lw: 1.8 }));
    S.head = N('head', (d) => {
        d.c('M -58 -268 L -52 -320 L -22 -298 Z', CREAM, { d: 2, l: 1.4, inner: (q) => q.f('M -50 -276 L -48 -306 L -32 -294 Z', '#FFC6D9') });
        d.c('M 58 -270 L 55 -322 L 26 -300 Z', CREAM, { d: 2, l: 1.4, inner: (q) => q.f('M 50 -278 L 50 -308 L 34 -296 Z', '#FFC6D9') });
        d.c(SM([-64, -250, -82, -236, -66, -222, -54, -238]), CREAM, { d: 1.6, l: 1 });
        d.c(SM([64, -250, 82, -236, 66, -222, 54, -238]), CREAM, { d: 1.6, l: 1 });
        d.c(E(0, -262, 62, 52), CREAM, { rad: true, d: 4.4, l: 2.6, rim: 1.6 });
        d.glow(42, -238, 9, 6.5, '#FF9FC4', .6); d.glow(-34, -240, 9, 6.5, '#FF9FC4', .6);
        d.f('M 6 -246 L 14 -246 L 10 -240 Z', '#FF8FA3');
        [[30, -244, 58, -250], [30, -238, 58, -234], [-14, -244, -40, -250]].forEach(w => d.s(`M ${w[0]} ${w[1]} L ${w[2]} ${w[3]}`, '#B8977A', 1.4));
    });
    S.eye = N('eye', (d) => bossEye(d, 12, 14, ['#FFE9A0', '#FFC23A', '#E07C10'], '#7A3A08', { iris: .82 }));
    S.eyeH = N('eyeH', (d) => happyArc(d, 10, '#7A3A08'));
    // mũ quá khổ: thân mũ (gấp nếp) + chóp lò xo + vành
    S.hatBrimB = N('hbB', (d) => d.c(EH(4, 8, 98, 20, true), HATP, { d: 2, l: 2, lw: 2.2, fill: d.lg([[0, lit(HATP, .18)], [1, HATP]]) }));
    S.hatCone = N('hcone', (d) => {
        d.c('M -60 8 Q -44 -40 -20 -86 Q -6 -102 12 -96 Q 30 -40 62 8 Q 0 18 -60 8 Z', HATP, {
            d: 7, l: 4, rim: 2, gx: .4, inner: (q) => {
                q.s('M -34 -40 Q -20 -34 -10 -42', dk(HATP, .3), 2.2); q.s('M 14 -60 Q 24 -54 30 -62', dk(HATP, .3), 2); q.s('M -44 -12 Q -30 -4 -18 -12', dk(HATP, .3), 2); q.s('M 24 -24 Q 36 -18 44 -26', dk(HATP, .3), 2);
                q.s('M -16 -84 Q -26 -50 -42 -6', lit(HATP, .4), 3, 'opacity=".5"');
            }
        });
        d.c('M -56 -4 Q 0 -22 58 -4 L 60 8 Q 0 -8 -58 8 Z', '#F6C445', { d: 1.6, l: 1.2, lw: 1.8 });
        d.c(STAR(8, -40, 11, 4.8), '#FFE27A', { rad: true, d: 1.2, l: .8, lw: 1.4 });
    });
    S.hatTip = N('htip', (d) => d.c('M -16 4 Q -10 -22 -18 -40 Q -26 -58 -54 -56 Q -30 -50 -14 -36 Q 0 -20 14 4 Z', HATP, { d: 3, l: 2, rim: 1.2, inner: (q) => q.s('M -10 -14 Q -2 -12 4 -16', dk(HATP, .3), 1.8) }));
    S.hatBrimF = N('hbF', (d) => { d.c(EH(4, 8, 98, 20, false), HATP, { d: 3, l: 1.6, lw: 2.2, fill: d.lg([[0, HATP], [1, dk(HATP, .2)]]) }); d.s('M -93 9 Q -90 27 4 27.6 Q 98 27 101 9', '#B8A0FF', 2.4); });
    return S;
}
function boss2(g, P) {
    const lx = AR.A.lx < 0 ? -1 : 1, S = bossSprites(2, lx);
    if (!S.ready()) return OLD.BOSS[2](g, P);
    const t = P.t, sp = 1 + (P.rage || 0) * 2.2;
    const pages = (front) => {
        for (let i = 0; i < 3; i++) {
            const a = t * .9 * sp + i * TAU / 3, z = Math.sin(a); if ((z > 0) !== front) continue;
            const x = Math.cos(a) * 152, y = -210 + z * 34 + Math.sin(t * 2 + i) * 8, s = .85 + z * .15;
            g.save(); g.translate(x, y); g.rotate(Math.sin(a * 1.3) * .35); g.scale(s * (.75 + .25 * Math.abs(Math.cos(a * 1.7))), s); D(g, S.page); AR.glyph(g, ['x²', '3x', '+'][i], 0, 12, 12, '#7D5AF0', null); g.restore();
        }
    };
    pages(false);
    D(g, S.robe);
    [[S.p1, -46, P.sA || 0], [S.p2, 2, P.sB || 0], [S.p3, 50, P.sC || 0]].forEach(([s, x, a], i) => { DP(g, s, x, -106, a); glow(g, x + Math.sin(a) * -28, -76, 16, ['#5BE37D', '#FFA987', '#F7E35A'][i], .35); });
    g.save(); g.translate(56, -186); g.rotate(-.5 - (P.atk || 0) * 1.1);
    D(g, S.arm);
    g.save(); g.translate(-8, 54); g.rotate(.9); glow(g, 0, -66, 28, '#FFD84A', .8); D(g, S.wand); g.restore();
    DP(g, S.mitten, -8, 54);
    g.restore();
    D(g, S.head);
    if (P.dizzy) { dizzyX(g, 24, -262, 8); dizzyStars(g, 0, -370, t, 72); }
    else {
        if (P.freed <= .5) glow(g, 24, -262, 26, '#FFB627', .45);
        eyeAt(g, S, 'eye', 24, -262, P);
        ccurve(g, -10, -236, 2, -228, 10, -236, '#7a3a08', 2.6); ccurve(g, 10, -236, 18, -228, 26, -236, '#7a3a08', 2.6);
    }
    g.save(); g.translate(-6, -300); g.rotate(-.22);
    D(g, S.hatBrimB);
    g.save(); g.translate(-4, -92); g.rotate((P.sB || 0) * .5); D(g, S.hatTip); g.restore();
    D(g, S.hatCone); D(g, S.hatBrimF);
    g.restore();
    pages(true);
}

/* ---------- Bộ hình 3 (Màn 4): KỴ SĨ GƯƠNG ĐẢO CHIỀU — giáp bạc–thiên thanh, mũ cánh, áo choàng hai mặt (+/−), khiên gương, kiếm sáng ---------- */
const SIL = '#E4ECF7', SKYB = '#7EC8F5', CAPO = '#3F8EF0', CAPI = '#FF8A6B';
function knightSprites(lx) {
    const S = {}, N = (n, fn) => B(3, n, lx, fn);
    S.capeIn = N('capeIn', (d) => d.c('M -4 0 Q -70 80 -98 220 Q -66 236 -36 224 Q -8 238 20 214 Q 10 100 40 0 Z', CAPI, { d: 5, l: 2.4, inner: (q) => { q.s('M 4 10 Q -30 110 -40 220', dk(CAPI, .22), 2.2); q.f(R(-62, 164, 30, 9, 4), '#FFF2EA'); } }));
    S.capeOut = N('capeOut', (d) => d.c('M 0 0 Q -52 70 -72 196 Q -50 210 -28 200 Q -4 214 28 196 Q 16 96 42 0 Z', CAPO, {
        d: 6, l: 3, rim: 1.8, inner: (q) => { q.s('M 10 8 Q -20 100 -30 200', dk(CAPO, .25), 2.2); q.s('M 26 8 Q 10 100 8 196', dk(CAPO, .2), 1.8); q.s('M -72 194 Q -50 208 -28 198 Q -4 212 28 194', '#F6C445', 3.2); q.f(PLUS(-14, 120, 15, 4.5), '#FFFFFF'); q.s(PLUS(-14, 120, 15, 4.5), '#1A4FA8', 1.6); }
    }));
    S.sword = N('sword', (d) => {
        d.glow(0, -110, 60, 110, '#A8ECFF', .55);
        d.f('M -16 -20 L -18 -170 Q 0 -212 18 -170 L 16 -20 Z', d.lg([[0, '#FFFFFF'], [.5, '#E6FBFF'], [1, '#9FE2FF']], 0, 0, 1, 0));
        d.f('M 0 -24 L 0 -196 Q 10 -180 14 -160 L 12 -24 Z', '#B9EEFF', 'opacity=".6"');
        d.s('M -16 -20 L -18 -170 Q 0 -212 18 -170 L 16 -20 Z', '#2A7AB0', 2.2);
        d.s('M 0 -28 L 0 -184', '#7FD8FF', 3);
        d.c(R(-31, -27, 62, 11.5, 5), '#F6C445', { d: 1.6, l: 1, lw: 1.8 });
        d.c(E(0, -21, 5.5, 5.5), '#4FA8FF', { rad: true, d: 0, l: 0, lw: 1.4 });
        d.c(R(-6, -16, 12, 34, 5), '#4B6AB8', { d: 1.4, l: .8, lw: 1.6, inner: (q) => q.s('M -6 -8 L 6 -4 M -6 2 L 6 6 M -6 12 L 6 16', '#2E4A92', 1.4) });
        d.c(E(0, -2, 11.5, 11.5), SIL, { rad: true, d: 2, l: 1.2 });
    });
    S.legs = N('legs', (d) => {
        [[-58, -96, 44], [10, -96, 46]].forEach(([x, y, w]) => {
            d.c(R(x, y, w, 98, 16), SIL, { d: 4, l: 2, rim: 1.4, inner: (q) => { q.s(`M ${x + 4} ${y + 40} Q ${x + w / 2} ${y + 46} ${x + w - 4} ${y + 40}`, dk(SIL, .25), 1.8); q.f(E(x + w / 2, y + 42, w * .26, 9), lit(SKYB, .2)); } });
            d.c(R(x - 4, -22, w + 8, 24, 10), SKYB, { d: 2, l: 1.4, inner: (q) => q.s(`M ${x} -14 L ${x + w + 2} -14`, lit(SKYB, .5), 1.4) });
        });
    });
    S.torso = N('torso', (d) => {
        d.c(SM([-80, -110, -84, -196, -40, -244, 44, -246, 88, -196, 84, -108, 40, -86, -40, -86]), SIL, {
            d: 8, l: 4, rim: 2.2, rad: true, inner: (q) => {
                q.f(SM([-50, -116, -52, -180, 0, -214, 52, -180, 50, -116, 0, -98]), q.lg([[0, lit(SKYB, .3)], [1, SKYB]]));
                q.s(SM([-50, -116, -52, -180, 0, -214, 52, -180, 50, -116, 0, -98]), dk(SKYB, .35), 1.8);
                q.f('M -40 -200 L -20 -214 L -10 -150 L -34 -130 Z', '#FFFFFF', 'opacity=".35"');
                q.f(PLUS(-2, -168, 16, 4.6), '#FFFFFF'); q.s(PLUS(-2, -168, 16, 4.6), '#1A5A9A', 1.6);
                q.f(R(-18, -136, 36, 8, 3), '#FFFFFF'); q.s(R(-18, -136, 36, 8, 3), '#1A5A9A', 1.6);
                q.s('M -80 -110 Q 0 -80 84 -108', '#F6C445', 3);
            }
        });
        [[-70, -228, -.3], [74, -226, .3]].forEach(([x, y, r]) => d.c(E(x, y, 34, 24, r), SIL, { rad: true, d: 3, l: 2, rim: 1.4, inner: (q) => { q.s(TR('M -28 6 Q 0 16 28 6', x, y, r), '#F6C445', 2.6); q.s(TR('M -20 -6 Q 0 0 20 -6', x, y, r), dk(SIL, .25), 1.6); } }));
    });
    S.wing = N('wing', (d) => {
        [[0, .82, '#EEF4FF'], [8, 1, '#FFFFFF']].forEach(([dy, s, c]) => d.c(TR('M 0 0 Q 30 -42 68 -46 Q 52 -32 60 -24 Q 42 -20 50 -10 Q 26 -4 0 8 Z', 0, dy * -.2, 0, s), c, { d: 2, l: 1.4, lw: 1.8, ink: '#5A78A8', inner: (q) => { q.s(TR('M 6 0 Q 30 -26 56 -34', 0, 0, 0, s), '#B8C8E2', 1.2); q.s(TR('M 6 3 Q 28 -10 46 -14', 0, 0, 0, s), '#B8C8E2', 1.2); } }));
    });
    S.helm = N('helm', (d) => {
        d.c(SM([-60, -264, -64, -330, -20, -372, 36, -372, 72, -330, 70, -262, 0, -246]), SIL, { d: 6, l: 4, rim: 2, rad: true, inner: (q) => { q.s('M 4 -372 L 4 -336', dk(SIL, .25), 2); q.f('M -40 -350 Q -24 -368 -4 -366 L -6 -344 Q -28 -342 -40 -330 Z', '#FFFFFF', 'opacity=".5"'); } });
        d.c(R(-40, -330, 88, 70, 28), '#FFE6D5', { rad: true, d: 3, l: 1.6, ink: '#9A5A3A' });
        d.glow(-26, -282, 8, 6, '#FF9FB4', .55); d.glow(40, -282, 8, 6, '#FF9FB4', .55);
        d.c('M -46 -330 Q 4 -351 54 -330 L 52 -317 Q 4 -337 -44 -317 Z', SKYB, { d: 1.6, l: 1, lw: 2 });
    });
    S.eye = N('eye', (d) => bossEye(d, 7.5, 10, ['#9FD8FF', '#2B7BE0', '#1A4FA8'], '#123A6A', { iris: .86 }));
    S.eyeH = N('eyeH', (d) => happyArc(d, 8, '#1A3F7A'));
    S.shield = N('shield', (d) => {
        d.glow(0, 0, 100, 104, '#B9F0FF', .45);
        d.c(HEXP(0, 0, 64, 78, Math.PI / 6), SIL, { d: 4, l: 2, rim: 1.6, inner: (q) => q.s(HEXP(0, 0, 58, 71, Math.PI / 6), '#F6C445', 2.4) });
        const gl = HEXP(0, 0, 54, 66, Math.PI / 6);
        d.f(gl, d.lg([[0, '#F4FDFF'], [.5, '#A9E6FF'], [1, '#62BCEE']], 0, 0, 1, 1));
        d.f('M -46 -32 L 0 -60 L 0 0 L -46 30 Z', '#FFFFFF', 'opacity=".25"');
        d.f(PLUS(-18, 4, 12, 3.6), '#2F7AC0'); d.f(R(10, 0.5, 24, 7, 2.5), '#E0663F');
        d.s(gl, '#2B6A9A', 1.8);
    });
    return S;
}
function boss3(g, P) {
    const lx = AR.A.lx < 0 ? -1 : 1, S = bossSprites(3, lx);
    if (!S.ready()) return OLD.BOSS[3](g, P);
    const t = P.t, ca = P.sA || 0, flip = Math.sin(t * 1.4) * .5 + ca, rage = P.rage || 0;
    g.save(); g.translate(-30, -236); g.rotate(.25 + ca * .6);
    g.save(); g.rotate(flip * .08); D(g, S.capeIn); AR.glyph(g, '−', -44 - flip * 8, 170, 40, '#FFF2EA', '#b2462a', '700 '); g.restore();
    g.rotate(-flip * .05); D(g, S.capeOut);
    g.restore();
    g.save(); g.translate(-46, -190); g.rotate(-.5 + (P.atk || 0) * 2.2); D(g, S.sword); g.restore();
    D(g, S.legs); D(g, S.torso);
    DP(g, S.wing, -58, -318, -.3 + Math.sin(t * 6) * .08 + (P.sC || 0) * .3, -1, 1);
    D(g, S.helm);
    if (P.dizzy) { dizzyX(g, -12, -298, 7); dizzyX(g, 26, -298, 7); dizzyStars(g, 4, -394, t, 62); }
    else {
        eyeAt(g, S, 'eye', -12, -298, P); eyeAt(g, S, 'eye', 26, -298, P);
        cline(g, [-24, -316 + (rage ? 3 : 0), -4, -312], '#8a5a3a', 3); cline(g, [16, -312, 36, -316 + (rage ? 3 : 0)], '#8a5a3a', 3);
        ccurve(g, 0, -278, 8, P.freed > .5 ? -270 : -275, 16, -278, '#8a3a22', 2.6);
    }
    DP(g, S.wing, 66, -318, -.3 + Math.sin(t * 6 + .4) * .08 + (P.sC || 0) * .3);
    g.save(); g.translate(96, -176); g.rotate(-.08 + Math.sin(t * 1.2) * .05);
    D(g, S.shield);
    g.save(); g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * TAU / 6; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 54, Math.sin(a) * 66); } g.closePath(); g.clip();
    g.rotate(.5); g.globalAlpha *= .7; g.fillStyle = '#fff'; const sx = -110 + ((t * 70) % 220); g.fillRect(sx, -100, 16, 200); g.globalAlpha *= .55; g.fillRect(sx + 22, -100, 6, 200); g.restore();
    g.restore();
}

/* ---------- Bộ hình 4 (Màn 5): THỦ LĨNH LÒ LUYỆN GIẢ KIM — rồng con thợ rèn, kính bảo hộ, tạp dề túi bánh răng, bình sủi bọt, búa pha lê ---------- */
const APRI = '#FFB36C', BELLY = '#FFF0C8', APRON = '#A8653A', BRASS = '#E2AE45';
function smithSprites(lx) {
    const S = {}, N = (n, fn) => B(4, n, lx, fn);
    S.tail = N('tail', (d) => {
        d.c('M 0 -20 Q -80 -10 -112 -72 Q -84 -20 0 14 Z', APRI, { d: 3, l: 2, rim: 1.4, inner: (q) => q.s('M -10 -2 Q -60 -10 -96 -56', dk(APRI, .2), 1.6) });
        [[-40, -12], [-70, -28], [-94, -50]].forEach(([x, y], i) => d.c(TR(PG([-6, 0, 0, -12, 6, 0]), x, y - 4, -.5 - i * .25), BELLY, { d: 1, l: .6, lw: 1.4 }));
        d.c(PG([-106, -68, -134, -92, -114, -60, -130, -48]), BELLY, { d: 1.4, l: 1 });
    });
    S.flask = N('flask', (d) => {
        d.c(R(-8, -64, 16, 18, 5), BRASS, { d: 1.4, l: 1, lw: 1.8 });
        const fl = 'M -10 -48 L 10 -48 Q 46 -20 40 20 Q 0 44 -40 20 Q -46 -20 -10 -48 Z';
        d.f(fl, '#E6FAFF', 'opacity=".85"');
        d.clip(fl, (q) => { q.f(R(-50, -14, 100, 70, 4), q.lg([[0, '#86F7EA'], [1, '#18B4AC']])); q.s('M -44 -13 Q 0 -19 44 -13', '#D6FFFA', 2); });
        d.s('M -26 -20 Q -32 0 -26 14', '#FFFFFF', 3, 'opacity=".8"');
        d.s(fl, '#3A6A8A', 2);
    });
    S.wing = N('wing', (d) => d.c('M 0 0 Q -30 -72 -78 -66 Q -60 -44 -68 -30 Q -46 -30 -48 -14 Q -24 -12 0 10 Z', '#FF8F5A', { d: 2.4, l: 1.4, rim: 1.2, inner: (q) => { q.s('M -4 2 Q -40 -40 -74 -62', dk('#FF8F5A', .3), 1.8); q.s('M -4 4 Q -36 -24 -62 -30', dk('#FF8F5A', .3), 1.6); } }));
    S.body = N('body', (d) => {
        [[-64, -70, 50], [14, -70, 52]].forEach(([x, y, w]) => { d.c(R(x, y, w, 72, 22), APRI, { d: 4, l: 2, rim: 1.2 }); [0, 14, 28].forEach(k => d.c(E(x + 9 + k * (w / 52), -3, 5, 4.5), BELLY, { rad: true, d: 1, l: 0, lw: 1.4 })); });
        d.c(SM([-90, -110, -88, -200, -30, -246, 44, -246, 94, -196, 96, -104, 60, -54, -60, -54]), APRI, { d: 9, l: 4, rim: 2, rad: true });
        d.c(SM([-46, -100, -44, -190, 8, -210, 56, -186, 56, -100, 6, -70]), BELLY, { d: 4, l: 2, rad: true, inner: (q) => { for (let k = 0; k < 6; k++) q.s(`M -40 ${-184 + k * 18} Q 6 ${-176 + k * 18} 54 ${-184 + k * 18}`, dk(BELLY, .14), 1.4); } });
        // tạp dề da nâu có đường chỉ + túi đựng bánh răng
        d.s('M -56 -176 L -84 -222 M 60 -176 L 82 -222', '#7A3F18', 5);
        d.c('M -56 -176 L 60 -176 Q 76 -110 66 -58 Q 4 -44 -62 -58 Q -72 -110 -56 -176 Z', APRON, { d: 5, l: 2.4, rim: 1.4, inner: (q) => { q.s('M -50 -170 L 54 -170 Q 69 -110 60 -64 Q 4 -52 -56 -64 Q -66 -110 -50 -170 Z', lit(APRON, .4), 1.2, 'stroke-dasharray="4 3"'); q.f('M -30 -160 Q -40 -110 -36 -70 L -46 -70 Q -52 -110 -44 -160 Z', '#FFFFFF', 'opacity=".12"'); } });
        d.c(R(-26, -122, 52, 38, 8), lit(APRON, .18), { d: 2, l: 1.4, inner: (q) => q.s('M -22 -112 L 22 -112', dk(APRON, .25), 1.6) });
    });
    S.gear = N('gear', (d) => {
        let p = ''; const n = 10; for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, r = i % 2 ? 11 : 15, a2 = a + Math.PI / n * .55; p += (i ? ' L ' : 'M ') + P2(Math.cos(a) * r, Math.sin(a) * r) + ' L ' + P2(Math.cos(a2) * r, Math.sin(a2) * r); } p += ' Z';
        d.c(p, '#F7C948', { d: 2, l: 1.2, lw: 1.6, rad: true });
        d.c(E(0, 0, 4.2, 4.2), APRON, { d: 0, l: 0, lw: 1.2 });
    });
    S.head = N('head', (d) => {
        d.c(PG([-44, -334, -62, -384, -28, -346]), BELLY, { d: 1.6, l: 1, inner: (q) => q.s('M -52 -366 L -40 -350', dk(BELLY, .2), 1.2) });
        d.c(PG([20, -342, 30, -392, 46, -338]), BELLY, { d: 1.6, l: 1, inner: (q) => q.s('M 30 -380 L 34 -354', dk(BELLY, .2), 1.2) });
        d.c(SM([-74, -280, -66, -340, -6, -364, 52, -350, 78, -306, 112, -290, 108, -250, 60, -232, -50, -236]), APRI, { d: 6, l: 3.5, rim: 1.8, rad: true });
        d.c(E(82, -268, 30, 22), BELLY, { rad: true, d: 2.6, l: 1.4 });
        d.f(E(92, -276, 3, 2.2), '#7A3410'); d.f(E(104, -272, 3, 2.2), '#7A3410');
        d.glow(-14, -272, 11, 8, '#FF8F8F', .55);
    });
    S.eye = N('eye', (d) => bossEye(d, 11, 12.5, ['#FFD27A', '#E8860C', '#9A4A08'], '#5A2408', { iris: .7 }));
    S.eyeH = N('eyeH', (d) => happyArc(d, 10, '#5A2408'));
    S.goggles = N('gog', (d) => {
        d.c('M -66 -324 Q 0 -357 70 -334 L 70 -322 Q 0 -345 -66 -312 Z', '#7A4A28', { d: 1.4, l: 1, lw: 1.8 });
        [[-4, -338], [40, -340]].forEach(([x, y]) => {
            d.c(E(x, y, 16.5, 16.5), BRASS, { rad: true, d: 2, l: 1.4, inner: (q) => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6; q.f(E(x + Math.cos(a) * 14, y + Math.sin(a) * 14, 1.4, 1.4), dk(BRASS, .35)); } } });
            d.f(E(x, y, 11, 11), d.lg([[0, '#D9FFFA'], [.6, '#5FD2D0'], [1, '#2C9EA6']], 0, 0, 1, 1));
            d.f(E(x - 4, y - 4, 3.2, 3.2), '#FFFFFF'); d.s(E(x, y, 11, 11), '#22706E', 1.4);
        });
    });
    S.arm = N('arm', (d) => d.c(R(-13, -6, 26, 52, 13), APRI, { d: 3, l: 2, rim: 1.2 }));
    S.hammer = N('ham', (d) => {
        d.c(R(-5, -96, 10, 110, 5), '#C98E55', { d: 2, l: 1.2, inner: (q) => { for (let y = -88; y < 10; y += 14) q.s(`M -5 ${y} L 5 ${y + 4}`, '#8A5A2A', 1.4); } });
        d.c(R(-33, -123, 66, 41, 12), BRASS, { d: 3, l: 2, rim: 1.4, inner: (q) => { q.s('M -33 -112 L 33 -112 M -33 -92 L 33 -92', dk(BRASS, .3), 1.6); } });
        d.c(PG([-14, -128, 0, -148, 14, -128, 10, -110, -10, -110]), '#FFE680', { d: 2, l: 1.6, inner: (q) => q.f(PG([-14, -128, 0, -148, 0, -110, -10, -110]), '#FFFFFF', 'opacity=".4"') });
    });
    S.fist = N('fist', (d) => d.c(E(0, 0, 13, 13), APRI, { rad: true, d: 2, l: 1.2 }));
    return S;
}
function boss4(g, P) {
    const lx = AR.A.lx < 0 ? -1 : 1, S = bossSprites(4, lx);
    if (!S.ready()) return OLD.BOSS[4](g, P);
    const t = P.t, rage = P.rage || 0;
    DP(g, S.tail, -70, -60, (P.sC || 0) * .4 + Math.sin(t * 1.5) * .08);
    g.save(); g.translate(-78, -230); D(g, S.flask);
    for (let i = 0; i < 7; i++) { const ph = (t * .6 + i * .37) % 1; AR.dot(g, -24 + (i * 13) % 48 + Math.sin(t * 3 + i) * 3, 30 - ph * 44, 1.8 + (i % 3), 'rgba(255,255,255,' + (.85 - ph * .5) + ')'); }
    glow(g, 0, 6, 46, '#3FE0D0', .35); g.restore();
    DP(g, S.wing, -40, -230, -.3 + Math.sin(t * 2.4) * .12);
    D(g, S.body);
    DP(g, S.gear, 22, -128, t * .8);
    D(g, S.head);
    if (P.dizzy) { dizzyX(g, 6, -296, 9); dizzyX(g, 46, -300, 8); dizzyStars(g, 10, -404, t, 62); }
    else {
        eyeAt(g, S, 'eye', 6, -296, P); eyeAt(g, S, 'eye', 46, -300, P, .92);
        cline(g, [-6, -318 + (rage ? 3 : 0), 16, -314], '#9a4a1a', 3.4); cline(g, [36, -318, 56, -322 + (rage ? 3 : 0)], '#9a4a1a', 3.4);
        ccurve(g, 62, -256, 78, -248, 96, -256, '#7a3410', 2.6);
        g.beginPath(); g.moveTo(70, -254); g.lineTo(73, -247); g.lineTo(76, -253.5); g.closePath(); g.fillStyle = '#fff'; g.fill();
    }
    D(g, S.goggles);
    // vệt loé trên tròng kính
    [[-4, -338], [40, -340]].forEach(([x, y], i) => { const k = ((t * .5 + i * .3) % 1.6); if (k < 1) { g.save(); g.beginPath(); g.arc(x, y, 11, 0, TAU); g.clip(); g.globalAlpha *= .8; g.fillStyle = '#fff'; g.translate(x, y); g.rotate(.7); g.fillRect(-20 + k * 40, -16, 4, 32); g.restore(); } });
    g.save(); g.translate(78, -170); g.rotate(-.9 + (P.atk || 0) * 2.3);
    D(g, S.arm);
    g.save(); g.translate(0, 48); g.rotate(1.1);
    glow(g, 0, -102, 56 + Math.sin(t * 7) * 5, '#FFD86B', .7);
    D(g, S.hammer);
    if (Math.random() < .35) star4(g, (Math.random() - .5) * 60, -140 - Math.random() * 30, 4 + Math.random() * 3, '#FFE27A', .9, t * 6);
    g.restore();
    DP(g, S.fist, 0, 48);
    g.restore();
}

/* ---------- Bộ hình 5 (Màn 3): ĐẠI MA VƯƠNG ZERO — áo choàng ngân hà nhiều tầng, cổ áo dựng viền vàng, vương miện 0, 4 ngọc quỹ đạo ---------- */
const ZSKIN = '#F6EDFF', ZHAIR = '#CBB9FF', ZCAPE = '#3A3FB8', ZTUN = '#5B2FB0', GEMS = ['#4FF0D0', '#C4A6FF', '#7EC8F5', '#FF9F43'];
function zeroSprites(lx) {
    const S = {}, N = (n, fn) => B(5, n, lx, fn);
    GEMS.forEach((c, i) => { S['gem' + i] = N('gem' + i, (d) => { const p = PG([0, -17, 12, -5, 8, 14, -8, 14, -12, -5]); d.f(p, d.lg([[0, lit(c, .55)], [.5, c], [1, dk(c, .3)]])); d.f(PG([0, -17, 12, -5, 0, 0, -12, -5]), '#FFFFFF', 'opacity=".45"'); d.f(PG([0, 0, 8, 14, -8, 14]), dk(c, .35), 'opacity=".4"'); d.s(p, dk(c, .5), 1.8); }); });
    S.capeB = N('capeB', (d) => d.c('M -56 0 Q -130 120 -150 246 Q -40 262 70 246 Q 120 120 58 0 Z', '#26287E', { d: 5, l: 2, lw: 2.2 }));
    S.capeF = N('capeF', (d) => {
        const p = 'M -50 0 Q -120 120 -136 236 Q -104 248 -76 238 Q -46 252 -14 240 Q 22 252 60 238 Q 110 120 52 0 Z';
        d.c(p, ZCAPE, {
            fill: d.lg([[0, '#3A3FB8'], [.55, '#6A3FD0'], [1, '#A65BE8']], 0, 0, -.3, 1), d: 6, l: 3, rim: 2, rimCol: '#E3C8FF',
            inner: (q) => {
                [['M -30 10 Q -80 120 -100 236', .3], ['M -6 12 Q -30 120 -40 244', .25], ['M 22 12 Q 30 120 26 244', .25]].forEach(([s, k]) => q.s(s, dk('#5A3AC0', k), 2.4));
                q.f('M -24 16 Q -64 120 -76 236 Q -60 240 -52 238 Q -44 120 -16 16 Z', '#FFFFFF', 'opacity=".08"');
                for (let i = 0; i < 24; i++) { const x = ((i * 53) % 180) - 120, y = ((i * 97) % 230) + 8; q.f(E(x, y, 1.2 + (i % 3) * .7, 1.2 + (i % 3) * .7), '#FFFFFF', `opacity="${.45 + (i % 4) * .14}"`); }
                q.s('M -136 234 Q -104 246 -76 236 Q -46 250 -14 238 Q 22 250 60 236', '#F5C451', 3.2);
            }
        });
    });
    S.legs = N('legs', (d) => {
        d.c(R(-40, -80, 34, 82, 14), ZTUN, { d: 3, l: 1.6 }); d.c(R(8, -80, 34, 82, 14), ZTUN, { d: 3, l: 1.6 });
        d.c(R(-45, -12, 42, 15, 7), '#2A2070', { d: 1.4, l: 1, inner: (q) => q.s('M -42 -6 L -6 -6', '#F5C451', 1.4) });
        d.c(R(5, -12, 44, 15, 7), '#2A2070', { d: 1.4, l: 1, inner: (q) => q.s('M 8 -6 L 46 -6', '#F5C451', 1.4) });
    });
    S.torso = N('torso', (d) => {
        d.c(SM([-62, -84, -66, -180, -36, -230, 40, -230, 70, -180, 66, -84, 0, -66]), ZTUN, { d: 6, l: 3, rim: 1.8, rad: true, inner: (q) => { q.s('M 0 -226 L 0 -74', '#F5C451', 3); q.s('M -50 -100 Q 0 -80 52 -100', '#F5C451', 2.4); q.f('M -40 -200 Q -50 -150 -44 -100 L -34 -100 Q -40 -150 -30 -200 Z', '#FFFFFF', 'opacity=".12"'); } });
        [-200, -170, -140, -110].forEach(y => d.c(E(0, y, 4.2, 4.2), '#FFD86B', { rad: true, d: 0, l: 0, lw: 1.2 }));
        d.c('M -58 -222 Q -74 -282 -44 -304 Q -30 -258 0 -236 Q 30 -258 44 -304 Q 74 -282 58 -222 Z', ZCAPE, { d: 3, l: 2, rim: 1.4, inner: (q) => q.f('M -50 -230 Q -62 -276 -44 -296 Q -36 -264 -20 -246 Z', '#7A6AE0', 'opacity=".5"') });
        d.s('M -58 -222 Q -74 -282 -44 -304 Q -30 -258 0 -236 Q 30 -258 44 -304 Q 74 -282 58 -222', '#F5C451', 3.4);
        d.c(E(0, -232, 7, 6), '#C4A6FF', { rad: true, d: 1, l: .6, lw: 1.4 });
    });
    S.head = N('head', (d) => {
        d.c(SM([-64, -262, -66, -330, -20, -366, 40, -360, 70, -320, 66, -262, 30, -240, -30, -240]), ZHAIR, { d: 4, l: 2, rad: true });
        d.c(E(2, -284, 52, 48), ZSKIN, { rad: true, d: 3.6, l: 2, rim: 1.4 });
        d.glow(-30, -264, 9, 6, '#FF9FD0', .5); d.glow(40, -264, 9, 6, '#FF9FD0', .5);
    });
    S.bangs = N('bangs', (d) => d.c('M -58 -300 Q -50 -352 6 -350 Q 60 -350 64 -300 Q 46 -322 30 -304 Q 24 -331 4 -312 Q -10 -331 -24 -306 Q -40 -322 -58 -300 Z', ZHAIR, { d: 2.6, l: 1.8, rim: 1.2, inner: (q) => { q.s('M -40 -330 Q -10 -344 30 -336', '#FFFFFF', 3.4, 'opacity=".6"'); q.s('M 4 -312 Q 8 -328 2 -344', dk(ZHAIR, .25), 1.4); } }));
    S.eye = N('eye', (d) => bossEye(d, 9, 11, ['#C49BFF', '#7A4AD8', '#3A1A8A'], '#2A1460', { iris: .84 }));
    S.eyeH = N('eyeH', (d) => happyArc(d, 8, '#3A1A7A'));
    S.crown = N('crown', (d) => {
        d.glow(0, 0, 60, 66, '#E9C2FF', .5);
        const ring = E(0, 0, 30, 38) + ' ' + E(0, 0, 17, 25);
        d.f(ring, d.lg([[0, '#FFF0A8'], [.45, '#F5C451'], [1, '#B27BFF']], 0, 0, 1, 1), 'fill-rule="evenodd"');
        d.f(EH(0, 0, 30, 38, true) + ' ' + E(0, 0, 17, 25), '#FFFFFF', 'fill-rule="evenodd" opacity=".22"');
        d.s(E(0, 0, 30, 38), '#6A3AA8', 2); d.s(E(0, 0, 17, 25), '#6A3AA8', 1.6);
        [[0, -38], [-27, -24], [27, -24]].forEach(([x, y]) => d.c(STAR(x, y - 6, 7, 3), '#FFE58A', { rad: true, d: 0, l: 0, lw: 1.2 }));
    });
    S.arm = N('arm', (d) => d.c(R(-12, -8, 24, 52, 12), ZCAPE, { d: 2.4, l: 1.4, rim: 1.2, inner: (q) => q.s('M -12 38 L 12 38', '#F5C451', 2.4) }));
    S.staff = N('staff', (d) => {
        d.c(R(-4.6, -170, 9.2, 200, 4), '#4A3A9A', { d: 2, l: 1.2, inner: (q) => { for (let y = -160; y < 24; y += 22) q.s(`M -5 ${y} L 5 ${y + 6}`, '#F5C451', 1.4); } });
        d.glow(0, -186, 64, 64, '#FFD86B', .5);
        d.f(E(0, -186, 33, 33), '#FFD86B'); d.f(E(0, -186, 27, 27), d.rg([[0, '#3A2C8A'], [1, '#14104A']]));
        d.f(EH(0, -186, 33, 33, true) + ' ' + E(0, -186, 27, 27), '#FFF6C8', 'fill-rule="evenodd" opacity=".5"');
        d.s(E(0, -186, 33, 33), '#9A6A10', 1.6);
    });
    S.hand = N('hand', (d) => d.c(E(0, 0, 11, 11), ZSKIN, { rad: true, d: 2, l: 1 }));
    return S;
}
function boss5(g, P) {
    const lx = AR.A.lx < 0 ? -1 : 1, S = bossSprites(5, lx);
    if (!S.ready()) return OLD.BOSS[5](g, P);
    const t = P.t, sp = 1 + (P.rage || 0) * 3.2, rage = P.rage || 0;
    const gems = (front) => {
        for (let i = 0; i < 4; i++) {
            const a = t * 1.1 * sp + i * TAU / 4, z = Math.sin(a); if ((z > 0) !== front) continue;
            const x = Math.cos(a) * 142, y = -200 + z * 40 - Math.cos(a) * 26, s = .8 + z * .2;
            glow(g, x, y, 34 * s, GEMS[i], .7);
            g.save(); g.translate(x, y); g.rotate(t * 2 + i); g.scale(s, s); D(g, S['gem' + i]); g.restore();
        }
    };
    gems(false);
    g.save(); g.translate(0, -236); g.rotate((P.sA || 0) * .25);
    g.save(); g.rotate((P.sB || 0) * .12); D(g, S.capeB); g.restore();
    D(g, S.capeF);
    for (let i = 0; i < 10; i++) { const x = ((i * 71) % 170) - 112, y = ((i * 43) % 210) + 20, tw = .5 + .5 * Math.sin(t * 3 + i * 1.7); star4(g, x, y, 2.5 + tw * 3, '#fff', .3 + tw * .7, t * .5 + i); }
    g.restore();
    D(g, S.legs); D(g, S.torso); D(g, S.head);
    if (P.dizzy) { dizzyX(g, -14, -282, 7); dizzyX(g, 26, -282, 7); dizzyStars(g, 4, -382, t, 66); }
    else {
        eyeAt(g, S, 'eye', -14, -282, P, .95); eyeAt(g, S, 'eye', 26, -282, P);
        if (P.freed <= .5 && (P.blink || 0) < .5) { star4(g, -16, -285, 4.5, '#fff', .95, t * 1.5); star4(g, 24, -285, 5, '#fff', .95, t * 1.5); }
        cline(g, [-26, -302 + (rage ? 3 : 0), -6, -298], '#6a4ab8', 3); cline(g, [16, -298, 38, -304 + (rage ? 3 : 0)], '#6a4ab8', 3);
        ccurve(g, -2, -258, 10, P.freed > .5 ? -250 : -256, 22, -262, '#6a2a5a', 2.6);
    }
    D(g, S.bangs);
    const cy = -394 + Math.sin(t * 1.8) * 6;
    glow(g, 4, cy, 44, '#FFD86B', .45);
    g.save(); g.translate(4, cy); g.scale(1, 1); D(g, S.crown); star4(g, -14, -20, 7, '#fff', .9, t * 2); g.restore();
    g.save(); g.translate(66, -196); g.rotate(-.35 - (P.atk || 0) * 1.2);
    D(g, S.arm);
    g.save(); g.translate(0, 46); g.rotate(.35 + (P.atk || 0) * 1.2);
    D(g, S.staff);
    g.save(); g.translate(0, -186); g.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + t; g.beginPath(); g.moveTo(Math.cos(a) * 35, Math.sin(a) * 35); g.lineTo(Math.cos(a) * (44 + (i % 2) * 6), Math.sin(a) * (44 + (i % 2) * 6)); g.lineWidth = 2.6; g.strokeStyle = i % 2 ? '#FFE58A' : '#E9B8FF'; g.stroke(); }
    g.restore();
    g.restore();
    DP(g, S.hand, 0, 46);
    g.restore();
    gems(true);
}

const BUILD = { 1: golemSprites, 2: mageSprites, 3: knightSprites, 4: smithSprites, 5: zeroSprites };
function bossSprites(id, lx) {
    lx = lx || -1; const k = id + '|' + lx;
    if (!bossSets.has(k)) bossSets.set(k, setOf(BUILD[id](lx)));
    return bossSets.get(k);
}
const BOSS_NEW = { 1: boss1, 2: boss2, 3: boss3, 4: boss4, 5: boss5 };

/* =====================================================================
   CHÂN DUNG HUD: vẽ lại khi bộ SVG giải mã xong
   ===================================================================== */
function portrait(cv, outfit) {
    const paint = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1), s = cv.clientWidth || 56;
        cv.width = cv.height = Math.round(s * dpr);
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, s, s);
        const bg = g.createLinearGradient(0, 0, 0, s); bg.addColorStop(0, '#CFF3FF'); bg.addColorStop(1, '#FFF4D6'); g.fillStyle = bg; g.fillRect(0, 0, s, s);
        const k = s / 150; g.translate(s * .47, s * 1.62); g.scale(k * 1.15, k * 1.15);
        AR.A.lx = 1; AR.A.lw = 2.4;
        drawHero(g, { t: 0, exp: 'happy', blink: 0 }, outfit);
    };
    paint();
    const H = heroSprites(Object.assign({}, AR.DEFAULT_OUTFIT, outfit || {}), 1);
    if (!H.ready()) whenReady(() => { if (cv.isConnected) paint(); });
}

const whenReady = (fn) => { if (pending <= 0) { fn(); return; } waiters.push(fn); };
const SvgArt = window.SvgArt = {
    Doc, sprite, D, DP, setOf, E, EH, R, PG, SM, OP, STAR, HEXP, SPARK, PLUS, TR, MIRROR, join, mix, lit, dk, ink, QC, QS,
    heroSprites, lumiSprites, bossSprites, drawHero, drawLumi, BOSS: BOSS_NEW, OLD, errors, cache, keepSvg: false,
    pending: () => pending, whenReady,
    // dựng trước các bộ cần cho một trận (để không lộ hình cũ)
    prepare(stageId, outfit, lumiLv) {
        try {
            if (stageId) evict(stageId);
            heroSprites(Object.assign({}, AR.DEFAULT_OUTFIT, outfit || {}), 1);
            lumiSprites(lumiLv || 1, 1);
            if (stageId) bossSprites(stageId, -1);
            if (stageId && window.SvgScenes) SvgScenes.prepare(stageId);
        } catch (e) { errors.push('prepare: ' + e.message); }
    },
    stats() { let n = 0, px = 0; cache.forEach(s => { n++; if (s.cv) px += s.cv.width * s.cv.height; }); return { sprites: n, megapixels: +(px / 1e6).toFixed(2), pending }; }
};
// thay hàm vẽ của Art25 (rewards.js / duel / battle đều đọc qua Art25)
AR.drawHero = drawHero; AR.drawLumi = drawLumi; AR.portrait = portrait;
for (const id in BOSS_NEW) AR.BOSS[id] = BOSS_NEW[id];
})();
