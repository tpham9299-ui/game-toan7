/* Khung thoại dùng chung trên cảnh 2.5D toàn màn hình và trên sân đấu 2.5D. */
(function () {
'use strict';

const art = (id) => id ? 'assets/bg-arena-' + STAGES[id - 1].contentId + '.webp' : 'assets/bg-menu.png';
const reducedMotion = () => document.body.classList.contains('fx-low') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const segmenter = new Intl.Segmenter('vi', { granularity: 'grapheme' });

const build = (frames, options) => {
    const { stage, chain = 0, label = 'Tiếp tục', onHome, done, hold, score, camera, background, skipDone, reveal } = options;
    const root = document.createElement('div');
    root.className = 'cs ' + (camera ? 'on3d' : 'full');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'cs-speaker');
    root.innerHTML = '<div class="cs-bgs" aria-hidden="true"></div><div class="cs-effect" aria-hidden="true"></div><canvas class="cs-dust" aria-hidden="true"></canvas><div class="cs-vig"></div>' +
        '<div class="cs-bar t"></div><div class="cs-bar b"></div>' +
        (onHome ? '<button type="button" class="btn btn-ghost cs-map" data-a="home">‹ Trang chủ</button>' : '') +
        '<div class="cs-box"><div class="cs-who"><b class="cs-name" id="cs-speaker"></b><span class="cs-role"></span></div>' +
        '<p class="cs-copy"><span class="cs-measure" aria-hidden="true"></span><span class="cs-text" aria-hidden="true"></span></p>' +
        '<p class="cs-announcement" aria-live="polite"></p>' +
        '<div class="cs-foot"><div class="cs-status"><span class="cs-chain"></span><span class="cs-score"></span></div>' +
        '<div class="cs-btns"><button type="button" class="btn btn-ghost" data-a="skip">Bỏ qua</button>' +
        '<button type="button" class="btn btn-gold" data-a="next">Tiếp tục</button></div></div></div>';

    const $ = (s) => root.querySelector(s);
    const app = document.getElementById('app');
    const next = $('[data-a=next]'), skip = $('[data-a=skip]'), home = $('[data-a=home]');
    const text = $('.cs-text'), reduced = reducedMotion();
    const chainLine = $('.cs-chain');
    chainLine.textContent = 'Viên Ngọc đã giải ấn · ' + chain + '/5';
    for (let link = 1; link <= 5; link++) {
        const mark = document.createElement('i');
        mark.setAttribute('aria-hidden', 'true');
        mark.classList.toggle('broken', link <= chain);
        chainLine.appendChild(mark);
    }
    if (score) $('.cs-score').textContent = score;

    let index = 0, offset = 0, letters = [], timer, closed = false, currentArt = '';
    let dustStarted = false;
    const paint = () => {
        text.textContent = letters.slice(0, offset).join('');
        if (offset === letters.length) clearInterval(timer);
    };
    let backdrop = null;
    const BG_STAGE = { eclipse: 3, shadow: 3, alarm: 3, 'gold-rain': 5, dawn: 1, menu: 1 };
    const setArt = (line) => {
        // Phiên 16: cutscene toàn màn hình dùng cảnh 2.5D Canvas sáng (thay ảnh nền tối); thiếu engine thì giữ ảnh cũ
        if (!camera && window.Battle3D?.backdrop) {
            const id = STAGES[(line.area || BG_STAGE[line.bg] || background || 1) - 1].contentId;
            if (!backdrop) {
                const cv = document.createElement('canvas'); cv.className = 'cs-cv';
                $('.cs-bgs').appendChild(cv); root.classList.add('bright25');
                backdrop = Battle3D.backdrop(cv, id, { chain });
            } else backdrop.set(id);
            backdrop.setLumi(line.lumiLevel);
            root.dataset.light = line.bg || '';
            return;
        }
        const url = (line.area || !camera) ? art(line.area || background) : '';
        if (url !== currentArt) {
            const backgrounds = $('.cs-bgs');
            if (url) {
                const image = document.createElement('div');
                image.className = 'cs-img';
                image.style.backgroundImage = 'url("' + url + '")';
                backgrounds.appendChild(image);
                if (!root.classList.contains('in')) image.classList.add('on');
                else requestAnimationFrame(() => image.classList.add('on'));
                while (backgrounds.children.length > 2) backgrounds.firstElementChild.remove();
            } else {
                [...backgrounds.children].forEach(image => {
                    image.classList.remove('on');
                    setTimeout(() => image.remove(), 500);
                });
            }
            currentArt = url;
        }
        root.dataset.light = line.bg || '';
        if (url && !dustStarted && !reduced && window.SkillVFX?.dust) {
            dustStarted = true;
            SkillVFX.dust($('.cs-dust'), { n: 56, cols: ['#FFF3C4', '#F5C451', '#D8B4FE'] });
        }
    };
    const show = () => {
        const line = frames[index];
        $('.cs-name').textContent = line.boss ? stage.boss : line.name;
        $('.cs-role').textContent = [line.act, line.role || (line.boss ? 'Màn ' + stage.id + ' · ' + stage.title : '')].filter(Boolean).join(' · ');
        $('.cs-measure').textContent = $('.cs-announcement').textContent = line.text;
        next.textContent = index === frames.length - 1 ? label : 'Tiếp tục';
        skip.textContent = 'Bỏ qua';
        skip.title = label;
        setArt(line);
        camera?.look(line.cam || 'wide');
        if (reveal) camera?.reveal?.(line.reveal || index + 1);
        clearInterval(timer);
        letters = Array.from(segmenter.segment(line.text), part => part.segment);
        offset = reduced ? letters.length : Math.min(2, letters.length);
        if (!reduced) timer = setInterval(() => {
            offset = Math.min(letters.length, offset + 2);
            paint();
        }, 19);
        paint();
    };

    const dismiss = () => {
        if (!root.isConnected) return;
        backdrop?.destroy();
        OPEN.delete(kill);
        root.remove();
        app.inert = !!document.querySelector('.cs[aria-modal]');
    };
    const kill = () => { if (closed && !root.isConnected) return; closed = true; clearInterval(timer); document.removeEventListener('keydown', key); OPEN.delete(kill); dismiss(); };
    OPEN.add(kill);
    const finish = (action, keep) => {
        if (closed || document.querySelector('.arc-curtain')) return;
        closed = true;
        clearInterval(timer);
        document.removeEventListener('keydown', key);
        root.inert = true;
        if (!keep) {
            root.classList.add('out');
            setTimeout(dismiss, 360);
        }
        action?.(dismiss);
    };
    const step = () => {
        if (closed || document.querySelector('.arc-curtain')) return;
        if (offset < letters.length) {
            offset = letters.length;
            paint();
        } else if (index < frames.length - 1) {
            index++;
            show();
        } else finish(done, hold);
    };
    const key = (event) => {
        if (event.repeat || event.defaultPrevented || document.querySelector('.arc-curtain')) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            finish(skipDone || done, hold);
        } else if (event.key === 'Tab') {
            const buttons = home ? [home, skip, next] : [skip, next];
            const current = buttons.indexOf(document.activeElement);
            const target = event.shiftKey ? (current <= 0 ? buttons.length - 1 : current - 1) : (current + 1) % buttons.length;
            event.preventDefault();
            buttons[target].focus();
        }
    };
    next.onclick = step;
    skip.onclick = () => finish(skipDone || done, hold);
    if (home) home.onclick = () => finish(onHome, false);
    if (!reduced) root.addEventListener('pointermove', (event) => {
        root.style.setProperty('--px', event.clientX / innerWidth - .5);
        root.style.setProperty('--py', event.clientY / innerHeight - .5);
    });
    document.addEventListener('keydown', key);
    app.inert = true;
    document.body.appendChild(root);
    camera?.snap(frames[0].cam || 'wide');
    show();
    requestAnimationFrame(() => {
        if (closed) return;
        root.classList.add('in');
        next.focus({ preventScroll: true });
    });
    return { root };
};

const OPEN = new Set();
window.Cutscene = {
    closeAll: () => { [...OPEN].forEach(k => k()); const a = document.getElementById('app'); if (a) a.inert = false; },
    full: (frames, options) => build(frames, options),
    stage: (arena, scene, frames, options) => {
        arena.classList.add('cine');
        return build(frames, { ...options, camera: scene.cine });
    }
};
})();
