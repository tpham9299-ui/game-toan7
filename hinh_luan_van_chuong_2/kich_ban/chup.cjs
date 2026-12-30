// node chup.cjs  (Node.js 22+, Playwright, Edge/Chromium, Python + Pillow)
const fs = require('node:fs'), path = require('node:path'), {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const find = (...paths) => paths.find(p=>p && fs.existsSync(p));
const pw=process.env.PLAYWRIGHT_PATH || find(...(fs.existsSync('D:/CapCut')?fs.readdirSync('D:/CapCut').sort().reverse().map(v=>'D:/CapCut/'+v+'/Resources/common_agent/browser/node_modules/playwright/index.js'):[])) || 'playwright';
const {chromium}=require(pw);
const executablePath=find(process.env.CHROME_PATH,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe');
const base=path.resolve(__dirname,'../..'), out=path.resolve(__dirname,'anh_goc');
fs.mkdirSync(out,{recursive:true});
const url=pathToFileURL(path.resolve(base,'index.html')).href+'?qa=1';
const only=process.argv.slice(2);
async function verify(browser){
  const view=await browser.newPage({viewport:{width:1600,height:900},offline:true});
  const html=path.resolve(__dirname,'../xem_truoc_7_hinh.html');
  await view.goto(pathToFileURL(html).href);
  const sizes=await view.evaluate(async()=>{
    await Promise.all([...document.images].map(im=>im.decode()));
    return [...document.images].map(im=>[im.naturalWidth,im.naturalHeight]);
  });
  if(sizes.length!==7 || sizes.some(([w,h])=>![2400,3200].includes(w)||h<1300))throw Error(JSON.stringify(sizes));
  await view.locator('nav button').click();
  await view.emulateMedia({media:'print'});
  const print=await view.locator('section').evaluateAll(list=>list.map(el=>{
    const r=el.getBoundingClientRect();
    return [r.width,r.height].map(px=>+(px*25.4/96).toFixed(2));
  }));
  console.log('A4 (mm)',print);
  const width=sizes.some(([w,h])=>h*155/w>246)?145:155;
  if(print.some(([w,h])=>Math.abs(w-width)>.1||h>257)) throw Error('Khung in quá lớn');
  const pdf=await view.pdf({preferCSSPageSize:true,printBackground:true});
  const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
  console.log('A4:',pages);
  if(pages!==7)throw Error('Cần đúng 7 trang A4');
}
async function main(){
const browser=await chromium.launch({headless:true,executablePath,args:['--mute-audio','--disable-background-networking','--no-first-run']});
try{
if(only.includes('--kiem-tra'))return await verify(browser);
const context=await browser.newContext({viewport:{width:1600,height:900},deviceScaleFactor:2,locale:'vi-VN',offline:true});
const p=await context.newPage();
p.setDefaultTimeout(18000);
p.on('pageerror',e=>console.error(e.message));
const ev=(fn,arg)=>p.evaluate(fn,arg), wait=ms=>p.waitForTimeout(ms);
const click=async sel=>{await p.locator(sel).click();await p.mouse.move(5,880)};
await p.addInitScript(()=>{
  // Đọc tọa độ chữ x của Golem trong hệ tọa độ canvas, không đổi nét vẽ.
  const ctx=CanvasRenderingContext2D.prototype, orig=ctx.fillText;
  const draw=ctx.drawImage;
  ctx.drawImage=function(img,x,y,w,h,...args){
    if(img?.src?.includes('/boss-1.') && this.canvas.isConnected && w && h){
      const m=CUTE_META['boss-1'],r=this.canvas.getBoundingClientRect();
      const a=this.getTransform().transformPoint({x:x+w*m.core[0]/m.w,y:y+h*m.core[1]/m.h});
      window.crystal={x:r.x+a.x*r.width/this.canvas.width,y:r.y+a.y*r.height/this.canvas.height};
    }
    return draw.apply(this,arguments);
  };
  const raf=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=cb=>raf(function tick(t){if(window.holdCapture)raf(tick);else cb(t)});
  ctx.fillText=function(t,x,y,...args){
    if(/^x = /.test(t)&&this.canvas.isConnected){
      const r=this.canvas.getBoundingClientRect(), a=this.getTransform().transformPoint({x,y});
      window.corePos={x:r.x+a.x*r.width/this.canvas.width,y:r.y+a.y*r.height/this.canvas.height,t};
    }
    return orig.call(this,t,x,y,...args);
  };
});
const snap=async(name,ms=700)=>{
  await p.mouse.move(5,880);
  await wait(ms);
  await p.waitForFunction(()=>!document.querySelector('.say,.banner,.cutscene,.curtain') && document.fonts.status==='loaded');
  const data=await ev(()=>{
    window.holdCapture=true;
    const b=window.__QA.B(), round=b?.st.explore[b.idx];
    const correct=b?.st.reasoning.statements.findIndex(s=>s.ok);
    const els=[];
    for(const e of document.querySelectorAll('.login *, .arena *, .bk-body *, .bk-tabs, [role=dialog] h2')){
      const r=e.getBoundingClientRect();
      if(r.width<1||r.height<1||e.closest('svg')) continue;
      const d={cls:e.className,tag:e.tagName,...e.dataset};
      d.rect=[r.x,r.y,r.width,r.height].map(v=>+v.toFixed(2));
      d.txt=e.innerText?.slice(0,145);
      if(e.matches('.pb, .hand, .sent, .chips, .seal-line, .trap, .page ul,.challenge-note, .phases')){
        const rg=document.createRange();rg.selectNodeContents(e);
        const f=rg.getBoundingClientRect();d.inner=[f.x,f.y,f.width,f.height].map(v=>+v.toFixed(2));
      }
      els.push(d);
    }
    return {els,core:window.corePos,crystal:window.crystal,stage:b?.st.id,phase:b?.phase,correct,round};
  });
  if(data.stage && !await ev(()=>!!document.querySelector('.arena.m25')))throw Error('Cần giao diện 2.5D');
  await p.screenshot({path:path.join(out,name+'.png'),scale:'device'});
  await ev(()=>{window.holdCapture=false});
  fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(data,null,2));
  console.log(name,data.stage,data.phase,data.core||'',data.els.find(e=>e.cls==='pb')?.txt);
};
const open=async()=>{await p.goto(url,{waitUntil:'load'});await p.waitForSelector('[data-a=start]')};
if(!only.length||only.includes('0')){
 await open(); await snap('home',2200);
 await click('[data-a=start]');await snap('choose',1100);
 await click('.hero-card[data-gender=female]'); await click('[data-a=customize]'); await snap('enroll',1100);
}
for(const id of [1,2,3,4,5]){
 if(only.length&&!only.includes(String(id)))continue;
 await open();
 await ev(id=>{Analytics.login('HS01','7A1');Analytics.updatePlayer(p=>{p.done=STAGES.slice(0,id-1).map(s=>s.id);p.unlockedStage=id});Analytics.setDemo(true);__QA.enter(id)},id);
 await click('[data-a=skip]');
 await p.waitForSelector('.arena.m25:not(.cine) .host button');
 await p.waitForFunction(()=>!!__QA.B()?.run);
 await wait(3800);
 if(id===4||id===5){await ev(()=>__QA.explore(1));await wait(3000)}
 if(id===4){
   for(let i=0;i<await p.locator('.fl-q .card').count();i++)await click('.fl-q [data-k="'+i+'"]');
   await snap('flip');await click('.flipw [data-a=go]');
 }
 if(id===3){
   const v=await ev(()=>{const r=__QA.B().st.explore[0];return r.gems.find(x=>x!==0 && MathEngine.polyEval(r.poly,x)!==0)});
   // Các viên ngọc nảy liên tục, không chờ trạng thái tĩnh.
   await p.locator('.sgem[data-g="'+v+'"]').click({force:true});await p.mouse.move(5,880);
   await p.waitForFunction(()=>document.querySelector('.seal-line').textContent.includes('≠'));
   await wait(6200);
 }
 await snap('s'+id);
 if(id===5){
   await ev(()=>__QA.explore(2));await snap('div',3200);
   await ev(()=>__QA.phase(2));await snap('words',2600);
 }
 await ev(()=>{
   __QA.phase(3);
   // Dùng cách xáo đáp án có sẵn để có chỗ đặt mũi tên bên cạnh.
   const ok=__QA.B().st.reasoning.statements.findIndex(s=>s.ok);
   for(let k=0;k<25 && +document.querySelectorAll('.stmt')[1].dataset.i===ok;k++)__QA.validate(0);
 });await snap('r'+id,3700);
 if(id===5){
   await ev(()=>__QA.phase(4));await snap('book',2600);
   await click('[data-a=quiz]');await p.waitForSelector('.bk-pane[data-p="5"] [data-page="5"]');await snap('page5',1500);
 }
}
if(!only.length){
  await context.close();
  execFileSync('python',[path.join(__dirname,'ve.py')],{stdio:'inherit'});
  await verify(browser);
}
}finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
