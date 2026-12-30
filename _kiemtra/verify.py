from readback import *
from doi_chieu import meta,show
import hashlib,os,csv,socket
from collections import Counter
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest().upper()
def canon(s):return re.sub(r'[\s·⋅.]','',s)
def check(file):
 report=['KIỂM TRA LUẬN VĂN · '+dst.name,'Bản sao lưu · '+src.name,'SHA-256 bản sao lưu · '+digest(src),'SHA-256 bản mới · '+digest(file),'']
 with ZipFile(file) as w:
  assert w.testzip() is None
  for n in w.namelist():
   if n.endswith(('.xml','.rels')):E.fromstring(w.read(n))
   if n!=dd and not n.endswith('.png'):assert z.read(n)==w.read(n),n
  doc=E.fromstring(w.read(dd));pp=restored(doc);body2=get(doc,'w:body');blocks=list(body2)
  assert len(list(doc.iter(q('drawing'))))==7
  for n,i in enumerate([275,279,285,291,299,305,312],1):
   p=pp[i-1];cap=pp[i];assert blocks[blocks.index(p)+1] is cap and txt(cap).startswith(f'Hình 2.{n}.')
   key='word/'+rels[get(p,'.//a:blip').get(q('r:embed'))]
   f=out/f'Hinh_2_{n}.png';assert w.read(key)==f.read_bytes() and z.read(key)!=w.read(key)
   a,h=Image.open(f).size
   assert get(p,'w:pPr/w:keepNext').get(q('val'))=='true' and get(p,'w:pPr/w:jc').get(q('val'))=='center'
   for dim in [get(p,'.//wp:extent'),get(p,'.//a:xfrm/a:ext')]:
    cx=int(dim.get('cx'));assert 5400000<=cx<=5580000 and int(dim.get('cy'))==int(cx*h/a)
   report.append(f'{f.relative_to(out.parent)} · {a} × {h} px · {cx/360000:g} cm · căn giữa, đúng tỷ lệ, gắn chú thích')
  assert Counter(xml(x) for x in d.iter(q('object')))==Counter(xml(x) for x in doc.iter(q('object')))
  assert len(list(doc.iter(q('o:OLEObject'))))==198
  before,after=[len(list(x.iter(q('m:oMath')))) for x in (d,doc)]
  assert after>=before
  assert [xml(v) for v in d.iter(q('sectPr'))]==[xml(v) for v in doc.iter(q('sectPr'))]
  assert all(txt(pp[i])==txt(b[i]) for i in [*range(225,239),*range(344,399),568,694,695])
  assert all(xml(b[i])==xml(pp[i]) for i in range(364,398))
  assert all(not txt(x) for x in blocks[blocks.index(pp[340])+1:blocks.index(pp[345])] if sty(x) not in ['Heading2','Heading3'])
  for i in [368,374]:
   assert get(pp[i],'w:r[2]/w:rPr/w:i') is not None and get(pp[i],'w:pPr/w:ind').get(q('hanging'))=='720'
  assert txt(pp[374]).startswith('Hà Huy Khoái') and txt(blocks[blocks.index(pp[374])+1]).startswith('Hui, H. B.')
  for i in [399,546,693]:assert sty(pp[i])=='Heading1' and get(pp[i],'w:pPr/w:jc').get(q('val'))=='center'
  for i in [223,238,332,342,352,354]:assert sty(pp[i])=='Heading2'
  h3=[p for p in blocks if sty(p)=='Heading3'];assert len(h3)==23
  assert all(get(r,'w:rPr/w:b') is not None and get(r,'w:rPr/w:i') is not None for p in h3 for r in alln(p,'w:r') if txt(r))
  for i in [257,268,317,324,330,337,432]:
   tbl=next(t for t in blocks if t.tag==q('tbl') and txt(t)==txt(b[i]))
   rows=alln(tbl,'w:tr')
   if i!=257:assert get(rows[0],'w:trPr/w:tblHeader') is not None
   if i==324:assert len(rows)==15 and txt(rows[-1]).startswith('14Mức độ hứng thú học tập')
   if i==317:assert [txt(row)[:5] for row in rows[1:]]==[f'Màn {j}' for j in range(1,6)]
   if i==330:assert [txt(alln(r,'w:tc')[3]) for r in rows[1:]]==['Màn 2Màn 4','Màn 2Màn 4','Màn 2','Màn 4','Màn 5','Màn 3']
   if i!=432:
    for r in rows[1:]:
     for j,c in enumerate(alln(r,'w:tc')):
      for p in alln(c,'w:p'):assert get(p,'w:pPr/w:jc').get(q('val'))==('center' if j==0 or (i==330 and j==3) else 'left')
  assert get(pp[338],'w:r/w:rPr/w:sz').get(q('val'))=='24' and get(pp[338],'w:r/w:rPr/w:i') is not None
  fields=[v.text for v in doc.iter(q('instrText'))]
  assert 'TOC \\o "1-3"' in fields[0] and get(E.fromstring(w.read('word/settings.xml')),'w:updateFields').get(q('val'))=='true'
  links=[v.split()[1] for v in fields if 'PAGEREF SGU_' in v]
  assert len(links)==16 and set(links)=={x.get(q('name')) for x in doc.iter(q('bookmarkStart')) if x.get(q('name')).startswith('SGU_')}
  bad='Telemetry|tải nhận thức|chẩn đoán|phân rã|bản đặc tả|giàn giáo|lấp đầy|hậu kiểm|chúng tôi|V3|2023 – 2026|__TMP_|năm ải chơi|trong 12/2026|Thử :|0 .Ấn chú|và Kiểm tra bằng nhân ngược'.split('|')
  content='\n'.join(txt(p) for p in doc.iter(q('p'))).casefold()
  assert bad[-1] not in txt(doc)
  assert not [x for x in bad[:-1] if x.casefold() in content]
  for n,(a,c) in enumerate([(280,286),(286,292),(292,300),(300,306),(306,314)],1):
   sec=''.join(readback(pp[i]) for i in range(a,c) if pp.get(i) is not None)
   assert sec.startswith(f'2.2.{n}. Màn {n}:') and f'Trang {n}' in sec and f'Hình 2.{n+2}a' in sec and f'Hình 2.{n+2}b' in sec
   claim=re.search('“.*?”',show('r'+str(n))).group()
   assert canon(claim) in canon(sec),(n,claim)
   if n==5:assert all('Hình 2.2'+l in sec for l in 'abcd')
  for i,vals in {282:['Khiên Golem bằng 2 lần x rồi bớt 6','2 · (−6) − 6 = −18'],283:['9−6=3'],288:['5x²−3x+x²+7x−2−2','6x²+4x−4'],289:['4x−1'],294:['5, 1, −4, 0, −6, 3 và −1'],295:['P(−6)=3·(−6)+3=−15≠0'],296:['P(−1)=3·(−1)+3=0'],297:['P(3)=2·3−6=0'],302:['(4x² − 5x + 3) − (−4x² + 5x − 4)','8x²−10x+7'],303:['3x²+5x−5'],308:['2x(3x−3)','6x²−6x','(x²+2x−15):(x+5)','x², −3, −3x, −2, x và −x','(x+5)(x−3) trùng với'],309:['x²+5x+6']}.items():
   assert all(canon(v) in canon(readback(pp[i])) for v in vals),i
  report+=['',f'MathType · 198 → 198, giữ nguyên các đối tượng, tệp nhúng và ảnh WMF.',f'OMML · {before} → {after}. Công thức bổ sung dùng OMML. Lề trang và các section giữ nguyên.',
  'Bảng 2.4 đủ 14 chỉ số. Dòng nguồn Bảng 2.6 nghiêng, căn phải, 12 pt. Đủ 6 bảng lặp tiêu đề theo yêu cầu.',
  'Hà Huy Khoái ngay trước Hui. Hai nhan đề 2020 và 2022 in nghiêng. Giữ nguyên các tài liệu tham khảo.',
  'Đã kiểm tra 23 Heading 3 đậm nghiêng, ba tiêu đề kết chương Heading 2 và ba phụ lục Heading 1.',
  'Đã kiểm tra toàn văn, không còn các cụm cần loại bỏ hoặc mã tạm. Giữ nguyên phần khảo sát và các mục chờ số liệu. Các mục 2.4.2, 2.4.3 và 2.5 chưa có nội dung.',
  'Mục lục 3 cấp, updateFields=true. Đã liên kết 9 tên bảng và 7 tên hình với chú thích, dùng PAGEREF, dấu chấm dẫn và tab phải. Bảng 1.2 và 1.3 liên kết tới tiêu đề hiện có, chưa có số liệu.',
  'Word COM báo 0x80070520. Chưa xuất được PDF và chưa kiểm tra ngắt trang in. Số trang mục lục cũ chưa được xác nhận. Không điền số trang dự đoán.',
  'Mở bằng Microsoft Word, nhấn Ctrl + A rồi F9, chọn cập nhật toàn bộ mục lục. Nhấn Ctrl + A rồi F9 thêm một lần sau khi Word phân trang và lưu tệp.']
 hashes=list(csv.DictReader((root/'hash.csv').read_text().splitlines()[1:]))
 for row in hashes:assert digest(Path(*Path(row['Path']).parts[2:]))==row['Hash']
 with socket.socket() as sock:assert sock.connect_ex(('127.0.0.1',58615))!=0
 report.append(f'Đã dừng máy chủ HTTP. SHA-256 của {len(hashes)} tệp game không đổi.')
 report.extend(['',*(out/'Doi_chieu_anh_va_loi_van.txt').read_text(encoding='utf-8-sig').splitlines()[:26]])
 return '\n'.join(report)
if __name__=='__main__':
 file=root/'ban_sua.docx'
 if '--install' in sys.argv:
  check(file)
  assert digest(dst)==digest(src)=='3DEAE548627F46BA717919E55296F1EF586143C80817CA5272D0FCF2679706BC'
  os.replace(file,dst)
 s=check(dst if '--final' in sys.argv or '--install' in sys.argv else file)
 (out/'Bao_cao_kiem_tra.txt').write_text(s,encoding='utf-8-sig')
 print(s)

