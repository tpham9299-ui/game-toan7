/* audio-fx.js — offline layered WebAudio: independent SFX/music buses, six scene scores, Canvas FX.
   Chỉ bỏ phần màn hình chờ tải thư viện mạng (V3 không cần mạng). Nạp ở cuối <body>. */
/* ===== V2: ÂM THANH TỔNG HỢP (WebAudio — không cần tệp âm thanh) + HẠT HIỆU ỨNG (canvas) ===== */
(function(){
    var LS={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}}};

    // ---------- ÂM THANH ----------
    var SFX_VOL=1.6,MUSIC_VOL=2.2;
    var ctx=null,master=null,nbuf=null,sfxBus=null,musicBus=null,activeBus=null,echo=null,duck=null,muted=LS.get('dcds_mute')==='1',iosMediaUnlocked=false;
    function ensurePlaybackSession(){
        try{if(typeof navigator!=='undefined'&&navigator.audioSession&&navigator.audioSession.type!=='playback')navigator.audioSession.type='playback';}catch(e){}
    }
    function ac(){
        ensurePlaybackSession();
        if(!ctx){var C=window.AudioContext||window.webkitAudioContext;if(!C)return null;
            ctx=new C();master=ctx.createGain();master.gain.value=1.0;
            var comp=ctx.createDynamicsCompressor();comp.threshold.value=-12;comp.knee.value=12;comp.ratio.value=8;comp.attack.value=.003;comp.release.value=.16;
            var post=ctx.createGain();post.gain.value=.92;
            master.connect(comp);comp.connect(post);post.connect(ctx.destination);
            sfxBus=ctx.createGain();sfxBus.gain.value=muted?0:SFX_VOL;sfxBus.connect(master);
            musicBus=ctx.createGain();musicBus.gain.value=musicOff?0:MUSIC_VOL;duck=ctx.createGain();musicBus.connect(duck);duck.connect(master);
            // Small feed-forward echo: separate returns preserve independent mute controls.
            echo=new Map();[sfxBus,musicBus].forEach(function(bus){var d=ctx.createDelay(.5),wet=ctx.createGain(),lp=ctx.createBiquadFilter();d.delayTime.value=.137;wet.gain.value=.12;lp.frequency.value=3200;d.connect(lp);lp.connect(wet);wet.connect(bus);echo.set(bus,d);});
            if(typeof ctx.addEventListener==='function')ctx.addEventListener('statechange',function(){if(ctx&&ctx.state==='running'&&mWant&&!musicOff)mStart(mWant);});}

        if(ctx.state==='suspended')ctx.resume().catch(function(){});
        if(ctx.state==='interrupted')ctx.resume().catch(function(){});
        return ctx;
    }
    // tone(tần số, độ dài, {w: dạng sóng, to: trượt tới tần số, v: âm lượng, t: trễ, a: thời gian vào})
    function tone(f,d,o){o=o||{};var c=ac();if(!c)return;var t0=c.currentTime+(o.t||0),v=o.v==null?.2:o.v;
        var osc=c.createOscillator(),g=c.createGain();osc.type=o.w||'sine';osc.frequency.setValueAtTime(f,t0);
        if(o.to)osc.frequency.exponentialRampToValueAtTime(Math.max(20,o.to),t0+d);
        g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(v,t0+Math.min(d*.5,o.a||.01));g.gain.exponentialRampToValueAtTime(.0001,t0+d);
        var bus=activeBus||sfxBus,fl=c.createBiquadFilter();fl.type='lowpass';fl.frequency.value=o.cut||Math.min(9000,f*6);osc.connect(fl);fl.connect(g);g.connect(bus);if(!o.dry)g.connect(echo.get(bus));osc.onended=function(){osc.disconnect();fl.disconnect();g.disconnect();};osc.start(t0);osc.stop(t0+d+.02);}
    function noiseBuf(c){if(!nbuf){nbuf=c.createBuffer(1,c.sampleRate,c.sampleRate);var ch=nbuf.getChannelData(0);for(var i=0;i<ch.length;i++)ch[i]=Math.random()*2-1;}return nbuf;}
    function noise(d,o){o=o||{};var c=ac();if(!c)return;
        noiseBuf(c);
        var t0=c.currentTime+(o.t||0),v=o.v==null?.3:o.v,s=c.createBufferSource(),fl=c.createBiquadFilter(),g=c.createGain();
        s.buffer=nbuf;s.loop=true;fl.type=o.type||'lowpass';fl.frequency.setValueAtTime(o.f||1200,t0);
        if(o.to)fl.frequency.exponentialRampToValueAtTime(Math.max(30,o.to),t0+d);fl.Q.value=o.q||.7;
        g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(v,t0+Math.min(d*.5,o.a||.005));g.gain.exponentialRampToValueAtTime(.0001,t0+d);
        var bus=activeBus||sfxBus;s.connect(fl);fl.connect(g);g.connect(bus);if(!o.dry)g.connect(echo.get(bus));s.onended=function(){s.disconnect();fl.disconnect();g.disconnect();};s.start(t0);s.stop(t0+d+.02);}
    function arp(fs,d,gap,o){fs.forEach(function(f,i){var p={};for(var k in o)p[k]=o[k];p.t=(o.t||0)+i*gap;tone(f,d,p);});}
    var L={
        click:function(){tone(620,.06,{w:'triangle',to:820,v:.07});},
        key:function(){tone(880,.035,{w:'triangle',v:.05});},
        open:function(){tone(440,.1,{w:'triangle',to:660,v:.08});},
        select:function(){tone(660,.09,{w:'triangle',to:990,v:.12});},
        card:function(){noise(.24,{f:500,to:2600,type:'bandpass',q:1.2,v:.22});},
        draw:function(){noise(.12,{f:2500,to:900,type:'highpass',v:.1});tone(990,.06,{w:'triangle',v:.06,t:.05});},
        // chuỗi đúng ×2, ×3…: mỗi bậc cao thêm nửa cung, tối đa +6 bán âm
        correct:function(streak){var k=Math.pow(2,Math.max(0,Math.min(6,(streak||1)-1))/12);tone(784*k,.13,{w:'triangle',v:.24});tone(1175*k,.24,{w:'triangle',v:.24,t:.1});},
        wrong:function(){tone(233,.16,{w:'sawtooth',to:185,v:.17});tone(175,.26,{w:'sawtooth',to:130,v:.17,t:.15});},
        miss:function(){tone(520,.3,{to:170,v:.16});},
        atk:function(){tone(260,.42,{w:'sawtooth',to:1500,v:.09});noise(.42,{f:600,to:4000,type:'bandpass',q:.8,v:.14});},
        hit:function(){noise(.3,{f:1400,to:90,v:.5});tone(160,.3,{to:45,v:.5});},
        crit:function(){noise(.45,{f:2600,to:70,v:.6});tone(190,.45,{to:38,v:.6});tone(1320,.3,{w:'square',to:2640,v:.05,t:.02});tone(1760,.4,{w:'triangle',v:.1,t:.08});},
        block:function(){tone(980,.14,{w:'square',to:520,v:.07});noise(.1,{f:4000,type:'highpass',v:.14});},
        shield:function(){arp([392,523,659],.22,.07,{w:'triangle',v:.12});},
        heal:function(){arp([523,659,784,1047],.26,.08,{v:.13});},
        ice:function(){arp([2093,2637,3136,2349],.14,.06,{v:.07});noise(.4,{f:5000,type:'highpass',v:.08});},
        poison:function(){tone(200,.5,{w:'sawtooth',to:80,v:.09});arp([330,440,392],.09,.12,{to:620,v:.08,t:.1});},
        zap:function(){noise(.25,{f:6000,to:800,type:'highpass',v:.3});tone(1900,.22,{w:'square',to:160,v:.09});tone(1500,.18,{w:'square',to:120,v:.07,t:.1});},
        fire:function(){noise(.6,{f:300,to:2200,v:.3});tone(110,.5,{w:'sawtooth',to:60,v:.11});},
        shatter:function(){noise(.35,{f:3500,type:'highpass',v:.3});arp([1800,2400,3100,2000],.1,.04,{w:'triangle',v:.07});},
        vamp:function(){tone(420,.5,{w:'sawtooth',to:140,v:.09});tone(210,.5,{to:420,v:.1,t:.25});},
        mirror:function(){tone(1568,.5,{v:.1});tone(2093,.6,{v:.08,t:.08});},
        rage:function(){tone(98,.6,{w:'sawtooth',to:330,v:.13});noise(.5,{f:200,to:1800,v:.15});},
        purge:function(){arp([784,988,1175,1568],.3,.06,{v:.1});},
        turn:function(){tone(587,.12,{w:'triangle',v:.12});tone(880,.24,{w:'triangle',v:.12,t:.1});},
        foeTurn:function(){tone(196,.2,{w:'sawtooth',v:.08});tone(147,.34,{w:'sawtooth',v:.08,t:.16});},
        coin:function(){for(var i=0;i<13;i++)tone(1700+(i%2)*300,.04,{w:'triangle',v:.08,t:.05+i*.1+i*i*.006});},
        coinLand:function(){tone(1319,.1,{w:'triangle',v:.14});tone(1760,.3,{w:'triangle',v:.14,t:.09});},
        combo:function(n){var f=523*Math.pow(2,Math.min(12,(n||2)*2)/12);tone(f,.1,{w:'square',v:.06});tone(f*1.5,.2,{w:'square',v:.06,t:.08});},
        ultReady:function(){arp([659,880,1319],.25,.09,{w:'triangle',v:.12});},
        // Tuyệt kỹ hợp lực: kèn dâng lên, chuỗi sao băng ngân, hợp âm sáng lúc trúng đích (≈1,95s)
        coopUlt:function(){tone(110,1.7,{w:'sawtooth',to:880,v:.08,a:.5,dry:true});noise(1.6,{type:'bandpass',f:300,to:5200,v:.07,a:.7,dry:true});
            [523,659,784,988,1175,1319,1568,1760,2093,2349,2637,3136].forEach(function(f,i){tone(f,.3,{w:'triangle',v:.07,t:.8+i*.085});});
            [523,659,784,1047,1319].forEach(function(f,i){tone(f,1.1,{w:'triangle',v:.09,t:1.95+i*.015});tone(f/2,.8,{v:.04,t:1.95});});},
        ult:function(){tone(70,1.2,{w:'sawtooth',to:1400,v:.15,a:.3});noise(1.2,{f:200,to:6000,type:'bandpass',q:.6,v:.2,a:.5});tone(1760,.5,{w:'triangle',v:.12,t:1.15});},
        enrage:function(){tone(82,1,{w:'sawtooth',to:52,v:.18});tone(87,1,{w:'sawtooth',to:49,v:.13});noise(.9,{f:400,to:120,v:.25});},
        ko:function(){noise(.9,{f:3000,to:50,v:.7});tone(120,.9,{to:28,v:.7});},
        win:function(){[523,659,784,1047,784,1047,1319].forEach(function(f,i){tone(f,i>4?.7:.16,{w:'triangle',v:.16,t:i*.13});tone(f/2,.16,{w:'square',v:.035,t:i*.13});});},
        lose:function(){[392,349,311,262,196].forEach(function(f,i){tone(f,i===4?.9:.3,{w:'triangle',v:.14,t:i*.26});});}
    };
    function bell(f,t,v){[1,2.01,3.98].forEach(function(m,i){tone(f*m,.48/(i+1),{t:t||0,v:(v||.07)/(1+i*3)});});}
    function thump(t,v){tone(125,.42,{to:36,v:v||.18,t:t||0,dry:true});noise(.22,{f:700,to:90,v:.09,t:t||0});}
    function slash(t){noise(.16,{type:'bandpass',f:900,to:6200,v:.1,t:t||0});tone(1200,.18,{to:2300,v:.035,t:t||0});}
    L.hover=function(){bell(1568,0,.05);};
    var clickChain=0,clickTime=0;
    L.click=L.select=function(n){var now=performance.now();clickChain=now-clickTime<650?Math.min(8,clickChain+1):0;clickTime=now;var f=740*Math.pow(2,Math.min(8,n||clickChain)/24);[1,1.25,1.5].forEach(function(m,i){bell(f*m,i*.018,.085);});};
    L.impactThud=function(heavy){
        tone(heavy?77:92,heavy?.34:.22,{to:heavy?32:41,v:heavy?.38:.28,a:.004,dry:true});
        noise(heavy?.2:.13,{f:heavy?310:510,to:66,v:heavy?.18:.12,a:.005,dry:true});
    };
    L.heroBasic=function(part){if(part==='impact'){bell(1760,0,.12);return;}slash(0);tone(1500,.3,{to:3400,v:.09,t:.09});if(!part)bell(1760,.28,.12);};
    L.heroSkill=function(part){if(part==='slash'){slash(0);return;}if(part==='impact'){bell(2100,0,.11);thump(0,.12);return;}for(var i=0;i<3;i++){slash(i*.24);bell(1500+i*260,i*.24+.2,.11);thump(i*.24+.2,.12);}};
    L.heroUlt=function(part){
        if(part==='silence'){[sfxBus,duck].forEach(function(b){b.gain.cancelScheduledValues(ctx.currentTime);b.gain.setTargetAtTime(.0001,ctx.currentTime,.005);b.gain.setTargetAtTime(b===sfxBus?(muted?0:SFX_VOL):1,ctx.currentTime+.5,.02);});return;}
        if(part==='impact'){if(!muted)sfxBus.gain.setTargetAtTime(SFX_VOL,ctx.currentTime,.005);duck.gain.setTargetAtTime(1,ctx.currentTime,.06);thump(0,.34);noise(.7,{f:1800,to:60,v:.22});bell(880,.02,.12);return;}
        tone(140,2.49,{to:2200,v:.14,a:.4,dry:true});noise(2.49,{type:'bandpass',f:250,to:4000,v:.12,a:.6,dry:true});
        // Standalone / 2D callers also get a complete cue.
        if(!part){var start=ctx.currentTime;sfxBus.gain.setValueAtTime(.0001,start+2.5);sfxBus.gain.setValueAtTime(muted?0:SFX_VOL,start+2.61);thump(2.61,.34);}
    };
    L.bossAttack=function(id){
        if(id===2){noise(.2,{type:'highpass',f:6000,to:700,v:.14});tone(1600,.16,{w:'square',to:100,v:.035});}
        else if(id===3){slash(0);[1800,2400,3100].forEach(function(f,i){bell(f,.12+i*.035,.035);});}
        else if(id===4){noise(.6,{f:150,to:2600,v:.16,a:.08});thump(.16,.15);}
        else if(id===5){noise(.55,{type:'bandpass',f:2800,to:70,v:.12,a:.35});tone(180,.55,{to:28,v:.16,a:.3});thump(.56,.2);}
        else {thump(0,.19);noise(.3,{f:1600,to:100,v:.13});thump(.12,.1);}
    };
    L.bossSkill=function(id){L.bossAttack(id);tone(id===5?33:55,.85,{to:25,v:.12,t:.3});noise(.6,{f:id===4?3200:1600,to:80,v:.13,t:.25});};
    L.transition=function(id){L.bossAttack(id);[440,660,880].forEach(function(f,i){bell(f,i*.08,.035);});};
    L.bossRise=function(){tone(45,1.3,{to:29,v:.19,a:.15});noise(1.1,{f:220,to:65,v:.11,a:.2});};
    L.heroPortal=function(){arp([660,990,1320,1760,2640],.35,.09,{v:.035});noise(.5,{type:'bandpass',f:700,to:4500,v:.04});};
    L.charge=function(){tone(90,.75,{w:'triangle',to:330,v:.09,a:.2});noise(.65,{type:'bandpass',f:200,to:1900,v:.07,a:.25});};
    L.breakCharge=function(){noise(.22,{type:'highpass',f:4000,to:1200,v:.13});arp([1760,2349,3136],.22,.04,{v:.055});thump(0,.1);};
    // Boss tung chiêu cuối: dồn lực (≈0,74s) rồi nổ trầm khi trúng, mỗi ải thêm một màu âm riêng
    L.bossUltCast=function(id){tone(52,.74,{w:'sawtooth',to:id===5?30:230,v:.17,a:.4,dry:true});noise(.74,{type:'bandpass',f:160,to:id===3?6200:2600,v:.14,a:.55,dry:true});thump(0,.22);};
    L.bossBoom=function(id){
        tone(96,1.15,{to:24,v:.5,a:.004,dry:true});tone(49,.95,{w:'triangle',to:22,v:.36,a:.008,dry:true});noise(.9,{f:1500,to:45,v:.42,dry:true});noise(.1,{type:'highpass',f:3200,v:.2});thump(.16,.2);
        if(id===1){L.shatter();thump(.3,.14);}
        else if(id===2){L.zap();noise(.7,{type:'bandpass',f:2400,to:200,v:.12,t:.08});}
        else if(id===3){[1568,2093,2637,3136].forEach(function(f,i){bell(f,i*.045,.06);});}
        else if(id===4){L.fire();thump(.12,.25);}
        else{tone(33,1.4,{to:20,v:.3,dry:true});bell(220,.06,.11);}
    };
    // Tiếng rền trầm kéo dài lúc Boss tụ lực: dâng lên, dịu dần để không át lớp học, tự tắt sau 18s
    var rum=null;
    function rumbleStop(){if(!rum||!ctx)return;var r=rum,t=ctx.currentTime;rum=null;r.g.gain.cancelScheduledValues(t);r.g.gain.setTargetAtTime(.0001,t,.07);r.src.forEach(function(s){try{s.stop(t+.45);}catch(e){}});}
    function rumbleStart(){
        rumbleStop();if(muted||!gest)return;var c=ac();if(!c)return;var t=c.currentTime;
        var lp=c.createBiquadFilter(),trem=c.createGain(),g=c.createGain(),lfo=c.createOscillator(),depth=c.createGain(),src=[lfo];
        lp.type='lowpass';lp.frequency.setValueAtTime(110,t);lp.frequency.linearRampToValueAtTime(240,t+2);
        trem.gain.value=.72;lfo.frequency.value=3.3;depth.gain.value=.28;lfo.connect(depth);depth.connect(trem.gain);
        [41,44.5,82].forEach(function(f,i){var o=c.createOscillator();o.type=i<2?'sawtooth':'triangle';o.frequency.value=f;o.connect(lp);src.push(o);});
        var s=c.createBufferSource();s.buffer=noiseBuf(c);s.loop=true;s.connect(lp);src.push(s);
        g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22,t+.8);g.gain.setTargetAtTime(.085,t+2.6,.9);g.gain.setTargetAtTime(.0001,t+15,.8);
        lp.connect(trem);trem.connect(g);g.connect(sfxBus);
        src.forEach(function(n){n.start(t);n.stop(t+18);});
        lfo.onended=function(){g.disconnect();lp.disconnect();trem.disconnect();depth.disconnect();};
        rum={g:g,src:src};
    }
    var SPELL_SND={FIRE:'fire',SHIELD:'shield',HEAL:'heal',FREEZE:'ice',RAGE:'rage',BREAK:'shatter',BOLT:'zap',VAMP:'vamp',POISON:'poison',MIRROR:'mirror',DRAW:'draw',PURGE:'purge'};
    window.SFX={
        play:function(name,arg){if(muted||!gest)return;try{if(L[name])L[name](arg);}catch(e){}},
        spell:function(id){this.play(SPELL_SND[id]||'select');},
        rumble:function(on){try{if(on)rumbleStart();else rumbleStop();}catch(e){}},
        isMuted:function(){return muted;},
        toggle:function(){muted=!muted;if(sfxBus)sfxBus.gain.cancelScheduledValues(ctx.currentTime);LS.set('dcds_mute',muted?'1':'0');if(sfxBus)sfxBus.gain.setTargetAtTime(muted?0:SFX_VOL,ctx.currentTime,.015);if(!muted){gest=true;this.play('select');}return muted;}
    };
    // trình duyệt (đặc biệt iOS Safari) cần mở khóa AudioContext trong touchend / click + chuyển sang chế độ playback để không bị nút gạt rung tắt tiếng
    var unlock=function(ev){
        gest=true;ensurePlaybackSession();
        if(!iosMediaUnlocked&&ev&&(ev.type==='touchend'||ev.type==='click'||ev.type==='pointerup')){
            iosMediaUnlocked=true;
            try{if(typeof Audio!=='undefined'){var a=new Audio('data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAAAAAA==');a.volume=.01;var p=a.play();if(p&&p.then)p.then(function(){a.pause();}).catch(function(){});}}catch(e){}
        }
        if(!muted||!musicOff){
            var c=ac();
            if(c&&c.state!=='running'){
                try{var b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0);}catch(e){}
                c.resume().then(function(){if(mWant&&!musicOff)mStart(mWant);}).catch(function(){});
            }
        }
        if(mWant&&!musicOff)mStart(mWant);
    };
    ['touchend','pointerup','click','pointerdown','keydown'].forEach(function(ev){window.addEventListener(ev,unlock,true);});
    document.addEventListener('visibilitychange',function(){if(!document.hidden&&gest&&ctx&&(ctx.state==='suspended'||ctx.state==='interrupted'))ctx.resume().catch(function(){});});
    // mọi nút bấm đều có tiếng "tách" nhẹ
    document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('button');
        if(b&&!b.disabled)window.SFX.play(b.classList.contains('key')?'key':'click');},true);

    var lastHover=0;
    document.addEventListener('pointerover',function(e){var b=e.target.closest&&e.target.closest('button');if(b&&!b.disabled&&!b.contains(e.relatedTarget)&&performance.now()-lastHover>90){lastHover=performance.now();window.SFX.play('hover');}});
    // ---------- NHẠC NỀN (tự tổng hợp, mỗi cảnh một bản lặp 4 ô nhịp) ----------
    var gest=false,mTimer=0,mTrack=null,mWant=null,mStep=0,mNext=0,musicOff=LS.get('dcds_music')==='0';
    function mf(n){return 440*Math.pow(2,(n-69)/12);}
    // ch: 4 hợp âm (số nốt MIDI) · fast: bè trầm + rải nốt dồn dập · drums: k = trống trầm, h = hi-hat, s = trống lẫy
    var TR={
        menu:{bpm:78,beats:4,kind:'harp',ch:[[57,60,64],[53,57,60],[48,52,55],[55,59,62]],seq:[0,1,2,1,0,2,1,2]},
        stage1:{bpm:86,beats:4,kind:'ancient',ch:[[50,53,57],[46,50,53],[43,46,50],[45,49,52]],seq:[0,-1,2,1,-1,0,1,-1]},
        stage2:{bpm:102,beats:3,kind:'celesta',ch:[[59,62,66],[55,59,62],[52,55,59],[57,61,64]],seq:[0,2,1,2,0,1]},
        stage3:{bpm:112,beats:4,kind:'march',ch:[[54,57,61],[50,54,57],[47,50,54],[49,53,56]],seq:[0,0,2,-1,1,1,2,1]},
        stage4:{bpm:118,beats:4,kind:'forge',ch:[[45,48,52],[41,45,48],[43,47,50],[40,44,47]],seq:[0,-1,0,2,-1,1,0,2]},
        stage5:{bpm:148,beats:4,kind:'final',ch:[[50,53,57],[46,50,53],[43,46,50],[45,49,52]],seq:[0,2,1,0,2,1,2,0]},
        win:{bpm:108,beats:4,kind:'harp',ch:[[48,52,55],[55,59,62],[57,60,64],[53,57,60]],seq:[0,1,2,1,2,1,0,2]}
    };
    TR.p1=TR.stage1;TR.battle=TR.stage3;TR.boss=TR.stage5;
    function sched(T,st0,t){
        var prev=activeBus;activeBus=musicBus;
        try {
            var count=T.beats*4,st=st0%count,c=T.ch[Math.floor(st0/count)%4],r=Math.max(0,t-ctx.currentTime),sd=60/T.bpm/4,k=T.kind;
            if(st===0){c.forEach(function(n,i){tone(mf(n),sd*(count-.5),{v:k==='final'?.042:.032,w:k==='final'?'sawtooth':'sine',cut:980,a:.28,t:r+i*.012});});tone(mf(c[0]-12),sd*6,{w:'triangle',v:.095,t:r});}
            var stride=k==='final'?1:2;
            if(st%stride===0){var note=T.seq[Math.floor(st/stride)%T.seq.length];if(note>=0){var f=mf(c[note]+12);if(k==='celesta')bell(f,r,.065);else {tone(f,sd*(k==='march'?.9:2.7),{w:k==='march'?'triangle':k==='final'?'sawtooth':'sine',cut:k==='final'?1800:4800,v:k==='final'?.046:.072,t:r});if(k==='harp'||k==='march')tone(f*2,sd*.7,{v:.024,t:r});}}}
            if(k==='ancient'&&(st===0||st===10))thump(r,.2);
            if(k==='march'){if(st%4===0)thump(r,.13);if(st===4||st===12)noise(.1,{type:'bandpass',f:1700,v:.06,t:r});}
            if(k==='forge'){if(st%4===0)thump(r,.21);if(st===2||st===10){[440,713,1193].forEach(function(f){tone(f,.16,{v:.045,t:r});});noise(.06,{type:'highpass',f:3400,v:.06,t:r});}}
            if(k==='final'){if(st%4===0||st===14)thump(r,.21);if(st%2===0)noise(.035,{type:'highpass',f:6000,v:.032,t:r});if(st===4||st===12)noise(.16,{type:'bandpass',f:1800,v:.08,t:r});if(st%4===2)tone(mf(c[(st>>2)%3]+24),sd*1.5,{w:'triangle',v:.045,t:r});}
        } finally {activeBus=prev;}
    }
    function mTick(){if(!ctx||ctx.state!=='running'||!mTrack||document.hidden)return;
        var T=TR[mTrack],sd=60/T.bpm/4;
        if(mNext<ctx.currentTime-.2)mNext=ctx.currentTime+.08;          // vừa quay lại thẻ: bắt nhịp lại, không dồn nốt
        while(mNext<ctx.currentTime+.6){sched(T,mStep,mNext);mStep=(mStep+1)%(T.beats*16);mNext+=sd;}}
    function mStart(name){if(!TR[name]||!ac())return;if(mTrack===name&&mTimer&&ctx&&ctx.state==='running')return;
        resetMusic();duck.gain.cancelScheduledValues(ctx.currentTime);duck.gain.setTargetAtTime(1,ctx.currentTime,.03);mTrack=name;mStep=0;mNext=ctx.currentTime+.05;if(!mTimer)mTimer=setInterval(mTick,90);}
    function resetMusic(){if(!ctx)return;var old=musicBus;old.gain.cancelScheduledValues(ctx.currentTime);old.gain.setTargetAtTime(0,ctx.currentTime,.025);musicBus=ctx.createGain();musicBus.gain.value=musicOff?0:MUSIC_VOL;musicBus.connect(duck);var d=ctx.createDelay(.5),wet=ctx.createGain();d.delayTime.value=.173;wet.gain.value=.1;d.connect(wet);wet.connect(musicBus);echo.set(musicBus,d);setTimeout(function(){old.disconnect();echo.delete(old);},5000);}
    function mStop(){resetMusic();mTrack=null;if(mTimer){clearInterval(mTimer);mTimer=0;}}
    window.MUSIC={
        // trình duyệt chỉ cho phát sau thao tác đầu tiên của người chơi → trước đó chỉ ghi nhớ bản nhạc cần phát
        play:function(name){mWant=name;if(musicOff||!gest)return;mStart(name);},
        isOff:function(){return musicOff;},
        toggle:function(){musicOff=!musicOff;LS.set('dcds_music',musicOff?'0':'1');if(musicOff)mStop();else if(mWant){gest=true;mStart(mWant);}return musicOff;}
    };

    // ---------- HẠT HIỆU ỨNG ----------
    var cv=null,cx=null,P=[],S=[],raf=0,last=0,W=0,H=0;
    var pref=LS.get('dcds_fx');
    var low=pref?pref==='low':!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    document.body.classList.toggle('fx-low',low);
    function size(){var d=Math.min(2,window.devicePixelRatio||1);W=window.innerWidth;H=window.innerHeight;cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0);}
    function init(){if(cv)return;cv=document.createElement('canvas');cv.id='fxcv';cv.setAttribute('aria-hidden','true');document.body.appendChild(cv);cx=cv.getContext('2d');size();window.addEventListener('resize',size);}
    function kick(){if(!raf){last=performance.now();raf=requestAnimationFrame(loop);}}
    function pick(a){return a[(Math.random()*a.length)|0];}
    // vòng lặp chỉ chạy khi còn hạt → không tốn CPU lúc màn hình yên tĩnh
    function loop(now){
        var dt=Math.min(.05,(now-last)/1000);last=now;
        cx.clearRect(0,0,W,H);cx.globalCompositeOperation='lighter';
        for(var i=P.length-1;i>=0;i--){var p=P[i];p.life-=dt;if(p.life<=0){P.splice(i,1);continue;}
            var k=p.life/p.max;
            if(p.kind==='ring'){cx.globalAlpha=k;cx.strokeStyle=p.c;cx.lineWidth=p.w*k+1;cx.beginPath();var rr=p.r0+(p.r1-p.r0)*(1-k*k);cx.ellipse(p.x,p.y,rr,rr*p.sy,0,0,6.2832);cx.stroke();continue;}
            if(p.kind==='beam'){cx.globalAlpha=k;cx.lineCap='round';cx.strokeStyle=p.c;cx.lineWidth=p.w*(.4+.6*k);cx.beginPath();cx.moveTo(p.x,p.y);cx.lineTo(p.x1,p.y1);cx.stroke();cx.strokeStyle='#fff';cx.lineWidth=p.w*.35*k+1;cx.stroke();continue;}
            if(p.kind==='bolt'){cx.globalAlpha=k;cx.lineJoin='round';cx.lineCap='round';cx.beginPath();cx.moveTo(p.pts[0][0],p.pts[0][1]);for(var q=1;q<p.pts.length;q++)cx.lineTo(p.pts[q][0],p.pts[q][1]);cx.strokeStyle=p.c;cx.lineWidth=10*k+2;cx.stroke();cx.strokeStyle='#fff';cx.lineWidth=3;cx.stroke();continue;}
            var dr=Math.pow(p.drag,dt*60);p.vx*=dr;p.vy=p.vy*dr+p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
            cx.globalAlpha=Math.min(1,k*1.6);
            if(p.kind==='spark'){cx.strokeStyle=p.c;cx.lineWidth=p.s*k+.5;cx.lineCap='round';cx.beginPath();cx.moveTo(p.x,p.y);cx.lineTo(p.x-p.vx*.045,p.y-p.vy*.045);cx.stroke();}
            else if(p.kind==='txt'){p.rot+=p.vr*dt;cx.save();cx.translate(p.x,p.y);cx.rotate(p.rot);cx.fillStyle=p.c;cx.font='800 '+Math.round(p.s)+'px "Baloo 2",sans-serif';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(p.txt,0,0);cx.restore();}
            else{cx.fillStyle=p.c;cx.beginPath();cx.arc(p.x,p.y,p.s*(.4+.6*k),0,6.2832);cx.fill();}
        }
        // đạn phép bay từ người tung tới mục tiêu, để lại vệt hạt riêng theo từng loại phép
        for(var j=S.length-1;j>=0;j--){var s=S[j];s.t+=dt;if(s.t<0)continue;
            var u=Math.min(1,s.t/s.dur),e=u*(.6+.4*u),dx=s.x1-s.x0,dy=s.y1-s.y0,ln=Math.sqrt(dx*dx+dy*dy)||1,wv=Math.sin(u*12.566)*s.wob*(1-u);
            var px=s.x0+dx*e-dy/ln*wv,py=s.y0+dy*e+dx/ln*wv-s.arc*4*u*(1-u);
            var sz=s.size*(s.s0+(s.s1-s.s0)*u);                       // xa thì nhỏ, gần thì to
            if(s.streak){cx.globalAlpha=.8;cx.strokeStyle=s.cols[0];cx.lineWidth=sz*.8;cx.lineCap='round';cx.beginPath();cx.moveTo(px,py);cx.lineTo(px-dx/ln*sz*6,py-dy/ln*sz*6);cx.stroke();}
            cx.globalAlpha=.35;cx.fillStyle=s.cols[0];cx.beginPath();cx.arc(px,py,sz*1.8,0,6.2832);cx.fill();
            cx.globalAlpha=1;cx.beginPath();cx.arc(px,py,sz,0,6.2832);cx.fill();
            cx.fillStyle='#fff';cx.beginPath();cx.arc(px,py,sz*.5,0,6.2832);cx.fill();
            for(var m=low?1:2;m>0;m--){var gl=s.glyphs&&m===1,lf=s.smoke?.75:.38;
                P.push({kind:gl?'txt':'dot',x:px+(Math.random()-.5)*sz,y:py+(Math.random()-.5)*sz,vx:(Math.random()-.5)*70,vy:(Math.random()-.5)*70,g:s.smoke?-150:0,drag:.92,life:lf,max:lf,
                    s:gl?sz*1.5:sz*(.3+Math.random()*.5),c:pick(s.cols),txt:gl?pick(s.glyphs):'',rot:0,vr:(Math.random()-.5)*8});}
            if(u>=1)S.splice(j,1);
        }
        cx.globalAlpha=1;cx.globalCompositeOperation='source-over';
        if(P.length||S.length)raf=requestAnimationFrame(loop);else{raf=0;cx.clearRect(0,0,W,H);}
    }
    window.FX={
        // burst(x, y, {n, colors, speed, angle, spread, life, size, gravity, drag, kind, glyphs, jx, jy})
        burst:function(x,y,o){o=o||{};init();
            var n=Math.max(3,Math.round((o.n||24)*(low?.4:1))),cols=o.colors||['#fff','#ffc83d'],sp=o.speed||420,spread=o.spread==null?6.2832:o.spread;
            for(var i=0;i<n;i++){
                var a=o.angle==null?Math.random()*6.2832:o.angle+(Math.random()-.5)*spread,v=sp*(.25+Math.random()*.75),life=(o.life||.8)*(.5+Math.random()*.6);
                P.push({kind:o.glyphs?'txt':(o.kind||(Math.random()<.5?'spark':'dot')),x:x+(Math.random()-.5)*(o.jx||0),y:y+(Math.random()-.5)*(o.jy||0),vx:Math.cos(a)*v,vy:Math.sin(a)*v,
                    g:o.gravity==null?500:o.gravity,drag:o.drag||.93,life:life,max:life,s:(o.size||4)*(.5+Math.random()),c:pick(cols),txt:o.glyphs?pick(o.glyphs):'',rot:(Math.random()-.5)*1.2,vr:(Math.random()-.5)*5});
            }
            if(P.length>900)P.splice(0,P.length-900);
            kick();},
        ring:function(x,y,o){o=o||{};init();var life=o.life||.5;P.push({kind:'ring',x:x,y:y,r0:o.from||10,r1:o.to||160,w:o.width||8,c:o.color||'#fff',sy:o.sy||1,life:life,max:life});kick();},
        // shot(từ, tới, {dur, delay, arc: độ cong, wob: lượn sóng, size, colors, glyphs, streak, smoke})
        shot:function(a,b,o){o=o||{};init();S.push({x0:a[0],y0:a[1],x1:b[0],y1:b[1],t:-(o.delay||0),dur:o.dur||.5,arc:o.arc||0,wob:o.wob||0,size:o.size||12,s0:o.s0||1,s1:o.s1||1,cols:o.colors||['#fff'],glyphs:o.glyphs||null,streak:!!o.streak,smoke:!!o.smoke});kick();},
        beam:function(a,b,o){o=o||{};init();var life=o.life||.6;P.push({kind:'beam',x:a[0],y:a[1],x1:b[0],y1:b[1],w:o.width||30,c:o.color||'#fff',life:life,max:life});kick();},
        bolt:function(a,b,o){o=o||{};init();var n=10,pts=[],dx=b[0]-a[0],dy=b[1]-a[1],ln=Math.sqrt(dx*dx+dy*dy)||1,jit=o.jitter||26;
            for(var i=0;i<=n;i++){var t=i/n,off=(i===0||i===n)?0:(Math.random()-.5)*2*jit;pts.push([a[0]+dx*t-dy/ln*off,a[1]+dy*t+dx/ln*off]);}
            var life=o.life||.28;P.push({kind:'bolt',pts:pts,c:o.color||'#ffe84a',life:life,max:life});kick();},
        // toạ độ màn hình của một phần tử (fx, fy: vị trí tương đối 0..1 bên trong phần tử)
        at:function(sel,fx,fy){var el=typeof sel==='string'?document.querySelector(sel):sel;if(!el)return[window.innerWidth/2,window.innerHeight/2];
            var r=el.getBoundingClientRect();return[r.left+r.width*(fx==null?.5:fx),r.top+r.height*(fy==null?.5:fy)];},
        isLow:function(){return low;},
        toggle:function(){low=!low;LS.set('dcds_fx',low?'low':'high');document.body.classList.toggle('fx-low',low);return low;}
    };
})();
