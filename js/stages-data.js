/* =====================================================================
   stages-data.js — 5 ải Tình huống dạy học (Brousseau): 4 pha mỗi ải
   Chương VII, Toán 7 tập hai (Kết nối tri thức với cuộc sống).
   id dùng cho tiến độ, Sổ tay và stage_id. contentId giữ cố định bộ hình,
   âm thanh và hạt giống sinh đề khi thay đổi thứ tự học.
   Màn 1 (Bài 24)      Biểu thức đại số và tính giá trị
   Màn 2 (Bài 25)      Đơn thức, đa thức một biến, thu gọn và bậc
   Màn 3 (Bài 25)      Nghiệm của đa thức một biến
   Màn 4 (Bài 26)      Cộng, trừ đa thức một biến và quy tắc dấu ngoặc
   Màn 5 (Bài 27–28)   Nhân rồi chia đa thức một biến
   1 HÀNH ĐỘNG       explore[]     thử thẻ bài, môi trường phản hồi bằng "Gương thử số"
   2 PHÁT BIỂU       formulate     HS tự ghép câu quy luật → lá chắn vỡ lần đầu
   3 HỢP THỨC HÓA    reasoning → claims[] → battle[] → finale[] (nếu có)
   4 THỂ CHẾ HÓA     rule          Giáo sư chốt kiến thức → Sổ tay Ma pháp
   Sau đó: quiz[] 2 câu hậu kiểm độc lập, KHÔNG gợi ý.
   Phiên 2–4 có thể thay bằng cơ chế riêng đăng kí trong stage-mechanics.js.
   LƯU Ý: câu quiz không được trùng bài đã gặp trong explore/battle.
   ===================================================================== */
(function () {
'use strict';
const P = MathEngine.parsePolyStr;
const t = (s) => s.split(' ').map(x => { const p = P(x); return { c: p[p.length - 1], d: p.length - 1 }; });   // "3x^2 -2x 5" → hạng tử
const sum = (s, hand, hint) => ({ type: 'tray', pb: { op: 'sum', terms: t(s) }, hand: t(hand), hint });
const op = (a, o, b, hand, hint) => ({ type: 'tray', pb: { op: o, A: P(a), B: P(b) }, hand: t(hand), hint });
const gem = (p, gems, need, hint) => ({ type: 'gem', poly: P(p), gems, need, hint });
// Màn 3: Vòng Xoay Trấn Yểm (need = số nghiệm cần tìm; 0 = đa thức vô nghiệm, HS tự kết luận)
const seal = (p, gems, need, hint) => ({ type: 'seal', poly: P(p), gems, need, hint });
// Màn 3 Pha 3: chọn nghiệm trong các giá trị cho sẵn / chọn đa thức vô nghiệm
const rootq = (p, opts, need, hint) => ({ type: 'rootpick', poly: P(p), opts, need, hint });
const nonroot = (list, hint) => ({ type: 'rootpick', mode: 'none', polys: list.map(P), hint });
// tính giá trị biểu thức P(x) tại x = a: chọn thẻ số đúng trong opts (mỗi thẻ sai ứng với một cách tính nhầm thường gặp)
const ev = (p, x, opts, hint) => ({ type: 'eval', poly: P(p), x, opts, hint });
// Ải 1: Bàn Đúc Thần Chú. Khiên = a·x + b; hand: số → {v}, thẻ x → {x:1}
const forge = (a, b, say, turns, hand, hint, fixedOpts) => ({ type: 'forge', say, poly: [b, a], turns, fixed: !!fixedOpts, fixedOpts, hand: hand.map(v => v === 'x' ? { x: 1 } : { v }), hint });
// Ải 2: Bàn Hợp Nhất. Kéo thẻ này thả lên thẻ kia
const merge = (s, hint) => ({ type: 'merge', terms: t(s), pb: { op: 'sum', terms: t(s) }, hint });
// Màn 4: Cộng bằng Bàn Hợp Nhất (các hạng tử của cả P và Q); Trừ bằng "Lật Dấu Qua Gương"
const mergeAdd = (a, b, hint) => { const A = P(a), B = P(b); return { type: 'merge', terms: [...MathEngine.polyTerms(A), ...MathEngine.polyTerms(B)], pb: { op: '+', A, B }, hint }; };
const flip = (a, b, hint) => ({ type: 'flip', pb: { op: '-', A: P(a), B: P(b) }, hint });
// Màn 5: Bàn Luyện Diện Tích (lưới ô) và phép chia = tìm cạnh còn thiếu (thương, dư)
const area = (a, b, finals, hint) => ({ type: 'area', pb: { op: '×', A: P(a), B: P(b) }, finals, hint });
const divq = (a, b, o, hint) => ({ type: 'divq', pb: { op: '÷', A: P(a), B: P(b) }, hand: t(o.hand), rem: !!o.rem, rect: !!o.rect, hint });
// tuyên bố sai của Zero: "left = right"; HS chọn x để hai vế lộ ra khác nhau
const claim = (left, right, xs) => ({ kind: 'identity', left, right: P(right), xs });
const reasoning = (text, statements) => ({
    kind: 'reasoning', text, statements,
    guide: '<b>Kiểm tra lập luận của Thủ lĩnh</b> · Chọn nhận xét có lý do đúng.'
});
const lhsSum = (s) => ({ op: 'sum', terms: t(s) });
const lhs = (a, o, b) => ({ op: o, A: P(a), B: P(b) });

const STAGES = [
{
    id: 1, contentId: 1, topic: 'Biểu thức', name: 'Cổng Biểu Thức', place: 'Cổng Nhập Học', title: 'Biểu thức đại số & tính giá trị', mech: 'forge', music: 'p1', symbol: 'x',
    boss: 'Golem Đá Cổ Ngữ', hue: { a: '#2b5c8f', b: '#0c1c38', rim: '#38BDF8', sky1: '#140b36', sky2: '#3a1d6e' },
    mission: 'Lõi phép thuật hiện giá trị của x và nó đổi sau mỗi lượt. Hãy tìm cách phá khiên dù x thay đổi.',
    explore: [
        forge(2, 3, 'Khiên Golem mạnh gấp đôi x, rồi thêm 3.', [3, 5, 7], [2, 3, 4, 5, 'x'],
            'Đã có x = 3 thì tính được khiên. Khi x đổi, thẻ số cũ lệch khiên: thẻ nào biết thay đổi theo x?', [7, 9, 11, 13]),
        forge(3, -1, 'Khiên Golem mạnh gấp ba lần x, rồi bớt 1.', [2, 4, 6], [3, 4, 1, -1, -2, 'x'],
            'Hệ số đứng trước x, hằng số đứng riêng. “Bớt 1” là cộng với số nào?')
    ],
    formulate: {
        text: ['Chữ x trong biểu thức đại số đại diện cho một ', 0, '. Muốn tính giá trị của biểu thức, ta ', 1, ' x bằng số đã cho rồi thực hiện ', 2, '.'],
        answer: ['số', 'thay', 'các phép tính theo thứ tự'],
        extra: ['chữ cái cố định', 'xoá', 'chỉ phép cộng'],
        nudge: 'Golem đổi x từ 3 sang 5 rồi 7 mà bùa 2x + 3 vẫn dùng được. Vậy x là gì, và em làm gì với nó để ra kết quả?'
    },
    reasoning: reasoning('Khi x = -3, giá trị của x² + 2x là -3² + 2·(-3) = -9 - 6 = -15.', [
        { t: 'Đúng, vì bình phương một số âm vẫn là số âm nên (-3)² = -9.', code: MathEngine.ERR.SIGN_FLIP,
            why: 'Thay cả số -3 vào x², ta được (-3)·(-3) = 9. Dấu trừ cũng nằm trong ngoặc.' },
        { t: 'Sai, vì (-3)² = 9 nên giá trị đúng là 9 - 6 = 3.', ok: true },
        { t: 'Sai, vì (-3)² = 9 và 2·(-3) = 6 nên kết quả là 15.', code: MathEngine.ERR.SIGN_FLIP,
            why: 'Tích của một số dương và một số âm là số âm, nên 2·(-3) = -6.' }
    ]),
    claims: [],
    battle: [
        ev('x^2+3x', -4, [-28, -4, 4, 28], 'Thay x = −4 rồi tính: (−4)² bằng bao nhiêu?'),
        ev('4x-x^2', 5, [-5, 0, 5, 15], 'Tính 4x và x² riêng, rồi mới trừ.')
    ],
    // đòn kết liễu: bẫy ERR_COMBINE_UNLIKE, rồi chọn đúng phát biểu quy luật
    finale: [{
        kind: 'trap', text: '2x + 3 = 5x, vì 2 + 3 = 5!', left: P('2x+3'), right: P('5x'), x: 4,
        guide: '<b>Golem tuyên bố điều nhiều người tin.</b> Hãy kiểm chứng bằng một con số trước khi trả lời.',
        statements: [
            { t: 'Chỉ gộp được các hạng tử đồng dạng (cùng chữ, cùng số mũ). 2x và 3 không đồng dạng nên 2x + 3 không thể thành 5x.', ok: true, why: 'Chỉ gộp được các hạng tử đồng dạng. 2x và 3 không đồng dạng nên giữ nguyên 2x + 3.' },
            { t: 'Cộng hệ số của x với hằng số: 2 + 3 = 5 nên 2x + 3 = 5x.', code: 'ERR_COMBINE_UNLIKE', why: 'Hằng số 3 không có chữ x, không thể gộp vào hệ số của x. Chạy thử đã cho 11 ≠ 20.' },
            { t: 'Hai vế của đẳng thức này bằng nhau với mọi giá trị của x.', code: MathEngine.ERR.COMBINE_UNLIKE, why: 'Với x = 4 hai vế đã lệch nhau (11 và 20), nên không thể đúng với mọi x.' },
            { t: 'Giá trị của biểu thức không phụ thuộc vào x.', why: 'Giá trị của 2x + 3 thay đổi khi x thay đổi: x = 4 cho 11, x = 5 cho 13.' }
        ]
    }],
    rule: {
        title: 'Biểu thức đại số & tính giá trị',
        body: ['<b>Biểu thức đại số</b> là biểu thức gồm các số, các chữ (biến) liên kết bởi các phép toán cộng, trừ, nhân, chia, nâng lên lũy thừa.', 'Muốn tính <b>giá trị của biểu thức</b> tại x = a, ta <b>thay x bằng a</b> (số âm đặt trong ngoặc) rồi thực hiện các phép tính theo thứ tự.', 'Giá trị của biểu thức <b>thay đổi</b> khi giá trị của biến thay đổi.'],
        example: 'Tại x = 2: 3x + 5 = 3 · 2 + 5 = 11', trap: '2x + 3 không gộp thành 5x: tại x = 4, 2x + 3 = 11 còn 5x = 20. Và 3x tại x = 2 là 3 · 2 = 6, không phải “32”.'
    },
    quiz: [
        { type: 'number', q: 'Tính giá trị của biểu thức 2x² − 3x + 1 tại x = 3.', a: 10 },
        { type: 'choice', q: 'Giá trị của biểu thức 5 − 2x tại x = −1 là:', o: ['3', '7', '−7', '−3'], a: 1 }
    ]
},
{
    id: 2, contentId: 2, topic: 'Đa thức', name: 'Cổng Đa Thức', place: 'Tháp Hợp Nhất Nguyên Tố', title: 'Đơn thức, đa thức một biến, thu gọn & bậc', mech: 'merge', music: 'p1', symbol: 'P',
    boss: 'Pháp Sư Hỗn Loạn', hue: { a: '#5b3fb0', b: '#150b36', rim: '#C4B5FD', sky1: '#0f0a2e', sky2: '#2e1a6b' },
    mission: 'Sáu thẻ đang bay rời rạc. Kéo một thẻ thả lên thẻ khác, xem thẻ nào gộp được với nhau.',
    explore: [
        merge('3x^2 -2x 5 2x^2 4x -1', 'Thử gộp hai thẻ cùng màu. Thẻ khác màu có chịu gộp không?'),
        merge('4x^3 x^2 -3x^3 2x -x^2 6', 'Hai thẻ cùng bậc mà cộng lại bằng 0 thì thẻ mới thế nào?')
    ],
    formulate: {
      text: ['Đa thức một biến là tổng của những ', 0, ' của cùng một biến. Thu gọn đa thức là ', 1, ' các hạng tử đồng dạng; bậc của đa thức đã thu gọn là số mũ ', 2, ' của biến.'],
      answer: ['đơn thức', 'gộp', 'lớn nhất'],
      extra: ['phân thức', 'nhân', 'nhỏ nhất'],
        mistakes: [[2, 'nhỏ nhất', MathEngine.ERR.UNSIMPLIFIED_DEGREE]],
      nudge: 'Thẻ cùng màu thì gộp được, và số mũ giữ nguyên. Nhìn đa thức 5x² + 2x + 4: số mũ nào lớn nhất?'
    },
    reasoning: reasoning('Đa thức 3x² + 2x² - 5x² + 4x - 1 có bậc là 2 vì có hạng tử 3x².', [
        { t: 'Đúng, vì chỉ cần tìm số mũ lớn nhất trong các hạng tử ban đầu.', code: MathEngine.ERR.UNSIMPLIFIED_DEGREE,
            why: 'Hệ số của x² sau khi thu gọn là 3 + 2 - 5 = 0. Hãy xét các hạng tử còn lại.' },
        { t: 'Sai, vì 3x² + 2x² = 5x⁴ nên đa thức có bậc là 4.', code: MathEngine.ERR.ADD_EXPONENT,
            why: 'Cộng hai hạng tử cùng bậc chỉ cộng hệ số. 3x² + 2x² = 5x², rồi 5x² và -5x² triệt tiêu.' },
        { t: 'Sai, vì phải thu gọn trước: 3x² + 2x² - 5x² = 0, đa thức còn 4x - 1 nên có bậc là 1.', ok: true }
    ]),
    claims: [claim(lhsSum('2x^2 3x^2'), '5x^4', [0, 1, 2, 3])],
    battle: [
        sum('x^3 2x^2 -x 3x^2 4x -5', 'x^3 5x^2 3x -5 5x^4 -3x 4x^2', 'Hạng tử nào không có bạn cùng bậc thì giữ nguyên.')
    ],
    // đòn kết liễu: bẫy ERR_UNSIMPLIFIED_DEGREE (bậc phải xét sau khi thu gọn)
    finale: [{ kind: 'deg', terms: t('2x^3 4x^2 -2x^3 5'), guide: '<b>Pháp Sư tung một đa thức chưa thu gọn.</b> Em trả lời hai câu hỏi về bậc và hệ số cao nhất.' }],
    rule: {
        title: 'Đơn thức, đa thức một biến, thu gọn & bậc',
        body: ['<b>Đơn thức một biến</b> là tích của một số với lũy thừa của biến; <b>đa thức một biến</b> là tổng của những đơn thức của cùng một biến.', 'Hai hạng tử <b>đồng dạng</b> là hai hạng tử có cùng số mũ của biến. Muốn thu gọn, ta <b>cộng các hệ số</b> và <b>giữ nguyên phần biến</b>.', '<b>Bậc</b> của đa thức (khác đa thức không, đã thu gọn) là số mũ lớn nhất của biến.'],
        example: '5x³ + x − 2x³ + 4x − x³ = 2x³ + 5x, đa thức bậc 3', trap: '3x² + 2x không gộp được thành 5x³; 2x² + 3x² = 5x², không phải 5x⁴. Bậc chỉ xét sau khi thu gọn: 2x³ + 4x² − 2x³ + 5 = 4x² + 5 có bậc 2, không phải bậc 3.'
    },
    quiz: [
        { type: 'poly', q: 'Thu gọn: 5x² − 3x + 2x² + 7x', a: '7x^2+4x' },
        { type: 'choice', q: 'Bậc của đa thức 6x⁴ + 2x² − 6x⁴ + x là:', o: ['1', '2', '4', '7'], a: 1 }
    ]
},
{
    id: 3, contentId: 5, topic: 'Nghiệm', name: 'Cổng Nghiệm', place: 'Đài Thiên Văn Bình Minh', title: 'Nghiệm của đa thức một biến', mech: 'seal', music: 'boss', symbol: '0',
    boss: 'Đại Ma Vương Zero', hue: { a: '#4a237a', b: '#0d0620', rim: '#F5C451', sky1: '#12061e', sky2: '#5a1f2e' },
    mission: 'Zero khoá Đồng Hồ bằng Ấn Chú Số 0. Thả Viên Ngọc x vào Vòng Xoay sao cho P(x) về đúng 0 để giải ấn.',
    explore: [
        seal('2x-6', [-3, -2, -1, 0, 1, 2, 3], 1, 'Đừng đoán x = 0 vội: thế vào xem P(0) bằng bao nhiêu. P(x) lớn dần hay nhỏ dần khi x tăng?'),
        seal('x^2-4', [-3, -2, -1, 0, 1, 2, 3], 2, 'Tìm được một viên ngọc rồi, ổ khoá thứ hai đòi một giá trị khác. Đừng quên thử cả số âm.'),
        seal('x^2+1', [-3, -2, -1, 0, 1, 2, 3], 0, 'Thử vài viên ngọc và nhìn dấu của R(x). Có viên nào làm R(x) = 0 không?')
    ],
    formulate: {
        text: ['Nếu tại x = a, đa thức P(x) có giá trị bằng ', 0, ' thì ta nói a là một ', 1, ' của đa thức P(x). Một đa thức (khác đa thức không) có thể có ', 2, '.'],
        answer: ['0', 'nghiệm', '1 nghiệm, nhiều nghiệm hoặc không có nghiệm nào'],
        extra: ['1', 'hệ số', 'đúng một nghiệm'],
        mistakes: [[0, '1', MathEngine.ERR.WRONG_ROOT], [1, 'hệ số', MathEngine.ERR.WRONG_ROOT], [2, 'đúng một nghiệm', MathEngine.ERR.WRONG_ROOT]],
        nudge: 'Viên ngọc nào làm ấn chú về 0 thì được gọi là gì? Còn x² − 4 có hai viên, x² + 1 không có viên nào: vậy số nghiệm có cố định không?'
    },
    reasoning: reasoning('Muốn tìm nghiệm của P(x) = 2x - 6, ta thay x = 0 được P(0) = -6, vậy -6 là nghiệm.', [
        { t: 'Đúng, vì giá trị của đa thức khi thay x = 0 chính là nghiệm của đa thức.', code: MathEngine.ERR.WRONG_ROOT,
            why: 'Thử lại giá trị vừa chọn. P(-6) = 2·(-6) - 6 = -18 khác 0 nên -6 không phải là nghiệm.' },
        { t: 'Sai, vì phải chọn x = 0 làm nghiệm để hạng tử 2x bằng 0.', code: MathEngine.ERR.WRONG_ROOT,
            why: 'Cả đa thức phải bằng 0. Khi x = 0, hạng tử 2x bằng 0 nhưng P(0) vẫn bằng -6.' },
        { t: 'Sai, vì nghiệm là giá trị của x làm P(x) = 0; ở đây P(3) = 2·3 - 6 = 0 nên x = 3 mới là nghiệm.', ok: true }
    ]),
    claims: [],
    battle: [
        rootq('3x+9', [-9, -3, 0, 3, 9], 1, 'Muốn 3x + 9 = 0 thì 3x phải bằng bao nhiêu?'),
        rootq('2x-5', [-5, -2.5, 0, 2.5, 5], 1, 'Nghiệm không nhất thiết là số nguyên. Thử từng giá trị cho sẵn.'),
        rootq('x^2-9', [-9, -3, 0, 3, 9], 2, 'Đa thức bậc hai có thể có hai nghiệm. Đừng quên số âm.'),
        nonroot(['x^2+5', 'x-5', 'x^2-1', '2x'], 'Đa thức vô nghiệm thì không có x nào làm giá trị bằng 0. Thử tìm một nghiệm cho từng đa thức.')
    ],
    rule: {
        title: 'Nghiệm của đa thức một biến',
        body: ['Nếu tại <b>x = a</b> đa thức P(x) có giá trị bằng <b>0</b>, tức <b>P(a) = 0</b>, thì <b>a</b> được gọi là một <b>nghiệm</b> của đa thức P(x).', 'Muốn <b>kiểm tra</b> a có phải nghiệm không: thay x = a vào P(x) rồi tính. Muốn <b>tìm nghiệm</b>: giải P(x) = 0, hoặc thử các giá trị.', 'Một đa thức (khác đa thức không) có thể có <b>một nghiệm, nhiều nghiệm hoặc không có nghiệm nào</b>; số nghiệm không vượt quá bậc của đa thức.'],
        example: '2x − 6 có nghiệm x = 3;  x² − 4 có hai nghiệm x = 2 và x = −2;  x² + 1 không có nghiệm', trap: 'Nghiệm không mặc định là x = 0: với 2x − 6, P(0) = −6 ≠ 0. Và x − 3 = 0 thì x = 3, không phải −3. Đa thức bậc hai không chỉ có một nghiệm: x² − 4 có cả 2 và −2.'
    },
    quiz: [
        { type: 'number', q: 'Tìm nghiệm của đa thức P(x) = 4x − 20.', a: 5 },
        { type: 'choice', q: 'Số nào là nghiệm của Q(x) = x² + x − 6?', o: ['−2', '3', '2', '6'], a: 2 }
    ]
},
{
    id: 4, contentId: 3, topic: 'Cộng, trừ', name: 'Cổng Cộng Trừ', place: 'Đại Sảnh Gương Đảo Chiều', title: 'Cộng, trừ đa thức một biến và quy tắc dấu ngoặc', mech: 'flip', music: 'p1', symbol: '±',
    boss: 'Kỵ Sĩ Gương Đảo Chiều', hue: { a: '#6b3fc0', b: '#170a35', rim: '#A855F7', sky1: '#150a30', sky2: '#3b1a66' },
    mission: 'Hai đa thức bị Kỵ Sĩ Gương nhốt vào hai bên tấm gương. Hãy tìm cách ghép chúng lại sao cho Gương Thử Số không còn lệch.',
    explore: [
        mergeAdd('2x^2+3x-1', 'x^2-x+4', 'Chỉ những thẻ cùng màu mới chịu gộp. Thẻ cùng bậc cộng lại thì số mũ thế nào?'),
        flip('3x^2+2x-1', 'x^2-4x+5', 'Thử x = 2: tính P(2) và Q(2) trước rồi lấy hiệu. Biểu thức em tạo ra có cho cùng kết quả không?')
    ],
    formulate: {
        text: ['Khi bỏ dấu ngoặc có dấu ', 0, ' đứng trước, ta phải ', 1, ' ', 2, ' các hạng tử trong ngoặc; sau đó cộng các hạng tử ', 3, '.'],
        answer: ['−', 'đổi dấu', 'tất cả', 'cùng bậc'],
        extra: ['+', 'giữ nguyên dấu', 'hạng tử đầu', 'khác bậc'],
        mistakes: [[1, 'giữ nguyên dấu', MathEngine.ERR.SIGN_FLIP], [2, 'hạng tử đầu', MathEngine.ERR.SIGN_FLIP], [3, 'khác bậc', MathEngine.ERR.COMBINE_UNLIKE]],
        nudge: 'Hãy nhìn lại Gương Thử Số ở lượt trừ. Thẻ nào trong ngoặc cần lật để hai vế khớp: chỉ một thẻ, hay tất cả?'
    },
    reasoning: reasoning('Bỏ dấu ngoặc ở (4x² + 2x) - (x² - 3x + 5), chỉ cần đổi dấu hạng tử đầu thành 4x² + 2x - x² - 3x + 5.', [
        { t: 'Sai, vì trước ngoặc có dấu trừ nên phải đổi dấu tất cả hạng tử trong ngoặc thành -x² + 3x - 5.', ok: true },
        { t: 'Đúng, vì dấu trừ trước ngoặc chỉ tác động đến x² đứng ngay sau nó.', code: MathEngine.ERR.SIGN_FLIP,
            why: 'Trừ cả đa thức nghĩa là nhân từng hạng tử với -1, kể cả -3x và 5.' },
        { t: 'Sai, vì chỉ các hạng tử chứa x đổi dấu, nên trong ngoặc thành -x² + 3x + 5.', code: MathEngine.ERR.SIGN_FLIP,
            why: 'Hằng số 5 cũng thuộc đa thức bị trừ, nên phải đổi thành -5.' }
    ]),
    claims: [],
    battle: [
        op('x^3+2x-5', '+', '3x^2-x+4', 'x^3 3x^2 x -1 4x^3 3x 9 5x^2', 'Hạng tử nào thiếu bạn cùng bậc thì giữ nguyên. Xếp theo bậc giảm dần cho dễ nhìn.'),
        op('2x^3-x^2+4x-3', '-', '-x^3+3x^2-2x+1', '3x^3 -4x^2 6x -4 x^3 2x^2 2x -2', 'Trừ đi −x³ thì được gì? Đổi dấu cả bốn hạng tử trong ngoặc rồi mới gộp.'),
        op('4x^2-5', '-', '-2x^2+x-3', '6x^2 -x -2 2x^2 x -8', 'Đa thức bị trừ không có hạng tử bậc 1: coi hệ số của nó bằng 0.')
    ],
    rule: {
        title: 'Cộng, trừ đa thức một biến',
        body: ['Dấu “+” trước ngoặc: bỏ ngoặc, <b>giữ nguyên dấu</b> các hạng tử trong ngoặc.', 'Dấu “−” trước ngoặc: bỏ ngoặc và <b>đổi dấu tất cả</b> các hạng tử trong ngoặc.', 'Sau đó <b>nhóm các hạng tử cùng bậc</b> rồi thu gọn (cách viết theo hàng ngang).',
            '<b>Cách đặt theo cột dọc:</b> viết hai đa thức thẳng cột theo từng bậc (bậc khuyết viết 0), rồi cộng hoặc trừ từng cột.<table class="colcalc"><tr><td>3<i class="vx">x</i><sup>2</sup></td><td>+ 2<i class="vx">x</i></td><td>− 1</td></tr><tr><td>− <i class="vx">x</i><sup>2</sup></td><td>+ 4<i class="vx">x</i></td><td>− 5</td><td class="cm">(đã đổi dấu của Q)</td></tr><tr class="sum"><td>2<i class="vx">x</i><sup>2</sup></td><td>+ 6<i class="vx">x</i></td><td>− 6</td></tr></table>'],
        example: '(3x² + 2x − 1) − (x² − 4x + 5) = 3x² + 2x − 1 − x² + 4x − 5 = 2x² + 6x − 6', trap: '5x − (x − 2) = 4x + 2, không phải 4x − 2 (quên đổi dấu số 2). Và x³ + 2x − 5 cộng 3x² − x + 4: hạng tử x³ không gộp với 3x².'
    },
    quiz: [
        { type: 'poly', q: 'Tính: (6x² + x − 3) − (2x² − 4x + 5)', a: '4x^2+5x-8' },
        { type: 'choice', q: 'Bỏ ngoặc −(x³ − 2x + 7) ta được:', o: ['−x³ − 2x + 7', '−x³ + 2x − 7', '−x³ + 2x + 7', 'x³ − 2x − 7'], a: 1 }
    ]
},
{
    id: 5, contentId: 4, topic: 'Nhân, chia', name: 'Cổng Nhân Chia', place: 'Lò Luyện Giả Kim', title: 'Nhân, chia đa thức một biến', mech: 'area', music: 'p1', symbol: '×', sheet: true, sheetName: 'Bảng nháp Giả kim',
    boss: 'Thủ Lĩnh Lò Luyện Giả Kim', hue: { a: '#8f2b5c', b: '#2c0a1e', rim: '#F43F5E', sky1: '#220a20', sky2: '#5c1a3f' },
    mission: 'Mỗi phép tính trên bia là diện tích một tấm đồng chia thành nhiều ô. Hãy tìm diện tích từng ô, hoặc cạnh còn thiếu của tấm đồng.',
    explore: [
        area('2x', '3x+4', ['6x^2+8x', '6x^2+4', '14x^2', '6x^2+8'], 'Tấm đồng cao 2x, rộng 3x + 4 gồm mấy ô? Diện tích mỗi ô bằng cạnh nhân cạnh.'),
        area('x+2', 'x+3', ['x^2+5x+6', 'x^2+6', 'x^2+6x+5', 'x^2+5x'], 'Hình chữ nhật chia thành 4 ô. Có ô nào em chưa đưa vào tổng?'),
        divq('x^2+5x+6', 'x+2', { hand: 'x 3 5x x^2 4 -3 2x', rect: true }, 'Tấm đồng vừa tính có diện tích x² + 5x + 6 và một cạnh là x + 2. Cạnh còn lại là gì? Nhân ngược để kiểm tra.')
    ],
    formulate: {
        text: ['Muốn nhân hai đa thức, ta nhân ', 0, ' của đa thức này với ', 1, ' của đa thức kia (nhân hệ số, ', 2, ' số mũ), rồi ', 3, ' các tích. Phép chia đa thức dừng lại khi ', 4, ' của đa thức dư ', 5, ' bậc của đa thức chia.'],
        answer: ['mỗi hạng tử', 'từng hạng tử', 'cộng', 'cộng lại', 'bậc', 'nhỏ hơn'],
        extra: ['hạng tử đầu', 'nhân', 'hệ số', 'lớn hơn', 'bằng'],
        mistakes: [[0, 'hạng tử đầu', MathEngine.ERR.MISSING_CROSS_TERM], [1, 'hạng tử đầu', MathEngine.ERR.MISSING_CROSS_TERM], [5, 'lớn hơn', MathEngine.ERR.UNSIMPLIFIED_DEGREE], [5, 'bằng', MathEngine.ERR.UNSIMPLIFIED_DEGREE]],
        nudge: 'Hình chữ nhật (x + 2)(x + 3) có 4 ô, mỗi ô là tích hai hạng tử. Còn khi chia xong, phần dư phải “nhỏ” hơn đa thức chia ở điểm nào?'
    },
    reasoning: reasoning('Nhân (x + 2)(x + 3) chỉ cần lấy đầu nhân đầu, cuối nhân cuối là được x² + 6.', [
        { t: 'Đúng, vì chỉ cần nhân các hạng tử cùng bậc ở hai ngoặc với nhau.', code: MathEngine.ERR.MISSING_CROSS_TERM,
            why: 'Mỗi hạng tử ở ngoặc đầu phải nhân với cả hai hạng tử ở ngoặc sau. Có tất cả bốn tích.' },
        { t: 'Sai, vì bỏ sót hai tích chéo 3x và 2x; kết quả đúng là x² + 5x + 6.', ok: true },
        { t: 'Sai, vì còn thiếu x·3 = 3x, nên kết quả là x² + 3x + 6.', code: MathEngine.ERR.MISSING_CROSS_TERM,
            why: 'Em đã tính x·3 nhưng còn thiếu tích 2·x = 2x. Hãy cộng cả hai tích chéo.' }
    ]),
    claims: [],
    battle: [
        op('-3x', '×', '2x^2-x+4', '-6x^3 3x^2 -12x 6x^3 -3x^2 12x -x^2 3x', 'Nhân −3x lần lượt với từng hạng tử trong ngoặc. Chú ý dấu.'),
        op('x-3', '×', '2x+5', '2x^2 -x -15 -6x 5x 15 2x', 'Có 4 tích. Hai tích chéo có cùng bậc thì gộp lại.'),
        op('2x^2-7x+3', '÷', 'x-3', '2x -1 1 -3 x 7x', 'Thương nhân với x − 3 phải ra đúng 2x² − 7x + 3.'),
        divq('2x^2+5x+4', 'x+2', { hand: '2x 1 x 4 2 -2 5x', rem: true }, 'Chia từng bước: hạng tử bậc cao nhất của số bị chia chia cho x. Dừng khi bậc của dư nhỏ hơn bậc của x + 2.')
    ],
    rule: {
        title: 'Nhân, chia đa thức một biến',
        body: ['Nhân đơn thức: nhân hệ số với hệ số, <b>cộng số mũ</b> của biến.', 'Nhân hai đa thức: nhân <b>từng hạng tử</b> của đa thức này với <b>từng hạng tử</b> của đa thức kia rồi cộng các tích (bảng ô diện tích giúp không sót tích chéo).', 'Chia đơn thức: chia hệ số, <b>trừ số mũ</b> của biến. Chia đa thức cho đơn thức: chia <b>từng hạng tử</b> rồi cộng các thương.', 'Chia đa thức cho đa thức: đặt tính, mỗi bước lấy hạng tử <b>bậc cao nhất</b> chia cho hạng tử bậc cao nhất, rồi nhân ngược và trừ.', '<b>Phép chia có dư:</b> A = B · Q + R. Phép chia dừng khi <b>bậc của R nhỏ hơn bậc của B</b>.'],
        example: '(x + 2)(x + 3) = x² + 5x + 6;  (2x² + 5x + 4) : (x + 2) được thương 2x + 1, dư 2', trap: 'Sót tích chéo: (x + 2)(x + 3) không phải x² + 6. Chia chưa dừng đúng lúc: thương 2x, dư x + 4 chưa xong vì bậc của dư (1) chưa nhỏ hơn bậc của x + 2 (1).'
    },
    quiz: [
        { type: 'poly', q: 'Tính: (x + 5)(x − 2)', a: 'x^2+3x-10' },
        { type: 'choice', q: 'Thương của phép chia (x² + 7x + 10) : (x + 5) là:', o: ['x + 5', 'x − 2', 'x + 2', 'x + 10'], a: 2 }
    ]
}];

// Chặng 5A (Bài 27 – Phép nhân đa thức) & Chặng 5B (Bài 28 – Phép chia đa thức):
// tách độc lập để giáo viên dạy ở 2 tuần khác nhau, mỗi chặng đủ 4 pha + 2 câu hậu kiểm riêng (stage_id: "5A", "5B").
const STAGE_5A = {
    id: '5A', stageNum: 5, contentId: 4, topic: 'Nhân đa thức', shortTopic: 'Bài 27 – Phép nhân',
    name: 'Cổng Nhân Đa Thức (5A)', place: 'Lò Luyện Giả Kim', title: 'Nhân đa thức một biến',
    mech: 'area', music: 'p1', symbol: '×', sheet: true, sheetName: 'Bảng nháp Giả kim',
    boss: 'Thủ Lĩnh Lò Luyện Giả Kim', hue: { a: '#8f2b5c', b: '#2c0a1e', rim: '#F43F5E', sky1: '#220a20', sky2: '#5c1a3f' },
    mission: 'Mỗi phép nhân trên bia là diện tích một tấm đồng chia thành nhiều ô. Hãy tìm diện tích từng ô rồi cộng lại.',
    explore: [
        area('2x', '3x+4', ['6x^2+8x', '6x^2+4', '14x^2', '6x^2+8'], 'Tấm đồng cao 2x, rộng 3x + 4 gồm mấy ô? Diện tích mỗi ô bằng cạnh nhân cạnh.'),
        area('x+2', 'x+3', ['x^2+5x+6', 'x^2+6', 'x^2+6x+5', 'x^2+5x'], 'Hình chữ nhật chia thành 4 ô. Có ô nào em chưa đưa vào tổng?')
    ],
    formulate: {
        text: ['Muốn nhân hai đa thức, ta nhân ', 0, ' của đa thức này với ', 1, ' của đa thức kia (nhân hệ số, ', 2, ' số mũ), rồi ', 3, ' các tích lại với nhau.'],
        answer: ['mỗi hạng tử', 'từng hạng tử', 'cộng', 'cộng lại'],
        extra: ['hạng tử đầu', 'nhân', 'trừ'],
        mistakes: [
            [0, 'hạng tử đầu', MathEngine.ERR.MISSING_CROSS_TERM],
            [1, 'hạng tử đầu', MathEngine.ERR.MISSING_CROSS_TERM],
            [2, 'nhân', MathEngine.ERR.ADD_EXPONENT]
        ],
        nudge: 'Hình chữ nhật (x + 2)(x + 3) có 4 ô, mỗi ô là tích của hai hạng tử. Khi nhân hai đơn thức cùng biến x, số mũ thay đổi thế nào?'
    },
    reasoning: reasoning('Nhân (x + 2)(x + 3) chỉ cần lấy đầu nhân đầu, cuối nhân cuối là được x² + 6.', [
        { t: 'Đúng, vì chỉ cần nhân các hạng tử cùng bậc ở hai ngoặc với nhau.', code: MathEngine.ERR.MISSING_CROSS_TERM,
            why: 'Mỗi hạng tử ở ngoặc đầu phải nhân với cả hai hạng tử ở ngoặc sau. Có tất cả bốn tích.' },
        { t: 'Sai, vì bỏ sót hai tích chéo 3x và 2x; kết quả đúng là x² + 5x + 6.', ok: true },
        { t: 'Sai, vì còn thiếu x·3 = 3x, nên kết quả là x² + 3x + 6.', code: MathEngine.ERR.MISSING_CROSS_TERM,
            why: 'Em đã tính x·3 nhưng còn thiếu tích 2·x = 2x. Hãy cộng cả hai tích chéo.' }
    ]),
    claims: [],
    battle: [
        op('-3x', '×', '2x^2-x+4', '-6x^3 3x^2 -12x 6x^3 -3x^2 12x -x^2 3x', 'Nhân −3x lần lượt với từng hạng tử trong ngoặc. Chú ý dấu.'),
        op('x-3', '×', '2x+5', '2x^2 -x -15 -6x 5x 15 2x', 'Có 4 tích. Hai tích chéo có cùng bậc thì gộp lại.')
    ],
    rule: {
        title: 'Nhân đa thức một biến (Bài 27)',
        body: [
            '<b>Nhân đơn thức với đơn thức:</b> nhân hệ số với hệ số, <b>cộng số mũ</b> của biến.',
            '<b>Nhân đơn thức với đa thức:</b> nhân đơn thức với <b>từng hạng tử</b> của đa thức rồi cộng các tích.',
            '<b>Nhân hai đa thức:</b> nhân <b>mỗi hạng tử</b> của đa thức này với <b>từng hạng tử</b> của đa thức kia rồi cộng các tích (lưới ô diện tích giúp không sót tích chéo).'
        ],
        example: '2x(3x + 4) = 6x² + 8x;  (x + 2)(x + 3) = x² + 5x + 6',
        trap: 'Sót tích chéo: (x + 2)(x + 3) không phải x² + 6. Chú ý dấu khi nhân với đơn thức có hệ số âm.'
    },
    quiz: [
        { type: 'poly', q: 'Tính: (x + 5)(x − 2)', a: 'x^2+3x-10' },
        { type: 'choice', q: 'Kết quả của phép nhân −2x(3x − 4) là:', o: ['−6x² − 8x', '−6x² + 8x', '6x² − 8x', '−6x + 8'], a: 1 }
    ]
};

const STAGE_5B = {
    id: '5B', stageNum: 5, contentId: 4, topic: 'Chia đa thức', shortTopic: 'Bài 28 – Phép chia',
    name: 'Cổng Chia Đa Thức (5B)', place: 'Lò Luyện Giả Kim', title: 'Chia đa thức một biến',
    mech: 'area', music: 'p1', symbol: '÷', sheet: true, sheetName: 'Bảng nháp Giả kim',
    boss: 'Thủ Lĩnh Lò Luyện Giả Kim', hue: { a: '#8f2b5c', b: '#2c0a1e', rim: '#F43F5E', sky1: '#220a20', sky2: '#5c1a3f' },
    mission: 'Kế thừa kết quả lưới diện tích từ Chặng 5A: đã biết diện tích tấm đồng và một cạnh, hãy tìm cạnh còn thiếu (thương) và phần dư nếu chia không hết.',
    explore: [
        divq('x^2+5x+6', 'x+2', { hand: 'x 3 5x x^2 4 -3 2x', rect: true }, 'Kế thừa kết quả lưới diện tích từ Chặng 5A: tấm đồng có diện tích x² + 5x + 6 và một cạnh là x + 2. Cạnh còn lại là gì? Nhân ngược để kiểm tra.'),
        divq('2x^2+5x+4', 'x+2', { hand: '2x 1 x 4 2 -2 5x', rem: true }, 'Chia từng bước: lấy hạng tử bậc cao nhất của số bị chia chia cho x. Dừng khi bậc của phần dư nhỏ hơn bậc của x + 2.')
    ],
    formulate: {
        text: ['Khi chia đa thức A cho đa thức B (B ≠ 0), ta có A = B · Q + R với Q là ', 0, ', R là ', 1, '. Phép chia dừng lại khi R = 0 hoặc ', 2, ' của đa thức dư ', 3, ' bậc của đa thức chia.'],
        answer: ['thương', 'đa thức dư', 'bậc', 'nhỏ hơn'],
        extra: ['tích', 'hệ số', 'lớn hơn', 'bằng'],
        mistakes: [
            [2, 'hệ số', MathEngine.ERR.UNSIMPLIFIED_DEGREE],
            [3, 'lớn hơn', MathEngine.ERR.UNSIMPLIFIED_DEGREE],
            [3, 'bằng', MathEngine.ERR.UNSIMPLIFIED_DEGREE]
        ],
        nudge: 'Nhìn lại hai phép chia vừa làm: khi nào phép chia dừng lại? So sánh bậc của phần dư với bậc của đa thức chia.'
    },
    reasoning: reasoning('Chia (2x² + 5x + 4) cho (x + 2) được thương là 2x và dư là x + 4, đến đây là xong.', [
        { t: 'Đúng, vì đã thực hiện một bước chia và tìm được phần còn lại x + 4.', code: MathEngine.ERR.UNSIMPLIFIED_DEGREE,
            why: 'Đa thức dư x + 4 có bậc 1, bằng bậc của đa thức chia x + 2 nên vẫn chia tiếp được.' },
        { t: 'Sai, vì bậc của dư x + 4 bằng bậc của x + 2 nên phải chia tiếp; kết quả đúng là thương 2x + 1, dư 2.', ok: true },
        { t: 'Sai, vì phép chia đa thức không bao giờ có dư, nên thương phải là 2x + 2.',
            why: 'Thử nhân ngược: (x + 2)(2x + 2) = 2x² + 6x + 4 ≠ 2x² + 5x + 4. Phép chia đa thức có thể có dư khác 0.' }
    ]),
    claims: [],
    battle: [
        op('2x^2-7x+3', '÷', 'x-3', '2x -1 1 -3 x 7x', 'Thương nhân với x − 3 phải ra đúng 2x² − 7x + 3.'),
        divq('3x^2+7x+5', 'x+2', { hand: '3x 1 x 5 3 -1 2x', rem: true }, 'Chia từng bước từ bậc cao nhất. Dừng khi bậc của dư nhỏ hơn bậc của x + 2.')
    ],
    rule: {
        title: 'Chia đa thức một biến (Bài 28)',
        body: [
            '<b>Chia đơn thức:</b> chia hệ số, <b>trừ số mũ</b> của biến. <b>Chia đa thức cho đơn thức:</b> chia từng hạng tử rồi cộng các thương.',
            '<b>Chia đa thức cho đa thức:</b> đặt tính, mỗi bước lấy hạng tử <b>bậc cao nhất</b> chia cho hạng tử bậc cao nhất, rồi nhân ngược và trừ.',
            '<b>Phép chia có dư:</b> A = B · Q + R. Phép chia dừng khi R = 0 hoặc <b>bậc của R nhỏ hơn bậc của B</b>.'
        ],
        example: '(x² + 5x + 6) : (x + 2) = x + 3;  (2x² + 5x + 4) : (x + 2) được thương 2x + 1, dư 2',
        trap: 'Chia chưa dừng đúng lúc: thương 2x, dư x + 4 chưa xong vì bậc của dư (1) chưa nhỏ hơn bậc của x + 2 (1).'
    },
    quiz: [
        { type: 'choice', q: 'Thương của phép chia (x² + 7x + 10) : (x + 5) là:', o: ['x + 5', 'x − 2', 'x + 2', 'x + 10'], a: 2 },
        { type: 'number', q: 'Tìm đa thức dư (một số) của phép chia (2x² + 3x + 5) : (x + 1).', a: 4 }
    ]
};

const STAGE_5_SUBS = [STAGE_5A, STAGE_5B];
const PLAY_STAGES = [STAGES[0], STAGES[1], STAGES[2], STAGES[3], STAGE_5A, STAGE_5B];
const getStage = (id) => PLAY_STAGES.find(s => String(s.id) === String(id)) || STAGES[+id - 1] || null;

// số thẻ ít nhất cần dùng = số hạng tử của kết quả thu gọn
window.STAGES = STAGES;
window.STAGE_5A = STAGE_5A;
window.STAGE_5B = STAGE_5B;
window.STAGE_5_SUBS = STAGE_5_SUBS;
window.PLAY_STAGES = PLAY_STAGES;
window.getStage = getStage;
window.generateStage = (id, studentCode, className, attemptCount) =>
    ProblemGen.generate(getStage(id), studentCode, className, attemptCount);
})();
