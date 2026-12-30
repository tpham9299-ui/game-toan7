from photos import *
import re
def clean(s):return s.replace('x2','x²').replace('3)2','3)²').replace('−32','−3²').replace('x4','x⁴').replace('x3','x³')
def show(k):return clean(meta(k)['body'].split('TUYỆT KỸ\n')[-1])
def poly(k):return meta(k)['round']['pb']
def mul(a,b):
 c=[0]*(len(a)+len(b)-1)
 for i,x in enumerate(a):
  for j,y in enumerate(b):c[i+j]+=x*y
 return c
def verify():
 lines=['ĐỐI CHIẾU ẢNH CHỤP VÀ LỜI VĂN MỤC 2.2','Playwright · Microsoft Edge · 1440 × 810 · hệ số 2 · PNG 2880 × 1620','Nhãn HUD gốc ghi “Màn n ▾”. Cột n/5 thể hiện vị trí trong năm màn, không chèn thêm chữ vào HUD.','Màn | HUD | Sổ tay | Kiểm tra ảnh đơn']
 for i in range(1,6):
  title=f'Sổ tay Ma pháp: trang {i} vừa được viết'
  assert title in meta('page'+str(i))['body']
  for k in ['s'+str(i),'r'+str(i),'page'+str(i),'book'+str(i)]+{4:['flip'],5:['div','mul0','words']}.get(i,[]):
   assert meta(k)['stage']==i and f'Màn {i} ▾' in meta(k)['body']
   assert Image.open(raw/(k+'.png')).size==(2880,1620)
  lines.append(f'{i}/5 | Màn {i} ▾ | Trang {i} | anh_goc/page{i}.png · {title}')
 assert meta('s1')['round']['poly']==[-6,2] and meta('s1')['round']['turns'][0]==-6 and 2*(-6)-6==-18 and (-3)**2+2*(-3)==3
 assert meta('s1')['round']['fixedOpts']==[24,-6,-18,6]
 t=poly('s2')['terms'];assert [sum(x['c'] for x in t if x['d']==j) for j in range(3)]==[-4,4,6] and 3+2-5==0
 assert meta('s3')['round']['poly']==[3,3] and 3*(-6)+3==-15 and 3*(-1)+3==0 and 2*3-6==0
 p=poly('flip');assert p['op']=='-' and [x-y for x,y in zip(p['A'],p['B'])]==[7,-10,8]
 assert [x-y for x,y in zip([0,2,4],[5,-3,1])]==[-5,5,3]
 assert mul(poly('mul0')['A'],poly('mul0')['B'])==[0,-6,6]
 assert mul(poly('s5')['A'],poly('s5')['B'])==mul(poly('div')['B'],[-3,1])==poly('div')['A']==[-15,2,1]
 assert mul([2,1],[3,1])==[6,5,1]
 lines+=['','Hình | Ảnh gốc | Nội dung trên ảnh | Đối chiếu lời văn và kết quả đã kiểm tra bằng Python',
 '2.1 | home, choose, enroll | Màn hình chính, chọn nhân vật và ghi danh | Mở đầu 2.2']
 entries=[
 ('2.2a','s5','(x + 5) · (x − 3)','2.2.5 · x² − 3x + 5x − 15 = x² + 2x − 15'),
 ('2.2b','words','NHỮNG GÌ EM ĐÃ TÌM THẤY','2.2.5 · 6x² − 6x, x² + 2x − 15 và x − 3'),
 ('2.2c','r5','(x + 2)(x + 3)','2.2.5 · Bổ sung 3x và 2x để được x² + 5x + 6'),
 ('2.2d','page5','Sổ tay Ma pháp: trang 5','2.2.5 · A = B · Q + R, bậc của dư khác 0 nhỏ hơn bậc của đa thức chia'),
 ('2.3a','s1','Khiên Golem bằng 2 lần x rồi bớt 6.','2.2.1 · x = −6, 2 · (−6) − 6 = −18'),
 ('2.3b','r1','x² + 2x','2.2.1 · (−3)² + 2 · (−3) = 9 − 6 = 3'),
 ('2.4a','s2','5x² − 3x + x² + 7x − 2 − 2','2.2.2 · 6x² + 4x − 4'),
 ('2.4b','r2','3x² + 2x² − 5x² + 4x − 1','2.2.2 · 4x − 1, bậc 1'),
 ('2.5a','s3','P(x) = 3x + 3','2.2.3 · P(−6) = 3 · (−6) + 3 = −15 ≠ 0, P(−1) = 0'),
 ('2.5b','r3','P(x) = 2x − 6','2.2.3 · P(0) = −6, P(3) = 0, nghiệm là 3'),
 ('2.6a','flip','(4x² − 5x + 3) − (−4x² + 5x − 4)','2.2.4 · 4x² − 5x + 3 + 4x² − 5x + 4 = 8x² − 10x + 7'),
 ('2.6b','r4','(4x² + 2x) − (x² − 3x + 5)','2.2.4 · −x² + 3x − 5 sau đổi dấu, hiệu là 3x² + 5x − 5'),
 ('2.7a','mul0','2x · (3x − 3)','2.2.5 · 6x² − 6x'),
 ('2.7b','div','(x² + 2x − 15) : (x + 5)','2.2.5 · x − 3, dư 0')]
 for no,k,s,v in entries:
  assert s in show(k),(k,s,show(k))
  assert meta(k)['phase']=={'words':2,'page5':4}.get(k,3 if k.startswith('r') else 1)
  if k.startswith('r'):s=re.search('“.*?”',show(k)).group()
  lines.append(f'{no} | {k}.png | {s} | {v}')
 lines+=['','Bản chép từ giao diện lúc chụp, giữ cả các phương án nhiễu. Các nhận định của thủ lĩnh cần được phản biện.']
 for no,k,_,_ in entries:
  v=show(k)
  if k=='page5':v=v[v.index('Sổ tay Ma pháp: trang 5'):]
  lines+=['',no+' · '+k+'.png',v]
 (out/'Doi_chieu_anh_va_loi_van.txt').write_text('\n'.join(lines),encoding='utf-8-sig')
 print('\n'.join(lines[:26]))
if __name__=='__main__':verify()
