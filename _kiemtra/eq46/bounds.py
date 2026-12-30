from pathlib import Path
import xml.etree.ElementTree as E,sys,subprocess,re,io
from PIL import Image
def get(pdf,first,last):
 out=subprocess.check_output(['pdftohtml','-q','-xml','-zoom','2','-i','-noroundcoord','-stdout','-f',str(first),'-l',str(last),str(pdf)])
 xml=E.fromstring(out)
 fonts={}
 spans=[];issues=[]
 for p in xml.iter('page'):
  num=int(p.get('number'))
  for el in p.iter('fontspec'):fonts[el.get('id')]=el.get('family')
  seq=[]
  for t in p.iter('text'):
   text=''.join(t.itertext()).strip()
   if not text or 'cambria' not in fonts.get(t.get('font'),'').lower():continue
   x,y,w,h=[float(t.get(a)) for a in ['left','top','width','height']]
   seq.append((text,x,x+w,y+h*.5))
  if not seq:continue
  img=Image.open(io.BytesIO(subprocess.check_output(['pdftoppm','-f',str(num),'-l',str(num),'-singlefile','-png','-gray','-r','144',str(pdf)]))).convert('L')
  for text,l,r,y in seq:
   spans.append((num,text,l,r,y))
   for xp in (198.5,348.5,583.5,857.2,1077.2):
    x=int(xp);mid=int(y)
    if l<=xp+1 and r>=xp-1 and any(sum(img.getpixel((xx,yy))<165 for yy in range(mid-9,mid+10))>=16 for xx in range(x-3,x+4)):
     issues.append((num,text,l,r,mid,xp))
 print('Số đoạn ký tự Cambria',len(spans),'trên các trang PDF',sorted({x[0] for x in spans}))
 print('Đoạn có thể chạm đường kẻ cột',len(issues),issues[:16])
 Path('check_math_'+Path(pdf).stem+'.txt').write_text('\n'.join(str(t) for t in spans),encoding='utf8')
 return issues
if __name__=='__main__':get(sys.argv[1],int(sys.argv[2]),int(sys.argv[3]))

