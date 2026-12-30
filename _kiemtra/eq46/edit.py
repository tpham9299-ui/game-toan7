from spec import *
from copy import deepcopy
order={
 'tblPr':'tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription tblPrChange',
 'pPr':'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange',
 'rPr':'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange',
 'trPr':'cnfStyle divId gridBefore gridAfter wBefore wAfter cantSplit trHeight tblHeader tblCellSpacing jc hidden ins del trPrChange'}
def prop(e,n,**atts):
 a=e.find(q(n))
 if a is None:
  a=E.Element(q(n))
  orderlist=order.get(e.tag.split('}')[-1],'').split()
  after=[q(v) for v in orderlist[orderlist.index(n)+1:]] if n in orderlist else []
  e.insert(next((i for i,v in enumerate(e) if v.tag in after),0 if not orderlist else len(e)),a)
 if atts:
  a.attrib.clear()
  a.attrib.update({q(k):str(v) for k,v in atts.items()})
 return a
def fmt(rp,face='Times New Roman',color=True):
 prop(rp,'rFonts',ascii=face,hAnsi=face,eastAsia=face,cs=face)
 if color:prop(rp,'color',val='000000')
 for n in ('sz','szCs'):prop(rp,n,val=26)
def mr(e,s):
 if not s:return
 r=E.SubElement(e,q('m:r'));fmt(E.SubElement(r,q('rPr')),'Cambria Math')
 mt=E.SubElement(r,q('m:t'));mt.text=s
def makeeq(s):
 eq=E.Element(q('m:oMath'))
 for term in re.split(r'((?:\(−3\)|3|x)²)',s):
  if term.endswith('²'):
   sup=E.SubElement(eq,q('m:sSup'))
   mr(E.SubElement(sup,q('m:e')),term[:-1]);mr(E.SubElement(sup,q('m:sup')),'2')
  else:mr(eq,term)
 assert '²' not in xml(eq)
 return eq
tables=identify(b)
for (n,j,k),expressions in formula.items():
 cell=cells(rows(tables['2.'+str(n)][1])[j])[k]
 p,=cell.findall(q('p'))
 s=txt(p);start=0;spans=[]
 for ex in expressions.split('|'):
  if ex in ['x','A','B','C']:
   context={'x':('của x làm cho' if j==1 else 'giá trị x làm cho'),'A':'cho đa thức A,','B':'tìm đa thức B biết','C':'và tìm C biết'}[ex]
   a=s.index(context,start)+context.index(ex)
  else:a=s.index(ex,start)
  assert s[a:a+len(ex)]==ex
  start=a+len(ex);spans.append((a,start,ex))
 orig=[];pos=0
 for run in list(p):
  if run.tag==q('pPr'):continue
  assert run.tag==q('r') and len(run.findall(q('t')))==1 and all(c.tag in (q('rPr'),q('t')) for c in run)
  orig.append((pos,pos+len(txt(run)),run));pos+=len(txt(run));p.remove(run)
 def emit(a,h):
  for left,right,r in orig:
   piece=s[max(a,left):min(h,right)]
   if piece:
    v=deepcopy(r);t=v.find(q('t'));t.text=piece;t.set('{http://www.w3.org/XML/1998/namespace}space','preserve');p.append(v)
 pos=0
 for a,h,ex in spans:
  emit(pos,a);p.append(makeeq(ex));pos=h
 emit(pos,len(s))
match,=[t for t in tables['2.2'][1].iter(q('t')) if 'HTML/CSS/JavaScript' in (t.text or '')]
match.text=match.text.replace('HTML/CSS/JavaScript','HTML/CSS/​JavaScript')
modified=set()
for key,(i,t) in tables.items():
 modified.add(i)
 w=widths[key];pr=t.find(q('tblPr'))
 for old in pr.findall(q('tblInd')):pr.remove(old)
 prop(pr,'tblW',w=8787,type='dxa');prop(pr,'jc',val='center');prop(pr,'tblLayout',type='fixed')
 mar=prop(pr,'tblCellMar');mar.clear()
 for name,v in [('top',40),('left',80),('bottom',40),('right',80)]:E.SubElement(mar,q(name),{q('w'):str(v),q('type'):'dxa'})
 for c,v in zip(ls(t,'w:tblGrid/w:gridCol'),w,strict=True):c.set(q('w'),str(v))
 for j,r in enumerate(rows(t)):
  rp=prop(r,'trPr');prop(rp,'cantSplit').clear()
  if j==0:prop(rp,'tblHeader').clear()
  for k,(cell,cw) in enumerate(zip(cells(r),w,strict=True)):
   tc=cell.find(q('tcPr'));prop(tc,'tcW',w=cw,type='dxa')
   for old in tc.findall(q('tcMar')):tc.remove(old)
   for p in cell.iter(q('p')):
    pp=prop(p,'pPr')
    if not j:prop(pp,'keepNext').clear()
    prop(pp,'spacing',before=0,after=0,line=360,lineRule='auto')
    prop(pp,'ind',left=0,right=0,firstLine=0)
    prop(pp,'jc',val=align(key,j,k))
    fmt(prop(pp,'rPr'))
    for run in p.iter(q('r')):
     if run.find(q('object')) is not None:continue
     fmt(prop(run,'rPr'),'Segoe UI Symbol' if key.startswith('PL') and txt(run).strip()=='☐' else 'Times New Roman')
for n in range(7,13):
 i=tables[f'2.{n}'][0]-1
 p=b[i]
 assert txt(p).startswith(f'Bảng 2.{n}.') and find(p,'w:pPr/w:keepNext') is not None and find(p,'w:pPr/w:keepLines') is not None
 find(p,'w:pPr/w:spacing').set(q('before'),'200');modified.add(i)
after=tables['2.12'][0]+1
assert txt(b[after]).startswith('Bên cạnh bảy tiết học trọng tâm')
find(b[after],'w:pPr/w:spacing').set(q('before'),'160');modified.add(after)
ii,=[i for i,p in enumerate(b) if not txt(p) and find(p,'w:pPr/w:sectPr') is not None and find(p,'w:r/w:br[@w:type="page"]') is not None and txt(b[i+1])=='MỞ ĐẦU']
spans=blocks(raw);data=raw
def preserve_objects(old,new):
 pattern=rb'<w:r(?=[ >])[^>]*>(?:(?!</w:r>).)*?<w:object\b.*?</w:object></w:r>'
 parts=iter(re.findall(pattern,old,re.S))
 res=re.sub(pattern,lambda _:next(parts),new,flags=re.S)
 assert next(parts,None) is None
 return res
for i in sorted(modified|{ii},reverse=True):
 a,h=spans[i];block=raw[a:h]
 if i==ii:
  result=block.replace(b'<w:r><w:br w:type="page"/></w:r>',b'')
  assert result!=block
 else:
  result=preserve_objects(block,xml(b[i]).encode())
 data=data[:a]+result+data[h:]
style=z.read(sty);defaults=E.fromstring(style).find(q('docDefaults'));fmt(find(defaults,'w:rPrDefault/w:rPr'),color=False)
style=re.sub(rb'<w:docDefaults>.*?</w:docDefaults>',lambda _:xml(defaults).encode(),style,flags=re.S)
assert len(list(E.fromstring(data).iter(q('m:oMath'))))==46
settings=z.read(sets)
uf=b'<w:updateFields w:val="true"/>'
assert settings.count(uf)==1
settings=settings.replace(uf,b'').replace(b'<w:hdrShapeDefaults>',uf+b'<w:hdrShapeDefaults>')
with zipfile.ZipFile('candidate.docx','w') as out:
 for part in z.infolist():
  out.writestr(part,data if part.filename==doc else style if part.filename==sty else settings if part.filename==sets else z.read(part.filename))
print('Saved candidate',len(data),len(style))

