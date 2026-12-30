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
  await send('Runtime.enable');
  const source=fs.readFileSync('js/audio-fx.js','utf8').replace("if(ctx.state==='suspended')ctx.resume().catch(function(){});",'').replace('    var SPELL_SND=', '    window.__synth={ac:ac,sched:sched,get TR(){return TR},L:L};\n    var SPELL_SND=');
  const metrics=[];
  for(const name of ['menu','stage1','stage2','stage3','stage4','stage5','heroUlt','stress']) {
    const result=await ev(`(async()=>{
      const host=document.createElement('iframe');document.body.appendChild(host);const w=host.contentWindow;
      w.AudioContext=function(){return new OfflineAudioContext(1,44100*5,44100)};
      w.eval(${JSON.stringify(source)});const synth=w.__synth,c=synth.ac();
      if(synth.TR['${name}']){const T=synth.TR['${name}'],step=60/T.bpm/4;for(let n=0;n*step<4;n++)synth.sched(T,n,n*step);}
      else if('${name}'==='heroUlt')synth.L.heroUlt();
      else {['hover','click','select','heroBasic','heroSkill','heroUlt','charge','breakCharge','bossRise','heroPortal'].forEach(n=>synth.L[n]());for(let id=1;id<=5;id++){synth.L.bossAttack(id);synth.L.bossSkill(id);synth.L.transition(id);}}
      const b=await c.startRendering(),data=b.getChannelData(0);let peak=0,sum=0,bad=0;
      for(const v of data){peak=Math.max(peak,Math.abs(v));sum+=v*v;if(!Number.isFinite(v))bad++;}
      host.remove();return {name:'${name}',peak,rms:Math.sqrt(sum/data.length),bad};
    })()`);
    assert.equal(result.bad,0);assert.ok(result.peak<1&&result.peak>.001);metrics.push(result);
  }
  fs.writeFileSync('tests/artifacts/audio-levels.json',JSON.stringify(metrics,null,2));console.log(JSON.stringify(metrics));
}finally{ws.close();}

