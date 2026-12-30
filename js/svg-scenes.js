/* =====================================================================
   svg-scenes.js — 5 bối cảnh tươi mát dựng từ sprite SVG đa lớp (window.SvgScenes)
   Ghi đè sky / far / mid / floor / front của Scenes25.S[1..5] (giữ name, color, glow, motes, trail, reflect)
   nên battle-25d.js (parallax 6 lớp), cutscene nền và Trang chủ dùng y như cũ.
     1. Trời: gradient nhiều điểm dừng + mây nhiều múi đổ bóng mềm trôi parallax
     2. Xa: dãy núi / kiến trúc đa giác có mặt sáng–tối + sương mờ khí quyển (atmospheric haze)
     3. Tầm trung: vách đá đa giác, cụm tinh thể nhiều mặt cắt, thác nước nhiều dải cong có bọt sương… (riêng từng ải)
     4. Sàn đấu tròn phối cảnh 2.5D ghép phiến đá có mạch vữa, viền đá nổi 3D, cỏ hoa quanh mép, vòng rune dịu ở tâm
     5. Lớp Canvas phủ trên: tia nắng xiên, bụi sáng / cánh hoa bay theo gió, cây tiền cảnh đung đưa
   Mặt đất y = 0, chân trời y = −170, trời là y âm (toạ độ thế giới của Scenes25).
   ===================================================================== */
(function () {
'use strict';
const AR = window.Art25, SC = window.Scenes25, SA = window.SvgArt;
if (!AR || !SC || !SA) return;
const { Doc, sprite, D, DP, E, EH, R, PG, SM, OP, STAR, HEXP, SPARK, TR, lit, dk, mix } = SA;
const { glow, star4, wind, rgba, TAU } = AR;
const HZ = SC.HORIZON, PLAT = SC.PLAT, hash = SC.hash;
const OLDS = {}; for (let i = 1; i <= 5; i++) OLDS[i] = Object.assign({}, SC.S[i]);   // giữ bản cũ làm dự phòng khi sprite chưa giải mã xong
const N = (key, fn, q) => sprite('scene:' + key, () => { const d = new Doc(1); fn(d); return d; }, q || SA.QS());

/* ---------- tiện ích Canvas ---------- */
const vgrad = (g, stops, y0, y1) => { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); return gr; };
const fillView = (g, v, fill, y0, y1) => { g.fillStyle = fill; const t = y0 == null ? v.t - 2 : Math.max(v.t - 2, y0), b = y1 == null ? v.b + 2 : Math.min(v.b + 2, y1); if (b > t) g.fillRect(v.l - 2, t, v.r - v.l + 4, b - t); };
const tile = (v, cell, fn, off) => { off = off || 0; const i0 = Math.floor((v.l - off) / cell) - 1, i1 = Math.ceil((v.r - off) / cell) + 1; for (let i = i0; i <= i1; i++) fn(i * cell + off, i); };
const wrapX = (v, x0, speed, t, pad) => { pad = pad || 500; const span = (v.r - v.l) + pad * 2; return v.l - pad + (((x0 - v.l + t * speed) % span) + span) % span; };
function godRays(g, v, t, col, ox, alpha) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
        const a = (alpha || .1) * (.5 + .5 * Math.sin(t * .4 + i * 1.7)), x = ox + i * 230, w = 60 + i * 24;
        const gr = g.createLinearGradient(x, v.t, x + 520, v.b); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(.65, rgba(col, a * .35)); gr.addColorStop(1, rgba(col, 0));
        g.beginPath(); g.moveTo(x, v.t); g.lineTo(x + w, v.t); g.lineTo(x + w + 720, v.b); g.lineTo(x + 720 - w * .4, v.b); g.closePath(); g.fillStyle = gr; g.fill();
    }
    g.restore();
}
function motes(g, v, t, n, cols, kind, k) {
    const w = v.r - v.l, h = v.b - v.t;
    for (let i = 0; i < n; i++) {
        const sp = .3 + hash(i + k) * .7, ph = hash(i * 3.7 + k) * TAU, wv = wind(t + i);
        const x = v.l + ((hash(i * 1.3 + k) * w + t * (16 + wv * 10) * sp + Math.sin(t * .7 + ph) * 30) % w + w) % w;
        const y = v.t + ((hash(i * 2.1 + k) * h - t * 10 * sp * (kind === 'petal' || kind === 'leaf' ? -1.5 : 1) + Math.sin(t * 1.1 + ph) * 18) % h + h) % h;
        const col = cols[i % cols.length], tw = .5 + .5 * Math.sin(t * 2.4 + ph);
        if (kind === 'petal' || kind === 'leaf') {
            g.save(); g.translate(x, y); g.rotate(t * sp * 2 + ph); g.scale(1, .45 + .55 * Math.abs(Math.sin(t * 2 + ph)));
            g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(8, -1, 0, 8); g.quadraticCurveTo(-8, -1, 0, -8); g.fillStyle = col; g.globalAlpha = .92; g.fill();
            g.beginPath(); g.moveTo(0, -6); g.lineTo(0, 6); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; g.stroke(); g.restore();
        } else if (kind === 'page') {
            g.save(); g.translate(x, y); g.rotate(Math.sin(t + ph) * .6); g.scale(1, .5 + .5 * Math.abs(Math.sin(t * 1.5 + ph)));
            g.fillStyle = '#FFFDF5'; g.globalAlpha = .92; g.beginPath(); g.moveTo(-9, -11); g.quadraticCurveTo(0, -13, 9, -10); g.lineTo(9, 11); g.quadraticCurveTo(0, 9, -9, 11); g.closePath(); g.fill(); g.strokeStyle = '#D9BFA0'; g.lineWidth = 1; g.stroke(); g.restore();
        } else if (kind === 'bubble') {
            g.save(); g.globalAlpha = .5 + tw * .35; g.beginPath(); g.arc(x, y, 4 + sp * 7, 0, TAU); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.4; g.stroke(); AR.dot(g, x - 2, y - 2, 1.6, '#fff'); g.restore();
        } else { glow(g, x, y, 6 + sp * 10, col, .3 + tw * .55); if (i % 4 === 0) star4(g, x, y, 3 + tw * 3, '#FFFFFF', .7 * tw, t + i); }
    }
}

/* =====================================================================
   SPRITE DÙNG CHUNG
   ===================================================================== */
// mây nhiều múi: bóng mềm ở bụng mây + dải sáng trên đỉnh, không viền cứng
const CLOUD_LOBES = [
    [[-92, 14, 30, 19], [-52, 2, 44, 30], [0, -16, 56, 42], [54, -2, 46, 32], [96, 12, 32, 21], [10, 20, 92, 18]],
    [[-70, 10, 34, 22], [-26, -10, 48, 36], [30, -4, 44, 32], [72, 10, 30, 20], [0, 18, 74, 16]],
    [[-110, 12, 28, 17], [-70, 0, 38, 27], [-22, -18, 50, 38], [32, -10, 46, 34], [80, 4, 40, 26], [118, 14, 26, 15], [6, 20, 110, 16]]
];
const cloudSpr = (v, base, shade) => { v = ((v % 3) + 3) % 3; return cloudSpr0(v, base, shade); };
const cloudSpr0 = (v, base, shade) => N('cloud' + v + base + shade, (d) => {
    const L = CLOUD_LOBES[v], path = L.map(l => E(l[0], l[1], l[2], l[3])).join(' ');
    const under = L.map(l => E(l[0], l[1] + 8, l[2] * .96, l[3] * .9)).join(' ');
    d.f(under, shade, 'opacity=".9"');
    d.f(path, d.lg([[0, '#FFFFFF'], [.55, base], [1, mix(base, shade, .55)]]));
    d.clip(path, (q) => { q.f(L.map(l => E(l[0] - l[2] * .18, l[1] - l[3] * .3, l[2] * .62, l[3] * .5)).join(' '), '#FFFFFF', 'opacity=".75"'); q.f(L.map(l => E(l[0] + 6, l[1] + l[3] * .75, l[2] * .9, l[3] * .45)).join(' '), shade, 'opacity=".55"'); });
});
function clouds(g, v, t, list, base, shade, speed, alpha) {
    list.forEach(([x0, y, s, a, vv], i) => { const x = wrapX(v, x0, speed * (1 + i * .13), t, 260 * s); const sp = cloudSpr(vv || (i % 3), base, shade); if (sp.ready) { g.save(); g.globalAlpha *= (a == null ? 1 : a) * (alpha == null ? 1 : alpha); g.translate(x, y + Math.sin(t * .3 + i) * 4); g.scale(s, s); D(g, sp); g.restore(); } });
}
// búi cỏ nhiều lá cong + hoa nhỏ
const tuftSpr = (col, flower) => N('tuft' + col + (flower || ''), (d) => {
    const blades = [[-14, 22, -.5], [-8, 30, -.25], [-2, 36, -.05], [5, 32, .2], [11, 26, .4], [16, 18, .6]];
    blades.forEach(([x, h, r], i) => { const p = TR(`M -3 0 Q ${-1 + r * 6} ${-h * .55} ${r * 14} ${-h} Q ${2 + r * 5} ${-h * .5} 3 0 Z`, x, 0); d.f(p, d.lg([[0, lit(col, .35)], [1, dk(col, .18)]])); d.s(p, dk(col, .4), 1); });
    if (flower) { [[-6, -26], [9, -22]].forEach(([x, y], i) => { d.s(`M ${x} ${y + 12} Q ${x + 1} ${y + 6} ${x} ${y}`, dk(col, .2), 1.4); for (let k = 0; k < 5; k++) { const a = k * TAU / 5 + i; d.f(E(x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4, 3, 2.3, a), i ? '#FFE066' : flower); } d.f(E(x, y, 1.9, 1.9), i ? '#FF9F43' : '#FFE27A'); }); }
});
// cụm tinh thể nhiều mặt cắt
const crystalSpr = (col, n) => N('crys' + col + n, (d) => {
    d.glow(0, -30, 60, 46, lit(col, .3), .4);
    const list = n === 2 ? [[-12, 0, -.35, .8], [6, 0, .1, 1.1], [22, 2, .45, .7]] : [[-22, 2, -.55, .75], [-9, 0, -.2, 1], [6, -1, .08, 1.3], [20, 0, .38, .9], [32, 4, .65, .62]];
    list.forEach(([x, y, r, s]) => {
        const out = TR(PG([0, -46, 13, -18, 10, 10, -10, 10, -13, -18]), x, y, r, s);
        d.f(out, d.lg([[0, lit(col, .6)], [.5, col], [1, dk(col, .35)]]));
        d.f(TR(PG([0, -46, 13, -18, 10, 10, 0, 10]), x, y, r, s), dk(col, .45), 'opacity=".35"');
        d.f(TR(PG([0, -46, -13, -18, -5, -15]), x, y, r, s), '#FFFFFF', 'opacity=".6"');
        d.s(TR('M 0 -44 L 0 8', x, y, r, s), '#FFFFFF', 1.2, 'opacity=".55"');
        d.s(out, dk(col, .5), 1.8);
    });
});
// đá cuội tròn vát
const rockSpr = (col) => N('rock' + col, (d) => { d.c(SM([-30, 0, -26, -18, -6, -28, 18, -24, 32, -8, 30, 0]), col, { d: 4, l: 2.4, rad: true, lw: 2 }); d.f(SM([-16, -20, -4, -26, 10, -22, -2, -16]), '#FFFFFF', 'opacity=".35"'); });
// cây tiền cảnh: lá to + hoa, gốc tại (0,0)
const plantSpr = (leaf, flower, mirror) => N('plant' + leaf + flower + (mirror ? 'm' : ''), (d) => {
    const m = (p) => mirror ? TR(p, 0, 0, 0, -1, 1) : p;
    [[-.9, 120, 0], [-.45, 150, 1], [-.05, 168, 0], [.35, 140, 1], [.8, 110, 0]].forEach(([r, h, k]) => {
        const p = m(TR(`M 0 0 Q -24 ${-h * .45} 0 ${-h} Q 24 ${-h * .45} 0 0 Z`, 0, 0, r));
        d.c(p, k ? lit(leaf, .12) : leaf, { d: 6, l: 3, lw: 2, inner: (q) => q.s(m(TR(`M 0 -4 Q -2 ${-h * .5} 0 ${-h + 8}`, 0, 0, r)), lit(leaf, .45), 1.6) });
    });
    [[-.6, 130], [.2, 160], [.65, 120]].forEach(([r, h], i) => {
        const tip = m(TR(`M 0 ${-h}`.replace('M', 'M') + ' L 0 0', 0, 0, r)).match(/-?\d*\.?\d+/g).map(Number);
        const x = tip[0], y = tip[1];
        d.s(m(TR(`M 0 0 Q 4 ${-h * .5} 0 ${-h}`, 0, 0, r)), dk(leaf, .2), 2);
        for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + i; d.c(E(x + Math.cos(a) * 8, y + Math.sin(a) * 8, 7.5, 5, a), i === 1 ? '#FFE27A' : flower, { rad: true, d: 1.2, l: .8, lw: 1.2 }); }
        d.c(E(x, y, 4.6, 4.6), i === 1 ? '#FF9F43' : '#FFF3A8', { rad: true, d: 0, l: 0, lw: 1 });
    });
});
// dãy núi đa giác lặp được (chu kì W): đỉnh chính + đỉnh phụ răng cưa, mặt khuất bóng tối / mặt đón nắng, mũ tuyết tuỳ chọn
const ridgeSpr = (key, W, base, hi, amp, seed, opt) => N('ridge' + key, (d) => {
    opt = opt || {};
    const n = 2 * Math.max(2, Math.round(W / 300)), B0 = 40, main = [];
    for (let i = 0; i <= n; i++) {
        const j = i % n, x = -W / 2 + i * W / n + (j ? (hash(j * 5.7 + seed) - .5) * W / n * .4 : 0);
        main.push([x, i % 2 === 0 ? -(hi + hash(j * 7.3 + seed) * amp) : -(hi * .32 + hash(j * 3.1 + seed) * amp * .3)]);
    }
    const sub = (i) => { const [x0, y0] = main[i], [x1, y1] = main[i + 1], j = i % n, out = []; [.33, .66].forEach((k, q) => { const dy = Math.abs(y1 - y0); out.push([x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + (hash(j * 9.1 + q * 4.4 + seed) - .5) * dy * .3 - (q === 0 && y0 < y1 ? dy * .06 : 0)]); }); return out; };
    const pts = []; for (let i = 0; i < n; i++) pts.push(main[i], ...sub(i)); pts.push(main[n]);
    const flat = [].concat(...pts), sil = PG(flat.concat([W / 2, B0, -W / 2, B0]));
    d.f(sil, d.lg([[0, opt.top || lit(base, .22)], [.6, base], [1, dk(base, .06)]]));
    d.clip(sil, (q) => {
        for (let i = 0; i <= n; i += 2) {
            const p = main[i], vr = main[i + 1] || [p[0] + W / n, main[1][1]], vl = main[i - 1] || [p[0] - W / n, main[n - 1][1]], h = B0 - p[1];
            const sr = main[i + 1] ? sub(i) : [];
            // mặt khuất nắng (bên phải đỉnh) + sống núi phụ
            q.f(PG([p[0], p[1], ...[].concat(...sr), vr[0], vr[1], vr[0] - (vr[0] - p[0]) * .1, B0, p[0] + (vr[0] - p[0]) * .22, B0]), dk(base, .17), 'opacity=".85"');
            q.f(PG([p[0], p[1], p[0] + (vr[0] - p[0]) * .22, B0, p[0] + (vr[0] - p[0]) * .06, B0]), dk(base, .26), 'opacity=".35"');
            // mặt đón nắng (bên trái) + vệt sáng dọc sống núi
            q.f(PG([p[0], p[1], p[0] - (p[0] - vl[0]) * .28, p[1] + h * .5, p[0] - (p[0] - vl[0]) * .1, B0, p[0] + (vr[0] - p[0]) * .04, B0]), lit(base, .2), 'opacity=".55"');
            q.s(`M ${p[0]} ${p[1]} L ${p[0] + (vr[0] - p[0]) * .1} ${p[1] + h * .45} L ${p[0] + (vr[0] - p[0]) * .2} ${B0}`, dk(base, .3), 1.4, 'opacity=".45"');
            if (opt.snow && p[1] < -(hi + amp * .3)) {
                const L = (a, k) => [p[0] + (a[0] - p[0]) * k, p[1] + (a[1] - p[1]) * k];
                const r1 = L(vr, .3), l1 = L(vl, .3);
                q.f(PG([p[0], p[1] - 2, r1[0], r1[1], r1[0] - 10, r1[1] + 8, p[0] + (vr[0] - p[0]) * .1, p[1] + h * .2, p[0] + 2, p[1] + h * .15, p[0] - 10, p[1] + h * .24, l1[0] + 8, l1[1] + 6, l1[0], l1[1]]), '#FFFFFF', 'opacity=".95"');
                q.f(PG([p[0], p[1], r1[0], r1[1], r1[0] - 10, r1[1] + 8, p[0] + (vr[0] - p[0]) * .1, p[1] + h * .2]), '#C9DDF2', 'opacity=".9"');
            }
        }
    });
    d.s('M ' + pts.map(([x, y]) => x.toFixed(2) + ' ' + y.toFixed(2)).join(' L '), dk(base, .3), 2, 'opacity=".55"');
}, SA.QS() * .85);

/* ---------- SÀN ĐẤU: phiến đá có mạch vữa, viền nổi, cỏ hoa quanh mép ---------- */
const platformSpr = (key, o) => N('plat' + key, (d) => {
    const { cx, cy, rx, ry, side } = PLAT;
    const at = (a, k, dy) => [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k + (dy || 0)];
    // bóng mềm dưới sàn
    d.f(E(cx, cy + side + 22, rx * 1.03, ry * 1.06), o.shadow || '#3a4a7a', `opacity=".22" filter="${d.blur(10)}"`);
    // thành bên: các khối đá cong theo elip
    const wall = []; for (let i = 0; i <= 40; i++) wall.push(...at(Math.PI * i / 40, 1)); for (let i = 40; i >= 0; i--) wall.push(...at(Math.PI * i / 40, 1, side));
    d.f(PG(wall), d.lg([[0, o.sideA], [1, o.sideB]]));
    d.clip(PG(wall), (q) => {
        for (let i = 1; i < 18; i++) { const a = Math.PI * i / 18, [x, y] = at(a, 1); q.s(`M ${x} ${y} L ${x} ${y + side}`, dk(o.sideB, .25), 1.6); q.s(`M ${x + 2} ${y + 2} L ${x + 2} ${y + side - 2}`, lit(o.sideA, .35), 1); }
        const mid = []; for (let i = 0; i <= 40; i++) mid.push(...at(Math.PI * i / 40, 1, side * .5)); q.s(OP(mid), dk(o.sideB, .2), 1.4);
        const lip = []; for (let i = 0; i <= 40; i++) lip.push(...at(Math.PI * i / 40, 1, 3)); q.s(OP(lip), lit(o.sideA, .5), 3);
        if (o.sideDeco) o.sideDeco(q, at);
    });
    d.s(PG(wall), o.ink, 2.4);
    // mặt sàn + mạch vữa
    d.f(E(cx, cy, rx, ry), o.mortar);
    const rings = [[0, .26, 1], [.26, .52, 8], [.52, .76, 14], [.76, .9, 22]];
    rings.forEach(([k0, k1, n], ri) => {
        for (let i = 0; i < n; i++) {
            const gap = n === 1 ? 0 : .012 + .02 / (ri + 1), a0 = i * TAU / n + gap + ri * .2, a1 = (i + 1) * TAU / n - gap + ri * .2, kk0 = k0 ? k0 + .012 : 0, kk1 = k1 - .012;
            const pts = []; const st = 6;
            for (let s = 0; s <= st; s++) pts.push(...at(a0 + (a1 - a0) * s / st, kk1));
            if (kk0 > 0) for (let s = st; s >= 0; s--) pts.push(...at(a0 + (a1 - a0) * s / st, kk0));
            else pts.push(cx, cy);
            const tone = mix(o.topA, o.topB, hash(i * 1.7 + ri * 9) * .8);
            d.c(n === 1 ? E(cx, cy, rx * kk1, ry * kk1) : PG(pts), tone, { d: 2.2, l: 1.4, lw: 0, dark: dk(tone, .1), light: lit(tone, .55), lOp: .9, fill: tone });
            if (o.vein && hash(i + ri * 3) > .55) { const [x, y] = at((a0 + a1) / 2, (kk0 + kk1) / 2); d.s(`M ${x - 18} ${y - 2} Q ${x} ${y + 5} ${x + 20} ${y - 1}`, o.vein, 1.2, 'opacity=".55"'); }
        }
    });
    // viền đá nổi 3D (gờ cao) quanh mép
    const curbO = E(cx, cy, rx, ry), curbI = E(cx, cy, rx * .9, ry * .9);
    d.f(curbO + ' ' + curbI, d.lg([[0, lit(o.curb, .35)], [1, o.curb]]), 'fill-rule="evenodd"');
    d.s(E(cx, cy, rx * .9, ry * .9), dk(o.curb, .3), 2);
    d.s(EH(cx, cy - 1.5, rx * .95, ry * .95, true), lit(o.curb, .6), 2.4, 'opacity=".8"');
    for (let i = 0; i < 36; i++) { const a = i * TAU / 36, [x0, y0] = at(a, .9), [x1, y1] = at(a, 1); d.s(`M ${x0} ${y0} L ${x1} ${y1}`, dk(o.curb, .22), 1.2); }
    d.s(curbO, o.ink, 2.4);
    if (o.inlay) o.inlay(d, at);
    // cỏ + hoa nhỏ mọc quanh mép ngoài
    for (let i = 0; i < 46; i++) {
        const a = i * TAU / 46 + hash(i) * .08, [x, y] = at(a, 1.0, 2), s = .5 + hash(i * 3.3) * .45, col = hash(i * 2.2) > .5 ? o.grass : lit(o.grass, .15);
        const blades = [[-8, 16, -.5], [-3, 22, -.15], [3, 20, .2], [8, 14, .55]];
        blades.forEach(([bx, h, r]) => { const p = TR(`M -2.4 0 Q ${r * 5} ${-h * .55} ${r * 12} ${-h} Q ${1.5 + r * 4} ${-h * .5} 2.4 0 Z`, x + bx * s, y, 0, s); d.f(p, col); });
        if (hash(i * 5.1) > .62) { const fc = o.flowers[i % o.flowers.length], fy = y - 14 * s; for (let k = 0; k < 5; k++) { const ang = k * TAU / 5; d.f(E(x + 2 + Math.cos(ang) * 3.4 * s, fy + Math.sin(ang) * 3.4 * s, 3.1 * s, 2.3 * s, ang), fc); } d.f(E(x + 2, fy, 1.8 * s, 1.8 * s), '#FFE27A'); }
    }
}, SA.QS() * 1.05);
// vòng rune phát sáng dịu ở tâm sàn (Canvas, xoay chậm)
function runeRing(g, t, col, glowCol) {
    const { cx, cy, rx, ry } = PLAT, k = ry / rx;
    g.save(); g.translate(cx, cy); g.scale(1, k);
    glow(g, 0, 0, rx * .34, glowCol, .28, true);
    g.lineWidth = 3; g.strokeStyle = rgba(col, .5); g.setLineDash([14, 10]); g.lineDashOffset = -t * 18; g.beginPath(); g.arc(0, 0, rx * .22, 0, TAU); g.stroke();
    g.setLineDash([]); g.lineWidth = 2; g.strokeStyle = rgba(col, .35); g.beginPath(); g.arc(0, 0, rx * .26, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, rx * .12, 0, TAU); g.stroke();
    g.rotate(t * .08); g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rx * .2, Math.sin(a) * rx * .2); } g.closePath(); g.strokeStyle = rgba(col, .3); g.stroke();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.save(); g.rotate(a); g.translate(0, -rx * .175); g.globalAlpha *= .45 + .35 * Math.sin(t * 2 + i); AR.glyph(g, ['x', '+', '²', '−', '=', '0', '³', '÷'][i], 0, 0, 22, col, null); g.restore(); }
    g.restore();
    const pulse = .5 + .5 * Math.sin(t * 1.6);
    g.beginPath(); g.ellipse(cx, cy, rx * .9, ry * .9, 0, 0, TAU); g.lineWidth = 5; g.strokeStyle = rgba(glowCol, .14 + pulse * .16); g.stroke();
    for (let i = 0; i < 3; i++) { const a = t * .7 + i * TAU / 3; glow(g, cx + Math.cos(a) * rx * .95, cy + Math.sin(a) * ry * .95, 22, glowCol, .7); }
}
const plat = (key, o) => (g, t) => { const s = platformSpr(key, o); if (!D(g, s)) return OLDS[+key[0]].floor(g, t); if (o.over) o.over(g, t); runeRing(g, t, o.rune, o.glow); };
// trải cỏ / hoa / đá trên dải đất tầm trung (bỏ vùng giữa nếu cần)
function scatter(g, v, t, y0, y1, cell, items, seed, skip) {
    tile(v, cell, (x, i) => {
        if (skip && Math.abs(x) < skip) return;
        const h = hash(i * 1.37 + seed), it = items[Math.floor(h * items.length) % items.length], s = it.s * (.7 + hash(i * 2.9 + seed) * .6), y = y0 + hash(i * 4.1 + seed) * (y1 - y0);
        const sw = it.sway ? wind(t + x * .004) * .06 : 0;
        DP(g, it.spr(), x + (hash(i * 6.2 + seed) - .5) * cell * .6, y, sw, s * (1 + (y - y0) / 600));
    }, 0);
}

/* =====================================================================
   1 — THUNG LŨNG TINH THỂ SUỐI NGỌC
   ===================================================================== */
const cliffShape = [-280, 0, -258, -140, -214, -250, -150, -330, -60, -372, 60, -392, 160, -362, 258, -300, 328, -178, 360, 0];
const cliffSpr = (key, rock, grassC, crysC, falls) => N('cliff' + key, (d) => {
    const sil = PG(cliffShape);
    d.c(sil, rock, {
        d: 14, l: 5, rim: 3, lw: 2.6, inner: (q) => {
            [[-258, -140, -214, -250, -120, -200, -170, -90], [-150, -330, -60, -372, -20, -282, -118, -252], [60, -392, 160, -362, 118, -282, 28, -300], [-170, -90, -120, -200, -40, -150, -80, -40]].forEach(p => q.f(PG(p), lit(rock, .22), 'opacity=".75"'));
            [[160, -362, 258, -300, 236, -200, 140, -250], [258, -300, 328, -178, 282, -92, 220, -170], [328, -178, 360, 0, 300, 0, 270, -80], [118, -282, 236, -200, 180, -90, 90, -160]].forEach(p => q.f(PG(p), dk(rock, .16), 'opacity=".8"'));
            q.s('M -214 -250 L -120 -200 L -40 -150 L 90 -160 L 220 -170 M -60 -372 L -20 -282 L 28 -300 L 118 -282 M -120 -200 L -170 -90 M 90 -160 L 180 -90', dk(rock, .22), 1.8);
            q.s('M -230 -60 L -210 -40 L -220 -20 M 240 -120 L 256 -100 L 248 -84 M 40 -230 L 54 -214', dk(rock, .3), 1.6);
            q.f(EH(40, 0, 340, 60, true), dk(rock, .18), 'opacity=".55"');
        }
    });
    // thảm cỏ phủ đỉnh có rủ giọt
    const cap = 'M -266 -112 Q -250 -170 -214 -252 Q -180 -300 -150 -332 Q -100 -360 -60 -374 Q 0 -400 60 -394 Q 120 -390 160 -364 Q 220 -334 260 -302 Q 270 -282 254 -278 Q 240 -262 226 -276 Q 210 -258 196 -286 Q 176 -300 160 -320 Q 120 -344 70 -350 Q 40 -334 20 -356 Q -20 -340 -54 -344 Q -90 -324 -120 -318 Q -150 -300 -170 -268 Q -186 -244 -196 -226 Q -214 -196 -228 -160 Q -244 -128 -266 -112 Z';
    d.c(cap, grassC, { d: 4, l: 2.4, rad: true, lw: 2.2, inner: (q) => q.s('M -240 -150 Q -200 -260 -140 -326 Q -60 -376 60 -384 Q 160 -370 250 -300', lit(grassC, .5), 3, 'opacity=".8"') });
    [[-212, -232, 18], [-160, -300, 14], [-90, -334, 20], [34, -350, 16], [130, -334, 22], [210, -282, 14]].forEach(([x, y, h]) => d.c(`M ${x - 5} ${y} Q ${x - 6} ${y + h} ${x} ${y + h + 4} Q ${x + 6} ${y + h} ${x + 5} ${y} Z`, dk(grassC, .06), { d: 1.4, l: 0, lw: 1.6 }));
    // cụm tinh thể nằm trên vách
    const cr = (x, y, s, r) => { [[-14, -.35, .8], [0, 0, 1.15], [15, .38, .75]].forEach(([dx, rr, k]) => { const p = TR(PG([0, -46, 13, -18, 10, 10, -10, 10, -13, -18]), x + dx * s, y, r + rr, s * k); d.f(p, d.lg([[0, lit(crysC, .6)], [.5, crysC], [1, dk(crysC, .35)]])); d.f(TR(PG([0, -46, 13, -18, 10, 10, 0, 10]), x + dx * s, y, r + rr, s * k), dk(crysC, .45), 'opacity=".35"'); d.f(TR(PG([0, -46, -13, -18, -5, -15]), x + dx * s, y, r + rr, s * k), '#FFFFFF', 'opacity=".6"'); d.s(p, dk(crysC, .5), 1.8); }); };
    cr(-120, -190, 1.1, -.1); cr(-200, -70, .85, -.25); cr(60, -250, 1.25, .05); cr(150, -150, .9, .2); cr(-20, -90, .75, 0);
    if (falls) {
        // thác nước: thân thác 3 dải cong mềm + bọt + hồ dưới chân
        const body = 'M -176 -318 Q -150 -326 -118 -320 Q -96 -200 -84 -4 L -206 -4 Q -196 -200 -176 -318 Z';
        d.f(body, d.lg([[0, '#F2FDFF'], [.4, '#C6F0FF'], [1, '#8FDCF5']]));
        d.clip(body, (q) => { [['M -170 -318 Q -184 -160 -196 -4', '#A9E6FA'], ['M -148 -324 Q -150 -160 -146 -4', '#9ADDF5'], ['M -126 -320 Q -110 -160 -98 -4', '#B4ECFC']].forEach(([p, c]) => q.s(p, c, 10, 'opacity=".75"')); q.s('M -160 -320 Q -168 -160 -172 -4', '#FFFFFF', 3, 'opacity=".8"'); q.s('M -136 -322 Q -130 -160 -122 -4', '#FFFFFF', 2.4, 'opacity=".7"'); });
        d.s(body, '#5AB6D8', 2);
        d.c('M -186 -326 Q -150 -340 -108 -324 Q -112 -316 -150 -318 Q -180 -316 -186 -326 Z', '#E8FBFF', { d: 1, l: 0, lw: 1.6, ink: '#5AB6D8' });
        d.f(E(-146, -2, 92, 18), d.rg([[0, '#E6FBFF'], [.7, '#A6E6F7'], [1, '#7FD1EA']]));
        d.s(E(-146, -2, 92, 18), '#5AB6D8', 1.8);
    }
});
const waterfallFx = (g, t, ox, oy) => {     // dải nước chảy theo đường cong + bọt sương (Canvas)
    g.save(); g.translate(ox, oy); g.lineCap = 'round';
    [['M', -170, -318, -184, -160, -196, -4], ['M', -148, -324, -150, -160, -146, -4], ['M', -126, -320, -110, -160, -98, -4], ['M', -160, -320, -168, -160, -172, -4], ['M', -136, -322, -130, -160, -122, -4]].forEach((c, i) => {
        g.beginPath(); g.moveTo(c[1], c[2]); g.quadraticCurveTo(c[3], c[4], c[5], c[6]);
        g.setLineDash([26 + i * 6, 40 + i * 9]); g.lineDashOffset = -(t * (190 + i * 22)) % 1000; g.lineWidth = i < 3 ? 4 : 2.2; g.strokeStyle = 'rgba(255,255,255,' + (i < 3 ? .85 : .65) + ')'; g.stroke();
    });
    g.setLineDash([]);
    for (let i = 0; i < 10; i++) { const ph = (t * .8 + i / 10) % 1, x = -146 + (i - 4.5) * 17 + Math.sin(i * 3.1) * 6; g.beginPath(); g.ellipse(x, -6 - ph * 22, 12 + ph * 16, 8 + ph * 8, 0, 0, TAU); g.fillStyle = 'rgba(255,255,255,' + (.85 * (1 - ph)) + ')'; g.fill(); }
    glow(g, -146, -16, 120, '#FFFFFF', .35, true);
    for (let i = 0; i < 4; i++) { const k = ((t * .35 + i / 4) % 1); g.beginPath(); g.ellipse(-146, 2, 20 + k * 80, (20 + k * 80) * .2, 0, 0, TAU); g.lineWidth = 1.8; g.strokeStyle = 'rgba(255,255,255,' + (.7 * (1 - k)) + ')'; g.stroke(); }
    g.restore();
};
const streamSpr = () => N('stream1', (d) => {
    const p = 'M 560 -152 Q 470 -140 430 -118 Q 380 -92 300 -82 Q 230 -74 180 -60 L 240 -46 Q 330 -60 400 -76 Q 470 -96 520 -124 Q 560 -140 640 -148 Z';
    d.f(p, d.lg([[0, '#D8F6FF'], [1, '#8EDDF2']])); d.clip(p, (q) => { q.s('M 560 -146 Q 470 -128 410 -102 Q 330 -76 220 -60', '#FFFFFF', 2.4, 'opacity=".7"'); });
    d.s(p, '#5DB4D2', 1.6);
});
const meadowSpr = (key, cols) => N('meadow' + key, (d) => {
    const W = 1600, top = -40;
    const band = PG([-W / 2, top, W / 2, top, W / 2, 240, -W / 2, 240]);
    d.f(band, d.lg([[0, cols[0]], [1, cols[1]]]));
    d.clip(band, (q) => {
        for (let i = 0; i < 9; i++) { const y = top + 14 + i * 26, ph = hash(i * 9.1) * 6; const pts = []; for (let x = -W / 2 - 40; x <= W / 2 + 40; x += 80) pts.push(x, y + Math.sin(x / W * TAU * (i % 3 + 1) + ph) * 7); q.s(OP(pts), i % 2 ? lit(cols[0], .18) : dk(cols[1], .08), 7 + i * 1.2, 'opacity=".45"'); }
        for (let i = 0; i < 70; i++) { const x = -W / 2 + hash(i * 1.9) * W, y = top + 10 + hash(i * 2.7) * 220, s = .6 + hash(i * 3.3) * .8; q.f(E(x, y, 3 * s, 2 * s), i % 3 ? lit(cols[0], .5) : (cols[2] || '#FFFFFF'), 'opacity=".75"'); }
    });
}, SA.QS() * .85);

SC.S[1] = Object.assign(SC.S[1], {
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#3FA9EE', '#74CCF8', '#B6E9FF', '#E4FAFF', '#F6FFF9'], -1150, HZ + 40));
        glow(g, -720, -760, 440, '#FFF4C0', .7, true); glow(g, -720, -760, 120, '#FFFBE6', .95);
        clouds(g, v, t, [[-900, -770, 1.35, .95, 0], [-250, -890, .95, .85, 1], [480, -740, 1.5, .95, 2], [1180, -850, 1.1, .9, 0], [180, -640, .8, .7, 1]], '#FFFFFF', '#BFE0F5', 5);
    },
    far(g, v, t) {
        const r1 = ridgeSpr('1a', 1560, '#8FC3E3', 210, 120, 1.3, { snow: true, top: '#C9E6F7' }), r2 = ridgeSpr('1b', 1300, '#86CFA8', 120, 60, 4.1, { top: '#B4E8C4' });
        tile(v, 1560, (x) => DP(g, r1, x, HZ - 10), 0);
        g.save(); g.globalAlpha *= .55; fillView(g, v, vgrad(g, ['rgba(214,240,255,0)', 'rgba(214,240,255,.95)'], HZ - 260, HZ - 20), HZ - 260, HZ + 40); g.restore();
        tile(v, 1300, (x) => DP(g, r2, x, HZ - 5), 300);
        fillView(g, v, vgrad(g, ['rgba(230,250,245,0)', 'rgba(230,250,245,.85)'], HZ - 110, HZ + 10), HZ - 110, HZ + 60);
    },
    mid(g, v, t) {
        fillView(g, v, vgrad(g, ['#A6E58A', '#88D46E', '#6DC35A', '#5BB34C'], HZ - 20, 520), HZ - 20);
        const m = meadowSpr('1', ['#A3E487', '#6CC25A', '#FFF3B0']); tile(v, 1600, (x) => DP(g, m, x, HZ), 0);
        D(g, streamSpr());
        for (let i = 0; i < 6; i++) { const k = ((t * .15 + i / 6) % 1); star4(g, 560 - k * 380, -150 + k * 90, 4 + 3 * Math.sin(t * 3 + i), '#fff', .9); }
        scatter(g, v, t, HZ + 30, HZ + 340, 115, [{ spr: () => tuftSpr('#5DBB4C', '#FF9FC4'), s: 1, sway: true }, { spr: () => tuftSpr('#4FAE45'), s: 1.1, sway: true }, { spr: () => rockSpr('#B5C6D6'), s: .8 }], 3, 0);
        DP(g, cliffSpr('L1', '#9CB8CF', '#8ED07C', '#6FE6EC', false), -820, HZ + 50, 0, -1, 1);
        DP(g, cliffSpr('R1', '#9CB8CF', '#8ED07C', '#6FE6EC', true), 840, HZ + 50);
        waterfallFx(g, t, 840, HZ + 50);
        [[-940, -330], [-700, -250], [760, -280], [980, -210]].forEach(([x, y], i) => star4(g, x, y, 6 + 4 * Math.sin(t * 3 + i * 2), '#fff', .9, t));
    },
    floor: plat('1', { sideA: '#AFC2D6', sideB: '#7F96B1', topA: '#EEF4FA', topB: '#C9D8E7', mortar: '#9FB3C9', curb: '#B9CADC', ink: '#4F6684', rune: '#20C9B6', glow: '#7FF5E6', grass: '#62C150', flowers: ['#FF9FC4', '#FFE066', '#8FD3FF'], vein: '#AFC0D2' }),
    front(g, v, t) {
        godRays(g, v, t, '#FFF6C8', -900, .13);
        motes(g, v, t, 22, this.motes, 'glow', 1); motes(g, v, t, 8, ['#FFB3D1', '#FFFFFF'], 'petal', 11);
        frontPlants(g, v, t, '#4FAE45', '#FF9FC4');
    }
});

/* ---------- cây tiền cảnh hai góc dưới, lắc theo gió ---------- */
function frontPlants(g, v, t, leaf, flower) {
    const L = plantSpr(leaf, flower, false), Rr = plantSpr(leaf, flower, true);
    DP(g, L, v.l + 40, v.b + 30, wind(t) * .05, 1.05); DP(g, L, v.l + 150, v.b + 60, wind(t + .7) * .06, .7);
    DP(g, Rr, v.r - 40, v.b + 30, wind(t + .3) * .05, 1.05); DP(g, Rr, v.r - 160, v.b + 64, wind(t + 1.1) * .06, .66);
}

/* =====================================================================
   2 — THƯ VIỆN TRÊN MÂY HOÀNG HÔN (đảo thư viện bay + đèn lồng)
   ===================================================================== */
const islandSpr = (key, big) => N('isl' + key, (d) => {
    const s = big ? 1 : .62;
    const under = TR('M -150 0 Q -120 70 -60 110 Q -20 170 6 210 Q 30 160 70 110 Q 130 60 150 0 Z', 0, 0, 0, s);
    d.c(under, '#B48ED8', { d: 10, l: 4, rim: 2, rimCol: '#FFD3EA', inner: (q) => { q.f(TR(PG([-150, 0, -60, 110, -20, 40]), 0, 0, 0, s), '#D2B4F0', 'opacity=".7"'); q.f(TR(PG([150, 0, 70, 110, 20, 50]), 0, 0, 0, s), '#8F68C0', 'opacity=".7"'); q.s(TR('M -110 40 L -60 60 L -20 40 L 30 70 L 90 40', 0, 0, 0, s), '#9C78C8', 1.6); } });
    [[-60, 90, .6, -.3], [40, 100, .5, .3], [4, 170, .45, 0]].forEach(([x, y, k, r]) => { const p = TR(PG([0, 28, 10, 6, 7, -14, -7, -14, -10, 6]), x * s, y * s, r, k * s * 1.4); d.f(p, d.lg([[0, '#FFE6FA'], [1, '#C084FC']])); d.s(p, '#7A4AB8', 1.4); });
    d.c(TR(EH(0, 0, 152, 26, true) + '', 0, 0, 0, s), '#9EDB8A', { d: 2, l: 2, lw: 2 });
    d.c(TR('M -152 0 Q 0 30 152 0 Q 0 16 -152 0 Z', 0, 0, 0, s), '#86C873', { d: 0, l: 0, lw: 1.6 });
    // tháp thư viện: thân đá kem, cửa sổ vòm sáng, mái chóp tím, kệ sách lộ ra
    const T = (p) => TR(p, 0, 0, 0, s);
    d.c(T(R(-60, -170, 120, 172, 10)), '#FFF3E2', { d: 6, l: 3, rim: 1.6, inner: (q) => { for (let y = -150; y < 0; y += 22) q.s(T(`M -60 ${y} L 60 ${y}`), '#EBD7C0', 1.2); } });
    [[-30, -120], [30, -120], [-30, -60], [30, -60]].forEach(([x, y]) => { d.f(T(`M ${x - 12} ${y + 22} L ${x - 12} ${y} Q ${x} ${y - 16} ${x + 12} ${y} L ${x + 12} ${y + 22} Z`), d.lg([[0, '#FFF2B0'], [1, '#FFB86B']])); d.s(T(`M ${x - 12} ${y + 22} L ${x - 12} ${y} Q ${x} ${y - 16} ${x + 12} ${y} L ${x + 12} ${y + 22} Z`), '#A0703A', 1.6); d.s(T(`M ${x} ${y - 8} L ${x} ${y + 22} M ${x - 12} ${y + 8} L ${x + 12} ${y + 8}`), '#A0703A', 1.2); });
    d.c(T('M -76 -168 L 0 -262 L 76 -168 Z'), '#8E6AE0', { d: 6, l: 3, rim: 1.6, inner: (q) => { for (let i = -3; i <= 3; i++) q.s(T(`M ${i * 18} -168 L 0 -258`), dk('#8E6AE0', .2), 1.2); } });
    d.c(T(R(-80, -174, 160, 12, 5)), '#F6C445', { d: 1.4, l: 1, lw: 1.6 });
    d.c(T(STAR(0, -272, 12, 5)), '#FFE27A', { rad: true, d: 1, l: .8, lw: 1.4 });
    if (big) { const cols = ['#F47FB0', '#6FB8FF', '#FFD34F', '#8FE07A', '#B79CF2', '#FF9F6B']; d.c(R(70, -84, 70, 84, 6), '#D69863', { d: 3, l: 1.6 }); [-70, -40].forEach((sy, r) => { d.f(R(76, sy + 32, 58, 4, 1), '#A8653A'); for (let i = 0; i < 6; i++) { const h = 22 + hash(i + r * 7) * 8; d.f(R(78 + i * 9, sy + 32 - h, 8, h, 1.5), cols[(i + r) % 6]); d.f(R(78 + i * 9, sy + 34 - h, 8, 2.5, 1), '#FFFFFF', 'opacity=".45"'); } }); }
});
const lanternSpr = () => N('lantern', (d) => {
    d.glow(0, 22, 56, 56, '#FFD66B', .55);
    d.c(R(-9, -3, 18, 6, 2), '#E2563F', { d: 1, l: .6, lw: 1.4 });
    d.c(E(0, 22, 18, 24), '#FFD873', { rad: true, d: 3, l: 2, ink: '#A0601A', inner: (q) => { q.s('M -10 4 Q -14 22 -10 40 M 0 -2 L 0 46 M 10 4 Q 14 22 10 40', '#E8A03A', 1.4); } });
    d.c(R(-9, 43, 18, 6, 2), '#E2563F', { d: 1, l: .6, lw: 1.4 });
    d.s('M 0 49 L 0 62', '#E2563F', 2); d.s('M -3 62 L 0 70 L 3 62', '#E2563F', 1.6);
});
SC.S[2] = Object.assign(SC.S[2], {
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#8E86EE', '#BC9CEE', '#E9A8D6', '#FFC0B9', '#FFDDB8', '#FFF0D2'], -1150, HZ + 60));
        glow(g, 360, HZ - 100, 560, '#FFE2A8', .75, true); glow(g, 360, HZ - 100, 140, '#FFF6DA', 1);
        clouds(g, v, t, [[-800, -720, 1.4, .95, 2], [-60, -870, 1.05, .85, 0], [660, -770, 1.6, .9, 1], [1280, -640, 1.2, .9, 2], [200, -560, .8, .7, 0]], '#FFEAF3', '#EAA6CC', 6);
    },
    far(g, v, t) {
        tile(v, 620, (x, i) => { g.save(); g.globalAlpha *= .55; DP(g, islandSpr('s'), x, HZ - 150 - hash(i) * 150 + Math.sin(t * .4 + i) * 8, 0, .55); g.restore(); }, 140);
        fillView(g, v, vgrad(g, ['rgba(255,214,230,0)', 'rgba(255,224,236,.85)'], HZ - 220, HZ + 10), HZ - 220, HZ + 40);
        clouds(g, v, t, [[-1000, HZ - 10, 1.9, 1, 2], [-300, HZ + 12, 2.3, 1, 0], [500, HZ - 4, 2.1, 1, 1], [1200, HZ + 6, 2.2, 1, 2]], '#FFF2F8', '#EFB9D6', 3);
    },
    mid(g, v, t) {
        fillView(g, v, vgrad(g, ['#FFE6F1', '#F6CFE6', '#E7C2EE', '#D9B6EE'], HZ, 520), HZ);
        tile(v, 330, (x, i) => { const sp = cloudSpr(i % 3, '#FFFFFF', '#E8B8D8'); DP(g, sp, x, HZ + 40 + (i % 2) * 34, 0, 1.25 + (i % 3) * .12); }, (t * 8) % 330);
        tile(v, 420, (x, i) => { const sp = cloudSpr((i + 1) % 3, '#FFF8FB', '#E2B0D4'); DP(g, sp, x, HZ + 150 + (i % 2) * 30, 0, 1.5); }, -(t * 5) % 420);
        [[-860, HZ - 60, 1, 1], [880, HZ - 90, .95, 3]].forEach(([x, y, s, k]) => DP(g, islandSpr('b', true), x, y + Math.sin(t * .8 + k) * 10, Math.sin(t * .5 + k) * .02, s));
        [[-1300, HZ - 180, .62, 5], [1340, HZ - 160, .66, 7]].forEach(([x, y, s, k]) => DP(g, islandSpr('s'), x, y + Math.sin(t * .8 + k) * 10, 0, s * 1.4));
        tile(v, 290, (x, i) => {
            if (Math.abs(x) < 320) return;
            const y = -560 - hash(i) * 130, sw = wind(t + x * .003) * .12, s = .9 + hash(i * 3) * .4;
            g.save(); g.translate(x, y - 200); g.rotate(sw);
            g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 200); g.strokeStyle = 'rgba(150,110,80,.6)'; g.lineWidth = 1.6; g.stroke();
            g.translate(0, 200); g.scale(s, s); D(g, lanternSpr()); g.restore();
        }, 80);
    },
    floor: plat('2', { sideA: '#EBDDFF', sideB: '#BFA8EE', topA: '#FFF9EF', topB: '#F1DFCD', mortar: '#D8C2E4', curb: '#E6D5FF', ink: '#9A7BC8', rune: '#B07AE8', glow: '#FFB8E6', shadow: '#9a6aa8', grass: '#8FD47C', flowers: ['#FFB3D1', '#FFE066', '#D8B4FE'],
        inlay: (d, at) => { d.f(STAR(PLAT.cx, PLAT.cy, 120, 52, 8).replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (m, x, y) => x + ' ' + (PLAT.cy + (y - PLAT.cy) * PLAT.ry / PLAT.rx)), '#F6C445', 'opacity=".22"'); } }),
    front(g, v, t) {
        godRays(g, v, t, '#FFD8A8', -500, .12);
        motes(g, v, t, 14, this.motes, 'petal', 2); motes(g, v, t, 6, this.motes, 'page', 3); motes(g, v, t, 12, ['#FFE7A0'], 'glow', 4);
        frontPlants(g, v, t, '#7FC86A', '#FFB3D1');
    }
});

/* =====================================================================
   3 — QUẢNG TRƯỜNG GƯƠNG NƯỚC CẦU VỒNG (cột đá trắng + mặt nước phản chiếu)
   ===================================================================== */
const columnSpr = (key, h, broken) => N('col' + key, (d) => {
    d.c(R(-44, -16, 88, 18, 5), '#F2F6FF', { d: 3, l: 2, ink: '#6F86A8' });
    d.c(R(-38, -26, 76, 12, 4), '#F6F9FF', { d: 2, l: 1.4, ink: '#6F86A8' });
    const top = broken ? -h * .62 : -h;
    const shaft = broken ? PG([-30, -26, 30, -26, 30, top + 18, 18, top + 6, 6, top + 22, -8, top, -22, top + 14, -30, top + 8]) : R(-30, top, 60, h - 26, 4);
    d.c(shaft, '#F4F8FF', { d: 7, l: 3, rim: 2, rimCol: '#DFF6FF', ink: '#6F86A8', inner: (q) => { for (let k = -20; k <= 20; k += 10) q.s(`M ${k} ${top + 4} L ${k} -28`, k > 0 ? '#C9D6EA' : '#FFFFFF', 3, 'opacity=".8"'); } });
    if (!broken) {
        d.c(R(-40, top - 12, 80, 14, 4), '#F6F9FF', { d: 2, l: 1.4, ink: '#6F86A8' });
        d.c(`M -48 ${top - 12} Q -54 ${top - 26} -40 ${top - 30} L 40 ${top - 30} Q 54 ${top - 26} 48 ${top - 12} Z`, '#F6C445', { d: 2, l: 1.4, lw: 1.8, inner: (q) => { q.s(`M -40 ${top - 20} Q -34 ${top - 26} -28 ${top - 20} M 40 ${top - 20} Q 34 ${top - 26} 28 ${top - 20}`, '#B9801A', 1.6); } });
        d.c(R(-52, top - 44, 104, 16, 4), '#F2F6FF', { d: 2, l: 1.4, ink: '#6F86A8' });
    }
    // dây leo xanh quấn cột
    const pts = []; const H2 = (broken ? h * .6 : h) - 30;
    for (let k = 0; k <= 16; k++) pts.push(Math.sin(k * .9 + h) * 28, -26 - k * H2 / 16);
    d.s(OP(pts), '#3F9A3A', 3.4);
    for (let k = 1; k < 16; k += 2) { const x = pts[k * 2], y = pts[k * 2 + 1], r = k % 4 ? .7 : -.7; d.c(TR(E(8, 0, 9, 5), x, y, r), k % 3 ? '#6CCB5A' : '#8FE07A', { d: 1, l: .6, lw: 1.2 }); }
});
const lotusSpr = (flower) => N('lotus' + (flower ? 1 : 0), (d) => {
    d.f(E(0, 4, 50, 13), '#3E9FC8', 'opacity=".25"');
    d.c('M 0 0 L 44 -4 Q 46 10 20 14 Q -20 18 -44 6 Q -50 -8 -20 -12 Q 10 -14 40 -10 Z', '#6CC56A', { d: 3, l: 2, lw: 1.8, inner: (q) => q.s('M 0 0 L -30 -2 M 0 0 L -14 10 M 0 0 L 16 9 M 0 0 L 20 -10', '#4FA54E', 1.2) });
    if (flower) { [[-.7, '#FFB3D1'], [.7, '#FFB3D1'], [-.3, '#FFC7DE'], [.3, '#FFC7DE'], [0, '#FFD6E6']].forEach(([r, c]) => d.c(TR('M 0 0 Q -9 -12 0 -26 Q 9 -12 0 0 Z', 0, -2, r), c, { d: 2, l: 1, lw: 1.4, ink: '#D0608E' })); d.f(E(0, -6, 4, 3), '#FFE066'); }
});
const stepSpr = () => N('step3', (d) => { d.f(E(0, 6, 46, 12), '#FFFFFF', 'opacity=".55"'); d.c(E(0, 0, 38, 11), '#E9F0FA', { d: 3, l: 2, ink: '#7F98BC', inner: (q) => q.s('M -16 -2 L 6 2 L 18 -3', '#C4D2E6', 1.2) }); });
const templeSpr = () => N('temple', (d) => {
    d.c('M -150 -130 L 0 -186 L 150 -130 Z', '#FBFDFF', { d: 4, l: 2, ink: '#9AB0CC', inner: (q) => q.f(E(0, -150, 18, 10), '#CFE2F6') });
    d.c(R(-150, -132, 300, 16, 3), '#F4F8FF', { d: 2, l: 1, ink: '#9AB0CC' });
    for (let i = 0; i < 7; i++) d.c(R(-136 + i * 44, -116, 18, 108, 3), '#F7FAFF', { d: 3, l: 1.4, ink: '#9AB0CC' });
    d.c(R(-160, -8, 320, 12, 3), '#EEF4FC', { d: 2, l: 1, ink: '#9AB0CC' });
});
SC.S[3] = Object.assign(SC.S[3], {
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#4FB6F6', '#86D2FF', '#C2EBFF', '#EEFAFF'], -1150, HZ + 40));
        const cols = ['#FF7A7A', '#FFB45A', '#FFE86A', '#7EE07A', '#6FC8FF', '#8F8CFF', '#C78CFF'];
        g.save(); g.globalAlpha *= .3; cols.forEach((c, i) => { g.beginPath(); g.arc(-80, HZ + 120, 980 - i * 16, Math.PI * 1.08, Math.PI * 1.92); g.lineWidth = 17; g.strokeStyle = c; g.stroke(); }); g.restore();
        clouds(g, v, t, [[-900, -800, 1.3, .95, 0], [-120, -700, 1, .9, 1], [600, -860, 1.4, .95, 2], [1300, -740, 1.1, .9, 0]], '#FFFFFF', '#C6E2F6', 5);
    },
    far(g, v, t) {
        const r = ridgeSpr('3', 1400, '#9BDDBE', 100, 70, 2.2, { top: '#C6F0DA' });
        tile(v, 1400, (x) => DP(g, r, x, HZ), 0);
        DP(g, templeSpr(), -520, HZ - 40, 0, .9);
        fillView(g, v, vgrad(g, ['rgba(230,248,255,0)', 'rgba(230,248,255,.85)'], HZ - 150, HZ + 10), HZ - 150, HZ + 40);
    },
    mid(g, v, t) {
        fillView(g, v, vgrad(g, ['#C4EEFC', '#9ADCF4', '#74C8EA', '#5AB8E2'], HZ - 10, 520), HZ - 10);
        // phản chiếu dãy đồi xa trên mặt nước + dải sáng trời
        g.save(); g.globalAlpha *= .22; tile(v, 1400, (x) => { const r = ridgeSpr('3', 1400, '#9BDDBE', 100, 70, 2.2, { top: '#C6F0DA' }); g.save(); g.translate(x, HZ + 2); g.scale(1, -.55); D(g, r); g.restore(); }, 0); g.restore();
        for (let i = 0; i < 4; i++) fillView(g, v, `rgba(255,255,255,${.14 - i * .025})`, HZ + 40 + i * 70, HZ + 52 + i * 70);
        const cols = [[-600, 360, 'a'], [-860, 300, 'b'], [630, 360, 'a'], [890, 300, 'b'], [-1120, 240, 'c'], [1150, 230, 'c']];
        // bóng phản chiếu trên mặt nước (lật dọc, mờ dần, gợn sóng ngang)
        g.save(); g.globalAlpha *= .3;
        cols.forEach(([x, h, k], i) => { g.save(); g.translate(x + Math.sin(t * 1.2 + i) * 3, HZ + 64); g.scale(1, -.72); D(g, columnSpr(k, h, k === 'c')); g.restore(); });
        g.restore();
        g.save(); g.lineCap = 'round';
        for (let i = 0; i < 16; i++) { const y = HZ + 14 + i * 22, x = ((hash(i) * 2400 + t * 14 * (1 + i % 3)) % 2600) - 1300; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + i * 6, y); g.lineWidth = 2.4; g.strokeStyle = 'rgba(255,255,255,.7)'; g.stroke(); }
        g.restore();
        cols.forEach(([x, h, k]) => DP(g, columnSpr(k, h, k === 'c'), x, HZ + 62));
        scatter(g, v, t, HZ + 70, HZ + 330, 210, [{ spr: () => lotusSpr(true), s: 1 }, { spr: () => lotusSpr(false), s: 1.1 }, { spr: () => stepSpr(), s: 1 }], 21, 0);
        for (let i = 0; i < 5; i++) { const k = ((t * .3 + i / 5) % 1); g.beginPath(); g.ellipse([-620, 640, -420, 480, -900][i], HZ + 90 + i * 14, 16 + k * 70, (16 + k * 70) * .22, 0, 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,' + (.75 * (1 - k)) + ')'; g.stroke(); }
    },
    floor: plat('3', { sideA: '#F6F9FF', sideB: '#C9D8EC', topA: '#F3FAFF', topB: '#CBE6F6', mortar: '#AFC7DE', curb: '#E9F1FC', ink: '#6E8FB8', rune: '#3E9CF0', glow: '#A9E6FF', grass: '#74CC84', flowers: ['#8FD3FF', '#FFFFFF', '#FFE066'], vein: '#B9CCE2',
        over: (g, t) => {   // lớp gương nước mỏng trên mặt sàn: mây trôi phản chiếu + gợn sóng
            const { cx, cy, rx, ry } = PLAT;
            g.save(); g.beginPath(); g.ellipse(cx, cy, rx * .88, ry * .88, 0, 0, TAU); g.clip();
            g.fillStyle = 'rgba(150,220,250,.22)'; g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
            g.globalAlpha *= .45; [[-220 + (t * 6) % 200, -6, .8], [260 - (t * 4) % 160, 40, .6]].forEach(([x, y, k], i) => { const sp = cloudSpr(i, '#FFFFFF', '#D6EEFA'); DP(g, sp, x, y, 0, k, k * .4); });
            g.restore();
            for (let i = 0; i < 4; i++) { const k = ((t * .35 + i / 4) % 1); g.beginPath(); g.ellipse([-300, 200, -60, 340][i], [50, 10, -20, 70][i], 20 + k * 120, (20 + k * 120) * .22, 0, 0, TAU); g.lineWidth = 2.2; g.strokeStyle = rgba('#ffffff', .8 * (1 - k)); g.stroke(); }
        } }),
    front(g, v, t) { godRays(g, v, t, '#FFFFFF', -700, .12); motes(g, v, t, 22, this.motes, 'glow', 5); frontPlants(g, v, t, '#58B866', '#8FD3FF'); }
});

/* =====================================================================
   4 — XƯỞNG GIẢ KIM KHÍ CẦU NẮNG ẤM (khinh khí cầu + bánh răng quay chậm)
   ===================================================================== */
const gearSpr = (key, r, teeth, col) => N('gear' + key, (d) => {
    let p = ''; for (let i = 0; i < teeth * 2; i++) { const a = i * Math.PI / teeth, rr = i % 2 ? r : r * 1.15, a2 = a + Math.PI / teeth * .62; p += (i ? ' L ' : 'M ') + (Math.cos(a) * rr).toFixed(2) + ' ' + (Math.sin(a) * rr).toFixed(2) + ' L ' + (Math.cos(a2) * rr).toFixed(2) + ' ' + (Math.sin(a2) * rr).toFixed(2); }
    p += ' Z';
    d.c(p, col, { d: 6, l: 3, rim: 2, rad: true, ink: '#6A4408', inner: (q) => { q.s(E(0, 0, r * .78, r * .78), dk(col, .25), 3); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; q.f(E(Math.cos(a) * r * .55, Math.sin(a) * r * .55, r * .13, r * .13), dk(col, .35)); } } });
    d.c(E(0, 0, r * .3, r * .3), lit(col, .1), { rad: true, d: 2, l: 1.4, ink: '#6A4408' });
    d.c(E(0, 0, r * .1, r * .1), '#7A4A18', { d: 0, l: 0, lw: 1.2 });
});
const balloonSpr = (key, c1, c2) => N('bal' + key, (d) => {
    const env = 'M 0 -60 Q 52 -60 54 -6 Q 54 30 18 52 L -18 52 Q -54 30 -54 -6 Q -52 -60 0 -60 Z';
    d.f(env, c1);
    d.clip(env, (q) => { [-36, -12, 12, 36].forEach((x, i) => { if (i % 2) q.f(`M ${x - 12} -64 Q ${x * 1.3} 0 ${x * .4 - 5} 56 L ${x * .4 + 5} 56 Q ${x * 1.3 + 12} 0 ${x + 12} -64 Z`, c2); }); q.f('M -40 -40 Q -48 0 -20 40 L -30 40 Q -60 0 -48 -40 Z', '#FFFFFF', 'opacity=".35"'); q.f(EH(0, 20, 60, 40, false), '#7A3A10', 'opacity=".15"'); });
    d.s(env, '#7A3A18', 2.2);
    d.c(R(-18, 50, 36, 8, 3), '#C98A4B', { d: 1, l: .6, lw: 1.4 });
    d.s('M -16 58 L -10 80 M 16 58 L 10 80', '#7A3A18', 1.4);
    d.c(R(-13, 78, 26, 18, 4), '#C98A4B', { d: 2, l: 1.2, inner: (q) => q.s('M -13 84 L 13 84', '#8A5420', 1.2) });
});
const townSpr = () => N('town', (d) => {
    for (let i = 0; i < 9; i++) {
        const x = -540 + i * 135, h = 60 + hash(i * 3.3) * 80, w = 84 + hash(i) * 30, roof = ['#E2785A', '#D9664B', '#E89A5A'][i % 3];
        d.c(R(x - w / 2, -h, w, h + 6, 3), '#F4D8B2', { d: 3, l: 1.4, ink: '#B98A5A', inner: (q) => { for (let k = 0; k < 2; k++) q.f(R(x - w / 4 + k * w / 3 - 6, -h + 18, 12, 16, 2), '#FFE9A0'); } });
        d.c(PG([x - w / 2 - 10, -h, x, -h - 44 - hash(i * 7) * 16, x + w / 2 + 10, -h]), roof, { d: 3, l: 1.6, ink: dk(roof, .4) });
        if (i % 3 === 1) d.c(R(x + w / 4 - 6, -h - 40, 12, 30, 2), '#C9744A', { d: 1, l: .6, lw: 1.4 });
    }
}, SA.QS() * .85);
const chimneySpr = (h) => N('chim' + h, (d) => {
    d.c(R(-34, -h, 68, h, 6), '#E07A5A', { d: 6, l: 2.4, rim: 1.6, ink: '#6A2A14', inner: (q) => { for (let y = -h + 20; y < 0; y += 22) { q.s(`M -34 ${y} L 34 ${y}`, '#B85A3E', 1.6); for (let x = -34 + ((y / 22) % 2 ? 0 : 17); x < 34; x += 34) q.s(`M ${x} ${y} L ${x} ${y + 22}`, '#B85A3E', 1.4); } } });
    d.c(R(-42, -h - 14, 84, 16, 4), '#C9603F', { d: 2, l: 1.2, ink: '#6A2A14' });
});
SC.S[4] = Object.assign(SC.S[4], {
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#FFB656', '#FFCD7E', '#FFE2A8', '#FFF1D2', '#FFF8E8'], -1150, HZ + 40));
        glow(g, -560, -720, 470, '#FFF2B8', .85, true); glow(g, -560, -720, 130, '#FFFBE0', 1);
        clouds(g, v, t, [[-900, -780, 1.3, .9, 0], [-120, -880, 1, .8, 2], [700, -720, 1.4, .9, 1], [1300, -830, 1.1, .85, 0]], '#FFFDF4', '#F2C98E', 5);
        const bals = [['a', '#FF7A7A', '#FFFFFF'], ['b', '#6FC8FF', '#FFE066'], ['c', '#8FE07A', '#FFB45A']];
        tile(v, 520, (x, i) => { const b = bals[((i % 3) + 3) % 3]; DP(g, balloonSpr(b[0], b[1], b[2]), x, -640 - hash(i) * 200 + Math.sin(t * .6 + i) * 12, Math.sin(t * .5 + i) * .04, .55 + hash(i * 2) * .45); }, (t * 10) % 520);
    },
    far(g, v, t) {
        const r = ridgeSpr('4', 1400, '#EDB878', 110, 60, 3.3, { top: '#F7D6A2' });
        tile(v, 1400, (x) => DP(g, r, x, HZ - 20), 0);
        fillView(g, v, vgrad(g, ['rgba(255,232,190,0)', 'rgba(255,236,200,.7)'], HZ - 160, HZ), HZ - 160, HZ + 20);
        tile(v, 1215, (x) => DP(g, townSpr(), x, HZ + 4), 60);
        fillView(g, v, vgrad(g, ['rgba(255,240,210,0)', 'rgba(255,240,210,.6)'], HZ - 80, HZ + 10), HZ - 80, HZ + 30);
    },
    mid(g, v, t) {
        fillView(g, v, vgrad(g, ['#F6D7A6', '#ECC48E', '#E0B27C', '#D49F6A'], HZ - 10, 520), HZ - 10);
        const m = meadowSpr('4', ['#F2CF9C', '#D9A56E', '#FFF1C8']); tile(v, 1600, (x) => DP(g, m, x, HZ), 0);
        [[-880, 320], [920, 360], [-1260, 270], [1280, 290]].forEach(([x, h], i) => {
            DP(g, chimneySpr(h), x, HZ + 50);
            for (let k = 0; k < 4; k++) { const ph = (t * .25 + k / 4 + i * .1) % 1, sp = cloudSpr(1, '#FFFFFF', '#E6D2BC'); g.save(); g.globalAlpha *= 1 - ph; DP(g, sp, x + ph * 70 + Math.sin(ph * 6) * 10, HZ + 30 - h - ph * 220, 0, .22 + ph * .4); g.restore(); }
        });
        g.save(); g.lineCap = 'round';
        [[-1400, HZ - 230, -580, HZ - 230, -580, HZ + 20], [1400, HZ - 260, 580, HZ - 260]].forEach(p => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.lineWidth = 16; g.strokeStyle = '#8A5420'; g.stroke(); g.lineWidth = 11; g.strokeStyle = '#D08A4A'; g.stroke(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,230,180,.8)'; g.stroke(); });
        g.restore();
        DP(g, gearSpr('L', 120, 12, '#E8B54A'), -640, HZ - 40, t * .25); DP(g, gearSpr('S', 70, 9, '#D99A3A'), -484, HZ - 150, -t * .43);
        DP(g, gearSpr('X', 140, 14, '#E8B54A'), 670, HZ - 60, -t * .2); DP(g, gearSpr('T', 64, 8, '#D99A3A'), 838, HZ - 192, t * .46);
        scatter(g, v, t, HZ + 30, HZ + 330, 130, [{ spr: () => tuftSpr('#8CB84A', '#FF9F43'), s: 1, sway: true }, { spr: () => rockSpr('#D9A672'), s: .8 }], 9, 0);
    },
    floor: plat('4', { sideA: '#EBAA5E', sideB: '#B8733A', topA: '#FFE6B4', topB: '#EFC384', mortar: '#C98F56', curb: '#F0B46A', ink: '#8A5420', rune: '#E07A1A', glow: '#FFD27A', shadow: '#8a5a2a', grass: '#8CC35A', flowers: ['#FF9F43', '#FFE066', '#FF7A7A'],
        sideDeco: (q, at) => { for (let i = 0; i < 18; i++) { const [x, y] = at(Math.PI * (i + .5) / 18, 1, PLAT.side * .3); q.f(E(x, y, 4.5, 4.5), '#FFE08A'); q.s(E(x, y, 4.5, 4.5), '#8A5420', 1.2); } } }),
    front(g, v, t) { godRays(g, v, t, '#FFF0B8', -800, .15); motes(g, v, t, 22, this.motes, 'glow', 6); motes(g, v, t, 8, this.motes, 'bubble', 7); frontPlants(g, v, t, '#6FAE45', '#FF9F43'); }
});

/* =====================================================================
   5 — ĐÀI THIÊN VĂN NGÂN HÀ BÌNH MINH (vòng thiên văn vàng xoay, trời rực sao)
   ===================================================================== */
const obsSpr = () => N('obs', (d) => {
    d.c(R(-64, -70, 128, 76, 6), '#E8E1FF', { d: 5, l: 2, ink: '#7A69C2', inner: (q) => { q.f(R(-14, -44, 28, 50, 12), '#A898F0'); q.s('M -64 -40 L 64 -40', '#C8BDF4', 1.6); } });
    d.c(EH(0, -70, 66, 62, true), '#F2EDFF', { d: 6, l: 3, rim: 2, ink: '#7A69C2', inner: (q) => { q.f('M -10 -132 L 10 -132 L 12 -70 L -12 -70 Z', '#8F7FD6'); q.s('M -40 -120 Q -50 -96 -46 -72', '#FFFFFF', 3, 'opacity=".6"'); } });
    d.c(TR(R(-11, -60, 22, 66, 4), 0, -104, -.6), '#C9BCF7', { d: 2, l: 1.2, ink: '#6A59B2' });
    d.c(STAR(0, -140, 8, 3.4), '#FFE58A', { rad: true, d: 0, l: 0, lw: 1.2 });
});
const spireSpr = () => N('spire', (d) => crystalPath(d, '#C9B8FF'));
function crystalPath(d, col) { [[-20, 0, -.3, .7], [0, 0, 0, 1.4], [18, 2, .3, .8]].forEach(([x, y, r, s]) => { const out = TR(PG([0, -60, 14, -24, 11, 10, -11, 10, -14, -24]), x, y, r, s); d.f(out, d.lg([[0, '#FFFFFF'], [.4, col], [1, dk(col, .35)]])); d.f(TR(PG([0, -60, 14, -24, 11, 10, 0, 10]), x, y, r, s), dk(col, .4), 'opacity=".35"'); d.s(out, dk(col, .5), 1.8); }); }
function armRings(g, t, front) {
    [[620, 150, 0, .12, '#E3A93A'], [690, 170, .5, -.09, '#E9B44A'], [760, 185, 1.1, .07, '#D99A2A']].forEach(([rx, ry, ph, sp, col], i) => {
        const rot = Math.sin(t * sp + ph) * .08;
        g.save(); g.translate(0, -60 - i * 20 + (front ? 40 : 0)); g.rotate(rot); if (front) g.globalAlpha *= .32;
        g.beginPath(); g.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        g.lineCap = 'round'; g.lineWidth = 12; g.strokeStyle = dk(col, .35); g.stroke(); g.lineWidth = 8; g.strokeStyle = col; g.stroke(); g.lineWidth = 2.6; g.strokeStyle = '#FFF2B8'; g.stroke();
        for (let k = 0; k < 14; k++) { const a = (front ? 0 : Math.PI) + (k + .5) / 14 * Math.PI + t * sp; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; if ((y > 0) === front) { glow(g, x, y, 12, '#FFE58A', .5); star4(g, x, y, k % 3 ? 4 : 7, '#FFF6CC', 1, t + k); } }
        g.restore();
    });
}
SC.S[5] = Object.assign(SC.S[5], {
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#3E58D8', '#6A6CEA', '#A08EF0', '#E59CCB', '#FFC9A8', '#FFE6C4'], -1150, HZ + 60));
        glow(g, -400, -820, 380, '#FFB8E6', .38, true); glow(g, 600, -700, 440, '#9FD0FF', .34, true); glow(g, 100, -980, 300, '#C6A8FF', .3, true);
        for (let i = 0; i < 90; i++) { const x = (hash(i) - .5) * 3600, y = -1120 + hash(i * 7) * 800, tw = .5 + .5 * Math.sin(t * 2 + i); if (x < v.l - 20 || x > v.r + 20) continue; if (i % 6) AR.dot(g, x, y, 1.4 + hash(i * 3) * 1.8, rgba('#ffffff', .45 + tw * .55)); else { glow(g, x, y, 14, '#FFFFFF', .4 * tw); star4(g, x, y, 5 + tw * 3, '#fff', .95, 0); } }
        const sh = (t * .25) % 4; if (sh < 1) { const x = -800 + sh * 1300, y = -1000 + sh * 380; const gr = g.createLinearGradient(x, y, x - 160, y - 46); gr.addColorStop(0, rgba('#ffffff', 1 - sh)); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 160, y - 46); g.lineWidth = 3; g.strokeStyle = gr; g.stroke(); glow(g, x, y, 18, '#FFFFFF', 1 - sh); }
        clouds(g, v, t, [[-900, -640, 1.2, .55, 2], [500, -600, 1.4, .5, 0]], '#FFE4F2', '#C79AD8', 3);
    },
    far(g, v, t) {
        const r = ridgeSpr('5', 1500, '#A898E6', 150, 100, 5.1, { top: '#CDBFF4', snow: true });
        tile(v, 1500, (x) => DP(g, r, x, HZ - 6), 0);
        DP(g, obsSpr(), -640, HZ - 70, 0, 1); DP(g, obsSpr(), 720, HZ - 76, 0, .8);
        fillView(g, v, vgrad(g, ['rgba(232,214,255,0)', 'rgba(240,222,250,.8)'], HZ - 170, HZ + 10), HZ - 170, HZ + 40);
    },
    mid(g, v, t) {
        fillView(g, v, vgrad(g, ['#D9CCFA', '#C4B4F2', '#B3A0EC', '#A390E2'], HZ - 10, 520), HZ - 10);
        const m = meadowSpr('5', ['#CDBEF7', '#A592E6', '#FFE58A']); tile(v, 1600, (x) => DP(g, m, x, HZ), 0);
        armRings(g, t, false);
        [[-900, HZ + 70, 1], [960, HZ + 60, .9], [-1250, HZ + 40, .7], [1300, HZ + 50, .75]].forEach(([x, y, s], i) => { glow(g, x, y - 50 * s, 80 * s, '#E2D4FF', .4 + .15 * Math.sin(t * 2 + i)); DP(g, spireSpr(), x, y, 0, s); });
        scatter(g, v, t, HZ + 30, HZ + 330, 125, [{ spr: () => tuftSpr('#9C88E0', '#FFE58A'), s: 1, sway: true }, { spr: () => crystalSpr('#C9B8FF', 2), s: .55 }], 13, 0);
    },
    floor: plat('5', { sideA: '#EFE8FF', sideB: '#C3B4F2', topA: '#FCFAFF', topB: '#E4DAFB', mortar: '#C7B9EE', curb: '#EDE6FF', ink: '#7A69C2', rune: '#9C7BFF', glow: '#FFD86B', shadow: '#5a4aa8', grass: '#A693E8', flowers: ['#FFE58A', '#FFFFFF', '#FFB8E6'],
        inlay: (d) => { d.f(STAR(PLAT.cx, PLAT.cy, 230, 70, 8).replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (m, x, y) => x + ' ' + (PLAT.cy + (y - PLAT.cy) * PLAT.ry / PLAT.rx).toFixed(2)), '#F5C451', 'opacity=".22"'); } }),
    front(g, v, t) { armRings(g, t, true); motes(g, v, t, 24, this.motes, 'glow', 8); godRays(g, v, t, '#FFE3F2', -600, .1); frontPlants(g, v, t, '#8C7AD8', '#FFE58A'); }
});

/* ---------- dựng trước sprite của một ải (để trận không lộ hình chưa giải mã) ---------- */
const PRE = {
    1: () => { ridgeSpr('1a', 1560, '#8FC3E3', 210, 120, 1.3, { snow: true, top: '#C9E6F7' }); },
    2: () => { islandSpr('b', true); islandSpr('s'); lanternSpr(); },
    3: () => { columnSpr('a', 360); columnSpr('b', 300); columnSpr('c', 240, true); templeSpr(); },
    4: () => { townSpr(); gearSpr('L', 120, 12, '#E8B54A'); },
    5: () => { obsSpr(); spireSpr(); }
};
// vẽ thử một khung ẩn để mọi sprite lười của ải được tạo ngay
function prepare(id) {
    try {
        (PRE[id] || (() => {}))();
        const cv = document.createElement('canvas'); cv.width = cv.height = 4; const g = cv.getContext('2d');
        const v = { l: -1500, r: 1500, t: -1150, b: 520 }, S = SC.S[id];
        ['sky', 'far', 'mid', 'front'].forEach(k => { try { S[k].call(S, g, v, 0); } catch (e) { /* bỏ qua lỗi khi chạy thử */ } });
        try { S.floor(g, 0); } catch (e) { /* bỏ qua */ }
    } catch (e) { SA.errors.push('scene prepare ' + id + ': ' + e.message); }
}
window.SvgScenes = { prepare, armRings };
})();
