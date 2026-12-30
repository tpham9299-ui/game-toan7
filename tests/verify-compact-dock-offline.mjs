// Start an isolated headless Edge with --remote-debugging-port=9334 before running.
// Use --disable-gpu --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader
// for software rendering. CDP_PORT overrides the port; never use a personal browser profile.
// CDP instrumentation exposes app internals only in this test browser, never in shipped JS.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const tabs = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || 9334}/json/list`)).json();
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, {once:true}));
let seq = 0; const pending = new Map(), errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, {resolve,reject}); ws.send(JSON.stringify({id,method,params}));
});
ws.onmessage = async e => {
  const m = JSON.parse(e.data);
  if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args);
  if (m.method === 'Fetch.requestPaused') {
    const {requestId,request} = m.params;
    if (/\/js\/app.js$/.test(request.url)) {
      const src = fs.readFileSync('js/app.js','utf8').replace('Assets.boot();', 'window.__test = {startBattle, postQuiz, resumeJourney, showLogin, enterStage, endBattle, phase, getBattle: () => B}; Assets.boot();');
      await send('Fetch.fulfillRequest',{requestId,responseCode:200,body:Buffer.from(src).toString('base64')});
    } else if (/^https?:/.test(request.url)) await send('Fetch.failRequest',{requestId,errorReason:'InternetDisconnected'});
    else await send('Fetch.continueRequest',{requestId});
  }
};
const ev = async expression => {
  const r = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};
const wait = async expr => { for (let n=0;n<120;n++) { if (await ev(expr)) return; await new Promise(r=>setTimeout(r,500)); } throw Error('Timeout: '+expr); };

try {
 await send('Runtime.enable'); await send('Page.enable');
 await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear();localStorage.setItem('dcds3_demo','false');"});
 await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
 await wait('!!window.__test && !!window.FBX_BUNDLE');
 await ev("Cutscene.stage=()=>{};Analytics.login('COMPACT','TEST');");
 for (const [width,height] of [[1366,768],[1920,1080]]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  for (const id of [1,2,3,4,5]) {
   await ev(`Battle3D.CFG.slow=1;if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());}__test.startBattle(STAGES[${id-1}]);void 0;`);
   await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
   await ev(`Battle3D.last.playBossEntrance(${id},{done:()=>__test.phase(__test.getBattle(),1)});document.querySelector('.be').click();Battle3D.CFG.slow=0;`);
   await new Promise(r=>setTimeout(r,800));
   const rounds=await ev(`__test.getBattle().st.explore.map((r,i)=>({type:r.type,i}))`);
   for (const {type,i} of rounds) {
    // Mount each actual generated round; UI actions and feedback still run normally.
    await ev(`(()=>{const b=__test.getBattle(),r=b.st.explore[${i}];window.__round=r;window.__api={info:h=>{const n=b.el.querySelector('.challenge-note');n.hidden=false;n.innerHTML=h;},wrong:(c,h)=>__api.info(h),solved:h=>__api.info(h),core:()=>{}};Mechanics.mount(b.el.querySelector('.host'),r,__api);})()`);
    if(type==='forge') await ev(`(()=>{if(__round.fixed){const v=MathEngine.polyEval(__round.poly,__round.turns[0]);document.querySelector('.host .card[data-v="'+v+'"]').click();}})()`);
    if(type==='forge') {
     await new Promise(r=>setTimeout(r,1300));
     await ev(`document.querySelector('.host [data-a=open]')?.click()`);
    }
    await new Promise(r=>setTimeout(r,600));
    const check=async label=>{
     const report=await ev(`(()=>{const p=document.querySelector('.panel'),h=p.querySelector('.host'),r=p.getBoundingClientRect();const scrolls=[document.documentElement,...document.querySelectorAll('.arena,.panel,.panel *')].filter(e=>{const s=getComputedStyle(e);return e.getClientRects().length&&((['auto','scroll'].includes(s.overflowY)&&e.scrollHeight>e.clientHeight+1)||(['auto','scroll'].includes(s.overflowX)&&e.scrollWidth>e.clientWidth+1))}).map(e=>e.className);return {arenaClass:document.querySelector(".arena").className,camera:Battle3D.last.camera.view,height:r.height,top:r.top,hostHeight:h.getBoundingClientRect().height,scrolls,buttons:[...h.querySelectorAll('button')].filter(e=>e.getClientRects().length).filter(e=>{const r=e.getBoundingClientRect();return r.bottom>innerHeight+1||r.top<0||r.right>innerWidth+1||r.left<0}).map(e=>e.textContent),pageOverflow:document.documentElement.scrollHeight>innerHeight,overflow:getComputedStyle(p).overflow};})()`);
     console.log(JSON.stringify({width,id,type,i,label,...report}));
     assert.ok(report.height<=height*.27+1,'dock height');assert.deepEqual(report.scrolls,[]);assert.deepEqual(report.buttons,[]);assert.equal(report.pageOverflow,false);assert.equal(report.overflow,'visible');
    };
    await check('initial');
    if(type==='forge') {
     await ev(`document.querySelector('.host [data-a=cast]').click()`); await check('incomplete');
     await ev(`(()=>{for(const [slot,idx] of [['coef',__round.hand.findIndex(t=>t.v===__round.poly[1])],['x',__round.hand.findIndex(t=>t.x)],['cons',__round.hand.findIndex((t,j)=>t.v===__round.poly[0]&&j!==__round.hand.findIndex(u=>u.v===__round.poly[1]))]]){if(idx<0)throw Error('missing card');const c=document.querySelector('.hand [data-i="'+idx+'"]');c.click();}})()`);
     assert.equal(await ev("document.querySelectorAll('.slot .card').length"),3);await check('selected');
     await ev('(()=>{const a=Battle3D.last,r=a.dbg.renderer,draw=r.render;r.render=()=>{};a.dbg.step(3);r.render=draw;draw.call(r,a.scene,a.camera);})()');
     const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`tests/artifacts/compact-forge-${width}-${i}.png`,Buffer.from(shot.data,'base64'));
     await ev(`document.querySelector('.host [data-a=cast]').click()`);assert.equal(await ev("!!document.querySelector('.turn')"),true);await check('cast');
    }
    await ev(`__api.info('Long feedback: <b>Check the expression.</b><br>'+ 'Cards and primary actions must remain visible. '.repeat(12))`);await check('long-feedback');
    await ev('(()=>{const a=Battle3D.last,r=a.dbg.renderer,draw=r.render;r.render=()=>{};a.dbg.step(3);r.render=draw;draw.call(r,a.scene,a.camera);})()');
     const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`tests/artifacts/compact-${id}-${width}-${i}.png`,Buffer.from(shot.data,'base64'));
   }
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS file:// offline, both desktop sizes, all exploration rounds, feedback and forge actions, zero console/runtime errors');
} finally {ws.close();}


