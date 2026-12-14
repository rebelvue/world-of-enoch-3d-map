/* World of Enoch - Genesis modules, core (classic script, global window.ENOCH_GENESIS).
 * Shared by genesis_creation.js, genesis_flood.js, genesis_storehouses.js, genesis_section.js, genesis_expedition.js.
 * Scene frame (same as index.html): disc radius R = 10 units = 20,015 km, north at the centre, surface y = 0,
 * firmament dome radius 10.3, waters above 10.3-10.36, disc slab to y = -0.5, Sheol bowl to y = -4, pillars at r = 7.5.
 * Projection: r = (90 - lat) / 180 * R, x = r sin(lon), z = r cos(lon).
 * API: ENOCH_GENESIS.init(scene, camera, renderer, state[, opts]); ENOCH_GENESIS.update(state, dt);
 *      ENOCH_GENESIS.open(modeId) / close(); ownsCamera(); isExclusive().
 */
(function () {
  "use strict";
  var G = window.ENOCH_GENESIS = window.ENOCH_GENESIS || {};
  var T = window.THREE;
  var R = 10, KM = 2001.5, M = 1 / (1000 * KM), D2R = Math.PI / 180;
  G.R = R; G.KM = KM; G.M = M; G.D2R = D2R; G.version = "1.0.0";
  G.LAYER = 7; // camera layer used while a module shows one of its own close-up sets (main scene hidden)
  var SRC = (document.currentScript && document.currentScript.src) || location.href;
  G.asset = function (f) {
    if (G.assetBase != null) return G.assetBase + f;
    try { return new URL("../" + f, SRC).href; } catch (e) { return f; }
  };

  // ---------------------------------------------------------------- i18n
  G.STR = { en: {}, ro: {} };
  G.addStr = function (lang, o) { var D = G.STR[lang] = G.STR[lang] || {}; for (var k in o) D[k] = o[k]; };
  G.langCode = function () {
    var I = window.ENOCH_I18N;
    var l = I && (typeof I.lang === "function" ? I.lang() : (I.lang || I.locale || I.current));
    return (l || G.forceLang || "en").slice(0, 2).toLowerCase();
  };
  G.t = function (key, fb) {
    var I = window.ENOCH_I18N;
    if (I && typeof I.t === "function") { try { var v = I.t(key); if (v && v !== key) return v; } catch (e) { } }
    var D = G.STR[G.langCode()] || {};
    return D[key] || G.STR.en[key] || fb || key;
  };
  G.addStr("en", {
    "g.title": "Genesis", "g.open": "Genesis", "g.close": "Close", "g.play": "Play", "g.pause": "Pause", "g.prev": "Previous", "g.next": "Next",
    "g.mode.creation": "Creation", "g.mode.flood": "Flood", "g.mode.store": "Storehouses", "g.mode.section": "Cross section", "g.mode.exped": "Expeditions",
    "g.camera": "Camera", "g.free": "Free", "g.auto": "Auto", "g.day": "Day", "g.step": "Step"
  });
  G.addStr("ro", {
    "g.title": "Geneza", "g.open": "Geneza", "g.close": "Inchide", "g.play": "Porneste", "g.pause": "Pauza", "g.prev": "Inapoi", "g.next": "Inainte",
    "g.mode.creation": "Creatia", "g.mode.flood": "Potopul", "g.mode.store": "Camarile", "g.mode.section": "Sectiune", "g.mode.exped": "Expeditii",
    "g.camera": "Camera", "g.free": "Liber", "g.auto": "Auto", "g.day": "Ziua", "g.step": "Pasul"
  });

  // ---------------------------------------------------------------- math helpers
  G.ll = function (la, lo) { var r = (90 - la) / 180 * R; return { x: r * Math.sin(lo * D2R), z: r * Math.cos(lo * D2R), r: r }; };
  G.toLL = function (x, z) { return [90 - Math.hypot(x, z) / R * 180, Math.atan2(x, z) / D2R]; };
  G.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  G.smooth = function (a, b, v) { var t = G.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.rng = function (seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  G.fmt = function (n, d) { var s = (+n).toFixed(d || 0); return s.replace(/\B(?=(\d{3})+(?!\d))/g, G.langCode() === "ro" ? "." : ","); };
  // value noise in JS (same lattice idea as the GLSL one), used to build terrain
  function h2(x, y) { var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  G.vn2 = function (x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  G.fbm2 = function (x, y, o) { var s = 0, a = 0.5, n = o || 5; for (var i = 0; i < n; i++) { s += a * G.vn2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 7.7; a *= 0.5; } return s; };
  G.ridge2 = function (x, y, o) { var s = 0, a = 0.5, n = o || 5, w = 1; for (var i = 0; i < n; i++) { var v = 1 - Math.abs(G.vn2(x, y) * 2 - 1); v *= v * w; w = G.clamp(v * 1.6, 0, 1); s += a * v; x = x * 2.07 + 5.3; y = y * 2.07 + 9.1; a *= 0.5; } return s; };

  // ---------------------------------------------------------------- GLSL
  G.NOISE = [
    "float gH13(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
    "float gVN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);",
    " return mix(mix(mix(gH13(i), gH13(i + vec3(1,0,0)), f.x), mix(gH13(i + vec3(0,1,0)), gH13(i + vec3(1,1,0)), f.x), f.y),",
    "            mix(mix(gH13(i + vec3(0,0,1)), gH13(i + vec3(1,0,1)), f.x), mix(gH13(i + vec3(0,1,1)), gH13(i + vec3(1,1,1)), f.x), f.y), f.z); }",
    "float gFBM(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * gVN(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }",
    "float gFBM3(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a * gVN(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }",
    "vec3 gSR(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }",
    ""].join("\n");
  var VH = "#include <common>\n#include <logdepthbuf_pars_vertex>\n#include <clipping_planes_pars_vertex>\n" + G.NOISE;
  var FH = "#include <common>\n#include <logdepthbuf_pars_fragment>\n#include <clipping_planes_pars_fragment>\n" + G.NOISE;
  var VEND = "\n#include <logdepthbuf_vertex>\n#include <clipping_planes_vertex>\n";
  var FBEG = "\n#include <clipping_planes_fragment>\n#include <logdepthbuf_fragment>\n";
  var FTONE = "\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n";
  // o: { uniforms, vs, fs, transparent, depthWrite, depthTest, side, blending }
  // vs must declare `vec4 mvPosition` and set gl_Position, and contain the token //END at the end of main();
  // fs must contain //BEGIN at the start of main() and //TONE after gl_FragColor is written.
  G.mat = function (o) {
    var m = new T.ShaderMaterial({
      uniforms: o.uniforms || {},
      vertexShader: VH + o.vs.replace("//END", VEND),
      fragmentShader: FH + o.fs.replace("//BEGIN", FBEG).replace("//TONE", FTONE),
      transparent: !!o.transparent,
      depthWrite: o.depthWrite !== undefined ? o.depthWrite : !o.transparent,
      depthTest: o.depthTest !== false,
      side: o.side || T.FrontSide,
      blending: o.blending || T.NormalBlending
    });
    m.clipping = true;
    m.extensions = { derivatives: true, fragDepth: true };
    m.userData.genesis = true;
    return m;
  };
  G.U = function (v) { return { value: v }; };

  // textures (images, not fetch): loaded once, shared
  var TEX = {};
  G.tex = function (file, opts) {
    if (TEX[file]) return TEX[file];
    var t = new T.TextureLoader().load(G.asset(file), function () { t.needsUpdate = true; }, undefined, function () { if (window.console) console.warn("genesis: texture failed " + file); });
    t.wrapS = t.wrapT = (opts && opts.repeat) ? T.RepeatWrapping : T.ClampToEdgeWrapping;
    t.anisotropy = 4;
    TEX[file] = t; return t;
  };
  // height image to a JS array for the terrain builders (draws the same webp on a canvas)
  G.heightArray = function (file, size, cb) {
    var img = new Image(); img.crossOrigin = "anonymous";
    img.onload = function () {
      try {
        var c = document.createElement("canvas"); c.width = c.height = size; var x = c.getContext("2d"); x.drawImage(img, 0, 0, size, size);
        var d = x.getImageData(0, 0, size, size).data, H = new Float32Array(size * size);
        for (var i = 0; i < H.length; i++) H[i] = d[i * 4] / 255 * 8848;
        cb(H, size);
      } catch (e) { cb(null, 0); }
    };
    img.onerror = function () { cb(null, 0); };
    img.src = G.asset(file);
  };
  G.heightAt = function (H, S, la, lo) { // bilinear from the disc height image (metres)
    if (!H) return 0; var p = G.ll(la, lo), u = (p.x + R) / (2 * R) * (S - 1), v = (p.z + R) / (2 * R) * (S - 1);
    var i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j; i = G.clamp(i, 0, S - 2); j = G.clamp(j, 0, S - 2);
    var a = H[j * S + i], b = H[j * S + i + 1], c = H[(j + 1) * S + i], d = H[(j + 1) * S + i + 1];
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  };

  // canvas soft sprite (round glow), used by particles
  var SPR = {};
  G.sprite = function (kind) {
    if (SPR[kind]) return SPR[kind];
    var c = document.createElement("canvas"), S = 128; c.width = c.height = S; var x = c.getContext("2d");
    var g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    if (kind === "flake") { g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.85)"); g.addColorStop(0.6, "rgba(255,255,255,0.15)"); g.addColorStop(1, "rgba(255,255,255,0)"); }
    else { g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.2, "rgba(255,255,255,0.6)"); g.addColorStop(0.5, "rgba(255,255,255,0.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); }
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    var t = new T.CanvasTexture(c); SPR[kind] = t; return t;
  };

  // ---------------------------------------------------------------- local close-up sets
  // A set is a group placed at a disc point, scaled so one local unit is one metre, local +y up, local -z towards the centre (north).
  G.makeSet = function (name, la, lo, yBase) {
    var p = G.ll(la, lo), g = new T.Group();
    g.name = "genesis-set-" + name;
    g.position.set(p.x, (yBase || 0) * M, p.z);
    g.scale.setScalar(M);
    g.rotation.y = Math.atan2(p.x, p.z) + Math.PI; // local -z points at the disc centre
    g.userData.genesis = true; g.userData.set = true; g.visible = false;
    return g;
  };
  G.layerAll = function (obj) { obj.traverse(function (o) { o.layers.enable(G.LAYER); }); };
  G.layerOnly = function (obj) { obj.traverse(function (o) { o.layers.set(G.LAYER); }); }; // drawn only while the module holds the camera

  // ---------------------------------------------------------------- core state
  var C = G.ctx = { modes: {}, order: [], cur: null, v: 0, playing: false, auto: true, tw: null, lastStep: -1, owns: false, excl: false, ready: false };
  G.register = function (id, mod) { if (!C.modes[id]) C.order.push(id); C.modes[id] = mod; mod.id = id; if (C.ready && C.ui) buildModeBar(); };
  G.ownsCamera = function () { return !!(C.cur && (C.tw || C.owns)); };
  G.isExclusive = function () { return !!C.excl; };
  G.active = function () { return C.cur ? C.cur.id : null; };

  G.init = function (scene, camera, renderer, state, opts) {
    if (C.ready) return G;
    C.scene = scene; C.camera = camera; C.renderer = renderer; C.state = state || window.ENOCH_STATE || {};
    C.opts = opts || {};
    C.world = (C.state && C.state.world) || scene;
    C.root = new T.Group(); C.root.name = "ENOCH_GENESIS"; C.root.userData.genesis = true; C.world.add(C.root);
    C.camLayers = camera.layers.mask;
    C.ready = true;
    buildUI();
    if (C.opts.open) G.open(C.opts.open);
    if (window.ENOCH_ON && !C.opts.noFrameHook) {
      // the map's frame event drives update() when the host does not call it itself
      window.ENOCH_ON("frame", function (d) { if (!C.hostDrives) step(d && d.dt || 1 / 60); });
    }
    return G;
  };
  G.update = function (state, dt) { C.hostDrives = true; if (state) C.state = state; step(dt || 1 / 60); };
  G.feat = function () { return window.ENOCH_FEATURES || null; };
  G.surf = function () { return window.ENOCH_SURFACE || null; };
  G.sky = function () { return window.ENOCH_SKY || null; };

  // build a mode lazily and show it
  G.open = function (id) {
    if (!C.ready) return;
    var m = C.modes[id]; if (!m) return;
    if (C.cur && C.cur !== m) G.closeMode();
    if (!m.built) { m.build(C); m.built = true; }
    C.cur = m; C.lastStep = -1; C.playing = false; C.auto = true;
    C.v = m.start != null ? m.start : m.domain.min;
    if (m.enter) m.enter(C);
    showUI(true); buildExtras(); applyV(true);
    markChip();
    if (window.ENOCH_EMIT) window.ENOCH_EMIT("genesis", { mode: id, open: true });
  };
  G.closeMode = function () {
    var m = C.cur; if (!m) return;
    if (m.exit) m.exit(C);
    setExclusive(false); C.owns = false; C.tw = null; C.cur = null;
    if (window.ENOCH_EMIT) window.ENOCH_EMIT("genesis", { mode: m.id, open: false });
  };
  G.close = function () { G.closeMode(); showUI(false); markChip(); };
  G.set = function (v) { if (!C.cur) return; C.v = G.clamp(v, C.cur.domain.min, C.cur.domain.max); applyV(false); };
  G.get = function () { return C.v; };
  G.play = function (on) { C.playing = on == null ? !C.playing : !!on; if (C.ui) C.ui.play.textContent = C.playing ? "\u275a\u275a" : "\u25b6"; if (C.ui) C.ui.play.setAttribute("aria-label", G.t(C.playing ? "g.pause" : "g.play")); };
  G.stepTo = function (i) { var tk = C.cur && C.cur.domain.ticks; if (!tk) return; i = G.clamp(i, 0, tk.length - 1); C.auto = true; G.set(tk[i].v); };
  G.stepIndex = function (v) { var tk = C.cur && C.cur.domain.ticks; if (!tk) return 0; var k = 0; for (var i = 0; i < tk.length; i++) if (v >= tk[i].v - 1e-9) k = i; return k; };

  function setExclusive(on) {
    if (C.excl === on) return; C.excl = on;
    if (on) { C.camLayers = C.camera.layers.mask; C.camera.layers.set(G.LAYER); }
    else C.camera.layers.mask = C.camLayers;
    if (window.ENOCH_EMIT) window.ENOCH_EMIT("genesis-exclusive", { on: on });
  }
  G.setExclusive = setExclusive;

  function applyV(first) {
    var m = C.cur; if (!m) return;
    m.set(C.v, C);
    var si = G.stepIndex(C.v);
    if (si !== C.lastStep || first) {
      C.lastStep = si;
      if (C.auto && m.shot) { var s = m.shot(si, C.v, C); if (s) G.fly(s); }
    }
    var ex = typeof m.exclusive === "function" ? m.exclusive(C.v, si) : !!m.exclusive;
    setExclusive(ex);
    refreshCaption();
  }

  // ---------------------------------------------------------------- camera choreography
  // shot: { p:[x,y,z], t:[x,y,z] (frame-local), frame: Object3D (default world root), dur: s, up }
  var tmpA = new T.Vector3(), tmpB = new T.Vector3(), tmpC = new T.Vector3();
  G.fly = function (s) {
    var cam = C.camera, fr = s.frame || C.world;
    fr.updateMatrixWorld(true);
    var p1 = new T.Vector3().fromArray(s.p), t1 = new T.Vector3().fromArray(s.t);
    fr.localToWorld(p1); fr.localToWorld(t1);
    var t0 = C.target ? C.target.clone() : getTarget();
    var p0 = cam.position.clone();
    C.tw = { p0: p0, t0: t0, p1: p1, t1: t1, k: 0, dur: s.dur == null ? 2.6 : s.dur, d0: p0.distanceTo(t0), d1: p1.distanceTo(t1) };
    if (s.dur === 0) { C.tw.k = 1; twStep(0); }
  };
  function getTarget() {
    var ctl = C.state && C.state.controls; if (ctl && ctl.target) return ctl.target.clone();
    var d = new T.Vector3(); C.camera.getWorldDirection(d); return C.camera.position.clone().addScaledVector(d, 1);
  }
  function ease(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function twStep(dt) {
    var w = C.tw; if (!w) return;
    w.k = Math.min(1, w.k + dt / Math.max(0.001, w.dur)); var e = ease(w.k);
    // target moves linearly; the viewing distance interpolates in log space, the direction by slerp (no flight through the disc)
    tmpA.lerpVectors(w.t0, w.t1, e);
    var a = tmpB.subVectors(w.p0, w.t0).normalize(), b = tmpC.subVectors(w.p1, w.t1).normalize();
    var dot = G.clamp(a.dot(b), -1, 1), om = Math.acos(dot), dir;
    if (om < 1e-4) dir = a.clone(); else { var so = Math.sin(om); dir = a.clone().multiplyScalar(Math.sin((1 - e) * om) / so).add(b.clone().multiplyScalar(Math.sin(e * om) / so)); }
    var d = Math.exp(G.lerp(Math.log(Math.max(w.d0, 1e-9)), Math.log(Math.max(w.d1, 1e-9)), e));
    C.camera.position.copy(tmpA).addScaledVector(dir.normalize(), d);
    C.camera.lookAt(tmpA);
    C.target = tmpA.clone();
    var ctl = C.state && C.state.controls; if (ctl && ctl.target) ctl.target.copy(tmpA);
    if (w.k >= 1) C.tw = null;
    nearFar();
  }
  // keep near/far sane for close-up sets (log depth buffer); the host may override it every frame
  function nearFar() {
    if (C.opts.manageNear === false) return;
    var cam = C.camera, d = cam.position.distanceTo(C.target || getTarget());
    var nr = Math.max(1e-9, Math.min(0.01, d * 0.002)), fr = 200;
    if (Math.abs(cam.near / nr - 1) > 0.2) { cam.near = nr; cam.far = fr; cam.updateProjectionMatrix(); }
  }
  G.nearFar = nearFar;

  function step(dt) {
    if (!C.ready) return;
    dt = Math.min(dt, 0.1);
    var m = C.cur;
    if (m) {
      if (C.playing) {
        var nv = C.v + (m.speed || 1) * dt;
        if (nv >= m.domain.max) { nv = m.domain.max; G.play(false); }
        C.v = nv; applyV(false);
      }
      if (C.tw) twStep(dt);
      if (m.update) m.update(dt, C);
      if (C.excl || C.tw) nearFar();
    }
    tickLabels();
    if (C.ui && C.ui.thumb && m) syncThumb();
  }
  G.step = step;

  // ---------------------------------------------------------------- DOM labels (projected)
  C.labels = [];
  G.label = function (text, obj, pos, cls) {
    var el = document.createElement("div"); el.className = "eg-lab" + (cls ? " " + cls : ""); el.innerHTML = text;
    (C.ui ? C.ui.labs : document.body).appendChild(el);
    var L = { el: el, obj: obj, pos: new T.Vector3().fromArray(pos || [0, 0, 0]), on: true };
    C.labels.push(L); return L;
  };
  G.labelsOff = function (pred) { C.labels.forEach(function (L) { if (!pred || pred(L)) L.on = false; }); };
  var lv = new T.Vector3();
  function tickLabels() {
    if (!C.labels.length) return;
    var cam = C.camera, W = innerWidth, H = innerHeight;
    for (var i = 0; i < C.labels.length; i++) {
      var L = C.labels[i];
      var vis = L.on && L.obj && isVisible(L.obj);
      if (vis) {
        lv.copy(L.pos); L.obj.localToWorld(lv); lv.project(cam);
        vis = lv.z < 1 && lv.z > -1 && Math.abs(lv.x) < 1.1 && Math.abs(lv.y) < 1.1;
        if (vis) { L.el.style.transform = "translate(" + ((lv.x + 1) / 2 * W).toFixed(1) + "px," + ((1 - lv.y) / 2 * H).toFixed(1) + "px)"; }
      }
      L.el.style.display = vis ? "block" : "none";
    }
  }
  function isVisible(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

  // ---------------------------------------------------------------- UI (portrait first, 390x844, 44 px targets, safe-area)
  var CSS = [
    ".eg-ui{position:fixed;inset:0;pointer-events:none;z-index:40;font:14px/1.35 -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,sans-serif;color:#eef3f8;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}",
    ".eg-ui *{box-sizing:border-box}",
    ".eg-glass{background:rgba(14,18,26,.58);-webkit-backdrop-filter:blur(18px) saturate(1.3);backdrop-filter:blur(18px) saturate(1.3);border:1px solid rgba(255,255,255,.10);box-shadow:0 8px 30px rgba(0,0,0,.35)}",
    ".eg-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 8px) 0 calc(env(safe-area-inset-left) + 8px);display:flex;gap:6px;pointer-events:auto}",
    ".eg-modes{flex:1;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;border-radius:24px;padding:4px}",
    ".eg-modes::-webkit-scrollbar{display:none}",
    ".eg-chip{flex:0 0 auto;min-height:44px;min-width:44px;padding:0 14px;border-radius:22px;border:0;background:transparent;color:#dfe7ef;font:600 13px/44px inherit;font-family:inherit;letter-spacing:.01em;cursor:pointer;white-space:nowrap}",
    ".eg-chip.on{background:rgba(255,255,255,.16);color:#fff}",
    ".eg-x{flex:0 0 52px;height:52px;border-radius:26px;border:0;color:#fff;font:400 22px/52px inherit;cursor:pointer}",
    ".eg-sheet{position:absolute;left:calc(env(safe-area-inset-left) + 8px);right:calc(env(safe-area-inset-right) + 8px);bottom:calc(env(safe-area-inset-bottom) + 8px);border-radius:22px;padding:12px 14px 8px;pointer-events:auto;max-height:46vh;display:flex;flex-direction:column}",
    ".eg-h{display:flex;align-items:baseline;gap:8px;margin-bottom:4px}",
    ".eg-h b{font:700 15px/1.2 inherit;font-family:inherit;color:#fff}",
    ".eg-h span{font-size:12px;color:#9fb0c2;margin-left:auto;white-space:nowrap}",
    ".eg-cap{overflow-y:auto;-webkit-overflow-scrolling:touch;min-height:0;flex:0 1 auto;margin-bottom:6px}",
    ".eg-q{font:italic 400 14px/1.42 Georgia,'Times New Roman',serif;color:#f2ead8;margin:0}",
    ".eg-ref{font-size:11.5px;color:#c8a96a;margin-top:3px;letter-spacing:.02em}",
    ".eg-note{font-size:12px;color:#a9b8c8;margin-top:4px}",
    ".eg-read{display:flex;flex-wrap:wrap;gap:4px 12px;font:600 12.5px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;color:#d6e6f5;margin:2px 0 6px}",
    ".eg-read:empty{display:none}",
    ".eg-read i{font-style:normal;color:#8ea2b6;font-weight:500}",
    ".eg-bar{display:flex;align-items:center;gap:6px}",
    ".eg-btn{flex:0 0 44px;height:44px;border-radius:22px;border:0;background:rgba(255,255,255,.10);color:#fff;font:600 15px/44px inherit;cursor:pointer;padding:0}",
    ".eg-track{position:relative;flex:1;height:44px;touch-action:none;cursor:pointer}",
    ".eg-rail{position:absolute;left:0;right:0;top:20px;height:4px;border-radius:2px;background:rgba(255,255,255,.16)}",
    ".eg-fill{position:absolute;left:0;top:20px;height:4px;border-radius:2px;background:linear-gradient(90deg,#c8a96a,#f3e2b6)}",
    ".eg-tick{position:absolute;top:15px;width:2px;height:14px;margin-left:-1px;border-radius:1px;background:rgba(255,255,255,.35)}",
    ".eg-tick.on{background:#f3e2b6}",
    ".eg-thumb{position:absolute;top:10px;width:24px;height:24px;margin-left:-12px;border-radius:12px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.45)}",
    ".eg-ex{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-top:6px}",
    ".eg-ex::-webkit-scrollbar{display:none}",
    ".eg-ex:empty{display:none}",
    ".eg-ex .eg-chip{background:rgba(255,255,255,.08);font-size:12.5px;padding:0 12px}",
    ".eg-ex .eg-chip.on{background:rgba(200,169,106,.35);color:#fff}",
    ".eg-launch{position:fixed;left:calc(env(safe-area-inset-left) + 10px);top:calc(env(safe-area-inset-top) + 64px);min-height:44px;padding:0 16px;border-radius:22px;border:0;color:#fff;font:600 13px/44px -apple-system,BlinkMacSystemFont,sans-serif;z-index:39;cursor:pointer;-webkit-user-select:none;user-select:none}",
    ".eg-labs{position:absolute;inset:0;overflow:hidden;pointer-events:none}",
    ".eg-lab{position:absolute;left:0;top:0;white-space:nowrap;font:600 11.5px/1.2 -apple-system,BlinkMacSystemFont,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.9),0 0 8px rgba(0,0,0,.6);padding-left:9px;margin-top:-7px}",
    ".eg-lab:before{content:'';position:absolute;left:-3px;top:4px;width:6px;height:6px;border-radius:3px;background:#f3e2b6;box-shadow:0 0 6px #f3e2b6}",
    ".eg-lab small{display:block;font-weight:500;font-size:10.5px;color:#c9d6e2}",
    ".eg-lab.c{padding-left:0;transform-origin:0 0}.eg-lab.c:before{display:none}",
    ".eg-lab.r{text-align:right}",
    ".eg-hide{display:none!important}",
    "@media (min-width:700px){.eg-sheet{left:auto;width:420px}}"
  ].join("\n");
  function el(tag, cls, parent, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
  G.el = el;
  function buildUI() {
    if (C.opts.ui === false) return;
    var st = el("style", null, document.head); st.textContent = CSS;
    var u = C.ui = {};
    u.root = el("div", "eg-ui eg-hide", document.body);
    u.labs = el("div", "eg-labs", u.root);
    u.top = el("div", "eg-top", u.root);
    u.modes = el("div", "eg-modes eg-glass", u.top);
    u.x = el("button", "eg-x eg-glass", u.top, "\u00d7"); u.x.setAttribute("aria-label", G.t("g.close"));
    u.x.addEventListener("click", function () { G.close(); });
    u.sheet = el("div", "eg-sheet eg-glass", u.root);
    var h = el("div", "eg-h", u.sheet); u.title = el("b", null, h); u.stepL = el("span", null, h);
    u.cap = el("div", "eg-cap", u.sheet); u.q = el("p", "eg-q", u.cap); u.ref = el("div", "eg-ref", u.cap); u.note = el("div", "eg-note", u.cap);
    u.read = el("div", "eg-read", u.sheet);
    var bar = el("div", "eg-bar", u.sheet);
    u.prev = el("button", "eg-btn", bar, "\u2039"); u.prev.setAttribute("aria-label", G.t("g.prev"));
    u.play = el("button", "eg-btn", bar, "\u25b6"); u.play.setAttribute("aria-label", G.t("g.play"));
    u.track = el("div", "eg-track", bar); el("div", "eg-rail", u.track); u.fill = el("div", "eg-fill", u.track); u.ticks = el("div", null, u.track); u.thumb = el("div", "eg-thumb", u.track);
    u.next = el("button", "eg-btn", bar, "\u203a"); u.next.setAttribute("aria-label", G.t("g.next"));
    u.ex = el("div", "eg-ex", u.sheet);
    u.prev.addEventListener("click", function () { G.play(false); G.stepTo(G.stepIndex(C.v) - (C.v > C.cur.domain.ticks[G.stepIndex(C.v)].v + 1e-6 ? 0 : 1)); });
    u.next.addEventListener("click", function () { G.play(false); G.stepTo(G.stepIndex(C.v) + 1); });
    u.play.addEventListener("click", function () { if (!C.cur) return; if (!C.playing && C.v >= C.cur.domain.max) { C.v = C.cur.domain.min; } C.auto = true; G.play(); });
    var drag = false;
    function at(e) { var r = u.track.getBoundingClientRect(), k = G.clamp((e.clientX - r.left) / r.width, 0, 1), d = C.cur.domain; G.set(d.min + (d.max - d.min) * k); }
    u.track.addEventListener("pointerdown", function (e) { if (!C.cur) return; drag = true; G.play(false); try { u.track.setPointerCapture(e.pointerId); } catch (er) { } at(e); e.preventDefault(); });
    u.track.addEventListener("pointermove", function (e) { if (drag) at(e); });
    u.track.addEventListener("pointerup", function () { drag = false; });
    u.track.addEventListener("pointercancel", function () { drag = false; });
    // a gesture on the canvas hands the camera back to the user until the next step
    var cv = C.renderer && C.renderer.domElement;
    if (cv) cv.addEventListener("pointerdown", function () { if (C.cur) { C.tw = null; } });
    if (C.opts.launcher !== false) {
      u.launch = el("button", "eg-launch eg-glass", document.body, G.t("g.open"));
      u.launch.addEventListener("click", function () { G.open(C.order[0]); });
    }
    buildModeBar();
  }
  function buildModeBar() {
    var u = C.ui; if (!u) return; u.modes.innerHTML = "";
    C.order.forEach(function (id) {
      var b = el("button", "eg-chip", u.modes, G.t(C.modes[id].label || ("g.mode." + id)));
      b.dataset.id = id; b.addEventListener("click", function () { G.open(id); });
    });
    markChip();
  }
  function markChip() { if (!C.ui) return; [].forEach.call(C.ui.modes.children, function (b) { b.classList.toggle("on", !!C.cur && b.dataset.id === C.cur.id); }); }
  function showUI(on) {
    if (!C.ui) return; C.ui.root.classList.toggle("eg-hide", !on);
    if (C.ui.launch) C.ui.launch.classList.toggle("eg-hide", on);
  }
  function buildExtras() {
    var u = C.ui; if (!u || !C.cur) return; var m = C.cur, d = m.domain;
    u.ticks.innerHTML = "";
    (d.ticks || []).forEach(function (tk) { var e = el("div", "eg-tick", u.ticks); e.style.left = ((tk.v - d.min) / (d.max - d.min) * 100) + "%"; });
    u.ex.innerHTML = "";
    if (m.extras) m.extras(u.ex, C);
  }
  G.chip = function (parent, text, on, fn) {
    var b = el("button", "eg-chip" + (on ? " on" : ""), parent, text);
    b.addEventListener("click", function (e) { e.stopPropagation(); fn(b); });
    return b;
  };
  G.rebuildExtras = buildExtras;
  function syncThumb() {
    var u = C.ui, d = C.cur.domain, k = (C.v - d.min) / (d.max - d.min);
    u.thumb.style.left = (k * 100) + "%"; u.fill.style.width = (k * 100) + "%";
    var si = G.stepIndex(C.v); [].forEach.call(u.ticks.children, function (e, i) { e.classList.toggle("on", i <= si); });
  }
  function refreshCaption() {
    var u = C.ui, m = C.cur; if (!u || !m) return;
    var c = m.caption(C.v, G.stepIndex(C.v), C) || {};
    u.title.textContent = c.title || G.t(m.label || ("g.mode." + m.id));
    u.stepL.textContent = c.step || "";
    if (u.q.textContent !== (c.text || "")) u.q.textContent = c.text || "";
    u.ref.textContent = c.ref || ""; u.note.textContent = c.note || ""; u.note.style.display = c.note ? "" : "none";
    u.read.innerHTML = c.read || "";
  }
  G.refresh = refreshCaption;

  // ---------------------------------------------------------------- shared scripture lookup (data in genesis_text.js)
  G.v = function (id) { var S = window.ENOCH_GENESIS_TEXT || {}; return S[id] || { t: "", r: id }; };
  G.quote = function (ids) { // ["gen1_1", "gen1_2"] -> {text, ref}
    var tx = [], rf = [];
    ids.forEach(function (id) { var q = G.v(id); tx.push(q.t); rf.push(q.r); });
    return { text: tx.join(" "), ref: rf.join(" \u00b7 ") };
  };
})();
