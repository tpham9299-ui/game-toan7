from base import *
widths={
 'ABBR':[920,2700,5167],'1.1':[2260,6527],
 '2.1':[820,1400,3367,3200],'2.2':[940,1360,2000,2747,1740],
 '2.3':[1480,1940,2907,2460],'2.4':[820,1760,3247,2960],
 '2.5':[820,1360,2540,1100,2967],'2.6':[820,1320,1860,2647,2140],
 **{f'2.{i}':[1500,2350,2737,2200] for i in range(7,13)},
 'PL1':[880,5667,560,560,560,560],'PL2':[860,5327,520,520,520,520,520]}
heads=['STT|Chữ viết tắt','Nội dung','STT|Tiêu chí lựa chọn','Bước','Màn chơi và nhân vật','STT|Tên chỉ số dữ liệu','STT|Tên nhóm sai lầm','STT|Bài học (số tiết)']+['Hoạt động (thời lượng)']*6+['STT|Nhóm sai lầm','STT|Kỹ năng nền tảng']
def identify(body):
 tables={}
 for i,t in enumerate(body):
  if t.tag!=q('tbl'):continue
  h=[txt(c) for c in cells(rows(t)[0])]
  if len(h)==1 and len(rows(t))==1:continue
  title=txt(body[i-1]); key=None
  if title=='DANH MỤC CÁC KÝ HIỆU, CÁC CHỮ VIẾT TẮT':key='ABBR'
  elif m:=re.match(r'Bảng (\d+\.\d+)\.',title):key=m[1]
  else:
   for j in [1,2]:
    if len(h)==5+j and any(txt(p).startswith('Câu '+str(j+4)+'.') for p in body[i-3:i]) and next(txt(p) for p in body[i-1::-1] if txt(p).startswith('PHỤ LỤC '))=='PHỤ LỤC '+str(j):key='PL'+str(j)
  assert key in widths and key not in tables and len(h)==len(widths[key]) and sum(widths[key])==8787,(key,i,h)
  assert '|'.join(h).startswith(heads[list(widths).index(key)])
  tables[key]=(i,t)
 assert list(tables)==list(widths)
 return tables
formula={
 (7,2,2):'x = −6|x = 7|x = −2|2x − 6|x² + 2x|x = −3',
 (7,2,3):'(−3)² = 9|−3² = −9',
 (8,2,2):'5x² − 3x + x² + 7x − 2 − 2|6x² + 4x − 4|3x² + 2x² − 5x² + 4x − 1',
 (9,1,1):'x|P(x) = 0',
 (9,2,2):'P(x) = 3x + 3|P(−6) = −15 ≠ 0|P(−1) = 0|P(0) = −6|P(x) = 2x − 6',
 (9,2,3):'x|P(x) = 0|P(0)',
 (9,3,2):'x = …',
 (9,3,3):'P(a) = 0',
 (10,2,2):'(4x² − 5x + 3) − (−4x² + 5x − 4) = 8x² − 10x + 7|(4x² + 2x) − (x² − 3x + 5)',
 (10,3,1):'M − N',
 (10,4,1):'A|B|A + B|C|A − C',
 (10,4,3):'B = (A + B) − A|C = A − (A − C)',
 (11,1,1):'(x + 5)|(x − 3)|x > 3',
 (11,2,2):'2x · (3x − 3) = 6x² − 6x|(x + 5) · (x − 3) = x² + 2x − 15|(x + 2) · (x + 3) = x² + 6',
 (11,2,3):'3x|2x',
 (11,3,1):'(2x − 3) · (x² − 5x + 1)',
 (12,1,1):'(x + 5) · (x − 3) = x² + 2x − 15',
 (12,2,1):'A = B · Q + R',
 (12,2,2):'(x² + 2x − 15) : (x + 5) = x − 3',
 (12,2,3):'A = B · Q + R'}
def align(key,row,col):
 return 'center' if row==0 or (col==0 and key in ('ABBR','2.1','2.2','2.3','2.4','2.5','2.6','PL1','PL2')) or (key=='2.5' and col==3) or (key.startswith('PL') and col>=2) else 'left'
def blocks(data):
 from xml.parsers import expat
 parser=expat.ParserCreate()
 stack=[]; idx=[]
 def push(name,attrs):
  if stack and stack[-1]=='w:body':idx.append(parser.CurrentByteIndex)
  stack.append(name)
 def pop(name):
  if name=='w:body':idx.append(parser.CurrentByteIndex)
  stack.pop()
 parser.StartElementHandler=push;parser.EndElementHandler=pop;parser.Parse(data,True)
 return list(zip(idx,idx[1:]))
def sha(path):
 with open(path,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
if __name__=='__main__':
 print(identify(b).keys(),sum(len(v.split('|')) for v in formula.values()),len(blocks(raw)))
 print([xml(e) for e in b[335][2][1].iter(q('pPr'))])
 print([(i,xml(t[0])[:200]) for i,t in T[2:]])
 print([xml(t)[:140] for t in b[346].iter(q('r')) if find(t,'w:rPr/w:spacing') is not None])

