from doc import *
z=ZipFile(root/'final/orig.docx')
d=E.fromstring(z.read(dd));b=list(get(d,'w:body'))
rels={el.get('Id'):el.get('Target') for el in E.fromstring(z.read('word/_rels/document.xml.rels'))}
if __name__=='__main__':
 for i,p in enumerate(b):
  t=txt(p)
  if p.tag==q('tbl') or t.startswith(('1.2.3.','1.2.2.','1.3.1.','Nguồn:','2.2.6.')) or any(k in t for k in ['ti vi','giảm dần','Đột kích cả lớp','Những gì em đã tìm thấy','0,50']):print(i,sty(p),t[:95])
  for a in alln(p,'.//a:blip'):print(i,rels[a.get(q('r:embed'))])
