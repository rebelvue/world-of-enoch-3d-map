/* World of Enoch - LAB: ancient navigation (classic script, needs lab_core.js and three.js r147).
 * First-person ship / aircraft on the disc with its own small WebGL view (sky, Sun, Moon, stars and sea from the model),
 * instruments (magnetic compass to the centre, sundial, shadow stick, astrolabe, star compass), simple physics with wind,
 * a dead-reckoning log and celestial fixes solved inside the model (altitudes by the map's law, bearings by disc geometry).
 */
(function () {
  "use strict";
  var LAB = window.ENOCH_LAB, M = LAB.M, t = LAB.t, U = LAB.ui, F = LAB.f, D2R = Math.PI / 180, KM = M.KM;
  var PORTS = M.CITIES.concat([
    { id: "pir", name: "Piraeus", la: 37.942, lo: 23.646, tz: "Europe/Athens" }, { id: "alx", name: "Alexandria", la: 31.200, lo: 29.918, tz: "Africa/Cairo" },
    { id: "lis", name: "Lisbon", la: 38.722, lo: -9.139, tz: "Europe/Lisbon" }, { id: "rio", name: "Rio de Janeiro", la: -22.906, lo: -43.173, tz: "America/Sao_Paulo" },
    { id: "per", name: "Perth", la: -31.950, lo: 115.860, tz: "Australia/Perth" }, { id: "scl", name: "Santiago", la: -33.449, lo: -70.669, tz: "America/Santiago" }
  ]);
  function port(id) { for (var i = 0; i < PORTS.length; i++) if (PORTS[i].id === id) return PORTS[i]; return PORTS[0]; }
  var KIND = { ship: { eye_m: 12, spd: 20, spdMax: 45, turn: 0.6, tau: 90 }, aircraft: { eye_m: 10700, spd: 900, spdMax: 1000, turn: 3, tau: 25 } };

  var V = {
    kind: "ship", from: "cpt", dest: "rio", x: 0, z: 0, drx: 0, drz: 0, hdg: 270, hdgSet: 270, spd: 0, spdSet: 20, wind: 0, windFrom: 135,
    warp: 600, run: true, auto: true, t: 0, dist: 0, log: [], lastLog: 0, fix: null, look: { yaw: 0, pitch: 0 }, arrived: false
  };
  LAB.nav = V;
  function reset() {
    var a = port(V.from), p = M.ll(a.la, a.lo); V.x = V.drx = p[0]; V.z = V.drz = p[1]; V.t = LAB.now().getTime(); V.dist = 0; V.log = []; V.lastLog = V.t; V.fix = null; V.arrived = false;
    V.spd = V.spdSet = KIND[V.kind].spd; if (V.kind === "aircraft") V.spd = V.spdSet = LAB.P.acKmh;
    var b = port(V.dest); V.hdg = V.hdgSet = M.bearing([a.la, a.lo], [b.la, b.lo]); addLog("start");
  }
  function pos() { return M.toLL(V.x, V.z); }
  function dr() { return M.toLL(V.drx, V.drz); }
  function simDate() { return new Date(V.t); }

  // ---------------------------------------------------------------- physics
  function step(dtSim) { // seconds of simulated time
    var K = KIND[V.kind], h = dtSim / 3600, dest = port(V.dest);
    if (V.auto && !V.arrived) { var d = dr(); V.hdgSet = M.bearing(d, [dest.la, dest.lo]); }
    var dh = ((V.hdgSet - V.hdg + 540) % 360) - 180, mx = K.turn * dtSim; V.hdg = M.wrap(V.hdg + Math.max(-mx, Math.min(mx, dh)));
    V.spd += (V.spdSet - V.spd) * (1 - Math.exp(-dtSim / K.tau));
    var run = V.spd * h; V.dist += run;
    var p1 = M.stepXZ(V.x, V.z, V.hdg, run); // through the water / air
    if (V.wind > 0) { var lee = V.kind === "ship" ? 0.06 : 1; p1 = M.stepXZ(p1[0], p1[1], V.windFrom + 180, V.wind * lee * h); } // leeway (ship) or full drift (aircraft)
    V.x = p1[0]; V.z = p1[1];
    var q = M.stepXZ(V.drx, V.drz, V.hdg, run); V.drx = q[0]; V.drz = q[1]; // dead reckoning: log speed + compass only
    if (Math.hypot(V.x, V.z) > 10.15) { var r = Math.hypot(V.x, V.z); V.x *= 10.15 / r; V.z *= 10.15 / r; } // the ice wall
    var L = pos(); if (M.discKm(L, [dest.la, dest.lo]) < (V.kind === "ship" ? 8 : 25) && !V.arrived) { V.arrived = true; V.spdSet = 0; addLog("arrived"); }
    V.t += dtSim * 1000;
    if (V.t - V.lastLog >= 3600000) { V.lastLog = V.t; addLog("hour"); }
  }
  function addLog(kind) {
    var L = pos(), D = dr(), k = M.sky(M.dayN(V.t)), e = M.discKm(L, D);
    V.log.unshift({ t: V.t, kind: kind, lst: M.lst(L[1], k), hdg: V.hdg, spd: V.spd, dist: V.dist, dr: D, act: L, err: e, fix: V.fix && V.fix.t === V.t ? V.fix : null });
    if (V.log.length > 200) V.log.length = 200;
  }

  // ---------------------------------------------------------------- celestial fix inside the model
  function bodiesAt(la, lo, d) {
    var a = M.at(la, lo, d), k = a.k, out = [];
    if (a.sunAlt > 3) out.push({ name: "Sun", alt: a.sunAlt, az: a.sunAz, dec: a.sunDec, bl: k.sl, K: M.K() });
    if (a.moonAlt > 3 && a.sunAlt < 20) out.push({ name: "Moon", alt: a.moonAlt, az: a.moonAz, dec: k.md, bl: k.ml, K: 1 });
    if (a.sunAlt < -6) M.STARS.slice(0, 42).forEach(function (s) { var st = M.star(la, lo, s[1], s[2], k); if (st.alt > 12 && st.alt < 80) out.push({ name: s[0], alt: st.alt, az: st.az, dec: s[2], bl: st.bl, K: 1 }); });
    return out;
  }
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function gauss() { return Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()); }
  function celestialFix() {
    var L = pos(), D = dr(), d = simDate(), B = bodiesAt(L[0], L[1], d);
    if (!B.length) return { ok: false, msg: "No body high enough (twilight)" };
    B.sort(function (a, b) { return Math.abs(b.az - B[0].az) - Math.abs(a.az - B[0].az); });
    var use = B.length > 2 ? [B[0], B[Math.floor(B.length / 2)], B[B.length - 1]] : B, sAlt = 0.1, sAz = 1.0;
    var meas = use.map(function (b) { return { b: b, alt: b.alt + gauss() * sAlt, az: b.az + gauss() * sAz }; });
    function res(la, lo) {
      var r = [];
      meas.forEach(function (m) { r.push((M.el(la, lo, m.b.dec, m.b.bl, m.b.K) - m.alt) / sAlt); if (meas.length === 1) r.push((((M.az(la, lo, m.b.dec, m.b.bl) - m.az + 540) % 360) - 180) / sAz); });
      return r;
    }
    var la = D[0], lo = D[1];
    for (var it = 0; it < 25; it++) { // Gauss-Newton with numeric derivatives
      var r0 = res(la, lo), e = 1e-3, ra = res(la + e, lo), rb = res(la, lo + e), a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < r0.length; i++) { var j1 = (ra[i] - r0[i]) / e, j2 = (rb[i] - r0[i]) / e; a11 += j1 * j1; a12 += j1 * j2; a22 += j2 * j2; b1 += j1 * r0[i]; b2 += j2 * r0[i]; }
      var det = a11 * a22 - a12 * a12; if (Math.abs(det) < 1e-12) break;
      var dla = -(a22 * b1 - a12 * b2) / det, dlo = -(a11 * b2 - a12 * b1) / det, sc = Math.min(1, 3 / Math.hypot(dla, dlo));
      la = Math.max(-89.9, Math.min(89.9, la + dla * sc)); lo = ((lo + dlo * sc + 540) % 360) - 180; if (Math.hypot(dla, dlo) < 1e-6) break;
    }
    var f = { ok: true, t: V.t, la: la, lo: lo, bodies: meas.map(function (m) { return m.b.name + " " + m.alt.toFixed(2) + "\u00b0"; }), err: M.discKm([la, lo], L), drErr: M.discKm(D, L) };
    V.fix = f; addLog("fix"); return f;
  }
  function useFix() { if (!V.fix) return; var p = M.ll(V.fix.la, V.fix.lo); V.drx = p[0]; V.drz = p[1]; addLog("dr reset"); }

  // ---------------------------------------------------------------- first-person view (own renderer)
  var SKY_GLSL = [
    "uniform vec3 uSun, uMoon; uniform float uSunAlt, uMoonI, uMoonAlt;",
    "vec3 skyCol(vec3 d){",
    " float h = clamp(d.y, -0.05, 1.0), hp = max(h, 0.0), sa = uSunAlt, mu = dot(d, uSun);",
    " float day = smoothstep(-6.0, 12.0, sa), tw = smoothstep(-18.0, -1.0, sa) * (1.0 - smoothstep(3.0, 20.0, sa));",
    " float tt = pow(1.0 - hp, 3.2); vec3 zen = vec3(0.105, 0.30, 0.78), hor = vec3(0.60, 0.74, 0.93);",
    " vec3 c = mix(zen, hor, tt) * (0.18 + 0.82 * day);",
    " vec2 dh = normalize(d.xz + 1e-5), sh = normalize(uSun.xz + 1e-5); float az = 0.5 + 0.5 * dot(dh, sh);",
    " c += vec3(1.0, 0.42, 0.16) * tw * pow(az, 3.0) * exp(-hp * 7.0) * 1.1 + vec3(1.0, 0.7, 0.4) * tw * pow(az, 8.0) * exp(-hp * 20.0) * 0.6;",
    " c += vec3(0.36, 0.24, 0.44) * tw * (1.0 - az) * exp(-hp * 5.0) * 0.30;",
    " float m1 = max(mu, 0.0); c += vec3(1.0, 0.86, 0.62) * (pow(m1, 10.0) * 0.22 + pow(m1, 180.0) * 1.4) * smoothstep(-5.0, 2.0, sa) * (0.4 + 0.6 * day + tw);",
    " vec3 night = mix(vec3(0.0035, 0.0065, 0.016), vec3(0.010, 0.017, 0.042), tt);",
    " float mm = uMoonI * smoothstep(-2.0, 10.0, uMoonAlt);",
    " night += vec3(0.020, 0.036, 0.080) * mm * (0.4 + 0.6 * tt) + vec3(0.30, 0.32, 0.38) * mm * pow(max(dot(d, uMoon), 0.0), 40.0) * 0.25;",
    " return mix(night, c, smoothstep(-18.0, 0.0, sa));",
    "}"].join("\n");
  var NOISE = "float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
    "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1, 0)), f.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), f.x), f.y); }\n" +
    "float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }\n";
  var FPV = null;
  function fpvBuild(cv) {
    var THREE = window.THREE; if (!THREE) return null;
    var rd; try { rd = new THREE.WebGLRenderer({ canvas: cv, antialias: true, logarithmicDepthBuffer: true, alpha: false, powerPreference: "high-performance" }); } catch (e) { return null; }
    rd.outputEncoding = THREE.sRGBEncoding; rd.toneMapping = THREE.ACESFilmicToneMapping; rd.toneMappingExposure = 0.9; rd.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    var sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.002, 60000);
    var U0 = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uSunAlt: { value: 30 }, uMoonI: { value: 0.5 }, uMoonAlt: { value: -10 } };
    // sky
    var skyM = new THREE.ShaderMaterial({ uniforms: U0, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
      fragmentShader: SKY_GLSL + "\nvarying vec3 vD; void main(){ gl_FragColor = vec4(skyCol(normalize(vD)), 1.0); }" });
    var sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyM); sky.renderOrder = -10; sky.frustumCulled = false; sc.add(sky);
    // stars
    var sg = new THREE.BufferGeometry(), sp = new Float32Array(M.STARS.length * 3), sm = new Float32Array(M.STARS.length);
    M.STARS.forEach(function (s, i) { sm[i] = s[3]; }); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3)); sg.setAttribute("mag", new THREE.BufferAttribute(sm, 1));
    var starU = { uVis: { value: 0 }, uPx: { value: 1 } };
    var stars = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: starU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute float mag; uniform float uPx; varying float vA; void main(){ vec3 d = normalize(position); vA = pow(2.512, -mag) * smoothstep(-0.02, 0.08, d.y) * (0.35 + 0.65 * smoothstep(0.0, 0.25, d.y)); gl_PointSize = uPx * (1.6 + 2.6 * clamp(1.6 - mag * 0.5, 0.0, 2.2)); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
      fragmentShader: "uniform float uVis; varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; float a = exp(-r * 5.0) + 0.25 * exp(-r * 1.2); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * a * clamp(vA * 2.2, 0.06, 1.6) * uVis, 1.0); }" }));
    stars.frustumCulled = false; stars.renderOrder = -9; sc.add(stars);
    // sun and moon billboards (shader-lit, real angular size 0.53 deg at 1000 units)
    function bb(frag, size) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({ uniforms: { uAlt: { value: 0 }, uL: { value: new THREE.Vector3(0, 0, 1) }, uDay: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
        vertexShader: "varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }", fragmentShader: frag }));
      m.frustumCulled = false; m.renderOrder = -8; sc.add(m); return m;
    }
    var SUNSZ = 1000 * Math.tan(0.2665 * D2R) * 2;
    var sun = bb("uniform float uAlt; varying vec2 vU; void main(){ float r = length(vU) * 14.0; float red = smoothstep(12.0, -1.0, uAlt);" +
      " vec3 cc = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.45, 0.14), red); float disc = smoothstep(1.02, 0.96, r) * (0.72 + 0.28 * sqrt(max(0.0, 1.0 - r * r)));" +
      " float glow = exp(-r * 0.55) * 0.35 + exp(-r * 0.12) * 0.08; float hz = smoothstep(-1.2, 0.4, uAlt);" +
      " gl_FragColor = vec4(cc * (disc * 9.0 + glow * 1.6) * hz, 1.0); }", SUNSZ * 14);
    var moon = bb(NOISE + "uniform vec3 uL; uniform float uAlt, uDay; varying vec2 vU; void main(){ vec2 q = vU * 6.0; float r2 = dot(q, q); float hz = smoothstep(-1.0, 0.5, uAlt);" +
      " if (r2 > 1.0) { float g = exp(-(sqrt(r2) - 1.0) * 1.4) * 0.05 * (1.0 - uDay * 0.8); gl_FragColor = vec4(vec3(0.6, 0.66, 0.8) * g * hz, 1.0); return; }" +
      " vec3 n = vec3(q, sqrt(1.0 - r2)); float maria = smoothstep(0.42, 0.62, fbm(q * 2.2 + 3.7)) * 0.42 + fbm(q * 9.0) * 0.12; float alb = 0.72 - maria;" +
      " float lit = max(dot(n, normalize(uL)), 0.0); float es = 0.018; vec3 cc = vec3(0.98, 0.96, 0.92) * alb * (lit * 2.6 + es);" +
      " float edge = smoothstep(1.0, 0.97, sqrt(r2)); gl_FragColor = vec4(cc * edge * hz * (1.0 - uDay * 0.55), 1.0); }", SUNSZ * 6);
    // ground and sea: the disc image, mapped in km around the observer
    var gU = { uObs: { value: new THREE.Vector2() }, uCam: { value: new THREE.Vector3() }, uTex: { value: null }, uT: { value: 0 }, uFog: { value: 60 }, uHasTex: { value: 0 } };
    for (var k in U0) gU[k] = U0[k];
    var gm = new THREE.ShaderMaterial({ uniforms: gU, extensions: { derivatives: true },
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\n" + SKY_GLSL + "\n" + NOISE +
        "uniform vec2 uObs; uniform vec3 uCam; uniform sampler2D uTex; uniform float uT, uFog, uHasTex; varying vec3 vW;\n" +
        "void main(){\n#include <logdepthbuf_fragment>\n" +
        " vec2 p = vW.xz + uObs; vec2 uv = vec2(0.5 + p.x / 40030.0, 0.5 - p.y / 40030.0);" +
        " vec3 tex = uHasTex > 0.5 ? texture2D(uTex, uv).rgb : vec3(0.02, 0.06, 0.12); tex = pow(tex, vec3(2.2));" +
        " float water = uHasTex > 0.5 ? smoothstep(0.004, 0.03, tex.b - tex.r * 0.9) * (1.0 - smoothstep(0.10, 0.22, tex.r + tex.g)) : 1.0;" +
        " vec3 toC = uCam - vW; float dist = length(toC); vec3 V = toC / dist;" +
        " float sunUp = smoothstep(-6.0, 8.0, uSunAlt), dayL = pow(smoothstep(-18.0, 8.0, uSunAlt), 2.6);" +
        // waves (metres), faded with distance
        " vec2 pm = vW.xz * 1000.0; vec2 g = vec2(0.0); float fd = exp(-dist / max(0.4, uCam.y * 40.0 + 0.4));" +
        " for (int i = 0; i < 6; i++) { float fi = float(i); float a = fi * 2.399 + 0.3; vec2 dir = vec2(cos(a), sin(a)); float kk = 6.2831 / (3.0 + fi * fi * 7.0); float ph = dot(dir, pm) * kk + uT * sqrt(9.81 * kk); g += dir * cos(ph) * 0.09 / (1.0 + fi * 0.6); }" +
        " vec3 n = normalize(vec3(-g.x * fd, 1.0, -g.y * fd)); vec3 Rf = reflect(-V, n); Rf.y = abs(Rf.y);" +
        " float fr = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);" +
        " vec3 deep = mix(vec3(0.004, 0.018, 0.035), tex * 0.55, 0.5) * (0.15 + 0.85 * dayL);" +
        " vec3 sea = mix(deep, skyCol(Rf), fr) + vec3(1.0, 0.85, 0.6) * pow(max(dot(Rf, uSun), 0.0), 900.0) * 30.0 * sunUp;" +
        " float det = fbm(p * 2.0) * 0.5 + fbm(p * 40.0) * 0.5; vec3 land = tex * (0.75 + 0.5 * det);" +
        " float ndl = max(uSun.y, 0.0) * 0.8 + 0.25; land = land * ndl * dayL * 1.4 + vec3(0.011, 0.021, 0.048) * 0.25 * (1.0 - dayL) * (0.4 + uMoonI);" +
        " vec3 c = mix(land, sea, water);" +
        " vec3 hz = skyCol(normalize(vec3(-V.x, 0.0015, -V.z))); float fog = 1.0 - exp(-dist / uFog);" +
        " c = mix(c, hz, fog); gl_FragColor = vec4(c, 1.0); }" });
    var ground = new THREE.Mesh(new THREE.CircleGeometry(20015 * 1.01, 256, 0, Math.PI * 2), gm); ground.rotation.x = -Math.PI / 2; ground.frustumCulled = false; sc.add(ground);
    var src = LAB.base + (LAB.isMobile ? "earth_disc_today_1k.webp" : "earth_disc_today_4k.webp");
    new THREE.TextureLoader().load(src, function (tx) { tx.encoding = THREE.LinearEncoding; tx.anisotropy = 8; gU.uTex.value = tx; gU.uHasTex.value = 1; }, null, function () { LAB.navTexErr = src; });
    return { rd: rd, sc: sc, cam: cam, U0: U0, sky: sky, stars: stars, starU: starU, sun: sun, moon: moon, ground: ground, gU: gU, cv: cv };
  }
  function dirOf(Fr, alt, az) { var a = alt * D2R, z = az * D2R, c = Math.cos(a); return [c * (Fr.N[0] * Math.cos(z) + Fr.E[0] * Math.sin(z)), Math.sin(a), c * (Fr.N[1] * Math.cos(z) + Fr.E[1] * Math.sin(z))]; }
  function fpvRender() {
    if (!FPV) return; var THREE = window.THREE, f = FPV, cv = f.cv, w = cv.clientWidth || 360, h = cv.clientHeight || 280;
    if (f.w !== w || f.h !== h) { f.w = w; f.h = h; f.rd.setSize(w, h, false); f.cam.aspect = w / h; f.cam.updateProjectionMatrix(); }
    var L = pos(), Fr = M.frame(V.x, V.z), d = simDate(), a = M.at(L[0], L[1], d), k = a.k, eye = KIND[V.kind].eye_m / 1000;
    var sd = dirOf(Fr, a.sunAlt, a.sunAz), md = dirOf(Fr, a.moonAlt, a.moonAz);
    f.U0.uSun.value.set(sd[0], sd[1], sd[2]); f.U0.uMoon.value.set(md[0], md[1], md[2]); f.U0.uSunAlt.value = a.sunAlt; f.U0.uMoonAlt.value = a.moonAlt; f.U0.uMoonI.value = a.illum;
    f.cam.position.set(0, eye, 0);
    var hd = (V.hdg + V.look.yaw), pt = V.look.pitch + (V.kind === "aircraft" ? -4 : 1.5), fw = dirOf(Fr, pt, hd);
    f.cam.up.set(0, 1, 0); f.cam.lookAt(fw[0], eye + fw[1], fw[2]);
    f.sky.position.copy(f.cam.position); f.sky.scale.setScalar(1000); f.stars.position.copy(f.cam.position);
    var sp = f.stars.geometry.attributes.position;
    M.STARS.forEach(function (s, i) { var st = M.star(L[0], L[1], s[1], s[2], k), v = dirOf(Fr, st.alt, st.az); sp.setXYZ(i, v[0] * 900, v[1] * 900, v[2] * 900); }); sp.needsUpdate = true;
    f.starU.uVis.value = 1 - smooth(-14, -4, a.sunAlt); f.starU.uPx.value = f.rd.getPixelRatio();
    f.sun.position.set(f.cam.position.x + sd[0] * 1000, eye + sd[1] * 1000, sd[2] * 1000); f.sun.lookAt(f.cam.position); f.sun.material.uniforms.uAlt.value = a.sunAlt;
    f.moon.position.set(md[0] * 1000, eye + md[1] * 1000, md[2] * 1000); f.moon.lookAt(f.cam.position);
    var mu = f.moon.material.uniforms; mu.uAlt.value = a.moonAlt; mu.uDay.value = smooth(-4, 10, a.sunAlt);
    // lit limb towards the Sun: in-plane direction of the Sun on the moon billboard, depth from the model's elongation
    f.moon.updateMatrixWorld(); var mx = new THREE.Vector3(), my = new THREE.Vector3(), mz = new THREE.Vector3(); f.moon.matrixWorld.extractBasis(mx, my, mz);
    var S = new THREE.Vector3(sd[0], sd[1], sd[2]), sx = S.dot(mx), sy = S.dot(my), sl = Math.hypot(sx, sy) || 1;
    mu.uL.value.set(sx / sl * Math.sin(k.ph), sy / sl * Math.sin(k.ph), -Math.cos(k.ph));
    f.ground.position.set(0, 0, 0); f.gU.uObs.value.set(V.x * KM, V.z * KM); f.gU.uCam.value.copy(f.cam.position); f.gU.uT.value = performance.now() / 1000;
    f.gU.uFog.value = V.kind === "aircraft" ? 260 : 45;
    f.rd.render(f.sc, f.cam);
    return a;
  }
  function smooth(a, b, x) { var q = Math.max(0, Math.min(1, (x - a) / (b - a))); return q * q * (3 - 2 * q); }

  // ---------------------------------------------------------------- instruments (canvas 2D)
  var INS = "compass";
  function brass(g, cx, cy, r) { var gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r); gr.addColorStop(0, "#f6dc93"); gr.addColorStop(0.45, "#c79a42"); gr.addColorStop(0.8, "#8a6424"); gr.addColorStop(1, "#4d360f"); return gr; }
  function drawCompass(g, W, H, a) {
    var cx = W / 2, cy = H / 2 + 4, r = Math.min(W, H) * 0.42, hd = V.hdg;
    g.fillStyle = brass(g, cx, cy, r + 14); g.beginPath(); g.arc(cx, cy, r + 14, 0, 7); g.fill();
    var card = g.createRadialGradient(cx, cy, 0, cx, cy, r); card.addColorStop(0, "#f4efe2"); card.addColorStop(1, "#d8ceb5"); g.fillStyle = card; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.save(); g.translate(cx, cy); g.rotate(-hd * D2R); // card turns so the lubber line reads the heading
    for (var i = 0; i < 360; i += 5) { var l = i % 30 === 0 ? 14 : i % 10 === 0 ? 9 : 5; g.strokeStyle = "#3a2c18"; g.lineWidth = i % 30 === 0 ? 1.6 : 0.8; g.beginPath(); g.moveTo(0, -r + 2); g.lineTo(0, -r + 2 + l); g.stroke(); if (i % 30 === 0) { g.fillStyle = "#2a1e0e"; g.font = "600 11px Georgia,serif"; g.textAlign = "center"; g.fillText(["N", "30", "60", "E", "120", "150", "S", "210", "240", "W", "300", "330"][i / 30], 0, -r + 30); } g.rotate(5 * D2R); }
    g.restore(); g.save(); g.translate(cx, cy); g.rotate(-hd * D2R);
    // needle: points to the centre of the disc (north)
    g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 6; g.fillStyle = "#a3201b"; g.beginPath(); g.moveTo(0, -r * 0.78); g.lineTo(7, 0); g.lineTo(-7, 0); g.fill(); g.fillStyle = "#2a3440"; g.beginPath(); g.moveTo(0, r * 0.78); g.lineTo(7, 0); g.lineTo(-7, 0); g.fill();
    g.restore(); g.fillStyle = brass(g, cx, cy, 8); g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
    g.strokeStyle = "#ffcf5a"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy - r - 12); g.lineTo(cx, cy - r + 6); g.stroke();
    var dest = port(V.dest), Lp = pos(), b = M.bearing(Lp, [dest.la, dest.lo]);
    g.save(); g.translate(cx, cy); g.rotate((b - hd) * D2R); g.strokeStyle = "rgba(60,140,255,.9)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, -18); g.lineTo(0, -r + 36); g.stroke(); g.restore();
    return [[t("heading"), F.deg(hd, 0) + " " + pt(hd)], ["North", "toward the centre, " + F.km(Math.hypot(V.x, V.z) * KM)], [t("dest"), dest.name + " " + F.deg(b, 0) + ", " + F.km(M.discKm(Lp, [dest.la, dest.lo]))]];
  }
  function pt(h) { return ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(M.wrap(h) / 22.5) % 16]; }
  function stone(g, cx, cy, r) { var gr = g.createRadialGradient(cx - r * 0.2, cy - r * 0.3, r * 0.1, cx, cy, r * 1.1); gr.addColorStop(0, "#d9d2c2"); gr.addColorStop(0.7, "#a59c88"); gr.addColorStop(1, "#6b6352"); return gr; }
  // shadow directions in the dial frame: compass az -> canvas angle with north up
  function cvA(az) { return (az - 90) * D2R; }
  function dayTrack(la, lo, date) { // sun alt/az through the local solar day, from the model
    var k0 = M.sky(M.dayN(date)), lst = M.lst(lo, k0), out = [];
    for (var h = 0; h <= 24; h += 0.25) { var d = new Date(date.getTime() + (h - lst) * 3600000), a = M.at(la, lo, d); out.push({ h: h, alt: a.sunAlt, az: a.sunAz, dec: a.sunDec }); }
    return out;
  }
  function drawSundial(g, W, H, a) {
    var L = pos(), cx = W / 2, cy = H / 2 + 6, r = Math.min(W, H) * 0.43, tr = dayTrack(L[0], L[1], simDate());
    g.fillStyle = stone(g, cx, cy, r); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.strokeStyle = "rgba(60,50,30,.5)"; g.lineWidth = 2; g.stroke();
    g.font = "600 11px Georgia,serif"; g.textAlign = "center";
    tr.forEach(function (p) { if (Math.abs(p.h - Math.round(p.h)) > 1e-6 || p.alt <= 0) return; var A = cvA(p.az + 180); g.strokeStyle = "rgba(40,30,15,.75)"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(A) * r * 0.86, cy + Math.sin(A) * r * 0.86); g.stroke(); g.fillStyle = "#2a1e0e"; g.fillText(String(p.h), cx + Math.cos(A) * r * 0.93, cy + Math.sin(A) * r * 0.93 + 4); });
    if (a.sunAlt > 0) { var A = cvA(a.sunAz + 180), len = Math.min(r * 0.84, r * 0.25 / Math.tan(Math.max(a.sunAlt, 2) * D2R)); var grd = g.createLinearGradient(cx, cy, cx + Math.cos(A) * len, cy + Math.sin(A) * len); grd.addColorStop(0, "rgba(20,15,8,.75)"); grd.addColorStop(1, "rgba(20,15,8,.15)"); g.fillStyle = grd; g.beginPath(); g.moveTo(cx - Math.sin(A) * 3, cy + Math.cos(A) * 3); g.lineTo(cx + Math.cos(A) * len, cy + Math.sin(A) * len); g.lineTo(cx + Math.sin(A) * 3, cy - Math.cos(A) * 3); g.fill(); }
    // gnomon (style) seen from above, along the local meridian
    g.fillStyle = brass(g, cx, cy, 30); g.beginPath(); g.moveTo(cx - 3, cy); g.lineTo(cx, cy - r * 0.5); g.lineTo(cx + 3, cy); g.fill();
    g.fillStyle = "#e8e2d0"; g.fillText("N", cx, cy - r - 4);
    return [["Dial reading", a.sunAlt > 0 ? F.hm(a.lst * 60) : "Sun below the horizon"], [t("lst"), F.hm(a.lst * 60)], ["Hour lines", "from the model Sun today at this place"]];
  }
  function drawGnomon(g, W, H, a) {
    var L = pos(), tr = dayTrack(L[0], L[1], simDate()), cx = W / 2, cy = H / 2, sc = Math.min(W, H) * 0.11, noon = null;
    var gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#6a6048"); gr.addColorStop(1, "#4a412e"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 900; i++) { g.fillStyle = "rgba(" + (i % 3 ? "30,24,14" : "160,150,120") + ",.10)"; g.fillRect((i * 97.3) % W, (i * 53.7) % H, 2, 2); }
    g.strokeStyle = "rgba(255,255,255,.10)"; for (var k = 1; k <= 4; k++) { g.beginPath(); g.arc(cx, cy, k * sc, 0, 7); g.stroke(); }
    g.fillStyle = "rgba(255,255,255,.5)"; g.font = "10px system-ui"; for (k = 1; k <= 4; k++) g.fillText(k + " m", cx + k * sc + 2, cy - 2);
    g.fillStyle = "rgba(255,226,150,.85)";
    tr.forEach(function (p) { if (p.alt < 4) return; var l = 1 / Math.tan(p.alt * D2R), A = cvA(p.az + 180); if (l > 4.5) return; g.beginPath(); g.arc(cx + Math.cos(A) * l * sc, cy + Math.sin(A) * l * sc, Math.abs(p.h - Math.round(p.h)) < 1e-6 ? 2.6 : 1.2, 0, 7); g.fill(); if (!noon || p.alt > noon.alt) noon = p; });
    var info = [["Stick", "1.00 m, vertical"]];
    if (a.sunAlt > 0) { var l = 1 / Math.tan(a.sunAlt * D2R), A = cvA(a.sunAz + 180), ll = Math.min(l, 4.6); g.strokeStyle = "rgba(10,8,4,.75)"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(A) * ll * sc, cy + Math.sin(A) * ll * sc); g.stroke(); info.push(["Shadow", F.m(l) + " toward " + F.deg(M.wrap(a.sunAz + 180), 0)]); }
    else info.push(["Shadow", "none (Sun below the horizon)"]);
    g.fillStyle = brass(g, cx, cy, 8); g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill(); g.fillStyle = "#e8e2d0"; g.font = "600 11px system-ui"; g.textAlign = "center"; g.fillText("N", cx, 14); g.textAlign = "left";
    if (noon) { var zn = 90 - noon.alt, lat = noon.az > 90 && noon.az < 270 ? noon.dec + zn : noon.dec - zn; info.push(["Noon shadow", F.m(1 / Math.tan(noon.alt * D2R)) + " at " + F.hm(noon.h * 60)]); info.push(["Latitude from noon shadow", F.deg(lat, 2) + " (actual " + F.deg(pos()[0], 2) + ")"]); }
    return info;
  }
  var ASTRO = "Sun";
  function drawAstrolabe(g, W, H, a) {
    var L = pos(), d = simDate(), k = a.k, cx = W / 2, cy = H / 2 + 8, r = Math.min(W, H) * 0.42, alt, nm = ASTRO;
    if (nm === "Sun") alt = a.sunAlt; else if (nm === "Moon") alt = a.moonAlt; else { var s = M.starBy(nm); alt = M.star(L[0], L[1], s[1], s[2], k).alt; }
    g.fillStyle = brass(g, cx, cy, r + 10); g.beginPath(); g.arc(cx, cy, r + 10, 0, 7); g.fill();
    var mt = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r); mt.addColorStop(0, "#b88a3a"); mt.addColorStop(1, "#7a561c"); g.fillStyle = mt; g.beginPath(); g.arc(cx, cy, r - 8, 0, 7); g.fill();
    g.fillStyle = brass(g, cx, cy - r - 18, 14); g.beginPath(); g.arc(cx, cy - r - 12, 10, 0, 7); g.fill(); // throne ring
    g.strokeStyle = "#2b1d08"; g.fillStyle = "#2b1d08"; g.font = "600 9px Georgia,serif"; g.textAlign = "center";
    for (var i = 0; i <= 90; i += 2) { [1, -1].forEach(function (sg) { var A = sg > 0 ? -i * D2R : Math.PI + i * D2R; var l = i % 10 === 0 ? 10 : 5; g.lineWidth = i % 10 === 0 ? 1.2 : 0.7; g.beginPath(); g.moveTo(cx + Math.cos(A) * (r - 1), cy + Math.sin(A) * (r - 1)); g.lineTo(cx + Math.cos(A) * (r - 1 - l), cy + Math.sin(A) * (r - 1 - l)); g.stroke(); if (i % 30 === 0) g.fillText(String(i), cx + Math.cos(A) * (r - 18), cy + Math.sin(A) * (r - 18) + 3); }); }
    // alidade at the measured altitude (0 = horizon at left/right, 90 = up)
    var A = -Math.max(-5, alt) * D2R;
    g.save(); g.translate(cx, cy); g.rotate(A); g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 5; g.fillStyle = brass(g, 0, 0, r); g.fillRect(-r + 12, -4, 2 * r - 24, 8); g.fillRect(-r + 28, -10, 6, 20); g.fillRect(r - 34, -10, 6, 20); g.restore();
    g.fillStyle = brass(g, cx, cy, 10); g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
    var info = [[t("body"), nm], ["Altitude (model)", alt > -1 ? F.deg(alt, 2) : "below the horizon"]];
    if (nm === "Polaris" && alt > 0) info.push(["Latitude from Polaris", F.deg(alt, 2) + " (actual " + F.deg(L[0], 2) + ")"]);
    if (nm === "Sun") info.push(["Azimuth", F.deg(a.sunAz, 1)]);
    return info;
  }
  function drawStarCompass(g, W, H, a) {
    var L = pos(), k = a.k, cx = W / 2, cy = H / 2 + 4, r = Math.min(W, H) * 0.43;
    var bg = g.createRadialGradient(cx, cy, 0, cx, cy, r + 10); bg.addColorStop(0, "#0d1426"); bg.addColorStop(1, "#04060c"); g.fillStyle = bg; g.beginPath(); g.arc(cx, cy, r + 10, 0, 7); g.fill();
    g.strokeStyle = "rgba(233,196,106,.35)"; g.lineWidth = 1; for (var i = 0; i < 32; i++) { var A = cvA(i * 11.25); g.beginPath(); g.moveTo(cx + Math.cos(A) * r * 0.92, cy + Math.sin(A) * r * 0.92); g.lineTo(cx + Math.cos(A) * r, cy + Math.sin(A) * r); g.stroke(); }
    [30, 60].forEach(function (al) { g.strokeStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.arc(cx, cy, r * (90 - al) / 90, 0, 7); g.stroke(); });
    g.fillStyle = "#e9c46a"; g.font = "600 11px system-ui"; g.textAlign = "center"; ["N", "E", "S", "W"].forEach(function (s, j) { var A = cvA(j * 90); g.fillText(s, cx + Math.cos(A) * (r + 1) * 0.84, cy + Math.sin(A) * r * 0.84 + 4); });
    var rows = [], base = M.dayN(simDate());
    M.STARS.slice(0, 16).forEach(function (s, idx) {
      var rise = null, set = null, prev = null;
      for (var m = 0; m <= 1440; m += 6) { var kk = M.sky(base + m / 1440), st = M.star(L[0], L[1], s[1], s[2], kk); if (prev) { if (prev.alt < 0 && st.alt >= 0 && rise == null) rise = st.az; if (prev.alt >= 0 && st.alt < 0 && set == null) set = st.az; } prev = st; }
      if (rise != null) { var A = cvA(rise); g.fillStyle = "rgba(140,200,255,.9)"; g.beginPath(); g.arc(cx + Math.cos(A) * r * 0.96, cy + Math.sin(A) * r * 0.96, 2.4, 0, 7); g.fill(); }
      if (set != null) { A = cvA(set); g.fillStyle = "rgba(255,150,120,.9)"; g.beginPath(); g.arc(cx + Math.cos(A) * r * 0.96, cy + Math.sin(A) * r * 0.96, 2.4, 0, 7); g.fill(); }
      if (idx < 8) rows.push([s[0], rise == null ? (prev.alt >= 0 ? "never sets" : "never rises") : "rises " + F.deg(rise, 0) + ", sets " + F.deg(set, 0)]);
    });
    M.STARS.forEach(function (s) { var st = M.star(L[0], L[1], s[1], s[2], k); if (st.alt <= 0) return; var rr = r * (90 - st.alt) / 90, A = cvA(st.az), sz = Math.max(0.8, 3 - s[3] * 0.8); g.fillStyle = "rgba(235,240,255," + (a.sunAlt < -6 ? 0.95 : 0.35) + ")"; g.beginPath(); g.arc(cx + Math.cos(A) * rr, cy + Math.sin(A) * rr, sz, 0, 7); g.fill(); if (s[3] < 0.9 || s[0] === "Polaris") { g.fillStyle = "rgba(200,210,235,.75)"; g.font = "9px system-ui"; g.fillText(s[0], cx + Math.cos(A) * rr, cy + Math.sin(A) * rr - 5); } });
    return [["Rising (blue) / setting (red)", "bearings from the model, this place"]].concat(rows.slice(0, 5));
  }

  // ---------------------------------------------------------------- tab
  var ui = {}, last = 0;
  var tab = {
    id: "nav", full: true,
    build: function (node) {
      var wrap = U.el("div"); wrap.style.position = "relative"; node.appendChild(wrap);
      ui.fpv = U.el("canvas", "enl-cv"); ui.fpv.style.height = "250px"; ui.fpv.setAttribute("aria-label", "First-person view"); wrap.appendChild(ui.fpv);
      ui.hud = U.el("div"); ui.hud.style.cssText = "position:absolute;left:8px;right:8px;top:6px;display:flex;justify-content:space-between;font:600 12px system-ui;color:#fff;text-shadow:0 1px 3px #000;pointer-events:none;font-variant-numeric:tabular-nums"; wrap.appendChild(ui.hud);
      ui.hud2 = U.el("div"); ui.hud2.style.cssText = "position:absolute;left:8px;right:8px;bottom:6px;display:flex;justify-content:space-between;font:500 11.5px system-ui;color:#e8edf8;text-shadow:0 1px 3px #000;pointer-events:none;font-variant-numeric:tabular-nums"; wrap.appendChild(ui.hud2);
      var drag = null; ui.fpv.addEventListener("pointerdown", function (e) { drag = [e.clientX, e.clientY, V.look.yaw, V.look.pitch]; ui.fpv.setPointerCapture(e.pointerId); });
      ui.fpv.addEventListener("pointermove", function (e) { if (!drag) return; V.look.yaw = drag[2] - (e.clientX - drag[0]) * 0.25; V.look.pitch = Math.max(-60, Math.min(85, drag[3] + (e.clientY - drag[1]) * 0.25)); });
      ui.fpv.addEventListener("pointerup", function () { drag = null; }); ui.fpv.addEventListener("dblclick", function () { V.look.yaw = 0; V.look.pitch = 0; });
      var s1 = U.sec(node, null); s1.style.marginTop = "8px";
      ui.kind = U.chips(s1, [["ship", t("ship")], ["aircraft", t("aircraft")]], V.kind, function (id) { V.kind = id; ui.spd.input.max = KIND[id].spdMax; reset(); ui.spd.set(V.spdSet); });
      ui.warp = U.chips(s1, [["1", "1\u00d7"], ["60", "60\u00d7"], ["600", "600\u00d7"], ["3600", "3600\u00d7"], ["0", "Pause"]], String(V.warp), function (id) { V.warp = +id; });
      var opts = PORTS.map(function (p) { return [p.id, p.name]; });
      U.select(s1, "From", opts, V.from, function (v) { V.from = v; reset(); });
      U.select(s1, t("dest"), opts, V.dest, function (v) { V.dest = v; V.arrived = false; if (V.kind) V.spdSet = V.spdSet || KIND[V.kind].spd; });
      ui.auto = U.select(s1, t("autopilot"), [["1", "Steer by dead reckoning"], ["0", "Manual heading"]], "1", function (v) { V.auto = v === "1"; });
      ui.hdg = U.slider(s1, { label: t("heading"), min: 0, max: 359, step: 1, value: V.hdgSet, fmt: function (v) { return v.toFixed(0) + "\u00b0 " + pt(v); }, onInput: function (v) { V.auto = false; ui.auto.value = "0"; V.hdgSet = v; } });
      ui.spd = U.slider(s1, { label: t("speed"), min: 0, max: KIND[V.kind].spdMax, step: 1, value: V.spdSet, fmt: function (v) { return v.toFixed(0) + " km/h"; }, onInput: function (v) { V.spdSet = v; if (V.kind === "aircraft") LAB.P.acKmh = v || LAB.P.acKmh; } });
      U.slider(s1, { label: t("wind") + " (km/h)", min: 0, max: 150, step: 1, value: V.wind, fmt: function (v) { return v.toFixed(0) + " km/h"; }, onInput: function (v) { V.wind = v; } });
      U.slider(s1, { label: t("wind") + " from", min: 0, max: 359, step: 1, value: V.windFrom, fmt: function (v) { return v.toFixed(0) + "\u00b0 " + pt(v); }, onInput: function (v) { V.windFrom = v; } });
      var s2 = U.sec(node, "Instruments");
      ui.ins = U.chips(s2, [["compass", t("magcomp")], ["sundial", t("sundial")], ["gnomon", t("gnomon")], ["astrolabe", t("astrolabe")], ["starcomp", t("starcomp")]], INS, function (id) { INS = id; ui.astroBar.style.display = id === "astrolabe" ? "" : "none"; });
      ui.astroBar = U.chips(s2, [["Sun", "Sun"], ["Moon", "Moon"], ["Polaris", "Polaris"], ["Sirius", "Sirius"], ["Canopus", "Canopus"], ["Vega", "Vega"], ["Acrux", "Acrux"]], ASTRO, function (id) { ASTRO = id; }); ui.astroBar.style.display = "none";
      ui.icv = U.canvas(s2, 300); ui.ikv = U.kv(s2, []);
      var s3 = U.sec(node, t("log"));
      ui.pos = U.kv(s3, []);
      var bb = U.el("div", "enl-btns"); s3.appendChild(bb);
      U.btn(bb, t("fix"), function () { var f = celestialFix(); ui.fixMsg.textContent = f.ok ? "Fix " + F.ll(f.la, f.lo) + " from " + f.bodies.join(", ") + ". Fix error " + F.km(f.err) + ", dead reckoning error " + F.km(f.drErr) + "." : f.msg; }, true);
      U.btn(bb, "Use fix for DR", useFix); U.btn(bb, "Log entry", function () { addLog("manual"); }); U.btn(bb, t("reset"), reset);
      ui.fixMsg = U.el("p", "enl-note"); s3.appendChild(ui.fixMsg);
      ui.log = U.table(s3, ["UTC", "LST", t("course"), "Run", t("pos_est") + " / " + t("pos_act"), t("err")], []);
      ui.src = U.el("div", "enl-src"); node.appendChild(ui.src);
    },
    init: function () { reset(); },
    show: function () { if (!FPV) FPV = fpvBuild(ui.fpv); if (!FPV) ui.hud.textContent = "WebGL unavailable"; },
    hide: function () { },
    tick: function (dt, vis) {
      if (V.warp > 0 && V.run) { var simS = dt * V.warp, n = Math.ceil(simS / 30); for (var i = 0; i < n; i++) step(simS / n); }
      marker();
      if (!vis) return;
      var a = FPV ? fpvRender() : M.at(pos()[0], pos()[1], simDate()); var now = performance.now(); if (now - last < 180) return; last = now;
      var L = pos(), D = dr(), dest = port(V.dest), rem = M.discKm(L, [dest.la, dest.lo]);
      ui.hud.innerHTML = "<span>HDG " + V.hdg.toFixed(0) + "\u00b0 " + pt(V.hdg) + "</span><span>" + V.spd.toFixed(0) + " km/h</span><span>" + (V.kind === "aircraft" ? "FL350" : "Eye 12 m") + "</span>";
      ui.hud2.innerHTML = "<span>" + F.utc(simDate()) + "</span><span>LST " + F.hm(a.lst * 60) + "</span><span>Sun " + F.deg(a.sunAlt, 1) + "</span>";
      var g = ui.icv.fit(); g.clearRect(0, 0, ui.icv.W, ui.icv.H); g.textAlign = "left";
      var info = ({ compass: drawCompass, sundial: drawSundial, gnomon: drawGnomon, astrolabe: drawAstrolabe, starcomp: drawStarCompass })[INS](g, ui.icv.W, ui.icv.H, a);
      U.setKV(ui.ikv, info);
      U.setKV(ui.pos, [[t("pos_act"), F.ll(L[0], L[1])], [t("pos_est") + " (DR)", F.ll(D[0], D[1])], ["DR " + t("err"), F.km(M.discKm(L, D))], [t("dist"), F.km(V.dist)], ["To " + dest.name, F.km(rem) + (V.spd > 1 ? ", ETA " + F.dur(rem / V.spd * 60) : "") + (V.arrived ? " (arrived)" : "")], [t("lst"), F.hm(a.lst * 60)]]);
      U.setTable(ui.log, ["UTC", "LST", t("course"), "Run", "DR / actual", t("err")], V.log.slice(0, 8).map(function (e) { return [new Date(e.t).toISOString().slice(5, 16).replace("T", " "), F.hm(e.lst * 60), F.deg(e.hdg, 0), F.km(e.dist), F.ll(e.dr[0], e.dr[1]) + "<br>" + F.ll(e.act[0], e.act[1]) + (e.fix ? "<br>fix " + F.ll(e.fix.la, e.fix.lo) : ""), F.km(e.err)]; }));
      ui.src.textContent = t("model_src") + ": " + a.src + ". Altitudes: daylight law (dayKm " + LAB.P.dayKm + "); bearings and distances: disc geometry, north = centre.";
    }
  };
  // vessel marker on the map (additive glow point in ENOCH_STATE.world, absolute disc coords)
  var MK = null;
  function marker() {
    var THREE = window.THREE, w = LAB.world; if (!THREE || !w) return;
    if (!MK) {
      var gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
      MK = new THREE.Points(gg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uS: { value: 26 * Math.min(window.devicePixelRatio || 1, 2) } },
        vertexShader: "uniform float uS; void main(){ gl_PointSize = uS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; float a = exp(-r * r * 9.0) + 0.35 * exp(-r * 3.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.35) * a, a); }" }));
      MK.frustumCulled = false; MK.renderOrder = 20; MK.name = "enl-vessel"; w.add(MK);
    }
    MK.geometry.attributes.position.setXYZ(0, V.x, V.kind === "aircraft" ? 10.7 / KM : 0.0004, V.z); MK.geometry.attributes.position.needsUpdate = true;
  }
  LAB.navApi = { reset: reset, step: step, fix: celestialFix, useFix: useFix, pos: pos, dr: dr, setIns: function (i, b) { INS = i; if (b) ASTRO = b; if (ui.ins) ui.ins.select(i); if (ui.astroBar) { ui.astroBar.style.display = i === "astrolabe" ? "" : "none"; if (b) ui.astroBar.select(b); } } };
  LAB.register(tab);
})();
