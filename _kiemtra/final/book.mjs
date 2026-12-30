// node tests/verify-analytics-offline.mjs (Edge, Node 22+). Uses a fresh temporary profile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dcds-analytics-'));
const browser = spawn(process.env.EDGE_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--disable-gpu','--disable-extensions','--disable-background-networking', '--no-first-run', '--remote-debugging-port=0',
    ...(process.env.DCDS_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    `--user-data-dir=${profile}`, 'about:blank'
], { windowsHide: true, stdio: ['ignore','ignore','inherit'] });
process.on('exit', () => { if (browser) browser.kill(); });
const portFile = profile && path.join(profile, 'DevToolsActivePort');
for (let n = 0; portFile && !fs.existsSync(portFile) && n < 50; n++) {
    await new Promise(resolve => setTimeout(resolve, 200));
}
const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
await new Promise(r=>setTimeout(r,1000));const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0;
const pending = new Map(), errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 25000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
});
ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
        const promise = pending.get(message.id);
        if (!promise) return;
        clearTimeout(promise.timer);
        pending.delete(message.id);
        if (message.error) promise.reject(message.error);
        else promise.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown' ||
        (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') ||
        (message.method === 'Log.entryAdded' && message.params.entry.level === 'error')) errors.push(message.params);
};
const ev = async expression => {
    const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert.ok(!value.exceptionDetails, JSON.stringify(value.exceptionDetails));
    return value.result.value;
};
const wait = async expression => {
    for (let n = 0; n < 200; n++) {
        try {
            if (await ev(expression)) return;
        } catch (error) {
            if (!/Inspected target navigated|Cannot find (default )?context|Execution context was destroyed|Runtime.evaluate timed out/i.test(error.message)) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 120));
    }
    assert.fail('Timeout: ' + expression);
};
const click = selector => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);

const header = 'student_code,class_name,stage_id,timestamp,time_discovery_sec,time_total_stage_sec,attempts_wrong,error_log,hints_used,formulation_first_try,post_quiz_score,post_quiz_time_sec,self_understanding,engagement';
const visible = selector => wait('!!document.querySelector('+JSON.stringify(selector)+')');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
// Exercise real widgets outside the scored battle. Clear the isolated test runs after checking their CSV.
function exerciseWidgets() {
    const host = document.createElement('div');
    document.body.append(host);
    const result = [];
    for(const id of [1,2,3,4,5]){
        const stage=generateStage(id,'HS02','7A ĐỀ THỬ',1);
        const run=new Analytics.StageRun(id);
        const wrong=code=>run.logWrong(code);
        const api={wrong,mistake:wrong,info(){},solved(){},ok(){}};
        const mount=r=>Mechanics.mount(host,r,api);
        const tap=s=>host.querySelector(s).click();
        if(id===1){
            const r=stage.explore[0];
            mount(r);
            for (const code of ['ERR_COMBINE_UNLIKE','ERR_SIGN_FLIP']){
                tap('[data-v="'+r.fixedChoices.find(o=>o.code===code).v+'"]');
            }
        }
        if(id===2 || id===4){
            const r=stage.explore[0]; mount(r);
            tap('[data-id="0"]');tap('[data-id="1"]');
            if(id===4){ mount(stage.explore[1]); tap('[data-a=go]'); }
        }
        if(id===5){
            const r=stage.explore[1]; mount(r);
            const select=(opts,filter)=>tap('.a-opts [data-k="'+opts.findIndex(filter)+'"]');
            select(r.cells[0].options,o=>o.code==='ERR_SIGN_FLIP');
            for(const cell of r.cells) select(cell.options,o=>o.ok);
            select(r.options,o=>o.code==='ERR_MISSING_CROSS_TERM');
            const d=stage.explore[2]; mount(d);
            const q=MathEngine.divRem(d.pb.A,d.pb.B).q;
            tap('.hand [data-i="'+d.hand.findIndex(t=>t.d===1 && t.c===q[1])+'"]');
            tap('[data-a=chk]');
        }
        if(id===3){
            const r=stage.explore[0]; mount(r);
            tap('[data-g="'+r.options.find(o=>!o.ok).v+'"]');
            mount(stage.explore[2]);
            tap('.sgem'); tap('.sgem:enabled'); tap('[data-a=none]');
        }
        const exploration={...run.errors};
        Mechanics.refute(host,stage.reasoning,api);
        stage.reasoning.statements.forEach((s,i)=>{if(!s.ok)tap('.stmt[data-i="'+i+'"]')});
        if(id===1){Mechanics.refute(host,stage.finale[0],api);tap('[data-a=agree]')}
        if(id===5){
            const r=stage.battle.at(-1); mount(r);
            const q=MathEngine.divRem(r.pb.A,r.pb.B).q;
            for (const t of MathEngine.polyTerms(q)) tap('.hand [data-i="'+r.hand.findIndex(u=>u.c===t.c && u.d===t.d)+'"]');
            tap('[data-a=chk]'); // correct quotient, missing remainder
        }
        if(id===3){mount(stage.battle[2]);tap('[data-a=done]')}
        result.push([exploration,run.errors,run.wrong]);
        run.startQuiz();
        run.submit({score:id%3,understanding:4,engagement:5});
    }
    host.remove();
    return result;
}
try {
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
    await send('Browser.setDownloadBehavior', { behavior:'allow', downloadPath:profile });
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await send('Page.navigate', {url:pathToFileURL(fs.realpathSync('index.html')).href+'?qa=1'});
    await wait('!!window.__QA');
    assert.equal(await ev('location.protocol'), 'file:');
    assert.equal(await ev('Analytics.toCSV()'), '\uFEFF'+header+'\r\n');
await ev("Analytics.login('HS01','7A');Analytics.updatePlayer(p=>{p.done=[1,2,3,4,5];p.seen.intro=1});AppUI.goHome();true");
await visible('[data-a=book]');
await click('[data-a=book]');
for(let i=1;i<=5;i++){
 await click('.bk-tab[data-p="'+i+'"]');
 const info=await ev("document.querySelector('.bk-pane:not([hidden]) article').textContent");
 console.log(info.slice(0,75));assert(info.includes('Trang '+i+' ·'));
}
} finally {await send('Browser.close').catch(()=>{});ws.close()}

