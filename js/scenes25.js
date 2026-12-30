/* =====================================================================
   scenes25.js — 5 bối cảnh tươi sáng, mỗi bối cảnh 6 lớp chiều sâu (window.Scenes25)
   (1) trời & mây xa  (2) kiến trúc / núi parallax  (3) cảnh tầm trung chuyển động
   (4) sàn đấu phát sáng phối cảnh 2.5D  — (5) nhân vật do engine vẽ —  (6) tia nắng, hạt sáng tiền cảnh
   Mỗi lớp vẽ trong toạ độ thế giới (mặt đất y = 0, trời là y âm); v = {l,r,t,b} là khung nhìn của lớp đó.
   ===================================================================== */
(function () {
'use strict';
const { cel, T, E, C, RR, PL, SM, STAR5, glow, star4, line, curve, dot, mix, rgba, wind, glyph, A, TAU } = Art25;
const HORIZON = -170;
const PLAT = { cx: 0, cy: 18, rx: 560, ry: 108, side: 40 };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ridge = (x, seed, amp, freq) => amp * (Math.sin(x * freq + seed) * .55 + Math.sin(x * freq * 2.13 + seed * 1.7) * .3 + Math.sin(x * freq * 4.7 + seed * 3.1) * .15);
const vgrad = (g, stops, y0, y1) => { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); return gr; };
const fillView = (g, v, fill) => { g.fillStyle = fill; g.fillRect(v.l - 2, v.t - 2, v.r - v.l + 4, v.b - v.t + 4); };
// trải đối tượng lặp theo trục x phủ hết khung nhìn (mỗi ô rộng `cell`)
const tile = (v, cell, fn, drift) => { const off = drift || 0; const i0 = Math.floor((v.l - off) / cell) - 1, i1 = Math.ceil((v.r - off) / cell) + 1; for (let i = i0; i <= i1; i++) fn(i * cell + off, i); };

/* ---------- mây bông mềm (cel 2 lớp) ---------- */
function cloud(g, x, y, s, base, shade, a) {
    g.save(); g.globalAlpha *= (a == null ? 1 : a); g.translate(x, y); g.scale(s, s);
    g.beginPath(); E(g, -46, 8, 40, 24); E(g, 0, -6, 52, 38); E(g, 50, 6, 42, 28); E(g, 92, 14, 28, 18); E(g, -86, 16, 26, 16);
    g.fillStyle = shade; g.fill();
    g.beginPath(); E(g, -46, 2, 38, 22); E(g, 0, -12, 50, 35); E(g, 50, 0, 40, 25); E(g, 92, 9, 26, 16); E(g, -86, 11, 24, 14);
    g.fillStyle = base; g.fill();
    g.restore();
}
function drift(g, v, t, list, base, shade, speed) {
    list.forEach(([x0, y, s, a], i) => {
        const span = (v.r - v.l) + 900, x = v.l - 450 + (((x0 - v.l + t * speed * (1 + i * .13)) % span) + span) % span;
        cloud(g, x, y, s, base, shade, a);
    });
}
/* ---------- tia nắng xiên (god rays) thở sáng chậm ---------- */
function godRays(g, v, t, col, ox, alpha) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
        const a = (alpha || .1) * (.55 + .45 * Math.sin(t * .45 + i * 1.7)), x = ox + i * 240, w = 70 + i * 26;
        const gr = g.createLinearGradient(x, v.t, x + 520, v.b); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(.7, rgba(col, a * .35)); gr.addColorStop(1, rgba(col, 0));
        g.beginPath(); g.moveTo(x, v.t); g.lineTo(x + w, v.t); g.lineTo(x + w + 700, v.b); g.lineTo(x + 700 - w * .4, v.b); g.closePath(); g.fillStyle = gr; g.fill();
    }
    g.restore();
}
/* ---------- hạt bụi sáng / cánh hoa trôi uốn lượn (tiền cảnh) ---------- */
function motes(g, v, t, n, cols, kind, k) {
    const w = v.r - v.l, h = v.b - v.t;
    for (let i = 0; i < n; i++) {
        const sp = .3 + hash(i + k) * .7, ph = hash(i * 3.7 + k) * TAU;
        const x = v.l + ((hash(i * 1.3 + k) * w + t * 18 * sp + Math.sin(t * .7 + ph) * 30) % w + w) % w;
        const y = v.t + ((hash(i * 2.1 + k) * h - t * 10 * sp * (kind === 'petal' ? -1.4 : 1) + Math.sin(t * 1.1 + ph) * 18) % h + h) % h;
        const col = cols[i % cols.length], tw = .5 + .5 * Math.sin(t * 2.4 + ph);
        if (kind === 'petal') {
            g.save(); g.translate(x, y); g.rotate(t * sp * 2 + ph); g.scale(1, .55 + .45 * Math.sin(t * 2 + ph));
            g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(7, 0, 0, 7); g.quadraticCurveTo(-7, 0, 0, -7); g.fillStyle = col; g.globalAlpha = .9; g.fill(); g.restore();
        } else if (kind === 'page') {
            g.save(); g.translate(x, y); g.rotate(Math.sin(t + ph) * .6); g.scale(1, .5 + .5 * Math.abs(Math.sin(t * 1.5 + ph)));
            g.fillStyle = '#FFFDF5'; g.globalAlpha = .9; g.fillRect(-9, -11, 18, 22); g.strokeStyle = '#E2C9A6'; g.lineWidth = 1; g.strokeRect(-9, -11, 18, 22); g.restore();
        } else if (kind === 'bubble') {
            g.save(); g.globalAlpha = .55 + tw * .3; g.beginPath(); C(g, x, y, 4 + sp * 7); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.4; g.stroke(); dot(g, x - 2, y - 2, 1.6, '#fff'); g.restore();
        } else glow(g, x, y, 6 + sp * 10, col, .35 + tw * .55);
    }
}
/* ---------- cỏ đung đưa theo cùng vector gió ---------- */
function grass(g, x, y, n, h, col, t, seed) {
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
        const bx = x + (hash(i + seed) - .5) * n * 7, hh = h * (.6 + hash(i * 2 + seed) * .6), sw = (wind(t + bx * .004) * 10 + Math.sin(t * 2 + i) * 2) * (hh / h);
        g.beginPath(); g.moveTo(bx - 3, y); g.quadraticCurveTo(bx + sw * .4, y - hh * .6, bx + sw, y - hh); g.quadraticCurveTo(bx + sw * .3 + 2, y - hh * .5, bx + 3, y); g.closePath();
        g.fillStyle = i % 3 ? col : mix(col, '#ffffff', .25); g.fill();
    }
}
function flowerDot(g, x, y, col, t, s) {
    const sw = wind(t + x * .004) * 4;
    curve(g, x, y, x + sw * .5, y - 10 * s, x + sw, y - 18 * s, '#4c9a3a', 2);
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5; dot(g, x + sw + Math.cos(a) * 4 * s, y - 18 * s + Math.sin(a) * 4 * s, 3.2 * s, col); }
    dot(g, x + sw, y - 18 * s, 2.4 * s, '#FFE066');
}

/* ---------- sàn đấu phối cảnh 2.5D dùng chung (vòng rune + vòng sáng chạy dọc viền) ---------- */
function platform(g, t, o) {
    const { cx, cy, rx, ry, side } = PLAT;
    // bóng mềm dưới sàn
    g.save(); g.globalAlpha = .18; g.beginPath(); E(g, cx, cy + side + 18, rx * 1.02, ry * 1.05); g.fillStyle = o.shadow || '#3a4a7a'; g.fill(); g.restore();
    // thành bên
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); g.lineTo(cx - rx, cy + side); g.ellipse(cx, cy + side, rx, ry, 0, Math.PI, 0, true); g.closePath();
    g.fillStyle = vgrad(g, [o.sideA, o.sideB], cy, cy + ry + side); g.fill();
    g.lineWidth = 2.4; g.strokeStyle = o.ink; g.stroke();
    if (o.sideDeco) o.sideDeco(g);
    // mặt sàn
    g.beginPath(); E(g, cx, cy, rx, ry); const tg = g.createLinearGradient(0, cy - ry, 0, cy + ry); tg.addColorStop(0, o.topA); tg.addColorStop(1, o.topB); g.fillStyle = tg; g.fill();
    g.save(); g.beginPath(); E(g, cx, cy, rx, ry); g.clip();
    if (o.topDeco) o.topDeco(g);
    // vòng rune xoay chậm
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
    g.lineWidth = 3; g.strokeStyle = rgba(o.rune, .55); g.setLineDash([16, 12]); g.lineDashOffset = -t * 20; g.beginPath(); C(g, 0, 0, rx * .74); g.stroke();
    g.setLineDash([]); g.lineWidth = 2; g.strokeStyle = rgba(o.rune, .4); g.beginPath(); C(g, 0, 0, rx * .82); g.stroke(); g.beginPath(); C(g, 0, 0, rx * .52); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + t * .06; g.save(); g.rotate(a); g.translate(0, -rx * .63); g.globalAlpha = .55 + .35 * Math.sin(t * 2 + i); glyph(g, ['x', '+', '²', '−', '=', '0'][i % 6], 0, 0, 30, o.rune, null); g.restore(); }
    g.restore();
    g.restore();
    // viền sáng thở dịu
    const pulse = .5 + .5 * Math.sin(t * 1.6);
    g.beginPath(); E(g, cx, cy, rx - 3, ry - 2); g.lineWidth = 6; g.strokeStyle = rgba(o.glow, .25 + pulse * .25); g.stroke();
    g.lineWidth = 2.2; g.strokeStyle = rgba('#ffffff', .65); g.stroke();
    // đốm sáng chạy dọc viền
    for (let i = 0; i < 3; i++) { const a = t * .8 + i * TAU / 3; glow(g, cx + Math.cos(a) * (rx - 4), cy + Math.sin(a) * (ry - 3), 26, o.glow, .8); }
    g.beginPath(); E(g, cx, cy, rx, ry); g.lineWidth = 2.4; g.strokeStyle = o.ink; g.stroke();
}

/* ---------- Chòm Sao Đại Số (5 sao) ---------- */
const CONST = [[-330, -560], [-170, -640], [0, -690], [170, -640], [330, -560]];
function constellation(g, t, st) {
    const cur = st.stage, rel = st.released || 0, show = st.show == null ? 1 : st.show;
    if (show <= 0) return;
    g.save(); g.globalAlpha *= show;
    for (let i = 0; i < 4; i++) {
        const a = CONST[i], b = CONST[i + 1], on = i + 1 < cur || (i + 1 === cur && rel);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineWidth = on ? 4 : 2; g.strokeStyle = on ? 'rgba(255,214,107,.85)' : 'rgba(255,255,255,.45)'; g.setLineDash(on ? [] : [6, 8]); g.stroke(); g.setLineDash([]);
    }
    if (st.beam) { const [from, k] = st.beam, a = CONST[from - 1], b = CONST[Math.min(4, from)]; const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(x, y); g.lineWidth = 7; g.strokeStyle = 'rgba(255,240,170,.95)'; g.stroke(); glow(g, x, y, 44, '#FFE58A', 1); glow(g, x, y, 26, '#7FE8FF', .9); }
    CONST.forEach(([x, y], i) => {
        const id = i + 1, done = id < cur || (id === cur && rel), now = id === cur && !rel;
        const col = done ? '#FFD86B' : now ? (st.color || '#7FE8FF') : '#DDE6F5', r = (done ? 15 : now ? 15 + 3 * Math.sin(t * 4) : 10);
        glow(g, x, y, r * (done || now ? 3.6 : 2.2), col, done || now ? .9 : .4);
        g.beginPath(); STAR5(g, x, y, r, r * .45, -Math.PI / 2 + Math.sin(t + i) * .1); g.fillStyle = done ? '#FFE58A' : now ? '#FFFFFF' : '#EEF3FF'; g.fill(); g.lineWidth = 2; g.strokeStyle = done ? '#B27A10' : now ? col : '#9AA8C8'; g.stroke();
    });
    g.restore();
}

/* =====================================================================
   5 BỐI CẢNH
   ===================================================================== */
const S = {};

// 1 — Thung Lũng Tinh Thể Suối Ngọc (sáng sớm, trời xanh ngọc)
S[1] = {
    name: 'Thung Lũng Tinh Thể Suối Ngọc', color: '#38D8C8', glow: '#7FF5E6', motes: ['#FFFFFF', '#BFFFF3', '#FFF3B0'], trail: '#8BF5FF',
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#4FB8F0', '#86D6FA', '#C9F1FF', '#F2FFFC'], -1150, HORIZON + 40));
        glow(g, -720, -760, 420, '#FFF6C8', .7, true); glow(g, -720, -760, 120, '#FFFBE6', .9);
        drift(g, v, t, [[-900, -760, 1.3, .9], [-200, -880, 1, .8], [500, -720, 1.5, .95], [1200, -840, 1.1, .85]], '#FFFFFF', '#D6EEFF', 5);
    },
    far(g, v, t) {
        const base = HORIZON - 10;
        g.beginPath(); g.moveTo(v.l - 10, base); for (let x = v.l - 10; x <= v.r + 20; x += 20) g.lineTo(x, base - 230 - ridge(x, 1.3, 120, .0042)); g.lineTo(v.r + 20, base + 60); g.lineTo(v.l - 10, base + 60); g.closePath();
        g.fillStyle = vgrad(g, ['#A7DCEB', '#8CCFD8'], base - 380, base); g.fill();
        g.beginPath(); g.moveTo(v.l - 10, base); for (let x = v.l - 10; x <= v.r + 20; x += 20) g.lineTo(x, base - 150 - ridge(x, 4.1, 90, .0055)); g.lineTo(v.r + 20, base + 60); g.lineTo(v.l - 10, base + 60); g.closePath();
        g.fillStyle = vgrad(g, ['#9BE0B8', '#7FCFA4'], base - 260, base); g.fill();
        // thác nước nhỏ phía xa đổ bọt trắng
        const wx = 420, top = base - 330, bot = base - 40;
        g.fillStyle = '#7FCFA4'; g.beginPath(); RR(g, wx - 70, top - 30, 140, 50, 22); g.fill();
        g.save(); g.beginPath(); g.moveTo(wx - 22, top); g.lineTo(wx + 22, top); g.lineTo(wx + 30, bot); g.lineTo(wx - 30, bot); g.closePath(); g.clip();
        g.fillStyle = vgrad(g, ['#E8FBFF', '#BFEFFF'], top, bot); g.fillRect(wx - 40, top, 80, bot - top);
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; for (let i = 0; i < 5; i++) { const y = top + ((t * 140 + i * 60) % (bot - top)); g.beginPath(); g.moveTo(wx - 18 + i * 8, y); g.lineTo(wx - 16 + i * 8, y + 26); g.stroke(); }
        g.restore();
        for (let i = 0; i < 7; i++) { const ph = (t * .9 + i / 7) % 1; g.beginPath(); E(g, wx + (i - 3) * 13, bot + 2 - ph * 10, 14 + ph * 12, 8 + ph * 5); g.fillStyle = rgba('#ffffff', .9 * (1 - ph)); g.fill(); }
        glow(g, wx, bot, 90, '#FFFFFF', .35, true);
    },
    mid(g, v, t) {
        g.fillStyle = vgrad(g, ['#A9E987', '#86D46C', '#6CC45A'], HORIZON - 20, 400); g.fillRect(v.l - 2, HORIZON - 20, v.r - v.l + 4, v.b - HORIZON + 30);
        // dòng suối uốn lượn lấp lánh
        g.beginPath(); g.moveTo(400, HORIZON - 24); g.bezierCurveTo(300, HORIZON + 10, 620, HORIZON + 40, 760, HORIZON + 130); g.lineTo(980, HORIZON + 130); g.bezierCurveTo(760, HORIZON + 40, 470, HORIZON + 4, 440, HORIZON - 24); g.closePath();
        g.fillStyle = vgrad(g, ['#C9F4FF', '#8EE0F5'], HORIZON - 24, HORIZON + 130); g.fill();
        for (let i = 0; i < 6; i++) { const k = ((t * .15 + i / 6) % 1); star4(g, 420 + k * 440, HORIZON - 10 + k * k * 130, 5 + 3 * Math.sin(t * 3 + i), '#fff', .9); }
        // vách đá phủ cỏ hai bên + cụm tinh thể ngọc lam lấp lánh
        [[-1, -720], [1, 760]].forEach(([s, x0]) => {
            g.save(); g.translate(x0, HORIZON + 40); g.scale(s, 1);
            cel(g, (q) => SM(q, [-60, 0, -40, -230, 60, -330, 220, -300, 420, -360, 520, -120, 480, 40]), T('#8ED07C', '#2f6a2a'), { d: 8, l: 4 });
            cel(g, (q) => SM(q, [-40, -210, 40, -320, 220, -300, 420, -352, 470, -250, 300, -270, 120, -250]), T('#B6EE92', '#3a7a2a'), { d: 3, l: 2 });
            [[90, -220, 1.1], [150, -170, .8], [300, -260, 1.3], [360, -190, .9]].forEach(([x, y, s2], i) => {
                g.save(); g.translate(x, y); g.scale(s2, s2);
                glow(g, 0, -20, 50, '#62E3E8', .45);
                [[-14, -.35, .8], [0, 0, 1.1], [14, .35, .75]].forEach(([dx, r, k]) => { g.save(); g.translate(dx, 0); g.rotate(r); g.scale(k, k); cel(g, (q) => PL(q, [0, -46, 13, -18, 10, 10, -10, 10, -13, -18]), T('#6FE6EC', '#13707a'), { d: 3, l: 2.2 }); line(g, [0, -44, 0, 8], 'rgba(255,255,255,.6)', 1.6); g.restore(); });
                star4(g, 6, -40, 6 + 4 * Math.sin(t * 3 + i * 2), '#fff', .9, t);
                g.restore();
            });
            g.restore();
        });
        tile(v, 260, (x, i) => { if (Math.abs(x) < 540) return; grass(g, x, HORIZON + 50 + hash(i) * 30, 9, 26, '#5DBB4C', t, i * 7); }, 0);
    },
    floor(g, t) {
        platform(g, t, {
            sideA: '#A9BDD2', sideB: '#7F96B1', topA: '#E6EEF5', topB: '#C7D6E5', ink: '#4F6684', rune: '#20C9B6', glow: '#7FF5E6',
            topDeco: (q) => {
                q.strokeStyle = 'rgba(110,130,160,.35)'; q.lineWidth = 2;
                [.3, .62, .9].forEach(k => { q.beginPath(); E(q, PLAT.cx, PLAT.cy, PLAT.rx * k, PLAT.ry * k); q.stroke(); });
                for (let i = 0; i < 16; i++) { const a = i * TAU / 16; q.beginPath(); q.moveTo(Math.cos(a) * PLAT.rx * .3, PLAT.cy + Math.sin(a) * PLAT.ry * .3); q.lineTo(Math.cos(a) * PLAT.rx, PLAT.cy + Math.sin(a) * PLAT.ry); q.stroke(); }
                [[-420, 40, 70], [380, -20, 60], [-120, 80, 40], [260, 70, 50]].forEach(([x, y, r]) => { q.beginPath(); E(q, x, y, r, r * .35); q.fillStyle = 'rgba(134,217,106,.55)'; q.fill(); });
            }
        });
    },
    front(g, v, t) {
        godRays(g, v, t, '#FFF6C8', -900, .14);
        motes(g, v, t, 26, this.motes, 'glow', 1);
        [[-1, v.l], [1, v.r]].forEach(([s, x]) => { grass(g, x - s * 60, v.b + 6, 14, 70, '#4FAE45', t, x); flowerDot(g, x - s * 90, v.b - 8, '#FF9FC4', t, 1.2); flowerDot(g, x - s * 150, v.b + 2, '#FFE066', t, 1); });
    }
};

// 2 — Thư Viện Trên Mây Hoàng Hôn
const bookshelf = (g, x, y, s, t, seed) => {
    g.save(); g.translate(x, y + Math.sin(t * .8 + seed) * 8); g.scale(s, s);
    cel(g, (q) => SM(q, [-110, 10, -70, -14, 0, -20, 80, -12, 116, 12, 70, 34, -60, 34]), T('#FFFFFF', '#9a8ac8'), { d: 6, l: 3 });
    cel(g, (q) => RR(q, -70, -150, 140, 150, 10), T('#D69863', '#5a2a10'), { d: 4, l: 2 });
    const cols = ['#F47FB0', '#6FB8FF', '#FFD34F', '#8FE07A', '#B79CF2', '#FF9F6B'];
    [-130, -84, -38].forEach((sy, r) => { g.fillStyle = '#A8653A'; g.fillRect(-60, sy + 40, 120, 6); for (let i = 0; i < 9; i++) { const w = 10 + hash(i + r * 9 + seed) * 4, h = 30 + hash(i * 3 + r + seed) * 10; g.fillStyle = cols[(i + r + seed) % 6]; g.fillRect(-58 + i * 13, sy + 40 - h, w, h); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(-58 + i * 13, sy + 40 - h + 4, w, 3); } });
    g.restore();
};
const lantern = (g, x, y, t, s) => {
    const sw = wind(t + x * .003) * .12;
    g.save(); g.translate(x, y); g.rotate(sw);
    line(g, [0, -200, 0, 0], 'rgba(150,110,80,.6)', 1.6);
    glow(g, 0, 22 * s, 70 * s, '#FFD66B', .55 + .15 * Math.sin(t * 3 + x));
    cel(g, (q) => E(q, 0, 22 * s, 18 * s, 24 * s), T('#FFDE7A', '#a0601a'), { d: 3, l: 2 });
    q2(g, s); g.restore();
    function q2(g2, k) { g2.fillStyle = '#E2563F'; g2.fillRect(-9 * k, -2 * k, 18 * k, 5 * k); g2.fillRect(-9 * k, 44 * k, 18 * k, 5 * k); line(g2, [0, 49 * k, 0, 62 * k], '#E2563F', 2); }
};
S[2] = {
    name: 'Thư Viện Trên Mây Hoàng Hôn', color: '#C084FC', glow: '#FFB8E6', motes: ['#FFC2DA', '#FFFFFF', '#FFE0A8'], trail: '#FFB8F0',
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#A995F0', '#D6A6EC', '#F6B3CF', '#FFD0B2', '#FFE9C9'], -1150, HORIZON + 60));
        glow(g, 360, HORIZON - 90, 520, '#FFE2A8', .75, true); glow(g, 360, HORIZON - 90, 120, '#FFF6DA', 1);
        drift(g, v, t, [[-800, -700, 1.4, .95], [-50, -860, 1.1, .85], [700, -760, 1.6, .9], [1300, -620, 1.2, .9]], '#FFE8F2', '#F2B9D6', 6);
    },
    far(g, v, t) {
        tile(v, 560, (x, i) => { const y = HORIZON - 120 - hash(i) * 160; g.save(); g.globalAlpha = .6; bookshelf(g, x, y, .42, t * .5, i); g.restore(); }, 120);
        drift(g, v, t, [[-1000, HORIZON - 10, 1.8, 1], [-300, HORIZON + 10, 2.2, 1], [500, HORIZON - 5, 2, 1], [1200, HORIZON + 5, 2.1, 1]], '#FFF1F7', '#F3C6DE', 3);
    },
    mid(g, v, t) {
        g.fillStyle = vgrad(g, ['#FFE9F2', '#F8D3E8', '#EBC6EE'], HORIZON, 420); g.fillRect(v.l - 2, HORIZON, v.r - v.l + 4, v.b - HORIZON + 4);
        tile(v, 300, (x, i) => cloud(g, x, HORIZON + 40 + (i % 2) * 30, 1.4, '#FFFFFF', '#F1CBE2', 1), (t * 8) % 300);
        [[-820, HORIZON - 70, .95, 1], [840, HORIZON - 90, 1, 3], [-1300, HORIZON - 160, .7, 5], [1320, HORIZON - 140, .75, 7]].forEach(([x, y, s, k]) => bookshelf(g, x, y, s, t, k));
        tile(v, 280, (x, i) => { if (Math.abs(x) < 300) return; lantern(g, x, -520 - hash(i) * 120, t, .9 + hash(i * 3) * .4); }, 80);
    },
    floor(g, t) {
        platform(g, t, {
            sideA: '#E7D9FF', sideB: '#BFA8EE', topA: '#FFF8EE', topB: '#F2E2D2', ink: '#9A7BC8', rune: '#B07AE8', glow: '#FFB8E6', shadow: '#9a6aa8',
            topDeco: (q) => {
                q.save(); q.translate(PLAT.cx, PLAT.cy); q.scale(1, PLAT.ry / PLAT.rx);
                q.lineWidth = 3; q.strokeStyle = 'rgba(214,160,60,.55)'; q.beginPath(); C(q, 0, 0, PLAT.rx * .3); q.stroke();
                for (let i = 0; i < 8; i++) { q.save(); q.rotate(i * TAU / 8); q.beginPath(); q.moveTo(0, -PLAT.rx * .3); q.lineTo(0, -PLAT.rx * .95); q.stroke(); q.restore(); }
                q.beginPath(); STAR5(q, 0, 0, 120, 50); q.fillStyle = 'rgba(255,214,107,.28)'; q.fill(); q.restore();
            }
        });
    },
    front(g, v, t) {
        godRays(g, v, t, '#FFD8A8', -500, .12);
        motes(g, v, t, 14, this.motes, 'petal', 2); motes(g, v, t, 6, this.motes, 'page', 3); motes(g, v, t, 12, ['#FFE7A0'], 'glow', 4);
    }
};

// 3 — Quảng Trường Gương Nước Cầu Vồng
const column = (g, x, y, h, t, seed) => {
    g.save(); g.translate(x, y);
    cel(g, (q) => RR(q, -40, -h - 30, 80, 24, 6), T('#F6F9FF', '#6f86a8'), { d: 3, l: 2 });
    cel(g, (q) => RR(q, -30, -h - 8, 60, h, 4), T('#F4F8FF', '#6f86a8'), { d: 5, l: 3 });
    for (let k = -22; k <= 22; k += 11) line(g, [k, -h, k, -10], 'rgba(150,170,200,.45)', 2);
    cel(g, (q) => RR(q, -42, -14, 84, 18, 5), T('#F6F9FF', '#6f86a8'), { d: 3, l: 2 });
    // dây leo xanh bọc cột
    g.beginPath(); for (let k = 0; k <= 20; k++) { const yy = -10 - k * h / 20, xx = Math.sin(k * .9 + seed) * 30; g[k ? 'lineTo' : 'moveTo'](xx, yy); } g.strokeStyle = '#3f9a3a'; g.lineWidth = 3.5; g.stroke();
    for (let k = 1; k < 20; k += 2) { const yy = -10 - k * h / 20, xx = Math.sin(k * .9 + seed) * 30, sw = wind(t + x * .003) * .3; g.save(); g.translate(xx, yy); g.rotate(sw + (k % 4 ? .6 : -.6)); g.beginPath(); E(g, 8, 0, 9, 5); g.fillStyle = k % 3 ? '#6CCB5A' : '#8FE07A'; g.fill(); g.restore(); }
    g.restore();
};
S[3] = {
    name: 'Quảng Trường Gương Nước Cầu Vồng', color: '#4FA8FF', glow: '#A9E6FF', motes: ['#FFFFFF', '#CDEFFF', '#FFF0B0'], trail: '#B6F0FF', reflect: true,
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#5CBDF8', '#93D7FF', '#CFEFFF', '#F4FCFF'], -1150, HORIZON + 40));
        const cols = ['#FF7A7A', '#FFB45A', '#FFE86A', '#7EE07A', '#6FC8FF', '#8F8CFF', '#C78CFF'];
        g.save(); g.globalAlpha = .32; cols.forEach((c, i) => { g.beginPath(); g.arc(-80, HORIZON + 120, 980 - i * 16, Math.PI * 1.08, Math.PI * 1.92); g.lineWidth = 17; g.strokeStyle = c; g.stroke(); }); g.restore();
        drift(g, v, t, [[-900, -800, 1.3, .95], [-100, -700, 1, .9], [600, -860, 1.4, .95], [1300, -740, 1.1, .9]], '#FFFFFF', '#D8EEFF', 5);
    },
    far(g, v, t) {
        g.beginPath(); g.moveTo(v.l - 10, HORIZON); for (let x = v.l - 10; x <= v.r + 20; x += 20) g.lineTo(x, HORIZON - 70 - ridge(x, 2.2, 50, .005)); g.lineTo(v.r + 20, HORIZON + 30); g.lineTo(v.l - 10, HORIZON + 30); g.closePath();
        g.fillStyle = vgrad(g, ['#B5EBD0', '#96DDBA'], HORIZON - 130, HORIZON); g.fill();
        // đền trắng kiểu Hy Lạp phía xa
        g.save(); g.translate(-520, HORIZON - 60); g.fillStyle = '#FBFDFF'; g.strokeStyle = '#B9C8DE'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-130, -120); g.lineTo(0, -170); g.lineTo(130, -120); g.closePath(); g.fill(); g.stroke();
        g.fillRect(-130, -120, 260, 14); for (let i = 0; i < 6; i++) { g.fillRect(-118 + i * 46, -104, 18, 100); g.strokeRect(-118 + i * 46, -104, 18, 100); } g.fillRect(-140, -6, 280, 12); g.restore();
    },
    mid(g, v, t) {
        g.fillStyle = vgrad(g, ['#D9F6FF', '#B6EBFA', '#9EE0F4'], HORIZON - 10, 420); g.fillRect(v.l - 2, HORIZON - 10, v.r - v.l + 4, v.b - HORIZON + 20);
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2.4; for (let i = 0; i < 12; i++) { const y = HORIZON + 10 + i * 26, x = ((hash(i) * 2000 + t * 12 * (1 + i % 3)) % 2400) - 1200; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + i * 6, y); g.stroke(); }
        [[-760, 360], [-1020, 300], [780, 360], [1040, 300]].forEach(([x, h], i) => column(g, x, HORIZON + 60, h, t, i * 2));
    },
    floor(g, t) {
        platform(g, t, {
            sideA: '#F4F8FF', sideB: '#C9D8EC', topA: 'rgba(214,246,255,.96)', topB: 'rgba(160,226,246,.96)', ink: '#6E8FB8', rune: '#3E9CF0', glow: '#A9E6FF',
            topDeco: (q) => {
                // phản chiếu mây trời trên mặt gương nước
                q.save(); q.globalAlpha = .5; cloud(q, -220 + (t * 6) % 200, -10, .8, '#FFFFFF', '#E6F6FF', .8); cloud(q, 260 - (t * 4) % 160, 40, .6, '#FFFFFF', '#E6F6FF', .7); q.restore();
                for (let i = 0; i < 4; i++) { const k = ((t * .35 + i / 4) % 1); q.beginPath(); E(q, [-300, 200, -60, 340][i], [50, 10, -20, 70][i], 20 + k * 120, (20 + k * 120) * .22); q.lineWidth = 2.2; q.strokeStyle = rgba('#ffffff', .8 * (1 - k)); q.stroke(); }
            }
        });
    },
    front(g, v, t) { godRays(g, v, t, '#FFFFFF', -700, .12); motes(g, v, t, 22, this.motes, 'glow', 5); }
};

// 4 — Xưởng Giả Kim Khí Cầu Nắng Ấm
const gear = (g, x, y, r, teeth, ang, col) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    cel(g, (q) => { for (let i = 0; i < teeth * 2; i++) { const a = i * Math.PI / teeth, rr = i % 2 ? r : r * 1.14; const a2 = a + Math.PI / teeth; q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); q.lineTo(Math.cos(a2 - .04) * rr, Math.sin(a2 - .04) * rr); } q.closePath(); C(q, 0, 0, r * .32); }, T(col, '#5a3a08'), { d: 5, l: 3 });
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; dot(g, Math.cos(a) * r * .62, Math.sin(a) * r * .62, r * .1, mix(col, '#5a3a08', .3)); }
    g.restore();
};
const balloon = (g, x, y, s, cols, t) => {
    g.save(); g.translate(x, y + Math.sin(t * .6 + x) * 10); g.scale(s, s);
    cols.forEach((c, i) => { g.save(); g.beginPath(); E(g, 0, 0, 46, 54); g.clip(); g.fillStyle = c; g.fillRect(-46 + i * (92 / cols.length), -60, 92 / cols.length + 1, 120); g.restore(); });
    g.beginPath(); E(g, 0, 0, 46, 54); g.lineWidth = 2.4; g.strokeStyle = 'rgba(120,60,20,.6)'; g.stroke();
    line(g, [-22, 46, -10, 76, 10, 76, 22, 46], 'rgba(120,60,20,.6)', 1.6); cel(g, (q) => RR(q, -12, 74, 24, 16, 4), T('#C98A4B', '#5a2a08'), { d: 2, l: 1 });
    g.restore();
};
S[4] = {
    name: 'Xưởng Giả Kim Khí Cầu Nắng Ấm', color: '#FF9F43', glow: '#FFD27A', motes: ['#FFE08A', '#FFFFFF', '#FFC46B'], trail: '#FFE27A',
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#FFC062', '#FFD58A', '#FFE9B8', '#FFF7E2'], -1150, HORIZON + 40));
        glow(g, -560, -720, 460, '#FFF2B8', .85, true); glow(g, -560, -720, 130, '#FFFBE0', 1);
        drift(g, v, t, [[-900, -780, 1.3, .9], [-100, -880, 1, .8], [700, -720, 1.4, .9]], '#FFFDF4', '#FFE2B0', 5);
        tile(v, 520, (x, i) => balloon(g, x, -620 - hash(i) * 200, .6 + hash(i * 2) * .5, [['#FF7A7A', '#FFFFFF'], ['#6FC8FF', '#FFE066'], ['#8FE07A', '#FFB45A']][i % 3 < 0 ? 0 : Math.abs(i) % 3], t), (t * 10) % 520);
    },
    far(g, v, t) {
        g.beginPath(); g.moveTo(v.l - 10, HORIZON); for (let x = v.l - 10; x <= v.r + 20; x += 20) g.lineTo(x, HORIZON - 90 - ridge(x, 3.3, 50, .004)); g.lineTo(v.r + 20, HORIZON + 30); g.lineTo(v.l - 10, HORIZON + 30); g.closePath();
        g.fillStyle = vgrad(g, ['#F5C98A', '#E9B06E'], HORIZON - 150, HORIZON); g.fill();
        tile(v, 150, (x, i) => { const h = 60 + hash(i) * 70; g.fillStyle = '#F2D2A8'; g.fillRect(x - 40, HORIZON - h, 80, h); g.fillStyle = '#E2785A'; g.beginPath(); g.moveTo(x - 48, HORIZON - h); g.lineTo(x, HORIZON - h - 40); g.lineTo(x + 48, HORIZON - h); g.closePath(); g.fill(); g.fillStyle = '#FFE9A0'; g.fillRect(x - 10, HORIZON - h + 16, 14, 18); }, 40);
    },
    mid(g, v, t) {
        g.fillStyle = vgrad(g, ['#F4D5A6', '#E8C28E', '#DDB07A'], HORIZON - 10, 420); g.fillRect(v.l - 2, HORIZON - 10, v.r - v.l + 4, v.b - HORIZON + 20);
        // ống khói nhả mây trắng tròn mềm
        [[-860, 300], [900, 340], [-1240, 260], [1260, 280]].forEach(([x, h], i) => {
            cel(g, (q) => RR(q, x - 34, HORIZON + 40 - h, 68, h, 6), T('#E07A5A', '#6a2a14'), { d: 5, l: 2 });
            for (let k = 0; k < 4; k++) { const ph = (t * .25 + k / 4 + i * .1) % 1; cloud(g, x + ph * 70 + Math.sin(ph * 6) * 10, HORIZON + 30 - h - ph * 220, .25 + ph * .45, '#FFFFFF', '#F0E2D2', 1 - ph); }
        });
        gear(g, -620, HORIZON - 40, 120, 12, t * .25, '#E8B54A'); gear(g, -470, HORIZON - 150, 70, 9, -t * .43, '#D99A3A');
        gear(g, 650, HORIZON - 60, 140, 14, -t * .2, '#E8B54A'); gear(g, 820, HORIZON - 190, 64, 8, t * .46, '#D99A3A');
        line(g, [-1400, HORIZON - 230, -560, HORIZON - 230, -560, HORIZON + 20], '#C47A3A', 12); line(g, [1400, HORIZON - 260, 560, HORIZON - 260], '#C47A3A', 12);
    },
    floor(g, t) {
        platform(g, t, {
            sideA: '#E8A85A', sideB: '#B8733A', topA: '#FFE2A8', topB: '#EFC07A', ink: '#8A5420', rune: '#E07A1A', glow: '#FFD27A', shadow: '#8a5a2a',
            sideDeco: (q) => { for (let i = 0; i < 18; i++) { const a = Math.PI * (i + .5) / 18; dot(q, Math.cos(a) * PLAT.rx * .99, PLAT.cy + Math.sin(a) * PLAT.ry + PLAT.side * .55, 5, '#FFE08A'); } },
            topDeco: (q) => {
                q.save(); q.translate(PLAT.cx, PLAT.cy); q.scale(1, PLAT.ry / PLAT.rx); q.strokeStyle = 'rgba(180,100,20,.45)'; q.lineWidth = 4;
                q.beginPath(); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3; q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 300, Math.sin(a) * 300); } q.closePath(); q.stroke();
                q.beginPath(); for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * TAU / 3; q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 300, Math.sin(a) * 300); } q.closePath(); q.stroke();
                q.beginPath(); C(q, 0, 0, 160); q.stroke(); q.restore();
            }
        });
    },
    front(g, v, t) { godRays(g, v, t, '#FFF0B8', -800, .15); motes(g, v, t, 24, this.motes, 'glow', 6); motes(g, v, t, 8, this.motes, 'bubble', 7); }
};

// 5 — Đài Thiên Văn Ngân Hà Bình Minh
const armRings = (g, t, front, rage) => {
    [[620, 150, .0, .12], [690, 170, .5, -.09], [760, 185, 1.1, .07]].forEach(([rx, ry, ph, sp], i) => {
        const rot = Math.sin(t * sp + ph) * .08;
        g.save(); g.translate(0, -60 - i * 20 + (front ? 40 : 0)); g.rotate(rot); if (front) g.globalAlpha *= .32;
        g.beginPath(); g.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        g.lineWidth = 9; g.strokeStyle = '#E3A93A'; g.stroke(); g.lineWidth = 3.5; g.strokeStyle = '#FFF0B0'; g.stroke();
        for (let k = 0; k < 12; k++) { const a = (front ? 0 : Math.PI) + (k + .5) / 12 * Math.PI + t * sp; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; if ((y > 0) === front) dot(g, x, y, 4.5, '#FFF6CC'); }
        g.restore();
    });
};
S[5] = {
    name: 'Đài Thiên Văn Ngân Hà Bình Minh', color: '#8B7BFF', glow: '#FFD86B', motes: ['#FFFFFF', '#FFD7F0', '#C9E0FF'], trail: '#FFF0A8',
    sky(g, v, t) {
        fillView(g, v, vgrad(g, ['#4E6AE2', '#7A78EE', '#B69AF0', '#F3A6C8', '#FFDCB4'], -1150, HORIZON + 60));
        glow(g, -400, -820, 360, '#FFB8E6', .4, true); glow(g, 600, -700, 420, '#9FD0FF', .35, true);
        for (let i = 0; i < 70; i++) { const x = (hash(i) - .5) * 3600, y = -1100 + hash(i * 7) * 760, tw = .5 + .5 * Math.sin(t * 2 + i); if (x < v.l || x > v.r) continue; i % 5 ? dot(g, x, y, 1.6 + hash(i * 3) * 1.6, rgba('#ffffff', .5 + tw * .5)) : star4(g, x, y, 5 + tw * 3, '#fff', .9); }
        const sh = (t * .25) % 4; if (sh < 1) { const x = -800 + sh * 1300, y = -1000 + sh * 380; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 140, y - 40); g.lineWidth = 3; g.strokeStyle = rgba('#ffffff', 1 - sh); g.stroke(); glow(g, x, y, 18, '#FFFFFF', 1 - sh); }
    },
    far(g, v, t) {
        g.beginPath(); g.moveTo(v.l - 10, HORIZON); for (let x = v.l - 10; x <= v.r + 20; x += 20) g.lineTo(x, HORIZON - 120 - ridge(x, 5.1, 80, .0045)); g.lineTo(v.r + 20, HORIZON + 30); g.lineTo(v.l - 10, HORIZON + 30); g.closePath();
        g.fillStyle = vgrad(g, ['#B7A6EC', '#9C8EE0'], HORIZON - 220, HORIZON); g.fill();
        [[-640, 1], [700, .8]].forEach(([x, s]) => { g.save(); g.translate(x, HORIZON - 80); g.scale(s, s); g.fillStyle = '#E2DAFF'; g.fillRect(-60, -60, 120, 70); g.beginPath(); g.arc(0, -60, 60, Math.PI, 0); g.fill(); g.fillStyle = '#8F7FD6'; g.fillRect(-8, -118, 16, 50); g.save(); g.translate(0, -100); g.rotate(-.6); g.fillStyle = '#C9BCF7'; g.fillRect(-10, -50, 20, 60); g.restore(); g.restore(); });
    },
    mid(g, v, t) {
        g.fillStyle = vgrad(g, ['#E6DCFF', '#D4C8FA', '#C4B6F4'], HORIZON - 10, 420); g.fillRect(v.l - 2, HORIZON - 10, v.r - v.l + 4, v.b - HORIZON + 20);
        armRings(g, t, false);
    },
    floor(g, t) {
        platform(g, t, {
            sideA: '#EDE6FF', sideB: '#C3B4F2', topA: '#FBF8FF', topB: '#E6DDFB', ink: '#7A69C2', rune: '#9C7BFF', glow: '#FFD86B', shadow: '#5a4aa8',
            topDeco: (q) => {
                q.save(); q.translate(PLAT.cx, PLAT.cy); q.scale(1, PLAT.ry / PLAT.rx);
                q.fillStyle = 'rgba(245,196,81,.35)'; q.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 - Math.PI / 2, r = i % 2 ? 60 : (i % 4 ? 150 : 220); q[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } q.closePath(); q.fill();
                q.strokeStyle = 'rgba(160,120,40,.4)'; q.lineWidth = 3; q.beginPath(); C(q, 0, 0, 260); q.stroke(); q.restore();
            }
        });
    },
    front(g, v, t) { armRings(g, t, true); motes(g, v, t, 26, this.motes, 'glow', 8); godRays(g, v, t, '#FFE3F2', -600, .1); }
};

window.Scenes25 = { S, PLAT, HORIZON, CONST, constellation, cloud, hash };
})();
