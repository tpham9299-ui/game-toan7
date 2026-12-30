from spec import *
def linear(e):
 if e.tag in (q('t'),q('m:t')):return e.text or ''
 if e.tag==q('m:sSup'):
  assert len(e)==2 and linear(e[1])=='2' and e[0].tag==q('m:e') and e[1].tag==q('m:sup')
  assert linear(e[0]) in ('x','3','(−3)')
  return linear(e[0])+'²'
 return ''.join(linear(a) for a in e)
def checkfont(rp,face='Times New Roman',color=True):
 assert rp.find(q('rFonts')).attrib=={q(k):face for k in ('ascii','hAnsi','eastAsia','cs')}
 for k in ['sz','szCs']:assert rp.find(q(k)).get(q('val'))=='26'
 if color:assert rp.find(q('color')).get(q('val'))=='000000'
 assert all(not k.lower().endswith('theme') for e in rp.iter() for k in e.attrib)
def test(path,word=False):
 assert sha(src)=='3cb4330698c629a9a29965b4c4de30b5ab64b3bf210d8b98c8e03b9b3b3f81c9'
 with zipfile.ZipFile(path) as zz:
  assert zz.namelist()==z.namelist()
  assert zz.testzip() is None
  for name in z.namelist():
   if name not in [doc,sty,sets]:assert z.read(name)==zz.read(name),name
  u=zz.read(doc);f=E.fromstring(u);body=f.find(q('body'))
  assert len(body)==len(b)
  for tag in ('bookmarkStart','bookmarkEnd','sectPr','drawing','position','object','instrText'):
   assert [xml(v) for v in f.iter(q(tag))]==[xml(v) for v in d.iter(q(tag))],tag
  objects=rb'<w:r(?=[ >])[^>]*>(?:(?!</w:r>).)*?<w:object\b.*?</w:object></w:r>'
  assert re.findall(objects,raw,re.S)==re.findall(objects,u,re.S) and len(re.findall(objects,u,re.S))==216
  assert len(ls(f,'.//o:OLEObject[@ProgID="Equation.DSMT4"]'))==216
  print('MathType 216/216, từng byte của 216 run và vị trí giữ nguyên.')
  print('Giữ nguyên',len(ls(f,'.//w:bookmarkStart')),'bookmark,',sum(n.startswith('word/media/') for n in z.namelist()),'tệp media và',sum(n.startswith('word/embeddings/') for n in z.namelist()),'tệp nhúng.')
  checkfont(find(E.fromstring(zz.read(sty)),'w:docDefaults/w:rPrDefault/w:rPr'),color=False)
  sett=E.fromstring(zz.read(sets))
  assert sett.find(q('updateFields')).get(q('val'))=='true' and xml(sett.find(q('m:mathPr')))==xml(E.fromstring(z.read(sets)).find(q('m:mathPr')))
  tabs=identify(body)
  nrow=npara=nrun=nsym=neq=0;counts=[];ids=set()
  for key,(i,t) in tabs.items():
   w=widths[key];ids.add(i)
   assert txt(t).replace('\u200b','')==txt(b[i]) if key not in [f'2.{n}' for n in range(7,13)] else True
   assert find(t,'w:tblPr/w:tblW').attrib=={q('type'):'dxa',q('w'):'8787'}
   assert find(t,'w:tblPr/w:tblLayout').get(q('type'))=='fixed'
   assert [int(g.get(q('w'))) for g in ls(t,'w:tblGrid/w:gridCol')]==w
   assert not ls(t,'.//w:tcMar')
   for k,v in [('top',40),('bottom',40),('left',80),('right',80)]:
    assert find(t,'w:tblPr/w:tblCellMar/w:'+k).attrib=={q('w'):str(v),q('type'):'dxa'}
   assert find(rows(t)[0],'w:trPr/w:tblHeader') is not None
   for j,r in enumerate(rows(t)):
    nrow+=1;assert find(r,'w:trPr/w:cantSplit') is not None
    for k,(cell,cw) in enumerate(zip(cells(r),w,strict=True)):
     orig=cells(rows(b[i])[j])[k]
     assert linear(cell).replace('\u200b','')==txt(orig),(key,j,k)
     assert find(cell,'w:tcPr/w:tcW').attrib=={q('w'):str(cw),q('type'):'dxa'}
     for p in cell.iter(q('p')):
      npara+=1
      assert find(p,'w:pPr/w:spacing').attrib=={q('before'):'0',q('after'):'0',q('line'):'360',q('lineRule'):'auto'}
      assert find(p,'w:pPr/w:jc').get(q('val'))==align(key,j,k) and find(p,'w:pPr/w:ind').get(q('firstLine'))=='0'
     for x in cell.iter(q('r')):
      if x.find(q('object')) is not None:continue
      sym=txt(x).strip()=='☐'
      checkfont(x.find(q('rPr')),'Segoe UI Symbol' if sym else 'Times New Roman')
      if j==0 and txt(x):assert find(x,'w:rPr/w:b') is not None
      if sym:nsym+=1
      else:nrun+=1
     eqs=list(cell.iter(q('m:oMath')))
     if key.startswith('2.') and int(key[2:])>=7:
      specs=formula.get((int(key[2:]),j,k))
      assert [linear(g) for g in eqs]==(specs.split('|') if specs else []),(key,j,k)
      assert not re.search('[²³^*$]',txt(cell))
      for eq in eqs:
       for x in eq.iter(q('m:r')):
        checkfont(x.find(q('rPr')),'Cambria Math')
        assert not re.search('[²³^*$-]',x.find(q('m:t')).text)
     neq+=len(eqs)
   if key.startswith('2.') and int(key[2:])>=7:
    ids.add(i-1);counts.append(len(ls(t,'.//m:oMath')))
    caption=body[i-1];sp=find(caption,'w:pPr/w:spacing')
    assert (sp.get(q('before')),sp.get(q('after')))==('200','120')
    assert find(caption,'w:pPr/w:keepNext') is not None and find(caption,'w:pPr/w:keepLines') is not None and find(caption,'w:pPr/w:jc').get(q('val'))=='center'
    for j,x in enumerate(caption.findall(q('r'))):
     checkfont(x.find(q('rPr')))
     for a in ('b','i'):assert (find(x,'w:rPr/w:'+a) is not None)==(j==0)
    assert txt(caption)==txt(b[i-1])
  assert neq==len(ls(f,'.//m:oMath'))==46 and counts==[8,3,12,10,9,4]
  print('Bảng 2.7–2.12',counts,'tổng',neq,'OMML,',len(ls(f,'.//m:sSup')),'lũy thừa. Không còn ký tự toán thô.')
  assert txt(tabs['2.2'][1]).count('HTML/CSS/\u200bJavaScript')==1
  after=tabs['2.12'][0]+1;ids.add(after)
  assert find(body[after],'w:pPr/w:spacing').get(q('before'))=='160' and txt(body[after])==txt(b[after])
  idx,=[i-1 for i,p in enumerate(body) if txt(p)=='MỞ ĐẦU']
  assert find(body[idx],'w:pPr/w:sectPr') is not None and find(body[idx],'.//w:br') is None;ids.add(idx)
  for i,((a,h),(l,r)) in enumerate(zip(blocks(raw),blocks(u),strict=True)):
   if i not in ids and not (word and b'PAGEREF' in raw[a:h]):assert raw[a:h]==u[l:r],i
  print('16/16 bảng 8787 twips và lặp tiêu đề,',nrow,'hàng cantSplit,',npara,'đoạn 1,5 dòng,',nrun,'run Times New Roman và',nsym,'ô vuông Segoe UI Symbol 13 pt.')
  print('Đã bỏ ngắt trang trước MỞ ĐẦU, giữ nguyên mọi sectPr. updateFields=true.')
  print('SHA-256',sha(path))
if __name__=='__main__':
 path=Path(sys.argv[1]) if len(sys.argv)>1 else dst
 test(path,'word' in sys.argv)
 if 'install' in sys.argv:
  assert sha(dst)==sha(src)
  os.replace(path,dst)
  print('Đã lưu',dst)

