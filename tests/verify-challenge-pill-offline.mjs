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
  await ev("Cutscene.stage=()=>{}; Analytics.login('STELETEST','TEST');");
  assert.equal(await ev('location.protocol'),'file:');
  const shot = async name => {
    const {data} = await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync('tests/artifacts/' + name + '.png',Buffer.from(data,'base64'));
  };
  const tick = async (sec, render = false) => ev(`(()=>{const r=a.dbg.renderer, draw=r.render; if(!${render})r.render=()=>{};try{a.dbg.step(${sec});}finally{r.render=draw;}})()`);

  for (const id of [1,4]) {
    await ev(`Battle3D.CFG.slow=1;if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} __test.startBattle(STAGES[${id-1}]);void 0;`);
    await wait(`Battle3D.last?.stage===${id} && (Battle3D.last.ready || Battle3D.last.failed)`);
    assert.equal(await ev('Battle3D.last.ready'),true);
    await ev(`window.a=Battle3D.last; Battle3D.CFG.slow=0; a.playBossEntrance(${id},{done:()=>__test.phase(__test.getBattle(),1)});`);
    await tick(2.5);
    assert.equal(await ev("!!a.scene.getObjectByName('entrance-portal-stele')"),true);
    await tick(1.3);
    assert.equal(await ev("!!a.scene.getObjectByName('entrance-portal-stele')"),false);
    await tick(3);
    await new Promise(r=>setTimeout(r,2500));
    assert.equal(await ev("!!a.scene.getObjectByName('challenge-stele')"),false);
    for(const [width,height] of [[1366,768],[390,844]]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await new Promise(r=>setTimeout(r,500));
      const pill=await ev(`(()=>{const el=document.querySelector('.stele'),r=el.getBoundingClientRect(),s=getComputedStyle(el),h=document.querySelector('.hud').getBoundingClientRect();return {text:el.querySelector('.pb').textContent,badge:el.querySelector('.challenge-badge').textContent,center:(r.left+r.right)/2,top:r.top,bottom:r.bottom,hudBottom:h.bottom,opacity:s.opacity,radius:s.borderRadius,clip:s.clipPath};})()`);
      assert.ok(pill.text.length);assert.ok(Math.abs(pill.center-width/2)<2);assert.equal(pill.top,width<=760?96:64);assert.equal(pill.opacity,'1');assert.equal(pill.radius,'20px');assert.equal(pill.clip,'none');
      if(id===1)assert.match(pill.badge,/x = /);
      await tick(.01,true); await shot(`challenge-pill-${id}-${width}`);
      for(const cls of ['away','casting']) {
        await ev(`__test.getBattle().el.classList.add('${cls}')`);await new Promise(r=>setTimeout(r,400));
        assert.equal(await ev("getComputedStyle(document.querySelector('.stele')).opacity"),'0');
        await ev(`__test.getBattle().el.classList.remove('${cls}')`);await new Promise(r=>setTimeout(r,400));
        assert.equal(await ev("getComputedStyle(document.querySelector('.stele')).opacity"),'1');
      }
      console.log(JSON.stringify({id,width,...pill}));
    }
    await ev(`a.playBossEntrance(${id},{});document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));`);
    assert.equal(await ev("!!a.scene.getObjectByName('challenge-stele')"),false);
  }
  assert.deepEqual(errors,[]);console.log('PASS: file:// offline, stages 1/4, entrance + skip, pill + badge, casting/away, zero console errors');
} finally { ws.close(); }
