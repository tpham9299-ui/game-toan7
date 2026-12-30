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
  for(const id of [1,4,2,3,5]){
    await ev(`Battle3D.CFG.slow=1;if(__test.getBattle()){__test.getBattle().run.abort();__test.endBattle(__test.getBattle());} __test.startBattle(STAGES[${id-1}]);`);
    await wait(`Battle3D.last?.stage===${id} && (Battle3D.last.ready || Battle3D.last.failed)`);
    assert.equal(await ev('Battle3D.last.ready'), true);
    await ev(`window.a=Battle3D.last; window.stone=a.scene.getObjectByName('challenge-stele'); window.ward=a.scene.getObjectByName('boss-shield-${id}'); Battle3D.CFG.slow=0; window.doneCount=0;
      a.playBossEntrance(${id},{done:()=>{doneCount++;__test.phase(__test.getBattle(),1);}});`);
    assert.equal(await ev('stone.visible'),false);
    await tick(2.1);
    assert.equal(await ev('stone.visible && stone.position.y<0'),true);
    if(id===4){
      await tick(.3);
      await tick(.01,true);
      await shot('stele-basalt-4');
    }
    await tick(id===4 ? 1.49 : 1.8);
    assert.equal(await ev('stone.position.y===0 && ward.visible && a.boss3.root.visible && !a.hero3.root.visible'),true);
    await tick(.5);
    assert.equal(await ev('a.hero3.root.visible && a.hero3.root.position.y>12'),true);
    await tick(.83);
    assert.equal(await ev('a.hero3.root.position.y>0 && a.hero3.root.position.y<8'),true);
    if(id===1 || id===4){await tick(.01,true);await shot('stele-descent-'+id);}
    await tick(.22);
    assert.equal(await ev('a.hero3.root.position.y===0 && a.dbg.D.shakeAmp>.5'),true);
    await tick(.85);
    assert.equal(await ev('doneCount===1 && !a.ent && stone.visible && !document.querySelector(".be") && !a.busy'),true);
    assert.equal(await ev('stone.children.at(-1).material.map.image.width'),1024);
    assert.equal(await ev('stone.children.at(-1).material.map.image.height'),512);
    assert.equal(await ev('getComputedStyle(document.querySelector(".stele")).clipPath'), 'inset(50%)');
    assert.equal(await ev('ward.children.length'), [0,6,3,1,10,2][id]);
    if(id===4) assert.equal(await ev(`(()=>{const p=a.scene.getObjectByName('basalt-platform');return !!p && p.material[0].bumpScale===.14 && !!p.material[0].bumpMap && p.geometry.parameters.shapes.curves.length===22;})()`),true);
    await wait('!document.querySelector(".banner")');
    await tick(.42);
    await tick(.01,true);
    await shot('stele-battle-'+id);
    if(id===4){
      await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      await wait('a.camera.aspect < .5');
      await tick(1.5);
      await tick(.01,true);
      assert.equal(await ev(`[-1.94,1.94].every(x=>[-.97,.97].every(y=>{
        const p=stone.children.at(-1).localToWorld(new THREE.Vector3(x,y,0)).project(a.camera);
        return Math.abs(p.x)<1 && Math.abs(p.y)<1;
      }))`),true);
      await shot('stele-mobile-4');
      await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
      await wait('a.camera.aspect > 1.7');
    }
    for(const skip of ['space','click']){
      await ev(`a.playBossEntrance(${id},{done:()=>doneCount++});`);
      await tick(skip==='space' ? 2.25 : 4.85);
      await ev(skip==='space' ? "document.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))" : "document.querySelector('.be').click()");
      assert.equal(await ev('!a.ent && stone.visible && stone.position.y===0 && !document.querySelector(".be") && a.hero3.root.position.y===0'),true);
    }
    assert.equal(await ev('doneCount'),3);
    if(id===1||id===4){
      await ev(`__test.phase(__test.getBattle(),2)`);
      assert.equal(await ev('document.querySelector(".stele").classList.contains("on-stone")'),false);
      await ev(`__test.phase(__test.getBattle(),1)`);
      assert.equal(await ev('document.querySelector(".stele").classList.contains("on-stone")'),true);
      await ev(`window.basePlay=SFX.play; window.thuds=[]; SFX.play=(key,arg)=>{if(key==='impactThud')thuds.push(arg);return basePlay(key,arg);};`);
      for(const attack of ['playHeroBasic','playHeroSkill','playHeroUltimate','playBossBasicAttack','playBossSpecialSkill','playBossUltimate']){
        const result = await ev(`(()=>{const r=a.dbg.renderer, draw=r.render; r.render=()=>{}; let hit=0, drop=0, maxLight=0; thuds.length=0;
        try{const onHit=()=>hit++; if('${attack}'==='playBossUltimate')a.boss.ult(null,onHit);else a['${attack}'](onHit);
        for(let i=0;i<720 && a.busy;i++){a.dbg.step(.01);drop=Math.max(drop,a.dbg.D.fov-a.camera.fov);
          maxLight=Math.max(maxLight,a.scene.children.find(o=>o.isPointLight&&o.distance===9).intensity);}
        return {hit,drop,maxLight,thuds:thuds.slice(),busy:a.busy};}finally{r.render=draw;}})()`);
        assert.equal(result.hit,1,JSON.stringify(result));
        assert.equal(result.busy,false);
        assert.ok(result.drop>=4.4 && result.maxLight>=7.49 && result.thuds.length>0,JSON.stringify(result));
        assert.equal(result.thuds[0], !attack.endsWith('Basic') && attack!=='playBossBasicAttack');
      }
      await ev('SFX.play=basePlay');
    }
    if(id===4){
      assert.equal(await ev(`(()=>{const r=__test.getBattle().st.explore[0], m=MathEngine, texture=stone.children.at(-1).material.map;
        const before=texture.version;
        const choice=r.cells[0].options.findIndex(o=>!o.ok);
        document.querySelector('.a-opts [data-k="'+choice+'"]').click();
        return /Gương Thử Số/.test(document.querySelector('.mirror').textContent)
          && texture.version>before && document.querySelector('.stele').classList.contains('on-stone');})()`),true);
      await tick(4);
      assert.equal(await ev(`(()=>{const b=__test.getBattle(), r=b.st.explore[0], m=MathEngine;
        for(const cell of r.cells)document.querySelector('.a-opts [data-k="'+cell.options.findIndex(o=>o.ok)+'"]').click();
        const final=r.finals.findIndex(s=>m.arraysEqual(m.parsePolyStr(s),m.solve(r.pb)));
        document.querySelector('.a-opts [data-k="'+final+'"]').click();
        return b.roundDone===r;})()`),true);
      await tick(.02);
      assert.ok(await ev('stone.children.at(-1).material.color.r>1.55'));
    }
    await ev('document.querySelector(".ward").dataset.crack="3"');
    await tick(.1);
    assert.ok(await ev('ward.children[0].children[0].material.opacity<.7'));
    await ev('document.querySelector(".ward").classList.add("broken")');
    await tick(.05);
    assert.equal(await ev('ward.visible'),false);
    console.log('PASS stage',id,'entrance, stele, shield, offline battle');
  }
  await ev(`__test.getBattle().run.abort();__test.endBattle(__test.getBattle());
    Battle3D.supported=()=>false;__test.startBattle(STAGES[0]);`);
  assert.equal(await ev('!document.querySelector(".arena.m3d") && document.querySelector(".stele").getBoundingClientRect().width > 1'),true);
  assert.deepEqual(await ev('Battle3D.errors'),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS file:// offline with zero console/runtime errors');
} finally {await send('Browser.close').catch(()=>{});ws.close();}
