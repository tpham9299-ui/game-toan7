from last import *
patch={}
before=[txt(p) for p in b]
def change(i,a,c):
 t=txt(b[i]);assert a in t
 for r in b[i].iter(q('t')):
  if r.text:r.text=r.text.replace(a,c)
 assert txt(b[i])==t.replace(a,c),(i,a)
change(329,'lõi Golem','Gương Thử Số')
for i in [327,347,349]:change(i,'Đột kích cả lớp','Đột kích lớp')
change(327,'ti vi','tivi')
for a in ['Những gì em đã tìm thấy','Cẩn thận']:change(291,'"'+a+'"','“'+a+'”')
for i in [335,340,347,442]:
 for row in alln(b[i],'w:tr'):
  pr=get(row,'w:trPr')
  if pr is None:pr=E.Element(q('trPr'));row.insert(0,pr)
  if get(pr,'w:cantSplit') is None:pr.insert(0,E.Element(q('cantSplit')))
for r in b[348].iter():
 if r.tag in [q('sz'),q('szCs')]:r.set(q('val'),'22')
assert get(b[348],'w:pPr/w:jc').get(q('val'))=='right'
rs=alln(b[188],'w:r')
r=rs[next(i for i,r in enumerate(rs) if 'giảm dần' in txt(r))+1]
r.remove(get(r,'w:br'))
for i in [212,65]:
 for pr in alln(b[i],'.//w:rPr'):
  it=get(pr,'w:i')
  if it is not None:pr.insert(list(pr).index(it),E.Element(q('b')))
h=get(b[84],'w:hyperlink')
h.remove(get(h,'w:r[w:tab]'))
styles='word/styles.xml'
s=E.fromstring(z.read(styles))
for st in s:
 if st.get(q('styleId')) in ['TOC1','TOC2','TOC3']:
  pr=get(st,'w:pPr')
  tabs=get(pr,'w:tabs')
  if tabs is None:tabs=E.Element(q('tabs'));pr.insert(0,tabs)
  tabs.clear();E.SubElement(tabs,q('tab'),{q('val'):'right',q('pos'):'8777',q('leader'):'dot'})
  ind=get(pr,'w:ind')
  if ind is None:ind=E.Element(q('ind'));pr.insert(2,ind)
  ind.set(q('right'),'620')
  jc=get(pr,'w:jc')
  if jc is None:jc=E.SubElement(pr,q('jc'))
  jc.set(q('val'),'left')
for p in b:
 if sty(p) in ('TOC1','TOC2','TOC3'):
  pr=get(p,'w:pPr')
  for k in ['w:tabs','w:jc']:
   el=get(pr,k)
   if el is not None:pr.remove(el)
for f in d.iter(q('fldChar')):
 if f.get(q('fldCharType'))=='begin':f.set(q('dirty'),'true')
for name,el,tag in [(dd,d,b'<w:body>'),(styles,s,b'<w:docDefaults>')]:
 orig=z.read(name)
 for _,(k,v) in E.iterparse(io.BytesIO(orig),events=('start-ns',)):E.register_namespace(k,v)
 data=E.tostring(el,encoding='utf-8')
 head=orig[:orig.index(tag)].rstrip()
 for attr in re.findall(rb'xmlns:[\w]+="[^"]+"',data[:data.index(tag)]):
  if attr not in head:head=head[:-1]+b' '+attr+b'>'
 patch[name]=head+data[data.index(tag):]
 E.fromstring(patch[name])
for i,n in [(292,2),(312,5)]:
 key='word/'+rels[get(b[i],'.//a:blip').get(q('r:embed'))]
 patch[key]=(out/f'Hinh_2_{n}.png').read_bytes()
 assert Image.open(io.BytesIO(patch[key])).size==Image.open(io.BytesIO(z.read(key))).size
assert [i for i,p in enumerate(b) if before[i]!=txt(p)]==[291,327,329,347,349]
settings='word/settings.xml'
patch[settings]=z.read(settings).replace(b'<w:compat>',b'<w:updateFields w:val="true"/><w:compat>')
stage=root/'final'/dst.name
with ZipFile(stage,'w',compression=ZIP_DEFLATED,compresslevel=5) as new:
 for name in z.namelist():new.writestr(name,patch[name] if name in patch else z.read(name))
with ZipFile(stage) as new:
 assert not new.testzip()
 print(stage,len(list(E.fromstring(new.read(dd)).iter(q('cantSplit')))),xml(get(E.fromstring(new.read('word/settings.xml')),'w:updateFields')))


