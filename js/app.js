/* =====================================================================
   app.js — điều phối: nhập mã → cốt truyện → 4 pha → hậu kiểm → màn tiếp theo
   ===================================================================== */
(function () {
'use strict';
const M = MathEngine, A = Analytics, { ico, num } = Mechanics;
const $ = (s, r) => (r || document).querySelector(s);
const app = $('#app'), overlay = $('#overlay');
const PIN = '2026';
// Font cục bộ: nạp sẵn để Canvas/WebGL (chữ trên sàn, bia đá) dùng đúng Be Vietnam Pro / Playfair Display
if (document.fonts && document.fonts.load) ['400 1em "Be Vietnam Pro"', '600 1em "Be Vietnam Pro"', '700 1em "Be Vietnam Pro"', '700 1em "Playfair Display"', 'italic 700 1em "Playfair Display"'].forEach(f => document.fonts.load(f, 'xX²Ăắệ0123').catch(() => {}));
const PHASES = ['Hành động', 'Phát biểu', 'Hợp thức hóa', 'Thể chế hóa'];
const TEACHER_LINES = {
    start: ['Lá chắn của ta không nghe thần chú học thuộc đâu!', 'Cứ thử đi, tập sự. Ta chờ xem ngươi tìm thấy gì.'],
    wrong: ['Con số không biết nói dối đâu…', 'Chưa phải. Ngươi có dám thử lại không?', 'Hừm, gần rồi đấy… hay là chưa?'],
    ok: ['Hừ… ngươi nhìn ra rồi sao?', 'Lá chắn của ta… rạn rồi!', 'Chỉ là may mắn thôi!'],
    claim: ['Ta tuyên bố điều này luôn đúng!', 'Cãi được ta không, tập sự?'],
    hit: ['Không thể nào!', 'Quy luật… lại thắng ta sao?']
};
const pick = (a) => a[(Math.random() * a.length) | 0];

/* ---------- tiện ích giao diện ---------- */
const toast = (msg) => {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3000);
};
const screen = (cls, html) => { app.innerHTML = `<section class="screen ${cls}">${html}</section>`; return app.firstElementChild; };
// modal: lock = true → không đóng bằng Esc/nút ✕ (khảo sát hậu kiểm)
const modal = (title, html, { wide, lock, onClose } = {}) => {
    const el = document.createElement('div'); el.className = 'modal';
    el.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${M.esc(title)}" tabindex="-1"><div class="sheet-h"><h2>${M.esc(title)}</h2>${lock ? '' : `<button type="button" class="btn btn-ghost icon-btn" data-close aria-label="Đóng">${ico('x')}</button>`}</div><div data-body>${html}</div></div>`;
    const before = document.activeElement;
    const close = () => {
        if (!el.isConnected) return;
        document.removeEventListener('keydown', key); el.remove();
        if (before && before.isConnected) before.focus({ preventScroll: true });
        if (onClose) onClose();
    };
    const key = (e) => {
        if (el !== overlay.lastElementChild) return;
        if (e.key === 'Escape' && !lock) close();
        if (e.key === 'Tab') {      // giữ tiêu điểm trong hộp thoại
            const f = [...el.querySelectorAll('button:not(:disabled),input,a[href]')].filter(x => x.offsetParent);
            if (!f.length) return;
            const i = f.indexOf(document.activeElement);
            if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
        }
    };
    document.addEventListener('keydown', key);
    overlay.appendChild(el);
    const x = $('[data-close]', el); if (x) x.onclick = close;
    $('.sheet', el).focus({ preventScroll: true });
    return { el, body: $('[data-body]', el), close };
};

/* ---------- ảnh assets/*.webp (dự phòng .png) + video Boss 5: có thì dùng, thiếu thì giữ SVG / ảnh đứng ---------- */
const Assets = {
    ok: {}, pend: {}, keep: [], vid: false, vidTried: false, VIDEO_BOSS5: false,
    EXT: ['webp', 'png'],
    // tải một ảnh (thử .webp rồi .png) rồi giải mã sẵn (decode) để lúc đổi tư thế không chớp / khựng
    load(n) {
        if (this.pend[n]) return this.pend[n];
        return this.pend[n] = new Promise((res) => {
            const go = (i) => {
                if (i >= this.EXT.length) return res(false);
                const url = (window.TEX_BUNDLE && window.TEX_BUNDLE[n]) || ('assets/' + n + '.' + (n === 'bg-menu' ? ['png', 'webp'] : this.EXT)[i]), im = new Image(); im.decoding = 'async';
                im.onload = () => {
                    this.ok[n] = url; this.keep.push(im);
                    (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { this.apply(document); res(true); });
                };
                im.onerror = () => go(i + 1);
                im.src = url;
            };
            go(0);
        });
    },
    boot() { this.load('bg-menu'); this.load('hero'); },
    // vào màn: nền, Boss đứng, Hero + tư thế ra đòn của cả hai; Màn 3 thêm video chiêu cuối
    stage(id) {
        ['bg-arena-' + id, 'boss-' + id, 'hero', 'boss-' + id + '-attack', 'hero-attack'].forEach(n => this.load(n));
        if (id === 5 && !this.vidTried && Assets.VIDEO_BOSS5) {   // tệp assets/boss-5-skill.mp4 chưa có: tắt dò để console sạch 0 lỗi (đặt VIDEO_BOSS5 = true khi thêm tệp)
            this.vidTried = true;
            const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
            v.onloadeddata = () => { this.vid = true; this.apply(document); };
            v.onerror = () => { this.vid = false; };
            v.src = 'assets/boss-5-skill.mp4';
        }
    },
    // nhân vật tách nền: KHÔNG khung. .stand giữ mặt sàn (bóng + vòng ma pháp), .pf là thân người (thở, lao, giật)
    frame(n) {
        const im = (k, cls) => this.ok[k] ? `<img class="pose ${cls}" src="${this.ok[k]}" alt="" draggable="false">` : '';
        return `<div class="stand"><i class="gcircle"></i><i class="gshadow"></i><div class="pf">${im(n, 'idle')}${im(n + '-attack', 'atk')}</div></div>`;
    },
    apply(root) {
        root.querySelectorAll('[data-fig]').forEach(e => {
            const n = e.dataset.fig; if (!this.ok[n]) return;
            let st = e.querySelector(':scope>.stand');
            if (!st) {
                const t = document.createElement('template'); t.innerHTML = this.frame(n); st = t.content.firstElementChild;
                const sv = e.querySelector(':scope>svg'); if (sv) sv.replaceWith(st); else e.prepend(st);
                e.classList.add('has-pf');
            }
            const body = st.querySelector('.pf');
            if (this.ok[n + '-attack'] && !body.querySelector('.atk')) body.querySelector('.idle').insertAdjacentHTML('afterend', `<img class="pose atk" src="${this.ok[n + '-attack']}" alt="" draggable="false">`);
            if (n === 'boss-5' && this.vid && !body.querySelector('video')) body.querySelector('.idle').insertAdjacentHTML('beforebegin', '<video class="pose vid" src="assets/boss-5-skill.mp4" muted playsinline preload="auto"></video>');
        });
        root.querySelectorAll('[data-bg]').forEach(e => {
            const u = this.ok[e.dataset.bg]; if (!u || e.classList.contains('has-img')) return;
            e.classList.add('has-img');
            if (e.classList.contains('sky')) {          // menu: ảnh trôi chậm Ken Burns + bụi ma thuật
                const dust = !e.classList.contains('title');
                e.insertAdjacentHTML('afterbegin', `<div class="kb" style="background-image:url('${u}')"></div>${dust ? '<canvas class="dust" aria-hidden="true"></canvas>' : ''}`);
                if (dust) SkillVFX.dust(e.querySelector('.dust'));
            } else e.style.backgroundImage = `url("${u}")`;
        });
    }
};
const BOSS_FIG = { 1: 'golem', 2: 'chaos' };      // màn chưa có nhân vật riêng dùng chung Zero (#fig-boss)
const figHTML = (who, stage) => `<svg aria-hidden="true" viewBox="${who === 'hero' ? '0 0 240 340' : '0 0 260 360'}"><use href="#fig-${who === 'boss' && BOSS_FIG[stage] ? BOSS_FIG[stage] : who}"/></svg>`;
const figAttr = (who, stage) => `data-fig="${who === 'hero' ? 'hero' : 'boss-' + (stage || 5)}"`;
const hue = (h) => { const s = document.documentElement.style; s.setProperty('--boss-a', h.a); s.setProperty('--boss-b', h.b); s.setProperty('--boss-rim', h.rim); s.setProperty('--sky1', h.sky1); s.setProperty('--sky2', h.sky2); };

// MenuSky của V2, dựng lại gọn
const STARS = (() => { let a = 7; const r = () => (a = (a * 9301 + 49297) % 233280) / 233280; return Array.from({ length: 46 }, () => [r() * 100, r() * 56, 1 + r() * 2, r() * 5]); })();
const SYMS = ['+', '−', '×', '÷', 'x²', 'π', '∑', '√', '∞', 'Δ', '=', 'x³'];
const menuSky = (cls) => {
    const tri = (rot) => [0, 1, 2].map(k => { const a = rot + k * 2 * Math.PI / 3; return (Math.cos(a) * 190).toFixed(1) + ',' + (Math.sin(a) * 190).toFixed(1); }).join(' ');
    return `<div class="sky ${cls || ''}" data-bg="bg-menu" aria-hidden="true"><svg><use href="#menu-sky"/></svg>${STARS.map(s => `<i class="sky-star" style="left:${s[0].toFixed(1)}%;top:${s[1].toFixed(1)}%;width:${s[2].toFixed(1)}px;height:${s[2].toFixed(1)}px;animation-delay:-${s[3].toFixed(1)}s"></i>`).join('')}
    <svg class="sky-circle" viewBox="-250 -250 500 500" fill="none" stroke="#F5C451"><circle r="240" stroke-width="2"/><circle r="196"/><circle r="132" stroke-width="2" stroke-dasharray="7 11"/><polygon points="${tri(-Math.PI / 2)}" stroke-width="2"/><polygon points="${tri(Math.PI / 2)}" stroke-width="2"/>${SYMS.map((s, i) => { const a = i / 12 * 2 * Math.PI; return `<text x="${(Math.cos(a) * 218).toFixed(1)}" y="${(Math.sin(a) * 218 + 9).toFixed(1)}" text-anchor="middle" font-size="26" font-weight="700" fill="#FFD77A" stroke="none">${s}</text>`; }).join('')}</svg></div>`;
};
const starsHTML = (n) => `<span class="stars" aria-label="${n} trên 3 sao">${[1, 2, 3].map(i => `<span class="${i <= n ? '' : 'off'}">★</span>`).join('')}</span>`;

/* ---------- nút âm thanh / nhạc / hiệu ứng ---------- */
const soundBtns = (cls) => `<button type="button" class="btn btn-ghost icon-btn ${cls || ''}" data-t="sfx"></button><button type="button" class="btn btn-ghost icon-btn ${cls || ''}" data-t="music"></button><button type="button" class="btn btn-ghost icon-btn ${cls || ''}" data-t="fx"></button>`;
const wireSound = (root) => {
    const paint = () => root.querySelectorAll('[data-t]').forEach(b => {
        const k = b.dataset.t, off = k === 'sfx' ? SFX.isMuted() : k === 'music' ? MUSIC.isOff() : FX.isLow();
        b.innerHTML = ico(k === 'sfx' ? (off ? 'mute' : 'sound') : k === 'music' ? 'music' : 'spark');
        b.classList.toggle('is-off', off);
        const name = { sfx: 'Âm thanh', music: 'Nhạc nền', fx: 'Hiệu ứng' }[k] + (off ? ': đang tắt' : ': đang bật');
        b.title = name; b.setAttribute('aria-label', name);
    });
    root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { ({ sfx: () => SFX.toggle(), music: () => MUSIC.toggle(), fx: () => FX.toggle() })[b.dataset.t](); paint(); });
    paint();
};

/* ================= 1. MỞ ĐẦU HÀNH TRÌNH ================= */
const isSub5 = id => id === '5A' || id === '5B';
const stageNumOf = id => isSub5(id) ? 5 : +id;
const hasDone = (p, id) => !!p && (p.done.includes(id)
    || (isSub5(id) && p.done.includes(5))
    || (id === 5 && p.done.includes('5A') && p.done.includes('5B')));
const journeyStage = p => {
    const base = [1, 2, 3, 4].find(id => !hasDone(p, id));
    if (base) return STAGES[base - 1];
    if (!hasDone(p, '5A') || !hasDone(p, '5B')) return STAGES[4];
    return null;
};
const unlockedStage = p => journeyStage(p)?.id || STAGES.length;
const canEnterStage = (id, p = A.current()) => {
    if (!p) return false;
    if (isSub5(id)) return A.demo() || unlockedStage(p) >= 5;
    return Number.isInteger(id) && id >= 1 && id <= STAGES.length && (A.demo() || id <= unlockedStage(p));
};
const genderOf = p => p?.heroGender === 'male' ? 'male' : 'female';
const genderPick = () => '<div class="hero-gender" role="group" aria-label="Nhân vật anh hùng"><button type="button" data-gender="female">Nữ</button><button type="button" data-gender="male">Nam</button></div>';
const wireGender = (root, get, set) => {
    const buttons = [...root.querySelectorAll('.hero-gender button')];
    const paint = () => buttons.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.gender === get()));
    buttons.forEach(btn => btn.onclick = () => { set(btn.dataset.gender); paint(); });
    paint();
    return paint;
};
const saveGender = gender => A.updatePlayer(p => { p.heroGender = gender; });
const isStandaloneApp = () => Boolean(window.navigator?.standalone || window.matchMedia?.('(display-mode: fullscreen), (display-mode: standalone)')?.matches);
const showIosFullscreenGuide = () => {
    const m = modal('Chế độ Toàn màn hình trên iPhone', `
        <p>Do quy định bảo mật của Apple, trình duyệt Safari trên iPhone không cho trang web tự ẩn thanh địa chỉ bằng một nút bấm. Bạn có thể mở <b>tràn viền 100% toàn màn hình</b> theo 2 cách rất nhanh:</p>
        <div class="q" style="margin-top:.75rem">
            <p><b>Cách 1 — Tràn viền 100% như Ứng dụng (Khuyên dùng):</b></p>
            <p class="muted" style="margin-top:.3rem">1. Bấm nút <b>Chia sẻ</b> (biểu tượng mũi tên lên hoặc <b>⋯</b> ở thanh Safari).<br>2. Chọn <b>Thêm vào MH chính</b> (Add to Home Screen) → <b>Thêm</b>.<br>3. Mở biểu tượng <b>Đại Chiến Đại Số</b> ngoài màn hình chính iPhone để chơi toàn màn hình không còn thanh Safari.</p>
        </div>
        <div class="q" style="margin-top:.6rem">
            <p><b>Cách 2 — Thu gọn thanh công cụ ngay trong Safari:</b></p>
            <p class="muted" style="margin-top:.3rem">Bấm biểu tượng <b>AA</b> (hoặc nút menu ở bên trái thanh địa chỉ Safari) → chọn <b>Ẩn thanh công cụ</b> (Hide Toolbar).</p>
        </div>
        <div class="row end"><button type="button" class="btn btn-gold" data-a="ok">Đã hiểu</button></div>`);
    $('[data-a=ok]', m.el).onclick = m.close;
};
const toggleFullscreen = () => {
    const doc = document, el = doc.documentElement;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
        return;
    }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
        try {
            const p = req.call(el);
            if (p && typeof p.catch === 'function') p.catch(() => showIosFullscreenGuide());
            return;
        } catch (e) { /* iPhone Safari rơi xuống hướng dẫn bên dưới */ }
    }
    showIosFullscreenGuide();
};
const demoPick = () => '<details class="demo-pick"><summary class="btn btn-ghost">Màn ▾</summary><nav class="demo-stages" aria-label="Chọn màn"></nav></details>';
const wireDemo = (root, active) => {
    const nav = root?.querySelector('.demo-stages');
    if (!nav) return;
    const player = A.current(), pick = nav.closest('.demo-pick');
    pick.open = false;
    pick.querySelector('summary').textContent = 'Màn ' + active + ' ▾';
    nav.innerHTML = PLAY_STAGES.map(({ id, topic, shortTopic, title }) => {
        const locked = !canEnterStage(id, player);
        const cur = String(id) === String(active);
        const label = isSub5(id) ? `Chặng ${id} · ${shortTopic || topic}` : `Màn ${id} · ${topic}`;
        return `<button type="button" data-stage="${id}" title="${M.esc(title)}"${cur ? ' aria-current="step"' : ''}
            ${locked || cur ? ' disabled' : ''}${locked ? ' aria-label="Màn ' + id + ' chưa mở khóa"' : ''}>${label}${locked ? ico('lock') : ''}</button>`;
    }).join('') + (isStandaloneApp() ? '' : `<button type="button" data-a="fs">⛶ Toàn màn hình</button>`) + '<button type="button" data-a="wardrobe">✦ Tủ đồ</button><button type="button" data-a="gv">Góc Giáo Viên</button>';
    nav.onclick = e => {
        const raw = e.target.closest('[data-stage]')?.dataset.stage;
        if (!raw) return;
        const id = isSub5(raw) ? raw : +raw;
        if (!canEnterStage(id) || String(id) === String(active) || enteringStage || B?.b3d?.ascending) return;
        pick.open = false;
        enterStage(id);
    };
    const fsBtn = $('[data-a=fs]', nav);
    if (fsBtn) fsBtn.onclick = () => { pick.open = false; toggleFullscreen(); };
    $('[data-a=wardrobe]', nav).onclick = () => { pick.open = false; Rewards.openWardrobe({ onClose: refreshBattleHero }); };
    $('[data-a=gv]', nav).onclick = () => { pick.open = false; teacherGate(); };
};
const refreshBattleHero = () => B?.b3d?.setHeroGender(genderOf(A.current()));
const HERO_ASSETS = 'assets/cute/clean/';
const heroSprite = (gender, pose) => HERO_ASSETS + 'hero-' + (gender === 'male' ? 'boy-' : '') + pose + '.png';
const heroCard = (gender, name) => `<button type="button" class="hero-card" data-gender="${gender}" aria-pressed="false">
    <span class="hero-card-art" aria-hidden="true">
        <img class="hero-idle" src="${heroSprite(gender, 'idle')}" alt="">
        <img class="hero-cast" src="${heroSprite(gender, 'cast')}" alt="">
    </span><strong>${name}</strong>
</button>`;
const loginField = (name, label, placeholder) => `<label class="fld">${label}
    <input name="${name}" maxlength="30" required placeholder="${placeholder}" spellcheck="false" autocapitalize="characters" aria-describedby="enroll-error"></label>`;

const showLogin = () => {
    MUSIC.play('menu'); hue(STAGES[4].hue);
    const saved = A.current(), next = journeyStage(saved);
    const canResume = saved && (next || saved.pendingStory === 5) &&
        (saved.seen?.intro || saved.done.length || Object.keys(saved.stageAttempts || {}).length);
    const bright = !!(window.Battle3D && Battle3D.mountTitle && Battle3D.supported());
    let titleGender = genderOf(saved);
    const s = screen('login login-cover' + (bright ? ' login25' : ''), `
        ${bright ? '<div class="title25" aria-hidden="true"></div>' : `<div class="title-fallback" aria-hidden="true">
            <img class="fallback-hero" src="${heroSprite(titleGender, 'idle')}" alt="">
            <img class="fallback-lumi" src="${HERO_ASSETS}pet-lumi.png" alt="">
        </div>`}
        <div class="title-shade" aria-hidden="true"></div>
        <div class="opening-step" data-step="title">
            <div class="title-depth" aria-hidden="true">
                <div class="title-landscape"></div>
                <canvas class="title-fx"></canvas>
            </div>
            <nav class="home-menu" aria-label="Tiện ích">
                <div class="home-modes">
                    <button type="button" class="btn home-btn" data-a="raid"><span aria-hidden="true">⚑</span> Đột kích lớp</button>
                    <button type="button" class="btn home-btn" data-a="duel"><span aria-hidden="true">⚔</span> Đấu trường 2P</button>
                    <button type="button" class="btn home-btn" data-a="wardrobe"><span aria-hidden="true">✦</span> Tủ đồ</button>
                </div>
                <div class="title-corner">
                    <button type="button" class="btn icon-btn" data-t="sfx"></button>
                    <button type="button" class="btn icon-btn" data-t="music"></button>
                    <button type="button" class="btn home-btn" data-a="gv">${ico('cap')} Góc Giáo viên</button>
                    <button type="button" class="btn home-btn" data-a="book">${ico('book')} Sổ tay</button>
                </div>
            </nav>
            <header class="title-logo">
                <h1 class="logo"><span>ĐẠI CHIẾN ĐẠI SỐ</span></h1>
                <p class="logo-sub"><i aria-hidden="true"></i>HỌC VIỆN PHÉP THUẬT · TOÁN 7<i aria-hidden="true"></i></p>
            </header>
            <div class="title-actions">
                <button type="button" class="btn btn-gold opening-primary" data-a="start">BẮT ĐẦU TRÒ CHƠI</button>
                ${canResume ? `<button type="button" class="title-resume" data-a="resume">Tiếp tục hành trình (${M.esc(saved.code)} · Màn ${next ? (next.id === 5 ? '5A/5B' : next.id) : '5'})</button>` : ''}
            </div>
            ${isStandaloneApp() ? '' : `<button type="button" class="btn home-btn fs-btn" data-a="fs" aria-label="Toàn màn hình" title="Toàn màn hình">${ico('full')} <span>Toàn màn hình</span></button>`}
        </div>
        <div class="opening-step opening-setup" hidden></div>`);
    const title = $('[data-step=title]', s), setup = $('.opening-setup', s);
    const start = $('[data-a=start]', title);
    const titleScene = Battle25D.mountOpening(title, start);
    let t25 = null;
    const draft = { gender: '', palette: 'royal', code: '', cls: '' };
    const openSetup = (step, html) => {
        titleScene.stop();
        title.hidden = true;
        s.classList.remove('login-cover');
        if (bright && !t25) t25 = Battle3D.mountTitle($('.title25', s), {
            current: unlockedStage(saved), getGender: () => titleGender
        });
        setup.hidden = false;
        setup.dataset.step = step;
        setup.innerHTML = html;
        setup.scrollTop = 0;
        $('h2', setup).focus();
    };
    const chooseHero = () => {
        openSetup('choose', `<section class="opening-glass choose-hero" aria-labelledby="choose-heading">
            <button type="button" class="opening-back" data-a="back">‹ Quay lại</button>
            <h2 id="choose-heading" tabindex="-1">Chọn Anh Hùng Của Bạn</h2>
            <div class="hero-cards" role="group" aria-label="Anh hùng">
                ${heroCard('female', 'Nữ Pháp Sư Học Viện')}
                ${heroCard('male', 'Nam Pháp Sư Học Viện')}
            </div>
            <button type="button" class="btn btn-gold opening-primary" data-a="customize">Tiếp tục tùy chỉnh ›</button>
        </section>`);
        const cards = [...setup.querySelectorAll('.hero-card')], advance = $('[data-a=customize]', setup);
        const paint = () => {
            cards.forEach(card => card.setAttribute('aria-pressed', card.dataset.gender === draft.gender));
            advance.disabled = !draft.gender;
        };
        cards.forEach(card => card.onclick = () => { draft.gender = card.dataset.gender; paint(); });
        $('[data-a=back]', setup).onclick = () => {
            t25?.destroy();
            t25 = null;
            setup.hidden = true; setup.replaceChildren(); title.hidden = false;
            s.classList.add('login-cover');
            titleScene.resume(); start.focus();
        };
        advance.onclick = customize;
        paint();
    };
    const customize = () => {
        const palettes = Object.entries(Rewards.PALETTES);
        openSetup('enroll', `<section class="opening-glass enrollment" aria-labelledby="enroll-heading">
            <div class="enroll-preview">
                <div class="enroll-art">
                    <canvas class="enroll-hero" role="img" aria-label="${draft.gender === 'male' ? 'Nam' : 'Nữ'} Pháp Sư Học Viện"></canvas>
                    <img class="enroll-lumi" src="${HERO_ASSETS}pet-lumi.png" alt="Lumi">
                </div>
                <fieldset class="enroll-palettes">
                    <legend>Màu trang phục</legend>
                    <div class="palette-swatches">${palettes.map(([id, palette]) => {
                        const { hat, scarf, robe } = Rewards.paletteOutfit(id);
                        return `<button type="button" class="palette-swatch" data-palette="${id}" style="--hat:${hat};--scarf:${scarf};--robe:${robe}" title="${palette.name}" aria-label="${palette.name}" aria-pressed="false"></button>`;
                    }).join('')}</div>
                    <p class="palette-name" aria-live="polite"></p>
                </fieldset>
            </div>
            <form class="enroll-form" autocomplete="off" novalidate>
                <h2 id="enroll-heading" tabindex="-1">Ghi Danh Học Viện</h2>
                ${loginField('code', 'Tên / Mã học sinh', 'Ví dụ HS01')}
                ${loginField('cls', 'Lớp', 'Ví dụ 7A1')}
                <p class="enroll-error" id="enroll-error" role="alert"></p>
                <div class="enroll-actions">
                    <button type="button" class="opening-back" data-a="back">‹ Đổi nhân vật</button>
                    <button type="submit" class="btn btn-gold opening-primary">BẮT ĐẦU HÀNH TRÌNH ›</button>
                </div>
            </form>
        </section>`);
        const form = $('form', setup), error = $('.enroll-error', form);
        const preview = $('.enroll-hero', setup), swatches = [...setup.querySelectorAll('.palette-swatch')];
        const gender = draft.gender;
        const paint = () => {
            const palette = draft.palette;
            swatches.forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.palette === palette));
            $('.palette-name', setup).textContent = Rewards.PALETTES[palette].name;
            CuteArt.whenHero('idle', Rewards.paletteOutfit(palette), gender, sprite => {
                if (!sprite || !preview.isConnected || draft.palette !== palette) return;
                preview.width = sprite.width;
                preview.height = sprite.height;
                preview.getContext('2d')?.drawImage(sprite, 0, 0);
            });
        };
        swatches.forEach(btn => btn.onclick = () => { draft.palette = btn.dataset.palette; paint(); });
        const fields = [form.elements.code, form.elements.cls];
        fields.forEach(input => {
            input.value = draft[input.name];
            input.addEventListener('input', () => {
                draft[input.name] = input.value;
                error.textContent = '';
                input.removeAttribute('aria-invalid');
            });
        });
        $('[data-a=back]', setup).onclick = chooseHero;
        const go = $('[type=submit]', form);
        form.onsubmit = e => {
            e.preventDefault();
            if (go.disabled) return;
            const invalid = fields.filter(input => !/[\p{L}\p{N}]/u.test(input.value));
            fields.forEach(input => {
                if (invalid.includes(input)) input.setAttribute('aria-invalid', 'true');
                else input.removeAttribute('aria-invalid');
            });
            if (invalid.length) {
                error.textContent = 'Em hãy nhập tên hoặc mã học sinh và lớp (có chữ hoặc số).';
                invalid[0].focus();
                return;
            }
            if (!A.login(form.elements.code.value.normalize('NFC'), form.elements.cls.value.normalize('NFC'))) {
                error.textContent = 'Em hãy kiểm tra lại tên hoặc mã học sinh và lớp.';
                return;
            }
            A.updatePlayer(p => { p.heroGender = gender; p.unlockedStage = unlockedStage(p); });
            const outfitSaved = Rewards.choosePalette(draft.palette);
            if (!A.storageOk() || !outfitSaved) toast('Trình duyệt đang chặn lưu dữ liệu. Hãy báo giáo viên!');
            go.disabled = true;
            setup.hidden = true;
            resumeJourney();
        };
        paint();
    };
    wireSound(title);
    const fsTitleBtn = $('[data-a=fs]', title);
    if (fsTitleBtn) fsTitleBtn.onclick = toggleFullscreen;
    start.onclick = () => { Object.assign(draft, { gender: '', palette: 'royal', code: '', cls: '' }); chooseHero(); };
    if (canResume) $('[data-a=resume]', title).onclick = () => { titleScene.stop(); title.hidden = true; resumeJourney(); };
    $('[data-a=duel]', title).onclick = () => Duel2P.open();
    $('[data-a=raid]', title).onclick = () => ClassRaid.open(A.current()?.cls || '');
    $('[data-a=gv]', title).onclick = teacherGate;
    $('[data-a=book]', title).onclick = () => showBook();
    $('[data-a=wardrobe]', title).onclick = () => Rewards.openWardrobe({
        getGender: () => titleGender,
        setGender: gender => {
            titleGender = gender;
            if (A.current()) saveGender(gender);
            const fallback = $('.fallback-hero', s);
            if (fallback) fallback.src = heroSprite(gender, 'idle');
            t25?.refresh();
        },
        onClose: () => t25?.refresh()
    });
};

/* ================= 3. CỐT TRUYỆN ================= */
let B = null;      // trận hiện tại
let enteringStage = false;
const goHome = () => {
    window.Cutscene?.closeAll?.();      // rời trận khi đang chiếu truyện: gỡ luôn hộp thoại truyện
    if (B) { B.run?.abort(); endBattle(B); }
    showLogin();
};
const chooseStage5 = (msg) => {
    const p = A.current();
    let picked = false;
    const card = (st) => {
        const done = hasDone(p, st.id), stStars = p?.stars?.[st.id] || 0;
        return `<button type="button" class="s5-card${done ? ' is-done' : ''}" data-pick5="${st.id}">
            <span class="s5-badge">Chặng ${st.id}</span>
            <b>${M.esc(st.shortTopic || st.topic)}</b>
            <small>${M.esc(st.title)}</small>
            <span class="s5-meta">${done ? `${starsHTML(stStars)} <em>Đã hoàn thành</em>` : '<em>Chưa làm · 4 pha + 2 câu hậu kiểm</em>'}</span>
        </button>`;
    };
    const m = modal('Màn 5 · Lò Luyện Giả Kim', `
        ${msg ? `<p class="s5-msg">${M.esc(msg)}</p>` : ''}
        <p class="muted" style="margin-bottom:.9rem">Chọn trực tiếp Chặng 5A (Bài 27 – Phép nhân) hoặc Chặng 5B (Bài 28 – Phép chia) theo tiết học trên lớp:</p>
        <div class="s5-grid">${STAGE_5_SUBS.map(card).join('')}</div>
        <div class="row end" style="margin-top:1rem"><button type="button" class="btn btn-ghost" data-a="home">${ico('back')} Về trang chủ</button></div>`, {
        onClose: () => { if (!picked && !B) showLogin(); }
    });
    m.el.querySelectorAll('[data-pick5]').forEach(btn => {
        btn.onclick = () => {
            picked = true;
            const subId = btn.dataset.pick5;
            m.close();
            enterStage(subId);
        };
    });
    $('[data-a=home]', m.el).onclick = () => { picked = true; m.close(); goHome(); };
};
const resumeJourney = () => {
    const p = A.current();
    if (!p) { showLogin(); return; }
    const next = journeyStage(p);
    if (A.demo()) {
        if (!next || next.id === 5) chooseStage5();
        else enterStage(next.id);
        return;
    }
    if (!next) {
        if (p.pendingStory === 5 || !p.seen?.end) finale();
        else showHonor();
        return;
    }
    if (p.pendingStory !== next.id - 1 || !STORY.STAGE_EPILOGUE[p.pendingStory]) {
        if (next.id === 5) chooseStage5();
        else enterStage(next.id);
        return;
    }
    const id = p.pendingStory;
    let battle;
    enteringStage = true;
    playStageTransition(id, () => {
        battle = startBattle(STAGES[id - 1], true, true);
        battle.completed = true;
        return battle.b3d;
    }, () => showBridge(id, battle)).finally(() => { enteringStage = false; });
};
const enterStage = (id, dismiss) => {
    if (enteringStage || !canEnterStage(id)) return;
    if (id === 5 || id === '5') {
        dismiss?.();
        chooseStage5();
        return;
    }
    const demo = A.demo();
    const st = getStage(id);
    if (!st) return;
    const storyId = st.stageNum || st.id;
    if (id === 1 && !demo && !A.current()?.seen?.intro) {
        Cutscene.full(STORY.STORY_INTRO, {
            label: 'Lên đường → Màn 1', onHome: goHome, hold: true,
            done: (close) => {
                A.updatePlayer(p => { (p.seen ||= {}).intro = 1; });
                enterStage(1, close);
            }
        });
        return;
    }
    enteringStage = true;
    Assets.stage(st.contentId);
    let battle;
    const mount = () => {
        if (B) { if (!B.completed) B.run?.abort(); endBattle(B); }
        battle = startBattle(st, true, false, demo);
        dismiss?.();
        return battle.b3d;
    };
    const reveal = () => {
        const begin = () => {
            if (B !== battle) return;
            if (!demo) A.updatePlayer(p => { if (p.pendingStory === storyId - 1) delete p.pendingStory; });
            battle.run = new A.StageRun(st.id);
            battle.el.classList.remove('cine');
            phase(battle, 1);
        };
        const options = {
            stage: st, background: storyId, chain: storyId - 1, onHome: goHome,
            label: 'Bắt đầu chiến đấu', reveal: true,
            skipDone: () => { if (B === battle) { if (battle.b3d) battle.b3d.cine.enter(begin, true); else begin(); } },
            done: () => {
                if (B === battle) { if (battle.b3d) battle.b3d.cine.enter(begin, false); else begin(); }
            }
        };
        const frames = STORY.STAGE_STORY[storyId];
        if (battle.b3d) Cutscene.stage(battle.el, battle.b3d, frames, options);
        else Cutscene.full(frames, options);
    };
    playStageTransition(storyId, mount, reveal).finally(() => { enteringStage = false; });
};

const showBridge = (id, battle, score) => {
    const frames = STORY.STAGE_EPILOGUE[id];
    const options = {
        stage: STAGES[id - 1], background: id, chain: id, score, onHome: goHome, hold: true,
        label: 'Tiếp tục hành trình → Màn ' + (id + 1),
        done: (dismiss) => {
            const advance = () => {
                if (canEnterStage(id + 1)) enterStage(id + 1, dismiss);
                else { dismiss(); goHome(); }
            };
            if (battle?.b3d?.playConstellationAscend(id, id + 1, advance)) dismiss();
            else advance();
        }
    };
    if (battle?.b3d) Cutscene.stage(battle.el, battle.b3d, frames, options);
    else Cutscene.full(frames, options);
};

/* ================= 4. ĐẤU TRƯỜNG – LUỒNG 4 PHA ================= */
const startBattle = (template, cinematic = false, restoring = false, demo = false) => {
    const player = restoring || demo ? A.current() : A.updatePlayer(p => {
        p.stageAttempts ||= {};
        p.stageAttempts[template.id] = (p.stageAttempts[template.id] || 0) + 1;
    });
    const st = generateStage(template.id, player?.code || 'DEMO', player?.cls || '',
        player?.stageAttempts?.[template.id] || 1);
    const b = B = { st, demo, run: cinematic ? null : new A.StageRun(st.id), phase: 1, idx: 0, hp: 100, hpH: 100, ult: 0, bonus: 0, streak: 0, combo: 0, p3wrong: 0, sheets: 0 };
    hue(st.hue); MUSIC.play('stage' + st.contentId);
    const m3d = !!(window.Battle3D && Battle3D.supported());        // sân 3D WebGL; không có WebGL thì dùng sân 2D cũ
    const hud = `<header class="hud"><button type="button" class="btn btn-ghost" data-a="quit" aria-label="Trang chủ" title="Trang chủ">${ico('back')} <span class="lbl">Trang chủ</span></button><div class="phases"></div>
        <div class="foe"><b><span>${M.esc(st.boss)}</span><span class="pips"></span></b>${hpHTML('boss')}<p class="warn" role="alert">⚠ SẮP TUNG CHIÊU CUỐI — Trả lời đúng để cắt chiêu</p></div>
        <div class="hud-r"><button type="button" class="btn btn-ghost icon-btn" data-a="book" aria-label="Sổ tay Ma pháp" title="Sổ tay Ma pháp">${ico('book')}</button>${demoPick()}${soundBtns('opt-m')}</div></header>`;
    const panel = '<div class="panel"><div class="panel-top"><p></p><span class="row acts-top"></span></div><div class="challenge-note" hidden></div><div class="host"></div></div>';
    const stele3 = '<div class="stele"><small></small><div class="pb"></div><span class="challenge-badge" hidden></span><div class="mirror" aria-live="polite"></div></div>';
    const s = b.el = m3d
        ? screen('arena m3d m25', `${hud}<div class="scene"><div class="fig fig-boss" aria-hidden="true"></div><div class="ward" data-crack="0" aria-hidden="true"></div><div class="fig fig-hero" aria-hidden="true"></div>
            ${heroHud()}${stele3}</div>${panel}`)
        : screen('arena', `${SceneArt.bg(st.contentId) || '<svg class="bg" aria-hidden="true"><use href="#arena-bg"/></svg>'}
        ${hud}
        <div class="scene"><div class="persp" aria-hidden="true"><div class="field"><i class="rune"></i><b class="emblem">${M.esc(st.symbol)}</b>${[4, 18, 71, 85].map(x => `<i class="zone" style="left:${x}%;top:10%"></i><i class="zone me" style="left:${x}%;bottom:10%"></i>`).join('')}</div></div>${SceneArt.has(st.contentId) ? '<canvas class="amb" aria-hidden="true"></canvas>' : ''}
            <div class="fig fig-boss" ${figAttr('boss', st.contentId)}>${figHTML('boss', st.contentId)}${st.id === 1 ? '<div class="core-x" aria-live="polite"><span>x = ?</span></div>' : ''}</div><div class="ward" data-crack="0"></div><div class="fig fig-hero" ${figAttr('hero')}>${figHTML('hero')}<div class="plate"><b><span>Học Trò</span><span>Hộ thể</span></b>${hpHTML('hero')}</div></div>
            ${stele3}</div>
        ${panel}`);
    s.insertAdjacentHTML('beforeend', '<div class="combo" aria-live="polite" hidden></div>');
    b.comboBadge = $('.combo', s);
    if (!m3d) s.dataset.bg = 'bg-arena-' + st.contentId;
    wireSound(s); wireDemo(s, st.id); Assets.apply(document);
    const amb = $('canvas.amb', s); if (amb) SceneArt.ambient(amb, st.contentId);
    if (m3d) {
        if (cinematic) s.classList.add('cine');
        b.b3d = Battle3D.mount($('.scene', s), { ...st, id: st.stageNum || st.id }, {
            bossEl: $('.fig-boss', s), heroEl: $('.fig-hero', s), wardEl: $('.ward', s),
            cine: cinematic, released: restoring, heroGender: genderOf(player)
        });
        b.boss = b.b3d.boss; b.hero = b.b3d.hero;
        refreshBattleHero();
        const ub = $('.ult', s); if (ub) ub.onclick = () => fireUlt(b);
        stele(b, 'Bia đá thử thách', Mechanics.problem(st.explore[0]));
        if (st.id === 1 && st.explore[0]?.turns?.length) coreX(b, st.explore[0].turns[0]);
    } else { b.boss = SkillVFX.BossAnimator($('.fig-boss', s), st.contentId); b.hero = SkillVFX.HeroAnimator($('.fig-hero', s)); }
    setHp($('.hp.hero', s), 100);
    if (m3d && window.ResizeObserver) {      // --dock-h = chiều cao thật của Dock (phụ đề / Hộ thể bám ngay trên Dock; camera 3D đọc để đẩy khung hình lên)
        const dock = $('.panel', s), setDock = () => s.style.setProperty('--dock-h', dock.offsetHeight + 'px');
        b.dockObserver = new ResizeObserver(setDock); b.dockObserver.observe(dock); setDock();
    }
    $('[data-a=quit]', s).onclick = () => {
        const m = modal('Rời khỏi màn?', `<p>Tiến trình của màn này sẽ phải làm lại từ đầu.</p><div class="row end"><button type="button" class="btn btn-ghost" data-a="stay">Ở lại</button><button type="button" class="btn btn-gold" data-a="leave">Về trang chủ</button></div>`);
        $('[data-a=stay]', m.el).onclick = m.close;
        $('[data-a=leave]', m.el).onclick = () => { m.close(); goHome(); };
    };
    $('[data-a=book]', s).onclick = () => showBook();
    if (!cinematic) phase(b, 1);
    return b;
};
window.addEventListener('beforeunload', (e) => { if (B?.run && !B.completed) { e.preventDefault(); e.returnValue = ''; } });

// Cụm Trạng thái Hero (góc dưới-trái, kiểu Honkai: Star Rail): chân dung tròn viền vàng · thanh Hộ thể mảnh + số · Vòng Năng Lượng Tuyệt kỹ
const heroHud = () => `<div class="plate hhud"><div class="ava">${window.Art25 ? '<canvas width="96" height="96" aria-hidden="true"></canvas>' : `<img src="assets/hero.webp" alt="" onerror="this.onerror=null;this.src='assets/hero.png'">`}</div>
    <div class="hbar"><b><span>Học Trò</span><span class="hn">100/100</span></b>${hpHTML('hero')}</div>
    <button type="button" class="ult" disabled aria-label="Năng lượng Tuyệt kỹ 0%"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="t" cx="22" cy="22" r="18"/><circle class="f" cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="0 100"/></svg><b>0%</b><small>Tuyệt kỹ</small></button></div>`;
const hpHTML = (who) => `<div class="hp ${who}" role="progressbar" aria-label="${who === 'boss' ? 'Máu Boss' : 'Hộ thể của em'}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div class="hp-t"><i class="lag" style="width:100%"></i><i class="cur" style="width:100%"></i><b class="hp-n">100</b></div></div>`;
// thanh giáp: phần trắng trễ tụt chậm theo sau khi mất máu; hồi máu thì phần trắng đuổi kịp ngay
const setHp = (el, v) => {
    if (!el) return;
    v = Math.max(0, Math.min(100, Math.round(v)));
    const old = +el.getAttribute('aria-valuenow');
    el.classList.toggle('rise', v > old);
    $('.cur', el).style.width = v + '%'; $('.lag', el).style.width = v + '%';
    $('.hp-n', el).textContent = v; el.setAttribute('aria-valuenow', v);
    const hn = el.closest('.hhud'); if (hn) $('.hn', hn).textContent = v + '/100';
};
// Vòng Năng Lượng Tuyệt kỹ: +34% mỗi câu trả lời đúng (đúng 3 câu liên tiếp là đầy). Đầy → nút phát sáng, HS TỰ BẤM để tung Tuyệt kỹ hợp lực.
// Ràng buộc sư phạm: Tuyệt kỹ chỉ thêm sát thương, Sao và hiệu ứng. KHÔNG đụng b.phase / b.idx / câu đang mở nên không bỏ qua được bước nào của 4 pha.
const ULT_GAIN = 34, ULT_DMG = 20, ULT_FLOOR = 5;       // ULT_FLOOR: Boss chỉ gục khi HS đã trả lời xong câu cuối
const label = (b, text, kind, who) => b.b3d?.label?.(text, kind, who);     // chữ nổi trên Canvas
const setUlt = (b, v) => {
    b.ult = Math.max(0, Math.min(100, v));
    const u = $('.ult', b.el); if (!u) return;
    const was = u.classList.contains('full'), full = b.ult >= 100, pct = Math.round(b.ult);
    $('.f', u).setAttribute('stroke-dasharray', b.ult + ' 100'); $('b', u).textContent = pct + '%';
    $('small', u).textContent = full ? 'Bấm!' : 'Tuyệt kỹ';
    u.classList.toggle('full', full); u.disabled = !full;
    u.setAttribute('aria-label', full ? 'Tung Tuyệt kỹ hợp lực cùng Lumi' : 'Năng lượng Tuyệt kỹ ' + pct + '%');
    if (full && !was) { SFX.play('ultReady'); label(b, 'Bấm TUYỆT KỸ!', 'ult'); }
};
const fireUlt = (b) => {
    if (B !== b || b.ult < 100 || b.casting || b.won || b.phase > 3) return;
    b.casting = true; setUlt(b, 0); if (!b.demo) window.Rewards?.unlock?.('lumi'); dockAway(b, 3300);
    const boss = $('.fig-boss', b.el);
    const impact = () => {
        b.casting = false;
        const dmg = b.won ? 0 : Math.min(ULT_DMG, Math.max(0, b.hp - ULT_FLOOR));
        if (dmg) { b.bonus += dmg; b.hp -= dmg; setHp($('.hp.boss', b.el), b.hp); SkillVFX.floatText(boss, '-' + dmg, 'dmg'); }
        reward(b, 2, 'Tuyệt kỹ hợp lực');
    };
    const cast = () => b.hero.coop ? b.hero.coop(boss, impact) : b.hero.skill(boss, impact);      // sân 2D dự phòng dùng chiến kỹ
    const go = () => { if (!cast()) later(b, 250, go); };
    go(); later(b, 8000, () => { b.casting = false; });
};
// Lumi gợi mở một dòng theo đúng lỗi vừa mắc: chỉ gợi suy nghĩ, không nói đáp án, không tính vào hints_used
const LUMI_TIPS = {
    ERR_SIGN_FLIP: 'Trước ngoặc là dấu trừ thì sao nhỉ?',
    ERR_COMBINE_UNLIKE: 'Hai hạng tử này có đồng dạng không?',
    ERR_ADD_EXPONENT: 'Xem lại số mũ: đang cộng hay đang nhân?',
    ERR_UNSIMPLIFIED_DEGREE: 'Thu gọn xong rồi mới xét bậc nhé!',
    ERR_MISSING_CROSS_TERM: 'Còn tích chéo nào chưa tính không?',
    ERR_WRONG_ROOT: 'Thế x vào xem có ra 0 không nhé!'
};
const LUMI_STAGE = { forge: 'Thay x bằng số rồi tính từng bước nhé!', merge: 'Gom các hạng tử cùng bậc lại xem!', flip: 'Để ý dấu đứng trước ngoặc nhé!', area: 'Nhân đủ từng cặp hạng tử chưa nhỉ?', seal: 'Nghiệm là số làm đa thức bằng 0 đó!' };
const lumiTip = (b, code, text) => b.b3d?.say?.('lumi', text || (code === 'ERR_UNSIMPLIFIED_DEGREE' && b.st.sheet ? 'Phần dư còn chia tiếp được không nhỉ?' : LUMI_TIPS[code] || LUMI_STAGE[b.st.mech]));
// Boss phản ứng khi mất giáp: [vừa mất một lớp, còn lớp cuối, vỡ hết]
const BOSS_LINES = {
    forge: ['Ối, đá của tớ sứt mất rồi!', 'Còn mỗi một lớp giáp thôi sao…', 'Giáp đá của tớ vỡ tan rồi!'],
    merge: ['Hú! Bùa phép của ta bay mất!', 'Chỉ còn một lá bùa cuối thôi…', 'Hết sạch bùa hộ thân rồi!'],
    flip: ['Ơ, gương của ta mẻ mất rồi!', 'Còn một tấm gương, nhẹ tay nhé!', 'Gương vỡ hết rồi, huhu!'],
    area: ['Á, bánh răng của tớ văng mất!', 'Còn một bánh răng thôi, run quá!', 'Lá chắn lò rèn sập mất rồi!'],
    seal: ['Hừ, khá hơn ta tưởng đấy.', 'Chỉ còn một lớp ấn thôi sao?!', 'Kết giới của ta vỡ rồi sao?!']
};
const bossLine = (b, left) => b.b3d?.say?.('boss', BOSS_LINES[b.st.mech][left > 1 ? 0 : left === 1 ? 1 : 2]);
const endBattle = (b) => { if (b.dockObserver) b.dockObserver.disconnect(); if (b.b3d) b.b3d.destroy(); if (b.boss) b.boss.destroy(); if (b.hero) b.hero.destroy(); if (B === b) B = null; };

// mọi việc trễ đều bỏ qua nếu HS đã rời trận
const later = (b, ms, fn) => setTimeout(() => { if (B === b && b.el.isConnected) fn(); }, ms);
const paintHud = (b) => {
    b.el.dataset.phase = b.phase;      // bright-25d.css: Pha 4 cho khay rộng hơn
    $('.phases', b.el).innerHTML = PHASES.map((n, i) => `<span class="ph ${i + 1 === b.phase ? 'on' : i + 1 < b.phase ? 'done' : ''}"><i>${i + 1}</i><span>${n}</span></span>`).join('');
    const total = b.st.explore.length + 1, gone = b.phase === 1 ? b.idx : b.phase === 2 ? total - 1 : total;
    $('.pips', b.el).innerHTML = Array.from({ length: total }, (_, i) => `<span class="${i < gone ? 'gone' : ''}">${ico('shield')}</span>`).join('');
    $('.pips', b.el).setAttribute('aria-label', 'Lá chắn còn ' + (total - gone) + ' lớp');
    setHp($('.hp.boss', b.el), b.hp);
    if ($('.ward', b.el)) $('.ward', b.el).dataset.crack = Math.min(3, gone);
};
const say = (b, text) => {
    const o = $('.say', b.el); if (o) o.remove();
    $('.scene', b.el).insertAdjacentHTML('beforeend', `<div class="say"><b>${M.esc(b.st.boss)}</b>${M.esc(text)}</div>`);
    const e = $('.say', b.el);      // phụ đề tự mờ dần rồi ẩn sau 3 giây
    setTimeout(() => e.classList.add('out'), 3000); setTimeout(() => e.remove(), 3500);
};
// Floating Glass Dock trượt xuống ~1,3s để HS ngắm trọn cảnh tung chiêu 3D, rồi tự trượt lên lại
const dockAway = (b, ms) => {
    if (!b.b3d || !b.el.isConnected) return;
    b.el.classList.add('away'); clearTimeout(b.dockT);
    b.dockT = setTimeout(() => b.el.classList.remove('away'), ms || 1300);
};
const stele = (b, label, html) => { const badge = $('.challenge-badge', b.el); badge.hidden = true; badge.textContent = ''; $('.stele small', b.el).textContent = label; $('.stele .pb', b.el).innerHTML = html; mirror(b, ''); };
const mirror = (b, html) => {
    const panel = $('.stele', b.el);
    $('.mirror', panel).innerHTML = html;
    panel.classList.remove('on-stone');
    // Keep hints readable in the Dock without increasing the challenge pill height.
    const note = $('.challenge-note', b.el);
    note.hidden = !b.b3d || !html;
    note.innerHTML = note.hidden ? '' : html;
};
const guide = (b, html) => { $('.panel-top p', b.el).innerHTML = html; };
const topBtns = (b, html) => { $('.acts-top', b.el).innerHTML = html; };
const banner = (b, small, big) => {
    b.el.insertAdjacentHTML('beforeend', `<div class="banner"><span>${M.esc(small)}</span><b>${M.esc(big)}</b></div>`);
    const e = b.el.lastElementChild; setTimeout(() => e.remove(), 2200);
};
const pulse = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 700); };
const combo = (b) => {
    b.combo++;
    SFX.play('correct', b.combo);        // tiếng đúng cao dần theo chuỗi
    label(b, b.combo < 2 ? 'Chuẩn xác!' : 'Combo ×' + b.combo + '!', b.combo < 2 ? 'ok' : 'combo');
    setUlt(b, b.ult + ULT_GAIN);
    if (!b.demo && b.combo >= 5) window.Rewards?.unlock?.('streak5');
    if (b.combo % 3 === 0) reward(b, 1, 'Chuỗi đúng ×' + b.combo);
    if (b.combo < 2) return;
    b.comboBadge.textContent = 'COMBO ×' + b.combo;
    b.comboBadge.hidden = false;
    if (!FX.isLow() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        b.comboBadge.getAnimations().forEach(animation => animation.cancel());
        b.comboBadge.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], 280);
    }
};
// Hero phản đòn: đổi sang ảnh ra đòn 600ms, bắn tia vàng–xanh từ gậy tới Boss, đúng lúc trúng thì Boss `hit`
// o: { big: chiêu cuối, texts: [[chữ, loại]...] chữ bay lên, onHit: việc làm đúng lúc trúng }
const strike = (b, color, o) => {
    o = o || {};
    const boss = $('.fig-boss', b.el);
    const impact = () => {
        const p = FX.at(boss, .5, .42);
        if (!b.b3d) SFX.play('hit');
        b.boss.hit();
        FX.burst(p[0], p[1], { n: 40, colors: [color, '#F5C451', '#fff'] }); FX.ring(p[0], p[1], { color, to: 190 });
        (o.texts || []).forEach((t, i) => SkillVFX.floatText(boss, t[0], t[1], i * 170));
        if (o.onHit) o.onHit();
    };
    // 3 cấp: basic (đánh thường) · skill (Chiến kỹ Phá Giáp: chuỗi đúng / phá khiên) · ult (đòn kết liễu). Tuyệt kỹ hợp lực do HS bấm: fireUlt
    const tier = o.tier || (o.big ? 'skill' : 'basic');
    if (!b.b3d) SFX.play(tier === 'ult' ? 'heroUlt' : tier === 'skill' ? 'heroSkill' : 'heroBasic'); dockAway(b, tier === 'ult' ? 3700 : tier === 'skill' ? 2500 : 1400);
    const act = tier === 'ult' ? (b.hero.ult || b.hero.skill) : tier === 'skill' ? b.hero.skill : b.hero.attack;
    const go = () => { if (!act.call(b.hero, boss, impact)) later(b, 250, go); };      // Hero còn bận: thử lại ngay sau đó
    go();
};
// Boss phản công khi HS sai: lần đầu = đánh thường; sai 2 lần liên tiếp hoặc lỗi trọng tâm = chiêu đặc biệt
const HEAVY = ['ERR_SIGN_FLIP', 'ERR_ADD_EXPONENT', 'ERR_COMBINE_UNLIKE', 'ERR_MISSING_CROSS_TERM', 'ERR_WRONG_ROOT'];
// Boss phản công: sai lần 1 = đánh thường + TỤ LỰC (charged, cảnh báo trên thanh máu); sai tiếp khi đang tụ lực (hoặc không kịp) = TUYỆT KỸ BOSS;
// trả lời ĐÚNG khi đang tụ lực = Hero cắt chiêu (cutCharge), kể cả đúng một bước giữa chừng (api.step). Hết tuyệt kỹ thì tắt charged.
const setCharged = (b, on) => {
    b.charged = on; b.el.classList.toggle('charged', on);
    if (b.boss && b.boss.charge) b.boss.charge(on);
};
const bossReact = (b, code) => {
    const ult = b.charged && !!b.boss.ult;
    dockAway(b, ult ? 2100 : 1500);
    const hero = $('.fig-hero', b.el), dmg = ult ? 25 : 10;
    const impact = () => {
        b.hero.hit(); SFX.play('miss');
        b.hpH = Math.max(25, b.hpH - dmg); setHp($('.hp.hero', b.el), b.hpH);       // Hộ thể không bao giờ về 0: chỉ là phản hồi, không phạt học sinh
        SkillVFX.floatText(hero, '-' + dmg, 'hurt');
    };
    if (ult) { b.charged = false; b.el.classList.remove('charged'); if (!b.b3d) SFX.play('bossSkill', b.st.contentId); }
    let tries = 0;
    const go = () => { if (!(ult ? b.boss.ult(hero, impact) : b.boss.attack(hero, impact)) && ++tries < 4) later(b, 400, go); };
    go();
    if (!ult && !b.charged && b.boss.charge) setCharged(b, true);
};
const cutCharge = (b) => {
    if (b.charged) { setCharged(b, false); if (b.boss.breakCharge) b.boss.breakCharge(); SkillVFX.floatText($('.fig-boss', b.el), 'PHÁ CHIÊU!', 'break'); SFX.play('breakCharge'); }
};
const healHero = (b) => {
    b.streak = 0;
    cutCharge(b);
    if (b.hpH < 100) { b.hpH = Math.min(100, b.hpH + 8); setHp($('.hp.hero', b.el), b.hpH); }
};
const cutIn = (b, text) => {
    SFX.play('ult');
    b.el.insertAdjacentHTML('beforeend', `<div class="cut"><div class="cut-band"></div>${b.b3d ? '' : `<div class="cut-fig" ${figAttr('hero')}>${figHTML('hero')}</div>`}<div class="cut-t">${M.esc(text)}</div></div>`);
    const e = b.el.lastElementChild; Assets.apply(e.parentNode); setTimeout(() => e.remove(), 1600);
};

const phase = (b, n) => {
    b.phase = n; b.idx = 0; paintHud(b);
    banner(b, 'Pha ' + n, PHASES[n - 1]); SFX.play('turn');
    if (n === 1) { say(b, pick(TEACHER_LINES.start)); explore(b); }
    if (n === 2) doFormulate(b);
    if (n === 3) { MUSIC.play('stage' + b.st.contentId); validate(b); }
    if (n === 4) institutionalize(b);
};

// một lần thử chưa khớp: ghi lỗi, báo qua Gương, Boss phản ứng
// Sao Học Viện (Tủ Đồ): chỉ là phần thưởng giao diện, KHÔNG ghi vào 14 cột dữ liệu nghiên cứu
const reward = (b, n, why) => { if (b.demo || !b.run || !window.Rewards || B !== b) return; try { if (Rewards.earn(n, why)) label(b, '+' + n + ' Sao', 'star'); } catch (e) { console.warn(e); } };
const resetCombo = b => {
    b.combo = 0;
    b.comboBadge.hidden = true;
    b.comboBadge.textContent = '';
};
const wrongHit = (b, code, h, tip) => {
    resetCombo(b); b.run.logWrong(code);
    if (b.phase === 3) b.p3wrong++;
    mirror(b, h); SFX.play('miss'); say(b, pick(TEACHER_LINES.wrong)); bossReact(b, code); lumiTip(b, code, tip);
};
// Lõi phép thuật (Màn 1) và lõi ngực Golem bản 2D dự phòng hiện giá trị x của lượt hiện tại
const coreX = (b, x) => {
    const t = 'x = ' + num(x);
    b.b3d?.setCore?.(num(x));      // Golem 2.5D hiện giá trị x trong Gương Thử Số bên cạnh
    const badge = $('.challenge-badge', b.el);
    badge.textContent = t; badge.hidden = false;
    const c = $('.core-x', b.el); if (!c) return;
    if (c.textContent !== t) { c.firstElementChild.textContent = t; pulse(c, 'flash'); }
};
const hintBtn = `<button type="button" class="btn btn-ghost" data-a="hint">${ico('hint')} Gợi ý</button>`;
const mountRound = (b, round, label, onSolved) => {
    const isDone = () => b.roundDone === round;
    stele(b, label, Mechanics.problem(round));
    const canSheet = b.st.sheet && b.phase === 3 && round.pb && (round.pb.op === '×' || round.pb.op === '÷');
    const sheetName = b.st.sheetName || 'Bảng tính';
    const old = $('.drawer', b.el); if (old) old.remove();      // mỗi bài một ngăn kéo mới
    topBtns(b, hintBtn + (canSheet ? `<button type="button" class="btn btn-ghost" data-a="sheet">${ico('sheet')} ${sheetName}</button>` : ''));
    $('[data-a=hint]', b.el).onclick = () => { if (isDone()) return; b.run.logHint(); mirror(b, '<b>Gợi ý:</b> ' + M.mathText(round.hint)); };
    // Bảng nháp: ngăn kéo trượt ở mép phải (không che sân 3D, tự lùi ra khi Dock trượt xuống lúc tung chiêu).
    // Bảng tính có hạn mức riêng, không phải nút Gợi ý.
    if (canSheet) $('[data-a=sheet]', b.el).onclick = () => {
        let d = $('.drawer', b.el);
        if (!d) {
            if (b.sheets >= M.SHEET_MAX) { toast('Em đã dùng hết ' + M.SHEET_MAX + ' lượt ' + sheetName + ' của màn này.'); return; }
            b.sheets++;
            b.el.insertAdjacentHTML('beforeend', `<aside class="drawer" role="complementary" aria-label="${M.esc(sheetName)}"><div class="drawer-h"><b>${ico('sheet')} ${M.esc(sheetName)}</b><button type="button" class="btn btn-ghost icon-btn" data-a="dx" aria-label="Thu ngăn kéo lại">${ico('x')}</button></div><div class="drawer-b"></div></aside>`);
            d = $('.drawer', b.el);
            Mechanics.helperSheet($('.drawer-b', d), round.pb.A, round.pb.B, round.pb.op, toast, code => { if (!isDone()) b.run.logWrong(code); });
            $('[data-a=dx]', d).onclick = () => d.classList.remove('open');
            requestAnimationFrame(() => d.classList.add('open'));
        } else d.classList.toggle('open');
    };
    Mechanics.mount($('.host', b.el), round, {
        info: (h) => mirror(b, h),
        core: (x) => coreX(b, x),
        beam: () => strike(b, '#38BDF8'),
        step: () => cutCharge(b),
        wrong: (code, h) => { if (!isDone()) wrongHit(b, code, h); },
        mistake: (code, h) => { if (!isDone()) { b.run.logWrong(code); mirror(b, h); } },
        solved: (h) => {
            if (isDone()) return;
            b.roundDone = round; mirror(b, h); b.b3d?.flashChallenge(); combo(b); healHero(b);
            onSolved();
        }
    });
};

/* Pha 1 — HÀNH ĐỘNG: không đồng hồ, không nêu quy tắc */
const explore = (b) => {
    const list = b.st.explore;
    guide(b, `<b>Khám phá ${b.idx + 1}/${list.length}.</b> ${M.mathText(b.st.mission)}`);
    mountRound(b, list[b.idx], 'Bia đá thử thách', () => {
        reward(b, 1, 'Khám phá');
        b.idx++;      // tăng ngay (không đợi đòn trúng) để máy chậm không dựng lại cùng một bài
        if (b.idx === list.length) b.run.finishDiscovery();
        strike(b, '#38BDF8', { big: b.combo >= 2, onHit: () => { SFX.play('shatter'); paintHud(b); bossLine(b, list.length + 1 - b.idx); } });
        later(b, 2300, () => { if (b.idx < list.length) explore(b); else phase(b, 2); });
    });
};

/* Pha 2 — PHÁT BIỂU: ghép câu; đúng thì lá chắn vỡ lần đầu */
const doFormulate = (b) => {
    topBtns(b, '');
    stele(b, 'Những gì em đã tìm thấy', b.st.explore.map(r => `<div style="font-size:.72em">${r.type === 'seal'
        ? Mechanics.problem(r) + ': ' + (r.need === 0 ? 'không có x nào làm R(x) = 0' : r.gems.filter(g => M.polyEval(r.poly, g) === 0).map(g => 'P(' + num(g) + ') = 0').join(', '))
        : r.type === 'gem'
        ? Mechanics.problem(r) + ': ' + r.gems.filter(g => M.polyEval(r.poly, g) === 0).map(g => 'P(' + num(g) + ') = 0').join(', ')
        : r.type === 'forge'
        ? M.mathText(r.say) + ' ' + r.turns.map(x => 'x = ' + num(x) + ': ' + num(M.polyEval(r.poly, x))).join('; ')
        : r.type === 'divq'
        ? M.problemHTML(r.pb) + ' = ' + (M.divRem(r.pb.A, r.pb.B).r.length === 1 && M.divRem(r.pb.A, r.pb.B).r[0] === 0 ? M.polyHTML(M.divRem(r.pb.A, r.pb.B).q) : M.polyHTML(M.divRem(r.pb.A, r.pb.B).q) + ' (dư ' + M.polyHTML(M.divRem(r.pb.A, r.pb.B).r) + ')')
        : r.type === 'eval'
        ? M.polyHTML(r.poly) + ' tại <i class="vx">x</i> = ' + num(r.x) + ': ' + num(M.polyEval(r.poly, r.x))
        : M.problemHTML(r.pb) + ' = ' + M.polyHTML(M.solve(r.pb))}</div>`).join(''));
    guide(b, '<b>Em đã nhận ra điều gì?</b> Ghép các mảnh chữ thành quy luật để phá vỡ lá chắn.');
    Mechanics.formulate($('.host', b.el), b.st.formulate, {
        no: (nudge, code) => { b.fNo = (b.fNo || 0) + 1; resetCombo(b); b.run.formulation(false, code); SFX.play('miss'); mirror(b, 'Quy luật này chưa khớp với các kết quả trên. ' + M.mathText(nudge)); say(b, pick(TEACHER_LINES.wrong)); bossReact(b, null); lumiTip(b, null, 'Nhìn lại các kết quả trên bia đá nhé!'); },
        ok: () => {
            b.run.formulation(true); b.b3d?.flashChallenge();
            reward(b, b.fNo ? 2 : 3, b.fNo ? 'Phát biểu đúng' : 'Phát biểu đúng ngay lần đầu'); if (!b.demo) window.ClassRaid?.shieldBreak?.(b.st.id);
            combo(b); healHero(b);
            if (!b.demo && !b.run.hints) window.Rewards?.unlock?.('explorer');      // hết Pha 1–2 mà chưa dùng gợi ý
            strike(b, '#F5C451', { big: true, onHit: () => { SFX.play('shatter'); $('.ward', b.el).classList.add('broken'); const p = FX.at('.ward'); FX.burst(p[0], p[1], { n: 70, colors: ['#BDEBFF', '#38BDF8', '#fff'], speed: 620 }); bossLine(b, 0); } });
            later(b, 2400, () => phase(b, 3));
        }
    });
};

/* Pha 3 — HỢP THỨC HÓA: bác bỏ tuyên bố sai rồi kiểm chứng quy luật ở tình huống mới */
const validate = (b) => {
    const steps = [
        { c: b.st.reasoning },
        ...b.st.claims.map(c => ({ c })),
        ...b.st.battle.map(r => ({ r })),
        ...(b.st.finale || []).map(c => ({ c }))
    ];
    const n = steps.length, cur = steps[b.idx];
    const hit = () => {
        b.idx++; const step = b.idx, last = step >= n;
        if (last) b.won = true;
        const hpAt = () => last ? 0 : Math.max(ULT_FLOOR, Math.round(100 - 100 * step / n) - b.bonus), dmg = Math.max(0, b.hp - hpAt());      // trừ cả sát thương Tuyệt kỹ
        healHero(b);
        if (last) cutIn(b, 'Chân lý đại số!');
        later(b, last ? 1500 : 0, () => strike(b, last ? '#F5C451' : '#A855F7', {
            tier: last ? 'ult' : undefined, big: b.combo >= 2, texts: (last ? [['CHÍ MẠNG!', 'crit']] : []).concat(dmg > 0 ? [['-' + dmg, 'dmg']] : []),
            onHit: () => {
                b.hp = hpAt(); paintHud(b); say(b, pick(TEACHER_LINES.hit));
                if (!last) return;
                SFX.play('ko');
                const finish = () => { if (B === b) phase(b, 4); };
                if (!b.b3d?.playBossDefeat(finish)) {
                    b.boss.defeat();
                    later(b, 900, finish);
                }
            }
        }));
        if (!last) later(b, 2400, () => validate(b));
    };
    if (cur.c) {
        topBtns(b, '');
        stele(b, b.st.boss + ' tuyên bố', Mechanics.claimHTML(cur.c)); say(b, pick(TEACHER_LINES.claim));
        guide(b, cur.c.guide || '<b>Tìm phản ví dụ.</b> Một quy luật sai phải lộ ra ở một con số nào đó.');
        const tip = cur.c.kind === 'reasoning' && b.st.id === 1 ? 'Kiểm tra dấu của từng tích nhé!' : undefined;
        Mechanics.refute($('.host', b.el), cur.c, {
            info: (h) => mirror(b, h),
            step: () => cutCharge(b),
            wrong: (code, h) => wrongHit(b, code, h, tip),
            mistake: (code, h) => { b.run.logWrong(code); mirror(b, h); },
            ok: (h) => { mirror(b, h); b.b3d?.flashChallenge(); combo(b); hit(); }
        });
    } else {
        guide(b, '<b>Dùng quy luật của em</b> trong một tình huống mới để hóa giải phép trấn yểm.');
        mountRound(b, cur.r, 'Bia đá kiểm chứng', hit);
    }
};

/* Pha 4 — THỂ CHẾ HÓA */
const pageHTML = (st, fresh) => `<article class="page${fresh ? ' fresh' : ''}" data-page="${st.id}">${fresh ? '<span class="ribbon">Trang mới</span>' : ''}<small class="pgno">Trang ${st.id} · Bí Kíp Cổ Ngữ Màn ${st.id}</small><h3>${M.esc(st.rule.title)}</h3><ul>${st.rule.body.map(x => `<li>${x}</li>`).join('')}</ul><div class="ex">${M.mathText(st.rule.example)}</div><div class="trap"><b>Cẩn thận:</b> ${M.mathText(st.rule.trap)}</div></article>`;
const institutionalize = (b) => {
    if (!b.finished) { b.finished = true; MUSIC.play('win'); SFX.play('win'); if (!b.run.hints && !b.sheets) reward(b, 3, 'Qua màn không cần gợi ý'); }
    const dw = $('.drawer', b.el); if (dw) dw.remove();
    topBtns(b, ''); stele(b, 'Quy luật đã tìm thấy', ''); const o = $('.say', b.el); if (o) o.remove();
    guide(b, '<b>Viện Trưởng</b> chốt lại quy luật em vừa khám phá và ghi vào Sổ tay Ma pháp.');
    $('.host', b.el).innerHTML = pageHTML(b.st) + `<div class="row end"><button type="button" class="btn btn-gold" data-a="quiz">Ghi vào sổ và làm bài kiểm tra ${ico('next')}</button></div>`;
    $('[data-a=quiz]', b.el).onclick = () => showBook(b.st.id, () => postQuiz(b));
};

/* ================= 5. KHẢO SÁT & KIỂM TRA HẬU ẢI ================= */
const LIKERT = {
    understanding: ['Em hiểu bài ở mức nào?', ['Chưa hiểu', 'Hiểu ít', 'Tạm hiểu', 'Hiểu', 'Hiểu rất rõ']],
    engagement: ['Em thấy màn này hứng thú ở mức nào?', ['Rất chán', 'Hơi chán', 'Bình thường', 'Thích', 'Rất thích']]
};
const PAD = ['7', '8', '9', 'x', 'x²', 'x³', '+', '−', '⌫', '4', '5', '6', '1', '2', '3', '0', '^', 'C'];
const scoreOf = (q, v) => {
    if (q.type === 'choice') return v === q.a ? 1 : 0;
    const r = M.parseAnswer(v); if (r.error) return 0;
    if (q.type === 'number') return M.arraysEqual(r.poly, [q.a]) && !/[x]/i.test(r.text) ? 1 : 0;
    return M.arraysEqual(r.poly, M.parsePolyStr(q.a)) && !M.reducedFormError(r.text) ? 1 : 0;
};
const postQuiz = (b) => {
    const qs = b.st.quiz, ans = qs.map(() => null);
    const m = modal('Kiểm tra sau màn ' + b.st.id, '', { lock: true });
    m.body.innerHTML = `<p class="muted" style="margin-bottom:.8rem">Em tự làm ${qs.length} câu, không có gợi ý. Không cần vội.</p>${qs.map((q, i) => `<div class="q"><div class="q-t">Câu ${i + 1}. ${M.mathText(q.q)}</div>${q.type === 'choice'
        ? `<div class="opts">${q.o.map((o, j) => `<button type="button" class="opt" data-q="${i}" data-o="${j}" aria-pressed="false">${M.mathText(o)}</button>`).join('')}</div>`
        : `<input class="ans" data-q="${i}" maxlength="60" autocomplete="off" spellcheck="false" inputmode="none" aria-label="Câu trả lời câu ${i + 1}"><div class="prev" aria-hidden="true"></div><div class="pad">${PAD.map(k => `<button type="button" class="key" data-q="${i}" data-p="${k}" aria-label="${k === '⌫' ? 'Xoá một kí tự' : k === 'C' ? 'Xoá hết' : k}">${M.mathText(k)}</button>`).join('')}</div>`}</div>`).join('')}
        <p class="err" role="alert"></p><div class="row end"><button type="button" class="btn btn-gold" data-a="submit">Nộp bài ${ico('next')}</button></div>`;
    b.run.startQuiz();
    const err = $('.err', m.el);
    m.el.querySelectorAll('.opt').forEach(o => o.onclick = () => {
        const i = +o.dataset.q; ans[i] = +o.dataset.o; err.textContent = '';
        m.el.querySelectorAll(`.opt[data-q="${i}"]`).forEach(x => { const on = x === o; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    });
    m.el.querySelectorAll('.ans').forEach(inp => {
        const i = +inp.dataset.q, prev = inp.nextElementSibling;
        const sync = () => { ans[i] = inp.value.trim() || null; prev.innerHTML = inp.value ? M.mathText(inp.value.replace(/-/g, M.MINUS).replace(/\*/g, '·')) : ''; err.textContent = ''; };
        inp.oninput = sync;
        inp.parentNode.querySelectorAll('[data-p]').forEach(k => k.onclick = () => {
            const p = k.dataset.p, v = inp.value;
            inp.value = p === 'C' ? '' : p === '⌫' ? v.slice(0, -1) : (v + p).slice(0, 60);
            sync();
        });
    });
    $('[data-a=submit]', m.el).onclick = () => {
        if (ans.some(x => x === null)) { err.textContent = 'Em hãy trả lời cả ' + qs.length + ' câu.'; return; }
        // chỉ nhắc lỗi cú pháp gõ phím, không báo đúng/sai
        const bad = qs.findIndex((q, i) => q.type !== 'choice' && M.parseAnswer(ans[i]).error);
        if (bad >= 0) { err.textContent = `Câu ${bad + 1}: cách viết chưa đọc được. Em kiểm tra lại phần gõ (ví dụ 3x^2 − 5x + 1).`; return; }
        b.run.finishQuiz();
        likert(b, m, qs.reduce((s, q, i) => s + scoreOf(q, ans[i]), 0));
    };
};
const likert = (b, m, score) => {
    const v = {};
    $('h2', m.el).textContent = 'Cảm nhận của em';
    m.body.innerHTML = Object.entries(LIKERT).map(([k, [q, o]]) => `<div class="q"><div class="q-t">${q}</div><div class="lk">${o.map((t, i) => `<button type="button" data-k="${k}" data-v="${i + 1}" aria-pressed="false"><b>${i + 1}</b>${t}</button>`).join('')}</div></div>`).join('') + `<p class="err" role="alert"></p><div class="row end"><button type="button" class="btn btn-gold" data-a="send">Hoàn thành màn ${ico('check')}</button></div>`;
    m.body.querySelectorAll('[data-k]').forEach(x => x.onclick = () => {
        v[x.dataset.k] = +x.dataset.v; $('.err', m.el).textContent = '';
        m.body.querySelectorAll(`[data-k="${x.dataset.k}"]`).forEach(y => { y.classList.toggle('on', y === x); y.setAttribute('aria-pressed', y === x); });
    });
    $('[data-a=send]', m.el).onclick = (e) => {
        if (!v.understanding || !v.engagement) { $('.err', m.el).textContent = 'Em hãy chọn mức cho cả hai câu.'; return; }
        e.currentTarget.disabled = true;
        if (b.demo) {
            b.completed = true;
            m.close();
            if (b.st.id === '5A') chooseStage5('Hoàn thành Chặng 5A (Demo). Em có thể chuyển sang Chặng 5B hoặc về trang chủ.');
            else if (b.st.id === '5B' || b.st.id === 5) finale(null, true);
            else showBridge(b.st.id, b);
            return;
        }
        b.run.submit({ score, understanding: v.understanding, engagement: v.engagement });
        const stars = b.p3wrong === 0 ? 3 : b.p3wrong <= 2 ? 2 : 1;     // chỉ tính Pha 3, không phạt việc thử ở Pha 1
        const stageOrderKey = x => x === '5A' ? 5.1 : x === '5B' ? 5.2 : +x;
        let both5Done = false;
        A.updatePlayer(p => {
            const first = !p.done.includes(b.st.id);
            if (first) p.done = [...p.done, b.st.id].sort((x, y) => stageOrderKey(x) - stageOrderKey(y));
            both5Done = hasDone(p, '5A') && hasDone(p, '5B');
            p.unlockedStage = unlockedStage(p);
            p.stars[b.st.id] = Math.max(p.stars[b.st.id] || 0, stars);
            if (first && !isSub5(b.st.id)) p.pendingStory = b.st.id;
            if (isSub5(b.st.id) && both5Done && !p.seen?.end) p.pendingStory = 5;
        });
        b.completed = true;
        window.Rewards?.unlock?.('stage' + stageNumOf(b.st.id));
        const result = stars + '/3 sao · Hậu kiểm ' + score + '/' + b.st.quiz.length;
        m.close();
        if (isSub5(b.st.id)) {
            if (both5Done) finale(result);
            else chooseStage5(`Chúc mừng em hoàn thành Chặng ${b.st.id} (${result})!`);
        } else if (b.st.id === 5) finale(result);
        else showBridge(b.st.id, b, result);
    };
};

/* ================= 5b. MÀN KẾT THÚC & BẢNG VINH DANH ================= */
const finale = (score, demo = false) => {
    MUSIC.play('win');
    if (B?.b3d) {
        B.el.classList.add('cine');
        B.b3d.cine.look('end');
    }
    const frames = [...STORY.STAGE_EPILOGUE[5], ...STORY.STORY_END];
    Cutscene.full(frames, {
        stage: STAGES[4], background: 5, chain: 5, score, onHome: goHome,
        label: demo ? 'Kết thúc Demo' : 'Xem tổng kết hành trình',
        done: () => {
            if (demo) { goHome(); return; }
            A.updatePlayer(p => { (p.seen ||= {}).end = 1; delete p.pendingStory; });
            if (B) endBattle(B);
            showHonor();
        }
    });
};
const TITLES = [[16, 'Đại Pháp Sư Đại Số', 'Mọi cánh cổng đều mở bằng chính quy luật em tự khám phá.'], [13, 'Pháp Sư Tinh Anh', 'Em đã làm chủ phần lớn quy luật của Học Viện.'], [9, 'Pháp Sư Kiên Cường', 'Em không bỏ cuộc trước những phép tính khó.'], [0, 'Pháp Sư Đã Trưởng Thành', 'Em đã đi hết hành trình. Hãy quay lại cải thiện từng cánh cổng nhé!']];
const fmtTime = (sec) => { sec = Math.round(sec); return sec < 60 ? sec + ' giây' : Math.floor(sec / 60) + ' phút ' + String(sec % 60).padStart(2, '0') + ' giây'; };
const showHonor = () => {
    const p = A.current(); if (!p) { showLogin(); return; }
    MUSIC.play('win'); hue(STAGES[4].hue);
    // lượt chơi mới nhất của từng màn/chặng (cùng học sinh, cùng lớp)
    const mine = A.studyRecords().filter(r => r.student_code === p.code && r.class_name === p.cls), last = {};
    mine.forEach(r => { last[String(r.stage_id)] = r; });
    const rows = PLAY_STAGES.map(st => ({ st, stars: p.stars[st.id] || 0, rec: last[String(st.id)] }));
    const maxStars = PLAY_STAGES.length * 3;
    const stars = rows.reduce((a, r) => a + r.stars, 0);
    const disc = rows.reduce((a, r) => a + (r.rec && r.rec.time_discovery_sec !== '' ? +r.rec.time_discovery_sec || 0 : 0), 0);
    const hints = rows.reduce((a, r) => a + (r.rec ? +r.rec.hints_used || 0 : 0), 0);
    const first = rows.filter(r => r.rec && (r.rec.formulation_first_try === true || +r.rec.formulation_first_try === 1)).length;
    const full3 = rows.filter(r => r.stars === 3).length;
    const title = TITLES.find(t => stars >= t[0]);
    const badges = [];
    if (stars === maxStars) badges.push(['★', `Trọn vẹn ${maxStars} sao`]);
    if (first === PLAY_STAGES.length) badges.push(['✎', `Phát biểu đúng ngay lần đầu ở cả ${PLAY_STAGES.length} chặng`]);
    else if (first >= 3) badges.push(['✎', `Nhà phát biểu: ${first}/${PLAY_STAGES.length} chặng đúng ngay lần đầu`]);
    if (full3 >= 3 && stars < maxStars) badges.push(['⚔', 'Chiến thắng không tì vết ở ' + full3 + ' chặng']);
    if (mine.length >= PLAY_STAGES.length && hints === 0) badges.push(['✦', 'Tự lực hoàn toàn, không cần gợi ý']);
    const rootStage = last['3']; if (rootStage && !A.errorStats([rootStage]).find(e => e.code === M.ERR.WRONG_ROOT).count) badges.push(['0', 'Chủ nhân của Số 0: không nhầm nghiệm ở Màn 3']);
    if (!badges.length) badges.push(['✧', 'Đã hoàn thành cả 5 cánh cổng (6 chặng) của Học Viện']);
    const s = screen('honor', `${menuSky('bright')}<div class="honor-in"><div class="honor-card">
        <small class="honor-k">Học Viện Phép Thuật · Tổng Kết Hành Trình</small>
        <h1>Chứng Nhận Tốt Nghiệp<br>Học Viện Phép Thuật</h1>
        <p class="honor-who"><b>${M.esc(p.code)}</b> · Lớp ${M.esc(p.cls)}</p>
        <div class="honor-title"><span>Danh hiệu</span><b>${M.esc(title[1])}</b><i>${M.esc(title[2])}</i></div>
        <div class="honor-stats"><div><b>${stars}<small>/${maxStars}</small></b><span>Tổng số sao</span></div><div><b>${mine.length ? fmtTime(disc) : '–'}</b><span>Tổng thời gian khám phá</span></div><div><b>${hints}</b><span>Lượt gợi ý đã dùng</span></div></div>
        <ul class="honor-stages">${rows.map(r => `<li><span class="hs-n">${isSub5(r.st.id) ? 'Chặng ' : 'Màn '}${r.st.id}</span><span class="hs-t">${M.esc(r.st.name)}</span>${starsHTML(r.stars)}<span class="hs-s">${r.rec && r.rec.time_discovery_sec !== '' ? fmtTime(r.rec.time_discovery_sec) : '–'}</span></li>`).join('')}</ul>
        <ul class="honor-badges">${badges.map(x => `<li><i>${M.esc(x[0])}</i>${M.esc(x[1])}</li>`).join('')}</ul>
        <div class="honor-acts"><button type="button" class="btn btn-gold" data-a="home">${ico('back')} Trang chủ</button><button type="button" class="btn btn-ghost" data-a="gv">${ico('cap')} Góc Giáo Viên</button><span class="row">${soundBtns()}</span></div></div></div>`);
    wireSound(s); Assets.apply(s);
    $('[data-a=home]', s).onclick = goHome;
    $('[data-a=gv]', s).onclick = teacherGate;
};

/* ================= 6. SỔ TAY MA PHÁP ================= */
// focus: mã màn/chặng vừa hoàn thành (Pha 4) → trang đó hiện ra và sáng lên; next: bước tiếp theo (bài kiểm tra) khi HS đóng sổ
const showBook = (focus, next) => {
    const p = A.current();
    const isUnlocked = (id) => String(id) === String(focus) || hasDone(p, id);
    const unlockedIds = PLAY_STAGES.map(st => st.id).filter(isUnlocked);
    const first = focus || unlockedIds[unlockedIds.length - 1] || 1;     // mở sẵn trang vừa viết, hoặc trang mới nhất
    const tabs = PLAY_STAGES.map(st => `<button type="button" class="bk-tab${isUnlocked(st.id) ? '' : ' off'}${String(st.id) === String(first) ? ' on' : ''}" role="tab" data-p="${st.id}" aria-selected="${String(st.id) === String(first)}">${isUnlocked(st.id) ? '' : ico('lock')}<span>Trang ${st.id}</span>${String(st.id) === String(focus) ? '<i class="bk-new">mới</i>' : ''}</button>`).join('');
    const body = PLAY_STAGES.map(st => `<div class="bk-pane" role="tabpanel" data-p="${st.id}"${String(st.id) === String(first) ? '' : ' hidden'}>${isUnlocked(st.id) ? pageHTML(st, String(st.id) === String(focus)) : `<div class="page page-empty"><div class="pe-ico">${ico('lock')}</div><h3>Trang ${st.id} còn trống</h3><p>Em sẽ viết trang này khi tự khám phá ra quy luật ở ${isSub5(st.id) ? 'Chặng ' : 'Màn '}${st.id}: ${M.esc(st.title)}.</p></div>`}</div>`).join('');
    const review = !B && !next && unlockedIds.length;
    const R = window.Rewards, badgeTab = R?.badgeHTML ? `<button type="button" class="bk-tab bk-badges" role="tab" data-p="0" aria-selected="false"><span>🏅 Huy hiệu ${R.badgeCount()}/${R.BADGES.length}</span></button>` : '';
    const m = modal(focus ? 'Sổ tay Ma pháp: trang ' + focus + ' vừa được viết' : 'Sổ tay Ma pháp',
        `<div class="bk-tabs" role="tablist" aria-label="Chọn trang sổ tay">${tabs}${badgeTab}</div><div class="bk-body">${body}${badgeTab ? `<div class="bk-pane" role="tabpanel" data-p="0" hidden>${R.badgeHTML()}</div>` : ''}</div>${next ? `<div class="row end"><button type="button" class="btn btn-gold" data-a="go">Làm bài kiểm tra ${ico('next')}</button></div>` : review ? '<div class="row end"><button type="button" class="btn btn-gold" data-a="review">Ôn lại màn</button></div>' : ''}`,
        { wide: true, lock: !!next });
    const replay = $('[data-a=review]', m.el);
    const sel = (id) => {
        const key = String(id);
        m.el.querySelectorAll('.bk-tab').forEach(t => { const on = t.dataset.p === key; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
        m.el.querySelectorAll('.bk-pane').forEach(x => { x.hidden = x.dataset.p !== key; });
        if (replay) {
            const stId = isSub5(key) ? key : +key;
            replay.hidden = key === '0';
            replay.disabled = !isUnlocked(stId);
            replay.textContent = (isSub5(key) ? 'Ôn lại Chặng ' : 'Ôn lại Màn ') + key;
            replay.onclick = () => { m.close(); enterStage(stId); };
        }
    };
    sel(first);
    m.el.querySelectorAll('.bk-tab').forEach(t => t.onclick = () => sel(t.dataset.p));
    if (focus) SFX.play('win');
    if (next) $('[data-a=go]', m.el).onclick = () => { m.close(); next(); };
};

/* ================= 7. GÓC GIÁO VIÊN ================= */
const teacherGate = () => {
    const m = modal('Góc Giáo Viên', `<form autocomplete="off"><label class="fld">Mã PIN<input name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label><p class="err" role="alert"></p><div class="row end"><button class="btn btn-gold">Mở</button></div></form>`);
    $('input', m.el).focus();
    $('form', m.el).onsubmit = (e) => {
        e.preventDefault();
        if (e.target.pin.value !== PIN) { $('.err', m.el).textContent = 'Mã PIN chưa đúng.'; e.target.pin.value = ''; return; }
        m.close(); teacher();
    };
};
let repaintTeacher = null;
A.onChange(() => { if (repaintTeacher) repaintTeacher(); });
const fmt1 = (v, d = 1) => v == null ? '–' : num(Math.round(v * Math.pow(10, d)) / Math.pow(10, d));
const readFile = (f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsText(f); });
// hộp xác nhận 2 bước: (1) hỏi, (2) gõ chữ XOA
const confirmClear = (onYes) => {
    const m1 = modal('Xoá dữ liệu thử nghiệm?', `<p>Thao tác này xoá <b>toàn bộ bản ghi</b> (${A.records().length} lượt) và <b>hồ sơ học sinh</b> của hành trình Chương VII. Kho trước khi đổi màn vẫn được giữ nguyên. Không thể hoàn tác.</p><p class="muted">Nên bấm “Xuất CSV” và “Sao lưu JSON” trước. Dòng đã gửi lên Google Sheet không bị xoá.</p><div class="row end" style="margin-top:1rem"><button type="button" class="btn btn-ghost" data-a="no">Giữ lại dữ liệu</button><button type="button" class="btn gv-danger" data-a="yes">Tiếp tục…</button></div>`);
    $('[data-a=no]', m1.el).onclick = m1.close;
    $('[data-a=yes]', m1.el).onclick = () => {
        m1.close();
        const m2 = modal('Xác nhận lần cuối', `<form autocomplete="off"><p>Gõ <b>XOA</b> để xác nhận xoá dữ liệu thật sự.</p><label class="fld">Chữ xác nhận<input name="w" autocomplete="off" spellcheck="false"></label><p class="err" role="alert"></p><div class="row end" style="margin-top:.8rem"><button type="button" class="btn btn-ghost" data-a="no">Huỷ</button><button class="btn gv-danger">Xoá vĩnh viễn</button></div></form>`);
        $('input', m2.el).focus();
        $('[data-a=no]', m2.el).onclick = m2.close;
        $('form', m2.el).onsubmit = (e) => {
            e.preventDefault();
            if (e.target.w.value.trim().toUpperCase() !== 'XOA') { $('.err', m2.el).textContent = 'Chưa đúng chữ XOA, dữ liệu vẫn được giữ.'; return; }
            m2.close(); onYes();
        };
    };
};
const teacher = () => {
    const m = modal('Góc Giáo Viên', `<div class="gv">
        <div class="gv-kpi" data-kpi></div>
        <div class="gv-acts" role="group" aria-label="Chức năng">
            <button type="button" class="btn btn-gold" data-a="sync">${ico('sync')} Đồng bộ Google Sheet ngay</button>
            <button type="button" class="btn" data-a="csv">${ico('down')} Xuất CSV (Excel/SPSS)</button>
            <button type="button" class="btn" data-a="json">${ico('down')} Xuất JSON</button>
            <label class="btn" tabindex="0" data-a="mergebtn">${ico('up')} Gộp JSON nhiều máy<input type="file" accept=".json,application/json" multiple hidden></label>
            <button type="button" class="btn" data-a="demo" aria-pressed="false"></button>
            <button type="button" class="btn gv-danger" data-a="clear">${ico('x')} Xoá dữ liệu thử nghiệm</button>
        </div>
        <p class="muted selectable gv-note">Dữ liệu luôn lưu cục bộ trên máy và tự động đồng bộ ngầm về Google Sheet khi có mạng (không làm gián đoạn học sinh). Nếu mất mạng, bản ghi giữ ở trạng thái chờ để tự đẩy khi có mạng lại hoặc khi giáo viên bấm đồng bộ. Trình duyệt không cho đọc phản hồi của Google (chế độ no-cors), nên “đã gửi” nghĩa là yêu cầu đã đi mà không lỗi mạng. Hãy đối chiếu số dòng trong tab ${A.SHEET_TAB} và giữ tệp CSV/JSON làm bản dự phòng.</p>
        <section data-archive hidden>
            <h3>Kho dữ liệu trước khi đổi thứ tự màn</h3>
            <p class="muted"></p>
            <button type="button" class="btn" data-a="archive-csv">Xuất CSV thứ tự cũ</button>
            <button type="button" class="btn" data-a="archive-json">Xuất JSON kho cũ</button>
        </section>
        <div data-legacy hidden><p class="muted"></p><button type="button" class="btn" data-a="legacy">Xuất CSV thang điểm cũ</button></div>
        <h3>Sáu lỗi sai trọng tâm</h3><div class="gv-err" data-err></div>
        <h3>Trung bình theo màn</h3><div data-avg></div>
        <h3>Dữ liệu chi tiết (14 cột chuẩn)</h3><div data-tbl></div>
        <form class="row gv-url" data-f="url"><label class="fld" style="flex:1 1 20rem">Địa chỉ Google Sheet (Apps Script)<input name="url" type="url" spellcheck="false"></label><button class="btn" style="align-self:end">Lưu địa chỉ</button><button type="button" class="btn btn-ghost" style="align-self:end" data-a="def">Về mặc định</button></form>
        </div>`, { wide: true, onClose: () => {
            repaintTeacher = null;
            wireDemo(app.firstElementChild, B?.st.id);
        } });
    const url = $('[name=url]', m.el); url.value = A.webhook();
    const cell = (v) => `<td>${M.esc(v == null ? '' : v)}</td>`;
    const demoBtn = $('[data-a=demo]', m.el);
    const paintDemo = () => { const on = A.demo(); demoBtn.setAttribute('aria-pressed', on); demoBtn.classList.toggle('gv-on', on); demoBtn.innerHTML = `${ico('cap')} Chế độ Demo / Chấm bài: <b>${on ? 'BẬT' : 'TẮT'}</b>`; };
    const paint = () => {
        const current = A.records(), rs = current.filter(r => !r.legacy), o = A.overview(rs);
        const archive = $('[data-archive]', m.el);
        const archived = A.archiveRecords(), oldCount = archived.filter(r => !r.legacy).length;
        const profiles = Object.keys(A.archivePlayers()).length;
        archive.hidden = !profiles && !archived.length;
        $('p', archive).textContent = oldCount + ' lượt hậu kiểm 0–2, ' + profiles + ' hồ sơ. Thứ tự cũ là 3 (cộng, trừ), 4 (nhân, chia) và 5 (nghiệm). Kho này không tính vào thống kê và đồng bộ hiện tại.';
        $('[data-a=archive-csv]', archive).disabled = !oldCount;
        const legacy = $('[data-legacy]', m.el), legacyCount = (archived.length - oldCount) + (current.length - rs.length);
        legacy.hidden = !legacyCount;
        $('p', legacy).textContent = legacyCount + ' lượt dùng thang điểm hoặc mốc thời gian cũ, xuất riêng.';
        $('[data-kpi]', m.el).innerHTML = [
            ['Học sinh', o.students, 'đã có dữ liệu'], ['Lượt hoàn thành màn', o.runs, 'trên 5 màn (6 chặng)'],
            ['Điểm hậu kiểm TB', o.quiz == null ? '–' : fmt1(o.quiz, 2) + ' / 2', 'mỗi màn 2 câu'], ['Thời gian khám phá TB', o.discovery == null ? '–' : fmt1(o.discovery) + ' giây', 'Pha 1'],
            ['Đồng bộ Google Sheet', `${o.sent} / ${o.sent + o.pending}`, `${o.pending} đang chờ${A.hasWebhook() ? '' : ' · CHƯA CÓ LINK'}`]
        ].map(([t, v, s]) => `<div class="gv-k${t.startsWith('Đồng bộ') && o.pending ? ' warn' : ''}"><span>${t}</span><b>${M.esc(v)}</b><i>${M.esc(s)}</i></div>`).join('') + (A.storageOk() ? '' : '<p class="err">Trình duyệt đang chặn lưu dữ liệu: hãy xuất CSV trước khi đóng trang.</p>');
        const es = A.errorStats(rs), mx = Math.max(1, ...es.map(e => e.count));
        $('[data-err]', m.el).innerHTML = `<table class="tbl gv-et"><tr><th>Mã lỗi</th><th>Mô tả</th><th>Số lần</th><th>Số lượt gặp</th><th class="gv-bar-h">Tần suất</th></tr>${es.map(e => `<tr><td><code>${e.code}</code></td>${cell(M.ERR_LABEL[e.code])}${cell(e.count)}${cell(e.runs)}<td class="gv-bar-c"><span class="gv-bar"><i style="width:${(e.count / mx * 100).toFixed(1)}%"></i></span></td></tr>`).join('')}</table>`;
        const avgStages = rs.some(r => String(r.stage_id) === '5')
            ? [...PLAY_STAGES, { id: 5, topic: 'Nhân, chia (gộp)' }]
            : PLAY_STAGES;
        $('[data-avg]', m.el).innerHTML = `<div class="tbl-wrap"><table class="tbl"><tr><th>Màn</th><th>Lượt</th><th>Tìm tòi (giây)</th><th>Cả màn (giây)</th><th>Lần thử sai</th><th>Gợi ý</th><th>Phát biểu đúng ngay (0–1)</th><th>Hậu kiểm (0–2)</th><th>Giây hậu kiểm</th><th>Hiểu bài (1–5)</th><th>Hứng thú (1–5)</th></tr>${avgStages.map(st => { const x = rs.filter(r => String(r.stage_id) === String(st.id)); const av = (k) => { const v = x.map(r => r[k]).filter(q => q !== '' && q != null && !isNaN(q)).map(Number); return v.length ? fmt1(v.reduce((a, c) => a + c, 0) / v.length) : '–'; }; return `<tr>${cell(st.id + " · " + st.topic)}${cell(x.length)}${['time_discovery_sec', 'time_total_stage_sec', 'attempts_wrong', 'hints_used', 'formulation_first_try', 'post_quiz_score', 'post_quiz_time_sec', 'self_understanding', 'engagement'].map(k => cell(av(k))).join('')}</tr>`; }).join('')}</table></div>`;
        const awayCell = (r) => {
            const cnt = +r.away_count || 0, sec = +r.away_sec || 0;
            if (cnt >= 2 || sec >= 30) {
                return `<td><span class="gv-away-warn" title="Cảnh báo học sinh rời cửa sổ/tab hoặc không thao tác">⚠ Rời màn hình ${cnt} lần / ${sec}s</span></td>`;
            }
            return `<td><span class="muted">–</span></td>`;
        };
        $('[data-tbl]', m.el).innerHTML = rs.length === 0 ? '<p class="muted">Chưa có dữ liệu. Mỗi lượt sẽ hiện ở đây sau khi học sinh nộp khảo sát cuối màn.</p>'
            : `<p class="muted">Dòng viền vàng là lượt chưa gửi lên Google Sheet. Cột Giám sát chỉ hiển thị trong Góc Giáo viên; tệp CSV xuất ra giữ nguyên đúng 14 cột chuẩn Chương 2.</p><div class="tbl-wrap selectable"><table class="tbl"><tr>${A.COLUMNS.map(c => `<th>${c}</th>`).join('')}<th>Giám sát</th></tr>${[...rs].reverse().slice(0, 300).map(r => `<tr class="${r.synced ? '' : 'gv-pend'}">${A.COLUMNS.map(c => cell(r[c])).join('')}${awayCell(r)}</tr>`).join('')}</table></div>`;
    };
    repaintTeacher = () => { paint(); paintDemo(); }; repaintTeacher();
    $('[data-a=sync]', m.el).onclick = async (e) => {
        const bt = e.currentTarget;
        if (!A.hasWebhook()) { toast('Chưa cấu hình link Webhook Google Sheet: nhập địa chỉ https://script.google.com/… ở ô cuối trang rồi bấm “Lưu địa chỉ”.'); return; }
        if (!A.pending()) { toast('Không còn lượt nào chờ gửi.'); return; }
        bt.disabled = true;
        const r = await A.syncAll();
        bt.disabled = false; paint();
        toast(r.failed ? `Đã gửi ${r.sent} lượt, còn ${r.left} lượt chưa gửi được (mất mạng?).` : `Đã gửi ${r.sent} lượt lên Google Sheet.`);
    };
    $('[data-a=csv]', m.el).onclick = () => { if (!A.studyRecords().length) { toast('Chưa có dữ liệu Chương 2 (tệp vẫn có dòng tiêu đề 14 cột).'); } A.exportCSV(); };
    $('[data-a=archive-csv]', m.el).onclick = A.exportArchiveCSV;
    $('[data-a=archive-json]', m.el).onclick = A.exportArchiveJSON;
    $('[data-a=legacy]', m.el).onclick = A.exportLegacyCSV;
    $('[data-a=json]', m.el).onclick = A.exportJSON;
    $('input[type=file]', m.el).onchange = async (e) => {
        const files = [...e.target.files]; if (!files.length) return;
        const r = A.mergePlayers(await Promise.all(files.map(readFile))); e.target.value = '';
        toast(`Đã gộp ${files.length - r.bad} tệp: thêm ${r.added} lượt mới, lưu riêng ${r.archived} lượt thứ tự cũ (bỏ qua bản trùng). Tổng ${r.total} lượt.${r.bad ? ` ${r.bad} tệp không hợp lệ.` : ''}`); paint();
    };
    const lab = $('[data-a=mergebtn]', m.el); lab.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('input', lab).click(); } };
    demoBtn.onclick = () => {
        const on = A.setDemo(!A.demo()); paintDemo();
        if (!on && B?.demo) { m.close(); goHome(); }
        else wireDemo(app.firstElementChild, B?.st.id);
        toast(on ? 'Đã mở cả 5 màn trong menu của trận đấu.' : 'Đã trở về tiến trình của học sinh.');
    };
    $('[data-a=clear]', m.el).onclick = () => confirmClear(() => {
        A.clearData(); window.Rewards?.clear?.(); window.ClassRaid?.clear?.(); m.close();
        goHome();
        toast('Đã xoá dữ liệu thử nghiệm.');
    });
    $('[data-f=url]', m.el).onsubmit = (e) => { e.preventDefault(); toast(A.setWebhook(url.value) ? 'Đã lưu địa chỉ.' : 'Địa chỉ phải bắt đầu bằng https://'); url.value = A.webhook(); paint(); };
    $('[data-a=def]', m.el).onclick = () => { A.setWebhook(''); url.value = A.webhook(); toast('Đã dùng lại địa chỉ mặc định.'); paint(); };
};

/* ---------- khởi động ---------- */
// tiện ích dùng chung cho Tủ Đồ / Đấu Trường Bạn Bè / Đột kích Lớp (các tệp riêng, không đụng luồng nghiên cứu)
window.AppUI = { $, modal, toast, screen, ico, wireSound, soundBtns, goHome: () => goHome(), showLogin: () => showLogin(), genderPick, wireGender, getGender: () => genderOf(A.current()), setGender: gender => { saveGender(gender); refreshBattleHero(); }, busy: () => !!B || enteringStage };
// Điểm truy cập kiểm thử: CHỈ bật khi mở index.html?qa=1 (bộ kiểm thử tự động); chơi bình thường không có
if (/[?&]qa=1(&|$)/.test(location.search)) window.__QA = {
    B: () => B, phase: (n) => B && phase(B, n), enter: (id) => enterStage(id),
    explore: (i) => { if (B) { B.phase = 1; B.idx = i; paintHud(B); explore(B); } },
    validate: (i) => { if (B) { B.phase = 3; B.idx = i; paintHud(B); validate(B); } },
    strike: (tier) => B && strike(B, '#F5C451', { tier }), wrong: () => B && wrongHit(B, null, 'Thử lại nhé.')
};
Assets.boot();
showLogin();
})();
