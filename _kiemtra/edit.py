from inspectdoc import *
from copy import deepcopy
from doi_chieu import verify
verify()
def el(k,**attrs):return E.Element(q(k),{q(a):str(v) for a,v in attrs.items()})
def sub(p,k,**attrs):
 x=el(k,**attrs);p.append(x);return x
def put(x,s):
 x.text=s
 if s and (s[0].isspace() or s[-1].isspace()):x.set('{http://www.w3.org/XML/1998/namespace}space','preserve')
def setprop(p,k,v=None):
 x=p.find(q(k))
 if x is None:
  x=el(k)
  order='pStyle keepNext keepLines pageBreakBefore widowControl numPr tabs spacing ind jc outlineLvl rPr sectPr'.split()
  pos=next((j for j,t in enumerate(p) if t.tag.split('}')[-1] in order and order.index(t.tag.split('}')[-1])>order.index(k)),len(p))
  p.insert(pos,x)
 if v is not None:x.set(q('val'),v)
 return x
def prop(p,k,v=None):return setprop(p.find(q('pPr')),k,v)
def fmt(size,bold=False,italic=False):
 r=el('rPr');sub(r,'rFonts',ascii='Times New Roman',hAnsi='Times New Roman',cs='Times New Roman')
 if bold:sub(r,'b');sub(r,'bCs')
 if italic:sub(r,'i');sub(r,'iCs')
 sub(r,'color',val='000000');sub(r,'sz',val=size);sub(r,'szCs',val=size)
 return r
def math(s):
 m=el('m:oMath')
 def mr(p,t):
  r=sub(p,'m:r');pr=sub(r,'rPr');sub(pr,'rFonts',ascii='Times New Roman',hAnsi='Times New Roman');sub(pr,'sz',val='26')
  put(sub(r,'m:t'),t)
 for part in re.split('(x²)',s):
  if part=='x²':
   sup=sub(m,'m:sSup');mr(sub(sup,'m:e'),'x');mr(sub(sup,'m:sup'),'2')
  elif part:mr(m,part)
 return m
def edit(i,updates):
 p=b[i];ts=list(p.iter(q('t')))
 for j,s in updates.items():
  t=ts[j];a=s.split('$');assert len(a)%2
  put(t,a[0])
  if len(a)>1:
   rr=next(r for r in p if t in list(r));idx=list(p).index(rr)+1
   assert len(list(rr.iter(q('t'))))==1
   for j,s in enumerate(a[1:],1):
    if j%2:r=math(s)
    else:
     r=deepcopy(rr);put(r.find(q('t')),s)
     for v in alln(r,'w:lastRenderedPageBreak'):r.remove(v)
    p.insert(idx,r);idx+=1
def objects(i,ids):
 p=b[i];rr={int(fname(x)[11:-4]):r for r in p for x in r.iter(q('v:imagedata'))}
 assert sorted(rr)==sorted(ids)
 it=iter(ids);p[:]=[rr[next(it)] if r in rr.values() else r for r in p]
def stage_blocks():
 # Isolate all three sections before reinsertion. The input already uses the requested numbering.
 tokens=['__TMP_M3__','__TMP_M4__','__TMP_M5__']
 temp={t:b[a:c] for t,a,c in zip(tokens,[292,300,306],[300,306,314])}
 for i,t in enumerate(tokens,3):
  seq=temp[t]
  assert txt(seq[0]).startswith(f'2.2.{i}. Màn {i}:') and f'Trang {i}' in ''.join(map(txt,seq))
  assert any(txt(v).startswith(f'Hình 2.{i+2}.') for v in seq)
 body[292:314]=[v for t in tokens for v in temp[t]]
stage_blocks()
edit(272,{0:txt(b[272]).split('Như minh họa')[0]+'Như minh họa ở Hình 2.1, học sinh nhấn “Bắt đầu trò chơi”, chọn nhân vật, nhập mã học sinh và lớp rồi nhấn “Bắt đầu hành trình”. Trên thanh công cụ của màn hình chính, học sinh có thể mở Sổ tay Ma pháp để xem lại những quy tắc đã học hoặc chọn chế độ Đột kích lớp hay Đấu trường 2P. Giáo viên dùng mã truy cập riêng để vào Góc Giáo viên, theo dõi kết quả và xuất dữ liệu học tập sau giờ dạy.'})
edit(276,{0:txt(b[276]).replace('bốn lớp khiên','các lớp khiên')})
edit(282,{0:'Ở pha Hành động, học sinh tính sức mạnh của khiên theo quy luật ghi trên Bia đá thử thách (xem Hình 2.3a). Golem Đá Cổ Ngữ đưa ra quy luật ',3:' rồi bớt 6.',5:' Gương Thử Số bên cạnh Golem hiển thị giá trị của ',6:'. Trong hình, ',7:'. Để học sinh so sánh trường hợp biến nhận giá trị dương và âm, giáo viên có thể yêu cầu các em tính thêm với ',8:' và ',9:'. Ở lượt chơi trong hình, với ',10:', học sinh tính $2 · (−6) − 6 = −18$ rồi chọn thẻ ',15:'. Nếu chọn sai, học sinh được thử lại sau khi kiểm tra dấu của số âm và thứ tự thực hiện phép tính. Khi ',16:' thay đổi, học sinh nhận ra quy luật tính vẫn giữ nguyên. Các em ghép những mảnh ký hiệu thành biểu thức ',17:' để tính sức mạnh của khiên với mỗi giá trị của ',18:'.'})
edit(283,{6:'.”',7:' Học sinh nhận ra số âm phải được đặt trong ngoặc trước khi bình phương. Vì ',9:'. Sau khi bác bỏ lập luận của Golem, học sinh giải thêm một câu với giá trị âm khác để ',10:'kiểm chứng cách thay số. Ở pha Thể chế hóa, Viện trưởng hệ thống hóa định nghĩa và lưu ý cách thay số âm vào lũy thừa ở Trang 1 của Sổ tay Ma pháp. Học sinh làm hai câu kiểm tra độc lập để hoàn tất Màn 1.'})
edit(288,{14:' vào nhau, hai thẻ bật trở lại vị trí cũ. Trò chơi giải thích rằng hai hạng tử không đồng dạng. Tiếp tục gộp các thẻ còn lại, học sinh tính $−3x + 7x = 4x$ và $−2 − 2 = −4$. Đa thức thu gọn là $6x² + 4x − 4$.'})
edit(289,{8:'.”',9:' (xem Hình 2.4b). Để phản biện, học sinh chỉ ra rằng phải thu gọn trước khi xác định bậc. Vì ',11:' và có bậc là 1. Học sinh kiểm chứng bằng cách thu gọn và xác định bậc của một đa thức khác. Ở pha Thể chế hóa, các em xem lại quy tắc ở Trang 2 của Sổ tay Ma pháp rồi trả lời hai câu kiểm tra độc lập.'})
objects(294,[136,137,138,141,143,142,139,144,140,145,146,147,148,149,150])
edit(294,{0:'Ở pha Hành động, Đại Ma Vương Zero đặt một ấn chú ứng với đa thức ',1:'. Đề bài có thể thay đổi qua các lượt chơi, chẳng hạn ',2:'. Riêng ở Hình 2.5a, Bia đá thử thách hiển thị ',3:'. Từ trái sang phải, bảy viên ngọc mang các số ',7:', −',9:' và ',10:'. Khi học sinh chọn một viên ngọc, trò chơi thay số ghi trên viên ngọc vào ',11:' và hiển thị giá trị ',12:'. Với ',13:', khi học sinh chọn viên ngọc ',14:', vòng ấn chú cho biết ',15:'. Phép tính trên màn hình cho thấy vì sao ấn chú chưa vỡ.'})
edit(295,{0:'',1:'',2:'',3:''})
prop(b[294],'keepNext')
edit(296,{1:', ấn chú mới vỡ. Chẳng hạn, ',2:' là nghiệm của ',3:', còn ở lượt chơi trong hình, ',4:' là nghiệm của ',5:' vì $P(−1) = 3 · (−1) + 3 = 0$. ',6:'Qua việc so sánh trường hợp ',7:' với trường hợp ',8:', học sinh phân biệt giá trị của đa thức với nghiệm của đa thức.'})
edit(297,{6:' là nghiệm.',12:' mới là nghiệm. Học sinh tiếp tục kiểm chứng với một đa thức khác, chẳng hạn ',13:'. Các em tìm nghiệm trước khi chọn viên ngọc để tránh thử lần lượt từng số. Ở pha Thể chế hóa, học sinh xem lại định nghĩa nghiệm ở Trang 3 của Sổ tay Ma pháp rồi trả lời hai câu kiểm tra độc lập.'})
edit(302,{0:'Ở pha Hành động, học sinh thực hiện phép cộng trước, sau đó chuyển sang phép trừ. Với phép cộng, chẳng hạn ',1:', các em giữ nguyên dấu khi bỏ ngoặc rồi kéo ',2:'',3:'thả các thẻ cùng bậc để thu được $4x² − 3x − 1$. Ở lượt trừ (xem Hình 2.6a), Kỵ Sĩ Gương Đảo Chiều đưa ra phép tính $(4x² − 5x + 3) − (−4x² + 5x − 4)$. Học sinh đổi dấu cả ba hạng tử trong ngoặc thứ hai. Dòng “Sau khi bỏ ngoặc” hiển thị $4x² − 5x + 3 + 4x² − 5x + 4$. Các em nhấn “Phá ngoặc” rồi kéo ',4:'',5:'thả các thẻ đồng dạng để thu được hiệu $8x² − 10x + 7$. Nếu học sinh chỉ đổi dấu hạng tử đầu, trò chơi làm nổi bật những thẻ còn phải đổi dấu để các em tự sửa.'})
edit(303,{2:'Bỏ dấu ngoặc ở ',4:'.”',6:'. Gộp các hạng tử đồng dạng, học sinh thu được $3x² + 5x − 5$. Các em vận dụng quy tắc vào một phép trừ khác để kiểm chứng. Ở pha Thể chế hóa, Viện trưởng hệ thống hóa cách cộng, trừ đa thức theo hàng ngang và theo cột dọc ở Trang 4 của Sổ tay Ma pháp. Học sinh trả lời hai câu kiểm tra độc lập để kết thúc màn chơi.'})
objects(308,[110,111,112,113,116,114,115,117,118,119,122,125,124,123,120,121])
edit(308,{0:'Ở pha Hành động, học sinh thực hiện phép nhân ',1:' trên lưới diện tích (xem Hình 2.7a). Tại ô giao giữa hàng ',2:' và cột ',3:', học sinh chọn thẻ ',4:'',5:' trong bốn phương án. Ba thẻ còn lại là ',7:' và ',8:'. ',9:'Ở ô thứ hai, học sinh tính $2x · (−3) = −6x$. Cộng hai tích, các em được $6x² − 6x$. Sang lượt nhân hai nhị thức ở Hình 2.2a, học sinh điền đủ bốn tích vào lưới và thu gọn $(x + 5)(x − 3) = x² − 3x + 5x − 15 = x² + 2x − 15$. Trò chơi dùng chính kết quả này để đặt bài toán ngược ',10:' (xem Hình 2.7b). ',11:'Biết một cạnh là đa thức chia ',12:' và diện tích là đa thức bị chia ',13:', học sinh tìm cạnh còn lại. Sáu thẻ từ trái sang phải là ',18:' và ',19:'. Học sinh kéo thẻ $x$ và $−3$ vào ô Thương để được $x − 3$, sau đó nhấn ',23:'',24:'. Tích $(x + 5)(x − 3)$ trùng với đa thức bị chia, do đó phép chia có dư bằng 0.'})
edit(309,{0:'Sang pha Phát biểu, học sinh đối chiếu hai tích và thương ở mục “Những gì em đã tìm thấy” (xem Hình 2.2b). Các em ghép những mảnh từ để nêu quy tắc nhân hai đa thức và điều kiện dừng phép chia khi đa thức dư khác 0 có bậc nhỏ hơn bậc của đa thức chia. Ở pha Hợp thức hóa, Thủ Lĩnh Lò Luyện Giả Kim đưa ra khẳng định sai: ',4:'.”',5:' Học sinh chọn phương án phản biện phù hợp (xem Hình 2.2c) và chỉ rõ hai tích chéo bị bỏ sót là '})
edit(339,{0:'Năm màn chơi được sắp xếp theo đúng trình tự các bài học trong Chương VII của sách Toán 7, tập hai (Kết nối tri thức với cuộc sống). Học sinh hoàn thành trọn vẹn Màn 3 về nghiệm của đa thức một biến ở Tiết 3 của Bài 25, sau đó chuyển sang Màn 4 về phép cộng và phép trừ (Bài 26) rồi đến Màn 5 về phép nhân và phép chia (Bài 27–28). Ở Tiết 1 của Bài 26, giáo viên chỉ minh họa lượt cộng hai đa thức. Giáo viên dành trọn lượt chơi Màn 4 cho Tiết 2 để học sinh trải qua đủ bốn pha trong cùng một tiết học. Tùy điều kiện thiết bị, giáo viên có thể tổ chức cho học sinh chơi cá nhân, làm việc theo nhóm đôi hoặc trình chiếu chung kết hợp với chế độ Đột kích cả lớp.'})

