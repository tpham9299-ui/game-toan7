from doc import root,out,Image,ImageDraw,Path,json,sys
from PIL import ImageFont
from functools import lru_cache
import shutil,math
raw=out/'anh_goc'
def prepare():
 for f in (root/'chosen').glob('*'):
  if f.stem=='r1':continue
  if (raw/f.name).exists() and (raw/f.name).read_bytes()!=f.read_bytes():
   old=root/'vong1';old.mkdir(exist_ok=True)
   shutil.copy2(raw/f.name,old/f.name)
  shutil.copy2(f,raw/f.name)
@lru_cache(None)
def meta(k):return json.loads((raw/(k+'.json')).read_text(encoding='utf8'))
def box(key,c='',idx=0,**kw):
 return [e for e in meta(key)['els'] if (not c or c in str(e['cls']).split()) and all(e.get(a)==v for a,v in kw.items())][idx]['rect']
def photo(k):return Image.open(raw/(k+'.png')).convert('RGB')
def blank(w,h):return Image.new('RGB',(w,h),'white')
@lru_cache(None)
def font(n):return ImageFont.truetype('arialbd.ttf',n)
navy='#102943';red='#AD1237'
def dot(d,x,y,r,n):
 d.ellipse((x-r,y-r,x+r,y+r),red,'white',max(3,int(r/9)))
 d.text((x,y),str(n),'white',font(int(r*1.22)),anchor='mm')
def mark(im,n,x,y,u,v,r=35):
 d=ImageDraw.Draw(im)
 h=math.hypot(u-x,v-y)
 def pt(a,b):return (2*(u+(a*(x-u)+b*(y-v))/h),2*(v+(a*(y-v)-b*(x-u))/h))
 p=[pt(a,b) for a,b in [(0,0),(32,17),(27,6),(h,6),(h,-6),(27,-6),(32,-17)]]
 d.line(p+p[:1],fill='white',width=12,joint='curve');d.polygon(p,red);dot(d,2*x,2*y,2*r,n)
def aim(im,n,b,dir=1,dist=117,r=35):
 x,y,w,h=b;u=x+(w+7 if dir==1 else -7);v=y+h/2
 mark(im,n,u+dir*dist,v,u,v,r)
def label(im,x,y,s,size,limit,color=navy):
 d=ImageDraw.Draw(im)
 while max(d.textlength(t,font=font(size)) for t in s.split('\n'))>limit:size-=1
 assert size>40,(s,size)
 d.multiline_text((x,y),s,color,font(size),anchor='lm',spacing=9)
def legend(im,n,x,y,w,h,s,size=59):
 d=ImageDraw.Draw(im)
 d.rounded_rectangle((x+6,y+6,x+w-6,y+h-6),26,fill='#ffffff',outline='#becbd7',width=4)
 dot(d,x+84,y+h/2,56,n)
 label(im,x+164,y+h/2-3,s,size,w-202)
def save(im,n):
 f=out/f'Hinh_2_{n}.png';im.save(f,dpi=(600,600),compress_level=5)
 print(n,im.size)
 im.thumbnail((1050,1200));im.save(root/f'check{n}.jpg',quality=94)
def home():
 im=blank(3600,2088)
 a=photo('home')
 aim(a,1,box('home',a='start'),1,128)
 for n,x,u in [(4,1361,1361),(5,166,166),(6,1226,1226)]:mark(a,n,x,158,u,58)
 im.paste(a.resize((2224,1251),Image.Resampling.LANCZOS),(0,0))
 for k,n,y in [('choose',1,0),('enroll',2,641)]:
  a=photo(k)
  if n==1:mark(a,2,155,391,280,423)
  else:mark(a,3,1278,413,1165,416)
  # Full frame with no crop to the enrollment panel
  a=a.crop((108,204 if n==2 else 154,2772,1414 if n==2 else 1364)) if n==2 else a.crop((0,148,2880,1470))
  a=a.resize((1344,round(1344*a.height/a.width)),Image.Resampling.LANCZOS)
  im.paste(a,(2256,y))
 for i,s in enumerate(['Nhấn “Bắt đầu\ntrò chơi”.','Chọn nhân vật\nhọc trò.','Nhập mã học sinh\nvà lớp.','Mở Sổ tay Ma pháp.','Chọn Đột kích lớp\nhoặc Đấu trường 2P.','Vào Góc Giáo viên để\nxuất dữ liệu học tập.']):
  legend(im,i+1,i%3*1200,1272+i//3*406,1200,406,s,68)
 save(im,1)
def panel(k,letter,title,topic,lines,grid=False):
 a=photo(k)
 if k=='page5':
  mark(a,1,807,162,697,164);mark(a,2,416,715,416,623)
 elif k=='words':
  aim(a,1,box(k,'stele'));aim(a,2,box(k,'chip'),-1)
 elif k.startswith('r'):
  aim(a,1,box(k,'stele'))
  b=box(k,'stmt',i=str(meta(k)['correct']))
  assert b[0]<250 or b[0]>800
  aim(a,2,b,-1 if b[0]<250 else 1,80,32)
 else:
  if k=='s5':aim(a,1,box(k,'phases'),1,111,32)
  else:aim(a,1,box(k,'stele'))
  if k=='s1':
   p=meta(k)['core'];mark(a,2,p['x']+145,p['y']-60,p['x']+75,p['y']-18)
   mark(a,3,950,761,826,761)
  if k=='s2':
   aim(a,2,box(k,'mc'),-1);aim(a,3,box(k,'mc',-1))
  if k=='s3':
   aim(a,2,box(k,'seal-ring'),-1);aim(a,3,box(k,'challenge-note'))
  if k=='flip':
   aim(a,2,box(k,'fl-q'));mark(a,3,1112,769,1009,749)
  if k in ('s5','mul0'):
   aim(a,2,box(k,'agrid'),-1,110)
   if k=='mul0':aim(a,3,box(k,tag='BUTTON',k='0'),-1,96)
  if k=='div':
   aim(a,2,box(k,'dq-box'),-1,92)
   x,y,w,h=box(k,a='chk');mark(a,3,x+138,765,x+100,y+h+3,32)
 w=1776;h=1910 if grid else 1936;top=174 if grid else 211
 im=blank(w,h);d=ImageDraw.Draw(im)
 d.rectangle((0,0,w,top),navy)
 label(im,37,top/2,'('+letter+')',85,145,'#ffe29a')
 label(im,213,top/2,title+('\n'+topic if topic else ''),78 if grid else 73,w-244,'white')
 im.paste(a.resize((w,999),Image.Resampling.LANCZOS),(0,top))
 y=top+1010;step=(h-y)//len(lines)
 for i,s in enumerate(lines):legend(im,i+1,0,y+i*step,w,step,s,68 if grid or len(lines)==2 else 65)
 return im
def grid():
 g=blank(3600,3868)
 for j,(k,t,lines) in enumerate([
 ('s5','Hành động',['Thanh tiến độ cho biết pha\nhọc sinh đang thực hiện.','Điền các tích vào lưới để\ntính (x + 5)(x − 3).']),
 ('words','Phát biểu',['Đối chiếu ba kết quả trong mục\n“Những gì em đã tìm thấy”.','Ghép các mảnh từ để hoàn\nthành quy tắc nhân, chia.']),
 ('r5','Hợp thức hóa',['Kiểm tra nhận định của Thủ Lĩnh\nrằng (x + 2)(x + 3) = x² + 6.','Chỉ ra hai tích chéo bị bỏ sót.\nTích đúng là x² + 5x + 6.']),
 ('page5','Thể chế hóa',['Trang 5 của Sổ tay Ma pháp\nhệ thống hóa quy tắc nhân, chia.','Mục “Cẩn thận” nhắc kiểm tra\ntích chéo và bậc của đa thức dư.'])]):
  g.paste(panel(k,'abcd'[j],f'Pha {j+1} · '+t,'',lines,True),(j%2*1824,j//2*1958))
 save(g,2)
def pair(n):
 l,r,topic,sub,la,lb=[
 ('s1','r1','Golem Đá Cổ Ngữ','Thay số âm vào biểu thức',['Khiên của Golem có sức mạnh\nbằng 2 lần x rồi bớt 6.','Đọc giá trị x = −6 trên\nGương Thử Số.','Tính 2 · (−6) − 6 = −18\nrồi chọn thẻ −18.'],['Golem viết −3² thay cho (−3)²\nkhi thay x = −3 vào x² + 2x.','Vì (−3)² = 9 nên giá trị đúng\nlà 9 − 6 = 3.']),
 ('s2','r2','Pháp Sư Hỗn Loạn','Xác định bậc của đa thức',['Đa thức chưa thu gọn gồm\nsáu hạng tử.','Gộp 5x² với x² thành 6x²,\ngộp −3x với 7x thành 4x.','Hai thẻ −2 cho tổng −4.\nKết quả là 6x² + 4x − 4.'],['Pháp Sư kết luận đa thức có\nbậc 2 vì có hạng tử 3x².','Ba hạng tử bậc hai triệt tiêu.\nĐa thức 4x − 1 có bậc 1.']),
 ('s3','r3','Đại Ma Vương Zero','Nhận biết nghiệm của đa thức',['Bia đá cho đa thức\nP(x) = 3x + 3.','Thử viên ngọc −6.\nP(−6) = −15 ≠ 0.','Thử tiếp viên ngọc −1.\nP(−1) = 0 nên −1 là nghiệm.'],['Zero nhầm giá trị P(0) = −6 với\nnghiệm của P(x) = 2x − 6.','Vì P(3) = 2 · 3 − 6 = 0 nên\nx = 3 là nghiệm.']),
 ('flip','r4','Kỵ Sĩ Gương Đảo Chiều','Bỏ ngoặc sau dấu trừ',['Xác định dấu trừ trước\nngoặc thứ hai.','Đổi dấu cả ba hạng tử để\nthu được 4x² − 5x + 4.','Nhấn “Phá ngoặc” rồi gộp thẻ.\nKết quả là 8x² − 10x + 7.'],['Kỵ Sĩ chỉ đổi dấu hạng tử đầu\ntrong ngoặc sau dấu trừ.','Phải đổi dấu cả ba hạng tử\nthành −x² + 3x − 5.']),
 ('mul0','div','Thủ Lĩnh Lò Luyện Giả Kim · Phép nhân','Thủ Lĩnh Lò Luyện Giả Kim · Phép chia',['Tính tích 2x · (3x − 3).','Nhân 2x với từng hạng tử\nở đầu cột.','Chọn 6x² cho ô đầu và −6x cho\nô sau. Tích là 6x² − 6x.'],['Chia x² + 2x − 15 cho x + 5.','Ghép thẻ x và −3 vào ô\nThương để được x − 3.','Nhấn “Kiểm tra bằng nhân ngược”\nđể đối chiếu kết quả.'])][n-3]
 im=blank(3600,1936)
 im.paste(panel(l,'a','Pha 1 · Hành động',topic,la))
 im.paste(panel(r,'b','Pha 1 · Hành động' if n==7 else 'Pha 3 · Hợp thức hóa',sub,lb),(1824,0))
 save(im,n)
if __name__=='__main__':
 prepare()
 for i in (list(map(int,sys.argv[1:])) or range(1,8)):
  if i==1:home()
  elif i==2:grid()
  else:pair(i)

