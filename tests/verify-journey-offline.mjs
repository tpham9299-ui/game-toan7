// Start isolated headless Edge with --remote-debugging-port=9347 before running.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const profile = process.env.EDGE_EXE && fs.mkdtempSync(path.join(os.tmpdir(), 'dcds-journey-'));
const browser = profile && spawn(process.env.EDGE_EXE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    ...(process.env.DCDS_BROWSER_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    `--user-data-dir=${profile}`, 'about:blank'
], { windowsHide: true, stdio: 'ignore' });
process.on('exit', () => { if (browser) browser.kill(); });
const portFile = profile && path.join(profile, 'DevToolsActivePort');
for (let n = 0; portFile && !fs.existsSync(portFile) && n < 50; n++) {
    await new Promise(resolve => setTimeout(resolve, 200));
}
const port = portFile ? fs.readFileSync(portFile, 'utf8').split('\n')[0].trim() : (process.env.CDP_PORT || 9347);
const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
const ws = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0;
const pending = new Map(), errors = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 20000);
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
const count = selector => ev(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const form = (data, selector) => ev(`{const f=document.querySelector(${JSON.stringify(selector)}); for(const [k,v] of Object.entries(${JSON.stringify(data)})){const input=f.elements[k]; input.value=v; input.dispatchEvent(new Event('input',{bubbles:true}));} f.requestSubmit();}`);
const cutscene = '.cs:not(.out):not([inert])';
const activeBattle = id => `__QA.B()?.st.id===${id} && __QA.B().run && !__QA.B().el.classList.contains('cine') && !document.querySelector('.arc-curtain')`;
const playFrames = async texts => {
    for (const content of texts) {
        await wait(`document.querySelector('${cutscene}') && !document.querySelector('.arc-curtain') && document.querySelector('${cutscene} .cs-text').textContent.length === document.querySelector('${cutscene} .cs-measure').textContent.length`);
        const line = await ev(`document.querySelector('${cutscene} .cs-text').textContent`);
        assert.ok(line.includes(content), line);
        await click(cutscene + ' [data-a=next]');
    }
};
const skip = async () => {
    await wait(`document.querySelector('${cutscene}') && !document.querySelector('.arc-curtain')`);
    await click(cutscene + ' [data-a=skip]');
};
const choose = async gender => {
    await click('.title-actions [data-a=start]');
    await click(`.hero-card[data-gender=${gender}]`);
    await click('[data-a=customize]');
};
const shot = async name => {
    if (!process.env.DCDS_ARTIFACTS) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.DCDS_ARTIFACTS, name + '.png'), Buffer.from(data, 'base64'));
};
const inViewport = async (selectors, width, height) => {
    const bounds = await ev(`${JSON.stringify(selectors)}.map(s=>[s,document.querySelector(s).getBoundingClientRect().toJSON()])`);
    assert.ok(bounds.every(([, r]) => r.left >= -1 && r.right <= width + 1 && r.top >= -1 && r.bottom <= height + 1 && r.width > 0), JSON.stringify({ width, height, bounds }));
};
// Use the real controls. Wait for each new board after the previous animation.
async function playLesson() {
    const b = __QA.B(), M = MathEngine, host = document.querySelector('.arena .host');
    const tap = selector => {
        const el = host.querySelector(selector);
        if (!el || el.disabled) throw Error('Unavailable: ' + selector + ' / ' + host.innerText);
        el.click();
    };
    const choose = (selector, val) => tap(selector + '="' + val + '"]');
    const waitFor = async selector => {
        for (let n = 0; n < 100; n++) {
            if (host.querySelector(selector)) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw Error(selector + ' / ' + host.innerText);
    };
    const stage = b.st;
    const steps = [stage.reasoning, ...stage.claims, ...stage.battle, ...(stage.finale || [])];
    const r = b.phase === 1 ? stage.explore[b.idx] : steps[b.idx];
    const before = host.firstElementChild;
    const answer = options => options.findIndex(o => o.ok);
    const used = new Set();
    const take = test => {
        const i = r.hand.findIndex((t, i) => !used.has(i) && test(t));
        choose('.hand [data-i', i);
        used.add(i);
    };
    const place = poly => M.polyTerms(poly).forEach(t => take(u => u.c === t.c && u.d === t.d));
    if (b.phase === 2) {
        for (const word of stage.formulate.answer) {
            [...host.querySelectorAll('.chip')].find(el => el.innerHTML === M.mathText(word)).click();
        }
        tap('[data-a=say]');
    } else switch (r.type || r.kind) {
        case 'forge':
            if (r.fixed) {
                choose('[data-v', M.polyEval(r.poly, r.turns[0]));
                await waitFor('[data-a=open]');
                tap('[data-a=open]');
            }
            take(t => t.v === r.poly[1]);
            take(t => t.x);
            take(t => t.v === r.poly[0]);
            tap('[data-a=cast]');
            for (const x of r.turns.slice(r.fixed ? 1 : 0)) {
                await waitFor('[data-a=fire]:enabled');
                for (const k of String(M.polyEval(r.poly, x))) choose('.kp [data-k', k === '-' ? M.MINUS : k);
                tap('[data-a=fire]');
            }
            break;
        case 'flip':
        case 'merge': {
            let terms = r.terms;
            if (r.type === 'flip') {
                const right = M.polyTerms(r.pb.B);
                right.forEach((_, i) => choose('.fl-q [data-k', i));
                tap('[data-a=go]');
                terms = [...M.polyTerms(r.pb.A), ...right.map(t => ({c:-t.c,d:t.d}))];
            }
            const pairs = new Map();
            terms.forEach((t, i) => {
                if (!pairs.has(t.d)) return pairs.set(t.d, i);
                const j = pairs.get(t.d);
                choose('.mc[data-id', j);
                choose('.mc[data-id', i);
                choose('.mpop [data-o', answer(ProblemGen.mergeOptions(terms[j], t, r.choiceSeed)));
            });
            break;
        }
        case 'seal':
            if (r.need) r.gems.filter(x => !M.polyEval(r.poly,x)).forEach(x => choose('[data-g', x));
            else {
                tap('.sgem');
                tap('.sgem:enabled');
                tap('[data-a=none]');
            }
            break;
        case 'area':
            for (const cell of r.cells) choose('.a-opts [data-k', answer(cell.options));
            choose('.a-opts [data-k', answer(r.options));
            break;
        case 'divq': {
            const {q, r:rem} = M.divRem(r.pb.A, r.pb.B);
            place(q);
            if (r.rem) { tap('.dq-box[data-k=r]'); place(rem); }
            tap('[data-a=chk]');
            break;
        }
        case 'tray':
            place(M.solve(r.pb));
            tap('[data-a=cast]');
            break;
        case 'eval':
            choose('[data-v', M.polyEval(r.poly,r.x));
            break;
        case 'rootpick':
            if (r.mode === 'none') choose('[data-i', answer(r.options));
            else r.opts.filter(x => !M.polyEval(r.poly,x)).forEach(x => choose('[data-v', x));
            break;
        case 'trap':
            tap('[data-a=test]');
            tap('[data-a=go]');
            choose('.stmt[data-i', answer(r.statements));
            break;
        case 'reasoning':
            choose('.stmt[data-i', answer(r.statements));
            break;
        case 'deg':
            for (const opts of [r.degreeOptions,r.leadOptions]) choose('.q2 [data-v', opts[answer(opts)].v);
            break;
        case 'identity':
            choose('[data-x', r.xs.find(x => M.evalProblem(r.left,x) !== M.polyEval(r.right,x)));
            break;
        default: throw Error(JSON.stringify(r));
    }
    if (b.run.wrong) throw Error(b.run.errorLog() + ' / ' + host.innerText);
    const solved = host.firstElementChild;
    for (let n = 0; n < 240; n++) {
        if (!solved.isConnected && !before.isConnected) return;
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('Board did not advance: ' + host.innerText);
}

const teacher = async pin => {
    if (await count('.arena')) {
        await click('.demo-pick summary');
        await click('.demo-pick [data-a=gv]');
    } else await click('.title-corner [data-a=gv]');
    await form({ pin }, '.modal form');
};

try {
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(navigator,'onLine',{value:false});" });
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    const url = pathToFileURL(fs.realpathSync('index.html')).href + '?qa=1';
    await send('Page.navigate', { url });
    await wait('document.querySelector(".login [data-a=start]") && window.__QA != null');
    await ev(`localStorage.clear(); AppUI.goHome(); document.body.classList.add('fx-low');`);
    await wait('document.querySelector(".login [data-a=start]") && window.__QA != null');
    assert.equal(await ev('location.protocol'), 'file:');
    assert.equal(await count('.login [data-stage], .login .class-raid'), 0);
    assert.equal(await count('.login input, .login .hero-gender, .title-resume'), 0);
    assert.equal(await count('.home-menu button'), 7);
    assert.equal(await count('.title-actions button'), 1);
    await ev('document.fonts.ready.then(()=>true)');
    assert.equal(await ev('document.querySelector(".title-logo h1").textContent'), 'ĐẠI CHIẾN ĐẠI SỐ');
    assert.equal(await ev(`CuteArt.heroSource('idle', Rewards.outfit(), 'female')?.src.endsWith('/hero-idle.png')`), true);
    for (const [width, height] of [[1366, 768], [1920, 1080], [390, 844]]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await wait(`innerWidth === ${width}`);
        await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        await inViewport(['.home-menu', '.title-logo', '.title-actions'], width, height);
        await shot('journey-home-' + width);
        await click('[data-a=start]');
        await wait('Battle3D.title?.ready');
        assert.deepEqual(await ev('Battle3D.title.actors.hero.outfit'), await ev('Art25.DEFAULT_OUTFIT'));
        await wait(`document.querySelector('.choose-hero').getAnimations().every(a=>a.playState==='finished')`);
        await inViewport(['.choose-hero', '.hero-cards', '[data-a=customize]'], width, height);
        assert.equal(await count('.hero-card'), 2);
        assert.equal(await ev(`document.querySelector('[data-a=customize]').disabled`), true);
        await click('.hero-card[data-gender=male]');
        await wait(`getComputedStyle(document.querySelector('.hero-card[data-gender=male] .hero-cast')).opacity==='1'`);
        await shot('journey-choose-' + width);
        await click('[data-a=customize]');
        await wait(`document.querySelector('.enroll-hero').width!==300 && document.querySelector('.enrollment').getAnimations().every(a=>a.playState==='finished')`);
        await inViewport(['.enrollment', '.enroll-preview', '.enroll-form', '.enroll-actions'], width, height);
        await shot('journey-enroll-' + width);
        await click('.enroll-form [data-a=back]');
        assert.equal(await count('.hero-card[data-gender=male][aria-pressed=true]'), 1);
        await click('.choose-hero [data-a=back]');
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await click('.home-menu [data-a=wardrobe]');
    await click('.modal [data-gender=male]');
    assert.equal(await ev(`document.querySelector('.modal [data-gender=male]').getAttribute('aria-pressed')`), 'true');
    await click('.modal [data-close]');
    await click('.home-menu [data-a=raid]');
    assert.equal(await count('.raid-modal .cr-empty'), 1);
    await click('.modal [data-close]');
    await click('.home-menu [data-a=book]');
    assert.equal(await count('.modal .bk-tabs'), 1);
    await click('.modal [data-close]');
    await choose('male');
    await click('.enroll-form [type=submit]');
    assert.equal(await count('.enroll-form input[aria-invalid=true]'), 2);
    assert.equal(await ev('Analytics.current()'), null);
    // File sprites taint the canvas. Intercept the source to check live recoloring.
    await ev(`{ window.tintedPreview = ''; const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
            if (this.canvas.matches('.enroll-hero') && source.tagName === 'CANVAS') {
                tintedPreview = document.querySelector('.palette-swatch[aria-pressed=true]').dataset.palette;
            }
            return originalDraw.call(this, source, ...args);
        }; }`);
    await click('[data-palette=jade]');
    await wait("tintedPreview==='jade'");
    await ev(`{ window.heroDraws = []; const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
        window.jadeHero = CuteArt.heroSource('idle', Rewards.paletteOutfit('jade'), 'male');
        CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
            if (source === jadeHero || /hero-(boy-)?(idle|cast|hit)\\.png$/.test(source?.src || '')) {
                const name = source === jadeHero ? 'jade-boy-idle' : source.src.split('/').pop();
                const key = this.canvas.closest('.ava') ? 'hud' : 'scene';
                if (!heroDraws.some(draw => draw[0] === key && draw[1] === name)) heroDraws.push([key, name]);
            }
            return originalDraw.call(this, source, ...args);
        }; }`);
    await form({ code: 'HS01', cls: '7A1' }, '.enroll-form');
    assert.equal(await ev("JSON.parse(localStorage.getItem(Rewards.KEY))['7A1|HS01'].starterPalette"), 'jade');
    await playFrames(['Hoàng tử Zero', 'Quyền trượng Sao Băng', 'Tớ đây']);
    const bosses = ['Golem Đá Cổ Ngữ','Pháp Sư Hỗn Loạn','Đại Ma Vương Zero','Kỵ Sĩ Gương Đảo Chiều','Thủ Lĩnh Lò Luyện Giả Kim'];
    const pages = ['Biểu thức đại số & tính giá trị', 'Đơn thức, đa thức một biến, thu gọn & bậc', 'Nghiệm của đa thức một biến', 'Cộng, trừ đa thức một biến', 'Nhân, chia đa thức một biến'];
    const introLines = [
        ['thung lũng', 'giá trị của x', 'tìm lại quy luật'],
        ['Thư Viện Trên Mây', 'thu gọn', 'sắp chúng lại'],
        ['Đài Thiên Văn Bình Minh', 'P(x) bằng 0', 'tìm được nghiệm'],
        ['Quảng Trường Gương Nước', 'dấu đứng trước ngoặc', 'trừ hai đa thức'],
        ['Xưởng Giả Kim Khí Cầu', 'Bảng Diện Tích 2×2', 'khép tấm giáp']
    ];
    const outroLines = [
        ['Ngọc Biến Số', 'Thư Viện Trên Mây'],
        ['Ngọc Trật Tự', 'Đài Thiên Văn Bình Minh'],
        ['Ngọc Nghiệm', 'Quảng Trường Gương Nước'],
        ['đúng dấu', 'Xưởng Giả Kim'],
        ['Ngọc Kiến Tạo', 'Đủ năm viên ngọc', 'chuông vào lớp', 'cánh tớ sáng', 'Chứng Nhận Tốt Nghiệp']
    ];
    for (let id = 1; id <= 5; id++) {
        await wait(`Battle3D.last?.stage === ${id} && document.querySelector('.cs.on3d') && !document.querySelector('.arc-curtain')`);
        assert.equal(await count('.honor'),0);
        await playFrames(introLines[id - 1]);
        await wait(activeBattle(id));
        assert.equal(await ev('Battle3D.last.dbg.W.cstate.stage'), id);
        assert.equal(await ev('Battle3D.last.dbg.boss.id'), [1,2,5,3,4][id-1]);
        assert.equal(await ev('__QA.B().st.boss'), bosses[id-1]);
        assert.equal(await ev('document.querySelector(".demo-pick summary").textContent'), 'Màn '+id+' ▾');
        assert.equal(await ev('__QA.B().st.mech'), ['forge','merge','seal','flip','area'][id-1]);
        if (id===5) assert.deepEqual(await ev('__QA.B().st.explore.map(r=>r.pb.op)'),['×','×','÷']);
        await click('.arena [data-a=book]');
        assert.equal(await count('.bk-tab.off'),6-id);
        await click('.modal [data-close]');
        assert.equal(await ev('Analytics.current().unlockedStage'), id);
        assert.equal(await count('.demo-pick [data-stage][aria-label]'), 5 - id);
        if (id > 1) assert.equal(await ev(`document.querySelector('.demo-pick [data-stage="1"]').disabled`), false);
        if (id === 1) {
            await ev('__QA.enter(5)');
            assert.equal(await ev('__QA.B().st.id'), 1);
            assert.equal(await ev('Battle3D.last.dbg.hero.gender'), 'male');
            assert.deepEqual(await ev('Battle3D.last.dbg.hero.outfit'), await ev("Rewards.paletteOutfit('jade')"));
            await wait(`['hud','scene'].every(slot=>heroDraws.some(([key,name])=>key===slot && name==='jade-boy-idle'))`);
            await ev(`Battle3D.last.dbg.hero.setPose('cast', .6)`);
            await wait(`heroDraws.some(([,name])=>name==='hero-boy-cast.png')`);
            await ev(`Battle3D.last.dbg.hero.setPose('hit', .6)`);
            await wait(`heroDraws.some(([,name])=>name==='hero-boy-hit.png')`);
            await click('.demo-pick summary');
            await click('.demo-pick [data-a=wardrobe]');
            assert.equal(await count('.modal .wd-item[data-val="#34D399"].on:not(.buy)'), 1);
            await click('.modal [data-gender=female]');
            await click('.modal [data-close]');
            assert.equal(await ev('Battle3D.last.dbg.hero.gender'), 'female');
            assert.deepEqual(await ev('Battle3D.last.dbg.hero.outfit'), await ev("Rewards.paletteOutfit('jade')"));
            await teacher('0000');
            assert.equal(await ev('Analytics.demo()'), false);
            await click('.modal [data-close]');
            assert.equal(await ev(`['idle','cast','hit'].every(p=>CuteArt.heroSource(p,{},'male')?.src.endsWith('hero-boy-'+p+'.png'))`), true);
        }
        for (let phase = 1; phase <= 3; phase++) {
            assert.equal(await ev('__QA.B().phase'),phase);
            while (await ev('__QA.B().phase') === phase) {
                await ev('('+playLesson.toString()+')()');
            }
        }
        assert.deepEqual(await ev('[__QA.B().phase,__QA.B().won,__QA.B().hp]'),[4,true,0]);
        console.log('PASS Màn '+id+' · '+bosses[id-1]+' · 4 pha');
        await click('.arena [data-a=quiz]');
        assert.equal(await count('.bk-tab.off'),5-id);
        assert.deepEqual(await ev('[...document.querySelectorAll(".bk-pane article h3")].map(el=>el.textContent)'),pages.slice(0,id));
        assert.equal(await ev('document.querySelector(".bk-tab.on span").textContent'),'Trang '+id);
        assert.equal(await ev('document.querySelector(".bk-pane:not([hidden]) article").dataset.page'),String(id));
        await click('.modal [data-a=go]');
        assert.equal(await ev('Analytics.current().unlockedStage'), id);
        await ev(`document.querySelectorAll('.modal .q').forEach(q=>{const o=q.querySelector('.opt'); if(o) o.click(); else {const a=q.querySelector('.ans');a.value='0'; a.dispatchEvent(new Event('input'));}})`);
        await click('.modal [data-a=submit]');
        assert.equal(await ev('Analytics.current().unlockedStage'), id);
        await click('.modal [data-k=understanding]');
        await click('.modal [data-k=engagement]');
        await click('.modal [data-a=send]');
        assert.equal(await ev('Analytics.current().unlockedStage'), Math.min(5, id + 1));
        if (id === 1) {
            await ev('AppUI.goHome()');
            assert.match(await ev("document.querySelector('.title-resume').textContent"), /HS01 · Màn 2/);
            await click('.home-menu [data-a=raid]');
            assert.equal(await count('.raid-modal .cr-hp, .raid-modal .bv'), 2);
            await click('.modal [data-close]');
            await choose('male');
            await click('[data-palette=jade]');
            await form({ code: 'HS01', cls: '7A1' }, '.enroll-form');
            assert.equal(await ev('Analytics.current().unlockedStage'), 2);
        }
        await playFrames(outroLines[id - 1]);
    }
    assert.equal(await count('.honor h1'), 1);
    assert.deepEqual(await ev('Analytics.current().done'), [1, 2, 3, 4, 5]);
    assert.equal(await ev('Analytics.records().length'), 5);
    assert.deepEqual(await ev('Analytics.records().map(r => [r.student_code, r.class_name, r.stage_id])'),
        [1, 2, 3, 4, 5].map(id => ['HS01', '7A1', id]));
    assert.equal(await ev('Analytics.COLUMNS.length'), 14);
    assert.equal(await ev('Analytics.ERR_CODES.length'), 6);
    await click('.honor [data-a=home]');
    await click('.home-menu [data-a=book]');
    for(let id=1;id<=5;id++){
        await click('.bk-tab[data-p="'+id+'"]');
        assert.equal(await ev('document.querySelector(".bk-pane:not([hidden]) h3").textContent'),pages[id-1]);
        assert.equal(await ev('document.querySelector("[data-a=review]").disabled'),false);
    }
    await click('.modal [data-close]');
    await choose('female');
    await form({ code: 'Ngọc An', cls: '7B1' }, '.enroll-form');
    await skip();
    await skip();
    await wait(activeBattle(1));
    assert.equal(await ev('Battle3D.last.dbg.hero.gender'), 'female');
    assert.deepEqual(await ev('[Analytics.current().code, Analytics.current().cls]'), ['NGỌC AN', '7B1']);
    assert.deepEqual(await ev('Battle3D.last.dbg.hero.outfit'), await ev('Art25.DEFAULT_OUTFIT'));
    await teacher('2026');
    await click('.modal [data-a=demo]');
    await click('.modal [data-close]');
    assert.equal(await count('.demo-pick [data-stage][aria-label]'), 0);
    await click('.demo-pick summary');
    await click('.demo-pick [data-stage="5"]');
    await skip();
    await wait(activeBattle(5));
    assert.equal(await ev('Analytics.current().unlockedStage'), 1);
    assert.equal(await ev('Analytics.records().length'), 5);
    await click('.arena [data-a=quit]');
    await click('.modal [data-a=leave]');
    assert.equal(await ev('Analytics.demo()'), true);
    const loadedAt = await ev('performance.timeOrigin');
    const pageLoaded = new Promise(resolve => {
        const loaded = event => {
            if (JSON.parse(event.data).method !== 'Page.loadEventFired') return;
            ws.removeEventListener('message', loaded);
            resolve();
        };
        ws.addEventListener('message', loaded);
    });
    await send('Page.reload');
    await Promise.race([pageLoaded, new Promise(resolve => setTimeout(resolve, 2000))]);
    await wait(`performance.timeOrigin !== ${loadedAt} && document.querySelector(".login [data-a=start]") && window.__QA != null`);
    assert.equal(await ev('Analytics.demo()'), false);
    assert.equal(await ev('Analytics.current().unlockedStage'), 1);
    assert.match(await ev("document.querySelector('.title-resume').textContent"), /NGỌC AN · Màn 1/);
    await click('.title-resume');
    await skip();
    await wait(activeBattle(1));
    assert.equal(await ev('Battle3D.last.dbg.hero.gender'), 'female');
    assert.deepEqual(errors, []);
    console.log('PASS: file://, Vietnamese title and three opening screens, both heroes, live palettes and HUD, saved resume, 5 stages and story, teacher PIN, 14 telemetry columns, zero page errors');
} finally {
    ws.close();
    if (browser) browser.kill();
}
