/* =====================================================================
   class-raid.js — Đột Kích Cả Lớp & Bảng Vàng (window.ClassRaid)
   Cả lớp cùng góp sát thương vào một Boss chung trong hộp Đột Kích Lớp:
     mỗi lượt hoàn thành màn (bản ghi 14 cột đã lưu) = 100 + 20 × điểm hậu kiểm (+30 nếu không gợi ý)
     mỗi lần phá khiên ở Pha 2 trên máy này = 25.
   Hạ Boss (2000 HP mỗi cấp) mở huy hiệu lớp. Bảng Vàng chỉ vinh danh mặt tích cực.
   Có mạng + đã cấu hình Webhook: đọc tổng của cả lớp từ Apps Script (JSONP GET, xem tools/apps-script-raid.gs).
   Không mạng: dùng dữ liệu đã lưu trên máy này; Chế độ Trình diễn chưa có dữ liệu thì hiện dữ liệu minh hoạ.
   CHỈ ĐỌC bản ghi nghiên cứu, không sửa và không thêm cột nào.
   ===================================================================== */
(function () {
'use strict';
const KEY = 'dcds3_vii_raid', HP = 2000;
const BADGES = [['🌱', 'Mầm Tri Thức'], ['💎', 'Tinh Thể Đồng Lòng'], ['📜', 'Thư Viện Mây'], ['🌟', 'Chòm Sao Đại Số'], ['🪞', 'Gương Sáng Lớp Ta'], ['⚙️', 'Xưởng Sáng Tạo']];
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* bỏ qua */ } };
let requestCount = 0;
const remote = {};      // bộ nhớ tạm kết quả Apps Script theo lớp

const shieldBreak = () => { const p = window.Analytics?.current?.(); if (!p) return; const o = load(), k = norm(p.cls); o[k] = (o[k] || 0) + 1; save(o); };
const clear = () => { try { localStorage.removeItem(KEY); } catch (e) { /* bỏ qua */ } };
const dmgOf = (r) => 100 + 20 * (+r.post_quiz_score || 0) + (+r.hints_used === 0 ? 30 : 0);

// tổng hợp cục bộ từ bản ghi đã lưu trên máy (chỉ đọc)
const local = (cls) => {
    const k = norm(cls), rs = (window.Analytics?.studyRecords?.() || []).filter(r => norm(r.class_name) === k);
    const per = {};
    rs.forEach(r => { const c = r.student_code; const p = per[c] ||= { plays: 0, persist: 0, q: 0, n: 0, stages: new Set() };
        p.plays++; p.stages.add(+r.stage_id); if (+r.attempts_wrong > 0) p.persist++; p.q += +r.post_quiz_score || 0; p.n += 2; });
    const list = Object.entries(per);
    const top = (f, fmt) => list.map(([c, p]) => [c, f(p)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, v]) => [c, fmt ? fmt(v) : v]);
    return {
        damage: rs.reduce((a, r) => a + dmgOf(r), 0) + 25 * (load()[k] || 0), plays: rs.length, students: list.length,
        boards: {
            persist: top(p => p.persist, v => v + ' màn vượt qua sau khi sửa sai'),
            acc: top(p => p.n ? Math.round(p.q / p.n * 100) : 0, v => v + '% câu hậu kiểm đúng'),
            diligent: top(p => p.plays, v => v + ' lượt hoàn thành màn')
        }
    };
};
const SAMPLE = { damage: 5350, plays: 31, students: 12, sample: true, boards: {
    persist: [['HS07', '5 màn vượt qua sau khi sửa sai'], ['HS02', '4 màn vượt qua sau khi sửa sai'], ['HS11', '3 màn vượt qua sau khi sửa sai']],
    acc: [['HS04', '100% câu hậu kiểm đúng'], ['HS09', '93% câu hậu kiểm đúng'], ['HS01', '87% câu hậu kiểm đúng']],
    diligent: [['HS02', '7 lượt hoàn thành màn'], ['HS07', '6 lượt hoàn thành màn'], ['HS12', '5 lượt hoàn thành màn']] } };

// JSONP tới Apps Script của giáo viên (chỉ khi có mạng và Webhook https); 5 giây không trả lời thì dùng dữ liệu máy
const fetchRemote = (cls) => new Promise((res) => {
    const A = window.Analytics, url = A?.webhook?.();
    if (!navigator.onLine || !A?.hasWebhook?.() || !/^https:\/\//.test(url || '') || !cls) return res(null);
    const cb = '__dcdsRaid' + (++requestCount), sc = document.createElement('script');
    let done = false;
    const fin = (v) => { if (done) return; done = true; clearTimeout(to); try { delete window[cb]; } catch (e) { window[cb] = undefined; } sc.remove(); res(v); };
    const to = setTimeout(() => fin(null), 5000);
    window[cb] = (data) => fin(data && typeof data.damage === 'number' ? data : null);
    sc.onerror = () => fin(null);
    sc.src = url + (url.includes('?') ? '&' : '?') + 'action=raid&cls=' + encodeURIComponent(norm(cls)) + '&callback=' + cb;
    document.head.appendChild(sc);
});

const pick = (cls) => {
    const k = norm(cls), loc = local(cls), rem = remote[k];
    if (rem && rem.damage >= loc.damage) return Object.assign({ src: 'Google Sheet của lớp' }, rem);
    if (!loc.plays && window.Analytics?.demo?.()) return Object.assign({ src: 'Dữ liệu minh họa' }, SAMPLE);
    return Object.assign({ src: 'Dữ liệu trên máy này' }, loc);
};

const bossCanvas = (cv, id, dizzy) => {
    const AR = window.Art25; if (!AR || !cv) return;
    const paint = () => {
        const g = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 64, h = cv.clientHeight || 64;
        cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const s = h / (AR.BOSS_H[id] || 400) * .92;
        g.save(); g.translate(w / 2, h * .97); g.scale(-s, s); AR.A.lx = -1; AR.A.lw = 2.3 / s * .5;
        try { AR.BOSS[id](g, { t: 1, beat: .5, hand: { x: 0, y: 0 }, dizzy }); } catch (e) { /* hình minh hoạ không bắt buộc */ }
        g.restore(); AR.A.lx = 1; AR.A.lw = 2.3;
    };
    paint();
    window.CuteArt?.when(['boss-' + id], () => { if (cv.isConnected) paint(); });      // vẽ lại khi ảnh Boss tải xong
};

const mount = (el, cls, embedded = false) => {
    if (!el) return;
    cls = norm(cls);
    const render = () => {
        if (!el.isConnected) return;
        if (!cls) { el.innerHTML = '<div class="cr-card cr-empty"><b>Đột Kích Cả Lớp</b><span>Nhập tên lớp để cùng cả lớp hạ Boss chung và mở huy hiệu.</span></div>'; return; }
        const d = pick(cls), lv = Math.floor(d.damage / HP) + 1, cur = HP - d.damage % HP, id = ((lv - 1) % STAGES.length) + 1;
        const badges = BADGES.slice(0, Math.min(BADGES.length, lv - 1));
        el.innerHTML = `<div class="cr-card">
            <div class="cr-top"><canvas class="cr-boss" aria-hidden="true"></canvas><div class="cr-info"><small>Đột Kích Cả Lớp · Lớp ${esc(cls)}</small><b>${STAGES[id - 1].boss} <em>Cấp ${lv} · Màn ${id}</em></b>
            <div class="cr-hp" role="progressbar" aria-label="Máu Boss của lớp" aria-valuemin="0" aria-valuemax="${HP}" aria-valuenow="${cur}"><i style="width:${(cur / HP * 100).toFixed(1)}%"></i><span>${cur} / ${HP}</span></div></div></div>
            <div class="cr-badges" aria-label="Huy hiệu lớp">${badges.length ? badges.map(([i, n]) => `<span class="cr-badge" title="${n}">${i}<small>${n}</small></span>`).join('') : '<span class="cr-hint">Hạ Boss cấp 1 để mở huy hiệu đầu tiên!</span>'}</div>
            <div class="cr-foot"><span class="cr-src">${esc(d.src)} · ${d.plays} lượt qua màn</span>${embedded ? '' : '<button type="button" class="btn btn-ghost cr-gold">★ Bảng Vàng</button>'}</div></div>${embedded ? boardHTML(d, cls) : ''}`;
        bossCanvas(el.querySelector('.cr-boss'), STAGES[id - 1].contentId, false);
        const gold = el.querySelector('.cr-gold');
        if (gold) gold.onclick = () => board(cls);
    };
    render();
    if (location.protocol !== 'file:' && cls && !remote[cls]) fetchRemote(cls).then(r => { if (r) { remote[cls] = r; render(); } });
};

const boardHTML = (d, cls) => {
    const col = (title, sub, icon, rows) => `<section class="bv-col"><h3><span aria-hidden="true">${icon}</span>${title}</h3><p>${sub}</p><ol>${rows.length ? rows.map(([c, v], i) => `<li><b class="bv-rank r${i + 1}">${i + 1}</b><span><b>${esc(c)}</b><small>${esc(v)}</small></span></li>`).join('') : '<li class="bv-none">Chưa có bạn nào, em hãy là người đầu tiên!</li>'}</ol></section>`;
    return `<h3 class="raid-board-title">Bảng Vàng · Lớp ${esc(cls)}</h3><div class="bv">${col('Nhà Khám Phá Kiên Trì', 'Sai rồi sửa, vẫn vượt màn đến cùng', '🧭', d.boards.persist)}
        ${col('Chuỗi Chính Xác Cao', 'Trả lời đúng nhiều câu hậu kiểm', '🎯', d.boards.acc)}${col('Hiệp Sĩ Siêng Năng', 'Luyện tập nhiều lượt nhất', '🛡️', d.boards.diligent)}</div>
        <p class="bv-note">${esc(d.src)}${d.sample ? ' — chỉ để trình diễn, không phải kết quả thật.' : '.'} Bảng Vàng chỉ vinh danh sự cố gắng, không xếp hạng thấp.</p>`;
};

const board = cls => window.AppUI.modal('Bảng Vàng', boardHTML(pick(cls), cls), { wide: true });
const open = cls => {
    const modal = window.AppUI.modal('Đột Kích Lớp', '<div class="raid-modal"></div>', { wide: true });
    mount(modal.body.firstElementChild, cls, true);
};
window.ClassRaid = { mount, open, board, shieldBreak, clear, local, HP };
})();
