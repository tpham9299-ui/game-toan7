/**
 * ĐẠI CHIẾN ĐẠI SỐ V3 — Đột Kích Cả Lớp / Bảng Vàng (tuỳ chọn)
 * Dán hàm doGet dưới đây vào CÙNG dự án Apps Script đang nhận dữ liệu (doPost) của trò chơi,
 * rồi Triển khai lại (Deploy → Manage deployments → Edit → New version). Không cần đổi URL Webhook.
 * Trò chơi gọi: <WEBHOOK>?action=raid&cls=7A1&callback=__dcdsRaid123  (JSONP, chỉ đọc).
 * Nếu đã có doGet riêng, chỉ cần chép nhánh `if (p.action === 'raid')` vào đầu hàm đó.
 * Hàm CHỈ ĐỌC tab "Data" (14 cột), không ghi, không trả về dữ liệu cá nhân nào ngoài mã học sinh của lớp được hỏi.
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'raid') {
    var cb = String(p.callback || '').replace(/[^\w$.]/g, '');
    var out = raidSummary_(String(p.cls || '').trim().toUpperCase());
    var body = cb ? cb + '(' + JSON.stringify(out) + ');' : JSON.stringify(out);
    return ContentService.createTextOutput(body)
      .setMimeType(cb ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput('OK');
}

function raidSummary_(cls) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Data');
  var res = { damage: 0, plays: 0, students: 0, boards: { persist: [], acc: [], diligent: [] } };
  if (!sh || !cls) return res;
  var rows = sh.getDataRange().getValues(), head = rows.shift().map(String);
  var col = function (n) { return head.indexOf(n); };
  var cC = col('class_name'), cS = col('student_code'), cQ = col('post_quiz_score'), cW = col('attempts_wrong'), cH = col('hints_used');
  var per = {};
  rows.forEach(function (r) {
    if (String(r[cC]).trim().toUpperCase() !== cls) return;
    var q = Number(r[cQ]) || 0, code = String(r[cS]);
    res.damage += 100 + 20 * q + (Number(r[cH]) === 0 ? 30 : 0); res.plays++;
    var s = per[code] || (per[code] = { plays: 0, persist: 0, q: 0 });
    s.plays++; s.q += q; if (Number(r[cW]) > 0) s.persist++;
  });
  var list = Object.keys(per).map(function (c) { return [c, per[c]]; });
  res.students = list.length;
  var top = function (f, unit) {
    return list.map(function (x) { return [x[0], f(x[1])]; }).filter(function (x) { return x[1] > 0; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3).map(function (x) { return [x[0], x[1] + unit]; });
  };
  res.boards.persist = top(function (s) { return s.persist; }, ' ải vượt qua sau khi sửa sai');
  res.boards.acc = top(function (s) { return Math.round(s.q / s.plays / (col('engagement') >= 0 ? 2 : 3) * 100); }, '% câu hậu kiểm đúng');
  res.boards.diligent = top(function (s) { return s.plays; }, ' lượt hoàn thành ải');
  return res;
}
