from pathlib import Path
s=Path('hinh_luan_van_chuong_2/kich_ban/chup.cjs').read_text(encoding='utf8')
s=s[:s.index('async function verify')] + s[s.index('async function main'):]
s=s[:s.index('if(!only.length){')] + s[s.index('}finally{await browser'):]
s=s.replace("path.resolve(__dirname,'anh_goc')","path.resolve(__dirname,'../anh_minh_hoa_moi/anh_goc')").replace("pathToFileURL(path.resolve(base,'index.html')).href+'?qa=1'","'http://127.0.0.1:58615/index.html?qa=1'").replace('offline:true','offline:false').replace("if(only.includes('--kiem-tra'))return await verify(browser);",'').replace('1600,height:900','1440,height:810').replace('5,880','3,807')
s=s.replace('const data=await ev',"""await ev(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode().catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
  await wait(280);
  const data=await ev""").replace('return {els,','return {body:document.body.innerText,els,')
s=s.replace('if(id===5){\n   await ev(()=>__QA.phase(4))','{\n   await ev(()=>__QA.phase(4))').replace("snap('book',2600)","snap('book'+id,2600)").replace("'.bk-pane[data-p=\"5\"] [data-page=\"5\"]'","'.bk-pane[data-p=\"'+id+'\"] [data-page=\"'+id+'\"]'").replace("snap('page5',1500)","snap('page'+id,1500)")
s=s.replace('if(id===4||id===5)',"if(id===5)await snap('mul0');if(id===4||id===5)").replace('if(id===4){',"if(id===4){await snap('sub');")
s=s.replace("const p=await context.newPage();","const p=await context.newPage();await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:58615/')?r.continue():r.abort());")
Path('_kiemtra/chup.cjs').write_text(s,encoding='utf8')
