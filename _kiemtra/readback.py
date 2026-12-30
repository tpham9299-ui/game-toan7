from inspectdoc import *
def readback(e):
 if e.tag==q('object'):
  im=z.read('word/'+fname(get(e,'.//v:imagedata')))
  s=''.join(chr(int.from_bytes(x,'little')) for x in re.findall(rb'\x02[\x00\x04\x10\x14][\x80-\x90](..)',im,re.S)).replace(chr(0),'')
  return s.replace('x2','x²').replace(')2',')²').replace('−32','−3²')
 if e.tag==q('m:sSup'):return 'x²'
 if e.tag in (q('t'),q('m:t')):return e.text or ''
 return ''.join(readback(c) for c in e)
def mapping(doc):
 return {v.get(q('w14:paraId')):v for v in get(doc,'w:body') if v.tag==q('p') and v.get(q('w14:paraId'))}
def restored(doc):
 ids=mapping(doc)
 return {i:ids.get(x.get(q('w14:paraId'))) for i,x in enumerate(b) if x.tag==q('p')}
if __name__=='__main__':
 doc=E.fromstring(ZipFile(root/'ban_sua.docx').read(dd));rr=restored(doc)
 for i in [282,283,288,289,294,295,296,297,302,303,308,309]: print(i,readback(rr[i]))
 print([txt(v) for v in list(get(doc,'w:body'))[112:121]])
 print('h3',len([p for p in b if sty(p)=='Heading3']))
 print('Counts',len(rr),len(mapping(doc)),len(set(p.get(q('w14:paraId')) for p in b if p.tag==q('p'))))

