/* Ba hồi của hành trình giải ấn Đại Số. */
(function () {
'use strict';

const PLACES = {
    1: 'Thung Lũng Tinh Thể',
    2: 'Thư Viện Trên Mây',
    3: 'Đài Thiên Văn Bình Minh',
    4: 'Quảng Trường Gương Nước',
    5: 'Xưởng Giả Kim Khí Cầu'
};
const GEMS = ['Ngọc Biến Số', 'Ngọc Trật Tự', 'Ngọc Nghiệm', 'Ngọc Cân Bằng', 'Ngọc Kiến Tạo'];

const line = (name, text, scene = {}) => ({ name, text, ...scene });
const lumi = (text, scene) => line('Lumi', text, scene);
const boss = (text, scene = {}) => ({ boss: true, cam: 'boss', text, ...scene });
const arrive = (id, text) => line('Người kể chuyện', text, { role: PLACES[id], cam: 'wide', reveal: 1 });
const gem = (id, text) => line('Người kể chuyện', text, { role: GEMS[id - 1], cam: 'constellation' });

const STORY_INTRO = [
    line('Người kể chuyện', 'Hoàng tử Zero từng trông coi Đài Thiên Văn. Tin rằng mọi phép tính nên cho cùng một kết quả, cậu phong ấn năm Viên Ngọc Đại Số và khiến các quy luật trong Học Viện đảo lộn.', { role: 'Hồi I · Tiếng chuông lạc nhịp', bg: 'eclipse' }),
    line('Viện Trưởng', 'Em cầm lấy Quyền trượng Sao Băng. Ta sẽ đánh thức Lumi để cùng em lần theo dấu ngọc qua năm vùng đất, bắt đầu ở Thung Lũng Tinh Thể.', { bg: 'menu' }),
    lumi('Tớ đây! Lỡ quên công thức cũng không sao, mình cứ thử vài con số rồi xem chuyện gì xảy ra nhé.', { bg: 'menu', lumiLevel: 1 })
];

const STAGE_STORY = {
    1: [
        arrive(1, 'Vừa bước vào thung lũng, em nghe phiến đá trên khiên Golem đếm liên hồi. Mỗi lần x đổi, trên khiên lại hiện một số khác.'),
        lumi('Biểu thức khắc trên khiên vẫn thế. Mình thử thay một giá trị của x rồi tính xem số nào sẽ hiện lên nhé.', { cam: 'constellation', reveal: 2 }),
        boss('Ta từng biết cách đọc những con số này. Em giúp ta tìm lại quy luật được không?')
    ],
    2: [
        { ...arrive(2, 'Ngọc Biến Số dẫn em lên Thư Viện Trên Mây. Trước mặt Pháp Sư Hỗn Loạn, các thẻ x², x và hằng số bay lẫn vào nhau.'), act: 'Hồi II · Theo dấu những viên ngọc' },
        lumi('Mình xếp những thẻ cùng phần biến và cùng số mũ vào một nhóm nhé. Sau khi thu gọn, mình mới xem bậc của đa thức.', { cam: 'constellation', reveal: 2 }),
        boss('Ta gọi nhầm tên cả những thẻ mình vừa viết. Em thử sắp chúng lại giúp ta nhé.')
    ],
    3: [
        arrive(3, 'Từ thư viện, em theo ánh Ngọc Trật Tự tới Đài Thiên Văn Bình Minh. Đại Ma Vương Zero đặt Ngọc Nghiệm vào Vòng Xoay Trấn Yểm và khóa nó bằng Ẩn Chú Số 0.'),
        lumi('Mỗi viên ngọc x cho một giá trị P(x). Mình cần tìm giá trị của x làm P(x) bằng 0, đúng chỗ vòng xoay ngừng lại.', { cam: 'constellation', reveal: 2 }),
        boss('Ta đã ép mọi con số phải giống nhau. Nếu em tìm được nghiệm của đa thức này, ta sẽ nghe em nói.')
    ],
    4: [
        arrive(4, 'Theo lời Zero, em đến Quảng Trường Gương Nước. Mặt gương bẻ cong dấu cộng và dấu trừ trong lời nhắn của đội gác.'),
        lumi('Kỵ Sĩ tưởng đồng đội muốn đóng cổng. Cậu nhìn dấu đứng trước ngoặc xem, có khi cả lời nhắn đã đổi nghĩa.', { cam: 'constellation', reveal: 2 }),
        boss('Ta đã tự tay khóa cổng vì lời nhắn đó. Em giúp ta cộng, trừ hai đa thức và kiểm lại từng dấu nhé.')
    ],
    5: [
        arrive(5, 'Cánh cổng đưa em tới Xưởng Giả Kim Khí Cầu. Thủ Lĩnh Lò Luyện Giả Kim thử lắp giáp cho cây cầu về Học Viện, nhưng hai góc giáp cứ hở.'),
        lumi('Bảng Diện Tích 2×2 có bốn ô, mà bản vẽ mới ghi hai tích. Mình điền hai tích chéo rồi dùng phép chia để kiểm tra cạnh nhé.', { cam: 'constellation', reveal: 2 }),
        boss('Ta mải đúc hai miếng lớn mà quên mất các góc. Em giúp ta khép tấm giáp này lại nhé!')
    ]
};

const STAGE_EPILOGUE = {
    1: [
        gem(1, 'Khiên đá đứng yên khi em tính đúng giá trị biểu thức. Golem nhớ lại lời thề canh giữ thung lũng và đặt Ngọc Biến Số vào tay em.'),
        boss('Em đi theo vệt sáng lên Thư Viện Trên Mây nhé. Các đơn thức ở đó vừa bay tung khỏi giá sách.', { cam: 'end' })
    ],
    2: [
        gem(2, 'Các thẻ về đúng nhóm, Pháp Sư nhận ra bậc của đa thức và lấy được Ngọc Trật Tự từ giữa những trang sách.'),
        boss('Em mang viên ngọc tới Đài Thiên Văn Bình Minh nhé. Zero đã khóa vòng xoay ở đó bằng một đa thức.', { cam: 'end' })
    ],
    3: [
        gem(3, 'Vòng xoay dừng đúng lúc P(x) bằng 0. Ẩn chú tan ra và Ngọc Nghiệm rơi vào lòng bàn tay Zero.'),
        boss('Ta hiểu rồi. Chỉ những giá trị làm đa thức bằng 0 mới là nghiệm. Em hãy mang Ngọc Nghiệm đến Quảng Trường Gương Nước giúp Kỵ Sĩ nhé.', { cam: 'end' })
    ],
    4: [
        gem(4, 'Khi từng hạng tử trở về đúng dấu, Kỵ Sĩ đọc lại lời nhắn và nhận ra đồng đội vẫn chờ mình.'),
        boss('Ta sẽ đi xin lỗi các bạn ấy. Em cầm Ngọc Cân Bằng đi, ta mở cổng Xưởng Giả Kim cho em.', { cam: 'end' })
    ],
    5: [
        gem(5, 'Bốn tích vừa khít các ô và phép chia xác nhận cạnh còn thiếu. Thủ Lĩnh gắn miếng giáp cuối, rồi trao Ngọc Kiến Tạo cho em.'),
        lumi('Đủ năm viên ngọc rồi! Cây cầu đã nối lại với Học Viện. Mình cùng qua cầu để đánh thức tiếng chuông nhé.', { cam: 'end' })
    ]
};
const STORY_MID = STAGE_EPILOGUE[3];

const STORY_END = [
    line('Người kể chuyện', 'Năm Viên Ngọc Đại Số hội tụ, chuông vào lớp lại vang đúng nhịp khắp Học Viện. Zero trở về Đài Thiên Văn làm vị hoàng tử đo sao năm nào.', { role: 'Hồi III · Bình minh trở lại', bg: 'dawn' }),
    lumi('Nhìn này, cánh tớ sáng lên rồi! Lần tới vào lớp, cậu kể với các bạn chuyện mình đã thử từng bước nhé.', { bg: 'dawn', lumiLevel: 3 }),
    line('Viện Trưởng', 'Học Viện ghi nhận cả năm màn em đã tự mình vượt qua. Mời em xem Tổng Kết Hành Trình và nhận Chứng Nhận Tốt Nghiệp.', { bg: 'dawn' })
];

window.STORY = { PLACES, GEMS, STORY_INTRO, STORY_MID, STAGE_STORY, STAGE_EPILOGUE, STORY_END };
})();
