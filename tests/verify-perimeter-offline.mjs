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
const wait = async expr => { for (let n=0;n<120;n++) { if (await ev(expr)) return; await new Promise(r=>setTimeout(r,500)); } throw Error('Timeout: '+expr+' '+JSON.stringify(await ev('({errors:Battle3D.errors,ready:Battle3D.last?.ready,failed:Battle3D.last?.failed})'))+' console='+JSON.stringify(errors)); };
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear();localStorage.setItem('dcds3_demo','false');"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test && !!window.Battle3D');
  await ev("Cutscene.stage=()=>{};Analytics.login('LIVINGTEST','TEST');Battle3D.CFG.slow=1;");
  fs.mkdirSync('tests/artifacts',{recursive:true});
  for(const low of [false,true]) for(const id of [1,2,3,4,5]) {
    await ev(`if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} Battle3D.CFG.slow=1; FX.isLow=()=>${low}; document.body.classList.toggle('fx-low',${low}); __test.startBattle(STAGES[${id-1}]); void 0;`);
    await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
    await ev('Battle3D.CFG.slow=0');
    await ev('Battle3D.last.dbg.step(.016)');
    const report=await ev(`(()=>{const a=Battle3D.last,r=a.dbg.renderer,core=a.scene.getObjectByName('arena-perimeter-core'),halo=a.scene.getObjectByName('arena-perimeter-halo');
      const mats=[...a.hero3.mats,...a.boss3.mats];
      const textures=mats.flatMap(m=>Object.values(m).filter(v=>v?.isTexture));
      r.render(a.scene,a.camera);
      return {rings:!!core&&!!halo,fog:mats.every(m=>m.fog===false),anisotropy:textures.every(t=>t.anisotropy===r.capabilities.getMaxAnisotropy()),rim:a.boss3.mats.every(m=>!!m.userData.rimColor),errors:Battle3D.errors,drawCalls:r.info.render.calls};})()`);
    assert.equal(report.rings,true);assert.equal(report.fog,true);assert.equal(report.anisotropy,true);assert.equal(report.rim,true);assert.deepEqual(report.errors,[]);
    console.log('PASS perimeter',id,low?'low':'full',JSON.stringify(report));
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`tests/artifacts/perimeter-${id}-${low?'low':'full'}.png`,Buffer.from(shot.data,'base64'));
  }
  assert.deepEqual(errors,[]);console.log('PASS all 5 maps full/low, file:// offline, zero console/runtime errors');
} finally {await send('Browser.close').catch(()=>{});ws.close();}

