/* =====================================================================
   stage-fx.js (Phiên 19) — window.StageFX: MỖI ẢI MỘT BỘ HIỆU ỨNG RIÊNG
     env / envWorld : môi trường phía sau nhân vật
     shield         : khiên Boss (2 lớp 'back' / 'front' để quay quanh người)
     rage           : cuồng nộ (sắp tung chiêu cuối)
     cast / drawShot / trail / impact / charm : đường đạn phép của Học Trò
     shatter        : khiên vỡ
   Hình tĩnh được vẽ sẵn một lần vào canvas phụ (sprite) nên mỗi khung chỉ còn drawImage.
   Không đọc điểm ảnh (getImageData/toDataURL) để mở bằng file:// không lỗi bảo mật.
   Thứ tự nạp: art25.js → cute-art.js → stage-fx.js → battle-25d.js
   ===================================================================== */
(function () {
'use strict';
const AR = window.Art25;
if (!AR) return;
const { glow, star4, clamp, lerp, rgba, TAU } = AR;
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const frac = (v) => v - Math.floor(v);
const outCubic = (k) => 1 - Math.pow(1 - k, 3);

/* ---------- sprite vẽ sẵn ---------- */
const cache = {};
const sprite = (key, w, h, draw) => {
    let c = cache[key];
    if (c) return c;
    c = document.createElement('canvas'); c.width = Math.ceil(w * 2); c.height = Math.ceil(h * 2);
    const g = c.getContext('2d'); g.scale(2, 2); g.lineJoin = 'round'; g.lineCap = 'round'; draw(g, w, h);
    return (cache[key] = c);
};
const put = (g, c, x, y, w, h) => g.drawImage(c, x - w / 2, y - h / 2, w, h);
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); };
const radial = (key, size, stops) => sprite(key, size, size, (g) => {
    const r = size / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
});
const line = (g, x0, y0, x1, y1, w, col) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };

/* ---------- hình dùng nhiều lần ---------- */
const GEM_PTS = [[22, 2], [41, 21], [41, 55], [22, 74], [3, 55], [3, 21]];
const gemSprite = () => sprite('gem', 44, 76, (g) => {            // tinh thể lục giác xanh ngọc
    const gr = g.createLinearGradient(3, 2, 41, 74); gr.addColorStop(0, '#EFFFF9'); gr.addColorStop(.45, '#5FF0CB'); gr.addColorStop(1, '#0F9E86');
    poly(g, GEM_PTS); g.fillStyle = gr; g.fill();
    poly(g, [[22, 2], [3, 21], [3, 55], [22, 74], [15, 38]]); g.fillStyle = 'rgba(255,255,255,.36)'; g.fill();
    poly(g, [[22, 2], [41, 21], [30, 38]]); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
    [[22, 2, 15, 38], [15, 38, 22, 74], [22, 2, 30, 38], [30, 38, 22, 74], [15, 38, 30, 38]].forEach(l => line(g, l[0], l[1], l[2], l[3], 1, 'rgba(240,255,250,.85)'));
    poly(g, GEM_PTS); g.lineWidth = 2.4; g.strokeStyle = '#0B7A68'; g.stroke();
});
const spikeSprite = () => sprite('spike', 44, 120, (g) => {       // mũi tinh thể trồi từ đất
    const gr = g.createLinearGradient(0, 0, 0, 120); gr.addColorStop(0, '#F2FFFB'); gr.addColorStop(.35, '#62F2C6'); gr.addColorStop(1, '#0C8F7B');
    poly(g, [[24, 2], [40, 44], [36, 118], [8, 118], [3, 54]]); g.fillStyle = gr; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0A6F60'; g.stroke();
    poly(g, [[24, 2], [3, 54], [8, 118], [20, 118], [19, 50]]); g.fillStyle = 'rgba(255,255,255,.34)'; g.fill();
    line(g, 24, 4, 19, 50, 1.4, '#F4FFFC'); line(g, 19, 50, 20, 116, 1, 'rgba(240,255,250,.7)');
});
const runeCircle = () => sprite('runes', 420, 420, (g) => {       // vòng cổ ngữ tím–vàng dưới chân Pháp Sư
    g.translate(210, 210);
    const ring = (r, w, col) => { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
    ring(200, 9, 'rgba(139,92,246,.95)'); ring(189, 3.5, '#F5B83D'); ring(150, 6, 'rgba(139,92,246,.85)'); ring(108, 3, '#F5B83D');
    g.strokeStyle = 'rgba(168,85,247,.85)'; g.lineWidth = 4;
    for (let k = 0; k < 2; k++) { poly(g, [0, 1, 2].map(i => { const a = i * TAU / 3 + k * Math.PI; return [Math.cos(a) * 148, Math.sin(a) * 148]; })); g.stroke(); }
    g.font = '700 30px "Playfair Display","Be Vietnam Pro",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ch = ['x²', '+', 'x', '−', '3x', '=', 'x³', '÷', 'y', '×', 'x⁴', '0'];
    for (let i = 0; i < ch.length; i++) { g.save(); g.rotate(i * TAU / ch.length); g.translate(0, -170); g.lineWidth = 5; g.strokeStyle = 'rgba(70,30,130,.8)'; g.strokeText(ch[i], 0, 0); g.fillStyle = '#FFE08A'; g.fillText(ch[i], 0, 0); g.restore(); }
});
const talisman = (txt) => sprite('talisman' + txt, 40, 66, (g) => {  // tờ bùa giấy phát sáng
    poly(g, [[5, 3], [35, 3], [37, 58], [29, 63], [20, 57], [11, 63], [3, 58]]);
    const gr = g.createLinearGradient(0, 0, 0, 66); gr.addColorStop(0, '#FFFBEA'); gr.addColorStop(1, '#F8E7B8'); g.fillStyle = gr; g.fill();
    g.lineWidth = 2.4; g.strokeStyle = '#7C3AED'; g.stroke();
    g.fillStyle = '#F5B83D'; g.fillRect(7, 8, 26, 5);
    g.font = '700 19px "Playfair Display",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#5B21B6'; g.fillText(txt, 20, 29);
    for (let j = 0; j < 3; j++) line(g, 11, 42 + j * 5, 29 - j * 3, 42 + j * 5, 1.6, '#8B5CF6');
});
const pageSprite = () => sprite('page', 34, 42, (g) => {           // trang giấy cổ màu kem
    g.beginPath(); g.moveTo(3, 4); g.quadraticCurveTo(17, 0, 31, 5); g.lineTo(30, 37); g.quadraticCurveTo(17, 41, 4, 36); g.closePath();
    const gr = g.createLinearGradient(0, 0, 34, 42); gr.addColorStop(0, '#FFFAEA'); gr.addColorStop(1, '#F1DDB0'); g.fillStyle = gr; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = '#A9814A'; g.stroke();
    for (let j = 0; j < 5; j++) line(g, 8, 11 + j * 5.4, 26 - (j % 2) * 6, 11.6 + j * 5.4, 1.3, 'rgba(120,84,40,.75)');
});
const MIRROR_PTS = [[40, 3], [75, 36], [68, 126], [40, 163], [12, 126], [5, 36]];
const mirrorSprite = (plus) => sprite('mirror' + (plus ? 'P' : 'M'), 80, 166, (g) => {
    const edge = plus ? '#1D6FE0' : '#E8603C';
    const gr = g.createLinearGradient(5, 3, 75, 163);
    gr.addColorStop(0, plus ? 'rgba(232,246,255,.88)' : 'rgba(255,240,232,.88)'); gr.addColorStop(.5, plus ? 'rgba(112,180,255,.7)' : 'rgba(255,150,116,.7)'); gr.addColorStop(1, plus ? 'rgba(52,118,230,.82)' : 'rgba(240,100,72,.82)');
    poly(g, MIRROR_PTS); g.fillStyle = gr; g.fill();
    poly(g, [[40, 3], [5, 36], [40, 62]]); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill();
    poly(g, [[40, 163], [68, 126], [40, 106]]); g.fillStyle = 'rgba(255,255,255,.22)'; g.fill();
    poly(g, MIRROR_PTS); g.lineWidth = 6; g.strokeStyle = '#EEF4FA'; g.stroke(); g.lineWidth = 2; g.strokeStyle = edge; g.stroke();
    poly(g, MIRROR_PTS.map(([x, y]) => [40 + (x - 40) * .76, 83 + (y - 83) * .8])); g.lineWidth = 1.4; g.strokeStyle = '#FFFFFF'; g.stroke();
    g.fillStyle = '#FFFFFF'; g.strokeStyle = edge; g.lineWidth = 3;
    g.beginPath();
    if (plus) poly(g, [[35, 66], [45, 66], [45, 78], [57, 78], [57, 88], [45, 88], [45, 100], [35, 100], [35, 88], [23, 88], [23, 78], [35, 78]]);
    else poly(g, [[22, 78], [58, 78], [58, 89], [22, 89]]);
    g.stroke(); g.fill();
});
const gearSprite = (r, n) => sprite('gear' + r, r * 2 + 8, r * 2 + 8, (g) => {   // bánh răng đồng: vành mảnh, giữa rỗng
    g.translate(r + 4, r + 4);
    const root = r - 15, step = TAU / n;
    g.beginPath();
    for (let i = 0; i < n; i++) {
        const a = i * step;
        [[a - step * .3, root], [a - step * .17, r], [a + step * .17, r], [a + step * .3, root]].forEach(([b, rr], j) => g[i || j ? 'lineTo' : 'moveTo'](Math.cos(b) * rr, Math.sin(b) * rr));
    }
    g.closePath();
    g.moveTo(root - 16, 0); g.arc(0, 0, root - 16, 0, TAU);
    const gr = g.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#FFE3A1'); gr.addColorStop(.45, '#E09A3E'); gr.addColorStop(1, '#A95F1C');
    g.fillStyle = gr; g.fill('evenodd');
    g.lineWidth = 2.6; g.strokeStyle = '#7A420F'; g.stroke();
    const ring = (rr, w, col) => { g.beginPath(); g.arc(0, 0, rr, 0, TAU); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
    ring(root - 5, 1.6, '#FFF0C4'); ring(root - 21, 1.4, '#C98527');
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6, c = Math.cos(a), s = Math.sin(a); line(g, c * 18, s * 18, c * (root - 16), s * (root - 16), 7, '#C7802B'); line(g, c * 18, s * 18, c * (root - 16), s * (root - 16), 2, '#FFE3A1'); }
    g.beginPath(); g.arc(0, 0, 21, 0, TAU); g.fillStyle = gr; g.fill(); ring(21, 2.4, '#7A420F'); ring(8, 3, '#FFF0C4');
});
const GEAR_A = { r: 170, n: 25 }, GEAR_B = { r: 102, n: 15 };
const ORBS = ['#34D399', '#B26BFF', '#4C9BFF', '#FFC531'];
const orbSprite = (col) => sprite('orb' + col, 40, 40, (g) => {
    const gr = g.createRadialGradient(20, 20, 0, 20, 20, 20); gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(.3, col); gr.addColorStop(.5, rgba(col, .7)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 40, 40);
    g.beginPath(); g.arc(20, 20, 8.5, 0, TAU); g.lineWidth = 1.6; g.strokeStyle = '#FFFFFF'; g.stroke();
});
const bubble = (g, x, y, r, a) => {                              // bọt khí xanh ngọc
    g.save(); g.globalAlpha *= a; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = 'rgba(110,236,214,.38)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#17B3A0'; g.stroke();
    g.beginPath(); g.arc(x - r * .34, y - r * .34, r * .27, 0, TAU); g.fillStyle = '#FFFFFF'; g.fill(); g.restore();
};

/* =====================================================================
   1. MÔI TRƯỜNG (toạ độ màn hình, vẽ sau nền, TRƯỚC nhân vật)
   ===================================================================== */
// điểm (u, v) trên ảnh nền → màn hình; k = tỉ lệ ảnh
const bgPoint = (W, u, v) => { const r = W.bgR; return [r.x + r.w * u, r.y + r.h * v]; };
function sunRays(g, W, t, col, base, count) {
    const Wd = W.W, Hd = W.H;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
        const a = base + base * .65 * Math.sin(t * .6 + i * 1.8);
        if (a <= .01) continue;
        const x = Wd * (.0 + i * .19) + Math.sin(t * .22 + i) * 26, w = Wd * (.035 + .028 * (i % 2)), dx = Hd * .46, len = Hd * .8;
        const gr = g.createLinearGradient(x, 0, x + dx, len);
        gr.addColorStop(0, 'rgba(' + col + ',' + a.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)');
        poly(g, [[x, -10], [x + w, -10], [x + dx + w * 2.6, len], [x + dx, len]]); g.fillStyle = gr; g.fill();
    }
    g.restore();
}
const ENV = {
    // Suối ngọc: nắng sớm thở + sương nước hai bên thác + đom đóm lục bảo
    1: (g, W, t) => {
        sunRays(g, W, t, '255,246,196', .13, W.low ? 3 : 5);
        const k = W.bgR.w / 1600;
        const mist = radial('mist', 64, [[0, 'rgba(255,255,255,.95)'], [.5, 'rgba(236,252,255,.5)'], [1, 'rgba(236,252,255,0)']]);
        [[.085, .55], [.17, .655], [.875, .575], [.815, .655]].forEach(([u, v], i) => {
            const [x, y] = bgPoint(W, u, v), n = W.low ? 3 : 6;
            for (let j = 0; j < n; j++) {
                const ph = frac(t * .24 + j / n + i * .13), s = (44 + ph * 84) * k;
                g.globalAlpha = Math.sin(ph * Math.PI) * .72; put(g, mist, x + Math.sin(ph * 5 + j * 2) * 26 * k, y - ph * 118 * k, s, s * .8);
            }
            g.globalAlpha = 1;
            for (let j = 0; j < (W.low ? 3 : 6); j++) {
                const ph = frac(t * (.3 + hash(j + i * 9) * .2) + hash(j * 7 + i)), a = Math.sin(ph * Math.PI);
                star4(g, x + (hash(j + i * 31) - .5) * 100 * k, y + 14 * k - ph * 100 * k, (4 + a * 5) * k * 1.3, '#FFFFFF', a, 0);
            }
        });
        const fly = radial('firefly', 40, [[0, '#F6FFD9'], [.16, '#A8FF9E'], [.34, 'rgba(24,214,126,.85)'], [.62, 'rgba(24,200,130,.25)'], [1, 'rgba(24,200,130,0)']]);
        const n = W.low ? 9 : 18, unit = clamp(W.H / 768, .6, 1.5);
        for (let i = 0; i < n; i++) {
            const x = (hash(i + 3) * .96 + .02 + Math.sin(t * .21 + i) * .028 + Math.sin(t * .57 + i * 2.1) * .012) * W.W;
            const y = (.24 + hash(i + 71) * .5 + Math.sin(t * .33 + i * 1.3) * .045) * W.H;
            const blink = .5 + .5 * Math.sin(t * 1.5 + i * 2.2), s = (17 + hash(i + 19) * 13) * unit;
            g.globalAlpha = .35 + .65 * blink * blink; put(g, fly, x, y, s, s);
        }
        g.globalAlpha = 1;
    },
    // Thư viện hoàng hôn: trang giấy kem uốn lượn ngang màn + đèn lồng trôi lên từ biển mây
    2: (g, W, t) => {
        const Wd = W.W, Hd = W.H, unit = clamp(Hd / 768, .6, 1.5);
        const warm = radial('lanternGlow', 64, [[0, 'rgba(255,226,130,.95)'], [.35, 'rgba(255,184,64,.55)'], [1, 'rgba(255,160,40,0)']]);
        const body = sprite('lantern', 20, 28, (c) => {
            const gr = c.createLinearGradient(0, 4, 0, 24); gr.addColorStop(0, '#FFF3B8'); gr.addColorStop(1, '#FF9F2E');
            c.beginPath(); c.ellipse(10, 14, 8, 10, 0, 0, TAU); c.fillStyle = gr; c.fill(); c.lineWidth = 1.4; c.strokeStyle = '#B4631A'; c.stroke();
            c.fillStyle = '#8A4B14'; c.fillRect(6, 2, 8, 3); c.fillRect(6, 23, 8, 3); line(c, 10, 5, 10, 23, .8, 'rgba(180,99,26,.6)');
        });
        const nl = W.low ? 6 : 13;
        for (let i = 0; i < nl; i++) {
            const ph = frac(hash(i + 41) + t * (.028 + hash(i + 5) * .022)), s = (.7 + hash(i + 77) * .75) * unit;
            const x = Wd * (.03 + .94 * hash(i + 13)) + Math.sin(t * .8 + i) * 18, y = Hd * (.86 - ph * .66);
            g.globalAlpha = Math.min(1, Math.sin(ph * Math.PI) * 1.5) * (.82 + .18 * Math.sin(t * 5 + i * 3));
            put(g, warm, x, y, 56 * s, 56 * s); put(g, body, x, y, 20 * s, 28 * s);
        }
        const page = pageSprite(), np = W.low ? 5 : 11;
        for (let i = 0; i < np; i++) {
            const p = frac(hash(i + 201) + t * (.03 + hash(i + 202) * .024)), s = (.75 + hash(i + 203) * .7) * unit;
            const x = p * (Wd + 140) - 70, y = Hd * (.16 + .5 * hash(i + 204)) + Math.sin(t * 1.15 + p * 14 + i) * 38 * unit;
            g.save(); g.globalAlpha = .96; g.translate(x, y); g.rotate(Math.cos(t * 1.15 + p * 14 + i) * .5 + .15); g.scale(1, .32 + .68 * Math.abs(Math.cos(t * 1.7 + i * 2)));
            put(g, page, 0, 0, 34 * s, 42 * s); g.restore();
        }
        g.globalAlpha = 1;
    },
    // Gương nước: vệt lăng kính cầu vồng trượt chéo + gợn sóng lấp lánh hai mép sàn
    3: (g, W, t) => {
        const Wd = W.W, Hd = W.H, k = W.bgR.w / 1600;
        const prism = sprite('prism', 150, 8, (c) => {
            const gr = c.createLinearGradient(0, 0, 150, 0);
            [[0, 'rgba(255,90,120,0)'], [.14, 'rgba(255,100,130,.75)'], [.28, 'rgba(255,165,70,.8)'], [.42, 'rgba(255,232,80,.8)'], [.56, 'rgba(90,225,130,.8)'], [.7, 'rgba(70,180,255,.8)'], [.84, 'rgba(165,110,255,.75)'], [1, 'rgba(165,110,255,0)']].forEach(([o, col]) => gr.addColorStop(o, col));
            c.fillStyle = gr; c.fillRect(0, 0, 150, 8);
        });
        for (let i = 0; i < 2; i++) {
            const p = frac(t * .05 + i * .5), x = p * Wd * 1.7 - Wd * .35, w = Wd * (i ? .075 : .13);
            g.save(); g.globalAlpha = Math.sin(p * Math.PI) * (i ? .3 : .36); g.translate(x, Hd * .36); g.rotate(-.62); g.drawImage(prism, -w / 2, -Hd * .75, w, Hd * 1.5); g.restore();
        }
        [[.075, .7], [.05, .815], [.165, .655], [.845, .655], [.925, .725], [.945, .845]].forEach(([u, v], i) => {
            const [x, y] = bgPoint(W, u, v);
            for (let j = 0; j < 3; j++) {
                const ph = frac(t * .3 + j / 3 + i * .21), rx = (10 + ph * 82) * k, a = (1 - ph) * Math.min(1, ph * 6);
                g.globalAlpha = a * .85; g.beginPath(); g.ellipse(x, y + 1.8, rx, rx * .27, 0, 0, TAU); g.lineWidth = 2.6; g.strokeStyle = '#2E9FD8'; g.stroke();
                g.globalAlpha = a; g.beginPath(); g.ellipse(x, y, rx, rx * .27, 0, 0, TAU); g.lineWidth = 2.2 * (1 - ph) + .7; g.strokeStyle = '#FFFFFF'; g.stroke();
            }
            g.globalAlpha = 1;
            for (let j = 0; j < (W.low ? 2 : 4); j++) {
                const tw = Math.pow(Math.max(0, Math.sin(t * (1.7 + hash(j + i)) + j * 2 + i)), 4);
                star4(g, x + (hash(j * 5 + i * 17) - .5) * 150 * k, y + (hash(j * 3 + i * 29) - .5) * 40 * k, 10 * k * (.5 + tw), '#FFFFFF', tw, 0);
            }
        });
    },
    // Xưởng giả kim: hơi nước phì từng đợt từ ống khói + tia lửa vàng cam bay chéo theo gió
    4: (g, W, t) => {
        const Wd = W.W, Hd = W.H, k = W.bgR.w / 1600, unit = clamp(Hd / 768, .6, 1.5);
        const puff = radial('puff', 64, [[0, 'rgba(255,255,255,1)'], [.62, 'rgba(255,253,248,.92)'], [.82, 'rgba(240,232,222,.45)'], [1, 'rgba(240,232,222,0)']]);
        [[.08, .43, 1], [.035, .25, 1], [.955, .245, -1], [.925, .45, -1]].forEach(([u, v, dir], i) => {
            const [x, y] = bgPoint(W, u, v), cyc = (t + i * .83) % 2.9;
            for (let j = 0; j < (W.low ? 3 : 6); j++) {
                const ph = (cyc - j * .17) / 1.75;
                if (ph <= 0 || ph >= 1) continue;
                const s = (24 + outCubic(ph) * 66 + (j % 2) * 10) * k, rise = outCubic(ph);
                g.globalAlpha = Math.min(1, ph * 8) * (1 - ph) * .96;
                put(g, puff, x + dir * (rise * 62 + (j % 3) * 9) * k, y - rise * 128 * k - (j % 2) * 8 * k, s, s);
            }
        });
        const n = W.low ? 10 : 22;
        g.lineCap = 'round';
        for (let i = 0; i < n; i++) {
            const p = frac(hash(i + 601) + t * (.1 + hash(i + 602) * .09)), h3 = hash(i + 603);
            const x = p * Wd * 1.3 - Wd * .18 + h3 * Wd * .16, y = Hd * (.82 - p * .56 - h3 * .16) + Math.sin(t * 6 + i) * 5, len = (13 + h3 * 16) * unit;
            g.globalAlpha = Math.sin(p * Math.PI);
            line(g, x - len, y + len * .5, x, y, 3.6 * unit, '#F08A12');
            line(g, x - len * .45, y + len * .22, x, y, 1.7 * unit, '#FFF3AE');
            glow(g, x, y, 9 * unit, '#FFB020', 1);
        }
        g.globalAlpha = 1;
    },
    // Đài thiên văn bình minh: sao băng mảnh 2,5–4 s + bụi ngân hà + chòm sao nhấp nháy
    5: (g, W, t) => {
        const Wd = W.W, Hd = W.H, unit = clamp(Hd / 768, .6, 1.5);
        const CONS = [[[.07, .31], [.12, .25], [.17, .29], [.215, .215], [.25, .3]], [[.39, .27], [.43, .34], [.5, .31], [.54, .39], [.47, .42], [.43, .34]], [[.76, .22], [.81, .28], [.87, .23], [.92, .31]]];
        CONS.forEach((pts, i) => {
            const a = .5 + .5 * Math.sin(t * .8 + i * 2.1);
            g.globalAlpha = .35 + .45 * a; g.beginPath(); pts.forEach(([u, v], j) => g[j ? 'lineTo' : 'moveTo'](u * Wd, v * Hd));
            g.lineWidth = 3; g.strokeStyle = 'rgba(112,80,196,.45)'; g.stroke(); g.lineWidth = 1.2; g.strokeStyle = '#FFF6D8'; g.stroke();
            g.globalAlpha = 1;
            pts.forEach(([u, v], j) => star4(g, u * Wd, v * Hd, (4.5 + 3 * Math.abs(Math.sin(t * 1.4 + j * 1.9 + i))) * unit, '#FFFFFF', .6 + .4 * a, 0));
        });
        const n = W.low ? 22 : 54;
        for (let i = 0; i < n; i++) {
            const x = frac(hash(i + 701) + t * .004) * Wd, y = (hash(i + 702) * .66 + .04) * Hd + Math.sin(t * .5 + i) * 6;
            const tw = Math.pow(Math.abs(Math.sin(t * (.7 + hash(i + 703)) + i * 1.7)), 3), col = i % 3 ? '#FFD85C' : '#B57BFF';
            if (i % 4) { g.globalAlpha = .3 + .7 * tw; g.beginPath(); g.arc(x, y, (1.3 + hash(i + 704) * 1.5) * unit, 0, TAU); g.fillStyle = col; g.fill(); g.globalAlpha = 1; }
            else { glow(g, x, y, 10 * unit, col, tw); star4(g, x, y, (3.5 + hash(i + 705) * 4) * unit, '#FFFFFF', tw, 0); }
        }
        if (!W.meteors) W.meteors = { next: t + .8, list: [] };
        const M = W.meteors;
        if (t >= M.next) { M.list.push({ t0: t, u: .08 + Math.random() * .6, v: .03 + Math.random() * .17, len: .75 + Math.random() * .5 }); M.next = t + 2.5 + Math.random() * 1.5; }
        for (let i = M.list.length - 1; i >= 0; i--) {
            const m = M.list[i], p = (t - m.t0) / .95;
            if (p >= 1 || p < 0) { M.list.splice(i, 1); continue; }
            const dx = Wd * .3 * m.len, dy = Hd * .22 * m.len, x = m.u * Wd + dx * p, y = m.v * Hd + dy * p, tail = .5;
            const x0 = x - dx * tail, y0 = y - dy * tail;
            const gr = g.createLinearGradient(x0, y0, x, y); gr.addColorStop(0, 'rgba(255,214,110,0)'); gr.addColorStop(.7, 'rgba(255,226,140,.95)'); gr.addColorStop(1, '#FFFFFF');
            g.save(); g.globalAlpha = Math.min(1, Math.sin(p * Math.PI) * 1.6); g.lineCap = 'round';
            line(g, x0, y0, x, y, 6 * unit, 'rgba(130,90,214,.3)'); line(g, x0, y0, x, y, 2.4 * unit, gr);
            glow(g, x, y, 15 * unit, '#FFF3C4', 1); star4(g, x, y, 8 * unit, '#FFFFFF', 1, p * 3); g.restore();
        }
    }
};
function env(g, W, t) { if (!W.bgR) return; g.save(); (ENV[W.stage] || ENV[1])(g, W, t); g.restore(); }
// phần môi trường bám theo Boss (toạ độ thế giới, sau lưng Boss)
function envWorld(g, W, t) {
    const b = W.actors.boss;
    if (W.stage !== 4 || !b || !b.visible) return;
    const [x, y] = bossPt(b, 700, 120);                          // miệng bình thuốc trên lưng Rồng
    for (let i = 0; i < (W.low ? 6 : 12); i++) {
        const n = W.low ? 6 : 12, ph = frac(t * .27 + i / n);
        bubble(g, x + Math.sin(t * 1.8 + i * 2.3) * 24 + (i % 3 - 1) * 26 + ph * 26, y + 60 - ph * 190, 4 + (i % 4) * 2.6 + ph * 3, Math.sin(ph * Math.PI));
    }
}

/* =====================================================================
   2. KHIÊN BOSS — S = { x, y (chân Boss), h, a (độ hiện), flash, crack, spin }
   ===================================================================== */
// điểm trên ảnh boss → toạ độ thế giới
function bossPt(b, ix, iy) {
    const m = window.CUTE_META && window.CUTE_META['boss-' + b.id], h = b.height();
    if (!m) return [b.x + b.ox, b.oy - (b.hover || 0) - h * .5];
    const k = h / m.h;
    return [b.x + b.ox + (ix - m.ax) * k, b.oy - (b.hover || 0) + (iy - m.h) * k];
}
const crackLines = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.lineWidth = 3.4; g.strokeStyle = 'rgba(60,35,30,.75)'; g.stroke(); g.lineWidth = 1.4; g.strokeStyle = '#FFFFFF'; g.stroke(); };
const SHIELD = {
    // 3 tinh thể lục giác xanh ngọc quay elip quanh Golem
    1: (g, t, S, front) => {
        const cx = S.x, cy = S.y - S.h * .31, rx = 214, ry = 56, gem = gemSprite();
        g.save(); g.globalAlpha = S.a * (.5 + S.flash * .5); g.setLineDash([12, 14]); g.lineDashOffset = -t * 20;
        g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        g.lineWidth = 4; g.strokeStyle = 'rgba(14,150,126,.55)'; g.stroke(); g.lineWidth = 1.8; g.strokeStyle = '#D5FFF1'; g.stroke(); g.restore();
        for (let i = 0; i < 3; i++) {
            const a = S.spin * .62 + i * TAU / 3, z = Math.sin(a);
            if ((z >= 0) !== front) continue;
            const x = cx + Math.cos(a) * rx, y = cy + z * ry + Math.sin(t * 1.7 + i * 2) * 8, s = .98 + .22 * z;
            glow(g, x, y, 62 * s, '#3DEBBE', (.55 + S.flash * .45) * S.a);
            g.save(); g.globalAlpha = S.a; g.translate(x, y); g.rotate(Math.cos(a) * .2); g.scale(s, s);
            g.drawImage(gem, -24, -41, 48, 82);
            if (i < S.crack) crackLines(g, [[-6, -28], [5, -10], [-8, 4], [4, 26]]);
            if (S.flash > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.a * S.flash * .8; g.drawImage(gem, -24, -41, 48, 82); }
            g.restore();
            star4(g, x - 10 * s, y - 24 * s, 9 * s * (.6 + .4 * Math.sin(t * 3 + i * 2)), '#FFFFFF', S.a, 0);
        }
    },
    // vòng cổ ngữ tím–vàng nghiêng dưới chân + 3 tờ bùa giấy phát sáng bay quanh
    2: (g, t, S, front) => {
        if (!front) {
            g.save(); g.globalAlpha = S.a * (.92 + .08 * Math.sin(t * 2)); g.translate(S.x, S.y + S.h * .02 + (S.hover || 0)); g.rotate(-.06); g.scale(1, .27); g.rotate(S.spin * .42);
            put(g, runeCircle(), 0, 0, 460, 460);
            if (S.flash > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.a * S.flash; put(g, runeCircle(), 0, 0, 460, 460); }
            g.restore();
        }
        const cx = S.x, cy = S.y - S.h * .34, rx = 208, ry = 48;
        ['x²', '+', '3x'].forEach((txt, i) => {
            const a = S.spin * .7 + i * TAU / 3 + .5, z = Math.sin(a);
            if ((z >= 0) !== front) return;
            const x = cx + Math.cos(a) * rx, y = cy + z * ry + Math.sin(t * 2.1 + i * 2.4) * 10, s = 1.02 + .18 * z;
            glow(g, x, y, 58 * s, i === 1 ? '#FFCB57' : '#B473FF', (.7 + S.flash * .3) * S.a);
            g.save(); g.globalAlpha = S.a; g.translate(x, y); g.rotate(Math.sin(t * 1.6 + i * 2) * .2); g.scale(s * (.72 + .28 * Math.abs(Math.sin(a * .5 + t * .7))), s);
            const c = talisman(txt); put(g, c, 0, 0, 42, 70);
            if (i < S.crack) crackLines(g, [[-16, -20], [-3, -6], [-9, 8], [14, 22]]);
            if (S.flash > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.a * S.flash * .8; put(g, c, 0, 0, 42, 70); }
            g.restore();
        });
    },
    // 2 tấm gương lăng kính (+ xanh, − cam) lơ lửng chéo, có vệt sáng quét
    3: (g, t, S, front) => {
        if (!front) return;
        const spread = 1 + .24 * S.rage;
        [[-208, .6, -.2, true], [194, .33, .2, false]].forEach(([dx, hy, rot, plus], i) => {
            const x = S.x + dx * spread, y = S.y - S.h * hy - (S.rage * (i ? -18 : 34)) + Math.sin(t * 1.5 + i * 2.6) * 11;
            glow(g, x, y, 96, plus ? '#59AEFF' : '#FF8C66', (.34 + S.flash * .6) * S.a, true);
            g.save(); g.globalAlpha = S.a * .96; g.translate(x, y); g.rotate(rot * spread + Math.sin(t * .9 + i * 3) * .06);
            const c = mirrorSprite(plus); put(g, c, 0, 0, 84, 174);
            g.save(); g.scale(1.05, 1.05); poly(g, MIRROR_PTS.map(([px, py]) => [px - 40, py - 83])); g.clip();
            const p = frac(t * .42 + i * .5) * 2.6 - .8, sx = p * 90 - 45;
            poly(g, [[sx - 10, -90], [sx + 12, -90], [sx - 28, 90], [sx - 50, 90]]); g.fillStyle = 'rgba(255,255,255,.82)'; g.fill();
            poly(g, [[sx + 20, -90], [sx + 27, -90], [sx - 13, 90], [sx - 20, 90]]); g.fill();
            g.restore();
            if (i < S.crack || S.crack > 2) crackLines(g, [[-18, -48], [4, -20], [-10, 6], [16, 34], [6, 58]]);
            if (S.flash > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.a * S.flash * .75; put(g, c, 0, 0, 84, 174); }
            g.restore();
            star4(g, x + (i ? 24 : -24), y - 70, 13 * Math.max(0, Math.sin(t * 2.6 + i * 3)), '#FFFFFF', S.a, 0);
        });
    },
    // 2 bánh răng đồng ăn khớp, quay ngược chiều, nằm SAU lưng Rồng
    4: (g, t, S, front) => {
        if (front) return;
        const ax = S.x + 70, ay = S.y - S.h * .6, th = 2.53;            // hướng từ bánh lớn sang bánh nhỏ
        const dist = GEAR_A.r + GEAR_B.r - 15, bx = ax + Math.cos(th) * dist, by = ay + Math.sin(th) * dist;
        const rotA = S.spin * .34, rotB = th + Math.PI - Math.PI / GEAR_B.n + (th - rotA) * GEAR_A.n / GEAR_B.n;
        [[ax, ay, rotA, GEAR_A], [bx, by, rotB, GEAR_B]].forEach(([x, y, rot, G], i) => {
            glow(g, x, y, G.r * 1.18, '#FFB84A', (.2 + S.flash * .6) * S.a, true);
            g.save(); g.globalAlpha = S.a * .94; g.translate(x, y); g.rotate(rot);
            const c = gearSprite(G.r, G.n), d = G.r * 2 + 8; put(g, c, 0, 0, d, d);
            if (i < S.crack || S.crack > 2) crackLines(g, [[G.r - 16, -12], [G.r - 40, 4], [G.r - 30, 22], [G.r - 62, 30]]);
            if (S.flash > .02) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = S.a * S.flash * .7; put(g, c, 0, 0, d, d); }
            g.restore();
        });
    },
    // 2 vòng thiên văn vàng nghiêng chéo (xoay 3D giả) + 4 đốm nguyên tố
    5: (g, t, S, front) => {
        const cx = S.x, cy = S.y - S.h * .4, from = front ? 0 : Math.PI, to = front ? Math.PI : TAU;
        [.38, -.38].forEach((tilt, i) => {
            const rx = 204 - i * 12, ry = 54 + 26 * Math.sin(S.spin * .8 + i * 2.3);
            const ct = Math.cos(tilt), st = Math.sin(tilt), at = (u, m) => [cx + (rx * m) * Math.cos(u) * ct - (ry * m) * Math.sin(u) * st, cy + (rx * m) * Math.cos(u) * st + (ry * m) * Math.sin(u) * ct];
            g.save(); g.globalAlpha = S.a * (front ? .95 : .8); g.lineCap = 'round';
            const arc = (m, w, col) => { g.beginPath(); g.ellipse(cx, cy, rx * m, Math.abs(ry) * m, tilt, from, to); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
            arc(1, 7 + S.flash * 4, '#A86F0C'); arc(1, 3.6 + S.flash * 3, '#FFD65C'); arc(.9, 2, '#FFE9A0'); arc(1, 1, '#FFFBE8');
            for (let k = 0; k < 24; k++) {
                const u = k * TAU / 24 + S.spin * (i ? -.5 : .5), uu = ((u % TAU) + TAU) % TAU;
                if (uu < from || uu >= to) continue;
                const p = at(uu, .9), q = at(uu, 1);
                line(g, p[0], p[1], q[0], q[1], k % 6 ? 1.6 : 3.4, '#FFE08A');
            }
            const bead = (((S.spin * (i ? -1.1 : 1.1) + i * 3) % TAU) + TAU) % TAU;
            if (bead >= from && bead < to) { const p = at(bead, 1); star4(g, p[0], p[1], 14, '#FFFFFF', 1, t * 2); glow(g, p[0], p[1], 20, '#FFD65C', .9); }
            if (i < S.crack) { const p = at(front ? 1.1 : 4.2, 1); crackLines(g, [[p[0] - 14, p[1] - 12], [p[0] + 2, p[1] - 2], [p[0] - 6, p[1] + 8], [p[0] + 12, p[1] + 14]]); }
            g.restore();
        });
        ORBS.forEach((col, i) => {
            const a = S.spin * .95 + i * TAU / 4, z = Math.sin(a);
            if ((z >= 0) !== front) return;
            for (let k = 3; k >= 0; k--) {
                const aa = a - k * (.1 + S.rage * .07), s = (46 - k * 8) * (1 + .16 * z);
                g.globalAlpha = S.a * (1 - k * .24); put(g, orbSprite(col), cx + Math.cos(aa) * 236, cy + 10 + Math.sin(aa) * 70, s, s);
            }
            g.globalAlpha = 1;
        });
    }
};
function shield(g, stage, layer, S, t) { g.save(); (SHIELD[stage] || SHIELD[1])(g, t, S, layer === 'front'); g.restore(); }

// khiên vỡ: mảnh vỡ đúng chất liệu của từng khiên
const SHARDS = { 1: ['#7CF5D2', '#2FD3AE', '#E9FFF8'], 2: ['#C79BFF', '#FFD86B', '#FFF4D6'], 3: ['#8FCBFF', '#FF9C7A', '#FFFFFF'], 4: ['#E7A34A', '#FFD98A', '#B86C22'], 5: ['#FFD65C', '#B26BFF', '#FFF3C4'] };
function shatter(W, stage, b) {
    const x = b.x + b.ox, y = b.oy - (b.hover || 0) - b.height() * .4, cols = SHARDS[stage];
    [-200, 0, 200].forEach((dx) => W.burst(x + dx, y, 18, { kind: 'shard', cols, speed: 430, size: 12, life: 1.1, ay: 420 }));
    if (stage === 1) W.burst(x, y, 14, { kind: 'crystal', cols, speed: 380, size: 11, life: 1.1, ay: 500, up: 160 });
    else if (stage === 2) W.burst(x, y, 16, { kind: 'page', cols, speed: 330, size: 9, life: 1.3, ay: 160, up: 120 });
    else if (stage === 4) { W.burst(x, y, 12, { kind: 'steam', cols: ['#FFFFFF'], speed: 190, size: 20, grow: 1.6, life: 1 }); W.burst(x, y, 26, { kind: 'spark', cols, speed: 520, size: 7, life: .9, ay: 600 }); }
    else W.burst(x, y, 30, { kind: 'star', cols, speed: 400, size: 10, life: .9 });
    W.ring(b.x, 10, { r0: 60, r1: 480, flat: .25, col: cols[0], lw: 10, dur: .75 });
}

/* =====================================================================
   3. CUỒNG NỘ — S.rage = 0..1
   ===================================================================== */
const bolt = (g, x0, y0, x1, y1, seed, k) => {
    g.beginPath(); g.moveTo(x0, y0);
    for (let j = 1; j < 6; j++) { const u = j / 6, off = (hash(seed + j * 13) - .5) * 34; g.lineTo(lerp(x0, x1, u) + off, lerp(y0, y1, u) - off * .6); }
    g.lineTo(x1, y1);
    g.globalAlpha = k; g.lineWidth = 15; g.strokeStyle = 'rgba(168,110,255,.4)'; g.stroke(); g.lineWidth = 8; g.strokeStyle = '#6D28D9'; g.stroke(); g.lineWidth = 4.5; g.strokeStyle = '#C9A2FF'; g.stroke(); g.lineWidth = 1.8; g.strokeStyle = '#FFFFFF'; g.stroke();
};
const RAGE = {
    // mũi tinh thể ngọc trồi sáng quanh chân + đất rung nhẹ
    1: (W, g, t, S, b, front) => {
        const k = S.rage, spike = spikeSprite();
        const list = front ? [[-238, 16, 74, -.3], [232, 18, 66, .3], [-176, 26, 46, -.16], [182, 28, 52, .18]]
            : [[-262, -4, 108, -.34], [-204, -16, 150, -.2], [-138, -24, 96, -.1], [140, -22, 108, .1], [206, -14, 160, .22], [266, -2, 100, .36]];
        if (!front) { glow(g, S.x, -6, 280, '#3DEBBE', .42 * k, true); if (Math.random() < .05 * k) W.shakeIt(.13); }
        list.forEach(([dx, dy, h, tilt], i) => {
            const grow = outCubic(clamp(k * 1.5 - (i % 3) * .14, 0, 1)), hh = h * grow * (1 + .05 * Math.sin(t * 9 + i * 2));
            if (hh < 2) return;
            const x = S.x + dx + Math.sin(t * 37 + i) * 1.2 * k, y = dy;
            glow(g, x, y - hh * .55, hh * .55, '#4FF5C8', .55 * k);
            g.save(); g.globalAlpha = k; g.translate(x, y); g.rotate(tilt); g.drawImage(spike, -h * .17, -hh, h * .34, hh); g.restore();
        });
        if (!front && Math.random() < .3 * k) W.spawn({ kind: 'star', x: S.x + (Math.random() - .5) * 520, y: 0, vy: -90 - Math.random() * 80, col: '#8CFFD9', size: 6, life: .8 });
    },
    // vòng xoáy trang sách + sét tím oải hương quanh mũ
    2: (W, g, t, S, b, front) => {
        const k = S.rage, page = pageSprite();
        for (let i = 0; i < 12; i++) {
            const a = t * 3 + i * 1.9, z = Math.sin(a);
            const up = frac(t * .34 + i / 12), x = S.x + Math.cos(a) * (150 + up * 80), y = S.y - 16 - up * S.h * .92 + z * 26;
            const nearFace = Math.abs(x - S.x) < 130 && y < S.y - S.h * .45;
            if ((z > 0 && !nearFace) !== front) continue;
            g.save(); g.globalAlpha = k * Math.sin(up * Math.PI); g.translate(x, y); g.rotate(a * .7); g.scale(1, .4 + .6 * Math.abs(Math.cos(a * 1.3))); put(g, page, 0, 0, 30, 37); g.restore();
        }
        if (front) return;
        const [hx, hy] = bossPt(b, 410, 130), seed = Math.floor(t * 11);
        g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
        for (let i = 0; i < 5; i++) {
            if (hash(seed * 3 + i) < .2) continue;
            const a = Math.PI + (i + .5) / 5 * Math.PI + (hash(seed + i) - .5) * .4;
            bolt(g, hx + Math.cos(a) * 80, hy + Math.sin(a) * 58, hx + Math.cos(a) * 215, hy + Math.sin(a) * 158, seed * 7 + i * 31, k);
        }
        g.restore();
        glow(g, hx, hy, 150, '#B98CFF', .35 * k * (.7 + .3 * Math.sin(t * 17)), true);
    },
    // gương tách rộng, phóng tia phản xạ đối xứng
    3: (W, g, t, S, b, front) => {
        if (front) return;
        const k = S.rage, spread = 1 + .24 * k;
        g.save(); g.lineCap = 'round';
        [-1, 1].forEach((side) => {
            const mx = S.x + (side < 0 ? -208 : 194) * spread, my = S.y - S.h * (side < 0 ? .6 : .33) - k * (side < 0 ? 34 : -18);
            for (let j = 0; j < 5; j++) {
                const ang = -1.15 + j * .52 + Math.sin(t * 2.2 + j) * .07, len = (200 + 80 * Math.abs(Math.sin(t * 4 + j * 1.7))) * k;
                const x1 = mx + side * Math.cos(ang) * len, y1 = my + Math.sin(ang) * len, col = side > 0 ? (j % 2 ? '#FF5E3A' : '#F0A000') : (j % 2 ? '#1673F0' : '#7C4DFF');
                const gr = g.createLinearGradient(mx, my, x1, y1); gr.addColorStop(0, col); gr.addColorStop(.7, rgba(col, .85)); gr.addColorStop(1, rgba(col, 0));
                g.globalAlpha = k; line(g, mx, my, x1, y1, 14, gr); line(g, mx, my, lerp(mx, x1, .7), lerp(my, y1, .7), 3.4, '#FFFFFF');
                star4(g, lerp(mx, x1, frac(t * 1.6 + j * .2)), lerp(my, y1, frac(t * 1.6 + j * .2)), 11, '#FFFFFF', k, t * 4);
            }
        });
        // tia nối hai gương vòng qua đỉnh đầu
        g.globalAlpha = k * (.65 + .35 * Math.sin(t * 8));
        g.beginPath(); g.moveTo(S.x - 208 * spread, S.y - S.h * .6 - k * 34); g.quadraticCurveTo(S.x, S.y - S.h * 1.28, S.x + 194 * spread, S.y - S.h * .33 + k * 18);
        g.lineWidth = 11; g.strokeStyle = 'rgba(30,130,240,.8)'; g.stroke(); g.lineWidth = 3.6; g.strokeStyle = '#FFFFFF'; g.stroke();
        g.restore();
    },
    // hơi nước trắng bùng lên + vòng tia lửa vàng xoáy quanh búa
    4: (W, g, t, S, b, front) => {
        const k = S.rage;
        if (!front) {
            if (Math.random() < .42 * k) { const side = Math.random() < .5 ? -1 : 1; W.spawn({ kind: 'steam', x: S.x + side * (130 + Math.random() * 110), y: -10, vx: side * (10 + Math.random() * 40), vy: -150 - Math.random() * 90, size: 15, grow: 2, life: 1.1 }); }
            glow(g, S.x, S.y - S.h * .5, 260, '#FFB040', .34 * k, true);
            return;
        }
        const [hx, hy] = bossPt(b, 135, 355);
        glow(g, hx, hy, 96, '#FFB020', .55 * k * (.8 + .2 * Math.sin(t * 12)));
        g.save(); g.lineCap = 'round';
        [[96, 34, -.5, 5.2], [78, 30, .75, -6.4]].forEach(([rx, ry, tilt, sp], ring) => {
            const ct = Math.cos(tilt), st = Math.sin(tilt);
            const at = (a) => [hx + rx * Math.cos(a) * ct - ry * Math.sin(a) * st, hy + rx * Math.cos(a) * st + ry * Math.sin(a) * ct];
            for (let i = 0; i < 9; i++) {
                const a = t * sp + i * TAU / 9, p = at(a), q = at(a - Math.sign(sp) * .36);
                g.globalAlpha = k; line(g, q[0], q[1], p[0], p[1], 4.5, '#F59410'); line(g, lerp(q[0], p[0], .5), lerp(q[1], p[1], .5), p[0], p[1], 2, '#FFF6B8');
                if ((i + ring) % 3 === 0) star4(g, p[0], p[1], 10, '#FFF1A0', k, a);
            }
        });
        g.restore();
    },
    // vầng nhật thực vàng–tím sau lưng
    5: (W, g, t, S, b, front) => {
        if (front) return;
        const k = S.rage, x = S.x, y = S.y - S.h * .66, r = 128 * outCubic(k);
        glow(g, x, y, r * 2.5, '#A855F7', .62 * k, true); glow(g, x, y, r * 1.85, '#FFC93C', .66 * k, true);
        g.save(); g.globalAlpha = k; g.lineCap = 'round';
        for (let i = 0; i < 28; i++) {
            const a = i * TAU / 28 + t * .35, len = r * (1.34 + (i % 2 ? .16 : .42) + .14 * Math.sin(t * 3.4 + i * 1.7));
            line(g, x + Math.cos(a) * r * 1.08, y + Math.sin(a) * r * 1.08, x + Math.cos(a) * len, y + Math.sin(a) * len, i % 2 ? 3 : 5.5, i % 2 ? '#C58BFF' : '#FFD65C');
        }
        const gr = g.createRadialGradient(x, y, r * .2, x, y, r); gr.addColorStop(0, 'rgba(36,18,78,.92)'); gr.addColorStop(.82, 'rgba(74,36,140,.88)'); gr.addColorStop(1, 'rgba(150,90,230,.8)');
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = gr; g.fill();
        g.lineWidth = 7; g.strokeStyle = '#FFD65C'; g.stroke(); g.beginPath(); g.arc(x, y, r * 1.07, 0, TAU); g.lineWidth = 2; g.strokeStyle = '#FFF6D0'; g.stroke();
        // quỹ đạo tăng tốc
        ORBS.forEach((col, i) => {
            const tilt = i * Math.PI / 4 + .2, a = t * (5.4 + i * .5) * (i % 2 ? -1 : 1);
            g.globalAlpha = k * .55; g.beginPath(); g.ellipse(x, y, r * 1.72, r * .52, tilt, 0, TAU); g.lineWidth = 1.8; g.strokeStyle = col; g.stroke();
            g.globalAlpha = k;
            const px = r * 1.72 * Math.cos(a), py = r * .52 * Math.sin(a);
            put(g, orbSprite(col), x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt), 38, 38);
        });
        g.restore();
    }
};
function rage(W, g, stage, layer, S, boss, t) { g.save(); (RAGE[stage] || RAGE[1])(W, g, t, S, boss, layer === 'front'); g.restore(); }

/* =====================================================================
   4. ĐƯỜNG ĐẠN PHÉP CỦA HỌC TRÒ
   ===================================================================== */
const RAINBOW = ['#FF6B8E', '#FF9F40', '#FFD93D', '#3FD9A4', '#58A6FF', '#A97BFF'];
const trailPath = (g, tr, from) => { g.beginPath(); for (let i = from; i < tr.length; i++) g[i > from ? 'lineTo' : 'moveTo'](tr[i][0], tr[i][1]); };
// đầu đạn của từng ải, hướng theo trục +x
const HEAD = {
    1: (g, s) => {                                                  // mũi tên pha lê
        poly(g, [[s * 2.3, 0], [s * .2, -s * .62], [-s * .5, -s * .28], [-s * 2, -s * .2], [-s * 2, s * .2], [-s * .5, s * .28], [s * .2, s * .62]]);
        const gr = g.createLinearGradient(0, -s * .6, 0, s * .6); gr.addColorStop(0, '#F2FEFF'); gr.addColorStop(.5, '#5CEBFF'); gr.addColorStop(1, '#0FA9CC');
        g.fillStyle = gr; g.fill(); g.lineWidth = 2; g.strokeStyle = '#086A86'; g.stroke(); line(g, -s * 1.6, 0, s * 2, 0, 1.4, '#FFFFFF');
        [-1, 1].forEach(d => { poly(g, [[-s * 1.3, d * s * .2], [-s * 2.4, d * s * .75], [-s * 1.9, d * s * .15]]); g.fillStyle = '#A5F3FF'; g.fill(); g.stroke(); });
    },
    2: (g, s, col) => { glow(g, 0, 0, s * 2.6, col, 1); star4(g, 0, 0, s * 1.7, '#FFFFFF', 1, 0); g.beginPath(); g.arc(0, 0, s * .62, 0, TAU); g.fillStyle = col; g.fill(); g.lineWidth = 2; g.strokeStyle = '#FFFFFF'; g.stroke(); },
    3: (g, s) => {                                                  // lăng kính tam giác
        glow(g, 0, 0, s * 2.6, '#CFEFFF', 1);
        poly(g, [[s * 1.7, 0], [-s * .8, -s], [-s * .8, s]]); g.fillStyle = 'rgba(244,252,255,.95)'; g.fill(); g.lineWidth = 2.2; g.strokeStyle = '#3D8FE0'; g.stroke();
        line(g, -s * .8, -s * .4, s * 1.2, 0, 2.4, '#FF8A9E'); line(g, -s * .8, s * .4, s * 1.2, 0, 2.4, '#63D9A8');
    },
    4: (g, s) => {                                                  // cầu lửa giả kim
        const f = radial('fireball', 64, [[0, '#FFFBE0'], [.24, '#FFE066'], [.46, '#FF9F1C'], [.66, 'rgba(232,93,4,.82)'], [1, 'rgba(232,93,4,0)']]);
        put(g, f, 0, 0, s * 4, s * 4);
        g.beginPath(); g.arc(0, 0, s * .8, 0, TAU); g.lineWidth = 2.2; g.strokeStyle = '#FFF1B0'; g.stroke();
    },
    5: (g, s, col) => { glow(g, 0, 0, s * 2.5, col, 1); star4(g, 0, 0, s * 1.8, col, 1, 0); star4(g, 0, 0, s * 1.05, '#FFFFFF', 1, 0); }
};
function drawShot(g, s, t) {
    const tr = s.trail, n = tr.length;
    if (!n) return;
    const h = tr[n - 1], p = tr[Math.max(0, n - 3)], ang = n > 1 ? Math.atan2(h[1] - p[1], h[0] - p[0]) : 0;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    if (s.fx === 1) {                                               // vệt mảnh sắc nét
        for (let i = 1; i < n; i++) { const k = i / n; line(g, tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1], 1 + 6 * k, rgba('#12C4EA', k * .9)); line(g, tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1], .5 + 1.8 * k, rgba('#FFFFFF', k)); }
    } else if (s.fx === 2 || s.fx === 5) {                          // đuôi sao chổi thuôn dần
        if (s.fx === 2) for (let i = 1; i < n; i++) { const k = i / n; line(g, tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1], s.size * 1.5 * k + 4, rgba('#4C1D95', k * .55)); }
        for (let i = 1; i < n; i++) { const k = i / n; line(g, tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1], s.size * 1.5 * k, rgba(s.col, .15 + k * .7)); }
        trailPath(g, tr, Math.floor(n / 2)); g.lineWidth = s.size * .3; g.strokeStyle = s.fx === 2 ? '#FFE9A0' : '#FFFFFF'; g.stroke();
    } else if (s.fx === 3) {                                        // tia sáng thẳng từ đầu trượng, viền cầu vồng
        const dx = h[0] - s.x0, dy = h[1] - s.y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
        RAINBOW.forEach((col, i) => { const off = (i - 2.5) * s.size * .24; line(g, s.x0 + nx * off * .35, s.y0 + ny * off * .35, h[0] + nx * off, h[1] + ny * off, s.size * .26, rgba(col, .88)); });
        line(g, s.x0, s.y0, h[0], h[1], s.size * .3, '#FFFFFF');
    } else {                                                        // đuôi lửa bập bùng
        const f = radial('flame', 64, [[0, 'rgba(255,238,150,.95)'], [.4, 'rgba(255,150,30,.8)'], [1, 'rgba(220,80,10,0)']]);
        for (let i = 0; i < n; i += 1) { const k = i / n, d = s.size * (.7 + k * 2.1) * (.85 + .3 * hash(i + Math.floor(t * 30))); g.globalAlpha = k; put(g, f, tr[i][0] + (hash(i * 3 + Math.floor(t * 24)) - .5) * 10, tr[i][1] + (hash(i * 5 + Math.floor(t * 24)) - .5) * 10, d, d); }
        g.globalAlpha = 1;
    }
    g.translate(h[0], h[1]); g.rotate(ang);
    HEAD[s.fx](g, s.size, s.col);
    g.restore();
}
// hạt rơi dọc đường bay
function trail(W, s, x, y) {
    if (Math.random() > (W.low ? .25 : .6)) return;
    const j = () => (Math.random() - .5) * 70;
    if (s.fx === 1) W.spawn({ kind: 'shard', x, y, vx: j(), vy: j(), col: '#9BF3FF', size: 3 + Math.random() * 3, life: .35, vr: 8 });
    else if (s.fx === 2) W.spawn({ kind: 'star', x, y, vx: j(), vy: j(), col: Math.random() < .5 ? '#C98CFF' : '#FFD86B', size: 5 + Math.random() * 4, life: .45 });
    else if (s.fx === 3) W.spawn({ kind: 'glow', x, y, vx: j(), vy: j(), col: RAINBOW[(Math.random() * 6) | 0], size: 5, life: .35 });
    else if (s.fx === 4) W.spawn({ kind: 'spark', x, y, vx: j() * 2.4, vy: j() * 2 - 30, ay: 420, col: Math.random() < .5 ? '#FFB020' : '#E8731A', size: 6, life: .5 });
    else W.spawn({ kind: 'star', x, y, vx: j(), vy: j(), col: s.col, size: 4 + Math.random() * 4, life: .45 });
}
// phóng một đòn đánh thường theo phong cách của ải; onHit được gọi đúng 1 lần
const AIM = { 1: 0, 2: 62, 3: 38, 4: 12, 5: 48 };      // hạ điểm trúng xuống thân, không che mặt Boss
function cast(W, stage, from, aim, onHit) {
    const to = [aim[0], aim[1] + AIM[stage]];
    const base = { x0: from.x, y0: from.y, x1: to[0], y1: to[1] };
    const shoot = (o, delay) => { const fire = () => W.shoot(Object.assign({ fx: stage }, base, o)); if (delay) W.later(delay, fire); else fire(); };
    if (stage === 1) {
        shoot({ arc: 46, dur: .36, size: 17, col: '#5CEBFF', col2: '#FFFFFF', onHit });
        [-1, 1].forEach((d, i) => shoot({ y1: to[1] + d * 46, arc: 46 + d * 55, dur: .34, size: 10, col: '#5CEBFF', col2: '#FFFFFF' }, .03 + i * .03));
    } else if (stage === 2) {
        shoot({ arc: 190, dur: .48, size: 22, col: '#A855F7', col2: '#FFD86B', onHit });
        shoot({ y1: to[1] - 40, arc: 300, dur: .46, size: 15, col: '#F5A623', col2: '#FFE9A0' });
        shoot({ y1: to[1] + 46, arc: -70, dur: .46, size: 15, col: '#C77DFF', col2: '#FFE9A0' }, .02);
    } else if (stage === 3) {
        shoot({ arc: -Math.abs(from.y - to[1]) / 2, dur: .34, size: 17, col: '#CFEFFF', col2: '#FFFFFF', onHit });
    } else if (stage === 4) {
        shoot({ arc: 165, dur: .5, size: 23, col: '#FFA726', col2: '#FFE58A', onHit });
    } else {
        [-60, 55, 150, 245, 335].forEach((arc, i) => shoot({ y1: to[1] + (i - 2) * 9, arc, dur: .48 + (i === 2 ? .02 : 0), size: i === 2 ? 17 : 11, col: RAINBOW[[0, 1, 2, 4, 5][i]], col2: '#FFFFFF', onHit: i === 2 ? onHit : null }));
    }
}
// một phát trong Chiến kỹ (3 phát liên tiếp)
function volley(W, stage, from, to, i, onHit) {
    const col = [null, '#5CEBFF', i % 2 ? '#F5A623' : '#A855F7', '#CFEFFF', '#FFA726', RAINBOW[[0, 2, 4][i]]][stage];
    W.shoot({ fx: stage, x0: from.x, y0: from.y, x1: to[0], y1: to[1] + AIM[stage], arc: stage === 3 ? -Math.abs(from.y - to[1]) / 2 : 60 + (stage === 2 ? i * 70 : 0), dur: .3, size: stage === 4 ? 19 : 15, col, col2: '#FFFFFF', ease: (k) => k * k * k, onHit });
}
// "bùa" chờ sẵn sau lưng Học Trò trước khi phóng Chiến kỹ
function charm(g, stage, x, y, ang, a) {
    g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(ang);
    glow(g, 0, 0, 38, ['', '#5CEBFF', '#B26BFF', '#BFE6FF', '#FFB020', '#FFD93D'][stage], .75);
    HEAD[stage](g, stage === 1 ? 15 : 13, ['', '#5CEBFF', '#A855F7', '#CFEFFF', '#FFA726', '#FFC531'][stage]);
    g.restore();
}

// va chạm
const effect = (W, dur, draw) => W.effects.push({ t: 0, dur, draw });
const IMPACT = {
    1: (W, x, y, s) => {                                           // vỡ thành mảnh pha lê
        W.burst(x, y, Math.round(20 * s), { kind: 'shard', cols: ['#5CEBFF', '#B8F7FF', '#7CF5D2'], speed: 430 * s, size: 11, life: .9, ay: 520 });
        W.burst(x, y, 6, { kind: 'crystal', cols: ['#7CF0FF', '#6FF5DE'], speed: 300 * s, size: 9, life: .8, ay: 600, up: 130 });
        effect(W, .3, (g, k) => { g.lineCap = 'round'; for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + .25, r0 = 20 + k * 80 * s, r1 = r0 + (1 - k) * (i % 2 ? 46 : 78) * s; line(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1, 6 * (1 - k), '#12C4EA'); line(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1, 2 * (1 - k), '#FFFFFF'); } });
    },
    2: (W, x, y, s) => {                                           // nổ thành vòng hoa văn phép thuật
        W.burst(x, y, Math.round(16 * s), { kind: 'star', cols: ['#C98CFF', '#FFD86B', '#FFFFFF'], speed: 340 * s, size: 9, life: .7 });
        effect(W, .75, (g, k) => {
            const r = (28 + outCubic(k) * 66) * s;
            g.globalAlpha = Math.min(1, (1 - k) * 1.7); g.translate(x, y); g.rotate(k * 1.8);
            const ring = (rr, w, col) => { g.beginPath(); g.arc(0, 0, rr, 0, TAU); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
            ring(r, 6, '#9B5CF6'); ring(r * .86, 2.4, '#FFD65C'); ring(r * .42, 3, '#FFD65C');
            for (let j = 0; j < 2; j++) { poly(g, [0, 1, 2].map(i => { const a = i * TAU / 3 + j * Math.PI; return [Math.cos(a) * r * .84, Math.sin(a) * r * .84]; })); g.lineWidth = 3; g.strokeStyle = '#C98CFF'; g.stroke(); }
            for (let i = 0; i < 6; i++) { const a = i * TAU / 6; star4(g, Math.cos(a) * r * 1.16, Math.sin(a) * r * 1.16, 13 * s, '#FFD65C', 1, 0); }
        });
    },
    3: (W, x, y, s) => {                                           // tách dải cầu vồng khi chạm khiên
        W.burst(x, y, Math.round(14 * s), { kind: 'shard', cols: ['#FFFFFF', '#BFE6FF'], speed: 330 * s, size: 8, life: .7, ay: 300 });
        effect(W, .6, (g, k) => {
            g.lineCap = 'round'; g.globalAlpha = Math.min(1, (1 - k) * 1.8);
            [-1, 1].forEach(side => RAINBOW.forEach((col, i) => {
                const a = side < 0 ? Math.PI - 1.05 + i * .42 : -1.05 + i * .42, r0 = 16 + k * 60, len = (90 + outCubic(k) * (side < 0 ? 110 : 170)) * s;
                line(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * len, y + Math.sin(a) * len, 11 * (1 - k * .7), col);
            }));
            glow(g, x, y, 70 * s * (1 - k), '#FFFFFF', 1);
        });
    },
    4: (W, x, y, s) => {                                           // nổ tung thành chùm tia lửa đồng
        W.burst(x, y, Math.round(34 * s), { kind: 'spark', cols: ['#FFB020', '#E8731A', '#FFD86B', '#B8651C'], speed: 620 * s, size: 9, life: .95, ay: 760, up: 130 });
        W.burst(x, y, 6, { kind: 'steam', cols: ['#FFFFFF'], speed: 150, size: 16, grow: 1.6, life: .7 });
        effect(W, .42, (g, k) => { const f = radial('blast', 64, [[0, '#FFF8D0'], [.32, '#FFC43D'], [.6, 'rgba(240,110,10,.75)'], [1, 'rgba(240,110,10,0)']]); const d = (110 + outCubic(k) * 190) * s; g.globalAlpha = 1 - k; put(g, f, x, y, d, d); });
    },
    5: (W, x, y, s) => {                                           // hội tụ rồi bung cầu vồng
        W.burst(x, y, Math.round(30 * s), { kind: 'star', cols: RAINBOW, speed: 430 * s, size: 10, life: .85 });
        effect(W, .65, (g, k) => {
            g.globalAlpha = Math.min(1, (1 - k) * 1.7);
            RAINBOW.forEach((col, i) => { const rr = (18 + outCubic(k) * 92 + i * 7) * s; g.beginPath(); g.ellipse(x, y, rr, rr * .55, -.35, 0, TAU); g.lineWidth = 4.4 * (1 - k * .6); g.strokeStyle = col; g.stroke(); });
            star4(g, x, y, 92 * s * (1 - k), '#FFFFFF', 1, k * 2);
        });
    }
};
function impact(W, stage, x, y, big) { (IMPACT[stage] || IMPACT[1])(W, x, y, big ? 1.4 : 1); }

window.StageFX = { env, envWorld, shield, shatter, rage, drawShot, trail, cast, volley, charm, impact, SHARDS };
})();
