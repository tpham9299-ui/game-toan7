/* =====================================================================
   battle-25d.js — 2.5D Layered Canvas Engine (window.Battle25D, bí danh window.Battle3D)
   Thay hoàn toàn sân Three.js/FBX: Canvas 2D theo devicePixelRatio (tối đa 2) nên nét căng
   trên Full HD/Retina; tự hạ độ phân giải nếu máy yếu (< 42 FPS) để giữ mượt.
   Phiên 18: nhân vật + bối cảnh là ảnh minh hoạ (js/cute-art.js); thiếu ảnh thì dùng hình vẽ cũ.
   Phiên 19: môi trường, khiên, cuồng nộ, đường đạn riêng từng ải nằm ở js/stage-fx.js.
   Giữ NGUYÊN hợp đồng mà app.js / cutscene.js / transitions.js đang gọi:
     Battle3D.supported() · preload() · mount(sceneEl, st, {bossEl, heroEl, wardEl, cine, released})
       → { ready, failed, dead, ascending, hero{attack,skill,ult,hit,defeat,idle,destroy},
           boss{attack,skill,ult,charge,breakCharge,hit,defeat,idle,destroy},
           cine{reveal,enter,look,snap,launch,ready}, playBossEntrance, playBossDefeat,
           playConstellationAscend, flashChallenge, setCore, destroy }
   Bổ sung: mountTitle(host) · backdrop(canvas, stageId) · mountDuel(host, opts)
   ===================================================================== */
(function () {
'use strict';
const AR = window.Art25, SC = window.Scenes25, CA = window.CuteArt || null, FXS = window.StageFX;
const { A, drawHero, drawLumi, BOSS, BOSS_H, Spring, wind, glow, star4, clamp, lerp, rgba, E, C, TAU } = AR;
const { S: SCENES, PLAT, constellation, CONST } = SC;
const errors = [];
const fail = (where, e) => { errors.push(where + ': ' + (e && e.message || e)); console.error('[Battle25D]', where, e); };
const lowFx = () => document.body.classList.contains('fx-low');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sfx = (...a) => { try { window.SFX?.play(...a); } catch (e) { /* âm thanh không được làm hỏng hình */ } };
const ease = {
    out: (k) => 1 - Math.pow(1 - k, 3), in: (k) => k * k * k, inOut: (k) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
    back: (k) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }, sine: (k) => Math.sin(k * Math.PI)
};
const HX = -330, BX = 340;                 // vị trí chân Học Trò / Boss trên sàn (toạ độ thế giới)
const HERO_H = CA ? CA.HERO_H : 268;
// bối cảnh ảnh còn dùng được cho ải này? (ảnh hỏng → vẽ cảnh cũ)
const painted = (id) => !!CA && CA.bgState(id) !== 'bad';
const BOSS_ULT_NAME = { 1: 'ĐỊA CHẤN TINH THỂ!', 2: 'BÃO TỐ HỖN LOẠN!', 3: 'LĂNG KÍNH PHÁN QUYẾT!', 4: 'BÚA LÒ GIẢ KIM!', 5: 'NHẬT THỰC SỐ KHÔNG!' };
const ULT_DUR = 1.1, ULT_HIT = .74;        // chiêu cuối của Boss: dài 1,1 s, trúng Học Trò ở giây 0,74
const CHARGE_COLS = ['#FF3B5C', '#C13BFF', '#FF8A2A', '#8B3DFF'];
const TRAILS = { stars: ['#8BF5FF', '#FFE58A', '#FFFFFF'], petals: ['#FFB3D1', '#FFD6E7', '#FFFFFF'], bubbles: ['#CFF6FF', '#FFFFFF'], rainbow: ['#FF7A7A', '#FFB45A', '#FFE86A', '#7EE07A', '#6FC8FF', '#B78CFF'] };
const outfitNow = () => { try { return Object.assign({}, AR.DEFAULT_OUTFIT, window.Rewards?.outfit?.() || {}); } catch (e) { return AR.DEFAULT_OUTFIT; } };
const lumiNow = (stageId) => { try { return window.Rewards?.lumiLevel?.(stageId) || (stageId >= 5 ? 3 : stageId >= 3 ? 2 : 1); } catch (e) { return 1; } };
const LUMI_FRAME_TIME = .5, LUMI_FAST_FRAME_TIME = .26, LUMI_TILT = 8 * Math.PI / 180;
// Nhịp nâng/hạ quanh đường bay: vận tốc Y âm trong nửa chu kỳ vỗ xuống.
const lumiBob = phase => -Math.cos(phase * TAU);
const lumiWingsDown = phase => phase % 1 >= .5;

/* =====================================================================
   NHÂN VẬT (actor) — vị trí, lò xo vật lý phụ, biểu cảm, chớp mắt
   ===================================================================== */
class HeroActor {
    constructor(W, x, face, outfit, gender = 'female') {
        this.W = W; this.home = x; this.x = x; this.y = 0; this.ox = 0; this.oy = 0; this.face = face || 1; this.visible = true; this.alpha = 1; this.scale = 1;
        this.outfit = outfit || outfitNow();
        this.gender = gender;
        this.exp = 'focused'; this.expT = 0; this.blinkIn = 2 + Math.random() * 2; this.blinkK = 0; this.sweat = 0;
        this.sp = { hat: new Spring(36, 5.5), tassel: new Spring(26, 3.6), scA: new Spring(24, 4.2), scB: new Spring(20, 3.8), capeA: new Spring(30, 5), capeB: new Spring(22, 4), head: new Spring(50, 9) };
        this.p = { armF: -.75, staffA: .32, armB: .25, lean: 0, sq: 0, legA: 0, walk: 0 };
        this.prev = x; this.vx = 0; this.P = { t: 0 }; this.tipW = { x: x + 60, y: -230 }; this.busyUntil = 0; this.queue = [];
        this.poseName = 'idle'; this.poseT = 0;
    }
    setExp(e, dur) { this.exp = e; this.expT = dur || 0; }
    // 'idle' | 'cast' (tung phép) | 'hit' (trúng đòn); hết giờ tự về đứng thường
    setPose(name, dur) { this.poseName = name; this.poseT = dur || 0; this.p.sq = name === 'idle' ? 0 : .55; }
    update(dt, t) {
        if (this.expT > 0 && (this.expT -= dt) <= 0) this.exp = 'focused';
        if (this.poseT > 0 && (this.poseT -= dt) <= 0) this.setPose('idle');
        this.blinkIn -= dt; if (this.blinkIn <= 0) { this.blinkK += dt / .13; if (this.blinkK >= 2) { this.blinkK = 0; this.blinkIn = 3 + Math.random() * 1.5; } }
        const X = this.x + this.ox; this.vx = lerp(this.vx, (X - this.prev) / Math.max(dt, 1e-3), .3); this.prev = X;
        const w = wind(t), v = this.vx * this.face, sp = this.sp;
        sp.hat.t = w * .1 - v * .0016; sp.tassel.t = w * .3 - v * .003; sp.scA.t = w * .14 + v * .003 + Math.sin(t * 2.3) * .05; sp.scB.t = w * .17 + v * .0034 + Math.sin(t * 2.1 + 1) * .05;
        sp.capeA.t = w * .05 + v * .0014; sp.capeB.t = w * .07 + v * .0018; sp.head.t = this.p.lean * -.4 + Math.sin(t * .8) * .03;
        for (const k in sp) sp[k].step(dt);
        if (this.sweat > 0) this.sweat -= dt * .7;
        if (this.p.walk) this.p.legA = Math.sin(t * 13) * .45 * this.p.walk; else this.p.legA = lerp(this.p.legA, 0, 1 - Math.exp(-dt * 10));
    }
    pose(t) {
        const br = Math.sin(t * 2.2), P = this.P, p = this.p, sp = this.sp;
        P.t = t; P.sy = (1 + br * .015) * (1 - p.sq * .1); P.sx = (1 - br * .0075) * (1 + p.sq * .08);
        P.lean = p.lean; P.armF = p.armF + Math.sin(t * 2.2 - .3) * .05; P.staffA = p.staffA; P.armB = p.armB + Math.sin(t * 2.2 - .6) * .04; P.legA = p.legA;
        P.exp = this.exp; P.blink = this.blinkK > 0 ? (this.blinkK < 1 ? this.blinkK : 2 - this.blinkK) : 0; P.sweat = Math.max(0, this.sweat);
        P.pose = this.poseName; P.walk = p.walk;
        P.hatTip = sp.hat.x; P.tassel = sp.tassel.x; P.scarfA = sp.scA.x; P.scarfB = sp.scB.x; P.capeA = sp.capeA.x; P.capeB = sp.capeB.x; P.headTilt = sp.head.x;
        return P;
    }
    draw(g, t) { const P = this.pose(t); drawHero(g, P, this.outfit, this.gender); return P; }
    height() { return HERO_H; }
}
class LumiActor {
    constructor(W, hero, level) {
        this.W = W; this.hero = hero; this.level = level || 1;
        this.x = hero.x - 70; this.y = this.flightY = -200; this.ox = this.oy = this.previousOY = 0;
        this.visible = true; this.alpha = 1; this.tail = new Spring(20, 3); this.face = hero.face;
        this.exp = 'focused'; this.expT = 0; this.blinkIn = 1.5; this.blinkK = 0; this.P = { t: 0 };
        this.flapPhase = .25; this.fastFlapUntil = 0; this.tilt = 0;
    }
    quickenFlaps(duration) { this.fastFlapUntil = Math.max(this.fastFlapUntil, this.W.t + duration); }
    update(dt, t) {
        const h = this.hero, eight = !!CA;
        const tx = h.x + h.ox - (eight ? 132 + Math.sin(t * 1.3) * 26 : 74) * h.face;
        const ty = (eight ? -205 : -210 + Math.sin(t * 2.1) * 9) + h.oy;
        const k = 1 - Math.exp(-dt * 4.5), px = this.x, py = this.y + this.previousOY;
        this.x = lerp(this.x, tx, k);
        this.flightY = lerp(this.flightY, ty, k);
        this.previousOY = this.oy;
        const frameTime = t < this.fastFlapUntil ? LUMI_FAST_FRAME_TIME : LUMI_FRAME_TIME;
        this.flapPhase = (this.flapPhase + dt / (2 * frameTime)) % 1;
        this.y = this.flightY + (eight ? lumiBob(this.flapPhase) * 10 : 0);
        const vy = (this.y + this.oy - py) / Math.max(dt, 1e-3);
        this.tilt = lerp(this.tilt, LUMI_TILT * Math.tanh(vy / 100), 1 - Math.exp(-dt * 10));
        this.tail.t = (this.x - px) / Math.max(dt, 1e-3) * -.004 * this.face + Math.sin(t * 2) * .15; this.tail.step(dt);
        if (this.expT > 0 && (this.expT -= dt) <= 0) this.exp = 'focused';
        this.blinkIn -= dt; if (this.blinkIn <= 0) { this.blinkK += dt / .12; if (this.blinkK >= 2) { this.blinkK = 0; this.blinkIn = 2.5 + Math.random() * 2; } }
        this.face = h.face;
    }
    draw(g, t) {
        const P = this.P;
        P.t = t; P.tail = this.tail.x; P.exp = this.exp;
        P.blink = this.blinkK > 0 ? (this.blinkK < 1 ? this.blinkK : 2 - this.blinkK) : 0;
        P.wingsDown = lumiWingsDown(this.flapPhase); P.tilt = this.tilt;
        drawLumi(g, P, this.level);
    }
}
class BossActor {
    constructor(W, id, x) {
        this.W = W; this.id = id; this.home = x; this.x = x; this.y = 0; this.ox = 0; this.oy = 0; this.face = -1; this.visible = true; this.alpha = 1; this.scale = 1;
        this.sp = { a: new Spring(22, 3.2), b: new Spring(26, 3.6), c: new Spring(18, 2.8) };
        this.p = { atk: 0, sq: 0, hand: { x: 0, y: 0 } }; this.rage = 0; this.rageGoal = 0; this.dizzy = 0; this.freed = 0; this.defeated = false; this.coreText = ''; this.beatT = 0;
        this.blinkIn = 2; this.blinkK = 0; this.prev = x; this.vx = 0; this.P = { t: 0 }; this.busyUntil = 0; this.queue = [];
        this.hitK = 0; this.hover = 0;
    }
    update(dt, t) {
        const X = this.x + this.ox; this.vx = lerp(this.vx, (X - this.prev) / Math.max(dt, 1e-3), .3); this.prev = X;
        const w = wind(t), v = this.vx * this.face;
        this.sp.a.t = w * .12 + v * .002 + Math.sin(t * 1.7) * .08; this.sp.b.t = w * .1 - v * .0018 + Math.sin(t * 1.9 + 1) * .1; this.sp.c.t = w * .14 + Math.sin(t * 2.3 + 2) * .12;
        for (const k in this.sp) this.sp[k].step(dt);
        this.rage = lerp(this.rage, this.rageGoal, 1 - Math.exp(-dt * 3));
        if (this.dizzy > 0) this.dizzy -= dt;
        this.blinkIn -= dt; if (this.blinkIn <= 0) { this.blinkK += dt / .14; if (this.blinkK >= 2) { this.blinkK = 0; this.blinkIn = 3 + Math.random() * 2; } }
        this.beatT += dt;
        if (this.hitK > 0) this.hitK = Math.max(0, this.hitK - dt / .45);
        // Pháp Sư (2) và Hoàng Tử Số 0 (5) bay nhấp nhô; bị hạ thì đáp xuống sàn
        const floats = !!CA && (this.id === 2 || this.id === 5) && !this.defeated;
        this.hover = lerp(this.hover, floats ? 30 + Math.sin(t * 1.7) * 13 : 0, 1 - Math.exp(-dt * 6));
    }
    pose(t) {
        const br = Math.sin(t * 1.8 + 1), P = this.P, p = this.p;
        P.t = t; P.sy = (1 + br * .015) * (1 - p.sq * .1); P.sx = (1 - br * .0075) * (1 + p.sq * .08);
        P.atk = p.atk; P.hand = p.hand; P.rage = this.rage; P.dizzy = this.dizzy > 0 || (this.defeated && this.freed < .5); P.freed = this.freed;
        P.sA = this.sp.a.x; P.sB = this.sp.b.x; P.sC = this.sp.c.x; P.coreText = this.coreText; P.hit = this.hitK;
        const bt = (this.beatT % 1.1); P.beat = Math.max(0, Math.sin(Math.min(1, bt / .16) * Math.PI)) * .9 + Math.max(0, Math.sin(clamp((bt - .24) / .16, 0, 1) * Math.PI)) * .6;
        P.blink = this.blinkK > 0 ? (this.blinkK < 1 ? this.blinkK : 2 - this.blinkK) : 0;
        return P;
    }
    draw(g, t) { const P = this.pose(t); g.save(); g.translate(0, -this.hover); g.scale(P.sx, P.sy); BOSS[this.id](g, P); g.restore(); }
    height() { return BOSS_H[this.id] || 400; }
}

/* =====================================================================
   THẾ GIỚI — vòng lặp, camera parallax 6 lớp, hạt, đường đạn, vòng sóng
   ===================================================================== */
function makeWorld(host, cfg) {
    const W = { cfg, t: 0, dead: false, ready: false, frames: 0, stage: cfg.stage || 1, low: lowFx(), parts: [], shots: [], rings: [], effects: [], anims: [], tl: [], actors: {}, overlays: [], bubbles: [], labels: [], jolt: 0, dim: 0, gloom: 0, safeTop: null };
    const sc = SCENES[W.stage] || SCENES[1]; W.scene = sc;
    // Phiên 17: dựng trước sprite SVG (nhân vật + bối cảnh) của ải; `ready` chờ giải mã xong (tối đa 1,5 s)
    const svgPrep = (id) => { try { if (painted(id)) CA.prepare(id); else if (window.SvgArt) window.SvgArt.prepare(id, outfitNow(), lumiNow(cfg.lesson || id)); } catch (e) { /* vẫn chạy bằng hình dự phòng */ } };
    svgPrep(W.stage); W.svgPrep = svgPrep; const born = performance.now();
    // Phiên 18: `ready` chờ ảnh minh hoạ (hoặc sprite SVG dự phòng) giải mã xong, tối đa 1,5 s
    const artDone = () => performance.now() - born > 1500 || (painted(W.stage) ? CA.stageReady(W.stage) : !window.SvgArt || window.SvgArt.pending() === 0);
    const cv = cfg.canvas || document.createElement('canvas');
    if (!cfg.canvas) { cv.className = 'b25-canvas'; cv.setAttribute('aria-hidden', 'true'); host.insertBefore(cv, host.firstChild); }
    const g = cv.getContext('2d', { alpha: false });
    W.cv = cv; W.g = g;
    let Wd = 2, Hd = 2, dpr = 1, dprCap = W.low ? 1 : 2;
    // camera: target thế giới (x,y) + zoom z + điểm neo màn hình (ax, ay)
    const cam = W.cam = { x: 0, y: 0, z: 1, ay: 0, gx: 0, gy: 0, gz: 1, gay: 0, rate: 2.6, shake: 0, sx: 0, sy: 0 };
    const L = W.L = { s: 1, gs: 1, ground: 0, gground: 0, top: 0 };
    W.preset = cfg.preset || 'battle';
    W.lift = cfg.lift == null ? 1 : cfg.lift; W.cstate = { stage: W.stage, released: 0, show: 1, color: sc.color, beam: null };
    W.flash = { a: 0, col: '#ffffff', dur: .3 };

    const goalPreset = () => {
        const p = W.preset, H = Hd;
        const P = {
            battle: [Wd < 760 ? 50 : 0, 0, 1, L.ground], wide: [0, -60, .86, H * .64], boss: [BX - 20, -205, 1.45, H * .5], hero: [HX + 40, -150, 1.55, H * .52],
            end: [BX - 60, -170, 1.22, H * .56], constellation: [0, -430, .78, H * .42], title: cfg.titleCam || [0, 0, 1, L.ground], duel: [0, 0, 1, L.ground], ascend: [0, -330, .82, H * .55]
        }[p] || [0, 0, 1, L.ground];
        const Q = painted(W.stage) && {
            wide: [0, 0, 1, L.ground], constellation: [0, 0, 1, L.ground], ascend: [0, 0, 1, L.ground],
            boss: [BX - 50, -190, 1.3, H * .53], hero: [HX + 80, -140, 1.34, H * .54], end: [BX - 100, -160, 1.16, H * .57]
        }[p];
        if (Q) P.splice(0, 4, ...Q);
        cam.gx = P[0]; cam.gy = P[1]; cam.gz = P[2]; cam.gay = P[3];
    };
    W.setPreset = (p, rate, snap) => { W.preset = p; cam.rate = rate || 2.6; goalPreset(); if (snap) { cam.x = cam.gx; cam.y = cam.gy; cam.z = cam.gz; cam.ay = cam.gay; } };
    // bố cục: dải nhân vật nằm giữa Bia thử thách (trên) và khay thẻ (dưới), không bị che
    W.metrics = cfg.metrics || (() => ({ top: Hd * .12, bottom: Hd * .8 }));
    const relayout = (snap) => {
        const m = W.metrics(Wd, Hd);
        const top = Math.max(Hd * .06, m.top), ground = Math.min(Hd * .9, Math.max(top + 120, m.bottom));
        L.gs = Math.max(.28, Math.min((ground - top) / (cfg.band || 470), Wd / ((Wd < 760 && !cfg.span ? 1010 : cfg.span) || 1180)));      // màn hẹp: cắt bớt lề hai bên để nhân vật to hơn
        L.gground = ground; L.top = top;
        if (snap) { L.s = L.gs; L.ground = L.gground; }
        goalPreset(); if (snap) { cam.ay = cam.gay; }
    };
    W.relayout = relayout;
    const size = () => {
        const r = host.getBoundingClientRect();
        Wd = Math.max(2, Math.round(r.width)); Hd = Math.max(2, Math.round(r.height));
        dpr = Math.min(dprCap, window.devicePixelRatio || 1);
        cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr);
        cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px';
        W.W = Wd; W.H = Hd; W.dpr = dpr;
        relayout(!W.sized); W.sized = true;
    };
    W.size = size;
    let ro = null; if (window.ResizeObserver) { ro = new ResizeObserver(() => size()); ro.observe(host); } else window.addEventListener('resize', size);
    size(); W.setPreset(W.preset, 3, true);

    /* ---------- biến đổi lớp (parallax) ---------- */
    const layerT = W.layerT = (p) => {
        const z = 1 + (cam.z - 1) * Math.min(1, p * 1.05), k = L.s * z;
        const shake = p >= .5 ? 1 : p;
        const ex = Wd / 2 + cam.sx * shake - cam.x * p * k, ey = cam.ay + cam.sy * shake - cam.y * p * k;
        return { k, ex, ey, v: { l: -ex / k, r: (Wd - ex) / k, t: -ey / k, b: (Hd - ey) / k } };
    };
    const setLayer = (lt) => { g.setTransform(dpr * lt.k, 0, 0, dpr * lt.k, dpr * lt.ex, dpr * lt.ey); A.lw = 2.3 / clamp(lt.k, .55, 1.6); };
    W.toScreen = (wx, wy, p) => { const lt = layerT(p == null ? 1 : p); return [lt.ex + wx * lt.k, lt.ey + wy * lt.k]; };
    W.fromDevice = (pt) => { const lt = layerT(1); return { x: (pt.x / dpr - lt.ex) / lt.k, y: (pt.y / dpr - lt.ey) / lt.k }; };

    /* ---------- dòng thời gian / hoạt ảnh ---------- */
    W.later = (sec, fn) => W.tl.push({ at: W.t + sec, fn });
    W.anim = (dur, fn, done, delay) => W.anims.push({ t: -(delay || 0), dur: Math.max(.001, dur), fn, done });
    W.wait = (sec) => new Promise(r => W.later(sec, r));
    W.shakeIt = (a) => { if (!reducedMotion()) cam.shake = Math.max(cam.shake, a); };
    W.flashIt = (col, a, dur) => { W.flash.col = col || '#fff'; W.flash.a = Math.max(W.flash.a, a == null ? .6 : a); W.flash.dur = dur || .35; };
    const maxParts = () => W.low ? 160 : 520;
    W.spawn = (o) => { if (W.parts.length >= maxParts()) return; W.parts.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, ay: 0, drag: 0, life: 1, age: 0, size: 6, col: '#fff', kind: 'glow', rot: 0, vr: 0, grow: 0 }, o)); };
    W.burst = (x, y, n, o) => { n = Math.round(n * (W.low ? .4 : 1)); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = (o.speed || 260) * (.35 + Math.random() * .65); W.spawn(Object.assign({}, o, { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * (o.flat || 1) - (o.up || 0), col: o.cols ? o.cols[i % o.cols.length] : o.col, life: (o.life || .8) * (.6 + Math.random() * .6), size: (o.size || 7) * (.6 + Math.random() * .7), rot: Math.random() * TAU, vr: (Math.random() - .5) * 10 })); } };
    W.ring = (x, y, o) => W.rings.push(Object.assign({ x, y, r0: 10, r1: 160, t: 0, dur: .6, col: '#fff', flat: 1, lw: 6 }, o));
    // đường đạn cong Bézier có vệt sáng + hạt lấp lánh
    W.shoot = (o) => { const s = Object.assign({ t: 0, dur: .45, arc: 120, size: 16, col: '#7FE8FF', col2: '#FFE58A', trail: [], kind: 'orb' }, o); s.cx = (s.x0 + s.x1) / 2; s.cy = Math.min(s.y0, s.y1) - s.arc; W.shots.push(s); return s; };
    W.bubble = (actor, text, dur, col) => { W.bubbles = W.bubbles.filter(b => b.actor !== actor).concat({ actor, text, t: 0, dur: dur || 1.8, col: col || '#4A8CF7' }); };
    // chữ nổi bay lên ("Chuẩn xác!", "Combo ×3!"...): nhiều chữ cùng lúc thì xếp tầng, chữ sau trễ một nhịp
    const LABEL_COL = { ok: '#7DF5C0', combo: '#FFD86B', break: '#8BE8FF', star: '#FFE58A', ult: '#FFB3F0' };
    W.label = (text, kind, who) => {
        const actor = W.actors[who || 'hero']; if (!actor) return;
        const n = W.labels.filter(l => l.actor === actor && l.t < .5).length;
        W.labels.push({ actor, text, col: LABEL_COL[kind] || '#FFFFFF', t: -n * .22, dur: 1.35, row: n });
        if (W.labels.length > 8) W.labels.shift();
    };
    W.joltIt = () => { if (!reducedMotion()) W.jolt = .15; };           // rung rất nhẹ 3px trong 150ms
    const drawLabel = (l) => {
        const a = l.actor; if (!a.visible || l.t < 0) return;
        const k = l.t / l.dur, al = k < .1 ? k / .1 : k > .7 ? (1 - k) / .3 : 1, size = Math.round(clamp(25 * L.s, 17, 38));
        const [sx, sy] = W.toScreen(a.x + a.ox, -a.height() * (a === W.actors.boss ? .45 : .72) + a.oy, 1);      // chữ của Boss thấp hơn để không chạm bong bóng thoại
        const pop = k < .16 ? .7 + .45 * ease.out(k / .16) : 1.15 - .15 * Math.min(1, (k - .16) / .14);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); g.globalAlpha = clamp(al, 0, 1);
        g.font = '800 ' + size + 'px "Be Vietnam Pro",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const half = g.measureText(l.text).width / 2 + 8, low = (W.safeTop ? W.safeTop() : 8) + size;
        const y = Math.max(low, sy - ease.out(k) * 52) + l.row * (size + 6);      // chữ đến sau xếp bên dưới, không đè chữ trước
        g.translate(clamp(sx, half, Wd - half), y); g.scale(pop, pop);
        g.lineJoin = 'round'; g.lineWidth = size * .26; g.strokeStyle = 'rgba(18,25,43,.9)'; g.strokeText(l.text, 0, 0);
        g.fillStyle = l.col; g.fillText(l.text, 0, 0);
        g.restore();
    };

    /* ---------- vẽ hạt ---------- */
    const drawPart = (p) => {
        const k = clamp(1 - p.age / p.life, 0, 1), s = p.size * (1 + p.grow * (1 - k));
        switch (p.kind) {
            case 'star': star4(g, p.x, p.y, s, p.col, k, p.rot); break;
            case 'shard': g.save(); g.globalAlpha = k; g.translate(p.x, p.y); g.rotate(p.rot); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * .7, s * .6); g.lineTo(-s * .6, s * .5); g.closePath(); g.fillStyle = p.col; g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(); g.restore(); glow(g, p.x, p.y, s * 1.6, p.col, k * .5); break;
            case 'petal': g.save(); g.globalAlpha = k; g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, .6); g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s, 0, 0, s); g.quadraticCurveTo(-s, 0, 0, -s); g.fillStyle = p.col; g.fill(); g.restore(); break;
            case 'page': g.save(); g.globalAlpha = k; g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, .55 + .45 * Math.sin(p.age * 6)); g.fillStyle = '#FFFDF5'; g.fillRect(-s, -s * 1.25, s * 2, s * 2.5); g.strokeStyle = '#C9A6F0'; g.lineWidth = 1.4; g.strokeRect(-s, -s * 1.25, s * 2, s * 2.5); g.restore(); glow(g, p.x, p.y, s * 2.2, '#E2C8FF', k * .6); break;
            case 'bubble': g.save(); g.globalAlpha = k * .9; g.beginPath(); C(g, p.x, p.y, s); g.lineWidth = 1.6; g.strokeStyle = '#ffffff'; g.stroke(); g.restore(); AR.dot(g, p.x - s * .35, p.y - s * .35, s * .22, 'rgba(255,255,255,.9)'); break;
            case 'crystal': g.save(); g.globalAlpha = Math.min(1, k * 1.6); g.translate(p.x, p.y); g.rotate(p.rot * .1); g.beginPath(); g.moveTo(0, -s * 1.8); g.lineTo(s * .55, -s * .4); g.lineTo(s * .4, s); g.lineTo(-s * .4, s); g.lineTo(-s * .55, -s * .4); g.closePath(); g.fillStyle = p.col; g.fill(); g.lineWidth = 1.6; g.strokeStyle = 'rgba(15,90,80,.8)'; g.stroke(); g.restore(); glow(g, p.x, p.y - s * .4, s * 2.2, p.col, k * .5); break;
            case 'spark': g.save(); g.globalAlpha = Math.min(1, k * 1.5); g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x - p.vx * .035, p.y - p.vy * .035); g.lineTo(p.x, p.y); g.lineWidth = s * .55; g.strokeStyle = p.col; g.stroke(); g.lineWidth = s * .2; g.strokeStyle = '#FFF6C8'; g.stroke(); g.restore(); break;
            case 'steam': g.save(); g.globalAlpha = k * .7; g.beginPath(); C(g, p.x, p.y, s); g.fillStyle = '#FFFFFF'; g.fill(); g.restore(); break;
            case 'glyph': g.save(); g.globalAlpha = k; AR.glyph(g, p.text, p.x, p.y, s, p.col, 'rgba(60,30,110,.7)'); g.restore(); break;
            case 'heart': g.save(); g.globalAlpha = k; g.translate(p.x, p.y); g.scale(s / 10, s / 10); g.beginPath(); g.moveTo(0, 4); g.bezierCurveTo(-12, -4, -6, -14, 0, -7); g.bezierCurveTo(6, -14, 12, -4, 0, 4); g.fillStyle = p.col; g.fill(); g.restore(); break;
            default: glow(g, p.x, p.y, s * 2, p.col, k);
        }
    };
    const drawShot = (s) => {
        if (s.fx) { FXS.drawShot(g, s, W.t); return; }
        const tr = s.trail;
        for (let i = 1; i < tr.length; i++) {
            const k = i / tr.length; g.beginPath(); g.moveTo(tr[i - 1][0], tr[i - 1][1]); g.lineTo(tr[i][0], tr[i][1]);
            g.lineWidth = s.size * 1.1 * k; g.strokeStyle = rgba(i % 2 ? s.col : s.col2, .35 + k * .55); g.lineCap = 'round'; g.stroke();
        }
        const h = tr[tr.length - 1]; if (!h) return;
        glow(g, h[0], h[1], s.size * 3.2, s.col, 1); glow(g, h[0], h[1], s.size * 1.6, s.col2, 1);
        if (s.kind === 'star') star4(g, h[0], h[1], s.size * 1.3, '#fff', 1, W.t * 8);
        else if (s.kind === 'blade') { g.save(); g.translate(h[0], h[1]); g.rotate(Math.atan2(s.y1 - s.y0, s.x1 - s.x0)); g.beginPath(); g.moveTo(s.size * 2.2, 0); g.lineTo(-s.size, -s.size * .55); g.lineTo(-s.size * .5, 0); g.lineTo(-s.size, s.size * .55); g.closePath(); g.fillStyle = '#FFFFFF'; g.fill(); g.restore(); }
        else AR.dot(g, h[0], h[1], s.size * .55, '#ffffff');
    };
    const drawRing = (r) => {
        const k = clamp(r.t / r.dur, 0, 1), rad = lerp(r.r0, r.r1, ease.out(k));
        g.save(); g.globalAlpha = (1 - k) * (r.a == null ? 1 : r.a); g.beginPath(); E(g, r.x, r.y, rad, rad * r.flat); g.lineWidth = r.lw * (1 - k * .6); g.strokeStyle = r.col; g.stroke(); g.restore();
    };
    const drawBubble = (b) => {
        const a = b.actor; if (!a || !a.visible) return;
        const k = b.t / b.dur, al = k < .12 ? k / .12 : k > .85 ? (1 - k) / .15 : 1;
        // Lumi bay lơ lửng (không có chiều cao): bong bóng ngay trên đầu nó; người đứng: trên đỉnh đầu
        const [sx, sy] = a.height ? W.toScreen(a.x + a.ox + 10, -a.height() - 26 + a.oy - Math.sin(k * 3) * 2, 1) : W.toScreen(a.x + a.ox, a.y + a.oy - 62 - Math.sin(k * 3) * 2, 1);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = al;
        let fs = Math.round(clamp(15 * L.s, 13, 22));
        g.font = '700 ' + fs + 'px "Be Vietnam Pro",sans-serif';
        const room = Wd - 38; if (g.measureText(b.text).width > room) { fs = Math.max(10, Math.floor(fs * room / g.measureText(b.text).width)); g.font = '700 ' + fs + 'px "Be Vietnam Pro",sans-serif'; }      // luôn gọn một dòng
        const tw = g.measureText(b.text).width, pw = tw + 26, ph = fs + 16, x = clamp(sx - pw / 2, 6, Wd - pw - 6), y = Math.max(W.safeTop ? W.safeTop() : 6, sy - ph);      // không chui lên che bia đề bài
        g.beginPath(); AR.RR(g, x, y, pw, ph, ph / 2); g.moveTo(clamp(sx, x + 16, x + pw - 16) - 7, y + ph - 1); g.lineTo(clamp(sx, x + 16, x + pw - 16), y + ph + 9); g.lineTo(clamp(sx, x + 16, x + pw - 16) + 7, y + ph - 1);
        g.fillStyle = '#F5EFE4'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = b.col; g.stroke();
        g.fillStyle = '#1E293B'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.text, x + pw / 2, y + ph / 2 + 1);
        g.globalAlpha = 1;
    };

    /* ---------- vòng lặp chính ---------- */
    let last = performance.now(), raf = 0, slowAcc = 0, slowN = 0;
    const step = (dt) => {
        W.t += dt; const t = W.t;
        for (let i = W.tl.length - 1; i >= 0; i--) if (W.tl[i].at <= t) { const q = W.tl.splice(i, 1)[0]; try { q.fn(); } catch (e) { fail('timeline', e); } }
        for (let i = W.anims.length - 1; i >= 0; i--) { const a = W.anims[i]; a.t += dt; if (a.t < 0) continue; const k = Math.min(1, a.t / a.dur); try { a.fn(k); } catch (e) { fail('anim', e); } if (k >= 1) { W.anims.splice(i, 1); try { a.done && a.done(); } catch (e) { fail('anim-done', e); } } }
        // camera trượt mượt + rung
        const ck = 1 - Math.exp(-dt * cam.rate);
        L.s = lerp(L.s, L.gs, 1 - Math.exp(-dt * 4)); L.ground = lerp(L.ground, L.gground, 1 - Math.exp(-dt * 4));
        goalPreset();
        cam.x = lerp(cam.x, cam.gx, ck); cam.y = lerp(cam.y, cam.gy, ck); cam.z = lerp(cam.z, cam.gz, ck); cam.ay = lerp(cam.ay, cam.gay, ck);
        if (cam.shake > .01) { cam.shake *= Math.exp(-dt * 6); cam.sx = (Math.random() - .5) * 26 * cam.shake; cam.sy = (Math.random() - .5) * 18 * cam.shake; } else cam.sx = cam.sy = 0;
        if (painted(W.stage) && !reducedMotion()) { cam.sx += Math.sin(t * .43) * 3; cam.sy += Math.sin(t * .72) * 4; }   // nhịp thở máy quay ±4px
        if (W.jolt > 0) { W.jolt -= dt; cam.sx += Math.sin(W.jolt * 130) * 3; cam.sy += Math.cos(W.jolt * 105) * 3; }
        for (let i = W.labels.length - 1; i >= 0; i--) { const l = W.labels[i]; l.t += dt; if (l.t >= l.dur) W.labels.splice(i, 1); }
        for (const k in W.actors) { const a = W.actors[k]; if (a) a.update(dt, t); }
        for (let i = W.parts.length - 1; i >= 0; i--) { const p = W.parts[i]; p.age += dt; if (p.age >= p.life) { W.parts.splice(i, 1); continue; } p.vy += p.ay * dt; if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; } p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
        for (let i = W.shots.length - 1; i >= 0; i--) {
            const s = W.shots[i]; s.t += dt; const k = Math.min(1, s.t / s.dur), e = s.ease ? s.ease(k) : k, u = 1 - e;
            const x = u * u * s.x0 + 2 * u * e * s.cx + e * e * s.x1, y = u * u * s.y0 + 2 * u * e * s.cy + e * e * s.y1;
            s.trail.push([x, y]); if (s.trail.length > 14) s.trail.shift();
            if (s.fx) FXS.trail(W, s, x, y);
            else if (Math.random() < (W.low ? .3 : .8)) W.spawn({ x, y, vx: (Math.random() - .5) * 60, vy: (Math.random() - .5) * 60, kind: 'star', col: Math.random() < .5 ? s.col : s.col2, size: 5 + Math.random() * 4, life: .45 });
            if (k >= 1) { W.shots.splice(i, 1); try { s.onHit && s.onHit(x, y); } catch (e2) { fail('shot', e2); } }
        }
        for (let i = W.rings.length - 1; i >= 0; i--) { const r = W.rings[i]; r.t += dt; if (r.t >= r.dur) W.rings.splice(i, 1); }
        for (let i = W.effects.length - 1; i >= 0; i--) { const f = W.effects[i]; f.t += dt; if (f.t >= f.dur) W.effects.splice(i, 1); }
        for (let i = W.bubbles.length - 1; i >= 0; i--) { const b = W.bubbles[i]; b.t += dt; if (b.t >= b.dur) W.bubbles.splice(i, 1); }
        if (W.flash.a > 0) W.flash.a = Math.max(0, W.flash.a - dt / W.flash.dur);
        if (cfg.update) cfg.update(dt, t);
    };
    const drawActor = (a, t, reflect) => {
        if (!a || !a.visible || a.alpha <= .01) return null;
        const lt = layerT(1); setLayer(lt);
        g.save(); g.globalAlpha *= a.alpha;
        g.translate(a.x + a.ox + (a.jx || 0), a.y + (a.oy + (a.jy || 0)) * (reflect ? -1 : 1));
        if (reflect) g.scale(1, -1);
        g.scale((a.face || 1) * (a.scale || 1), a.scale || 1);
        A.lx = a.face || 1;
        let P = null; try { P = a.draw(g, t); } catch (e) { fail('draw', e); }
        g.restore(); A.lx = 1;
        return P;
    };
    const shadow = (a, w) => {
        if (!a || !a.visible) return;
        const lift = Math.max(0, -a.oy) + (a.hover || 0), br = a.P && a.P.sx ? a.P.sx : 1, k = clamp(1 - lift / 260, .25, 1);
        const rx = w * (.55 + .45 * k) * br * 1.12;
        g.save(); g.globalAlpha = (.3 + .7 * k) * a.alpha; g.translate(a.x + a.ox, 3); g.scale(1, .21);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
        gr.addColorStop(0, 'rgba(28,30,62,.62)'); gr.addColorStop(.6, 'rgba(28,30,62,.42)'); gr.addColorStop(1, 'rgba(28,30,62,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
    };
    const render = () => {
        const t = W.t, sc2 = W.scene;
        g.setTransform(1, 0, 0, 1, 0, 0);
        const art = CA ? CA.bgState(W.stage) : 'bad';
        let lt;
        if (art !== 'bad') {                     // ảnh nền phủ kín + tia nắng, vòng rune (đang tải: nền chuyển màu nhẹ)
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (art === 'ok') { CA.drawBackdrop(g, W); CA.drawAir(g, W, t); FXS.env(g, W, t); } else CA.drawLoading(g, W);
        } else { lt = layerT(.06); setLayer(lt); sc2.sky(g, lt.v, t); }
        if (W.cstate.show > 0 && cfg.constellation !== false) { lt = layerT(.5); setLayer(lt); constellation(g, t, W.cstate); }
        if (art === 'bad') { lt = layerT(.3); setLayer(lt); sc2.far(g, lt.v, t); lt = layerT(.62); setLayer(lt); sc2.mid(g, lt.v, t); }
        lt = layerT(1); setLayer(lt);
        if (art === 'bad' && W.lift > .002 && cfg.platform !== false) {
            g.save(); g.globalAlpha = clamp(W.lift * 1.4, 0, 1); g.translate(0, (1 - ease.out(W.lift)) * 160); sc2.floor(g, t); g.restore();
            if (sc2.reflect && W.lift > .9) {
                g.save(); g.beginPath(); E(g, PLAT.cx, PLAT.cy, PLAT.rx - 4, PLAT.ry - 3); g.clip(); g.globalAlpha = .26;
                ['boss', 'hero', 'hero2'].forEach(k => drawActor(W.actors[k], t, true));
                g.restore();
            }
        }
        setLayer(layerT(1));
        FXS.envWorld(g, W, t);
        if (W.dim > .01) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = 'rgba(14,16,44,' + (W.dim * .62).toFixed(3) + ')'; g.fillRect(0, 0, Wd, Hd); setLayer(layerT(1)); }
        if (W.gloom > .01) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = 'rgba(0,0,0,' + (W.gloom * .15).toFixed(3) + ')'; g.fillRect(0, 0, Wd, Hd); setLayer(layerT(1)); }
        shadow(W.actors.hero, 82); shadow(W.actors.hero2, 82); shadow(W.actors.boss, W.stage === 1 ? 176 : 150);
        if (cfg.back) { setLayer(layerT(1)); cfg.back(g, t); }
        setLayer(layerT(1)); if (W.actors.boss) drawActor(W.actors.boss, t);
        if (W.actors.lumi) drawActor(W.actors.lumi, t);
        const hp = W.actors.hero ? drawActor(W.actors.hero, t) : null;
        if (hp && hp._tip) { W.actors.hero.tipW = W.fromDevice(hp._tip); }
        if (W.actors.hero2) { const p2 = drawActor(W.actors.hero2, t); if (p2 && p2._tip) W.actors.hero2.tipW = W.fromDevice(p2._tip); }
        setLayer(layerT(1));
        if (cfg.mid) cfg.mid(g, t);
        W.rings.forEach(drawRing);
        W.effects.forEach((f) => { g.save(); f.draw(g, clamp(f.t / f.dur, 0, 1)); g.restore(); });
        g.save(); g.globalCompositeOperation = 'source-over'; W.parts.forEach(drawPart); g.restore();
        W.shots.forEach(drawShot);
        if (cfg.over) { setLayer(layerT(1)); cfg.over(g, t); }
        if (art === 'bad') { lt = layerT(1.12); setLayer(lt); sc2.front(g, lt.v, t); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
        else g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (W.flash.a > 0) { g.globalAlpha = Math.min(1, W.flash.a); g.fillStyle = W.flash.col; g.fillRect(0, 0, Wd, Hd); g.globalAlpha = 1; }
        W.bubbles.forEach(drawBubble);
        W.labels.forEach(drawLabel);
        if (cfg.after) cfg.after(g, t);
    };
    W.tick = (dt) => { step(dt); render(); if (++W.frames >= 2 && !W.ready && artDone()) { W.ready = true; if (cfg.onReady) cfg.onReady(); } };
    const frame = (now) => {
        if (W.dead) return;
        if (!cv.isConnected) { W.destroy(); return; }      // màn hình đã đổi: tự dọn vòng lặp
        raf = requestAnimationFrame(frame);
        const raw = (now - last) / 1000; last = now;
        if (window.stageCurtainMoving && W.ready) return;
        if (document.hidden) return;
        const dt = clamp(raw, 0, .05) * (Battle25D.CFG.slow == null ? 1 : Battle25D.CFG.slow);
        try { W.tick(dt); } catch (e) { fail('frame', e); }
        // tự hạ độ phân giải khi máy yếu (giữ mượt cho phòng tin học)
        if (raw < .2) { slowAcc += raw; slowN++; if (slowN >= 90) { const avg = slowAcc / slowN; slowAcc = slowN = 0; if (avg > 1 / 42 && dprCap > 1) { dprCap = Math.max(1, dprCap - .35); size(); } } }
        if (cfg.afterFrame) cfg.afterFrame();
    };
    raf = requestAnimationFrame(frame);
    W.destroy = () => { if (W.dead) return; W.dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); else window.removeEventListener('resize', size); if (!cfg.canvas && cv.parentNode) cv.parentNode.removeChild(cv); };
    W.low = lowFx();
    return W;
}

/* =====================================================================
   MOUNT — một trận đấu
   ===================================================================== */
function mount(sceneEl, st, anchors) {
    anchors = anchors || {};
    // Chỉ dùng mã bộ hình trong các hàm vẽ và âm thanh. Chòm sao và Lumi theo tiến độ học.
    const id = st.contentId || st.id || 1;
    const S = { dead: false, ready: false, failed: false, defeated: false, ascending: false, stage: st.id, warmFrames: 0 };
    const arena = sceneEl.parentElement;
    const story = !!anchors.cine && !anchors.released;
    const steleEl = sceneEl.querySelector('.stele'), dock = arena && arena.querySelector(':scope > .panel'), hud = arena && arena.querySelector(':scope > .hud');
    // đo vùng trống giữa HUD/Bia (trên) và khay thẻ (dưới) — chỉ đọc trong ResizeObserver/MutationObserver, không đọc layout mỗi khung hình
    const box = { top: 0, dockTop: 0 };
    const measure = () => {
        const host = sceneEl.getBoundingClientRect();
        const hb = hud ? hud.getBoundingClientRect() : null, sb = steleEl ? steleEl.getBoundingClientRect() : null, db = dock ? dock.getBoundingClientRect() : null;
        const pl = sceneEl.querySelector('.plate.hhud'), pb = pl ? pl.getBoundingClientRect() : null, plTop = pb && pb.height && pb.top - host.top < host.height * .4 ? pb.bottom - host.top : 0;
        box.top = Math.max(hb ? hb.bottom - host.top : 0, sb && sb.height ? sb.bottom - host.top : 0, plTop) + 10;
        // đỉnh khay lúc nằm yên (tính từ chiều cao + `bottom`): khay đang trượt đi/về khi tung chiêu thì db.top sai, nhân vật sẽ tụt xuống sau khay
        box.dockTop = db && db.height ? host.height - db.height - (parseFloat(getComputedStyle(dock).bottom) || 0) : host.height * .78;
        if (W) W.relayout(false);
    };
    const metrics = (w, h) => {
        if (arena && (arena.classList.contains('cine') || arena.classList.contains('ent'))) return { top: h * .07, bottom: h * .69 };
        return { top: Math.min(box.top || h * .15, h * .32), bottom: Math.min(h * .86, (box.dockTop || h * .78) - Math.max(10, h * .022)) };
    };
    let W = null;
    W = makeWorld(sceneEl, {
        stage: id, lesson: st.id, metrics, preset: story ? 'wide' : 'battle', lift: story ? 0 : 1,
        back: (g, t) => { bossLayer(g, t, 'back'); },
        over: (g, t) => { bossLayer(g, t, 'front'); drawCircles(g, t); drawPortal(g, t); },
        update: (dt, t) => { emitTrail(dt); wardStep(dt); chargeStep(dt, t); if (S.portal) S.portal.t += dt; },
        onReady: () => { S.ready = true; S.warmFrames = 2; if (S.pend) { const p = S.pend; S.pend = null; p.forEach(f => f()); } }
    });
    S.W = W;
    const outfit = outfitNow();
    const hero = W.actors.hero = new HeroActor(W, HX, 1, outfit, anchors.heroGender);
    const lumi = W.actors.lumi = new LumiActor(W, hero, lumiNow(st.id));
    const boss = W.actors.boss = new BossActor(W, id, BX);
    W.cstate.stage = st.id;
    W.cstate.released = anchors.released ? 1 : 0;
    if (anchors.released) { boss.defeated = true; boss.freed = 1; S.defeated = true; }
    if (story) { hero.visible = lumi.visible = boss.visible = false; W.cstate.show = 0; }
    // khay thẻ luôn vừa khung (≤ 24% chiều cao): nội dung cao quá thì thu nhỏ đều bằng zoom, không hiện thanh cuộn xấu
    const hostEl = dock && dock.querySelector('.host');
    let fitRaf = 0;
    const fitDock = () => {
        fitRaf = 0; if (!hostEl || !hostEl.isConnected) return;
        hostEl.style.setProperty('--fit', '1'); hostEl.classList.remove('b25-scroll');
        const avail = hostEl.clientHeight, need = hostEl.scrollHeight;
        if (avail > 24 && need > avail + 2) { const k = avail / need; hostEl.style.setProperty('--fit', Math.max(.66, k).toFixed(3)); if (k < .66) hostEl.classList.add('b25-scroll'); }
    };
    const queueFit = () => { if (!fitRaf) fitRaf = requestAnimationFrame(fitDock); };
    let fitMO = null; if (hostEl && window.MutationObserver) { fitMO = new MutationObserver(queueFit); fitMO.observe(hostEl, { childList: true, subtree: true, characterData: true }); }
    window.addEventListener('resize', queueFit);
    let ro = null, mo = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(measure); [dock, steleEl, hud, sceneEl].forEach(el => el && ro.observe(el)); }
    if (arena && window.MutationObserver) { mo = new MutationObserver(() => measure()); mo.observe(arena, { attributes: true, attributeFilter: ['class'] }); }
    requestAnimationFrame(measure);

    /* ---------- vệt bụi sao của quyền trượng (Tủ Đồ đổi kiểu) ---------- */
    const trailCols = TRAILS[outfit.trail] || TRAILS.stars, trailKind = outfit.trail === 'petals' ? 'petal' : outfit.trail === 'bubbles' ? 'bubble' : outfit.trail === 'rainbow' ? 'glow' : 'star';
    let castBoost = 0;
    const emitTrail = (dt) => {
        if (!hero.visible) return;
        castBoost = Math.max(0, castBoost - dt);
        const rate = (castBoost > 0 ? 40 : 4) * (W.low ? .35 : 1);
        if (Math.random() < dt * rate) { const p = hero.tipW; W.spawn({ kind: trailKind, x: p.x + (Math.random() - .5) * 20, y: p.y + (Math.random() - .5) * 20, vx: (Math.random() - .5) * 30, vy: 10 + Math.random() * 30, col: trailCols[(Math.random() * trailCols.length) | 0], size: trailKind === 'bubble' ? 5 : 5 + Math.random() * 3, life: .9 + Math.random() * .6 }); }
    };

    /* ---------- khiên Boss (đọc data-crack / .broken từ app.js) ---------- */
    const ward = { on: !anchors.released, crack: 0, broken: !!anchors.released, alpha: anchors.released ? 0 : 1, flash: 0, spin: 0 };
    const wardEl = anchors.wardEl;
    const readWard = () => {
        if (!wardEl) return;
        const c = +wardEl.dataset.crack || 0, br = wardEl.classList.contains('broken');
        if (br && !ward.broken) { ward.broken = true; shatterWard(); layerLost(); }
        else if (c > ward.crack && !ward.broken && S.ready) { ward.flash = 1; layerLost(); }
        ward.crack = c;
    };
    const layerLost = () => { W.joltIt(); W.label('Phá khiên!', 'break', 'boss'); };
    let wardMO = null; if (wardEl && window.MutationObserver) { wardMO = new MutationObserver(readWard); wardMO.observe(wardEl, { attributes: true, attributeFilter: ['data-crack', 'class'] }); readWard(); }
    const shatterWard = () => { sfx('shatter'); FXS.shatter(W, id, boss); W.flashIt('#F4FDFF', .4, .4); };
    const wardStep = (dt) => {
        ward.alpha = lerp(ward.alpha, ward.broken || !boss.visible ? 0 : 1, 1 - Math.exp(-dt * 7));
        ward.flash = Math.max(0, ward.flash - dt * 1.7);
        ward.spin += dt * (1 + boss.rage * 2.2);               // cuồng nộ: mọi quỹ đạo quay nhanh hơn
    };
    // lớp bám quanh Boss: cuồng nộ rồi tới khiên ('back' vẽ sau lưng, 'front' vòng ra trước)
    const bossState = {};
    const bossLayer = (g, t, layer) => {
        if (!boss.visible) return;
        const Z = Object.assign(bossState, { x: boss.x + boss.ox, y: boss.oy - boss.hover, h: boss.height(), hover: boss.hover, a: ward.alpha * boss.alpha, flash: ward.flash, crack: ward.crack, spin: ward.spin, rage: boss.rage });
        if (boss.rage > .02) FXS.rage(W, g, id, layer, Z, boss, t);
        if (Z.a > .02) FXS.shield(g, id, layer, Z, t);
    };

    /* ---------- vòng ma pháp trên sàn + cổng tinh tú ---------- */
    const circles = [];
    const magicCircle = (x, y, r, col, dur) => circles.push({ x, y, r, col, t: 0, dur });
    const drawCircles = (g, t) => {
        for (let i = circles.length - 1; i >= 0; i--) {
            const c = circles[i]; c.t += 1 / 60; const k = c.t / c.dur; if (k >= 1) { circles.splice(i, 1); continue; }
            const a = k < .15 ? k / .15 : k > .8 ? (1 - k) / .2 : 1;
            g.save(); g.globalAlpha = a; g.translate(c.x, c.y); g.scale(1, .26);
            glow(g, 0, 0, c.r * 1.3, c.col, .5, true);
            g.lineWidth = 6; g.strokeStyle = c.col; g.beginPath(); C(g, 0, 0, c.r); g.stroke(); g.lineWidth = 3; g.beginPath(); C(g, 0, 0, c.r * .78); g.stroke();
            g.rotate(t * 1.5); g.beginPath(); for (let j = 0; j < 6; j++) { const aa = j * TAU / 6; g[j ? 'lineTo' : 'moveTo'](Math.cos(aa) * c.r * .78, Math.sin(aa) * c.r * .78); } g.closePath(); g.stroke();
            for (let j = 0; j < 8; j++) { g.save(); g.rotate(j * TAU / 8); AR.glyph(g, ['x', '+', '²', '='][j % 4], 0, -c.r * .9, 30, '#FFFFFF', null); g.restore(); }
            g.restore();
        }
    };
    const drawPortal = (g, t) => {
        const p = S.portal; if (!p) return;
        const k = clamp(p.t / .7, 0, 1), x = p.x, y = -130, r = 120 * ease.back(k);
        glow(g, x, y, r * 2.2, '#9FE8FF', .6 * k, true); glow(g, x, y, r * 1.4, '#FFE58A', .5 * k);
        g.save(); g.globalAlpha = k; g.translate(x, y);
        g.beginPath(); E(g, 0, 0, r * .62, r); const gr = g.createRadialGradient(0, 0, 4, 0, 0, r); gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(.5, 'rgba(170,235,255,.85)'); gr.addColorStop(1, 'rgba(120,180,255,.2)'); g.fillStyle = gr; g.fill();
        g.lineWidth = 7; g.strokeStyle = '#FFD86B'; g.stroke();
        g.rotate(t * 1.2); for (let i = 0; i < 10; i++) { const a = i * TAU / 10; star4(g, Math.cos(a) * r * .74, Math.sin(a) * r * 1.12, 8, '#FFFFFF', .9, t * 3); }
        g.restore();
    };

    /* ---------- tiện ích hành động ---------- */
    const whenReady = (fn) => { if (S.ready) fn(); else (S.pend ||= []).push(fn); };
    const run = (actor, dur, fn) => {          // xếp hàng hành động của từng nhân vật, không bao giờ bỏ đòn
        if (S.dead) return false;
        const go = () => { actor.busyUntil = W.t + dur; try { fn(); } catch (e) { fail('action', e); } W.later(dur, () => { const nx = actor.queue.shift(); if (nx) nx(); }); };
        if (W.t < actor.busyUntil || actor.queue.length) { if (actor.queue.length < 3) actor.queue.push(() => whenReady(go)); return true; }
        whenReady(go); return true;
    };
    const tweenP = (obj, key, to, dur, ez, delay) => { let from = null; W.anim(dur, (k) => { if (from === null) from = obj[key]; obj[key] = lerp(from, to, (ez || ease.out)(k)); }, null, delay); };
    const fanPos = (i) => [hero.x + hero.ox - 105 + i * 78, i === 1 ? -405 : -372];
    const bossChest = () => [boss.x + boss.ox - 10, -boss.height() * .5 + boss.oy - boss.hover];
    const heroChest = () => [hero.x + hero.ox + 4, -130 + hero.oy];
    const heroReset = (d) => { tweenP(hero.p, 'armF', -.75, d || .4, ease.inOut); tweenP(hero.p, 'staffA', .32, d || .4); tweenP(hero.p, 'sq', 0, d || .4); tweenP(hero.p, 'lean', 0, d || .4); tweenP(hero, 'ox', 0, d || .4, ease.inOut); tweenP(hero, 'oy', 0, d || .4, ease.inOut); };
    const windup = (hold) => { hero.setExp('casting', 1.4); hero.setPose('cast', hold || .85); castBoost = 1; tweenP(hero.p, 'sq', .8, .2); tweenP(hero.p, 'armF', -.25, .2); tweenP(hero.p, 'staffA', .55, .2); };
    // bùng hạt sáng ở đầu trượng đúng lúc phóng phép
    const tipBurst = () => { const p = hero.tipW; W.burst(p.x, p.y, 24, { kind: 'star', cols: ['#8BF5FF', '#FFE58A', '#FFFFFF'], speed: 320, size: 9, life: .7 }); W.ring(p.x, p.y, { r0: 8, r1: 105, col: '#E8FDFF', lw: 6, dur: .42 }); };
    const swing = (d) => { tweenP(hero.p, 'sq', -.5, .12, ease.out, d); tweenP(hero.p, 'armF', -1.75, .14, ease.out, d); tweenP(hero.p, 'staffA', -.1, .14, ease.out, d); tweenP(hero.p, 'lean', .08, .14, ease.out, d); tweenP(hero, 'ox', 48, .16, ease.out, d); };
    // Lumi lao lên bắn tia trợ chiến (mạnh dần theo cấp tiến hoá)
    const lumiAssist = () => {
        if (!lumi.visible) return;
        lumi.exp = 'happy'; lumi.expT = 1.4;
        lumi.quickenFlaps(.7);
        tweenP(lumi, 'oy', -85, .22, ease.out); tweenP(lumi, 'oy', 0, .5, ease.inOut, .7);
        tweenP(lumi, 'ox', 190, .24, ease.out); tweenP(lumi, 'ox', 0, .55, ease.inOut, .65);      // vút lên trước trợ chiến
        W.later(.24, () => {
            const [tx, cy] = bossChest(), ty = id === 5 ? cy + 48 : cy, n = id === 5 ? 3 : lumi.level;      // đỉnh tháp: Lumi luôn bắn tia trợ chiến
            if (n >= 3) {
                const o = [lumi.x + lumi.ox, lumi.y + lumi.oy];
                const beam = { t: 0 };
                W.anim(.45, (k) => { beam.t = k; }, null);
                const prev = S.overBeam; S.overBeam = (g) => { if (beam.t >= 1) { S.overBeam = prev; return; } g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.sin(beam.t * Math.PI); g.beginPath(); g.moveTo(o[0], o[1]); g.lineTo(tx, ty); g.lineWidth = 16; g.strokeStyle = 'rgba(160,240,255,.7)'; g.lineCap = 'round'; g.stroke(); g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke(); g.restore(); };
                W.later(.2, () => W.burst(tx, ty, 18, { kind: 'star', cols: ['#FFFFFF', '#BFF3FF', '#FFE58A'], speed: 260, size: 8, life: .7 }));
            } else for (let i = 0; i < n; i++) W.later(i * .12, () => W.shoot({ x0: lumi.x + lumi.ox, y0: lumi.y + lumi.oy, x1: tx + (i ? -20 : 10), y1: ty + (i ? 30 : -10), arc: 90 + i * 40, dur: .42, size: 10, col: '#BFFFF0', col2: '#FFE58A', kind: 'star', onHit: (x, y) => W.burst(x, y, 10, { kind: 'star', cols: ['#FFFFFF', '#BFFFF0'], speed: 200, size: 7, life: .5 }) }));
        });
    };
    const impactFx = (x, y, big) => {
        boss.hitK = Math.max(boss.hitK, big ? 1 : .75);      // Boss rung + lóe sáng
        FXS.impact(W, id, x, y, big);
        if (big) { W.ring(x, 10, { r0: 40, r1: 420, flat: .24, col: FXS.SHARDS[id][0], lw: 10, dur: .8 }); W.shakeIt(.7); W.flashIt('#FFFDF0', .45, .45); } else W.shakeIt(.22);
        if (!ward.broken && ward.alpha > .1) { ward.flash = 1; W.burst(boss.x + boss.ox - 150, y, 9, { kind: 'shard', cols: FXS.SHARDS[id], speed: 300, size: 9, life: .8, ay: 400 }); }
    };

    /* ---------- 3 cấp chiêu của Học Trò ---------- */
    const playHeroBasic = (cb) => run(hero, 1.15, () => {
        windup(); swing(.2); sfx('heroBasic', 'cast');
        W.later(.3, () => { lumiAssist(); tipBurst(); FXS.cast(W, id, hero.tipW, bossChest(), (x, y) => { sfx('heroBasic', 'impact'); impactFx(x, y, false); cb && cb(); }); });
        W.later(.5, () => heroReset(.45)); W.later(.95, () => hero.setExp('happy', 1.2));
    });
    const playHeroSkill = (cb) => run(hero, 1.9, () => {
        windup(1.35); sfx('heroSkill', 'slash'); W.later(.4, tipBurst);
        const blades = [];
        for (let i = 0; i < 3; i++) blades.push({ a: -.6 + i * .6 });
        S.fan = { t: 0, list: blades }; W.anim(.35, (k) => { S.fan.t = k; });
        for (let i = 0; i < 3; i++) W.later(.42 + i * .26, () => {
            swing(0); blades[i].gone = true;
            const [hx2, hy2] = fanPos(i), [tx, ty] = bossChest();
            FXS.volley(W, id, { x: hx2, y: hy2 }, [tx, ty + (i - 1) * 40], i, (x, y) => { impactFx(x, y, i === 2); sfx('heroSkill', 'impact'); if (i === 2) { S.fan = null; cb && cb(); } });
            if (i === 0) lumiAssist();
        });
        W.later(1.35, () => heroReset(.45)); W.later(1.6, () => hero.setExp('happy', 1.3));
    });
    const ultBanner = (text, cls) => {
        if (!arena) return;
        const b = document.createElement('div'); b.className = 'ult-ban' + (cls ? ' ' + cls : '');
        b.innerHTML = '<i class="ub-line"></i><b></b><i class="ub-line"></i>'; b.querySelector('b').textContent = text;
        arena.appendChild(b); setTimeout(() => b.classList.add('out'), 1100); setTimeout(() => b.remove(), 1500);
    };
    const playHeroUltimate = (cb) => run(hero, 3.1, () => {
        windup(2.5); sfx('heroUlt', 'charge'); ultBanner('TUYỆT KỸ • ĐẠI SỐ TINH HÀ'); W.later(.45, tipBurst);
        tweenP(hero, 'oy', -46, .6, ease.out); tweenP(hero.p, 'armF', -2.7, .5, ease.out, .1); tweenP(hero.p, 'staffA', 0, .5, ease.out, .1);
        const [tx] = bossChest(); magicCircle(boss.x, 6, 230, '#FFE58A', 2.4);
        W.later(.5, () => { W.flashIt('#FFF6D8', .35, .5); lumiAssist(); });
        for (let i = 0; i < 6; i++) W.later(.85 + i * .16, () => { const x0 = tx - 380 + Math.random() * 200, y0 = -980; W.shoot({ x0, y0, x1: boss.x + (Math.random() - .5) * 160, y1: -100 - Math.random() * 180, arc: -40, dur: .36, size: 15, col: i % 2 ? '#FFE58A' : '#9FE8FF', col2: '#FFFFFF', kind: 'star', ease: ease.in, onHit: (x, y) => impactFx(x, y, false) }); });
        W.later(1.95, () => sfx('heroUlt', 'silence'));
        W.later(2.05, () => { const [bx, by] = bossChest(); W.shoot({ x0: bx - 160, y0: -1100, x1: bx, y1: by, arc: -60, dur: .32, size: 34, col: '#FFE58A', col2: '#FFFFFF', kind: 'star', ease: ease.in, onHit: (x, y) => { sfx('heroUlt', 'impact'); impactFx(x, y, true); W.burst(x, y, 30, { kind: 'heart', cols: ['#FFB3D1', '#FFE58A'], speed: 300, size: 12, life: 1.1 }); cb && cb(); } }); });
        W.later(2.5, () => heroReset(.55)); W.later(2.7, () => hero.setExp('happy', 1.6));
    });
    // Tuyệt kỹ hợp lực (HS bấm nút): nền dịu tối 0,25s, Học Trò giơ trượng, Lumi vút lên bắn chùm sao băng cầu vồng
    const RAINBOW = ['#FF7A7A', '#FFB45A', '#FFE86A', '#7EE07A', '#6FC8FF', '#B78CFF'];
    const playCoopUlt = (cb) => run(hero, 3, () => {
        windup(2.4); sfx('coopUlt'); ultBanner('TUYỆT KỸ • SAO BĂNG CẦU VỒNG', 'coop');
        W.anim(.25, (k) => { W.dim = k; });
        tweenP(hero.p, 'armF', -2.4, .35, ease.out, .1); tweenP(hero.p, 'staffA', 0, .35, ease.out, .1);
        lumi.exp = 'happy'; lumi.expT = 2.8;
        W.later(.2, () => lumi.quickenFlaps(2));
        tweenP(lumi, 'oy', -175, .45, ease.back, .2); tweenP(lumi, 'ox', 175, .45, ease.out, .2);
        magicCircle(hero.x + 20, 6, 150, '#FFE58A', 2.1); W.later(.35, tipBurst);
        const from = () => [lumi.x + lumi.ox, lumi.y + lumi.oy];
        // dải cầu vồng nối Lumi -> Boss
        const rb = { t: 0 };
        W.later(.75, () => {
            W.anim(1.15, (k) => { rb.t = k; });
            const prev = S.overBeam;
            S.overBeam = (g) => {
                if (rb.t >= 1) { S.overBeam = prev; return; }
                const [ox, oy] = from(), [tx, ty] = bossChest(), a = Math.min(1, Math.sin(rb.t * Math.PI) * 1.5), grow = Math.min(1, rb.t * 3.2);
                g.save(); g.lineCap = 'round'; g.globalAlpha = a * .85;
                RAINBOW.forEach((c, i) => { const off = (i - 2.5) * 9; g.beginPath(); g.moveTo(ox, oy + off * .35); g.quadraticCurveTo((ox + tx) / 2, Math.min(oy, ty) - 90 + off, lerp(ox, tx, grow), lerp(oy + off * .35, ty + off * .6, grow)); g.lineWidth = 8; g.strokeStyle = c; g.stroke(); });
                g.restore();
            };
        });
        for (let i = 0; i < 12; i++) W.later(.8 + i * .085, () => {
            const [ox, oy] = from(), [tx, ty] = bossChest(), c = RAINBOW[i % 6], s = i % 3 ? { x: ox, y: oy } : hero.tipW;
            W.shoot({ x0: s.x, y0: s.y, x1: tx + (Math.random() - .5) * 130, y1: ty + (Math.random() - .5) * 150, arc: 80 + Math.random() * 230, dur: .5, size: 13 + Math.random() * 6, col: c, col2: '#FFFFFF', kind: 'star', ease: ease.in, onHit: (x, y) => { boss.hitK = Math.max(boss.hitK, .7); W.burst(x, y, 8, { kind: 'star', cols: [c, '#FFFFFF'], speed: 230, size: 8, life: .55 }); W.shakeIt(.18); } });
        });
        W.later(1.95, () => {
            const [tx, ty] = bossChest();
            impactFx(tx, ty, true); sfx('heroUlt', 'impact');
            W.burst(tx, ty, 54, { kind: 'star', cols: RAINBOW, speed: 560, size: 12, life: 1.2 });
            for (let i = 0; i < 3; i++) W.ring(tx, ty, { r0: 30, r1: 240 + i * 90, col: RAINBOW[i * 2], lw: 11 - i * 2, dur: .65 + i * .15 });
            boss.dizzy = .9; cb && cb();
        });
        W.later(2.2, () => { W.anim(.45, (k) => { W.dim = 1 - k; }); tweenP(lumi, 'oy', 0, .6, ease.inOut); tweenP(lumi, 'ox', 0, .6, ease.inOut); heroReset(.55); });
        W.later(2.5, () => hero.setExp('happy', 1.6));
    });
    const playHeroHit = () => run(hero, .1, () => {
        if (W.t < (S.knockUntil || 0)) return;      // đang bị chiêu cuối đánh bật: giữ nguyên cú bật lùi
        hero.setExp('surprised', 1); hero.setPose('hit', .65); hero.sweat = 1.2;
        tweenP(hero, 'ox', -34, .16, ease.out); tweenP(hero.p, 'lean', -.1, .16); tweenP(hero.p, 'sq', .5, .12);
        hero.p.walk = .6; W.later(.35, () => { hero.p.walk = 0; });
        W.later(.2, () => { tweenP(hero, 'ox', 0, .5, ease.inOut); tweenP(hero.p, 'lean', 0, .5); tweenP(hero.p, 'sq', 0, .4); });
        const [x, y] = heroChest(); W.burst(x, y, 12, { kind: 'star', cols: ['#FFFFFF', '#FFD0E0'], speed: 220, size: 7, life: .5 });
    });

    /* ---------- chiêu của 5 Boss ---------- */
    const bossWind = (d) => { tweenP(boss.p, 'sq', .7, d || .25); tweenP(boss.p, 'atk', 1, d || .25); };
    const bossBack = (d, delay) => { tweenP(boss.p, 'sq', 0, d || .4, ease.out, delay); tweenP(boss.p, 'atk', 0, d || .4, ease.out, delay); };
    const shieldPulse = () => {          // khiên lóe sáng + sóng phản chấn trên mặt sàn
        if (!ward.broken) ward.flash = 1;
        W.ring(boss.x, 10, { r0: 60, r1: 520, flat: .24, col: FXS.SHARDS[id][0], lw: 7, dur: .7, a: .85 });
    };
    const hitHero = (cb, big) => { const [x, y] = heroChest(); W.burst(x, y, big ? 30 : 14, { kind: 'star', cols: ['#FFFFFF', '#FFE0EC', '#FFE58A'], speed: big ? 420 : 260, size: big ? 10 : 7, life: .6 }); W.ring(x, y, { r0: 10, r1: big ? 200 : 120, col: '#FFFFFF', lw: 5, dur: .4 }); W.shakeIt(big ? .6 : .25); sfx('impactThud', !!big); cb && cb(); };
    const BASIC = {
        1: (cb) => { bossWind(.3); const h = boss.p.hand; W.later(.3, () => { const dx = (heroChest()[0] - (boss.x - 142)), dy = 10; let from = { x: 0, y: 0 }; W.anim(.32, (k) => { const e = ease.in(k); h.x = -dx * e; h.y = dy * e - Math.sin(k * Math.PI) * 80; }, () => { hitHero(cb); W.anim(.5, (k) => { const e = ease.out(k); h.x = -dx * (1 - e); h.y = dy * (1 - e); }); }); }); bossBack(.4, .9); },
        2: (cb) => { bossWind(.3); W.later(.32, () => { for (let i = 0; i < 3; i++) W.later(i * .1, () => { const [hx, hy] = heroChest(); W.shoot({ x0: boss.x - 150, y0: -330, x1: hx, y1: hy + (i - 1) * 24, arc: 120 + i * 50, dur: .45, size: 13, col: '#D8B4FE', col2: '#FFE58A', kind: 'star', onHit: () => { if (i === 2) hitHero(cb); } }); }); }); bossBack(.4, .95); },
        3: (cb) => { bossWind(.3); W.later(.32, () => { const s = { x: boss.x - 80, t: 0 }; S.wave = s; W.anim(.42, (k) => { s.x = lerp(boss.x - 80, hero.x + 30, ease.in(k)); s.t = k; }, () => { S.wave = null; hitHero(cb); }); }); bossBack(.4, .9); },
        4: (cb) => { bossWind(.35); W.later(.36, () => { W.shakeIt(.3); W.burst(boss.x - 120, 0, 18, { kind: 'star', cols: ['#FFE27A', '#FFB84A', '#FFFFFF'], speed: 300, size: 8, life: .6, up: 200 }); for (let i = 0; i < 4; i++) W.later(i * .07, () => W.ring(lerp(boss.x - 120, hero.x, i / 3), 8, { r0: 10, r1: 90, flat: .3, col: '#FFC46B', lw: 7, dur: .35 })); W.later(.3, () => hitHero(cb)); }); bossBack(.4, .9); },
        5: (cb) => { bossWind(.3); W.later(.3, () => { const [hx, hy] = heroChest(); W.shoot({ x0: boss.x - 70, y0: -520, x1: hx, y1: hy, arc: 80, dur: .45, size: 16, col: AR.GEMS[(Math.random() * 4) | 0], col2: '#E9B8FF', kind: 'star', onHit: () => hitHero(cb) }); }); bossBack(.4, .95); }
    };
    const playBossBasicAttack = (cb) => run(boss, 1.35, () => { shieldPulse(); sfx('bossAttack', id); BASIC[id](cb); });
    /* ---------- CHIÊU CUỐI: tối sầm → chớp sáng + băng tên → đòn riêng từng ải → rung mạnh, Học Trò bật lùi ---------- */
    const bossCutin = (text) => {
        if (!arena) return;
        arena.querySelectorAll(':scope > .boss-cutin').forEach(e => e.remove());
        const b = document.createElement('div'); b.className = 'boss-cutin s' + id; b.setAttribute('role', 'status');
        b.innerHTML = '<div class="bc-band"><small></small><b></b></div>';
        b.querySelector('small').textContent = (st.boss || 'Boss') + ' • CHIÊU CUỐI'; b.querySelector('b').textContent = text;
        arena.appendChild(b); setTimeout(() => b.remove(), 1250);
    };
    // rung cả màn hình 12px, giảm dần trong 0,45 s (phóng nhẹ 3,5% để không lộ mép)
    const quake = () => {
        if (reducedMotion() || !W.cv.animate) return;
        const N = 15, frames = [];
        for (let i = 0; i <= N; i++) { const a = 12 * (1 - i / N); frames.push({ translate: (i % 2 ? -a : a).toFixed(1) + 'px ' + (i % 4 < 2 ? a * .75 : -a * .75).toFixed(1) + 'px', scale: i === N ? '1' : '1.035' }); }
        W.cv.animate(frames, { duration: 450 });
        [hud, steleEl].forEach(el => el && el.animate(frames.map(f => ({ translate: f.translate })), { duration: 450, composite: 'add' }));
    };
    const ultImpact = (cb) => {
        S.knockUntil = W.t + .85;
        const [x, y] = heroChest();
        quake(); W.flashIt('#FF2A44', .42, .5); sfx('bossBoom', id);
        W.burst(x, y, 36, { kind: 'star', cols: ['#FFFFFF', '#FF8AA0', '#FFE58A'], speed: 520, size: 12, life: .75 });
        W.burst(x, y, 18, { kind: 'shard', cols: FXS.SHARDS[id], speed: 460, size: 11, life: .9, ay: 520 });
        W.ring(x, y, { r0: 20, r1: 260, col: '#FFFFFF', lw: 11, dur: .45 }); W.ring(x, 10, { r0: 30, r1: 420, flat: .24, col: '#FF5C70', lw: 12, dur: .65 });
        hero.setExp('surprised', 1.3); hero.setPose('hit', .95); hero.sweat = 1.5;
        tweenP(hero, 'ox', -105, .17, ease.out); tweenP(hero, 'oy', -42, .14, ease.out); tweenP(hero, 'oy', 0, .2, ease.in, .14); tweenP(hero.p, 'lean', -.18, .15); tweenP(hero.p, 'sq', .6, .12, ease.out, .32);
        W.later(.6, () => { tweenP(hero, 'ox', 0, .5, ease.inOut); tweenP(hero.p, 'lean', 0, .4); tweenP(hero.p, 'sq', 0, .4); });
        cb && cb();
    };
    // sự kiện đi kèm (hạt, vòng sóng) của từng chiêu; phần hình lớn vẽ trong ULT_DRAW
    const ULT_CAST = {
        1: () => { for (let i = 0; i < 8; i++) W.later(.1 + i * .08, () => { const x = lerp(boss.x - 150, hero.x - 20, i / 7); W.shakeIt(.35 + i * .05); W.burst(x, 0, 8, { kind: 'shard', cols: ['#6FF5DE', '#5BE8A8', '#FFFFFF'], speed: 330, size: 9, life: .7, ay: 600, up: 260 }); W.ring(x, 10, { r0: 10, r1: 110, flat: .28, col: '#6FF5DE', lw: 7, dur: .35 }); }); },
        2: () => { for (let i = 0; i < 16; i++) W.later(.1 + i * .045, () => { const x = lerp(boss.x - 150, hero.x, i / 15); W.spawn({ kind: 'page', x: x + (Math.random() - .5) * 200, y: -60 - Math.random() * 320, vx: -260 - Math.random() * 240, vy: (Math.random() - .5) * 220, vr: (Math.random() - .5) * 14, size: 11 + Math.random() * 8, life: .85 }); }); },
        3: () => { [.34, .52, .7].forEach((d, i) => W.later(d, () => { W.shakeIt(.45); W.burst(hero.x + (i - 1) * 90, -90, 14, { kind: 'star', cols: ['#FFFFFF', '#9FF3FF', '#FFB3F0'], speed: 340, size: 9, life: .55 }); })); },
        4: () => { W.later(.26, () => { W.shakeIt(.9); sfx('impactThud', true); W.burst(boss.x - 170, 0, 40, { kind: 'spark', cols: ['#FFE27A', '#FF8A2A', '#FF3B1F'], speed: 640, size: 11, life: .8, ay: 700, up: 330 }); }); for (let i = 0; i < 6; i++) W.later(.32 + i * .075, () => { const x = lerp(boss.x - 190, hero.x, i / 5); W.burst(x, 0, 12, { kind: 'spark', cols: ['#FFE27A', '#FFB84A', '#FF5A1F'], speed: 420, size: 8, life: .65, ay: 800, up: 380 }); W.spawn({ kind: 'steam', x, y: -20, vy: -70, size: 22, grow: 2.2, life: .8 }); }); W.later(ULT_HIT, () => W.burst(hero.x, -60, 70, { kind: 'spark', cols: ['#FFF3B0', '#FFC23A', '#FF4A1A'], speed: 900, size: 12, life: .9, ay: 650 })); },
        5: () => { W.later(.45, () => W.shakeIt(.5)); W.later(ULT_HIT, () => W.burst(hero.x, -120, 44, { kind: 'star', cols: ['#FFE58A', '#D8B4FE', '#FFFFFF'], speed: 600, size: 12, life: .9 })); }
    };
    const playBossUltimate = (cb) => {
        const seq = charge.seq;
        return run(boss, 1.6, () => {
            if (charge.seq === seq) setCharge(false);      // (HS sai thêm trong lúc chờ thì Boss vẫn giữ trạng thái tụ lực mới)
            boss.rageGoal = 1;
            bossCutin(BOSS_ULT_NAME[id]); sfx('bossUltCast', id); bossWind(.2);
            W.anim(.13, (k) => { W.dim = k; });
            if (!reducedMotion()) W.later(.13, () => W.flashIt('#FFFFFF', .85, .22));
            const fx = { k: 0 }; S.ultFx = fx; W.anim(ULT_DUR, (k) => { fx.k = k; }, () => { if (S.ultFx === fx) S.ultFx = null; });
            ULT_CAST[id]();
            W.later(ULT_HIT, () => ultImpact(cb));
            W.later(ULT_DUR, () => { boss.rageGoal = charge.on ? 1 : 0; W.anim(.3, (k) => { W.dim = 1 - k; }); });
            bossBack(.4, .95);
        });
    };

    /* ---- hình lớn của 5 chiêu cuối; k = 0..1 trong ULT_DUR giây ---- */
    const seg = (k, a, b) => clamp((k - a) / (b - a), 0, 1);
    const jag = (i, n) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v) - .5; };      // "ngẫu nhiên" cố định theo chỉ số
    const path = (g, pts) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); };
    const stroke = (g, w, col) => { g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
    const crystal = (g, x, h, w, lean, c1, c2) => {
        g.save(); g.translate(x, 16); g.rotate(lean);
        glow(g, 0, -h * .35, w * 2.4, c1, .55);
        path(g, [[-w, 0], [-w * .75, -h * .72], [0, -h], [0, 0]]); g.closePath(); g.fillStyle = c1; g.fill();
        path(g, [[0, 0], [0, -h], [w * .75, -h * .72], [w, 0]]); g.closePath(); g.fillStyle = c2; g.fill();
        path(g, [[-w, 0], [-w * .75, -h * .72], [0, -h], [w * .75, -h * .72], [w, 0]]); stroke(g, 4, '#0B4A44');
        path(g, [[-w * .45, -h * .1], [-w * .34, -h * .68], [0, -h * .93]]); stroke(g, 5, 'rgba(255,255,255,.85)');
        g.restore();
    };
    const ULT_DRAW = {
        // 1 · đất nứt sáng + hàng cột tinh thể khổng lồ trồi liên tiếp tới Học Trò
        1: (g, k) => {
            const from = boss.x - 90, to = hero.x - 60, fade = 1 - seg(k, .88, 1), run1 = seg(k, 0, .6);
            g.globalAlpha = fade; g.lineCap = 'round'; g.lineJoin = 'round';
            for (let c = 0; c < 3; c++) {
                const pts = []; for (let i = 0; i <= 18; i++) { const u = i / 18; if (u > run1) break; pts.push([lerp(from, to - 90, u), 14 + (c - 1) * 22 * u * 1.6 + jag(i, c + 1) * 22]); }
                if (pts.length > 1) { path(g, pts); stroke(g, 20 - c * 3, 'rgba(60,255,210,.38)'); stroke(g, 8, '#4DF0CC'); stroke(g, 3, '#F2FFFB'); }
            }
            for (let i = 0; i < 8; i++) {
                const up = seg(k, .08 + i * .072, .2 + i * .072); if (up <= 0) continue;
                const x = lerp(boss.x - 150, hero.x - 20, i / 7), h = (150 + i * 32) * ease.back(up) * (1 - seg(k, .9, 1) * .6);
                crystal(g, x - 34, h * .55, 20, -.24, '#5BE8A8', '#2FB48C');
                crystal(g, x, h, 38 + i * 2, jag(i, 4) * .22, '#8CFFE6', '#34C9B4');
                crystal(g, x + 36, h * .45, 17, .28, '#6FF5DE', '#2AA79A');
            }
        },
        // 2 · lốc xoáy tím đậm quét sang trái, sét giáng và trang sách cuốn quanh
        2: (g, k, t) => {
            const move = ease.inOut(seg(k, .05, .72)), x = lerp(boss.x - 120, hero.x, move), a = Math.min(1, seg(k, 0, .15) * 1) * (1 - seg(k, .86, 1));
            g.globalAlpha = a; glow(g, x, -230, 380, '#6D28D9', .75);
            for (let i = 0; i < 15; i++) {
                const u = i / 14, y = 10 - u * 520, rx = 40 + u * u * 230 + Math.sin(t * 11 + i) * 14, off = Math.sin(t * 8 + i * .7) * (14 + u * 30);
                g.beginPath(); E(g, x + off, y, rx, 20 + u * 22); g.fillStyle = i % 2 ? 'rgba(76,29,149,.6)' : 'rgba(124,58,237,.5)'; g.fill();
                g.beginPath(); g.ellipse(x + off, y, rx, 20 + u * 22, 0, t * 9 + i, t * 9 + i + 2.4); stroke(g, 6, i % 3 ? '#C4A1FF' : '#F3E8FF');
            }
            const n = Math.floor(t * 16);
            g.lineJoin = 'round';
            for (let b = 0; b < 4; b++) {
                if (jag(b, n) < -.2) continue;
                const bx = x + (b - 1.5) * 120 + jag(b, n + 3) * 90, pts = [[bx + jag(b, n + 7) * 160, -720]];
                for (let i = 1; i <= 7; i++) pts.push([bx + jag(i, n * 7 + b) * 90, -720 + i * 105]);
                path(g, pts); stroke(g, 22, 'rgba(147,51,234,.55)'); stroke(g, 9, '#D8B4FE'); stroke(g, 3, '#FFFFFF');
            }
            for (let i = 0; i < 18; i++) {
                const u = (i % 9) / 9 + .05, an = t * (7 - u * 3) + i * 2.2, rx = 80 + u * u * 270;
                g.save(); g.translate(x + Math.cos(an) * rx, 0 - u * 500 + Math.sin(an) * 34); g.rotate(an * 1.7); g.scale(1, .5 + Math.abs(Math.sin(an * 2)) * .5);
                g.fillStyle = '#FFF9E8'; g.fillRect(-15, -19, 30, 38); g.strokeStyle = '#6D28D9'; g.lineWidth = 2.5; g.strokeRect(-15, -19, 30, 38);
                g.fillStyle = '#9F7AEA'; for (let j = 0; j < 4; j++) g.fillRect(-9, -12 + j * 7, 18, 2.5);
                g.restore();
            }
        },
        // 3 · ba chùm laser lăng kính quét chéo toàn màn hình (vẽ theo toạ độ màn hình)
        3: (g, k) => {
            const Wd = W.W, Hd = W.H, [bx, by] = W.toScreen(boss.x - 60, -boss.height() * .8), [hx, hy] = W.toScreen(hero.x, -120);
            g.setTransform(W.dpr, 0, 0, W.dpr, 0, 0); g.lineCap = 'round';
            const SRC = [[bx, Math.max(40, by - 70)], [bx + 90, by + 20], [bx - 130, Math.max(30, by - 120)]];
            const SWEEP = [[[Wd * .45, -80], [-80, Hd * 1.05]], [[-80, Hd * .12], [Wd * .55, Hd * 1.1]], [[-80, Hd * .95], [Wd * .2, -80]]];
            const COLS = ['#22E4FF', '#FF4FD8', '#FFD23A'];
            for (let i = 0; i < 3; i++) {
                const on = seg(k, .12 + i * .09, .22 + i * .09) * (1 - seg(k, .86, 1)); if (on <= 0) continue;
                const u = ease.inOut(seg(k, .14 + i * .09, .82 + i * .06)), [p0, p1] = SWEEP[i], [ox, oy] = SRC[i];
                // quét từ p0 qua người Học Trò rồi tới p1
                const m = u < .6 ? u / .6 : (u - .6) / .4, a = u < .6 ? p0 : [hx, hy], z = u < .6 ? [hx, hy] : p1;
                const tx = lerp(a[0], z[0], m), ty = lerp(a[1], z[1], m), ex = ox + (tx - ox) * 1.7, ey = oy + (ty - oy) * 1.7, wk = Math.max(.6, Wd / 1366) * on;
                g.globalAlpha = on; path(g, [[ox, oy], [ex, ey]]);
                stroke(g, 92 * wk, rgba(COLS[i], .28)); stroke(g, 46 * wk, rgba(COLS[i], .75)); stroke(g, 17 * wk, '#FFFFFF');
                glow(g, ox, oy, 80, COLS[i], 1); glow(g, tx, ty, 100 * wk + 20, COLS[i], .9); star4(g, tx, ty, 34 * wk, '#FFFFFF', on, k * 18 + i);
                g.save(); g.translate(ox, oy); g.rotate(k * 7 + i); g.beginPath(); for (let j = 0; j < 3; j++) { const an = j * TAU / 3; g[j ? 'lineTo' : 'moveTo'](Math.cos(an) * 34, Math.sin(an) * 34); } g.closePath(); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill(); stroke(g, 5, COLS[i]); g.restore();
            }
            g.globalAlpha = 1;
        },
        // 4 · búa giả kim nện xuống, sóng dung nham vàng–đỏ quét mặt sàn rồi nổ tung
        4: (g, k, t) => {
            const fade = 1 - seg(k, .86, 1), x0 = boss.x - 170;
            if (k < .5) {
                const fall = ease.in(seg(k, .02, .24));
                g.save(); g.globalAlpha = 1 - seg(k, .36, .5); g.translate(x0 + 150, -150); g.rotate(lerp(.9, -1.15, fall));
                g.fillStyle = '#7A4A24'; g.fillRect(-190, -15, 200, 30); glow(g, -215, 0, 170, '#FF8A2A', .8);
                g.beginPath(); AR.RR(g, -290, -95, 130, 190, 26); const hg = g.createLinearGradient(-290, -95, -160, 95); hg.addColorStop(0, '#FFE7A0'); hg.addColorStop(.45, '#E8892E'); hg.addColorStop(1, '#8A2E12'); g.fillStyle = hg; g.fill(); stroke(g, 8, '#4A1606');
                g.restore();
            }
            const w = ease.out(seg(k, .24, .78)); if (w <= 0) return;
            const front = lerp(x0, hero.x - 130, w);
            g.globalAlpha = fade;
            // ba lớp lưỡi lửa uốn cong (đỏ ngoài, cam giữa, vàng trong), cao dần về đầu sóng
            const rise = Math.sin(seg(k, .24, .5) * Math.PI / 2);
            [[1, '#C4161C', 'rgba(255,70,20,.9)', 230], [.74, '#FF5A0F', '#FF9A1F', 175], [.46, '#FFB41F', '#FFF0A0', 120]].forEach(([s, top, bottom, hgt], layer) => {
                const N = 11, xa = x0 + 90, xb = front - 70 * s, step = (xb - xa) / N;
                g.beginPath(); g.moveTo(xa, 40);
                for (let i = 0; i < N; i++) {
                    const u = (i + 1) / N, crest = (.2 + .8 * u * u) * hgt * rise * (.8 + .4 * Math.abs(Math.sin(t * 13 + i * 2.3 + layer * 1.9)));
                    const x = xa + step * i, tipX = x + step * (1.05 + .3 * Math.sin(t * 9 + i + layer)), tipY = 24 - crest;
                    g.quadraticCurveTo(x + step * .2, tipY + crest * .38, tipX, tipY);
                    g.quadraticCurveTo(x + step * .65, tipY + crest * .5, x + step, 24 - crest * .36);
                }
                g.quadraticCurveTo(xb + step * .9, -20, xb + 30, 40); g.closePath();
                const lg = g.createLinearGradient(0, -hgt, 0, 40); lg.addColorStop(0, top); lg.addColorStop(1, bottom);
                g.fillStyle = lg; g.fill(); if (!layer) stroke(g, 5, '#FFB84A');
            });
            glow(g, front, -60, 250, '#FF9A2A', .9); glow(g, lerp(x0, front, .55), 6, 150, '#FFE15A', .8);
            const boom = seg(k, .64, .9);
            if (boom > 0) {
                const r = 60 + ease.out(boom) * 300; g.globalAlpha = (1 - boom * .85) * fade;
                const rg = g.createRadialGradient(hero.x, -70, 0, hero.x, -70, r); rg.addColorStop(0, '#FFFFFF'); rg.addColorStop(.3, '#FFE15A'); rg.addColorStop(.68, 'rgba(255,90,20,.8)'); rg.addColorStop(1, 'rgba(190,20,10,0)');
                g.fillStyle = rg; g.beginPath(); C(g, hero.x, -70, r); g.fill();
                g.lineCap = 'round'; for (let i = 0; i < 16; i++) { const an = i * TAU / 16 + jag(i, 9); path(g, [[hero.x + Math.cos(an) * r * .55, -70 + Math.sin(an) * r * .55], [hero.x + Math.cos(an) * r * 1.35, -70 + Math.sin(an) * r * 1.35]]); stroke(g, 9, i % 2 ? '#FFE15A' : '#FF6A1A'); }
            }
        },
        // 5 · nhật thực đen–tím–vàng phình to, 4 viên ngọc dồn lực rồi bắn chùm tia khổng lồ
        5: (g, k, t) => {
            const grow = ease.back(seg(k, 0, .42)), fade = 1 - seg(k, .88, 1), x = (hero.x + boss.x) / 2 + 60, y = -400, r = 125 * grow;
            if (r <= 1) return;
            g.globalAlpha = fade; glow(g, x, y, r * 3, '#7C3AED', .85); glow(g, x, y, r * 1.9, '#FFD23A', .7);
            g.lineCap = 'round';
            for (let i = 0; i < 18; i++) { const an = t * 1.4 + i * TAU / 18, len = r * (1.5 + Math.abs(Math.sin(t * 9 + i * 2.1)) * .6); path(g, [[x + Math.cos(an) * r * 1.08, y + Math.sin(an) * r * 1.08], [x + Math.cos(an) * len, y + Math.sin(an) * len]]); stroke(g, i % 2 ? 11 : 6, i % 2 ? '#FFD86B' : '#C084FC'); }
            const gems = [0, 1, 2, 3].map(i => { const an = t * 5 + i * TAU / 4, d = r * 2.1 * (1 - seg(k, .38, .62) * .42); return [x + Math.cos(an) * d, y + Math.sin(an) * d * .6]; });
            const feed = seg(k, .24, .42);
            gems.forEach((p, i) => { if (feed > 0) { path(g, [p, [lerp(p[0], x, feed), lerp(p[1], y, feed)]]); stroke(g, 17, rgba(AR.GEMS[i], .55)); stroke(g, 5, '#FFFFFF'); } glow(g, p[0], p[1], 54, AR.GEMS[i], 1); AR.dot(g, p[0], p[1], 17, AR.GEMS[i]); AR.dot(g, p[0] - 5, p[1] - 5, 5, '#FFFFFF'); });
            const beam = ease.out(seg(k, .5, .66));
            if (beam > 0) {
                const tx = lerp(x, hero.x, beam), ty = lerp(y, -90, beam), wob = 1 + Math.sin(t * 60) * .07;
                path(g, [[x, y], [tx, ty]]); stroke(g, 190 * wob, 'rgba(124,58,237,.45)'); stroke(g, 122 * wob, 'rgba(192,132,252,.82)'); stroke(g, 70 * wob, '#FFD86B'); stroke(g, 30 * wob, '#FFFFFF');
                glow(g, tx, ty, 220 * beam, '#FFE58A', .95);
            }
            g.beginPath(); C(g, x, y, r); g.fillStyle = '#0B0618'; g.fill(); stroke(g, 13, '#FFD86B');
            g.beginPath(); C(g, x, y, r * .84); stroke(g, 6, '#9333EA');
            AR.glyph(g, '0', x, y, r * 1.05, '#FFE58A', '#4C1D95');
        }
    };
    const playBossHit = () => run(boss, .1, () => {
        boss.dizzy = .55; boss.hitK = Math.max(boss.hitK, .9); tweenP(boss, 'ox', 46, .14, ease.out); tweenP(boss.p, 'sq', -.4, .12);
        W.later(.18, () => { tweenP(boss, 'ox', 0, .55, ease.inOut); tweenP(boss.p, 'sq', 0, .4); });
    });
    /* ---------- TỤ LỰC: viền cảnh báo đỏ–tím, nền tối đi, Boss phóng 1,07× rung lên, năng lượng bị hút vào người Boss ---------- */
    const charge = { on: false, k: 0, seq: 0, motes: [], vig: null };
    const newMote = (p) => {          // điểm xuất phát rải khắp màn hình, ưu tiên vùng sát mép
        const edge = (v) => v < .5 ? v * v * 2 : 1 - (1 - v) * (1 - v) * 2;
        return { p: p || 0, x: edge(Math.random()), y: edge(Math.random()), sp: .6 + Math.random() * .55, sw: (1.5 + Math.random() * 1.5), size: 3 + Math.random() * 4, col: CHARGE_COLS[(Math.random() * CHARGE_COLS.length) | 0] };
    };
    const setCharge = (on) => {
        if (on) charge.seq++;
        if (on === charge.on) return;
        charge.on = on;
        if (on) charge.motes = Array.from({ length: W.low ? 25 : 32 }, () => newMote(Math.random()));
        try { window.SFX?.rumble?.(on); } catch (e) { /* âm thanh không được làm hỏng hình */ }
    };
    const chargeStep = (dt, t) => {
        charge.k = lerp(charge.k, charge.on ? 1 : 0, 1 - Math.exp(-dt * (charge.on ? 5 : 9)));
        const k = charge.k < .005 ? 0 : charge.k, shaky = reducedMotion() ? 0 : k;
        W.gloom = k; boss.scale = 1 + .07 * k;
        boss.jx = Math.sin(t * 53) * 3.4 * shaky; boss.jy = Math.cos(t * 67) * 2.2 * shaky;
        if (k) charge.motes.forEach((m) => { m.p += dt * m.sp; if (m.p >= 1) { if (charge.on) Object.assign(m, newMote(0)); else m.p = 1; } });
    };
    const vignette = () => {          // vẽ một lần vào canvas phụ rồi phóng to mỗi khung
        if (charge.vig) return charge.vig;
        const c = document.createElement('canvas'); c.width = 320; c.height = 180;
        const v = c.getContext('2d');
        [[0, 0, '150,6,40'], [320, 0, '92,12,138'], [0, 180, '92,12,138'], [320, 180, '150,6,40']].forEach(([x, y, rgb]) => { const gr = v.createRadialGradient(x, y, 0, x, y, 190); gr.addColorStop(0, 'rgba(' + rgb + ',.96)'); gr.addColorStop(.45, 'rgba(' + rgb + ',.55)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)'); v.fillStyle = gr; v.fillRect(0, 0, 320, 180); });
        v.save(); v.translate(160, 90); v.scale(160, 90);
        const e = v.createRadialGradient(0, 0, .62, 0, 0, 1.32); e.addColorStop(0, 'rgba(40,0,34,0)'); e.addColorStop(1, 'rgba(40,0,34,.8)'); v.fillStyle = e; v.fillRect(-1, -1, 2, 2); v.restore();
        return (charge.vig = c);
    };
    const drawCharge = (g, t) => {
        const k = charge.k; if (k < .01) return;
        const Wd = W.W, Hd = W.H, bt = t % .9, beat = reducedMotion() ? .5 : Math.max(0, Math.sin(clamp(bt / .22, 0, 1) * Math.PI)) + .6 * Math.max(0, Math.sin(clamp((bt - .28) / .22, 0, 1) * Math.PI));      // nhịp tim "thịch–thịch"
        g.save(); g.setTransform(W.dpr, 0, 0, W.dpr, 0, 0);
        g.globalAlpha = k * Math.min(1, .62 + .38 * beat); g.drawImage(vignette(), 0, 0, Wd, Hd);
        if (boss.visible) {
            const [cx, cy] = W.toScreen(...bossChest());
            g.globalAlpha = 1; glow(g, cx, cy, 52 + 34 * beat, '#C13BFF', .55 * k);
            g.lineCap = 'round';
            charge.motes.forEach((m) => {
                if (m.p >= 1) return;
                const dx = m.x * Wd - cx, dy = m.y * Hd - cy;
                const at = (p) => { const q = p * p, a = m.sw * q * 1.7, s = 1 - q, c = Math.cos(a), sn = Math.sin(a); return [cx + (dx * c - dy * sn) * s, cy + (dx * sn + dy * c) * s]; };
                g.globalAlpha = k * Math.min(1, m.p * 6);
                // đuôi ngắn, nhiều điểm để uốn cong mượt, to dần về phía đầu hạt
                const tail = Array.from({ length: 7 }, (_, i) => at(Math.max(0, m.p - .075 * (1 - i / 6))));
                path(g, tail); stroke(g, m.size * 1.15, rgba(m.col, .42));
                path(g, tail.slice(3)); stroke(g, m.size * .8, m.col);
                const [x, y] = at(m.p); glow(g, x, y, m.size * 3.2, m.col, .9 * k); AR.dot(g, x, y, m.size * .5, '#FFFFFF');
            });
        }
        g.restore();
    };
    const setCharged = (on) => {
        boss.rageGoal = on ? 1 : 0;
        setCharge(!!on);
        if (on) { sfx('charge'); W.ring(boss.x, 10, { r0: 40, r1: 300, flat: .26, col: SCENES[id].color, lw: 8, dur: .7 }); }
    };
    const breakCharge = () => {
        setCharge(false);
        if (boss.rage < .1 && boss.rageGoal === 0) return;
        boss.rageGoal = 0; boss.rage *= .3;
        const [x, y] = bossChest();
        W.burst(x, y - 60, 40, { kind: 'shard', cols: ['#FFFFFF', SCENES[id].glow, '#FFE58A'], speed: 480, size: 10, life: 1, ay: 380 });
        W.ring(x, y, { r0: 40, r1: 320, col: '#FFFFFF', lw: 9, dur: .6 }); W.flashIt('#FFFFFF', .35, .3); playBossHit();
    };
    const playBossDefeat = (cb) => {
        if (S.dead) return false;
        if (S.defeated) { W.later(.1, () => cb && cb()); return true; }
        S.defeated = true; boss.defeated = true; boss.rageGoal = 0; boss.dizzy = 1.6; setCharge(false);
        whenReady(() => {
            tweenP(boss, 'ox', 60, .3, ease.out); tweenP(boss.p, 'sq', .9, .5, ease.out, .3);
            W.later(.6, () => { W.burst(boss.x, -200, 40, { kind: 'star', cols: ['#FFE58A', '#FFFFFF', SCENES[id].glow], speed: 420, size: 10, life: 1.2 }); sfx('shatter'); });
            W.later(1.3, () => { tweenP(boss, 'freed', 1, .5); tweenP(boss.p, 'sq', 0, .6); tweenP(boss, 'ox', 20, .6); W.burst(boss.x, -260, 30, { kind: 'heart', cols: ['#FFB3D1', '#FFE58A', '#BFF3FF'], speed: 260, size: 12, life: 1.4, up: 120 }); W.flashIt('#FFFBEA', .4, .5); });
            W.later(1.25, () => { W.cstate.released = 1; });
            W.later(1.8, () => { hero.setExp('happy', 3); lumi.exp = 'happy'; lumi.expT = 3; cb && cb(); });
        });
        return true;
    };

    /* ---------- hiệu ứng đặc biệt vẽ trong lớp nhân vật ---------- */
    const prevOver = W.cfg.over;
    W.cfg.over = (g, t) => {
        prevOver(g, t);
        if (S.overBeam) S.overBeam(g);
        if (S.fan) S.fan.list.forEach((b, i) => { if (!b.gone) FXS.charm(g, id, ...fanPos(i), b.a * .5, S.fan.t); });
        if (S.wave) { const s = S.wave; g.save(); g.globalAlpha = .9; g.translate(s.x, -110); glow(g, 0, 0, 110, '#B9F0FF', .8); g.beginPath(); g.arc(30, 0, 110, Math.PI * .65, Math.PI * 1.35); g.arc(70, 0, 120, Math.PI * 1.3, Math.PI * .7, true); g.closePath(); g.fillStyle = 'rgba(240,253,255,.92)'; g.fill(); g.restore(); }
        if (S.ultFx) { g.save(); ULT_DRAW[id](g, S.ultFx.k, t); g.restore(); }
    };

    /* ---------- intro điện ảnh (theo từng dòng thoại của Cutscene.stage) ---------- */
    let entChain = Promise.resolve(), entStep = story ? 1 : 3, fast = false;
    const mountedAt = performance.now();
    const stepPlatform = () => new Promise((res) => {
        const go = () => {
            if (fast) { W.lift = 1; W.cstate.show = 1; return res(); }
            sfx('bossRise');
            for (let i = 0; i < 4; i++) W.later(i * .18, () => W.ring(0, 18, { r0: 120 + i * 60, r1: 620, flat: .2, col: i % 2 ? '#FFFFFF' : SCENES[id].glow, lw: 7, dur: 1.1 }));
            for (let i = 0; i < 16; i++) W.later(i * .05, () => W.spawn({ kind: 'crystal', x: (Math.random() - .5) * 1000, y: 60, vy: -160 - Math.random() * 120, col: i % 2 ? '#BFF3FF' : SCENES[id].glow, size: 8 + Math.random() * 8, life: 1.2 }));
            W.anim(1.1, (k) => { W.lift = ease.out(k); W.cstate.show = k; }, () => {
                if (fast) return res();
                hero.visible = lumi.visible = true; hero.x = HX - 560; lumi.x = hero.x - 70; hero.p.walk = 1;
                W.anim(1.15, (k) => { hero.x = lerp(HX - 560, HX, ease.out(k)); }, () => { hero.p.walk = 0; hero.setExp('happy', 1.2); res(); });
            });
        };
        const wait = Math.max(0, 1200 - (performance.now() - mountedAt)) / 1000;
        if (wait > 0 && !fast) W.later(wait, go); else go();
    });
    const stepBoss = () => new Promise((res) => {
        if (fast) return res();
        boss.visible = true; boss.oy = -900; boss.alpha = 1;
        W.anim(.55, (k) => { boss.oy = -900 * (1 - ease.in(k)); }, () => {
            boss.oy = 0; boss.p.sq = 1; tweenP(boss.p, 'sq', 0, .5, ease.back);
            W.shakeIt(.65); sfx('impactThud', true);
            for (let i = 0; i < 3; i++) W.ring(boss.x, 12, { r0: 40, r1: 340 + i * 120, flat: .24, col: i ? '#FFFFFF' : SCENES[id].glow, lw: 9 - i * 2, dur: .8 + i * .2 });
            W.burst(boss.x, 0, 30, { kind: 'star', cols: ['#FFFFFF', SCENES[id].glow, '#FFE58A'], speed: 420, size: 9, life: .9, flat: .4, up: 120 });
            hero.setExp('surprised', .8); res();
        });
    });
    const finishEntrance = () => { W.lift = 1; W.cstate.show = 1; hero.visible = lumi.visible = boss.visible = true; hero.x = HX; hero.p.walk = 0; boss.oy = 0; if (!S.defeated) boss.alpha = 1; };
    const reveal = (n) => {
        if (!story) return;
        while (entStep < n) {
            entStep++;
            const k = entStep;
            entChain = entChain.then(() => k === 2 ? stepPlatform() : k === 3 ? stepBoss() : null).catch(e => fail('entrance', e));
        }
    };

    /* ---------- Chòm Sao bay lên + Cổng Tinh Tú (nối ải) ---------- */
    const playConstellationAscend = (fromStage, toStage, onDone) => {
        if (S.dead || S.ascending) return !!S.ascending;
        if (reducedMotion()) return false;
        S.ascending = true; finishEntrance();
        W.cstate.released = 1;
        W.setPreset('ascend', 1.6);
        sfx('heroPortal');
        W.later(.6, () => { const [x, y] = CONST[fromStage - 1]; W.cstate.beam = [fromStage, 0]; W.anim(1, (k) => { W.cstate.beam = [fromStage, k]; }, () => { W.cstate.beam = null; W.cstate.stage = toStage; W.cstate.released = 0; W.cstate.color = (SCENES[STAGES[toStage - 1].contentId] || SCENES[1]).color; }); void x; void y; });
        W.later(1.4, () => { S.portal = { x: -40, t: 0 }; W.setPreset('battle', 1.8); });
        W.later(2.1, () => { hero.setExp('happy', 3); hero.p.walk = 1; tweenP(hero.p, 'armF', -1.4, .3); W.anim(1, (k) => { hero.x = lerp(HX, -60, ease.inOut(k)); hero.scale = 1 - ease.in(k) * .5; hero.alpha = 1 - ease.in(clamp((k - .5) * 2, 0, 1)); lumi.alpha = hero.alpha; }); });
        W.later(3.2, () => { W.flashIt('#FFFFFF', .8, .5); if (!S.dead) onDone && onDone(); });
        return true;
    };

    /* ---------- neo DOM bám theo nhân vật (FX.at, floatText của app.js) ---------- */
    const setAnchor = (el, a, hMul) => {
        if (!el || !a) return;
        const h = a.height() * (a.scale || 1) * (hMul || 1), [fx, fy] = W.toScreen(a.x + a.ox, a.oy), [, hy] = W.toScreen(a.x + a.ox, -h + a.oy);
        const hh = Math.max(20, fy - hy), ww = hh * .62, s = el.style;
        const L2 = (fx - ww / 2).toFixed(1) + 'px', T2 = (fy - hh).toFixed(1) + 'px', W2 = ww.toFixed(1) + 'px', H2 = hh.toFixed(1) + 'px';
        if (s.left !== L2) s.left = L2; if (s.top !== T2) s.top = T2; if (s.width !== W2) s.width = W2; if (s.height !== H2) s.height = H2;
    };
    W.cfg.after = drawCharge;
    W.cfg.afterFrame = () => { setAnchor(anchors.heroEl, hero); setAnchor(anchors.bossEl, boss); setAnchor(anchors.wardEl, boss, 1.1); };

    /* ---------- API cho app.js ---------- */
    S.hero = {
        attack: (to, cb) => playHeroBasic(cb), skill: (to, cb) => playHeroSkill(cb), ult: (to, cb) => playHeroUltimate(cb), coop: (to, cb) => playCoopUlt(cb),
        hit: () => { playHeroHit(); return true; }, defeat: () => true, idle: () => {}, destroy: () => {}
    };
    S.boss = {
        attack: (to, cb) => playBossBasicAttack(cb), skill: (to, cb) => playBossUltimate(cb), ult: (to, cb) => playBossUltimate(cb),
        charge: (on) => setCharged(on), breakCharge, hit: () => { playBossHit(); return true; }, defeat: () => playBossDefeat(), idle: () => {}, destroy: () => {}
    };
    S.playHeroAttack = (cb, big) => big ? playHeroSkill(cb) : playHeroBasic(cb);
    S.playHeroBasic = playHeroBasic; S.playHeroSkill = playHeroSkill; S.playHeroUltimate = playHeroUltimate; S.playHeroHit = playHeroHit;
    S.playBossBasicAttack = playBossBasicAttack; S.playBossSpecialSkill = playBossUltimate; S.playBossUltimate = playBossUltimate; S.playBossHit = playBossHit; S.playBossDefeat = playBossDefeat;
    S.playConstellationAscend = playConstellationAscend;
    S.playBossEntrance = (stageId, o) => { reveal(3); entChain.then(() => { if (o && o.done) o.done(); }); };
    W.safeTop = () => box.top || 6;
    S.label = (text, kind, who) => W.label(text, kind, who);
    S.say = (who, text) => whenReady(() => W.bubble(who === 'boss' ? boss : lumi, text, 2.5, who === 'boss' ? '#A855F7' : '#14B8A6'));
    S.flashChallenge = () => { if (!steleEl) return; steleEl.classList.remove('glint'); void steleEl.offsetWidth; steleEl.classList.add('glint'); };
    S.setChallengeBadge = () => {}; S.setChallengeText = () => false;
    S.setCore = (x) => { boss.coreText = x == null ? '' : 'x = ' + String(x).replace('-', '−'); };
    S.setHeroGender = gender => {
        hero.gender = gender;
        hero.outfit = outfitNow();
        const portrait = sceneEl.querySelector('.ava canvas');
        if (portrait) AR.portrait(portrait, hero.outfit, gender);
    };
    S.isBusy = () => W.t < hero.busyUntil || W.t < boss.busyUntil;
    S.cine = {
        reveal: (n) => reveal(n),
        enter: (done, skipped) => {
            if (skipped || !story) { fast = true; finishEntrance(); }
            reveal(3);
            entChain.then(() => {
                if (S.dead) return;
                finishEntrance(); W.setPreset('battle', skipped ? 9 : 2.4, !!skipped);
                if (!skipped) { W.flashIt('#FFFFFF', .45, .4); sfx('heroPortal'); }
                W.later(skipped ? .05 : .5, () => { if (!S.dead) done && done(); });
            });
        },
        look: (who) => { if (S.ascending) return; const p = { boss: 'boss', hero: 'hero', wide: 'wide', end: 'end', constellation: 'constellation' }[who] || 'wide'; W.setPreset(p, 1.8); },
        snap: (who) => { const p = { boss: 'boss', hero: 'hero', wide: 'wide', end: 'end', constellation: 'constellation' }[who] || 'wide'; W.setPreset(p, 3, true); },
        launch: () => { W.setPreset('battle', 3); W.flashIt('#FFFFFF', .4, .35); },
        ready: () => S.ready
    };
    S.dbg = { W, step: (sec) => { for (let t = 0; t < sec; t += 1 / 60) W.tick(1 / 60); }, hero, boss, lumi };
    Battle25D.last = S;
    S.destroy = () => {
        if (S.dead) return; S.dead = true; setCharge(false); W.destroy();
        if (ro) ro.disconnect(); if (mo) mo.disconnect(); if (wardMO) wardMO.disconnect(); if (fitMO) fitMO.disconnect(); window.removeEventListener('resize', queueFit);
        if (arena) arena.querySelectorAll(':scope > .ult-ban, :scope > .boss-cutin').forEach(e => e.remove());
    };
    return S;
}

/* =====================================================================
   MÀN HÌNH CHÍNH — Học Trò + Lumi đứng giữa Thung Lũng Tinh Thể
   ===================================================================== */
/* Sân khấu Bước 1: nền tĩnh độ phân giải gốc, diễn viên và môi trường vẽ riêng. */
function mountOpening(title, startButton) {
    const canvas = title.querySelector('.title-fx');
    const landscape = title.querySelector('.title-landscape');
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return { stop() {}, resume() {} };

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const listeners = new AbortController();
    const { signal } = listeners;
    const palette = ['#fff1aa', '#adffed', '#ffd6e4'];
    const image = name => {
        const img = new Image();
        img.src = 'assets/cute/clean/' + name + '.png';
        return img;
    };
    const ready = img => img.complete && img.naturalWidth > 0;
    const actors = ['hero', 'hero-boy'].map((name, i) => ({
        idle: image(name + '-idle'), cast: image(name + '-cast'),
        side: i ? -1 : 1, phase: i * 2.35, near: false, since: -10
    }));
    const lumi = CA?.entry('pet-lumi').img || image('pet-lumi');
    const lumiDown = CA?.entry('pet-lumi-down').img || image('pet-lumi-down');
    const dust = Array.from({ length: 48 }, (_, i) => ({
        u: Math.random(), v: Math.random(), phase: Math.random() * TAU,
        size: 1 + Math.random() * 1.6, near: i >= 28, petal: i % 6 === 0,
        color: palette[i % palette.length]
    }));
    // Positions in the 16:9 valley artwork, before the viewport crops it.
    const falls = [
        [.077,.389,.533,.017], [.167,.548,.692,.021], [.383,.433,.569,.031],
        [.934,.365,.463,.015], [.878,.474,.595,.024], [.805,.620,.691,.024]
    ];
    const rune = new Path2D();
    for (const r of [1,.84,.52]) {
        rune.moveTo(r, 0);
        rune.arc(0, 0, r, 0, TAU);
    }
    for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12;
        for (const [r, offset, move] of [[.85,0,true],[.92,-.045,false],[.985,0,false],[.92,.045,false],[.85,0,false]]) {
            const x = r * Math.cos(a + offset), y = r * Math.sin(a + offset);
            if (move) rune.moveTo(x, y);
            else rune.lineTo(x, y);
        }
    }

    const stamp = color => {
        const sprite = document.createElement('canvas');
        sprite.width = sprite.height = 64;
        const g = sprite.getContext('2d');
        const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        fade.addColorStop(0, color);
        fade.addColorStop(1, 'transparent');
        g.fillStyle = fade;
        g.fillRect(0, 0, 64, 64);
        return sprite;
    };
    const shadow = stamp('#122745b8'), cloud = stamp('#fffdeb90');
    const bursts = [];
    let frame = 0, running = false, width, height, dpr, rayPath, rayFade;
    let point, mx = 0, my = 0, time = 0, last = 0;

    const resize = () => {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        if (!width || !height) return;
        dpr = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2600000 / (width * height))));
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.imageSmoothingQuality = 'medium';
        rayPath = new Path2D();
        for (const [a,b,c] of [[0,.31,.49],[.065,.41,.58],[.14,.58,.76]]) {
            rayPath.moveTo(a * width, 0);
            rayPath.lineTo(b * width, height * .78);
            rayPath.lineTo(c * width, height * .78);
            rayPath.closePath();
        }
        rayFade = ctx.createLinearGradient(0, 0, width * .35, height * .65);
        rayFade.addColorStop(0, '#fff4bda8');
        rayFade.addColorStop(1, '#fff4bd00');
    };

    const burst = (x, y, size) => { bursts.push({ x, y, size, at: time }); };

    const paint = now => {
        frame = 0;
        if (!running || document.hidden || !width || !height) return;
        const staticScene = motion.matches;
        const dt = Math.min(.04, Math.max(0, (now - last) / 1000));
        last = now;
        if (!staticScene) time += dt;
        const t = staticScene ? 0 : time;
        mx = staticScene ? 0 : lerp(mx, point ? (point.x / width * 2 - 1) * 10 : 0, 1 - Math.exp(-dt * 9));
        my = staticScene ? 0 : lerp(my, point ? (point.y / height * 2 - 1) * 10 : 0, 1 - Math.exp(-dt * 9));
        const zoom = 1.006 + .006 * Math.sin(t * .65);
        const aw = Math.max(width + 24, (height + 24) * 16 / 9) * zoom;
        const ah = aw * 9 / 16;
        const xArt = u => width / 2 + (u - .5) * aw - mx;
        const yArt = v => height / 2 + (v - .5) * ah - my;
        landscape.style.transform = 'translate(' + -mx + 'px,' + -my + 'px) scale(' + zoom + ')';
        title.style.setProperty('--title-x', mx * .62 + 'px');
        title.style.setProperty('--title-y', my * .55 + 'px');

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.globalAlpha = .44 + .18 * Math.sin(t * .85);
        ctx.fillStyle = rayFade;
        ctx.fill(rayPath);
        for (let i = 0; i < 4; i++) {
            const span = width + 320;
            const x = ((i * span / 4 + t * (9 + i)) % span) - 160;
            const y = height * (.063 + .025 * (i % 3));
            ctx.globalAlpha = .25;
            ctx.drawImage(cloud, x - 50, y, 180, 40);
            ctx.drawImage(cloud, x, y - 9, 200, 45);
        }

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = '#d4fff8';
        for (const [u, top, bottom, spread] of falls) {
            const x = xArt(u), y = yArt(top), drop = (bottom - top) * ah;
            if (x < -aw * spread || x > width + aw * spread) continue;
            for (let i = 0; i < 8; i++) {
                const p = (t * (.67 + i * .045) + i / 8) % 1;
                const dx = x + (i / 7 - .5) * spread * aw + p * aw * .009;
                const dy = y + p * drop;
                ctx.globalAlpha = .57 * Math.sin(p * Math.PI);
                ctx.beginPath();
                ctx.moveTo(dx, dy);
                ctx.lineTo(dx + 1, Math.min(y + drop, dy + drop * .18));
                ctx.stroke();
            }
        }
        for (let i = 0; i < 15; i++) {
            const p = (i / 15 + t * .27) % 1;
            const x = xArt(.51 + p * .146), y = yArt(.652 + Math.sin(i * 2) * .017);
            ctx.globalAlpha = .5 * Math.sin(Math.PI * p);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 3 + (i % 4) * 2, y);
            ctx.stroke();
        }
        ctx.save();
        ctx.translate(xArt(.5), yArt(.812));
        ctx.scale(aw * .207, ah * .089);
        ctx.rotate(t * .045);
        ctx.globalAlpha = .49 + .25 * Math.sin(t * 1.35);
        ctx.strokeStyle = '#86fff5';
        ctx.lineWidth = .023;
        ctx.stroke(rune);
        ctx.strokeStyle = '#fff4b0';
        ctx.lineWidth = .008;
        ctx.stroke(rune);
        ctx.restore();

        const paintDust = near => {
            for (const p of dust) {
                if (p.near !== near) continue;
                const x = (p.u * (width + 24) + t * (near ? 34 : 13)) % (width + 24) - 12 + mx * (near ? .42 : -.25);
                const y = p.v * height + (near ? 23 : 13) * Math.sin(t + p.phase);
                const alpha = (near ? .75 : .55) + .17 * Math.sin(t * 1.7 + p.phase);
                const r = p.size * (near ? 1.3 : .8);
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.ellipse(x, y, p.petal ? r * 1.85 : r, r, p.petal ? t * 1.5 + p.phase : 0, 0, TAU);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        };
        paintDust(false);

        const foot = clamp(yArt(.857), height * .64, height * .875);
        const body = Math.min(height * .40, width * .43);
        const spacing = Math.min(width * .22, body * .94);
        actors.forEach(actor => {
            const x = width / 2 - actor.side * spacing + mx * .38;
            const y = foot + my * .32;
            const near = !!point && Math.abs(point.x - x) < body * .49 && point.y > y - body && point.y < y + 12;
            const entered = near && !actor.near;
            if (entered) actor.since = t;
            actor.near = near;
            const img = near && ready(actor.cast) ? actor.cast : actor.idle;
            if (!ready(img)) return;
            const pulse = staticScene ? 0 : Math.sin(t * 2.15 + actor.phase) * .019;
            const castAge = t - actor.since;
            const hop = staticScene || castAge >= .46 ? 0 : Math.sin(castAge / .46 * Math.PI) * 9;
            const h = body * (1 + pulse), w = body * img.naturalWidth / img.naturalHeight * (1 - pulse);
            const cast = img === actor.cast;
            const tipX = x + actor.side * w * .347;
            const tipY = y - hop - h * (cast && actor.side === 1 ? .82 : .70);
            ctx.drawImage(shadow, x - body * .31, y - body * .047, body * .62, body * .108);
            ctx.save();
            ctx.translate(x, y - hop);
            ctx.scale(actor.side, 1);
            ctx.drawImage(img, -w / 2, -h, w, h);
            ctx.restore();
            glow(ctx, tipX, tipY, body * .094, '#9effec', .42, true);
            star4(ctx, tipX, tipY, 5 + 3 * Math.sin(t * 3 + actor.phase), '#fff5ba', .84, t * .5);
            if (entered && !staticScene) burst(tipX, tipY, body * .37);
        });

        const lumiX = width / 2, lumiY = height * .87 - body * .70;
        const orbitRate = TAU / 6;
        // Chừa chỗ cho cánh Lumi và khuôn mặt Học Trò khi màn hình hẹp.
        const orbitWidth = clamp(spacing - body * .40 - 8, 0, 32);
        const orbitX = s => lumiX + (staticScene ? 0 : Math.sin(s * orbitRate) * orbitWidth);
        const flapPhaseAt = s => s / (2 * LUMI_FRAME_TIME);
        const orbitY = s => {
            if (staticScene) return lumiY;
            const rise = Math.cos(s * orbitRate);
            return lumiY - 10 * rise + 2 * (1 - rise * rise) * lumiBob(flapPhaseAt(s));
        };
        if (!staticScene) {
            for (let i = 14; i > 0; i--) {
                const s = t - i * .047;
                star4(ctx, orbitX(s), orbitY(s) + Math.sin(i * 2.4) * 8,
                    3.5 - i * .15, palette[i % 2], .8 - i * .047, i);
            }
        }
        const flapPhase = flapPhaseAt(t);
        const lumiFrame = ready(lumiDown) && (!ready(lumi) || (!staticScene && lumiWingsDown(flapPhase))) ? lumiDown : lumi;
        if (ready(lumiFrame)) {
            const w = body * .35, h = w * lumiFrame.naturalHeight / lumiFrame.naturalWidth;
            const meta = CA?.META['pet-lumi'];
            const cx = meta ? meta.center[0] / meta.w : .5, cy = meta ? meta.center[1] / meta.h : .5;
            ctx.save();
            ctx.translate(orbitX(t), orbitY(t));
            ctx.rotate(staticScene ? 0 : LUMI_TILT * .25 * Math.sin(t * orbitRate));
            ctx.drawImage(lumiFrame, -w * cx, -h * cy, w, h);
            ctx.restore();
        }

        paintDust(true);
        while (bursts.length && t - bursts[0].at > .74) bursts.shift();
        for (const b of bursts) {
            const life = (t - b.at) / .74, r = b.size * ease.out(life);
            for (let i = 0; i < 14; i++) {
                const a = i * TAU / 14;
                star4(ctx, b.x + r * Math.cos(a), b.y + r * .76 * Math.sin(a),
                    2 + (i % 3) * 1.5, palette[i % 2], 1 - life, a + t);
            }
        }
        if (!staticScene) frame = requestAnimationFrame(paint);
    };

    const queue = () => {
        if (running && !frame && !document.hidden) {
            last = performance.now();
            frame = requestAnimationFrame(paint);
        }
    };
    const stop = () => {
        running = false;
        cancelAnimationFrame(frame);
        frame = 0;
        point = null;
        bursts.length = 0;
        actors.forEach(actor => { actor.near = false; actor.since = -10; });
    };
    const resume = () => { running = true; resize(); queue(); };
    window.addEventListener('mousemove', e => {
        if (!running) return;
        point = e.target.closest?.('button, input, a, #overlay') ? null : { x: e.clientX, y: e.clientY };
        queue();
    }, { signal, passive: true });
    title.parentElement.addEventListener('pointerleave', () => { point = null; queue(); }, { signal });
    startButton.addEventListener('pointerenter', () => {
        if (!running || motion.matches) return;
        const box = startButton.getBoundingClientRect();
        burst(box.left + box.width / 2, box.top + box.height / 2, box.width * .62);
    }, { signal });
    window.addEventListener('resize', () => { if (running) { resize(); queue(); } }, { signal });
    document.addEventListener('visibilitychange', queue, { signal });
    motion.addEventListener('change', () => { bursts.length = 0; queue(); }, { signal });
    for (const img of [...actors.flatMap(a => [a.idle, a.cast]), lumi, lumiDown]) img.addEventListener('load', queue, { signal });

    const observer = new MutationObserver(() => {
        if (title.isConnected) return;
        stop();
        listeners.abort();
        observer.disconnect();
    });
    observer.observe(title.closest('#app'), { childList: true });
    resume();
    return { stop, resume };
}

function mountTitle(host, opts) {
    opts = opts || {};
    const W = makeWorld(host, {
        stage: opts.stage || 1, preset: 'title', band: 440, span: 820, constellation: true,
        metrics: (w, h) => ({ top: h * (w < 760 ? .36 : .2), bottom: h * (w < 760 ? .64 : .76) })
    });
    W.cstate.stage = Math.max(1, Math.min(5, opts.current || 1)); W.cstate.released = 0;
    const hero = W.actors.hero = new HeroActor(W, HX, 1, outfitNow(), opts.getGender?.());
    const lumi = W.actors.lumi = new LumiActor(W, hero, opts.lumi || lumiNow(0));
    const fixCam = () => { W.cfg.titleCam = [W.W < 760 ? -365 : -325, 0, 1, W.L.gground]; };
    fixCam(); W.setPreset('title', 3, true);          // đặt máy quay đúng chỗ ngay khung đầu (nền không bị trượt hở)
    W.cfg.update = () => { fixCam(); };
    let cool = 0;
    const cast = () => {
        if (getComputedStyle(host).visibility === 'hidden') return;
        if (W.t < cool) return; cool = W.t + 1.2;
        hero.setExp('casting', 1.2); hero.setPose('cast', .85);
        const p = hero.p; W.anim(.2, (k) => { p.sq = .7 * k; p.armF = lerp(-.75, -.2, k); }, () => W.anim(.16, (k) => { p.sq = lerp(.7, -.4, k); p.armF = lerp(-.2, -1.8, k); }, () => {
            const tip = hero.tipW; W.burst(tip.x, tip.y, 26, { kind: 'star', cols: ['#8BF5FF', '#FFE58A', '#FFFFFF'], speed: 300, size: 9, life: .9 }); W.ring(tip.x, tip.y, { r0: 10, r1: 120, col: '#FFFFFF', lw: 5, dur: .5 });
            lumi.exp = 'happy'; lumi.expT = 1.5; sfx('heroBasic', 'cast');
            W.anim(.5, (k) => { p.sq = lerp(-.4, 0, k); p.armF = lerp(-1.8, -.75, k); }, () => hero.setExp('happy', 1.2));
        }));
    };
    const onClick = (e) => {
        if (e.target.closest('button,input,a,label,form,.title-logo,.class-raid,.home-menu')) return;
        const r = host.getBoundingClientRect(), [hx, hy] = W.toScreen(hero.x, -140);
        if (Math.hypot(e.clientX - r.left - hx, e.clientY - r.top - hy) < Math.max(90, W.H * .25)) cast();
    };
    window.addEventListener('click', onClick);
    const idle = setInterval(() => { if (!W.dead && Math.random() < .35) cast(); }, 6000);
    Battle25D.title = W;
    const refresh = () => { hero.outfit = outfitNow(); hero.gender = opts.getGender?.() || 'female'; lumi.level = opts.lumi || lumiNow(0); };
    const destroy = W.destroy;
    W.destroy = () => { clearInterval(idle); window.removeEventListener('click', onClick); destroy(); };
    return { W, cast, refresh, destroy: W.destroy };
}

/* nền sống động cho Cutscene toàn màn hình (không nhân vật) */
function backdrop(canvas, stageId, o) {
    o = o || {};
    const W = makeWorld(canvas.parentElement, { canvas, stage: stageId || 1, preset: 'wide', constellation: true, metrics: (w, h) => ({ top: h * .1, bottom: h * .7 }) });
    W.cstate.stage = o.chain != null ? Math.min(5, o.chain + (o.chain < 5 ? 1 : 0)) : stageId || 1; W.cstate.released = o.chain >= 5 ? 1 : 0;
    const showLumi = (level) => {
        if (!W.actors.lumi) {
            const guide = new HeroActor(W, 50, 1);
            W.actors.lumi = new LumiActor(W, guide, level);
        }
        W.actors.lumi.level = level;
        W.actors.lumi.visible = true;
    };
    W.cfg.update = (dt, t) => { W.cam.gx = Math.sin(t * .08) * 120; };
    const set = (id) => { id = id || 1; if (id === W.stage) return; W.svgPrep(id); W.stage = id; W.scene = SCENES[id] || SCENES[1]; };
    return { W, set, setLumi: level => { if (level) showLumi(level); else if (W.actors.lumi) W.actors.lumi.visible = false; }, destroy: () => W.destroy() };
}

/* =====================================================================
   ĐẤU TRƯỜNG BẠN BÈ (2P cùng máy) — hai Học Trò đối mặt, quả cầu năng lượng ở giữa
   ===================================================================== */
function mountDuel(host, opts) {
    opts = opts || {};
    const st = { energy: 0, shown: 0, orb: 0 };
    const W = makeWorld(host, {
        stage: opts.stage || 3, preset: 'duel', band: 420, span: 1160, constellation: false,
        metrics: (w, h) => ({ top: h * .14, bottom: h * .8 }),
        over: (g, t) => {
            st.shown = lerp(st.shown, st.energy, .08);
            const x = st.shown * 2.6, y = -150 + Math.sin(t * 3) * 8, r = 46 + Math.sin(t * 5) * 4;
            g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
            [[W.actors.hero, '#7FE8FF'], [W.actors.hero2, '#FFB3D1']].forEach(([h, col]) => { if (!h) return; const tip = h.tipW; g.beginPath(); g.moveTo(tip.x, tip.y); g.quadraticCurveTo((tip.x + x) / 2, y - 80, x, y); g.lineWidth = 7 + Math.sin(t * 9) * 2; g.strokeStyle = rgba(col, .55); g.stroke(); });
            g.restore();
            glow(g, x, y, r * 3, st.shown >= 0 ? '#7FE8FF' : '#FFB3D1', .7); glow(g, x, y, r * 1.6, '#FFF6CC', .9);
            g.beginPath(); C(g, x, y, r * .55); g.fillStyle = '#FFFFFF'; g.fill();
            star4(g, x, y, r * .7, '#FFE58A', .9, t * 2);
        }
    });
    const c1 = AR.mix(opts.c1 || '#3D6CF0', '#ffffff', 0), c2 = opts.c2 || '#E0559A';
    const h1 = W.actors.hero = new HeroActor(W, -360, 1, Object.assign({}, AR.DEFAULT_OUTFIT, { hat: opts.hat1 || c1, robe: c1 }));
    const h2 = W.actors.hero2 = new HeroActor(W, 360, -1, Object.assign({}, AR.DEFAULT_OUTFIT, { hat: opts.hat2 || c2, robe: c2, scarf: '#FFE3EE' }));
    const actorOf = (side) => side === 1 ? h1 : h2;
    const cast = (side) => {
        const h = actorOf(side), o = actorOf(3 - side);
        h.setExp('casting', 1); h.setPose('cast', .85); const p = h.p;
        W.anim(.15, (k) => { p.sq = .7 * k; p.armF = lerp(-.75, -.2, k); }, () => W.anim(.12, (k) => { p.sq = lerp(.7, -.4, k); p.armF = lerp(-.2, -1.8, k); }, () => {
            const tip = h.tipW; W.shoot({ x0: tip.x, y0: tip.y, x1: o.x - o.face * 6, y1: -140, arc: 120, dur: .4, size: 15, col: side === 1 ? '#7FE8FF' : '#FFB3D1', col2: '#FFE58A', kind: 'star', onHit: (x, y) => { W.burst(x, y, 18, { kind: 'star', cols: ['#FFFFFF', '#FFE58A'], speed: 300, size: 8, life: .6 }); o.setExp('surprised', .8); o.setPose('hit', .65); W.anim(.15, (k) => { o.ox = -o.face * 30 * k; }, () => W.anim(.45, (k) => { o.ox = -o.face * 30 * (1 - k); })); } });
            W.anim(.4, (k) => { p.sq = lerp(-.4, 0, k); p.armF = lerp(-1.8, -.75, k); }, () => h.setExp('happy', 1));
        }));
    };
    const miss = (side) => { const h = actorOf(side); h.setPose('hit', .65); h.setExp('surprised', .9); h.sweat = 1; W.bubble(h, 'Ối, thử câu sau nhé!', 1.4); };
    const win = (side) => { const h = actorOf(side); h.setPose('cast', 999); h.setExp('happy', 99); W.burst(h.x, -200, 50, { kind: 'star', cols: ['#FFE58A', '#FFFFFF', '#8BF5FF', '#FFB3D1'], speed: 460, size: 10, life: 1.4 }); W.flashIt('#FFFBEA', .4, .5); };
    return { W, setEnergy: (v) => { st.energy = clamp(v, -100, 100); }, cast, miss, win, destroy: () => W.destroy() };
}

const supported = () => { try { const c = document.createElement('canvas'); return !!(c.getContext && c.getContext('2d') && window.Art25 && window.Scenes25); } catch (e) { return false; } };
const CFG = { slow: null };
const Battle25D = window.Battle25D = { supported, preload: () => Promise.resolve(true), mount, mountTitle, mountOpening, backdrop, mountDuel, errors, CFG, last: null, title: null };
// app.js / transitions.js / cutscene.js vẫn gọi tên cũ: giữ nguyên hợp đồng
window.Battle3D = Battle25D;
try { if (Battle25D.supported()) document.documentElement.classList.add('b25'); } catch (e) { /* giữ giao diện cũ */ }
})();
