/* =====================================================================
   battle-3d.js — Sân đấu 3D WebGL theo lượt (phong cách Honkai: Star Rail), window.Battle3D
   • Three.js r128 bản UMD (js/libs/) + FBXLoader.parse() đọc mô hình Mixamo từ window.FBX_BUNDLE
     (js/models-bundle.js do tools/pack_fbx_offline.py sinh ra) ⇒ chạy 100% offline qua file://.
   • API cho app.js (giữ nguyên hình dạng của SkillVFX.BossAnimator/HeroAnimator):
        Battle3D.supported()                       có thể dựng 3D không (THREE + FBXLoader + WebGL)
        Battle3D.preload()                         giải mã + dựng sẵn mô hình lúc rảnh
        const s = Battle3D.mount(sceneEl, stage, {bossEl, heroEl, wardEl})
        s.hero / s.boss : { attack(toEl, cb), skill(toEl, cb), hit(), defeat(), idle(), destroy() }
        s.playHeroAttack(cb, big) · s.playBossBasicAttack(cb) · s.playBossSpecialSkill(cb) · s.playBossDefeat(cb)
        s.destroy()
     `attack/skill` trả false nếu đang có cảnh quay khác (người gọi thử lại); `cb` gọi đúng lúc đòn trúng đích.
   • Các phần tử .fig-boss / .fig-hero / .ward trong DOM chỉ là NEO TRONG SUỐT: mỗi khung hình được đặt khớp
     hình chiếu 3D của nhân vật để FX.at / SkillVFX.floatText / lõi x của Golem vẫn trúng đúng chỗ.
   ===================================================================== */
(function () {
'use strict';
const T = window.THREE;
const BASE = 'assets/models/';
const HERO_H = 1.85, BOSS_H = 2.4;
const Y_AXIS = T ? new T.Vector3(0, 1, 0) : null;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = Math.random;
const lowFx = () => !!(window.FX && FX.isLow && FX.isLow());
const errors = [];
const fail = (where, e) => { errors.push(where + ': ' + (e && e.message || e)); if (window.console) console.error('[Battle3D] ' + where, e); };

/* ---- thông số chỉnh nhanh ---- */
const CFG = {
    hero: [-2.6, 0, 0.55],           // vị trí đứng
    boss: [2.7, 0, -0.55],
    cam: { back: 5.5, side: 2.7, up: 2.05, look: 0.6 },     // góc Battle View mặc định
    slow: 1,                         // 1 = thời gian thật; đặt 0.25 trong console để quay chậm khi chỉnh cảnh
    staffGrip: [0, 0, 0], staffSlide: .12,   // dịch gậy trong hệ xương tay (đơn vị mô hình); chỉnh nếu tay không nắm đúng thân gậy
    heroFlipY: true,                 // hướng UV texture Hero (xem ghi chú ở heroAlbedo)
    side: 1,                         // +1: camera chếch sau VAI TRÁI Hero (như đề bài); -1: vai phải
    fire: { heroAtk: 0.46, bossAtk: 0.5, bossSkill: 0.42 },     // tỉ lệ thời lượng clip lúc phóng chiêu
    speed: { heroAtk: 1.15, bossAtk: 1.1, bossSkill: 1.5, hit: 1.5, defeat: 1 }
};

/* =========================================================
   1. Tiện ích: WebGL, bundle, hạt
   ========================================================= */
let glOK = null;
const webglOK = () => {
    if (glOK !== null) return glOK;
    try { const c = document.createElement('canvas'); glOK = !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { glOK = false; }
    return glOK;
};
const supported = () => !!(T && T.FBXLoader && webglOK());

const b64ToBuf = (s) => { const bin = atob(s), n = bin.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
const nextTick = () => new Promise((r) => setTimeout(r, 0));
const whenBundle = () => new Promise((res, rej) => {       // models-bundle.js nạp async: chờ tới khi có
    let n = 0;
    const chk = () => { if (window.FBX_BUNDLE) res(window.FBX_BUNDLE); else if (++n > 300) rej(new Error('không thấy js/models-bundle.js (chạy tools/pack_fbx_offline.py)')); else setTimeout(chk, 100); };
    chk();
});

const VS = `attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(0.0, aSize * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`;
const FS = `varying vec4 vC;
void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float a = 1.0 - d; a *= a; gl_FragColor = vec4(vC.rgb * (1.0 + a * 1.2), vC.a * a); }`;

class Particles {
    constructor(max) {
        this.max = max; this.head = 0;
        this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
        this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max);
        this.g = new Float32Array(max); this.drag = new Float32Array(max); this.s0 = new Float32Array(max); this.a0 = new Float32Array(max);
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
        geo.setAttribute('aColor', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage));
        geo.setAttribute('aSize', new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage));
        this.mat = new T.ShaderMaterial({ uniforms: { uScale: { value: 600 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
        this.points = new T.Points(geo, this.mat); this.points.frustumCulled = false; this.geo = geo;
    }
    emit(x, y, z, vx, vy, vz, life, size, c, a, g, drag) {
        const i = this.head; this.head = (this.head + 1) % this.max;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
        this.life[i] = life; this.age[i] = 0; this.s0[i] = size; this.a0[i] = a == null ? 1 : a;
        this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = this.a0[i];
        this.g[i] = g || 0; this.drag[i] = drag == null ? 1.2 : drag; this.size[i] = size;
    }
    update(dt) {
        for (let i = 0; i < this.max; i++) {
            if (this.life[i] <= 0) continue;
            this.age[i] += dt;
            if (this.age[i] >= this.life[i]) { this.life[i] = 0; this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
            const k = this.age[i] / this.life[i], dr = Math.max(0, 1 - this.drag[i] * dt), j = i * 3;
            this.vel[j] *= dr; this.vel[j + 1] = this.vel[j + 1] * dr - this.g[i] * dt; this.vel[j + 2] *= dr;
            this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
            this.size[i] = this.s0[i] * (1 - k * 0.65); this.col[i * 4 + 3] = this.a0[i] * (1 - k);
        }
        this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aColor.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
    }
    dispose() { this.geo.dispose(); this.mat.dispose(); }
}
const C = (hex) => new T.Color(hex);
const glowTex = (() => {
    let t = null;
    return () => {
        if (t) return t;
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        return (t = new T.CanvasTexture(c));
    };
})();

/* =========================================================
   2. Nạp mô hình Mixamo từ bundle (có cache; dựng một lần, dùng lại mọi ải)
   ========================================================= */
const CLIPS = { hero: ['idle', 'attack', 'skill', 'ult', 'hit'], boss: ['idle', 'attack', 'skill', 'hit', 'defeat'] };
const cache = {};          // prefix -> Promise<{obj, clips, height, offset}>

// FBXLoader.parse: chặn mọi texture KHÔNG nhúng sẵn (đường dẫn tga/png trên máy Mixamo) để khỏi 404 / cảnh báo
const parseFBX = (buf) => {
    const mgr = new T.LoadingManager();
    mgr.addHandler(/\.tga$/i, { load() { const t = new T.Texture(); t.userData.dead = true; return t; } });
    const loader = new T.FBXLoader(mgr), orig = T.TextureLoader.prototype.load;
    T.TextureLoader.prototype.load = function (url) {
        if (/^(blob|data):/.test(url)) return orig.apply(this, arguments);
        const t = new T.Texture(); t.userData.dead = true; return t;
    };
    try { return loader.parse(buf, BASE); } finally { T.TextureLoader.prototype.load = orig; }
};

const texFromBundle = (key) => {
    const u = window.TEX_BUNDLE && window.TEX_BUNDLE[key];
    if (!u) return null;
    const tex = new T.Texture(), im = new Image();
    im.onload = () => { tex.image = im; tex.encoding = T.sRGBEncoding; tex.flipY = true; tex.needsUpdate = true; };
    im.src = u;
    return tex;
};

/* Ảnh màu Hero (hero_albedo.png, trích từ hero_color.glb) nằm ở window.MODEL_TEXTURES.hero (data-URI).
   UV: FBX giữ v theo quy ước OpenGL (gốc dưới-trái) còn GLB đảo v (gốc trên-trái, flipY=false). Đã đối chiếu từng đỉnh
   giữa hero_idle.fbx và hero_color.glb: v_fbx = 1 − v_glb  ⇒ với lưới FBX phải dùng flipY = true. Đổi CFG.heroFlipY nếu thay mô hình. */
let heroTex = null;
const heroAlbedo = () => {
    if (heroTex) return heroTex;
    const u = window.MODEL_TEXTURES && window.MODEL_TEXTURES.hero;
    if (!u) return null;
    const tex = new T.Texture(), im = new Image();
    tex.encoding = T.sRGBEncoding; tex.flipY = CFG.heroFlipY; tex.anisotropy = getRenderer().capabilities.getMaxAnisotropy();
    tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
    im.onload = () => { tex.image = im; tex.needsUpdate = true; };
    im.src = u;
    return (heroTex = tex);
};
// Hero kiểu anime Honkai: Star Rail: vật liệu lì mịn (không bóng nhựa) + viền sáng Fresnel dịu
const heroMaterial = (old) => {
    const mat = new T.MeshStandardMaterial({ map: heroAlbedo(), color: heroAlbedo() ? 0xffffff : 0xc7d3f7, roughness: .88, metalness: .04, envMapIntensity: 0 });
    mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
            'float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.2);\n outgoingLight += vec3(0.34, 0.5, 0.95) * rimF * 0.52;\n gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
    };
    mat.fog = false; mat.skinning = true; mat.userData.hero = true;
    return mat;
};

const MAPS = ['map', 'normalMap', 'specularMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap', 'roughnessMap', 'metalnessMap', 'lightMap', 'displacementMap'];
const fixMaterials = (obj, kind) => {
    obj.traverse((m) => {
        if (!(m.isMesh || m.isSkinnedMesh)) return;
        m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
        if (kind === 'hero') { const hm = heroMaterial(m.material); m.material = hm; hm.userData.base = hm.color.clone(); return; }
        if (kind === 'boss') {      // Phiên 6: Phong bóng nhựa -> Standard lì (roughness .82 / metalness .12) cho giáp/vải nổi chi tiết
            const conv = (mat) => {
                MAPS.forEach((k) => { if (mat[k] && mat[k].userData && mat[k].userData.dead) mat[k] = null; });
                if (mat.map) { mat.map.encoding = T.sRGBEncoding; mat.map.anisotropy = 4; }
                const nm = new T.MeshStandardMaterial({ map: mat.map || null, normalMap: mat.normalMap || null, emissiveMap: mat.emissiveMap || null,
                    color: mat.map ? 0xffffff : (mat.color ? mat.color.clone() : new T.Color(0x9aa4b8)), roughness: .82, metalness: .12, envMapIntensity: 0 });
                if (mat.emissiveMap) { nm.emissive = new T.Color(0xffffff); nm.emissiveIntensity = .6; }
                if (nm.normalMap) nm.normalScale.set(.8, .8);
                nm.fog = false;
                MAPS.forEach((k) => { if (nm[k]) { nm[k].anisotropy = getRenderer().capabilities.getMaxAnisotropy(); nm[k].needsUpdate = true; } });
                nm.userData.rimColor = { value: C('#34E0C8') };
                nm.onBeforeCompile = (sh) => {
                    sh.uniforms.uBossRim = nm.userData.rimColor;
                    sh.fragmentShader = 'uniform vec3 uBossRim;\n' + sh.fragmentShader;
                    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                        'float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.2);\n outgoingLight += uBossRim * rimF * 0.36;\n gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
                };
                nm.customProgramCacheKey = () => 'boss-fresnel-v1';
                nm.skinning = !!m.isSkinnedMesh; nm.userData.base = nm.color.clone();
                return nm;
            };
            m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
            return;
        }
        const list = Array.isArray(m.material) ? m.material : [m.material];
        list.forEach((mat) => {
            MAPS.forEach((k) => { if (mat[k] && mat[k].userData && mat[k].userData.dead) mat[k] = null; });
            if (mat.map) { mat.map.encoding = T.sRGBEncoding; mat.map.anisotropy = 4; }
            mat.transparent = false; mat.opacity = 1; mat.depthWrite = true; mat.depthTest = true; mat.alphaTest = 0;
            if (mat.specular) { mat.specular.multiplyScalar(0.45); mat.shininess = Math.min(mat.shininess || 20, 28); }
            if (mat.normalMap && mat.normalScale) mat.normalScale.set(0.8, 0.8);
            if (!mat.map) {            // tệp Mixamo không nhúng texture thân (tga): dùng giáp bạc-xanh có chủ đích
                const dif = kind === 'hero' && texFromBundle('hero_diffuse');
                if (dif) { mat.map = dif; mat.color.set(0xffffff); } else mat.color.set(kind === 'hero' ? 0xc7d3f7 : 0x9aa4b8);
            }
            mat.userData.base = mat.color.clone();
            mat.needsUpdate = true;
        });
    });
};

// bỏ dịch chuyển ngang X/Z của xương gốc để nhân vật không trôi khỏi sàn
const lockHips = (clip, x0, z0) => {
    clip.tracks.forEach((tr) => {
        if (!/Hips\.position$/.test(tr.name)) return;
        const v = tr.values;
        for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    });
};
const hipsStart = (clip) => {
    const tr = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
    return tr ? [tr.values[0], tr.values[2]] : [0, 0];
};

const posedBox = (obj) => {
    obj.updateMatrixWorld(true);
    const box = new T.Box3(), v = new T.Vector3();
    obj.traverse((m) => {
        if (m.isSkinnedMesh && m.boneTransform) {
            const pa = m.geometry.attributes.position, step = Math.max(1, Math.floor(pa.count / 8000));
            for (let i = 0; i < pa.count; i += step) { m.boneTransform(i, v); v.applyMatrix4(m.matrixWorld); box.expandByPoint(v); }
        } else if (m.isMesh) box.expandByObject(m);
    });
    return box;
};

const loadChar = (prefix, kind) => {
    if (cache[prefix]) return cache[prefix];
    return (cache[prefix] = (async () => {
        const B = await whenBundle();
        if (!B[prefix + '_idle']) throw new Error('thiếu ' + prefix + '_idle trong bundle');
        const obj = parseFBX(b64ToBuf(B[prefix + '_idle']));
        const clips = {};
        const idleClip = obj.animations[0];
        const [x0, z0] = hipsStart(idleClip);
        idleClip.name = 'idle'; lockHips(idleClip, x0, z0); clips.idle = idleClip;
        const hipsY = (c) => { const tr = c.tracks.find((t) => /Hips\.position$/.test(t.name)); return tr ? tr.values[1] : 0; };
        const y0 = hipsY(idleClip);
        for (const name of CLIPS[kind]) {
            if (name === 'idle') continue;
            let key = prefix + '_' + name, borrowed = null;
            if (!B[key] && kind === 'boss') {      // thiếu clip của Boss này (vd boss3_attack): mượn của Boss khác có đủ, co theo chiều cao hông
                borrowed = ['boss2', 'boss1'].find((p) => p !== prefix && B[p + '_' + name]);
                if (borrowed) key = borrowed + '_' + name;
            }
            if (!B[key]) continue;
            await nextTick();
            const o = parseFBX(b64ToBuf(B[key]));
            if (!o.animations[0]) continue;
            const c = o.animations[0]; c.name = name;
            if (borrowed) {
                const src = parseFBX(b64ToBuf(B[borrowed + '_idle'])).animations[0], ys = hipsY(src), r = (ys && y0) ? y0 / ys : 1;
                c.tracks = c.tracks.filter((t) => { const n = t.name.split('.')[0]; return !!obj.getObjectByName(n); });
                c.tracks.forEach((t) => { if (/\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= r; });
                c.resetDuration && c.resetDuration();
            }
            lockHips(c, x0, z0); clips[name] = c;
        }
        fixMaterials(obj, kind);
        // chuẩn hoá kích thước + đặt chân lên y = 0 theo tư thế idle khung đầu
        const tmp = new T.AnimationMixer(obj), a = tmp.clipAction(idleClip); a.play(); tmp.update(0);
        const box = posedBox(obj), h = Math.max(1e-3, box.max.y - box.min.y), s = (kind === 'hero' ? HERO_H : BOSS_H) / h;
        const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
        a.stop(); tmp.uncacheRoot(obj);
        return { obj, clips, scale: s, offset: new T.Vector3(-cx * s, -box.min.y * s, -cz * s), height: kind === 'hero' ? HERO_H : BOSS_H };
    })());
};
const bossPrefix = (id) => (window.FBX_BUNDLE && window.FBX_BUNDLE['boss' + id + '_idle']) ? 'boss' + id : 'boss1';
let preloading = null;
const preload = () => {
    if (!supported()) return Promise.resolve(false);
    if (!preloading) preloading = Promise.all([loadChar('hero', 'hero'), loadChar('boss1', 'boss')]).then(() => true).catch((e) => { fail('preload', e); preloading = null; return false; });
    return preloading;
};

/* =========================================================
   3. Renderer dùng chung (một canvas, gắn vào từng trận)
   ========================================================= */
let renderer = null;
const getRenderer = () => {
    if (renderer) return renderer;
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setClearColor(0x16264a, 1);
    const cv = renderer.domElement; cv.className = 'b3d-canvas'; cv.setAttribute('aria-hidden', 'true');
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault());
    return renderer;
};

/* =========================================================
   4. Sàn đấu: đá tròn + vòng ma trận cổ ngữ + cột đá + nền ảnh + bụi phép
   ========================================================= */
const runeCache = new Map(), floorCache = new Map();
const runeTexture = (hex, kind, stageId = 0) => {
    const key = `${stageId}:${hex}:${kind}`;
    if (runeCache.has(key)) return runeCache.get(key);
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), M = S / 2;
    g.translate(M, M); g.scale(.5, .5); g.strokeStyle = hex; g.fillStyle = hex; g.shadowColor = hex; g.shadowBlur = 18; g.lineCap = 'round';
    const circ = (r, w, dash) => { g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    const poly = (n, r, rot, w) => { g.lineWidth = w; g.setLineDash([]); g.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i / n * Math.PI * 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); };
    if (kind === 'outer') {
        circ(494, 8); circ(470, 3); circ(372, 6, [4, 22]);
        const SYM = ['+', '−', '×', '÷', 'x²', 'π', '∑', '√', '∞', 'Δ', '=', 'x³', '≠', '≤', '%', 'a²'];
        g.font = '700 54px "Playfair Display","Cambria Math","Segoe UI Symbol",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        SYM.forEach((s, i) => { const a = i / SYM.length * Math.PI * 2; g.save(); g.rotate(a + Math.PI / 2); g.fillText(s, 0, -421); g.restore(); });
        for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; g.lineWidth = i % 3 ? 2 : 5; g.beginPath(); g.moveTo(Math.cos(a) * 470, Math.sin(a) * 470); g.lineTo(Math.cos(a) * (i % 3 ? 482 : 494), Math.sin(a) * (i % 3 ? 482 : 494)); g.stroke(); }
    } else {
        circ(340, 6); circ(318, 2); circ(210, 4, [18, 14]);
        poly(3, 330, -Math.PI / 2, 5); poly(3, 330, Math.PI / 2, 5); poly(6, 214, 0, 3);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 330, Math.sin(a) * 330, 18, 0, Math.PI * 2); g.lineWidth = 4; g.setLineDash([]); g.stroke(); }
        g.shadowBlur = 24; g.font = '700 150px "Playfair Display","Cambria Math","Segoe UI Symbol",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = .8; g.fillText('x', 0, 6);
    }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = getRenderer().capabilities.getMaxAnisotropy(); t.repeat.set(1, 1); runeCache.set(key, t); return t;
};

/* =========================================================
   4a. buildStageEnvironment(stageId): bộ nhận diện riêng của từng khu vực — chất liệu sàn, màu vòng ma pháp,
       ánh sáng, sương mù, đá cột. buildArena đọc bộ này; đạo cụ 3D riêng nằm ở PROPS[id] trong buildArena.
   ========================================================= */
const seeded = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const paintFloor = (kind, size, stageId) => {
    const key = `${stageId}:${kind}:${size}`;
    if (floorCache.has(key)) return floorCache.get(key);
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
    const canvases = [mk(), mk(), mk(), mk()];
    const [g, h, q, em] = canvases.map(c => c.getContext('2d'));
    const r = seeded(stageId * 977 + 13), S = size, unit = S / 1024;
    const palettes = {
        moss: ['#3c5864', '#7894a0', '#101f29', '#52efd9'],
        nebula: ['#303249', '#8b93b5', '#10101e', '#cbd8ff'],
        marble: ['#eee6d4', '#fff9ed', '#48474b', '#d6aa45'],
        lava: ['#282522', '#62564b', '#090807', '#ffbd32'],
        void: ['#201c29', '#716575', '#08060c', '#e7b74b']
    };
    const [base, light, seam, accent] = palettes[kind] || palettes.void;
    for (const ctx of [g,h,q,em]) { ctx.fillStyle = ctx === g ? seam : ctx === q ? '#fafafa' : '#000'; ctx.fillRect(0,0,S,S); }
    const tile = S / 4, inset = 5 * unit;
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
        const x = col * tile, y = row * tile;
        g.fillStyle = base; g.fillRect(x+inset,y+inset,tile-2*inset,tile-2*inset);
        h.fillStyle = '#b8b8b8'; h.fillRect(x+inset,y+inset,tile-2*inset,tile-2*inset);
        q.fillStyle = kind === 'marble' ? '#656565' : '#b8b8b8'; q.fillRect(x+inset,y+inset,tile-2*inset,tile-2*inset);
        for (const [ctx, bright, dark] of [[g,light,seam],[h,'#eeeeee','#555555']]) {
            ctx.lineWidth = 3*unit; ctx.strokeStyle = bright; ctx.beginPath(); ctx.moveTo(x+inset,y+tile-inset); ctx.lineTo(x+inset,y+inset); ctx.lineTo(x+tile-inset,y+inset); ctx.stroke();
            ctx.strokeStyle = dark; ctx.beginPath(); ctx.moveTo(x+tile-inset,y+inset); ctx.lineTo(x+tile-inset,y+tile-inset); ctx.lineTo(x+inset,y+tile-inset); ctx.stroke();
        }
        if (kind === 'marble' || kind === 'void') {
            for (const [ctx,color] of [[g,accent],[h,'#cccccc'],[q,'#151515']]) { ctx.strokeStyle=color; ctx.lineWidth=2*unit; ctx.strokeRect(x+11*unit,y+11*unit,tile-22*unit,tile-22*unit); }
        }
    }
    for (let i=0;i<12000;i++) {
        const x=r()*S,y=r()*S,v=r();
        g.globalAlpha=.12+v*.18; g.fillStyle=v>.5?light:seam; g.fillRect(x,y,unit*(1+r()*2),unit*(1+r()*2));
        h.fillStyle=v>.5?'#bfbfbf':'#aaaaaa'; h.fillRect(x,y,unit,unit);
    }
    g.globalAlpha=1;
    for (let i=0;i<32;i++) {
        const path=new Path2D(); let x=r()*S,y=r()*S; path.moveTo(x,y);
        for(let j=0;j<9;j++) { x+=(r()-.42)*60*unit; y+=(r()-.25)*45*unit; path.lineTo(x,y); }
        for(const [ctx,color,width] of [[g,seam,3],[h,'#252525',3],[q,'#ffffff',4]]) { ctx.strokeStyle=color; ctx.lineWidth=width*unit; ctx.stroke(path); }
        if(kind==='moss'||kind==='lava') {
            for(const ctx of [g,em]) { ctx.strokeStyle=kind==='lava'?'#ff5415':accent; ctx.lineWidth=3*unit; ctx.stroke(path); ctx.strokeStyle=kind==='lava'?'#ffe286':'#b2fff2'; ctx.lineWidth=unit; ctx.stroke(path); }
        } else { g.strokeStyle=kind==='marble'?'#969398':kind==='void'?'#b92d43':light; g.lineWidth=unit; g.stroke(path); }
    }
    const R = getRenderer();
    const textures = canvases.map((c,i) => { const t = new T.CanvasTexture(c); t.encoding = i===0||i===3 ? T.sRGBEncoding : T.LinearEncoding; t.wrapS=t.wrapT=T.RepeatWrapping; t.repeat.set(2.5,2.5); t.anisotropy=R.capabilities.getMaxAnisotropy(); return t; });
    const result = { map:textures[0], bumpMap:textures[1], roughnessMap:textures[2], emissiveMap:textures[3] };
    floorCache.set(key,result); return result;
};
const STAGE_ENV = {
    1: { name: 'Hang Động Tinh Thể Đá Ngầm', floor: 'moss', rough: .9, metal: .08, floorTint: 0xffffff, outer: 0x0a0d0c, rim: '#34E0C8', sky1: '#102c39', sky2: '#236477', fog: [0x193e50, .0035], tints: ['#70EFFF', '#34E0C8'], ring: .85,
        stone: [0x9ba7a2, 0x7c8683, 0x555e5b], edge: 0x7f8986, glow: '#8CFFE0', crystal: '#38BDF8', emissive: .5, hemi: [0xb6e8dc, 0x3a4a66, 1.25], sun: [0xaeefff, 1.95], exposure: 1.32 },
    2: { name: 'Tháp Trăng Gothic', floor: 'nebula', rough: .7, metal: .3, floorTint: 0xffffff, outer: 0x07051a, rim: '#C084FC', sky1: '#150e3e', sky2: '#4a2a9a', fog: [0x1c1248, .004], tints: ['#DDE3FF', '#C084FC'], ring: .9,
        stone: [0x6752bb, 0x4f3f96, 0x362d71], edge: 0x5a4baa, glow: '#D8B4FE', crystal: '#E9D5FF', emissive: .35, hemi: [0xb9a8ff, 0x3a4a66, 1.25], sun: [0xf1e6ff, 1.76], exposure: 1.32 },
    3: { name: 'Thánh Đường Cẩm Thạch', floor: 'marble', rough: .48, metal: .15, floorTint: 0xffffff, outer: 0x05070c, rim: '#7DE8FF', sky1: '#6f95c0', sky2: '#a9c8ea', fog: [0x8fb0d4, .003], tints: ['#FFD36A', '#FFF0B0'], ring: .85,
        stone: [0xf0f6ff, 0xc3d3e8, 0x8ea2bd], edge: 0xffe9a8, glow: '#9BE8FF', crystal: '#9BE8FF', emissive: .3, hemi: [0xcfe9ff, 0x3a4a66, 1.25], sun: [0xf4fbff, 2.21], exposure: 1.32 },
    4: { name: 'Tế Đàn Miệng Núi Lửa', floor: 'lava', rough: .75, metal: .2, floorTint: 0xffffff, outer: 0x0a0605, rim: '#FF7A1A', sky1: '#2e1109', sky2: '#8a2f12', fog: [0x2a130b, .004], tints: ['#D98A3D', '#FF6A1A'], ring: .9,
        stone: [0x80675e, 0x5d4a3e, 0x3c2d26], edge: 0x976e51, glow: '#FFB35A', crystal: '#FFB35A', emissive: .9, hemi: [0xffc9a0, 0x3a4a66, 1.25], sun: [0xffdcb8, 1.69], exposure: 1.32 },
    5: { name: 'Đỉnh Tháp Nhật Thực Đỏ–Vàng', floor: 'void', rough: .6, metal: .3, floorTint: 0xffffff, outer: null, rim: '#DC2346', sky1: '#290a24', sky2: '#791c40', fog: [0x3b102b, .004], tints: ['#FFD040', '#DC2346'], ring: .9,
        stone: [0x504571, 0x3a3358, 0x251f39], edge: 0x594485, glow: '#FFD27A', crystal: '#FFD27A', emissive: .6, hemi: [0xffa09a, 0x3a4a66, 1.25], sun: [0xffe9c4, 1.82], exposure: 1.32 }
};
const buildStageEnvironment = (stageId, hue, low) => {
    const e = STAGE_ENV[stageId] || STAGE_ENV[1];
    const paint = paintFloor(e.floor, low ? 512 : 1024, stageId);
    const floor = new T.MeshStandardMaterial({ map: paint.map, bumpMap: paint.bumpMap, bumpScale: .12, roughnessMap: paint.roughnessMap, color: e.floorTint, roughness: e.rough, metalness: e.metal });
    if (stageId === 1) floor.color.setHex(0x526773);
    if (stageId === 2) floor.color.setHex(0x333b62);
    if (stageId === 3) floor.color.setHex(0x383632);
    if (stageId === 4) {
        floor.color.setHex(0x938179);
        floor.bumpMap = paint.bumpMap;
        floor.bumpScale = .12;
    }
    // Feather the distant perimeter into the artwork instead of a hard cutout.
    if (stageId !== 4) {
        floor.transparent = true;
        floor.onBeforeCompile = (sh) => {
            sh.vertexShader = 'varying vec2 vArenaXZ;\n' + sh.vertexShader;
            sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvArenaXZ = (modelMatrix * vec4(position, 1.0)).xz;');
            sh.fragmentShader = 'varying vec2 vArenaXZ;\n' + sh.fragmentShader;
            sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
                'gl_FragColor = vec4(outgoingLight, diffuseColor.a * (1.0 - smoothstep(5.65, 6.4, length(vArenaXZ))));');
        };
    }
    if (paint.emissiveMap) { floor.emissiveMap = paint.emissiveMap; floor.emissive = C('#ffffff'); floor.emissiveIntensity = e.emissive; }
    paint.map.wrapS = paint.map.wrapT = T.RepeatWrapping;
    return Object.assign({}, e, { floorMat: floor, textures: [paint.map, paint.emissiveMap, paint.bumpMap, paint.roughnessMap].filter(Boolean), hue: Object.assign({}, hue, { rim: e.rim, sky1: e.sky1, sky2: e.sky2 }) });
};

const buildArena = (id, hue, scene, low, env) => {
    const rim = C(hue.rim), disposables = [], upd = []; disposables.push(env.floorMat);
    scene.fog = new T.FogExp2(env.fog[0], env.fog[1]);
    // Screen-fitted artwork preserves the painted skyline; no cylindrical zoom.
    const bgKey = 'bg-arena-' + id;
    let backdrop = null, backdropAspect = 1, viewAspect = 16 / 9, disposed = false;
    scene.userData.fitBackdrop = (w, h) => {
        viewAspect = w / h;
        if (!backdrop) return;
        const x = Math.min(1, viewAspect / backdropAspect), y = Math.min(1, backdropAspect / viewAspect);
        backdrop.repeat.set(x, y); backdrop.offset.set((1 - x) / 2, (1 - y) / 2);
    };
    const setBg = (src) => {
        const im = new Image();
        im.onload = () => {
            if (disposed) return;
            // Equivalent to a background material color of 0x9aa2be, baked once offline.
            const canvas = document.createElement('canvas'); canvas.width = im.width; canvas.height = im.height;
            const ctx = canvas.getContext('2d'); ctx.drawImage(im, 0, 0);
            ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#9aa2be'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            backdrop = new T.CanvasTexture(canvas); backdrop.encoding = T.sRGBEncoding;
            backdropAspect = im.width / im.height; backdrop.needsUpdate = true;
            scene.userData.fitBackdrop(viewAspect, 1);
            scene.background = backdrop; disposables.push(backdrop);
        };
        im.onerror = () => { if (!disposed) fail('background', new Error('Cannot decode ' + bgKey)); };
        im.src = src;
    };
    const emb = window.TEX_BUNDLE && window.TEX_BUNDLE[bgKey];
    setBg(emb || 'assets/' + bgKey + '.webp');

    const extra = new Particles(low ? 180 : 720); scene.add(extra.points);
    const BP3 = new T.Vector3(...CFG.boss), HP3 = new T.Vector3(...CFG.hero), F3 = new T.Vector3().subVectors(BP3, HP3).setY(0).normalize();
    const PH0 = Math.atan2(F3.z, F3.x);           // góc hướng Hero → Boss (trên mặt phẳng XZ); camera nằm ở phía đối diện (PH0 + π)
    const lightsOut = [];
    const floorGroup = new T.Group(); floorGroup.name = 'arena-floor-group'; scene.add(floorGroup);
    const ringsGroup = new T.Group(); ringsGroup.name = 'arena-rings-group'; scene.add(ringsGroup);
    const propsList = [];
    const braziers4 = [];
    const addLight = (c, i, d, x, y, z) => { const l = new T.PointLight(c, i, d, 1.8); l.position.set(x, y, z); scene.add(l); lightsOut.push(l); return l; };
    const glowSprite = (color, s, x, y, z, op, parent) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: op == null ? .8 : op, fog: false })); sp.scale.setScalar(s); sp.position.set(x, y, z); (parent || scene).add(sp); disposables.push(sp.material); return sp; };
    const mkTex = (fn, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; disposables.push(t); return t; };
    // r128 coi mã hex là màu tuyến tính nên đá sáng dễ cháy: mặc định nhân 0,58 (Phiên 9: nâng từ 0,2 để kiến trúc sáng, rõ khối; keep:true giữ nguyên với kim loại)
    const std = (color, rough, metal, o) => { o = o || {}; const c = new T.Color(color); if (!o.keep) c.multiplyScalar(.58); const oo = Object.assign({}, o); delete oo.keep; return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: rough, metalness: metal, flatShading: true }, oo)); };
    const basic = (color, o) => new T.MeshBasicMaterial(Object.assign({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }, o || {}));
    const sr = seeded(id * 7919 + 11);
    // Per-arena, lazy Canvas PBR cache: no image requests or per-frame uploads.
    // Albedo/emission are sRGB; height stays linear. Destroy owns every texture.
    const surfaces = new Map();
    const surface = (kind) => {
        if (surfaces.has(kind)) return surfaces.get(kind);
        const N = low ? 256 : 512, random = seeded(6101 + kind.length * 97);
        const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
        const color = canvas(), height = canvas(), emission = kind === 'obsidian' ? canvas() : null;
        const a = color.getContext('2d'), b = height.getContext('2d'), e = emission && emission.getContext('2d');
        const metal = kind === 'bronze' || kind === 'gold' || kind === 'silver';
        const base = {bronze:[174,111,57], gold:[231,192,104], silver:[199,215,231], stone:[162,167,150], obsidian:[53,46,67]}[kind];
        const pixels = a.createImageData(N,N), relief = b.createImageData(N,N);
        for (let y=0; y<N; y++) for (let x=0; x<N; x++) {
            const i=(y*N+x)*4, dx=x-N/2, dy=y-N/2, r=Math.hypot(dx,dy)/N;
            const grain=(random()-.5)*(metal ? 14 : 42);
            const wave=metal ? Math.sin(r*N*2.8)*5 : Math.sin(x*.09+Math.sin(y*.05)*3)*Math.cos(y*.08)*12;
            const tarnish=kind==='bronze' ? Math.max(0,(r-.37)*7)*(16+12*Math.cos(Math.atan2(dy,dx)*36)) : 0;
            for(let k=0;k<3;k++) pixels.data[i+k]=clamp(base[k]+grain+wave-tarnish,0,255);
            const v=clamp(135+grain*1.5+wave*1.3-tarnish,0,255);
            relief.data.set([v,v,v,255],i); pixels.data[i+3]=255;
        }
        a.putImageData(pixels,0,0); b.putImageData(relief,0,0);
        if(e) { e.fillStyle='#000'; e.fillRect(0,0,N,N); }
        const line = (points, col, h, width) => {
            [[a,col],[b,h]].forEach(([g,c]) => { g.strokeStyle=c; g.lineWidth=width; g.beginPath(); points.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x*N,y*N)); g.stroke(); });
        };
        if (metal) {
            // Circular engraving on gear faces; long bands follow torus UVs.
            for(let j=0;j<4;j++) {
                const radius=N*(.22+j*.065);
                [a,b].forEach((g,i)=>{ g.strokeStyle=i?'#555':(kind==='silver'?'#647888':'#6f4925'); g.lineWidth=N/512; g.beginPath(); g.arc(N/2,N/2,radius,0,Math.PI*2); g.stroke(); });
            }
            for(let j=0;j<64;j++) {
                const u=j/64, v=j%8===0?.17:.07;
                line([[u,.38],[u,.38+v]],kind==='silver'?'#657b90':'#795325','#454545',N/400);
                if(j%8===0) line([[u,.61],[u+.018,.65],[u,.69],[u-.018,.65],[u,.61]],'#f4deb3','#686868',N/500);
            }
            if(kind==='bronze') for(let j=0;j<36;j++) {
                const t=j/36*Math.PI*2, x=N*(.5+.405*Math.cos(t)), y=N*(.5+.405*Math.sin(t));
                [a,b].forEach((g,i)=>{ const grad=g.createRadialGradient(x-1,y-1,0,x,y,N*.009); grad.addColorStop(0,i?'#eee':'#ffe0a0'); grad.addColorStop(.6,i?'#bbb':'#ba793e'); grad.addColorStop(1,i?'#555':'#4b3023'); g.fillStyle=grad; g.beginPath(); g.arc(x,y,N*.009,0,Math.PI*2); g.fill(); });
            }
        } else {
            for(let j=0;j<19;j++) {
                let x=random(), y=-.1; const pts=[[x,y]];
                for(let k=0;k<13;k++) { x+=(random()-.5)*.13; y+=.1; pts.push([x,y]); }
                line(pts,kind==='stone'?'#4e5449':'#171322','#252525',N*(kind==='stone'?.003:.006));
                if(e) { e.strokeStyle=j%3===0?'#ffce70':'#a66bff'; e.lineWidth=N*.003; e.beginPath(); pts.forEach(([xx,yy],i)=>e[i?'lineTo':'moveTo'](xx*N,yy*N)); e.stroke(); }
            }
            if(kind==='stone') {
                for(let j=0;j<1600;j++) { const x=random()*N, y=N*(.78+random()*.22), r=1+random()*N*.016; a.fillStyle='rgba(48,85,44,'+(.08+random()*.22)+')'; a.beginPath(); a.arc(x,y,r,0,Math.PI*2); a.fill(); }
                for(let j=0;j<8;j++) { const x=j/8; line([[x,.2],[x+.04,.23],[x,.26],[x+.04,.29]],'#737766','#686868',N/400); }
            }
        }
        const tex = (c, linear) => { const t=new T.CanvasTexture(c); t.encoding=linear?T.LinearEncoding:T.sRGBEncoding; t.wrapS=t.wrapT=T.RepeatWrapping; t.anisotropy=4; t.name='surface:'+kind+(linear?':height':':color'); disposables.push(t); return t; };
        const result={map:tex(color,false), bumpMap:tex(height,true), bumpScale:kind==='stone'?.09:kind==='bronze'?.08:kind==='obsidian'?.16:.035};
        if(emission) Object.assign(result,{emissiveMap:tex(emission,false),emissive:0xffffff,emissiveIntensity:.8});
        surfaces.set(kind,result); return result;
    };
    const finish = (m, kind) => {
        const maps = surface(kind);
        for (const key of Object.keys(maps)) {
            if (key === 'emissive') m.emissive.setHex(maps[key]);
            else m[key] = maps[key];
        }
        return m;
    };
    // Box projection prevents collapsed side UVs on extrusions and supplies UVs
    // for polyhedra (needed by both albedo and bump derivatives).
    const surfaceUV = (g, scale) => {
        const p=g.attributes.position, n=g.attributes.normal, uv=new Float32Array(p.count*2);
        for(let i=0;i<p.count;i++) {
            const x=Math.abs(n.getX(i)), y=Math.abs(n.getY(i)), z=Math.abs(n.getZ(i));
            uv[i*2]=(x>y&&x>z?p.getZ(i):p.getX(i))/scale+.5;
            uv[i*2+1]=(y>x&&y>z?p.getZ(i):p.getY(i))/scale+.5;
        }
        g.setAttribute('uv',new T.BufferAttribute(uv,2)); return g;
    };
    const poly = (n, R, rot) => { const s = new T.Shape(); for (let i = 0; i < n; i++) { const a = (rot || 0) + i / n * Math.PI * 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } s.closePath(); return s; };
    const jag = (n, R, j) => { const s = new T.Shape(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = R * (1 - j + sr() * j * 2); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; };
    // phiến sàn dày: mặt trên ở độ cao topY, UV chuẩn hoá theo bán kính R để dùng ảnh sàn vẽ Canvas
    const slab = (shape, R, depth, sideMat, faceMat, topY, bevel = 0) => {
        if (!floorGroup.userData.perimeter) addPerimeter(shape, topY || 0);
        const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: low ? 24 : 48 });
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
            const n = g.attributes.normal;
            if (Math.abs(n.getZ(i)) > .5) uv.setXY(i, p.getX(i)/(2*R)+.5, p.getY(i)/(2*R)+.5);
            else uv.setXY(i, (Math.abs(n.getX(i))>.5?p.getY(i):p.getX(i))/3, p.getZ(i)/3);
        }
        const m = new T.Mesh(g, [faceMat, sideMat]); m.rotation.x = -Math.PI / 2; m.position.y = (topY || 0) - depth - bevel; m.castShadow = true; m.receiveShadow = true; floorGroup.add(m); disposables.push(g); return m;
    };
    // Two static ribbons follow the actual closed polygon, including jagged islands.
    const addPerimeter = (shape, y) => {
        const pts = shape.getPoints();
        if (pts[0].distanceTo(pts[pts.length - 1]) < 1e-5) pts.pop();
        const n = pts.length, lengths = [], total = [];
        let perimeter = 0;
        for (let i = 0; i < n; i++) { lengths[i] = pts[i].distanceTo(pts[(i + 1) % n]); perimeter += lengths[i]; total[i] = perimeter; }
        const mats = [];
        for (const [width, opacity, core] of [[.055, .88, true], [.46, .38, false]]) {
            const vertices = [], uv = [], indices = [];
            for (let i = 0; i <= n; i++) {
                const p = pts[i % n], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
                const a = p.clone().sub(prev).normalize(), b = next.clone().sub(p).normalize();
                const normal = new T.Vector2(a.y + b.y, -a.x - b.x).normalize();
                const w = width / Math.max(.4, normal.dot(new T.Vector2(b.y, -b.x)));
                for (const side of [-1, 1]) { vertices.push(p.x + normal.x * w * side, y + .035, -p.y - normal.y * w * side); uv.push(i / n, (side + 1) / 2); }
                if (i < n) { const j = i * 2; indices.push(j,j+1,j+2,j+1,j+3,j+2); }
            }
            const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
            geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(indices);
            const mat = new T.ShaderMaterial({ uniforms: { color: { value: core ? rim.clone().lerp(C('#ffffff'), .65) : rim }, opacity: { value: opacity } },
                vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
                fragmentShader: 'uniform vec3 color; uniform float opacity; varying vec2 vUv; void main(){float a=pow(max(0.0,1.0-abs(vUv.y*2.0-1.0)),2.0);gl_FragColor=vec4(color,opacity*a);}',
                transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false });
            const mesh = new T.Mesh(geo, mat); mesh.name = core ? 'arena-perimeter-core' : 'arena-perimeter-halo';
            floorGroup.add(mesh); disposables.push(geo, mat); mats.push(mat);
        }
        floorGroup.userData.perimeter = true;
        let acc = 0, cursor = 0;
        upd.push((dt, t) => {
            const pulse = (1 + Math.sin(t * 1.7) * .09) * (1 + (floorGroup.userData.lockFlash || 0) * 2.8);
            mats[0].uniforms.opacity.value = .88 * pulse; mats[1].uniforms.opacity.value = .38 * pulse;
            if (!floorGroup.visible || floorGroup.scale.x < .999) return;
            acc += dt * (low ? 7 : 24);
            while (acc >= 1) {
                acc--; cursor = (cursor + perimeter * .381966) % perimeter;
                let i = 0; while (i < n - 1 && cursor > total[i]) i++;
                const k = (cursor - (i ? total[i - 1] : 0)) / lengths[i], a = pts[i], b = pts[(i + 1) % n];
                extra.emit(lerp(a.x,b.x,k), y + .07 + floorGroup.position.y, -lerp(a.y,b.y,k),
                    (rnd()-.5)*.08, .22+rnd()*.2, (rnd()-.5)*.08, 1.1+rnd()*.7, .045+rnd()*.035, rim, .72, 0, .25);
            }
        });
    };
    const ringsAt = (sc) => {         // 2 vòng ma trận cổ ngữ phát sáng nằm trên sàn, xoay ngược chiều
        const o = new T.Mesh(new T.PlaneGeometry(11.6 * sc, 11.6 * sc), new T.MeshBasicMaterial({ map: runeTexture(env.tints[0], 'outer', id), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: .52 }));
        o.rotation.x = -Math.PI / 2; o.position.y = 0.04;
        const n = new T.Mesh(new T.PlaneGeometry(8.4 * sc, 8.4 * sc), new T.MeshBasicMaterial({ map: runeTexture(env.tints[1], 'inner', id), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: .48 }));
        n.rotation.x = -Math.PI / 2; n.position.y = 0.05;
        ringsGroup.add(o, n);
        disposables.push(o.geometry, o.material, n.geometry, n.material);
        upd.push((dt, t) => { o.rotation.z += dt * 0.07; n.rotation.z -= dt * 0.13; o.material.opacity = .52 + Math.sin(t * 1.3) * .03; n.material.opacity = .48 + Math.sin(t * 1.9 + 1) * .03; });
    };
    // Quyền trượng: chuôi (1), đế (2) và ba đỉnh của viên ngọc (3–5).
    const constellation = new T.Group();
    constellation.name = 'algebra-constellation';
    constellation.position.y = .10;
    floorGroup.add(constellation);
    const cross = new T.Vector3(F3.z, 0, -F3.x);
    const locations = [[-3.9, 0], [-1.55, 0], [.35, 2.25], [2.75, 0], [.35, -2.25]]
        .map(([along, across]) => F3.clone().multiplyScalar(along * .79 + .65).addScaledVector(cross, across * .79 + .50));
    // Pure light: every layer is generated locally, with no texture requests.
    const gold = 0xffe9a6, silver = 0xb6d9ed;
    const starFlareTex = mkTex((g, w, h) => {
        const c = w / 2;
        const halo = g.createRadialGradient(c, c, 0, c, c, c);
        halo.addColorStop(0, 'rgba(255,255,255,1)');
        halo.addColorStop(.07, 'rgba(255,255,255,.95)');
        halo.addColorStop(.19, 'rgba(255,255,255,.24)');
        halo.addColorStop(.52, 'rgba(255,255,255,.045)');
        halo.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = halo; g.fillRect(0, 0, w, h);
        g.translate(c, c);
        for (let i = 0; i < 8; i++) {
            g.save(); g.rotate(i * Math.PI / 4);
            const length = c * (i % 2 ? .40 : .94), width = i % 2 ? 2.3 : 4;
            const ray = g.createLinearGradient(0, 0, length, 0);
            ray.addColorStop(0, 'rgba(255,255,255,1)');
            ray.addColorStop(.3, 'rgba(255,255,255,.8)');
            ray.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = ray; g.beginPath(); g.moveTo(0, -width);
            g.lineTo(length, 0); g.lineTo(0, width); g.closePath(); g.fill(); g.restore();
        }
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 5, 0, Math.PI * 2); g.fill();
    }, 512, 512);
    const lightMat = (color, opacity = 1, map = null) => new T.MeshBasicMaterial({
        color, opacity, map, transparent: true, blending: T.AdditiveBlending,
        depthWrite: false, toneMapped: false, fog: false, side: T.DoubleSide
    });
    const piece = (geo, mat, parent = constellation) => {
        const mesh = new T.Mesh(geo, mat);
        mesh.userData.constellationInlay = true;
        parent.add(mesh); disposables.push(geo, mat); return mesh;
    };
    const spark = (color, size, parent) => {
        const material = new T.SpriteMaterial({ map: starFlareTex, color, transparent: true,
            blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
        const sprite = new T.Sprite(material); sprite.scale.setScalar(size);
        parent.add(sprite); disposables.push(material); return sprite;
    };
    const rail = (a, b, radius, mat) => {
        const delta = b.clone().sub(a);
        const mesh = piece(new T.CylinderGeometry(radius, radius, delta.length(), 8), mat);
        mesh.position.copy(a).lerp(b, .5).y = .025;
        mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
        return mesh;
    };
    const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]];
    const links = edges.map(([i, j]) => {
        const active = Math.max(i, j) < id;
        const color = active ? gold : silver;
        const halo = rail(locations[i], locations[j], .018, lightMat(color, active ? .24 : .07));
        const core = rail(locations[i], locations[j], .005, lightMat(0xffffff, active ? .85 : .16));
        const pulses = Array.from({ length: low ? 2 : 3 }, () => spark(gold, .22, constellation));
        core.userData.light = { i, j, halo, pulses, active }; return core;
    });
    const stars = locations.map((p, i) => {
        const star = new T.Group(); star.name = 'constellation-star-' + (i + 1);
        star.position.copy(p); constellation.add(star);
        const state = i + 1 < id ? 'released' : i + 1 === id ? 'current' : 'locked';
        const color = state === 'released' ? gold : state === 'current' ? rim : silver;
        const face = lightMat(color, state === 'locked' ? .45 : 1, starFlareTex);
        const gem = piece(new T.PlaneGeometry(1.75, 1.75), face, star);
        gem.rotation.x = -Math.PI / 2; gem.position.y = .04;
        const halo = spark(color, .58, star); halo.position.y = .15;
        const socket = piece(new T.PlaneGeometry(1.5, 1.5),
            lightMat(color, .55, runeTexture('#ffffff', 'inner', id)), star);
        socket.rotation.x = -Math.PI / 2; socket.position.y = .012;
        const orbit = piece(new T.RingGeometry(.48, .488, 80, 1, 0, Math.PI * 1.65), lightMat(gold, .7), star);
        orbit.rotation.x = -Math.PI / 2; orbit.position.y = .02;
        const dust = Array.from({ length: low ? 4 : 8 }, () => spark(color, .08, star));
        return { star, gem, face, socket, halo, orbit, dust, state, cinematic: false };
    });
    let released = false;
    const releaseStar = () => {
        if (released) return;
        released = true;
        const s = stars[id - 1]; s.state = 'released';
        [s.face, s.socket.material, s.halo.material].forEach(m => m.color.setHex(gold));
        s.dust.forEach(p => p.material.color.setHex(gold));
    };
    upd.push((dt, t) => {
        stars.forEach((s, i) => {
            const locked = s.state === 'locked', current = s.state === 'current';
            const breath = Math.sin(t * 2.1 + i * .8);
            s.gem.rotation.z += dt * .035;
            s.socket.rotation.z -= dt * .13; s.orbit.rotation.z += dt * .22;
            s.socket.visible = current || s.cinematic; s.orbit.visible = s.state === 'released';
            s.dust.forEach((p, j) => {
                p.visible = current || s.cinematic;
                const life = (t * .28 + j / s.dust.length) % 1, angle = j * 2.4 + t * .35;
                p.position.set(Math.cos(angle) * (.12 + life * .22), .08 + life * .9, Math.sin(angle) * (.12 + life * .22));
                p.material.opacity = Math.sin(life * Math.PI) * .65;
            });
            if (s.cinematic) return;
            s.gem.scale.setScalar(locked ? .45 : current ? 1.08 + breath * .07 : 1);
            s.face.opacity = locked ? .45 : current ? .85 + breath * .15 : .95;
            s.halo.scale.setScalar(locked ? .58 * .45 : .58 + (current ? breath * .045 : 0));
            s.halo.material.opacity = locked ? .45 : .7 + Math.sin(t * 3.3 + i * 2) * .16;
            s.socket.material.opacity = .47 + breath * .08;
        });
        links.forEach(link => {
            const d = link.userData.light;
            const active = d.active || stars[d.i].state !== 'locked' && stars[d.j].state !== 'locked';
            const color = active ? gold : silver;
            link.material.opacity = active ? .8 : .16;
            d.halo.material.color.setHex(color); d.halo.material.opacity = active ? .24 : .07;
            d.pulses.forEach((p, j) => {
                p.visible = active;
                // Follow shortest paths along the loop toward the current node.
                const distances = [id - 1, ...[1, 2, 3, 4].map(n => Math.min(Math.abs(n - (id - 1)), 4 - Math.abs(n - (id - 1))))];
                const reverse = distances[d.i] < distances[d.j];
                const k = (t * .34 + j / d.pulses.length) % 1;
                p.position.lerpVectors(locations[reverse ? d.j : d.i], locations[reverse ? d.i : d.j], k);
                p.position.y = .05; p.material.opacity = Math.sin(k * Math.PI) * .9;
            });
        });
    });
    const mist = (on) => {            // sương thấp ôm chân sân
        if (!on) return;
        const L = [];
        for (let i = 0; i < (low ? 8 : 16); i++) {
            const a = i / (low ? 8 : 16) * Math.PI * 2, r = 8.6 + rnd() * 4;
            const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: C(hue.sky2).lerp(new T.Color(0x8890c8), .35), transparent: true, depthWrite: false, opacity: .11 + rnd() * .06, fog: false }));
            sp.scale.set(9 + rnd() * 5, 3.2 + rnd() * 1.6, 1); sp.position.set(Math.cos(a) * r, -.35 + rnd() * .25, Math.sin(a) * r); sp.userData.a = a; sp.userData.r = r; scene.add(sp); L.push(sp);
        }
        upd.push((dt, t) => L.forEach((sp) => { const a = sp.userData.a + t * .012; sp.position.x = Math.cos(a) * sp.userData.r; sp.position.z = Math.sin(a) * sp.userData.r; }));
    };
    const glyphTex = (ch, col) => mkTex((g, w, h) => { g.fillStyle = col; g.font = '700 150px "Playfair Display","Cambria Math","Segoe UI Symbol",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 24; g.fillText(ch, w / 2, h / 2); }, 256, 256);
    const shaftTex = mkTex((g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.35, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, w, h); }, 64, 256);
    const shafts = (color, specs, op) => {          // chùm sáng xiên: [bán kính, góc, nghiêng, rộng, cao]
        const L = specs.map(([r, a, tilt, wd, ht], i) => {
            const G = new T.Group(), px = Math.cos(a) * r, pz = Math.sin(a) * r, baseY = ht / 2 - .3;
            G.position.set(px, baseY, pz); G.rotation.y = a;
            const m = new T.Mesh(new T.PlaneGeometry(wd, ht), basic(color, { opacity: op, side: T.DoubleSide, map: shaftTex }));
            m.rotation.z = tilt; G.add(m); scene.add(G); disposables.push(m.geometry, m.material);
            propsList.push({ obj: G, baseY, dropY: ht / 2 - 2.8, pos: new T.Vector3(px, .3, pz), scaleAnim: true });
            return { m, k: i };
        });
        upd.push((dt, t) => L.forEach((s) => { s.m.material.opacity = op * (.7 + Math.sin(t * .6 + s.k * 1.7) * .3); }));
    };
    // Pooled atmospheric layers: no allocations or new effects in the frame loop.
    const atmosphere = new T.Group(); atmosphere.name = 'arena-atmosphere'; scene.add(atmosphere);
    const atmosphericColors = {
        1: [0x86dfff, 0x44bfcf], 2: [0xc9baff, 0xaaa8ed],
        3: [0xffe5a0, 0xffc76c], 4: [0xff9b50, 0xe84c2b], 5: [0xffcf72, 0xdc4b44]
    }[id] || [0x86dfff, 0x44bfcf];
    const atmosphereMesh = (geometry, material, parent = atmosphere) => {
        const m = new T.Mesh(geometry, material); parent.add(m);
        disposables.push(geometry, material); return m;
    };
    const rays = Array.from({ length: low ? 1 : 4 }, (_, i) => {
        const ray = atmosphereMesh(new T.PlaneGeometry(2.1 + i * .4, 14 + i),
            lightMat(atmosphericColors[i % 2], .085, shaftTex));
        ray.name = 'atmospheric-god-ray-' + i;
        // Aim a vertical ribbon from a high, offset source toward the boss side.
        ray.position.copy(BP3).addScaledVector(F3, 1.5 + i * .75)
            .addScaledVector(cross, (i - 1.5) * 1.8); ray.position.y = 6;
        ray.rotation.set(0, Math.atan2(cross.x, cross.z), -.26 - i * .065);
        return ray;
    });
    const presence = new T.Group(); presence.name = 'boss-presence';
    presence.position.copy(BP3); atmosphere.add(presence);
    const pressure = atmosphereMesh(new T.RingGeometry(.98, 1, 96),
        lightMat(atmosphericColors[0], 0), presence);
    pressure.name = 'boss-pressure-wave'; pressure.rotation.x = -Math.PI / 2; pressure.position.y = .065;
    const auraDust = Array.from({ length: low ? 4 : 16 }, (_, i) => {
        const material = new T.SpriteMaterial({ map: glowTex(), color: atmosphericColors[i % 2],
            transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true });
        const p = new T.Sprite(material); p.scale.setScalar(.07 + (i % 3) * .02);
        presence.add(p); disposables.push(material); return p;
    });
    const driftingMist = Array.from({ length: low ? 2 : 6 }, (_, i) => {
        const material = new T.SpriteMaterial({ map: glowTex(), color: atmosphericColors[i % 2],
            transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: true });
        const p = new T.Sprite(material); p.name = 'atmospheric-mist-' + i;
        p.scale.set(4.8 + i % 3, .38 + i % 2 * .18, 1); atmosphere.add(p);
        disposables.push(material); return p;
    });
    let bossPresence = false, pressureTime = 0;
    upd.push((dt, t) => {
        const reduced = lowFx(), quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
        rays.forEach((ray, i) => {
            ray.visible = !reduced || i === 0;
            ray.material.opacity = (reduced ? .035 : .085) * (.82 + Math.sin(t * .19 + i * 1.6) * .18);
        });
        presence.visible = bossPresence;
        // Reset on defeat/entrance, so no wave appears under a hidden boss.
        pressureTime = bossPresence ? pressureTime + dt : 0;
        const cycle = pressureTime % (reduced ? 5 : 3.5), life = cycle / 2.8;
        pressure.visible = bossPresence && life < 1 && !quiet;
        pressure.scale.setScalar(.6 + Math.min(1, life) * 4.7);
        pressure.material.opacity = Math.sin(Math.min(1, life) * Math.PI) * (reduced ? .07 : .15);
        auraDust.forEach((p, i) => {
            p.visible = !quiet && (!reduced || i < 4);
            const rise = (pressureTime * .19 + i / auraDust.length) % 1, a = i * 2.4 + pressureTime * .16;
            // Back half of the body; particles stay clear of the face.
            p.position.copy(F3).multiplyScalar(.45 + Math.sin(a) * .16)
                .addScaledVector(cross, Math.cos(a) * .8); p.position.y = .12 + rise * 2.3;
            p.material.opacity = Math.sin(rise * Math.PI) * (reduced ? .12 : .3);
        });
        driftingMist.forEach((p, i) => {
            p.visible = !reduced || i < 2;
            const slide = quiet ? 0 : Math.sin(t * .065 + i * 1.7) * 1.5;
            p.position.copy(BP3).addScaledVector(F3, i < 3 ? 1.7 + i * .5 : -1.7)
                .addScaledVector(cross, (i % 3 - 1) * 3.6 + slide);
            p.position.y = .14 + (i % 2) * .12;
            p.material.opacity = (reduced ? .025 : .055) * (.85 + Math.sin(t * .21 + i) * .15);
        });
    });
    const starPoints = (N, Rmin, Rmax, yMin, yMax, size) => {
        const sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) { const a = rnd() * Math.PI * 2, e = yMin + rnd() * (yMax - yMin), R = Rmin + rnd() * (Rmax - Rmin); sp[i * 3] = Math.cos(a) * R; sp[i * 3 + 1] = e; sp[i * 3 + 2] = Math.sin(a) * R; const c = C(rnd() < .55 ? '#ffffff' : rnd() < .5 ? '#ffd27a' : '#b9a3ff'); sc.set([c.r, c.g, c.b], i * 3); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(sp, 3)); g.setAttribute('color', new T.BufferAttribute(sc, 3));
        const pts = new T.Points(g, new T.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: .9, fog: false, depthWrite: false })); scene.add(pts); disposables.push(g);
        upd.push((dt, t) => { pts.rotation.y += dt * .004; pts.material.opacity = .78 + Math.sin(t * 1.7) * .12; }); return pts;
    };
    const shooting = (n, col, yLo, hs, frequent) => {           // sao băng: đầu sáng + vệt hạt
        const L = []; for (let i = 0; i < n; i++) { const head = glowSprite(col, hs || 1.1, 0, -50, 0, 0); L.push({ head, wait: 1 + rnd() * 5, life: 0, v: new T.Vector3(), p: new T.Vector3() }); }
        const c = C(col);
        upd.push((dt) => L.forEach((s) => {
            if (s.life > 0) {
                s.life -= dt; s.p.addScaledVector(s.v, dt); s.head.position.copy(s.p); s.head.material.opacity = Math.min(1, s.life * 2.2);
                for (let k = 0; k < (low ? 1 : 3); k++) extra.emit(s.p.x - s.v.x * dt * k / 3, s.p.y - s.v.y * dt * k / 3, s.p.z - s.v.z * dt * k / 3, 0, 0, 0, .8, .22, c, .8, 0, 1);
            } else { s.head.material.opacity = 0; s.wait -= dt; if (s.wait <= 0) { const a = PH0 + (rnd() - .5) * 2.6; s.p.set(Math.cos(a) * 24, (yLo || 9) + rnd() * 8, Math.sin(a) * 24); const d = rnd() < .5 ? 1 : -1; s.v.set(-Math.sin(a) * 16 * d, -3 - rnd() * 4, Math.cos(a) * 16 * d); s.life = 1.4 + rnd(); s.wait = frequent ? .35 + rnd() * 1.2 : 3 + rnd() * 5; } }
        }));
    };
    let stormFlash = 0, stormBoost = 0; // Sprite clouds need an explicit tint: point lights do not shade SpriteMaterial.

    const PROPS = {
        // Low perimeter props preserve the painted skyline in every arena.
        1() {
            const stone = std(0x456373, .72, .12);
            slab(poly(12, 6.3), 6.3, .55, stone, env.floorMat, 0);
            ringsAt(.94); mist(true);
            addLight(0x42dfff,1.5,15,0,2,-4);
        },
        2() {
            slab(poly(16,6.3),6.3,.4,std(0x34345c,.8,.15),env.floorMat,0);
            ringsAt(1); mist(true);
            shooting(low?2:4,'#D8BCFF',9,.65);
            addLight(0xd9e5ff,2.4,24,BP3.x+F3.x*7,7,BP3.z+F3.z*7);
        },
        3() {
            slab(poly(12,6.3),6.3,.45,std(0xc9b783,.4,.2),env.floorMat,0);
            ringsAt(1); mist(true);
        },
        // ---------- MAP 4: ĐÀI ĐÁ GIỮA BIỂN DUNG NHAM ----------
        4() {
            const mkLava = (hot, seed) => { const r = seeded(seed); return mkTex((g, w, h) => {
                g.fillStyle = hot ? '#000' : '#4a0e03'; g.fillRect(0, 0, w, h);
                const blob = (x, y, rad, c0) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad); gr.addColorStop(0, c0); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, rad, 0, 7); g.fill(); } };
                for (let i = 0; i < 70; i++) blob(r() * w, r() * h, 24 + r() * 60, hot ? 'rgba(255,200,60,.8)' : 'rgba(255,110,20,.75)');
                if (!hot) for (let i = 0; i < 55; i++) blob(r() * w, r() * h, 18 + r() * 44, 'rgba(24,6,3,.8)');
                if (hot) for (let i = 0; i < 40; i++) blob(r() * w, r() * h, 6 + r() * 14, 'rgba(255,250,200,.9)');
            }, 512, 512); };
            const t1 = mkLava(false, 5), t2 = mkLava(true, 9); t1.wrapS = t1.wrapT = t2.wrapS = t2.wrapT = T.RepeatWrapping; t1.repeat.set(4, 4); t2.repeat.set(5, 5);
            const seg = low ? 14 : 20, lg = new T.PlaneGeometry(70, 70, seg, seg); disposables.push(lg);
            const lava = new T.Mesh(lg, new T.MeshBasicMaterial({ map: t1, color: 0xffb070 })); lava.rotation.x = -Math.PI / 2; lava.position.y = -1.7; scene.add(lava);
            const lava2 = new T.Mesh(new T.PlaneGeometry(70, 70), new T.MeshBasicMaterial({ map: t2, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .7 })); lava2.rotation.x = -Math.PI / 2; lava2.position.y = -1.62; scene.add(lava2); disposables.push(lava2.geometry);
            const basalt = finish(std(0x645047, .95, .07), 'obsidian');
            basalt.bumpScale = .14;
            const platform = slab(jag(22, 6.6, 0.12), 7.2, 1.9, basalt, env.floorMat, 0, .22);
            platform.name = 'basalt-platform';
            ringsAt(.82);
            // 4 đài lửa trụ đá nhô lên từ biển dung nham
            const iron = std(0x201917, .55, .85, { flatShading: false }), flames = [];
            const volcanic = env.floorMat.clone(); volcanic.color.setHex(0x1c1412); volcanic.flatShading = false; disposables.push(volcanic);
            for (let i = 0; i < 4; i++) {
                const x = (i % 2 ? 1 : -1) * 5.4, z = (i < 2 ? 1 : -1) * 5.4;
                const bg = new T.Group(); bg.position.set(x, 0, z); scene.add(bg); braziers4.push(bg);
                const pil = new T.Mesh(new T.CylinderGeometry(.60, .82, 2.4, 16), volcanic); pil.position.set(0, -.55, 0); pil.castShadow = true; bg.add(pil);
                const bowl = new T.Mesh(new T.CylinderGeometry(.72, .5, .28, 16), iron); bowl.position.set(0, .79, 0); bg.add(bowl);
                const core = new T.Mesh(new T.CircleGeometry(.62, 20), new T.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false })); core.rotation.x = -Math.PI / 2; core.position.set(0, .94, 0); bg.add(core);
                disposables.push(pil.geometry, bowl.geometry, core.geometry, core.material);
                const fl = []; for (let k = 0; k < 9; k++) fl.push(glowSprite(k % 3 ? 0xff941f : 0xff5a12, .55, 0, 1 + k * .1, 0, .45, bg));
                flames.push({ grp: bg, x, z, fl, core, k: i });
                propsList.push({ obj: bg, baseY: 0, dropY: -2.2, pos: new T.Vector3(x, 1.0, z) });
            }
            const LA = addLight(0xff7a1a, 2.4, 14, 3.4, 3, 3.4), LB = addLight(0xff7a1a, 2.4, 14, -3.4, 3, -3.4), LV = addLight(0xff5a12, 3.4, 24, 0, -.5, 0);
            // Reusable geysers outside the basalt platform; no allocation at eruption time.
            const jetGeo = new T.CylinderGeometry(.12, .62, 1, low ? 10 : 18, 1, true); jetGeo.translate(0, .5, 0);
            const waveGeo = new T.RingGeometry(.88, 1, low ? 24 : 48); disposables.push(jetGeo, waveGeo);
            const hot = C('#ffb72e'), molten = C('#ff5916');
            const geysers = Array.from({length: low ? 3 : 4}, (_, i) => {
                const a = PH0 + (i / (low ? 3 : 4) - .5) * 5 + (sr() - .5) * .35, r = 9 + sr() * 3;
                const x = Math.cos(a) * r, z = Math.sin(a) * r;
                const jet = new T.Mesh(jetGeo, basic(0xffa020, {map: shaftTex, side: T.DoubleSide, opacity: 0})); jet.position.set(x, -1.55, z); scene.add(jet);
                jet.name = 'lava-geyser-' + i;
                const core = new T.Mesh(jetGeo, basic(0xffb52e, {side: T.DoubleSide, opacity: 0})); core.position.copy(jet.position); scene.add(core);
                const wave = new T.Mesh(waveGeo, basic(0xffa52a, {side: T.DoubleSide, opacity: 0})); wave.rotation.x = -Math.PI / 2; wave.position.set(x, -1.48, z); scene.add(wave);
                const glow = glowSprite(0xff7520, 3, x, -1.4, z, 0);
                disposables.push(jet.material, core.material, wave.material, glow.material);
                return {x, z, jet, core, wave, glow, age: -i * .8, period: 2.2 + sr() * 1.6, height: 4 + sr() * 3, acc: 0};
            });
            upd.push((dt) => {
                let flash = 0;
                geysers.forEach(g => {
                    g.age += dt;
                    if (g.age >= g.period) { g.age %= g.period; g.period = 2.2 + sr() * 1.6; g.height = 4 + sr() * 3; }
                    const t = g.age, warm = t >= 0 && t < .4 ? t / .4 : 0;
                    const erupt = t >= .4 && t < 1.45 ? Math.pow(Math.sin((t - .4) / 1.05 * Math.PI), .65) : 0;
                    g.jet.scale.set(.8 + erupt * .35, Math.max(.001, g.height * erupt), .8 + erupt * .35); g.jet.material.opacity = erupt * .85;
                    g.core.scale.set(.4, Math.max(.001, g.height * erupt * .92), .4); g.core.material.opacity = erupt * .55;
                    g.glow.material.opacity = warm * .65 + erupt * .9; g.glow.scale.setScalar(2 + warm * 2 + erupt * 3);
                    const w = clamp((t - .4) / 1.6, 0, 1); g.wave.scale.setScalar(.5 + w * 4); g.wave.material.opacity = t >= .4 ? (1 - w) * .8 : 0;
                    flash = Math.max(flash, erupt);
                    g.acc += dt * erupt * (low ? 25 : 85);
                    while (g.acc >= 1) { g.acc--; const a = rnd() * Math.PI * 2, v = 1.3 + rnd() * 2;
                        extra.emit(g.x + (rnd() - .5) * .4, -1.4, g.z + (rnd() - .5) * .4,
                            Math.cos(a) * v, Math.sqrt(2 * 9.8 * g.height) * (.8 + rnd() * .2), Math.sin(a) * v, 2.5, .12 + rnd() * .13, rnd() < .5 ? hot : molten, 1, 9.8, .04);
                    }
                });
                LV.intensity = 1.2 + flash * (low ? 2 : 4);
            });
            upd.push((dt, t) => {
                t1.offset.x += dt * .008; t1.offset.y += dt * .005; t2.offset.x -= dt * .012; t2.offset.y += dt * .009; lava2.material.opacity = .6 + Math.sin(t * 1.3) * .15;
                const p = lg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * .33 + t * .8) * .17 + Math.cos(y * .41 + t * .6) * .14); } p.needsUpdate = true;
                flames.forEach((f) => { f.fl.forEach((sp, k) => { const rise = (t * (.65 + k * .035) + k / 9) % 1;
                    const width = .48 * (1 - rise) + .12;
                    sp.scale.set(width, width * 1.8, 1); sp.material.opacity = .45 * Math.sin(Math.PI * rise);
                    sp.position.set(Math.sin(t * 3 + k) * .16 * rise, .95 + rise * 1.35, Math.cos(t * 2.7 + k) * .14 * rise); }); f.core.material.color.setHSL(.07 + Math.sin(t * 5 + f.k) * .012, 1, .5 + Math.sin(t * 7 + f.k) * .06); });
                LA.intensity = 1.0 + Math.sin(t * 10) * .2; LB.intensity = 1.1 - Math.sin(t * 9 + 1) * .2;
                extra._a = (extra._a || 0) + dt * (low ? 10 : 30);
                while (extra._a >= 1) { extra._a -= 1; if (rnd() < .6) { const f = flames[(rnd() * 4) | 0]; if (f.grp.visible) extra.emit(f.x + (rnd() - .5) * .6, 1.0 + f.grp.position.y, f.z + (rnd() - .5) * .6, (rnd() - .5) * .8, 1.2 + rnd() * 1.6, (rnd() - .5) * .8, 1.8 + rnd() * 1.4, .07 + rnd() * .07, C(rnd() < .6 ? '#ff7a1a' : '#ffd27a'), .9, -.3, .5); } else { const a = rnd() * 6.28, r = 7 + rnd() * 9; extra.emit(Math.cos(a) * r, -1.5, Math.sin(a) * r, (rnd() - .5) * .3, .8 + rnd() * 1.4, (rnd() - .5) * .3, 2.5 + rnd() * 1.5, .09 + rnd() * .08, C('#ff9a2a'), .85, -.1, .3); } }
            });
        },
        // ---------- MAP 5: ĐẢO ĐÁ ĐỨT GÃY DƯỚI NHẬT THỰC ----------
        5() {
            const rockM = finish(std(0xaaa0ba, .85, .2), 'obsidian'), rockD = finish(std(0x70667f, .9, .2), 'obsidian');
            slab(jag(15, 6.3, .09), 6.9, .8, rockM, env.floorMat, 0);
            const cone = (R, h, y, seg, parent) => { const c = new T.Mesh(new T.ConeGeometry(R, h, seg || 9, 1), rockD); c.rotation.x = Math.PI; c.position.y = y; c.castShadow = true; (parent || scene).add(c); disposables.push(c.geometry); return c; };
            cone(6.0, 8.5, -.8 - 4.25, 10, floorGroup);
            for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + .4, r = 3.5 + sr() * 1.5, baseY = -3.2 - sr() * 2; const c = cone(1.0 + sr() * .7, 3 + sr() * 3, baseY, 6); c.position.x = Math.cos(a) * r; c.position.z = Math.sin(a) * r; propsList.push({ obj: c, baseY, dropY: baseY - 2.2, pos: new T.Vector3(c.position.x, .1, c.position.z) }); }
            ringsAt(.95);
            // Mặt Trời Nhật Thực khổng lồ treo sau Boss
            const E = new T.Group(); E.position.set(BP3.x + F3.x * 13, 7, BP3.z + F3.z * 13); E.lookAt(HP3.x, 7, HP3.z); E.scale.setScalar(.48); scene.add(E);
            const rays = (col, n, seed) => mkTex((g, w, h) => { const r = seeded(seed); g.translate(w / 2, h / 2); for (let i = 0; i < n; i++) { const a = r() * 6.283, len = w * (.28 + r() * .22), wd = .02 + r() * .06; const gr = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(Math.cos(a - wd) * w * .2, Math.sin(a - wd) * w * .2); g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.lineTo(Math.cos(a + wd) * w * .2, Math.sin(a + wd) * w * .2); g.fill(); } }, 512, 512);
            const mkPl = (s, tx, z, col, op) => { const m = new T.Mesh(new T.PlaneGeometry(s, s), basic(col || 0xffffff, { map: tx, opacity: op == null ? .95 : op })); m.position.z = z; E.add(m); disposables.push(m.geometry); return m; };
            const fl1 = mkPl(26, rays('rgba(255,200,90,1)', 120, 3), -.06), fl2 = mkPl(22, rays('rgba(220,25,55,1)', 90, 8), -.05);
            const glow1 = mkPl(21, glowTex(), -.1, 0xB91438, .7), glow2 = mkPl(11.5, glowTex(), -.08, 0xFFD27A, .6);
            const disc = new T.Mesh(new T.CircleGeometry(3.9, 64), new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false })); E.add(disc);
            const rg = (R, tube, col, op) => { const m = new T.Mesh(new T.TorusGeometry(R, tube, 10, 128), basic(col, { opacity: op })); m.position.z = .02; E.add(m); disposables.push(m.geometry); return m; };
            const r1 = rg(4.05, .16, 0xFFD27A, 1), r2 = rg(4.7, .05, 0xED3348, .85), r3 = rg(3.7, .04, 0xffffff, .7);
            disposables.push(disc.geometry);
            upd.push((dt, t) => { fl1.rotation.z += dt * .05; fl2.rotation.z -= dt * .08; r2.rotation.z += dt * .15; r3.rotation.z -= dt * .25; glow1.scale.setScalar(1 + Math.sin(t * 1.3) * .06); glow2.material.opacity = .5 + Math.sin(t * 2.1) * .12; r1.scale.setScalar(1 + Math.sin(t * 3) * .006); });
            // tia sét tím chớp ở chân trời
            const flash = addLight(0xEE2946, 0, 40, 0, 10, 0), flash2 = addLight(0xFFD040, 0, 32, 0, 7, 0);   // sét trắng chói rọi sáng cả mặt sàn
            const bolts = [0, 1, 2].map((i) => { const ln = new T.Line(new T.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new T.Vector3())), new T.LineBasicMaterial({ color: 0xFFD040, transparent: true, opacity: 0, blending: T.AdditiveBlending, fog: false, depthWrite: false })); ln.frustumCulled = false; scene.add(ln); disposables.push(ln.geometry); return { ln, wait: 1 + i * 1.7 + rnd() * 2, life: 0 }; });
            upd.push((dt, t) => {
                let flashPower = 0;
                bolts.forEach((b) => {
                    if (b.life > 0) { b.life -= dt; const pulse = Math.max(0, b.life / .65) * (.25 + .75 * Math.pow(Math.sin(b.life * 38), 2)); b.ln.material.opacity = pulse; flashPower = Math.max(flashPower, pulse); }
                    else { b.ln.material.opacity = 0; b.wait -= dt; if (b.wait <= 0) { const a = PH0 + (rnd() - .5) * 3.6, R0 = 20 + rnd() * 8, x0 = Math.cos(a) * R0, z0 = Math.sin(a) * R0, p = b.ln.geometry.attributes.position; for (let i = 0; i < 14; i++) { const k = i / 13; p.setXYZ(i, x0 + (rnd() - .5) * 2.4 * (i ? 1 : 0), -2 - k * 12, z0 + (rnd() - .5) * 2.4 * (i ? 1 : 0)); } p.needsUpdate = true; b.ln.material.color.setHex(rnd() < .5 ? 0xdc2346 : 0xffd040); b.life = .65; b.wait = (low ? 2 : 1) + rnd() * 2; } }
                });
                flash.position.set(E.position.x * .7, -4, E.position.z * .7); flash2.position.copy(flash.position);
                stormBoost = Math.max(0, stormBoost - dt * 3.8);
                const totalFlash = Math.max(flashPower, stormBoost);
                stormFlash = totalFlash;
                flash.intensity = totalFlash * (low ? 7 : 14); flash2.intensity = totalFlash * (low ? 4 : 10);
            });
            let stream = 0; const violet = C('#dc2346'), gold = C('#ffd27a');
            upd.push((dt, t) => { stream += dt * (low ? 28 : 95); while (stream >= 1) { stream--;
                const h = rnd(), a = t * 2.8 + h * 15, r = (1 - h) * 3.5 + .15;
                // Short-lived samples form converging helical streams all the way into the eclipse core.
                extra.emit(E.position.x + Math.cos(a) * r, -7 + h * 14, E.position.z + Math.sin(a) * r,
                    -Math.sin(a) * r * 2.8 - Math.cos(a) * 1.5, 6, Math.cos(a) * r * 2.8 - Math.sin(a) * 1.5,
                    Math.min(.45, (1 - h) * 14 / 6 + .02), .09 + rnd() * .06, rnd() < .5 ? violet : gold, .9, 0, 0);
            } });
            let acc = 0;
            upd.push((dt) => { acc += dt * (low ? 5 : 15); while (acc >= 1) { acc -= 1; const a = rnd() * Math.PI * 2, r = 3 + rnd() * 5; extra.emit(Math.cos(a) * r, 1 + rnd() * 5, Math.sin(a) * r, 0, .2 + rnd() * .4, 0, 3, .07 + rnd() * .07, C(rnd() < .5 ? '#DC2346' : '#FFD27A'), .6, 0, .3); } });
        }
    };
    if (PROPS[id]) PROPS[id](); else PROPS[1]();
    // Finish every opaque structural mesh, including secondary architecture.
    const defaultSurface = {1:'stone',2:'gold',3:'silver',4:'stone',5:'obsidian'}[id] || 'stone';
    scene.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || o.userData.constellationInlay) return;
        const mats=Array.isArray(o.material)?o.material:[o.material];
        mats.forEach((m) => {
            if(m.isMeshStandardMaterial && !m.map && !m.transparent) finish(m,defaultSurface);
        });
        if(o.geometry && !o.geometry.attributes.uv && mats.some(m=>m.bumpMap)) surfaceUV(o.geometry,3);
        // Slab sidewalls were projected from XY and collapse along depth.
        if(o.geometry && o.geometry.type==='ExtrudeGeometry' && id===5) surfaceUV(o.geometry,5);
    });
    const surfaceMaterials = new Set();
    scene.traverse(o => { if(o.material) (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{if(m.bumpMap && [...surfaces.values()].some(s=>s.bumpMap===m.bumpMap)) surfaceMaterials.add(m);}); });
    disposables.push({dispose:()=>{ surfaceMaterials.forEach(m=>m.dispose()); surfaceMaterials.clear(); surfaces.clear(); }});
    upd.push((dt) => extra.update(dt));

    // ============ Phiên 9: THỜI TIẾT & ĐẠO CỤ SỐNG ĐỘNG đa sắc (mỗi map một bảng màu tương phản 2–3 tông) ============
    const wx = new Particles(low ? 260 : 800); scene.add(wx.points); disposables.push({ dispose: () => wx.dispose() });
    // phát hạt theo nhịp; fn(pre) tự đặt vị trí (pre = true: lấp đầy trước khi vào trận, tuổi ngẫu nhiên để không nhấp nháy đồng loạt)
    const stream = (rate, fn) => {
        let a = 0; const k = low ? .35 : 1;
        for (let i = 0; i < wx.max * .3; i++) { fn(true); const j = (wx.head + wx.max - 1) % wx.max; wx.age[j] = rnd() * wx.life[j] * .9; }
        upd.push((dt) => { a += dt * rate * k; while (a >= 1) { a -= 1; fn(false); } });
    };
    const SIDE = new T.Vector3(F3.z, 0, -F3.x);                       // vuông góc hướng Hero → Boss (ngang màn hình)
    const MID = new T.Vector3().addVectors(HP3, BP3).multiplyScalar(.5).setY(0);
    const tintC = (hex) => C(hex);
    const flame = (x, y, z, s, cols) => cols.map((c, k) => glowSprite(c, s * (1 - k * .3), x, y + k * .12, z, .9 - k * .18));
    const WEATHER = {
        1() {
            const baseGeo = new T.DodecahedronGeometry(.26, 0), mainGeo = new T.ConeGeometry(.15, .82, 5), sideGeo = new T.ConeGeometry(.09, .54, 5);
            const rockMat = std(0x3a525e, .78, .12);
            const cryMat = new T.MeshStandardMaterial({ color: 0x34e0c8, emissive: 0x34e0c8, emissiveIntensity: .45, roughness: .28, metalness: .15, flatShading: true, transparent: true, opacity: .72 });
            disposables.push(baseGeo, mainGeo, sideGeo, rockMat, cryMat);
            const cryGlows = [];
            for (let i = 0; i < 6; i++) {
                const a = PH0 + (i + .5) / 6 * Math.PI * 2, r = 5.75, x = Math.cos(a) * r, z = Math.sin(a) * r;
                const grp = new T.Group(); grp.position.set(x, 0, z); grp.rotation.y = a + i * .7; scene.add(grp);
                const base = new T.Mesh(baseGeo, rockMat); base.scale.set(1.3, .55, 1.3); base.position.y = .06; base.castShadow = true; grp.add(base);
                const m1 = new T.Mesh(mainGeo, cryMat); m1.position.y = .45; m1.rotation.set(.08, i * .5, -.06); m1.castShadow = true; grp.add(m1);
                const m2 = new T.Mesh(sideGeo, cryMat); m2.position.set(.15, .28, .08); m2.rotation.set(.25, 0, -.42); grp.add(m2);
                const m3 = new T.Mesh(sideGeo, cryMat); m3.position.set(-.13, .24, -.09); m3.rotation.set(-.22, 0, .38); grp.add(m3);
                const sp = glowSprite(0x34e0c8, 1.05, 0, .55, 0, .24, grp);
                cryGlows.push({ sp, ph: i * 1.1 });
                propsList.push({ obj: grp, baseY: 0, dropY: -1.5, pos: new T.Vector3(x, .35, z) });
            }
            upd.push((dt, t) => cryGlows.forEach((c) => { c.sp.material.opacity = .22 + Math.sin(t * 2.2 + c.ph) * .06; }));
            stream(15,()=>{const a=rnd()*6.28,r=2+rnd()*6;wx.emit(Math.cos(a)*r,.2+rnd()*3,Math.sin(a)*r,.08,.12,.05,5,.045+rnd()*.04,C('#76EDFF'),.6,0,.1);});
        },
        2() {
            const iron=std(0x453155,.6,.4);
            for(let i=0;i<8;i++) {
                const a=PH0+i/8*Math.PI*2,x=Math.cos(a)*6,z=Math.sin(a)*6;
                const grp=new T.Group();grp.position.set(x,0,z);scene.add(grp);
                const g=new T.CylinderGeometry(.24,.32,.38,8), m=new T.Mesh(g,iron);
                m.position.set(0,.19,0);grp.add(m);disposables.push(g);
                const sp=glowSprite(0xff89d8,.8,0,.48,0,.75,grp);
                propsList.push({obj:grp,baseY:0,dropY:-1.4,pos:new T.Vector3(x,.4,z)});
                upd.push((dt,t)=>{sp.material.opacity=.6+Math.sin(t*3+i)*.12;});
            }
            stream(18,()=>{const a=rnd()*6.28,r=rnd()*7;wx.emit(Math.cos(a)*r,.2+rnd()*4,Math.sin(a)*r,0,.2,0,4,.06,C('#CC91FF'),.65,0,.1);});
        },
        3() {
            shafts(0xFFE5A0,[[7,PH0+.5,.35,1.8,11],[8,PH0-1,.3,1.5,12]],.13);
            shafts(0x9ADFFF,[[8,PH0-.5,-.3,1.4,11]],.09);
            stream(16,()=>{const a=rnd()*6.28,r=rnd()*8;wx.emit(Math.cos(a)*r,.4+rnd()*5,Math.sin(a)*r,.06,.08,.02,6,.04+rnd()*.025,C('#FFE4A0'),.55,0,.1);});
        },
        // ---------- MAP 4: đá đen + đồng đỏ + lửa vàng chói + khói nóng xám ấm ----------
        4() {
            const wind = new T.Vector3().addScaledVector(SIDE, 2.3).addScaledVector(F3, .5), ac = ['#ff9a2a', '#ffd27a', '#ff5a12', '#ffb347', '#c9b0a0'];
            stream(64, (pre) => { const p = new T.Vector3().copy(MID).addScaledVector(SIDE, -14 + (pre ? rnd() * 24 : rnd() * 4)).addScaledVector(F3, (rnd() - .5) * 20); const c = (rnd() * 5) | 0, sp = .8 + rnd() * .6; wx.emit(p.x, 2.5 + rnd() * 8, p.z, wind.x * sp, -(1.1 + rnd() * .9), wind.z * sp, 6.5, c === 4 ? .1 : .06 + rnd() * .06, C(ac[c]), c === 4 ? .5 : .95, 0, .05); });
            // cột khói nóng bốc lên từ hồ dung nham
            const smoke = [], NC = low ? 3 : 5, NP = low ? 4 : 6;
            for (let c = 0; c < NC; c++) { const a = PH0 + (c / (NC - 1) - .5) * 4.2 + (c % 2 ? .25 : -.2), r = 9.5 + (c % 3) * 2.2; for (let k = 0; k < NP; k++) { const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: C('#8a7568'), transparent: true, depthWrite: false, opacity: 0, fog: false })); scene.add(sp); smoke.push({ sp, x: Math.cos(a) * r, z: Math.sin(a) * r, ph: k / NP, c }); } }
            upd.push((dt, t) => smoke.forEach((o) => { const k = (t * .085 + o.ph) % 1; o.sp.position.set(o.x + Math.sin(t * .5 + o.c + k * 4) * 1.1 * k, -1.4 + k * 4, o.z + Math.cos(t * .4 + o.c) * .8 * k); o.sp.scale.setScalar(2.2 + k * 5.5); o.sp.material.opacity = .12 * Math.sin(Math.PI * Math.min(1, k * 1.15)); o.sp.material.color.setRGB(.6 - k * .22, .45 - k * .17, .38 - k * .13); }));
            // đài lửa phun tia hoa lửa theo nhịp
            const PI4 = [0, 1, 2, 3].map((i) => ({ x: (i % 2 ? 1 : -1) * 5.4, z: (i < 2 ? 1 : -1) * 5.4, ph: i * .43, last: -1, grp: braziers4[i], sp: glowSprite(0xFFE9A0, 1.2, 0, 2.35, 0, .8, braziers4[i]) }));
            upd.push((dt, t) => PI4.forEach((f) => { const q = (t * .6 + f.ph) % 1, bar = Math.floor(t * .6 + f.ph); if (bar !== f.last) { f.last = bar; if (f.grp.visible) for (let n = 0; n < (low ? 8 : 22); n++) wx.emit(f.x + (rnd() - .5) * .4, 2.2 + f.grp.position.y, f.z + (rnd() - .5) * .4, (rnd() - .5) * 2.2, 3 + rnd() * 3.4, (rnd() - .5) * 2.2, 1.7 + rnd() * .8, .08 + rnd() * .06, C(rnd() < .5 ? '#FFE9A0' : '#ff8a22'), 1, 3.2, .2); } const b = Math.exp(-q * 5); f.sp.scale.setScalar(1.1 + b * 1.7); f.sp.material.opacity = .65 + b * .3; }));
        },
        // ---------- MAP 5: mây bão xanh–tím + sét trắng chói + hào quang Nhật Thực vàng ----------
        5() {
            const puff = mkTex((g, w, h) => { for (let i = 0; i < 16; i++) { const x = w * (.18 + sr() * .64), y = h * (.3 + sr() * .4), r = h * (.22 + sr() * .24), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } }, 256, 128);
            const cc = [0x6b153c, 0x712652, 0x401330, 0x85213e], clouds = [];
            for (let i = 0; i < (low ? 9 : 22); i++) { const sp = new T.Sprite(new T.SpriteMaterial({ map: puff, color: cc[i % 4], transparent: true, depthWrite: false, opacity: .5 + sr() * .15, fog: false })); const w = 10 + sr() * 7; sp.scale.set(w, w * .45, 1); scene.add(sp); clouds.push({ sp, a: sr() * 6.28, r: 3 + sr() * 22, y: -3.2 - sr() * 3.2, s: (.012 + sr() * .02) * (i % 2 ? 1 : -1), k: i }); }
            const cloudColors = cc.map(c => C(c)), stormWhite = C('#ffd264');
            upd.push((dt, t) => clouds.forEach((o) => { o.a += dt * o.s; o.sp.position.set(Math.cos(o.a) * o.r, o.y + Math.sin(t * .3 + o.k) * .25, Math.sin(o.a) * o.r);
                o.sp.material.color.copy(cloudColors[o.k % 4]).lerp(stormWhite, stormFlash * .85);
            }));
            // bụi sao vàng–tím phản trọng lực bay ngược từ dưới lên trời
            const sd = ['#FFD040', '#DC2346', '#FFE49B', '#B92850'];
            stream(54, (pre) => { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 15; wx.emit(Math.cos(a) * r, pre ? -9 + rnd() * 18 : -9 + rnd() * 4, Math.sin(a) * r, (rnd() - .5) * .5, 2.2 + rnd() * 1.6, (rnd() - .5) * .5, 7, .09 + rnd() * .06, C(sd[(rnd() * 4) | 0]), .95, 0, .02); });
        }
    };
    (WEATHER[id] || WEATHER[1])();
    upd.push((dt) => wx.update(dt));
    // bụi phép thuật 3D (THREE.Points)
    const motes = new Particles(low ? 90 : 240);
    scene.add(motes.points);
    let acc = 0;
    const spawn = (age0) => {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 8, c = rnd() < .5 ? C(env.tints[0]) : rim;
        motes.emit(Math.cos(a) * r, rnd() * 5, Math.sin(a) * r, (rnd() - .5) * .25, .12 + rnd() * .22, (rnd() - .5) * .25, 6 + rnd() * 5, .05 + rnd() * .07, c, .55 + rnd() * .4, 0, .0);
        if (age0) motes.age[(motes.head + motes.max - 1) % motes.max] = rnd() * 6;
    };
    for (let i = 0; i < motes.max * .8; i++) spawn(true);
    upd.push((dt) => { acc += dt * motes.max / 9; while (acc >= 1) { acc -= 1; spawn(false); } motes.update(dt); });
    const assembly = {
        floorGroup, ringsGroup, props: propsList,
        drawConstellation: progress => {
            links.forEach((link, i) => {
                const k = clamp(progress * links.length - i, 0, 1), d = link.userData.light;
                [link, d.halo].forEach(m => {
                    m.scale.y = Math.max(.0001, k);
                    m.position.copy(locations[d.i]).lerp(locations[d.j], k / 2).y = .025;
                    m.visible = k > 0;
                });
            });
            stars.forEach((s, i) => { s.star.scale.setScalar(clamp(progress * 5 - i + .5, .001, 1)); });
        },
        prepareEntrance: () => {
            floorGroup.visible = false; ringsGroup.visible = false;
            floorGroup.position.y = ringsGroup.position.y = -.35;
            floorGroup.scale.setScalar(.06); ringsGroup.scale.setScalar(.06);
            constellation.visible = false;
            assembly.drawConstellation(0);
            propsList.forEach((p) => {
                p.obj.position.y = p.dropY;
                if (p.scaleAnim) p.obj.scale.set(1, .05, 1);
                else p.obj.scale.setScalar(.82);
                p.obj.visible = false;
            });
        },
        reset: () => {
            constellation.visible = true; assembly.drawConstellation(1); floorGroup.userData.lockFlash = 0;
            floorGroup.visible = true; floorGroup.position.y = 0; floorGroup.scale.set(1, 1, 1);
            ringsGroup.position.y = 0; ringsGroup.scale.set(1, 1, 1); ringsGroup.visible = true;
            propsList.forEach((p) => {
                p.obj.position.y = p.baseY;
                p.obj.scale.set(1, 1, 1);
                p.obj.visible = true;
            });
        }
    };
    return {
        rim, motes, extra, assembly, constellation: { root: constellation, stars, links, cross, releaseStar },
        flashStorm: (p) => { stormBoost = p == null ? 1 : Math.max(0, p); },
        update: (dt, t, visibleBoss = true) => { bossPresence = visibleBoss; upd.forEach((f) => f(dt, t)); },
        dispose: () => {
            disposed = true;
            new Set(disposables).forEach((d) => d.dispose && d.dispose());
            motes.dispose(); extra.dispose(); lightsOut.forEach((l) => scene.remove(l));
        }
    };
};

/* =========================================================
   5. Nhân vật (mô hình + AnimationMixer + clip)
   ========================================================= */
class Fighter {
    constructor(kind, data, pos, faceTo, tint) {
        this.kind = kind; this.data = data; this.obj = data.obj;
        this.root = new T.Group(); this.root.position.set(pos[0], pos[1], pos[2]);
        this.root.rotation.y = this.baseYaw = Math.atan2(faceTo[0] - pos[0], faceTo[2] - pos[2]);
        this.obj.scale.setScalar(data.scale); this.obj.position.copy(data.offset);
        this.root.add(this.obj);
        this.height = data.height;
        this.mixer = new T.AnimationMixer(this.obj);
        this.acts = {};
        Object.keys(data.clips).forEach((k) => {
            const a = this.mixer.clipAction(data.clips[k]);
            if (k === 'idle') a.setLoop(T.LoopRepeat, Infinity); else { a.setLoop(T.LoopOnce, 1); a.clampWhenFinished = true; }
            this.acts[k] = a;
        });
        this.cur = null; this.flashT = 0; this.flashC = new T.Color(1, 1, 1); this.dead = false; this.timer = [];
        this.mats = []; this.obj.traverse((m) => { if (m.isMesh || m.isSkinnedMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => { if (this.mats.indexOf(x) < 0) this.mats.push(x); }); });
        this.mats.forEach((m) => { if (m.userData.base) m.color.copy(m.userData.base); if (m.emissive) m.emissive.setRGB(0, 0, 0); if (tint) m.color.lerp(tint, .3); });
        this.hand = null; this.obj.traverse((b) => { if (b.isBone && /RightHand$/.test(b.name)) this.hand = b; });
        this.staff = null; this.tip = null;
        if (kind === 'hero' && this.hand) { try { this.play('idle', { fade: 0 }); this.buildStaff(faceTo); } catch (e) { fail('staff', e); } }
        // Include attached weapons and multi-material meshes in character clarity settings.
        this.root.traverse((o) => {
            if (!o.material) return;
            [].concat(o.material).forEach((m) => {
                m.fog = false;
                MAPS.forEach((k) => { if (m[k]) { m[k].anisotropy = getRenderer().capabilities.getMaxAnisotropy(); m[k].needsUpdate = true; } });
            });
        });
        this.mixer.addEventListener('finished', (e) => { if (this.cur === e.action && e.action !== this.acts.idle && e.action !== this.acts.defeat) this.play('idle', { fade: .25 }); });
        this.play('idle', { fade: 0 });
    }
    // Gậy Phép pha lê gắn vào xương RightHand: vung theo đúng chuyển động tay. Ở tư thế idle gậy dựng thẳng theo trục thế giới.
    buildStaff(faceTo) {
        this.mixer.update(0); this.root.updateMatrixWorld(true);
        const g = new T.Group(), gold = new T.MeshStandardMaterial({ color: 0xE7BE62, roughness: .38, metalness: .75 });
        const wood = new T.MeshStandardMaterial({ color: 0x3b2a55, roughness: .7, metalness: .2 });
        const shaft = new T.Mesh(new T.CylinderGeometry(.021, .027, 1.55, 10), wood); shaft.position.y = .3;
        const butt = new T.Mesh(new T.ConeGeometry(.03, .14, 8), gold); butt.position.y = -.52; butt.rotation.x = Math.PI;
        const r1 = new T.Mesh(new T.TorusGeometry(.05, .011, 8, 20), gold); r1.position.y = 1.0; r1.rotation.x = Math.PI / 2;
        const r2 = r1.clone(); r2.position.y = .05; r2.scale.setScalar(.8);
        // hai vòng cong ôm viên pha lê
        const claw = new T.Mesh(new T.TorusGeometry(.11, .012, 8, 24, Math.PI * 1.4), gold); claw.position.y = 1.2; claw.rotation.set(0, 0, Math.PI * .8);
        const claw2 = claw.clone(); claw2.rotation.y = Math.PI / 2;
        const crystalMat = new T.MeshStandardMaterial({ color: 0x7fe4ff, emissive: 0x38BDF8, emissiveIntensity: 1.8, roughness: .12, metalness: .1 });
        const crystal = new T.Mesh(new T.OctahedronGeometry(.085), crystalMat); crystal.scale.y = 1.7; crystal.position.y = 1.2;
        const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x7fe4ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .85 }));
        glow.scale.setScalar(.7); glow.position.y = 1.2;
        const tip = new T.Object3D(); tip.position.y = 1.2;
        g.add(shaft, butt, r1, r2, claw, claw2, crystal, glow, tip);
        g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
        // (Phiên 2.12) CẦM ĐÚNG LÒNG BÀN TAY. Bộ xương Hero không có xương ngón tay, nên đo trực tiếp lưới bàn tay (đỉnh có trọng số xương RightHand > 0,6)
        // ở tư thế idle rồi PCA: trục dài nhất = hướng ngón, trục giữa = bề ngang lòng bàn tay (đường khớp ngón), trục ngắn nhất = pháp tuyến lòng bàn tay.
        // Thân gậy nằm dọc trục NGANG lòng bàn tay (nắm tay ôm quanh thân gậy), xuyên qua TÂM lòng bàn tay (không còn xuyên gốc cổ tay).
        const ws = new T.Vector3(); this.hand.getWorldScale(ws);
        g.scale.setScalar(1 / Math.max(1e-4, ws.x));
        const pts = this.handPoints();
        const c = new T.Vector3(), up = new T.Vector3(0, 1, 0);
        let axis = new T.Vector3(0, 1, 0), info = null;
        if (pts.length > 30) {
            pts.forEach((p) => c.add(p)); c.multiplyScalar(1 / pts.length);
            const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
            pts.forEach((p) => { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += d[a] * d[b]; });
            const mul = (M, v) => new T.Vector3(M[0][0] * v.x + M[0][1] * v.y + M[0][2] * v.z, M[1][0] * v.x + M[1][1] * v.y + M[1][2] * v.z, M[2][0] * v.x + M[2][1] * v.y + M[2][2] * v.z);
            const power = (M, seed) => { let v = seed.clone().normalize(); for (let k = 0; k < 40; k++) { v = mul(M, v); if (v.lengthSq() < 1e-20) break; v.normalize(); } return v; };
            const e1 = power(cov, new T.Vector3(.3, 1, .2));
            const l1 = mul(cov, e1).dot(e1), cov2 = cov.map((r, a) => r.map((x, b) => x - l1 * [e1.x, e1.y, e1.z][a] * [e1.x, e1.y, e1.z][b]));
            let e2 = power(cov2, new T.Vector3(1, .1, .7)); e2.sub(e1.clone().multiplyScalar(e2.dot(e1))).normalize();
            const e3 = new T.Vector3().crossVectors(e1, e2).normalize();
            // chọn dấu: gậy chếch lên trên-trước (hệ thế giới)
            const qb = new T.Quaternion(); this.hand.getWorldQuaternion(qb);
            const fwd = new T.Vector3(0, 0, 1).applyAxisAngle(Y_AXIS, this.root.rotation.y);
            const goal = up.clone().multiplyScalar(1).addScaledVector(fwd, .35);
            const wd = e2.clone().applyQuaternion(qb);
            axis = wd.dot(goal) >= 0 ? e2.clone() : e2.clone().negate();
            info = { finger: e1.toArray(), width: e2.toArray(), normal: e3.toArray(), centre: c.toArray(), n: pts.length };
        }
        g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis);
        g.position.copy(c).add(new T.Vector3(CFG.staffGrip[0], CFG.staffGrip[1], CFG.staffGrip[2]));
        g.position.addScaledVector(axis, -CFG.staffSlide);          // dời dọc thân gậy: nắm tay ở khoảng 1/4 từ đuôi gậy
        this.hand.add(g);
        this.grip = { pos: g.position.clone(), quat: g.quaternion.clone(), scale: g.scale.clone(), info };
        this.staff = g; this.tip = tip; this.crystal = crystal; this.glow = glow;
    }
    // các đỉnh bàn tay phải (toạ độ cục bộ của xương RightHand) ở tư thế hiện tại
    handPoints() {
        const out = [], v = new T.Vector3();
        this.mixer.update(0); this.root.updateMatrixWorld(true);
        this.obj.traverse((m) => {
            if (!m.isSkinnedMesh || !m.boneTransform) return;
            const bi = m.skeleton.bones.indexOf(this.hand); if (bi < 0) return;
            const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, step = 2;
            for (let i = 0; i < si.count; i += step) {
                let w = 0; for (let k = 0; k < 4; k++) if (si.array[i * 4 + k] === bi) w += sw.array[i * 4 + k];
                if (w < .6) continue;
                m.boneTransform(i, v); v.applyMatrix4(m.matrixWorld); this.hand.worldToLocal(v); out.push(v.clone());
            }
        });
        return out;
    }
    // Tuyệt kỹ: gậy tách khỏi tay, lơ lửng quay vòng phát sáng trước mặt Hero; on=false → về lại tay
    floatStaff(on) {
        const g = this.staff; if (!g || !this.grip) return;
        const scene = this.root.parent; if (!scene) return;
        if (on && !this.floating) {
            this.floating = true; scene.attach(g);          // giữ nguyên toạ độ thế giới rồi tự bay
            const sc = g.scale.clone(), t0 = performance.now();
            this.floatFn = () => {
                const t = (performance.now() - t0) / 1000, k = Math.min(1, t / .5), e = 1 - Math.pow(1 - k, 3);
                const f = new T.Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
                const tgt = this.root.position.clone().addScaledVector(f, .85).add(new T.Vector3(0, 1.55 + Math.sin(t * 3) * .05, 0));
                g.position.lerp(tgt, .25 + e * .1); g.scale.copy(sc);
                g.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), t * 9).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), .35));
                if (this.glow) this.glow.scale.setScalar(.7 + Math.sin(t * 12) * .12 + e * .5);
            };
        } else if (!on && this.floating) {
            this.floating = false; this.floatFn = null;
            this.hand.add(g); g.position.copy(this.grip.pos); g.quaternion.copy(this.grip.quat); g.scale.copy(this.grip.scale);
            if (this.glow) this.glow.scale.setScalar(.7);
        }
    }
    clipLen(name) { return this.acts[name] ? this.acts[name].getClip().duration : 0; }
    // phát một động tác: crossFadeTo(0.22) mượt; cap = tối đa bao nhiêu giây thật rồi trả về idle
    play(name, o) {
        o = o || {};
        const a = this.acts[name] || (name === 'skill' || name === 'ult' ? this.acts.attack : null) || this.acts.idle; if (!a) return 0;      // thiếu hero_skill / hero_ult → dùng hero_attack
        const prev = this.cur;
        a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(o.ts || 1); a.play();
        if (prev && prev !== a) prev.crossFadeTo(a, o.fade == null ? .22 : o.fade, false);
        this.cur = a;
        const real = a.getClip().duration / (o.ts || 1);
        if (o.cap && name !== 'idle' && name !== 'defeat') this.timer.push({ t: Math.min(o.cap, real), name: name });
        return real;
    }
    flash(hex, dur) { this.flashC.set(hex); this.flashT = dur || .28; this.flashD = dur || .28; }
    update(dt) {
        this.mixer.update(dt); if (this.floatFn) this.floatFn();
        for (let i = this.timer.length - 1; i >= 0; i--) {         // cắt động tác dài (ví dụ hit 2s) để trả về idle đúng lúc
            const q = this.timer[i]; q.t -= dt;
            if (q.t <= 0) { this.timer.splice(i, 1); if (this.cur && this.cur === this.acts[q.name] && !this.dead) this.play('idle', { fade: .25 }); }
        }
        if (this.flashT > 0) {
            this.flashT = Math.max(0, this.flashT - dt); const k = this.flashT / this.flashD;
            this.mats.forEach((m) => { if (m.emissive) m.emissive.setRGB(this.flashC.r * k * .9, this.flashC.g * k * .9, this.flashC.b * k * .9); });
        }
    }
    chest(v) { return v.set(this.root.position.x, this.root.position.y + this.height * .62, this.root.position.z); }
    handPos(v) { if (this.tip) { this.tip.getWorldPosition(v); return v; } if (this.hand) { this.hand.getWorldPosition(v); return v; } return this.chest(v); }
    dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.obj); if (this.staff && this.staff.parent) this.staff.parent.remove(this.staff); }
}

/* =========================================================
   6. Một trận (scene + camera + đạo diễn + hiệu ứng chiêu thức)
   ========================================================= */
const mount = (sceneEl, st, anchors) => {
    anchors = anchors || {};
    const low = lowFx();
    const env = buildStageEnvironment(st.id, st.hue || { rim: '#38BDF8', sky1: '#140b36', sky2: '#3a1d6e' }, low), hue = env.hue;
    const rimC = C(hue.rim);
    const S = { dead: false, ready: false, failed: false, defeated: false, busy: false, stage: st.id };
    const R = getRenderer();
    R.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.35));      // Phiên 9: trần 1,35 để laptop/Tivi giữ ~60 FPS
    // fx-low (máy phòng tin yếu): tắt hẳn bản đồ bóng; vật liệu dùng chung giữa các trận phải biên dịch lại khi đổi trạng thái
    const shadowChanged = R.shadowMap.enabled === low; R.shadowMap.enabled = !low;
    R.setClearColor(0x16264a, 1);
    const cv = R.domElement; cv.className = 'b3d-canvas'; sceneEl.insertBefore(cv, sceneEl.firstChild);

    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(36, 2, .1, 120);
    const arena = buildArena(st.id, hue, scene, low, env);
    const storyEntrance = !!anchors.cine && !anchors.released;
    if (storyEntrance) {
        arena.assembly.floorGroup.visible = false;
        arena.assembly.ringsGroup.visible = false;
        arena.assembly.props.forEach(p => { p.obj.visible = false; });
    }
    if (anchors.released) arena.constellation.releaseStar();
    R.toneMappingExposure = env.exposure;
    const loading = document.createElement('div'); loading.className = 'b3d-load'; loading.textContent = 'Đang triệu hồi nhân vật…'; sceneEl.appendChild(loading);

    // ánh sáng 3 điểm: Hemisphere + Directional (đổ bóng) + Rim PointLight theo ải
    const hemi = new T.HemisphereLight(env.hemi[0], env.hemi[1], env.hemi[2]);
    const sun = new T.DirectionalLight(env.sun[0], env.sun[1] * 1.12); sun.position.set(-4, 10, 6); sun.target.position.set(0, 1, 0);
    sun.castShadow = !low; sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 1; sc.far = 30; sun.shadow.bias = -0.0005; sun.shadow.normalBias = .03;
    const rimL = new T.PointLight(rimC.getHex(), low ? 3.6 : 4.1, 20, 1.5); rimL.position.set(CFG.boss[0] + 1.5, 2.8, CFG.boss[2] - 3.2);
    const rimH = new T.PointLight(0x7fd8ff, low ? 2.4 : 2.7, 16, 1.6); rimH.position.set(CFG.hero[0] - 1.5, 2.6, CFG.hero[2] - 3);
    const hitL = new T.PointLight(0xffffff, 0, 9, 1.6);
    const fill = new T.DirectionalLight(0xdff2ff, .55); fill.position.set(5, 4, -7); scene.add(fill);   // Phiên 6: ánh bù xanh bạc từ sau
    scene.add(hemi, sun, sun.target, rimL, rimH, hitL);
    const L0 = { hemi: hemi.intensity, sun: sun.intensity, rim: rimL.intensity };
    let lightMul = 1, lightGoal = 1;

    const particles = new Particles(low ? 500 : 1600); scene.add(particles.points);
    const fx = [];             // hiệu ứng lưới 3D: {t, dur, update(k, dt), done()}
    const tl = [];             // dòng thời gian: {t, fn}
    let time = 0;
    const later = (sec, fn) => tl.push({ t: time + sec, fn });
    const addFx = (dur, update, done) => fx.push({ t: 0, dur, update, done });
    const Y = new T.Vector3(0, 1, 0);
    const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3();
    const HP = new T.Vector3(...CFG.hero), BP = new T.Vector3(...CFG.boss);
    const F = new T.Vector3().subVectors(BP, HP).setY(0).normalize();          // hướng Hero -> Boss
    const Lf = new T.Vector3(F.z, 0, -F.x);                                     // bên trái Hero (nhìn theo F)
    const at = (b, ...ds) => { const o = b.clone(); ds.forEach((d) => o.addScaledVector(d[0], d[1])); return o; };

    const challengeFallback = () => sceneEl.classList.add('challenge-context-lost');
    const challengeRestored = () => sceneEl.classList.remove('challenge-context-lost');
    cv.addEventListener('webglcontextlost', challengeFallback);
    cv.addEventListener('webglcontextrestored', challengeRestored);
    const circTexCache = {};
    const circTex = (hex) => circTexCache[hex] || (circTexCache[hex] = (() => {
        const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), M = S / 2;
        g.translate(M, M); g.scale(.5, .5); g.strokeStyle = hex; g.fillStyle = hex; g.shadowColor = hex; g.shadowBlur = 14; g.lineCap = 'round';
        const circ = (r, w, dash) => { g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
        const poly = (n, r, rot, w) => { g.lineWidth = w; g.setLineDash([]); g.beginPath(); for (let i = 0; i <= n; i++) { const a = rot + i / n * Math.PI * 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); };
        circ(240, 8); circ(222, 3); circ(160, 5, [10, 14]); poly(3, 215, -Math.PI / 2, 5); poly(3, 215, Math.PI / 2, 5); poly(6, 130, 0, 3);
        g.font = '700 46px "Playfair Display","Cambria Math","Segoe UI Symbol",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.setLineDash([]);
        ['+', '−', '×', '÷', 'x²', '=', 'π', '√'].forEach((s, i) => { const a = i / 8 * Math.PI * 2; g.save(); g.rotate(a + Math.PI / 2); g.fillText(s, 0, -186); g.restore(); });
        const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
    })());
    const roundedRectPath = (p, w, h, r, ccw = true) => {
        const hw = w / 2, hh = h / 2, rad = Math.min(r, hw, hh);
        if (ccw) {
            p.moveTo(-hw + rad, -hh); p.lineTo(hw - rad, -hh); p.quadraticCurveTo(hw, -hh, hw, -hh + rad);
            p.lineTo(hw, hh - rad); p.quadraticCurveTo(hw, hh, hw - rad, hh);
            p.lineTo(-hw + rad, hh); p.quadraticCurveTo(-hw, hh, -hw, hh - rad);
            p.lineTo(-hw, -hh + rad); p.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
        } else {
            p.moveTo(-hw + rad, -hh); p.quadraticCurveTo(-hw, -hh, -hw, -hh + rad);
            p.lineTo(-hw, hh - rad); p.quadraticCurveTo(-hw, hh, -hw + rad, hh);
            p.lineTo(hw - rad, hh); p.quadraticCurveTo(hw, hh, hw, hh - rad);
            p.lineTo(hw, -hh + rad); p.quadraticCurveTo(hw, -hh, hw - rad, -hh);
            p.lineTo(-hw + rad, -hh);
        }
        return p;
    };
    const roundedRectShape = (w, h, r) => roundedRectPath(new T.Shape(), w, h, r, true);
    const roundedRectFrame = (wOut, hOut, rOut, wIn, hIn, rIn) => {
        const s = roundedRectShape(wOut, hOut, rOut);
        s.holes.push(roundedRectPath(new T.Path(), wIn, hIn, rIn, false));
        return s;
    };

    const steleHome = at(BP, [F, 1.15], [Lf, -3.3 * CFG.side], [Y, 3.08]);
    // Challenge text lives in the HTML HUD. The entrance stone is temporary.
    const stele = new T.Group();
    stele.visible = false;
    S.flashChallenge = () => {};
    S.setChallengeBadge = () => {};
    S.setChallengeText = () => false;


    const contactShadow = () => {
        const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
            map: glowTex(), color: 0x050408, transparent: true, opacity: .7, depthWrite: false
        }));
        shadow.rotation.x = -Math.PI / 2;
        shadow.renderOrder = 2;
        scene.add(shadow);
        return shadow;
    };
    const heroShadow = contactShadow(), bossShadow = contactShadow();
    const updateShadow = (shadow, fighter, width) => {
        shadow.visible = !!fighter?.root.visible && !fighter.dead && fighter.root.position.y > -.1;
        if (!shadow.visible) return;
        const p = fighter.root.position, lift = Math.max(0, p.y);
        shadow.position.set(p.x, .015, p.z);
        shadow.material.opacity = .78 * Math.exp(-lift * .75);
        shadow.scale.set(width + lift * .2, width * .72 + lift * .2, 1);
    };

    /* ---- camera điện ảnh ---- */
    const D = { name: anchors.cine ? 'cineWide' : 'battle', look: new T.Vector3(), fov: 36, rate: 3, shakeAmp: 0, shakeEnd: 0, shakeStart: 0 };
    const asp = () => cam.aspect;
    const wide = () => { const a = asp(); return a < 1.5 ? 1 + (1.5 - a) * 0.75 : 1; };
    const RIG = {
        constellation: () => {
            const k = Math.max(1, .90 / asp());
            return { pos: at(new T.Vector3(), [F, -10.7 * k], [Lf, 3.7 * CFG.side], [Y, 12.4 * k]),
                look: new T.Vector3(0, .8, 0), fov: 45 };
        },
        // chếch sau vai trái Hero, nhìn chéo sang Boss
        battle: () => {
            const k = wide(), c = CFG.cam, portrait = clamp((1 - asp()) / .55, 0, 1);
            return {
                pos: at(HP, [F, -c.back * k], [Lf, c.side * CFG.side * k], [Y, c.up + .55 + (k - 1) * .5]),
                look: at(HP.clone().lerp(BP, c.look), [Lf, -.56 * portrait * CFG.side], [Y, lerp(1.91, 1.63, portrait)]),
                fov: 39 + portrait * 9
            };
        },
        // zoom chếch vào Hero khi ra đòn
        heroAtk: () => { const k = wide(); return { pos: at(HP, [F, -3.5 * k], [Lf, 1.9 * CFG.side * k], [Y, 1.75]), look: at(HP, [F, 1.5], [Y, 1.2]), fov: 34 }; },
        // đánh thường: lia nhẹ chếch trái, thấp hơn một chút
        heroBasic: () => { const k = wide(); return { pos: at(HP, [F, -3.2 * k], [Lf, 2.6 * CFG.side * k], [Y, 1.55]), look: at(HP, [F, 1.9], [Y, 1.15]), fov: 33 }; },
        // chiến kỹ: hạ thấp, lia bên hông Hero nhìn ngược lên cánh quạt kiếm
        heroSkill: () => { const k = wide(); return { pos: at(HP, [F, .6], [Lf, 3.2 * CFG.side * k], [Y, .6]), look: at(HP, [F, -.1], [Y, 1.35]), fov: 40 }; },
        // tuyệt kỹ: quay 120° quanh Hero (D.orbit.a0 rad), cận cảnh, rồi bossView
        heroUlt: () => { const o = D.orbit || { t0: 0, dur: 1.5, a0: 2.09 }, k = clamp((time - o.t0) / o.dur, 0, 1), e = k * k * (3 - 2 * k), ang = (-.5 + e * o.a0) * CFG.side,
            w = v3.set(0, 0, 0).addScaledVector(F, -3.9).applyAxisAngle(Y, ang); return { pos: HP.clone().add(w).add(v2.set(0, 1.3 + e * .4, 0)), look: at(HP, [Y, 1.2]), fov: 40 - e * 6 }; },
        // tuyệt kỹ (cũ): máy quay xoay cung tròn quanh Hero trong 0,55s rồi về khung ra đòn
        heroOrbit: () => { const o = D.orbit || { t0: 0, dur: .55, a0: 1.3 }, k = clamp((time - o.t0) / o.dur, 0, 1), e = 1 - Math.pow(1 - k, 2.2), ang = o.a0 * (1 - e) * CFG.side, w = v3.set(0, 0, 0).addScaledVector(F, -3.5).addScaledVector(Lf, 1.9 * CFG.side).applyAxisAngle(Y, ang);
            return { pos: HP.clone().add(w).add(v2.set(0, 1.75 + (1 - e) * .5, 0)), look: at(HP, [F, 1.5], [Y, 1.2]), fov: 34 + (1 - e) * 5 }; },
        // tuyệt kỹ: toàn cảnh Boss + cột sáng từ trời (lùi xa, ngước lên)
        ultView: () => { const k = wide(); return { pos: at(BP, [F, -6.8 * k], [Lf, -2.4 * CFG.side * k], [Y, 2.2]), look: at(BP, [Y, 2.6]), fov: 42 }; },
        // lia sang Boss: cận trung cảnh đón đòn
        bossView: () => { const k = wide(); return { pos: at(BP, [F, -4.9 * k], [Lf, -1.9 * CFG.side * k], [Y, 1.9]), look: at(BP, [Y, 1.2]), fov: 33 }; },
        // Boss tung đòn thường: nhìn Boss từ phía Hero
        bossAtk: () => ({ pos: at(BP, [F, -4.2], [Lf, 2.3 * CFG.side], [Y, 2]), look: at(BP, [F, -.4], [Y, 1.25]), fov: 35 }),
        // Hero trúng đòn: máy quay ở phía Boss nhìn lại Hero
        heroHit: () => ({ pos: at(HP, [F, 3.1], [Lf, -1.5 * CFG.side], [Y, 1.65]), look: at(HP, [Y, 1.05]), fov: 34 }),
        // chiêu đặc biệt: góc thấp cận cảnh Boss
        bossSpecial: () => { const k = wide(); return { pos: at(BP, [F, -4.3 * k], [Lf, 1.5 * CFG.side * k], [Y, .5]), look: at(BP, [Y, 1.45]), fov: 44 }; },
        bossDefeat: () => { const k = wide(); return { pos: at(BP, [F, -4.4 * k], [Lf, -1.7 * CFG.side * k], [Y, 1.5]), look: at(BP, [Y, .85]), fov: 34 }; },
        // ---- cutscene: máy quay trôi chậm (rate thấp), thêm dao động theo thời gian để không bao giờ đứng yên ----
        cineWide: () => { const k = wide(), t = time * .09; return { pos: at(HP, [F, -6.8 * k], [Lf, (3.6 + Math.sin(t) * 1.6) * CFG.side * k], [Y, 3.1 + Math.sin(t * 1.3) * .35]), look: v3.set(0, 1.4, 0), fov: 40 }; },
        cineBoss: () => { const k = wide(), t = time * .12; if (S.ent && D.ent?.id <= 4) return { pos: at(BP, [F, -8.8 * k], [Lf, 2.4 * CFG.side * k], [Y, 2.3]), look: at(BP, [Y, 2.7]), fov: 49 }; return { pos: at(BP, [F, -(3.0 + Math.sin(t) * .25) * k], [Lf, (1.15 + Math.sin(t * .8) * .35) * CFG.side * k], [Y, 1.85 + Math.sin(t * 1.2) * .08]), look: at(BP, [Y, 1.78]), fov: 27 }; },
        cineHero: () => { const k = wide(), t = time * .12; return { pos: at(HP, [F, (2.5 + Math.sin(t) * .2) * k], [Lf, -(.95 + Math.sin(t * .8) * .3) * CFG.side * k], [Y, 1.5 + Math.sin(t * 1.2) * .06]), look: at(HP, [Y, 1.48]), fov: 27 }; },
        // cutscene mở màn 4 nhịp (5.8s): ngắm sân đấu lắp ghép -> tia tím & bia đá (hoặc Bão Sét & Hố Đen Ải 5) -> Boss & khung phép thuật -> Hero đáp đất & Battle View
        entrance: () => {
            const t = clamp(time - D.ent.t0, 0, 5.8);
            const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
            const mix = (a, b, k) => ({ pos: a.pos.clone().lerp(b.pos, k), look: a.look.clone().lerp(b.look, k), fov: lerp(a.fov, b.fov, k) });
            const side = CFG.side * wide(), ph0 = Math.atan2(F.z, F.x);
            const bossLow = { pos: at(BP, [F, -5.8 * wide()], [Lf, 2.45 * side], [Y, 1.55]), look: at(BP, [Lf, -.95 * CFG.side], [Y, 1.95]), fov: 47 };
            const steleView = { pos: at(BP, [F, -6.3 * wide()], [Lf, 2.15 * side], [Y, 1.85]), look: at(BP, [Lf, -1.6 * CFG.side], [Y, 2.35]), fov: 49 };
            if (D.ent.id === 5) {
                const s5Top = { pos: at(BP, [F, -8.5 * wide()], [Lf, -2.4 * side], [Y, 8.0]), look: at(BP, [F, 13], [Y, 6.8]), fov: 46 };
                const s5Island = { pos: at(BP, [F, -10.5 * wide()], [Lf, 3.0 * side], [Y, 5.8]), look: new T.Vector3(0, .7, 0), fov: 52 };
                const summon5 = { pos: at(BP, [F, -7.2 * wide()], [Lf, 2.4 * side], [Y, 4.6]), look: at(BP, [Y, 1.85]), fov: 50 };
                const bhFocus = { pos: at(BP, [F, -6.0 * wide()], [Lf, 2.0 * side], [Y, 2.55]), look: at(BP, [Lf, -.25 * CFG.side], [Y, 1.8]), fov: 46 };
                const heroShot5 = { pos: at(HP, [F, 3.8 * wide()], [Lf, 4.2 * side], [Y, 1.75]), look: at(HP, [Y, lerp(5.8, 1.25, smooth((t - 4.42) / .66))]), fov: 52 };
                if (t < 1.4) return mix(s5Top, s5Island, smooth(t / 1.4));
                if (t < 2.05) return mix(s5Island, summon5, smooth((t - 1.4) / .65));
                if (t < 2.8) return mix(summon5, bhFocus, smooth((t - 2.05) / .75));
                if (t < 3.55) return mix(bhFocus, bossLow, smooth((t - 2.8) / .75));
                if (t < 4.4) return mix(bossLow, steleView, smooth((t - 3.55) / .85));
                if (t < 4.78) return mix(steleView, heroShot5, smooth((t - 4.4) / .38));
                if (t < 5.25) return heroShot5;
                return mix(heroShot5, RIG.battle(), smooth((t - 5.25) / .55));
            }
            const sweep = (u) => {
                const a = ph0 + Math.PI + (-.58 + u * .90) * CFG.side;
                const r = lerp(12.0, 10.6, u) * wide();
                return { pos: new T.Vector3(Math.cos(a) * r, lerp(7.2, 5.6, u), Math.sin(a) * r), look: new T.Vector3(0, .55, 0), fov: lerp(54, 50, u) };
            };
            const summonHigh = { pos: at(BP, [F, -6.4 * wide()], [Lf, 2.3 * side], [Y, 6.2]), look: at(BP, [Y, 1.75]), fov: 49 };
            const steleFocus = { pos: at(BP, [F, -8.8 * wide()], [Lf, 2.4 * side], [Y, 2.3]), look: at(BP, [Y, 2.7]), fov: 49 };
            const heroShot = { pos: at(HP, [F, 3.8 * wide()], [Lf, 4.2 * side], [Y, 1.75]), look: at(HP, [Y, lerp(5.8, 1.25, smooth((t - 4.35) / .72))]), fov: 52 };
            if (t < 1.4) return sweep(smooth(t / 1.4));
            if (t < 2.05) return mix(sweep(1), summonHigh, smooth((t - 1.4) / .65));
            if (t < 2.8) return mix(summonHigh, steleFocus, smooth((t - 2.05) / .75));
            if (t < 3.45) return mix(steleFocus, bossLow, smooth((t - 2.8) / .65));
            if (t < 4.3) return mix(bossLow, steleView, smooth((t - 3.45) / .85));
            if (t < 4.72) return mix(steleView, heroShot, smooth((t - 4.3) / .42));
            if (t < 5.25) return heroShot;
            return mix(heroShot, RIG.battle(), smooth((t - 5.25) / .55));
        },
        cineEnd: () => { const k = wide(), t = time * .1; return { pos: at(BP, [F, -4.6 * k], [Lf, (-1.8 + Math.sin(t) * .5) * CFG.side * k], [Y, 1.4]), look: at(BP, [Y, .7]), fov: 32 }; }
    };
    const goCam = (name, rate) => { D.name = name; D.rate = rate || 3; };
    const shake = (amp, dur) => { D.shakeAmp = amp; D.shakeStart = time; D.shakeEnd = time + dur; };
    const lights = (m) => { lightGoal = m; };
    let impactAge = Infinity, impactDepth = 4.5;
    const placeCam = (dt, snap) => {
        const g = RIG[D.name](), k = snap ? 1 : 1 - Math.exp(-dt * D.rate);
        const sw = (Math.sin(time * .42) * .14), sh = Math.sin(time * .57) * .06, sz = Math.cos(time * .33) * .11;
        v1.copy(g.pos); v1.x += sw; v1.y += sh; v1.z += sz;
        cam.position.lerp(v1, k); D.look.lerp(g.look, k); D.fov = lerp(D.fov, g.fov, k);
        if (time < D.shakeEnd && D.shakeEnd > D.shakeStart) { const q = D.shakeAmp * (1 - (time - D.shakeStart) / (D.shakeEnd - D.shakeStart)); cam.position.x += (rnd() - .5) * q; cam.position.y += (rnd() - .5) * q; cam.position.z += (rnd() - .5) * q; }
        cam.lookAt(D.look);
        const inTime = clamp(impactAge / .1, 0, 1), rebound = (impactAge - .1) / .31;
        const punch = impactAge < .1 ? 1 - Math.pow(1 - inTime, 3)
            : rebound < 1 ? Math.pow(1 - rebound, 2) * Math.cos(rebound * Math.PI * 2.5) : 0;
        const fov = D.fov - impactDepth * punch;
        if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    };

    /* ---- hiệu ứng ---- */
    const burst = (p, n, colors, speed, size, life, up) => {
        n = low ? Math.ceil(n * .4) : n;
        for (let i = 0; i < n; i++) {
            const a = rnd() * Math.PI * 2, e = (rnd() - .35) * 1.6, sp = speed * (.35 + rnd() * .65), c = C(colors[(rnd() * colors.length) | 0]);
            particles.emit(p.x, p.y, p.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + (up || 0), Math.sin(a) * Math.cos(e) * sp, life * (.6 + rnd() * .6), size * (.6 + rnd() * .8), c, 1, 5, 1.6);
        }
    };
    const flashSphere = (p, color, r, dur) => {
        const m = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .5, toneMapped: false }));
        m.position.copy(p); scene.add(m);
        addFx(dur, (k) => { m.scale.setScalar(r * (.2 + k * .75)); m.material.opacity = .5 * (1 - k) * (1 - k); }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
        if (impactAge > .34) {
            hitL.color.set(color); hitL.position.copy(p); hitL.intensity = 4;
            addFx(dur * 1.4, k => { if (impactAge > .34) hitL.intensity = 4 * (1 - k); });
        }
    };
    const ring = (p, color, r1, dur, delay, flatY) => {
        const m = new T.Mesh(new T.RingGeometry(.86, 1, 72), new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false }));
        m.rotation.x = -Math.PI / 2; m.position.set(p.x, flatY == null ? .09 : flatY, p.z); scene.add(m);
        const start = () => addFx(dur, (k) => { m.scale.setScalar(.3 + r1 * k); m.material.opacity = .95 * (1 - k) * (1 - k); }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
        if (delay) later(delay, start); else start();
    };
    const groundRing = (p, color, n, r, speed) => {          // vòng hạt trượt trên sàn
        n = low ? Math.ceil(n * .4) : n;
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; particles.emit(p.x + Math.cos(a) * r, .12, p.z + Math.sin(a) * r, Math.cos(a) * speed, 1 + rnd() * 1.6, Math.sin(a) * speed, .8 + rnd() * .5, .13 + rnd() * .1, C(color), 1, 4, 1.2); }
    };
    // quả cầu / đá ma pháp bay từ a tới b
    const projectile = (from, to, o, done) => {
        const grp = new T.Group(), col = C(o.color), col2 = C(o.color2 || o.color);
        let core;
        if (o.rock) core = new T.Mesh(new T.IcosahedronGeometry(o.r, 0), new T.MeshStandardMaterial({ color: 0x4a4258, emissive: col, emissiveIntensity: 1.1, roughness: .6, flatShading: true }));
        else core = new T.Mesh(new T.SphereGeometry(o.r, 20, 14), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
        glow.scale.setScalar(o.r * 7);
        const glow2 = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: col2, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .8 }));
        glow2.scale.setScalar(o.r * 3.6);
        grp.add(core, glow, glow2); grp.position.copy(from); scene.add(grp);
        const a = from.clone(), b = to.clone(), arc = o.arc == null ? .5 : o.arc, dist = a.distanceTo(b);
        addFx(o.dur, (k) => {
            const e = o.rock ? k : k * k * (3 - 2 * k) * .6 + k * .4;
            grp.position.lerpVectors(a, b, e); grp.position.y += Math.sin(Math.PI * k) * arc;
            if (o.rock) { core.rotation.x += .22; core.rotation.y += .17; }
            glow.scale.setScalar(o.r * (7 + Math.sin(time * 40) * .8));
            for (let i = 0; i < (low ? 1 : 3); i++) particles.emit(grp.position.x + (rnd() - .5) * o.r, grp.position.y + (rnd() - .5) * o.r, grp.position.z + (rnd() - .5) * o.r, (rnd() - .5) * 1.2, (rnd() - .5) * 1.2, (rnd() - .5) * 1.2, .5 + rnd() * .3, o.r * (.5 + rnd() * .6), rnd() < .5 ? col : col2, .9, 0, 2);
        }, () => { scene.remove(grp); core.geometry.dispose(); core.material.dispose(); glow.material.dispose(); glow2.material.dispose(); if (done) done(); });
        return dist;
    };
    // khiên Hộ thể bán cầu quanh Hero
    const shieldMat = (side) => new T.ShaderMaterial({
        uniforms: { uO: { value: 0 }, uC: { value: new T.Color(0x38BDF8) } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: side == null ? T.DoubleSide : side,
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uO; uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uC * (0.55 + f * 1.6), (0.10 + f * 0.9) * uO); }'
    });
    const shield = (p, color) => {
        const g = new T.Mesh(new T.SphereGeometry(1.35, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shieldMat());
        g.material.uniforms.uC.value.set(color); g.position.set(p.x, 0, p.z); scene.add(g);
        const w = new T.Mesh(new T.SphereGeometry(1.36, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
        w.position.copy(g.position); scene.add(w);
        addFx(1.05, (k) => { const o = k < .15 ? k / .15 : Math.pow(1 - (k - .15) / .85, 1.4), fl = .85 + Math.sin(k * 60) * .15; g.material.uniforms.uO.value = o * fl; w.material.opacity = o * .5; g.scale.setScalar(.82 + k * .22); w.scale.copy(g.scale); },
            () => { scene.remove(g, w); g.geometry.dispose(); g.material.dispose(); w.geometry.dispose(); w.material.dispose(); });
    };
    // cột sáng vàng khi hạ gục Boss
    const column = (p, dur, tint) => {
        dur = dur || 4.2;
        const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
        gr.addColorStop(0, 'rgba(255,200,90,0)'); gr.addColorStop(.4, 'rgba(255,205,100,.45)'); gr.addColorStop(1, 'rgba(255,225,140,.9)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
        const tex = new T.CanvasTexture(c);
        const m = new T.Mesh(new T.CylinderGeometry(.5, .8, 11, 24, 1, true), new T.MeshBasicMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false }));
        m.position.set(p.x, 5.4, p.z); scene.add(m);
        if (tint) m.material.color.set(tint);
        addFx(dur, (k, dt) => {
            const o = k < .12 ? k / .12 : k > .75 ? (1 - k) / .25 : 1;
            m.material.opacity = o * .5; m.scale.set(1 + Math.sin(time * 6) * .06, 1, 1 + Math.sin(time * 6) * .06); m.rotation.y += dt * 1.5;
            if (o > .3) for (let i = 0; i < (low ? 1 : 4); i++) { const a = rnd() * Math.PI * 2, r = rnd() * .9; particles.emit(p.x + Math.cos(a) * r, .1, p.z + Math.sin(a) * r, 0, 2.5 + rnd() * 3.5, 0, 1.4 + rnd(), .1 + rnd() * .12, C(rnd() < .6 ? '#FFD77A' : '#ffffff'), 1, -.4, .3); }
        }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); tex.dispose(); });
        flashSphere(at(p, [Y, 1.2]), 0xFFD77A, 1.8, .6);
        ring(p, 0xFFD77A, 9, 1.4, 0); ring(p, 0xFFFFFF, 6, 1.1, .25);
    };
    /* ================= CHIÊU THỨC 3D ================= */
    const glowSprite = (color, sc, x, y, z, op) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: op == null ? .8 : op, fog: false })); sp.scale.setScalar(sc); sp.position.set(x, y, z); scene.add(sp); return sp; };
    // vòng ma pháp: mở ra (0.35 đầu) → xoay → tan; flat = nằm ngang (trên không), ngược lại vuông góc hướng tới `face`
    const magicCircle = (pos, face, color, r, dur, flat, follow) => {
        const hex = '#' + C(color).getHexString();
        const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: circTex(hex), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false, fog: false }));
        m.position.copy(pos); scene.add(m);
        if (flat) m.rotation.x = -Math.PI / 2; else if (face) m.lookAt(face);
        const q0 = m.quaternion.clone(), qz = new T.Quaternion(), ax = new T.Vector3(0, 0, 1);
        addFx(dur, (k) => {
            const o = k < .3 ? k / .3 : k > .8 ? (1 - k) / .2 : 1, s = r * (k < .3 ? 1 - Math.pow(1 - k / .3, 3) : 1 + (k - .3) * .12);
            m.scale.setScalar(Math.max(.01, s)); m.material.opacity = o * .95;
            qz.setFromAxisAngle(ax, k * 5); m.quaternion.copy(q0).multiply(qz);
            if (follow) follow(m);
            if (!low && rnd() < .5) { const a = rnd() * Math.PI * 2; v3.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyQuaternion(q0).add(m.position); particles.emit(v3.x, v3.y, v3.z, 0, .4, 0, .5, .07, C(color), .9, 0, 1); }
        }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
        return m;
    };
    // n tia sao băng xoắn ốc từ a tới b; done() sau khi tia cuối trúng; onHit(i, p) mỗi tia
    const helixShots = (a, b, o, done) => {
        const n = o.n || 3, dir = new T.Vector3().subVectors(b, a), len = dir.length(); dir.normalize();
        const u = new T.Vector3().crossVectors(dir, Y).normalize(), w = new T.Vector3().crossVectors(dir, u).normalize();
        let hits = 0;
        for (let i = 0; i < n; i++) {
            later(i * (o.gap == null ? .09 : o.gap), () => {
                const g = new T.Group(), c1 = C(i % 2 ? o.color2 : o.color), c2 = C(i % 2 ? o.color : o.color2);
                const core = new T.Mesh(new T.SphereGeometry(o.r, 14, 10), new T.MeshBasicMaterial({ color: o.dark ? 0x1a0828 : 0xffffff, toneMapped: false }));
                const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: c1, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
                glow.scale.setScalar(o.r * 8); g.add(core, glow); scene.add(g);
                const ph = i / n * Math.PI * 2, turns = o.turns || 2.2;
                addFx(o.dur, (k) => {
                    const e = k * k * (3 - 2 * k) * .55 + k * .45, rad = o.rad * Math.sin(Math.PI * Math.min(1, k * 1.05)) * (1 - k * .35), ang = ph + k * turns * Math.PI * 2;
                    g.position.copy(a).addScaledVector(dir, len * e).addScaledVector(u, Math.cos(ang) * rad).addScaledVector(w, Math.sin(ang) * rad);
                    for (let j = 0; j < (low ? 1 : 3); j++) particles.emit(g.position.x, g.position.y, g.position.z, (rnd() - .5), (rnd() - .5), (rnd() - .5), .45 + rnd() * .25, o.r * (.8 + rnd() * .9), rnd() < .5 ? c1 : c2, .9, 0, 2);
                }, () => {
                    const p = g.position.clone(); scene.remove(g); core.geometry.dispose(); core.material.dispose(); glow.material.dispose();
                    burst(p, 16, [o.color, o.color2, '#ffffff'], 3.2, .1, .55, 1); flashSphere(p, o.color, .9, .25);
                    if (++hits === n && done) done(p);
                });
            });
        }
    };
    // mảnh vỡ 3D (đá / pha lê) bay theo trọng lực
    const shardGeo = new T.TetrahedronGeometry(1, 0), rockGeo = new T.DodecahedronGeometry(1, 0);
    const debris = (p, n, o) => {
        n = low ? Math.ceil(n * .45) : n;
        for (let i = 0; i < n; i++) {
            const m = new T.Mesh(o.rock ? rockGeo : shardGeo, o.mat || new T.MeshStandardMaterial({ color: o.color, emissive: o.emissive == null ? o.color : o.emissive, emissiveIntensity: o.ei == null ? .6 : o.ei, roughness: .5, metalness: .2, flatShading: true, side: T.DoubleSide }));
            const s = (o.size || .12) * (.5 + rnd() * 1), a = rnd() * Math.PI * 2, e = rnd() * .9, sp = (o.speed || 4) * (.4 + rnd() * .8);
            m.scale.set(s, s * (.5 + rnd()), s); m.position.copy(p); scene.add(m);
            const vx = Math.cos(a) * Math.cos(e) * sp + (o.dir ? o.dir.x * 2 : 0), vy = Math.sin(e) * sp + 2.5, vz = Math.sin(a) * Math.cos(e) * sp + (o.dir ? o.dir.z * 2 : 0), rx = (rnd() - .5) * 12, rz = (rnd() - .5) * 12;
            let vv = vy; const life = 1.1 + rnd() * .6;
            addFx(life, (k, dt) => {
                m.position.x += vx * dt * (1 - k * .5); m.position.z += vz * dt * (1 - k * .5); vv -= 9.8 * dt; m.position.y += vv * dt; if (m.position.y < .05) { m.position.y = .05; vv = Math.abs(vv) * .3; }
                m.rotation.x += rx * dt; m.rotation.z += rz * dt; m.scale.multiplyScalar(k > .7 ? .93 : 1);
            }, () => { scene.remove(m); if (!o.mat) { m.material.dispose(); } });
        }
    };
    const invertFlash = (dur) => {            // nháy đảo màu toàn khung (mix-blend-mode: difference)
        const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;z-index:3;background:#fff;mix-blend-mode:difference;pointer-events:none';
        sceneEl.appendChild(d); setTimeout(() => d.remove(), dur * 1000);
    };
    const lightning = (top, bottom, color, thick) => {          // tia sét phân nhánh: đường gấp khúc + hạt phát sáng dọc đường
        const pts = [top.clone()], n = 9, d = new T.Vector3().subVectors(bottom, top);
        for (let i = 1; i < n; i++) { const p = top.clone().addScaledVector(d, i / n); p.x += (rnd() - .5) * 1.1; p.z += (rnd() - .5) * 1.1; pts.push(p); }
        pts.push(bottom.clone());
        const segs = [pts];
        for (let b = 0; b < 2; b++) { const s = pts[2 + ((rnd() * 4) | 0)], br = [s.clone()]; for (let i = 1; i <= 4; i++) { const q = br[i - 1].clone(); q.x += (rnd() - .5) * 1.2; q.y -= .9 + rnd() * .7; q.z += (rnd() - .5) * 1.2; br.push(q); } segs.push(br); }
        const lines = segs.map((sg) => { const l = new T.Line(new T.BufferGeometry().setFromPoints(sg), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); scene.add(l); return l; });
        const glowL = segs.map((sg) => { for (let i = 0; i < sg.length - 1; i++) for (let k = 0; k < (low ? 2 : 6); k++) { const q = sg[i].clone().lerp(sg[i + 1], k / 6); particles.emit(q.x, q.y, q.z, (rnd() - .5) * .6, (rnd() - .5) * .6, (rnd() - .5) * .6, .22 + rnd() * .12, thick * (.8 + rnd() * .6), C(rnd() < .5 ? color : '#ffffff'), 1, 0, 2); } });
        addFx(.28, (k) => lines.forEach((l) => { l.material.opacity = (1 - k) * (rnd() < .3 ? .4 : 1); }), () => lines.forEach((l) => { scene.remove(l); l.geometry.dispose(); l.material.dispose(); }));
        flashSphere(bottom, color, 1.4, .3);
    };
    const symTex = {};
    const symSprite = (s, color) => {
        const key = s + color; if (!symTex[key]) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 16; g.font = '700 82px "Playfair Display","Cambria Math","Segoe UI Symbol",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 64, 68); symTex[key] = new T.CanvasTexture(c); }
        return new T.Sprite(new T.SpriteMaterial({ map: symTex[key], transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    };

    // ---- chiêu đánh thường của Boss (từ `from` tới `to`; hit(p) khi trúng) ----
    const BOSS_BASIC = {
        1(from, to, hit) {            // tảng đá cổ ngữ bốc lửa bay vòng cung, vỡ mảnh
            projectile(from, to, { color: 0xFF7A1A, color2: 0xFFD27A, r: .3, dur: .62, arc: 1.1, rock: true }, () => {
                const p = hero.chest(new T.Vector3()); flashSphere(p, 0xFF9A3A, 1.3, .3); burst(p, 36, ['#FF7A1A', '#FFD27A', '#6b5b7b'], 4.4, .14, .8, 1.2);
                debris(p, 14, { rock: true, color: 0x4a4258, emissive: 0xFF6A1A, ei: .7, size: .14, speed: 4.2 }); shake(.2, .35); hit(p);
            });
        },
        2(from, to, hit) {            // 3 cầu hắc ám tím xoắn ốc
            helixShots(from, to, { n: 3, color: 0xA855F7, color2: 0x4a1a7a, r: .17, rad: .55, dur: .6, dark: true, gap: .1 }, (p) => { shake(.2, .35); ring(BP.clone().lerp(HP, .9), 0xA855F7, 3, .6, 0); hit(p); });
        },
        3(from, to, hit) {            // vệt chém trăng khuyết bạc-cyan
            const sh = new T.Shape(), a = 1.15, cx = -.5, R2 = Math.sqrt(Math.pow(Math.cos(a) - cx, 2) + Math.pow(Math.sin(a), 2)), a2 = Math.atan2(Math.sin(a), Math.cos(a) - cx);
            sh.absarc(0, 0, 1, -a, a, false); sh.absarc(cx, 0, R2, a2, -a2, true);
            const geo = new T.ShapeGeometry(sh, 24), mk = (c, op, s) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false })); m.scale.setScalar(s); return m; };
            const g = new T.Group(), m1 = mk(0xE8F6FF, .95, 1), m2 = mk(0x38E8FF, .55, 1.25); g.add(m1, m2); g.position.copy(from); scene.add(g);
            const inner = new T.Group(); g.add(inner); inner.add(m1, m2); inner.rotation.set(0, 0, .55); inner.rotation.order = 'ZYX'; m1.rotation.y = m2.rotation.y = 0;
            g.lookAt(to); inner.rotation.y = Math.PI / 2 * 0; inner.rotation.z = .55; m1.rotation.z = -Math.PI / 2; m2.rotation.z = -Math.PI / 2;
            const d = new T.Vector3().subVectors(to, from);
            addFx(.5, (k) => { const e = k * k * (3 - 2 * k); g.position.copy(from).addScaledVector(d, e); const s = 1.1 + k * 1.5; g.scale.set(s, s, s); m1.material.opacity = .95 * (k > .8 ? (1 - k) / .2 : 1); m2.material.opacity = .55 * (k > .8 ? (1 - k) / .2 : 1);
                for (let i = 0; i < (low ? 1 : 3); i++) { const q = (rnd() - .5) * 2.1; v3.set(0, Math.cos(q + .55) * s * .9, Math.sin(q) * s * .5).applyQuaternion(g.quaternion).add(g.position); particles.emit(v3.x, v3.y, v3.z, 0, .2, 0, .35, .09, C(rnd() < .5 ? '#E8F6FF' : '#38E8FF'), .9, 0, 2); } },
                () => { const p = hero.chest(new T.Vector3()); scene.remove(g); geo.dispose(); m1.material.dispose(); m2.material.dispose(); flashSphere(p, 0x9be8ff, 1.5, .3); burst(p, 34, ['#E8F6FF', '#38E8FF', '#ffffff'], 5, .1, .6, 1); ring(HP, 0x38E8FF, 3.4, .6, 0); shake(.22, .35); hit(p); });
        },
        4(from, to, hit) {            // luồng lửa cam-đồng
            const head = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xFF7A1A, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); head.scale.setScalar(1.2); scene.add(head);
            const d = new T.Vector3().subVectors(to, from);
            addFx(.62, (k, dt) => { head.position.copy(from).addScaledVector(d, k); head.position.y += Math.sin(k * Math.PI) * .25; head.scale.setScalar(1 + Math.sin(time * 40) * .15 + k * .6);
                for (let i = 0; i < (low ? 3 : 10); i++) particles.emit(head.position.x + (rnd() - .5) * .3, head.position.y + (rnd() - .5) * .3, head.position.z + (rnd() - .5) * .3, d.x * .15 + (rnd() - .5) * 1.4, (rnd() - .3) * 1.2, d.z * .15 + (rnd() - .5) * 1.4, .45 + rnd() * .35, .2 + rnd() * .16, C(['#FF7A1A', '#C8743A', '#FFD27A'][(rnd() * 3) | 0]), .95, -.4, 1.2); },
                () => { scene.remove(head); head.material.dispose(); const p = hero.chest(new T.Vector3()); flashSphere(p, 0xFF8A2A, 1.7, .35); burst(p, 56, ['#FF7A1A', '#FFD27A', '#C8743A'], 5, .17, .9, 1.4); ring(HP, 0xFF7A1A, 3.6, .6, 0); shake(.22, .35); hit(p); });
        },
        5(from, to, hit) {            // chùm laser hắc ám tím-đen
            const ch = glowSprite(0xB36CFF, .2, from.x, from.y, from.z, .9); let live = true;
            addFx(.38, (k) => { ch.scale.setScalar(.2 + k * 1.6); boss.handPos(ch.position); if (!low) particles.emit(from.x + (rnd() - .5), from.y + (rnd() - .5), from.z + (rnd() - .5), 0, 0, 0, .3, .09, C('#B36CFF'), 1, 0, 0); }, () => {
                scene.remove(ch); ch.material.dispose();
                const dir = new T.Vector3().subVectors(to, from), len = dir.length(); dir.normalize();
                const q = new T.Quaternion().setFromUnitVectors(Y, dir), mid = from.clone().addScaledVector(dir, len / 2);
                const mkB = (r, col, op, blend) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 14, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: blend, depthWrite: false, toneMapped: false, fog: false })); m.position.copy(mid); m.quaternion.copy(q); scene.add(m); return m; };
                const b1 = mkB(.26, 0xB36CFF, .55, T.AdditiveBlending), b2 = mkB(.1, 0x14061f, .95, T.NormalBlending), b3 = mkB(.04, 0xffffff, .9, T.AdditiveBlending);
                const p = hero.chest(new T.Vector3()); flashSphere(p, 0xB36CFF, 1.6, .35); burst(p, 50, ['#B36CFF', '#14061f', '#ffffff'], 5.5, .13, .8, 1); ring(HP, 0xB36CFF, 3.6, .6, 0); shake(.28, .45);
                later(.1, () => safe(() => hit(p)));
                addFx(.45, (k) => { const w = 1 - k * k; b1.scale.set(w, 1, w); b2.scale.set(w, 1, w); b3.scale.set(w, 1, w); if (!low) for (let i = 0; i < 3; i++) particles.emit(to.x + (rnd() - .5) * .6, to.y + (rnd() - .5) * .8, to.z + (rnd() - .5) * .6, (rnd() - .5) * 3, rnd() * 2, (rnd() - .5) * 3, .4, .1, C(rnd() < .5 ? '#B36CFF' : '#ffffff'), 1, 3, 1); },
                    () => { [b1, b2, b3].forEach((m) => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); });
            });
        }
    };

    // ---- chiêu độc quyền của Boss: hit() khi chạm Hero ----
    const BOSS_SPECIAL = {
        1(hit) {                      // dậm đất: 3 sóng xung kích hổ phách + 8 mũi đá nhọn trồi liên tiếp tới Hero
            const amber = 0xFFB347; const dist = BP.distanceTo(HP);
            ring(BP, amber, 6, 1.0, 0); ring(BP, 0xffffff, 8, 1.1, .16); ring(BP, amber, 11, 1.2, .34);
            groundRing(BP, '#FFB347', 50, .8, 6.5); shake(.45, .8); flashSphere(at(BP, [Y, .3]), amber, 1.8, .35);
            debris(at(BP, [Y, .2]), 12, { rock: true, color: 0x4a4258, emissive: 0xFF8A2A, ei: .5, size: .12, speed: 4 });
            const spikeGeo = new T.ConeGeometry(.3, 1.5, 6), spikeMat = new T.MeshStandardMaterial({ color: 0x5b4a40, emissive: 0xFF8A2A, emissiveIntensity: .5, roughness: .7, flatShading: true });
            const N8 = 8, gap = .075; let gone = 0;
            for (let i = 0; i < N8; i++) {
                const kk = (i + 1) / N8, p = BP.clone().lerp(HP, kk * .94 + .02); p.y = 0; p.x += (rnd() - .5) * .5; p.z += (rnd() - .5) * .5;
                later(.25 + i * gap, () => {
                    const sp = new T.Mesh(spikeGeo, spikeMat); sp.castShadow = true; sp.position.set(p.x, -.8, p.z); sp.rotation.set((rnd() - .5) * .5, rnd() * 3, (rnd() - .5) * .5); scene.add(sp);
                    const sc = .8 + kk * .55; groundRing(p, '#FFB347', 8, .3, 2.4); burst(p, 8, ['#FFB347', '#6b5b7b'], 2.4, .1, .5, 1);
                    addFx(.8, (k) => { const up = k < .25 ? k / .25 : k > .7 ? 1 - (k - .7) / .3 : 1; sp.position.y = -.8 + up * 1.35 * sc; sp.scale.setScalar(sc); }, () => { scene.remove(sp); if (++gone === N8) { spikeGeo.dispose(); spikeMat.dispose(); } });
                    if (i === N8 - 1) { later(.05, () => { flashSphere(hero.chest(new T.Vector3()), amber, 1.6, .3); shake(.35, .5); safe(hit); }); }
                });
            }
            return .25 + N8 * gap + .5;
        },
        2(hit) {                      // lốc xoáy phiến ký tự + sét tím phân nhánh từ trời
            const syms = ['x²', 'x³', '+', '−', '×', '='], cols = ['#C48BFF', '#E7BE62'], list = [];
            for (let i = 0; i < (low ? 8 : 16); i++) { const s = symSprite(syms[i % syms.length], cols[i % 2]); s.scale.setScalar(.7 + rnd() * .3); s.position.copy(HP); scene.add(s); list.push({ s, a: rnd() * 6.28, r: .5 + rnd() * 1.1, h: rnd() * 2.6, sp: 4 + rnd() * 3 }); }
            ring(HP, 0xA855F7, 4, 1.2, 0); groundRing(HP, '#C48BFF', 30, .5, 2.2);
            addFx(1.7, (k, dt) => { const g = Math.min(1, k * 3) * (k > .85 ? (1 - k) / .15 : 1); list.forEach((q, i) => { q.a += dt * q.sp; const r = q.r * (.5 + k * .9); q.s.position.set(HP.x + Math.cos(q.a) * r, .3 + ((q.h + k * 2.4) % 3.2), HP.z + Math.sin(q.a) * r); q.s.material.opacity = g; });
                if (!low) particles.emit(HP.x + (rnd() - .5) * 1.4, .2, HP.z + (rnd() - .5) * 1.4, 0, 3 + rnd() * 2, 0, .8, .1, C('#A855F7'), .8, 0, 1); }, () => list.forEach((q) => { scene.remove(q.s); q.s.material.dispose(); }));
            [.55, .85, 1.15].forEach((t, i) => later(t, () => { const x = HP.x + (i - 1) * 1.1 + (rnd() - .5) * .5, z = HP.z + (rnd() - .5) * 1.4; lightning(new T.Vector3(x + (rnd() - .5) * 2, 9.5, z), new T.Vector3(x, .15, z), '#B36CFF', .22); shake(.25, .3); burst(new T.Vector3(x, .3, z), 14, ['#B36CFF', '#ffffff'], 3.5, .1, .5, 1); if (i === 1) safe(hit); }));
            return 1.75;
        },
        3(hit) {                      // gương lục giác khổng lồ vỡ tung thành mảnh pha lê 3D + nháy đảo màu
            const mid = BP.clone().lerp(HP, .5); const grp = new T.Group(); grp.position.set(mid.x, 2.3, mid.z); grp.lookAt(HP.x, 2.3, HP.z); scene.add(grp);
            const tex = mkMirrorTex();
            const face = new T.Mesh(new T.CircleGeometry(2, 6), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: .95, side: T.DoubleSide, toneMapped: false, fog: false }));
            const frame = new T.Mesh(new T.RingGeometry(2, 2.22, 6), new T.MeshBasicMaterial({ color: 0xE8F6FF, side: T.DoubleSide, toneMapped: false, fog: false }));
            const halo = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x38E8FF, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .8, fog: false })); halo.scale.setScalar(9);
            grp.add(face, frame, halo); grp.scale.setScalar(.01);
            addFx(.55, (k) => { const e = k < .7 ? 1.12 * (1 - Math.pow(1 - k / .7, 3)) : 1.12 - (k - .7) / .3 * .12; grp.scale.setScalar(Math.max(.01, e)); face.rotation.z = k * .3; frame.rotation.z = k * .3; });
            later(.62, () => {
                const c = grp.position.clone(); scene.remove(grp); face.geometry.dispose(); face.material.dispose(); frame.geometry.dispose(); frame.material.dispose(); halo.material.dispose();
                invertFlash(.2); shake(.5, .6); flashSphere(c, 0xE8F6FF, 3.2, .4); ring(BP.clone().lerp(HP, .5), 0x38E8FF, 7, .8, 0);
                const dir = new T.Vector3().subVectors(HP, BP).setY(0).normalize();
                debris(c, low ? 14 : 34, { color: 0xcfeeff, emissive: 0x38E8FF, ei: .5, size: .26, speed: 6.2, dir });
                burst(c, 80, ['#E8F6FF', '#38E8FF', '#ffffff'], 7, .13, 1, 1);
                later(.12, () => { flashSphere(hero.chest(new T.Vector3()), 0x9be8ff, 1.6, .3); shake(.3, .4); safe(hit); });
            });
            return .95;
        },
        4(hit) {                      // cầu dung nham tách thành 5 tia cầu lửa nổ liên hoàn
            const o = at(BP, [Y, 1.5]); const ball = new T.Group(), core = new T.Mesh(new T.SphereGeometry(.5, 20, 14), new T.MeshBasicMaterial({ color: 0xFF6A1A, toneMapped: false })), gl = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xFF7A1A, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
            gl.scale.setScalar(3.4); ball.add(core, gl); ball.position.copy(o); scene.add(ball);
            addFx(.55, (k) => { ball.position.set(o.x, o.y + k * 1.9, o.z); ball.scale.setScalar(.4 + k * 1.1); if (!low) particles.emit(ball.position.x + (rnd() - .5), ball.position.y + (rnd() - .5), ball.position.z + (rnd() - .5), 0, 1, 0, .5, .16, C('#FF7A1A'), .9, -.3, 1); });
            later(.6, () => {
                const top = ball.position.clone(); scene.remove(ball); core.geometry.dispose(); core.material.dispose(); gl.material.dispose(); flashSphere(top, 0xFF8A2A, 1.8, .3);
                const offs = [[0, 0], [-1.7, -.9], [1.7, .9], [-.9, 1.7], [.9, -1.7]];
                offs.forEach((of, i) => later(i * .13, () => {
                    const tgt = new T.Vector3(HP.x + of[0] * .8 + Lf.x * of[1] * .5, .3, HP.z + of[0] * .5 + Lf.z * of[1] * .5);
                    projectile(top, tgt, { color: 0xFF7A1A, color2: 0xFFD27A, r: .25, dur: .45, arc: .8 }, () => {
                        flashSphere(tgt, 0xFF8A2A, 1.5, .3); burst(tgt, 34, ['#FF7A1A', '#FFD27A', '#C8743A'], 5, .15, .8, 1.4); ring(tgt, 0xFF7A1A, 2.8, .55, 0); groundRing(tgt, '#FF7A1A', 14, .3, 3);
                        shake(.16 + i * .03, .3); if (i === 2) safe(hit);
                    });
                }));
            });
            return 1.7;
        },
        5(hit) {                      // tối sân đấu → Hố Đen Nhật Thực hút hạt sáng vào tâm rồi nổ tung
            lights(.1);
            const c = HP.clone().addScaledVector(F, 3.4); c.y = 2.4;
            const grp = new T.Group(); grp.position.copy(c); scene.add(grp);
            const sph = new T.Mesh(new T.SphereGeometry(.7, 24, 16), new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false }));
            const disk = new T.Mesh(new T.RingGeometry(1.0, 2.4, 64), new T.MeshBasicMaterial({ map: mkDiskTex(), color: 0xc8c8c8, transparent: true, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
            const rg = new T.Mesh(new T.TorusGeometry(.95, .05, 8, 64), new T.MeshBasicMaterial({ color: 0xFFD27A, toneMapped: false, fog: false }));
            const tilt = new T.Group(); tilt.rotation.order = 'ZYX'; tilt.rotation.set(0, Math.PI / 2, .85); tilt.add(disk, rg);      // đĩa hút nghiêng, quay nhìn rõ từ phía máy quay
            const cor = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xB36CFF, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .8, fog: false })); cor.scale.setScalar(6);
            grp.add(cor, tilt, sph); grp.scale.setScalar(.01);
            addFx(1.45, (k, dt) => {
                const g = k < .25 ? k / .25 : 1; grp.scale.setScalar(Math.max(.01, g * (k > .9 ? 1 + (k - .9) * 5 : 1))); disk.rotation.z += dt * 3; cor.material.opacity = .6 + Math.sin(time * 12) * .2;
                const n = low ? 3 : 12; for (let i = 0; i < n; i++) { const a = rnd() * 6.28, e = (rnd() - .5) * 2, R = 4.5 + rnd() * 2, life = .7 + rnd() * .4; const px = c.x + Math.cos(a) * Math.cos(e) * R, py = c.y + Math.sin(e) * R * .8, pz = c.z + Math.sin(a) * Math.cos(e) * R;
                    particles.emit(px, py, pz, (c.x - px) / life + Math.sin(a) * 1.5, (c.y - py) / life, (c.z - pz) / life - Math.cos(a) * 1.5, life, .13 + rnd() * .1, C(rnd() < .5 ? '#FFD27A' : '#CDA8FF'), 1, 0, 0); }
            }, () => { scene.remove(grp); [sph, disk, rg].forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); cor.material.dispose(); });
            later(1.5, () => {
                lights(.85); flashSphere(c, 0xE8D4FF, 4.2, .5); flashSphere(c, 0xFFD27A, 2.6, .35); shake(.65, .8);
                ring(c, 0xB36CFF, 11, 1.1, 0, .12); ring(c, 0xFFD27A, 8, 1, .15, .12); ring(c, 0xffffff, 6, .9, .3, .12);
                burst(c, 150, ['#FFD27A', '#B36CFF', '#ffffff'], 9, .15, 1.3, 1); groundRing(new T.Vector3(c.x, 0, c.z), '#B36CFF', 60, .6, 8);
                later(.12, () => { flashSphere(hero.chest(new T.Vector3()), 0xB36CFF, 1.8, .3); safe(hit); });
            });
            return 1.9;
        }
    };
    let mirrorTexC = null, diskTexC = null;          // (Phiên 8) cache dùng chung, giải phóng khi destroy
    function mkMirrorTex() {
        if (mirrorTexC) return mirrorTexC;
        const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 256, 256);
        gr.addColorStop(0, '#dff6ff'); gr.addColorStop(.35, '#7ad8f0'); gr.addColorStop(.55, '#f4fbff'); gr.addColorStop(1, '#3fa8d0'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(rnd() * 256, rnd() * 256); g.lineTo(rnd() * 256, rnd() * 256); g.stroke(); }
        const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return (mirrorTexC = t);
    }
    function mkDiskTex() {
        if (diskTexC) return diskTexC;
        const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 56, 128, 128, 128);
        gr.addColorStop(0, 'rgba(255,230,160,1)'); gr.addColorStop(.35, 'rgba(255,170,70,.85)'); gr.addColorStop(.7, 'rgba(160,80,255,.55)'); gr.addColorStop(1, 'rgba(80,20,160,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
        return (diskTexC = new T.CanvasTexture(c));
    }

    const buildBossShield = (stageId) => {
        const root = new T.Group(), parts = [], materials = [], links = [];
        root.name = 'boss-shield-' + stageId;
        const colors = [0, 0x4af4dc, 0xb67bff, 0xffd477, 0xff6b22, 0xff2547];
        const color = colors[stageId];
        const add = (parent, geo, mat, opacity = 1) => {
            mat.transparent = true;
            mat.depthWrite = opacity === 1;
            mat.toneMapped = false;
            materials.push({ mat, opacity });
            const m = new T.Mesh(geo, mat);
            parent.add(m);
            return m;
        };
        const glow = (hex) => new T.MeshBasicMaterial({ color: hex, side: T.DoubleSide, blending: T.AdditiveBlending });
        const solid = (hex, emission) => new T.MeshStandardMaterial({ color: hex, emissive: emission, emissiveIntensity: .55, roughness: .52, flatShading: true });
        const part = () => {
            const g = new T.Group();
            root.add(g);
            parts.push(g);
            return g;
        };
        const band = (g, radius, thickness, hex) => add(g, new T.TorusGeometry(radius, thickness, 8, 56), glow(hex), .82);
        const sigil = (g, radius, hex, mode, opacity) => add(g, new T.PlaneGeometry(radius, radius),
            new T.MeshBasicMaterial({ map: runeTexture(hex, mode, stageId), side: T.DoubleSide, blending: T.AdditiveBlending }), opacity);
        if (stageId === 1) {
            const iceMat = (c, e, r) => Object.assign(solid(c, e), { roughness: r, emissiveIntensity: .65 });
            for (let i = 0; i < 6; i++) {
                const g = part();
                add(g, new T.CylinderGeometry(.065, .10, .72, 5), iceMat(0x38d8f0, 0x1694b8, .25), .45);
                add(g, new T.ConeGeometry(.065, .28, 5), iceMat(0x64ecff, 0x1aa8cc, .22), .45).position.y = .50;
                const tip = add(g, new T.ConeGeometry(.10, .22, 5), iceMat(0x279ec4, 0x127a9e, .25), .45);
                tip.rotation.z = Math.PI; tip.position.y = -.47;
            }
        } else if (stageId === 2) {
            for (let i = 0; i < 3; i++) {
                const g = part(), radius = 1.54 + i * .17;
                band(g, radius, .024, i === 1 ? 0xe3dcff : color);
                sigil(g, radius * 2.65, i === 1 ? '#EBE1FF' : '#C286FF', 'outer', .74);
            }
        } else if (stageId === 3) {
            const g = part();
            add(g, new T.CircleGeometry(1.16, 6), glow(color), .18);
            band(g, .98, .024, 0xd6edff);
            sigil(g, 2.8, '#FFE6A2', 'inner', .8);
            const vertices = Array.from({ length: 6 }, (_, i) => new T.Vector3(Math.cos(i * Math.PI / 3) * 1.16, Math.sin(i * Math.PI / 3) * 1.16, .03));
            vertices.forEach((v, i) => {
                const end = vertices[(i + 1) % 6];
                const edge = add(g, new T.CylinderGeometry(.035, .035, v.distanceTo(end), 6), solid(0xffe4a7, color));
                edge.position.copy(v).lerp(end, .5);
                edge.quaternion.setFromUnitVectors(Y, end.clone().sub(v).normalize());
            });
        } else if (stageId === 4) {
            for (let i = 0; i < 5; i++) {
                const g = part();
                const mineral = solid(0x100909, 0x120400);
                mineral.color.setRGB(.032, .018, .014);
                mineral.emissive.setRGB(.07, .014, .003);
                mineral.bumpMap = env.floorMat.bumpMap;
                mineral.bumpScale = .12;
                const rock = add(g, new T.DodecahedronGeometry(.41, 0), mineral);
                rock.scale.set(1, 1.35, .79);
                const seams = new T.LineSegments(new T.EdgesGeometry(rock.geometry), new T.LineBasicMaterial({ color: 0xff4115, transparent: true, toneMapped: false }));
                rock.add(seams); materials.push({ mat: seams.material, opacity: .81 });
                const flame = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color, blending: T.AdditiveBlending, depthWrite: false }));
                flame.position.y = .31; flame.scale.set(1.1, 1.8, 1); g.add(flame);
                materials.push({ mat: flame.material, opacity: .42 });
                links.push(add(root, new T.CylinderGeometry(.016, .026, 1, 6), glow(0xff4115), .46));
            }
        } else {
            for (let i = 0; i < 2; i++) {
                const g = part(), radius = 1.56 + .29 * i;
                band(g, radius, .04, i ? 0xffc54d : color);
                sigil(g, radius * 2.45, i ? '#FFCB61' : '#FF2855', 'outer', .42);
                for (let j = 0; j < 9; j++) {
                    const a = (j + .5 * i) * Math.PI * 2 / 9;
                    const spike = add(g, new T.ConeGeometry(.13, .56, 4), solid(0x27101d, i ? 0x914210 : 0x920624));
                    spike.position.set(Math.cos(a) * (radius + .19), Math.sin(a) * (radius + .19), 0);
                    spike.rotation.z = a - Math.PI / 2;
                }
            }
        }
        const delta = new T.Vector3();
        const fissures = Array.from({ length: 3 }, (_, i) => {
            const plate = stageId === 3, ringShield = stageId === 2 || stageId === 5;
            const x = plate ? (i - 1) * .41 : 0, y = ringShield ? 1.38 - i * .08 : stageId === 1 ? .12 - i * .05 : .44 - i * .08;
            const z = plate || ringShield ? .065 : stageId === 4 ? .42 : stageId === 1 ? .14 : .31;
            const path = [[0, .21], [-.07, .08], [.035, -.016], [-.06, -.12], [.12, -.24]];
            const fissure = new T.Line(new T.BufferGeometry().setFromPoints(path.map(([dx, dy]) => new T.Vector3(x + dx, y + dy, z))),
                new T.LineBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
            fissure.visible = false;
            parts[i % parts.length].add(fissure);
            return fissure;
        });
        const pose = (t, crack) => {
            fissures.forEach((fissure, i) => { fissure.visible = i < crack; fissure.material.opacity = .62 + .25 * Math.sin(t * 14 + i); });
            parts.forEach((g, i) => {
                const phase = t * (stageId === 4 ? .88 : .56) + i * Math.PI * 2 / parts.length;
                const wobble = crack * Math.sin(t * 9 + i * 2) * .045;
                if (stageId === 1 || stageId === 4) {
                    const r = (stageId === 1 ? 1.55 : 1.84) + wobble;
                    const yOff = stageId === 1 ? -0.32 + 0.08 * Math.sin(phase * 2 + i) : .15 * Math.sin(phase * 2 + i);
                    g.position.set(Math.cos(phase) * r, yOff, Math.sin(phase) * r);
                    g.rotation.set(wobble, phase, wobble + (stageId === 4 ? t + i : 0));
                } else if (stageId === 3) {
                    g.position.copy(F).multiplyScalar(-1.06).y = .15 + .08 * Math.sin(t * 2.5);
                    g.rotation.set(wobble, Math.atan2(-F.x, -F.z), wobble);
                } else {
                    g.rotation.set((stageId === 5 ? 1.26 : .65 + i * .64) + wobble, i * 1.36 + t * .28, t * (i % 2 ? -.84 : .89));
                }
            });
            links.forEach((beam, i) => {
                const a = parts[i].position, b = parts[(i + 1) % parts.length].position;
                beam.position.copy(a).lerp(b, .5);
                delta.subVectors(b, a);
                beam.scale.y = delta.length();
                beam.quaternion.setFromUnitVectors(Y, delta.normalize());
                beam.visible = i >= Math.max(0, crack - 1);
            });
        };
        return { root, parts, materials, pose, color, links };
    };
    const shieldModel = buildBossShield(st.id), ward = shieldModel.root;
    ward.position.copy(BP).y = 1.22;
    ward.visible = false;
    scene.add(ward);
    let wardO = 0, wardGoal = 1, wardBroken = false, wardCrack = 0;
    const wardSync = () => {
        const w = anchors.wardEl;
        if (!w || wardBroken) return;
        wardCrack = clamp(+(w.dataset.crack || 0), 0, 3);
        if (!w.classList.contains('broken')) return;
        wardBroken = true;
        wardGoal = 0;
        ward.updateMatrixWorld(true);
        const tint = '#' + new T.Color(shieldModel.color).getHexString();
        shieldModel.parts.forEach(part => {
            const source = part.getWorldPosition(new T.Vector3());
            debris(source, low ? 3 : 6, { rock: true, color: shieldModel.color, emissive: shieldModel.color, ei: .75, size: .18, speed: 4.2 });
            burst(source, 13, [tint, '#fff4d0'], 5, .12, .8, 1.1);
        });
        ring(BP, shieldModel.color, 5, .9, 0);
        shake(.18, .35);
    };
    let wardMO = null;
    if (anchors.wardEl && window.MutationObserver) { wardMO = new MutationObserver(wardSync); wardMO.observe(anchors.wardEl, { attributes: true, attributeFilter: ['data-crack', 'class'] }); }

    /* ---- nhân vật ---- */
    let hero = null, boss = null, compiled = false, warmFrames = 0;
    const heroHold = [HP.x, 0, HP.z];
    const attach = async () => {
        try {
            await whenBundle();
            if (S.dead) return;
            const bp = bossPrefix(st.id);
            const [hd, bd] = await Promise.all([loadChar('hero', 'hero'), loadChar(bp, 'boss')]);
            if (S.dead) return;
            hero = new Fighter('hero', hd, CFG.hero, CFG.boss, null);
            boss = new Fighter('boss', bd, CFG.boss, CFG.hero, bp === 'boss' + st.id ? null : (st.id > 1 ? rimC : null));
            boss.mats.forEach((m) => { if (m.userData.rimColor) m.userData.rimColor.value.copy(rimC); });
            scene.add(hero.root, boss.root);
            hero.root.visible = boss.root.visible = !storyEntrance;
            S.hero3 = hero; S.boss3 = boss; ward.visible = !storyEntrance; loading.remove();
            if (shadowChanged) scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
            R.compile(scene, cam); compiled = true;
            wardSync();
        } catch (e) { fail('attach', e); S.failed = true; loading.textContent = 'Không dựng được nhân vật 3D (xem console)'; loading.classList.add('err'); challengeFallback(); if (S.pend) { S.pend.forEach((f) => f()); S.pend = null; } }
    };

    /* ---- đạo diễn: các cảnh quay ---- */
    const lock = () => { S.busy = true; };
    const unlockAfter = (sec) => later(sec, () => { S.busy = false; });
    const backToBattle = (delay) => later(delay, () => { if (!S.defeated) { goCam('battle', 2.4); lights(1); } });
    const safe = (fn) => { try { fn(); } catch (e) { fail('cảnh quay', e); } };
    const whenReady = (fn) => {          // chưa dựng xong / dựng lỗi: vẫn gọi cb sau một nhịp để luồng game không kẹt
        if (S.ready) return fn();
        if (S.failed) return later(.45, () => safe(fn));
        (S.pend = S.pend || []).push(fn);
    };

    /* ================= 3 CẤP CHIÊU THỨC CỦA HERO (Phiên 2.12) =================
       Cấp 1 playHeroBasic    — đánh thường: vung gậy để phóng sao băng, sét cổ ngữ hoặc cầu năng lượng.
       Cấp 2 playHeroSkill    — Chiến kỹ Phá Giáp: camera hạ thấp bên hông, 3 Lưỡi Kiếm Cổ Ngữ xếp quạt sau lưng rồi phóng 3 nhịp (hit-stop).
       Cấp 3 playHeroUltimate — Tuyệt kỹ Tối thượng: bầu trời tinh hà, camera quay 120°, dải chữ điện ảnh, Cột Thiên Thạch + 2 sóng xung kích.
       Thiếu hero_skill / hero_ult thì Fighter.play tự dùng clip hero_attack (xem Fighter.play). */
    let hsT = 0;
    const hitStop = (sec) => { hsT = Math.max(hsT, sec); };
    const impactFlash = (p, color, heavy) => {
        impactAge = 0;
        impactDepth = heavy ? 5 : 4.5;
        hitL.color.set(color);
        hitL.position.copy(p);
        hitL.intensity = 7.5;
        window.SFX?.play('impactThud', heavy);
    };
    const combatImpact = (target, color, heavy) => {
        impactFlash(target.chest(new T.Vector3()), color, heavy);
        hitStop(heavy ? .11 : .07);
        nudge(target, target === hero ? NF : F, heavy ? .74 : .53, heavy ? .53 : .39, true);
    };
    const heroDone = (cb, back, unlock) => {
        // Khi dọn hiệu ứng lúc rời ải, mixer của nhân vật đã bị hủy.
        if (S.dead) return;
        safe(() => cb && cb());
        backToBattle(back);
        unlockAfter(unlock);
    };
    // (Phiên 8) lực va chạm cơ thể: lướt/giật lùi theo hướng dir quanh vị trí GỐC (HP/BP); luôn trả đúng về gốc, lần gọi mới huỷ lần cũ
    const nudge = (f, dir, dist, dur, recoil = false) => {
        if (!f) return; const home = f === hero ? HP : BP, id = (f.nid = (f.nid || 0) + 1), sm = (t) => t * t * (3 - 2 * t);
        const put = (e) => { f.root.position.x = home.x + dir.x * dist * e; f.root.position.z = home.z + dir.z * dist * e; };
        const peak = recoil ? .12 : .31;
        addFx(dur, k => {
            if (f.nid !== id) return;
            const approach = k / peak;
            put(k < peak ? (recoil ? 1 - Math.pow(1 - approach, 3) : approach * approach) : 1 - sm((k - peak) / (1 - peak)));
        }, () => { if (f.nid === id) put(0); });
    };
    const NF = new T.Vector3().copy(F).multiplyScalar(-1);                           // hướng Boss -> Hero
    const heroTwist = (amp, dur) => { if (!hero) return; const base = hero.baseYaw; addFx(dur, (k) => { hero.root.rotation.y = base + Math.sin(Math.PI * k) * amp * CFG.side; }, () => { hero.root.rotation.y = base; }); };
    const heroCharge = (dur, c1, c2) => addFx(dur, (k) => { hero.handPos(v1); for (let i = 0; i < (low ? 1 : 4); i++) { const a = rnd() * Math.PI * 2, r = .9 * (1 - k) + .15; particles.emit(v1.x + Math.cos(a) * r, v1.y + (rnd() - .5) * r, v1.z + Math.sin(a) * r, -Math.cos(a) * 1.4, (rnd() - .5), -Math.sin(a) * 1.4, .4, .09, C(rnd() < .5 ? c1 : c2), 1, 0, 1); } });

    // Lưỡi Kiếm Cổ Ngữ 3D: thân kim loại xanh–bạc, sống vàng phát sáng, ngọc ở chuôi
    let bladeGeo = null;
    const makeBlade = () => {
        if (!bladeGeo) {
            const sh = new T.Shape(); sh.moveTo(0, -.55); sh.lineTo(.07, -.38); sh.lineTo(.085, .35); sh.lineTo(0, .78); sh.lineTo(-.085, .35); sh.lineTo(-.07, -.38); sh.closePath();
            bladeGeo = new T.ExtrudeGeometry(sh, { depth: .03, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 1 }); bladeGeo.translate(0, 0, -.015);
        }
        const g = new T.Group();
        const body = new T.Mesh(bladeGeo, new T.MeshStandardMaterial({ color: 0xcfe9ff, emissive: 0x38BDF8, emissiveIntensity: .9, roughness: .25, metalness: .85 }));
        const spine = new T.Mesh(new T.PlaneGeometry(.03, 1.0), new T.MeshBasicMaterial({ color: 0xFFE9A6, toneMapped: false, side: T.DoubleSide })); spine.position.set(0, .12, .03);
        const guard = new T.Mesh(new T.BoxGeometry(.3, .035, .05), new T.MeshStandardMaterial({ color: 0xE7BE62, roughness: .35, metalness: .85 })); guard.position.y = -.4;
        const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x7fe4ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .5 })); glow.scale.set(1.0, 1.7, 1); glow.position.y = .1;
        g.add(body, spine, guard, glow); g.userData.glow = glow;
        return g;
    };

    const heroIdleFail = (cb) => { later(.3, () => { cb && cb(); S.busy = false; }); };

    // Shuffle a full cycle of spells and avoid repeating at the boundary.
    let basicSpells = [], previousBasic = -1;
    const nextBasic = () => {
        if (!basicSpells.length) {
            basicSpells = [0, 1, 2];
            for (let i = basicSpells.length - 1; i > 0; i--) {
                const j = Math.floor(rnd() * (i + 1));
                [basicSpells[i], basicSpells[j]] = [basicSpells[j], basicSpells[i]];
            }
            if (basicSpells[0] === previousBasic) [basicSpells[0], basicSpells[1]] = [basicSpells[1], basicSpells[0]];
        }
        return (previousBasic = basicSpells.shift());
    };
    const staffTrail = (duration, colored) => {
        const previous = hero.handPos(new T.Vector3()), tip = previous.clone();
        const light = C('#fff5ce'), edge = C(colored);
        addFx(duration, () => {
            hero.handPos(tip);
            if (tip.distanceToSquared(previous) < .0004) return;
            const count = low ? 2 : 5;
            for (let i = 1; i <= count; i++) {
                const p = v3.copy(previous).lerp(tip, i / count);
                particles.emit(p.x, p.y, p.z, 0, .24, 0, .28, .12, i % 2 ? light : edge, .9, 0, 2);
            }
            previous.copy(tip);
        });
    };
    const basicPalettes = [
        ['#38BDF8', '#F5C451'], ['#AA8FFF', '#9CF4FF'], ['#77F4DE', '#FFD276']
    ];
    const basicCasts = [
        (from, to, hit) => helixShots(from, to, { n: 2, color: 0x38BDF8, color2: 0xF5C451, r: .16, rad: .62, dur: .58, gap: .12, turns: 1.1 }, hit),
        (from, to, hit) => {
            magicCircle(from, to, 0xb6a1ff, .95, .54, true);
            lightning(from, to, '#AA8FFF', .18);
            later(.16, () => lightning(from.clone().addScaledVector(Lf, .35), to, '#9CF4FF', .21));
            later(.31, () => { lightning(from.clone().addScaledVector(Lf, -.35), to, '#AA8FFF', .22); hit(); });
        },
        (from, to, hit) => {
            magicCircle(from, to, 0x77f4de, .85, .48, false);
            projectile(from, to, { color: 0x77f4de, color2: 0xffd276, r: .3, arc: .75, dur: .58 }, () => {
                if (S.dead) return;
                flashSphere(to, 0x77f4de, 2.4, .44);
                ring(to, 0xffd276, 3.4, .65, 0);
                groundRing(to, '#77F4DE', 30, .3, 4.5);
                hit();
            });
        }
    ];

    // ---- CẤP 1: ĐÁNH THƯỜNG ----
    const playHeroBasic = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        whenReady(() => {
            if (!hero) return heroIdleFail(cb);
            const len = hero.play('attack', { ts: CFG.speed.heroAtk, cap: 1.6 });
            goCam('heroBasic', 3.6); heroTwist(.5, Math.min(1.1, len * .8));
            const variant = nextBasic(), palette = basicPalettes[variant];
            const fireT = Math.max(.25, len * CFG.fire.heroAtk);
            later(Math.max(.02, fireT - .25), () => staffTrail(.5, palette[0]));
            later(Math.max(.02, fireT - .3), () => nudge(hero, F, .61, .55));
            later(Math.max(.05, fireT - .3), () => { hero.handPos(v1); magicCircle(v1.clone().addScaledVector(F, .35), boss.chest(v2.clone()), 0x7fe4ff, .75, .62, false, (m) => { hero.handPos(v3); m.position.copy(v3).addScaledVector(F, .35); }); });
            later(fireT, () => {
                window.SFX?.play('heroBasic', 'cast');
                hero.handPos(v1); const from = v1.clone(), to = boss.chest(new T.Vector3());
                goCam('bossView', 2.6); burst(from, 18, [...palette, '#ffffff'], 2.4, .1, .5, 0);
                basicCasts[variant](from, to, () => {
                    if (S.dead) return;
                    window.SFX?.play('heroBasic', 'impact');
                    const bp = boss.chest(new T.Vector3());
                    flashSphere(bp, palette[0], 1.4, .35); burst(bp, 50, [...palette, '#ffffff'], 5, .13, .9, 1.5); ring(BP, palette[0], 3.4, .7, 0); shake(.18, .3);
                    combatImpact(boss, palette[0], false); boss.flash(0xffffff, .24);
                    heroDone(cb, 1.0, 1.35);
                });
            });
        });
        return true;
    };

    // ---- CẤP 2: CHIẾN KỸ PHÁ GIÁP ----
    const playHeroSkill = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        whenReady(() => {
            if (!hero) return heroIdleFail(cb);
            const len = hero.play('skill', { ts: 1.05, cap: 2.2 });
            goCam('heroSkill', 4); lights(.55); heroTwist(-.35, 1.2);
            ring(HP, 0x38BDF8, 3, .8, 0); heroCharge(.8, '#7fe4ff', '#F5C451');
            // 3 lưỡi kiếm xếp quạt sau lưng Hero (−28°, 0, +28° quanh trục dọc, mũi hướng lên-trước)
            const blades = [], hc = hero.chest(new T.Vector3());
            [-1, 0, 1].forEach((o, i) => {
                const bl = makeBlade(); scene.add(bl);
                const side = new T.Vector3().copy(Lf).multiplyScalar(o * 1.15), back = new T.Vector3().copy(F).multiplyScalar(-1.0 + Math.abs(o) * .15);
                const home = new T.Vector3(hc.x, hc.y + .5 + (o === 0 ? .35 : 0), hc.z).add(side).add(back);
                Object.assign(bl.userData, { home, o, i });
                bl.position.copy(home); bl.scale.setScalar(.01);
                blades.push(bl);
                // mở quạt: scale 0→1, xoay cho cán hướng xuống-sau, mũi chếch ra ngoài
                const up = new T.Vector3(side.x * .55, 1, side.z * .55).normalize();
                bl.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), up);
                addFx(.55, (k) => { const e = 1 - Math.pow(1 - k, 3); bl.scale.setScalar(Math.max(.01, e * 1.15)); bl.position.copy(home); bl.position.y += Math.sin(time * 5 + i) * .03; });
                later(.1 * i, () => { burst(home, 14, ['#7fe4ff', '#F5C451'], 1.6, .08, .5, .5); });
            });
            lights(.5);
            const T0 = Math.max(.6, Math.min(1.0, len * .42));   // bắt đầu phóng sau khi quạt đã mở
            later(Math.max(.05, T0 - .15), () => nudge(hero, F, .58, .58));
            let landed = 0;
            blades.forEach((bl, i) => {
                later(T0 + i * .24, () => {
                    window.SFX?.play('heroSkill', 'slash');
                    const to = boss.chest(new T.Vector3()); to.x += (i - 1) * .22; to.y += (i - 1) * .25;
                    if (i === 0) goCam('bossView', 3.4);
                    const a = bl.position.clone(), dir = new T.Vector3().subVectors(to, a).normalize();
                    bl.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
                    shake(.04, .12);
                    addFx(.2, (k) => {
                        bl.position.lerpVectors(a, to, k * k); bl.userData.glow.material.opacity = .5 + k * .3;
                        for (let j = 0; j < (low ? 1 : 3); j++) particles.emit(bl.position.x, bl.position.y, bl.position.z, (rnd() - .5), (rnd() - .5), (rnd() - .5), .35, .09, C(rnd() < .5 ? '#7fe4ff' : '#F5C451'), .9, 0, 2);
                    }, () => {
                        window.SFX?.play('heroSkill', 'impact');
                        landed++; const p = boss.chest(new T.Vector3());
                        scene.remove(bl); bl.traverse((m) => { if (m.material) m.material.dispose(); });
                        flashSphere(p, landed === 3 ? 0xFFE9A6 : 0x9bdcff, 1.2 + landed * .3, .3); burst(p, 26 + landed * 12, ['#F5C451', '#7fe4ff', '#ffffff'], 4 + landed, .12, .7, 1.2);
                        ring(BP, 0x38BDF8, 2.4 + landed, .6, 0); boss.flash(0xffffff, .22); combatImpact(boss, landed === 3 ? 0xffe9a6 : 0x9bdcff, true); shake(.1 + landed * .06, .25);
                        if (landed === 3) { groundRing(BP, '#F5C451', 40, .6, 6); heroDone(cb, 1.2, 1.7); }
                    });
                });
            });
        });
        return true;
    };

    // ---- CẤP 3: TUYỆT KỸ TỐI THƯỢNG ----
    let galaxyTex = null;
    const makeGalaxyTex = () => {
        if (galaxyTex) return galaxyTex;
        const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
        const bg = g.createLinearGradient(0, 0, 0, 512); bg.addColorStop(0, '#02010a'); bg.addColorStop(.55, '#0d0630'); bg.addColorStop(1, '#1d0b4a'); g.fillStyle = bg; g.fillRect(0, 0, 1024, 512);
        [['rgba(168,85,247,.55)', 280, 190, 260], ['rgba(56,189,248,.42)', 700, 150, 230], ['rgba(244,114,182,.30)', 520, 330, 220], ['rgba(245,196,81,.22)', 880, 330, 160]].forEach(([col, x, y, r]) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 1024, 512); });
        for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(255,255,255,' + (.35 + rnd() * .65) + ')'; const s = rnd() < .08 ? 2.2 : 1; g.fillRect(rnd() * 1024, rnd() * 512, s, s); }
        galaxyTex = new T.CanvasTexture(c); galaxyTex.encoding = T.sRGBEncoding; return galaxyTex;
    };
    const galaxySky = (inDur, hold, outDur) => {
        const m = new T.Mesh(new T.SphereGeometry(23, 40, 20), new T.MeshBasicMaterial({ map: makeGalaxyTex(), side: T.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
        m.renderOrder = -10; scene.add(m);
        const tot = inDur + hold + outDur;
        addFx(tot, (k) => { const t = k * tot; m.material.opacity = t < inDur ? t / inDur : t > inDur + hold ? Math.max(0, 1 - (t - inDur - hold) / outDur) : 1; m.rotation.y += .002; }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
    };
    const ultBanner = (text, cls) => {
        const host = sceneEl.parentElement || sceneEl, el = document.createElement('div'); el.className = 'ult-ban' + (cls ? ' ' + cls : '');
        el.innerHTML = '<i class="ub-line"></i><b>' + (text || 'TUYỆT KỸ <em>•</em> ĐẠI SỐ TINH HÀ') + '</b><i class="ub-line"></i>';
        host.appendChild(el); later(.95, () => el.classList.add('out')); later(1.3, () => el.remove());
        return el;
    };
    const playHeroUltimate = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        whenReady(() => {
            if (!hero) return heroIdleFail(cb);
            window.SFX?.play('heroUlt', 'charge');
            hero.play('ult', { ts: .95, cap: 3.2 });
            lights(.14); galaxySky(.45, 2.1, .7);
            D.orbit = { t0: time, dur: 1.5, a0: 2.09 }; goCam('heroUlt', 9);       // quay 120° quanh Hero
            hero.floatStaff(true);
            ring(HP, 0xF5C451, 4.2, 1, 0); ring(HP, 0x38BDF8, 3, .9, .2); heroCharge(1.5, '#F5C451', '#38BDF8');
            later(.25, () => ultBanner());                                                   // dải chữ chéo 0,8s
            later(.55, () => { hero.handPos(v1); magicCircle(v1.clone().addScaledVector(F, .4), boss.chest(v2.clone()), 0xF5C451, 1.0, 1.2, false, (m) => { hero.handPos(v3); m.position.copy(v3).addScaledVector(F, .4); }); });
            later(1.55, () => {                                                      // vòng ma pháp khổng lồ trên đầu Boss
                goCam('ultView', 3.2);
                const top = new T.Vector3(BP.x, 6.2, BP.z);
                magicCircle(top, null, 0xF5C451, 3.6, 1.1, true); magicCircle(top.clone().setY(6.15), null, 0x38BDF8, 2.3, 1.1, true);
                groundRing(BP, '#F5C451', 36, 1.4, 1.4);
            });
            later(2.51, () => window.SFX?.play('heroUlt', 'silence'));
            later(2.25, () => {                                                      // Cột Ánh Sáng Thiên Thạch
                const fall = new T.Group(), col = document.createElement('canvas'); col.width = 4; col.height = 128; const g = col.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
                gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(120,200,255,.28)'); gr.addColorStop(1, 'rgba(255,225,150,.55)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
                const ct = new T.CanvasTexture(col);
                const beam = new T.Mesh(new T.CylinderGeometry(.7, .7, 9, 24, 1, true), new T.MeshBasicMaterial({ map: ct, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false, fog: false }));
                const rock = new T.Mesh(new T.IcosahedronGeometry(.85, 1), new T.MeshBasicMaterial({ color: 0xfff1c0, toneMapped: false })); const rg = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xFFE9A6, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); rg.scale.setScalar(5.5);
                fall.add(beam, rock, rg); fall.position.set(BP.x, 0, BP.z); scene.add(fall);
                addFx(.36, (k) => { const y = lerp(9.5, 1.1, k * k); rock.position.y = y; rg.position.y = y; beam.position.y = y - 4.4; beam.material.opacity = .6; beam.scale.set(1 + k * .3, 1, 1 + k * .3); rock.rotation.x += .4;
                    for (let i = 0; i < (low ? 2 : 6); i++) particles.emit(BP.x + (rnd() - .5) * .8, y + rnd() * 1.5, BP.z + (rnd() - .5) * .8, 0, -4, 0, .5, .15, C(rnd() < .5 ? '#FFE9A6' : '#9bdcff'), 1, 0, 1); },
                () => {
                    window.SFX?.play('heroUlt', 'impact');
                    const p = boss.chest(new T.Vector3()); scene.remove(fall); beam.geometry.dispose(); beam.material.dispose(); rock.geometry.dispose(); rock.material.dispose(); rg.material.dispose();
                    flashSphere(p, 0xFFF1C0, 3.6, .55); burst(p, 150, ['#F5C451', '#38BDF8', '#ffffff'], 9, .15, 1.3, 2); groundRing(BP, '#FFE9A6', 70, .7, 8);
                    ring(BP, 0xF5C451, 13, 1.2, 0, .1); ring(BP, 0x38BDF8, 9, 1.05, .22, .1);            // 2 vòng sóng xung kích
                    const col2 = new T.Mesh(new T.CylinderGeometry(.55, .65, 8, 20, 1, true), new T.MeshBasicMaterial({ map: ct, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: .5, toneMapped: false })); col2.position.set(BP.x, 4, BP.z); scene.add(col2);
                    addFx(.8, (k2) => { col2.material.opacity = .5 * (1 - k2); col2.scale.set(1 + k2 * 1.4, 1, 1 + k2 * 1.4); }, () => { scene.remove(col2); col2.geometry.dispose(); col2.material.dispose(); ct.dispose(); });
                    shake(.85, .95); combatImpact(boss, 0xffe9a6, true); lights(.9); boss.flash(0xffffff, .4);
                    hero.floatStaff(false);
                    heroDone(cb, 1.7, 2.3);
                });
            });
        });
        return true;
    };
    const playHeroAttack = (cb, big) => big ? playHeroSkill(cb) : playHeroBasic(cb);

    const playHeroHit = () => {
        if (!hero) return;
        hero.play('hit', { ts: CFG.speed.hit, cap: 1.0 });
        hero.flash(0xff4466, .25);
        if (!S.busy) nudge(hero, NF, .38, .5, true);
        const p = hero.chest(new T.Vector3()); shield(p, 0x38BDF8);
        burst(p, 22, ['#38BDF8', '#ffffff', '#A6E4FF'], 3.4, .1, .6, 1);
        shake(.22, .4); goCam('heroHit', 6);
        if (!S.busy) backToBattle(1.1);
    };

    const playBossBasicAttack = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        const run = () => {
            if (!boss) { later(.3, () => { cb && cb(); S.busy = false; }); return; }
            goCam('bossAtk', 3.2);
            const len = boss.play('attack', { ts: CFG.speed.bossAtk, cap: 1.5 }), fireT = Math.max(.25, len * CFG.fire.bossAtk);
            later(Math.max(.02, fireT - .25), () => nudge(boss, NF, .62, .54));
            later(fireT, () => {
                window.SFX?.play('bossAttack', st.id);
                boss.handPos(v1); const from = v1.clone(), to = hero.chest(new T.Vector3());
                burst(from, 16, [hue.rim, '#ffffff', '#6b5b7b'], 2.6, .12, .55, 0.5);
                const fxFn = BOSS_BASIC[st.id] || BOSS_BASIC[1];
                fxFn(from, to, () => { combatImpact(hero, rimC, false); safe(() => cb && cb()); backToBattle(1.05); unlockAfter(1.4); });
                later(.3, () => goCam('heroHit', 6));
            });
        };
        whenReady(run);
        return true;
    };

    const playBossSpecialSkill = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        const run = () => {
            if (!boss) { later(.3, () => { cb && cb(); S.busy = false; }); return; }
            lights(st.id === 5 ? .12 : .38); goCam('bossSpecial', 2.8);
            const len = boss.play('skill', { ts: CFG.speed.bossSkill, cap: 3.2 }), waveT = Math.max(.5, Math.min(len * CFG.fire.bossSkill, 1.9));
            // gom năng lượng quanh Boss
            addFx(waveT, (k) => { boss.chest(v1); for (let i = 0; i < (low ? 1 : 4); i++) { const a = rnd() * Math.PI * 2, r = 1.6 * (1 - k) + .3; particles.emit(v1.x + Math.cos(a) * r, v1.y + (rnd() - .5) * 1.4, v1.z + Math.sin(a) * r, -Math.cos(a) * 1.8, (rnd() - .3), -Math.sin(a) * 1.8, .45, .1, C(rnd() < .5 ? hue.rim : '#ffffff'), 1, 0, 1); } });
            boss.flash(rimC.getHex(), .5);
            later(waveT, () => {
                window.SFX?.play('bossSkill', st.id);
                let done = false;
                const hit = () => { if (done) return; done = true; combatImpact(hero, rimC, true); safe(() => cb && cb()); shake(.3, .5); lights(.7); backToBattle(1.2); unlockAfter(1.75); };
                const total = (BOSS_SPECIAL[st.id] || BOSS_SPECIAL[1])(hit);
                later(.3, () => goCam(st.id === 5 ? 'battle' : st.id === 3 ? 'bossSpecial' : 'heroHit', 4));
                later((total || 2) * .55, () => { if (st.id !== 5) goCam('heroHit', 6); });
                later((total || 2) + .8, hit);          // chốt an toàn nếu chiêu không gọi hit
            });
        };
        whenReady(run);
        return true;
    };

    const playBossHit = () => {
        if (!boss || S.defeated) return;
        boss.play('hit', { ts: CFG.speed.hit, cap: .95 });
        boss.flash(0xffffff, .3);
        if (!S.busy) { nudge(boss, F, .35, .45, true); goCam('bossView', 3); backToBattle(1.1); }
    };

    const playBossDefeat = (cb) => {
        if (S.defeated || S.dead) return false;
        S.defeated = true; S.busy = true;
        if (anchors.bossEl) anchors.bossEl.classList.add('a-defeat');
        const run = () => {
            lights(.55); goCam('bossDefeat', 2.2);
            arena.constellation.releaseStar();
            if (boss) { boss.dead = true; boss.timer.length = 0; boss.play('defeat', { ts: CFG.speed.defeat, fade: .15 }); boss.flash(0xffffff, .5); }
            wardGoal = 0;
            later(.5, () => {
                column(BP, 1.15); shake(.2, .85);
                const { stars } = arena.constellation;
                burst(stars[st.id - 1].star.getWorldPosition(new T.Vector3()), 34, ['#ffd77a', '#fff0bb'], 2.5, .10, .75, .9);
                if (stele.visible) {
                    burst(steleHome, 25, ['#b478eb', '#f5c451'], 2.6, .10, .68, .5);
                    ring(steleHome, 0xeac3ff, 1.25, .42, 0);
                }
            });
            later(1.6, () => { burst(at(BP, [Y, 1]), 80, ['#FFD77A', '#ffffff', '#F5C451'], 5, .14, 1.4, 3); });
            later(2.4, () => { cb && cb(); });
        };
        whenReady(run);
        return true;
    };

    const playConstellationAscend = (fromStage, toStage, onDone) => {
        if (fromStage !== st.id || toStage !== fromStage + 1 || toStage > 5 ||
            S.dead || !S.ready || R.getContext().isContextLost() ||
            matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        if (S.ascending) return true;
        S.ascending = true;
        const host = sceneEl.closest('.arena') || sceneEl;
        host.classList.add('cine', 'constellation-ascend');
        stele.visible = false;
        if (boss) boss.root.visible = false;
        hero.timer.length = 0;
        hero.play('idle');
        lights(.63);
        goCam('constellation', 2.9);

        const { root, stars, links, cross, releaseStar } = arena.constellation;
        const source = stars[fromStage - 1], target = stars[toStage - 1], link = links[fromStage - 1];
        releaseStar();
        const portal = new T.Group(), ray = new T.Group(), resources = [];
        portal.name = 'astral-portal';
        ray.name = 'constellation-ray';
        portal.visible = ray.visible = false;
        scene.add(portal, ray);
        const mesh = (parent, geometry, material) => {
            const obj = new T.Mesh(geometry, material);
            parent.add(obj);
            resources.push(geometry, material);
            return obj;
        };
        const light = (color, opacity) => new T.MeshBasicMaterial({
            color, opacity, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
            toneMapped: false, fog: false
        });
        const rayHalo = mesh(ray, new T.CylinderGeometry(.115, .055, 1, 10), light(0x40baff, .75));
        const rayCore = mesh(ray, new T.CylinderGeometry(.04, .018, 1, 8), light(0xffb849, .95));
        const comet = glowSprite(0xffda72, 1.55, 0, 0, 0, 1);
        const portalHalo = glowSprite(0x70caff, 5.8, 0, 0, 0, .57);
        comet.visible = portalHalo.visible = false;
        resources.push(comet.material, portalHalo.material);
        const aperture = mesh(portal, new T.PlaneGeometry(2.9, 2.9), new T.ShaderMaterial({
            uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide,
            vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
            fragmentShader: `
                varying vec2 vUv;
                uniform float uTime;
                void main(){
                    vec2 p = 2.0*vUv-1.0;
                    float r = length(p), a = atan(p.y,p.x+.00001);
                    float spiral = sin(5.0*a+15.0*r-uTime*3.7);
                    float ripples = pow(.5+.5*sin(r*29.0+spiral*1.2+uTime*4.7), 3.0);
                    float edge = exp(-abs(r-.92)*32.0), core = exp(-r*r*9.0);
                    vec3 c = mix(vec3(.025,.055,.24), vec3(.44,.84,1.0), min(1.0,core*.64+ripples*.58));
                    gl_FragColor = vec4(c + vec3(.62,.40,.11)*edge,
                        (.82+edge*.12)*(1.0-smoothstep(.90,1.0,r)));
                }`
        }));
        const iris = mesh(portal, new T.TorusGeometry(1.38, .047, 8, 72), light(0xffce70, .96));
        const filigree = mesh(portal, new T.TorusGeometry(1.57, .023, 6, 64), light(0x7bdfff, .72));
        filigree.rotation.set(.27, -.23, 0);
        const glyphs = mesh(portal, new T.PlaneGeometry(3.84, 3.84), Object.assign(light(0xffda88, .86), {
            map: circTex('#ffd77a'), side: T.DoubleSide
        }));
        glyphs.position.z = .06;
        const wash = document.createElement('div');
        wash.className = 'astral-portal-wash';
        wash.setAttribute('aria-hidden', 'true');
        host.appendChild(wash);

        const a = new T.Vector3(), b = new T.Vector3(), tip = new T.Vector3(), dir = new T.Vector3();
        const heroStart = hero.root.position.clone(), entry = new T.Vector3(), travel = new T.Vector3();
        const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
        let dust = 0, fired = false, aimed = false;
        const duration = 5.8;
        addFx(duration, (k, dt) => {
            const t = k * duration, lift = ease((t - .40) / 1.85);
            root.position.y = .10 + 2.9 * lift;
            root.quaternion.setFromAxisAngle(cross, -.39 * lift);
            source.star.getWorldPosition(a); a.y += .12;
            target.star.getWorldPosition(b); b.y += .12;
            if (t > .42 && t < 4.9) {
                dust += dt * (low ? 11 : 35);
                while (dust >= 1) {
                    stars[Math.floor(rnd() * stars.length)].star.getWorldPosition(tip);
                    tip.x += (rnd() - .5) * .55; tip.z += (rnd() - .5) * .55;
                    burst(tip, 1, ['#ffd77a', '#fff2bb'], .6, .11, .9, .46);
                    dust--;
                }
            }
            const beam = clamp((t - 2.24) / .79, 0, 1);
            ray.visible = comet.visible = beam > 0 && t < 3.36;
            if (ray.visible) {
                tip.lerpVectors(a, b, beam);
                ray.position.copy(a).lerp(tip, .5);
                dir.subVectors(tip, a);
                ray.scale.y = dir.length();
                ray.quaternion.setFromUnitVectors(Y, dir.normalize());
                const opacity = 1 - ease((t - 3.03) / .33);
                rayHalo.material.opacity = .58 * opacity;
                rayCore.material.opacity = .97 * opacity;
                comet.position.copy(tip);
                comet.material.opacity = opacity;
            }
            if (beam === 1 && !fired) {
                fired = true;
                link.material.color.setHex(0xffcc70);
                target.cinematic = true;
                link.userData.light.active = true;
                target.face.color.setHex(0xb7e6ff);
                target.socket.material.color.setHex(0xffdf9c);
                target.halo.material.color.setHex(0x8cdeff);
                burst(b, 105, ['#fff8da', '#ffd36b', '#6fd9ff'], 4.4, .18, 1.3, .9);
                flashSphere(b, 0x98deff, 3.7, .56);
                shake(.13, .33);
                window.SFX?.play('shatter');
            }
            if (!fired) return;
            const flare = 1 - ease((t - 3.03) / .75), open = ease((t - 3.06) / .79);
            target.gem.scale.setScalar(1.1 + flare * .9);
            target.face.opacity = .85 + flare * .15;
            target.halo.material.opacity = .78 + flare * .22;
            target.halo.scale.setScalar(1.7 + flare * 2.4);
            portal.visible = portalHalo.visible = open > 0;
            portal.position.copy(b);
            portal.rotation.y = Math.atan2(heroStart.x - b.x, heroStart.z - b.z);
            portal.scale.set(.03 + open * .86, .03 + open * 1.13, 1);
            portalHalo.position.copy(b);
            portalHalo.material.opacity = open * (.30 + Math.sin(t * 5) * .07);
            aperture.material.uniforms.uTime.value = t;
            iris.material.opacity = .87 + Math.sin(t * 6) * .12;
            filigree.rotation.z = t * .64;
            glyphs.rotation.z = -t * .38;
            travel.subVectors(b, heroStart).setY(0).normalize();
            const angle = Math.atan2(travel.x, travel.z);
            const yawDelta = Math.atan2(Math.sin(angle - hero.baseYaw), Math.cos(angle - hero.baseYaw));
            hero.root.rotation.y = hero.baseYaw + yawDelta * ease((t - 3.16) / .52);
            if (t > 3.71 && !aimed) {
                aimed = true;
                hero.play('attack', { ts: 1.75, cap: .64 });
                hero.handPos(tip);
                projectile(tip, b, { color: '#ffda72', color2: '#72d7ff', r: .072, dur: .44, arc: .14 });
            }
            entry.copy(b).addScaledVector(travel, .22).y -= hero.height * .62;
            hero.root.position.lerpVectors(heroStart, entry, ease((t - 4.18) / 1.37));
            if (t > 5.30) wash.style.opacity = .92 * ease((t - 5.30) / .50);
        }, () => {
            scene.remove(ray, comet, portal, portalHalo);
            resources.forEach(resource => resource.dispose());
            if (!S.dead) onDone?.();
        });
        return true;
    };

    /* ---- Chuỗi mở màn 4 nhịp (5.8s): dựng sân đấu -> tia tím Zero gọi bia đá Boss -> Boss & khung phép thuật -> Hero đáp đất ---- */
    const ENTR = {
        1: { topic: 'Biểu thức đại số', name: 'Golem Đá Cổ Ngữ' }, 2: { topic: 'Đa thức một biến', name: 'Pháp Sư Hỗn Loạn' },
        3: { topic: 'Cộng – trừ đa thức', name: 'Kỵ Sĩ Gương Đảo Chiều' }, 4: { topic: 'Nhân – chia đa thức', name: 'Thủ Lĩnh Lò Luyện Giả Kim' },
        5: { topic: 'Nghiệm của đa thức', name: 'Đại Ma Vương Zero' }
    };
    const playBossEntrance = (stageId, opts) => {
        opts = opts || {};
        if (S.dead || S.defeated || S.busy) return false;
        const ENTR_STYLE = {
            1: { primary: '#34E0C8', secondary: '#F5B544', light: 1.15 },
            2: { primary: '#A855F7', secondary: '#FFE28A', light: .75 },
            3: { primary: '#DCEEFF', secondary: '#38E8FF', light: .85 },
            4: { primary: '#FF791A', secondary: '#FF2518', light: .6 },
            5: { primary: '#FFD27A', secondary: '#DC2346', light: .22 }
        };
        const id = stageId || st.id;
        const style = ENTR_STYLE[id] || ENTR_STYLE[1];
        const info = ENTR[id] || { topic: st.title || '', name: st.boss || '' };
        const E = { over: false, wg: wardGoal, effects: new Set(), timers: new Set(), rim: rimL.color.clone(), sun: sun.color.clone() }; S.ent = E; S.busy = true; wardGoal = 0;
        if (hero) hero.root.visible = false;
        stele.visible = false; stele.position.copy(steleHome); stele.scale.set(1, 1, 1); wardO = 0;

        const createBossReliefTexture = (sid, stStyle) => {
            const c = document.createElement('canvas'); c.width = 1024; c.height = 1280;
            const g = c.getContext('2d'); g.scale(2, 2);
            const tex = new T.CanvasTexture(c); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
            const traceArch = (pad) => {
                const topY = 175 + pad * .5;
                g.beginPath();
                g.moveTo(pad, 640 - pad);
                g.lineTo(512 - pad, 640 - pad);
                g.lineTo(512 - pad, topY);
                g.quadraticCurveTo(256, pad * .6 - 30, pad, topY);
                g.closePath();
            };
            const drawBase = () => {
                g.clearRect(0, 0, 512, 640);
                g.save();
                traceArch(6);
                g.clip();
                const bg = g.createLinearGradient(0, 20, 0, 620);
                bg.addColorStop(0, '#1a0d2e'); bg.addColorStop(.5, '#120a24'); bg.addColorStop(1, '#080512');
                g.fillStyle = bg; g.fillRect(0, 0, 512, 640);
                const aura = g.createRadialGradient(256, 320, 24, 256, 320, 240);
                aura.addColorStop(0, 'rgba(176, 84, 255, .38)');
                aura.addColorStop(.55, 'rgba(130, 58, 220, .18)');
                aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
                g.fillStyle = aura; g.fillRect(0, 0, 512, 640);
                g.save();
                traceArch(22);
                g.strokeStyle = '#c084fc'; g.lineWidth = 5; g.shadowColor = stStyle.primary; g.shadowBlur = 16; g.stroke();
                traceArch(36);
                g.strokeStyle = stStyle.primary; g.lineWidth = 2; g.globalAlpha = .75; g.stroke();
                g.restore();
                g.save();
                g.fillStyle = stStyle.primary; g.shadowColor = '#a855f7'; g.shadowBlur = 12;
                g.font = '700 24px "Playfair Display","Cambria Math",serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
                const glyphs = ['+', '−', '×', '÷', 'x²', '∑', 'Δ', 'π'];
                glyphs.forEach((sym, idx) => {
                    const gx = idx < 4 ? 46 : 466, gy = 220 + (idx % 4) * 102;
                    g.fillText(sym, gx, gy);
                });
                g.restore();
                g.restore();
            };
            drawBase();
            const src = (window.TEX_BUNDLE && window.TEX_BUNDLE['boss-' + sid]) || (location.protocol !== 'file:' ? 'assets/boss-' + sid + '.webp' : null);
            if (src) {
                const im = new Image();
                im.onload = () => {
                    if (E.over || S.dead) return;
                    drawBase();
                    g.save();
                    traceArch(12);
                    g.clip();
                    const padX = 56, padY = 82, maxW = 512 - padX * 2, maxH = 640 - padY - 52;
                    const sc = Math.min(maxW / im.width, maxH / im.height);
                    const dw = im.width * sc, dh = im.height * sc, dx = (512 - dw) / 2, dy = padY + (maxH - dh) / 2;
                    g.save();
                    g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 10; g.globalAlpha = .58;
                    g.drawImage(im, dx + 5, dy + 6, dw, dh);
                    g.restore();
                    g.save();
                    g.shadowColor = '#a855f7'; g.shadowBlur = 26; g.globalAlpha = .72;
                    g.drawImage(im, dx, dy, dw, dh);
                    g.restore();
                    g.save();
                    g.shadowColor = stStyle.primary; g.shadowBlur = 18; g.globalAlpha = .96;
                    g.drawImage(im, dx, dy, dw, dh);
                    g.restore();
                    g.save();
                    g.globalCompositeOperation = 'lighter'; g.globalAlpha = .16;
                    g.drawImage(im, dx - 1, dy - 1, dw, dh);
                    g.restore();
                    g.restore();
                    tex.needsUpdate = true;
                };
                im.src = src;
            }
            return tex;
        };

        let zeroBeam = null, portalStele = null, zeroBlackHole = null;
        let reliefTex = id <= 4 ? createBossReliefTexture(id, style) : null;
        const disposeOwnedGroup = (grp) => {
            scene.remove(grp);
            const mats = new Set(), texs = new Set();
            grp.traverse((o) => {
                if (o.geometry) o.geometry.dispose();
                if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
                    mats.add(m);
                    if (m.map && m.map.userData && m.map.userData.owned) texs.add(m.map);
                });
            });
            mats.forEach((m) => m.dispose());
            texs.forEach((t) => t.dispose());
        };
        const disposeZeroBeam = () => {
            if (!zeroBeam) return;
            const zb = zeroBeam; zeroBeam = null;
            disposeOwnedGroup(zb);
        };
        const disposeBlackHole = () => {
            if (!zeroBlackHole) return;
            const bh = zeroBlackHole; zeroBlackHole = null;
            disposeOwnedGroup(bh);
        };
        const disposePortalStele = () => {
            if (portalStele) {
                const ps = portalStele; portalStele = null;
                disposeOwnedGroup(ps);
            }
            if (reliefTex) { reliefTex.dispose(); reliefTex = null; }
        };
        const createEclipseDiskTexture = () => {
            const c = document.createElement('canvas'); c.width = c.height = 512;
            const g = c.getContext('2d'), M = 256;
            g.clearRect(0, 0, 512, 512);
            const rg = g.createRadialGradient(M, M, 68, M, M, 250);
            rg.addColorStop(0, 'rgba(255,244,195,.98)');
            rg.addColorStop(.18, 'rgba(255,210,122,.92)');
            rg.addColorStop(.45, 'rgba(220,35,70,.85)');
            rg.addColorStop(.75, 'rgba(168,85,247,.52)');
            rg.addColorStop(1, 'rgba(25,8,45,0)');
            g.fillStyle = rg;
            g.beginPath(); g.arc(M, M, 250, 0, Math.PI * 2); g.fill();
            g.save();
            g.translate(M, M);
            for (let arm = 0; arm < 6; arm++) {
                const a0 = arm * Math.PI / 3;
                g.strokeStyle = arm % 3 === 0 ? 'rgba(255,220,130,.75)' : arm % 3 === 1 ? 'rgba(235,50,90,.75)' : 'rgba(180,100,255,.68)';
                g.lineWidth = 10 + (arm % 2) * 5;
                g.lineCap = 'round';
                g.beginPath();
                for (let s = 0; s <= 28; s++) {
                    const u = s / 28, r = 74 + u * 168, a = a0 + u * 2.55;
                    const px = Math.cos(a) * r, py = Math.sin(a) * r;
                    if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
                }
                g.stroke();
            }
            g.restore();
            const t = new T.CanvasTexture(c);
            t.encoding = T.sRGBEncoding;
            t.userData = { owned: true };
            return t;
        };

        const host = arenaEl || sceneEl, doneCb = () => { if (!S.dead && opts.done) safe(opts.done); };
        if (!opts.story) { host.classList.remove('cine'); host.classList.add('ent'); }
        const ov = document.createElement('div'); ov.className = 'be';
        ov.innerHTML = '<i class="be-bar t"></i><i class="be-bar b"></i><div class="be-ban"><small></small><b></b></div><i class="be-sweep"></i><span class="be-skip">SPACE / CHẠM · BỎ QUA</span>';
        $q(ov, '.be-ban small').textContent = 'VỆ BINH ẢI ' + id + ' • ' + info.topic.toUpperCase();
        $q(ov, '.be-ban b').textContent = info.name.toUpperCase();
        ov.style.setProperty('--be-glow', 'rgba(' + [C(style.primary).r, C(style.primary).g, C(style.primary).b].map((x) => Math.round(x * 255)).join(',') + ',.65)');
        if (!opts.story) host.appendChild(ov);
        void ov.offsetWidth; ov.classList.add('in');
        // Capture helper-created effects, including children created on later frames.
        const own = fn => {
            const oldFx = new Set(fx), oldTl = new Set(tl);
            try { return fn(); } finally {
                fx.forEach(e => { if (!oldFx.has(e)) {
                    E.effects.add(e); const update = e.update;
                    e.update = (k, dt) => { if (!E.over) own(() => update(k, dt)); };
                } });
                tl.forEach(q => { if (!oldTl.has(q)) {
                    E.timers.add(q); const run = q.fn; q.fn = () => { if (!E.over) own(run); };
                } });
            }
        };
        const guard = (sec, fn) => own(() => later(sec, () => { if (!E.over) safe(fn); }));
        const mesh = (geo, color, opacity, additive = true) => {
            const m = new T.Mesh(geo, new T.MeshBasicMaterial({color, transparent: true, opacity,
                blending: additive ? T.AdditiveBlending : T.NormalBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false}));
            scene.add(m);
            addFx(2.8, () => {}, () => { scene.remove(m); geo.dispose(); m.material.dispose(); });
            return m;
        };
        const storm = (strong) => {
            for (let i = 0; i < (strong ? 4 : 2); i++) {
                const a = i * Math.PI * 2 / (strong ? 4 : 2) + .4;
                const end = at(BP, [Lf, Math.cos(a)*2.7], [F, Math.sin(a)*2.7]);
                lightning(at(end,[Y,strong ? 14 : 7]), end, style.secondary, strong ? .18 : .045);
            }
            if (strong) { hitL.color.set(style.secondary); hitL.position.copy(BP).y=5; hitL.intensity=24;
                addFx(.55,k => { hitL.intensity=24*(1-k); }); }
        };
        const finish = (skipped) => {
            if (E.over) return; E.over = true;
            for (let i=tl.length-1;i>=0;i--) if (E.timers.has(tl[i])) tl.splice(i,1);
            for (let i=fx.length-1;i>=0;i--) if (E.effects.has(fx[i])) {
                const effect=fx.splice(i,1)[0]; if (effect.done) safe(effect.done);
            }
            particles.life.fill(0); particles.size.fill(0); particles.col.fill(0);
            particles.geo.attributes.aSize.needsUpdate=true; particles.geo.attributes.aColor.needsUpdate=true;
            rimL.color.copy(E.rim); sun.color.copy(E.sun); hitL.intensity=0;
            disposeZeroBeam();
            disposeBlackHole();
            disposePortalStele();
            arena.flashStorm && arena.flashStorm(0);
            arena.assembly.reset();
            S.ent = null;
            stele.visible = false;
            D.shakeEnd = time; impactAge = Infinity;
            document.removeEventListener('keydown', onKey, true); ov.removeEventListener('click', onSkip);
            if (boss) { boss.root.visible = true; boss.root.position.copy(BP); boss.root.scale.set(1, 1, 1); boss.root.rotation.y = boss.baseYaw; boss.timer.length = 0; if (!boss.dead) boss.play('idle', { fade: skipped ? .1 : .25 }); }
            if (hero) { hero.root.visible = true; hero.root.position.fromArray(CFG.hero); hero.root.rotation.y = hero.baseYaw; hero.timer.length = 0; hero.play('idle', {fade: .25}); }
            lights(1); if (!wardBroken) { wardGoal = E.wg; wardO = E.wg; }
            ward.visible = !wardBroken && wardO > .01;
            goCam('battle', 8); placeCam(0, true);
            host.classList.remove('cine', 'ent'); host.classList.add('ent-in'); ov.classList.add('out');
            const ban = $q(ov, '.be-ban'); ban.classList.remove('on'); ban.classList.add('off');
            ov.remove();
            setTimeout(() => { if (!S.dead) host.classList.remove('ent-in'); }, 750);
            S.busy = false; doneCb();
        };
        E.cancel = () => finish(true);
        const onSkip = (e) => { if (e) e.stopPropagation(); finish(true); };
        const onKey = (e) => { if (e.code === 'Space' || e.key === ' ' || e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); } };
        if (!opts.story) { document.addEventListener('keydown', onKey, true); ov.addEventListener('click', onSkip); }
        const run = () => {
            if (E.over) return;
            if (!hero || !boss) { finish(true); return; }
            if (hero) { hero.root.visible = false; hero.root.position.fromArray(CFG.hero); }
            if (boss) { boss.root.visible = false; boss.root.position.y = -3.6; boss.play('idle', { fade: 0 }); }
            D.ent = { t0: time, style, id }; D.name = opts.story ? 'constellation' : 'entrance'; D.rate = 10; placeCam(0, true);
            rimL.color.set(style.primary); sun.color.set(style.secondary); lights(style.light);
            const label = document.createElement('span'); label.className = 'be-region'; label.style.opacity = '0'; label.style.transition = 'opacity .35s ease';
            label.textContent = env.name || st.title || ''; ov.appendChild(label);
            requestAnimationFrame(() => { if (!E.over && label.isConnected) label.style.opacity = '1'; });
            const beats = [[], [], []];
            let collecting = true, beat = -1, requested = 0, beatStart = time;
            const dropTime = id === 5 ? 4.4 : 4.3;
            const cue = (t, fn) => {
                if (!opts.story || !collecting) return guard(t, fn);
                const b = t < 2.8 ? 0 : t < dropTime ? 1 : 2;
                beats[b].push({ t: t - [0, 2.8, dropTime][b], fn });
            };
            const advance = () => {
                if (E.over || beat >= requested) return;
                const duration = beat === 0 ? 2.8 : beat === 1 ? dropTime - 2.8 : 0;
                const remaining = duration - (time - beatStart);
                if (remaining > .001) { guard(remaining, advance); return; }
                beat++; beatStart = time;
                if (beat === 1) goCam('cineBoss', 2.4);
                if (beat === 2) {
                    host.classList.remove('cine'); host.classList.add('ent');
                    host.appendChild(ov);
                    D.ent.t0 = time - dropTime; goCam('entrance', 7);
                }
                beats[beat].forEach(q => guard(q.t, q.fn));
                if (beat < requested) advance();
            };
            E.reveal = step => { requested = Math.max(requested, step - 2); advance(); };
            E.launch = done => { opts.done = done; requested = 2; advance(); };
            E.skip = done => { opts.done = done; finish(true); };
            own(() => {
                // One shared cubic front builds the stone and its luminous perimeter.
                arena.assembly.prepareEntrance();
                const { floorGroup, ringsGroup, props } = arena.assembly;
                const center = new T.Vector3(0, 0, 0);
                const construction = new T.Group(); construction.name = 'arena-construction-wave';
                scene.add(construction);
                const edge = floorGroup.getObjectByName('arena-perimeter-core');
                const scan = new T.Mesh(edge.geometry.clone(), new T.MeshBasicMaterial({
                    color: hue.rim, transparent: true, opacity: 1, side: T.DoubleSide,
                    blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
                }));
                const hologram = new T.Mesh(new T.PlaneGeometry(11.6, 11.6), new T.MeshBasicMaterial({
                    map: runeTexture(env.tints[0], 'outer', id), color: hue.rim,
                    transparent: true, opacity: .22, blending: T.AdditiveBlending,
                    depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false
                }));
                hologram.rotation.x = -Math.PI / 2; hologram.position.y = .08;
                construction.add(scan, hologram); construction.scale.setScalar(.06);
                construction.visible = false;
                // A falling star reaches the origin before any stone becomes visible.
                const star = mesh(new T.SphereGeometry(.13, 12, 8), 0xffffff, 1);
                star.name = 'arena-construction-star'; star.position.set(0, 13, 0);
                const trail = mesh(new T.CylinderGeometry(.035, .12, 3, 8), hue.rim, .8);
                addFx(.2, k => {
                    star.position.y = 13 * (1 - k * k);
                    trail.position.set(0, star.position.y + 1.5, 0);
                    trail.material.opacity = .8 * Math.sin(Math.PI * k);
                }, () => { star.visible = trail.visible = false; });
                cue(.2, () => {
                    flashSphere(center, hue.rim, 1.35, .28);
                    groundRing(center, env.tints[0], low ? 12 : 28, .08, 1.6);
                    construction.visible = floorGroup.visible = ringsGroup.visible = true;
                });
                let emission = 0, locked = false;
                const edgePositions = edge.geometry.attributes.position;
                addFx(1.3, (k, dt) => {
                    const elapsed = k * 1.3;
                    const progress = clamp((elapsed - .2) / .9, 0, 1);
                    const e = 1 - Math.pow(1 - progress, 3), scale = lerp(.06, 1, e);
                    floorGroup.scale.setScalar(scale); ringsGroup.scale.setScalar(scale);
                    floorGroup.position.y = ringsGroup.position.y = -.35 * (1 - e);
                    construction.scale.setScalar(scale); construction.position.y = floorGroup.position.y + .055;
                    const fade = 1 - clamp((elapsed - 1.1) / .2, 0, 1);
                    scan.material.opacity = fade; hologram.material.opacity = .22 * fade;
                    if (elapsed >= .2 && elapsed < 1.1) {
                        emission += dt * (low ? 65 : 180);
                        while (emission >= 1) {
                            emission--;
                            const i = Math.floor(rnd() * (edgePositions.count / 2 - 1)) * 2;
                            const j = i + 2, u = rnd();
                            const x = lerp(edgePositions.getX(i), edgePositions.getX(j), u) * scale;
                            const z = lerp(edgePositions.getZ(i), edgePositions.getZ(j), u) * scale;
                            particles.emit(x, floorGroup.position.y + .12, z, x * .08, .35 + rnd() * .9, z * .08,
                                .25 + rnd() * .25, .05 + rnd() * .08,
                                C(rnd() < .65 ? env.tints[0] : '#c6b9a4'), .9, 0, .8);
                        }
                    }
                    if (elapsed >= 1.1 && !locked) {
                        locked = true; shake(.12, .25);
                        groundRing(center, env.tints[0], low ? 20 : 48, 5.6, .5);
                    }
                    floorGroup.userData.lockFlash = elapsed >= 1.1 ? Math.sin(clamp((elapsed - 1.1) / .2, 0, 1) * Math.PI) : 0;
                    arena.constellation.root.visible = elapsed >= 1.1;
                    arena.assembly.drawConstellation(clamp((elapsed - 1.1) / .2, 0, 1));
                }, () => {
                    disposeOwnedGroup(construction);
                    floorGroup.scale.setScalar(1); ringsGroup.scale.setScalar(1);
                    floorGroup.position.y = ringsGroup.position.y = 0;
                    floorGroup.userData.lockFlash = 0;
                    arena.constellation.root.visible = true; arena.assembly.drawConstellation(1);
                });
                const pCount = props.length;
                props.forEach((pr, idx) => {
                    const delay = 1.05 + (pCount > 1 ? idx / (pCount - 1) : 0) * .08;
                    cue(delay, () => {
                        pr.obj.visible = true;
                        burst(pr.pos, low ? 4 : 8, [style.primary, style.secondary, '#ffffff'], 1.8, .08, .55, .6);
                        addFx(.17, (k) => {
                            const e = 1 - Math.pow(1 - k, 3);
                            pr.obj.position.y = lerp(pr.dropY, pr.baseY, e);
                            if (pr.scaleAnim) pr.obj.scale.set(1, lerp(.05, 1, e), 1);
                            else pr.obj.scale.setScalar(lerp(.82, 1, e));
                        }, () => {
                            pr.obj.position.y = pr.baseY;
                            pr.obj.scale.set(1, 1, 1);
                        });
                    });
                });
                cue(1.05, () => { if (label.isConnected) label.style.opacity = '0'; });

                // ---- NHỊP 2 (1.4s – 2.8s): Tia sáng tím của Zero giáng xuống gọi Tấm Bia Đá (hoặc bão Nhật Thực ở Ải 5) ----
                cue(1.4, () => {
                    label.remove();
                    window.SFX?.play('bossRise');
                    shake(.11, 1.25);
                    if (id <= 4) {
                        magicCircle(BP.clone().setY(.06), null, '#a855f7', 3.4, 2.1, true);
                        magicCircle(BP.clone().setY(.08), null, '#e11d48', 2.35, 1.95, true);

                        const gradC = document.createElement('canvas'); gradC.width = 4; gradC.height = 128;
                        const gg = gradC.getContext('2d'), gr = gg.createLinearGradient(0, 0, 0, 128);
                        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.2, 'rgba(255,255,255,.75)');
                        gr.addColorStop(.85, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
                        gg.fillStyle = gr; gg.fillRect(0, 0, 4, 128);
                        const beamTex = new T.CanvasTexture(gradC); beamTex.userData = { owned: true };

                        zeroBeam = new T.Group(); zeroBeam.name = 'zero-summon-beam'; zeroBeam.position.set(BP.x, 16, BP.z);
                        const mkCyl = (rTop, rBot, col, op) => {
                            const g = new T.CylinderGeometry(rTop, rBot, 16, 18, 1, true); g.translate(0, -8, 0);
                            return new T.Mesh(g, new T.MeshBasicMaterial({ map: beamTex, color: col, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false }));
                        };
                        const coreBeam = mkCyl(.16, .28, 0xe879f9, .92);
                        const auraBeam = mkCyl(.52, 1.05, 0x9333ea, .55);
                        const mkHelix = (phase, col, rad, tube) => {
                            const pts = [];
                            for (let s = 0; s <= 24; s++) {
                                const u = s / 24, ang = phase + u * Math.PI * 6;
                                pts.push(new T.Vector3(Math.cos(ang) * rad * (1 - u * .25), -15.6 * u, Math.sin(ang) * rad * (1 - u * .25)));
                            }
                            return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), low ? 26 : 42, tube, 5, false),
                                new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .88, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
                        };
                        const helix1 = mkHelix(0, 0xb347ff, .85, .045), helix2 = mkHelix(Math.PI, 0xff2865, .7, .035);
                        const groundGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xc026d3, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
                        groundGlow.scale.set(4.5, 4.5, 1); groundGlow.position.set(0, -15.7, 0);
                        zeroBeam.add(auraBeam, coreBeam, helix1, helix2, groundGlow);
                        zeroBeam.scale.set(1, .02, 1);
                        scene.add(zeroBeam);

                        let struck = false;
                        const cp = C('#a855f7'), cr = C('#ff2865');
                        addFx(1.65, (k, dt) => {
                            if (!zeroBeam) return;
                            const strikeK = clamp(k / .13, 0, 1);
                            const fadeK = k > .78 ? clamp(1 - (k - .78) / .22, 0, 1) : 1;
                            if (strikeK >= 1 && !struck) {
                                struck = true;
                                const cracks = new T.Group(); cracks.name = 'zero-ground-fissures';
                                cracks.position.copy(BP).y = .045; scene.add(cracks);
                                for (let i = 0; i < 22; i++) {
                                    const a = i * Math.PI * 2 / 22, pts = [];
                                    for (let j = 0; j < 7; j++) {
                                        const r = .65 + j * .57, angle = a + Math.sin(j * 7 + i) * .07;
                                        pts.push(new T.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
                                    }
                                    cracks.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({color: i % 2 ? '#F5B544' : '#b347ff', transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false})));
                                }
                                let rubble = 0, emission = 0;
                                addFx(1.17, (q, delta) => {
                                    shake(.09 + q * .06, .18);
                                    cracks.scale.setScalar(.3 + q * .95);
                                    cracks.children.forEach(o => { o.material.opacity = .65 + Math.sin(time * 31) * .3; });
                                    rubble += delta; emission += delta * (low ? 45 : 100);
                                    if (rubble > .15) {
                                        rubble -= .15;
                                        debris(at(BP, [Lf, (rnd() < .5 ? -1 : 1) * 1.8], [Y, .1]), low ? 3 : 5, {rock: true, color: 0x574c66, emissive: 0x7e22ce, ei: .4, size: .23, speed: 4.6});
                                    }
                                    while (emission >= 1) {
                                        emission--;
                                        const p = at(BP, [Lf, (rnd() < .5 ? -1 : 1) * (1.7 + rnd() * .6)]);
                                        particles.emit(p.x, .12, p.z, (rnd() - .5) * .8, 5 + rnd() * 5, (rnd() - .5) * .8, .9, .14, C(rnd() < .5 ? '#b347ff' : '#F5B544'), 1, 0, .4);
                                    }
                                }, () => disposeOwnedGroup(cracks));
                                flashSphere(at(BP, [Y, .5]), 0xc026d3, 2.4, .45);
                                ring(BP, 0xa855f7, 4.6, .8, 0, .07);
                                ring(BP, 0xff2865, 3.3, .65, .06, .09);
                                hitL.color.set(0xb347ff); hitL.position.copy(BP).y = 2.4; hitL.intensity = 10;
                            }
                            zeroBeam.scale.set(1, Math.max(.02, strikeK), 1);
                            coreBeam.material.opacity = .92 * fadeK;
                            auraBeam.material.opacity = .55 * fadeK;
                            helix1.material.opacity = .88 * fadeK;
                            helix2.material.opacity = .88 * fadeK;
                            groundGlow.material.opacity = strikeK * .88 * fadeK;
                            helix1.rotation.y += dt * 7.5;
                            helix2.rotation.y -= dt * 6.2;
                            if (struck) hitL.intensity = 6 * fadeK * (.8 + Math.sin(time * 24) * .2);
                            if (rnd() < dt * (low ? 16 : 42) * fadeK) {
                                const a = rnd() * Math.PI * 2, r = .3 + rnd() * .85;
                                particles.emit(BP.x + Math.cos(a) * r, .15 + rnd() * 2.4, BP.z + Math.sin(a) * r, -Math.sin(a) * 1.4, 1.5 + rnd() * 2.2, Math.cos(a) * 1.4, .65, .12, rnd() < .5 ? cp : cr, .92 * fadeK, 0, .6);
                            }
                        }, disposeZeroBeam);

                        cue(.18, () => {
                            const portalPos = at(BP, [F, .38]);
                            portalStele = new T.Group();
                            portalStele.name = 'entrance-portal-stele';
                            portalStele.position.set(portalPos.x, -6.0, portalPos.z);
                            portalStele.rotation.y = Math.atan2(HP.x - BP.x, HP.z - BP.z);
                            const portalShape = new T.Shape();
                            portalShape.moveTo(-1.48, .32);
                            portalShape.lineTo(1.48, .32);
                            portalShape.lineTo(1.52, 4.25);
                            portalShape.lineTo(.98, 4.9);
                            portalShape.lineTo(0, 5.34);
                            portalShape.lineTo(-.98, 4.9);
                            portalShape.lineTo(-1.52, 4.25);
                            portalShape.closePath();
                            const slabGeo = new T.ExtrudeGeometry(portalShape, { depth: .65, bevelEnabled: true, bevelThickness: .10, bevelSize: .06, bevelSegments: 2 });
                            slabGeo.translate(0, 0, -.325);
                            const slabMat = new T.MeshStandardMaterial({
                                color: 0x100c1e, emissive: C('#7e22ce'), emissiveIntensity: .18,
                                roughness: .9, metalness: .16, flatShading: true, transparent: true, opacity: 1
                            });
                            const slabMesh = new T.Mesh(slabGeo, slabMat);
                            slabMesh.castShadow = true;
                            const seamMat = new T.LineBasicMaterial({ color: '#c084fc', transparent: true, opacity: .88, toneMapped: false });
                            const seams = new T.LineSegments(new T.EdgesGeometry(slabGeo), seamMat);

                            const reliefMesh = new T.Mesh(new T.PlaneGeometry(2.64, 4.35), new T.MeshBasicMaterial({
                                map: reliefTex, transparent: true, opacity: .98, depthWrite: false, toneMapped: false, fog: false
                            }));
                            reliefMesh.position.set(0, 2.66, .438);
                            const reliefGlow = new T.Mesh(new T.PlaneGeometry(2.64, 4.35), new T.MeshBasicMaterial({
                                map: reliefTex, color: style.primary, transparent: true, blending: T.AdditiveBlending, opacity: .34, depthWrite: false, toneMapped: false, fog: false
                            }));
                            reliefGlow.position.set(0, 2.66, .446);

                            const ringOuter = new T.Mesh(new T.PlaneGeometry(5.4, 5.4), new T.MeshBasicMaterial({
                                map: circTex('#a855f7'), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false, fog: false
                            }));
                            ringOuter.position.set(0, 1.65, 0); ringOuter.rotation.x = -Math.PI / 2 + .22;
                            const ringInner = new T.Mesh(new T.PlaneGeometry(4.8, 4.8), new T.MeshBasicMaterial({
                                map: circTex('#F5B544'), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0, toneMapped: false, fog: false
                            }));
                            ringInner.position.set(0, 3.6, 0); ringInner.rotation.x = Math.PI / 2 - .3;
                            const portalGlow = new T.Sprite(new T.SpriteMaterial({
                                map: glowTex(), color: '#a855f7', transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false
                            }));
                            portalGlow.scale.set(4.8, 6.2, 1);
                            portalGlow.position.set(0, 2.7, .46);
                            // Layered stone footing and raised, bevelled border, all owned by the portal.
                            const stonePart = (geo, x, y, z) => {
                                const part = new T.Mesh(geo, slabMat); part.position.set(x, y, z);
                                part.castShadow = true; portalStele.add(part); return part;
                            };
                            stonePart(new T.BoxGeometry(3.4, .24, .85), 0, .12, 0);
                            stonePart(new T.BoxGeometry(3.2, .2, .8), 0, .34, 0);
                            for (const side of [-1, 1]) {
                                stonePart(new T.BoxGeometry(.16, 3.75, .18), side * 1.38, 2.38, .36);
                                const crown = stonePart(new T.BoxGeometry(.20, 1.18, .19), side * .94, 4.69, .36);
                                crown.rotation.z = side * .94;
                            }
                            // Raised luminous cuts run down the stone rails, in this guardian's colour.
                            for (const side of [-1, 1]) for (let row = 0; row < 7; row++) {
                                const rune = new T.Group(); rune.position.set(side * 1.39, .75 + row * .49, .465);
                                for (let stroke = 0; stroke < 3; stroke++) {
                                    const cut = new T.Mesh(new T.BoxGeometry(.025, .19, .015), new T.MeshBasicMaterial({color: style.primary, transparent: true, opacity: .95, toneMapped: false}));
                                    cut.position.set((stroke - 1) * .044, stroke === 1 ? .04 : 0, 0);
                                    cut.rotation.z = (stroke - 1) * .7; rune.add(cut);
                                }
                                portalStele.add(rune);
                            }
                            ringOuter.name = 'zero-rune-orbit-purple'; ringInner.name = 'zero-rune-orbit-gold';
                            const chains = new T.Group(); chains.name = 'zero-energy-chains';
                            for (const side of [-1, 1]) {
                                const shoulder = new T.Vector3(side * 1.23, 4.58, 0);
                                const sky = new T.Vector3(side * 5.3, 13.5, -1.6);
                                const direction = sky.clone().sub(shoulder).normalize();
                                for (let j = 0; j < (low ? 22 : 34); j++) {
                                    const link = new T.Mesh(new T.TorusGeometry(.135, .035, 5, 10),
                                        new T.MeshBasicMaterial({color: j % 2 ? '#ff2865' : '#b347ff', transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false}));
                                    link.position.lerpVectors(shoulder, sky, j / ((low ? 22 : 34) - 1));
                                    link.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction);
                                    link.rotateY(j % 2 ? Math.PI / 2 : 0); link.scale.y = 1.5;
                                    chains.add(link);
                                }
                            }
                            chains.visible = false; portalStele.add(chains);
                            portalStele.add(slabMesh, seams, ringOuter, ringInner, reliefMesh, reliefGlow, portalGlow);
                            portalStele.userData = { slabMat, seamMat, ringOuter, ringInner, reliefMesh, reliefGlow, portalGlow, chains };
                            scene.add(portalStele);

                            debris(at(BP, [Y, .18]), low ? 8 : 18, { rock: true, color: 0x574c66, emissive: 0x7e22ce, ei: .25, size: .14, speed: 3.6 });
                            addFx(1.18, (k, dt) => {
                                if (!portalStele) return;
                                shake(.075 + k * .055, .18);
                                const s = clamp(k, 0, 1), e = s * s * (3 - 2 * s);
                                portalStele.position.y = -6.0 * (1 - e);
                                const mk = clamp((k - .1) / .9, 0, 1);
                                ringOuter.scale.setScalar(.35 + mk * .65); ringOuter.material.opacity = mk * .42;
                                ringInner.scale.setScalar(.35 + mk * .65); ringInner.material.opacity = mk * .38;
                                portalGlow.material.opacity = mk * .34;
                                reliefGlow.material.opacity = .22 + mk * .24 + Math.sin(time * 10) * .06;
                                ringOuter.rotation.z += dt * 7.4;
                                ringInner.rotation.z -= dt * 9.0;
                                if (rnd() < dt * (low ? 14 : 32)) {
                                    const ang = time * 5.2 + rnd() * 6.28, rad = 1.25;
                                    particles.emit(BP.x + Math.cos(ang) * rad, .2 + rnd() * 2.2, BP.z + Math.sin(ang) * rad, (rnd() - .5) * .6, 1.0 + rnd() * 1.1, (rnd() - .5) * .6, .8, .14, C(rnd() < .5 ? '#a855f7' : '#8c837a'), .8, 0, .8);
                                }
                            }, () => {
                                if (!portalStele || E.over) return;
                                portalStele.position.y = 0; chains.visible = true;
                                own(() => addFx(2.2, (k, dt) => {
                                    if (!portalStele) return;
                                    ringOuter.rotation.z += dt * 8; ringInner.rotation.z -= dt * 10;
                                }));
                            });
                        });
                    } else {
                        lights(.18);
                        window.SFX?.play('bossRise');
                        shake(.16, 1.4);
                        cue(.65, () => { window.SFX?.play('enrage'); shake(.18, .75); });
                        magicCircle(BP.clone().setY(.06), null, '#DC2346', 3.6, 2.1, true);
                        magicCircle(BP.clone().setY(.08), null, '#FFD27A', 2.5, 2.0, true);

                        // 5 tia sét phân nhánh Đỏ–Vàng–Tím giáng liên hoàn quanh rìa đảo đá, chớp sáng sàn & mây bão
                        const boltSpecs = [
                            { delay: .05, ang: .55, rad: 4.8, col: '#DC2346' },
                            { delay: .32, ang: 2.15, rad: 5.3, col: '#FFD27A' },
                            { delay: .58, ang: 3.65, rad: 4.9, col: '#A855F7' },
                            { delay: .86, ang: 4.95, rad: 5.4, col: '#DC2346' },
                            { delay: 1.12, ang: 1.25, rad: 5.1, col: '#FFD27A' }
                        ];
                        boltSpecs.forEach((bs) => {
                            cue(bs.delay, () => {
                                const end = new T.Vector3(Math.cos(bs.ang) * bs.rad, .12, Math.sin(bs.ang) * bs.rad);
                                lightning(at(end, [Y, 14]), end, bs.col, .22);
                                ring(end, bs.col, 2.8, .55, 0, .08);
                                burst(end, 16, [bs.col, '#ffffff'], 3.8, .12, .55, 1.2);
                                hitL.color.set(bs.col); hitL.position.set(end.x, 4.5, end.z); hitL.intensity = 22;
                                addFx(.26, k => { hitL.intensity = 22 * (1 - k); });
                                arena.flashStorm && arena.flashStorm(1);
                                shake(.22, .18);
                            });
                        });

                        // Hố Đen Nhật Thực 3D khổng lồ mở ra tại BP, hút hạt ánh sáng khắp sân đấu xoáy vào tâm
                        cue(.1, () => {
                            const bhPos = at(BP, [Y, 1.75]);
                            const diskTex = createEclipseDiskTexture();
                            zeroBlackHole = new T.Group();
                            zeroBlackHole.name = 'zero-eclipse-blackhole';
                            zeroBlackHole.position.copy(bhPos);
                            zeroBlackHole.lookAt(HP.x, 1.75, HP.z);

                            const coreSphere = new T.Mesh(new T.SphereGeometry(.92, 28, 18), new T.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false }));
                            coreSphere.renderOrder = 4;
                            const photonGold = new T.Mesh(new T.TorusGeometry(.98, .055, 10, 64), new T.MeshBasicMaterial({ color: 0xFFD27A, transparent: true, opacity: .96, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
                            const photonRed = new T.Mesh(new T.TorusGeometry(1.16, .04, 8, 64), new T.MeshBasicMaterial({ color: 0xDC2346, transparent: true, opacity: .88, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));

                            const diskGroup1 = new T.Group(); diskGroup1.rotation.set(.34, -.22, 0);
                            const disk1 = new T.Mesh(new T.RingGeometry(1.0, 2.95, 64), new T.MeshBasicMaterial({ map: diskTex, transparent: true, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
                            diskGroup1.add(disk1);

                            const diskGroup2 = new T.Group(); diskGroup2.rotation.set(-.28, .25, 0);
                            const disk2 = new T.Mesh(new T.RingGeometry(1.25, 3.35, 64), new T.MeshBasicMaterial({ map: diskTex, color: 0xC084FC, transparent: true, opacity: .58, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
                            diskGroup2.add(disk2);

                            const coronaRed = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xB91438, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .78, fog: false }));
                            coronaRed.scale.setScalar(7.8);
                            const coronaGold = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xFFD27A, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .68, fog: false }));
                            coronaGold.scale.setScalar(4.4);

                            zeroBlackHole.add(coronaRed, coronaGold, diskGroup2, diskGroup1, photonRed, photonGold, coreSphere);
                            zeroBlackHole.userData = { disk1, disk2, photonGold, coronaRed, coronaGold, bhPos };
                            zeroBlackHole.scale.setScalar(.04);
                            scene.add(zeroBlackHole);

                            const bhCols = [C('#FFD27A'), C('#DC2346'), C('#A855F7'), C('#FFF1C0')];
                            addFx(1.3, (k, dt) => {
                                if (!zeroBlackHole) return;
                                const openK = 1 - Math.pow(1 - clamp(k / .55, 0, 1), 3);
                                zeroBlackHole.scale.setScalar(lerp(.04, 1.18, openK));
                                disk1.rotation.z += dt * 4.8;
                                disk2.rotation.z -= dt * 3.2;
                                photonGold.scale.setScalar(1 + Math.sin(time * 18) * .035);
                                coronaRed.material.opacity = .62 + Math.sin(time * 10) * .16;
                                const n = low ? 5 : 14;
                                for (let i = 0; i < n; i++) {
                                    const a = rnd() * 6.283, rad = 3.8 + rnd() * 4.2, py = .2 + rnd() * 5.2;
                                    const px = Math.cos(a) * rad, pz = Math.sin(a) * rad, life = .42 + rnd() * .28;
                                    particles.emit(px, py, pz,
                                        (bhPos.x - px) / life - Math.sin(a) * 2.4,
                                        (bhPos.y - py) / life,
                                        (bhPos.z - pz) / life + Math.cos(a) * 2.4,
                                        life, .11 + rnd() * .09, bhCols[(rnd() * 4) | 0], .95, 0, 0);
                                }
                            });
                        });
                    }
                });

                // ---- NHỊP 3 (2.8s – 4.3s/4.4s): Boss bước ra + bung Khiên 3D -> Khung Phép Thuật lơ lửng ----
                cue(2.8, () => {
                    boss.root.visible = true;
                    boss.flash(style.primary, .58);
                    if (id <= 4) {
                        boss.play('attack', { ts: .95, cap: 1.35 });
                        window.SFX?.play('impactThud', true);
                        shake(.48, .65);
                        hitL.color.set('#f3d4ff'); hitL.position.copy(BP).y = 4; hitL.intensity = 38;
                        addFx(.55, k => { hitL.intensity = 38 * Math.pow(1 - k, 2); });
                        arena.flashStorm && arena.flashStorm(1);
                        ring(BP, '#b347ff', 10.5, .85, 0, .17);
                        ring(BP, '#F5B544', 8.5, .7, .07, .13);
                        if (portalStele) for (const side of [-1, 1]) {
                            lightning(portalStele.localToWorld(new T.Vector3(side * 1.4, 5, .48)), portalStele.localToWorld(new T.Vector3(side * 1.4, .3, .48)), '#b347ff', .19);
                        }
                        const bossStart = at(BP, [F, .48]);
                        boss.root.position.set(bossStart.x, 0, bossStart.z);
                        boss.root.scale.setScalar(.76);
                        addFx(.62, (k) => {
                            const e = 1 - Math.pow(1 - k, 3);
                            boss.root.position.lerpVectors(bossStart, BP, e);
                            boss.root.position.y = Math.sin(k * Math.PI) * .06;
                            boss.root.scale.setScalar(lerp(.76, 1, e));
                        }, () => { boss.root.position.copy(BP); boss.root.scale.set(1, 1, 1); });
                        const portalWave = new T.Mesh(new T.RingGeometry(.75, 1, 48), new T.MeshBasicMaterial({
                            color: style.primary, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: .9, toneMapped: false, fog: false
                        }));
                        portalWave.position.copy(at(BP, [Y, 1.45], [F, -.22]));
                        portalWave.lookAt(HP.x, 1.45, HP.z);
                        scene.add(portalWave);
                        addFx(.52, (k) => { portalWave.scale.setScalar(.4 + k * 2.5); portalWave.material.opacity = .9 * (1 - k); }, () => { scene.remove(portalWave); portalWave.geometry.dispose(); portalWave.material.dispose(); });
                        if (portalStele) {
                            const { ringOuter, ringInner, reliefGlow, portalGlow } = portalStele.userData;
                            addFx(.48, (k, dt) => {
                                if (!portalStele) return;
                                ringOuter.rotation.z += dt * 3.8;
                                ringInner.rotation.z -= dt * 4.6;
                                reliefGlow.material.opacity = .55 + Math.sin(k * Math.PI) * .4;
                                portalGlow.material.opacity = .48 + Math.sin(k * Math.PI) * .35;
                            });
                        }
                        flashSphere(at(BP, [Y, 1.45], [F, -.2]), style.primary, 2.2, .45);
                        ring(BP, style.secondary, 5.0, .85, 0, .08);
                        ring(BP, style.primary, 3.6, .7, .08, .12);
                        burst(at(BP, [Y, 1.35]), 70, [style.primary, style.secondary, '#fff6cb'], 5.2, .13, .85, 1.4);
                        shake(.24, .45);
                    } else {
                        boss.play('skill', { ts: .95, cap: 1.55 });
                        const zeroStart = at(BP, [F, .55], [Y, .35]);
                        boss.root.position.copy(zeroStart);
                        boss.root.scale.setScalar(.62);
                        addFx(.62, (k) => {
                            const e = 1 - Math.pow(1 - k, 3);
                            boss.root.position.lerpVectors(zeroStart, BP, e);
                            boss.root.scale.setScalar(lerp(.62, 1, e));
                        }, () => { boss.root.position.copy(BP); boss.root.scale.set(1, 1, 1); });

                        const bhPos = at(BP, [Y, 1.75]);
                        flashSphere(bhPos, 0xFFD27A, 3.6, .45);
                        flashSphere(bhPos, 0xDC2346, 4.4, .55);
                        ring(BP, 0xDC2346, 9.5, .95, 0, .08);
                        ring(BP, 0xFFD27A, 7.6, .85, .06, .11);
                        ring(BP, 0xA855F7, 6.2, .78, .12, .13);
                        groundRing(BP, '#FFD27A', 48, .6, 7.5);
                        burst(bhPos, 110, ['#DC2346', '#FFD27A', '#A855F7', '#FFF6CB'], 6.8, .15, .95, 1.5);
                        arena.flashStorm && arena.flashStorm(1);
                        shake(.38, .55);

                        if (zeroBlackHole) {
                            const { disk1, disk2, coronaRed } = zeroBlackHole.userData;
                            addFx(.55, (k, dt) => {
                                if (!zeroBlackHole) return;
                                disk1.rotation.z += dt * 6.5;
                                disk2.rotation.z -= dt * 4.5;
                                coronaRed.material.opacity = .85 + Math.sin(k * Math.PI) * .15;
                            });
                        }
                    }
                    window.SFX?.play('rage');
                    $q(ov, '.be-ban').classList.add('on');
                });
                cue(2.95, () => { if (!wardBroken) wardGoal = 1; });
                if (id <= 4) {
                    cue(3.30, () => {
                        if (!portalStele) return;
                        const { slabMat, seamMat, ringOuter, ringInner, reliefMesh, reliefGlow, portalGlow } = portalStele.userData;
                        burst(at(BP, [Y, 1.6]), 42, ['#a855f7', style.primary, style.secondary, '#ffffff'], 3.5, .12, .75, .7);
                        addFx(.32, (k) => {
                            if (!portalStele) return;
                            const fade = 1 - k;
                            slabMat.emissiveIntensity = .2 + k * 2.4;
                            portalStele.traverse(o => {
                                if (o.material) o.material.opacity = fade * (o === reliefGlow ? .8 : .95);
                            });
                            for (let i = 0; i < (low ? 4 : 10); i++) {
                                const p = portalStele.localToWorld(new T.Vector3((rnd() - .5) * 3.4, rnd() * 9, (rnd() - .5) * .85));
                                particles.emit(p.x, p.y, p.z, (rnd() - .5) * 2.2, 5 + rnd() * 7, (rnd() - .5) * 2.2, 1, .14, C(i % 2 ? '#b347ff' : style.secondary), 1, 0, .2);
                            }
                            portalStele.scale.setScalar(1 - k * .26);
                        }, disposePortalStele);
                    });
                    cue(3.38, () => {
                        const p0 = at(BP, [Y, 1.7]), p2 = at(BP, [Y, 7.5]), p1 = p0.clone().lerp(p2, .45).add(new T.Vector3(0, 1.85, 0));
                        const streamGrp = new T.Group();
                        const streamCore = new T.Mesh(new T.SphereGeometry(.22, 14, 10), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
                        const streamHalo = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: style.primary, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .95, fog: false }));
                        streamHalo.scale.setScalar(2.4);
                        streamGrp.add(streamCore, streamHalo);
                        streamGrp.position.copy(p0);
                        scene.add(streamGrp);
                        const c1 = C(style.primary), c2 = C(style.secondary), cw = C('#ffffff');
                        addFx(.54, (k) => {
                            const ik = 1 - k;
                            streamGrp.position.set(
                                ik * ik * p0.x + 2 * ik * k * p1.x + k * k * p2.x,
                                ik * ik * p0.y + 2 * ik * k * p1.y + k * k * p2.y,
                                ik * ik * p0.z + 2 * ik * k * p1.z + k * k * p2.z
                            );
                            streamHalo.scale.setScalar(2.2 + Math.sin(k * 24) * .35);
                            const cnt = low ? 2 : 5;
                            for (let i = 0; i < cnt; i++) {
                                const col = i % 3 === 0 ? cw : (i % 2 ? c1 : c2);
                                particles.emit(
                                    streamGrp.position.x + (rnd() - .5) * .25,
                                    streamGrp.position.y + (rnd() - .5) * .25,
                                    streamGrp.position.z + (rnd() - .5) * .25,
                                    (rnd() - .5) * .9, 1.2 + rnd() * 1.6, (rnd() - .5) * .9,
                                    .52 + rnd() * .25, .11 + rnd() * .07, col, .95, 0, 1.2
                                );
                            }
                        }, () => {
                            scene.remove(streamGrp);
                            streamCore.geometry.dispose(); streamCore.material.dispose();
                            streamHalo.material.dispose();
                        });
                    });
                } else {
                    cue(3.35, () => {
                        if (!zeroBlackHole) return;
                        const { disk1, disk2, bhPos } = zeroBlackHole.userData;
                        burst(bhPos, 54, ['#DC2346', '#FFD27A', '#A855F7', '#ffffff'], 4.2, .13, .75, .6);
                        addFx(.34, (k, dt) => {
                            if (!zeroBlackHole) return;
                            zeroBlackHole.scale.setScalar(lerp(1.18, .05, k * k));
                            disk1.rotation.z += dt * 12;
                            disk2.rotation.z -= dt * 9;
                        }, disposeBlackHole);
                    });
                    cue(3.55, () => {
                        const p0 = at(BP, [Y, 1.75]), p2 = at(BP, [Y, 7.5]), p1 = p0.clone().lerp(p2, .45).add(new T.Vector3(0, 1.9, 0));
                        const streamGrp = new T.Group();
                        const streamCore = new T.Mesh(new T.SphereGeometry(.24, 14, 10), new T.MeshBasicMaterial({ color: 0xFFD27A, toneMapped: false, fog: false }));
                        const streamHalo = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xDC2346, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .95, fog: false }));
                        streamHalo.scale.setScalar(2.8);
                        streamGrp.add(streamCore, streamHalo);
                        streamGrp.position.copy(p0);
                        scene.add(streamGrp);
                        const cRed = C('#DC2346'), cGold = C('#FFD27A'), cw = C('#FFF6CB');
                        addFx(.46, (k) => {
                            const ik = 1 - k;
                            streamGrp.position.set(
                                ik * ik * p0.x + 2 * ik * k * p1.x + k * k * p2.x,
                                ik * ik * p0.y + 2 * ik * k * p1.y + k * k * p2.y,
                                ik * ik * p0.z + 2 * ik * k * p1.z + k * k * p2.z
                            );
                            streamHalo.scale.setScalar(2.4 + Math.sin(k * 28) * .4);
                            const cnt = low ? 2 : 6;
                            for (let i = 0; i < cnt; i++) {
                                const col = i % 3 === 0 ? cw : (i % 2 ? cRed : cGold);
                                particles.emit(
                                    streamGrp.position.x + (rnd() - .5) * .28,
                                    streamGrp.position.y + (rnd() - .5) * .28,
                                    streamGrp.position.z + (rnd() - .5) * .28,
                                    (rnd() - .5) * .9, 1.2 + rnd() * 1.6, (rnd() - .5) * .9,
                                    .5 + rnd() * .24, .12 + rnd() * .07, col, .95, 0, 1.1
                                );
                            }
                        }, () => {
                            scene.remove(streamGrp);
                            streamCore.geometry.dispose(); streamCore.material.dispose();
                            streamHalo.material.dispose();
                        });
                    });
                }
                const tBeat4 = id === 5 ? 4.4 : 4.3, dropDur = id === 5 ? .68 : .75;
                cue(tBeat4, () => {
                    $q(ov, '.be-ban').classList.replace('on', 'off');
                    window.SFX?.play('heroPortal');
                    const comet = mesh(new T.CylinderGeometry(.035, .65, 5.6, 16, 1, true), 0x65bbff, .7);
                    const core = mesh(new T.CylinderGeometry(.022, .27, 3.5, 12, 1, true), 0xffda78, .94);
                    const head = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x8edaff, blending: T.AdditiveBlending, transparent: true, depthWrite: false }));
                    head.scale.set(2.7, 2.7, 1);
                    scene.add(head);
                    addFx(dropDur + .03, () => {}, () => { scene.remove(head); head.material.dispose(); });
                    hero.root.position.copy(HP).y = 14;
                    hero.root.visible = true;
                    const blue = C('#79cfff'), gold = C('#ffd77a');
                    addFx(dropDur, (k) => {
                        const height = 14 * (1 - k * k * k), fade = Math.min(1, (1 - k) * 18);
                        hero.root.position.y = height;
                        comet.position.copy(HP).y = height + 3.26;
                        core.position.copy(HP).y = height + 1.95;
                        head.position.copy(HP).y = height + .85;
                        comet.material.opacity = .32 * fade;
                        core.material.opacity = .5 * fade;
                        head.material.opacity = .52 * fade;
                        for (let j = 0; j < (low ? 2 : 5); j++) {
                            particles.emit(HP.x + (rnd() - .5), height + .4 + rnd() * 3.8, HP.z + (rnd() - .5),
                                (rnd() - .5) * 2, 1.8 + rnd() * 3.2, (rnd() - .5) * 2, .42, .12, rnd() < .5 ? blue : gold, fade, 2, .5);
                        }
                    });
                    cue(dropDur, () => {
                        hero.root.position.copy(HP);
                        hero.play('attack', { ts: 1.55, cap: .58 });
                        impactFlash(at(HP, [Y, .62]), 0xffdf85, true);
                        ring(HP, 0x60c8ff, 6.5, .72, 0, .07);
                        ring(HP, 0xffcc65, 4.8, .62, .04, .11);
                        groundRing(HP, '#60c8ff', 28, .4, 5.2);
                        debris(at(HP, [Y, .18]), low ? 12 : 28, { rock: true, color: 0x746c69, size: .18, speed: 5.2 });
                        burst(HP.clone().setY(.22), 54, ['#60c8ff', '#ffd77a', '#ffffff'], 5, .22, .85, 1);
                        shake(.45, .42);
                    });
                });
                cue(5.22, () => lights(1));
                cue(5.42, () => { ov.classList.add('out'); });
                cue(5.8, () => finish(false));
            });
            collecting = false;
            if (opts.story) advance();
        };
        whenReady(run);
        return true;
    };
    const $q = (el, sel) => el.querySelector(sel);

    /* ---- (Phiên 2.13) TỤ LỰC & TUYỆT KỸ BOSS ----
       charged: vòng hào quang đỏ-cam xoáy quanh Boss + hạt lửa bay lên. Cắt chiêu (breakCharge) → vòng vỡ thành mảnh sáng + Boss khựng.
       playBossUltimate: sân tối sầm, camera thấp cận cảnh, dải tên chiêu đỏ-vàng, rồi chiêu BOSS_SPECIAL[ải] (đúng tên chiêu của từng ải). */
    let chg = null;
    // Procedural light only: fixed particle buffers, no network textures or solid rings.
    const chargePalette = {
        1: [0x62cfff, 0xe4faff], 2: [0x8529df, 0xe3b85b],
        3: [0xffce58, 0xfff4d7], 4: [0xff3915, 0xffac32], 5: [0x9e163e, 0xffb847]
    };
    const setCharged = (on, quiet) => {
        if (!!chg === !!on) return;
        if (on) {
            const id = Number(st.id), palette = chargePalette[id] || chargePalette[1];
            const g = new T.Group(); g.name = 'boss-rage-' + id; g.position.copy(BP); scene.add(g);
            const mat = (color, opacity) => new T.LineBasicMaterial({ color, transparent: true, opacity,
                blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
            const sprite = (color, opacity, x, y, z, sx, sy) => {
                const o = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color, opacity, transparent: true,
                    blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
                o.position.set(x, y, z); o.scale.set(sx, sy, 1); g.add(o); return o;
            };
            const mist = [];
            for (let i = 0; i < (low ? 4 : 8); i++) mist.push(sprite(id === 2 && i % 2 ? 0x6e143f : id === 5 && i % 2 ? 0x641b87 : palette[0], .12, 0, 0, 0, 1.4, id === 3 ? 5 : .8));
            // Branching cracks lie flat on the floor; eclipse is a broken back halo in local XY.
            const vertices = [];
            if (id === 1 || id === 4 || id === 5) {
                const n = id === 5 ? 100 : 70, radius = id === 5 ? 1.5 : 1.9;
                for (let i = 0; i < n; i++) {
                    const a = i / n * Math.PI * 2, b = (i + .8) / n * Math.PI * 2;
                    const r = radius + (id === 5 ? .03 : (rnd() - .5) * .25);
                    const point = (angle, rad) => id === 5 ? [Math.cos(angle) * rad, 2.25 + Math.sin(angle) * rad, -.65] : [Math.cos(angle) * rad, .055, Math.sin(angle) * rad];
                    vertices.push(...point(a, r), ...point(b, r));
                    if (id !== 5 && i % 3 === 0) vertices.push(...point(a, r), ...point(a + .12, r * (.55 + rnd() * .25)));
                }
                const cracks = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(vertices, 3)), mat(palette[0], .85));
                cracks.name = id === 5 ? 'eclipse-back-halo' : 'floor-fissures'; g.add(cracks);
                if (id === 5) g.rotation.y = boss ? boss.root.rotation.y : 0;
            }
            const count = low ? 64 : 160, positions = new Float32Array(count * 3), colors = new Float32Array(count * 3), seeds = [];
            for (let i = 0; i < count; i++) {
                seeds.push({ phase: rnd(), angle: rnd() * Math.PI * 2, radius: .6 + rnd() * 1.3, speed: .18 + rnd() * .35 });
                const col = new T.Color(palette[i % 4 === 0 ? 1 : 0]); col.toArray(colors, i * 3);
            }
            const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
            geometry.attributes.position.setUsage(T.DynamicDrawUsage); geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
            const points = new T.Points(geometry, new T.PointsMaterial({ map: glowTex(), size: id === 1 ? .12 : .17,
                vertexColors: true, transparent: true, opacity: .9, blending: T.AdditiveBlending,
                depthWrite: false, toneMapped: false, fog: false })); points.frustumCulled = false; points.name = 'rage-particles'; g.add(points);
            // Separate narrow rising rays for holy power; faceted shards for ice.
            const accents = [];
            if (id === 1 || id === 3) for (let i = 0; i < (low ? 6 : 14); i++) {
                const o = id === 1 ? new T.Mesh(new T.OctahedronGeometry(.065), new T.MeshBasicMaterial({color: palette[1], transparent:true, opacity:.7, blending:T.AdditiveBlending, depthWrite:false, toneMapped:false, fog:false})) :
                    new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, .6 + rnd(), 0)]), mat(palette[1], .7));
                g.add(o); accents.push(o);
            }
            const glyphs = [], textures = [];
            if (id === 2) ['?', '?', '?', '?', '?'].forEach((symbol, i) => {
                const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
                const ctx = canvas.getContext('2d'); ctx.font = '44px serif'; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.fillText(symbol, 32, 48);
                const tex = new T.CanvasTexture(canvas); textures.push(tex);
                const o = sprite(i % 2 ? palette[1] : palette[0], .8, 0, 0, 0, .3, .3); o.material.map = tex; glyphs.push(o);
            });
            let lightning = null;
            if (id === 2 || id === 5) {
                lightning = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array(6 * 6 * 3), 3)), mat(id === 2 ? 0xc68cff : 0xff3151, .85));
                lightning.geometry.attributes.position.setUsage(T.DynamicDrawUsage); lightning.frustumCulled = false; g.add(lightning);
            }
            const lamps = [];
            if (id === 1 || id === 4) {
                const names = id === 1 ? [/LeftHand$/i, /RightHand$/i] : [/LeftShoulder$/i, /RightShoulder$/i, /Head$/i];
                names.forEach((pattern, i) => {
                    let anchor = null; if (boss) boss.obj.traverse(o => { if (o.isBone && pattern.test(o.name)) anchor = o; });
                    const light = new T.PointLight(palette[0], 1.4, 3.5, 2); g.add(light);
                    const halo = sprite(palette[0], .6, 0, 0, 0, .5, .5);
                    lamps.push({light, halo, anchor, fallback: new T.Vector3(i === 2 ? 0 : (i ? 1 : -1), i === 2 ? 3.7 : 2.3, 0)});
                });
            }
            chg = { g, id, palette, mist, points, seeds, accents, glyphs, textures, lightning, lamps, elapsed: 0, boltTime: 0, world: new T.Vector3() };
            chargeUpd(0);
            if (boss) boss.flash(palette[0], .5);
        } else {
            const c = chg; chg = null;
            if (!quiet) {
                const p = new T.Vector3(BP.x, 1.05, BP.z);
                for (let j = 0; j < 3; j++) for (let i = 0; i < (low ? 10 : 26); i++) {
                    const a = i / (low ? 10 : 26) * Math.PI * 2 + rnd(), r = 1.1 + j * .35;
                    particles.emit(p.x + Math.cos(a) * r, p.y + (rnd() - .5) * .6, p.z + Math.sin(a) * r,
                        Math.cos(a) * (3 + rnd() * 3), 1 + rnd() * 3, Math.sin(a) * (3 + rnd() * 3),
                        .9 + rnd() * .5, .12 + rnd() * .1, new T.Color(c.palette[i % 2]), 1, 3, 1.2);
                }
                flashSphere(p, c.palette[1], 2.4, .35); ring(BP, c.palette[0], 5, .7, 0); shake(.2, .35);
                if (boss) { boss.play('hit', { ts: CFG.speed.hit, cap: .95 }); boss.flash(0xffffff, .3); nudge(boss, F, .4, .5); }
            }
            scene.remove(c.g); c.g.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); });
            c.textures.forEach(tex => tex.dispose());
        }
    };
    const chargeUpd = (dt) => {
        if (!chg) return;
        const c = chg, t = c.elapsed += dt, id = c.id;
        c.g.position.copy(boss ? boss.root.position : BP);
        const pos = c.points.geometry.attributes.position;
        for (let i = 0; i < c.seeds.length; i++) {
            const s = c.seeds[i], u = (s.phase + t * s.speed * (id === 4 ? 1.8 : 1)) % 1;
            const a = s.angle + (id === 1 ? -1 : 1) * (t * 1.7 + u * 5);
            const r = id === 5 ? s.radius * (1 - u) : s.radius * (id === 3 ? .7 : 1 - u * .35);
            const y = id === 5 ? 2.1 + (s.phase - .5) * 4 * (1 - u) : .1 + u * (id === 2 ? 2.6 : 4.4);
            pos.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
        }
        pos.needsUpdate = true;
        c.mist.forEach((o, i) => {
            const a = i / c.mist.length * Math.PI * 2 + t * (id === 1 ? -.65 : .6);
            const r = id === 5 ? 1.1 * (1 - (t * .3 + i / c.mist.length) % 1) : 1.15;
            o.position.set(Math.cos(a) * r, id === 3 ? 2.3 : id === 2 ? .18 : id === 5 ? 2.1 : .5 + (i % 3) * .6, Math.sin(a) * r);
            o.material.opacity = (id === 3 ? .085 : .14) + Math.sin(t * 4 + i) * .035;
        });
        c.accents.forEach((o, i) => {
            const u = (i / c.accents.length + t * .45) % 1, a = i * 2.4 - (id === 1 ? t * 2 : 0);
            o.position.set(Math.cos(a) * 1.25, .15 + u * 4, Math.sin(a) * 1.25);
            o.material.opacity = Math.sin(u * Math.PI) * .85;
            if (id === 1) o.rotation.set(t + i, t * 2, i);
        });
        c.glyphs.forEach((o, i) => { const a = t * .6 + i * Math.PI * 2 / c.glyphs.length; o.position.set(Math.cos(a) * 1.6, 1.1 + Math.sin(t + i) * .3, Math.sin(a) * 1.6); o.material.rotation = Math.sin(t + i) * .2; });
        if (c.lightning) {
            c.boltTime -= dt;
            if (c.boltTime <= 0) {
                c.boltTime = .1 + rnd() * .18;
                const p = c.lightning.geometry.attributes.position;
                for (let bolt = 0; bolt < 6; bolt++) {
                    const a = rnd() * Math.PI * 2, r = 1 + rnd() * .5;
                    let x = Math.cos(a) * r, y = .3 + rnd() * 2.8, z = Math.sin(a) * r;
                    for (let j = 0; j < 3; j++) {
                        const k = (bolt * 3 + j) * 2; p.setXYZ(k, x, y, z);
                        x += (rnd() - .5) * .4; y += .18 + rnd() * .3; z += (rnd() - .5) * .4; p.setXYZ(k + 1, x, y, z);
                    }
                }
                p.needsUpdate = true;
            }
            c.lightning.visible = c.boltTime > .08;
        }
        c.g.updateMatrixWorld(true);
        c.lamps.forEach((o, i) => {
            if (o.anchor) { o.anchor.getWorldPosition(c.world); c.g.worldToLocal(c.world); o.light.position.copy(c.world); }
            else o.light.position.copy(o.fallback);
            if (id === 4 && i === 2) o.light.position.y += .35;
            o.halo.position.copy(o.light.position); o.light.intensity = 1.4 + Math.sin(t * 13 + i * 2) * .45;
        });
    };
    const BOSS_ULT_NAME = { 1: 'ĐỊA CHẤN CỔ NGỮ', 2: 'BÃO HẠNG TỬ', 3: 'GƯƠNG VỠ ĐẢO DẤU', 4: 'VỤ NỔ PHÂN PHỐI', 5: 'NHẬT THỰC SỐ 0' };
    const playBossUltimate = (cb) => {
        if (S.busy || S.defeated || S.dead) return false;
        lock();
        whenReady(() => {
            if (!boss) return heroIdleFail(cb);
            lights(.1); goCam('bossSpecial', 3); shake(.1, 1);
            later(.15, () => ultBanner(BOSS_ULT_NAME[st.id] || BOSS_ULT_NAME[1], 'boss'));
            const len = boss.play('skill', { ts: .85, cap: 3.6 }), waveT = Math.max(1.0, Math.min(len * CFG.fire.bossSkill + .5, 2.0));
            boss.flash(0xFF4A1A, 1);
            later(waveT, () => {
                window.SFX?.play('bossSkill', st.id);
                setCharged(false, true);
                let done = false;
                const hit = () => { if (done) return; done = true; combatImpact(hero, rimC, true); safe(() => cb && cb()); ring(HP, 0xFF4A1A, 6, .9, 0); ring(HP, 0xFFD27A, 4, .8, .15); shake(.6, .8); lights(.7); backToBattle(1.4); unlockAfter(2.0); };
                const total = (BOSS_SPECIAL[st.id] || BOSS_SPECIAL[1])(hit);
                later(.3, () => goCam(st.id === 5 ? 'battle' : st.id === 3 ? 'bossSpecial' : 'heroHit', 4));
                later((total || 2) * .55, () => { if (st.id !== 5) goCam('heroHit', 6); });
                later((total || 2) + .8, hit);
            });
        });
        return true;
    };

    /* ---- animator cho app.js ---- */
    const heroAn = {
        attack: (to, cb) => playHeroBasic(cb), skill: (to, cb) => playHeroSkill(cb), ult: (to, cb) => playHeroUltimate(cb),
        hit: () => { safe(playHeroHit); return true; }, defeat: () => true, idle: () => { if (hero && !hero.dead) hero.play('idle'); }, destroy: () => {}
    };
    const bossAn = {
        attack: (to, cb) => playBossBasicAttack(cb), skill: (to, cb) => playBossSpecialSkill(cb), ult: (to, cb) => playBossUltimate(cb), charge: (on) => { if (on) window.SFX?.play('charge'); setCharged(on); }, breakCharge: () => setCharged(false),
        hit: () => { safe(playBossHit); return true; }, defeat: () => playBossDefeat(), idle: () => { if (boss && !boss.dead) boss.play('idle'); }, destroy: () => {}
    };

    /* ---- neo DOM bám theo hình chiếu 3D ---- */
    const proj = (x, y, z, w, h) => { v2.set(x, y, z).project(cam); return [(v2.x * .5 + .5) * w, (-v2.y * .5 + .5) * h]; };
    const setAnchor = (el, f, extra) => {
        if (!el || !f) return;
        const w = viewW, h = viewH, p = f.root.position;
        const foot = proj(p.x, 0, p.z, w, h), head = proj(p.x, f.height, p.z, w, h);
        const hh = Math.max(20, foot[1] - head[1]) * (extra || 1), ww = hh * .62, cx = foot[0], top = foot[1] - hh;
        const s = el.style, L = (cx - ww / 2).toFixed(1) + 'px', Tp = top.toFixed(1) + 'px', W = ww.toFixed(1) + 'px', H = hh.toFixed(1) + 'px';
        if (s.left !== L) s.left = L; if (s.top !== Tp) s.top = Tp; if (s.width !== W) s.width = W; if (s.height !== H) s.height = H;
    };

    /* ---- kích thước + vòng lặp ---- */
    // Canvas tràn toàn màn hình; Dock kính nổi che ~38% đáy => đẩy khung hình lên để Hero/Boss nằm trong ~62% phía trên.
    // setViewOffset trượt cả khung nhìn (hình chiếu neo DOM dùng cùng ma trận nên vẫn khớp). Cutscene: không lệch (toàn màn hình).
    const arenaEl = sceneEl.parentElement, dockEl = arenaEl && arenaEl.querySelector(':scope > .panel');
    let viewW = 2, viewH = 2, dockH = 0, vo = 0, voApplied = -1;
    const voGoal = () => {
        const h = viewH;
        if (!dockEl || !h || arenaEl.classList.contains('cine') || arenaEl.classList.contains('ent')) return 0;
        const bottomGap = Math.max(8, h * .016), dockTop = h - bottomGap - dockH, centre = Math.min((h * .055 + dockTop) / 2, dockTop * .47);
        let offset = h / 2 - centre;
        // The compact desktop dock must stay below the hero's feet. Undo the
        // current view offset before measuring, so this target cannot drift.
        if (hero && viewW > 760) {
            const foot = HP.clone().project(cam);
            const footY = (1 - foot.y) * h / 2 + (cam.view?.enabled ? cam.view.offsetY : 0);
            offset = Math.max(offset, footY - dockTop + 16);
        }
        return clamp(offset, 0, h * .45);
    };
    const applyVo = (snap, dt) => {
        const w = viewW, h = viewH, g = voGoal();
        vo = snap ? g : lerp(vo, g, 1 - Math.exp(-(dt || .016) * 3));
        if (Math.abs(vo - voApplied) < .4) return;
        voApplied = vo;
        if (vo < .5) cam.clearViewOffset(); else cam.setViewOffset(w, h, 0, Math.round(vo), w, h);
    };
    let dro = null;
    if (dockEl && window.ResizeObserver) { dro = new ResizeObserver(() => { dockH = dockEl.offsetHeight; }); dro.observe(dockEl); }
    dockH = dockEl ? dockEl.offsetHeight : 0;
    const size = () => {
        const w = viewW = Math.max(2, sceneEl.clientWidth), h = viewH = Math.max(2, sceneEl.clientHeight);
        R.setSize(w, h, false); cv.style.width = '100%'; cv.style.height = '100%';
        scene.userData.fitBackdrop(w, h);
        cam.aspect = w / h; cam.updateProjectionMatrix(); voApplied = -1; applyVo(true);
        const sc = (h * R.getPixelRatio()) / (2 * Math.tan(cam.fov * Math.PI / 360));
        particles.mat.uniforms.uScale.value = sc; arena.motes.mat.uniforms.uScale.value = sc; arena.extra.mat.uniforms.uScale.value = sc;
    };
    let ro = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(size); ro.observe(sceneEl); }
    window.addEventListener('resize', size);
    size();
    placeCam(0, true);

    let last = performance.now(), raf = 0;
    const tick = (dt) => {
        if (window.stageCurtainMoving) return;
        if (impactAge < .42) {
            impactAge += dt;
            hitL.intensity = 7.5 * Math.pow(Math.max(0, 1 - impactAge / .34), 2);
        }
        if (hsT > 0) { hsT -= dt; dt *= .05; }          // hit-stop: khựng ~0,07s khi trúng đòn
        time += dt;
        try {
            for (let i = tl.length - 1; i >= 0; i--) if (tl[i].t <= time) { const q = tl.splice(i, 1)[0]; safe(q.fn); }
            for (let i = fx.length - 1; i >= 0; i--) { const e = fx[i]; e.t += dt; const k = Math.min(1, e.t / e.dur); safe(() => e.update(k, dt)); if (e.t >= e.dur) { fx.splice(i, 1); safe(() => e.done && e.done()); } }
            lightMul = lerp(lightMul, lightGoal, 1 - Math.exp(-dt * 3.2));
            hemi.intensity = L0.hemi * lightMul; sun.intensity = L0.sun * (.35 + lightMul * .65); rimL.intensity = L0.rim * (1.9 - lightMul * .9);
            if (hero) hero.update(dt); if (boss) boss.update(dt);
            arena.update(dt, time, !!boss && boss.root.visible && !boss.dead && !S.defeated && !S.ent && !S.ascending); chargeUpd(dt); particles.update(dt);
            updateShadow(heroShadow, hero, 2.15);
            updateShadow(bossShadow, boss, st.id === 1 ? 3.3 : 2.45);
            wardO = wardBroken ? 0 : lerp(wardO, wardGoal, 1 - Math.exp(-dt * 8));
            ward.visible = !!boss?.root.visible && wardO > .01;
            if (ward.visible) {
                ward.position.copy(boss.root.position).y += 1.22;
                ward.scale.setScalar(.35 + wardO * .65);
                shieldModel.pose(time, wardCrack);
                const strength = wardO * (1 - wardCrack * .14) * (1 - wardCrack * .035 * (1 + Math.sin(time * 14)));
                shieldModel.materials.forEach(({mat, opacity}) => { mat.opacity = strength * opacity; });
            }
            placeCam(dt, false); applyVo(false, dt);
            if (!window.stageCurtainMoving) R.render(scene, cam);
            if (compiled && !S.ready && ++warmFrames >= 2) {
                S.ready = true; S.warmFrames = warmFrames;
                if (S.pend) { const pending = S.pend; S.pend = null; pending.forEach(safe); }
            }
            setAnchor(anchors.heroEl, hero); setAnchor(anchors.bossEl, boss);
            if (anchors.wardEl && boss) { setAnchor(anchors.wardEl, boss, 1.1); }
        } catch (e) { fail('frame', e); }
    };
    const frame = (now) => {
        if (S.dead) return;
        raf = requestAnimationFrame(frame);
        const dt = clamp((now - last) / 1000, 0, .05) * (CFG.slow == null ? 1 : CFG.slow); last = now;
        if (dt > 0 && !window.stageCurtainMoving) tick(dt);
    };
    raf = requestAnimationFrame(frame);
    attach();

    S.hero = heroAn; S.boss = bossAn;
    S.playConstellationAscend = playConstellationAscend;
    S.playBossEntrance = playBossEntrance; S.playHeroAttack = playHeroAttack; S.playHeroBasic = playHeroBasic; S.playHeroSkill = playHeroSkill; S.playHeroUltimate = playHeroUltimate; S.playBossBasicAttack = playBossBasicAttack; S.playBossSpecialSkill = playBossSpecialSkill; S.playBossDefeat = playBossDefeat;
    // ---- cutscene trên sân 3D thật: who = 'boss' | 'hero' | 'wide' | 'end'; launch() = zoom vút về sau vai Hero + chớp sáng vào trận ----
    const cineRigs = { boss: 'cineBoss', hero: 'cineHero', wide: 'cineWide', end: 'cineEnd', constellation: 'constellation' };
    S.cine = {
        reveal: step => {
            if (!storyEntrance || step < 2) return;
            if (!S.ent) playBossEntrance(st.id, { story: true });
            S.ent?.reveal?.(step);
        },
        enter: (done, skipped) => {
            if (!S.ent) playBossEntrance(st.id, { story: true });
            whenReady(() => { if (skipped) S.ent?.skip?.(done); else S.ent?.launch?.(done); });
        },
        look: (who) => { if (storyEntrance && S.ent) return; goCam(cineRigs[who] || 'cineWide', who === 'wide' ? 1.2 : 1.7); },
        snap: (who) => { D.name = cineRigs[who] || 'cineWide'; placeCam(0, true); },
        launch: () => { goCam('battle', 7); D.fov = 22; cam.fov = 22; cam.updateProjectionMatrix(); shake(.1, .3); flashSphere(at(HP, [Y, 1.2]), 0xF5C451, 2.4, .4); lights(1); },
        ready: () => S.ready
    };
    S.camera = cam; S.scene = scene; S.isBusy = () => S.busy;
    window.Battle3D.last = S; S.dbg = { renderer: R, arena, RIG, D, F, Lf, HP, BP, step: (sec) => { for (let t = 0; t < sec; t += 1 / 60) tick(1 / 60); } };          // để gỡ lỗi trong console
    S.destroy = () => {
        if (S.dead) return; S.dead = true; cancelAnimationFrame(raf);
        if (S.ent && S.ent.cancel) S.ent.cancel();
        window.removeEventListener('resize', size); if (ro) ro.disconnect(); if (dro) dro.disconnect(); if (wardMO) wardMO.disconnect(); if (chg) setCharged(false, true);
        if (hero) hero.dispose(); if (boss) boss.dispose();
        if (cv.parentNode) cv.parentNode.removeChild(cv);
        if (hero) scene.remove(hero.root); if (boss) scene.remove(boss.root);
        fx.forEach((e) => { try { e.done && e.done(); } catch (x) { /* bỏ qua */ } });
        particles.dispose(); arena.dispose(); loading.remove();
        cv.removeEventListener('webglcontextlost', challengeFallback);
        cv.removeEventListener('webglcontextrestored', challengeRestored);
        Object.values(circTexCache).forEach(tex => tex.dispose());
        const materials = new Set();
        for (const root of [stele, ward, heroShadow, bossShadow]) root.traverse(o => {
            if (o.material) materials.add(o.material);
        });
        materials.forEach(mat => mat.dispose());
        if (mirrorTexC) { mirrorTexC.dispose(); mirrorTexC = null; } if (diskTexC) { diskTexC.dispose(); diskTexC = null; }
        scene.traverse((o) => { if (o.geometry && !(hero && hero.root.getObjectById(o.id)) && !(boss && boss.root.getObjectById(o.id))) o.geometry.dispose(); });
    };
    return S;
};

/* =========================================================
   7. Màn hình mở đầu: Pháp sư trên vòng tinh tú, dùng chung renderer với trận đấu
   ========================================================= */
const mountTitle = (host) => {
    if (!supported()) return null;
    const S = { dead: false, ready: false };
    const low = lowFx();
    let R;
    try { R = getRenderer(); } catch (e) { fail('title renderer', e); return null; }
    R.outputEncoding = T.sRGBEncoding; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.25; R.setClearColor(0x000000, 0);
    R.shadowMap.enabled = !low; R.shadowMap.type = T.PCFSoftShadowMap;
    const cv = R.domElement; cv.className = 'title-3d'; cv.setAttribute('aria-hidden', 'true'); host.appendChild(cv);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(27, 1, .1, 60);
    const cam0 = { x: 1.0, y: 1.5, z: 6.6, ly: .8 };
    // Vòng ma pháp mảnh trên nền trong suốt, không dùng bệ đá đặc.
    const rune = new T.Mesh(new T.PlaneGeometry(2.2, 2.2), new T.MeshBasicMaterial({ map: runeTexture('#F5C451', 'inner'), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: .7 }));
    rune.rotation.x = -Math.PI / 2; rune.position.y = .005; scene.add(rune);
    const glowRing = new T.Mesh(new T.TorusGeometry(.95, .008, 6, 128), new T.MeshBasicMaterial({ color: 0x38BDF8, toneMapped: false })); glowRing.rotation.set(Math.PI / 2, 0, Math.PI / 8); glowRing.position.y = .0; scene.add(glowRing);
    scene.add(new T.HemisphereLight(0xcfe0ff, 0x2a2f55, 1.05));
    const key = new T.DirectionalLight(0xaeefff, 1.9); key.position.set(-3, 5, 5); key.castShadow = !low; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 3; key.shadow.camera.bottom = -2; key.shadow.camera.near = 1; key.shadow.camera.far = 16; key.shadow.bias = -.0006; scene.add(key);
    const rimA = new T.DirectionalLight(0x8aa8ff, 2.4); rimA.position.set(3.5, 3, -4); scene.add(rimA);
    const rimB = new T.PointLight(0xB36CFF, 2.2, 9, 1.6); rimB.position.set(-2.4, 1.8, -2); scene.add(rimB);
    const tipL = new T.PointLight(0xF5C451, 1.4, 4.5, 1.8); scene.add(tipL);
    const parts = new Particles(low ? 90 : 260); scene.add(parts.points);
    let hero = null, time = 0, acc = 0, ptr = [0, 0], cur = [0, 0];
    const v1 = new T.Vector3();
    const size = () => {
        const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight);
        R.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.35)); R.setSize(w, h, false); cv.style.width = '100%'; cv.style.height = '100%';
        cam.aspect = w / h; cam.fov = w / h < .8 ? 36 : 27; cam.updateProjectionMatrix();
        parts.mat.uniforms.uScale.value = (h * R.getPixelRatio()) / (2 * Math.tan(cam.fov * Math.PI / 360));
    };
    let ro = null; if (window.ResizeObserver) { ro = new ResizeObserver(size); ro.observe(host); }
    size();
    loadChar('hero', 'hero').then((hd) => {
        if (S.dead) return;
        hero = new Fighter('hero', hd, [0, .0, 0], [1.5, 0, 3], null); hero.root.position.y = 0;
        scene.add(hero.root); S.ready = true; host.classList.add('ready');
        if (R.shadowMap.enabled) scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }).catch((e) => fail('title hero', e));
    let last = performance.now(), raf = 0;
    const frame = (now) => {
        if (S.dead) return;
        raf = requestAnimationFrame(frame);
        const dt = clamp((now - last) / 1000, 0, .05); last = now; if (window.stageCurtainMoving) return; time += dt;
        try {
            cur[0] = lerp(cur[0], ptr[0], 1 - Math.exp(-dt * 3.5)); cur[1] = lerp(cur[1], ptr[1], 1 - Math.exp(-dt * 3.5));
            cam.position.set(cam0.x - cur[0] * .7, cam0.y - cur[1] * .25 + Math.sin(time * .4) * .03, cam0.z); cam.lookAt(0, cam0.ly, 0);
            rune.rotation.z -= dt * .25; rimB.intensity = 2.1 + Math.sin(time * 1.3) * .4;
            if (hero) {
                hero.update(dt); hero.root.rotation.y = hero.baseYaw + cur[0] * .22;
                hero.handPos(v1); tipL.position.copy(v1); tipL.intensity = 1.3 + Math.sin(time * 3) * .25;
                acc += dt * (low ? 6 : 16);
                while (acc >= 1) { acc -= 1; const gold = rnd() < .6; parts.emit(v1.x + (rnd() - .5) * .25, v1.y + (rnd() - .5) * .25, v1.z + (rnd() - .5) * .25, (rnd() - .5) * .3, .25 + rnd() * .5, (rnd() - .5) * .3, 1.4 + rnd(), .05 + rnd() * .05, C(gold ? '#FFD77A' : '#7DE3FF'), .9, -.05, .5); }
            }
            if (rnd() < dt * 6) { const a = rnd() * Math.PI * 2, r = .5 + rnd() * 1.6; parts.emit(Math.cos(a) * r, .05, Math.sin(a) * r, 0, .3 + rnd() * .5, 0, 2 + rnd() * 1.5, .045 + rnd() * .04, C('#F5C451'), .7, 0, .3); }
            parts.update(dt);
            if (!window.stageCurtainMoving) R.render(scene, cam);
        } catch (e) { fail('title frame', e); }
    };
    raf = requestAnimationFrame(frame);
    S.pointer = (x, y) => { ptr = [x, y]; };
    // (Phiên 8) bấm vào Pháp sư → chạy nhanh clip attack 1 lần + nổ vòng hạt sao xanh–vàng quanh đầu gậy, rồi về idle
    let cooling = 0;
    const onClick = (ev) => {
        if (S.dead || !hero || time < cooling) return;
        if (ev.target && ev.target.closest && ev.target.closest('button,input,select,textarea,a,label,form')) return;
        const r = host.getBoundingClientRect(); if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
        const p = hero.chest(new T.Vector3()).project(cam), sx = r.left + (p.x * .5 + .5) * r.width, sy = r.top + (-p.y * .5 + .5) * r.height;
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > Math.max(80, r.height * .3)) return;
        cooling = time + .9;
        hero.play('attack', { ts: 1.6, cap: .75, fade: .12 });
        setTimeout(() => {
            if (S.dead || !hero) return;
            hero.handPos(v1); const n = low ? 24 : 70;
            for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, sp = 1.8 + rnd() * 1.6; parts.emit(v1.x, v1.y, v1.z, Math.cos(a) * sp, (rnd() - .4) * 1.4, Math.sin(a) * sp * .6, .9 + rnd() * .5, .07 + rnd() * .06, C(i % 2 ? '#FFD77A' : '#7DE3FF'), 1, 0, 1.2); }
        }, 250);
    };
    window.addEventListener('click', onClick);
    S.destroy = () => {
        if (S.dead) return; S.dead = true; cancelAnimationFrame(raf); if (ro) ro.disconnect(); window.removeEventListener('click', onClick);
        if (hero) { hero.dispose(); scene.remove(hero.root); }
        parts.dispose(); scene.traverse((o) => { if (o.geometry && !(hero && hero.root.getObjectById(o.id))) o.geometry.dispose(); });
        if (cv.parentNode) cv.parentNode.removeChild(cv);
        const mats = new Set(), textures = new Set();
        scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { mats.add(m); if (m.map) textures.add(m.map); }); });
        mats.forEach(m => m.dispose()); textures.forEach(t => { if (![...runeCache.values()].includes(t)) t.dispose(); });
        if (key.shadow.map) key.shadow.map.dispose();
    };
    S.renderer = R; S.scene = scene; S.camera = cam;
    window.Battle3D.title = S;
    return S;
};

window.Battle3D = { supported, preload, mount, mountTitle, errors, CFG };
})();
