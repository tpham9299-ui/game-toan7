from base import *
import cairo, json, re
from functools import lru_cache
from pathlib import Path
root=Path(__file__).parent
src=Path(z.filename.replace('.backup_before_242',''))
B=E.fromstring(zipfile.ZipFile(src).read('word/document.xml')).find(w+'body')
pdf=cairo.PDFSurface(str(root/'preview.pdf'),595.3,841.9)
c=cairo.Context(pdf); L=99.25; W=439.35; U=85.05; D=756.85
pages={}; y=U; pg=0; front=True
roman='- i ii iii iv v vi vii viii ix x xi xii xiii xiv'.split()
def font(size,style):
 c.select_font_face('Times New Roman',int('i' in style),int('b' in style));c.set_font_size(size)
@lru_cache(None)
def length(s,size,style=''):
 font(size,style);return c.text_extents(s).x_advance
def draw(x,y,s,size,sty=''):
 font(size,sty);c.move_to(x,y);c.show_text(s)
def page(n=None):
 global pg,y
 if pg:pdf.show_page()
 pg=n or pg+1;y=U
 draw(294,53,roman[pg] if front else str(pg),13)
 c.set_source_rgb(.4,.4,.4);draw(L,800,'BẢN XEM TRƯỚC TRÍCH ĐOẠN    /    Dàn trang tạm tính ngoài Microsoft Word',9,'i');c.set_source_rgb(0,0,0)
def fit(h):
 if y+h>D:page()
def wrap(s,size=13,width=W,sty='',first=0,rest=0):
 words=s.split();res=[];line=[];x=first
 for word in words:
  style=sty
  if word.startswith('@'):style='bi';word=word[1:]
  elif word.startswith('#'):style='b';word=word[1:]
  parts=[(a,'i' if j%2 else style) for j,a in enumerate(word.split('*')) if a]
  a=sum(length(u,size,v) for u,v in parts)
  if line and x+a>width:
   res.append(line);line=[];x=rest
  line.append((parts,a));x+=a+size/4
 if line:res.append(line)
 return res
def line(row,x,y,size,w,align):
 tw=sum(a for _,a in row);ws=size/4
 if align=='both' and len(row)>1:ws=(w-tw)/(len(row)-1)
 if align=='center':x+=(w-tw-ws*(len(row)-1))/2
 if align=='right':x+=w-tw-ws*(len(row)-1)
 for parts,a in row:
  for u,v in parts:
   draw(x,y,u,size,v);x+=length(u,size,v)
  x+=ws
 return x-ws
def para(s,sty='',indent=35.45,hang=0,keep=0,sz=13,after=6,align='both',key=None):
 global y
 lines=wrap(s,sz,W,sty,indent,hang);h=sz*1.15*1.5
 fit(h*len(lines)+keep if keep else h*min(2,len(lines)))
 if key:pages[key]=pg
 for j,r in enumerate(lines):
  fit(2*h if len(lines)-j==2 else h)
  off=hang if j else indent
  line(r,L+off,y+h*.76,sz,W-off,'left' if j==len(lines)-1 and align=='both' else align)
  y+=h
 y+=after
def listing(seq,title,kind):
 global y
 para(title,'b',0,sz=14,align='center')
 for i,p in enumerate(seq):
  value=list(p.iter(w+'t'))[-1].text;name=t(p)[:-len(value)]
  if kind==0:
   level=int(p[0][0].get(w+'val')[-1]);left=(level-1)*13;rest=left;size=13;lh=22.425;space=12 if level==2 else spacing/20
   sty='i' if level==3 else 'b'
  else:
   left=0;rest=55;size=13;lh=16.45;space=5.5;sty=''
   name=re.sub(r'^(\S+) (\S+)',r'#\1 #\2',name)
  lines=wrap(name,size,W-30,sty,left,rest)
  fit(lh*len(lines))
  if kind==0 and i+43>=102:print(name,pg)
  for j,r in enumerate(lines):
   off=rest if j else left
   x=line(r,L+off,y+lh*.78,size,W-off,'left');y+=lh
  end=L+W-length(value,size)
  draw(x+3,y-lh*.22,'.'*max(0,int((end-x-6)/(size/4))),size)
  draw(end,y-lh*.22,value,size);y+=space
spacing=160
if (root/'pages.json').exists():spacing=json.loads((root/'pages.json').read_text()).get('space',160)
page(3)
listing(B[43:105],t(B[42]),0)
print('toc',pg)
pages['space']=spacing;pages[46]=roman[pg+1];pages[47]=roman[pg+2]
page(pg+2);listing(B[112:127],t(B[111]),1)
page();pages[48]=roman[pg];listing(B[129:136],t(B[128]),2)
front=False
def table(p,num,cap=None):
 global y
 old=num==6;sz=13 if old else 12;lh=22.425 if old else 15.87
 widths=[int(q.get(w+'w'))/20 for q in p[1]]; widths=[v*W/sum(widths) for v in widths]
 rows=[];pad=5.4 if old else 4.5
 for j,r in enumerate(p.iter(w+'tr')):
  cells=[]
  for tc,width in zip(r.iter(w+'tc'),widths):
   s=''
   for run in tc.iter(w+'r'):
    a=t(run)
    s+=('*'+a+'*') if not old and run.find(w+'rPr/'+w+'i') is not None else a
   cells.append(wrap(s,sz,width-pad*2,'b' if not j else ''))
  rows.append((cells,max(map(len,cells))*lh+(1 if old else 8.5)))
 def output(row,header=False):
  global y
  cells,height=row
  x=L;c.set_line_width(.5)
  for cell,width in zip(cells,widths):
   c.rectangle(x,y,width,height);c.stroke()
   yy=y+(height-len(cell)*lh)/2
   for r in cell:
    line(r,x+pad,yy+lh*.75,sz,width-pad*2,'center' if header else 'left');yy+=lh
   x+=width
  y+=height
 if cap:
  s=cap.replace(f'Bảng 2.{num}.',f'@Bảng @2.{num}.')
  para(s,'',0,0,rows[0][1]+rows[1][1]+6,align='center',key=num)
 output(rows[0],True)
 for j,row in enumerate(rows[1:],1):
  if y+row[1]>D:page();output(rows[0],True)
  print(num,j,pg,round(y),round(y+row[1]))
  assert y+row[1]<=D
  output(row)
page(54)
para(list(B[349].iter(w+'t'))[-1].text,indent=0)
para(t(B[350]),'bi',0,35.45,45)
para(t(B[351]))
table(B[353],6,t(B[352]))
y+=12;para(t(B[354]),'i',0,sz=11,align='right')
para(t(B[355]))
i=356
while i<len(B):
 p=B[i];s=t(p)
 if s.startswith('CHƯƠNG 3.'):
  page();para(s,'b',0,sz=14,align='center',key=93)
  for q in B[i+1:i+11]:para(t(q),'b' if t(q).startswith('3.') else '',0)
  break
 if s.startswith('Bảng 2.'):
  table(B[i+1],int(s.split('.')[1]),s);i+=1
 elif s.startswith('2.4.'):para(s,'bi',0,35.45,45,key=90 if s.startswith('2.4.2') else 91)
 elif s.startswith('2.5.'):para(s,'b',0,0,45,key=92)
 elif s:para(s)
 i+=1
pdf.finish()
print(pages)
(root/'pages.json').write_text(json.dumps(pages))
