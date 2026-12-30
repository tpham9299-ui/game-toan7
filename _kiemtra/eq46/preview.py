from spec import *
import cairo
from PIL import Image
from functools import lru_cache
from check import linear
with zipfile.ZipFile(dst) as f:body=E.fromstring(f.read(doc)).find(q('body'))
rels={e.get('Id'):e.get('Target') for e in E.fromstring(z.read('word/_rels/document.xml.rels'))}
surface=cairo.PDFSurface('kiem_tra_16_bang.pdf',595.3,841.9)
ctx=cairo.Context(surface)
opts=cairo.FontOptions();opts.set_hint_metrics(cairo.HINT_METRICS_OFF);ctx.set_font_options(opts)
L=99.25;W=439.35;top=85.05;bottom=756.85;line=22.42
tn='Times New Roman';cm='Cambria Math'
def font(face,size,style):
 ctx.select_font_face(face,int('i' in style),int('b' in style));ctx.set_font_size(size)
@lru_cache(None)
def length(s,face=tn,sz=13,st=''):
 font(face,sz,st);return ctx.text_extents(s).x_advance
def draw(x,y,s,face=tn,sz=13,st=''):
 font(face,sz,st);ctx.move_to(x,y);ctx.show_text(s)
def item(s,face=tn,sz=13,st='',dy=0):
 return (s,face,sz,st,dy,length(s,face,sz,st))
def width(items):return sum(a[-1] for a in items)
def render(x,y,items):
 for s,face,sz,st,dy,w in items:
  if face=='wmf':
   ctx.save();ctx.translate(x,y+dy-sz);ctx.scale(w/s.get_width(),sz/s.get_height());ctx.set_source_surface(s);ctx.paint();ctx.restore()
  else:draw(x,y+dy,s,face,sz,st)
  x+=w
def ole(o):
 shape=find(o,'.//v:shape')
 w,h=map(float,re.findall('(?:width|height):([.0-9]+)pt',shape.get('style')))
 source='word/'+rels[find(shape,'v:imagedata').get(q('r:id'))]
 im=Image.open(Path(source).stem+'-gdi.png')
 buf=io.BytesIO();im.save(buf,format='PNG');buf.seek(0)
 pos=find(o,'w:rPr/w:position')
 return (cairo.ImageSurface.create_from_png(buf),'wmf',h,'',-float(pos.get(q('val')))/2 if pos is not None else 3,w)
def mathitems(s):
 return [item('2',cm,9,'',-5) if ch=='²' else item(chr(0x1d434+ord(ch)-65) if 'A'<=ch<='Z' else chr(0x1d44e+ord(ch)-97) if 'a'<=ch<='z' else ch,cm) for ch in s]
def wrap(p,limit):
 words=[(0,[])]
 for r in p:
  if r.tag==q('m:oMath'):
   for i,term in enumerate(re.split(' (?=[+−=·≠:>] )',linear(r))):
    if i:words.append((length(' ',cm),[]))
    words[-1][1].extend(mathitems(term))
  elif r.tag==q('r'):
   if find(r,'w:object') is not None:words[-1][1].append(ole(r));continue
   st=('b' if find(r,'w:rPr/w:b') is not None else '')+('i' if find(r,'w:rPr/w:i') is not None else '')
   for t in r:
    if t.tag==q('br'):words.append((-1,[]))
    if t.tag!=q('t'):continue
    for part in re.split('([ \u200b])',t.text or ''):
     if part in (' ','\u200b'):words.append((0 if part=='\u200b' else length(' '),[]))
     elif part:words[-1][1].append(item(part,'Segoe UI Symbol' if part=='☐' else tn,13,st))
 lines=[];cur=[]
 for space,word in words:
  if width(word)>limit+0.2:print('Word width',width(word),limit, [t[0] for t in word])
  if space<0 or (cur and width(cur)+space+width(word)>limit):
   lines.append(cur);cur=[]
  if space>0 and cur and word:cur.append(item(' '))
  cur.extend(word)
 if cur or not lines:lines.append(cur)
 return lines
pg=0
def page():
 global pg,y
 if pg:surface.show_page()
 pg+=1;y=top
 ctx.set_source_rgb(.22,.31,.39)
 draw(L,48,'BẢN KIỂM TRA 16 BẢNG     /     DÀN TRANG MÔ PHỎNG',tn,10,'b')
 draw(L,803,'Chỉ dùng để soát nội dung và độ rộng cột. Phân trang thực tế do Microsoft Word xác định.',tn,10,'i')
 draw(511,48,str(pg),tn,10,'b')
 ctx.set_source_rgb(0,0,0)
def rowdata(row,ws):
 cols=[]
 for cell,w in zip(cells(row),ws):
  lines=[]
  for p in cell.iter(q('p')):
   centered=find(p,'w:pPr/w:jc').get(q('val'))=='center'
   for ln in wrap(p,w-8):lines.append((ln,centered))
  cols.append(lines)
 return max(len(c) for c in cols)*line+4,cols
def putrow(rd,ws):
 global y
 ht,cols=rd
 x=L;ctx.set_line_width(.5)
 for w,lines in zip(ws,cols):
  ctx.rectangle(x,y,w,ht);ctx.stroke()
  ty=y+(ht-len(lines)*line)*.5+15.6
  for ln,center in lines:
   render(x+((w-width(ln))/2 if center else 4),ty,ln);ty+=line
  x+=w
 y+=ht
page()
for key,(i,t) in identify(body).items():
 ws=[v/20 for v in widths[key]]
 rd=[rowdata(row,ws) for row in rows(t)]
 if key.startswith('PL'):
  cap=[[item('Phụ lục '+key[-1]+'  ·  Câu '+str(int(key[-1])+4),tn,13,'b')]]
 elif key=='ABBR':cap=[[item(txt(body[i-1]),tn,13,'b')]]
 else:cap=wrap(body[i-1],W)
 if y+sum(x[0] for x in rd[:2])+len(cap)*line+16>bottom:page()
 y+=10
 for ln in cap:render(L+(W-width(ln))/2,y+15.6,ln);y+=line
 y+=6;start=pg
 for j,row in enumerate(rd):
  if y+row[0]>bottom+.1:
   page();putrow(rd[0],ws)
  assert y+row[0]<=bottom+.1,(key,j,row[0])
  putrow(row,ws)
 print(key,start,pg,'max row',round(max(r[0] for r in rd)),'header',round(rd[0][0]))
surface.finish()

