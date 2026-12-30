// Start an isolated headless Edge with --remote-debugging-port=9334 before running.
// Verifies atmospheric pools, full/low variants, pressure cycles, defeat visibility and offline loading.
// Use --disable-gpu --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader
// for software rendering. CDP_PORT overrides the port; never use a personal browser profile.
// CDP instrumentation exposes app internals only in this test browser, never in shipped JS.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const tabs = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || 9334}/json/list`)).json();
// RAGE_STAGE=1..5 and RAGE_LOW=1 select one isolated smoke run.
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
      const src = fs.readFileSync('js/app.js','utf8').replace('Assets.boot();', 'window.__test = {startBattle, postQuiz, resumeJourney, showLogin, enterStage, endBattle, getBattle: () => B}; Assets.boot();');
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
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear();localStorage.setItem('dcds3_demo','false');"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test && !!window.FBX_BUNDLE && Battle3D.supported()');
  await ev("Cutscene.stage=()=>{};Analytics.login('LIVINGTEST','TEST');Battle3D.CFG.slow=1;");
  fs.mkdirSync('tests/artifacts',{recursive:true});
  for(const low of [process.env.RAGE_LOW === '1']) for(const id of [Number(process.env.RAGE_STAGE || 1)]) {
    await ev(`if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} FX.isLow=()=>${low}; document.body.classList.toggle('fx-low',${low}); __test.startBattle(STAGES[${id-1}]); void 0;`);
    await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
    const report = await ev(`(()=>{const a=Battle3D.last; const renderer=a.dbg.renderer, render=renderer.render; renderer.render=()=>{}; a.boss.charge(true); const g=a.scene.getObjectByName('boss-rage-${id}');
      if(!g) throw Error('missing aura');
      const pos=g.getObjectByName('rage-particles').geometry.attributes.position;
      const before=Array.from(pos.array); a.dbg.step(2);
      const changed=before.some((v,i)=>v!==pos.array[i]);
      let torus=0;g.traverse(o=>{if(o.geometry?.type==='TorusGeometry')torus++});
      const count=pos.count; const calls=a.dbg.renderer.info.render.calls;
      a.boss.breakCharge(); const removed=!a.scene.getObjectByName('boss-rage-${id}');
      a.dbg.step(2);a.boss.charge(true);a.boss.charge(false);a.dbg.step(1);
      renderer.render=render; renderer.render(a.scene,a.camera); return {changed,torus,count,calls,removed,errors:Battle3D.errors};})()`);
    assert.ok(report.changed); assert.equal(report.torus,0);assert.ok(report.removed);assert.deepEqual(report.errors,[]);
    console.log('PASS rage',id,low?'low':'full',JSON.stringify(report));
  }
  await ev('Battle3D.last.boss.charge(true); Battle3D.last.dbg.step(.2);');
  const shot = await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync('tests/artifacts/rage-'+(process.env.RAGE_STAGE || 1)+'-'+(process.env.RAGE_LOW || 0)+'.png',Buffer.from(shot.data,'base64'));
  assert.deepEqual(errors,[]);console.log('PASS break/recharge/cleanup, file://, zero console/runtime errors');
} finally {await send('Browser.close').catch(()=>{});ws.close();}
