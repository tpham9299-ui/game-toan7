from check import *
import subprocess,unicodedata
def refs(data):
 for p in E.fromstring(data).find(q('body')):
  keys=[i.text.split()[1] for i in p.iter(q('instrText')) if 'PAGEREF' in (i.text or '')]
  if keys:
   key,=keys
   ts=[x.text or '' for x in p.iter(q('t'))]
   yield key,''.join(''.join(ts[:-1]).split()),ts[-1]
def prepare(data,values):
 edits=[]
 for a,h in blocks(data):
  blob=data[a:h]
  if b'PAGEREF' not in blob:continue
  ref=re.search(rb'PAGEREF\s+(\w+)',blob)[1].decode()
  v=values[ref]
  assert re.fullmatch(r'([ivxlcdm]+|[0-9]+)',v),(ref,v)
  match=list(re.finditer(rb'<w:t(?: [^>]*)?>([^<]*)</w:t>',blob))[-1]
  edits.append((a+match.start(1),a+match.end(1),v.encode()))
 assert len(edits)==84
 for a,h,v in reversed(edits):data=data[:a]+v+data[h:]
 assert {k:v for k,t,v in refs(data)}==values
 return data
def sync():
 with zipfile.ZipFile(dst) as orig,zipfile.ZipFile('word_saved.docx') as saved:
  old=orig.read(doc);new=saved.read(doc)
  bytitle={t:v for k,t,v in refs(new)}
  byname={k:v for k,t,v in refs(new)}
  values={k:bytitle.get(t,byname.get(k,'')) for k,t,v in refs(old)}
  assert len(values)==84 and values['_Toc248319038']=='1'
  for name in values:
   if name.startswith('SGU_'):assert values[name].isdigit() and int(values[name])>1
  data=prepare(old,values)
  with zipfile.ZipFile('synced.docx','w') as out:
   for f in orig.infolist():out.writestr(f,data if f.filename==doc else orig.read(f.filename))
 test('synced.docx',True)
def pdfcheck():
 with zipfile.ZipFile('synced.docx') as zz: values={k:v for k,t,v in refs(zz.read(doc))}
 pdf=subprocess.check_output(['pdftotext','-layout','-enc','UTF-8','word_export.pdf','-']).decode('utf8')
 pages=[unicodedata.normalize('NFC',' '.join(p.split())) for p in pdf.rstrip('\f\r\n ').split('\f')]
 def check(cond,msg):
  if not cond:print('Cần kiểm tra:',msg)
  else:print('Đạt:',msg)
 opening=next(i for i,p in enumerate(pages) if re.match(r'^(?:1 )?MỞ ĐẦU\s+1\.',p))
 check('DANH MỤC CÁC HÌNH ẢNH, SƠ ĐỒ' in pages[opening-1] and pages[opening-1].startswith('ix '),'ix ngay trước MỞ ĐẦU trang 1')
 check('PHỤ LỤC 3' in pages[-1],'PHỤ LỤC 3 ở trang cuối')
 print('PDF có',len(pages),'trang.')
 for n in (1,2,3,4,7,8,9,10,11,12):
  key=f'SGU_Bang2_{n}';v=int(values[key]);idx=opening+v-1;p=pages[idx]
  label=f'Bảng 2.{n}.'
  print(label,'trang',v,'(PDF',str(idx+1)+')')
  check(label in p and ('STT' in p if n in [1,4] else 'Bước' in p if n==2 else 'Hoạt động' in p if n>=7 else 'Màn chơi' in p),'Tên và tiêu đề cột '+label)
  if n==2:check('JavaScript' in ''.join(pages[idx:idx+3]),'JavaScript nguyên từ')
 for key,title in [('_Toc248319080','2.4.3.'),('_Toc248319081','2.5.'),('_Toc248319082','CHƯƠNG 3')]+[('_Toc24831909'+str(i),'PHỤ LỤC '+str(i)) for i in range(1,4)]:
  v=int(values[key]);idx=opening+v-1
  print(title,'trang',v,'(PDF',str(idx+1)+')')
  check(title in pages[idx],title)
 Path('ket_qua_PDF.txt').write_text(pdf,encoding='utf-8')
 from bounds import get
 get('word_export.pdf',opening+int(values['SGU_Bang2_7']),opening+int(values['_Toc248319080']))
if __name__=='__main__':
 if sys.argv[1]=='sync':sync()
 elif sys.argv[1]=='pdf':pdfcheck()
 elif sys.argv[1]=='test':
  with zipfile.ZipFile(dst) as x:data=x.read(doc)
  assert prepare(data,{k:v for k,t,v in refs(data)})==data
  print('84/84 PAGEREF')


