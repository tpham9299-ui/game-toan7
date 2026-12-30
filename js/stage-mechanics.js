/* =====================================================================
   stage-mechanics.js — cơ chế tương tác trên bàn đấu
   Mechanics.register(tên, { problem(round) → HTML bia đá, mount(host, round, api) })
   api do app.js cấp:
     api.wrong(code, mirrorHTML)  HS thử mà chưa khớp (code: 1 trong 6 mã hoặc null)
     api.mistake(code, html)      ghi nhận thao tác sai nhưng giữ phản hồi nhẹ, không trừ sao
     api.info(mirrorHTML)         phản hồi không tính là sai
     api.solved(mirrorHTML)       hoàn thành tình huống
     api.step()                   đúng MỘT BƯỚC nhưng chưa xong lượt: cắt chiêu cuối Boss đang tụ lực
   Phiên 1 có hai cơ chế nền: 'tray' (bàn ghép thẻ) và 'gem' (vòng ngọc).
   Phiên 2–4 chỉ cần register thêm cơ chế mới rồi đổi trường type của round.
   ===================================================================== */
(function () {
'use strict';
const M = MathEngine;
const handOrder = round => {
    const ids = round.hand.map((_, i) => i);
    return round.seeded ? ids : M.shuffle(ids);
};
const reg = {};
const num = (v) => String(Math.round(v * 1000) / 1000).replace('-', M.MINUS).replace('.', ',');
const ico = (n) => '<svg class="ico" aria-hidden="true"><use href="#i-' + n + '"/></svg>';

/* ---------- thẻ bài ---------- */
const plain = (t) => M.monoStr(t.c, t.d);
const cardHTML = (t, attrs, cls) =>
    `<button type="button" class="card d${Math.min(t.d, 4)} ${cls || ''}" ${attrs || ''} aria-label="Thẻ ${M.esc(plain(t))}"><span class="face"><span>${M.termHTML(t.c, t.d)}</span></span><span class="deg">${t.d === 0 ? 'hằng số' : 'bậc ' + t.d}</span></button>`;

// nghiêng 3D + ánh kim theo con trỏ (chuột); màn cảm ứng và fx-low bỏ qua
document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || FX.isLow()) return;
    const c = e.target.closest && e.target.closest('.card');
    if (!c || c.classList.contains('drag')) return;
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--ry', ((x - .5) * 26).toFixed(1) + 'deg'); c.style.setProperty('--rx', ((.5 - y) * 22).toFixed(1) + 'deg');
    c.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); c.style.setProperty('--my', (y * 100).toFixed(0) + '%');
});
document.addEventListener('pointerout', (e) => {
    const c = e.target.closest && e.target.closest('.card');
    if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); }
});

// kéo–thả bằng Pointer Events (chuột, cảm ứng, bút); chạm nhanh = bấm (nên bàn phím cũng dùng được)
const dragify = (el, onDrop, sel) => {
    sel = sel || '.tray';      // vùng nhận thẻ: mặc định bàn ghép; Ải 1 dùng '.slot', Ải 2 dùng '.mc'
    let st = null;
    const end = (e, drop) => {
        if (!st) return;
        const s = st; st = null;
        el.classList.remove('drag'); el.style.cssText = s.css;
        document.querySelectorAll(sel + '.over').forEach(t => t.classList.remove('over'));
        if (s.moved) {
            el.dataset.justDragged = '1'; setTimeout(() => delete el.dataset.justDragged, 60);   // chặn click sinh ra sau khi thả
            if (drop) { const u = document.elementFromPoint(e.clientX, e.clientY); onDrop(u && u.closest(sel)); }
        }
    };
    el.addEventListener('pointerdown', (e) => {
        if (e.button || st) return;
        const r = el.getBoundingClientRect();
        st = { x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height, moved: false, css: el.style.cssText };
        try { el.setPointerCapture(e.pointerId); } catch (x) { /* trình duyệt cũ */ }
    });
    el.addEventListener('pointermove', (e) => {
        if (!st) return;
        if (!st.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 8) return;
        if (!st.moved) {
            st.moved = true; el.classList.remove('deal'); el.classList.add('drag'); SFX.play('draw');
            el.style.pointerEvents = 'none';      // thẻ nằm ngay dưới con trỏ: phải "xuyên qua" được để elementFromPoint thấy ô thả
            // Khay đáy có translate/zoom nên position:fixed KHÔNG tính theo màn hình: đo gốc và tỉ lệ thật của khối chứa
            el.style.left = el.style.top = '0px'; const a = el.getBoundingClientRect();
            el.style.left = '100px'; st.k = (el.getBoundingClientRect().left - a.left) / 100 || 1;
            el.style.width = (st.w / st.k) + 'px'; el.style.left = '0px';
            const z = el.getBoundingClientRect(); st.x0 = z.left + z.width / 2; st.y0 = z.top + z.height / 2;
        }
        el.style.left = (e.clientX - st.ox + st.w / 2 - st.x0) / st.k + 'px';
        el.style.top = (e.clientY - st.oy + st.h / 2 - st.y0) / st.k + 'px';
        const u = document.elementFromPoint(e.clientX, e.clientY), tr = u && u.closest(sel);
        document.querySelectorAll(sel).forEach(t => t.classList.toggle('over', t === tr));
    });
    el.addEventListener('pointerup', (e) => end(e, true));
    el.addEventListener('pointercancel', (e) => end(e, false));
};

// Nhắc "khay đang trống": phải tự biến mất ngay khi khay đổi, nếu không HS thấy thẻ đã nằm trong khay mà dòng nhắc vẫn còn
const emptyNote = (api, text) => api.info(`<span data-empty-note>${text}</span>`);
const clearEmptyNote = (api) => { if (document.querySelector('[data-empty-note]')) api.info(''); };

/* ---------- CƠ CHẾ NỀN 1: BÀN GHÉP THẺ ---------- */
reg.tray = {
    problem: (r) => M.problemHTML(r.pb),
    mount(host, round, api) {
        const order = handOrder(round);
        let placed = [], busy = false;
        host.innerHTML = `<div class="work"><div class="tray" data-empty="Kéo (hoặc chạm) thẻ vào vòng triệu hồi"></div><div class="hand"></div>
            <div class="acts"><button type="button" class="btn btn-gold" data-a="cast">${ico('spark')} Thi triển</button><button type="button" class="btn btn-ghost" data-a="clear">${ico('undo')} Thu bài</button></div></div>`;
        const tray = host.querySelector('.tray'), hand = host.querySelector('.hand');
        const terms = () => placed.map(i => round.hand[i]);
        const put = (i) => { if (!busy && !placed.includes(i)) { placed.push(i); SFX.play('card'); draw(); } };
        const take = (i) => { if (!busy) { placed = placed.filter(k => k !== i); SFX.play('draw'); draw(); } };
        const click = (el, fn) => el.addEventListener('click', () => { if (!el.dataset.justDragged) fn(); });
        order.forEach((i, k) => {
            hand.insertAdjacentHTML('beforeend', cardHTML(round.hand[i], `data-i="${i}" style="--i:${k}"`, 'deal'));
            const el = hand.lastElementChild;
            dragify(el, (t) => { if (t) put(i); });
            click(el, () => put(i));
        });
        const draw = () => {
            if (placed.length) clearEmptyNote(api);
            hand.querySelectorAll('.card').forEach(c => { const u = placed.includes(+c.dataset.i); c.classList.toggle('used', u); c.tabIndex = u ? -1 : 0; });
            tray.innerHTML = placed.map((i, k) => (k ? '<span class="plus">+</span>' : '') + cardHTML(round.hand[i], `data-i="${i}"`)).join('');
            tray.querySelectorAll('.card').forEach(c => { const i = +c.dataset.i; dragify(c, (t) => { if (!t) take(i); }); click(c, () => take(i)); });
        };
        host.querySelector('[data-a=clear]').onclick = () => { if (!busy) { placed = []; draw(); } };
        host.querySelector('[data-a=cast]').onclick = () => {
            if (busy) return;
            if (!placed.length) { emptyNote(api, 'Vòng triệu hồi đang trống.'); return; }
            const ts = terms(), stu = M.polyFromTerms(ts), code = M.classifyError(round.pb, stu, ts);
            const w = M.findWitness(round.pb, stu);
            if (w) {
                tray.classList.remove('bad'); void tray.offsetWidth; tray.classList.add('bad');
                api.wrong(code, `Gương thử số, <span class="m">x = ${num(w.x)}</span>: <br>bia đá <span class="m">= ${num(w.left)}</span> <span class="neq">≠</span> thẻ của em <span class="m">= ${num(w.right)}</span>`);
                return;
            }
            if (code) {     // giá trị khớp nhưng còn thẻ đồng dạng để rời
                api.wrong(code, '<span class="eq">Giá trị đã khớp</span> với mọi x, nhưng vòng triệu hồi còn dùng nhiều thẻ hơn mức cần. Có thể thay bằng ít thẻ hơn không?');
                return;
            }
            busy = true; hand.style.pointerEvents = 'none';
            api.solved(`<span class="eq">Khớp!</span> <span class="m">${M.problemHTML(round.pb)} = ${M.polyHTML(stu)}</span>`);
        };
    }
};

/* ---------- CƠ CHẾ NỀN 2: VÒNG NGỌC (nạp x sao cho P(x) = 0) ---------- */
reg.gem = {
    problem: (r) => '<i class="vx">P</i>(<i class="vx">x</i>) = ' + M.polyHTML(r.poly),
    mount(host, round, api) {
        const n = round.gems.length, found = new Set();
        host.innerHTML = `<div class="work" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><div class="wheel"><div class="wheel-core"><span>P(<i class="vx">x</i>) = ?</span></div>${round.gems.map((g, k) => {
            const a = k / n * 2 * Math.PI - Math.PI / 2;
            return `<button type="button" class="gem" data-g="${g}" style="--dx:${Math.cos(a).toFixed(3)};--dy:${Math.sin(a).toFixed(3)}" aria-label="Viên ngọc x = ${g}">${num(g)}</button>`;
        }).join('')}</div><div class="glog" aria-live="polite"></div></div>`;
        const core = host.querySelector('.wheel-core'), log = host.querySelector('.glog');
        host.querySelectorAll('.gem').forEach(b => b.onclick = () => {
            const x = +b.dataset.g, v = M.polyEval(round.poly, x), ok = v === 0;
            b.disabled = true; b.classList.add(ok ? 'yes' : 'no');
            core.innerHTML = `<span>P(${num(x)})<br>= ${num(v)}</span>`;
            log.insertAdjacentHTML('beforeend', `<span class="${ok ? 'yes' : ''}">P(${num(x)}) = ${num(v)}</span>`);
            if (!ok) { api.wrong(M.classifyRootError(round.poly, x), `Nạp ngọc <span class="m">x = ${num(x)}</span>: <span class="m">P(${num(x)}) = ${num(v)}</span> <span class="neq">≠ 0</span>. Kết giới vẫn sáng.`); return; }
            found.add(x);
            if (found.size < round.need) { SFX.play('correct'); api.step?.(); api.info(`<span class="m">P(${num(x)}) = 0</span> <span class="eq">Một ổ khoá đã mở.</span> Kết giới còn ${round.need - found.size} ổ khoá.`); return; }
            host.querySelectorAll('.gem').forEach(g => { g.disabled = true; });
            api.solved(`<span class="eq">Kết giới tắt!</span> <span class="m">${[...found].map(r => 'P(' + num(r) + ') = 0').join('; ')}</span>`);
        });
    }
};

/* ---------- CƠ CHẾ MÀN 3: VÒNG XOAY MA PHÁP TRẤN YỂM ('seal') ----------
   round: { type:'seal', poly, gems:[x…], need, hint }  need = số ổ khoá (nghiệm) phải mở; need = 0: đa thức vô nghiệm, HS tự bấm "Kết luận".
   Chạm viên ngọc → vòng xoay thế số bằng polyEval, hiện P(x) = …; ≠ 0 → ấn bật ngược (ERR_WRONG_ROOT, trừ lượt vô nghiệm: thử là việc bình thường);
   = 0 → ngọc khoá sáng vàng. need = 2: ổ khoá thứ hai chỉ hiện ra sau khi mở ổ thứ nhất. need = 0: thử ≥ 2 viên mới sáng nút Kết luận. */
const sealEq = (poly, x, L) => { const v = M.polyEval(poly, x); return `<span class="m">${L || 'P'}(${num(x)}) = ${substHTML(poly, x)} = ${num(v)}</span>`; };
reg.seal = {
    problem: (r) => '<i class="vx">' + (r.need === 0 ? 'R' : 'P') + '</i>(<i class="vx">x</i>) = ' + M.polyHTML(r.poly),
    mount(host, round, api) {
        const found = [], tried = new Set(), none = round.need === 0, need = none ? 0 : round.need, L = none ? 'R' : 'P';
        let locks = 1, ended = false;
        const lockHTML = () => Array.from({ length: locks }, (_, i) => `<span class="lock ${i < found.length ? 'open' : ''} ${i === locks - 1 && i > 0 && !found[i] ? 'new' : ''}" title="${i < found.length ? 'Ổ khoá đã mở' : 'Ổ khoá đang khép'}">${ico('lock')}</span>`).join('');
        host.innerHTML = `<div class="seal"><div class="seal-ring"><i class="seal-r1"></i><i class="seal-r2"></i><div class="seal-read"><small>${round.need === 0 ? 'R' : 'P'}(<i class="vx">x</i>)</small><b class="m">?</b></div></div>
            <div class="seal-side"><div class="seal-line" aria-live="polite"><span class="m">${round.need === 0 ? 'R' : 'P'}(<i class="vx">x</i>) = ${M.polyHTML(round.poly)}</span> · chạm một viên ngọc để thế <i class="vx">x</i> vào</div><div class="seal-locks" aria-label="Ổ khoá của ấn chú"></div><div class="seal-gems" role="group" aria-label="Các viên ngọc giá trị x">${round.gems.map(g => `<button type="button" class="sgem" data-g="${g}" aria-label="Viên ngọc x = ${num(g)}"><span>${num(g)}</span></button>`).join('')}</div>
            ${none ? `<button type="button" class="btn seal-none" data-a="none" disabled>${ico('check')} Kết luận: Ấn chú Vô Nghiệm (không có <i class="vx">x</i> nào làm <i class="vx">R</i>(<i class="vx">x</i>) = 0)</button>` : ''}</div></div>`;
        const read = host.querySelector('.seal-read b'), line = host.querySelector('.seal-line'), lk = host.querySelector('.seal-locks'), ring = host.querySelector('.seal-ring');
        const drawLocks = () => { lk.innerHTML = lockHTML(); };
        const setRead = (html, cls, val) => { line.innerHTML = html; read.textContent = val; ring.classList.remove('ok', 'bad'); if (cls) { void ring.offsetWidth; ring.classList.add(cls); } };
        const end = () => { ended = true; host.querySelectorAll('button').forEach(b => { b.disabled = true; }); };
        drawLocks();
        host.querySelectorAll('.sgem').forEach(b => b.onclick = () => {
            if (ended) return;
            const x = +b.dataset.g, v = M.polyEval(round.poly, x);
            if (found.includes(x)) return;
            tried.add(x); b.disabled = true;
            if (none) {
                b.classList.add('no'); SFX.play('select');
                setRead(`${sealEq(round.poly, x, L)}<em class="pos">${v > 0 ? '> 0' : '< 0'}</em>`, 'bad', num(v));
                api.info(`${sealEq(round.poly, x, L)} <span class="neq">≠ 0</span>. Giá trị này luôn ${v > 0 ? 'dương' : 'âm'}. ${tried.size >= 2 ? 'Em đã thử nhiều viên rồi, có kết luận được chưa?' : 'Thử thêm viên khác.'}`);
                if (tried.size >= 2) host.querySelector('.seal-none').disabled = false;
                return;
            }
            if (v !== 0) {
                b.classList.add('no');
                setRead(`${sealEq(round.poly, x)}<em>≠ 0</em>`, 'bad', num(v));
                api.wrong(M.classifyRootError(round.poly, x), `Tại <span class="m">x = ${num(x)}</span>, <span class="m">P(${num(x)}) = ${num(v)}</span> <span class="neq">≠ 0</span> → Ấn chú chưa về 0! <br>${sealEq(round.poly, x)}`);
                return;
            }
            b.classList.add('yes'); found.push(x);
            setRead(`${sealEq(round.poly, x)}<em class="zero">= 0</em>`, 'ok', '0');
            drawLocks();
            if (found.length >= need) { end(); drawLocks(); api.solved(`<span class="eq">Ấn chú vỡ!</span> <span class="m">${found.map(r => 'P(' + num(r) + ') = 0').join('; ')}</span>`); return; }
            SFX.play('correct');
            locks = 2; drawLocks();
            api.step?.();
            api.info(`<span class="m">P(${num(x)}) = 0</span> <span class="eq">Một ổ khoá đã mở.</span> Vòng Xoay hiện thêm <b>ổ khoá thứ 2</b>: tìm một giá trị <b>khác</b> cũng làm <span class="m">P(x) = 0</span>.`);
        });
        if (none) host.querySelector('.seal-none').onclick = () => {
            if (ended) return;
            end();
            setRead('<span class="m">R(<i class="vx">x</i>) ≠ 0</span><em class="zero">Vô nghiệm</em>', 'ok', '∅');
            api.solved(`<span class="eq">Ấn chú Vô Nghiệm vỡ!</span> Với mọi giá trị đã thử, <span class="m">R(x) > 0</span>. Vì <span class="m"><i class="vx">x</i><sup>2</sup> ≥ 0</span> nên <span class="m">${M.polyHTML(round.poly)} ≥ ${num(M.polyEval(round.poly, 0))} > 0</span> với mọi <span class="m">x</span>.`);
        };
    }
};

/* ---------- CƠ CHẾ MÀN 3 PHA 3: CHỌN NGHIỆM / CHỌN ĐA THỨC VÔ NGHIỆM ('rootpick') ----------
   round: { type:'rootpick', poly, opts:[x…], need }  chạm giá trị: thế vào P(x); đủ `need` nghiệm thì thắng.
          { type:'rootpick', mode:'none', polys:[…] }   chọn đa thức không có nghiệm; chọn nhầm đa thức có nghiệm → hiện nghiệm của nó. */
const findRoots = (p) => { const out = []; for (let x = -20; x <= 20; x += .5) if (M.polyEval(p, x) === 0) out.push(x); return out; };
reg.rootpick = {
    problem: (r) => r.mode === 'none' ? 'Trong bốn đa thức, đa thức nào <b>vô nghiệm</b>?' : (r.need > 1 ? 'Tìm <b>tất cả nghiệm</b> của ' : 'Tìm nghiệm của ') + '<i class="vx">P</i>(<i class="vx">x</i>) = ' + M.polyHTML(r.poly),
    mount(host, round, api) {
        if (round.mode === 'none') {
            host.innerHTML = `<p class="center muted" style="margin-bottom:.5rem">Chọn đa thức không có nghiệm nào.</p><div class="xs">${round.polys.map((p, i) => `<button type="button" data-i="${i}" aria-label="Đa thức ${M.esc(M.polyHTML(p).replace(/<[^>]+>/g, ''))}">${M.polyHTML(p)}</button>`).join('')}</div>`;
            host.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
                const p = round.polys[+b.dataset.i], rs = findRoots(p);
                if (rs.length) {
                    b.disabled = true;
                    api.wrong(M.ERR.WRONG_ROOT, `<span class="m">${M.polyHTML(p)}</span> có nghiệm: <span class="m">${rs.map(r => 'P(' + num(r) + ') = ' + substHTML(p, r) + ' = 0').join('; ')}</span>. Vậy đa thức này <b>có</b> nghiệm, chưa phải vô nghiệm.`);
                    return;
                }
                host.querySelectorAll('button').forEach(x => { x.disabled = true; });
                api.solved(`<span class="eq">Đúng!</span> <span class="m"><i class="vx">x</i><sup>2</sup> ≥ 0</span> nên <span class="m">${M.polyHTML(p)} ≥ ${num(M.polyEval(p, 0))} > 0</span>: không có <span class="m">x</span> nào làm giá trị bằng 0.`);
            });
            return;
        }
        const found = [], need = round.need;
        host.innerHTML = `<p class="center muted" style="margin-bottom:.5rem">${need > 1 ? 'Chọn đủ các giá trị là nghiệm.' : 'Chọn giá trị là nghiệm.'} Chạm một giá trị để thế vào <span class="m">P(x)</span>.</p><div class="xs">${round.opts.map(o => `<button type="button" data-v="${o}">${num(o)}</button>`).join('')}</div>
            ${need > 1 ? `<div class="center" style="margin-top:.6rem"><button type="button" class="btn btn-gold" data-a="done">${ico('check')} Em đã tìm đủ nghiệm</button></div>` : ''}`;
        host.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
            const x = +b.dataset.v, v = M.polyEval(round.poly, x);
            if (v !== 0) {
                b.disabled = true;
                api.wrong(M.classifyRootError(round.poly, x), `Thay <span class="m">x = ${num(x)}</span>: <span class="m">${substHTML(round.poly, x)} = ${num(v)}</span> <span class="neq">≠ 0</span>. Giá trị này chưa phải nghiệm.`);
                return;
            }
            b.disabled = true; b.classList.add('yes'); found.push(x);
            if (found.length >= need) { host.querySelectorAll('button').forEach(y => { y.disabled = true; }); api.solved(`<span class="eq">Đúng!</span> <span class="m">${found.map(r => 'P(' + num(r) + ') = 0').join('; ')}</span>`); return; }
            SFX.play('correct');
            api.step?.();
            api.info(`<span class="m">P(${num(x)}) = 0</span> <span class="eq">Đây là một nghiệm.</span> Còn nghiệm nào khác không?`);
        });
        const d = host.querySelector('[data-a=done]');
        if (d) d.onclick = () => api.wrong(M.ERR.WRONG_ROOT, 'Đa thức này còn thiếu nghiệm! Đa thức bậc hai có thể có tới hai nghiệm: hãy thử thêm các giá trị còn lại, nhất là số đối của nghiệm đã tìm.');
    }
};

/* ---------- CƠ CHẾ NỀN 3: THẺ SỐ (tính giá trị biểu thức tại x = a) ---------- */
// Cùng tiêu chí với các thẻ nhiễu của đề sinh, áp dụng cả khi tự gõ số.
const evaluationError = (poly, x, v) => {
    if (poly.length === 2 && (poly[0] + poly[1]) * x === v) return M.ERR.COMBINE_UNLIKE;
    const correct = M.polyEval(poly, x);
    return M.polyTerms(poly).some(t => correct - 2 * t.c * x ** t.d === v) || -correct === v
        ? M.ERR.SIGN_FLIP : null;
};
// Biểu thức sau khi thay x = a, chỉ hiện sau khi HS chọn.
const substHTML = (poly, a) => {
    const av = a < 0 ? '(' + num(a) + ')' : num(a);
    const out = [];
    for (let d = poly.length - 1; d >= 0; d--) {
        const c = poly[d]; if (!c) continue;
        const k = Math.abs(c), pow = d === 0 ? '' : d === 1 ? av : av + '<sup>' + d + '</sup>';
        const body = d === 0 ? num(k) : (k === 1 ? '' : num(k) + ' · ') + pow;
        out.push((out.length ? (c < 0 ? ' ' + M.MINUS + ' ' : ' + ') : (c < 0 ? M.MINUS : '')) + body);
    }
    return out.join('') || '0';
};
reg.eval = {
    problem: (r) => M.polyHTML(r.poly) + '<br><span class="m">tại <i class="vx">x</i> = ' + num(r.x) + '</span>',
    mount(host, round, api) {
        const v = M.polyEval(round.poly, round.x);
        if (api.core) api.core(round.x);
        host.innerHTML = `<p class="center muted" style="margin-bottom:.5rem">Chọn thẻ số là giá trị của biểu thức.</p><div class="xs">${round.opts.map(o => `<button type="button" data-v="${o}">${num(o)}</button>`).join('')}</div>`;
        host.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
            const o = +b.dataset.v;
            if (o !== v) {
                b.disabled = true;
                api.wrong(round.options?.find(item => item.v === o)?.code ?? evaluationError(round.poly, round.x, o), `Thay <span class="m">x = ${num(round.x)}</span>: <span class="m">${substHTML(round.poly, round.x)}</span>. Kết quả đó có phải <span class="m">${num(o)}</span> không? Hãy tính lại từng bước.`);
                return;
            }
            host.querySelectorAll('button').forEach(x => { x.disabled = true; });
            api.solved(`<span class="eq">Đúng!</span> <span class="m">${substHTML(round.poly, round.x)} = ${num(v)}</span>`);
        });
    }
};

/* ---------- CƠ CHẾ ẢI 1: BÀN ĐÚC THẦN CHÚ ('forge') ----------
   round: { type:'forge', say, poly:[b,a] (khiên = a·x + b), turns:[x…], fixed:bool, fixedOpts:[…], hand:[{v}|{x:1}], hint }
   Luồng: [fixed] thẻ số cố định ở x đầu → x đổi, thẻ lệch khiên → Bàn Đúc (kéo–thả hệ số, ẩn số x, hằng số)
          → mỗi lượt Golem đổi x: nhập giá trị của bùa chú rồi bắn tia. */
const numCard = (v, label, cls) => `<button type="button" class="card ${cls || 'd0'}" data-v="${v}" aria-label="Thẻ ${label}"><span class="face"><span>${v < 0 ? M.MINUS + Math.abs(v) : v}</span></span><span class="deg">${label}</span></button>`;
const xCard = () => `<button type="button" class="card d1" data-x="1" aria-label="Thẻ ẩn số x"><span class="face"><span><i class="vx">x</i></span></span><span class="deg">ẩn số</span></button>`;
reg.forge = {
    problem: (r) => '<span class="rule-say">' + M.mathText(r.say) + '</span>',
    mount(host, round, api) {
        const spell = round.poly, turns = round.turns, last = turns.length - 1;
        const val = (x) => M.polyEval(spell, x), spellHTML = M.polyHTML(spell);
        const core = (x) => { if (api.core) api.core(x); };
        const alive = () => host.isConnected;
        const later = (ms, fn) => setTimeout(() => { if (alive()) fn(); }, ms);
        let ti = 0, phase = round.fixed ? 'fixed' : 'forge', typed = '';
        const testXs = round.fixed ? turns.slice(1) : turns;

        const fixedStep = () => {
            core(turns[0]);
            host.innerHTML = `<p class="center muted" style="margin-bottom:.5rem">Golem đang có <b class="m">x = ${num(turns[0])}</b>. Chọn <b>thẻ số</b> bằng sức mạnh của khiên.</p><div class="hand">${round.fixedOpts.map((v, k) => numCard(v, 'thẻ số').replace('<button', `<button style="--i:${k}"`).replace('class="card d0"', 'class="card d0 deal"')).join('')}</div>`;
            host.querySelectorAll('.card').forEach(c => c.onclick = () => {
                const v = +c.dataset.v;
                if (v !== val(turns[0])) { c.disabled = true; c.classList.add('used'); api.wrong(round.fixedChoices?.find(item => item.v === v)?.code ?? evaluationError(spell, turns[0], v), `Thay <span class="m">x = ${num(turns[0])}</span> vào khiên: <span class="m">${substHTML(spell, turns[0])}</span>. Kết quả đó có phải <span class="m">${num(v)}</span> không? Tính lại từng bước nhé.`); return; }
                host.querySelectorAll('.card').forEach(x => { x.disabled = true; });
                c.classList.add('hit'); api.step?.(); if (api.beam) api.beam();
                api.info(`<span class="eq">Trúng!</span> <span class="m">${substHTML(spell, turns[0])} = ${num(v)}</span>`);
                later(1100, () => offer(v));
            });
        };
        const offer = (v) => {
            ti = 1; core(turns[1]);
            host.innerHTML = `<div class="lech-box"><div class="lech">${numCard(v, 'thẻ số cũ', 'd0')}<span class="lech-x" aria-hidden="true">≠ ${num(val(turns[1]))}</span></div>
                <div><p><b>Golem đổi x thành ${num(turns[1])}!</b> Khiên bây giờ mạnh <b class="m">${num(val(turns[1]))}</b>, thẻ <b class="m">${num(v)}</b> đã <b>lệch khiên</b>.</p><p class="muted">Một thẻ số cố định chỉ đúng với một giá trị của x. Em cần một lá bùa biết thay đổi theo x.</p>
                <button type="button" class="btn btn-gold" data-a="open" style="margin-top:.6rem">${ico('spark')} Mở Bàn Đúc Thần Chú</button></div></div>`;
            api.info('Thẻ số cố định không theo kịp x. Hãy mở Bàn Đúc Thần Chú.');
            host.querySelector('[data-a=open]').onclick = () => { phase = 'forge'; forgeStep(); };
        };

        /* ---- Bàn Đúc: ô hệ số · ô ẩn số x · ô hằng số ---- */
        const forgeStep = () => {
            core(turns[ti]);
            const order = handOrder(round);
            const S = { coef: null, x: null, cons: null };
            const NAMES = { coef: 'hệ số', x: 'ẩn số x', cons: 'hằng số' };
            host.innerHTML = `<div class="forge"><div class="forge-top"><span class="slots">${['coef', 'x', 'cons'].map(k => `<span class="slot-w"><span class="slot" data-s="${k}" data-empty="${NAMES[k]}" aria-label="Ô ${NAMES[k]}"></span></span>`).join('')}</span><span class="spell-pv m" aria-live="polite"></span><div class="acts-row"><button type="button" class="btn btn-gold" data-a="cast">${ico('spark')} Đúc bùa</button><button type="button" class="btn btn-ghost" data-a="clear" aria-label="Thu bài" title="Thu bài">${ico('undo')}</button></div></div><div class="hand"></div></div>`;
            const hand = host.querySelector('.hand'), slots = host.querySelector('.slots'), pv = host.querySelector('.spell-pv');
            const isX = (i) => !!round.hand[i].x;
            const where = (i) => ['coef', 'x', 'cons'].find(k => S[k] === i);
            const put = (i, slot) => {
                if (isX(i) !== (slot === 'x')) { api.mistake(null, isX(i) ? 'Thẻ <b>x</b> chỉ đặt vào ô <b>ẩn số x</b>.' : 'Ô <b>ẩn số x</b> chỉ nhận thẻ <b>x</b>. Thẻ số đặt vào ô hệ số hoặc hằng số.'); SFX.play('miss'); return; }
                const w = where(i); if (w) S[w] = null;
                S[slot] = i; SFX.play('card'); draw();
            };
            const auto = (i) => put(i, isX(i) ? 'x' : S.coef === null ? 'coef' : S.cons === null ? 'cons' : 'cons');
            const draw = () => {
                const used = new Set([S.coef, S.x, S.cons]);
                hand.querySelectorAll('.card').forEach(c => { const u = used.has(+c.dataset.i); c.classList.toggle('used', u); c.tabIndex = u ? -1 : 0; });
                ['coef', 'x', 'cons'].forEach(k => {
                    const el = slots.querySelector(`[data-s=${k}]`), i = S[k];
                    el.innerHTML = i === null ? '' : (isX(i) ? xCard() : numCard(round.hand[i].v, k === 'coef' ? 'hệ số' : 'hằng số')).replace('<button', `<button data-i="${i}"`);
                    const c = el.querySelector('.card');
                    if (c) { dragify(c, (t) => { if (!t) { S[k] = null; SFX.play('draw'); draw(); } else { const s2 = t.dataset.s; if (s2 !== k) put(i, s2); } }, '.slot'); c.addEventListener('click', () => { if (!c.dataset.justDragged) { S[k] = null; SFX.play('draw'); draw(); } }); }
                });
                const a = S.coef === null ? null : round.hand[S.coef].v, b = S.cons === null ? null : round.hand[S.cons].v;
                pv.innerHTML = S.coef !== null && S.x !== null && S.cons !== null ? `Bùa chú: <b>${M.polyHTML([b, a])}</b>` : `Bùa chú: <span class="muted">${a === null ? '…' : num(a)}<i class="vx">x</i> ${b === null ? '+ …' : b < 0 ? M.MINUS + ' ' + num(-b) : '+ ' + num(b)}</span>`;
            };
            order.forEach((i, k) => {
                hand.insertAdjacentHTML('beforeend', (isX(i) ? xCard() : numCard(round.hand[i].v, 'số')).replace('<button', `<button data-i="${i}" style="--i:${k}"`).replace('class="card ', 'class="card deal '));
                const c = hand.lastElementChild;
                dragify(c, (t) => { if (t) put(i, t.dataset.s); }, '.slot');
                c.addEventListener('click', () => { if (!c.dataset.justDragged) auto(i); });
            });
            host.querySelector('[data-a=clear]').onclick = () => { S.coef = S.x = S.cons = null; draw(); };
            host.querySelector('[data-a=cast]').onclick = () => {
                if (S.coef === null || S.x === null || S.cons === null) { api.info('Bùa chú cần đủ ba thẻ: hệ số, ẩn số x và hằng số.'); return; }
                const a = round.hand[S.coef].v, b = round.hand[S.cons].v;
                if (a === spell[1] && b === spell[0]) {
                    SFX.play('correct'); phase = 'turn'; api.step?.();
                    api.info(`<span class="eq">Bùa chú đúc xong:</span> <span class="m">${spellHTML}</span>. Bùa này dùng được với mọi giá trị của <i class="vx">x</i>.`);
                    turnStep(); return;
                }
                const wx = testXs.find(x => M.polyEval([b, a], x) !== val(x)) || testXs[0];
                slots.classList.remove('bad'); void slots.offsetWidth; slots.classList.add('bad');
                api.wrong(M.classifyError({ op: '+', A: [0, spell[1]], B: [spell[0]] }, [b, a]), `Gương thử số, <span class="m">x = ${num(wx)}</span>: <br>khiên <span class="m">= ${num(val(wx))}</span> <span class="neq">≠</span> bùa của em <span class="m">= ${num(M.polyEval([b, a], wx))}</span>`);
            };
            draw();
        };

        /* ---- mỗi lượt: Golem đổi x, HS nhập giá trị bùa chú ---- */
        const turnStep = () => {
            const x = turns[ti]; typed = ''; core(x);
            host.innerHTML = `<div class="turn"><div class="spellcard"><small>Bùa chú</small><b class="m">${spellHTML}</b><span class="muted">lượt ${ti + 1}/${turns.length}</span></div>
                <div class="turn-in"><p>Golem đang có <b class="m">x = ${num(x)}</b>. Giá trị của bùa chú là bao nhiêu?</p><div class="val m" aria-live="polite" data-val></div>
                <div class="kp">${['7', '8', '9', '4', '5', '6', '1', '2', '3', M.MINUS, '0', '⌫'].map(k => `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Xoá một số' : k === M.MINUS ? 'Dấu trừ' : k}">${k}</button>`).join('')}</div>
                <button type="button" class="btn btn-gold" data-a="fire">${ico('spark')} Bắn tia năng lượng</button></div></div>`;
            const out = host.querySelector('[data-val]');
            const paint = () => { out.textContent = typed || '…'; out.classList.toggle('muted', !typed); };
            const key = (k) => { if (k === '⌫') typed = typed.slice(0, -1); else if (k === M.MINUS) { if (!typed) typed = M.MINUS; } else if (typed.length < 5) typed += k; paint(); };
            host.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { SFX.play('select'); key(b.dataset.k); });
            const fire = () => {
                if (!out.isConnected || host.querySelector('[data-a=fire]').disabled) return;
                if (!typed || typed === M.MINUS) { api.info('Em hãy nhập một số rồi bắn tia.'); return; }
                const v = +typed.replace(M.MINUS, '-'), want = val(x);
                if (v !== want) { typed = ''; paint(); api.wrong(evaluationError(spell, x, v), `Thay <span class="m">x = ${num(x)}</span> vào <span class="m">${spellHTML}</span>: <span class="m">${substHTML(spell, x)}</span>. Kết quả đó có phải <span class="m">${num(v)}</span> không? Tính lại nhé.`); return; }
                host.querySelectorAll('button').forEach(b => { b.disabled = true; });
                document.removeEventListener('keydown', onKey);
                if (ti >= last) { api.solved(`<span class="eq">Khiên vỡ!</span> <span class="m">${turns.map(t => spellHTML + ' tại x = ' + num(t) + ': ' + num(val(t))).join('; ')}</span>`); return; }
                api.info(`<span class="eq">Trúng!</span> <span class="m">${substHTML(spell, x)} = ${num(want)}</span>`);
                api.step?.();
                if (api.beam) api.beam();
                later(1200, () => { ti++; turnStep(); });
            };
            host.querySelector('[data-a=fire]').onclick = fire;
            const onKey = (e) => {
                if (!out.isConnected) { document.removeEventListener('keydown', onKey); return; }
                if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal')) return;
                if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === '-') key(M.MINUS); else if (e.key === 'Backspace') key('⌫');
                else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button'))) fire();
            };
            document.addEventListener('keydown', onKey);
            paint();
        };

        if (phase === 'fixed') fixedStep(); else forgeStep();
    }
};

/* ---------- CƠ CHẾ ẢI 2: BÀN HỢP NHẤT NGUYÊN TỐ ('merge') ----------
   round: { type:'merge', terms:[{c,d}…], pb:{op:'sum',terms}, hint }
   Kéo (hoặc chạm hai lần) một thẻ lên thẻ khác. Cùng bậc → chọn kết quả; khác bậc → thẻ bật lại, ghi ERR_COMBINE_UNLIKE.
   Xong khi không còn hai thẻ cùng bậc. */
const UNIT = (d) => d === 0 ? 'ô đơn vị' : d === 1 ? 'thanh x' : d === 2 ? 'khối vuông x²' : d === 3 ? 'khối lập phương x³' : 'khối x' + M.toSup(d);
const tl = (t) => t.c === 0 ? '0' : M.termHTML(t.c, t.d);
const cnt = (c, d) => (c < 0 ? '(' + M.MINUS + Math.abs(c) + ')' : '' + c) + ' ' + UNIT(d);
// hình trực quan: đếm khối cùng loại — số khối cộng lại, loại khối (số mũ) giữ nguyên
const blocksHTML = (a, b) => {
    const d = a.d, s = a.c + b.c, lab = d === 0 ? '1' : d === 1 ? 'x' : 'x<sup>' + d + '</sup>';
    const tiles = (c) => Math.abs(c) > 12 ? `<em>${c}</em>` : Array.from({ length: Math.abs(c) }, () => `<i class="blk d${Math.min(d, 4)}${c < 0 ? ' neg' : ''}">${c < 0 ? M.MINUS : ''}${lab}</i>`).join('') || '<em>0</em>';
    return `<div class="blocks"><span>${tiles(a.c)}</span><b>+</b><span>${tiles(b.c)}</span><b>=</b><span>${tiles(s)}</span></div>
        <p class="m blk-eq">${cnt(a.c, d)} + ${cnt(b.c, d)} = ${cnt(s, d)}</p><p class="muted">Gộp là đếm thêm khối. Loại khối vẫn là <b>${lab}</b>, nên số mũ không đổi.</p>`;
};
reg.merge = {
    problem: (r) => M.problemHTML(r.pb),
    mount(host, round, api) {
        let cards = round.terms.map((t, i) => ({ id: i, c: t.c, d: t.d })), nid = round.terms.length, selId = null, busy = false, pop = null;
        host.innerHTML = `<div class="mwork"><div class="mtable" data-empty=""></div><p class="muted center mhelp">Kéo một thẻ thả lên thẻ khác (hoặc chạm hai thẻ lần lượt) để gộp chúng.</p></div>`;
        const table = host.querySelector('.mtable');
        const closePop = () => { if (pop) { pop.remove(); pop = null; } };
        const find = (id) => cards.find(c => c.id === id);
        const done = () => new Set(cards.map(c => c.d)).size === cards.length;
        const draw = (fresh, shake) => {
            table.innerHTML = '';
            cards.forEach((t, k) => {       // giữ thứ tự gốc, không xếp theo bậc (để không lộ cặp cùng bậc)
                table.insertAdjacentHTML('beforeend', cardHTML(t, `data-id="${t.id}" style="--i:${k}"`, 'mc ' + (fresh === t.id ? 'fuse ' : '') + (shake === t.id ? 'nope ' : '') + (selId === t.id ? 'selc' : '')));
                const el = table.lastElementChild;
                dragify(el, (target) => { if (target && +target.dataset.id !== t.id) attempt(t.id, +target.dataset.id); }, '.mc');
                el.addEventListener('click', () => {
                    if (el.dataset.justDragged || busy) return;
                    if (selId === null) { selId = t.id; SFX.play('select'); draw(); } else if (selId === t.id) { selId = null; draw(); } else { const a = selId; selId = null; attempt(a, t.id); }
                });
            });
        };
        const attempt = (aid, bid) => {
            if (busy) return;
            const a = find(aid), b = find(bid); selId = null; if (!a || !b) { draw(); return; }
            if (a.d !== b.d) {
                SFX.play('miss'); draw(null, aid);
                api.wrong(M.ERR.COMBINE_UNLIKE, `Thẻ bật lại! <span class="m">${tl(a)}</span> và <span class="m">${tl(b)}</span> khác bậc (khác màu): một ${UNIT(a.d)} không thể cộng với ${UNIT(b.d)}. Chỉ gộp được các thẻ <b>cùng màu</b>.`);
                return;
            }
            ask(a, b);
        };
        const ask = (a, b) => {
            closePop(); busy = true;
            pop = document.createElement('div'); pop.className = 'mpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Chọn kết quả gộp');
            const opts = ProblemGen.mergeOptions(a, b, round.choiceSeed);
            pop.innerHTML = `<div class="mpop-in"><button type="button" class="btn btn-ghost icon-btn mpop-x" data-a="x" aria-label="Huỷ">${ico('x')}</button><p class="mpop-t">Gộp <span class="m">${tl(a)}</span> và <span class="m">${tl(b)}</span> được:</p><div class="mpop-o">${opts.map((o, i) => `<button type="button" class="opt" data-o="${i}">${o.c === 0 ? '0' : M.termHTML(o.c, o.d)}</button>`).join('')}</div><div class="mpop-v"></div></div>`;
            host.appendChild(pop);
            pop.querySelector('[data-a=x]').onclick = () => { closePop(); busy = false; draw(); };
            pop.querySelectorAll('[data-o]').forEach(bt => bt.onclick = () => {
                const o = opts[+bt.dataset.o];
                if (!o.ok) {
                    bt.disabled = true; bt.classList.add('no');
                    const exponent = o.code === M.ERR.ADD_EXPONENT;
                    if (exponent) pop.querySelector('.mpop-v').innerHTML = blocksHTML(a, b);
                    api.wrong(o.code, exponent ? `Chọn <span class="m">${tl(o)}</span> là cộng luôn cả số mũ. Nhìn hình khối trong hộp thoại: số mũ phải giữ nguyên.` : `<span class="m">${tl(a)} + ${tl(b)}</span> chưa bằng <span class="m">${tl(o)}</span>. Thử lại nhé.`);
                    return;
                }
                closePop(); SFX.play('correct');
                const p = FX.at(table, .5, .5); FX.burst(p[0], p[1], { n: 26, colors: ['#F5C451', '#fff', '#C084FC'], speed: 380 });
                cards = cards.filter(c => c.id !== a.id && c.id !== b.id);
                const nt = { id: nid++, c: o.c, d: o.d };
                if (nt.c !== 0) cards.push(nt);
                busy = false; draw(nt.c !== 0 ? nt.id : null);
                if (nt.c === 0) api.info(`<span class="eq">Hai thẻ đối nhau triệt tiêu:</span> <span class="m">${tl(a)} + ${tl(b)} = 0</span>.`);
                else api.info(`<span class="eq">Gộp được:</span> <span class="m">${tl(a)} + ${tl(b)} = ${tl(nt)}</span>`);
                if (!done()) api.step?.();
                if (done()) {
                    busy = true; table.querySelectorAll('.card').forEach(c => { c.disabled = true; });
                    host.querySelector('.mhelp').textContent = 'Không còn hai thẻ nào cùng bậc.';
                    api.solved(`<span class="eq">Đã gộp hết!</span> <span class="m">${M.problemHTML(round.pb)} = ${M.polyHTML(M.polyFromTerms(cards))}</span>`);
                }
            });
        };
        draw();
    }
};

/* ---------- CƠ CHẾ MÀN 4: LẬT DẤU QUA GƯƠNG ('flip') ----------
   round: { type:'flip', pb:{op:'-', A, B}, hint }   P(x) − Q(x)
   Bước 1: chạm từng thẻ trong ngoặc của Q để giữ nguyên / đảo dấu rồi bấm "Phá ngoặc".
           Chưa đảo hết → ERR_SIGN_FLIP + Gương Thử Số (x = 2 hoặc x gần nhất làm hai vế lệch). Không nêu quy tắc.
   Bước 2: các thẻ đã phá ngoặc được gộp bằng cơ chế 'merge' (khác bậc → ERR_COMBINE_UNLIKE). */
reg.flip = {
    problem: (r) => M.problemHTML(r.pb),
    mount(host, round, api) {
        const A = round.pb.A, B = round.pb.B, pt = M.polyTerms(A), qt = M.polyTerms(B), flipped = qt.map(() => false);
        host.innerHTML = `<div class="flipw"><div class="fl-line"><b class="fl-lb">P(<i class="vx">x</i>) =</b><span class="fl-cards" data-p></span></div>
            <div class="fl-line fl-q"><b class="fl-lb">${M.MINUS} Q(<i class="vx">x</i>) = ${M.MINUS} (</b><span class="fl-cards" data-q></span><b class="fl-lb">)</b></div>
            <div class="fl-bot"><p class="fl-pv m" aria-live="polite"></p><button type="button" class="btn btn-gold" data-a="go">${ico('spark')} Phá ngoặc</button></div>
            <p class="muted center fl-help">Chạm từng thẻ trong ngoặc để giữ nguyên hoặc đảo dấu qua gương.</p></div>`;
        const pBox = host.querySelector('[data-p]'), qBox = host.querySelector('[data-q]'), pv = host.querySelector('.fl-pv');
        const cur = () => qt.map((t, k) => ({ c: flipped[k] ? -t.c : t.c, d: t.d }));
        const lab = (c, on) => c.replace(/<span class="deg">[^<]*<\/span>/, `<span class="deg">${on ? 'đã đảo dấu' : 'giữ dấu'}</span>`);
        pBox.innerHTML = pt.map(t => cardHTML(t, 'tabindex="-1" aria-disabled="true"', 'fl-static').replace(/<span class="deg">[^<]*<\/span>/, '<span class="deg">cố định</span>')).join('');
        const draw = (turned) => {
            qBox.innerHTML = cur().map((t, k) => lab(cardHTML(t, `data-k="${k}"`, 'fl' + (flipped[k] ? ' flipped' : '') + (turned === k ? ' turn' : '')), flipped[k])).join('');
            qBox.querySelectorAll('.card').forEach(c => c.onclick = () => { const k = +c.dataset.k; flipped[k] = !flipped[k]; SFX.play('select'); draw(k); });
            pv.innerHTML = `Sau khi bỏ ngoặc: <b>${M.termsHTML([...pt, ...cur()])}</b>`;
        };
        draw();
        host.querySelector('[data-a=go]').onclick = () => {
            if (!flipped.every(Boolean)) {
                const mine = M.polyFromTerms([...pt, ...cur()]);
                const w = M.findWitness(round.pb, mine), x = w.x;
                qBox.classList.remove('bad'); void qBox.offsetWidth; qBox.classList.add('bad');
                api.wrong(M.ERR.SIGN_FLIP, `Gương Thử Số, <span class="m">x = ${num(x)}</span>: <br><span class="m">P(${num(x)}) ${M.MINUS} Q(${num(x)}) = ${num(M.polyEval(A, x))} ${M.MINUS} ${num(M.polyEval(B, x))} = ${num(w.left)}</span> <span class="neq">≠</span> giá trị bùa của em <span class="m">= ${num(w.right)}</span>`);
                return;
            }
            SFX.play('correct'); api.step?.();
            const nt = [...pt, ...qt.map(t => ({ c: -t.c, d: t.d }))];
            api.info(`<span class="eq">Bỏ ngoặc xong:</span> <span class="m">${M.termsHTML(nt)}</span>. Bây giờ hãy gộp các thẻ cùng bậc.`);
            reg.merge.mount(host, { terms: nt, pb: round.pb, choiceSeed: round.choiceSeed }, api);
        };
    }
};

/* ---------- CƠ CHẾ MÀN 5: BÀN LUYỆN DIỆN TÍCH ('area') ----------
   round: { type:'area', pb:{op:'×', A, B}, finals:['x^2+5x+6', 'x^2+6', …], hint }
   Lưới diện tích: hàng = hạng tử của A, cột = hạng tử của B. Chọn đúng diện tích từng ô (sai: Gương Thử Số theo cạnh ô tại x = 2;
   khi nhân thì cộng số mũ là đúng), rồi chọn kết quả thu gọn (sót ô chéo → ERR_MISSING_CROSS_TERM + làm đỏ ô bị bỏ sót). */
const prodSubst = (pb, x) => `(${substHTML(pb.A, x)}) · (${substHTML(pb.B, x)})`;
reg.area = {
    problem: (r) => M.problemHTML(r.pb),
    mount(host, round, api) {
        const pb = round.pb, rows = M.polyTerms(pb.A), cols = M.polyTerms(pb.B), nc = cols.length, n = rows.length * nc;
        const cells = rows.flatMap((ra, i) => cols.map((cb, j) => {
            const cell = round.cells?.[i * nc + j] || ProblemGen.areaCell(ra, cb);
            return { ...cell, ra, cb, t: M.polyTerms(cell.answer)[0] };
        }));
        const got = Array(n).fill(false);
        let sel = 0, stage = 'cells';
        host.innerHTML = `<div class="awork"><div class="agrid" style="--nc:${nc}"><span class="a-corner" aria-hidden="true"></span>${cols.map(c => `<span class="a-h"><span>${tl(c)}</span></span>`).join('')}${rows.map((ra, i) => `<span class="a-h"><span>${tl(ra)}</span></span>${cols.map((_, j) => `<button type="button" class="a-cell" data-i="${i * nc + j}" aria-label="Ô diện tích ${i * nc + j + 1}"><span>?</span></button>`).join('')}`).join('')}</div>
            <div class="a-side"><p class="a-q"></p><div class="xs a-opts"></div></div></div>`;
        const grid = host.querySelector('.agrid'), q = host.querySelector('.a-q'), opts = host.querySelector('.a-opts');
        const cellEl = (i) => grid.querySelector(`[data-i="${i}"]`);
        const paintCells = () => cells.forEach((c, i) => {
            const e = cellEl(i); e.classList.toggle('on', stage === 'cells' && i === sel); e.classList.toggle('f', got[i]);
            e.className = e.className.replace(/\bd\d\b/g, '').trim() + (got[i] ? ' d' + Math.min(c.t.d, 4) : '');
            e.firstElementChild.innerHTML = got[i] ? tl(c.t) : '?';
        });
        grid.querySelectorAll('.a-cell').forEach(e => e.onclick = () => { if (stage === 'cells' && !got[+e.dataset.i]) { sel = +e.dataset.i; SFX.play('select'); showCell(); } });
        const showCell = () => {
            paintCells();
            const c = cells[sel];
            q.innerHTML = `Ô được chọn nằm ở hàng <b class="m">${tl(c.ra)}</b> và cột <b class="m">${tl(c.cb)}</b>. Diện tích của ô là:`;
            opts.innerHTML = c.options.map((o, k) => `<button type="button" data-k="${k}">${M.polyHTML(o.v)}</button>`).join('');
            opts.querySelectorAll('button').forEach(b => b.onclick = () => {
                const choice = c.options[+b.dataset.k];
                if (choice.ok) {
                    got[sel] = true; SFX.play('correct'); api.step?.();
                    const p = FX.at(cellEl(sel), .5, .5); FX.burst(p[0], p[1], { n: 18, colors: ['#F5C451', '#fff', '#38BDF8'], speed: 300 });
                    const nx = got.findIndex(g => !g);
                    if (nx >= 0) { sel = nx; api.info(`<span class="eq">Ô xong:</span> <span class="m">${tl(c.ra)} · ${tl(c.cb)} = ${tl(c.t)}</span>`); showCell(); } else { paintCells(); finalStage(); }
                    return;
                }
                b.disabled = true; b.classList.add('no');
                const w = M.findWitness(c.pb, choice.v), x = w.x;
                const rv = M.polyEval(c.pb.A, x), cv = M.polyEval(c.pb.B, x);
                api.wrong(choice.code, `Gương Thử Số, <span class="m">x = ${num(x)}</span>: <br>cạnh <span class="m">${tl(c.ra)} = ${num(rv)}</span>, cạnh <span class="m">${tl(c.cb)} = ${num(cv)}</span>, diện tích ô <span class="m">= ${num(rv)} · ${num(cv)} = ${num(w.left)}</span> <span class="neq">≠</span> thẻ của em <span class="m">${M.polyHTML(choice.v)} = ${num(w.right)}</span>`);
            });
        };
        const finalStage = () => {
            stage = 'final'; paintCells();
            const right = M.solve(pb);
            q.innerHTML = 'Mọi ô đã đủ. <b>Cộng các ô lại</b> và thu gọn, kết quả là:';
            opts.innerHTML = round.finals.map((s, k) => `<button type="button" data-k="${k}">${M.polyHTML(M.parsePolyStr(s))}</button>`).join('');
            api.info('Bốn ô diện tích đã đủ. Hãy chọn kết quả của cả hình chữ nhật.');
            opts.querySelectorAll('button').forEach(b => b.onclick = () => {
                const stu = M.parsePolyStr(round.finals[+b.dataset.k]);
                if (M.arraysEqual(stu, right)) {
                    opts.querySelectorAll('button').forEach(x => { x.disabled = true; }); b.classList.add('yes');
                    api.solved(`<span class="eq">Khớp!</span> <span class="m">${M.problemHTML(pb)} = ${M.polyHTML(right)}</span>`); return;
                }
                b.disabled = true; b.classList.add('no');
                const code = M.classifyError(pb, stu, null), have = M.polyTerms(stu);
                if (code === M.ERR.MISSING_CROSS_TERM) {          // làm sáng đỏ các ô mà kết quả của em đã bỏ sót
                    cells.forEach((c, i) => { if (!have.some(t => t.c === c.t.c && t.d === c.t.d)) { const e = cellEl(i); e.classList.remove('miss'); void e.offsetWidth; e.classList.add('miss'); setTimeout(() => e.classList.remove('miss'), 2600); } });
                }
                const w = M.findWitness(pb, stu) || { x: 2, left: M.evalProblem(pb, 2), right: M.polyEval(stu, 2) };
                api.wrong(code, `Gương Thử Số, <span class="m">x = ${num(w.x)}</span>: <br><span class="m">${prodSubst(pb, w.x)} = ${num(w.left)}</span> <span class="neq">≠</span> thẻ của em <span class="m">${substHTML(stu, w.x)} = ${num(w.right)}</span>`);
            });
        };
        showCell();
    }
};

/* ---------- CƠ CHẾ MÀN 5: PHÉP CHIA = TÌM CẠNH CÒN THIẾU ('divq') ----------
   round: { type:'divq', pb:{op:'÷', A, B}, hand:[hạng tử…], rem:bool, rect:bool, hint }
   Đặt thẻ thành Thương (và Dư nếu rem) rồi "Kiểm tra bằng nhân ngược": B · thương + dư phải bằng A.
   Sai → Gương nhân ngược tại x; thương thiếu hạng tử → ERR_MISSING_CROSS_TERM; nhân ngược khớp nhưng bậc dư chưa nhỏ hơn bậc chia
   (chưa dừng đúng lúc) → ERR_UNSIMPLIFIED_DEGREE. */
reg.divq = {
    problem: (r) => M.problemHTML(r.pb),
    mount(host, round, api) {
        const A = round.pb.A, B = round.pb.B, truth = M.divRem(A, B), rem = !!round.rem;
        const lists = { q: [], r: [] }; let act = 'q', busy = false;
        host.innerHTML = `<div class="dqw">${round.rect ? `<div class="dq-rect" aria-label="Hình chữ nhật diện tích ${M.esc(M.formatPoly(A))}"><span></span><span class="dq-t m">?</span><span class="dq-l m">${M.polyHTML(B)}</span><div class="dq-area m"><b>${M.polyHTML(A)}</b><small>diện tích</small></div></div>` : ''}
            <div class="dq-trays"><div class="dq-box on" data-k="q"><small>Thương</small><div class="tray dtray" data-k="q" data-empty="Kéo hoặc chạm thẻ vào đây"></div></div>${rem ? `<div class="dq-box" data-k="r"><small>Dư</small><div class="tray dtray" data-k="r" data-empty="Để trống nếu dư 0"></div></div>` : ''}</div>
            <div class="hand"></div><div class="acts-row"><button type="button" class="btn btn-gold" data-a="chk">${ico('spark')} Kiểm tra bằng nhân ngược</button><button type="button" class="btn btn-ghost" data-a="clear">${ico('undo')} Làm lại</button></div></div>`;
        const hand = host.querySelector('.hand'), trays = { q: host.querySelector('.dtray[data-k=q]'), r: host.querySelector('.dtray[data-k=r]') };
        const used = (i) => lists.q.includes(i) || lists.r.includes(i);
        const put = (i, k) => { if (busy || used(i)) return; lists[k].push(i); SFX.play('card'); draw(); };
        const take = (i) => { if (busy) return; lists.q = lists.q.filter(v => v !== i); lists.r = lists.r.filter(v => v !== i); SFX.play('draw'); draw(); };
        const terms = (k) => lists[k].map(i => round.hand[i]);
        const draw = () => {
            if (lists.q.length) clearEmptyNote(api);
            hand.querySelectorAll('.card').forEach(c => { const u = used(+c.dataset.i); c.classList.toggle('used', u); c.tabIndex = u ? -1 : 0; });
            ['q', 'r'].forEach(k => {
                if (!trays[k]) return;
                trays[k].innerHTML = lists[k].map((i, n) => (n ? '<span class="plus">+</span>' : '') + cardHTML(round.hand[i], `data-i="${i}"`)).join('');
                trays[k].querySelectorAll('.card').forEach(c => { const i = +c.dataset.i; dragify(c, (t) => { if (!t) take(i); }, '.dtray'); c.addEventListener('click', () => { if (!c.dataset.justDragged) take(i); }); });
            });
            host.querySelectorAll('.dq-box').forEach(b => b.classList.toggle('on', b.dataset.k === act));
        };
        host.querySelectorAll('.dq-box').forEach(b => b.addEventListener('click', () => { act = b.dataset.k; draw(); }));
        handOrder(round).forEach((i, k) => {
            hand.insertAdjacentHTML('beforeend', cardHTML(round.hand[i], `data-i="${i}" style="--i:${k}"`, 'deal'));
            const el = hand.lastElementChild;
            dragify(el, (t) => { if (t) put(i, t.dataset.k); }, '.dtray');
            el.addEventListener('click', () => { if (!el.dataset.justDragged) put(i, act); });
        });
        host.querySelector('[data-a=clear]').onclick = () => { if (!busy) { lists.q = []; lists.r = []; draw(); } };
        host.querySelector('[data-a=chk]').onclick = () => {
            if (busy) return;
            if (!lists.q.length) { emptyNote(api, lists.r.length ? 'Ô Thương đang trống: thẻ của em đang nằm ở ô Dư. Chạm thẻ để lấy ra, rồi chạm vào ô Thương trước khi đặt lại.' : 'Ô Thương đang trống.'); return; }
            const q = M.polyFromTerms(terms('q')), r = lists.r.length ? M.polyFromTerms(terms('r')) : [0];
            const back = M.addPoly(M.mulPoly(B, q), r), rZero = r.length === 1 && r[0] === 0;
            if (M.arraysEqual(back, A)) {
                if (!rZero && r.length >= B.length) {
                    api.wrong(M.ERR.UNSIMPLIFIED_DEGREE, `<span class="eq">Nhân ngược vẫn khớp</span>, nhưng bậc của dư <span class="m">${M.polyHTML(r)}</span> chưa nhỏ hơn bậc của đa thức chia <span class="m">${M.polyHTML(B)}</span>. Phép chia chưa dừng: còn chia tiếp được.`);
                    return;
                }
                busy = true; hand.style.pointerEvents = 'none';
                api.solved(`<span class="eq">Khớp!</span> Nhân ngược: <span class="m">(${M.polyHTML(B)}) · (${M.polyHTML(q)})${rZero ? '' : ' + ' + M.polyHTML(r)} = ${M.polyHTML(A)}</span>`);
                return;
            }
            const x = [2, 1, 3, -1, 0, -2].find(v => M.polyEval(back, v) !== M.polyEval(A, v)) ?? 2;
            trays.q.classList.remove('bad'); void trays.q.offsetWidth; trays.q.classList.add('bad');
            // classifyError xét phép chia hết. Tách phần dư đúng trước khi xét thương.
            let code = null;
            if (!M.arraysEqual(q, truth.q)) {
                code = M.classifyError({ op: '÷', A: M.subPoly(A, truth.r), B }, q);
            } else if (rZero) code = M.ERR.MISSING_CROSS_TERM;
            else if (M.arraysEqual(r, M.subPoly([0], truth.r))) code = M.ERR.SIGN_FLIP;
            else if (r.length >= B.length) code = M.ERR.UNSIMPLIFIED_DEGREE;
            api.wrong(code, `Gương nhân ngược, <span class="m">x = ${num(x)}</span>: <br><span class="m">(${substHTML(B, x)}) · (${substHTML(q, x)})${rZero ? '' : ' + ' + substHTML(r, x)} = ${num(M.polyEval(back, x))}</span> <span class="neq">≠</span> số bị chia <span class="m">${substHTML(A, x)} = ${num(M.polyEval(A, x))}</span>`);
        };
        draw();
    }
};

/* ---------- PHA 2: ghép câu quy luật ---------- */
const formulate = (host, f, api) => {
    const chips = M.shuffle([...f.answer, ...f.extra]);
    const n = f.answer.length, slot = Array(n).fill(null);
    let sel = 0;
    const draw = () => {
        host.innerHTML = `<div class="sent">${f.text.map(p => typeof p === 'number'
            ? `<button type="button" class="blank ${sel === p ? 'sel' : ''}" data-b="${p}">${slot[p] === null ? '…' : M.mathText(chips[slot[p]])}</button>` : M.mathText(p)).join('')}</div>
            <div class="chips">${chips.map((c, i) => `<button type="button" class="chip" data-c="${i}" ${slot.includes(i) ? 'disabled' : ''}>${M.mathText(c)}</button>`).join('')}</div>
            <div class="center"><button type="button" class="btn btn-gold" data-a="say" ${slot.includes(null) ? 'disabled' : ''}>${ico('check')} Phát biểu quy luật</button></div>`;
        host.querySelectorAll('.blank').forEach(b => b.onclick = () => { const k = +b.dataset.b; slot[k] = null; sel = k; draw(); });
        host.querySelectorAll('.chip').forEach(b => b.onclick = () => {
            if (sel < 0) return;
            slot[sel] = +b.dataset.c; sel = slot.indexOf(null); SFX.play('select'); draw();
        });
        host.querySelector('[data-a=say]').onclick = () => {
            const ok = f.answer.every((a, i) => chips[slot[i]] === a);
            if (ok) { host.querySelectorAll('button').forEach(b => { b.disabled = true; }); api.ok(); return; }
            // Mỗi lần nộp câu chỉ tính một lần thử, kể cả khi sai nhiều ô.
            const mistake = f.mistakes?.find(([i, text]) => chips[slot[i]] === text);
            api.no(f.nudge, mistake?.[2]);
        };
    };
    draw();
};

/* ---------- PHA 3: phản biện và kiểm chứng ---------- */
const claimHTML = (c) => {
    if (c.kind === 'reasoning') return `“${M.mathText(c.text)}”`;
    if (c.kind === 'root' || c.kind === 'trap') return M.mathText(c.text);
    if (c.kind === 'deg') return M.termsHTML(c.terms);
    return M.problemHTML(c.left) + ' = ' + M.polyHTML(c.right);
};

const pickStatement = (host, c, api) => {
    const indices = c.statements.map((_, i) => i);
    const order = c.seeded ? indices : M.shuffle(indices);
    const reasoning = c.kind === 'reasoning';
    const prompt = reasoning ? '' : '<p class="center" style="margin-bottom:.5rem"><b>Phát biểu nào là quy luật đúng?</b></p>';
    host.innerHTML = `${prompt}<div class="stmts${reasoning ? ' reasoning' : ''}">${order.map(i =>
        `<button type="button" class="stmt" data-i="${i}">${M.mathText(c.statements[i].t)}</button>`
    ).join('')}</div>`;
    const buttons = host.querySelectorAll('.stmt');
    buttons.forEach(button => button.onclick = () => {
        const statement = c.statements[+button.dataset.i];
        if (!statement.ok) {
            button.disabled = true;
            button.classList.add('no');
            api.wrong(statement.code || null, M.mathText(statement.why));
            return;
        }
        buttons.forEach(item => { item.disabled = true; });
        button.classList.add('yes');
        api.ok(reasoning ? '<span class="eq">Phản biện chính xác!</span>'
            : `<span class="eq">Đúng quy luật!</span> ${M.mathText(statement.why)}`);
    });
};

/* Bẫy ERR_COMBINE_UNLIKE (Ải 1): Golem gộp hệ số và hằng số. Đồng ý → ghi lỗi; cả hai nhánh đều chạy thử tại giá trị đã sinh
   rồi HS chọn đúng phát biểu quy luật để kết liễu Boss. c: { kind:'trap', text, left, right, x, statements:[{t, ok, code?, why}] } */
const trapCombine = (host, c, api) => {
    const lv = M.polyEval(c.left, c.x), rv = M.polyEval(c.right, c.x);
    const stepRun = () => {
        host.innerHTML = `<div class="runbox"><div class="run-h">Máy chạy thử, <span class="m">x = ${num(c.x)}</span></div>
            <div class="run-r"><span>Vế trái <span class="m">${M.polyHTML(c.left)}</span></span><b class="m">${substHTML(c.left, c.x)} = ${num(lv)}</b></div>
            <div class="run-r"><span>Vế phải <span class="m">${M.polyHTML(c.right)}</span></span><b class="m">${substHTML(c.right, c.x)} = ${num(rv)}</b></div>
            <div class="run-v"><span class="m">${num(lv)}</span> <span class="neq">≠</span> <span class="m">${num(rv)}</span></div></div>
            <div class="center"><button type="button" class="btn btn-gold" data-a="go">${ico('next')} Chọn phát biểu đúng</button></div>`;
        api.info(`<span class="m">x = ${num(c.x)}</span>: hai vế lệch nhau <span class="neq">(${num(lv)} ≠ ${num(rv)})</span>. Tuyên bố của Golem không đúng với mọi x.`);
        SFX.play('select');
        host.querySelector('[data-a=go]').onclick = stepPick;
    };
    const stepPick = () => pickStatement(host, c, api);
    host.innerHTML = `<p class="claim">“${claimHTML(c)}”</p><p class="center muted" style="margin-bottom:.5rem">Em xử lý tuyên bố này thế nào?</p>
        <div class="row" style="justify-content:center"><button type="button" class="btn" data-a="agree">Golem nói đúng</button><button type="button" class="btn btn-gold" data-a="test">${ico('spark')} Chạy thử x = ${num(c.x)}</button></div>`;
    host.querySelector('[data-a=test]').onclick = () => { api.step?.(); stepRun(); };
    host.querySelector('[data-a=agree]').onclick = () => {
        api.wrong(M.ERR.COMBINE_UNLIKE, 'Đừng tin vội! Hãy để con số quyết định: chạy thử một giá trị cụ thể của x.');
        stepRun();
    };
};

/* Bẫy ERR_UNSIMPLIFIED_DEGREE (Ải 2): bậc & hệ số cao nhất phải xét SAU khi thu gọn. c: { kind:'deg', terms } */
const degTrap = (host, c, api) => {
    const p = M.polyFromTerms(c.terms), deg = p.length - 1, lead = p[deg];
    const rawDeg = Math.max(...c.terms.map(t => t.d)), rawLead = c.terms.filter(t => t.d === rawDeg)[0].c;
    // các hạng tử triệt tiêu nhau (cùng bậc, tổng 0) để gạch ngang khi hướng dẫn
    const cancelled = [rawDeg].filter(d => !p[d]).map(d => c.terms.filter(t => t.d === d));
    const reduceHTML = () => cancelled.map(g => `<div class="reduce"><b>Thu gọn trước:</b> <span class="m">${M.termsHTML(g)} = 0</span>, nên <span class="m"><i class="vx">x</i><sup>${rawDeg}</sup></span> biến mất. Đa thức thu gọn: <b class="m">${M.polyHTML(p)}</b></div>`).join('');
    const ask = (title, opts, check) => {
        host.querySelector('.q2').innerHTML = `<p class="center" style="margin-bottom:.4rem"><b>${title}</b></p><div class="xs">${opts.map(o => `<button type="button" data-v="${o}">${num(o)}</button>`).join('')}</div>`;
        host.querySelectorAll('.q2 [data-v]').forEach(b => b.onclick = () => { b.disabled = true; check(+b.dataset.v, b); });
    };
    host.innerHTML = `<p class="claim">“${claimHTML(c)}”</p><div class="q2"></div><div class="reduce-w"></div>`;
    const stepLead = () => ask('Hệ số cao nhất của đa thức là gì?', c.leadOptions?.map(o => o.v) || [2, 4, 5, 6], (v) => {
        if (v === lead) { host.querySelectorAll('.q2 button').forEach(x => { x.disabled = true; }); api.ok(`<span class="eq">Đúng!</span> Đa thức thu gọn <span class="m">${M.polyHTML(p)}</span> có bậc <b>${deg}</b>, hệ số cao nhất là <b>${lead}</b>.`); return; }
        const code = c.leadOptions ? c.leadOptions.find(o => o.v === v)?.code : v === rawLead ? M.ERR.UNSIMPLIFIED_DEGREE : null;
        api.wrong(code, code ? `Hệ số ${v} thuộc hạng tử <span class="m">x<sup>${rawDeg}</sup></span>, hạng tử đã triệt tiêu. Hãy dùng đa thức đã thu gọn <span class="m">${M.polyHTML(p)}</span>.` : `Hệ số cao nhất là hệ số của hạng tử có bậc ${deg} trong đa thức thu gọn <span class="m">${M.polyHTML(p)}</span>.`);
    });
    ask('Bậc của đa thức là bao nhiêu?', c.degreeOptions?.map(o => o.v) || [2, 3, 4, 5], (v) => {
        if (v === deg) { host.querySelector('.reduce-w').innerHTML = reduceHTML(); api.step?.(); api.info(`<span class="eq">Bậc ${deg}.</span> Còn hệ số cao nhất?`); stepLead(); return; }
        if (v === rawDeg && rawDeg !== deg) {
            host.querySelector('.reduce-w').innerHTML = reduceHTML();
            api.wrong(M.classifyDegreeError(c.terms, v), `Chưa thu gọn mà đã kết luận bậc ${rawDeg}! <span class="m">${M.termsHTML(cancelled[0])} = 0</span> nên <span class="m">x<sup>${rawDeg}</sup></span> không còn. Thu gọn xong, bậc cao nhất mới là bậc của đa thức.`);
            return;
        }
        api.wrong(M.classifyDegreeError(c.terms, v), `Bậc là số mũ lớn nhất của biến <b>sau khi thu gọn</b>. Em thử gộp các hạng tử đồng dạng trước.`);
    });
};

const refute = (host, c, api) => {
    if (c.kind === 'reasoning') return pickStatement(host, c, api);
    if (c.kind === 'trap') { trapCombine(host, c, api); return; }
    if (c.kind === 'deg') { degTrap(host, c, api); return; }
    host.innerHTML = `<p class="claim">“${claimHTML(c)}”</p><p class="center muted" style="margin-bottom:.5rem">${c.kind === 'root' ? 'Chọn một viên ngọc làm lộ ra điều Zero giấu.' : 'Chọn một giá trị của x để lộ ra hai vế khác nhau.'}</p>
        <div class="xs">${c.xs.map(x => `<button type="button" data-x="${x}">x = ${num(x)}</button>`).join('')}</div>`;
    host.querySelectorAll('[data-x]').forEach(b => b.onclick = () => {
        const x = +b.dataset.x; b.disabled = true;
        if (c.kind === 'root') {
            const v = M.polyEval(c.poly, x);
            if (v === 0 && !c.not.includes(x)) { done(`<span class="m">P(${num(x)}) = 0</span> <span class="eq">Zero đã giấu nghiệm này!</span>`); return; }
            api.mistake(M.classifyRootError(c.poly, x), `<span class="m">P(${num(x)}) = ${num(v)}</span>. ${v === 0 ? 'Đúng như Zero nói, chưa bác bỏ được.' : 'Không phải nghiệm, chưa bác bỏ được.'} Thử viên khác.`);
            return;
        }
        const l = M.evalProblem(c.left, x), r = M.polyEval(c.right, x);
        if (l !== null && l !== r) { done(`<span class="m">x = ${num(x)}</span>: vế trái <span class="m">${num(l)}</span> <span class="neq">≠</span> vế phải <span class="m">${num(r)}</span>. <span class="eq">Bác bỏ!</span>`); return; }
        api.mistake(null, `<span class="m">x = ${num(x)}</span>: cả hai vế đều bằng <span class="m">${num(r)}</span>. Một lần trùng chưa đủ để kết luận; thử x khác.`);
    });
    const done = (html) => { host.querySelectorAll('button').forEach(b => { b.disabled = true; }); api.ok(html); };
};

/* ---------- BẢNG TÍNH HỖ TRỢ (giao diện thuần cho logic HelperSheet của V2) ---------- */
const polyTerms0 = (p) => M.polyTerms(M.trimPoly(p));
const helperSheet = (box, A, B, op, toast, onWrong) => {
    let S = op === '×' ? M.mulInit(A, B) : M.divInit(A, B);
    const lab = (t, first) => (first || t.c < 0 ? '' : '+ ') + (t.c < 0 && !first ? M.MINUS + ' ' + M.termHTML(-t.c, t.d) : M.termHTML(t.c, t.d));
    const acts = [];
    const act = (reduce, a) => {
        const r = reduce(S, a);
        if (r.msg) {
            const choice = S.choices?.[a.j], answer = S.choices?.find(o => o.ok);
            let code = null;
            if (choice && answer && choice.d === answer.d && choice.c === -answer.c) code = M.ERR.SIGN_FLIP;
            if (['pickR', 'pickD', 'pickT'].includes(a.type)) code = M.ERR.UNSIMPLIFIED_DEGREE;
            onWrong?.(code);
            SFX.play('miss'); toast(r.msg);
        }
        S = r.s; draw();
    };
    const chip = (label, on, cls, fn) => { acts.push(fn); return `<button type="button" class="sh-chip ${on ? 'on' : ''} ${cls || ''}" ${on ? '' : 'disabled'} data-k="${acts.length - 1}">${label}</button>`; };
    const big = (label, fn) => { acts.push(fn); return `<button type="button" class="btn btn-gold" data-k="${acts.length - 1}">${label}</button>`; };
    const t = (x) => M.termHTML(x.c, x.d);
    const paren = (x) => x.c < 0 ? '(' + t(x) + ')' : t(x);
    const choices = (reduce) => `<div class="row" style="justify-content:center">${S.choices.map((c, j) => chip(t(c), true, '', () => act(reduce, { type: 'ans', j }))).join('')}</div>`;
    const draw = () => {
        acts.length = 0;
        let body = '', prompt = '', result = null;
        if (S.kind === 'mul') {
            const fin = S.parts.length === S.ta.length * S.tb.length;
            prompt = S.summed ? 'Xong! Đây là kết quả.' : fin ? 'Đã nhân hết các cặp hạng tử. Hãy cộng các tích.' : S.sel === null ? 'Bước 1: chọn một hạng tử của đa thức thứ nhất.' : 'Bước 2: chọn lần lượt từng hạng tử của đa thức thứ hai.';
            if (S.summed) result = M.mulResult(S);
            body = `<div class="sh-expr">(${S.ta.map((x, i) => chip(lab(x, !i), S.sel === null && M.mulLeft(S, i), (M.mulLeft(S, i) ? '' : 'done ') + (S.sel === i ? 'sel' : ''), () => act(M.mulReduce, { type: 'selA', i }))).join('')}) · (${S.tb.map((x, j) => chip(lab(x, !j), S.sel !== null && !S.done[S.sel + '-' + j], S.sel !== null && S.done[S.sel + '-' + j] ? 'done' : '', () => act(M.mulReduce, { type: 'pickB', j }))).join('')})</div>
                <div class="sh-parts">${S.parts.map(p => `<span>${paren(S.ta[p.i])} · ${paren(S.tb[p.j])} = ${t(p)}</span>`).join('')}</div>
                ${fin && !S.summed ? big('Cộng các tích', () => act(M.mulReduce, { type: 'sum' })) : ''}
                ${S.summed ? `<div class="sh-parts">${M.groupParts(S.parts).map(g => `<span>${g.cs.map((c, k) => k ? (c < 0 ? M.MINUS + ' ' + (-c) : '+ ' + c) : num(c)).join(' ')} → ${g.sum === 0 ? '0' : M.termHTML(g.sum, g.d)}</span>`).join('')}</div>` : ''}`;
        } else if (S.kind === 'dm') {
            const all = S.next === S.tp.length;
            prompt = S.summed ? 'Xong! Đây là kết quả.' : all ? 'Đã chia hết các hạng tử. Hãy gộp các thương.' : S.pend !== null ? 'Chọn thương của hai đơn thức.' : 'Chọn hạng tử bậc lớn nhất còn lại (từ trái sang phải).';
            if (S.summed) result = M.polyFromTerms(S.qs);
            body = `<div class="sh-expr">(${S.tp.map((x, i) => chip(lab(x, !i), S.pend === null && i >= S.next, i < S.next ? 'done' : '', () => act(M.dmReduce, { type: 'pickT', i }))).join('')}) : ${paren(S.td)}</div>
                <div class="sh-parts">${S.qs.map((q, k) => `<span>${paren(S.tp[k])} : ${paren(S.td)} = ${t(q)}</span>`).join('')}</div>
                ${S.pend !== null ? choices(M.dmReduce) : ''}${all && !S.summed ? big('Gộp các thương', () => act(M.dmReduce, { type: 'sum' })) : ''}`;
        } else {
            const done = S.phase === 'done';
            const remNz = done && polyTerms0(S.R).length > 0;
            prompt = done ? (remNz ? 'Bậc của dư nhỏ hơn bậc của đa thức chia nên phép chia dừng lại. Đây là thương và dư.' : 'Dư bằng 0: phép chia hết. Đây là thương.') : S.phase === 'pickR' ? 'Chọn hạng tử bậc lớn nhất của đa thức đang chia.' : S.phase === 'pickD' ? 'Chọn hạng tử bậc lớn nhất của đa thức chia.' : 'Chọn thương của hai hạng tử bậc lớn nhất.';
            if (done) result = M.polyFromTerms(S.q);
            const rows = [S.P, ...S.hist.map(h => h.next)];
            body = `<div class="sh-long"><div>${rows.map((row, r) => {
                const cur = r === S.hist.length, ts = M.polyTerms(row);
                return (r ? `<div class="muted m">${M.MINUS} (${M.polyHTML(S.hist[r - 1].prod)})</div>` : '') + `<div class="sh-row">${ts.length ? ts.map((x, k) => chip(lab(x, !k), cur && S.phase === 'pickR', '', () => act(M.ldReduce, { type: 'pickR', k }))).join('') : '0'}</div>`;
            }).join('')}</div><div class="sh-right"><div class="sh-row">${M.polyTerms(S.D).map((x, k) => chip(lab(x, !k), S.phase === 'pickD', '', () => act(M.ldReduce, { type: 'pickD', k }))).join('')}</div><div>${S.q.length ? M.polyHTML(M.polyFromTerms(S.q)) : '?'}</div></div></div>${S.phase === 'quot' ? choices(M.ldReduce) : ''}`;
        }
        box.innerHTML = `<p class="m">(${M.polyHTML(A)}) ${op === '×' ? '·' : ':'} (${M.polyHTML(B)})</p>${body}<p class="sh-prompt">${prompt}</p>${result ? `<p class="claim">= ${M.polyHTML(result)}${S.kind === 'ld' && polyTerms0(S.R).length ? ' <small>dư</small> ' + M.polyHTML(S.R) : ''}</p>` : ''}`;
        box.querySelectorAll('[data-k]').forEach(b => b.onclick = acts[+b.dataset.k]);
    };
    draw();
};

window.Mechanics = {
    register: (name, def) => { reg[name] = def; },
    problem: (r) => reg[r.type].problem(r),
    mount: (host, r, api) => reg[r.type].mount(host, r, api),
    formulate, refute, claimHTML, helperSheet, cardHTML, num, ico
};
})();
