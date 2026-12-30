from edit import *
assert txt(b[343])=='[Nhập nội dung mục này…]'
edit(343,{0:''})
edit(289,{8:'”'})
edit(297,{6:' là nghiệm'})
edit(303,{4:'”'})
edit(294,{10:'. Khi học sinh chọn viên ngọc mang số $a$, trò chơi thay số đó vào đa thức '})
edit(308,{-1:' trùng với đa thức bị chia nên phép chia có số dư bằng 0.'})
edit(309,{0:'Sang pha Phát biểu, học sinh đối chiếu hai tích và thương ở mục “Những gì em đã tìm thấy” (xem Hình 2.2b). Các em ghép những mảnh từ để nêu quy tắc nhân hai đa thức và điều kiện dừng phép chia. Phép chia dừng khi phần dư bằng 0 hoặc khi bậc của đa thức dư nhỏ hơn bậc của đa thức chia. Ở pha Hợp thức hóa, Thủ Lĩnh Lò Luyện Giả Kim đưa ra khẳng định sai: '})
# Preserve the original run and paragraph formatting for the existing level-three headings.
for i,p in enumerate(b):
 if 170<=i<355 and re.match(r'^[1-3]\.[1-5]\. ',txt(p)):
  prop(p,'pStyle','Heading2')
  for r in [p.find(q('pPr'))]+alln(p,'w:r'):
   if r.find(q('rPr')) is not None:r.remove(r.find(q('rPr')))
   r.insert(0 if r.tag==q('r') else len(r),fmt(26,True))
 if i in (399,546,693):
  prop(p,'pStyle','Heading1');prop(p,'jc','center');prop(p,'spacing').set(q('before'),'0')
  for r in [p.find(q('pPr'))]+alln(p,'w:r'):
   if r.find(q('rPr')) is not None:r.remove(r.find(q('rPr')))
   r.insert(0 if r.tag==q('r') else len(r),fmt(28,True))
 if sty(p)=='Heading3':
  assert all(get(r,'w:rPr/w:b') is not None and get(r,'w:rPr/w:i') is not None for r in alln(p,'w:r') if txt(r))
if not txt(b[310]) and len(b[310])==1:body.remove(b[310])
figs=[275,279,285,291,299,305,312]
tabs=[209,230,234,256,267,316,323,329,336]
patch={}
for n,i in enumerate(figs,1):
 p=b[i-1];prop(p,'jc','center');prop(p,'keepNext','true');prop(b[i],'keepLines','true')
 spacing=prop(p,'spacing');spacing.set(q('line'),'240');spacing.set(q('after'),'80')
 f=out/f'Hinh_2_{n}.png';w,h=Image.open(f).size
 ref=rels[get(p,'.//a:blip').get(q('r:embed'))];patch['word/'+ref]=f.read_bytes()
 cx=round(15.25*360000)
 for x in [get(p,'.//wp:extent'),get(p,'.//a:xfrm/a:ext')]:
  x.set('cx',str(cx));x.set('cy',str(int(cx*h/w)))
 get(p,'.//wp:docPr').set('descr',txt(b[i]))
for i in [257,268,317,324,330,337,432]:
 rows=alln(b[i],'w:tr')
 pr=rows[0].find(q('trPr'))
 if pr is None:pr=el('trPr');rows[0].insert(0,pr)
 hd=pr.find(q('tblHeader'))
 if hd is None:hd=sub(pr,'tblHeader')
 hd.set(q('val'),'true')
 for ri,row in enumerate(rows):
  for j,c in enumerate(alln(row,'w:tc')):
   for p in alln(c,'w:p'):
    if i!=432 and ri>0:prop(p,'jc','center' if j==0 or (i==330 and j==3) else 'left')
    if ri==0 or (i==337 and ri==len(rows)-1):prop(p,'keepNext','true')
for i in tabs:
 prop(b[i],'keepLines','true')
 if i not in [230,234]:prop(b[i],'keepNext','true')
prop(b[338],'keepLines','true')
for i in [368,374]:
 assert get(b[i],'w:r[2]/w:rPr/w:i') is not None
assert len(alln(b[324],'w:tr'))==15
# Use page fields directly, without storing an unverified page number.
def listing(i):
 title=' '.join(txt(b[i]).split());name='SGU_'+('Hinh' if i in figs else 'Bang')+title.split()[1].strip('.').replace('.','_')
 bid=str(2000+i)
 b[i].insert(1,el('bookmarkStart',id=bid,name=name));sub(b[i],'bookmarkEnd',id=bid)
 p=el('p');pr=sub(p,'pPr');sub(pr,'keepLines');sub(sub(pr,'tabs'),'tab',val='right',leader='dot',pos=8770)
 sub(pr,'spacing',before=0,after=110,line=264,lineRule='auto')
 sub(pr,'ind',left=1100,hanging=1100);sub(pr,'jc',val='left')
 def run(bold=False):
  r=sub(p,'r');r.append(fmt(26,bold));return r
 prefix=re.match(r'^\S+ \d\.\d\.',title).group()
 put(sub(run(True),'t'),prefix);put(sub(run(),'t'),' '+title[len(prefix):].strip())
 sub(run(),'tab')
 sub(run(),'fldChar',fldCharType='begin',dirty='true')
 put(sub(run(),'instrText'),' PAGEREF '+name+' \\h ')
 sub(run(),'fldChar',fldCharType='separate');sub(run(),'t')
 sub(run(),'fldChar',fldCharType='end')
 return p
for idx,cap in [(115,figs),(112,tabs)]:
 pos=list(body).index(b[idx]);body[pos:pos+1]=[listing(i) for i in cap]
assert 'TOC \\o "1-3"' in next(d.iter(q('instrText'))).text
next(d.iter(q('fldChar'))).set(q('dirty'),'true')
# Retain every original namespace used in compatibility directives.
serialized=E.tostring(d,encoding='utf-8')
head=raw[:raw.find(b'<w:body>')].rstrip()
for k,v in ns.items():
 if ('xmlns:'+k+'=').encode() not in head:
  head=head[:-1]+f' xmlns:{k}="{v}">'.encode()
patch[dd]=head+serialized[serialized.index(b'<w:body>'):]
assert E.fromstring(patch[dd]).tag==d.tag
assert get(E.fromstring(z.read('word/settings.xml')),'w:updateFields').get(q('val'))=='true'
stage=root/'ban_sua.docx'
with ZipFile(stage,'w',compression=ZIP_DEFLATED,compresslevel=5) as new:
 for name in z.namelist():new.writestr(name,patch[name] if name in patch else z.read(name))
print(stage,stage.stat().st_size)

