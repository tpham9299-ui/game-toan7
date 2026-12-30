from base import *
from pathlib import Path
from copy import deepcopy
import re,sys,io,json
root=Path(__file__).parent
target=Path(z.filename.replace('.backup_before_242',''))
raw=z.read('word/document.xml').decode()
for k,v in E.iterparse(io.BytesIO(raw.encode()),events=['start-ns']):
 E.register_namespace(*v)
def xml(x):return re.sub(' xmlns:[^ =]+="[^"]*"','',E.tostring(x,encoding='unicode'))
def sub(x,tag,**a):return E.SubElement(x,w+tag,{w+k:str(v) for k,v in a.items()})
def run(p,s,size=26,bold=False,italic=False):
 r=sub(p,'r'); rp=sub(r,'rPr')
 sub(rp,'rFonts',**{k:'Times New Roman' for k in ('ascii','hAnsi','eastAsia','cs')})
 if bold:sub(rp,'b');sub(rp,'bCs')
 if italic:sub(rp,'i');sub(rp,'iCs')
 sub(rp,'color',val='000000');sub(rp,'sz',val=size);sub(rp,'szCs',val=size)
 x=sub(r,'t');x.text=s
 if s!=s.strip():x.set('{http://www.w3.org/XML/1998/namespace}space','preserve')
def prose(s):
 p=E.Element(w+'p');p.append(deepcopy(b[345][0]));run(p,s)
 return xml(p)
def table(lines):
 widths=[1700,2600,2287,2200]
 tbl=E.Element(w+'tbl');pr=sub(tbl,'tblPr')
 sub(pr,'tblStyle',val='TableGrid');sub(pr,'tblW',w=8787,type='dxa')
 sub(pr,'jc',val='center');sub(pr,'tblLayout',type='fixed')
 mar=sub(pr,'tblCellMar')
 for side,num in [('top',60),('left',90),('bottom',60),('right',90)]:sub(mar,side,w=num,type='dxa')
 grid=sub(tbl,'tblGrid')
 for a in widths:sub(grid,'gridCol',w=a)
 for i,line in enumerate(['Hoạt động (thời lượng)|Trọng tâm nội dung và nhiệm vụ|Tích hợp trò chơi học tập|Vai trò giáo viên và sản phẩm chốt']+lines):
  row=sub(tbl,'tr');rp=sub(row,'trPr');sub(rp,'cantSplit')
  if i==0:sub(rp,'tblHeader')
  for a,s in zip(widths,line.split('|'),strict=True):
   tc=sub(row,'tc');cp=sub(tc,'tcPr');sub(cp,'tcW',w=a,type='dxa');sub(cp,'vAlign',val='center')
   p=sub(tc,'p');pp=sub(p,'pPr')
   if i==0:sub(pp,'keepNext')
   sub(pp,'spacing',before=20,after=20,line=276,lineRule='auto')
   sub(pp,'jc',val='left' if i else 'center')
   for j,f in enumerate(s.split('*')):
    if j%2:assert len(f)==1
    if f:run(p,f,24,i==0,j%2)
 return xml(tbl)
def read(name):return (root/name).read_text(encoding='utf-8-sig').splitlines()
ls=read('tables.txt');ps=read('prose.txt')
assert len(ls)==30 and len(ps)==9
idx=max(int(x.get(w+'id')) for x in d.iter(w+'bookmarkStart'))
pages=json.loads((root/'pages.json').read_text()) if (root/'pages.json').exists() else {}
caps='';body=prose(ps[0])
for i in range(6):
 n=i+7;name=f'SGU_Bang2_{n}';num=f'Bảng 2.{n}.';title=' '+ls[i*5]
 cap=E.Element(w+'p');cap.append(deepcopy(b[346][0]))
 sub(cap,'bookmarkStart',id=idx+i+1,name=name)
 run(cap,num,26,True,True);run(cap,title)
 sub(cap,'bookmarkEnd',id=idx+i+1)
 body+=xml(cap)+table(ls[i*5+1:i*5+5])
 p=deepcopy(b[120]);p.attrib.clear()
 a,c,f=p.iter(w+'t');a.text=num;c.text=title;f.text=str(pages.get(str(n),'…'))
 next(p.iter(w+'instrText')).text=f' PAGEREF {name} \\h '
 caps+=xml(p)
def original(i):
 key=next(v for k,v in b[i].attrib.items() if k.endswith('}paraId'))
 off=raw.index('w14:paraId="'+key+'"')
 return raw[raw.rindex('<w:p ',0,off):raw.index('</w:p>',off)+6]
changes={}
changes[120]=original(120)+caps
changes[343]=original(343).replace('chủ đề cùng một kế hoạch bài dạy minh họa chi tiết.', 'chủ đề, khái quát tiến trình tổ chức dạy học cho cả năm màn chơi (các kế hoạch bài dạy chi tiết theo mẫu hai cột được đặt tại Phụ lục 4) và tổng hợp một số lưu ý sư phạm khi triển khai trên lớp.')
assert changes[343]!=original(343)
old=t(b[350]);new='2.4.2. Khái quát tiến trình kế hoạch bài dạy cho năm màn chơi'
for i,alias in enumerate(['_Toc248267160','_Toc248267161','_Toc248267124']):
 x=original(350+i).replace(old,new)
 x=x.replace('</w:pPr>',f'</w:pPr><w:bookmarkStart w:id="{idx+7+i}" w:name="{alias}"/>').replace('</w:p>',f'<w:bookmarkEnd w:id="{idx+7+i}"/></w:p>')
 changes[350+i]=x+[body+prose(ps[1]),''.join(map(prose,ps[2:6])),''.join(map(prose,ps[6:]))][i]
assert not t(b[353]) and not list(b[353].iter(w+'br'))
changes[353]=''
for i in [46,47,48,*range(90,105)]:
 x=original(i).replace(old,new)
 val=list(b[i].iter(w+'t'))[-1].text
 if str(i) in pages:num=str(pages[str(i)])
 elif i>93 and '93' in pages:num=str(int(val)+pages['93']-57)
 else:num=val
 changes[i]=x.replace('<w:t>'+val+'</w:t>','<w:t>'+num+'</w:t>')
for i,x in changes.items():
 before=original(i);assert raw.count(before)==1
 raw=raw.replace(before,x)
E.fromstring(raw)
style=z.read('word/styles.xml').decode()
for s in ['TOC1','TOC3']:
 start=style.index('w:styleId="'+s+'"')
 end=style.index('</w:style>',start)
 style=style[:start]+style[start:end].replace('w:after="240"','w:after="'+str(pages.get('space',160))+'"')+style[end:]
settings=z.read('word/settings.xml').replace(b'<w:footnotePr>',b'<w:updateFields w:val="true"/><w:footnotePr>')
assert settings.count(b'<w:updateFields')==1
mods={'word/document.xml':raw.encode(),'word/styles.xml':style.encode(),'word/settings.xml':settings}
tmp=root/'out.docx'
with zipfile.ZipFile(tmp,'w') as out:
 for f in z.infolist():out.writestr(f,mods.get(f.filename,z.read(f.filename)))
tmp.replace(target)
print(target,idx+1,idx+6)
