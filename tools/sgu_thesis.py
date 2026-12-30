"""Run from the thesis folder. Only document.xml and settings.xml may change."""
import re, sys, zipfile, os, shutil, unicodedata, io, hashlib
from pathlib import Path
from copy import deepcopy as copy
from collections import Counter
from xml.parsers import expat
try:
    from lxml import etree as E
except ImportError:
    import xml.etree.ElementTree as E
from PIL import ImageFont
root=Path(__file__).resolve().parents[1]
os.chdir(root)
name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
target=Path(name+'.docx')
if '--legacy-test' in sys.argv:
    assert '--check' in sys.argv
    target=Path(name+'.backup_before_eq_fix.docx')
backup=Path(name+'.backup.docx')
if not backup.exists() and '--legacy-test' not in sys.argv:
    with target.open('rb') as source,backup.open('xb') as out:shutil.copyfileobj(source,out)
doc='word/document.xml'
settings='word/settings.xml'
src=target.read_bytes()
z=zipfile.ZipFile(io.BytesIO(src))
raw=z.read(doc)
ns=dict(re.findall(r'xmlns:([\w]+)="([^"]+)"',raw[:5000].decode('utf8','ignore')))
for key,value in ns.items():E.register_namespace(key,value)
def q(s):
    a,k=s.split(':') if ':' in s else ('w',s)
    return '{'+ns[a]+'}'+k
def sub(x,k,**a):return E.SubElement(x,q(k),{q(n):str(v) for n,v in a.items()})
def one(x,k):return x.find(q(k))
def ls(x,k):return x.findall(q(k))
def text(x):return ''.join(t.text or '' for t in x.iter(q('t')))
def visible(x):
    return ''.join((t.text or '') if t.tag in (q('t'),q('m:t')) else '◆' if t.tag in (q('object'),q('drawing'),q('tab'),q('br')) else '' for t in x.iter())
def idx(x):return list(body).index(x)
def unique(xs,label):
    l=list(xs)
    assert len(l)==1,(label,len(l))
    return l[0]
def anchor(s):return unique((x for x in ls(body,'p') if s in text(x)),s)
def exact(s):return unique((x for x in ls(body,'p') if text(x)==s),s)
def settext(t,s):
    t.text=s
    if s.strip()!=s:t.set('{http://www.w3.org/XML/1998/namespace}space','preserve')
def replace(p,a,b):
    # Replace only overlapping text slices, leaving fields, runs and anchors in place.
    while a in text(p):
        start=text(p).index(a);end=start+len(a);pos=0
        for t in p.iter(q('t')):
            s=t.text or '';stop=pos+len(s)
            if stop>start and pos<end:
                settext(t,s[:max(start-pos,0)]+(b if pos<=start else '')+s[max(0,end-pos):])
            pos=stop
        if a in b:break
def props(x,k,order):
    def get(name,**a):
        e=one(x,name)
        if e is None:e=sub(x,name)
        e.attrib.update({q(n):str(v) for n,v in a.items()})
        return e
    order=order.split()
    def sort():
        x[:]=sorted(x,key=lambda t:order.index(t.tag.split('}')[-1]) if t.tag.split('}')[-1] in order else 999)
    e=get(k);sort();return e
def pp(p):
    a=one(p,'pPr')
    if a is None:a=E.Element(q('pPr'));p.insert(0,a)
    return a
def pprop(p,k,**a):
    e=props(pp(p),k,'pStyle keepNext keepLines pageBreakBefore widowControl numPr pBdr tabs spacing ind contextualSpacing jc outlineLvl rPr sectPr')
    for n,v in a.items():e.set(q(n),str(v))
    return e
def space(p,before,after):
    pprop(p,'spacing',before=before,after=after,line=360,lineRule='auto')
def font(r,bold=None,italic=None,face='Times New Roman'):
    rp=one(r,'rPr')
    if rp is None:
        rp=E.Element(q('rPr'));r.insert(1 if one(r,'m:rPr') is not None else 0,rp)
    for k in ['rFonts','sz','szCs']+(['b','bCs'] if bold!=None else [])+(['i','iCs'] if italic!=None else []):
        for x in ls(rp,k):rp.remove(x)
    sub(rp,'rFonts',ascii=face,hAnsi=face,eastAsia=face,cs=face)
    if bold!=None:
        for k in ['b','bCs']:sub(rp,k,val=int(bold))
    if italic!=None:
        for k in ['i','iCs']:sub(rp,k,val=int(italic))
    sub(rp,'sz',val=26);sub(rp,'szCs',val=26)
    props(rp,'sz','rStyle rFonts b bCs i iCs caps smallCaps strike dstrike noProof vanish color spacing w kern position sz szCs highlight u shd vertAlign rtl cs lang')
    return r
def run(p,s,b=False,i=False):
    r=font(sub(p,'r'),b,i);settext(sub(r,'t'),s);return r
def fresh(model):
    p=E.Element(q('p'));p.append(copy(pp(model)));return p
def append_once(p,s):
    if s not in text(p):run(p,' '+s)
def blocks(data):
    parser=expat.ParserCreate();starts=[];level=0
    def begin(n,a):
        nonlocal level
        if level==2:starts.append(parser.CurrentByteIndex)
        level+=1
    def end(n):
        nonlocal level
        level-=1
        if n=='w:body':starts.append(parser.CurrentByteIndex)
    parser.StartElementHandler=begin;parser.EndElementHandler=end;parser.Parse(data,True)
    return starts
def serialize(x):return E.tostring(x,encoding='utf-8')
d=E.fromstring(raw);body=one(d,'body')
pos=blocks(raw);assert len(pos)==len(body)+1
old={x:(serialize(x),raw[a:b]) for x,a,b in zip(body,pos,pos[1:])}
def xmlout(x):
    s=serialize(x)
    if x in old and s==old[x][0]:return old[x][1]
    return re.sub(rb' xmlns:[\w]+="[^"]+"',b'',s.split(b'>',1)[0])+b'>'+s.split(b'>',1)[1]
def rows(t):return ls(t,'tr')
def cells(t):return ls(t,'tc')
def row(t,start):return unique((r for r in rows(t) if text(cells(r)[0]).startswith(start)),start)
def tables():
    res={}
    for t in ls(body,'tbl'):
        if len(rows(t))==1:continue
        title=text(body[idx(t)-1]);h=text(rows(t)[0])
        if title=='DANH MỤC CÁC KÝ HIỆU, CÁC CHỮ VIẾT TẮT':key='DM'
        elif h.startswith('STTNhóm sai lầm của học sinh'):key='PL1'
        elif h.startswith('STTKỹ năng nền tảng'):key='PL2'
        else:key=re.match(r'Bảng (\d+\.\d+)\.',title)[1]
        assert key not in res
        res[key]=t
    assert len(res)==16
    return res
T=tables()
start=exact('MỞ ĐẦU');ch2=unique((p for p in ls(body,'p') if text(p).startswith('CHƯƠNG 2.') and idx(p)>idx(start)),'CH2')
refs=exact('TÀI LIỆU THAM KHẢO');pl=exact('PHỤ LỤC 1')
for p in ls(body,'p'):
    if idx(p)<idx(exact('LỜI CẢM ƠN')):continue
    for r in ls(p,'r'):
        for br in ls(r,'br'):
            if br.get(q('type'),'textWrapping')=='textWrapping':r.remove(br)
    for a,b in [
        ('Công ty Trách nhiệm hữu hạn Giáo dục Tấn Thịnh','Công ty Trách nhiệm hữu hạn (TNHH) Giáo dục Tấn Thịnh'),
        ('2022 –2026','2022–2026'),('hệ số cao nhất là  ','hệ số cao nhất là '),
        ('(Phạm Huyền Trang, 2026; Pellas, 2026; Song và cộng sự, 2026)','(Pellas, 2026; Phạm Huyền Trang, 2026; Song và cộng sự, 2026)'),
        ('(Swacha và Gracel, 2025; Nguyễn Chiến Thắng và cộng sự, 2026)','(Nguyễn Chiến Thắng và cộng sự, 2026; Swacha và Gracel, 2025)'),
        ('Về không gian và đối tượng thực nghiệm,','Về không gian, thời gian và đối tượng thực nghiệm,')]:
        replace(p,a,b)
    if text(p).startswith('Bảng 1.1.'):replace(p,' (Bộ Giáo dục và Đào tạo, 2018)','')
    if text(p).startswith(('Bảng 2.1.','Bảng 2.2.')):replace(p,'trí tuệ nhân tạo Claude','trí tuệ nhân tạo')
    if text(p).startswith('[Chèn nguyên bản phiếu khảo sát'):
        replace(p,text(p),'[Bổ sung ảnh chụp giao diện minh họa bổ trợ (nếu cần) và tóm tắt kịch bản tương tác năm màn chơi Đại Chiến Đại Số − Học Viện Phép Thuật.]')
for s in ['tiến trình tình huống dạy học gồm bốn pha liên hoàn','bốn pha của Lý thuyết tình huống dạy học']:
    p=anchor(s)
    if s+' (Brousseau, 1997)' not in text(p):replace(p,s,s+' (Brousseau, 1997)')
p=anchor('Thứ ba, đối với năng lực giao tiếp toán học')
if not text(body[idx(p)+1]).startswith('Thứ tư, đối với năng lực sử dụng'):
    assert text(body[idx(p)+1]).startswith('Cuối cùng, năng lực toán học')
    np=fresh(p);r=copy(one(p,'r'));np.append(r)
    replace(np,text(np),'Thứ tư, đối với năng lực sử dụng công cụ, phương tiện học toán, trò chơi học tập tạo điều kiện để học sinh khai thác các mô hình trực quan số như thẻ hạng tử phân màu, bảng diện tích đa thức hay cơ chế thử nghiệm trực tiếp giá trị của biến như những công cụ hỗ trợ tìm tòi và kiểm chứng kết quả toán học (Bộ Giáo dục và Đào tạo, 2018). Thông qua việc thực hiện thao tác trên môi trường tương tác rồi chuyển sang trình bày biểu thức bằng ký hiệu trên giấy, học sinh từng bước hình thành thói quen sử dụng công cụ công nghệ đúng mục đích và nhận biết rõ vai trò bổ trợ của công cụ đối với tư duy lập luận đại số.')
    body.insert(idx(p)+1,np)
append_once(anchor('Về nội dung, đề tài tập trung'),'Toàn bộ nội dung được đối chiếu và triển khai theo mạch Chương VII sách giáo khoa Toán 7, tập hai thuộc bộ sách Kết nối tri thức với cuộc sống (Hà Huy Khoái và cộng sự, 2022).')
append_once(anchor('Về không gian, thời gian và đối tượng thực nghiệm,'),'Về thời gian, đề tài được thực hiện trong năm học 2026–2027, trong đó khảo sát thực trạng tiền thực nghiệm tiến hành vào tháng 12 năm 2026 và thực nghiệm sư phạm tổ chức trong học kỳ II năm học 2026–2027.')
p=anchor('Bộ Giáo dục và Đào tạo. (2020).')
if not text(body[idx(p)+1]).startswith('Brousseau,'):
    assert text(body[idx(p)+1]).startswith('Bruner,')
    np=fresh(p);run(np,'Brousseau, G. (1997). ')
    run(np,'Theory of didactical situations in mathematics: Didactique des mathématiques, 1970–1990',False,True)
    run(np,' (N. Balacheff, M. Cooper, R. Sutherland, & V. Warfield, Eds. & Trans.). Dordrecht: Kluwer Academic Publishers.')
    body.insert(idx(p)+1,np)
append_once(anchor('Bộ Giáo dục và Đào tạo. (2018).'),'Hà Nội: Bộ Giáo dục và Đào tạo.')
for a,b in [('Miao, F., & Holmes','UNESCO'),('OECD. (2026).','OECD Publishing')]:
    p=anchor(a)
    if 'Paris: ' not in text(p):replace(p,'. '+b+'.','. Paris: '+b+'.')
src2=anchor('Nguồn: Tác giả tổng hợp từ Hà Huy Khoái')
if not text(body[idx(T['1.1'])+1]).startswith('Nguồn:'):
    np=fresh(src2);np.append(copy(one(src2,'r')))
    replace(np,text(np),'Nguồn: Bộ Giáo dục và Đào tạo (2018, tr. 42–43).')
    body.insert(idx(T['1.1'])+1,np)
for p in [src2,body[idx(T['1.1'])+1]]:space(p,60,140)


def mathrun(parent,s,normal=False):
    r=sub(parent,'m:r')
    if normal:sub(sub(r,'m:rPr'),'m:nor')
    font(r,face='Cambria Math')
    settext(sub(r,'m:t'),s)
def math(s):
    x=E.Element(q('m:oMath'))
    if s.startswith(('− ','= ','+ ','· ',': ')):
        mathrun(x,s[:2],True);s=s[2:]
    for a in re.split(r'((?:\(−3\)|3|x)²)',s):
        if a.endswith('²'):
            sup=sub(x,'m:sSup');mathrun(sub(sup,'m:e'),a[:-1]);mathrun(sub(sup,'m:sup'),'2')
        elif a:mathrun(x,a)
    return x
p=anchor('Từ trái sang phải, bảy viên ngọc mang các số')
if not any(visible(o)=='−6' for o in p.iter(q('m:oMath'))):
    r=unique((r for r in ls(p,'r') if text(r).endswith('−')),'minus')
    j=list(p).index(r)+1;assert one(p[j],'object') is not None
    replace(r,'−','');p[j]=math('−6')
def setcell(c,*items):
    for p in ls(c,'p'):c.remove(p)
    p=sub(c,'p')
    for it in items:
        if it is None:p=sub(c,'p')
        elif isinstance(it,str):run(p,it)
        else:p.append(it)
formula={
 (7,2,2):'x = −6|x = 7|x = −2|2x − 6|x² + 2x|x = −3',
 (7,2,3):'(−3)² = 9|−3² = −9',
 (8,2,2):'5x² − 3x + x² + 7x − 2 − 2|6x² + 4x − 4|3x² + 2x² − 5x² + 4x − 1',
 (9,1,1):'x|P(x) = 0',
 (9,2,2):'P(x) = 3x + 3|P(−6) = −15 ≠ 0|P(−1) = 0|P(0) = −6|P(x) = 2x − 6',
 (9,2,3):'x|P(x) = 0|P(0)',
 (9,3,2):'x = …',
 (9,3,3):'P(a) = 0',
 (10,2,2):'(4x² − 5x + 3) − (−4x² + 5x − 4) = 8x² − 10x + 7|(4x² + 2x) − (x² − 3x + 5)',
 (10,3,1):'M − N',
 (10,4,1):'A|B|A + B|C|A − C',
 (10,4,3):'B = (A + B) − A|C = A − (A − C)',
 (11,1,1):'(x + 5)|(x − 3)|x > 3',
 (11,2,2):'2x · (3x − 3) = 6x² − 6x|(x + 5) · (x − 3) = x² + 2x − 15|(x + 2) · (x + 3) = x² + 6',
 (11,2,3):'3x|2x',
 (11,3,1):'(2x − 3) · (x² − 5x + 1)',
 (12,1,1):'(x + 5) · (x − 3) = x² + 2x − 15',
 (12,2,1):'A = B · Q + R',
 (12,2,2):'(x² + 2x − 15) : (x + 5) = x − 3',
 (12,2,3):'A = B · Q + R'}

# Older copies used plain text in the six lesson plans. Convert in reading order.
for (number,activity,col),expressions in formula.items():
    c=cells(row(T[f'2.{number}'],f'Hoạt động {activity}'))[col]
    if any(x.tag in (q('object'),q('m:oMath')) for x in c.iter()):continue
    source=text(c);items=[];at=0
    for expr in expressions.split('|'):
        token={'x':'của x làm cho' if activity==1 else 'giá trị x làm cho','A':'cho đa thức A,','B':'tìm đa thức B biết','C':'và tìm C biết'}.get(expr,expr)
        i=source.index(token,at)+token.index(expr)
        items.extend([source[at:i],math(expr)]);at=i+len(expr)
    setcell(c,*items,source[at:])
def equations(c):
    return [copy(r) for p in ls(c,'p') for r in p if one(r,'object') is not None or r.tag==q('m:oMath')]
c=cells(row(T['2.10'],'Hoạt động 2'))[2]
last=equations(c)[-1] if equations(c)[-1].tag==q('r') else math(formula[10,2,2].split('|')[-1])
setcell(c,'Học sinh hoàn thành bốn pha của Màn 4 (20 đến 22 phút, xem Hình 2.6). Sau lượt cộng, các em thực hiện phép trừ',None,
        math('(4x² − 5x + 3)'),None,math('− (−4x² + 5x − 4)'),None,math('= 8x² − 10x + 7'),None,
        'Các em ghép quy tắc dấu ngoặc và phản biện lỗi chỉ đổi dấu hạng tử đầu ở ',last,'.')
c=cells(row(T['2.12'],'Hoạt động 1'))[1]
setcell(c,'Tiết 2 ôn phép chia đơn thức và đặt câu hỏi ngược từ tích',None,math('(x + 5) · (x − 3)'),None,math('= x² + 2x − 15'),None,'Tiết 3 tăng hệ số tự do của đa thức bị chia để được số dư khác 0.')
c=cells(row(T['2.5'],'5'))
setcell(c[1],'Bỏ sót các tích chéo khi nhân đa thức và nhầm dấu khi chia đa thức một biến')
setcell(c[2],'Chỉ nhân hai hạng tử đầu và hai hạng tử cuối (ví dụ viết ',equations(c[2])[0],'). Khi chia, học sinh chọn sai dấu của hạng tử trong thương hoặc trừ sai dấu khi đặt tính.')
setcell(c[4],'Ở Màn 5, hệ thống tự động ghi nhận lỗi sót tích chéo. Khi học sinh chọn sai dấu trong thương, bước “Kiểm tra bằng nhân ngược” cho thấy kết quả không khớp. Giáo viên hướng dẫn đặt tính chia cột trên vở và kiểm tra dấu ở từng bước trừ.')
p=anchor('Với cơ chế nhận diện và phản hồi có định hướng như trình bày tại Bảng 2.5')
replace(p,' Khi đọc số liệu Màn 5, giáo viên cần phân biệt lỗi thiếu tích khi nhân hoặc thiếu hạng tử trong thương với lỗi sai dấu trong thương. Hệ thống ghi lỗi thứ hai vào nhóm sai dấu và không ghi được các bước đặt tính trên vở.','')
append_once(p,'Ở Màn 5, hệ thống gộp lỗi bỏ sót tích chéo, thiếu hạng tử trong thương và bỏ quên số dư vào cùng một nhóm. Hệ thống ghi nhận riêng các trường hợp đổi sai dấu của hạng tử trong thương hoặc của số dư vào nhóm sai dấu. Giáo viên cần đối chiếu kết quả này với từng bước đặt tính trên vở.')
p=anchor('Sang pha Phát biểu, học sinh đối chiếu hai tích và thương')
replace(p,'một bài nhân hoặc chia đa thức mới (có chứa bậc khuyết hoặc phép chia có dư)','hai bài nhân, một bài chia hết và một bài chia có dư')
append_once(p,'Trò chơi chỉ chuyển sang pha Phát biểu sau khi học sinh hoàn thành lượt chia. Học sinh không thể bỏ qua lượt này để vào phần phản biện hoặc mở Trang 5 trong lần chơi đầu tiên.')
for n,s in [('5','Tiết 2 (20 phút). Học sinh thực hiện hai lượt nhân ở pha Hành động của Màn 5 rồi dừng trước lượt chia. Giáo viên trình chiếu Hình 2.2c và quy tắc nhân trên Trang 5.'),
            ('6','Tiết 2 và Tiết 3 (mỗi tiết 10 phút). Học sinh thực hiện lượt chia, kiểm tra bằng nhân ngược, hoàn thành các pha tiếp theo, đọc phần còn lại của Trang 5 và làm hai câu kiểm tra độc lập cuối Màn 5.')]:
    setcell(cells(row(T['2.6'],n))[3],s)
c=cells(row(T['2.11'],'Hoạt động 2'));m1,m2,m3=equations(c[2]) if len(equations(c[2]))==3 else map(math,formula[11,2,2].split('|'))
setcell(c[2],'Ở pha Hành động của Màn 5, học sinh thực hiện hai lượt nhân trên thiết bị (xem Hình 2.7a và Hình 2.2a)',None,
        m1,None,m2,None,'Các em dừng trước lượt chia. Giáo viên trình chiếu tình huống phản biện lỗi bỏ sót tích chéo (xem Hình 2.2c) để cả lớp giải thích vì sao viết ',m3,' là sai.')
setcell(c[3],'Yêu cầu học sinh chỉ ra hai tích chéo ',equations(c[3])[0],' và ',equations(c[3])[1],'. Giáo viên trình chiếu phần quy tắc nhân đa thức trên Trang 5 của Sổ tay Ma pháp để chốt kiến thức. Sản phẩm: quy tắc nhân và lời giải trên vở.')
setcell(cells(row(T['2.11'],'Hoạt động 3'))[2],'Học sinh luyện nhân phân phối trên vở và kiểm tra dấu từng tích. Lượt chia và các pha tiếp theo của Màn 5 dành cho Bài 28.')
c=cells(row(T['2.12'],'Hoạt động 2'))[2]
setcell(c,'Tiết 2 (10 phút), học sinh ghép thẻ thương (xem Hình 2.7b)',None,equations(c)[0] if len(equations(c))==1 else math(formula[12,2,2]),None,'Các em nhấn “Kiểm tra bằng nhân ngược”, phát biểu quy tắc và bắt đầu pha Hợp thức hóa. Tiết 3 (10 phút), các em hoàn tất các bài kiểm chứng, gồm cả phép chia có dư, đọc phần còn lại của Trang 5 (xem Hình 2.2d) và làm hai câu kiểm tra độc lập cuối màn.')
p=anchor('Từ phương án phân bổ tổng thể tại Bảng 2.6')
replace(p,'sáu kế hoạch bài dạy chi tiết','sáu bảng tiến trình dạy học')
if 'Nhằm giữ cho mạch' in text(p):
    replace(p,text(p)[text(p).index('Nhằm giữ cho mạch'):],'Bảng 2.7 đến Bảng 2.12 trình bày bốn hoạt động của từng bài. Ở Bài 27 – Tiết 2, học sinh dừng sau hai lượt nhân. Giáo viên dùng hình ảnh đã chuẩn bị để trình chiếu tình huống phản biện và quy tắc nhân trên Trang 5. Ở Bài 28 – Tiết 2 và Tiết 3, học sinh thực hiện lượt chia và hoàn thành Màn 5. Giáo viên giữ nguyên phiên chơi trên thiết bị giữa các tiết. Nếu phải mở lại màn, học sinh thực hiện lại các lượt trước để đến nhiệm vụ đang học.')
p=anchor('Bên cạnh bảy tiết học trọng tâm')
replace(p,'để học sinh thao tác trọn vẹn trò chơi học tập ở Tiết 2','để học sinh thực hiện các nhiệm vụ ở những tiết tiếp theo')
replace(p,'chỉ trích chiếu','chỉ trình chiếu')
if ' Để đối chiếu đầy đủ' in text(p):replace(p,text(p)[text(p).index(' Để đối chiếu đầy đủ'):],'')
for p in ls(body,'p'):
    for a in [' (các kế hoạch bài dạy chi tiết theo mẫu hai cột được đặt tại Phụ lục 4)',' (gắn với sáu kế hoạch bài dạy chi tiết tại Phụ lục 4)']:replace(p,a,'')
    replace(p,'riêng Màn 5 được tách thành hai phần theo Bài 27 và Bài 28','riêng Màn 5 dành 20 phút cho Bài 27 và 10 phút mỗi tiết ở Tiết 2, Tiết 3 của Bài 28')


def corpus():
    return '\n'.join(visible(p) for x in body if x is not T['DM'] and not idx(refs)<idx(x)<idx(pl) for p in x.iter(q('p')))
full=corpus()
abbr={a:len(re.findall(r'\b'+a+r'\b',full)) for a in 'AI CTGDPT ĐC GV HS THCS TN CSS HTML HTML5 OECD PIN TNHH CSV SPSS'.split()}
print('Abbreviations',abbr)
entries={
 'CSS':('Ngôn ngữ định dạng trang web','Cascading Style Sheets'),
 'HTML5':('Ngôn ngữ đánh dấu siêu văn bản phiên bản 5','HyperText Markup Language 5'),
 'OECD':('Tổ chức Hợp tác và Phát triển Kinh tế','Organisation for Economic Co-operation and Development'),
 'PIN':('Mã số nhận dạng cá nhân','Personal Identification Number'),
 'TNHH':('Trách nhiệm hữu hạn','')}
if not abbr['HTML5']:
    entries['HTML']=('Ngôn ngữ đánh dấu siêu văn bản','HyperText Markup Language')
t=T['DM']
for r in rows(t)[1:]:t.remove(r)
for a,(vn,en) in sorted(entries.items()):
    if abbr[a]+(abbr['HTML'] if a=='HTML5' else 0)<2:continue
    r=sub(t,'tr')
    for s in (str(len(rows(t))-1),a,vn):
        p=sub(sub(r,'tc'),'p');run(p,s)
    if en:run(p,' (');run(p,en,False,True);run(p,')')
spec={
 'DM':([820,2100,5867],{1,2},{1,2,3},50,75),
 '1.1':([1980,6807],set(),{1},55,80),
 '2.1':([740,1460,3260,3327],{1},{1,2},42,70),
 '2.2':([860,1420,2340,2367,1800],{1},{1,2},48,65),
 '2.3':([1440,1860,2967,2520],set(),{1},48,70),
 '2.4':([720,1680,3047,3340],{1},{1,2},48,70),
 '2.5':([720,1340,2667,1060,3000],{1,4},{1,2,4},48,65),
 '2.6':([700,1360,1680,2907,2140],{1},{1,2},48,65),
 **{f'2.{i}':([1260,2300,2987,2240],{1},{1},48,65) for i in range(7,13)},
 'PL1':([820,5767,550,550,550,550],{1,3,4,5,6},set(range(1,7)),48,70),
 'PL2':([800,5387,520,520,520,520,520],{1,3,4,5,6,7},set(range(1,8)),48,70)}
def mathwidth(e,sz=13):
    if e.tag==q('m:t'):
        fontfile=Path(os.environ['WINDIR'])/'Fonts/cambria.ttc'
        f=ImageFont.truetype(str(fontfile),int(sz*10),index=1)
        # Include a conservative allowance for math spacing.
        return f.getlength(e.text)/10+sum(2 for c in e.text if c in '−=+·')
    return sum(mathwidth(x,sz*.75 if x.tag==q('m:sup') else sz) for x in e)

def linear(e):
    if e.tag==q('m:t'):return e.text or ''
    if e.tag==q('m:sSup'):return linear(one(e,'m:e'))+'²'
    return ''.join(linear(x) for x in e)
breaks={
 '5x² − 3x + x² + 7x − 2 − 2':'+ 7x',
 '3x² + 2x² − 5x² + 4x − 1':'+ 4x',
 '(4x² + 2x) − (x² − 3x + 5)':'− (',
 '(x + 5) · (x − 3) = x² + 2x − 15':'= ',
 '(x + 2) · (x + 3) = x² + 6':'= ',
 '(2x − 3) · (x² − 5x + 1)':'· ',
 '(x² + 2x − 15) : (x + 5) = x − 3':'= '}
def wrap_math(c,limit):
    for paragraph in ls(c,'p'):
        current=paragraph
        for el in list(paragraph):
            if el.tag==q('pPr'):continue
            if el.tag==q('m:oMath') and mathwidth(el)>limit:
                line=linear(el);cut=line.index(breaks[line])
                paragraph.remove(el)
                current.append(math(line[:cut].rstrip()))
                nextp=E.Element(q('p'))
                c.insert(list(c).index(current)+1,nextp);current=nextp
                current.append(math(line[cut:]))
            elif current is not paragraph:
                paragraph.remove(el);current.append(el)
def reset(x,k):
    for y in ls(x,k):x.remove(y)
    e=E.Element(q(k));x.insert(0,e);return e
def border(parent,k,size):sub(parent,k,val='single',sz=size,space=0,color='000000')
def split_product(c):
    if any(text(p).startswith('Sản phẩm:') for p in ls(c,'p')):return
    p=unique((p for p in ls(c,'p') if 'Sản phẩm:' in text(p)),text(c))
    tail=sub(c,'p');run(tail,'Sản phẩm:',True)
    found=False
    for r in list(p):
        if found:p.remove(r);tail.append(r)
        elif 'Sản phẩm:' in text(r):
            a,b=text(r).split('Sản phẩm:')
            replace(r,text(r),a.rstrip())
            if b:run(tail,b)
            found=True
    assert found
for p in ls(body,'p'):
    if not re.match(r'^Bảng \d+\.\d+\.',text(p)) or list(p.iter(q('instrText'))):continue
    title=re.match(r'^(Bảng \d+\.\d+\.)(.*)$',text(p))
    assert not list(p.iter(q('object')))
    orig=ls(p,'r');j=list(p).index(orig[0])
    for r in orig:p.remove(r)
    for k,s in enumerate(title.groups()):
        r=run(p,s,k==0,k==0);p.remove(r);p.insert(j+k,r)
    pprop(p,'keepNext',val=1);pprop(p,'jc',val='center');space(p,200,100)
for key,t in T.items():
    widths,center,vertical,vr,hr=spec[key]
    assert sum(widths)==8787,key
    nxt=body[idx(t)+1]
    if nxt.tag==q('p') and not text(nxt).startswith(('Nguồn:','Bảng ')):
        pprop(nxt,'spacing',before=140)
    for tag in ('tblPr','tblGrid'):
        for x in ls(t,tag):t.remove(x)
    tp=reset(t,'tblPr')
    sub(tp,'tblW',type='dxa',w=8787);sub(tp,'jc',val='center')
    bo=sub(tp,'tblBorders')
    for k in 'top left bottom right insideH insideV'.split():border(bo,k,6 if k in ('top','bottom') else 4)
    sub(tp,'tblLayout',type='fixed')
    ma=sub(tp,'tblCellMar')
    for k in ['top','left','bottom','right']:sub(ma,k,w=vr if k in ('top','bottom') else hr,type='dxa')
    grid=E.Element(q('tblGrid'));t.insert(1,grid)
    for w in widths:sub(grid,'gridCol',w=w)
    for i,r in enumerate(rows(t)):
        tr=reset(r,'trPr');sub(tr,'cantSplit')
        if not i:sub(tr,'tblHeader')
        assert len(cells(r))==len(widths)
        lesson=key in {f'2.{j}' for j in range(7,13)}
        for j,c in enumerate(cells(r),1):
            cp=reset(c,'tcPr');sub(cp,'tcW',w=widths[j-1],type='dxa')
            if not i:
                border(sub(cp,'tcBorders'),'bottom',6);sub(cp,'shd',val='clear',color='auto',fill='EFEFEF')
            sub(cp,'vAlign',val='center' if not i or j in vertical else 'top')
            if i and j==1 and (key=='2.3' or lesson):
                label=re.fullmatch(r'(Màn \d+:)\s*(.+)' if not lesson else r'(Hoạt động \d+:.*?)\s*(\(.+\))',text(c))
                assert label,text(c)
                setcell(c,label[1],None,label[2])
            if i and lesson and j==4:split_product(c)
            wrap_math(c,(widths[j-1]-2*hr)/20)
            for h,p in enumerate(ls(c,'p')):
                pr=reset(p,'pPr')
                if not i:sub(pr,'keepNext')
                space(p,0,0);sub(pr,'jc',val='center' if not i or j in center else 'left')
                bold=not i or j==1 and (key=='1.1' or (key=='2.3' or lesson) and not h)
                for rr in ls(p,'r'):
                    face='Segoe UI Symbol' if any(a in text(rr) for a in '☐☑') else 'Times New Roman'
                    font(rr,bold or (lesson and text(rr)=='Sản phẩm:'),None,face)
                sub(pr,'rPr');font(pr,bold)
                for rr in p.iter(q('m:r')):font(rr,face='Cambria Math')
# Only adopt values returned by Word. Saving the entire Word copy can rewrite OLE data.
def pagefields(tree):
    result={}
    for p in ls(tree,'p'):
        if not any('PAGEREF' in (r.text or '') for r in p.iter(q('instrText'))):continue
        ts=list(p.iter(q('t')))
        title=''.join(''.join(t.text or '' for t in ts[:-1]).split())
        assert title and title not in result
        assert re.fullmatch('[0-9]+|[ivxlcdm]+',ts[-1].text)
        result[title]=ts[-1]
    return result
if '--word' in sys.argv:
    with zipfile.ZipFile(sys.argv[sys.argv.index('--word')+1]) as wz:
        values=pagefields(one(E.fromstring(wz.read(doc)),'body'))
    local=pagefields(body)
    assert local.keys()==values.keys() and len(local)==84
    for key,t in local.items():settext(t,values[key].text)
# Maintain declaration order, original namespace bindings and unchanged body blocks.
new=raw[:pos[0]]+b''.join(xmlout(x) for x in body)+raw[pos[-1]:]
st=z.read(settings)
if b'<w:updateFields' in st:
    st=re.sub(rb'<w:updateFields\b[^>]*/>',b'<w:updateFields w:val="true"/>',st)
else:
    st=st.replace(b'<w:hdrShapeDefaults',b'<w:updateFields w:val="true"/><w:hdrShapeDefaults',1)
assert one(E.fromstring(st),'updateFields').get(q('val'))=='true'
assert len(E.fromstring(new)[0])==len(body)
print(E.__name__,len(new),'bytes',len(list(body.iter(q('object')))),'objects')


# Explicitly match each first author, year and in-text citation.
authors='Agarwal|Alfieri|Alonso-Fernández|Bộ Giáo dục và Đào tạo|Brousseau|Bruner|Chao|Decker-Woodrow|Gui|Güler Selek|Hà Huy Khoái|Hui|Kaşarcı|Kiili|Marange|Miao|Nguyễn Ái Quốc|Nguyễn Chiến Thắng|Nguyễn Ngọc Giang|Nguyễn Thị Hương Lan|Nguyễn Thị Thanh Tuyên|Nguyễn Thụy Phương Trâm|OECD|Pellas|Phạm Huyền Trang|Plass|Sager|Song|Swacha|Trịnh Thị Phương Thảo|Vũ Như Thư Hương|Wang|Zdravkovic Barber'.split('|')
def order(a):
    return ''.join(c for c in unicodedata.normalize('NFD',a.lower()) if not unicodedata.combining(c)).replace('ı','i').replace('đ','d')
main='\n'.join(visible(p) for p in body[idx(start):idx(refs)])
ref_list=[text(p) for p in body[idx(refs)+1:idx(pl)] if text(p)]
keys=[]
for ref in ref_list:
    a=unique((a for a in authors if ref.startswith(a)),ref)
    y=re.search(r'\((\d{4})\)',ref)[1]
    keys.append((order(a),y))
    if a=='Bộ Giáo dục và Đào tạo':continue
    assert re.search(re.escape(a)+r'(?: và [^,();◆\n]{1,35})?(?:, | \()'+y+r'\b',main),(a,y)
assert keys==sorted(set(keys)) and len(keys)==34,keys
assert all(re.search('Bộ Giáo dục và Đào tạo'+r'(?:, | \()'+y,main) for y in ['2018','2020'])
groups=re.findall(r'\(([^()]*?\d{4};[^()]+)\)',main)
for g in groups:
    authors_in_group=[order(x.strip().split(',')[0]) for x in g.split(';')]
    assert authors_in_group==sorted(authors_in_group),g
bad='trí tuệ nhân tạo tạo sinh|trò chơi kỹ thuật số|trò chơi kĩ thuật số|trò chơi toán học|web game|Telemetry|vibe coding|tải nhận thức|phản hồi chẩn đoán|chẩn đoán|phân rã|bản đặc tả|cửa sổ ngữ cảnh|mô-đun|trường hợp biên|động cơ toán học|thuật toán xác định|hợp đồng sư phạm|chốt chặn|ánh xạ|giàn giáo|lấp đầy|nội sinh|hậu kiểm|chúng tôi'
codes=re.findall(r"'(\w+)'",Path('js/analytics-engine.js').read_text('utf-8').split('const COLUMNS =')[1].split('];')[0])
assert len(codes)==14
banned=re.findall(bad+r'|ERR_\w+|'+'|'.join(codes),corpus().replace('◆',' '),re.I)
assert not banned,banned
assert 'Claude' not in ''.join(text(p) for p in body[:idx(ch2)])
assert not re.search(r'["�]|  ',visible(body))
assert not re.search(r'(?m)^\s*[•●▪–-] ',main)
assert not [br for p in ls(body,'p') if idx(p)>=idx(start) for br in p.iter(q('br')) if br.get(q('type'))!='page']
orig=one(E.fromstring(raw),'body')
for tag in ['bookmarkStart','bookmarkEnd','instrText','sectPr']:
    assert [serialize(x) for x in orig.iter(q(tag))]==[serialize(x) for x in body.iter(q(tag))],tag
assert len([x for x in body.iter(q('br')) if x.get(q('type'))=='page'])==len([x for x in orig.iter(q('br')) if x.get(q('type'))=='page'])
for mark in ['[n_GV]','[...]%','[Nhập nội dung mục này…]','Bảng 1.2.','Bảng 1.3.']:
    assert text(body).count(mark)==text(orig).count(mark),mark
assert one(body[idx(T['1.1'])-1],'bookmarkStart').get(q('name'))=='SGU_Bang1_1'
assert any(r'PAGEREF SGU_Bang1_1 \h' in x.text for x in body.iter(q('instrText')))
assert all(serialize(a)==serialize(b) for a,b in zip(ls(orig,'tbl')[:2],ls(body,'tbl')[:2]))
for k in ['Thứ tư, đối với năng lực sử dụng','Brousseau, G. (1997)','Nguồn: Bộ Giáo dục và Đào tạo (2018, tr. 42–43).','Về thời gian, đề tài được thực hiện','Toàn bộ nội dung được đối chiếu','[Bổ sung ảnh chụp giao diện']:
    assert text(body).count(k)==1,k
print('References 34/34, multi-citation groups',len(groups))
def wpt(shape):
    a,u=re.search(r'width:([.0-9]+)(pt|in|cm|mm)',shape.get('style')).groups()
    return float(a)*{'pt':1,'in':72,'cm':72/2.54,'mm':72/25.4}[u]
count=Counter();overflow=[]
def attr(x,k='val'):return x.get(q(k))
for k,t in T.items():
    widths,center,vertical,vr,hr=spec[k];tp=one(t,'tblPr')
    assert [int(attr(col,'w')) for col in one(t,'tblGrid')]==widths
    assert attr(one(tp,'tblW'),'w')=='8787' and attr(one(tp,'tblLayout'),'type')=='fixed'
    assert one(tp,'tblInd') is None and attr(one(tp,'jc'))=='center'
    assert [attr(el,'sz') for el in one(tp,'tblBorders')]==list('646444')
    for i,r in enumerate(rows(t)):
        tr=one(r,'trPr')
        assert one(tr,'cantSplit') is not None and (one(tr,'tblHeader') is not None)==(i==0)
        for j,c in enumerate(cells(r),1):
            cp=one(c,'tcPr');w=widths[j-1]
            assert int(attr(one(cp,'tcW'),'w'))==w and attr(one(cp,'vAlign'))==('center' if not i or j in vertical else 'top')
            assert (one(cp,'shd') is None if i else attr(one(cp,'shd'),'fill')=='EFEFEF')
            for p in ls(c,'p'):
                assert attr(one(pp(p),'jc'))==('center' if not i or j in center else 'left')
                assert [attr(one(pp(p),'spacing'),v) for v in ('line','before','after')]==['360','0','0']
                if not i:assert one(pp(p),'keepNext') is not None
                for rr in ls(p,'r'):
                    rp=one(rr,'rPr')
                    assert all(attr(one(rp,v))=='26' for v in ['sz','szCs'])
                    assert attr(one(rp,'rFonts'),'ascii')==('Segoe UI Symbol' if any(a in text(rr) for a in '☐☑') else 'Times New Roman')
                    if not i:assert attr(one(rp,'b'))=='1'
            limit=(w-2*hr)/20
            for e in c.iter(q('object'),q('m:oMath')) if E.__name__=='lxml.etree' else [o for o in c.iter() if o.tag in (q('object'),q('m:oMath'))]:
                ole=e.tag==q('object')
                size=wpt(next(e.iter(q('v:shape')))) if ole else mathwidth(e)
                count['OLE' if ole else 'OMML']+=1
                if size>limit:overflow.append((k,i,j,size,limit))
                if not ole and visible(e).startswith(('− ','= ')):
                    assert one(one(e[0],'m:rPr'),'m:nor') is not None
assert not overflow,overflow
print('16 tables, no overflow',count)
out=Path('_kiemtra/sgu')
out.mkdir(exist_ok=True,parents=True)
candidate=out/'checked.docx'
with zipfile.ZipFile(candidate,'w') as output:
    for info in z.infolist():
        s=z.read(info)
        output.writestr(copy(info),new if info.filename==doc else st if info.filename==settings else s)
with zipfile.ZipFile(candidate) as zz:
    assert zz.testzip() is None and zz.namelist()==z.namelist()
    for f in z.namelist():
        if f not in [doc,settings]:assert z.read(f)==zz.read(f),f
    print('Identical parts',len(z.namelist())-2,'media',sum(f.startswith('word/media/') for f in z.namelist()),'embeddings',sum(f.startswith('word/embeddings/') for f in z.namelist()))
try:
    import docx
except ImportError:print('python-docx unavailable')
else:assert len(docx.Document(candidate).tables)==18
if '--check' not in sys.argv:
    assert target.read_bytes()==src
    if new==raw and st==z.read(settings):print('Unchanged');candidate.unlink()
    else:os.replace(candidate,target);print('Published',target)

