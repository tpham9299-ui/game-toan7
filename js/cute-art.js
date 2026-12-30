/* =====================================================================
   cute-art.js — Bộ ảnh minh hoạ Chibi (window.CuteArt)
   Thay hình vẽ Canvas/SVG của Học Trò, Lumi, 5 Boss, chân dung và 5 bối cảnh bằng ảnh trong
   assets/cute/clean/ (tạo bởi tools/prepare_cute_assets.py). Giữ NGUYÊN chữ ký hàm của Art25 nên
   battle-25d.js, Tủ Đồ, Đấu Trường, Đột Kích gọi như cũ.
   - Ảnh chưa tải xong: vẽ hình Canvas nhẹ cũ. Ảnh hỏng/thiếu: engine tự quay về cảnh SVG cũ.
   - TUYỆT ĐỐI không getImageData/toDataURL (mở bằng file:// canvas bị "nhiễm bẩn"): đổi màu trang phục
     bằng mặt nạ PNG + globalCompositeOperation.
   Nạp sau svg-scenes.js, TRƯỚC battle-25d.js.
   ===================================================================== */
(function () {
'use strict';
const AR = window.Art25, META = window.CUTE_META;
if (!AR || !META) return;
const { glow, star4, wind, clamp, TAU } = AR;
const DIR = 'assets/cute/clean/';
const PREV = { drawHero: AR.drawHero, drawLumi: AR.drawLumi, BOSS: Object.assign({}, AR.BOSS), portrait: AR.portrait };
const LIGHT = (window.SvgArt && window.SvgArt.OLD) || PREV;       // dự phòng nhẹ khi ảnh chưa giải mã

const HERO_H = 272, LUMI_H = 108;
const BOSS_H = { 1: 368, 2: 372, 3: 376, 4: 362, 5: 398 };        // ≈ 1,35 × Học Trò (Boss 5 tính cả vương miện nổi)
const errors = [];

/* ---------- nạp ảnh ---------- */
const store = new Map();
const entry = (name) => {
    let e = store.get(name);
    if (e) return e;
    e = { img: new Image(), ok: false, bad: false, waiters: [] };
    store.set(name, e);
    const done = () => { const w = e.waiters.splice(0); w.forEach(f => { try { f(); } catch (err) { console.error('[CuteArt]', err); } }); };
    e.img.decoding = 'async';
    e.img.onload = () => { e.ok = true; done(); };
    e.img.onerror = () => { e.bad = true; errors.push('thiếu ảnh ' + name); done(); };
    e.img.src = DIR + name + (/^bg-/.test(name) ? '.jpg' : '.png');
    return e;
};
const when = (names, fn) => {
    let left = 1;
    const one = () => { if (--left === 0) fn(); };
    names.forEach(n => { const e = entry(n); if (!e.ok && !e.bad) { left++; e.waiters.push(one); } });
    one();
};
const heroName = (pose, gender) => 'hero-' + (gender === 'male' ? 'boy-' : '') + pose;
const poses = ['idle', 'cast', 'hit'];
const stageNames = (id) => [...poses.flatMap(p => [heroName(p), heroName(p, 'male')]), 'pet-lumi', 'pet-lumi-down', 'boss-' + id, 'bg-' + id];
const prepare = (id) => { stageNames(id || 1).forEach(entry); };
const stageReady = (id) => stageNames(id || 1).every(n => { const e = entry(n); return e.ok || e.bad; });
// 'ok' | 'loading' | 'bad' của ảnh nền ải
const bgState = (id) => { const e = entry('bg-' + (id || 1)); return e.ok ? 'ok' : e.bad ? 'bad' : 'loading'; };

/* ---------- đổi màu trang phục (Tủ Đồ / Đấu Trường) ---------- */
const PARTS = ['hat', 'scarf', 'robe'];
const customParts = (O) => PARTS.filter(p => O && O[p] && String(O[p]).toLowerCase() !== String(AR.DEFAULT_OUTFIT[p]).toLowerCase());
const lum = (hex) => { const n = parseInt(String(hex).replace('#', ''), 16); return (.299 * (n >> 16 & 255) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };
const layer = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tinted = new Map();
function heroSource(pose, O, gender) {
    const name = heroName(pose, gender), base = entry(name);
    if (!base.ok) return null;
    const parts = customParts(O);
    if (!parts.length) return base.img;
    const masks = parts.map(p => entry('masks/' + name + '-' + p));
    if (masks.some(m => !m.ok)) return base.img;
    const key = name + '|' + parts.map(p => p + O[p]).join('|');
    let cv = tinted.get(key);
    if (cv) return cv;
    const w = base.img.naturalWidth, h = base.img.naturalHeight;
    cv = layer(w, h);
    const g = cv.getContext('2d');
    g.drawImage(base.img, 0, 0);
    const tmp = layer(w, h), t = tmp.getContext('2d');
    const paint = (mask, col, mode, alpha) => {
        t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, h); t.drawImage(mask, 0, 0);
        t.globalCompositeOperation = 'source-in'; t.fillStyle = col; t.fillRect(0, 0, w, h);
        g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.drawImage(tmp, 0, 0);
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    };
    parts.forEach((p, i) => {
        const m = masks[i].img, col = O[p];
        if (p === 'scarf') { paint(m, col, 'multiply', 1); paint(m, col, 'color', .45); }
        else { paint(m, col, 'color', 1); paint(m, col, 'screen', .08 + .34 * lum(col)); paint(m, col, 'soft-light', .45); }
    });
    if (tinted.size > 14) tinted.delete(tinted.keys().next().value);
    tinted.set(key, cv);
    return cv;
}
const wantMasks = (O, gender) => customParts(O).flatMap(p => poses.map(q => 'masks/' + heroName(q, gender) + '-' + p));
const whenHero = (pose, outfit, gender, paint) => {
    const name = heroName(pose, gender);
    when([name, ...customParts(outfit).map(p => 'masks/' + name + '-' + p)], () => paint(heroSource(pose, outfit, gender)));
};

/* ---------- Học Trò: đứng · tung phép · trúng đòn (gốc toạ độ = giữa hai chân) ---------- */
function drawHero(g, P, O, gender) {
    const pose = P.pose || (P.exp === 'surprised' ? 'hit' : P.exp === 'casting' ? 'cast' : 'idle');
    wantMasks(O, gender).forEach(entry);
    const src = heroSource(pose, O, gender);
    if (!src) { LIGHT.drawHero(g, P, O); return; }
    const m = META[heroName(pose, gender)], k = HERO_H / META[heroName('idle', gender)].h, t = P.t || 0, walk = P.walk || 0;
    g.save();
    if (walk) g.translate(0, -Math.abs(Math.sin(t * 13)) * 8 * walk);
    g.rotate((P.lean || 0) * .8 + (walk ? Math.sin(t * 13) * .035 * walk : 0));
    g.scale(P.sx || 1, P.sy || 1);                       // thở: co giãn quanh bàn chân nên chân không trượt
    g.drawImage(src, -m.ax * k, -m.h * k, m.w * k, m.h * k);
    const tx = (m.tip[0] - m.ax) * k, ty = (m.tip[1] - m.h) * k, pulse = .5 + .5 * Math.sin(t * 3.2), cast = pose === 'cast';
    glow(g, tx, ty, cast ? 48 + pulse * 10 : 26 + pulse * 7, '#8BF5FF', cast ? .45 : .3);
    if (cast) for (let i = 0; i < 6; i++) { const a = t * 5.5 + i * TAU / 6, r = 40 + Math.sin(t * 7 + i) * 9; star4(g, tx + Math.cos(a) * r, ty + Math.sin(a) * r * .7, 7, i % 2 ? '#FFE58A' : '#FFFFFF', .95, t * 4 + i); }
    P._tip = g.getTransform().transformPoint(new DOMPoint(tx, ty));
    g.restore();
}

/* ---------- Lumi (gốc toạ độ = tâm thân), 3 cấp tiến hoá ---------- */
const LUMI_SIGNS = ['x', '+', 'x²', '=', '−', '3'];
function lumiOrbit(g, t, front, level) {
    const n = level >= 3 ? 6 : 4;
    for (let i = 0; i < n; i++) {
        const a = t * 1.5 + i * TAU / n, z = Math.sin(a);
        if ((z > 0) !== front) continue;
        const x = Math.cos(a) * 78, y = 6 + z * 20;
        if (level >= 3) { g.save(); g.translate(x, y); g.beginPath(); g.moveTo(0, -9); g.lineTo(5, 0); g.lineTo(0, 9); g.lineTo(-5, 0); g.closePath(); g.fillStyle = i % 2 ? '#BFF3FF' : '#FFE9A8'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#ffffff'; g.stroke(); g.restore(); glow(g, x, y, 17, i % 2 ? '#8BE9FF' : '#FFD86B', .55); }
        else { g.save(); g.font = '700 17px "Playfair Display",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = '#1f6f8b'; g.strokeText(LUMI_SIGNS[i], x, y); g.fillStyle = '#FFF6CC'; g.fillText(LUMI_SIGNS[i], x, y); g.restore(); }
    }
}
function drawLumi(g, P, level) {
    const t = P.t || 0;
    const wingsDown = P.wingsDown ?? (Math.sin(t * 8.5) < 0);
    const e = entry('pet-lumi');
    const down = entry('pet-lumi-down');
    const frame = down.ok && (wingsDown || !e.ok) ? down : e;
    if (!frame.ok) { LIGHT.drawLumi(g, P, level); return; }
    level = level || 1;
    const m = META['pet-lumi'], k = LUMI_H / m.h * (level >= 3 ? 1.12 : level === 2 ? 1.05 : 1);
    const X = (x) => (x - m.center[0]) * k, Y = (y) => (y - m.center[1]) * k;
    g.save();
    g.rotate(P.tilt ?? (P.tail || 0) * .12);
    glow(g, 0, 0, level >= 3 ? 104 : 70, level >= 3 ? '#BFF3FF' : '#E6FFF6', level >= 3 ? .55 + .12 * Math.sin(t * 3) : .3, true);
    if (level >= 2) lumiOrbit(g, t, false, level);
    g.drawImage(frame.img, X(0), Y(0), m.w * k, m.h * k);
    if (level === 2) {                                                   // kính tròn học giả bằng đồng
        const r = 66 * k;
        g.lineWidth = 2.2; g.strokeStyle = '#B7791F'; g.fillStyle = 'rgba(200,240,255,.16)';
        [m.eyeL, m.eyeR].forEach((p, i) => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), r * (i ? .88 : 1), 0, TAU); g.fill(); g.stroke(); });
        g.beginPath(); g.moveTo(X(m.eyeL[0]) + r, Y(m.eyeL[1])); g.lineTo(X(m.eyeR[0]) - r * .88, Y(m.eyeR[1])); g.stroke();
    }
    if (level >= 3) {                                                    // vương miện pha lê
        const hx = X(m.head[0]), hy = Y(m.head[1]) - 9;
        [[-14, 3, .75], [0, -4, 1.1], [14, 3, .75]].forEach(([dx, dy, s]) => { g.save(); g.translate(hx + dx, hy + dy); g.scale(s, s); g.beginPath(); g.moveTo(0, -12); g.lineTo(6, -1); g.lineTo(0, 8); g.lineTo(-6, -1); g.closePath(); g.fillStyle = '#CFF6FF'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#3AA6D8'; g.stroke(); g.restore(); });
        glow(g, hx, hy - 6, 24, '#BFF3FF', .6);
    }
    if (level >= 2) lumiOrbit(g, t, true, level);
    for (let i = 0; i < 3; i++) { const ph = (t * .6 + i / 3) % 1; star4(g, -48 - ph * 34, 22 + Math.sin(t * 3 + i * 2) * 14, 5 * (1 - ph), '#FFF6CC', 1 - ph, t * 3); }
    g.restore();
}

/* ---------- 5 Boss (ảnh vốn quay mặt sang TRÁI, về phía Học Trò) ---------- */
const RAGE_COL = { 1: '#4FF0D0', 2: '#C084FC', 3: '#8BD8FF', 4: '#FF9A3C', 5: '#E879F9' };
const CORE_COL = { 1: '#7FF5E8', 2: '#FFD86B', 3: '#BFF3FF', 4: '#FFB84A', 5: '#D8B4FE' };
const silCache = new Map();
const silhouette = (name, col) => {
    const key = name + col;
    let c = silCache.get(key);
    if (c) return c;
    const im = entry(name).img, w = Math.round(im.naturalWidth / 2), h = Math.round(im.naturalHeight / 2);
    c = layer(w, h);
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, w, h);
    silCache.set(key, c);
    return c;
};
const bossDraw = (id) => function (g, P) {
    const name = 'boss-' + id, e = entry(name);
    if (!e.ok) { LIGHT.BOSS[id](g, P); return; }
    const m = META[name], k = BOSS_H[id] / m.h, t = P.t || 0, w = m.w * k, h = m.h * k, x = -m.ax * k, y = -h;
    const atk = P.atk || 0, hit = clamp(P.hit || 0, 0, 1), rage = P.rage || 0, freed = P.freed || 0;
    const cx = (m.core[0] - m.ax) * k, cy = (m.core[1] - m.h) * k;
    g.save();
    g.scale(-1, 1);                    // engine lật ngang Boss; lật lại để giữ đúng hướng ảnh
    g.translate(-atk * 20 + Math.sin(t * 58) * 11 * hit + hit * 8 + (rage > .02 ? Math.sin(t * 31) * 2.4 * rage : 0), 0);
    g.rotate(-atk * .07 + hit * .05);
    if (freed > .02) g.scale(1 - .07 * freed, 1 - .07 * freed);
    if (rage > .02) glow(g, cx, cy, h * .74, RAGE_COL[id], .5 * rage * (.75 + .25 * Math.sin(t * 9)), true);
    if (freed > .02) glow(g, cx, cy, h * .7, '#FFE58A', .55 * freed, true);
    g.drawImage(e.img, x, y, w, h);
    const veil = (col, a) => { g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= a; g.drawImage(silhouette(name, col), x, y, w, h); g.restore(); };
    if (rage > .02) veil(RAGE_COL[id], .2 * rage * (.6 + .4 * Math.sin(t * 9)));
    if (freed > .02) veil('#FFF1B8', .18 * freed);
    if (hit > .02) veil('#FFFFFF', .5 * hit * hit);
    if (freed > .02) {                 // được giải thoát: vầng hào quang trên đầu + sao lấp lánh quanh người
        g.save(); g.globalAlpha *= freed;
        const hy = -h * 1.02 + Math.sin(t * 2.2) * 5;
        g.beginPath(); g.ellipse(0, hy, 66, 15, 0, 0, TAU);
        g.lineWidth = 11; g.strokeStyle = '#E8A317'; g.stroke(); g.lineWidth = 5; g.strokeStyle = '#FFF3B0'; g.stroke();
        for (let i = 0; i < 6; i++) { const a = t * 1.1 + i * TAU / 6; star4(g, Math.cos(a) * w * .52, -h * .5 + Math.sin(a * 1.7) * h * .34, 13 + 4 * Math.sin(t * 5 + i), i % 2 ? '#FFD54A' : '#FFFFFF', .95, t * 2 + i); }
        g.restore();
    }
    const beat = P.beat || 0;
    glow(g, cx, cy, 24 + beat * 22, CORE_COL[id], .14 + beat * .2);
    if (P.coreText) {                  // "Gương Thử Số": phía trên bên phải vai Golem, chừa trọn viên pha lê chữ x trước ngực
        g.font = '700 31px "Be Vietnam Pro",sans-serif';
        const tw = Math.max(g.measureText(P.coreText).width + 36, 128), ph = 72;
        let tx = (668 - m.ax) * k + tw / 2;                  // (668, 96): điểm trên ảnh boss-1, phía trên vai phải
        const ty = (96 - m.h) * k;
        const M = g.getTransform(), over = M.a * (tx + tw / 2 + 4) + M.c * ty + M.e - (g.canvas.width - 8);
        if (over > 0 && M.a > 0) tx -= over / M.a;           // màn hẹp: giữ gương trọn trong khung
        const x0 = tx - tw / 2, y0 = ty - ph / 2;
        glow(g, tx, ty, tw * .8, '#7FF5E8', .5);
        g.beginPath(); AR.RR(g, x0, y0, tw, ph, 16);
        g.fillStyle = 'rgba(18,25,43,.86)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#FBBF24'; g.stroke();
        g.beginPath(); AR.RR(g, x0 + 4, y0 + 4, tw - 8, ph - 8, 12); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.18)'; g.stroke();
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '700 13px "Be Vietnam Pro",sans-serif'; g.fillStyle = '#7DD3FC'; g.fillText('GƯƠNG THỬ SỐ', tx, y0 + 18);
        g.font = '700 31px "Be Vietnam Pro",sans-serif'; g.fillStyle = '#FDE68A'; g.fillText(P.coreText, tx, y0 + 47);
        star4(g, x0 + tw - 6, y0 + 4, 9 + 3 * Math.sin(t * 3), '#FDE68A', 1, 0);
    }
    if (P.dizzy) for (let i = 0; i < 4; i++) { const a = t * 5 + i * TAU / 4; star4(g, Math.cos(a) * 62, -h * .96 + Math.sin(a) * 16, 12, i % 2 ? '#FFE58A' : '#FFFFFF', .95, t * 4); }
    g.restore();
};

/* ---------- chân dung tròn (HUD) ---------- */
const portraitRequests = new WeakMap();
function portrait(cv, outfit, gender) {
    const name = heroName('idle', gender), request = {};
    portraitRequests.set(cv, request);
    const O = Object.assign({}, AR.DEFAULT_OUTFIT, outfit || {});
    const paint = () => {
        const src = heroSource('idle', O, gender);
        const dpr = Math.min(2, window.devicePixelRatio || 1), s = cv.clientWidth || 56;
        cv.width = cv.height = Math.round(s * dpr);
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bg = g.createLinearGradient(0, 0, 0, s); bg.addColorStop(0, '#CFF3FF'); bg.addColorStop(1, '#FFF4D6'); g.fillStyle = bg; g.fillRect(0, 0, s, s);
        if (!src) return;
        const [fx, fy, fs] = META[name].face;
        g.imageSmoothingQuality = 'high';
        g.drawImage(src, fx - fs / 2, fy - fs / 2, fs, fs, 0, 0, s, s);
    };
    paint();
    when([name, ...wantMasks(O, gender).filter(n => /idle/.test(n))], () => {
        if (!cv.isConnected || portraitRequests.get(cv) !== request) return;
        if (entry(name).bad) PREV.portrait(cv, outfit);
        else paint();
    });
}

/* =====================================================================
   BỐI CẢNH: ảnh phủ kín (cover) neo đáy-giữa, mặt sàn đá đặt đúng dưới chân nhân vật
   ===================================================================== */
const IW = 1600, IH = 900;
const STAND = .785;                    // tỉ lệ chiều cao ảnh nơi nhân vật đặt chân
const RUNE = { y: .797, rx: .236, ry: .099 };
const LOAD_SKY = { 1: ['#9FD8FF', '#D8F5E8'], 2: ['#C9B8F0', '#FFE4CF'], 3: ['#9FD8FF', '#E6F8FF'], 4: ['#BFD8F0', '#FFE9C2'], 5: ['#3B3A7A', '#C9A6E0'] };
function drawBackdrop(g, W) {
    const im = entry('bg-' + W.stage).img, Wd = W.W, Hd = W.H, ground = W.L.ground;
    const cover = Math.max(Wd / IW, Hd / IH);
    const s = Math.max(cover, Math.min((Hd - ground) / ((1 - STAND) * IH), cover * 1.16), ground / (STAND * IH)) * 1.014;
    const bx = (Wd - IW * s) / 2, by = ground - STAND * IH * s;
    // đi theo máy quay (cùng phép biến đổi với lớp nhân vật) để chân luôn dính trên sàn
    const lt = W.layerT(1), z = lt.k / W.L.s;
    let X = lt.ex + (bx - Wd / 2) * z, Y = lt.ey + (by - ground) * z, w = IW * s * z, h = IH * s * z;
    if (w < Wd + 10) { const f = (Wd + 10) / w; X -= w * (f - 1) / 2; Y -= h * (f - 1); w *= f; h *= f; }
    X = clamp(X, Wd - w, 0); Y = clamp(Y, Math.min(0, Hd * .94 - h), 0);      // đáy hở tối đa 6% (nằm sau khay thẻ)
    g.imageSmoothingEnabled = true;
    g.drawImage(im, X, Y, w, h);
    if (Y + h < Hd) {                                    // phần hụt ở đáy: phản chiếu dải cuối của ảnh cho liền mạch
        const gap = Hd - Y - h + 2, src = Math.min(IH, gap * IH / h);
        g.save(); g.translate(0, 2 * (Y + h) - 1); g.scale(1, -1);
        g.drawImage(im, 0, IH - src, IW, src, X, Y + h - gap, w, gap);
        g.restore();
    }
    W.bgR = { x: X, y: Y, w, h };
}
function drawLoading(g, W) {
    const c = LOAD_SKY[W.stage] || LOAD_SKY[1], gr = g.createLinearGradient(0, 0, 0, W.H);
    gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; g.fillRect(0, 0, W.W, W.H);
    g.beginPath(); g.ellipse(W.W / 2, W.L.ground + 20, W.W * .42, W.H * .1, 0, 0, TAU); g.fillStyle = '#D9D3C4'; g.fill();
}

/* ---------- vòng rune trên sàn đá thở sáng (môi trường riêng từng ải: js/stage-fx.js) ---------- */
const RUNE_COL = { 1: '#7FF5E8', 2: '#D8B4FE', 3: '#9BE8FF', 4: '#FFD27A', 5: '#FFE08A' };
function drawAir(g, W, t) {
    const r = W.bgR, col = RUNE_COL[W.stage] || RUNE_COL[1];
    if (!r) return;
    const cx = r.x + r.w * .5, cy = r.y + r.h * RUNE.y, rx = r.w * RUNE.rx, ry = r.h * RUNE.ry, beat = .5 + .5 * Math.sin(t * 1.5);
    g.save(); g.globalCompositeOperation = 'lighter';
    glow(g, cx, cy, rx * .5, col, .08 + .1 * beat, true);
    g.strokeStyle = col;
    [[1, 7, .1 + .14 * beat], [.985, 2.5, .22 + .24 * beat], [.64, 2, .12 + .2 * (1 - beat)]].forEach(([s, lw, a]) => { g.globalAlpha = a; g.lineWidth = lw; g.beginPath(); g.ellipse(cx, cy, rx * s, ry * s, 0, 0, TAU); g.stroke(); });
    g.restore();
}

AR.drawHero = drawHero; AR.drawLumi = drawLumi; AR.portrait = portrait;
for (let id = 1; id <= 5; id++) AR.BOSS[id] = bossDraw(id);
Object.assign(AR.BOSS_H, BOSS_H);

window.CuteArt = { META, HERO_H, errors, entry, when, whenHero, prepare, stageReady, bgState, heroSource, drawBackdrop, drawLoading, drawAir };
// tải sẵn: màn hình đầu ngay, các ải còn lại lúc rảnh
prepare(1);
const rest = () => { for (let i = 2; i <= 5; i++) { entry('boss-' + i); entry('bg-' + i); } };
if (window.requestIdleCallback) requestIdleCallback(rest, { timeout: 2500 }); else setTimeout(rest, 1200);
})();
