from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import xml.etree.ElementTree as E, re, io, json,sys
from PIL import Image, ImageDraw
root=Path(__file__).parent
out=root.parent/'anh_minh_hoa_moi'
src=next(Path('.').glob('*Tri_backup_20261216_121536.docx'))
dst=next(Path('.').glob('*Tri.docx'))
z=ZipFile(src)
dd='word/document.xml'
raw=z.read(dd)
ns=dict((k,v) for _,(k,v) in E.iterparse(io.BytesIO(raw),events=('start-ns',)))
for k,v in ns.items():E.register_namespace(k,v)
def q(name):
 k,n=name.split(':') if ':' in name else ('w',name)
 return '{'+ns[k]+'}'+n
def get(el,s):return el.find(s,ns)
def alln(el,s):return el.findall(s,ns)
def txt(el):return ''.join(n.text or '' for n in el.iter() if n.tag in [q('t'),q('m:t')])
def sty(el):
 a=get(el,'w:pPr/w:pStyle')
 return a.get(q('val')) if a is not None else ''
def xml(el):return re.sub(r' xmlns:\w+="[^"]+"','',E.tostring(el,encoding='unicode'))
d=E.fromstring(raw)
body=get(d,'w:body')
b=list(body)
def dump(lst):
 for i in lst:print(i,xml(b[i]))
if __name__=='__main__':
 if len(sys.argv)>1:dump(map(int,sys.argv[1:]));exit()
 with open(root/'doc.txt','w',encoding='utf8') as f:
  for i,e in enumerate(b):
   if e.tag==q('tbl'):
    print(i,'TABLE',file=f)
    for row in alln(e,'w:tr'):print(i,'|'.join(txt(c) for c in alln(row,'w:tc')),file=f)
   else:print(i,sty(e),e.tag.split('}')[1],txt(e),*(x.get(q('r:embed')) for x in e.iter(q('a:blip'))),file=f)
 print('OMML',len(list(d.iter(q('m:oMath')))),[v.text for v in d.iter(q('instrText'))][:20])
 sheet=Image.new('RGB',(1000,1200),'#cccccc')
 for i,n in enumerate([n for n in z.namelist() if n.startswith('word/media/')]):
  z.extract(n,root)
  try:im=Image.open(root/n)
  except:continue
  print(n,im.size)
  im.thumbnail((320,385))
  sheet.paste(im,(i%3*330,i//3*400))
 sheet.save(root/'old.jpg',quality=89)
