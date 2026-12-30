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
const wait = async expr => { for (let n=0;n<120;n++) { if (await ev(expr)) return; await new Promise(r=>setTimeout(r,500)); } throw Error('Timeout: '+expr); };
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear(); localStorage.setItem('dcds3_demo','false');"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test && Battle3D.title?.ready');
  await ev(`window.__scene=null; const render=THREE.WebGLRenderer.prototype.render;
    // renderer.render is an instance method in r128.
    const r=Battle3D.title.renderer, original=r.render;
    r.render=function(s,c){window.__scene=s;window.__camera=c;return original.call(this,s,c)};
    Cutscene.stage=()=>{}; Analytics.login('PBRTEST','TEST');`);
  const artifacts='tests/artifacts'; fs.mkdirSync(artifacts,{recursive:true});
  for(let id=1;id<=5;id++) {
    await ev(`if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} __test.startBattle(STAGES[${id-1}]);`);
    await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
    await ev('Battle3D.last.dbg.step(.016)');
    const report=await ev(`(()=>{const textures=new Set(), meshes=[]; __scene.traverse(o=>{if(!o.isMesh)return; const mats=Array.isArray(o.material)?o.material:[o.material]; for(const m of mats)if(m.bumpMap?.name.startsWith('surface:')){textures.add(m.bumpMap.uuid); meshes.push({type:o.geometry.type,scale:m.bumpScale,name:m.bumpMap.name,emission:!!m.emissiveMap,validEmission:!!m.emissive?.isColor && Number.isFinite(m.emissive.r)});}});return {meshes,textures:textures.size,errors:Battle3D.errors};})()`);
    assert.ok(report.meshes.length>5,JSON.stringify(report)); assert.deepEqual(report.errors,[]);
    if(id===4){assert.ok(report.meshes.some(m=>m.scale===.08)); assert.ok(report.meshes.filter(m=>m.type==='TorusGeometry').length>=4);}
    if(id===5) { assert.ok(report.meshes.some(m=>m.emission)); assert.ok(report.meshes.every(m=>m.validEmission)); }
    console.log('PASS materials map '+id,JSON.stringify({meshes:report.meshes.length,heightMaps:report.textures}));
    const shot=await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`${artifacts}/pbr-map-${id}.png`,Buffer.from(shot.data,'base64'));
    // Observe disposal on the actual shared CanvasTextures.
    await ev(`window.__disposed=0; window.__owned=new Set(); __scene.traverse(o=>{if(!o.material)return;for(const m of (Array.isArray(o.material)?o.material:[o.material]))for(const key of ['map','bumpMap','emissiveMap'])if(m[key]?.name.startsWith('surface:'))__owned.add(m[key]);}); __owned.forEach(t=>t.addEventListener('dispose',()=>__disposed++)); __test.getBattle().run.abort(); __test.endBattle(__test.getBattle());`);
    assert.equal(await ev('__disposed'),await ev('__owned.size'));
    console.log('PASS dispose map '+id);
  }
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('PASS file://, 0 console errors / runtime exceptions, HTTP(S) blocked');
} finally {await send('Browser.close').catch(()=>{});ws.close();}
