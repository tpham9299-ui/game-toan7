/* Offline compositor curtain: close -> hidden mount/warm-up -> reveal. */
(function () {
    'use strict';
    const frame = () => new Promise(r => requestAnimationFrame(r));
    let tail = Promise.resolve();
    const palettes = [['#9fdcff','#ffd98a'],['#7fe3c8','#ffe39a'],['#ffb3a8','#ffd98a'],['#9fd8ff','#c9b6ff'],['#ffc27a','#ffe9a0'],['#b9a6ff','#ffd27a']];      // Phiên 16: bảng màu sáng pastel theo 5 cảnh 2.5D
    const style = document.createElement('style');
    style.textContent = `
    .arc-curtain{position:fixed;inset:0;z-index:9000;overflow:hidden;pointer-events:auto;contain:strict;isolation:isolate;color:var(--arc);font-family:"Be Vietnam Pro",sans-serif}
    .arc-back{position:absolute;inset:0;background:radial-gradient(ellipse at center,#fffef4 0%,color-mix(in srgb,var(--arc) 38%,#fff) 42%,color-mix(in srgb,var(--arc) 78%,#fff) 100%);background-color:color-mix(in srgb,var(--arc) 60%,#fff);will-change:opacity}
    .arc-center{position:absolute;left:50%;top:44%;width:min(48vw,320px);aspect-ratio:1;translate:-50% -50%;will-change:transform,opacity}
    .arc-ring{position:absolute;inset:0;border:2.5px solid #fff;border-radius:50%;color:#fff;box-shadow:0 0 22px #ffffffaa,inset 0 0 18px #ffffff66;will-change:transform}
    .arc-ring:before,.arc-ring:after{content:'';position:absolute;inset:8%;border:1px dashed var(--gold);border-radius:50%}
    .arc-ring:after{inset:24%;border-style:solid;transform:rotate(45deg);border-radius:12%}
    .arc-ring.inner{inset:23%;color:var(--gold)}
    .arc-glyph{position:absolute;left:50%;top:50%;font-size:clamp(14px,2vw,22px);font-weight:700;line-height:1;color:#fff;text-shadow:0 0 2px #4a6fd0,0 0 10px #ffffff}
    .arc-core{position:absolute;inset:34%;border-radius:50%;background:radial-gradient(circle,#fff 0%,var(--gold) 8%,var(--arc) 22%,transparent 70%);will-change:transform,opacity}
    .arc-label{position:absolute;left:8%;right:8%;top:calc(44% + min(24vw,160px) + 28px);text-align:center;font-size:clamp(13px,1.7vw,20px);font-weight:700;letter-spacing:.12em;color:#22407e;text-shadow:0 1px 0 #fff,0 0 12px #ffffffcc;will-change:opacity}
    .arc-label:before{content:'';display:block;margin:0 auto 15px;width:min(70%,300px);height:1px;background:linear-gradient(90deg,transparent,var(--gold),transparent)}
    .arc-particle{position:absolute;left:50%;top:44%;width:3px;height:3px;background:var(--arc);box-shadow:0 0 7px var(--gold);will-change:transform,opacity}
    .arc-shard{position:absolute;left:50%;top:44%;width:26px;height:64px;border:1px solid var(--gold);background:linear-gradient(135deg,#ffffffbb,var(--arc),transparent);will-change:transform,opacity}
    .arc-curtain[data-art="2"] .arc-shard{width:170px;height:8px;border-radius:50%;background:linear-gradient(90deg,transparent,var(--arc),#fff)}
    .arc-curtain[data-art="3"] .arc-shard{clip-path:polygon(50% 0,100% 75%,0 100%)}
    .arc-curtain[data-art="4"] .arc-shard{border-radius:90% 0 90% 0;background:linear-gradient(45deg,#ff542e,var(--gold),transparent)}
    .arc-curtain[data-art="5"] .arc-shard{width:100px;height:100px;border-radius:50%;background:transparent;border:3px solid var(--gold)}
    .arc-curtain[data-art="5"] .arc-core{inset:28%;background:radial-gradient(circle,#3b2f86 30%,var(--gold) 35%,var(--arc) 40%,transparent 68%)}
    `;
    document.head.appendChild(style);
    const motion = (el, keys, ms, extra = {}) => {
        const a = el.animate(keys, {duration:ms,fill:'both',easing:'cubic-bezier(.2,.65,.3,1)',...extra});
        return a.finished.catch(() => {});
    };
    async function hiddenMount(fn) {
        let timer;
        // Timer includes async mount AND readiness; no orphan polling after timeout.
        const deadline = performance.now() + 2500;
        const work = async () => {
            const scene = await fn?.();
            while (scene && scene.ready === false && !scene.failed && !scene.dead && performance.now() < deadline) await frame();
        };
        const timeout = new Promise(r => { timer = setTimeout(r,2500); });
        try { await Promise.race([work(),timeout]); }
        finally { clearTimeout(timer); }
    }
    async function run(stageId, mountAsyncFn, beforeReveal) {
        const id = STAGES[stageId - 1].contentId;
        const reduced = document.body.classList.contains('fx-low') || matchMedia('(prefers-reduced-motion: reduce)').matches;
        const [color,gold] = palettes[id] || palettes[0];
        const root = document.createElement('div'); root.className = 'arc-curtain'; root.dataset.stage = stageId; root.dataset.art = id;
        root.setAttribute('aria-hidden','true');root.style.cssText = `--arc:${color};--gold:${gold};--shade:${color}35`;
        root.innerHTML = '<div class="arc-back"></div><div class="arc-center"><div class="arc-ring"></div><div class="arc-ring inner"></div><div class="arc-core"></div></div><div class="arc-label"></div>';
        root.querySelector('.arc-label').textContent = window.STORY?.PLACES[stageId] || 'Học Viện Phép Thuật';
        const center = root.querySelector('.arc-center'), back = root.querySelector('.arc-back');
        root.querySelectorAll('.arc-ring').forEach((ring,j) => {
            ['x²','+','π','x³','−','∑'].forEach((s,i) => { const g = document.createElement('span');g.className='arc-glyph';g.textContent=s;
                g.style.transform=`translate(-50%,-50%) rotate(${i*60}deg) translateY(${j ? 'min(5vw,34px)' : 'min(19vw,128px)'})`;ring.appendChild(g); });
            if (!reduced) motion(ring,[{transform:'rotate(0)'},{transform:`rotate(${j ? -360 : 360}deg)`}],j?18000:24000,{iterations:Infinity,easing:'linear'});
        });
        const particles = [], shards = [];
        for(let i=0;i<(reduced?0:24);i++) {const e=document.createElement('i');e.className='arc-particle';root.appendChild(e);particles.push(e);}
        for(let i=0;i<(reduced?0:14);i++) {const e=document.createElement('i');e.className='arc-shard';e.style.opacity='0';if(id===1)e.textContent=['x²','π','∑','+'][i%4];root.appendChild(e);shards.push(e);}
        document.body.appendChild(root);
        const guardInput = (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        document.addEventListener('keydown', guardInput, true);
        window.stageCurtainMoving = true;
        if(!reduced)motion(root.querySelector('.arc-core'),[{transform:'scale(.85)',opacity:.65},{transform:'scale(1.15)',opacity:1}],1100,{iterations:Infinity,direction:'alternate'});
        motion(root.querySelector('.arc-label'),[{opacity:0},{opacity:1}],reduced?120:320);
        try {
            window.SFX?.play('transition',id);
            particles.forEach((e,i)=>{const x=(i%2?1:-1)*(innerWidth*.5+30),y=(i%4<2?-1:1)*(innerHeight*.55+30);motion(e,[{transform:`translate(${x}px,${y}px) rotate(0) scaleX(18)`,opacity:0},{opacity:1,offset:.3},{transform:`translate(${x*.16}px,${-y*.12}px) rotate(130deg) scaleX(10)`,opacity:1,offset:.75},{transform:'translate(0,0) rotate(230deg) scale(0)',opacity:0}],320);});
            await Promise.all([motion(back,[{opacity:0},{opacity:1}],reduced?120:320),motion(center,[{transform:'scale(.35)',opacity:0},{transform:'scale(1)',opacity:1}],reduced?120:320)]);
            root.dataset.phase='covered'; window.stageCurtainMoving = false;
            await frame(); await frame();
            await hiddenMount(mountAsyncFn);
            beforeReveal?.();
            await frame(); await frame();
            root.dataset.phase='opening'; window.stageCurtainMoving = true;
            shards.forEach((e,i)=> {const a=i/14*Math.PI*2; const angle=id===3?(i%2?0:Math.PI):a;
                motion(e,[{transform:`rotate(${a}rad) scale(.1)`,opacity:0},{opacity:.9,offset:.15},{transform:`translate(${Math.cos(angle)*innerWidth*.8}px,${Math.sin(angle)*innerHeight*.8}px) rotate(${a+2}rad) scale(${id===5?7:2})`,opacity:0}],380);});
            await Promise.all([motion(center,[{transform:'scale(1)',opacity:1},{transform:`scale(${reduced?1:3.8}) rotate(${id===2?100:12}deg)`,opacity:0}],reduced?120:380),motion(back,[{opacity:1},{opacity:0}],reduced?120:380),motion(root.querySelector('.arc-label'),[{opacity:1},{opacity:0}],reduced?120:220)]);
        } finally {
            document.removeEventListener('keydown', guardInput, true);
            window.stageCurtainMoving = false;
            root.getAnimations({subtree:true}).forEach(a=>a.cancel());
            root.remove();
        }
    }
    const enqueue=(id,fn,beforeReveal)=>{const task=tail.then(()=>run(id,fn,beforeReveal));tail=task.catch(e=>console.error('transition',e));return task;};
    window.playStageTransition=(stageId,mountAsyncFn,beforeReveal)=>enqueue(stageId,mountAsyncFn,beforeReveal);
    window.playJourneyGate=fn=>enqueue(0,fn);
})();
