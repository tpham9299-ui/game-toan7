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
 await ev("Analytics.login('CONSTRUCTION','TEST'); Cutscene.stage=()=>{}; void 0");
 for (const low of [false,true]) {
  for (const skipAt of [null,.1,.6,1.18]) {
   await ev(`if(__test.getBattle())__test.endBattle(__test.getBattle()); Battle3D.CFG.slow=1; FX.isLow=()=>${low}; __test.startBattle(STAGES[0],true);void 0`);
   await wait('Battle3D.last.ready');
   await ev('window.a=Battle3D.last; Battle3D.CFG.slow=0; a.cine.reveal(2);void 0');
   if(skipAt!==null) {
    await ev(`a.dbg.step(${skipAt});a.cine.enter(()=>{},true);a.dbg.step(2);`);
    assert.equal(await ev(`(()=>{const g=a.dbg.arena.assembly.floorGroup;return g.visible&&g.scale.x===1&&g.position.y===0&&!a.scene.getObjectByName('arena-construction-wave')})()`),true);
   } else {
    await ev('a.dbg.step(.1)');
    assert.equal(await ev('!a.dbg.arena.assembly.floorGroup.visible'),true);
    await ev('a.dbg.step(.4)');
    const mid=await ev(`(()=>{const g=a.dbg.arena.assembly.floorGroup,w=a.scene.getObjectByName('arena-construction-wave');a.dbg.renderer.render(a.scene,a.camera);return {visible:g.visible,scale:g.scale.x,y:g.position.y,match:g.scale.x===w.scale.x}})()`);
    assert.equal(mid.visible&&mid.match&&mid.scale>.06&&mid.scale<1&&mid.y<0,true);
    const shot=await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`tests/artifacts/construction-${low?'low':'full'}.png`,Buffer.from(shot.data,'base64'));
    await ev('a.dbg.step(.85)');
    assert.equal(await ev(`a.dbg.arena.assembly.floorGroup.scale.x===1&&!a.scene.getObjectByName('arena-construction-wave')&&a.dbg.arena.constellation.links.every(l=>l.scale.y===1)&&a.dbg.arena.assembly.props.every(p=>p.obj.visible&&p.obj.position.y===p.baseY)`),true);
    await ev('a.dbg.step(.4)');
    assert.equal(await ev("!!a.scene.getObjectByName('zero-summon-beam')"),true);
    console.log('PASS construction stage 1',low?'low':'full',mid);
   }
  }
 }
 assert.deepEqual(errors,[]); console.log('PASS file:// offline, mid-build and lock, skip at 0.1/0.6/1.18s; zero console/runtime errors');
} finally {ws.close();}
