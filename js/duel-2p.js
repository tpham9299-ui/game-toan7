/* =====================================================================
   duel-2p.js — Đấu Trường Bạn Bè (2 người chơi cùng một máy) — window.Duel2P
   Câu hỏi lấy từ problem-gen.js (generateStage) theo chủ đề Màn 1–5 đã chọn.
   TÁCH BIỆT hoàn toàn với 5 màn học: KHÔNG tạo StageRun, KHÔNG ghi localStorage nghiên cứu,
   KHÔNG gửi Google Sheet, KHÔNG cộng Sao Học Viện.
   Điều khiển: Người 1 = phím 1 2 3 4 hoặc chuột trái vào bảng trái · Người 2 = phím 7 8 9 0 hoặc
   chuột phải / chạm vào bảng phải. Ai trả lời đúng nhanh hơn thì đẩy quả cầu năng lượng về phía bạn.
   ===================================================================== */
(function () {
'use strict';
const COLORS = [['#3D6CF0', 'Lam'], ['#E0559A', 'Hồng'], ['#0EA5A4', 'Ngọc'], ['#F97316', 'Cam'], ['#8B5CF6', 'Tím'], ['#16A34A', 'Lục']];
const KEYS1 = ['1', '2', '3', '4'], KEYS2 = ['7', '8', '9', '0'];
const ROUND_SEC = 12;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let cfg = { n1: 'Bạn Xanh', n2: 'Bạn Hồng', c1: COLORS[0][0], c2: COLORS[1][0], topic: 0, mode: 'time' };

/* ---------- ngân hàng câu hỏi từ problem-gen.js ---------- */
const rng = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const toChoice = (item, r) => {
    const M = window.MathEngine;
    if (item.type === 'choice') return { q: M.mathText(item.q), o: item.o.map(x => M.mathText(String(x))), a: item.a };
    if (item.type === 'number') {           // nghiệm: đáp án số → thêm 3 phương án nhiễu khác nhau
        const v = +item.a, set = [v]; [-v, v + 1, v * 2, v - 2, v + 3].forEach(x => { if (set.length < 4 && !set.includes(x)) set.push(x); });
        const o = shuffle(set.slice(), r); return { q: M.mathText(item.q), o: o.map(x => M.mathText(String(x))), a: o.indexOf(v) };
    }
    if (item.type === 'poly' && item.task && item.task.pb) {      // thu gọn / cộng trừ / nhân: tạo phương án nhiễu bằng lỗi dấu và bỏ sót hạng tử
        const sol = M.solve(item.task.pb); if (!sol || !sol.length) return null;
        const key = (p) => p.join(',');
        const vars = [sol], tryAdd = (p) => { if (vars.length < 4 && p.some(c => c) && !vars.some(v => key(v) === key(p))) vars.push(p); };
        for (let i = 0; i < sol.length && vars.length < 4; i++) if (sol[i]) { const p = sol.slice(); p[i] = -p[i]; tryAdd(p); }
        for (let i = 0; i < sol.length && vars.length < 4; i++) if (sol[i]) { const p = sol.slice(); p[i] = p[i] + (p[i] > 0 ? 1 : -1); tryAdd(p); }
        if (vars.length < 4) return null;
        const o = shuffle(vars.slice(), r); return { q: M.mathText(item.q), o: o.map(p => M.polyHTML(p)), a: o.indexOf(sol) };
    }
    return null;
};
const bank = (topic, n) => {
    const out = [], seen = new Set(), r = rng(Date.now() % 100000 + 7);
    const topics = topic ? [topic] : STAGES.map(st => st.id);
    for (let k = 0; out.length < n && k < 400; k++) {
        const t = topics[k % topics.length];
        let st; try { st = window.generateStage(t, 'DUEL' + ((r() * 9000) | 0), 'DUEL', 1 + (k % 3)); } catch (e) { continue; }
        for (const item of st.quiz || []) { const c = toChoice(item, r); if (!c || c.a < 0 || seen.has(c.q)) continue; seen.add(c.q); c.topic = t; out.push(c); }
    }
    return shuffle(out, r).slice(0, n);
};

/* ---------- màn chọn người chơi ---------- */
const open = () => {
    const UI = window.AppUI; if (!UI) return;
    window.MUSIC?.play('menu');
    const sw = (p, cur) => COLORS.map(([c, n]) => `<button type="button" class="du-sw${c === cur ? ' on' : ''}" data-p="${p}" data-c="${c}" style="--c:${c}" aria-label="Áo choàng ${n}" aria-pressed="${c === cur}"></button>`).join('');
    const s = UI.screen('duel-setup', `<div class="du-bg" aria-hidden="true"></div>
        <header class="du-head"><button type="button" class="btn btn-ghost" data-a="home">${UI.ico('back')} Trang chủ</button><h1>Đấu Trường Bạn Bè</h1><span class="du-tag">2 người · cùng một máy · không tính điểm học tập</span></header>
        <form class="du-setup" autocomplete="off">
            <fieldset class="du-p p1"><legend>Người chơi 1 <small>phím 1 2 3 4 · chuột trái</small></legend>
                <label>Biệt danh<input name="n1" maxlength="14" value="${esc(cfg.n1)}" required></label><div class="du-sws" role="group" aria-label="Màu áo choàng người 1">${sw(1, cfg.c1)}</div></fieldset>
            <fieldset class="du-mid"><legend>Chủ đề câu hỏi</legend>
                <div class="du-topics">${['Trộn 5 màn', ...STAGES.map(st => 'Màn ' + st.id + ' · ' + st.topic)].map((l, i) => `<label class="du-chip"><input type="radio" name="topic" value="${i}"${i === cfg.topic ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
                <legend class="du-sub">Thể lệ</legend>
                <div class="du-topics"><label class="du-chip"><input type="radio" name="mode" value="time"${cfg.mode === 'time' ? ' checked' : ''}><span>60 giây</span></label><label class="du-chip"><input type="radio" name="mode" value="rounds"${cfg.mode === 'rounds' ? ' checked' : ''}><span>5 lượt</span></label></div>
                <button class="btn btn-gold du-go">Vào đấu trường ${UI.ico('next')}</button></fieldset>
            <fieldset class="du-p p2"><legend>Người chơi 2 <small>phím 7 8 9 0 · chuột phải / chạm</small></legend>
                <label>Biệt danh<input name="n2" maxlength="14" value="${esc(cfg.n2)}" required></label><div class="du-sws" role="group" aria-label="Màu áo choàng người 2">${sw(2, cfg.c2)}</div></fieldset>
        </form>`);
    const f = s.querySelector('form');
    s.querySelector('[data-a=home]').onclick = () => UI.showLogin();
    s.addEventListener('click', (e) => {
        const b = e.target.closest('.du-sw'); if (!b) return;
        cfg['c' + b.dataset.p] = b.dataset.c;
        s.querySelectorAll('.du-sw[data-p="' + b.dataset.p + '"]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    });
    f.onsubmit = (e) => {
        e.preventDefault();
        cfg.n1 = f.n1.value.trim() || 'Người 1'; cfg.n2 = f.n2.value.trim() || 'Người 2';
        cfg.topic = +f.topic.value; cfg.mode = f.mode.value;
        play();
    };
};

/* ---------- trận đấu ---------- */
const play = () => {
    const UI = window.AppUI, M = window.MathEngine;
    const qs = bank(cfg.topic, cfg.mode === 'rounds' ? 5 : 30);
    if (!qs.length) { UI.toast('Chưa tạo được câu hỏi cho chủ đề này.'); return; }
    const artId = STAGES[cfg.topic - 1]?.contentId || 3;
    window.MUSIC?.play('stage' + artId);
    const opt = (p, keys) => keys.map((k, i) => `<button type="button" class="du-opt" data-p="${p}" data-i="${i}"><kbd>${k}</kbd><span></span></button>`).join('');
    const s = UI.screen('duel-play', `<div class="du-stage"></div>
        <header class="du-hud"><button type="button" class="btn btn-ghost icon-btn" data-a="quit" aria-label="Thoát trận">${UI.ico('back')}</button>
            <div class="du-pl p1" style="--c:${cfg.c1}"><b>${esc(cfg.n1)}</b><span class="du-sc">0</span></div>
            <div class="du-clock" aria-live="polite"></div>
            <div class="du-pl p2" style="--c:${cfg.c2}"><span class="du-sc">0</span><b>${esc(cfg.n2)}</b></div></header>
        <div class="du-bar" aria-hidden="true"><i class="du-fill"></i><i class="du-mark"></i></div>
        <div class="du-q" aria-live="polite"><small></small><p></p></div>
        <div class="du-sides"><div class="du-side p1" style="--c:${cfg.c1}">${opt(1, KEYS1)}</div><div class="du-side p2" style="--c:${cfg.c2}">${opt(2, KEYS2)}</div></div>
        <div class="du-ready"><b>3</b></div>`);
    const engine = window.Battle25D?.mountDuel ? Battle25D.mountDuel(s.querySelector('.du-stage'), { stage: artId, c1: cfg.c1, c2: cfg.c2 }) : null;
    const G = { i: -1, energy: 0, score: [0, 0, 0], right: [0, 0, 0], times: [[], [], []], lock: [0, 0, 0], open: false, t0: 0, left: 60, over: false };
    const $ = (q) => s.querySelector(q);
    const setEnergy = () => {
        $('.du-fill').style.setProperty('--e', G.energy);
        engine?.setEnergy(G.energy);
    };
    const paint = () => { $('.du-pl.p1 .du-sc').textContent = G.score[1]; $('.du-pl.p2 .du-sc').textContent = G.score[2]; };
    const clock = () => { $('.du-clock').textContent = cfg.mode === 'time' ? Math.ceil(G.left) + ' giây' : 'Lượt ' + Math.min(G.i + 1, qs.length) + '/' + qs.length; };
    const next = () => {
        if (G.over) return;
        G.i++;
        if (G.i >= qs.length || (cfg.mode === 'time' && G.left <= 0)) return end();
        const q = qs[G.i];
        $('.du-q small').textContent = 'Câu ' + (G.i + 1) + ' · Màn ' + q.topic;
        $('.du-q p').innerHTML = q.q;
        s.querySelectorAll('.du-opt').forEach(b => { b.className = 'du-opt'; b.querySelector('span').innerHTML = q.o[+b.dataset.i] ?? ''; b.disabled = q.o[+b.dataset.i] == null; });
        G.lock = [0, 0, 0]; G.open = true; G.t0 = performance.now(); clock();
        clearTimeout(G.rt); G.rt = setTimeout(() => reveal(0), ROUND_SEC * 1000);
    };
    const reveal = (winner) => {
        if (!G.open) return; G.open = false; clearTimeout(G.rt);
        const q = qs[G.i];
        s.querySelectorAll('.du-opt[data-i="' + q.a + '"]').forEach(b => b.classList.add('ok'));
        if (!winner) $('.du-q small').textContent = 'Đáp án đúng được tô sáng';
        if (Math.abs(G.energy) >= 100) return setTimeout(end, 900);
        setTimeout(next, winner ? 1200 : 1600);
    };
    const answer = (p, i) => {
        if (!G.open || G.lock[p] || G.over) return;
        const q = qs[G.i], btn = s.querySelector('.du-side.p' + p + ' .du-opt[data-i="' + i + '"]');
        if (!btn || btn.disabled) return;
        if (i === q.a) {
            const sec = (performance.now() - G.t0) / 1000, pts = Math.round(Math.max(15, Math.min(25, 25 - sec * 1.2)));
            G.score[p] += pts; G.right[p]++; G.times[p].push(sec);
            G.energy = Math.max(-100, Math.min(100, G.energy + (p === 1 ? pts : -pts)));
            btn.classList.add('ok', 'win'); window.SFX?.play('correct'); engine?.cast(p);
            $('.du-q small').textContent = (p === 1 ? cfg.n1 : cfg.n2) + ' nhanh nhất! +' + pts;
            paint(); setEnergy(); reveal(p);
        } else {
            G.lock[p] = 1; btn.classList.add('no'); s.querySelector('.du-side.p' + p).classList.add('locked'); window.SFX?.play('miss'); engine?.miss(p);
            setTimeout(() => s.querySelector('.du-side.p' + p)?.classList.remove('locked'), 900);
            if (G.lock[1] && G.lock[2]) reveal(0);
        }
    };
    const key = (e) => {
        if (!s.isConnected) { document.removeEventListener('keydown', key); return; }
        if (e.repeat || document.querySelector('.modal')) return;
        const k = e.key, k1 = KEYS1.indexOf(k), k2 = KEYS2.indexOf(k);
        if (k1 >= 0) { e.preventDefault(); answer(1, k1); } else if (k2 >= 0) { e.preventDefault(); answer(2, k2); }
        else if (e.code && /^Numpad[7890]$/.test(e.code)) { e.preventDefault(); answer(2, KEYS2.indexOf(e.code.slice(-1))); }
    };
    document.addEventListener('keydown', key);
    s.addEventListener('click', (e) => { const b = e.target.closest('.du-opt'); if (b) answer(+b.dataset.p, +b.dataset.i); });
    s.querySelector('.du-side.p2').addEventListener('contextmenu', (e) => { const b = e.target.closest('.du-opt'); e.preventDefault(); if (b) answer(2, +b.dataset.i); });
    s.querySelector('[data-a=quit]').onclick = () => { G.over = true; clearTimeout(G.rt); clearInterval(G.tick); open(); };
    const end = () => {
        if (G.over) return; G.over = true; G.open = false; clearTimeout(G.rt); clearInterval(G.tick);
        const w = G.energy > 0 || (G.energy === 0 && G.score[1] > G.score[2]) ? 1 : G.energy < 0 || G.score[2] > G.score[1] ? 2 : 0;
        if (w) engine?.win(w);
        window.SFX?.play(w ? 'win' : 'correct');
        const avg = (p) => G.times[p].length ? (G.times[p].reduce((a, b) => a + b, 0) / G.times[p].length).toFixed(1) + ' giây' : '–';
        s.insertAdjacentHTML('beforeend', `<div class="du-end" role="dialog" aria-label="Kết quả"><div class="du-card">
            <small>Kết quả Đấu Trường</small><h2>${w ? esc(w === 1 ? cfg.n1 : cfg.n2) + ' chiến thắng!' : 'Hoà nhau — cả hai đều giỏi!'}</h2>
            <div class="du-res"><div style="--c:${cfg.c1}"><b>${esc(cfg.n1)}</b><span>${G.score[1]} điểm</span><span>${G.right[1]} câu đúng · nhanh TB ${avg(1)}</span></div>
            <div style="--c:${cfg.c2}"><b>${esc(cfg.n2)}</b><span>${G.score[2]} điểm</span><span>${G.right[2]} câu đúng · nhanh TB ${avg(2)}</span></div></div>
            <p class="du-note">Chế độ giải trí: kết quả không lưu vào dữ liệu học tập.</p>
            <div class="row end"><button type="button" class="btn btn-ghost" data-a="home">Trang chủ</button><button type="button" class="btn btn-ghost" data-a="setup">Đổi người / chủ đề</button><button type="button" class="btn btn-gold" data-a="again">Đấu lại</button></div></div></div>`);
        s.querySelector('.du-end [data-a=home]').onclick = () => UI.showLogin();
        s.querySelector('.du-end [data-a=setup]').onclick = () => open();
        const ag = s.querySelector('.du-end [data-a=again]'); ag.onclick = () => play(); ag.focus({ preventScroll: true });
    };
    paint(); setEnergy(); clock();
    // đếm ngược 3-2-1 rồi bắt đầu
    let c = 3; const rd = $('.du-ready b');
    const cd = setInterval(() => {
        if (!s.isConnected) return clearInterval(cd);
        c--; if (c > 0) { rd.textContent = c; window.SFX?.play('turn'); return; }
        clearInterval(cd); $('.du-ready').remove(); next();
        if (cfg.mode === 'time') { let last = performance.now(); G.tick = setInterval(() => { if (!s.isConnected) return clearInterval(G.tick); const now = performance.now(); G.left -= (now - last) / 1000; last = now; clock(); if (G.left <= 0) { if (G.open) reveal(0); setTimeout(end, 400); clearInterval(G.tick); } }, 200); }
    }, 750);
    void M;
};

window.Duel2P = { open, bank };
})();
