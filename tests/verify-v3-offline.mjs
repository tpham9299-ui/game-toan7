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
      const src = fs.readFileSync('js/app.js','utf8').replace('Assets.boot();', 'window.__test = {startBattle, postQuiz, resumeJourney, showMap, showLogin, enterStage, endBattle, getBattle: () => B}; Assets.boot();');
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
  await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:2,mobile:false});
  await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.clear(); localStorage.setItem('dcds3_demo','false');"});
  await send('Page.navigate',{url:pathToFileURL(fs.realpathSync('index.html')).href});
  await wait('!!window.__test');
  assert.equal(await ev("location.protocol"),'file:');
  const artifacts = process.env.DCDS_ARTIFACTS || 'tests/artifacts';
  fs.mkdirSync(artifacts, {recursive:true});
  await wait('Battle3D.title?.ready');
  await ev('window.__titleRenderer = Battle3D.title.renderer');
  for (const [width,height] of [[1366,768],[1920,1080],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    const shot = await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`${artifacts}/title-${width}.png`,Buffer.from(shot.data,'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await ev(`window.__coverChecks=[]; const mount=Battle3D.mount; Battle3D.mount=(...args)=>{const curtain=document.querySelector('.stg-tr'); if (window.__entering) {window.__entering=false; __coverChecks.push(curtain instanceof HTMLCanvasElement && curtain.width >= innerWidth && curtain.height >= innerHeight && getComputedStyle(curtain).opacity==='1' && curtain.getAnimations().every(a=>a.playState==='finished'));} return mount(...args)};`);
  await ev(`window.__flow=[]; const full=Cutscene.full; Cutscene.full=(s,o)=>{__flow.push('story'); return full(s,o)}; const tr=playStageTransition; window.playStageTransition=(id,cb)=>{__flow.push('transition:'+id); tr(id,async()=>{window.__entering=true; try {await cb();} finally {window.__entering=false;}})}; const f=document.querySelector('form'); f.code.value='HS01'; f.cls.value='7A'; f.requestSubmit();`);
  await wait("!!document.querySelector('.cs [data-a=skip]')");
  await ev("document.querySelector('.cs [data-a=skip]').click()");
  await wait('!!Battle3D.last && Battle3D.last.ready');
  assert.deepEqual(await ev('__flow.slice(0,2)'),['story','transition:1']);
  assert.equal(await ev('Battle3D.last.stage'),1);
  assert.equal(await ev('Battle3D.last.dbg.renderer === __titleRenderer'),true);
  assert.equal(await ev('document.querySelectorAll(".screen.map").length'),0);
  assert.deepEqual(await ev('__coverChecks'),[true]);
  await ev("document.querySelector('.cs [data-a=skip]')?.click()");
  await ev(`window.__firstProblem = JSON.stringify(__test.getBattle().st.explore[0].poly);
    window.__firstOptions = __test.getBattle().st.explore[0].fixedChoices.findIndex(o => o.ok)`);
  console.log('PASS login → intro → opaque canvas → stage 1');
  // Directly enter each arena; validate real shader compilation, weather ticks and post-quiz UI.
  await ev(`Cutscene.full=(s,o)=>{__flow.push(s===STORY.STORY_MID?'mid':'story'); o.done()}; window.playStageTransition=(id,cb)=>{__flow.push('transition:'+id);return tr(id,async()=>{window.__entering=true; try {await cb();} finally {window.__entering=false;}})}; Cutscene.stage=()=>{};`);
  for (let id=1;id<=5;id++) {
    await ev(`if (__test.getBattle()) { const b=__test.getBattle(); b.run.abort(); b.b3d?.destroy(); } __test.startBattle(STAGES[${id-1}]);`);
    await wait('Battle3D.last.ready');
    await ev('Battle3D.last.dbg.step(.016)');
    assert.equal(await ev('Battle3D.last.failed'),false);
    assert.ok((await ev('Battle3D.last.dbg.renderer.getPixelRatio()'))<=1.35);
    if (id === 4) {
      for (const [width, height] of [[1366,768], [1920,1080], [390,844]]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
        const headers = await ev(`[...document.querySelectorAll('.a-h')].map(h => {
          const inner = h.firstElementChild, range = document.createRange();
          range.selectNodeContents(inner);
          const boxes = [...range.getClientRects()];
          const cell = h.getBoundingClientRect();
          return { text:h.textContent, nowrap:getComputedStyle(inner).whiteSpace,
            onLine:boxes.every(box => box.bottom > boxes[0].top && box.top < boxes[0].bottom &&
              box.left >= cell.left && box.right <= cell.right),
            boxes:boxes.map(b => [b.left,b.top,b.right,b.bottom]), cell:[cell.left,cell.top,cell.right,cell.bottom] };
        })`);
        const factors = headers.filter(h => /^[23]x$/.test(h.text));
        assert.equal(factors.length,2,JSON.stringify(headers));
        assert.ok(factors.every(h => h.nowrap === 'nowrap' && h.onLine),JSON.stringify({width,factors}));
      }
      await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
      const solveArea = i => ev(`{ const r = __test.getBattle().st.explore[${i}]; for (const c of r.cells)
        document.querySelectorAll('.a-opts button')[c.options.findIndex(o => o.ok)].click();
        document.querySelectorAll('.a-opts button')[r.options.findIndex(o => o.ok)].click(); }`);
      await solveArea(0);
      await wait("__test.getBattle().idx === 1 && document.querySelectorAll('.a-cell').length === 4");
      await solveArea(1);
      assert.equal(await ev("document.querySelector('.combo').textContent"), 'COMBO ×2');
      console.log('PASS real area choices, 2x/3x on one line at three sizes, and COMBO ×2');
    }
    await ev(`__test.postQuiz(__test.getBattle()); document.querySelectorAll('.modal .q').forEach(q=>{const opt=q.querySelector('.opt'); if(opt) opt.click(); else {const inp=q.querySelector('.ans');inp.value='0';inp.oninput()}}); document.querySelector('[data-a=submit]').click(); document.querySelector('[data-k=understanding]').click(); document.querySelector('[data-k=engagement]').click(); document.querySelector('[data-a=send]').click();`);
    const label=await ev("document.querySelector('.modal [data-a=map]').textContent");
    assert.equal(label,id===5?'Xem màn kết thúc':`Tiếp tục hành trình → Ải ${id+1}`);
    if(id<5) { await ev("document.querySelector('.modal [data-a=map]').click()"); await wait(`Battle3D.last.stage===${id+1} && Battle3D.last.ready`); }
    else await ev("document.querySelector('.modal [data-a=map]').click()");
    console.log(`PASS map ${id}: render/weather/shaders/post-quiz/continue`);
  }
  await ev("Analytics.updatePlayer(p=>{p.done=[1,2];p.seen.mid=1}); __test.resumeJourney()");
  await wait('Battle3D.last.stage===3 && Battle3D.last.ready');
  console.log('PASS resume saved progress → stage 3');
  await ev("__test.getBattle().b3d.destroy(); if (!FX.isLow()) FX.toggle(); __test.startBattle(STAGES[3])");
  await wait('Battle3D.last.ready');
  assert.equal(await ev('Battle3D.last.dbg.renderer.getPixelRatio()'),1);
  console.log('PASS fx-low pixel ratio = 1');
  await ev('__test.endBattle(__test.getBattle()); Analytics.setDemo(false); __test.showMap()');
  assert.equal(await ev('document.querySelectorAll(".node").length'),5);
  await ev(`document.querySelector('.node[data-id="5"]').click()`);
  assert.equal(await ev('document.querySelector("[data-a=challenge]").disabled'),true);
  await ev(`document.querySelector('.node[data-id="5"]').focus(); document.querySelector('.node[data-id="3"]').focus()`);
  assert.equal(await ev('document.querySelector("[data-a=challenge]").disabled'),false, await ev(`JSON.stringify({active:document.activeElement.outerHTML.slice(0,400), selected:document.querySelector('.node.selected')?.dataset.id, done:Analytics.current().done, html:document.body.innerText.slice(-700)})`));
  for (const [width,height] of [[1366,768],[1920,1080],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await new Promise(r=>setTimeout(r,300));
    const shot=await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`${artifacts}/constellation-${width}.png`,Buffer.from(shot.data,'base64'));
  }
  console.log('PASS constellation selection, locks, keyboard, three viewport screenshots');
  await ev(`__test.showLogin(); document.querySelector('form').requestSubmit()`);
  await wait('Battle3D.last.stage===3 && Battle3D.last.ready && !Battle3D.last.dead');
  assert.equal(await ev('document.querySelectorAll(".screen.map").length'),0);
  console.log('PASS saved-profile form submission → stage 3 without map');
  await ev(`__test.endBattle(__test.getBattle()); __test.showLogin(); const peer=document.querySelector('form');
    peer.code.value='HS02'; peer.cls.value='7A'; peer.requestSubmit()`);
  await wait("Battle3D.last.stage===1 && Battle3D.last.ready && !Battle3D.last.dead");
  assert.equal(await ev("Analytics.current().code"), 'HS02');
  assert.notEqual(await ev("JSON.stringify(__test.getBattle().st.explore[0].poly)"), await ev('__firstProblem'));
  assert.notEqual(await ev("__test.getBattle().st.explore[0].fixedChoices.findIndex(o => o.ok)"), await ev('__firstOptions'));
  assert.equal(await ev('Analytics.current().stageAttempts[1]'), 1);
  assert.deepEqual(await ev('__coverChecks'), Array(8).fill(true));
  console.log('PASS different problems and correct-button positions for HS01 and HS02');
  await ev(`__test.endBattle(__test.getBattle()); if (FX.isLow()) FX.toggle();
    window.__visualCut = playStageTransition(4, () => new Promise(resolve => {window.__revealCut = resolve})); true`);
  await wait('!!window.__revealCut');
  const cut = await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(`${artifacts}/crystal-transition-4.png`,Buffer.from(cut.data,'base64'));
  await ev('__revealCut(); __visualCut');
  const timings = await ev(`(async () => {
    const stats = [];
    for (let id=1; id<=5; id++) {
      let phase = 0, last, on = true;
      const samples = [[], []];
      const sample = ts => {
        if (last != null && phase !== 1) samples[phase === 0 ? 0 : 1].push(ts - last);
        last = ts;
        if (on) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      await playStageTransition(id, () => { phase = 1; requestAnimationFrame(() => requestAnimationFrame(() => { phase = 2; last = undefined })); });
      on = false;
      stats.push(samples.map(values => {
        const total = values.reduce((sum, v) => sum + v, 0);
        return Math.round(values.length * 1000 / total);
      }));
    } return stats;
  })()`);
  console.log('Canvas-only average FPS (cover/reveal):', JSON.stringify(timings));
  await ev('__test.startBattle(STAGES[0])');
  await wait('Battle3D.last.ready');
  assert.equal(await ev(`{ const arena = Battle3D.last, renderer = arena.dbg.renderer, render = renderer.render; let hits = 0;
    // Advance the combat clock without queueing 720 WebGL frames in one task.
    renderer.render = () => {};
    try {
      for (let i=0; i<3; i++) {
        if (!arena.playHeroBasic(() => hits++)) throw Error('Basic attack rejected');
        arena.dbg.step(4);
      }
    } finally { renderer.render = render; }
    hits; }`), 3);
  console.log('PASS three basic spells complete a full cycle');
  assert.deepEqual(await ev('Battle3D.errors'),[]);
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('PASS 0 console errors / 0 runtime exceptions; external requests blocked');
} finally { await send('Browser.close').catch(()=>{}); ws.close(); }

