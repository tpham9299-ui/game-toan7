from base import *
from pathlib import Path
from collections import Counter
import re,unicodedata,hashlib
root=Path(__file__).parent
doc=Path(z.filename.replace('.backup_before_242',''))
out=zipfile.ZipFile(doc)
assert out.testzip() is None
def get(s):return E.fromstring(out.read('word/'+s+'.xml'))
B=get('document').find(w+'body')
def index(s):return next(i for i,p in enumerate(B) if t(p)==s)
c3=index(t(b[355]));ref=index('TÀI LIỆU THAM KHẢO');app=index('PHỤ LỤC 1')
def blocks(s):return [E.tostring(x) for x in s]
assert blocks(B[127:349])==blocks(b[121:343])
assert blocks(B[350:356])==blocks(b[344:350])
assert blocks(B[c3-1:])==blocks(b[354:])
assert B[c3-1].find('.//'+w+'br').get(w+'type')=='page'
assert t(B[c3-2]).endswith('trong Chương 3 tiếp theo.')
assert t(B[349]).endswith('chủ đề, khái quát tiến trình tổ chức dạy học cho cả năm màn chơi (các kế hoạch bài dạy chi tiết theo mẫu hai cột được đặt tại Phụ lục 4) và tổng hợp một số lưu ý sư phạm khi triển khai trên lớp.')
diff=[f for f in z.namelist() if z.read(f)!=out.read(f)]
assert set(diff)=={'word/'+s+'.xml' for s in ('styles','settings','document')}
print('XML bảo toàn các phần ngoài phạm vi. MathType',out.read('word/document.xml').count(b'Equation.DSMT4'),'· media',sum(f.startswith('word/media/') for f in z.namelist()))
print('SHA-256 dự phòng',hashlib.sha256(Path(z.filename).read_bytes()).hexdigest())
words='trí tuệ nhân tạo tạo sinh|trò chơi kỹ thuật số|trò chơi kĩ thuật số|trò chơi toán học|web game|Telemetry|vibe coding|tải nhận thức|chẩn đoán|phân rã|bản đặc tả|cửa sổ ngữ cảnh|mô-đun|trường hợp biên|động cơ toán học|thuật toán xác định|hợp đồng sư phạm|chốt chặn|ánh xạ|giàn giáo|lấp đầy|nội sinh|hậu kiểm|chúng tôi|ti vi|Đột kích cả lớp|lõi Golem'
extra=[E.fromstring(out.read(f)) for f in out.namelist() if re.match(r'word/(header|footer|endnotes|footnotes|comments)\d*\.xml$',f)]
txt='\n'.join(t(p) for el in B[:ref]+B[app:]+extra for p in el.iter(w+'p'))
txt=unicodedata.normalize('NFC',re.sub('[ \t\u00a0]+',' ',txt))
hits=re.findall(r'(?<!\w)(?:'+words+r')(?!\w)',txt,re.I)
print('Thuật ngữ lệch ngoài tài liệu tham khảo',len(hits),Counter(hits))
print('Ký tự thô 2.4–2.5',len(re.findall(r'["^$*]',''.join(map(t,B[348:c3])))))
book={x.get(w+'name'):int(x.get(w+'id')) for x in B.iter(w+'bookmarkStart')}
assert len(book)==len(set(book.values()))==len(list(B.iter(w+'bookmarkStart')))
assert all(x.get(w+'name') in book for x in b.iter(w+'bookmarkStart'))
assert all(x in book for x in ['_Toc248267160','_Toc248267161','_Toc248267124'])
def val(p):return list(p.iter(w+'t'))[-1].text
lst=B[112:127]+B[129:136]
for p in lst:
 instr=next(p.iter(w+'instrText')).text.split()
 assert instr[0]=='PAGEREF' and instr[1] in book and val(p).isdigit()
print('PAGEREF bảng và hình',len(lst),'· số trang 1',sum(val(p)=='1' for p in lst))
print('Bảng 2.7–2.12',*[val(p) for p in B[121:127]])
print('2.4.2 / 2.4.3 / 2.5 / Chương 3',*[val(p) for p in B[90:94]])
def read(f):return (root/f).read_text(encoding='utf-8-sig').splitlines()
ps=read('prose.txt');ls=read('tables.txt')
for p in ps:assert sum(t(a)==p for a in B[357:c3])==1
for k in range(6):
 n=k+7;name=f'SGU_Bang2_{n}';assert book[name]==79+k
 i=index(f'Bảng 2.{n}. '+ls[k*5])
 assert t(B[121+k])==t(B[i])+val(B[121+k])
 assert next(B[121+k].iter(w+'instrText')).text.split()[1]==name
 assert B[i].find('.//'+w+'keepNext') is not None and B[i].find('.//'+w+'br') is None
 tbl=B[i+1]
 assert [q.get(w+'w') for q in tbl[1]]==['1700','2600','2287','2200']
 assert tbl[0].find(w+'tblW').get(w+'w')=='8787'
 assert tbl[0].find(w+'tblLayout').get(w+'type')=='fixed'
 for key,num in [('cantSplit',5),('tr',5),('tc',20),('tblHeader',1),('keepNext',4),('shd',0)]:assert len(list(tbl.iter(w+key)))==num
 for row,txt in zip(tbl[3:],ls[k*5+1:k*5+5],strict=True):
  assert '|'.join(t(x) for x in row.iter(w+'tc'))==txt.replace('*','')
assert get('settings').find(w+'updateFields').get(w+'val')=='true'
print('Đạt kiểm tra 9 đoạn, 6 bảng, 30 hàng cantSplit, 6 tên bảng keepNext, ngắt trang trước Chương 3, updateFields.')
print('TOC1, TOC3',*[p.find(w+'pPr/'+w+'spacing').get(w+'after') for p in get('styles') if p.get(w+'styleId') in ['TOC1','TOC3']])
