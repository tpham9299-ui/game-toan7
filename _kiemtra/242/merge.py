import zipfile,xml.etree.ElementTree as E,re,sys,os
from pathlib import Path
folder=Path(__file__).resolve().parent
name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
dest=folder.parent.parent/(name+'.docx')
src=folder/'before_word.docx'
w='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
def fields(raw):
 b=E.fromstring(raw).find(w+'body')
 for p in b:
  if not any('PAGEREF' in (r.text or '') for r in p.iter(w+'instrText')):continue
  ts=[r.text or '' for r in p.iter(w+'t')]
  title=''.join(''.join(ts[:-1]).split())
  yield title,ts[-1]
def keypairs(raw):
 result=dict(fields(raw))
 assert len(result)==84,len(result)
 return result
with zipfile.ZipFile(dest) as word,zipfile.ZipFile(src) as base:
 part='word/document.xml'
 data=base.read(part).decode()
 a=keypairs(data);b=keypairs(word.read(part))
 assert a.keys()==b.keys(),a.keys()^b.keys()
 assert all(re.fullmatch(r'(\d+|[ivxlcdm]+)',v) for v in b.values())
 assert all(v!='1' for k,v in b.items() if k.startswith(('Bảng','Hình')))
 values=iter(b[k] for k in a)
 def repl(m):
  x=m.group()
  if 'PAGEREF' not in x:return x
  f=list(re.finditer(r'<w:t(?: [^>]*)?>([^<]*)</w:t>',x))[-1]
  return x[:f.start(1)]+next(values)+x[f.end(1):]
 data=re.sub(r'<w:p(?: [^>]*)?>.*?</w:p>',repl,data,flags=re.S)
 assert keypairs(data)==b
 style=base.read('word/styles.xml').decode()
 if sys.argv[1]=='120':
  for s in ['TOC1','TOC3']:
   start=style.index('w:styleId="'+s+'"');end=style.index('</w:style>',start)
   style=style[:start]+style[start:end].replace('w:after="160"','w:after="120"')+style[end:]
 tmp=folder/'preserved.docx'
 with zipfile.ZipFile(tmp,'w') as out:
  for f in base.infolist():
   out.writestr(f,data.encode() if f.filename==part else style.encode() if f.filename=='word/styles.xml' else base.read(f.filename))
os.replace(tmp,dest)
