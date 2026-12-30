/* =====================================================================
   rewards.js — Tủ Đồ Học Viện · Sao Học Viện · Tiến hoá Lumi (window.Rewards)
   Chỉ là phần thưởng giao diện, lưu riêng khoá localStorage `dcds3_vii_rewards`.
   KHÔNG ghi vào 14 cột dữ liệu nghiên cứu, KHÔNG gửi Google Sheet.
   Nhận sao: +1 mỗi bài khám phá (Pha 1) · +2 phát biểu đúng (+1 nếu đúng ngay lần đầu, Pha 2)
             · +1 mỗi chuỗi đúng ×3 · +3 khi qua ải không dùng gợi ý · +2 mỗi lần tung Tuyệt kỹ hợp lực.
   8 Huy hiệu sưu tầm lưu cùng khoá, trưng bày trong Sổ tay Ma pháp.
   ===================================================================== */
(function () {
'use strict';
const KEY = 'dcds3_vii_rewards';
const PALETTES = {
    royal: { name: 'Xanh Hoàng Gia — Nguyên bản', colors: {} },
    jade: { name: 'Ngọc Bích', colors: { hat: '#34D399', robe: '#0EA5A4', scarf: '#BBF7D0' } },
    nebula: { name: 'Tím Tinh Vân', colors: { hat: '#A78BFA', robe: '#9333EA', scarf: '#E9D5FF' } },
    blossom: { name: 'Hồng Hoa Anh Đào', colors: { hat: '#F472B6', robe: '#D65C91', scarf: '#FECDD3' } },
    sunset: { name: 'Vàng Hoàng Hôn', colors: { hat: '#F5B83D', robe: '#B87A34', scarf: '#FEF08A' } }
};
const CATALOG = {
    hat: { label: 'Mũ phù thuỷ', items: [
        ['#4A8CF7', 'Lam Hoàng Gia', 0], ['#F472B6', 'Hồng Anh Đào', 4], ['#34D399', 'Bạc Hà', 4], ['#FB923C', 'Cam Hoàng Hôn', 5],
        ['#A78BFA', 'Oải Hương', 5], ['#F5B83D', 'Vàng Kim', 8], ['#F43F5E', 'Hồng Ngọc', 8]] },
    scarf: { label: 'Khăn quàng', items: [
        ['#FFF1D6', 'Kem Sữa', 0], ['#BAE6FD', 'Trời Xanh', 3], ['#FECDD3', 'Đào Phấn', 3], ['#FEF08A', 'Chanh Vàng', 3],
        ['#BBF7D0', 'Lá Non', 3], ['#E9D5FF', 'Tử Đinh Hương', 4]] },
    robe: { label: 'Áo choàng', items: [
        ['#3D6CF0', 'Lam Học Viện', 0], ['#0EA5A4', 'Ngọc Lục Bảo', 6], ['#9333EA', 'Tím Tinh Vân', 6], ['#F97362', 'San Hô', 6], ['#16A34A', 'Rừng Xanh', 6],
        [PALETTES.blossom.colors.robe, 'Hồng Hoa Anh Đào', 6], [PALETTES.sunset.colors.robe, 'Vàng Hoàng Hôn', 6]] },
    trail: { label: 'Bụi sao quyền trượng', items: [
        ['stars', 'Sao Băng', 0], ['petals', 'Cánh Hoa', 6], ['bubbles', 'Bong Bóng', 6], ['rainbow', 'Cầu Vồng', 10]] }
};
const TRAIL_COL = { stars: ['#8BF5FF', '#FFE58A', '#FFFFFF'], petals: ['#FFB3D1', '#FFD6E7'], bubbles: ['#CFF6FF', '#FFFFFF'], rainbow: ['#FF7A7A', '#FFB45A', '#FFE86A', '#7EE07A', '#6FC8FF', '#B78CFF'] };
const LUMI = [
    { lv: 1, name: 'Lumi Sơ Sinh', when: 'Màn 1–2', desc: 'Cú-cáo nhỏ lông trắng bạc hà, đôi cánh xinh và nơ vàng.' },
    { lv: 2, name: 'Lumi Học Giả', when: 'Màn 3–4', desc: 'Đuôi sao chổi hai dải, kính tròn bằng đồng, vòng kí hiệu toán xoay quanh.' },
    { lv: 3, name: 'Lumi Tinh Thể', when: 'Màn 5', desc: 'Vương miện pha lê, cánh ánh sáng lấp lánh; lao lên bắn tia trợ chiến mỗi khi em đúng.' }
];
const PREVIEW_COST = { 2: 8, 3: 15 };      // xem trước dạng tiến hoá chưa mở theo tiến độ

let unsaved = '';
const load = () => { try { return JSON.parse(unsaved || localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
const save = (all) => {
    const json = JSON.stringify(all);
    try { localStorage.setItem(KEY, json); unsaved = ''; return true; }
    catch (e) { unsaved = json; return false; }
};
const who = () => { const p = window.Analytics?.current?.(); return p ? p.cls + '|' + p.code : null; };
const blank = () => ({ earned: 0, spent: 0, owned: [], outfit: {}, lumiView: 0, log: [], badges: {} });
const me = (all) => { const k = who(); if (!k) return null; all[k] ||= blank(); return all[k]; };
const balance = () => { const r = me(load()); return r ? Math.max(0, r.earned - r.spent) : 0; };
const paletteOutfit = id => Object.assign({}, window.Art25.DEFAULT_OUTFIT, PALETTES[id]?.colors);
const outfit = () => {
    const r = me(load());
    return Object.assign(paletteOutfit(r?.starterPalette), r?.outfit);
};
const choosePalette = id => {
    const all = load(), r = me(all);
    if (!r || !Object.hasOwn(PALETTES, id)) return false;
    r.starterPalette = id;
    for (const part of ['hat', 'robe', 'scarf']) delete r.outfit[part];
    return save(all);
};
// cấp Lumi theo tiến độ: qua 2 ải → cấp 2, qua 4 ải → cấp 3
const progressLevel = () => { const n = (window.Analytics?.current?.()?.done || []).length; return n >= 4 ? 3 : n >= 2 ? 2 : 1; };
const stageLevel = (id) => id >= 5 ? 3 : id >= 3 ? 2 : 1;
const lumiLevel = (stageId) => {
    const base = Math.max(progressLevel(), stageId ? stageLevel(stageId) : 1);
    if (stageId) return base;                          // trong trận: theo ải/tiến độ
    const r = me(load()); return Math.max(base, r && r.lumiView || 0);   // màn hình chính: dạng em đã chọn xem
};
const earn = (n, why, anchor) => {
    const all = load(), r = me(all); if (!r || !(n > 0)) return 0;
    r.earned += n; r.log.push([Date.now(), n, why]); if (r.log.length > 60) r.log.splice(0, r.log.length - 60);
    save(all);
    try { if (anchor && window.SkillVFX?.floatText) SkillVFX.floatText(anchor, '+' + n + ' ★ Sao Học Viện', 'break', 420); } catch (e) { /* hiệu ứng chữ không bắt buộc */ }
    return n;
};
/* ---------- 8 Huy hiệu sưu tầm ---------- */
const BADGES = [
    ['explorer', '🔍', 'Nhà Khám Phá Tự Lập', 'Vượt Pha 1–2 của một màn mà không dùng gợi ý'],
    ['streak5', '🔥', 'Chuỗi Chính Xác ×5', 'Trả lời đúng 5 câu liên tiếp'],
    ['lumi', '🦉', 'Đồng Đội Lumi', 'Tung Tuyệt kỹ hợp lực lần đầu'],
    ['stage1', '💎', 'Bậc Thầy Biểu Thức', 'Hoàn thành Màn 1'],
    ['stage2', '🧩', 'Bậc Thầy Thu Gọn', 'Hoàn thành Màn 2'],
    ['stage3', '👑', 'Chinh Phục Số 0', 'Hoàn thành Màn 3'],
    ['stage4', '🛡️', 'Bậc Thầy Dấu Ngoặc', 'Hoàn thành Màn 4'],
    ['stage5', '⚔️', 'Khắc Tinh Sót Tích Chéo', 'Hoàn thành Màn 5']
];
// màn đã hoàn thành từ trước khi có huy hiệu vẫn được tính
const myBadges = () => { const r = me(load()); if (!r) return {}; const got = Object.assign({}, r.badges); (window.Analytics?.current?.()?.done || []).forEach(n => { got['stage' + n] ||= 1; }); return got; };
const badgeCount = () => { const got = myBadges(); return BADGES.filter(b => got[b[0]]).length; };
const popBadge = ([, icon, name]) => {
    let box = document.querySelector('.badge-pops');
    if (!box) { box = document.createElement('div'); box.className = 'badge-pops'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const c = document.createElement('div'); c.className = 'badge-pop';
    c.innerHTML = `<i aria-hidden="true">${icon}</i><span><small>Huy hiệu mới</small><b>${name}</b></span>`;
    box.appendChild(c);
    setTimeout(() => c.classList.add('out'), 3200); setTimeout(() => c.remove(), 3700);
};
const unlock = (id) => {
    const def = BADGES.find(b => b[0] === id), all = load(), r = me(all); if (!def || !r) return false;
    r.badges ||= {}; if (r.badges[id]) return false;
    r.badges[id] = Date.now(); save(all); popBadge(def); return true;
};
const badgeHTML = () => {
    const got = myBadges();
    return `<div class="bdg-head"><b>Huy hiệu của em: ${badgeCount()}/${BADGES.length}</b><span>${who() ? 'Mở trang này để khoe với bạn nhé!' : 'Nhập Mã học sinh + Lớp để bắt đầu sưu tầm.'}</span></div><ul class="bdg-grid">${BADGES.map(([id, icon, name, how]) => `<li class="${got[id] ? 'got' : 'off'}" data-badge="${id}"><i aria-hidden="true">${got[id] ? icon : '🔒'}</i><b>${name}</b><small>${how}</small></li>`).join('')}</ul>`;
};
const owns = (r, cat, val) => !!r && (CATALOG[cat].items.find(i => i[0] === val)?.[2] === 0 ||
    PALETTES[r.starterPalette]?.colors[cat] === val || r.owned.includes(cat + ':' + val));
const clear = () => { unsaved = ''; try { localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } };

/* ---------- xem trước: Học Trò + Lumi chuyển động trong Tủ Đồ ---------- */
const preview = (cv, getState) => {
    const g = cv.getContext('2d'), AR = window.Art25; if (!AR) return () => {};
    let raf = 0, t0 = performance.now(), parts = [], blinkAt = 2, lumiPop = 0;
    const tick = (now) => {
        if (!cv.isConnected) return;
        raf = requestAnimationFrame(tick);
        const t = (now - t0) / 1000, st = getState();
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 300, h = cv.clientHeight || 340;
        if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#CFEFFF'); bg.addColorStop(.62, '#F4FBFF'); bg.addColorStop(.63, '#DDF3E6'); bg.addColorStop(1, '#BFE8CF');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        AR.glow(g, w * .5, h * .35, w * .55, '#FFFFFF', .7);
        const s = Math.min(w / 360, h / 380), fx = w * .6, fy = h * .9;
        g.save(); g.globalAlpha = .25; g.beginPath(); g.ellipse(fx, fy + 3 * s, 80 * s, 16 * s, 0, 0, Math.PI * 2); g.fillStyle = '#3a4070'; g.fill(); g.restore();
        g.save(); g.translate(fx, fy); g.scale(s, s); AR.A.lx = 1; AR.A.lw = 2.3 / s;
        const br = Math.sin(t * 2.2), blink = ((t % 3.6) > 3.45) ? Math.sin(((t % 3.6) - 3.45) / .15 * Math.PI) : 0;
        const P = { t, sy: 1 + br * .015, sx: 1 - br * .0075, exp: st.exp || 'happy', blink, armF: -.75 + Math.sin(t * 2.2 - .3) * .05, staffA: .32, scarfA: Math.sin(t * 1.3) * .15, scarfB: Math.sin(t * 1.1 + 1) * .17, tassel: Math.sin(t * 1.7) * .3, hatTip: Math.sin(t * .9) * .08, capeA: Math.sin(t * 1.2) * .05, capeB: Math.sin(t * 1.4) * .07 };
        AR.drawHero(g, P, st.outfit, st.heroGender);
        g.save(); g.translate(-134 + Math.sin(t * 1.3) * 10, -205 + Math.sin(t * 2.6) * 9 - lumiPop * 30); g.scale(1.05, 1.05);
        AR.drawLumi(g, { t, exp: 'happy', blink: blink * .8, tail: Math.sin(t * 2) * .2 }, st.lumi);
        g.restore(); g.restore(); AR.A.lw = 2.3;
        lumiPop *= .9;
        if (P._tip && Math.random() < .5) { const cols = TRAIL_COL[st.outfit.trail] || TRAIL_COL.stars; parts.push({ x: P._tip.x / dpr, y: P._tip.y / dpr, vx: (Math.random() - .5) * 30, vy: 10 + Math.random() * 30, a: 1, c: cols[(Math.random() * cols.length) | 0], k: st.outfit.trail }); }
        parts = parts.filter(p => (p.a -= .016) > 0);
        parts.forEach(p => { p.x += p.vx / 60; p.y += p.vy / 60;
            if (p.k === 'petals') { g.save(); g.globalAlpha = p.a; g.translate(p.x, p.y); g.rotate(p.a * 6); g.scale(1, .6); g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fillStyle = p.c; g.fill(); g.restore(); }
            else if (p.k === 'bubbles') { g.save(); g.globalAlpha = p.a; g.beginPath(); g.arc(p.x, p.y, 4, 0, Math.PI * 2); g.strokeStyle = '#7cc4e8'; g.lineWidth = 1.2; g.stroke(); g.restore(); }
            else AR.star4(g, p.x, p.y, 4, p.c, p.a, p.a * 4); });
    };
    raf = requestAnimationFrame(tick);
    return { pop: () => { lumiPop = 1; }, stop: () => cancelAnimationFrame(raf) };
};

/* ---------- Tủ Đồ Học Viện ---------- */
const openWardrobe = (o) => {
    o = o || {};
    const UI = window.AppUI; if (!UI) return;
    const guest = !who();
    let tab = 'hat';
    const getGender = o.getGender || UI.getGender, setGender = o.setGender || UI.setGender;
    const state = { outfit: outfit(), lumi: lumiLevel(), exp: 'happy', heroGender: getGender() };
    const m = UI.modal('Tủ Đồ Học Viện', `<div class="wd">
        <div class="wd-stage"><canvas class="wd-cv" aria-label="Xem trước trang phục"></canvas>${UI.genderPick()}<p class="wd-bal" aria-live="polite"></p></div>
        <div class="wd-side"><div class="wd-tabs" role="tablist"></div><div class="wd-grid" role="tabpanel"></div>
        <details class="wd-how"><summary>Cách nhận Sao Học Viện</summary><ul>
            <li><b>+1 ★</b> mỗi bài khám phá đúng ở Pha 1</li><li><b>+2 ★</b> phát biểu đúng quy luật ở Pha 2 (<b>+1</b> nếu đúng ngay lần đầu)</li>
            <li><b>+1 ★</b> mỗi chuỗi đúng ×3</li><li><b>+3 ★</b> qua ải mà không cần gợi ý</li><li><b>+2 ★</b> mỗi lần tung Tuyệt kỹ hợp lực</li></ul>
            <p>Sao chỉ dùng trong Tủ Đồ, không ảnh hưởng điểm hay dữ liệu học tập.</p></details></div></div>`, { wide: true, onClose: () => { pv.stop && pv.stop(); o.onClose && o.onClose(); } });
    UI.wireGender(m.el, () => state.heroGender, gender => { state.heroGender = gender; setGender(gender); });
    const pv = preview(m.el.querySelector('.wd-cv'), () => state);
    const tabs = [...Object.keys(CATALOG).map(k => [k, CATALOG[k].label]), ['lumi', 'Tiến hoá Lumi']];
    const paint = () => {
        const all = load(), r = me(all), bal = r ? r.earned - r.spent : 0;
        m.el.querySelector('.wd-bal').innerHTML = guest ? 'Đăng nhập bằng <b>Mã học sinh + Lớp</b> để nhận và tiêu Sao Học Viện. Hiện em chỉ xem thử được.' : '<b>★ ' + bal + '</b> Sao Học Viện';
        m.el.querySelector('.wd-tabs').innerHTML = tabs.map(([k, l]) => `<button type="button" role="tab" class="wd-tab${k === tab ? ' on' : ''}" aria-selected="${k === tab}" data-tab="${k}">${l}</button>`).join('');
        const grid = m.el.querySelector('.wd-grid');
        if (tab === 'lumi') {
            const prog = progressLevel();
            grid.innerHTML = '<div class="wd-lumi">' + LUMI.map(L => {
                const open = L.lv <= prog || (r && r.lumiView >= L.lv), cur = state.lumi === L.lv;
                return `<button type="button" class="wd-evo${cur ? ' on' : ''}${open ? '' : ' locked'}" data-lv="${L.lv}"><b>Cấp ${L.lv} · ${L.name}</b><small>${L.when}</small><span>${L.desc}</span>
                    <em>${open ? (cur ? 'Đang xem' : 'Xem dạng này') : (L.lv <= prog ? '' : 'Mở theo hành trình · hoặc xem trước ' + PREVIEW_COST[L.lv] + ' ★')}</em></button>`;
            }).join('<i class="wd-arrow" aria-hidden="true">➜</i>') + '</div>';
            return;
        }
        const cat = CATALOG[tab], curVal = state.outfit[tab];
        grid.innerHTML = cat.items.map(([val, name, price]) => {
            const have = owns(r, tab, val), on = curVal === val;
            const sw = tab === 'trail' ? `<i class="wd-sw tr" style="background:linear-gradient(135deg,${TRAIL_COL[val].join(',')})"></i>` : `<i class="wd-sw" style="background:${val}"></i>`;
            return `<button type="button" class="wd-item${on ? ' on' : ''}${have ? '' : ' buy'}" data-val="${val}" data-price="${price}" aria-pressed="${on}">${sw}<b>${name}</b><small>${on ? 'Đang mặc' : have ? 'Mặc thử' : price + ' ★'}</small></button>`;
        }).join('');
    };
    m.el.addEventListener('click', (e) => {
        const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; paint(); return; }
        const all = load(), r = me(all);
        const it = e.target.closest('.wd-item');
        if (it) {
            const val = it.dataset.val, price = +it.dataset.price;
            if (!owns(r, tab, val)) {
                if (guest) { state.outfit = Object.assign({}, state.outfit, { [tab]: val }); paint(); UI.toast('Đây là xem thử. Đăng nhập để mua bằng Sao Học Viện.'); return; }
                if (r.earned - r.spent < price) { UI.toast('Em cần thêm ' + (price - (r.earned - r.spent)) + ' ★. Khám phá thêm để nhận sao nhé!'); return; }
                r.spent += price; r.owned.push(tab + ':' + val); window.SFX?.play('combo', 2);
            }
            if (r) { r.outfit[tab] = val; save(all); }
            state.outfit = Object.assign({}, state.outfit, { [tab]: val }); state.exp = 'happy'; paint(); return;
        }
        const ev = e.target.closest('.wd-evo');
        if (ev) {
            const lv = +ev.dataset.lv, prog = progressLevel();
            const open = lv <= prog || (r && r.lumiView >= lv);
            if (!open) {
                if (guest) { state.lumi = lv; pv.pop(); paint(); return; }
                const cost = PREVIEW_COST[lv];
                if (r.earned - r.spent < cost) { UI.toast('Cần ' + cost + ' ★ để xem trước, hoặc tiếp tục hành trình để Lumi tự tiến hoá.'); return; }
                r.spent += cost; r.lumiView = lv; save(all); window.SFX?.play('combo', 3);
            } else if (r) { r.lumiView = lv; save(all); }
            state.lumi = lv; pv.pop(); paint();
        }
    });
    paint();
};

window.Rewards = { KEY, CATALOG, BADGES, PALETTES, paletteOutfit, choosePalette, balance, earn, unlock, badgeHTML, badgeCount, outfit, lumiLevel, progressLevel, openWardrobe, clear };
})();
