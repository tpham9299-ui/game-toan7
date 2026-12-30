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
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear(); localStorage.setItem('dcds3_demo','false');"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test && !!window.FBX_BUNDLE');
  await ev("Cutscene.stage=()=>{}; Analytics.login('STELETEST','TEST');void 0;");
  assert.equal(await ev('location.protocol'),'file:');
  const shot = async name => {
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync('tests/artifacts/' + name + '.png',Buffer.from(data,'base64'));
  };
  const tick = async (sec, render = false) => ev(`(()=>{const r=a.dbg.renderer, draw=r.render; if(!${render})r.render=()=>{};try{a.dbg.step(${sec});}finally{r.render=draw;}})()`);

  for (const id of (process.env.STAGE_ONE_ONLY ? [1] : [1,2,3,4])) {
    await ev(`Battle3D.CFG.slow=1;if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} __test.startBattle(STAGES[${id-1}]);void 0;`);
    await wait(`Battle3D.last?.stage===${id} && Battle3D.last.ready`);
    await ev(`window.a=Battle3D.last; Battle3D.CFG.slow=0; window.doneCount=0; a.playBossEntrance(${id},{done:()=>doneCount++});`);
    await tick(2.77);
    assert.equal(await ev(`!!a.scene.getObjectByName('zero-energy-chains')?.visible`),true);
    const bounds=await ev(`(()=>{const g=a.scene.getObjectByName('entrance-portal-stele');const b=new THREE.Box3().setFromObject(g.children.find(o=>o.isMesh&&o.geometry.type==='ExtrudeGeometry'));return {height:b.max.y-b.min.y,y:g.position.y};})()`);
    assert.ok(bounds.height>5 && bounds.y===0,JSON.stringify(bounds));
    await tick(.01,true);
    if(id===1)await shot('giant-stele-1');
    await tick(.1,true);
    await tick(.85,true);
    assert.equal(await ev(`!a.scene.getObjectByName('entrance-portal-stele') && !a.scene.getObjectByName('zero-energy-chains') && !a.scene.getObjectByName('zero-ground-fissures')`),true);
    await tick(2.4);
    assert.equal(await ev('doneCount===1 && !a.ent && !a.busy'),true);
    for(const t of [1.7,2.77,3.4]) {
      await ev(`a.playBossEntrance(${id},{done:()=>doneCount++});`);await tick(t);
      await ev(`document.querySelector('.be').click()`);
      assert.equal(await ev(`!a.ent && !a.busy && !a.scene.getObjectByName('entrance-portal-stele') && !a.scene.getObjectByName('zero-energy-chains') && !a.scene.getObjectByName('zero-ground-fissures') && !a.scene.getObjectByName('zero-summon-beam')`),true);
      await tick(.3,true);
    }
    console.log('PASS giant stele, eruption, chains, dissolve, three skip timings, stage',id);
  }
  await ev(`Battle3D.CFG.slow=1;__test.getBattle().run.abort();__test.endBattle(__test.getBattle()); __test.startBattle(STAGES[0],true);void 0;`);
  await wait('Battle3D.last.ready');
  await ev(`window.a=Battle3D.last;Battle3D.CFG.slow=0;a.cine.reveal(2);void 0;`);
  await tick(2.77,true);
  assert.equal(await ev(`!!a.scene.getObjectByName('zero-energy-chains')?.visible`),true);
  await tick(2,true);
  assert.equal(await ev('!a.boss3.root.visible'),true);
  await ev('a.cine.reveal(3);void 0;');await tick(.4,true);
  assert.equal(await ev('a.boss3.root.visible'),true);
  await ev('a.cine.enter(()=>{},true);void 0;');await tick(2,true);
  assert.equal(await ev(`!a.ent && !a.scene.getObjectByName('entrance-portal-stele') && !a.scene.getObjectByName('zero-energy-chains') && !a.scene.getObjectByName('zero-rune-orbit-purple') && !a.scene.getObjectByName('zero-rune-orbit-gold')`),true);
  console.log('PASS cine.reveal held summon, boss reveal, story skip cleanup');
  assert.deepEqual(await ev('Battle3D.errors'),[]);assert.deepEqual(errors,[]);
  console.log('PASS file:// offline, HTTP(S) blocked, zero console/runtime errors');
} finally {await send('Browser.close').catch(()=>{});ws.close();}
