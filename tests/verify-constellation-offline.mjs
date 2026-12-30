// Run against an isolated Edge CDP session with SwiftShader. CDP_PORT defaults to 9457.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const port = process.env.CDP_PORT || 9457;
const cdp = 'http://127.0.0.1:' + port;
const tab = await (await fetch(cdp + '/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map(), errors = [], remote = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
});
ws.onmessage = async event => {
    const { id, method, params, result, error } = JSON.parse(event.data);
    if (id) {
        const task = pending.get(id);
        pending.delete(id);
        if (error) task.reject(error);
        else task.resolve(result);
    }
    if (method === 'Runtime.exceptionThrown' || (method === 'Runtime.consoleAPICalled' && params.type === 'error') ||
        (method === 'Log.entryAdded' && params.entry.level === 'error')) errors.push(params);
    if (method !== 'Fetch.requestPaused') return;
    const { requestId, request: { url } } = params;
    if (/^https?:/.test(url)) {
        remote.push(url);
        await send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
    } else if (url.endsWith('/js/app.js')) {
        const source = fs.readFileSync('js/app.js', 'utf8')
            .replace('Assets.boot();', 'window.testBattle = () => B; Assets.boot();');
        await send('Fetch.fulfillRequest', { requestId, responseCode: 200, body: Buffer.from(source).toString('base64') });
    } else await send('Fetch.continueRequest', { requestId });
};
const ev = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const wait = async expression => {
    for (let i = 0; i < 240; i++) {
        if (await ev(expression)) return;
        await sleep(250);
    }
    throw Error('Timed out: ' + expression + '\n' + JSON.stringify(errors));
};
const click = async selector => {
    const target = 'document.querySelector(' + JSON.stringify(selector) + ')';
    await wait(target + ' && !' + target + '.disabled');
    await ev(target + '.click()');
};
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const artifacts = process.env.DCDS_ARTIFACTS || 'tests/artifacts';
const shot = async name => {
    fs.mkdirSync(artifacts, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(artifacts + '/' + name + '.png', Buffer.from(data, 'base64'));
};
const inspect = "(() => { const map = Battle3D.last.dbg.arena.constellation;" +
    "return { count:map.stars.length, links:map.links.length, parent:map.root.parent.name," +
    "colors:map.stars.map(s => s.face.color.getHex()) }; })()";
try {
    await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source:
        "Object.defineProperty(navigator,'onLine',{value:false}); if(location.protocol==='file:') localStorage.clear();" });
    await size(1366, 768);
    await send('Page.navigate', { url: pathToFileURL(fs.realpathSync('index.html')).href });
    await wait("document.querySelector('.sky.title.has-img .kb') && window.FBX_BUNDLE && document.fonts.status === 'loaded'");
    assert.equal(await ev('location.protocol'), 'file:');
    assert.equal(await ev("document.querySelector('.demo-stages').hidden"), true);
    assert.match(await ev("document.querySelector('.kb').style.backgroundImage.slice(0,40)"), /image\/png|bg-menu\.png/);
    const fps = await ev("new Promise(resolve => requestAnimationFrame(start => {" +
        "let frames=0; const sample=now=>{ if(++frames === 45) resolve(Math.round(frames*1000/(now-start))); else requestAnimationFrame(sample); };" +
        "requestAnimationFrame(sample); }))");
    console.log('Desktop title animation rate in Edge headless:', fps, 'FPS');
    await shot('constellation-title-desktop');
    await size(390, 844);
    await sleep(250);
    assert.ok(await ev("document.querySelector('.login-bar').getBoundingClientRect().right <= innerWidth"));
    await shot('constellation-title-mobile');
    await size(1366, 768);
    await ev("{ const form=document.querySelector('.login-bar'); form.code.value='ASTRAL01'; form.cls.value='7A'; form.requestSubmit(); }");
    await click('.cs [data-a=skip]');
    await wait("Battle3D.last?.stage === 1 && Battle3D.last.ready && !document.querySelector('.arc-curtain')");
    await shot('constellation-stage-1-overview');
    await click('.cs [data-a=skip]');
    await wait('testBattle().run && document.querySelector(".host .card[data-v]")');
    const initial = await ev(inspect);
    assert.equal(initial.count, 5);
    assert.equal(initial.links, 5);
    assert.equal(initial.parent, 'arena-floor-group');
    assert.deepEqual(initial.colors.slice(1), Array(4).fill(0xb6d9ed));
    assert.notEqual(initial.colors[0], initial.colors[1]);
    assert.equal(await ev(`(() => {
        const map = Battle3D.last.dbg.arena.constellation;
        let valid = true;
        map.root.traverse(o => {
            if (o.material && (o.material.blending !== THREE.AdditiveBlending || o.material.depthWrite)) valid = false;
        });
        return valid && map.stars.every(s => s.gem.geometry.type === 'PlaneGeometry' && s.face.map.isCanvasTexture)
            && map.links.every(l => l.geometry.parameters.radiusTop <= .018);
    })()`), true);

    await wait('!document.querySelector(".arena .banner")');
    await shot('constellation-stage-1-floor');
    // SwiftShader can render well below real time during successive combat effects.
    await ev('Battle3D.CFG.slow = 3');

    // Solve the actual UI using the generated student problems.
    for (const round of await ev('testBattle().st.explore')) {
        const [b, a] = round.poly;
        if (round.fixed) {
            await click('.host .card[data-v="' + (a * round.turns[0] + b) + '"]');
            await click('.host [data-a=open]');
        }
        const coef = round.hand.findIndex(card => card.v === a);
        const cons = round.hand.findIndex((card, i) => i !== coef && card.v === b);
        for (const index of [coef, round.hand.findIndex(card => card.x), cons]) {
            await click('.host .hand .card[data-i="' + index + '"]');
        }
        await click('.host [data-a=cast]');
        for (const x of round.turns.slice(round.fixed ? 1 : 0)) {
            await wait('document.querySelector(".host [data-a=fire]:not(:disabled)")');
            for (const digit of String(a * x + b).replace('-', '−')) await click('.host .kp [data-k="' + digit + '"]');
            await click('.host [data-a=fire]');
        }
    }
    await wait('testBattle().phase === 2');
    await ev("for (const answer of testBattle().st.formulate.answer) " +
        "[...document.querySelectorAll('.host .chip:not(:disabled)')].find(b => b.innerHTML === MathEngine.mathText(answer)).click();");
    await click('.host [data-a=say]');
    const combat = await ev('testBattle().st.battle');
    for (let i = 0; i < combat.length; i++) {
        await wait('testBattle().phase === 3 && testBattle().idx === ' + i);
        const round = combat[i];
        const answer = round.poly.reduce((sum, value, power) => sum + value * round.x ** power, 0);
        await click('.host [data-v="' + answer + '"]');
    }
    await click('.host [data-a=test]');
    await click('.host [data-a=go]');
    const correct = await ev('testBattle().st.finale[0].statements.findIndex(s => s.ok)');
    await click('.host .stmt[data-i="' + correct + '"]');
    await click('.host [data-a=quiz]');
    await wait('Battle3D.last.defeated && testBattle().hp === 0');
    assert.equal((await ev(inspect)).colors[0], 0xffe9a6);
    await click('.modal [data-a=go]');
    await wait("document.querySelector('.modal [data-a=submit]')");
    for (const [i, q] of (await ev('testBattle().st.quiz')).entries()) {
        if (q.type === 'choice') await click('.opt[data-q="' + i + '"][data-o="' + q.a + '"]');
        else await ev('{ const x=document.querySelector(".ans[data-q=\\"' + i + '\\"]"); x.value=' + JSON.stringify(q.a) + '; x.oninput(); }');
    }
    await click('.modal [data-a=submit]');
    await click('.modal [data-k=understanding][data-v="4"]');
    await click('.modal [data-k=engagement][data-v="5"]');
    await ev('Battle3D.CFG.slow = 1');
    await click('.modal [data-a=send]');
    assert.equal(await ev('Analytics.records().at(-1).post_quiz_score'), 2);
    await ev("document.querySelector('.cs [data-a=next]').click(); document.querySelector('.cs [data-a=next]').click()");
    await wait("document.querySelector('.cs [data-a=next]')?.textContent === 'Tiếp tục hành trình → Ải 2'");
    await ev("document.querySelector('.cs [data-a=next]').click(); document.querySelector('.cs [data-a=next]')?.click()");
    await wait('Battle3D.last.ascending && !document.querySelector(".cs")');
    assert.equal(await ev("getComputedStyle(document.querySelector('.hud')).display"), 'none');
    await wait("Battle3D.last.scene.getObjectByName('constellation-ray')?.visible");
    assert.ok(await ev('Battle3D.last.dbg.arena.constellation.root.position.y > 2.7'));
    await shot('constellation-stage-1-ray');
    await wait("(() => { const portal = Battle3D.last.scene.getObjectByName('astral-portal'); return portal?.visible && portal.children[0].material.uniforms.uTime.value > 4.02; })()");
    await shot('constellation-stage-1-portal');
    await wait('Battle3D.last.stage === 2 && Battle3D.last.ready && !document.querySelector(".arc-curtain")');
    const second = await ev(inspect);
    assert.equal(second.colors[0], 0xffe9a6);
    assert.notEqual(second.colors[1], second.colors[2]);
    assert.deepEqual(second.colors.slice(2), Array(3).fill(0xb6d9ed));
    await click('.cs [data-a=home]');
    await wait("document.querySelector('.btn-go') && !document.querySelector('.cs')");
    assert.match(await ev("document.querySelector('.btn-go').textContent"), /Tiếp tục hành trình • Ải 2/);
    await click('.btn-go');
    await wait('testBattle()?.completed && Battle3D.last.stage === 1 && !document.querySelector(".arc-curtain")');
    assert.equal((await ev(inspect)).colors[0], 0xffe9a6);
    assert.equal(await ev('Analytics.current().stageAttempts[1]'), 1);
    await click('.cs [data-a=home]');
    await wait('!document.querySelector(".cs")');
    await click('.title-corner [data-a=gv]');
    await ev("const pin = document.querySelector('.modal input[name=pin]'); pin.value='2026'; pin.form.requestSubmit()");
    await click('.modal [data-a=demo]');
    await click('.modal [data-close]');
    assert.equal(await ev("document.querySelectorAll('.demo-stages button').length"), 5);
    await click('.demo-stages [data-stage="5"]');
    await wait('Battle3D.last.stage === 5 && Battle3D.last.ready && !document.querySelector(".arc-curtain")');
    assert.deepEqual((await ev(inspect)).colors.slice(0, 4), Array(4).fill(0xffe9a6));
    assert.equal(await ev('document.querySelector(".screen.map") === null'), true);
    assert.deepEqual(await ev('Battle3D.errors'), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(remote, []);
    console.log('PASS file:// login, Boss 1, quiz, 3D ascent/beam/portal, Stage 2, saved profile, Demo jump. Zero errors.');
} finally {
    ws.close();
    await fetch(cdp + '/json/close/' + tab.id);
}
