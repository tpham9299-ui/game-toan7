"""Adjust only specified XML ranges. Keep binary parts and object markup byte-identical."""
from pathlib import Path
import io,os,re,zipfile,shutil,sys,ast,copy
from xml.parsers import expat
try:
 from lxml import etree as E
except ImportError:
 import xml.etree.ElementTree as E
os.chdir(Path(__file__).resolve().parents[1])
path=Path('Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri.docx')
bak=path.with_suffix('.backup_pre_layout.docx')
if not bak.exists():shutil.copyfile(path,bak)
initial=path.read_bytes()
z=zipfile.ZipFile(io.BytesIO(initial))
doc='word/document.xml';settings='word/settings.xml'
raw=z.read(doc);st=z.read(settings)
w='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
m='{http://schemas.openxmlformats.org/officeDocument/2006/math}'
def txt(x):return ''.join(t.text or '' for t in x.iter(w+'t'))
def one(x,k):return x.find(w+k)
def allof(x,k):return x.findall(w+k)
def single(xs):
 xs=list(xs);assert len(xs)==1,len(xs);return xs[0]
def find(s):return single(p for p in b if txt(p)==s)
def at(x):return list(b).index(x)
def cell(t,s,j):
 r=single(r for r in allof(t,'tr') if txt(one(r,'tc')).startswith(s))
 return allof(r,'tc')[j-1]
def positions(raw,d):
 it=iter(d.iter());stack=[];bounds={};xp=expat.ParserCreate()
 def start(n,a):
  x=next(it);i=xp.CurrentByteIndex;j=raw.index(b'>',i)+1
  stack.append((x,i,j))
 def end(n):
  x,i,j=stack.pop();k=xp.CurrentByteIndex
  bounds[x]=(i,j,j if raw[j-2:j]==b'/>' else raw.index(b'>',k)+1)
 xp.StartElementHandler=start;xp.EndElementHandler=end;xp.Parse(raw,True)
 return bounds
def edit(x,data):
 i,_,k=pos[x]
 if data!=raw[i:k]:patch.append((i,k,data))
def chunk(x):
 i,_,k=pos[x];return raw[i:k]
def add(x,data):
 j=pos[x][1];patch.append((j,j,data))
def prop(p,key,tag,order):
 x=one(p,key)
 if x is not None:edit(x,tag);return
 j=pos[p][1]
 for c in p:
  if c.tag not in [w+t for t in order]:break
  j=pos[c][2]
 patch.append((j,j,tag))
def para(p,after,line=360,font=False):
 pr=one(p,'pPr');sp=one(pr,'spacing')
 edit(sp,f'<w:spacing w:after="{after}" w:line="{line}" w:lineRule="auto"/>'.encode())
 if not font:return
 for r in [pr]+allof(p,'r'):
  rp=one(r,'rPr')
  existing=b'' if rp is None else chunk(rp)
  content=re.sub(rb'<w:(?:rFonts|szCs|sz)\b[^>]*/>',b'',re.sub(rb'</?w:rPr\b[^>]*>',b'',existing))
  ff=b'<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>'
  size=b'<w:sz w:val="26"/><w:szCs w:val="26"/>'
  tag=b'<w:rPr>'+ff+content+size+b'</w:rPr>'
  if rp is not None:edit(rp,tag)
  elif r is pr:
   j=pos[pr][2]-len(b'</w:pPr>');patch.append((j,j,tag))
  else:add(r,tag)
def joiners(p):
 after=False
 for el in p.iter():
  if el.tag in (w+'object',m+'oMath'):after=True
  elif el.tag in (w+'tab',w+'br',w+'drawing'):after=False
  elif el.tag==w+'t' and el.text:
   if after and el.text.lstrip('\u2060')[0:1] in list(').,;:'):yield el
   after=False
def data():
 tabs=[t for t in allof(b,'tbl') if len(allof(t,'tr'))>1]
 assert len(tabs)==16
 return tabs,{k:single(t for t in tabs if txt(b[at(t)-1]).startswith('Bảng '+k+'.')) for k in ('2.5','2.6','2.7')}
d=E.fromstring(raw);b=one(d,'body');patch=[];pos=positions(raw,d)
ack=b[at(find('LỜI CẢM ƠN')):at(find('MỤC LỤC'))]
assert len(ack)==11 and txt(ack[-1])=='Phạm Minh Trí' and not txt(ack[-2])
for p,a in zip(ack,[120]+[40]*7+[0,0,0]):para(p,a,240 if p is ack[-2] else 360,True)
prop(one(find('MỤC LỤC'),'pPr'),'pageBreakBefore',b'<w:pageBreakBefore/>',['pStyle','keepNext','keepLines'])
p=find('5. Phương pháp nghiên cứu');prev=b[at(p)-1]
if not txt(prev):
 assert len(list(prev.iter(w+'br')))==1 and next(prev.iter(w+'br')).get(w+'type')=='page'
 assert txt(b[at(p)-2]).startswith('Về không gian, thời gian')
 edit(prev,b'')
else:assert txt(prev).startswith('Về không gian, thời gian')
refs=[p for p in b[at(find('TÀI LIỆU THAM KHẢO'))+1:at(find('PHỤ LỤC 1'))] if txt(p)]
assert len(refs)==34 and txt(refs[0]).startswith('Agarwal,') and txt(refs[-1]).startswith('Zdravkovic Barber,')
for p in refs:
 pr=one(p,'pPr');para(p,100)
 prop(pr,'keepLines',b'<w:keepLines/>',['pStyle','keepNext'])
 assert one(pr,'ind').get(w+'hanging')=='720'
prop(one(refs[-2],'pPr'),'keepNext',b'<w:keepNext/>',['pStyle'])
tabs,T=data()
for t in tabs:
 for c in allof(one(t,'tr'),'tc'):
  prop(one(c,'tcPr'),'shd',b'<w:shd w:val="clear" w:color="auto" w:fill="EFEFEF"/>',['tcW','tcBorders','gridSpan','vMerge'])
targets=[('2.5','5',3),('2.5','5',5),('2.6','5',4),('2.6','6',4)]
changes={}
for k,s,j in targets:
 c=cell(T[k],s,j)
 last=[v for v in c.iter(w+'t') if v.text][-1]
 if last.text.endswith('.'):changes[last]=last.text[:-1]
for t in tabs:
 for p in t.iter(w+'p'):
  for v in joiners(p):
   if not v.text.startswith('\u2060'):changes[v]='\u2060'+changes.get(v,v.text)
from xml.sax.saxutils import escape
for v,s in changes.items():
 i,j,k=pos[v];patch.append((j,k-6,escape(s).encode()))
parts=[p for p in b[at(find('PHỤ LỤC 1')):at(find('PHỤ LỤC 3'))] if re.match(r'PHẦN [A-E]\.',txt(p))]
assert len(parts)==10
for p in parts:prop(one(p,'pPr'),'keepNext',b'<w:keepNext/>',['pStyle'])
c=cell(T['2.5'],'4',4)
if txt(c)=='Màn 4':
 v=single(c.iter(w+'t'))
 edit(v,chunk(v)+b'<w:br/><w:t>'+ 'Màn 5 (phép chia)'.encode()+b'</w:t>')
else:assert txt(c)=='Màn 4Màn 5 (phép chia)'

intro=single(x for x in b if txt(x).startswith('Từ phương án phân bổ tổng thể tại Bảng 2.6'))
prefix=txt(intro).split('2022).',1)[0]+'2022).'
tail=' Nhằm giúp dễ đối chiếu sự liên thông giữa các bài học, từ Bảng 2.7 đến Bảng 2.12 trình bày khái quát bốn hoạt động của từng tiết học với thời lượng tương tác trực tiếp với trò chơi khống chế trong khoảng 15 đến 22 phút để dành đủ thời gian cho học sinh chuyển hóa quy tắc sang thao tác viết tay trên vở và giải bài tập trong sách giáo khoa. Riêng với Màn 5, ở Bài 27 − Tiết 2, học sinh dừng lại sau hai lượt nhân, còn giáo viên sử dụng hình ảnh đã chuẩn bị sẵn để trình chiếu tình huống phản biện và phần quy tắc nhân trên Trang 5 của Sổ tay Ma pháp; sang Bài 28 − Tiết 2 và Tiết 3, học sinh tiếp tục thực hiện lượt chia và hoàn thành trọn vẹn các pha còn lại (giáo viên giữ nguyên phiên chơi trên thiết bị giữa các tiết; trường hợp phải mở lại màn, học sinh thực hiện nhanh các lượt trước để tới đúng nhiệm vụ đang học).'
assert prefix in txt(intro)
if txt(intro)!=prefix+tail:
 off=0
 for v in intro.iter(w+'t'):
  off+=len(v.text)
  if off>len(prefix):
   n=len(prefix)-off+len(v.text);s=v.text[:n]+tail if n>=0 else ''
   i,j,k=pos[v];patch.append((j,k-6,escape(s).encode()))
def fields(body):
 result={}
 for p in allof(body,'p'):
  if not any('PAGEREF' in (x.text or '') for x in p.iter(w+'instrText')):continue
  ts=list(p.iter(w+'t'))
  key=''.join(''.join(x.text or '' for x in ts[:-1]).split())
  assert key and key not in result and re.fullmatch(r'[0-9]+|[ivxlcdm]+',ts[-1].text)
  result[key]=ts[-1]
 return result
if '--word' in sys.argv:
 with zipfile.ZipFile(sys.argv[sys.argv.index('--word')+1]) as word:
  refreshed=fields(one(E.fromstring(word.read(doc)),'body'))
 local=fields(b)
 assert local.keys()==refreshed.keys() and len(local)==84
 for key,t in local.items():
  if t.text!=refreshed[key].text:
   i,j,k=pos[t];patch.append((j,k-6,refreshed[key].text.encode()))
new=raw
for i,k,data1 in sorted(patch,key=lambda a:(a[0],a[1],b'<w:keepLines' in a[2]),reverse=True):
 new=new[:i]+data1+new[k:]
if b'<w:updateFields' in st:st=re.sub(rb'<w:updateFields\b[^>]*/>',b'<w:updateFields w:val="true"/>',st)
else:st=st.replace(b'<w:hdrShapeDefaults',b'<w:updateFields w:val="true"/><w:hdrShapeDefaults',1)
assert one(E.fromstring(st),'updateFields').get(w+'val')=='true'
b=one(E.fromstring(new),'body');tabs,T=data()
assert txt(b[at(find('5. Phương pháp nghiên cứu'))-1]).startswith('Về không gian, thời gian')
assert find(prefix+tail) is not None
assert all(not txt(cell(T[k],s,j)).endswith('.') for k,s,j in targets)
assert txt(cell(T['2.5'],'4',4))=='Màn 4Màn 5 (phép chia)'
for t in tabs:
 assert one(one(t,'tblPr'),'tblW').get(w+'w')=='8787'
 assert all(one(one(c,'tcPr'),'shd').get(w+'fill')=='EFEFEF' for c in allof(one(t,'tr'),'tc'))
vs=[v for t in tabs for p in t.iter(w+'p') for v in joiners(p)]
assert all(v.text.startswith('\u2060') for v in vs)
for k,s in [('2.5','1'),('2.5','2'),('2.7','Hoạt động 2')]:print(k,s,txt(cell(T[k],s,3)).count('\u2060'))
for tag in [b'object',b'position',b'drawing',b'lastRenderedPageBreak',b'bookmarkStart',b'instrText']:
 pat=rb'<w:'+tag+rb'\b[^>]*(?:/>|>.*?</w:'+tag+rb'>)'
 assert re.findall(pat,raw,re.S)==re.findall(pat,new,re.S)
terms=ast.literal_eval(next(x[4:] for x in Path('tools/sgu_thesis.py').read_text('utf-8-sig').splitlines() if x.startswith('bad=')))
content='\n'.join(txt(p) for p in list(b)[:at(find('TÀI LIỆU THAM KHẢO'))]+list(b)[at(find('PHỤ LỤC 1')):])
assert not re.findall(terms+r'|ERR_\w+|student_code|post_quiz_score|time_discovery_sec',content,re.I)
print('joiners',len(vs),'tables',len(tabs),'refs',len(refs),'parts',len(parts),'OLE',new.count(b'Equation.DSMT4'),'changes',len(patch))
if raw!=new or st!=z.read(settings):
 tmp=path.with_suffix('.layout.tmp')
 with zipfile.ZipFile(tmp,'w') as out:
  for f in z.infolist():out.writestr(copy.copy(f),new if f.filename==doc else st if f.filename==settings else z.read(f))
 with zipfile.ZipFile(tmp) as chk:
  assert chk.testzip() is None
  assert all(z.read(f)==chk.read(f) for f in z.namelist() if f not in (doc,settings))
 assert path.read_bytes()==initial
 os.replace(tmp,path)
 print('Saved')
else:print('Unchanged')

