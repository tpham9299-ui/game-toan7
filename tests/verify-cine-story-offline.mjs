// Start an isolated headless Edge; set CDP_PORT to its debug port.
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
 await send('Runtime.enable'); await send('Page.enable'); await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
 await wait('!!window.__test && !!window.FBX_BUNDLE');
 await ev("Analytics.login('CINETEST','TEST');void 0");
 for(const id of [1,5]) {
  await ev(`Battle3D.CFG.slow=1;if(__test.getBattle())__test.endBattle(__test.getBattle()); __test.startBattle(STAGES[${id-1}],true);void 0;`);
  await wait('Battle3D.last.ready');
  await ev('window.a=Battle3D.last; a.dbg.renderer.render=()=>{}; Battle3D.CFG.slow=0;');
  assert.equal(await ev('!a.hero3.root.visible && !a.boss3.root.visible && !a.dbg.arena.assembly.floorGroup.visible'),true);
  await ev(`document.body.classList.add('fx-low'); Cutscene.stage(__test.getBattle().el,a,STORY.STAGE_STORY[${id}],{stage:STAGES[${id-1}],reveal:true,done:()=>a.cine.enter(()=>window.doneCount++,false)}); document.querySelector('.cs [data-a=next]').click(); a.dbg.step(2.75)`);
  assert.equal(await ev('a.dbg.arena.assembly.floorGroup.visible && !a.boss3.root.visible && !a.hero3.root.visible'),true);
  assert.equal(await ev(`!!a.scene.getObjectByName('${id===5?'zero-eclipse-blackhole':'entrance-portal-stele'}')`),true);
  await ev('a.dbg.step(5); document.querySelector(".cs [data-a=next]").click(); a.dbg.step(1.6)');
  assert.equal(await ev('a.boss3.root.visible && !a.hero3.root.visible'),true);
  await ev('window.doneCount=0; document.querySelector(".cs [data-a=next]").click(); a.dbg.step(.15)');
  assert.equal(await ev('a.hero3.root.visible && a.hero3.root.position.y>0'),true);
  await ev('a.dbg.step(2)'); assert.equal(await ev('doneCount===1 && !a.ent && a.hero3.root.position.y===0'),true);
  console.log('stage',id,'sequence passed');
  for(const step of [1,2,3]) {
   await ev(`__test.endBattle(__test.getBattle()); __test.startBattle(STAGES[${id-1}],true); Battle3D.CFG.slow=1;`);
   await wait('Battle3D.last.ready');
   await ev(`window.a=Battle3D.last; a.dbg.renderer.render=()=>{}; Battle3D.CFG.slow=0; a.cine.reveal(${step}); a.dbg.step(.3); a.cine.enter(()=>{},true); a.dbg.step(8)`);
   assert.equal(await ev('!a.ent && a.hero3.root.visible && a.boss3.root.visible && a.dbg.arena.assembly.floorGroup.visible && a.dbg.arena.assembly.floorGroup.position.y===0 && a.hero3.root.position.y===0 && !a.scene.getObjectByName("zero-eclipse-blackhole") && !a.scene.getObjectByName("entrance-portal-stele")'),true);
  }
 }
 assert.deepEqual(errors,[]); console.log('offline sequence and skip passed; zero console errors');
} finally {ws.close();}
