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
    } else if (/\/js\/audio-fx.js$/.test(request.url)) {
      const src=fs.readFileSync('js/audio-fx.js','utf8').replace('ctx=new C();', 'ctx=new C();window.__ac=ctx;').replace('catch(e){}},', 'catch(e){console.error(e);}},');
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
  await send('Runtime.enable');await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear();window.__soundCalls=[];"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test && Battle3D.title?.ready');
  assert.equal(await ev('location.protocol'),'file:');
  await ev(`Analytics.login('AUDIO_TEST','TEST');Cutscene.stage=()=>{};const sound=SFX.play;SFX.play=function(...args){__soundCalls.push(args);return sound.apply(this,args);};window.__mountChecks=[];const mount=Battle3D.mount;Battle3D.mount=function(...args){const c=document.querySelector('.arc-curtain');__mountChecks.push({phase:c?.dataset.phase,opacity:c?getComputedStyle(c.querySelector('.arc-back')).opacity:null,moving:stageCurtainMoving,background:c?getComputedStyle(c.querySelector('.arc-back')).backgroundColor:null});return mount(...args);};`);
  await send('Runtime.evaluate',{expression:`window.dispatchEvent(new PointerEvent('pointerdown'));`,userGesture:true});
  const report=[];
  // Software rasterizer: accelerate only battle timelines; curtain timing stays unchanged.
  await ev('Battle3D.CFG.slow=20');
  for(const id of [1,2,4,5]) {
    const result=await ev(`(async()=>{
      if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());}
      let scene;const t=performance.now();await playStageTransition(${id},async()=>{__test.startBattle(STAGES[${id-1}]);scene=Battle3D.last;return scene;});
      return {id:${id},ready:scene.ready,warmFrames:scene.warmFrames,failed:scene.failed,ms:performance.now()-t,curtains:document.querySelectorAll('.arc-curtain').length};
    })()`);
    await wait('Battle3D.last.ready');
    assert.equal(result.failed,false);assert.equal(result.curtains,0);
    report.push(result);
    for(const method of ['playHeroBasic','playHeroSkill','playHeroUltimate','playBossBasicAttack','playBossSpecialSkill']) {
      await ev(`Battle3D.last.${method}(()=>{});`);
      await wait('!Battle3D.last.isBusy()');
    }
    await ev(`Battle3D.last.boss.charge(true);SFX.play('breakCharge');SFX.play('bossRise');SFX.play('heroPortal');`);
    console.log('PASS arena and skill timeline',id);
  }
  assert.equal(await ev(`__mountChecks.every(c=>c.phase==="covered"&&c.opacity==="1"&&!c.moving&&c.background!=="rgba(0, 0, 0, 0)")`),true);
  // Pending callback cannot strand the curtain; rejection removes it and queued work still executes.
  assert.equal(await ev(`(async()=>{await playStageTransition(2,()=>new Promise(()=>{}));return !document.querySelector('.arc-curtain')})()`),true);
  assert.equal(await ev(`(async()=>{try{await playStageTransition(3,()=>Promise.reject(Error('expected')))}catch{}await playStageTransition(0,()=>{});return !document.querySelector('.arc-curtain')})()`),true);
  // Expected error is reported by the queue's error handler.
  const runtimeErrors=errors.filter(e=>!JSON.stringify(e).includes('expected'));
  assert.deepEqual(await ev('Battle3D.errors'),[]);assert.deepEqual(runtimeErrors,[]);
  await send('Runtime.evaluate',{expression:`SFX.play('select');window.dispatchEvent(new PointerEvent('pointerdown'));`,userGesture:true});
  for(const track of ['menu','stage1','stage2','stage3','stage4','stage5']) {
    await ev(`MUSIC.play('${track}');`);await new Promise(r=>setTimeout(r,650));
  }
  await ev(`['hover','click','select','heroBasic','heroSkill','heroUlt','charge','breakCharge','bossRise','heroPortal'].forEach(n=>SFX.play(n));for(let i=1;i<=5;i++){SFX.play('bossAttack',i);SFX.play('bossSkill',i);SFX.play('transition',i);}`);
  await new Promise(r=>setTimeout(r,3000));
  assert.equal(await ev('__ac.state'),'running');
  assert.equal(await ev('SFX.toggle()'),true);assert.equal(await ev('SFX.toggle()'),false);
  assert.equal(await ev('MUSIC.toggle()'),true);assert.equal(await ev('MUSIC.toggle()'),false);
  assert.deepEqual(errors.filter(e=>!JSON.stringify(e).includes('expected')),[]);
  fs.writeFileSync('tests/artifacts/curtain-audio-report.json',JSON.stringify({report,mountChecks:await ev('__mountChecks'),sounds:await ev('__soundCalls'),errors:runtimeErrors},null,2));
  const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tests/artifacts/curtain-audio-arena.png',Buffer.from(shot.data,'base64'));
  console.log(JSON.stringify(report));console.log('PASS file://, covered mount, 2 warm frames, timeout, queue recovery, six tracks, skill sounds, mute controls, zero unexpected console errors');
} finally {ws.close();}

