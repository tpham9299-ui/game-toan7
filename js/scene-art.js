/* =====================================================================
   scene-art.js — cảnh nền riêng từng ải (SVG nội tuyến) + hạt Canvas bay lơ lửng
   SceneArt.bg(id)               → chuỗi <svg class="bg"> cho ải có cảnh riêng, hoặc null
   SceneArt.ambient(canvas, id)  → đom đóm (Ải 1) / bụi sao + kí hiệu toán (Ải 2); tự dừng khi canvas rời khỏi trang
   Phiên 3–4 thêm cảnh cho Ải 3–5 bằng cách thêm vào SCENES.
   Hoạt hoạ dùng CSS (arena-3d.css) nên chế độ fx-low tắt được; ảnh trong assets/ vẫn được ưu tiên hơn.
   ===================================================================== */
(function () {
'use strict';
const rng = (seed) => { let a = seed; return () => (a = (a * 9301 + 49297) % 233280) / 233280; };
const f1 = (v) => (+v).toFixed(1);

/* ---------- ẢI 1: cổng vòm đá Gothic, dây leo lam ngọc, 2 đuốc, trời chạng vạng tím ---------- */
const scene1 = () => {
    const r = rng(11), stars = Array.from({ length: 70 }, () => `<circle cx="${f1(r() * 1600)}" cy="${f1(r() * 430)}" r="${f1(.6 + r() * 1.5)}" fill="#fff" opacity="${f1(.3 + r() * .6)}"/>`).join('');
    // dây leo bò theo hai bên vòm: đường cong + các lá + các nút sáng
    const vine = (side) => {
        const s = side < 0 ? -1 : 1, X = (x) => 800 + s * x;
        const d = `M${X(300)} 790 C${X(330)} 700 ${X(262)} 640 ${X(300)} 560 S${X(330)} 440 ${X(292)} 380 S${X(250)} 250 ${X(190)} 190 S${X(110)} 110 ${X(40)} 84`;
        const leaves = Array.from({ length: 16 }, (_, i) => {
            const t = i / 15, x = X(300 - t * 262 + Math.sin(t * 9) * 22), y = 790 - t * 706 + Math.cos(t * 7) * 8, rot = (side < 0 ? -1 : 1) * (30 + r() * 80);
            return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(9 + r() * 6)}" ry="${f1(4 + r() * 3)}" transform="rotate(${f1(rot)} ${f1(x)} ${f1(y)})" fill="#12806f" stroke="#34E0C8" stroke-width="1"/>`;
        }).join('');
        const nodes = Array.from({ length: 9 }, (_, i) => {
            const t = (i + .5) / 9, x = X(300 - t * 262 + Math.sin(t * 9) * 22), y = 790 - t * 706 + Math.cos(t * 7) * 8;
            return `<circle class="vnode" style="animation-delay:-${f1(r() * 3)}s" cx="${f1(x)}" cy="${f1(y)}" r="${f1(3 + r() * 2.5)}" fill="#C9FFF6"/><circle cx="${f1(x)}" cy="${f1(y)}" r="10" fill="#34E0C8" opacity=".22"/>`;
        }).join('');
        return `<path d="${d}" fill="none" stroke="#0a4a44" stroke-width="9" stroke-linecap="round"/><path class="vine" d="${d}" fill="none" stroke="#34E0C8" stroke-width="3.4" stroke-linecap="round"/>${leaves}${nodes}`;
    };
    const torch = (x) => `<g transform="translate(${x} 0)">
        <ellipse class="tglow" cx="0" cy="505" rx="150" ry="120" fill="url(#s1-tg)"/>
        <rect x="-9" y="560" width="18" height="230" fill="url(#s1-stone)"/><rect x="-20" y="780" width="40" height="22" fill="#1a1e3c" stroke="#5b6296"/>
        <path d="M-30 520 H30 L20 568 H-20Z" fill="#241a3a" stroke="#F5C451" stroke-width="2.5"/><path d="M-30 520 H30" stroke="#FFE9A6" stroke-width="3"/>
        <path class="flame" d="M0 440 C-26 478 -30 508 0 522 C30 508 26 478 0 440Z" fill="#FF8A2B"/>
        <path class="flame b" d="M0 468 C-15 490 -16 508 0 518 C16 508 15 490 0 468Z" fill="#FFD37A"/>
        <path class="flame" d="M0 488 C-6 500 -6 510 0 516 C6 510 6 500 0 488Z" fill="#fff6d6"/></g>`;
    return `<defs>
        <linearGradient id="s1-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0624"/><stop offset=".45" stop-color="#27124f"/><stop offset=".78" stop-color="#5b2a78"/><stop offset="1" stop-color="#b0587a"/></linearGradient>
        <linearGradient id="s1-stone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0b0d1f"/><stop offset=".4" stop-color="#3a406e"/><stop offset=".7" stop-color="#20254a"/><stop offset="1" stop-color="#06070f"/></linearGradient>
        <linearGradient id="s1-arch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#454c82"/><stop offset=".5" stop-color="#2a3060"/><stop offset="1" stop-color="#14183a"/></linearGradient>
        <radialGradient id="s1-portal" cx=".5" cy=".62" r=".7"><stop offset="0" stop-color="#d6fff8"/><stop offset=".22" stop-color="#34E0C8"/><stop offset=".55" stop-color="#0c5560"/><stop offset="1" stop-color="#030a18"/></radialGradient>
        <radialGradient id="s1-tg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFB454" stop-opacity=".6"/><stop offset="1" stop-color="#FFB454" stop-opacity="0"/></radialGradient>
        <linearGradient id="s1-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1840"/><stop offset="1" stop-color="#05060f"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#s1-sky)"/>${stars}
    <circle cx="250" cy="150" r="46" fill="#FFE9C8" opacity=".9"/><circle cx="270" cy="138" r="42" fill="#1a0f3e"/>
    <path d="M0 620 L110 520 L210 590 L330 470 L450 600 L560 540 L620 600 V900 H0Z M980 600 L1060 540 L1170 610 L1290 480 L1420 590 L1500 520 L1600 600 V900 H980Z" fill="#150c34" opacity=".95"/>
    <g fill="#120a2c"><rect x="60" y="430" width="46" height="260"/><path d="M52 436 L83 360 L114 436Z"/><rect x="1440" y="410" width="54" height="280"/><path d="M1432 416 L1467 330 L1502 416Z"/></g>
    <rect x="0" y="690" width="1600" height="210" fill="url(#s1-floor)"/>
    <path d="M0 790 Q800 700 1600 790" stroke="#34E0C8" stroke-opacity=".25" stroke-width="2" fill="none"/>
    <g fill="url(#s1-stone)" stroke="#05060f" stroke-width="2"><rect x="380" y="260" width="110" height="540"/><rect x="1110" y="260" width="110" height="540"/><rect x="350" y="230" width="170" height="40"/><rect x="1080" y="230" width="170" height="40"/><rect x="340" y="770" width="190" height="34"/><rect x="1070" y="770" width="190" height="34"/></g>
    <path d="M500 790 V360 C500 220 650 110 800 56 C950 110 1100 220 1100 360 V790Z" fill="url(#s1-arch)" stroke="#05060f" stroke-width="3"/>
    <path d="M500 790 V360 C500 220 650 110 800 56 C950 110 1100 220 1100 360" fill="none" stroke="#7a82c4" stroke-opacity=".55" stroke-width="2"/>
    <g stroke="#0a0c20" stroke-width="3" opacity=".8">${Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (.08 + i * .105); return `<path d="M${f1(800 - Math.cos(a) * 310)} ${f1(360 - Math.sin(a) * 280)} L${f1(800 - Math.cos(a) * 220)} ${f1(360 - Math.sin(a) * 200)}" fill="none"/>`; }).join('')}</g>
    <path d="M592 790 V392 C592 282 692 190 800 148 C908 190 1008 282 1008 392 V790Z" fill="url(#s1-portal)" stroke="#05060f" stroke-width="3"/>
    <path d="M592 790 V392 C592 282 692 190 800 148 C908 190 1008 282 1008 392" fill="none" stroke="#9ffcec" stroke-opacity=".7" stroke-width="2.5"/>
    <g fill="#04101a" opacity=".35"><path d="M720 790 L800 560 L880 790Z"/><path d="M640 790 L800 640 L960 790Z"/></g>
    <path d="M770 36 H830 L842 92 H758Z" fill="#2c3260" stroke="#F5C451" stroke-width="2.5"/><text x="800" y="76" text-anchor="middle" font-family="'Playfair Display',Georgia,serif" font-size="34" font-weight="700" fill="#F5C451">x</text>
    <g font-family="'Playfair Display',Georgia,serif" font-size="30" font-weight="700" fill="#34E0C8" opacity=".85" text-anchor="middle"><text x="435" y="420">+</text><text x="435" y="520">x²</text><text x="435" y="620">=</text><text x="1165" y="420">−</text><text x="1165" y="520">x</text><text x="1165" y="620">3</text></g>
    ${vine(-1)}${vine(1)}${torch(300)}${torch(1300)}
    <g stroke="#2a2f5e" stroke-width="2" fill="#0d0f26"><path d="M470 800 H1130 V830 H440Z"/><path d="M420 830 H1180 V870 H380Z"/></g>
    <path class="mist" d="M0 820 Q200 780 420 826 T860 810 T1300 830 T1600 800 V900 H0Z" fill="#8f6bd0" opacity=".14"/>`;
};

/* ---------- ẢI 2: tháp thiên văn thư viện, kính màu, sách cổ, vòng quỹ đạo tinh tú ---------- */
const scene2 = () => {
    const r = rng(23), pal = ['#5B3FB0', '#8B5CF6', '#C084FC', '#F5C451', '#38BDF8', '#F43F5E', '#34D399', '#7C3AED'];
    const shelf = (x0, w) => {
        let out = `<rect x="${x0}" y="0" width="${w}" height="900" fill="#150b2e"/>`;
        for (let row = 0; row < 7; row++) {
            const y = 70 + row * 112; let x = x0 + 8;
            while (x < x0 + w - 18) {
                const bw = 12 + r() * 16, bh = 62 + r() * 34, lean = r() < .08 ? (r() - .5) * 10 : 0;
                out += `<rect x="${f1(x)}" y="${f1(y + 100 - bh)}" width="${f1(bw)}" height="${f1(bh)}" fill="${pal[(r() * pal.length) | 0]}" opacity="${f1(.55 + r() * .4)}" stroke="#0a0518" stroke-width="1.5" transform="rotate(${f1(lean)} ${f1(x)} ${y + 100})"/><rect x="${f1(x + bw / 2 - 1)}" y="${f1(y + 100 - bh + 10)}" width="2" height="${f1(bh * .3)}" fill="#FFE9A6" opacity=".6"/>`;
                x += bw + 1.5;
            }
            out += `<rect x="${x0}" y="${y + 100}" width="${w}" height="12" fill="#3b2412" stroke="#8a5a16" stroke-width="1.5"/>`;
        }
        return out;
    };
    // kính màu: 12 múi + gờ chì
    const pane = Array.from({ length: 12 }, (_, i) => {
        const a0 = i / 12 * 2 * Math.PI - Math.PI / 2, a1 = (i + 1) / 12 * 2 * Math.PI - Math.PI / 2, R = 230, ri = 70;
        const P = (a, rr) => `${f1(800 + Math.cos(a) * rr)} ${f1(330 + Math.sin(a) * rr)}`;
        return `<path d="M${P(a0, ri)} L${P(a0, R)} A${R} ${R} 0 0 1 ${P(a1, R)} L${P(a1, ri)} A${ri} ${ri} 0 0 0 ${P(a0, ri)}Z" fill="${pal[i % 8]}" opacity=".85" stroke="#1a0d36" stroke-width="5"/><path d="M${P((a0 + a1) / 2, 100)} L${P((a0 + a1) / 2, 200)}" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>`;
    }).join('');
    const ring = (rx, ry, rot, cls, planet) => `<g transform="rotate(${rot} 800 330)"><g class="orbit ${cls}"><ellipse cx="800" cy="330" rx="${rx}" ry="${ry}" fill="none" stroke="#FFE9A6" stroke-width="2.5" stroke-opacity=".75"/><ellipse cx="800" cy="330" rx="${rx}" ry="${ry}" fill="none" stroke="#C084FC" stroke-width="7" stroke-opacity=".18"/><circle cx="${800 + rx}" cy="330" r="${planet}" fill="#FFF3C4" stroke="#F5C451" stroke-width="2"/></g></g>`;
    const fbook = (x, y, rot, c, d) => `<g transform="translate(${x} ${y}) rotate(${rot})"><g class="fbook" style="animation-delay:-${d}s"><path d="M-34 -22 H0 V24 H-34Z" fill="${c}" stroke="#0a0518" stroke-width="2"/><path d="M0 -22 H34 V24 H0Z" fill="${c}" opacity=".8" stroke="#0a0518" stroke-width="2"/><path d="M-30 -14 H-6 M-30 -6 H-8 M6 -14 H30 M6 -6 H26" stroke="#FFE9A6" stroke-width="2" opacity=".7"/></g></g>`;
    return `<defs>
        <radialGradient id="s2-bg" cx=".5" cy=".36" r=".85"><stop offset="0" stop-color="#4a2a96"/><stop offset=".5" stop-color="#1e1050"/><stop offset="1" stop-color="#07041a"/></radialGradient>
        <linearGradient id="s2-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9D5FF" stop-opacity=".5"/><stop offset="1" stop-color="#E9D5FF" stop-opacity="0"/></linearGradient>
        <linearGradient id="s2-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1a58"/><stop offset="1" stop-color="#06031a"/></linearGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#s2-bg)"/>
    ${shelf(0, 330)}${shelf(1270, 330)}
    <path d="M330 0 V900 M1270 0 V900" stroke="#F5C451" stroke-opacity=".5" stroke-width="3"/>
    <g class="beams" fill="url(#s2-beam)"><path class="beam" d="M640 450 L430 900 H720Z"/><path class="beam b" d="M800 560 L720 900 H880Z"/><path class="beam" d="M960 450 L1170 900 H880Z"/></g>
    <circle cx="800" cy="330" r="262" fill="#120a30" stroke="#8a5a16" stroke-width="12"/><circle cx="800" cy="330" r="262" fill="none" stroke="#F5C451" stroke-width="3"/>
    ${pane}<circle cx="800" cy="330" r="70" fill="#1a0d36" stroke="#F5C451" stroke-width="4"/><circle cx="800" cy="330" r="44" fill="#FFE9A6" opacity=".9"/>
    <text x="800" y="347" text-anchor="middle" font-family="'Playfair Display',Georgia,serif" font-size="48" font-weight="700" fill="#5E3C0C">P</text>
    ${ring(330, 92, -18, 'o1', 11)}${ring(300, 70, 24, 'o2', 9)}${ring(360, 140, 72, 'o3', 12)}
    ${fbook(470, 250, -18, '#7C3AED', 0)}${fbook(1150, 220, 14, '#F43F5E', 2)}${fbook(560, 560, 22, '#38BDF8', 4)}${fbook(1060, 600, -12, '#F5C451', 1)}${fbook(380, 430, 8, '#34D399', 3)}
    <g fill="#08051a" opacity=".92"><path d="M1170 790 L1230 640 L1252 648 L1196 796Z"/><path d="M1190 680 L1380 560 L1392 584 L1210 706Z"/><rect x="1330" y="548" width="76" height="28" rx="6" transform="rotate(-28 1368 562)"/><path d="M1190 800 L1130 880 H1260Z"/></g>
    <rect y="690" width="1600" height="210" fill="url(#s2-floor)"/>
    <g fill="none" stroke="#F5C451" stroke-opacity=".5"><ellipse cx="800" cy="800" rx="420" ry="70" stroke-width="2"/><ellipse cx="800" cy="800" rx="300" ry="48" stroke-width="1.5" stroke-dasharray="6 10"/><path d="M800 730 L1010 830 H590Z M800 870 L590 770 H1010Z" stroke-width="1.4"/></g>
    <g stroke="#fff" opacity=".06"><path d="M800 700 V900 M600 710 L260 900 M1000 710 L1340 900 M0 780 H1600"/></g>`;
};

const SCENES = { 1: scene1, 2: scene2 };
const bg = (id) => SCENES[id] ? `<svg class="bg" aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">${SCENES[id]()}</svg>` : null;

/* ---------- hạt Canvas lơ lửng (nằm trong .scene, dưới nhân vật và bia đá) ---------- */
const GLYPHS = ['+', '−', 'x²', '3x', '5', 'x', '=', '−2x', 'x³'];
const ambient = (canvas, id) => {
    const cx = canvas.getContext('2d'), reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0;
    const fit = () => { const d = Math.min(2, window.devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = Math.max(1, W * d); canvas.height = Math.max(1, H * d); cx.setTransform(d, 0, 0, d, 0, 0); };
    fit();
    try { new ResizeObserver(fit).observe(canvas); } catch (e) { window.addEventListener('resize', fit); }
    const r = rng(id * 97 + 5);
    const N = id === 1 ? 34 : 64;
    const ps = Array.from({ length: N }, () => ({ x: r(), y: r(), s: .4 + r() * .9, ph: r() * 6.28, sp: .4 + r() * 1.2, g: id === 2 && r() < .22 ? GLYPHS[(r() * GLYPHS.length) | 0] : null, c: id === 1 ? (r() < .7 ? '120,255,220' : '180,255,160') : (['255,233,166', '196,181,253', '255,255,255', '245,196,81'][(r() * 4) | 0]) }));
    let last = performance.now(), t = 0;
    const tick = (now) => {
        if (!canvas.isConnected) return;
        requestAnimationFrame(tick);
        const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
        cx.clearRect(0, 0, W, H);
        if (reduce || (window.FX && FX.isLow()) || !W) return;
        cx.globalCompositeOperation = 'lighter';
        ps.forEach((p) => {
            if (id === 1) {                       // đom đóm: lượn nhẹ quanh chỗ, nhấp nháy
                p.x += Math.cos(t * p.sp + p.ph) * .018 * dt; p.y += Math.sin(t * p.sp * .8 + p.ph) * .02 * dt;
                const a = .25 + .75 * Math.max(0, Math.sin(t * p.sp * 1.7 + p.ph)), rad = 3 + p.s * 5;
                const x = ((p.x % 1) + 1) % 1 * W, y = (.18 + (((p.y % 1) + 1) % 1) * .7) * H;
                const gr = cx.createRadialGradient(x, y, 0, x, y, rad * 3.4);
                gr.addColorStop(0, `rgba(${p.c},${a})`); gr.addColorStop(.35, `rgba(${p.c},${a * .35})`); gr.addColorStop(1, `rgba(${p.c},0)`);
                cx.fillStyle = gr; cx.beginPath(); cx.arc(x, y, rad * 3.4, 0, 6.2832); cx.fill();
            } else {                              // bụi sao trôi lên, kí hiệu toán xoay nhẹ
                p.y -= .012 * p.s * dt; p.x += Math.sin(t * .4 * p.sp + p.ph) * .006 * dt;
                if (p.y < -.05) p.y = 1.05;
                const x = ((p.x % 1) + 1) % 1 * W, y = p.y * H, a = .25 + .6 * (.5 + .5 * Math.sin(t * p.sp * 1.5 + p.ph));
                if (p.g) {
                    cx.save(); cx.translate(x, y); cx.rotate(Math.sin(t * .5 + p.ph) * .5); cx.font = `600 ${12 + p.s * 10}px Cambria,Georgia,serif`; cx.fillStyle = `rgba(${p.c},${a * .6})`; cx.textAlign = 'center'; cx.fillText(p.g, 0, 0); cx.restore();
                } else {
                    const rad = 1 + p.s * 2.2; cx.fillStyle = `rgba(${p.c},${a})`; cx.beginPath(); cx.arc(x, y, rad, 0, 6.2832); cx.fill();
                    cx.fillStyle = `rgba(${p.c},${a * .18})`; cx.beginPath(); cx.arc(x, y, rad * 3.5, 0, 6.2832); cx.fill();
                }
            }
        });
        cx.globalCompositeOperation = 'source-over';
    };
    requestAnimationFrame(tick);
};

window.SceneArt = { bg, ambient, has: (id) => !!SCENES[id] };
})();
