from doc import *
rels={el.get('Id'):el.get('Target') for el in E.fromstring(z.read('word/_rels/document.xml.rels'))}
def fname(e):return rels[e.get(q('r:id'))]
if __name__=='__main__':
 print(ns.keys())
 print([(i,rels[get(x,'.//a:blip').get(q('r:embed'))],xml(get(x,'.//wp:extent'))) for i,x in enumerate(b) if get(x,'.//a:blip') is not None])
 print([(i,xml(sec.find(q('pgMar'))),xml(sec.find(q('pgSz')))) for i,x in enumerate(b) for sec in x.iter(q('sectPr'))])
 for i in [257,268,317,324,330,337,432,591]:
  print(i, [txt(c)[:25] for c in alln(b[i],'w:tr/w:tc')[:6]],len(alln(b[i],'.//w:tblHeader')))
 print('object',len(list(d.iter(q('object')))))
 sheet=Image.new('RGB',(1390,1400),'white')
 dr=ImageDraw.Draw(sheet)
 for i in range(69,168):
  if i in [87,104,109,132]:continue
  im=Image.open(root/f'word/media/image{i}.wmf')
  im.load(dpi=165)
  x,y=(i-69)%4*348,(i-69)//4*55
  dr.text((x,y),str(i),'red')
  sheet.paste(im,(x+22,y+12))
 sheet.save(root/'math.png')
 for i in range(280,310):
  if get(b[i],'.//v:imagedata') is not None:print(i, [fname(v)[11:-4] for v in b[i].iter(q('v:imagedata'))])
