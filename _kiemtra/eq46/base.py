import xml.etree.ElementTree as E,zipfile,re,io,sys,hashlib,os
from pathlib import Path
root=Path(__file__).resolve().parents[2]
base='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
src=root/(base+'.backup_before_eq_fix.docx')
dst=root/(base+'.docx')
z=zipfile.ZipFile(src)
doc='word/document.xml'
sty='word/styles.xml'
sets='word/settings.xml'
raw=z.read(doc)
ns=dict(t for _,t in E.iterparse(io.BytesIO(raw),events=['start-ns']))
for k,v in ns.items():E.register_namespace(k,v)
def q(t):
 k,_,s=t.rpartition(':')
 return '{'+ns[k or 'w']+'}'+s
def find(e,path):return e.find(path,ns)
def ls(e,path):return e.findall(path,ns)
def xml(e):return re.sub(' xmlns:[^=]+="[^"]+"','',E.tostring(e,encoding="unicode")) if e is not None else 'None'
def txt(e):return ''.join(x.text or '' for x in e.iter(q("t")))
d=E.fromstring(raw)
b=d.find(q("body"))
T=[(i,e) for i,e in enumerate(b) if e.tag==q('tbl')]
def rows(t):return t.findall(q('tr'))
def cells(row):return row.findall(q('tc'))
if __name__=='__main__':
 print(len(list(d.iter(q("object")))),len(list(d.iter(q('m:oMath')))),ns.keys())
 for n,(i,t) in enumerate(T):
  print(n,i,len(rows(t)),txt(b[i-1])[:100], [txt(c) for c in cells(rows(t)[0])], [txt(c)[:18] for c in cells(rows(t)[1])] if n>=2 else '')
  if n>=10 and n<16:
   for j,row in enumerate(rows(t)[1:],1):
    for k,c in enumerate(cells(row)):
     if k and any(a in txt(c) for a in ['x','P(','A ','M ','3²','−3','B ','C ']):print(j,k,repr(txt(c)),len(c.findall(q('p'))))
 for i,p in enumerate(b):
  if find(p,'w:pPr/w:sectPr') is not None: print(i,xml(p)[-1250:],txt(b[i+1])[:90])
 print(xml(E.fromstring(z.read(sty)).find(q("docDefaults"))),xml(E.fromstring(z.read(sets)).find(q("m:mathPr"))))
