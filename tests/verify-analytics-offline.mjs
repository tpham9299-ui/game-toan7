// node tests/verify-analytics-offline.mjs (Edge, Node 22+). Uses a fresh temporary profile.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dcds-analytics-'));
const browser = spawn(process.env.EDGE_EXE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    ...(process.env.DCDS_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    `--user-data-dir=${profile}`, 'about:blank'
], { windowsHide: true, stdio: 'ignore' });
process.on('exit', () => { if (browser) browser.kill(); });
const portFile = profile && path.join(profile, 'DevToolsActivePort');
for (let n = 0; portFile && !fs.existsSync(portFile) && n < 50; n++) {
    await new Promise(resolve => setTimeout(resolve, 200));
}
const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0;
const pending = new Map(), errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 5000);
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
    const checks = await ev('('+exerciseWidgets.toString()+')()');
    assert.deepEqual(checks,[
        [{ERR_COMBINE_UNLIKE:1,ERR_SIGN_FLIP:1},{ERR_COMBINE_UNLIKE:2,ERR_SIGN_FLIP:3},5],
        [{ERR_COMBINE_UNLIKE:1},{ERR_COMBINE_UNLIKE:1,ERR_UNSIMPLIFIED_DEGREE:1,ERR_ADD_EXPONENT:1},3],
        [{ERR_WRONG_ROOT:1},{ERR_WRONG_ROOT:4},4],
        [{ERR_COMBINE_UNLIKE:1,ERR_SIGN_FLIP:1},{ERR_COMBINE_UNLIKE:1,ERR_SIGN_FLIP:3},4],
        [{ERR_SIGN_FLIP:1,ERR_MISSING_CROSS_TERM:2},{ERR_SIGN_FLIP:1,ERR_MISSING_CROSS_TERM:5},6]
    ]);
    const widgetCsv = await ev('Analytics.toCSV()');
    const [firstLine,...rows] = widgetCsv.trimEnd().split('\r\n');
    assert.equal(firstLine,'\uFEFF'+header);
    const codes = ['ERR_COMBINE_UNLIKE','ERR_ADD_EXPONENT','ERR_UNSIMPLIFIED_DEGREE','ERR_SIGN_FLIP','ERR_MISSING_CROSS_TERM','ERR_WRONG_ROOT'];
    assert.equal(rows.length,5);
    rows.forEach((line,i)=>{
        const cells=line.split(',');
        assert.equal(cells.length,14);
        assert.equal(+cells[2],i+1);
        assert.equal(+cells[10],(i+1)%3);
        assert.equal(cells[7],codes.map(c=>c+':'+(checks[i][1][c]||0)).join('; '));
    });
    await ev('Analytics.clearData()');
    console.log('PASS 5 stages · actions and boss statements · all 6 error codes');
    await ev(`Analytics.login('HS02','7A ĐỀ THỬ'); Analytics.updatePlayer(p => p.done=[1]);
        document.body.classList.add('fx-low'); __QA.enter(2)`);
    await wait('!!document.querySelector(".cs:not(.out):not([inert]) [data-a=skip]") && !document.querySelector(".arc-curtain")');
    await delay(500);
    await click('.cs [data-a=skip]');
    await visible('.host .mc');
    await ev('window.b=__QA.B(); window.run=b.run; void 0');
    await click('[data-a=hint]'); await click('[data-a=hint]');
    // The first board has three pairs, the second has two. Click real cards, including wrong choices.
    for(let i=0;i<2;i++){
        if(i) await wait('b.idx===1 && !!document.querySelector(".host .mc:not(:disabled)")');
        await ev(`(()=>{
            const r=b.st.explore[${i}], click=s=>document.querySelector('.host '+s).click();
            const tap=i=>click('.mc[data-id="'+i+'"]');
            if (!${i}) {tap(0);tap(1)}
            for (const [a,c] of [[0,2],[1,3],...(${i} ? [] : [[4,5]])]) {
                tap(a);tap(c);
                const opts=ProblemGen.mergeOptions(r.terms[a],r.terms[c],r.choiceSeed);
                const choose=j=>click('.mpop [data-o="'+j+'"]');
                if (!${i} && !a) choose(opts.findIndex(o=>o.code==='ERR_ADD_EXPONENT'));
                choose(opts.findIndex(o=>o.ok));
            }
        })()`);
    }
    const discovery = await ev('run.discovery');
    assert.ok(discovery>0);
    assert.equal(await ev('b.phase'),1);
    await visible('.host .chip');
    await ev(`(()=>{
        const chip=text=>[...document.querySelectorAll('.chip')].find(e=>e.textContent===text).click();
        const say=()=>document.querySelector('[data-a=say]').click();
        ['đơn thức','gộp','nhỏ nhất'].forEach(chip); say();
        document.querySelector('.blank[data-b="2"]').click(); chip('lớn nhất'); say();
    })()`);
    assert.deepEqual(await ev('[run.firstTry,run.wrong,run.discovery]'),[false,3,discovery]);
    await visible('.host .stmt');
    await ev(`for (const s of [...document.querySelectorAll('.stmt')].sort((a,c)=>Number(!!b.st.reasoning.statements[a.dataset.i].ok)-Number(!!b.st.reasoning.statements[c.dataset.i].ok))) s.click()`);
    await visible('.host .xs [data-x]');
    await click('.xs [data-x="0"]'); await click('.xs [data-x="2"]');
    await visible('.host [data-a=cast]');
    await ev(`{
        const r=b.st.battle[0];
        for(const t of MathEngine.polyTerms(MathEngine.solve(r.pb))) {
            const i=r.hand.findIndex(u=>u.c===t.c && u.d===t.d);
            document.querySelector('.host .hand [data-i="'+i+'"]').click();
        }
    }`);
    await click('.host [data-a=cast]');
    await visible('.host .q2');
    await click('.q2 [data-v="3"]');
    await click('.q2 [data-v="2"]');
    await ev(`document.querySelector('.q2 [data-v="'+b.st.finale[0].leadOptions.find(o=>o.ok).v+'"]').click()`);
    await visible('[data-a=quiz]');
    await click('[data-a=quiz]');
    assert.equal(await ev('run.total'),null);
    await delay(1050);
    await click('.modal [data-a=go]');
    const total = await ev('run.total');
    assert.ok(total>discovery);
    assert.equal(await ev('document.querySelectorAll(".modal .q").length'),2);
    await ev(`{
        const input=document.querySelector('.modal .ans'); input.value=b.st.quiz[0].a; input.oninput();
        document.querySelectorAll('.modal .opt')[b.st.quiz[1].a].click();
    }`);
    await delay(1500);
    await click('[data-a=submit]');
    const quizTime = await ev('run.quizTime');
    assert.ok(quizTime>0);
    await delay(1100);
    await click('[data-k=understanding][data-v="4"]');
    await click('[data-k=engagement][data-v="5"]');
    await click('[data-a=send]');
    const [row] = await ev('Analytics.records()');
    const counts=[1,2,3,0,0,0];
    assert.deepEqual(await ev('Analytics.errorStats().map(e=>e.count)'),counts);
    assert.deepEqual([row.attempts_wrong,row.hints_used,row.formulation_first_try,row.post_quiz_score,row.post_quiz_time_sec,row.self_understanding,row.engagement],[7,2,false,2,quizTime,4,5]);
    assert.equal(row.time_discovery_sec,discovery); assert.equal(row.time_total_stage_sec,total);
    assert.equal(await ev('Analytics.records().length'),1);
    await ev('AppUI.goHome()');
    await click('.title-corner [data-a=gv]');
    await ev(`{const f=document.querySelector('.modal form'); f.pin.value='0000'; f.requestSubmit()}`);
    assert.equal(await ev('!!document.querySelector(".gv [data-a=csv]")'),false);
    await ev(`{const f=document.querySelector('.modal form'); f.pin.value='2026'; f.requestSubmit()}`);
    assert.equal(await ev('[...document.querySelectorAll("[data-tbl] th")].map(e=>e.textContent).join(",")'),header);
    await click('.gv [data-a=csv]');
    const download=()=>fs.readdirSync(profile).find(s=>s.endsWith('.csv'));
    for(let i=0;!download() && i<100;i++) await delay(80);
    const bytes=fs.readFileSync(path.join(profile,download()));
    assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');
    const csv=bytes.toString('utf8');
    assert.equal(csv,await ev('Analytics.toCSV()'));
    assert.equal(csv,'\uFEFF'+header+'\r\nHS02,7A ĐỀ THỬ,2,'+row.timestamp+','+discovery+','+total+',7,ERR_COMBINE_UNLIKE:1; ERR_ADD_EXPONENT:2; ERR_UNSIMPLIFIED_DEGREE:3; ERR_SIGN_FLIP:0; ERR_MISSING_CROSS_TERM:0; ERR_WRONG_ROOT:0,2,false,2,'+quizTime+',4,5\r\n');
    assert.deepEqual(errors,[]);
    console.log('PASS file:// · Stage 2 · PIN 2026 · CSV EF BB BF');
    console.log(csv);
    if(process.env.DCDS_ARTIFACTS) fs.writeFileSync(path.join(process.env.DCDS_ARTIFACTS,'analytics-sample.csv'),bytes);
    const restored = await ev(`(()=>{
        const A=Analytics, old={id:'old',student_code:'TEST', stage_id:1, engagement_rating:5,
            post_quiz_score:3, formulation_first_try:1, error_log:'ERR_WRONG_ROOT:2'};
        const backup=JSON.stringify({app:'dcds-v3', stageOrder:A.STAGE_ORDER, records:[...A.records(),old]});
        A.clearData(); A.importJSON(backup); A.importJSON(backup);
        const [fresh,legacy]=A.records();
        return [A.toCSV(),A.records().length,fresh.formulation_first_try,legacy.engagement,
            legacy.formulation_first_try,legacy.post_quiz_score,A.overview().quiz];
    })()`);
    assert.deepEqual(restored,[csv,2,false,5,true,3,2]);
    assert.deepEqual(errors,[]);
    console.log('PASS JSON round trip, deduplication, separate legacy data');
    // The sample above used every step. For the other stages jump to the phases under test.
    await click('.modal [data-close]');
    await ev(`Analytics.login('TEST','7B'); Analytics.updatePlayer(p=>{p.done=[1,2,3,4];p.seen.intro=1})`);
    for (const [id,score] of [[1,1],[3,0],[4,2],[5,2]]) {
        await ev('__QA.enter('+id+')');
        await wait('!!document.querySelector(".cs:not(.out):not([inert]) [data-a=skip]") && !document.querySelector(".arc-curtain")');
        await click('.cs [data-a=skip]');
        await wait('!!__QA.B()?.run && !!document.querySelector(".host [data-a],.host .card,.host .sgem,.host .a-cell")');
        if (id===5) {
            await ev('__QA.validate(1)');
            await click('[data-a=sheet]');
            assert.deepEqual(await ev('[__QA.B().sheets,__QA.B().run.hints]'),[1,0]);
            await click('[data-a=dx]');
        }
        await ev(`{
            const b=__QA.B();
            b.run.finishDiscovery();
            __QA.phase(2);
            for(const a of b.st.formulate.answer){
                [...document.querySelectorAll('.chip')].find(c=>c.innerHTML===MathEngine.mathText(a)).click();
            }
            document.querySelector('[data-a=say]').click();
            __QA.phase(4);
        }`);
        await click('[data-a=quiz]'); await click('.modal [data-a=go]');
        await ev(`__QA.B().st.quiz.forEach((q,i)=>{
            const correct=i<${score};
            if(q.type==='choice') document.querySelectorAll('.modal .q')[i].querySelectorAll('.opt')[correct?q.a:(q.a+1)%4].click();
            else { const input=document.querySelector('.modal .ans'); input.value=correct?q.a:'999';input.oninput() }
        })`);
        await click('.modal [data-a=submit]');
        await click('[data-k=understanding]'); await click('[data-k=engagement]'); await click('[data-a=send]');
        const rec=await ev('Analytics.records().at(-1)');
        assert.deepEqual([rec.stage_id,rec.formulation_first_try,rec.attempts_wrong,rec.post_quiz_score],[id,true,0,score]);
        await ev('AppUI.goHome()');
        console.log('PASS stage '+id+' first try, independent quiz '+score+'/2');
    }
    // Same student and stage_id=3 in the two curricula. Preserve the old values byte for byte.
    await ev('AppUI.goHome()');
    const original = await ev(`(()=>{
        const old = {id:'pre-vii',student_code:'TEST',class_name:'7B',stage_id:3,timestamp:'2025-03-01',
            error_log:'ERR_SIGN_FLIP:9',post_quiz_score:1,engagement:4};
        const profile = {code:'TEST',cls:'7B',done:[1,2,3],stars:{3:3},seen:{}};
        localStorage.setItem('dcds3_records', JSON.stringify([old]));
        localStorage.setItem('dcds3_players', JSON.stringify({'7B|TEST':profile}));
        localStorage.setItem('dcds3_cur','7B|TEST');
        localStorage.setItem('dcds3_raid',JSON.stringify({'7B':160}));
        localStorage.setItem('dcds3_rewards',JSON.stringify({'7B|TEST':{badges:{stage3:1}}}));
        localStorage.setItem('dcds3_webhook','https://example.invalid/old');
        window.oldData = () => Object.fromEntries(Object.keys(localStorage).filter(k=>/^dcds3_(records|players|cur|raid|rewards|webhook)$/.test(k)).map(k=>[k,localStorage[k]]));
        return oldData();
    })()`);
    const current = await ev('Analytics.toCSV()');
    assert.ok(!current.includes('2025-03-01'));
    assert.equal(await ev("ClassRaid.local('7B').plays"),4);
    assert.equal(await ev('Analytics.hasWebhook()'),false);
    await click('.title-corner [data-a=gv]');
    await ev(`{const f=document.querySelector('.modal form'); f.pin.value='2026'; f.requestSubmit()}`);
    assert.equal(await ev('document.querySelector("[data-archive]").hidden'),false);
    const saveAs = async (button, prefix, ext = '.csv') => {
        await click('.gv [data-a='+button+']');
        for (let i=0; i<100; i++) {
            const name = fs.readdirSync(profile).find(s => s.startsWith(prefix) && s.endsWith(ext));
            if (name) return fs.readFileSync(path.join(profile,name),'utf8');
            await delay(80);
        }
        assert.fail('Missing download '+prefix);
    };
    const oldCsv = await saveAs('archive-csv','dcds-v3-truoc-doi-man-');
    assert.ok(oldCsv.startsWith('\uFEFF'+header+'\r\nTEST,7B,3,2025-03-01,'));
    assert.equal(oldCsv.trimEnd().split('\r\n').length,2);
    assert.ok(oldCsv.includes('ERR_SIGN_FLIP:9'));
    const archived = JSON.parse(await saveAs('archive-json','dcds-v3-truoc-doi-man-','.json'));
    assert.equal(archived.stageOrder,'original');
    assert.deepEqual(archived.records.map(r=>r.id),['pre-vii']);
    assert.deepEqual(archived.players['7B|TEST'].done,[1,2,3]);
    const backup = JSON.parse(await saveAs('json','dcds-v3-sao-luu-','.json'));
    assert.equal(backup.stageOrder,'kt7-vii');
    assert.ok(!backup.records.some(r => r.id==='pre-vii'));
    await click('.modal [data-close]');
    assert.deepEqual(await ev(`(()=>{
        const a=Analytics, old=a.archiveRecords()[0];
        const file=JSON.stringify({app:'dcds-v3',records:[old,{...old,id:'other',timestamp:'2025-03-02'}],
            players:JSON.parse(localStorage.dcds3_players)});
        a.clearData(); Rewards.clear(); ClassRaid.clear();
        const result=a.mergePlayers([file,file]);
        return [result.archived,result.added,a.archiveRecords().length,a.current(),a.pending(),a.overview().runs,
            a.login('TEST','7B').done,Rewards.badgeCount(),ClassRaid.local('7B').damage];
    })()`),[1,0,2,null,0,0,[],0,0]);
    assert.deepEqual(await ev('oldData()'),original);
    await ev('Analytics.importJSON('+JSON.stringify(JSON.stringify(backup))+')');
    assert.equal(await ev('Analytics.toCSV()'),current);
    console.log('PASS separate archives, same stage_id, old JSON, real CSV download, clear and restore');
    await click('.home-menu [data-a=duel]');
    assert.deepEqual(await ev(`[...document.querySelectorAll('[name=topic] + span')].map(el=>el.textContent)`),
        ['Trộn 5 màn','Màn 1 · Biểu thức','Màn 2 · Đa thức','Màn 3 · Nghiệm','Màn 4 · Cộng, trừ','Màn 5 · Nhân, chia']);
    for (let id=1;id<=5;id++) {
        assert.deepEqual(await ev('Duel2P.bank('+id+',5).map(q=>q.topic)'),Array(5).fill(id));
    }
    await click('.duel-setup [data-a=home]');
    const raid = await ev(`STAGES.map(({id})=>{
        const cls='QA'+id;
        localStorage.setItem('dcds3_vii_raid', JSON.stringify({[cls]:(id-1)*ClassRaid.HP/25}));
        const el=document.createElement('div'); document.body.append(el);
        ClassRaid.mount(el,cls,true);
        const title=el.querySelector('.cr-info b').textContent;
        el.remove();
        return title;
    })`);
    assert.deepEqual(raid,['Golem Đá Cổ Ngữ','Pháp Sư Hỗn Loạn','Đại Ma Vương Zero','Kỵ Sĩ Gương Đảo Chiều','Thủ Lĩnh Lò Luyện Giả Kim']
        .map((boss,i)=>boss+' Cấp '+(i+1)+' · Màn '+(i+1)));
    assert.equal(await ev('Analytics.toCSV()'),current);
    console.log('PASS 2P topics and raid levels 1 to 5');
    assert.deepEqual(errors,[]);
} catch(error) {
    console.error(JSON.stringify(errors).slice(0,1200),await ev('document.body.innerText.slice(-550)'));
    throw error;
} finally {
    await send('Browser.close').catch(()=>{}); ws.close();
}
