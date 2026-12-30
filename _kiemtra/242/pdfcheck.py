from pathlib import Path
import sys,subprocess,re,unicodedata
folder=Path(__file__).parent
pdf=Path(sys.argv[1])
data=subprocess.run(['pdftotext','-layout','-enc','UTF-8',str(pdf),'-'],stdout=subprocess.PIPE,check=True).stdout.decode('utf8')
pages=[unicodedata.normalize('NFC',p) for p in data.split('\f')]
def norm(s):return ' '.join(s.split())
toc=[i for i,p in enumerate(pages) if re.search(r'PHỤ LỤC 3\s*\.{2,}',norm(p))]
assert toc and all('PHỤ LỤC '+str(j) in norm(pages[toc[0]]) for j in [1,2,3]),'Kiểm tra trang cuối mục lục'
print('PDF · Phụ lục 1–3 cùng trang mục lục',toc[0]+1,'(vị trí trong PDF)')
for n in range(7,13):
 idx=[i for i,p in enumerate(pages) if f'Bảng 2.{n}.' in norm(p) and 'Hoạt động' in p and 'Trọng tâm' in p]
 assert len(idx)==1 and re.search('Hoạt động 1',norm(pages[idx[0]])),n
 print('PDF · Bảng 2.'+str(n),'cùng trang với tiêu đề cột và hàng đầu',idx[0]+1)
ch=[i for i,p in enumerate(pages) if re.match(r'^(?:\d+ )?CHƯƠNG 3\. THỰC NGHIỆM SƯ PHẠM 3\.1\.',norm(p))]
assert len(ch)==1
print('PDF · Chương 3 mở đầu trang',ch[0]+1,'(vị trí trong PDF)')
