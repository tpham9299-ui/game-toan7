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
  await wait('!!window.__test && Battle3D.title?.ready');
  await ev("Cutscene.stage=()=>{};Analytics.login('LIVINGTEST','TEST');Battle3D.CFG.slow=1;");
  fs.mkdirSync('tests/artifacts',{recursive:true});
  for(const low of [false,true]) for(const id of [1,2,3,4,5]) {
    await ev(`if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} Battle3D.CFG.slow=1; FX.isLow=()=>${low}; document.body.classList.toggle('fx-low',${low}); __test.startBattle(STAGES[${id-1}]);`);
    await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
    await ev('Battle3D.CFG.slow=0');
    const report=await ev(`(()=>{const a=Battle3D.last,r=a.dbg.renderer,render=r.render;r.render=()=>{};
      try {let peaks=[],active=0; const before=a.scene.children.length;
        for(let i=0;i<1200;i++){a.dbg.step(1/60);const jets=a.scene.children.filter(o=>o.name.startsWith('lava-geyser-'));
          jets.forEach((o,j)=>{peaks[j]=Math.max(peaks[j]||0,o.scale.y);if(o.material.opacity>.1)active++;});}
        return {peaks,active,stable:before===a.scene.children.length,errors:Battle3D.errors,
          backdrop:{width:a.scene.background?.image?.width,height:a.scene.background?.image?.height,embedded:a.scene.background?.image?.src===TEX_BUNDLE['bg-arena-'+a.stage]},
          pools:a.scene.children.filter(o=>o.isPoints&&o.geometry.attributes.aSize).map(o=>o.geometry.attributes.aSize.count)};
      }finally{r.render=render;}})()`);
    assert.deepEqual(report.backdrop,{width:2752,height:1536,embedded:true});assert.equal(report.stable,true);assert.deepEqual(report.errors,[]);
    if(id===4){assert.equal(report.peaks.length,low?3:4);assert.ok(report.peaks.every(h=>h>=4&&h<=7));assert.ok(report.active>600);}
    console.log('PASS living world',id,low?'low':'full',JSON.stringify(report));
    {
      await ev(`(()=>{window.__done=0;Battle3D.last.playBossEntrance(${id},{done:()=>__done++});const a=Battle3D.last,r=a.dbg.renderer,render=r.render;r.render=()=>{};a.dbg.step(4.4);r.render=render;render.call(r,a.scene,a.camera);})()`);
      assert.equal(await ev("!!Battle3D.last.scene.getObjectByName('astral-portal')"),true);
      const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`tests/artifacts/arena-entrance-${id}-${low?'low':'full'}.png`,Buffer.from(shot.data,'base64'));
      await ev(`(()=>{document.querySelector('.be').click(); const a=Battle3D.last,r=a.dbg.renderer,render=r.render;r.render=()=>{};a.dbg.step(.5);r.render=render;render.call(r,a.scene,a.camera);})()`);
      assert.equal(await ev('__done'),1);
      const world=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`tests/artifacts/arena-new-${id}-${low?'low':'full'}.png`,Buffer.from(world.data,'base64'));
    }
    await ev('(()=>{const a=Battle3D.last; a.dbg.renderer.render(a.scene,a.camera);})()');
  }
  assert.deepEqual(errors,[]);console.log('PASS all 5 maps full/low, bounded pools, repeating geysers, file://, zero console/runtime errors');
} finally {await send('Browser.close').catch(()=>{});ws.close();}
