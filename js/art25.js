/* =====================================================================
   art25.js — Thư viện vẽ Canvas 2.5D "Bright Chibi-Anime Fantasy" (window.Art25)
   - Nét viền có màu (xanh navy cho đồ xanh, nâu ấm cho da/gỗ), KHÔNG viền đen tuyền.
   - Cel-shading 2–3 lớp: màu nền + dải sáng ven (rim light) + dải bóng mềm (hàm cel()).
   - Nhân vật dựng từ các bộ phận tách lớp, mỗi bộ phận có phép biến đổi riêng (khớp xương).
   Mọi hình vẽ quay mặt sang PHẢI; engine lật ngang Boss để đối mặt Học Trò.
   ===================================================================== */
(function () {
'use strict';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const hex2 = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => { const A = hex2(a), B = hex2(b); return toHex(lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)); };
const rgba = (h, a) => { const c = hex2(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
// bảng màu cel 3 lớp + nét viền cùng tông (ink) tự suy ra từ màu nền
const toneCache = {};
const T = (base, inkTo) => {
    const k = base + (inkTo || '');
    return toneCache[k] || (toneCache[k] = { fill: base, light: mix(base, '#ffffff', .48), dark: mix(base, inkTo || '#1b1650', .26), ink: mix(base, inkTo || '#1b1650', .6) });
};
// trạng thái vẽ dùng chung (engine đặt): lx = 1 | −1 (hướng ánh sáng khi lật ngang), lw = độ dày nét viền theo đơn vị thế giới
const A = { lx: 1, lw: 2.3 };

/* ---------- đường cơ bản (chỉ thêm subpath, không beginPath) ---------- */
const E = (g, x, y, rx, ry, r) => { r = r || 0; g.moveTo(x + Math.cos(r) * rx, y + Math.sin(r) * rx); g.ellipse(x, y, Math.max(.01, rx), Math.max(.01, ry), r, 0, TAU); };
const C = (g, x, y, r) => E(g, x, y, r, r);
const RR = (g, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const PL = (g, p) => { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); };
// đường cong khép kín mượt đi qua trung điểm các điểm điều khiển [x0,y0,x1,y1,…]
const SM = (g, p) => {
    const n = p.length / 2, mx = (i) => (p[(i % n) * 2] + p[((i + 1) % n) * 2]) / 2, my = (i) => (p[(i % n) * 2 + 1] + p[((i + 1) % n) * 2 + 1]) / 2;
    g.moveTo(mx(n - 1), my(n - 1));
    for (let i = 0; i < n; i++) g.quadraticCurveTo(p[i * 2], p[i * 2 + 1], mx(i), my(i));
    g.closePath();
};
const STAR5 = (g, x, y, r, ri, rot) => { rot = rot || -Math.PI / 2; for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5, rr = i % 2 ? ri : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); };

/* ---------- tô cel-shading 3 lớp + nét viền màu ---------- */
const band = (g, shape, ox, oy, col) => { g.beginPath(); shape(g); g.save(); g.translate(ox, oy); shape(g); g.restore(); g.fillStyle = col; g.fill('evenodd'); };
function cel(g, shape, t, o) {
    o = o || {};
    g.beginPath(); shape(g); g.fillStyle = o.fill || t.fill; g.fill();
    const d = o.d == null ? 4 : o.d, l = o.l == null ? 2.6 : o.l;
    if ((t.dark && d) || (t.light && l)) {
        g.save(); g.beginPath(); shape(g); g.clip();
        if (t.dark && d) band(g, shape, -d * .55 * A.lx, -d, o.darkCol || t.dark);
        if (t.light && l) band(g, shape, l * .7 * A.lx, l, o.lightCol || t.light);
        g.restore();
    }
    if (t.ink && o.lw !== 0) { g.beginPath(); shape(g); g.lineWidth = (o.lw || 1) * A.lw; g.strokeStyle = t.ink; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }
}
const line = (g, pts, col, w, cap) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.strokeStyle = col; g.lineWidth = w * A.lw / 2.3; g.lineCap = cap || 'round'; g.lineJoin = 'round'; g.stroke(); };
const curve = (g, x0, y0, cx, cy, x1, y1, col, w) => { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.strokeStyle = col; g.lineWidth = w * A.lw / 2.3; g.lineCap = 'round'; g.stroke(); };
const dot = (g, x, y, r, col) => { g.beginPath(); C(g, x, y, r); g.fillStyle = col; g.fill(); };

/* ---------- ánh sáng: sprite hào quang dựng sẵn (nhanh hơn shadowBlur rất nhiều) ---------- */
const glowCache = {};
const glowSprite = (col) => {
    if (glowCache[col]) return glowCache[col];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.22, rgba(col, .92)); gr.addColorStop(.55, rgba(col, .28)); gr.addColorStop(1, rgba(col, 0));
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (glowCache[col] = c);
};
const softCache = {};
const softSprite = (col) => {        // quầng mềm không lõi trắng (dùng cho tia nắng, hào quang lớn)
    if (softCache[col]) return softCache[col];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(col, .7)); gr.addColorStop(.5, rgba(col, .25)); gr.addColorStop(1, rgba(col, 0));
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (softCache[col] = c);
};
function glow(g, x, y, r, col, a, soft) {
    if (a === 0 || r <= 0) return;
    g.save(); g.globalCompositeOperation = 'lighter'; if (a != null) g.globalAlpha *= a;
    g.drawImage(soft ? softSprite(col) : glowSprite(col), x - r, y - r, r * 2, r * 2);
    g.restore();
}
function star4(g, x, y, r, col, a, rot) {
    g.save(); if (a != null) g.globalAlpha *= a; g.translate(x, y); if (rot) g.rotate(rot);
    g.beginPath(); g.moveTo(0, -r); g.quadraticCurveTo(r * .16, -r * .16, r, 0); g.quadraticCurveTo(r * .16, r * .16, 0, r);
    g.quadraticCurveTo(-r * .16, r * .16, -r, 0); g.quadraticCurveTo(-r * .16, -r * .16, 0, -r);
    g.fillStyle = col; g.fill(); g.restore();
}
// chữ không bị lật khi khung hình đang lật ngang (Boss)
function glyph(g, txt, x, y, size, col, ink, font) {
    g.save(); g.translate(x, y); if (A.lx < 0) g.scale(-1, 1);
    g.font = (font || '700 ') + size + 'px "Playfair Display","Be Vietnam Pro",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (ink) { g.lineWidth = Math.max(2, size * .14); g.strokeStyle = ink; g.lineJoin = 'round'; g.strokeText(txt, 0, 0); }
    g.fillStyle = col; g.fillText(txt, 0, 0); g.restore();
}

/* ---------- lò xo vật lý phụ (Secondary Motion) ---------- */
class Spring {
    constructor(k, d, v) { this.k = k || 60; this.d = d || 8; this.x = v || 0; this.v = 0; this.t = v || 0; }
    step(dt) {
        const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
        for (let i = 0; i < n; i++) { const a = this.k * (this.t - this.x) - this.d * this.v; this.v += a * h; this.x += this.v * h; }
        return this.x;
    }
}
// gió chung của thế giới (cỏ, đèn lồng, khăn choàng cùng một vector gió)
const wind = (t) => Math.sin(t * .9) + .4 * Math.sin(t * 2.1);

/* =====================================================================
   HỌC TRÒ HỌC VIỆN ĐẠI SỐ (chibi 1 : 2,4, quay 3/4 sang phải)
   P: { t, sx, sy, lean, armF, armB, staffA, legA, headTilt, exp, blink, hatTip, tassel, scarfA, scarfB, capeA, capeB, sweat }
   O: { hat, scarf, robe }
   ===================================================================== */
const SKIN = T('#FFE0C4', '#8C4526'), HAIR = T('#B9713C', '#5a2a10'), WHITE = T('#F7FAFF', '#2d3f86'), GOLD = T('#F7C948', '#7a4e08');
const OAK = T('#E0AE6C', '#7A4518'), BOOT = T('#C9874A', '#6a3510'), CARAMEL = T('#D08A4B', '#6a3510'), PANTS = T('#4E66B8', '#141e5c');
const TEAL = T('#2EC4B6', '#0b4f57');
const DEFAULT_OUTFIT = { hat: '#4A8CF7', scarf: '#FFF1D6', robe: '#3D6CF0', trail: 'stars' };

function heroEyes(g, P) {
    const e = P.exp || 'focused', bl = clamp(P.blink || 0, 0, 1);
    const eye = (x, y, rx, ry, near) => {
        if (e === 'happy') {
            g.beginPath(); g.moveTo(x - rx, y + 3); g.quadraticCurveTo(x, y - ry * 1.2, x + rx, y + 3);
            g.lineWidth = 3.4 * A.lw / 2.3; g.strokeStyle = '#5A2A14'; g.lineCap = 'round'; g.stroke(); return;
        }
        let sy = ry * (1 - bl * .9), r2 = rx;
        if (e === 'surprised') { sy *= 1.12; r2 *= 1.05; }
        g.beginPath(); E(g, x, y, r2, sy); g.fillStyle = '#fff'; g.fill();
        if (sy > 2.5) {
            g.save(); g.beginPath(); E(g, x, y, r2, sy); g.clip();
            const ir = (e === 'surprised' ? .6 : .84) * r2, iy = y + sy * .14;
            const gr = g.createLinearGradient(x, iy - sy, x, iy + sy);
            gr.addColorStop(0, '#0A6670'); gr.addColorStop(.5, '#15A9A8'); gr.addColorStop(1, '#8AF5E4');
            g.beginPath(); E(g, x + r2 * .1, iy, ir, sy * .94); g.fillStyle = gr; g.fill();
            g.beginPath(); E(g, x + r2 * .14, iy + sy * .06, ir * .46, sy * .5); g.fillStyle = '#073845'; g.fill();
            dot(g, x - r2 * .18, iy - sy * .36, r2 * .32, '#fff');
            dot(g, x + r2 * .38, iy + sy * .36, r2 * .15, '#fff');
            if (e === 'casting') star4(g, x + r2 * .1, iy - sy * .02, r2 * .62, '#FFF6B8', .95, P.t * 2);
            g.restore();
        }
        g.beginPath(); g.ellipse(x, y, r2 + .6, sy + .6, 0, Math.PI * 1.05, Math.PI * 1.95);
        g.lineWidth = 3 * A.lw / 2.3; g.strokeStyle = '#4A2412'; g.lineCap = 'round'; g.stroke();
        if (near) curve(g, x + r2 * .8, y - sy * .55, x + r2 * 1.25, y - sy * .8, x + r2 * 1.35, y - sy * .5, '#4A2412', 2.2);   // mi cong đuôi mắt
    };
    eye(-10, 8, 9, 12, false); eye(23, 8, 10.5, 13.8, true);
    // lông mày theo biểu cảm
    const br = { focused: [[-18, -9, -4, -7], [14, -7, 31, -10]], happy: [[-18, -10, -3, -12], [14, -12, 31, -11]], surprised: [[-18, -14, -3, -17], [14, -17, 31, -15]], casting: [[-18, -12, -3, -7], [14, -6, 32, -12]] }[e] || [];
    br.forEach(b => curve(g, b[0], b[1], (b[0] + b[2]) / 2, Math.min(b[1], b[3]) - 3, b[2], b[3], '#7A3E1C', 3));
    // má hồng
    g.save(); g.globalAlpha = .55; dot(g, -17, 25, 6.5, '#FF8FA3'); dot(g, 35, 24, 7, '#FF8FA3'); g.restore();
    // miệng
    g.lineCap = 'round';
    if (e === 'happy' || e === 'casting') {
        g.beginPath(); g.moveTo(5, 27); g.quadraticCurveTo(13, e === 'happy' ? 41 : 36, 22, 26); g.quadraticCurveTo(13, 30, 5, 27); g.closePath();
        g.fillStyle = '#C23F55'; g.fill(); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#7C2A1A'; g.stroke();
        if (e === 'happy') { g.beginPath(); E(g, 13, 34, 4, 2.4); g.fillStyle = '#FF9AAE'; g.fill(); }
        else { g.beginPath(); g.moveTo(7, 28); g.lineTo(20, 27.5); g.lineTo(18, 30.5); g.lineTo(9, 31); g.closePath(); g.fillStyle = '#fff'; g.fill(); }
    } else if (e === 'surprised') {
        g.beginPath(); E(g, 14, 31, 4.2, 5.4); g.fillStyle = '#C23F55'; g.fill(); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#7C2A1A'; g.stroke();
    } else curve(g, 7, 30, 14, 33, 21, 29, '#8C3A22', 2.6);
    if (P.sweat) {          // giọt mồ hôi dễ thương khi giật mình
        g.save(); g.globalAlpha = clamp(P.sweat, 0, 1); g.beginPath(); g.moveTo(46, -16); g.quadraticCurveTo(53, -4, 47, 0); g.quadraticCurveTo(40, -4, 46, -16);
        g.fillStyle = '#BFF0FF'; g.fill(); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = '#3B8FC0'; g.stroke(); g.restore();
    }
}

function drawStaff(g, P) {
    const t = P.t || 0, bob = Math.sin(t * 2.4) * 2.5;
    cel(g, (q) => RR(q, -4.5, -122, 9, 186, 4.5), OAK, { d: 2.2, l: 1.4 });
    g.save(); g.beginPath(); RR(g, -4.5, -122, 9, 186, 4.5); g.clip();
    for (let y = -116; y < 60; y += 15) line(g, [-6, y + 6, 6, y - 4], '#F5C451', 2.4);
    g.restore();
    // càng vàng ôm pha lê
    cel(g, (q) => { q.moveTo(-12, -124); q.quadraticCurveTo(-16, -140, -6, -150); q.lineTo(-4, -146); q.quadraticCurveTo(-9, -136, -5, -126); q.lineTo(5, -126); q.quadraticCurveTo(9, -136, 4, -146); q.lineTo(6, -150); q.quadraticCurveTo(16, -140, 12, -124); q.closePath(); }, GOLD, { d: 1.6, l: 1 });
    const cy = -156 + bob;
    glow(g, 0, cy, 40 + Math.sin(t * 3) * 4, '#5EEBFF', .55);
    const ring = (ang, tilt, back) => {
        const rx = 23 * Math.abs(Math.cos(ang)), front = Math.sin(ang * 2) > 0;
        g.beginPath(); g.ellipse(0, cy, Math.max(1, rx), 23, tilt, back === front ? Math.PI / 2 : -Math.PI / 2, back === front ? Math.PI * 1.5 : Math.PI / 2);
        g.lineWidth = 3.6 * A.lw / 2.3; g.strokeStyle = '#E8A92A'; g.stroke(); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = '#FFF0B0'; g.stroke();
    };
    ring(t * 1.7, 0, true); ring(-t * 1.3 + 1, 1.05, true);
    // pha lê lục giác cyan
    const hx = [0, -22, 12, -11, 12, 7, 0, 18, -12, 7, -12, -11];
    cel(g, (q) => { q.moveTo(hx[0], cy + hx[1]); for (let i = 2; i < hx.length; i += 2) q.lineTo(hx[i], cy + hx[i + 1]); q.closePath(); }, T('#5EEBFF', '#0a4d73'), { d: 3, l: 2 });
    line(g, [0, cy - 22, 0, cy + 18], 'rgba(255,255,255,.55)', 1.4); line(g, [-12, cy - 11, 0, cy - 4, 12, cy - 11], 'rgba(255,255,255,.6)', 1.4);
    star4(g, -4, cy - 10, 5, '#fff', .9, t);
    ring(t * 1.7, 0, false); ring(-t * 1.3 + 1, 1.05, false);
}

function drawHero(g, P, O) {
    O = O || DEFAULT_OUTFIT;
    const t = P.t || 0, hat = T(O.hat || DEFAULT_OUTFIT.hat, '#0e1650'), scarf = T(O.scarf || DEFAULT_OUTFIT.scarf, '#7a5420'), robe = T(O.robe || DEFAULT_OUTFIT.robe, '#0c1450');
    const robeIn = T(mix(O.robe || DEFAULT_OUTFIT.robe, '#ffffff', .85), '#2d3f86');
    g.save(); g.rotate(P.lean || 0); g.scale(P.sx || 1, P.sy || 1);
    // --- 1. hai vạt áo choàng sau (tách lớp, đung đưa trễ pha) ---
    const cape = (ang, len, tone, off) => {
        g.save(); g.translate(-4, -96); g.rotate(ang);
        cel(g, (q) => { q.moveTo(-16, 0); q.quadraticCurveTo(-30 - off, len * .55, -36 - off, len); q.quadraticCurveTo(-14, len + 9, 10, len - 2); q.quadraticCurveTo(8, len * .5, 16, 0); q.closePath(); }, tone, { d: 3 });
        g.restore();
    };
    cape((P.capeB || 0) + .2, 66, robeIn, 12);
    cape((P.capeA || 0) + .1, 58, robe, 0);
    // --- 2. đuôi khăn choàng bay về sau ---
    const tail = (ang, len, w, ph) => {
        g.save(); g.translate(-8, -103); g.rotate(ang);
        const s1 = Math.sin(t * 5 + ph) * 3, s2 = Math.sin(t * 5 + ph + 1.3) * 4;
        cel(g, (q) => { q.moveTo(0, -w * .5); q.bezierCurveTo(-len * .4, -w * .9 + s1, -len * .75, w * .1 + s2, -len, 0); q.lineTo(-len + 5, w * .95); q.bezierCurveTo(-len * .7, w * 1.15 + s2, -len * .35, w * .8 + s1, 0, w * .5); q.closePath(); }, scarf, { d: 2.4, l: 1.4 });
        line(g, [-len * .78, -w * .2 + s2 * .6, -len * .74, w * 1.02 + s2 * .6], '#F2B93B', 2.4);
        g.restore();
    };
    tail((P.scarfB || 0) + .62, 40, 8, 1.7); tail((P.scarfA || 0) + .36, 48, 9.5, 0);
    // --- 3. tay sau ---
    g.save(); g.translate(-18, -92); g.rotate(P.armB == null ? .25 : P.armB);
    cel(g, (q) => RR(q, -7, -3, 14, 32, 7), robe, { d: 2.5 });
    cel(g, (q) => RR(q, -7.5, 22, 15, 7, 3), robeIn, { d: 1.2, l: 0 });
    cel(g, (q) => C(q, 0, 34, 7), SKIN, { d: 2 });
    g.restore();
    // --- 4. chân + ủng da có khoá đồng ---
    const leg = (x, ang) => {
        g.save(); g.translate(x, -34); g.rotate(ang);
        cel(g, (q) => RR(q, -7, -2, 14, 22, 6), PANTS, { d: 2.5 });
        cel(g, (q) => { q.moveTo(-9, 15); q.lineTo(9, 15); q.quadraticCurveTo(10, 27, 19, 29); q.quadraticCurveTo(25, 32, 20, 36); q.lineTo(-9, 36); q.quadraticCurveTo(-11, 26, -9, 15); q.closePath(); }, BOOT, { d: 3, l: 1.6 });
        cel(g, (q) => RR(q, -10.5, 13, 22, 6.5, 3), T('#E0A468', '#6a3510'), { d: 1.4, l: 1 });
        g.beginPath(); RR(g, -2.5, 21, 8, 6, 1.6); g.fillStyle = '#F4C74F'; g.fill(); g.lineWidth = 1.4 * A.lw / 2.3; g.strokeStyle = '#8a5a12'; g.stroke();
        g.restore();
    };
    leg(-10, -(P.legA || 0)); leg(11, P.legA || 0);
    // --- 5. thân áo choàng học viện xanh hoàng gia – trắng ---
    cel(g, (q) => { q.moveTo(-22, -99); q.quadraticCurveTo(-30, -62, -39, -29); q.quadraticCurveTo(-4, -19, 35, -27); q.quadraticCurveTo(31, -63, 23, -99); q.quadraticCurveTo(0, -105, -22, -99); q.closePath(); }, robe, { d: 5, l: 3 });
    cel(g, (q) => { q.moveTo(3, -97); q.quadraticCurveTo(14, -60, 19, -25); q.quadraticCurveTo(10, -22, 1, -23); q.quadraticCurveTo(-3, -60, -3, -97); q.closePath(); }, robeIn, { d: 2, l: 1 });
    line(g, [3, -97, 9, -60, 19, -25], '#F2B93B', 2); line(g, [-38, -30, -4, -21, 35, -28], '#F2B93B', 2.4);
    [[8, -82], [10, -66], [12, -49]].forEach(b => { dot(g, b[0], b[1], 3.2, '#F7C948'); dot(g, b[0] - .8, b[1] - .9, 1.1, '#FFF6C9'); });
    // cổ áo dựng nhẹ
    cel(g, (q) => { q.moveTo(-23, -98); q.lineTo(-14, -114); q.lineTo(-4, -99); q.closePath(); }, robe, { d: 1.5, l: 1.2 });
    cel(g, (q) => { q.moveTo(22, -98); q.lineTo(18, -115); q.lineTo(6, -99); q.closePath(); }, robe, { d: 1.5, l: 1.2 });
    // dây đeo chéo + túi da caramel bên hông, cuộn giấy công thức buộc dây đỏ
    cel(g, (q) => { q.moveTo(17, -99); q.lineTo(24, -96); q.lineTo(-22, -45); q.lineTo(-30, -49); q.closePath(); }, CARAMEL, { d: 1.5, l: 1 });
    g.save(); g.translate(-30, -50); g.rotate(.12);
    g.save(); g.translate(-4, -14); g.rotate(-.5);
    cel(g, (q) => RR(q, -4.5, -20, 9, 24, 3.5), T('#FFF6E0', '#8a6a3a'), { d: 1.5, l: 1 });
    dot(g, 0, -20, 4.5, '#FFF6E0'); line(g, [-5, -8, 5, -8], '#E5484D', 2.6);
    g.restore();
    cel(g, (q) => RR(q, -13, -10, 26, 22, 6), CARAMEL, { d: 3, l: 1.6 });
    cel(g, (q) => { q.moveTo(-13, -8); q.quadraticCurveTo(0, -14, 13, -8); q.lineTo(13, 0); q.quadraticCurveTo(0, 5, -13, 0); q.closePath(); }, T('#B8733A', '#5a2a08'), { d: 1.5, l: 1 });
    dot(g, 0, 2, 2.8, '#F4C74F');
    g.restore();
    // --- 6. khăn choàng quấn cổ ---
    cel(g, (q) => E(q, 0, -101, 24, 8.5, -.05), scarf, { d: 2.4, l: 1.2 });
    line(g, [-22, -97, 0, -93, 22, -98], '#F2B93B', 1.8);
    g.save(); g.translate(13, -98); g.rotate((P.scarfA || 0) * -.4 + Math.sin(t * 3) * .05);
    cel(g, (q) => { q.moveTo(-4, 0); q.quadraticCurveTo(-6, 12, -2, 22); q.lineTo(7, 21); q.quadraticCurveTo(6, 10, 5, 0); q.closePath(); }, scarf, { d: 1.6, l: 1 });
    line(g, [-3, 19, 7, 18], '#F2B93B', 2);
    g.restore();
    cel(g, (q) => C(q, 13, -99, 5.5), scarf, { d: 1.2, l: 1 });
    // --- 7. đầu ---
    g.save(); g.translate(4, -150); g.rotate(P.headTilt || 0);
    cel(g, (q) => SM(q, [-52, -4, -46, -40, -10, -56, 32, -48, 52, -20, 50, 8, 34, 16, -30, 20, -54, 16]), HAIR, { d: 3 });
    cel(g, (q) => E(q, 4, 6, 46, 42), SKIN, { d: 3.6, l: 2.2 });
    cel(g, (q) => E(q, -39, 9, 8, 10.5), SKIN, { d: 2 });
    heroEyes(g, P);
    cel(g, (q) => { q.moveTo(-47, 2); q.quadraticCurveTo(-50, -40, -6, -47); q.quadraticCurveTo(42, -49, 53, -10); q.quadraticCurveTo(49, -3, 43, -5); q.quadraticCurveTo(39, -18, 30, -15); q.quadraticCurveTo(28, -3, 18, -7); q.quadraticCurveTo(13, -22, 4, -19); q.quadraticCurveTo(-2, -5, -14, -7); q.quadraticCurveTo(-18, -19, -28, -15); q.quadraticCurveTo(-34, 0, -47, 2); q.closePath(); }, HAIR, { d: 2.6, l: 1.6 });
    curve(g, -20, -32, -2, -40, 18, -36, rgba('#FFE2B0', .7), 3);           // ánh tóc
    cel(g, (q) => { q.moveTo(-44, 0); q.quadraticCurveTo(-50, 18, -44, 34); q.quadraticCurveTo(-38, 24, -36, 6); q.closePath(); }, HAIR, { d: 1.5, l: 1 });
    // --- 8. mũ phù thủy học viện ---
    g.save(); g.translate(2, -38);
    const tip = P.hatTip || 0;
    cel(g, (q) => { q.moveTo(-42, 2); q.quadraticCurveTo(-26, -30, -14 + tip * 10, -54); q.quadraticCurveTo(-8 + tip * 18, -74, -30 + tip * 34, -88 + Math.abs(tip) * 6); q.quadraticCurveTo(-2 + tip * 18, -72, 6 + tip * 10, -52); q.quadraticCurveTo(20, -24, 46, 2); q.closePath(); }, hat, { d: 5, l: 3 });
    // tua rua vàng ở chóp mũ
    g.save(); g.translate(-30 + tip * 34, -88 + Math.abs(tip) * 6); g.rotate(P.tassel || 0);
    line(g, [0, 0, 0, 12], '#C98A1C', 2.2);
    cel(g, (q) => { q.moveTo(-5, 10); q.lineTo(5, 10); q.lineTo(6, 22); q.lineTo(-6, 22); q.closePath(); }, GOLD, { d: 1.4, l: 1 });
    dot(g, 0, 8, 4.6, '#F7C948');
    g.restore();
    // vành mũ viền kem
    cel(g, (q) => E(q, 2, 2, 64, 14, -.05), hat, { d: 3, l: 2 });
    g.beginPath(); g.ellipse(2, 2, 62, 12.5, -.05, 0, TAU); g.lineWidth = 3.6 * A.lw / 2.3; g.strokeStyle = '#FFF0CF'; g.stroke();
    // dải ruy-băng xanh ngọc + nơ + huy hiệu x phát sáng
    cel(g, (q) => { q.moveTo(-39, -4); q.quadraticCurveTo(2, -14, 42, -6); q.lineTo(44, 3); q.quadraticCurveTo(2, -5, -41, 4); q.closePath(); }, TEAL, { d: 1.6, l: 1 });
    cel(g, (q) => { q.moveTo(28, -6); q.quadraticCurveTo(46, -22, 50, -6); q.quadraticCurveTo(44, 2, 28, -6); q.closePath(); }, TEAL, { d: 1.4, l: 1 });
    cel(g, (q) => { q.moveTo(28, -6); q.quadraticCurveTo(16, -20, 10, -6); q.quadraticCurveTo(18, 2, 28, -6); q.closePath(); }, TEAL, { d: 1.4, l: 1 });
    glow(g, 28, -6, 18 + Math.sin(t * 2.6) * 3, '#7CF5FF', .55);
    cel(g, (q) => C(q, 28, -6, 7), GOLD, { d: 1.6, l: 1 });
    glyph(g, 'x', 28, -7, 11, '#FFFFFF', '#1d8a96', 'italic 700 ');
    g.restore();
    g.restore();
    // --- 9. tay trước cầm Quyền trượng Sao Băng ---
    g.save(); g.translate(17, -92); g.rotate(P.armF == null ? -.55 : P.armF);
    cel(g, (q) => RR(q, -7.5, -3, 15, 32, 7.5), robe, { d: 2.5 });
    cel(g, (q) => RR(q, -8, 22, 16, 7, 3), robeIn, { d: 1.2, l: 0 });
    g.save(); g.translate(0, 34); g.rotate(-(P.armF == null ? -.55 : P.armF) + (P.staffA == null ? .2 : P.staffA));
    drawStaff(g, P);
    P._tip = g.getTransform().transformPoint(new DOMPoint(0, -156));   // đầu trượng (toạ độ thiết bị) cho engine phóng chiêu
    cel(g, (q) => C(q, 0, 0, 8.5), SKIN, { d: 2 });
    line(g, [-6, -2, 6, -3], '#E8A97E', 1.6);
    g.restore();
    g.restore();
    g.restore();
}

/* =====================================================================
   LINH THÚ LUMI — 3 cấp tiến hoá (gốc = tâm thân)
   ===================================================================== */
const LUMI = T('#F4FFFC', '#2d7d74'), MINT = T('#9FF2D8', '#2d7d74');
function drawLumi(g, P, level) {
    const t = P.t || 0, flap = Math.sin(t * (level === 3 ? 9 : 12)), lv = level || 1;
    g.save(); g.scale(P.sx || 1, P.sy || 1);
    if (lv >= 2) {          // vòng ký hiệu toán học xoay chậm phía sau
        g.save(); g.rotate(t * .6); g.globalAlpha = .75;
        g.beginPath(); C(g, 0, 0, 38); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = 'rgba(255,214,107,.75)'; g.setLineDash([4, 6]); g.stroke(); g.setLineDash([]);
        ['+', 'x', '−', '='].forEach((s, i) => { const a = i * TAU / 4; glyph(g, s, Math.cos(a) * 38, Math.sin(a) * 38, 11, '#FFE58A', '#b07a10'); });
        g.restore();
    }
    if (lv >= 3) {          // cánh ánh sáng bán trong suốt
        [-1, 1].forEach(sd => {
            g.save(); g.translate(sd * 10, -4); g.scale(sd, 1); g.rotate(-.5 - flap * .35);
            g.globalAlpha = .55;
            const gr = g.createLinearGradient(0, 0, 58, -30); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(150,240,255,.15)');
            g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(30, -46, 64, -34); g.quadraticCurveTo(46, -16, 56, -4); g.quadraticCurveTo(30, 0, 0, 6); g.closePath();
            g.fillStyle = gr; g.fill(); g.lineWidth = 1.4 * A.lw / 2.3; g.strokeStyle = 'rgba(120,220,255,.9)'; g.stroke();
            g.restore();
        });
    }
    // đuôi
    g.save(); g.translate(-18, 10); g.rotate(P.tail || 0);
    if (lv >= 2) {
        [0, 1].forEach(k => { const sw = Math.sin(t * 3 + k) * 5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-24, 6 + sw + k * 8, -44, -6 + sw + k * 14); g.lineWidth = (5 - k) * A.lw / 2.3; g.strokeStyle = k ? 'rgba(255,214,107,.9)' : 'rgba(158,242,216,.95)'; g.lineCap = 'round'; g.stroke(); star4(g, -44, -6 + sw + k * 14, 6, '#FFF3B0', 1, t * 3); });
    } else cel(g, (q) => { q.moveTo(0, -6); q.quadraticCurveTo(-24, -14, -30, 2); q.quadraticCurveTo(-18, 8, 0, 6); q.closePath(); }, LUMI, { d: 2, lw: .8 });
    g.restore();
    // cánh nhỏ vỗ nhịp nhàng
    [-1, 1].forEach(sd => {
        g.save(); g.translate(sd * 18, 4); g.scale(sd, 1); g.rotate(-.2 - flap * .55);
        cel(g, (q) => { q.moveTo(0, 0); q.quadraticCurveTo(18, -14, 24, 2); q.quadraticCurveTo(14, 8, 0, 6); q.closePath(); }, MINT, { d: 1.6, l: 1, lw: .8 });
        g.restore();
    });
    // tai cáo
    [[-14, -1], [14, 1]].forEach(([x, s]) => {
        cel(g, (q) => { q.moveTo(x - 8, -14); q.lineTo(x + s * 4, -34); q.lineTo(x + 9, -12); q.closePath(); }, LUMI, { d: 1.6, l: 1, lw: .8 });
        g.beginPath(); g.moveTo(x - 3, -16); g.lineTo(x + s * 3, -28); g.lineTo(x + 5, -15); g.closePath(); g.fillStyle = '#9FF2D8'; g.fill();
    });
    // thân tròn xoe
    cel(g, (q) => E(q, 0, 0, 23, 21), LUMI, { d: 3, l: 2, lw: .9, darkCol: '#BFF3E6' });
    cel(g, (q) => E(q, 0, 4, 15, 12), T('#FFFFFF', '#2d7d74'), { d: 0, l: 0, lw: 0 });
    // mắt to long lanh
    const bl = P.blink || 0, ex = P.exp || 'focused';
    [-8, 8].forEach(x => {
        if (ex === 'happy') { curve(g, x - 4.5, 0, x, -6, x + 4.5, 0, '#164E5A', 2.6); return; }
        g.beginPath(); E(g, x, -2, 5, 6.2 * (1 - bl * .9)); g.fillStyle = '#164E5A'; g.fill();
        if (bl < .5) { dot(g, x - 1.5, -4, 2, '#fff'); dot(g, x + 1.8, 0, .9, '#fff'); }
    });
    g.beginPath(); g.moveTo(-2, 5); g.lineTo(2, 5); g.lineTo(0, 8); g.closePath(); g.fillStyle = '#F4A340'; g.fill();
    g.save(); g.globalAlpha = .55; dot(g, -14, 6, 3.4, '#FF9CB0'); dot(g, 14, 6, 3.4, '#FF9CB0'); g.restore();
    if (lv === 2) {         // kính tròn học giả màu vàng đồng
        [-8, 8].forEach(x => { g.beginPath(); C(g, x, -2, 7.5); g.lineWidth = 1.8 * A.lw / 2.3; g.strokeStyle = '#C98A2B'; g.stroke(); });
        line(g, [-.5, -2, .5, -2], '#C98A2B', 1.8);
    }
    // nơ cổ vàng
    cel(g, (q) => { q.moveTo(0, 16); q.lineTo(-9, 11); q.lineTo(-9, 21); q.closePath(); q.moveTo(0, 16); q.lineTo(9, 11); q.lineTo(9, 21); q.closePath(); }, GOLD, { d: 1, l: .8, lw: .8 });
    dot(g, 0, 16, 2.6, '#F7C948');
    if (lv >= 3) {          // vương miện pha lê mini lơ lửng
        const cy = -44 + Math.sin(t * 2.2) * 3;
        glow(g, 0, cy, 20, '#B9F3FF', .7);
        cel(g, (q) => { q.moveTo(-11, cy + 5); q.lineTo(-12, cy - 6); q.lineTo(-5, cy - 1); q.lineTo(0, cy - 10); q.lineTo(5, cy - 1); q.lineTo(12, cy - 6); q.lineTo(11, cy + 5); q.closePath(); }, T('#BDF4FF', '#2a6a9a'), { d: 1.4, l: 1, lw: .8 });
        dot(g, 0, cy + 1, 2.2, '#FF8FB6');
    }
    g.restore();
}

/* =====================================================================
   5 BOSS CHIBI-FANTASY (gấp 1,55 lần Học Trò, vẽ quay phải; engine lật ngang)
   P: { t, sx, sy, atk, hurt, dizzy, freed, rage, sA, sB, sC, hand:{x,y}, coreText, beat }
   ===================================================================== */
const dizzyEyes = (g, x, y, r) => { line(g, [x - r, y - r, x + r, y + r], '#3a2a5a', 3.2); line(g, [x + r, y - r, x - r, y + r], '#3a2a5a', 3.2); };
const dizzyStars = (g, cx, cy, t, rad) => {
    for (let i = 0; i < 3; i++) { const a = t * 4 + i * TAU / 3; star4(g, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * .35, 7, i === 1 ? '#FFE27A' : '#fff', 1, t * 5); }
};

// --- Ải 1: GOLEM ĐÁ CỔ NGỮ ---
const STONE = T('#B3C4D6', '#1f3048'), STONE_D = T('#93A8BF', '#1f3048'), MOSS = T('#86D96A', '#2f6a26');
function golemHand(g, x, y, sc, t, glowA) {
    g.save(); g.translate(x, y); g.scale(sc, sc);
    glow(g, 0, 0, 54, '#4FF0D0', .35 + glowA * .4, true);
    g.beginPath(); g.ellipse(0, 14, 34, 9, 0, 0, TAU); g.lineWidth = 2.4 * A.lw / 2.3; g.strokeStyle = rgba('#4FF0D0', .8); g.stroke();
    g.beginPath(); g.ellipse(0, 22, 26, 7, 0, 0, TAU); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = rgba('#9CFFF0', .6); g.stroke();
    cel(g, (q) => SM(q, [-28, -20, 0, -32, 28, -22, 32, 8, 22, 26, -22, 26, -32, 6]), STONE, { d: 5, l: 3 });
    [-14, 0, 14].forEach(fx => line(g, [fx, -26, fx + 2, -10], '#6f86a0', 2));
    cel(g, (q) => SM(q, [-34, -4, -44, 8, -36, 18, -26, 10]), STONE_D, { d: 2, l: 1.4 });
    g.restore();
}
function boss1(g, P) {
    const t = P.t, beat = P.beat || 0, h = P.hand || { x: 0, y: 0 };
    // Gương Thử Số: khung tròn đá chạm rune, xoay nhẹ
    g.save(); g.translate(-176, -300 + Math.sin(t * 1.3) * 6); g.rotate(Math.sin(t * .7) * .12);
    glow(g, 0, 0, 74, '#8FF7FF', .35, true);
    cel(g, (q) => { C(q, 0, 0, 50); C(q, 0, 0, 38); }, STONE, { d: 4, l: 2.5 });
    g.beginPath(); C(g, 0, 0, 38); const mg = g.createLinearGradient(-30, -30, 30, 30); mg.addColorStop(0, '#E8FFFF'); mg.addColorStop(.5, '#A8EEFF'); mg.addColorStop(1, '#6FC8F0'); g.fillStyle = mg; g.fill();
    g.save(); g.beginPath(); C(g, 0, 0, 38); g.clip(); g.globalAlpha = .55; g.rotate(.6); g.fillStyle = '#fff'; g.fillRect(-60 + ((t * 30) % 140) - 40, -60, 14, 120); g.restore();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + t * .3; glyph(g, ['+', 'x', '=', '−'][i % 4], Math.cos(a) * 44, Math.sin(a) * 44, 9, '#E2FFFB', '#3f7f8a'); }
    if (P.coreText) glyph(g, P.coreText, 0, 1, P.coreText.length > 6 ? 13 : 16, '#14506a', null, '700 ');
    g.restore();
    // tay sau (xa)
    golemHand(g, -138, -164 + Math.sin(t * 1.6 + 1) * 7, .9, t, P.rage || 0);
    // chân
    cel(g, (q) => RR(q, -76, -82, 58, 84, 22), STONE_D, { d: 5, l: 2 });
    cel(g, (q) => RR(q, 14, -84, 60, 86, 22), STONE, { d: 5, l: 2.5 });
    // thân đá bo tròn
    cel(g, (q) => SM(q, [-110, -150, -100, -256, -40, -296, 52, -298, 108, -250, 114, -144, 84, -70, -76, -66]), STONE, { d: 8, l: 4.5 });
    line(g, [-74, -228, -56, -206, -60, -182], '#7f98b3', 2.4); line(g, [74, -120, 58, -104, 66, -86], '#7f98b3', 2.4); line(g, [-86, -112, -70, -100], '#7f98b3', 2.2);
    // rêu xanh non + 2 bông hoa đung đưa trên vai
    cel(g, (q) => SM(q, [-112, -238, -96, -276, -50, -290, -30, -270, -62, -256, -86, -240]), MOSS, { d: 3, l: 2 });
    cel(g, (q) => SM(q, [44, -292, 96, -270, 116, -236, 92, -246, 70, -262, 40, -272]), MOSS, { d: 3, l: 2 });
    const flower = (x, y, ang, petal, center) => {
        g.save(); g.translate(x, y); g.rotate(ang);
        curve(g, 0, 0, 3, -10, 0, -22, '#3c8a2e', 2.6);
        g.translate(0, -24);
        for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + t * .2; cel(g, (q) => E(q, Math.cos(a) * 6, Math.sin(a) * 6, 5.4, 4, a), T(petal, '#8a2a5a'), { d: 1, l: .8, lw: .7 }); }
        dot(g, 0, 0, 3.6, center);
        g.restore();
    };
    flower(-78, -282, (P.sA || 0) - .15, '#FF9FC4', '#FFD84A');
    flower(76, -276, (P.sB || 0) + .1, '#FFE066', '#FF9F43');
    // lõi pha lê ở ngực khắc x phát sáng nhịp tim
    const cr = 30 * (1 + beat * .07);
    glow(g, 8, -188, 70 + beat * 26, '#4FF0D0', .55 + beat * .3);
    cel(g, (q) => C(q, 8, -188, 36), STONE_D, { d: 3, l: 2 });
    g.beginPath(); C(g, 8, -188, cr); const cg = g.createRadialGradient(0, -198, 4, 8, -188, cr); cg.addColorStop(0, '#F2FFFD'); cg.addColorStop(.5, '#6FF5DE'); cg.addColorStop(1, '#19A7A0'); g.fillStyle = cg; g.fill();
    g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#0f6f72'; g.stroke();
    glyph(g, 'x', 8, -191, 34, '#ffffff', '#0f8a8a', 'italic 700 ');
    // đầu nhỏ + chùm tinh thể lục bảo
    [[-12, -372, .9, -.25], [14, -388, 1.15, 0], [40, -370, .85, .3]].forEach(([x, y, s, r]) => {
        g.save(); g.translate(x, y); g.rotate(r); g.scale(s, s);
        glow(g, 0, -6, 30, '#3DDC97', .35);
        cel(g, (q) => PL(q, [0, -36, 12, -14, 9, 14, -9, 14, -12, -14]), T('#5BE8A8', '#0f5a3a'), { d: 3, l: 2.4 });
        line(g, [0, -34, 0, 12], 'rgba(255,255,255,.55)', 1.6);
        g.restore();
    });
    cel(g, (q) => RR(q, -48, -370, 116, 96, 40), STONE, { d: 6, l: 3.5 });
    // khuôn mặt hiền lành
    if (P.dizzy) { dizzyEyes(g, -2, -326, 8); dizzyEyes(g, 36, -326, 8); dizzyStars(g, 12, -396, t, 56); }
    else {
        const happy = P.freed > .5;
        [[-2, -326], [36, -326]].forEach(([x, y]) => {
            if (happy) { curve(g, x - 9, y + 2, x, y - 10, x + 9, y + 2, '#0f6f72', 3.6); return; }
            glow(g, x, y, 22, '#4FF0D0', .6);
            g.beginPath(); E(g, x, y, 9, 12 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#E8FFFB'; g.fill(); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#0f6f72'; g.stroke();
            dot(g, x + 1, y + 2, 4.4, '#17A9A2'); dot(g, x - 2.4, y - 3.6, 2.2, '#fff');
        });
        line(g, [-14, -346 + (P.rage ? 4 : 0), 8, -342], '#6f86a0', 4); line(g, [26, -342, 48, -346 + (P.rage ? 4 : 0)], '#6f86a0', 4);
        curve(g, 6, -300, 17, happy ? -290 : -296, 28, -300, '#0f6f72', 3);
    }
    g.save(); g.globalAlpha = .5; dot(g, -18, -306, 7, '#FFB1C8'); dot(g, 52, -306, 7, '#FFB1C8'); g.restore();
    // tay trước (bay lơ lửng nhờ từ trường xanh ngọc)
    golemHand(g, 142 + h.x, -150 + h.y + Math.sin(t * 1.6) * 7, 1, t, P.rage || 0);
}

// --- Ải 2: PHÁP SƯ HỖN LOẠN (cú–mèo chibi) ---
const LAV = T('#B9A0F5', '#2f2378'), CREAM = T('#FFF5E8', '#7a5a3a'), HATP = T('#7D5AF0', '#1f1060'), FUR = T('#FFFFFF', '#6f63a8');
function boss2Pages(g, P, front) {
    const t = P.t, sp = 1 + (P.rage || 0) * 2.2;
    for (let i = 0; i < 3; i++) {
        const a = t * .9 * sp + i * TAU / 3, z = Math.sin(a);
        if ((z > 0) !== front) continue;
        const x = Math.cos(a) * 150, y = -210 + z * 34 + Math.sin(t * 2 + i) * 8;
        g.save(); g.translate(x, y); g.rotate(Math.sin(a * 1.3) * .35); const s = .85 + z * .15; g.scale(s, s);
        glow(g, 0, 0, 44, '#E0C8FF', .55);
        cel(g, (q) => RR(q, -19, -24, 38, 48, 4), T('#FFFBEF', '#7a5a9a'), { d: 2, l: 1.4 });
        for (let k = 0; k < 4; k++) line(g, [-12, -14 + k * 9, 12 - (k % 2) * 6, -14 + k * 9], '#B59BE8', 1.8);
        glyph(g, ['x²', '3x', '+'][i], 0, 12, 12, '#7D5AF0', null);
        g.restore();
    }
}
function boss2(g, P) {
    const t = P.t;
    boss2Pages(g, P, false);
    // áo choàng tím oải hương chấm sao vàng
    cel(g, (q) => { q.moveTo(-40, -214); q.quadraticCurveTo(-96, -110, -112, -8); q.quadraticCurveTo(-60, 8, 0, 2); q.quadraticCurveTo(64, 8, 118, -8); q.quadraticCurveTo(98, -112, 40, -214); q.closePath(); }, LAV, { d: 7, l: 4 });
    [[-60, -60], [-20, -110], [30, -40], [66, -100], [-74, -150], [10, -170], [80, -30], [-30, -24]].forEach(([x, y], i) => { g.beginPath(); STAR5(g, x, y, 7, 3, t * .3 + i); g.fillStyle = '#FFD84A'; g.fill(); });
    // thắt lưng + 3 lọ thuốc lắc lư
    cel(g, (q) => { q.moveTo(-74, -122); q.quadraticCurveTo(6, -104, 82, -122); q.lineTo(84, -108); q.quadraticCurveTo(6, -90, -76, -108); q.closePath(); }, T('#6B4FC9', '#1f1060'), { d: 2, l: 1.4 });
    [['#5BE37D', -46, P.sA || 0], ['#FFA987', 2, P.sB || 0], ['#F7E35A', 50, P.sC || 0]].forEach(([c, x, a], i) => {
        g.save(); g.translate(x, -106); g.rotate(a);
        line(g, [0, 0, 0, 10], '#C9A44A', 2);
        cel(g, (q) => RR(q, -4, 8, 8, 8, 2), T('#C98A5A', '#5a2a08'), { d: 1, l: .8, lw: .8 });
        cel(g, (q) => { q.moveTo(-5, 15); q.quadraticCurveTo(-15, 26, -10, 34); q.quadraticCurveTo(0, 40, 10, 34); q.quadraticCurveTo(15, 26, 5, 15); q.closePath(); }, T('#E8F7FF', '#4a6a9a'), { d: 1.2, l: 1, lw: .9 });
        g.save(); g.beginPath(); g.moveTo(-5, 15); g.quadraticCurveTo(-15, 26, -10, 34); g.quadraticCurveTo(0, 40, 10, 34); g.quadraticCurveTo(15, 26, 5, 15); g.closePath(); g.clip();
        g.fillStyle = c; g.fillRect(-16, 24 + Math.sin(t * 4 + i) * 1.5, 32, 20); g.restore();
        dot(g, -5, 24, 2, 'rgba(255,255,255,.85)');
        glow(g, 0, 30, 16, c, .35);
        g.restore();
    });
    // tay áo + đũa phép
    g.save(); g.translate(56, -186); g.rotate(-.5 - (P.atk || 0) * 1.1);
    cel(g, (q) => { q.moveTo(-14, -6); q.quadraticCurveTo(10, 30, 4, 52); q.lineTo(-20, 50); q.quadraticCurveTo(-22, 20, -14, -6); q.closePath(); }, LAV, { d: 3, l: 2 });
    cel(g, (q) => C(q, -8, 54, 9), CREAM, { d: 2 });
    g.save(); g.translate(-8, 54); g.rotate(.9);
    cel(g, (q) => RR(q, -3, -60, 6, 66, 3), T('#8A5A3A', '#3a1a08'), { d: 1.2, l: .8 });
    glow(g, 0, -66, 26, '#FFD84A', .8); g.beginPath(); STAR5(g, 0, -66, 11, 5, t); g.fillStyle = '#FFE27A'; g.fill(); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = '#B07A10'; g.stroke();
    g.restore(); g.restore();
    // cổ áo lông trắng mềm
    for (let i = 0; i < 7; i++) { const a = Math.PI * (1.05 + i / 6 * .9); cel(g, (q) => C(q, Math.cos(a) * 52, -206 - Math.sin(a) * 14 + 4, 17), FUR, { d: 2, l: 1.2, lw: .9 }); }
    // mặt cú–mèo
    cel(g, (q) => { q.moveTo(-58, -268); q.lineTo(-52, -318); q.lineTo(-24, -298); q.closePath(); q.moveTo(58, -270); q.lineTo(54, -320); q.lineTo(26, -300); q.closePath(); }, CREAM, { d: 2, l: 1.4 });
    cel(g, (q) => E(q, 0, -262, 62, 52), CREAM, { d: 4, l: 2.6 });
    cel(g, (q) => SM(q, [-64, -250, -80, -236, -66, -224, -54, -238]), CREAM, { d: 1.6, l: 1 });
    cel(g, (q) => SM(q, [64, -250, 80, -236, 66, -224, 54, -238]), CREAM, { d: 1.6, l: 1 });
    if (P.dizzy) { dizzyEyes(g, 24, -262, 8); dizzyEyes(g, -22, -262, 7); dizzyStars(g, 0, -360, t, 70); }
    else {
        const ex = P.freed > .5 ? 'happy' : '';
        if (ex) curve(g, 14, -258, 24, -270, 34, -258, '#7a3a08', 3.4);
        else {      // con mắt hổ phách tinh nghịch (mắt còn lại bị mũ che)
            glow(g, 24, -262, 26, '#FFB627', .5);
            g.beginPath(); E(g, 24, -262, 12, 14 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#FFC94A'; g.fill(); g.lineWidth = 2.2 * A.lw / 2.3; g.strokeStyle = '#7a3a08'; g.stroke();
            g.beginPath(); E(g, 25, -261, 3.2, 9 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#3a1a08'; g.fill(); dot(g, 20, -267, 3, '#fff');
        }
        curve(g, -10, -236, 2, -228, 10, -236, '#7a3a08', 2.6); curve(g, 10, -236, 18, -228, 26, -236, '#7a3a08', 2.6);
    }
    g.beginPath(); g.moveTo(6, -246); g.lineTo(14, -246); g.lineTo(10, -240); g.closePath(); g.fillStyle = '#FF8FA3'; g.fill();
    [[30, -244, 58, -250], [30, -238, 58, -234], [-14, -244, -40, -250]].forEach(w => line(g, w, 'rgba(122,90,58,.7)', 1.4));
    g.save(); g.globalAlpha = .5; dot(g, 42, -238, 6, '#FF9FC4'); dot(g, -34, -240, 6, '#FF9FC4'); g.restore();
    // mũ chóp quá khổ hơi nghiêng che một mắt
    g.save(); g.translate(-6, -300); g.rotate(-.22);
    const tip = P.sB || 0;
    cel(g, (q) => { q.moveTo(-60, 8); q.quadraticCurveTo(-34, -60, -8 + tip * 20, -118); q.quadraticCurveTo(10 + tip * 30, -150, -40 + tip * 40, -150); q.quadraticCurveTo(-4 + tip * 26, -128, 12 + tip * 10, -96); q.quadraticCurveTo(30, -40, 62, 8); q.closePath(); }, HATP, { d: 6, l: 3.6 });
    cel(g, (q) => { q.moveTo(-56, -4); q.quadraticCurveTo(0, -22, 58, -4); q.lineTo(60, 8); q.quadraticCurveTo(0, -8, -58, 8); q.closePath(); }, GOLD, { d: 1.6, l: 1.2 });
    g.beginPath(); STAR5(g, 8, -40, 10, 4.5, t * .5); g.fillStyle = '#FFE27A'; g.fill();
    cel(g, (q) => E(q, 4, 8, 98, 20, .02), HATP, { d: 3, l: 2.4 });
    g.beginPath(); g.ellipse(4, 8, 96, 18, .02, 0, TAU); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#B8A0FF'; g.stroke();
    g.restore();
    boss2Pages(g, P, true);
}

// --- Bộ hình 3 (Màn 4): KỴ SĨ GƯƠNG ĐẢO CHIỀU ---
const SILVER = T('#EAF1FA', '#2b4570'), SKY = T('#7EC8F5', '#123a6a'), CAPEO = T('#3F8EF0', '#0d2a6a'), CAPEI = T('#FF8A6B', '#7a2a14');
function boss3(g, P) {
    const t = P.t, ca = P.sA || 0, flip = Math.sin(t * 1.4) * .5 + ca;
    // áo choàng hai mặt: ngoài xanh (+), trong cam san hô (−)
    g.save(); g.translate(-30, -236); g.rotate(.25 + ca * .6);
    cel(g, (q) => { q.moveTo(-4, 0); q.quadraticCurveTo(-70, 80, -96 - flip * 20, 220); q.quadraticCurveTo(-40, 236, 20, 214); q.quadraticCurveTo(10, 100, 40, 0); q.closePath(); }, CAPEI, { d: 4, l: 2 });
    glyph(g, '−', -44 - flip * 8, 170, 40, '#FFF2EA', '#b2462a', '700 ');
    cel(g, (q) => { q.moveTo(0, 0); q.quadraticCurveTo(-52, 70, -70 - flip * 26, 196); q.quadraticCurveTo(-26, 214, 28, 196); q.quadraticCurveTo(16, 96, 42, 0); q.closePath(); }, CAPEO, { d: 5, l: 3 });
    glyph(g, '+', -18 - flip * 10, 120, 44, '#FFFFFF', '#1a4fa8', '700 ');
    g.restore();
    // kiếm ánh sáng bản rộng (tay sau)
    g.save(); g.translate(-46, -190); g.rotate(-.5 + (P.atk || 0) * 2.2);
    glow(g, 0, -110, 90, '#9BE8FF', .55);
    cel(g, (q) => { q.moveTo(-15, -20); q.lineTo(-17, -170); q.quadraticCurveTo(0, -206, 17, -170); q.lineTo(15, -20); q.closePath(); }, T('#F4FDFF', '#2a7ab0'), { d: 3, l: 2 });
    line(g, [0, -26, 0, -182], 'rgba(130,220,255,.8)', 3);
    cel(g, (q) => RR(q, -30, -26, 60, 11, 5), GOLD, { d: 1.6, l: 1 });
    cel(g, (q) => RR(q, -6, -16, 12, 34, 5), T('#4b6ab8', '#141e5c'), { d: 1.4, l: .8 });
    cel(g, (q) => C(q, 0, -2, 11), SILVER, { d: 2 });
    g.restore();
    // chân giáp
    cel(g, (q) => RR(q, -58, -96, 44, 98, 16), SILVER, { d: 4, l: 2 });
    cel(g, (q) => RR(q, 10, -96, 46, 98, 16), SILVER, { d: 4, l: 2 });
    cel(g, (q) => RR(q, -62, -22, 52, 24, 10), SKY, { d: 2, l: 1.4 }); cel(g, (q) => RR(q, 6, -22, 56, 24, 10), SKY, { d: 2, l: 1.4 });
    // giáp ngực bạc pha xanh
    cel(g, (q) => SM(q, [-80, -110, -84, -196, -40, -244, 44, -246, 88, -196, 84, -108, 40, -86, -40, -86]), SILVER, { d: 7, l: 4 });
    cel(g, (q) => SM(q, [-50, -116, -52, -180, 0, -214, 52, -180, 50, -116, 0, -98]), SKY, { d: 3, l: 2 });
    glyph(g, '±', 0, -158, 46, '#FFFFFF', '#1a5a9a', '700 ');
    cel(g, (q) => E(q, -70, -228, 34, 24, -.3), SILVER, { d: 3, l: 2 }); cel(g, (q) => E(q, 74, -226, 34, 24, .3), SILVER, { d: 3, l: 2 });
    // đầu: mũ giáp có cánh trắng nhỏ, tấm che mở lộ gương mặt dễ thương
    const wing = (x, s) => { g.save(); g.translate(x, -318); g.scale(s, 1); g.rotate(-.3 + Math.sin(t * 6) * .08 + (P.sC || 0) * .3);
        cel(g, (q) => { q.moveTo(0, 0); q.quadraticCurveTo(30, -40, 66, -44); q.quadraticCurveTo(50, -30, 58, -22); q.quadraticCurveTo(40, -18, 48, -8); q.quadraticCurveTo(24, -2, 0, 8); q.closePath(); }, T('#FFFFFF', '#4a6a9a'), { d: 2, l: 1.4 });
        g.restore(); };
    wing(-58, -1);
    cel(g, (q) => SM(q, [-60, -264, -64, -330, -20, -370, 36, -370, 72, -330, 70, -262, 0, -246]), SILVER, { d: 6, l: 4 });
    cel(g, (q) => RR(q, -40, -330, 88, 70, 28), T('#FFE6D5', '#8a4a2a'), { d: 3, l: 1.6 });
    if (P.dizzy) { dizzyEyes(g, -12, -298, 7); dizzyEyes(g, 26, -298, 7); dizzyStars(g, 4, -392, t, 60); }
    else if (P.freed > .5) { curve(g, -20, -296, -12, -306, -4, -296, '#1a3f7a', 3.2); curve(g, 18, -296, 26, -306, 34, -296, '#1a3f7a', 3.2); }
    else [[-12, -298], [26, -298]].forEach(([x, y]) => { g.beginPath(); E(g, x, y, 7.5, 10 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#2B7BE0'; g.fill(); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#123a6a'; g.stroke(); dot(g, x - 2, y - 3.5, 2.6, '#fff'); });
    line(g, [-24, -316 + (P.rage ? 3 : 0), -4, -312], '#8a5a3a', 3); line(g, [16, -312, 36, -316 + (P.rage ? 3 : 0)], '#8a5a3a', 3);
    curve(g, 0, -278, 8, P.freed > .5 ? -270 : -275, 16, -278, '#8a3a22', 2.6);
    g.save(); g.globalAlpha = .45; dot(g, -26, -282, 6, '#FF9FB4'); dot(g, 40, -282, 6, '#FF9FB4'); g.restore();
    cel(g, (q) => { q.moveTo(-46, -330); q.quadraticCurveTo(4, -350, 54, -330); q.lineTo(52, -318); q.quadraticCurveTo(4, -336, -44, -318); q.closePath(); }, SKY, { d: 1.6, l: 1 });
    wing(66, 1);
    // khiên gương pha lê lục giác (tay trước) + vệt sáng phản chiếu quét ngang
    g.save(); g.translate(96, -176); g.rotate(-.08 + Math.sin(t * 1.2) * .05);
    const hexP = (q, r) => { for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * TAU / 6; q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * .82, Math.sin(a) * r); } q.closePath(); };
    glow(g, 0, 0, 100, '#B9F0FF', .45);
    cel(g, (q) => hexP(q, 78), SILVER, { d: 4, l: 2 });
    g.beginPath(); hexP(g, 66); const sg = g.createLinearGradient(-50, -60, 50, 60); sg.addColorStop(0, '#F2FDFF'); sg.addColorStop(.5, '#A9E6FF'); sg.addColorStop(1, '#6CC2F0'); g.fillStyle = sg; g.fill();
    g.save(); g.beginPath(); hexP(g, 66); g.clip(); g.rotate(.5); g.globalAlpha = .75; g.fillStyle = '#fff'; g.fillRect(-90 + ((t * 70) % 200), -90, 16, 180); g.globalAlpha = .4; g.fillRect(-70 + ((t * 70) % 200), -90, 6, 180); g.restore();
    glyph(g, '+ −', 0, 2, 24, '#2f7ac0', null, '700 ');
    g.restore();
}

// --- Bộ hình 4 (Màn 5): THỦ LĨNH LÒ LUYỆN GIẢ KIM (rồng con thợ rèn) ---
const APRI = T('#FFB46E', '#7a3410'), BELLY = T('#FFF1C9', '#8a5a2a'), APRON = T('#A8653A', '#3f1a06'), BRASS = T('#E0AE45', '#6a4408');
function boss4(g, P) {
    const t = P.t;
    // đuôi cuộn sau lưng
    g.save(); g.translate(-70, -60); g.rotate((P.sC || 0) * .4 + Math.sin(t * 1.5) * .08);
    cel(g, (q) => { q.moveTo(0, -20); q.quadraticCurveTo(-80, -10, -110, -70); q.quadraticCurveTo(-84, -20, 0, 14); q.closePath(); }, APRI, { d: 3, l: 2 });
    cel(g, (q) => PL(q, [-104, -66, -132, -90, -112, -58, -128, -48]), BELLY, { d: 1.4, l: 1 });
    g.restore();
    // bình thuỷ tinh đeo sau lưng: dung dịch xanh ngọc sủi bọt liên tục
    g.save(); g.translate(-78, -230);
    cel(g, (q) => RR(q, -8, -64, 16, 18, 5), BRASS, { d: 1.4, l: 1 });
    cel(g, (q) => { q.moveTo(-10, -48); q.lineTo(10, -48); q.quadraticCurveTo(46, -20, 40, 20); q.quadraticCurveTo(0, 44, -40, 20); q.quadraticCurveTo(-46, -20, -10, -48); q.closePath(); }, T('#E6FAFF', '#3a6a8a'), { d: 2, l: 1.4 });
    g.save(); g.beginPath(); g.moveTo(-10, -48); g.lineTo(10, -48); g.quadraticCurveTo(46, -20, 40, 20); g.quadraticCurveTo(0, 44, -40, 20); g.quadraticCurveTo(-46, -20, -10, -48); g.closePath(); g.clip();
    const lg = g.createLinearGradient(0, -20, 0, 40); lg.addColorStop(0, '#7CF5E6'); lg.addColorStop(1, '#1FB8B0'); g.fillStyle = lg; g.fillRect(-50, -14 + Math.sin(t * 3) * 2, 100, 70);
    for (let i = 0; i < 6; i++) { const ph = (t * .6 + i * .37) % 1; dot(g, -24 + (i * 13) % 48 + Math.sin(t * 3 + i) * 3, 30 - ph * 46, 2 + (i % 3), 'rgba(255,255,255,.8)'); }
    g.restore();
    glow(g, 0, 6, 46, '#3FE0D0', .4);
    g.restore();
    // cánh nhỏ
    g.save(); g.translate(-40, -230); g.rotate(-.3 + Math.sin(t * 2.4) * .12);
    cel(g, (q) => { q.moveTo(0, 0); q.quadraticCurveTo(-30, -70, -76, -66); q.quadraticCurveTo(-60, -44, -68, -30); q.quadraticCurveTo(-46, -30, -48, -14); q.quadraticCurveTo(-24, -12, 0, 10); q.closePath(); }, T('#FF8F5A', '#7a3410'), { d: 2.4, l: 1.4 });
    g.restore();
    // chân
    cel(g, (q) => RR(q, -64, -70, 50, 72, 22), APRI, { d: 4, l: 2 });
    cel(g, (q) => RR(q, 14, -70, 52, 72, 22), APRI, { d: 4, l: 2 });
    [[-58, -6], [20, -6]].forEach(([x, y]) => [0, 14, 28].forEach(k => dot(g, x + 6 + k, y + 2, 4.5, '#FFF1C9')));
    // thân tròn mập + bụng kem
    cel(g, (q) => SM(q, [-90, -110, -88, -200, -30, -246, 44, -246, 94, -196, 96, -104, 60, -54, -60, -54]), APRI, { d: 8, l: 4 });
    cel(g, (q) => SM(q, [-46, -100, -44, -190, 8, -210, 56, -186, 56, -100, 6, -70]), BELLY, { d: 4, l: 2 });
    // tạp dề da nâu + túi cài bánh răng vàng
    cel(g, (q) => { q.moveTo(-56, -176); q.lineTo(60, -176); q.quadraticCurveTo(76, -110, 66, -58); q.quadraticCurveTo(4, -44, -62, -58); q.quadraticCurveTo(-72, -110, -56, -176); q.closePath(); }, APRON, { d: 4, l: 2 });
    line(g, [-56, -176, -84, -222], '#7a3f18', 5); line(g, [60, -176, 82, -222], '#7a3f18', 5);
    cel(g, (q) => RR(q, -26, -122, 52, 38, 8), T('#BD7A48', '#3f1a06'), { d: 2, l: 1.4 });
    g.save(); g.translate(22, -128); g.rotate(t * .8);
    g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * TAU / 16, r = i % 2 ? 11 : 14; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = '#F7C948'; g.fill(); g.lineWidth = 1.6 * A.lw / 2.3; g.strokeStyle = '#7a4e08'; g.stroke();
    dot(g, 0, 0, 4, '#A8653A'); g.restore();
    // đầu rồng to tròn + mõm + sừng kem + kính bảo hộ đẩy lên trán
    cel(g, (q) => PL(q, [-46, -336, -60, -380, -30, -346]), BELLY, { d: 1.6, l: 1 });
    cel(g, (q) => PL(q, [20, -344, 30, -388, 44, -340]), BELLY, { d: 1.6, l: 1 });
    cel(g, (q) => SM(q, [-74, -280, -66, -340, -6, -364, 52, -350, 78, -306, 112, -290, 108, -250, 60, -232, -50, -236]), APRI, { d: 6, l: 3.5 });
    cel(g, (q) => E(q, 82, -268, 30, 22), BELLY, { d: 2.6, l: 1.4 });
    dot(g, 92, -276, 3, '#7a3410'); dot(g, 104, -272, 3, '#7a3410');
    if (P.dizzy) { dizzyEyes(g, 6, -296, 9); dizzyEyes(g, 46, -300, 8); dizzyStars(g, 10, -400, t, 60); }
    else if (P.freed > .5) { curve(g, -4, -294, 6, -306, 16, -294, '#5a2408', 3.4); curve(g, 38, -298, 46, -310, 54, -298, '#5a2408', 3.4); }
    else [[6, -296, 12], [46, -300, 10.5]].forEach(([x, y, r]) => {
        g.beginPath(); E(g, x, y, r, r * 1.15 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#5a2408'; g.stroke();
        g.beginPath(); E(g, x + 2, y + 1, r * .66, r * .8 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#E8860C'; g.fill(); dot(g, x + 2, y + 2, r * .34, '#3a1606'); dot(g, x - 1.5, y - 3.5, r * .25, '#fff');
    });
    line(g, [-6, -318 + (P.rage ? 3 : 0), 16, -314], '#9a4a1a', 3.4); line(g, [36, -318, 56, -322 + (P.rage ? 3 : 0)], '#9a4a1a', 3.4);
    curve(g, 62, -256, 78, -248, 96, -256, '#7a3410', 2.6);
    g.beginPath(); g.moveTo(70, -254); g.lineTo(73, -247); g.lineTo(76, -253.5); g.closePath(); g.fillStyle = '#fff'; g.fill();
    g.save(); g.globalAlpha = .5; dot(g, -14, -272, 8, '#FF8F8F'); g.restore();
    // kính bảo hộ
    cel(g, (q) => { q.moveTo(-66, -324); q.quadraticCurveTo(0, -356, 70, -334); q.lineTo(70, -322); q.quadraticCurveTo(0, -344, -66, -312); q.closePath(); }, T('#7a4a28', '#2a1006'), { d: 1.4, l: 1 });
    [[-4, -338], [40, -340]].forEach(([x, y]) => { cel(g, (q) => C(q, x, y, 16), BRASS, { d: 2, l: 1.4 }); g.beginPath(); C(g, x, y, 11); const gg = g.createLinearGradient(x - 8, y - 8, x + 8, y + 8); gg.addColorStop(0, '#CFFFF8'); gg.addColorStop(1, '#3FBFC0'); g.fillStyle = gg; g.fill(); dot(g, x - 4, y - 4, 3, '#fff'); });
    // tay + búa giả kim đầu pha lê
    g.save(); g.translate(78, -170); g.rotate(-.9 + (P.atk || 0) * 2.3);
    cel(g, (q) => RR(q, -13, -6, 26, 52, 13), APRI, { d: 3, l: 2 });
    g.save(); g.translate(0, 48); g.rotate(1.1);
    cel(g, (q) => RR(q, -5, -96, 10, 110, 5), OAK, { d: 2, l: 1.2 });
    glow(g, 0, -100, 56 + Math.sin(t * 7) * 5, '#FFD86B', .75);
    cel(g, (q) => RR(q, -32, -122, 64, 40, 12), BRASS, { d: 3, l: 2 });
    cel(g, (q) => PL(q, [-14, -128, 0, -146, 14, -128, 10, -110, -10, -110]), T('#FFE680', '#9a6a08'), { d: 2, l: 1.6 });
    g.restore();
    cel(g, (q) => C(q, 0, 48, 13), APRI, { d: 2 });
    g.restore();
}

// --- Bộ hình 5 (Màn 3): ĐẠI MA VƯƠNG ZERO (hoàng tử tinh vân "ngầu dễ thương") ---
const ZSKIN = T('#F5ECFF', '#6a4a9a'), ZHAIR = T('#C9B8FF', '#3a2a8a'), ZCAPE = T('#3A3FB8', '#0c0a40'), ZTUNIC = T('#5B2FB0', '#1a0a50');
const GEMS = ['#4FF0D0', '#C4A6FF', '#7EC8F5', '#FF9F43'];
function boss5Gems(g, P, front) {
    const t = P.t, sp = 1 + (P.rage || 0) * 3.2;
    for (let i = 0; i < 4; i++) {
        const a = t * 1.1 * sp + i * TAU / 4, z = Math.sin(a);
        if ((z > 0) !== front) continue;
        const x = Math.cos(a) * 140, y = -200 + z * 40 - Math.cos(a) * 26, s = .8 + z * .2;
        glow(g, x, y, 34 * s, GEMS[i], .7);
        g.save(); g.translate(x, y); g.scale(s, s); g.rotate(t * 2 + i);
        cel(g, (q) => PL(q, [0, -16, 11, -4, 7, 13, -7, 13, -11, -4]), T(GEMS[i], '#1a1a50'), { d: 2, l: 1.6, lw: .9 });
        g.restore();
    }
}
function boss5(g, P) {
    const t = P.t;
    boss5Gems(g, P, false);
    // áo choàng xanh đêm – tím ngân hà lấp lánh sao trời
    g.save(); g.translate(0, -236); g.rotate((P.sA || 0) * .25);
    const cg = g.createLinearGradient(0, 0, -40, 240); cg.addColorStop(0, '#3A3FB8'); cg.addColorStop(.6, '#6A3FD0'); cg.addColorStop(1, '#A65BE8');
    cel(g, (q) => { q.moveTo(-50, 0); q.quadraticCurveTo(-120, 120, -136 - (P.sA || 0) * 30, 236); q.quadraticCurveTo(-30, 250, 60, 238); q.quadraticCurveTo(110, 120, 52, 0); q.closePath(); }, ZCAPE, { d: 6, l: 3, fill: cg });
    g.save(); g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(-120, 120, -136, 236); g.quadraticCurveTo(-30, 250, 60, 238); g.quadraticCurveTo(110, 120, 52, 0); g.closePath(); g.clip();
    for (let i = 0; i < 26; i++) { const x = ((i * 53) % 180) - 120, y = ((i * 97) % 230) + 6, tw = .5 + .5 * Math.sin(t * 3 + i); star4(g, x, y, 2 + (i % 3) * 1.6, '#fff', .4 + tw * .6); }
    g.restore(); g.restore();
    // thân + áo chẽn tím
    cel(g, (q) => RR(q, -40, -80, 34, 82, 14), ZTUNIC, { d: 3, l: 1.6 }); cel(g, (q) => RR(q, 8, -80, 34, 82, 14), ZTUNIC, { d: 3, l: 1.6 });
    cel(g, (q) => RR(q, -44, -10, 40, 14, 7), T('#2a2070', '#0c0a40'), { d: 1.4, l: 1 }); cel(g, (q) => RR(q, 6, -10, 42, 14, 7), T('#2a2070', '#0c0a40'), { d: 1.4, l: 1 });
    cel(g, (q) => SM(q, [-62, -84, -66, -180, -36, -230, 40, -230, 70, -180, 66, -84, 0, -66]), ZTUNIC, { d: 6, l: 3 });
    line(g, [0, -226, 0, -74], '#F5C451', 3); [-200, -170, -140, -110].forEach(y => dot(g, 0, y, 4, '#FFD86B'));
    // cổ áo cao viền vàng
    cel(g, (q) => { q.moveTo(-58, -222); q.quadraticCurveTo(-72, -280, -44, -300); q.quadraticCurveTo(-30, -256, 0, -236); q.quadraticCurveTo(30, -256, 44, -300); q.quadraticCurveTo(72, -280, 58, -222); q.closePath(); }, ZCAPE, { d: 3, l: 2 });
    g.beginPath(); g.moveTo(-58, -222); g.quadraticCurveTo(-72, -280, -44, -300); g.moveTo(44, -300); g.quadraticCurveTo(72, -280, 58, -222); g.lineWidth = 3.4 * A.lw / 2.3; g.strokeStyle = '#F5C451'; g.stroke();
    // đầu: da oải hương nhạt, tóc bạc tím
    cel(g, (q) => SM(q, [-64, -262, -66, -330, -20, -366, 40, -360, 70, -320, 66, -262, 30, -240, -30, -240]), ZHAIR, { d: 4 });
    cel(g, (q) => E(q, 2, -284, 52, 48), ZSKIN, { d: 3.6, l: 2 });
    if (P.dizzy) { dizzyEyes(g, -14, -282, 7); dizzyEyes(g, 26, -282, 7); dizzyStars(g, 4, -380, t, 64); }
    else if (P.freed > .5) { curve(g, -22, -280, -14, -290, -6, -280, '#3a1a7a', 3.2); curve(g, 18, -280, 26, -290, 34, -280, '#3a1a7a', 3.2); }
    else [[-14, -282, 8.5], [26, -282, 9.5]].forEach(([x, y, r]) => {
        g.beginPath(); E(g, x, y, r, r * 1.2 * (1 - (P.blink || 0) * .85)); g.fillStyle = '#fff'; g.fill();
        g.beginPath(); E(g, x + 1.5, y + 1, r * .78, r * 1.02 * (1 - (P.blink || 0) * .85)); const eg = g.createLinearGradient(x, y - r, x, y + r); eg.addColorStop(0, '#5B2FB0'); eg.addColorStop(1, '#C49BFF'); g.fillStyle = eg; g.fill();
        star4(g, x - 1, y - 3, r * .55, '#fff', .95, t * 1.5);
        g.beginPath(); g.ellipse(x, y, r + .5, r * 1.2 + .5, 0, Math.PI * 1.08, Math.PI * 1.92); g.lineWidth = 2.6 * A.lw / 2.3; g.strokeStyle = '#2a1460'; g.stroke();
    });
    line(g, [-26, -302 + (P.rage ? 3 : 0), -6, -298], '#6a4ab8', 3); line(g, [16, -298, 38, -304 + (P.rage ? 3 : 0)], '#6a4ab8', 3);
    curve(g, -2, -258, 10, P.freed > .5 ? -250 : -256, 22, -262, '#6a2a5a', 2.6);       // nụ cười nửa miệng tự tin
    g.save(); g.globalAlpha = .4; dot(g, -30, -264, 6, '#FF9FD0'); dot(g, 40, -264, 6, '#FF9FD0'); g.restore();
    cel(g, (q) => { q.moveTo(-58, -300); q.quadraticCurveTo(-50, -352, 6, -350); q.quadraticCurveTo(60, -350, 64, -300); q.quadraticCurveTo(46, -322, 30, -304); q.quadraticCurveTo(24, -330, 4, -312); q.quadraticCurveTo(-10, -330, -24, -306); q.quadraticCurveTo(-40, -322, -58, -300); q.closePath(); }, ZHAIR, { d: 2.6, l: 1.8 });
    // vương miện số 0 phát sáng vàng – tím lơ lửng
    const cy = -392 + Math.sin(t * 1.8) * 6;
    glow(g, 4, cy, 64, '#E9C2FF', .55); glow(g, 4, cy, 40, '#FFD86B', .55);
    g.beginPath(); g.ellipse(4, cy, 30, 38, 0, 0, TAU); g.ellipse(4, cy, 17, 25, 0, 0, TAU, true);
    const og = g.createLinearGradient(-26, cy - 38, 34, cy + 38); og.addColorStop(0, '#FFE58A'); og.addColorStop(.5, '#F5C451'); og.addColorStop(1, '#B27BFF');
    g.fillStyle = og; g.fill('evenodd'); g.lineWidth = 2 * A.lw / 2.3; g.strokeStyle = '#6a3aa8'; g.stroke();
    star4(g, -12, cy - 22, 7, '#fff', .9, t * 2);
    // quyền trượng nhật thực (tay trước)
    g.save(); g.translate(66, -196); g.rotate(-.35 - (P.atk || 0) * 1.2);
    cel(g, (q) => RR(q, -12, -8, 24, 52, 12), ZCAPE, { d: 2.4, l: 1.4 });
    g.save(); g.translate(0, 46); g.rotate(.35 + (P.atk || 0) * 1.2);
    cel(g, (q) => RR(q, -4.5, -170, 9, 200, 4), T('#4a3a9a', '#14104a'), { d: 2, l: 1.2 });
    glow(g, 0, -186, 70, '#FFD86B', .55 + .2 * Math.sin(t * 2));
    g.beginPath(); C(g, 0, -186, 30); g.lineWidth = 6 * A.lw / 2.3; g.strokeStyle = '#FFD86B'; g.stroke();
    g.beginPath(); C(g, 0, -186, 24); g.fillStyle = '#1e1a5a'; g.fill();
    for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + t; line(g, [Math.cos(a) * 32, -186 + Math.sin(a) * 32, Math.cos(a) * 42, -186 + Math.sin(a) * 42], '#FFE58A', 2.4); }
    g.restore();
    cel(g, (q) => C(q, 0, 46, 11), ZSKIN, { d: 2 });
    g.restore();
    boss5Gems(g, P, true);
}

const BOSS = { 1: boss1, 2: boss2, 3: boss3, 4: boss4, 5: boss5 };
// chiều cao thật (để đặt neo DOM, bóng đổ) — đơn vị thế giới, gốc tại chân
const BOSS_H = { 1: 400, 2: 400, 3: 396, 4: 392, 5: 432 };

/* chân dung tròn cho HUD (không cần ảnh ngoài) */
function portrait(cv, outfit) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), s = cv.clientWidth || 56;
    cv.width = cv.height = Math.round(s * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, s, s);
    const bg = g.createLinearGradient(0, 0, 0, s); bg.addColorStop(0, '#CFF3FF'); bg.addColorStop(1, '#FFF4D6'); g.fillStyle = bg; g.fillRect(0, 0, s, s);
    const k = s / 150; g.translate(s * .47, s * 1.62); g.scale(k * 1.15, k * 1.15);
    A.lx = 1; A.lw = 2.4;
    drawHero(g, { t: 0, exp: 'happy', blink: 0 }, outfit);
}

window.Art25 = { A, T, mix, rgba, clamp, lerp, E, C, RR, PL, SM, STAR5, cel, line, curve, dot, glow, glowSprite, star4, glyph, Spring, wind, drawHero, drawLumi, drawStaff, BOSS, BOSS_H, GEMS, DEFAULT_OUTFIT, portrait, TAU };
})();
