"""Tạo các bản in từ ảnh và tọa độ do chup.cjs ghi cùng thời điểm."""
import json, math, sys, os
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parent
RAW=ROOT/'anh_goc'
OUT=ROOT.parent
S=2
RED='#AD1237'
NAVY='#112945'
INK='#101B29'
GOLD='#FFDB87'
FAINT='#F1F5F9'
WHITE='#FFFFFF'
BORDER='#B6C4D1'
names=['Man_hinh_chinh','Cau_truc_4_pha','Man_1_Golem','Man_2_Phap_Su','Man_3_Zero','Man_4_Ky_Si','Man_5_Thu_Linh']
titles=['Màn hình chính và các bước ghi danh','Cấu trúc bốn pha của tình huống dạy học','Màn 1 · Golem Đá Cổ Ngữ','Màn 2 · Pháp Sư Hỗn Loạn','Màn 3 · Đại Ma Vương Zero','Màn 4 · Kỵ Sĩ Gương Đảo Chiều','Màn 5 · Thủ Lĩnh Lò Luyện Giả Kim']
def fn(i):return f'Hinh_2_{i}_{names[i-1]}.png'
def pt(*xy):return tuple(round(a*S) for a in xy)
def canvas(w,h,col=WHITE):return Image.new('RGB',pt(w,h),col)
@lru_cache(None)
def font(n):
    return ImageFont.truetype(os.environ.get('THESIS_FONT','segoeuib.ttf'),round(n*S))
def label(im,x,y,text,size,col=INK,anchor='lm',limit=None):
    d=ImageDraw.Draw(im)
    f=font(size)
    if limit and d.textlength(text,font=f)>limit*S+1:raise ValueError((text,round(d.textlength(text,font=f)/S),limit))
    d.text(pt(x,y-2),text,font=f,fill=col,anchor=anchor)
def tile(im,box,fill,outline=None,r=17):
    ImageDraw.Draw(im).rounded_rectangle(pt(*box),r*S,fill,outline,2*S)
def dot(im,x,y,n,r=32,edge=4):
    d=ImageDraw.Draw(im)
    d.ellipse(pt(x-r,y-r,x+r,y+r),RED,WHITE,round(edge*S))
    f=font(r*1.22)
    t=str(n)
    l,u,b,v=d.textbbox((0,0),t,font=f)
    d.text((round(x*S-(b+l)/2),round(y*S-(v+u)/2)),t,WHITE,font=f)
def mark(im,n,center,*ends,r=32):
    x,y=center
    assert r<=x<=im.width/S-r and r<=y<=im.height/S-r,(center,n)
    d=ImageDraw.Draw(im)
    for a,b in ends:
        assert 0<=a<im.width/S and 0<=b<im.height/S,(a,b,n)
        length=math.hypot(a-x,b-y)
        assert length>r*1.58,(n,center,a,b)
        dx,dy=(a-x)/length,(b-y)/length
        def point(t,h):return pt(a-dx*t-dy*h,b-dy*t+dx*h)
        u=min(1,(length-r)/(r*1.18))*r/32
        shape=[point(0,0),point(30*u,-16*u),point(27*u,-5*u),point(length,-5*u),point(length,5*u),point(27*u,5*u),point(30*u,16*u)]
        d.line(shape+[shape[0]],WHITE,round(7*S*r/32),joint='curve')
        d.polygon(shape,RED)
    dot(im,x,y,n,r,r/8)
def paste(im,sub,x,y):im.paste(sub,pt(x,y))
@lru_cache(None)
def meta(k):return json.loads((RAW/(k+'.json')).read_text(encoding='utf8'))
def sel(k,cls='',**attrs):
    return [e for e in meta(k)['els'] if (not cls or cls in e['cls'].split()) and all(e.get(a)==v for a,v in attrs.items())]
def rect(k,cls='',idx=0,**attrs):return sel(k,cls,**attrs)[idx]['rect']
def side(q,edge='R',f=.5,g=7):
    x,y,w,h=q
    return {'L':(x-g,y+h*f),'R':(x+w+g,y+h*f),'T':(x+w*f,y-g),'B':(x+w*f,y+h+g)}[edge]
def aim(im,k,n,q,edge='R',dist=128,dy=0,r=32,f=.5):
    a,b=side(q,edge,f)
    mark(im,n,(a+dist*(1 if edge=='R' else -1),b+dy),(a,b),r=r)
def raw(k):
    with Image.open(RAW/(k+'.png')) as p:
        assert p.size==pt(1600,900)
        return p.convert('RGB')
def crop(im,box,w,h):return im.crop(pt(*box)).resize(pt(w,h),Image.Resampling.LANCZOS)
def heading(w,letter,title,topic=''):
    im=canvas(w,76,NAVY)
    label(im,24,37,'('+letter+')',40,GOLD)
    label(im,101,38,title,38,WHITE,limit=w-121)
    if topic:label(im,w-24,39,topic,33,'#DCEBFA','rm',w-600)
    return im
def strip(w,items,h=144,size=35,start=1,weights=None):
    im=canvas(w,h,FAINT)
    weights=weights or [1]*len(items)
    x=14
    unit=(w-28-(len(items)-1)*12)/sum(weights)
    for i,(t,weight) in enumerate(zip(items,weights)):
        col=unit*weight
        tile(im,(x,12,x+col,h-12),WHITE,BORDER)
        dot(im,x+41,h/2,i+start,26,0)
        lines=t.split('\n')
        fs=size
        while any(font(fs).getlength(s)>(col-96)*S for s in lines):fs-=.5
        if fs<31:raise ValueError((fs,t,col))
        for j,s in enumerate(lines):
            label(im,x+80,h/2+(j-(len(lines)-1)*.5)*fs*1.23,s,fs,limit=col-95)
        x+=col+12
    return im
def stack(*ims,gap=0):
    w=ims[0].width//S
    out=canvas(w,sum(i.height//S for i in ims)+(len(ims)-1)*gap)
    y=0
    for i in ims:
        assert i.width==w*S
        paste(out,i,0,y)
        y+=i.height//S+gap
    return out
def save(im,i):
    file=OUT/fn(i)
    im.save(file,compress_level=5,dpi=(560,560))
    print(file.name,im.size,flush=True)

def home():
    im=raw('home')
    q=lambda a:rect('home',a=a)
    aim(im,'home',3,q('start'),'R',142)
    for n,key in [(4,'book'),(6,'gv')]:
        a,b=side(q(key),'B')
        mark(im,n,(a,b+108),(a,b))
    t1,t2=[side(q(s),'B') for s in ['raid','duel']]
    mark(im,5,((t1[0]+t2[0])/2,t1[1]+114),t1,t2)
    left=raw('choose')
    a,b=side(rect('choose','hero-card'),'T',.16)
    mark(left,1,(a+51,b-74),(a,b),r=34)
    right=raw('enroll')
    ends=[side(e['rect'],'R') for e in sel('enroll',tag='INPUT')]
    a,b=ends[0]
    mark(right,2,(a+71,(b+ends[1][1])/2),*ends,r=30)
    pair=canvas(1600,662)
    paste(pair,crop(left,(283,75,1317,825),914,662),0,0)
    paste(pair,crop(right,(782,170,1390,766),676,662),924,0)
    notes=[strip(1600,['Chọn nhân vật học trò.','Nhập mã học sinh và lớp.'],116,37),
           strip(1600,['Nhấn “Bắt đầu trò chơi”.','Mở Sổ tay Ma pháp.'],116,37,3),
           strip(1600,['Chọn chế độ Đột kích lớp\nhoặc Đấu trường 2P.','Vào Góc Giáo viên để xuất\ndữ liệu học tập.'],140,36,5)]
    save(stack(im,canvas(1600,10),pair,*notes),1)

def grid():
    def cell(k,letter,title,lines):
        im=raw(k)
        r=58
        if k=='s5':
            a,b=side(rect(k,'phases'),'R')
            mark(im,1,(a+107,b+1),(a,b),r=45)
            aim(im,k,2,rect(k,'agrid'),'L',144,0,r)
        elif k=='words':
            aim(im,k,1,rect(k,'stele'),'R',153,0,r)
            aim(im,k,2,rect(k,'chip'),'L',152,-29,r)
        elif k=='r5':
            aim(im,k,1,rect(k,'stele'),'R',155,0,r)
            correct(im,k,r)
        else:

            a,b=side(rect(k,'fresh'),'T',.8,1)
            mark(im,1,(a,b-114),(a,b),r=r)
            q=rect(k,'trap',-1)
            a,b=side(q,'B',.29)
            mark(im,2,(a,b+123),(a,b),r=r)
        pic=im.resize(pt(788,443),Image.Resampling.LANCZOS)
        return stack(heading(788,letter,title),pic,*[strip(788,[s],165,35,i+1) for i,s in enumerate(lines)])
    cells=[cell('s5','a','Pha 1 · Hành động',[
              'Thanh tiến độ cho biết học sinh\nđang ở pha nào trong bốn pha.',
              'Điền từng tích vào lưới để tính\n(x − 4)(x + 2).']),
           cell('words','b','Pha 2 · Phát biểu',[
              'Đối chiếu các kết quả ở mục\n“Những gì em đã tìm thấy”.',
              'Ghép các mảnh từ vào chỗ trống\nđể hoàn thiện quy tắc.']),
           cell('r5','c','Pha 3 · Hợp thức hóa',[
              'Kiểm tra lập luận của Thủ lĩnh\nrằng (x + 2)(x + 3) = x² + 6.',
              'Chọn lời phản biện chỉ ra hai\ntích chéo bị bỏ sót là 3x và 2x.']),
           cell('page5','d','Pha 4 · Thể chế hóa',[
              'Sổ tay Ma pháp tổng kết quy tắc\nnhân và chia đa thức.',
              'Mục “Cẩn thận” nhắc tránh sót\ntích chéo và kiểm tra bậc của dư.'])]
    out=canvas(1600,1722)
    for i,c in enumerate(cells):paste(out,c,(i%2)*812,(i//2)*873)
    save(out,2)
def correct(im,k,r=32):
    q=rect(k,'stmt',i=str(meta(k)['correct']))
    assert q[0]<400 or q[0]>950
    aim(im,k,2,q,'L' if q[0]<400 else 'R',145,0,r)

def action(i):
    k=['','s1','s2','s3','flip','s5'][i]
    im=raw(k)
    aim(im,k,1,rect(k,'stele'),'R',137,0,32,.58)
    if i==1:
        core=meta(k)['core']
        a,b=core['x'],core['y']
        mark(im,2,(a+196,b-23),(a+75,b-11))
        x,y=meta(k)['crystal'].values()
        d=ImageDraw.Draw(im)
        for radius,col,wd in [(32,WHITE,7),(30,RED,3)]:
            d.ellipse(pt(x-radius,y-radius,x+radius,y+radius),outline=col,width=wd*S)
        aim(im,k,3,sel(k,'hand')[0]['inner'],'R',137)
        texts=['Bia đá nêu quy luật\ncủa khiên theo x.','Giá trị x của lõi phép\nđổi sau mỗi lượt.','Tính 5x − 3 rồi chọn\nthẻ số để phá khiên.']
        topic='Golem Đá Cổ Ngữ'
    elif i==2:
        assert len(sel(k,'mc'))==6
        aim(im,k,2,rect(k,'mc'),'L',142,0,32,.71)
        x,y,w,h=rect(k,'mc',-2)
        right=rect(k,'mc',-1)
        group=(x-5,y-5,right[0]+right[2]+5,y+h+5)
        d=ImageDraw.Draw(im)
        for wd,c in [(6,WHITE),(3,RED)]:
            d.rounded_rectangle(pt(*group),radius=18*S,outline=c,width=wd*S)
        aim(im,k,3,rect(k,'mc',-1),'R',142)
        texts=['Đa thức chưa thu\ngọn có sáu hạng tử.','Màu thẻ phân biệt\nx², x và hằng số.','Kéo thả hai thẻ cùng bậc.\nThẻ khác bậc sẽ bật lại.']
        topic='Pháp Sư Hỗn Loạn'
    elif i==4:
        aim(im,k,2,rect(k,'fl-q'),'R',139)
        more=raw('s4')
        aim(more,'s4',3,rect('s4','mc'),'L',124,0,27)
        y=rect('s4','panel')[1]-3
        more=crop(more,(158,y,1442,900),1600,round((900-y)*1600/1284))
        im=stack(im,more,gap=7)
        texts=['Mỗi đa thức nằm\ntrong một cặp ngoặc.','Đảo dấu cả ba hạng tử\ncủa Q(x) rồi phá ngoặc.','Kéo thả để gộp các\nthẻ cùng bậc.']
        topic='Kỵ Sĩ Gương Đảo Chiều'
    elif i==5:
        aim(im,k,2,rect(k,'agrid'),'L',140)
        opts=meta(k)['round']['cells'][0]['options']
        idx=next(j for j,v in enumerate(opts) if v.get('ok'))
        assert opts[idx]['v']==[0,0,1] and idx in (0,3)
        answer=next(e['rect'] for e in sel(k,tag='BUTTON') if e.get('k')==str(idx))
        aim(im,k,3,answer,'L' if idx==0 else 'R',108)
        texts=['Nhân hai đa thức\n(x − 4) và (x + 2).','Lưới hàng × cột giúp\ntránh sót tích chéo.','Chọn thẻ cho từng ô.\nVới x × x, chọn x².']
        topic='Thủ Lĩnh Lò Luyện Giả Kim · Phép nhân'
    else:
        assert '≠' in sel(k,'seal-line')[0]['txt'] and len(sel(k,'no'))>=1
        aim(im,k,2,rect(k,'seal-ring'),'L',151)
        aim(im,k,3,rect(k,'challenge-note'),'R',136)
        texts=['Bia đá cho đa thức\nP(x) = 2x + 8.','Chọn ngọc số để\nnạp vào vòng ấn chú.','P(2) = 12 ≠ 0, ấn chưa vỡ.\nHãy thử số làm P(x) = 0.']
        topic='Đại Ma Vương Zero'
    weights={2:[.94,.88,1.18],4:[1,1.11,.89],3:[.84,1.01,1.15]}.get(i)
    return stack(heading(1600,'a','Pha 1 · Hành động',topic),im,strip(1600,texts,150,36,weights=weights))
def bottom(i):
    if i==5:
        k='div'
        im=raw(k)
        aim(im,k,1,rect(k,'stele'),'R',137,0,32,.58)
        aim(im,k,2,rect(k,'dq-box'),'L',95,0,29)
        a,b=side(rect(k,a='chk'),'B',.65)
        mark(im,3,(a+124,b+44),(a,b))
        notes=['Chia x² − 2x − 8\ncho x − 4.','Thả thẻ đơn thức\nvào ô Thương.','Nhấn “Kiểm tra bằng nhân\nngược” để đối chiếu kết quả.']
        return stack(heading(1600,'b','Pha 1 · Hành động','Thủ Lĩnh Lò Luyện Giả Kim · Phép chia'),im,strip(1600,notes,150,36,weights=[.8,.92,1.28]))
    k='r'+str(i)
    im=raw(k)
    aim(im,k,1,rect(k,'stele'),'R',136,0,32,.56)
    correct(im,k)
    topic,one,two={
      1:('Thay giá trị âm vào biểu thức','Golem viết −3² thay cho (−3)²\nnên tính sai bình phương.','Chọn lý do bác bỏ đúng. Vì (−3)² = 9\nnên giá trị cần tìm là 9 − 6 = 3.'),
      2:('Xác định bậc của đa thức','Pháp Sư kết luận đa thức có bậc 2\ntrước khi thu gọn.','Chọn phản biện chỉ ra các hạng tử\nbậc 2 triệt tiêu, còn 4x − 1 có bậc 1.'),
      4:('Bỏ ngoặc sau dấu trừ','Kỵ Sĩ chỉ đổi dấu hạng tử đầu tiên\ntrong ngoặc sau dấu trừ.','Chọn phản biện yêu cầu đổi dấu\ncả ba hạng tử thành −x² + 3x − 5.'),
      3:('Nhận biết nghiệm của đa thức','Zero nhầm giá trị P(0) = −6 với\nnghiệm của đa thức P(x) = 2x − 6.','Chọn phản biện dựa vào P(3) = 0.\nVậy x = 3 là nghiệm.')
    }[i]
    return stack(heading(1600,'b','Pha 3 · Hợp thức hóa',topic),im,strip(1600,[one,two],150,36))
def preview():
    sections=[]
    tall=False
    for i,title in enumerate(titles,1):
        with Image.open(OUT/fn(i)) as im:
            w,h=im.size
            tall |= h*155/w>246
            assert w in (2400,3200) and h<5650
            im.verify()
        sections.append(f'<section id="h{i}"><h2><span>Hình 2.{i}</span> {title}</h2><a href="{fn(i)}" title="Mở tệp PNG"><img alt="{title}" width="{w}" height="{h}" src="{fn(i)}"></a></section>')
    links=''.join(f'<a href="#h{i}">2.{i}</a>' for i in range(1,8))
    body="""<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mục 2.2 · Đại Chiến Đại Số V3</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#edf2f7;color:#112945;font-family:'Segoe UI',Arial,sans-serif}
nav{position:sticky;top:0;background:#112945;color:white;display:flex;gap:6px;align-items:center;justify-content:center;padding:10px;flex-wrap:wrap;z-index:2}
nav b{margin-right:18px}nav a,button{border:1px solid #ffffff55;color:white;border-radius:8px;background:#213d5d;text-decoration:none;padding:6px 12px;font:600 16px 'Segoe UI',sans-serif;cursor:pointer}
nav a:hover,button:hover,button[aria-pressed=true]{color:#112945;background:#ffdb87}
main{max-width:1080px;width:96%;margin:auto}main.paper{max-width:155mm}
header{padding:30px 0 8px}h1,h2,p{margin:0 0 12px}p{color:#42546b}
section{padding:18px;background:white;border-radius:14px;margin:20px 0 40px;scroll-margin-top:96px;box-shadow:0 2px 13px #1231}
h2{font-size:20px}span{color:#ab1337;margin-right:10px}img{display:block;width:100%;height:auto;cursor:zoom-in}
.paper section{padding:0;border-radius:0}.paper h2{padding:12px;font-size:16px;margin:0}
@media(max-width:780px){nav b{display:none}nav a,button{font-size:14px;padding:5px 8px}section{padding:4px}h2{font-size:17px}}
@page{size:A4 portrait;margin:20mm}
@media print{body{background:white}nav,header{display:none}main,main.paper{width:155mm}section,.paper section{margin:0;padding:0;box-shadow:none;break-inside:avoid;break-after:page}section:last-child{break-after:auto}h2,.paper h2{font-size:11pt;padding:0 0 4mm}}
</style><nav><b>Mục 2.2</b>"""+links+"""<button aria-pressed="false" onclick="this.setAttribute('aria-pressed',document.querySelector('main').classList.toggle('paper'))">Khổ 15,5 cm</button></nav>
<main><header><h1>Đại Chiến Đại Số V3</h1><p>Chọn số hình để chuyển nhanh. Nhấn vào ảnh để xem PNG gốc. Khi in A4, chọn tỉ lệ 100% để giữ chiều rộng 15,5 cm.</p></header>"""+''.join(sections)+'</main></html>'
    if tall:body=body.replace('155mm','145mm').replace('15,5 cm','14,5 cm')
    (OUT/'xem_truoc_7_hinh.html').write_text(body,encoding='utf8')
if __name__=='__main__':
    for n in (list(map(int,sys.argv[1:])) or range(1,8)):
        if n==1:home()
        elif n==2:grid()
        else:save(stack(action(n-2),bottom(n-2),gap=18),n)
    if all((OUT/fn(i)).is_file() for i in range(1,8)):preview()
