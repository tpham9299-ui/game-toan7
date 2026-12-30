# Đối chiếu dữ liệu học tập với Chương 2

Phạm vi gồm bản V3 khởi chạy từ [index.html](index.html), năm màn dùng chung [dữ liệu màn](js/stages-data.js), [bộ sinh đề](js/problem-gen.js), [cơ chế tương tác](js/stage-mechanics.js), [bộ phân loại toán học](js/math-engine.js), [điều phối pha và Góc Giáo viên](js/app.js) và [bộ ghi dữ liệu](js/analytics-engine.js). Bản V2 độc lập chỉ dùng để tham khảo.

Mỗi màn, trang Sổ tay và giá trị `stage_id` cùng dùng một số theo Chương VII, Toán 7 tập hai (Kết nối tri thức với cuộc sống).

| Màn | Bài | Nội dung | Thủ lĩnh |
|---|---|---|---|
| 1 | 24 | Biểu thức đại số và tính giá trị | Golem Đá Cổ Ngữ |
| 2 | 25 | Đơn thức, đa thức một biến, thu gọn và bậc | Pháp Sư Hỗn Loạn |
| 3 | 25 | Nghiệm của đa thức một biến | Đại Ma Vương Zero |
| 4 | 26 | Cộng, trừ đa thức một biến và quy tắc dấu ngoặc | Kỵ Sĩ Gương Đảo Chiều |
| 5 | 27, 28 | Nhân rồi chia đa thức một biến | Thủ Lĩnh Lò Luyện Giả Kim |

## 1. Mười bốn cột theo đúng thứ tự xuất

Bản trước đã xuất 14 cột và đã có BOM. Có 13 tên trùng với chuẩn. Không có trường nào luôn bằng 0 hoặc luôn rỗng khi hoàn thành đúng luồng. Trường có thể trống dù có thao tác sai là `error_log` nếu không nhận diện được mã. Số 0 ở các biến đếm, điểm và thời gian làm tròn có thể là giá trị hợp lệ.

| STT | Cột | Trước sửa | Sau sửa |
|---:|---|---|---|
| 1 | `student_code` | Cột 2, lấy từ hồ sơ | Cột 1, mã học sinh |
| 2 | `class_name` | Cột 3, lấy từ hồ sơ | Cột 2, tên lớp |
| 3 | `stage_id` | Cột 4 | Cột 3, từ 1 đến 5 |
| 4 | `timestamp` | Cột 1 | Cột 4, ISO 8601 UTC khi gửi khảo sát |
| 5 | `time_discovery_sec` | Kết thúc sau khi phát biểu đúng ở Pha 2 | Bắt đầu Pha 1 đến khi giải xong bài cuối Pha 1, trước hiệu ứng chuyển pha |
| 6 | `time_total_stage_sec` | Dừng ngay khi vào Pha 4 | Từ đầu Pha 1 đến khi mở hậu kiểm sau Sổ tay, bao gồm Pha 4 |
| 7 | `attempts_wrong` | Thiếu lần phát biểu sai và một số thao tác chỉ hiện thông báo | Đếm mỗi thao tác sai được đánh giá trong màn, bao gồm lần nộp sai Pha 2, cả khi chưa xác định được mã |
| 8 | `error_log` | Chỉ có mã phát sinh, có thể trống | Đủ 6 cặp `MÃ:số lần`, cách nhau bằng dấu chấm phẩy, có cả số 0 |
| 9 | `hints_used` | Tối đa một lần mỗi bài, cộng thêm mở Bảng tính | Mỗi lần bấm Gợi ý khi đang giải bài, tách Bảng tính |
| 10 | `formulation_first_try` | 1 hoặc 0 | Boolean `true` hoặc `false` theo lần bấm Phát biểu đầu tiên, làm lại không ghi đè |
| 11 | `post_quiz_score` | 3 câu, 0–3 | Giữ hai vị trí câu đầu trong đề mẫu và bộ sinh đề, mỗi câu 1 điểm, 0–2 |
| 12 | `post_quiz_time_sec` | Giây làm 3 câu | Từ lúc hiển thị 2 câu đến Nộp bài hợp lệ, loại trừ thời gian khảo sát |
| 13 | `self_understanding` | Likert 1–5 | Giữ nguyên, bắt buộc chọn |
| 14 | `engagement` | Tên `engagement_rating` | Đổi tên, giữ Likert 1–5, bắt buộc chọn |

Đồng hồ giữ cách đo cũ theo giây làm tròn và tạm dừng khi tab bị ẩn. Pha 4 chỉ đọc và ghi sổ. Điểm hậu kiểm đo riêng, các đáp án sai ở hậu kiểm không tăng số lần thử sai trong màn. Một lần nộp phát biểu sai nhiều ô tính một lần thử và lấy mã đầu tiên khớp với phương án nhiễu đã xác định. Thao tác bỏ trống chưa tạo câu trả lời và việc thử ngọc bắt buộc để kết luận vô nghiệm không bị tính sai.

## 2. Đối chiếu tình huống sai

Cả sáu mã đều đã được khai báo. Bản trước đã chuyển các lựa chọn phản biện sai có mã qua `pickStatement → wrongHit → logWrong`. Mã còn thiếu ở một số nhánh nhập số, gộp thẻ, xét bậc, phép chia và phát biểu. Các ví dụ sau minh họa cách ghi sau sửa.

| Mã | Pha 1 Hành động | Pha 3 Hợp thức hóa |
|---|---|---|
| `ERR_COMBINE_UNLIKE` | Màn 1 gộp hằng số vào hệ số của x, Màn 2 và 4 ghép hai thẻ khác bậc | Màn 1 đồng ý với phép gộp sai của Golem, hoặc ghép kết quả khác bậc khi kiểm chứng |
| `ERR_ADD_EXPONENT` | Màn 2 và 4 cộng cả số mũ khi gộp hai hạng tử đồng dạng | Màn 2 chọn lập luận 3x² + 2x² = 5x⁴ |
| `ERR_UNSIMPLIFIED_DEGREE` | Không suy diễn lỗi bậc từ việc chưa gộp xong thẻ trong lúc khám phá | Màn 2 xét bậc trước khi triệt tiêu hoặc trả lời sai bậc, Màn 5 dừng chia khi bậc dư còn quá cao |
| `ERR_SIGN_FLIP` | Màn 1 sai dấu khi thay số, Màn 2 và 4 sai dấu khi gộp, Màn 4 quên đảo dấu, Màn 5 sai dấu tích | Màn 1 sai dấu khi bình phương số âm, Màn 4 giữ dấu sau ngoặc trừ, Màn 5 sai dấu thương hoặc dư |
| `ERR_MISSING_CROSS_TERM` | Màn 5 bỏ tích trong bảng diện tích hoặc thiếu hạng tử thương | Màn 5 tán thành phép nhân thiếu tích chéo, ghép thiếu hạng tử hoặc bỏ phần dư |
| `ERR_WRONG_ROOT` | Màn 3 nạp giá trị không làm đa thức bằng 0 trong bài có nghiệm | Màn 3 nhầm P(0) với nghiệm, bỏ sót nghiệm hoặc nhận sai đa thức vô nghiệm |

Màn 2 dùng một phương án sai nêu rõ phép cộng số mũ để phân biệt với lỗi xét bậc. Chọn x = 0 hoặc 1 khiến hai vế của đẳng thức sai tình cờ bằng nhau chỉ cho biết học sinh chưa tìm được phản ví dụ. Lượt đó tăng `attempts_wrong` và không gán mã đại số. Màn 5 không gán lỗi cộng số mũ khi học sinh tính sai số mũ trong một phép nhân đơn thức, vì quy tắc nhân cùng cơ số yêu cầu cộng số mũ.

## 3. Lưu và xuất dữ liệu

- Mỗi lượt thường được lưu sau khi nộp đủ hai mức Likert. Demo và lượt bỏ dở không tạo dòng nghiên cứu.
- Mở trực tiếp `index.html` qua `file://`, vào Góc Giáo viên, nhập PIN `2026` và bấm **Xuất CSV (Excel/SPSS)**. Tệp dùng UTF-8 BOM, dấu phẩy và CRLF. Nếu Excel tự dùng dấu chấm phẩy theo thiết lập vùng, nhập từ CSV với dấu phẩy và đặt cột mã học sinh là văn bản để giữ số 0 đầu.
- CSV Chương 2 chứa toàn bộ lượt theo chuẩn mới. Bảng chi tiết hiển thị tối đa 300 lượt gần nhất. Cột trung bình phát biểu đúng ngay là tỷ lệ từ 0 đến 1.
- Hành trình mới lưu trong các khóa `dcds3_vii_*`. Hồ sơ, huy hiệu, điểm lớp và địa chỉ đồng bộ được tách theo thứ tự màn. Khi cần đồng bộ, cấu hình một bảng tính riêng cho Chương VII.
- Trong Góc Giáo viên, mục **Kho dữ liệu trước khi đổi thứ tự màn** cho phép xuất CSV riêng theo số màn gốc hoặc xuất JSON kho cũ. Thao tác xóa dữ liệu thử nghiệm hiện tại giữ nguyên kho này. Các lượt dùng thang 0–3 có nút **Xuất CSV thang điểm cũ** riêng.
- Tệp JSON hiện tại có trường `stageOrder` bằng `kt7-vii`. Khi gộp, tệp V3 thiếu trường này hoặc ghi `original` được đưa vào kho cũ. Không có trường phiên bản trong CSV 14 cột.
- Không tự gửi khi nộp bài, mở game hoặc có mạng trở lại. Chỉ đồng bộ Google Sheet khi giáo viên cấu hình và bấm nút. Bảng xếp hạng lớp qua `file://` dùng dữ liệu trên máy. Không triển khai hoặc kiểm thử dịch vụ Google bên ngoài.

## 4. Kết quả kiểm thử

| Kiểm thử | Kết quả |
|---|---|
| [Toán học](tests/verify-math.mjs) | 137 phép kiểm, 0 lỗi, đối chiếu độc lập đáp án của 10 câu mẫu |
| [Sinh đề](tests/verify-problem-gen.mjs) | 100 bộ đề, 200 câu hậu kiểm, 14.229 phép kiểm, 0 lỗi |
| [Hành trình trên Edge](tests/verify-journey-offline.mjs) | Mở trực tiếp qua `file://`, chặn HTTP và HTTPS. Hoàn thành bốn pha, Sổ tay, hậu kiểm và khảo sát theo thứ tự 1 → 2 → 3 → 4 → 5. Nhận chứng nhận sau Màn 5. |
| [Ghi dữ liệu trên Edge](tests/verify-analytics-offline.mjs) | Hồ sơ tạm, chặn HTTP và HTTPS. Thử thao tác Pha 1 và lựa chọn phản biện Pha 3 ở cả 5 màn, ghi nhận đủ 6 mã |
| Màn 2 | Đi qua đủ 4 pha bằng nút và thẻ thật, nộp 2 câu, chọn Likert 4 và 5. Từ chối PIN sai, mở bằng 2026, tải CSV trùng với `Analytics.toCSV()` |
| Các ca kiểm tra điểm riêng | Màn 1 đạt 1/2, Màn 3 đạt 0/2, Màn 4 và 5 đạt 2/2. Cả bốn ghi nhận `true` khi phát biểu đúng ngay lần đầu. Mở Bảng tính ở Màn 5 không tăng gợi ý |
| Sao lưu và đọc lại | Gộp cùng tệp JSON hai lần không trùng dòng. Giữ đúng boolean, mức hứng thú cũ và điểm cũ 3/3, không trộn vào thống kê mới |
| Kho cũ và chế độ khác | Đã kiểm tra xuất CSV riêng, gộp JSON cũ, xóa và khôi phục dữ liệu mới, chủ đề 2P và năm cấp đầu Đột kích lớp. |
| Đọc CSV độc lập | Kiểm tra ba byte đầu `EF BB BF`, dùng bộ đọc CSV của Python xác nhận tiêu đề và dòng dữ liệu đều có 14 trường |

### Dòng dữ liệu mẫu

Tải [CSV mẫu có BOM](tests/artifacts/analytics-sample.csv). Đây là dữ liệu của một lượt mô phỏng, không phải số liệu thực nghiệm học sinh. Thời gian ngắn vì các thao tác được tự động hóa.

```csv
student_code,class_name,stage_id,timestamp,time_discovery_sec,time_total_stage_sec,attempts_wrong,error_log,hints_used,formulation_first_try,post_quiz_score,post_quiz_time_sec,self_understanding,engagement
HS02,7A ĐỀ THỬ,2,2026-12-15T16:49:00.269Z,2,22,7,ERR_COMBINE_UNLIKE:1; ERR_ADD_EXPONENT:2; ERR_UNSIMPLIFIED_DEGREE:3; ERR_SIGN_FLIP:0; ERR_MISSING_CROSS_TERM:0; ERR_WRONG_ROOT:0,2,false,2,2,4,5
```

Bảy lần sai gồm ghép thẻ khác bậc, cộng số mũ khi gộp thẻ, phát biểu sai về bậc, chọn hai lập luận sai của Thủ lĩnh, chọn x = 0 chưa bác bỏ được đẳng thức và chọn bậc trước khi thu gọn. Tổng sáu bộ đếm là 6 vì lựa chọn x = 0 không đủ để kết luận mắc mã lỗi cụ thể.

### Giới hạn xác minh

Kiểm tra dữ liệu xuất từ Edge ngoại tuyến. Chưa mở tệp trong ứng dụng Excel hay SPSS.

## 5. Các tệp cập nhật cho Chương VII

| Nhóm | Tệp |
|---|---|
| Thứ tự, đề, lời thoại, Sổ tay và phần thưởng | `js/stages-data.js`, `js/problem-gen.js`, `js/story-data.js`, `js/app.js`, `js/rewards.js` |
| Cảnh, chuyển màn và hiệu ứng theo thủ lĩnh | `js/battle-25d.js`, `js/cutscene.js`, `js/transitions.js` |
| Đấu trường, Đột kích và dữ liệu | `js/duel-2p.js`, `js/class-raid.js`, `js/analytics-engine.js` |
| Chỉ cập nhật chú thích | `js/art25.js`, `js/svg-art.js`, `js/vfx-skills.js`, `js/math-engine.js`, `js/stage-mechanics.js`, `css/arena-3d.css`, `css/astral.css`, `css/bright-25d.css`, `css/slate-hud.css`, `css/theme.css` |
| Kiểm thử trong `tests/` | `verify-math.mjs`, `verify-problem-gen.mjs`, `verify-journey-offline.mjs`, `verify-analytics-offline.mjs` |
| Tài liệu và hình | `CLAUDE.md`, `doi-chieu-chuong-2.md`, [bản xem trước 7 hình](hinh_luan_van_chuong_2/xem_truoc_7_hinh.html), `kich_ban/chup.cjs`, `kich_ban/ve.py` và ảnh chụp gốc kèm tọa độ trong `kich_ban/anh_goc/` |

Hình 2.1, 2.3 và 2.4 giữ nguyên. Hình 2.2 được chụp lại ở Màn 5, khung (d) mở Trang 5. Hình 2.5–2.7 giữ nguyên nội dung PNG vì không có số màn cũ trong ảnh. Tên tệp và tiêu đề xem trước đã đổi theo thứ tự Zero, Kỵ Sĩ, Thủ Lĩnh. Bản in thử gồm 7 trang A4.
