import zipfile,glob,xml.etree.ElementTree as E
z=zipfile.ZipFile(glob.glob("*.backup_before_242.docx")[0])
d=E.fromstring(z.read('word/document.xml'))
w='{'+d.tag[1:].split('}')[0]+'}'
b=d.find(w+'body')
def t(p):return ''.join(x.text or '' for x in p.iter(w+'t'))
