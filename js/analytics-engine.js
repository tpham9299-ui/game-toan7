/* =====================================================================
   analytics-engine.js — Đo dữ liệu luận văn, lưu cục bộ và tự động đồng bộ ngầm lên Google Sheet khi có mạng.
   · Không có tên thật hay đăng nhập: chỉ mã HS + lớp.
   · CSV có đúng 14 cột (COLUMNS). id, synced, away_count, away_sec và cờ legacy chỉ dùng nội bộ.
   ===================================================================== */
(function () {
'use strict';

const GOOGLE_SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxN0qqE_JFTuCIHrO8noD2gba3XX5wDwFkBMF-T7bvRniWwXLF8y0yItI0OIsghvIth/exec';
const SHEET_TAB = 'Data';   // Apps Script ghi vào tab này; phía trò chơi không cần gửi tên tab
const COLUMNS = ['student_code', 'class_name', 'stage_id', 'timestamp', 'time_discovery_sec', 'time_total_stage_sec',
    'attempts_wrong', 'error_log', 'hints_used', 'formulation_first_try', 'post_quiz_score', 'post_quiz_time_sec',
    'self_understanding', 'engagement'];
const ERR_CODES = ['ERR_COMBINE_UNLIKE', 'ERR_ADD_EXPONENT', 'ERR_UNSIMPLIFIED_DEGREE', 'ERR_SIGN_FLIP', 'ERR_MISSING_CROSS_TERM', 'ERR_WRONG_ROOT'];
// Giữ nguyên khóa gốc. Tệp cũ nhập từ máy khác được lưu riêng, không ghi đè bản gốc.
const STAGE_ORDER = 'kt7-vii';
const KEY = { players: 'dcds3_vii_players', cur: 'dcds3_vii_cur', records: 'dcds3_vii_records', url: 'dcds3_vii_webhook' };
const OLD = { players: 'dcds3_players', records: 'dcds3_records' };
const ARCHIVE = { players: 'dcds3_archive_players', records: 'dcds3_archive_records' };

/* ---------- kho lưu: nếu trình duyệt chặn localStorage thì giữ trong bộ nhớ và báo cho giáo viên ---------- */
const mem = {};
let storageOk = true;
const getRaw = (k) => { if (k in mem) return mem[k]; try { return localStorage.getItem(k); } catch (e) { storageOk = false; return null; } };
const setRaw = (k, v) => { try { localStorage.setItem(k, v); delete mem[k]; return true; } catch (e) { storageOk = false; mem[k] = v; return false; } };
const load = (k, d) => {
    const raw = getRaw(k); if (!raw) return d;
    try { const v = JSON.parse(raw); return v == null ? d : v; } catch (e) { return d; }
};
const save = (k, v) => setRaw(k, JSON.stringify(v));
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { /* không bắt buộc */ }

/* ---------- hồ sơ học sinh ---------- */
const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);
const cleanCode = (v) => cleanName(v).toUpperCase().replace(/[^\p{L}\p{N}_. -]/gu, '').replace(/^[^\p{L}\p{N}]+/u, '');
const players = () => load(KEY.players, {});
const pid = (cls, code) => cls + '|' + code;
const newPlayer = (code, cls) => ({ code, cls, createdAt: Date.now(), done: [], stars: {}, seen: {}, heroGender: 'female', unlockedStage: 1 });
const login = (codeIn, clsIn) => {
    const code = cleanCode(codeIn), cls = cleanCode(clsIn);
    if (!code || !cls) return null;
    const all = players(), id = pid(cls, code);
    if (!all[id]) { all[id] = newPlayer(code, cls); save(KEY.players, all); }
    setRaw(KEY.cur, id);
    return all[id];
};
const current = () => players()[getRaw(KEY.cur) || ''] || null;
const logout = () => setRaw(KEY.cur, '');
const updatePlayer = (fn) => {
    const all = players(), id = getRaw(KEY.cur) || '';
    if (!all[id]) return null;
    fn(all[id]); save(KEY.players, all);
    return all[id];
};

/* ---------- đồng hồ NGẦM: chỉ tính lúc trang đang hiển thị, có tiêu điểm và HS còn thao tác ---------- */
const IDLE_TIMEOUT_MS = 60000;
const clocks = new Set();
const now = () => performance.now();
let isHidden = !!document.hidden;
let isBlurred = false;
let isIdle = false;
let idleTimer = null;
const isAway = () => isHidden || isBlurred;
const isPausedGlobally = () => isHidden || isBlurred || isIdle;

const clearIdleTimer = () => { if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; } };
const syncClocks = () => {
    const away = isAway(), paused = isPausedGlobally();
    clocks.forEach(c => c._sync(away, paused));
};
const armIdleTimer = () => {
    clearIdleTimer();
    if (!clocks.size || isAway()) return;
    idleTimer = setTimeout(() => {
        idleTimer = null;
        if (!clocks.size || isAway()) return;
        isIdle = true;
        syncClocks();
    }, IDLE_TIMEOUT_MS);
};
const onActivity = () => {
    const needResume = isIdle || isBlurred;
    isIdle = false;
    if (!isHidden) isBlurred = false;
    if (needResume) syncClocks();
    armIdleTimer();
};

class Stopwatch {
    constructor() {
        const away = isAway(), paused = isPausedGlobally();
        this.ms = 0;
        this.t0 = paused ? null : now();
        this.awayCount = 0;
        this.awayMs = 0;
        this.awayT0 = paused ? now() : null;
        this.wasAway = away;
        this.on = true;
        clocks.add(this);
        armIdleTimer();
    }
    _sync(away, paused) {
        if (!this.on) return;
        if (away && !this.wasAway) this.awayCount++;
        this.wasAway = away;
        if (paused) {
            this.pause();
            if (this.awayT0 === null) this.awayT0 = now();
        } else {
            if (this.awayT0 !== null) { this.awayMs += now() - this.awayT0; this.awayT0 = null; }
            this.resume();
        }
    }
    pause() { if (this.t0 !== null) { this.ms += now() - this.t0; this.t0 = null; } }
    resume() { if (this.on && this.t0 === null && !isPausedGlobally()) this.t0 = now(); }
    sec() { return Math.round((this.ms + (this.t0 === null ? 0 : now() - this.t0)) / 1000); }
    awaySec() { return Math.round((this.awayMs + (this.awayT0 === null ? 0 : now() - this.awayT0)) / 1000); }
    stop() {
        this.pause();
        if (this.awayT0 !== null) { this.awayMs += now() - this.awayT0; this.awayT0 = null; }
        this.on = false;
        clocks.delete(this);
        if (!clocks.size) clearIdleTimer();
        return this.sec();
    }
}
Stopwatch.IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MS;

document.addEventListener('visibilitychange', () => {
    isHidden = !!document.hidden;
    if (!isHidden) isIdle = false;
    syncClocks();
    if (isHidden) clearIdleTimer(); else armIdleTimer();
});
window.addEventListener('blur', () => {
    isBlurred = true;
    syncClocks();
    clearIdleTimer();
});
window.addEventListener('focus', () => {
    isBlurred = false;
    isIdle = false;
    syncClocks();
    armIdleTimer();
});
['click', 'keydown', 'pointerdown'].forEach(ev =>
    document.addEventListener(ev, onActivity, { capture: true, passive: true })
);

/* ---------- một lượt chơi ---------- */
class StageRun {
    constructor(stageId) {
        this.stageId = stageId; this.clock = new Stopwatch();
        this.discovery = null; this.total = null;
        this.wrong = 0; this.errors = {}; this.hints = 0; this.firstTry = null;
    }
    get away_count() { return (this.clock?.awayCount || 0) + (this.quizClock?.awayCount || 0); }
    get away_sec() { return (this.clock ? this.clock.awaySec() : 0) + (this.quizClock ? this.quizClock.awaySec() : 0); }
    // Pha 1–3: mỗi lần HS thử mà chưa khớp; code = một trong 6 mã hoặc null (không thuộc loại nào)
    logWrong(code) { this.wrong++; if (ERR_CODES.includes(code)) this.errors[code] = (this.errors[code] || 0) + 1; }
    logHint() { this.hints++; }
    formulation(ok, code) {
        if (this.firstTry === null) this.firstTry = !!ok;
        if (!ok) this.logWrong(code);
    }
    finishDiscovery() { if (this.discovery === null) this.discovery = this.clock.sec(); }
    finish() { if (this.total === null) this.total = this.clock.stop(); }
    abort() { this.clock.stop(); this.quizClock?.stop(); }
    startQuiz() { this.finish(); this.quizClock = new Stopwatch(); }
    finishQuiz() { this.quizTime = this.quizClock.stop(); }
    errorLog() { return formatErrors(this.errors); }
    submit({ score, understanding, engagement }) {
        const p = current();
        const quizTime = this.quizTime ?? this.quizClock.stop();
        const rec = {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), synced: false,
            away_count: this.away_count, away_sec: this.away_sec,
            student_code: p ? p.code : '', class_name: p ? p.cls : '', stage_id: this.stageId, timestamp: new Date().toISOString(),
            time_discovery_sec: this.discovery === null ? '' : this.discovery, time_total_stage_sec: this.total,
            attempts_wrong: this.wrong, error_log: this.errorLog(), hints_used: this.hints, formulation_first_try: this.firstTry === null ? '' : this.firstTry,
            post_quiz_score: score, post_quiz_time_sec: quizTime,
            self_understanding: understanding, engagement
        };
        const rs = records(); rs.push(rec); save(KEY.records, rs);
        autoSync();
        return rec;
    }
}

/* ---------- bản ghi & đồng bộ ---------- */
const formatErrors = counts => ERR_CODES.map(k => k + ':' + (counts[k] || 0)).join('; ');
// Bản cũ gộp Pha 1–2, chỉ lưu tổng điểm 3 câu. Không thể suy ngược số đo mới.
const normalize = r => {
    const o = { ...r };
    if ('engagement_rating' in o && !('engagement' in o)) {
        o.legacy = true;
        o.engagement = o.engagement_rating;
    }
    delete o.engagement_rating;
    const first = o.formulation_first_try;
    if ([0, '0', 'false', false].includes(first)) o.formulation_first_try = false;
    if ([1, '1', 'true', true].includes(first)) o.formulation_first_try = true;
    o.error_log = formatErrors(parseErrLog(o.error_log));
    return o;
};
const readRecords = key => {
    const rows = load(key, []);
    return Array.isArray(rows) ? rows.filter(r => r && typeof r === 'object').map(normalize) : [];
};
const records = () => readRecords(KEY.records);
const archiveRecords = () => [...readRecords(OLD.records), ...readRecords(ARCHIVE.records)];
const archivePlayers = () => ({ ...load(OLD.players, {}), ...load(ARCHIVE.players, {}) });
const studyRecords = () => records().filter(r => !r.legacy);
const pending = () => studyRecords().filter(r => !r.synced).length;
const webhook = () => getRaw(KEY.url) || GOOGLE_SHEET_WEBHOOK_URL;
const setWebhook = (u) => {
    u = String(u || '').trim();
    if (u && !/^https:\/\/\S+$/.test(u)) return false;
    setRaw(KEY.url, u); return true;
};
const rowOf = (r) => { const o = {}; COLUMNS.forEach(c => { o[c] = r[c] == null ? '' : r[c]; }); return o; };
const listeners = [];
const emit = () => listeners.forEach(f => { try { f(); } catch (e) { /* giao diện lỗi không được làm hỏng đồng bộ */ } });

// no-cors: trình duyệt không cho đọc trả lời; "đã gửi" = yêu cầu đã tới máy chủ Google mà không lỗi mạng
const post = (r) => {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctl && ctl.abort(), 20000);
    return fetch(webhook(), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(rowOf(r)), signal: ctl ? ctl.signal : undefined })
        .finally(() => clearTimeout(t));
};
let running = null, again = false;
const hasWebhook = () => /^https:\/\/\S+$/.test(webhook());
const syncLoop = async () => {
    let sent = 0, failed = 0;
    if (!hasWebhook()) return { sent, failed, left: pending(), noUrl: true };
    if (navigator.onLine === false) return { sent, failed: pending() ? 1 : 0, left: pending() };
    do {
        again = false;
        for (const r of studyRecords().filter(x => !x.synced)) {
            try {
                await post(r); sent++;
                // đọc lại trước khi ghi: có thể vừa thêm bản ghi mới trong lúc chờ mạng
                const all = records(), hit = all.find(x => x.id === r.id);
                if (hit) { hit.synced = true; save(KEY.records, all); }
            } catch (e) { failed++; break; }     // mất mạng: giữ bản ghi để giáo viên thử lại
        }
    } while (again && !failed);
    emit();
    return { sent, failed, left: pending() };
};
// mỗi lúc chỉ một vòng gửi → không gửi trùng
const syncAll = () => {
    if (running) { again = true; return running; }
    running = syncLoop().finally(() => { running = null; });
    return running;
};
// tự động đồng bộ ngầm khi có mạng (không hiện popup, không làm gián đoạn học sinh)
const autoSync = () => {
    if (navigator.onLine !== false && hasWebhook() && pending()) {
        syncAll().catch(() => {});
    }
};
window.addEventListener('online', autoSync);

/* ---------- xuất / nạp tệp ---------- */
const saveBlob = (fname, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
const csvCell = (v) => { v = String(v == null ? '' : v); if (/^[=+@]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const toCSV = (rs = studyRecords()) => '\uFEFF' + [COLUMNS.join(','), ...rs.map(r => {
    const row = normalize(r);
    return COLUMNS.map(c => csvCell(row[c])).join(',');
})].join('\r\n') + '\r\n';
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); };
const exportCSV = () => saveBlob('dcds-v3-du-lieu-' + stamp() + '.csv', toCSV(), 'text/csv;charset=utf-8');
const exportArchiveCSV = () => saveBlob('dcds-v3-truoc-doi-man-' + stamp() + '.csv', toCSV(archiveRecords().filter(r => !r.legacy)), 'text/csv;charset=utf-8');
const exportArchiveJSON = () => saveBlob('dcds-v3-truoc-doi-man-' + stamp() + '.json', JSON.stringify({
    app: 'dcds-v3', stageOrder: 'original', players: archivePlayers(), records: archiveRecords(),
    rewards: load('dcds3_rewards', {}), raid: load('dcds3_raid', {})
}, null, 1), 'application/json');
const legacyRecords = () => [...archiveRecords(), ...records()].filter(r => r.legacy);
const exportLegacyCSV = () => saveBlob('dcds-v3-du-lieu-cu-' + stamp() + '.csv', toCSV(legacyRecords()), 'text/csv;charset=utf-8');
const exportJSON = () => saveBlob('dcds-v3-sao-luu-' + stamp() + '.json', JSON.stringify({ app: 'dcds-v3', stageOrder: STAGE_ORDER, players: players(), records: records() }, null, 1), 'application/json');
// gộp tệp sao lưu từ máy khác: giữ mọi bản ghi (theo id), tiến độ lấy phần nhiều hơn
const sig = (r) => [r.timestamp, r.class_name, r.student_code, r.stage_id].join('|');
const importJSON = (text) => {
    let d; try { d = JSON.parse(text); } catch (e) { return null; }
    if (!d || d.app !== 'dcds-v3' || !Array.isArray(d.records)) return null;
    // Tệp V3 chưa ghi phiên bản luôn thuộc thứ tự cũ, kể cả khi đã có 14 cột.
    const old = d.stageOrder == null || d.stageOrder === 'original';
    if (!old && d.stageOrder !== STAGE_ORDER) return null;
    const target = old ? ARCHIVE : KEY;
    const rs = readRecords(target.records);
    const known = old ? [...readRecords(OLD.records), ...rs] : rs;
    const ids = new Set(known.map(r => r.id)), sigs = new Set(known.map(sig));
    let added = 0;
    d.records.forEach(r => {
        // khử trùng lặp theo id VÀ theo (thời điểm, lớp, mã HS, ải): cùng một lượt chơi xuất từ hai lần sao lưu khác nhau vẫn chỉ tính một
        if (!r || typeof r.id !== 'string' || ids.has(r.id) || sigs.has(sig(r))) return;
        const o = { id: r.id.slice(0, 40), synced: !!r.synced };
        const row = normalize(r);
        if (row.legacy) o.legacy = true;
        if (Number.isFinite(+r.away_count) && +r.away_count >= 0) o.away_count = Math.round(+r.away_count);
        if (Number.isFinite(+r.away_sec) && +r.away_sec >= 0) o.away_sec = Math.round(+r.away_sec);
        COLUMNS.forEach(c => { const v = row[c]; o[c] = typeof v === 'number' || typeof v === 'boolean' ? v : String(v == null ? '' : v).slice(0, 400); });
        rs.push(o); ids.add(o.id); sigs.add(sig(o)); added++;
    });
    if (added) save(target.records, rs);
    const all = load(target.players, {});
    const originals = old ? load(OLD.players, {}) : {};
    const validStageIds = new Set([1, 2, 3, 4, 5, '5A', '5B']);
    const stageOrderKey = v => v === '5A' ? 5.1 : v === '5B' ? 5.2 : +v;
    Object.values(d.players || {}).forEach(p => {
        const code = cleanCode(p && p.code), cls = cleanCode(p && p.cls); if (!code || !cls) return;
        const id = pid(cls, code), existing = all[id] || originals[id];
        const o = all[id] = { ...newPlayer(code, cls), ...existing };
        o.done = [...new Set([...o.done, ...(Array.isArray(p.done) ? p.done : []).filter(n => validStageIds.has(n))])].sort((a, b) => stageOrderKey(a) - stageOrderKey(b));
        Object.entries(p.stars || {}).forEach(([k, v]) => { o.stars[k] = Math.max(o.stars[k] || 0, +v || 0); });
        for (const stage of [1, 2, 3, 4, 5, '5A', '5B']) {
            const count = p.stageAttempts?.[stage];
            if (Number.isSafeInteger(count) && count > 0) {
                o.stageAttempts ||= {};
                o.stageAttempts[stage] = Math.max(o.stageAttempts[stage] || 0, count);
            }
        }
        Object.assign(o.seen, p.seen || {});
        o.unlockedStage = [1, 2, 3, 4].find(id => !o.done.includes(id)) || 5;
        if (!existing && p.heroGender === 'male') o.heroGender = 'male';
    });
    save(target.players, all);
    return added;
};

// gộp NHIỀU tệp JSON từ các máy phòng tin: texts = mảng chuỗi JSON → { added, bad (số tệp không hợp lệ) }
const mergePlayers = (texts) => {
    let added = 0, bad = 0;
    const before = archiveRecords().length;
    (texts || []).forEach(t => { const n = importJSON(t); if (n === null) bad++; else added += n; });
    const archived = archiveRecords().length - before;
    return { added: added - archived, archived, bad, total: records().length };
};
/* ---------- thống kê cho Góc Giáo Viên ---------- */
const parseErrLog = (log) => {
    const o = {};
    String(log || '').split(';').forEach(p => { const m = /^\s*(ERR_[A-Z_]+)\s*:\s*(\d+)\s*$/.exec(p); if (m) o[m[1]] = (o[m[1]] || 0) + (+m[2]); });
    return o;
};
const errorStats = (rs) => {
    rs = rs || studyRecords();
    return ERR_CODES.map(code => { let count = 0, runs = 0; rs.forEach(r => { const n = parseErrLog(r.error_log)[code]; if (n) { count += n; runs++; } }); return { code, count, runs }; });
};
const mean = (rs, k) => { const v = rs.map(r => r[k]).filter(x => x !== '' && x != null && !isNaN(x)).map(Number); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null; };
const overview = (rs) => {
    rs = rs || studyRecords();
    return {
        students: new Set(rs.map(r => r.class_name + '|' + r.student_code)).size, runs: rs.length,
        quiz: mean(rs, 'post_quiz_score'), discovery: mean(rs, 'time_discovery_sec'),
        sent: rs.filter(r => r.synced).length, pending: rs.filter(r => !r.synced).length
    };
};
// Chế độ Trình diễn Hội đồng: mở khoá cả 5 ải trên bản đồ (không đổi dữ liệu học sinh)
let demoActive = false;
const demo = () => demoActive;
const setDemo = (on) => (demoActive = !!on);
// xoá toàn bộ dữ liệu thử nghiệm (bản ghi + hồ sơ HS); giữ nguyên địa chỉ Webhook
const clearData = () => { save(KEY.records, []); save(KEY.players, {}); setRaw(KEY.cur, ''); emit(); };

window.Analytics = {
    GOOGLE_SHEET_WEBHOOK_URL, SHEET_TAB, COLUMNS, login, logout, current, updatePlayer, players, StageRun, Stopwatch,
    STAGE_ORDER, archivePlayers, archiveRecords, exportArchiveCSV, exportArchiveJSON,
    records, studyRecords, pending, webhook, hasWebhook, setWebhook, syncAll, toCSV, exportCSV, exportLegacyCSV, exportJSON, importJSON, mergePlayers,
    ERR_CODES, errorStats, overview, demo, setDemo, clearData,
    storageOk: () => storageOk, onChange: (f) => listeners.push(f)
};
})();
