/* =====================================================================
   vfx-skills.js — cử động nhân vật + hiệu ứng chiêu thức Canvas 2D (window.SkillVFX)
   • BossAnimator(el, stageId) / HeroAnimator(el): 5 trạng thái idle · attack · skill · hit · defeat
     (CSS 3D keyframes ở arena-3d.css + đổi tư thế ảnh/video bằng lớp .pose-atk / .pose-vid trên el)
   • castBasicAttack(stageId, fromEl, toEl, cb) · castSpecialSkill(stageId, fromEl, toEl, cb)
     cb() gọi đúng lúc chiêu trúng đích (để app trừ máu / cho nhân vật bị đánh phản ứng)
   • Chế độ giảm hiệu ứng (FX.isLow): bớt 70% hạt, tắt rung màn hình.
   • Không phụ thuộc thư viện; một canvas #vfxcv riêng, vòng lặp chỉ chạy khi còn hiệu ứng.
   ===================================================================== */
(function () {
'use strict';
const TAU = Math.PI * 2, rnd = Math.random, pick = (a) => a[(rnd() * a.length) | 0];
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const c01 = (v) => cl(v, 0, 1);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const easeBack = (t) => 1 + 2.9 * Math.pow(t - 1, 3) + 1.9 * Math.pow(t - 1, 2);
const low = () => !!(window.FX && FX.isLow && FX.isLow());
const N = (n) => Math.max(1, Math.round(n * (low() ? .3 : 1)));       // giảm 70% hạt khi fx-low
const MATH = '"Playfair Display", Cambria, Georgia, serif';
const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };

/* ---------------- canvas dùng chung ---------------- */
let cv = null, cx = null, W = 0, H = 0, U = 1, list = [], raf = 0, last = 0;
const errors = [];
const size = () => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
    U = Math.max(.55, Math.min(W / 1366, H / 768));         // 1 đơn vị = kích thước ở màn 1366×768
};
const init = () => {
    if (cv) return;
    cv = document.createElement('canvas'); cv.id = 'vfxcv'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv); cx = cv.getContext('2d'); size();
    window.addEventListener('resize', size);
};
const loop = (now) => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    cx.clearRect(0, 0, W, H);
    for (let i = 0; i < list.length; i++) {
        const e = list[i]; e.t += dt;
        if (e.t < 0) continue;
        cx.save(); cx.globalCompositeOperation = e.op || 'lighter'; cx.globalAlpha = 1;
        try { e.draw(cx, e.t, c01(e.t / e.dur), dt, e); } catch (x) { errors.push(x); e.t = e.dur + 1; }
        cx.restore();
    }
    for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].t < list[i].dur) continue;
        const e = list.splice(i, 1)[0];
        if (e.end) try { e.end(e); } catch (x) { errors.push(x); }
    }
    if (list.length) raf = requestAnimationFrame(loop); else { raf = 0; cx.clearRect(0, 0, W, H); }
};
const add = (e) => {
    init(); e.t = -(e.delay || 0); list.push(e);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    return e;
};
const pt = (el, fx, fy) => {
    if (Array.isArray(el)) return el;
    const r = el.getBoundingClientRect();
    return [r.left + r.width * (fx == null ? .5 : fx), r.top + r.height * (fy == null ? .5 : fy)];
};
const later = (fn, s) => setTimeout(fn, s * 1000);

/* ---------------- hình vẽ cơ bản ---------------- */
const orb = (c, x, y, r, col, a) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,' + (a == null ? 1 : a) + ')'); g.addColorStop(.28, rgba(col, .85 * (a == null ? 1 : a))); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
};
const blob = (n, rough) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU + (rnd() - .5) * .5, r = 1 - rnd() * rough; return [Math.cos(a) * r, Math.sin(a) * r]; });
const tri = () => [[1, (rnd() - .5) * .4], [-.5 - rnd() * .3, .5 + rnd() * .6], [-.5 - rnd() * .3, -.5 - rnd() * .6]];
const path = (c, pts, s) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0] * s, p[1] * s) : c.moveTo(p[0] * s, p[1] * s)); c.closePath(); };
const fire = (c, x, y, r) => { orb(c, x, y, r * 1.9, '#DC2626', .55); orb(c, x, y, r * 1.2, '#F97316'); orb(c, x, y, r * .62, '#FDE68A'); };

// hạt tổng quát: dot | spark | poly | tri | txt
const drawPs = (c, t, k, dt, e) => {
    for (const p of e.ps) {
        if (p.life <= 0) continue;
        p.life -= dt;
        const dr = Math.pow(p.drag, dt * 60);
        p.vx *= dr; p.vy = p.vy * dr + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const a = c01(p.life / p.max * 1.6); if (a <= 0) continue;
        c.globalAlpha = a; c.fillStyle = p.c; c.strokeStyle = p.c;
        if (p.shape === 'spark') { c.lineWidth = p.s * a + .5; c.lineCap = 'round'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .04, p.y - p.vy * .04); c.stroke(); }
        else if (p.shape === 'poly' || p.shape === 'tri') {
            c.save(); c.translate(p.x, p.y); c.rotate(p.rot); path(c, p.pts, p.s); c.fill();
            c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.2; c.stroke(); c.restore();
        }
        else if (p.shape === 'txt') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot * .3); c.font = '700 ' + Math.round(p.s * 3.2) + 'px ' + MATH; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.txt, 0, 0); c.restore(); }
        else { c.beginPath(); c.arc(p.x, p.y, Math.max(.5, p.s * (.4 + .6 * a)), 0, TAU); c.fill(); }
    }
};
const burst = (x, y, o) => {
    const n = N(o.n || 20), cols = o.cols || ['#fff'], ps = [];
    for (let i = 0; i < n; i++) {
        const a = o.angle == null ? rnd() * TAU : o.angle + (rnd() - .5) * (o.spread == null ? TAU : o.spread);
        const v = (o.speed || 420) * U * (.3 + rnd() * .7), life = (o.life || .8) * (.55 + rnd() * .6), shape = o.shape || (rnd() < .5 ? 'spark' : 'dot');
        ps.push({ x: x + (rnd() - .5) * (o.jx || 0) * U, y: y + (rnd() - .5) * (o.jy || 0) * U, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: (o.g == null ? 600 : o.g) * U, drag: o.drag || .94, life, max: life, s: (o.size || 5) * U * (.5 + rnd()), c: pick(cols), shape, rot: rnd() * TAU, vr: (rnd() - .5) * 10, pts: shape === 'poly' ? blob(5 + ((rnd() * 3) | 0), .35) : shape === 'tri' ? tri() : null, txt: o.glyphs ? pick(o.glyphs) : '' });
    }
    add({ dur: (o.life || .8) * 1.2 + .05, delay: o.delay || 0, op: o.op || 'lighter', ps, draw: drawPs });
};
const ring = (x, y, o) => add({
    dur: o.life || .55, delay: o.delay || 0,
    draw(c, t, k) {
        const r = lerp(o.from || 10, o.to || 200, easeOut(k)) * U;
        c.globalAlpha = (1 - k) * (o.a == null ? 1 : o.a); c.strokeStyle = o.col || '#fff'; c.lineWidth = (o.w || 8) * U * (1 - k) + 1;
        c.beginPath(); c.ellipse(x, y, r, r * (o.sy || 1), 0, 0, TAU); c.stroke();
    }
});
const flash = (col, a, dur, delay) => add({ dur, delay: delay || 0, op: 'source-over', draw(c, t, k) { c.globalAlpha = a * (1 - k); c.fillStyle = col; c.fillRect(0, 0, W, H); } });
const vignette = (dur, peak, delay) => add({
    dur, delay: delay || 0, op: 'source-over',
    draw(c, t, k) {
        const env = k < .2 ? k / .2 : k > .8 ? (1 - k) / .2 : 1, m = Math.min(W, H);
        const g = c.createRadialGradient(W / 2, H / 2, m * .2, W / 2, H / 2, Math.max(W, H) * .72);
        g.addColorStop(0, 'rgba(2,0,8,0)'); g.addColorStop(1, 'rgba(2,0,8,' + (peak * env).toFixed(3) + ')');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
});
const shake = (amp, ms, delay) => {
    if (low()) return;                                          // giảm hiệu ứng → không rung màn hình
    const go = () => {
        const el = document.querySelector('.arena');
        if (!el || !el.animate) return;
        const kf = [], n = 14;
        for (let i = 0; i <= n; i++) { const f = 1 - i / n; kf.push({ transform: i === n ? 'none' : 'translate(' + ((rnd() - .5) * 2 * amp * f).toFixed(1) + 'px,' + ((rnd() - .5) * 2 * amp * f).toFixed(1) + 'px)' }); }
        el.animate(kf, { duration: ms || 420, easing: 'linear' });
    };
    if (delay) later(go, delay); else go();
};
const bolt = (a, b, delay, cb) => {
    const n = 11, pts = [], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, jit = 34 * U;
    for (let i = 0; i <= n; i++) { const t = i / n, off = (i === 0 || i === n) ? 0 : (rnd() - .5) * 2 * jit; pts.push([a[0] + dx * t - dy / L * off, a[1] + dy * t + dx / L * off]); }
    const br = [3, 6, 8].map((i) => { const p = pts[i], e = [p[0] + (rnd() - .5) * 190 * U, p[1] + 90 * U + rnd() * 80 * U]; return [p, [(p[0] + e[0]) / 2 + (rnd() - .5) * 30 * U, (p[1] + e[1]) / 2], e]; });
    add({
        dur: .3, delay,
        draw(c, t, k) {
            const al = k < .15 ? 1 : (1 - k) * 1.2; c.globalAlpha = c01(al); c.lineJoin = 'round'; c.lineCap = 'round';
            const stroke = (ps, w1, w2) => { c.beginPath(); ps.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.strokeStyle = '#A855F7'; c.lineWidth = w1; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = w2; c.stroke(); };
            stroke(pts, 14 * U * (1 - k * .5), 4 * U);
            br.forEach((b) => stroke(b, 6 * U, 2 * U));
        },
        end() { burst(b[0], b[1], { n: 22, cols: ['#E9D5FF', '#A855F7', '#fff'], speed: 460, size: 4, life: .6 }); ring(b[0], b[1], { col: '#C084FC', to: 120, life: .4 }); if (cb) cb(); }
    });
    flash('#E9D5FF', .28, .2, delay);
};

/* =====================================================================
   CHIÊU THƯỜNG — mỗi Boss một kiểu. Chữ kí chung: (a, b, cb, x): a = điểm xuất phát, b = đích
   ===================================================================== */
const BASIC = {
    // Boss 1 · Golem Đá Cổ Ngữ: tảng đá cổ ngữ bay vòng cung rồi vỡ mảnh
    1(a, b, cb) {
        const dur = .64, S = 30 * U, pts = blob(8, .3), dir = b[0] >= a[0] ? 1 : -1; let dt2 = 0;
        add({
            dur, op: 'source-over',
            draw(c, t, k, dt) {
                const x = lerp(a[0], b[0], k), y = lerp(a[1], b[1], k) - Math.sin(k * Math.PI) * 190 * U;
                c.save(); c.translate(x, y); c.rotate(t * 9 * dir);
                const g = c.createLinearGradient(-S, -S, S, S); g.addColorStop(0, '#8189B5'); g.addColorStop(.5, '#4A5080'); g.addColorStop(1, '#1C2044');
                c.fillStyle = g; path(c, pts, S); c.fill(); c.strokeStyle = '#05060f'; c.lineWidth = 3; c.stroke();
                c.strokeStyle = '#F5C451'; c.lineWidth = 2.6; c.shadowColor = '#F5C451'; c.shadowBlur = 14;
                c.beginPath(); c.moveTo(-S * .45, -S * .1); c.lineTo(-S * .05, S * .4); c.lineTo(S * .45, -S * .3); c.stroke(); c.restore();
                dt2 += dt; if (dt2 > .035) { dt2 = 0; burst(x, y, { n: 3, cols: ['#C9B88A', '#8A7A55'], speed: 70, life: .45, size: 4, g: -20, drag: .9, op: 'source-over', shape: 'dot' }); }
            },
            end() {
                burst(b[0], b[1], { n: 18, shape: 'poly', cols: ['#8189B5', '#4A5080', '#6B73A0', '#F5C451'], speed: 540, size: 11, life: .9, op: 'source-over' });
                burst(b[0], b[1], { n: 14, cols: ['#F5C451', '#fff'], speed: 380, size: 4 }); ring(b[0], b[1], { col: '#F5C451', to: 150 }); if (cb) cb();
            }
        });
    },
    // Boss 2 · Pháp Sư Hỗn Loạn: 3 cầu lửa tím bay xoắn ốc
    2(a, b, cb) {
        const dur = .78, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        const pos = (u, ph) => { const w = u * TAU * 1.7 + ph, amp = 64 * U * (1 - u * .8); return [a[0] + dx * u + nx * Math.sin(w) * amp, a[1] + dy * u + ny * Math.sin(w) * amp - Math.sin(u * Math.PI) * 36 * U, Math.cos(w)]; };
        [0, 1, 2].forEach((i) => {
            const ph = i * TAU / 3;
            add({
                dur, delay: i * .09,
                draw(c, t, k) {
                    const u = k * (.55 + .45 * k);
                    for (let j = 11; j >= 1; j--) { const uu = Math.max(0, u - j * .018), p = pos(uu, ph); c.globalAlpha = (1 - j / 12) * .8; c.fillStyle = j % 2 ? '#A855F7' : '#E9D5FF'; c.beginPath(); c.arc(p[0], p[1], (9 + 3 * p[2]) * U * (1 - j / 14), 0, TAU); c.fill(); }
                    const p = pos(u, ph); c.globalAlpha = 1; orb(c, p[0], p[1], (22 + 6 * p[2]) * U, '#A855F7');
                },
                end() { burst(b[0], b[1], { n: 18, cols: ['#C084FC', '#E9D5FF', '#fff'], speed: 420, size: 4 }); ring(b[0], b[1], { col: '#C084FC', to: 110, life: .4 }); if (i === 0 && cb) cb(); }
            });
        });
    },
    // Bộ hiệu ứng 3 (Màn 4) · Kỵ Sĩ Gương: vết chém ánh bạc cong sắc lẹm xé ngang
    3(a, b, cb) {
        const swing = (ang, R, th, delay) => add({
            dur: .46, delay,
            draw(c, t, k) {
                const p = easeOut(c01(t / .17)), fade = 1 - c01((t - .17) / .29), a0 = -Math.PI / 2 - 1.05, sw = 2.1 * p, oy = R * .22;
                c.save(); c.translate(b[0], b[1]); c.rotate(ang); c.globalAlpha = fade; c.shadowColor = '#9FD8FF'; c.shadowBlur = 22;
                const g = c.createLinearGradient(-R, 0, R, 0); g.addColorStop(0, 'rgba(180,220,255,0)'); g.addColorStop(.35, '#DDE7FF'); g.addColorStop(.6, '#fff'); g.addColorStop(1, '#9FD8FF');
                c.fillStyle = g; c.beginPath();
                const n = 28;
                for (let i = 0; i <= n; i++) { const s = i / n, an = a0 + sw * s, w = Math.pow(Math.sin(Math.PI * s), .8) * th * U; c.lineTo(Math.cos(an) * (R * U + w), Math.sin(an) * (R * U + w) + oy * U); }
                for (let i = n; i >= 0; i--) { const s = i / n, an = a0 + sw * s, w = Math.pow(Math.sin(Math.PI * s), .8) * th * U * .25; c.lineTo(Math.cos(an) * (R * U - w), Math.sin(an) * (R * U - w) + oy * U); }
                c.closePath(); c.fill(); c.restore();
            }
        });
        swing(-.36, 250, 22, 0); swing(.52, 200, 12, .09);
        later(() => { burst(b[0], b[1], { n: 18, cols: ['#fff', '#DDE7FF', '#7DE3FF'], speed: 560, size: 3.5, life: .55 }); }, .16);
        later(() => { if (cb) cb(); }, .15);
    },
    // Bộ hiệu ứng 4 (Màn 5) · Thủ Lĩnh Lò Luyện: dòng tia lửa cam–vàng
    4(a, b, cb) {
        const n = N(18), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        for (let i = 0; i < n; i++) {
            const d = i * .016, dur = .24 + rnd() * .12, off = (rnd() - .5) * 60 * U, col = pick(['#F97316', '#FBBF24', '#FDE68A', '#fff']), w = (2 + rnd() * 3) * U;
            const P = (u) => [a[0] + dx * u + nx * off * Math.sin(Math.PI * u), a[1] + dy * u + ny * off * Math.sin(Math.PI * u)];
            add({
                dur, delay: d,
                draw(c, t, k) {
                    const p = P(k), q = P(Math.max(0, k - .16)); c.lineCap = 'round'; c.strokeStyle = col; c.lineWidth = w; c.globalAlpha = .9;
                    c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(p[0], p[1]); c.stroke(); orb(c, p[0], p[1], w * 3.4, col);
                },
                end() { burst(b[0], b[1], { n: 3, cols: ['#FBBF24', '#F97316'], speed: 280, size: 3, life: .45 }); if (i === (n >> 1) && cb) cb(); }
            });
        }
    },
    // Bộ hiệu ứng 5 (Màn 3) · Đại Ma Vương Zero: chùm tia hắc ám tím–đen từ trượng
    5(a, b, cb) {
        [-1, 0, 1].forEach((i) => {
            const e = [b[0] + i * 56 * U, b[1] + i * 34 * U];
            add({
                dur: .58, delay: i === 0 ? 0 : .05,
                draw(c, t, k) {
                    const g = c01(t / .11), fade = 1 - c01((t - .36) / .22), x = lerp(a[0], e[0], g), y = lerp(a[1], e[1], g), pl = 1 + .18 * Math.sin(t * 60);
                    c.lineCap = 'round'; c.globalAlpha = fade;
                    const ln = (w, col, al, op) => { c.globalCompositeOperation = op; c.globalAlpha = fade * al; c.strokeStyle = col; c.lineWidth = w * U * pl; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(x, y); c.stroke(); };
                    ln(46, '#7C3AED', .3, 'lighter'); ln(26, '#A855F7', .55, 'lighter'); ln(13, '#0a0314', .96, 'source-over'); ln(3, '#E9D5FF', .95, 'lighter');
                },
                end() { burst(e[0], e[1], { n: 12, cols: ['#A855F7', '#E9D5FF', '#fff'], speed: 380, size: 4, life: .6 }); }
            });
        });
        later(() => { ring(b[0], b[1], { col: '#8B5CF6', to: 120, life: .4 }); if (cb) cb(); }, .13);
    }
};

/* =====================================================================
   CHIÊU ĐẶC BIỆT — chữ kí (a, b, cb, x): x.ga / x.gb = chân Boss / chân Hero (toạ độ màn hình)
   ===================================================================== */
const SPECIAL = {
    // Boss 1: sóng xung kích hổ phách + đá nhọn trồi lên + rung mạnh
    1(a, b, cb, x) {
        shake(17, 760);
        for (let i = 0; i < 3; i++) ring(x.ga[0], x.ga[1], { col: '#F59E0B', to: W * .55 / U, sy: .3, w: 16, life: .85, delay: i * .14 });
        flash('#F59E0B', .22, .4, .3);
        const gy = x.gb[1], x0 = x.ga[0], x1 = x.gb[0], n = 10;
        const sp = Array.from({ length: n }, (_, i) => { const f = i / (n - 1); return { x: lerp(x0, x1 + (x1 - x0) * .3, f) + (rnd() - .5) * 28 * U, d: .08 + f * .44, h: (80 + rnd() * 90) * U, w: (28 + rnd() * 22) * U }; });
        add({
            dur: 1.6, op: 'source-over',
            draw(c, t) {
                for (const s of sp) {
                    const u = t - s.d; if (u < 0) continue;
                    const h = s.h * easeBack(c01(u / .17)) * (1 - c01((u - .6) / .3)); if (h <= 1) continue;
                    const g = c.createLinearGradient(0, gy, 0, gy - h); g.addColorStop(0, '#2B2030'); g.addColorStop(.6, '#8A4A18'); g.addColorStop(1, '#F59E0B');
                    c.fillStyle = g; c.shadowColor = '#F59E0B'; c.shadowBlur = 14; c.beginPath(); c.moveTo(s.x - s.w / 2, gy); c.lineTo(s.x + s.w * .08, gy - h); c.lineTo(s.x + s.w / 2, gy); c.closePath(); c.fill();
                    c.shadowBlur = 0; c.strokeStyle = '#FFD27A'; c.lineWidth = 2; c.stroke();
                }
            }
        });
        sp.forEach((s) => burst(s.x, gy, { n: 6, shape: 'poly', cols: ['#4A5080', '#2B3060', '#F59E0B'], speed: 330, angle: -Math.PI / 2, spread: 1.3, size: 8, op: 'source-over', delay: s.d }));
        later(() => { if (cb) cb(); }, .52);
    },
    // Boss 2: lốc xoáy ký tự toán + tia sét tím giáng xuống
    2(a, b, cb, x) {
        shake(9, 900, .5);
        const cx0 = b[0], baseY = x.gb[1], Ht = H * .56, gl = ['x²', 'x³', '+', '−', 'x', '=', '2x', '·'];
        const gs = Array.from({ length: N(48) }, () => ({ h: rnd(), th: rnd() * TAU, sp: 4 + rnd() * 3, g: pick(gl), s: (17 + rnd() * 13) * U, col: pick(['#E9D5FF', '#C084FC', '#A855F7', '#fff']) }));
        add({
            dur: 1.7,
            draw(c, t) {
                const env = Math.min(1, t / .35) * (1 - c01((t - 1.35) / .35));
                const g = c.createLinearGradient(0, baseY, 0, baseY - Ht); g.addColorStop(0, rgba('#A855F7', .38 * env)); g.addColorStop(1, rgba('#A855F7', 0));
                c.fillStyle = g; c.beginPath(); c.moveTo(cx0 - 20 * U, baseY); c.lineTo(cx0 + 20 * U, baseY); c.lineTo(cx0 + 150 * U, baseY - Ht); c.lineTo(cx0 - 150 * U, baseY - Ht); c.closePath(); c.fill();
                c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#A855F7'; c.shadowBlur = 10;
                for (const q of gs) {
                    const hh = (q.h + t * .12) % 1, rr = (16 + hh * 125) * U, th = q.th + t * q.sp * (1.25 - hh * .4);
                    const px = cx0 + Math.cos(th) * rr, py = baseY - hh * Ht + Math.sin(th) * rr * .22, d = (Math.sin(th) + 1) / 2;
                    c.globalAlpha = env * (.35 + .65 * d) * (1 - hh * .35); c.font = '700 ' + (q.s * (.7 + .5 * d)).toFixed(1) + 'px ' + MATH; c.fillStyle = q.col; c.fillText(q.g, px, py);
                }
            }
        });
        [.55, .82, 1.06].forEach((d, i) => bolt([b[0] + (i - 1) * 90 * U + (rnd() - .5) * 30 * U, -20], [b[0] + (i - 1) * 26 * U, b[1] + 24 * U], d, i === 0 ? cb : null));
    },
    // Bộ hiệu ứng 3 (Màn 4): gương lục giác vỡ vụn + chớp đảo màu cyan/đỏ 250ms + mảnh kính bay
    3(a, b, cb) {
        const r = 150 * U, vx = Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * TAU - Math.PI / 6), Math.sin(i / 6 * TAU - Math.PI / 6)]);
        add({
            dur: .52, op: 'source-over',
            draw(c, t, k) {
                const s = easeBack(c01(t / .28)), rr = r * s;
                c.save(); c.translate(b[0], b[1]); c.globalAlpha = c01(t / .12);
                const g = c.createLinearGradient(-rr, -rr, rr, rr); g.addColorStop(0, 'rgba(190,245,255,.55)'); g.addColorStop(.5, 'rgba(70,150,210,.38)'); g.addColorStop(1, 'rgba(20,60,120,.6)');
                c.fillStyle = g; c.shadowColor = '#7DE3FF'; c.shadowBlur = 28; path(c, vx, rr); c.fill();
                c.shadowBlur = 0; c.strokeStyle = '#E8FBFF'; c.lineWidth = 4 * U; c.stroke();
                c.lineWidth = 1.2; c.strokeStyle = 'rgba(255,255,255,.6)'; c.beginPath(); vx.forEach((p) => { c.moveTo(0, 0); c.lineTo(p[0] * rr, p[1] * rr); }); c.stroke();
                c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(-rr * .5, -rr * .85); c.lineTo(-rr * .15, -rr * .85); c.lineTo(rr * .45, rr * .8); c.lineTo(rr * .1, rr * .8); c.closePath(); c.fill();
                if (k > .78) { c.strokeStyle = '#fff'; c.lineWidth = 2.2; c.beginPath(); for (let i = 0; i < 7; i++) { const an = i * .9 + .3, L2 = rr * (.3 + (k - .78) * 3.2); c.moveTo(0, 0); c.lineTo(Math.cos(an) * L2, Math.sin(an) * L2); } c.stroke(); }
                c.restore();
            }
        });
        flash('#22E3FF', .38, .09, .5); flash('#FF2E55', .38, .09, .59); flash('#22E3FF', .32, .08, .68);        // ≈250 ms
        burst(b[0], b[1], { n: 46, shape: 'tri', cols: ['#BFF6FF', '#E8FBFF', '#7DE3FF', '#FF8FA3'], speed: 780, size: 15, g: 900, life: 1.1, op: 'source-over', delay: .5, jx: 150, jy: 150 });
        burst(b[0], b[1], { n: 26, cols: ['#fff', '#7DE3FF'], speed: 640, size: 3.5, delay: .5 });
        ring(b[0], b[1], { col: '#E8FBFF', to: 210, delay: .5, w: 10 }); shake(13, 520, .5);
        later(() => { if (cb) cb(); }, .5);
    },
    // Bộ hiệu ứng 4 (Màn 5): cầu lửa tích tụ rồi tách thành 5 tia nổ tung
    4(a, b, cb) {
        const T0 = .52;
        add({
            dur: T0,
            draw(c, t, k) {
                fire(c, a[0], a[1], lerp(8, 52, easeOut(k)) * U);
                for (let i = 0; i < 9; i++) { const an = i / 9 * TAU + t * 5, d = (1 - k) * (120 + (i % 3) * 30) * U; c.globalAlpha = .9; c.fillStyle = i % 2 ? '#FBBF24' : '#F97316'; c.beginPath(); c.arc(a[0] + Math.cos(an) * d, a[1] + Math.sin(an) * d, 3 * U, 0, TAU); c.fill(); }
            }
        });
        [[-300, -70], [-150, 70], [0, 0], [150, 56], [300, -60]].forEach((o, i) => {
            const tx = cl(b[0] + o[0] * U, 40, W - 40), ty = cl(b[1] + o[1] * U, H * .2, H * .86);
            add({
                dur: .42, delay: T0 + i * .07,
                draw(c, t, k) {
                    const px = lerp(a[0], tx, k), py = lerp(a[1], ty, k) - Math.sin(k * Math.PI) * 70 * U;
                    for (let j = 6; j >= 1; j--) { const kk = Math.max(0, k - j * .03), qx = lerp(a[0], tx, kk), qy = lerp(a[1], ty, kk) - Math.sin(kk * Math.PI) * 70 * U; c.globalAlpha = 1 - j / 7; c.fillStyle = '#F97316'; c.beginPath(); c.arc(qx, qy, 11 * U * (1 - j / 8), 0, TAU); c.fill(); }
                    c.globalAlpha = 1; fire(c, px, py, (21 - 7 * k) * U);
                },
                end() {
                    burst(tx, ty, { n: 28, cols: ['#F97316', '#FBBF24', '#fff', '#DC2626'], speed: 540, size: 6 }); ring(tx, ty, { col: '#FBBF24', to: 130, w: 10 });
                    flash('#F97316', .1, .2); if (i === 2 && cb) cb(); if (i === 4) shake(13, 480);
                }
            });
        });
    },
    // Bộ hiệu ứng 5 (Màn 3): tối viền màn hình + vòng nhật thực hút hạt sáng rồi nổ tung
    5(a, b, cb, x) {
        const cc = [a[0] - 20 * U, a[1] + 40 * U], reach = Math.max(W, H) * .62;
        vignette(1.9, .88);
        add({
            dur: 1.25,
            draw(c, t) {
                const s = easeBack(c01(t / .35)), out = 1 - c01((t - 1.08) / .17), r = 92 * U * s, px = cc[0], py = cc[1];
                c.lineCap = 'round';
                for (let i = 0; i < 38; i++) { const an = i / 38 * TAU + t * .5, len = r * (1.2 + .4 * Math.pow(Math.sin(i * 5 + t * 6), 2)); c.strokeStyle = 'rgba(245,196,81,' + (.4 * out).toFixed(3) + ')'; c.lineWidth = 2 * U; c.beginPath(); c.moveTo(px + Math.cos(an) * r, py + Math.sin(an) * r); c.lineTo(px + Math.cos(an) * len, py + Math.sin(an) * len); c.stroke(); }
                const g = c.createRadialGradient(px, py, r * .88, px, py, r * 1.55); g.addColorStop(0, 'rgba(255,244,210,' + (.95 * out).toFixed(3) + ')'); g.addColorStop(.25, 'rgba(245,196,81,' + (.55 * out).toFixed(3) + ')'); g.addColorStop(1, 'rgba(245,196,81,0)');
                c.fillStyle = g; c.beginPath(); c.arc(px, py, r * 1.55, 0, TAU); c.fill();
                c.globalCompositeOperation = 'source-over'; c.globalAlpha = out; c.fillStyle = '#04010a'; c.beginPath(); c.arc(px, py, r * .93, 0, TAU); c.fill();
            }
        });
        const ms = Array.from({ length: N(80) }, () => ({ an: rnd() * TAU, d0: (.4 + rnd() * .6) * reach, d: rnd() * .62, tr: .5 + rnd() * .32, s: (2.5 + rnd() * 3.5) * U, col: pick(['#F5C451', '#fff', '#C084FC', '#FDE68A']) }));
        add({
            dur: 1.2,
            draw(c, t) {
                for (const m of ms) {
                    const u = c01((t - m.d) / m.tr); if (t < m.d || u >= 1) continue;
                    const r = m.d0 * (1 - easeIn(u)), an = m.an + u * 2.4;
                    c.globalAlpha = Math.min(1, u * 5); c.fillStyle = m.col; c.beginPath(); c.arc(cc[0] + Math.cos(an) * r, cc[1] + Math.sin(an) * r * .78, m.s * (1 - u * .4), 0, TAU); c.fill();
                }
            }
        });
        flash('#FFFFFF', .85, .45, 1.15); ring(cc[0], cc[1], { col: '#F5C451', to: 520, w: 16, life: .8, delay: 1.15 }); ring(cc[0], cc[1], { col: '#C084FC', to: 380, w: 10, life: .65, delay: 1.2 });
        burst(cc[0], cc[1], { n: 90, cols: ['#F5C451', '#fff', '#C084FC', '#FDE68A'], speed: 760, size: 5, delay: 1.15 });
        shake(24, 850, 1.15);
        later(() => { if (cb) cb(); }, 1.15);
    }
};

// điểm xuất chiêu trên chân dung (tỉ lệ trong khung): gậy, nắm đấm, khiên…
const ORIGIN = { 1: [.5, .42], 2: [.88, .14], 3: [.5, .46], 4: [.5, .4], 5: [.86, .13] };
const HERO_STAFF = [.9, .3];
const CHARGE = { 1: '#F59E0B', 2: '#A855F7', 3: '#7DE3FF', 4: '#F97316', 5: '#8B5CF6' };
const sid = (n) => (SPECIAL[n] ? n : 5);

const castBasicAttack = (stageId, fromEl, toEl, cb) => {
    const o = ORIGIN[sid(stageId)];
    BASIC[sid(stageId)](pt(fromEl, o[0], o[1]), pt(toEl, .5, .45), cb, { ga: pt(fromEl, .5, .95), gb: pt(toEl, .5, .97) });
};
const castSpecialSkill = (stageId, fromEl, toEl, cb) => {
    const o = ORIGIN[sid(stageId)];
    SPECIAL[sid(stageId)](pt(fromEl, o[0], o[1]), pt(toEl, .5, .45), cb, { ga: pt(fromEl, .5, .95), gb: pt(toEl, .5, .97) });
};

// tia phép vàng–xanh của Hero (hai xoắn ốc vàng và lam quấn nhau)
const castHeroBeam = (fromEl, toEl, cb, big) => {
    const a = pt(fromEl, HERO_STAFF[0], HERO_STAFF[1]), b = pt(toEl, .5, .42);
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, dur = big ? .5 : .4, sz = (big ? 15 : 10) * U;
    const P = (u, ph, amp) => { const e = u * (.7 + .3 * u), w = Math.sin(u * 15 + ph) * amp * (1 - u * .5); return [lerp(a[0], b[0], e) + nx * w, lerp(a[1], b[1], e) + ny * w - Math.sin(u * Math.PI) * 30 * U]; };
    add({
        dur,
        draw(c, t, k) {
            for (let j = 22; j >= 0; j--) {
                const u = k - j * .028; if (u < 0) continue;
                const f = 1 - j / 23;
                [[0, '#FFD76A'], [Math.PI, '#38BDF8']].forEach((h) => { const p = P(u, h[0], (big ? 26 : 17) * U); c.globalAlpha = f * .9; c.fillStyle = h[1]; c.beginPath(); c.arc(p[0], p[1], sz * .62 * f + 1.5, 0, TAU); c.fill(); });
            }
            const p = P(k, 0, 0); c.globalAlpha = 1; orb(c, p[0], p[1], sz * 2.1, '#FFD76A'); orb(c, p[0], p[1], sz * 1.3, '#38BDF8', .8);
        },
        end() {
            burst(b[0], b[1], { n: big ? 46 : 28, cols: ['#FFD76A', '#38BDF8', '#fff'], speed: big ? 640 : 480, size: 4.5 }); ring(b[0], b[1], { col: '#FFD76A', to: big ? 230 : 160, w: 10 });
            if (big) { ring(b[0], b[1], { col: '#38BDF8', to: 300, w: 8, delay: .08, life: .65 }); shake(8, 420); }
            if (cb) cb();
        }
    });
};

/* =====================================================================
   BỘ ĐIỀU KHIỂN NHÂN VẬT
   ===================================================================== */
const hitShards = (el, who) => {
    const r = pt(el, .5, .45), cols = who === 'boss' ? ['#BDEBFF', '#E8FBFF', '#38BDF8'] : ['#FFB3C0', '#fff', '#F43F5E'];
    burst(r[0], r[1], { n: 20, shape: 'tri', cols, speed: 560, size: 11, life: .9, op: 'source-over', jx: 60, jy: 60 });
    burst(r[0], r[1], { n: 16, cols: ['#fff', cols[2]], speed: 460, size: 3.5, life: .5 });
};
const makeAnimator = (el, o) => {
    const A = { busy: false, dead: false, state: 'idle', el }, timers = [];
    const T = (fn, ms) => { const id = setTimeout(() => { if (!A.dead && el.isConnected) fn(); }, ms); timers.push(id); return id; };
    const re = (c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
    const pose = (p) => { el.classList.toggle('pose-atk', p === 'atk'); el.classList.toggle('pose-vid', p === 'vid'); };
    const idle = () => { ['a-attack', 'a-skill', 'a-hit', 'freeze', 'flash', 'charging'].forEach((c) => el.classList.remove(c)); pose(null); A.busy = false; A.state = 'idle'; };
    const guard = () => !A.dead && A.state !== 'defeated' && el.isConnected;
    el.classList.add(o.who === 'boss' ? 'is-boss' : 'is-hero');

    // bóng mờ tốc độ: ảnh chụp tư thế hiện tại, đặt cố định tại chỗ rồi mờ dần (để lại vệt khi thân lao đi)
    const ghost = () => {
        const cur = el.querySelector(el.classList.contains('pose-atk') ? '.pose.atk' : '.pose.idle'); if (!cur || cur.tagName !== 'IMG') return;
        const r = cur.getBoundingClientRect(), g = document.createElement('img');
        g.className = 'afterimg'; g.alt = ''; g.src = cur.currentSrc || cur.src;
        g.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;--ai:' + (getComputedStyle(el).getPropertyValue('--aura').trim() || '#7DE3FF');
        document.body.appendChild(g); setTimeout(() => g.remove(), 450);
    };
    // đánh thường: nhún lấy đà 110ms → lao trượt trên sàn (3 bóng mờ) → dáng ra đòn + tung đòn khi tới nơi → nhảy lùi về chỗ cũ
    A.attack = (toEl, cb) => {
        if (A.busy || !guard()) return false;
        A.busy = true; A.state = 'attack'; re('a-attack');
        T(() => pose('atk'), 130);
        for (let i = 0; i < (low() ? 1 : 3); i++) T(ghost, 150 + i * 60);
        T(() => { if (o.who === 'boss') castBasicAttack(o.id, el, toEl, cb); else castHeroBeam(el, toEl, cb, false); }, 380);
        T(() => pose(null), 700);
        T(idle, 1000);
        return true;
    };
    // chiêu đặc biệt: nâng người 18px + vòng ma trận dưới chân 450ms → ảnh/video → phóng chiêu → thu về
    A.skill = (toEl, cb) => {
        if (A.busy || !guard()) return false;
        A.busy = true; A.state = 'skill'; re('a-skill');
        const cc = o.who === 'boss' ? CHARGE[sid(o.id)] : '#FFD76A';
        el.classList.add('charging');         // vòng ma trận dưới chân sáng rực + quay nhanh (CSS), thân nâng 18px
        const c0 = pt(el, .5, .5);
        add({ dur: .45, draw(c, t, k) { for (let i = 0; i < 12; i++) { const an = i / 12 * TAU + t * 6, d = (1 - k) * (130 + (i % 4) * 26) * U; c.globalAlpha = .9; c.fillStyle = i % 2 ? '#fff' : cc; c.beginPath(); c.arc(c0[0] + Math.cos(an) * d, c0[1] + Math.sin(an) * d * .8, 3.2 * U, 0, TAU); c.fill(); } } });
        let over = false;
        const done = () => { if (over) return; over = true; if (!A.dead) { const v = el.querySelector('video.pose'); if (v) { try { v.pause(); } catch (x) { /* bỏ qua */ } } idle(); } };
        T(() => {
            const v = o.who === 'boss' && o.id === 5 ? el.querySelector('video.pose') : null;
            if (v) {
                pose('vid');
                try { v.currentTime = 0; const pr = v.play(); if (pr && pr.catch) pr.catch(() => pose('atk')); } catch (x) { pose('atk'); }
                v.onended = done;
                timers.push(setTimeout(done, Math.min(7000, ((v.duration || 2.6) * 1000) + 300)));
            } else { pose('atk'); T(done, 1050); }
            if (o.who === 'boss') castSpecialSkill(o.id, el, toEl, cb); else castHeroBeam(el, toEl, cb, true);
        }, 450);
        return true;
    };
    // trúng đòn: khựng 70ms (hit-stop) + chớp trắng + giật lùi + vỡ mảnh
    A.hit = () => {
        if (!guard()) return;
        el.classList.add('freeze', 'flash');
        T(() => { el.classList.remove('freeze'); re('a-hit'); hitShards(el, o.who); }, 70);
        T(() => el.classList.remove('flash'), 190);
        T(() => el.classList.remove('a-hit'), 760);
    };
    // thất bại: rạn nứt ánh sáng, nghiêng dần, tan thành hạt sáng bay lên
    A.defeat = () => {
        if (A.dead || A.state === 'defeated') return;
        idle(); A.state = 'defeated'; A.busy = true; re('a-defeat');
        const r = el.getBoundingClientRect(), c0 = pt(el, .5, .6);
        burst(c0[0], c0[1], { n: 90, cols: ['#fff', '#BDEBFF', '#F5C451', '#C084FC'], speed: 70, angle: -Math.PI / 2, spread: 1.6, g: -130, size: 4.2, life: 1.9, delay: .55, jx: r.width * .8 / U, jy: r.height * .7 / U });
        ring(c0[0], c0[1], { col: '#F5C451', to: 260, life: .9, delay: .5 });
    };
    A.idle = idle;
    A.destroy = () => { A.dead = true; timers.forEach(clearTimeout); timers.length = 0; };
    return A;
};
const BossAnimator = (el, stageId) => makeAnimator(el, { who: 'boss', id: stageId || 5 });
const HeroAnimator = (el) => makeAnimator(el, { who: 'hero' });

/* ---------------- chữ bay lên: -25, PHÁ GIÁP!, CHÍ MẠNG! ---------------- */
const floatText = (target, text, kind, delayMs) => {
    const go = () => {
        const p = pt(target, .5, .24), e = document.createElement('b');
        e.className = 'ft ft-' + (kind || 'dmg'); e.textContent = text;
        e.style.left = (p[0] + (rnd() - .5) * 36) + 'px'; e.style.top = p[1] + 'px';
        document.body.appendChild(e); setTimeout(() => e.remove(), 1500);
    };
    if (delayMs) setTimeout(go, delayMs); else go();
};

/* ---------------- bụi ma thuật trôi nổi (màn hình đăng nhập / bản đồ) ---------------- */
const dust = (canvas, o) => {
    o = o || {};
    const c = canvas.getContext('2d'), cols = o.cols || ['#FFE9A6', '#F5C451', '#7DE3FF', '#E9D5FF'];
    let w = 0, h = 0, ps = [], prev = performance.now();
    const fit = () => {
        const d = Math.min(2, window.devicePixelRatio || 1); w = canvas.clientWidth || window.innerWidth; h = canvas.clientHeight || window.innerHeight;
        canvas.width = w * d; canvas.height = h * d; c.setTransform(d, 0, 0, d, 0, 0);
    };
    fit();
    ps = Array.from({ length: Math.max(6, Math.round((o.n || 80) * (low() ? .3 : 1))) }, () => ({ x: rnd(), y: rnd(), r: 1 + rnd() * 2.6, vx: (rnd() - .5) * .014, vy: -.006 - rnd() * .024, ph: rnd() * TAU, sp: .6 + rnd() * 1.6, col: pick(cols) }));
    const onResize = () => { if (canvas.isConnected) fit(); else window.removeEventListener('resize', onResize); };
    window.addEventListener('resize', onResize);
    const frame = (now) => {
        if (!canvas.isConnected) { window.removeEventListener('resize', onResize); return; }
        const dt = Math.min(.05, (now - prev) / 1000); prev = now;
        c.clearRect(0, 0, w, h); c.globalCompositeOperation = 'lighter';
        for (const p of ps) {
            p.x += p.vx * dt + Math.sin(now / 2400 + p.ph) * .0004; p.y += p.vy * dt;
            if (p.y < -.03) { p.y = 1.03; p.x = rnd(); } if (p.x < -.03) p.x = 1.03; if (p.x > 1.03) p.x = -.03;
            const a = .25 + .75 * Math.abs(Math.sin(now / 1000 * p.sp + p.ph));
            c.globalAlpha = a * .8; orb(c, p.x * w, p.y * h, p.r * 3.4 * Math.max(.7, w / 1366), p.col, a);
        }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
};

/* ---------------- nghiêng 3D theo con trỏ cho thẻ đáp án dạng nút ---------------- */
const TILT = '.chip,.xs button,.stmt,.mpop .opt';
document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || low()) return;
    const c = e.target.closest && e.target.closest(TILT);
    if (!c || c.disabled) return;
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--ry', ((x - .5) * 16).toFixed(1) + 'deg'); c.style.setProperty('--rx', ((.5 - y) * 14).toFixed(1) + 'deg');
    c.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); c.style.setProperty('--my', (y * 100).toFixed(0) + '%');
});
document.addEventListener('pointerout', (e) => {
    const c = e.target.closest && e.target.closest(TILT);
    if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); }
});

window.SkillVFX = { BossAnimator, HeroAnimator, castBasicAttack, castSpecialSkill, castHeroBeam, floatText, shake, dust, burst, ring, flash, errors };
})();
