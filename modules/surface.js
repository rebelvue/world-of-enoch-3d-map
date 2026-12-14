/* World of Enoch - surface module (clouds, ocean, snow, climate, tides, ground atmosphere, trees, aircraft, firmament lights)
 * three.js r147, classic script, no ES modules, no fetch() of local data.
 * Scale: R = 10 units = 20,015 km (1 unit = 2001.5 km). North-pole azimuthal equidistant disc, lon 0 down (+z), +90 E right (+x),
 * r = (90 - lat) / 180 * R. Sun elevation model is the app's own: el = (1 - (d / 3.75)^4) * 90 deg, d = disc distance to the sun subpoint.
 * API: window.ENOCH_SURFACE.init(scene, camera, renderer, state), .update(state, dt), .onDiscMaterial(material), getTideAt(lat, lon, date).
 * See modules/INTEGRATION.md.
 */
(function () {
  "use strict";
  var THREE = window.THREE;
  if (!THREE) return;
  var R = 10, KM = 2001.5, MU = 1 / (1000 * KM), DEG = Math.PI / 180;
  var CL_LO = 2600 * MU, CL_HI = 10500 * MU; // cloud deck heights (m -> units)
  var CYC = 80000, LC = 1.2;                  // flow-map advection: one cycle = 80,000 s of weather, 1.2 units (2400 km) at 30 m/s
  var DEF = { clouds: true, ocean: true, snow: true, climate: false, tides: true, tideReadout: false, atmosphere: true, surfaceTrees: true, surfaceAircraft: true, spray: false, aurora: true, rainbow: true, sundogs: true };
  var S = { on: false, mob: false, t: 0, acc: 0, tog: {}, anc: { x: 0, z: 0 }, dbg: { rain: null, cirrus: null, cov: null, kVis: null } };

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function fract(x) { return x - Math.floor(x); }
  function v3(p) { return p ? (p.isVector3 ? p : new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0)) : null; }
  function sunElD(d) { return Math.max(-34, (1 - Math.pow(d / 3.75, 4)) * 90); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function mixC(a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
  // deterministic PRNG
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- noise texture: 256 px, tileable, 4 channels (fbm, billow fbm, storm cells, cirrus fbm) ----------
  var NS = 256, NDATA = null, NTEX = null;
  function buildNoise() {
    var d = new Uint8Array(NS * NS * 4), r = rng(1234);
    function lattice(n) { var a = new Float32Array(n * n); for (var i = 0; i < a.length; i++) a[i] = r(); return a; }
    function vnoise(L, n, x, y) { // periodic value noise, quintic fade
      var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      var x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      var a = L[y0 * n + x0], b = L[y0 * n + x1], c = L[y1 * n + x0], e = L[y1 * n + x1];
      return (a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy;
    }
    var oct = [], o;
    for (o = 0; o < 6; o++) { var n = 4 << o; oct.push([lattice(n), n]); }
    var oct2 = []; for (o = 0; o < 6; o++) { var n2 = 4 << o; oct2.push([lattice(n2), n2]); }
    var oct3 = []; for (o = 0; o < 3; o++) { var n3 = 3 << o; oct3.push([lattice(n3), n3]); }
    var oct4 = []; for (o = 0; o < 5; o++) { var n4 = 4 << o; oct4.push([lattice(n4), n4]); }
    for (var y = 0; y < NS; y++) for (var x = 0; x < NS; x++) {
      var u = x / NS, v = y / NS, f = 0, a = 0.5, b = 0, ab = 0.5, s = 0, as = 0.5, c = 0, ac = 0.5, k;
      for (k = 0; k < 6; k++) { f += a * vnoise(oct[k][0], oct[k][1], u * oct[k][1], v * oct[k][1]); a *= 0.5; }
      for (k = 0; k < 6; k++) { b += ab * (1 - Math.abs(2 * vnoise(oct2[k][0], oct2[k][1], u * oct2[k][1], v * oct2[k][1]) - 1)); ab *= 0.5; }
      for (k = 0; k < 3; k++) { s += as * vnoise(oct3[k][0], oct3[k][1], u * oct3[k][1], v * oct3[k][1]); as *= 0.45; }
      for (k = 0; k < 5; k++) { c += ac * vnoise(oct4[k][0], oct4[k][1], u * oct4[k][1], v * oct4[k][1]); ac *= 0.55; }
      var i = (y * NS + x) * 4;
      d[i] = clamp((f - 0.5) * 1.5 + 0.5, 0, 1) * 255; d[i + 1] = clamp((b - 0.62) * 1.6 + 0.5, 0, 1) * 255;
      d[i + 2] = clamp((s / 0.85 - 0.5) * 1.8 + 0.5, 0, 1) * 255; d[i + 3] = clamp((c / 0.98 - 0.5) * 1.6 + 0.5, 0, 1) * 255;
    }
    NDATA = d;
    NTEX = new THREE.DataTexture(d, NS, NS, THREE.RGBAFormat);
    NTEX.wrapS = NTEX.wrapT = THREE.RepeatWrapping; NTEX.magFilter = THREE.LinearFilter; NTEX.minFilter = THREE.LinearMipmapLinearFilter; NTEX.generateMipmaps = true; NTEX.needsUpdate = true;
  }
  function nSamp(ch, u, v) { // bilinear, wrap: CPU twin of texture2D(uESN, vec2(u, v))
    u = u * NS - 0.5; v = v * NS - 0.5;
    var xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi, x0 = ((xi % NS) + NS) % NS, y0 = ((yi % NS) + NS) % NS, x1 = (x0 + 1) % NS, y1 = (y0 + 1) % NS;
    var a = NDATA[(y0 * NS + x0) * 4 + ch], b = NDATA[(y0 * NS + x1) * 4 + ch], c = NDATA[(y1 * NS + x0) * 4 + ch], e = NDATA[(y1 * NS + x1) * 4 + ch];
    return ((a + (b - a) * fx) * (1 - fy) + (c + (e - c) * fx) * fy) / 255;
  }

  // ---------- wave normal texture (sum of directional waves) ----------
  function waveTex() {
    var Sz = 128, d = new Uint8Array(Sz * Sz * 4), W = [], r = rng(77);
    for (var i = 0; i < 18; i++) { var ang = (r() - 0.5) * 1.9, k = 1 + Math.floor(r() * 10), kx = Math.round(Math.cos(ang) * k), ky = Math.round(Math.sin(ang) * k) || 1; W.push([kx, ky, r() * 6.283, 1 / Math.pow(Math.hypot(kx, ky), 1.15)]); }
    for (var y = 0; y < Sz; y++) for (var x = 0; x < Sz; x++) {
      var gx = 0, gy = 0, h = 0, o = (y * Sz + x) * 4;
      W.forEach(function (w) { var p = (w[0] * x + w[1] * y) / Sz * 6.2832 + w[2], s = Math.sin(p); h += s * w[3]; var c = Math.cos(p) * w[3] * (1 + 0.6 * s); gx += c * w[0]; gy += c * w[1]; });
      d[o] = clamp(128 - gx * 7, 0, 255); d[o + 1] = clamp(128 - gy * 7, 0, 255); d[o + 2] = 255; d[o + 3] = clamp(128 + h * 50, 0, 255);
    }
    var t = new THREE.DataTexture(d, Sz, Sz, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  }

  // ---------- wind: ENOCH_FEATURES.getWindAt if present, else 12 rim portals (3 per cardinal side) + zonal bands ----------
  var PORT = [];
  (function () { for (var q = 0; q < 4; q++) for (var j = -1; j <= 1; j++) { var a = (q * 90 + j * 24) * DEG; PORT.push({ a: a, x: R * Math.sin(a), z: R * Math.cos(a), s: [1.0, 0.7, 1.15][j + 1] * (q % 2 ? 0.9 : 1.1), ph: q * 1.7 + j * 0.9, tw: j * 0.55 }); } })();
  function windBuiltin(x, z, date) { // m/s, disc x/z components
    var r = Math.hypot(x, z) || 1e-6, lat = 90 - r / R * 180, ex = z / r, ez = -x / r; // ex,ez: eastward unit vector (increasing lon)
    var al = Math.abs(lat), sg = lat >= 0 ? 1 : -1;
    var zon = -7 * Math.exp(-Math.pow(al / 16, 2)) + 13 * Math.exp(-Math.pow((al - 45) / 12, 2)) - 4 * Math.exp(-Math.pow((al - 75) / 8, 2));
    var mer = -3 * Math.sin(al / 30 * Math.PI) * (al < 30 ? 1 : 0) * sg; // trades converge to the sun's ring (equatorward)
    var u = ex * zon + (x / r) * mer, v = ez * zon + (z / r) * mer;
    var yr = date ? (date.getTime() / 864e5) / 365.25 * 6.2832 : 0;
    for (var i = 0; i < PORT.length; i++) {
      var p = PORT[i], dx = x - p.x, dz = z - p.z, dd = Math.hypot(dx, dz) + 1e-6, k = p.s * (0.75 + 0.35 * Math.sin(yr + p.ph)) * 9 * Math.exp(-dd / 2.6);
      var ix = -p.x / R, iz = -p.z / R, c = Math.cos(p.tw), s = Math.sin(p.tw); // inward jet, twisted
      u += k * (ix * c - iz * s); v += k * (ix * s + iz * c);
    }
    return [u, v];
  }
  function windAt(x, z, date) {
    var F = window.ENOCH_FEATURES;
    if (F && typeof F.getWindAt === "function") {
      try { var w = F.getWindAt(x, z, date); if (w) { if (w.length === 2) return [+w[0], +w[1]]; if (w.u != null) return [+w.u, +(w.v != null ? w.v : w.z)]; if (w.x != null) return [+w.x, +w.z]; } } catch (e) { /* fall back */ }
    }
    return windBuiltin(x, z, date);
  }
  var FS = 64, FDATA = new Float32Array(FS * FS * 2), FTEX = null, fLast = -1e18;
  function buildFlow(date) {
    var d8 = FTEX ? FTEX.image.data : new Uint8Array(FS * FS * 4);
    for (var y = 0; y < FS; y++) for (var x = 0; x < FS; x++) {
      var px = ((x + 0.5) / FS - 0.5) * 20, pz = ((y + 0.5) / FS - 0.5) * 20, w = windAt(px, pz, date), i = y * FS + x;
      var fx = clamp(w[0] / 30, -1, 1), fz = clamp(w[1] / 30, -1, 1); FDATA[i * 2] = fx; FDATA[i * 2 + 1] = fz;
      d8[i * 4] = Math.round((fx * 0.5 + 0.5) * 255); d8[i * 4 + 1] = Math.round((fz * 0.5 + 0.5) * 255); d8[i * 4 + 2] = 0; d8[i * 4 + 3] = 255;
    }
    if (!FTEX) { FTEX = new THREE.DataTexture(d8, FS, FS, THREE.RGBAFormat); FTEX.magFilter = FTEX.minFilter = THREE.LinearFilter; FTEX.wrapS = FTEX.wrapT = THREE.ClampToEdgeWrapping; }
    FTEX.needsUpdate = true;
    for (var j = 0; j < FS * FS * 2; j++) FDATA[j] = (Math.round((FDATA[j] * 0.5 + 0.5) * 255) / 255) * 2 - 1; // match the 8-bit GPU copy
  }
  function fSamp(px, pz) { // CPU twin of texture2D(uESF, p * 0.05 + 0.5)
    var u = (px * 0.05 + 0.5) * FS - 0.5, v = (pz * 0.05 + 0.5) * FS - 0.5, xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
    function g(X, Y, c) { X = clamp(X, 0, FS - 1); Y = clamp(Y, 0, FS - 1); return FDATA[(Y * FS + X) * 2 + c]; }
    var o = [0, 0]; for (var c = 0; c < 2; c++) o[c] = (g(xi, yi, c) * (1 - fx) + g(xi + 1, yi, c) * fx) * (1 - fy) + (g(xi, yi + 1, c) * (1 - fx) + g(xi + 1, yi + 1, c) * fx) * fy;
    return o;
  }

  // ---------- shared uniforms ----------
  var U = {
    uESAnc: { value: new THREE.Vector2() }, uESSun: { value: new THREE.Vector3(0, 3, 5) }, uESMoon: { value: new THREE.Vector3(0, 3, 5) },
    uESN: { value: null }, uESF: { value: null }, uESWv: { value: null }, uESPh: { value: new THREE.Vector4(0, 0.5, 0, 1) }, uESOff: { value: new THREE.Vector4() },
    uESCov: { value: 0.5 }, uESOn: { value: new THREE.Vector4(1, 1, 1, 0) }, uESOn2: { value: new THREE.Vector4(1, 1, 0, 0) },
    uESSeason: { value: 0 }, uESTide: { value: new THREE.Vector4() }, uESHaze: { value: new THREE.Vector4(0.6, 0.7, 0.85, 0) }, uESHaze2: { value: new THREE.Vector4(0.4, 0.3, 0.2, 30000) },
    uESSunC: { value: new THREE.Vector3() }, uESWO: { value: new THREE.Vector2() }, uESWT: { value: 0 }, uESMob: { value: 0 }, uEST: { value: 0 }
  };

  // ---------- GLSL shared by the disc chunk and the cloud layers ----------
  var G_PARS = [
    "uniform vec2 uESAnc, uESWO; uniform vec3 uESSun, uESMoon, uESSunC; uniform sampler2D uESN, uESF, uESWv; uniform vec4 uESPh, uESOff, uESOn, uESOn2, uESTide, uESHaze, uESHaze2;",
    "uniform float uESCov, uESSeason, uESWT, uESMob, uEST;",
    "float esEl(vec2 p) { return max(-34.0, (1.0 - pow(distance(p, uESSun.xz) / 3.75, 4.0)) * 90.0); }",
    "vec3 esSunDir(vec2 p) { vec2 h = uESSun.xz - p; float d = length(h); float el = radians(esEl(p)); vec2 hd = d > 1e-6 ? h / d : vec2(0.0, 1.0); return vec3(hd.x * cos(el), sin(el), hd.y * cos(el)); }",
    "float esDay(float el) { return pow(smoothstep(-18.0, 8.0, el), 2.6); }",
    "vec2 esFbm(vec2 q, float det) {",
    "  float a = texture2D(uESN, q * 0.385).r; vec2 w = vec2(texture2D(uESN, q * 0.9 + 0.31).a, texture2D(uESN, q * 0.9 + 0.67).r) - 0.5;",
    "  float b = 1.0 - texture2D(uESN, q * 1.85 + w * 0.9).g;",
    "  float c = det > 0.01 ? texture2D(uESN, q * 15.0 + b * 0.2).g : 0.5;",
    "  float s = texture2D(uESN, q * 0.23 + 0.5).b;",
    "  return vec2(a * 0.56 + b * 0.44 + (c - 0.5) * 0.4 * det, s); }",
    "vec2 esZone(vec2 p) { float rr = length(p), rs = length(uESSun.xz), lat = 90.0 - rr * 18.0;",
    "  float itcz = exp(-pow((rr - rs) / 0.45, 2.0)), sub = exp(-pow((abs(rr - rs) - 1.75) / 0.55, 2.0)), mid = exp(-pow((abs(lat) - 52.0) / 10.0, 2.0));",
    "  return vec2(0.11 * itcz - 0.11 * sub + 0.09 * mid, clamp(itcz * 1.25 + mid * 0.85, 0.0, 1.0)); }",
    "vec2 esCloud(vec2 p, float det) {",
    "  vec2 f = texture2D(uESF, p * 0.05 + 0.5).xy * 2.0 - 1.0;",
    "  vec2 n = mix(esFbm(p - f * uESPh.x * 1.2 + uESOff.xy, det), esFbm(p - f * uESPh.y * 1.2 + uESOff.zw, det), uESPh.z);",
    "  n = 0.5 + (n - 0.5) * uESPh.w; vec2 z = esZone(p);",
    "  float st = smoothstep(0.6, 0.8, n.y) * z.y;",
    "  float d = smoothstep(uESCov - 0.1, uESCov + 0.3, n.x + z.x + st * 0.22); d = d * d * (1.6 - 0.6 * d);",
    "  d = max(d, st * smoothstep(0.3, 0.55, n.x));",
    "  return vec2(d * (1.0 - smoothstep(9.75, 9.99, length(p))), st); }",
    "float esCirrus(vec2 p) {",
    "  vec2 f = texture2D(uESF, p * 0.05 + 0.5).xy * 2.0 - 1.0; vec2 z = esZone(p);",
    "  vec2 qa = p - f * uESPh.x * 1.5 + uESOff.yx, qb = p - f * uESPh.y * 1.5 + uESOff.wz; mat2 m = mat2(0.82, 0.57, -0.57, 0.82);",
    "  qa = m * qa; qb = m * qb;",
    "  vec2 wa = vec2(texture2D(uESN, qa * 0.7).r, texture2D(uESN, qa * 0.7 + 0.5).g) - 0.5, wb = vec2(texture2D(uESN, qb * 0.7).r, texture2D(uESN, qb * 0.7 + 0.5).g) - 0.5;",
    "  float c = mix(texture2D(uESN, vec2(qa.x * 0.8, qa.y * 2.4) + wa * 0.8).a, texture2D(uESN, vec2(qb.x * 0.8, qb.y * 2.4) + wb * 0.8).a, uESPh.z);",
    "  c = 0.5 + (c - 0.5) * uESPh.w;",
    "  return smoothstep(0.6, 0.92, c) * clamp(0.45 + 3.0 * max(z.x, 0.0) + z.y * 0.4, 0.0, 1.0) * (1.0 - smoothstep(9.7, 9.99, length(p))); }",
    "vec3 esHazeCol(vec3 vd) { float sg = max(dot(vd, uESSunC), 0.0); return uESHaze.rgb + uESHaze2.rgb * (pow(sg, 6.0) * 0.8 + pow(sg, 48.0) * 1.2); }",
    "vec3 esHaze(vec3 col, vec3 wp) { if (uESHaze.w < 0.001) return col; vec3 dv = wp - cameraPosition; float dl = length(dv); float dm = dl * 2001500.0;",
    "  float hk = exp(-max(wp.y, 0.0) * 2001500.0 / 9000.0) * 0.6 + 0.4;", // thinner haze aloft
    "  float f = (1.0 - exp(-dm / uESHaze2.w * hk)) * uESHaze.w; return mix(col, esHazeCol(dv / max(dl, 1e-12)), f); }"
  ].join("\n");

  // ---------- disc chunk: snow, climate tint, tide colour, cloud shadows, ocean glint (before lighting) + haze (at output) ----------
  var D_SURF = [
    "{ vec2 pA = vESW.xz + uESAnc; float rr = length(pA); float lat = 90.0 - rr * 18.0, al = abs(lat); float hM = vESW.y * 2001500.0;",
    "  vec3 c0 = max(diffuseColor.rgb, 0.0); vec3 cs = sqrt(c0); float lum = dot(c0, vec3(0.299, 0.587, 0.114));",
    "  float wt = smoothstep(0.03, 0.09, cs.b - max(cs.r, cs.g)) * (1.0 - smoothstep(0.45, 0.6, dot(cs, vec3(0.333))));",
    "  wt = max(wt, (1.0 - smoothstep(0.035, 0.07, lum)) * step(hM, 2.0) * step(0.0001, cs.b - cs.r * 0.8));", // dark imagery at sea level (deep ocean)
    "  float dCam = distance(vESW, cameraPosition) * 2001500.0; float det = 1.0 - smoothstep(25000.0, 250000.0, dCam);",
    "  float el = esEl(pA); float dayK = esDay(el);",
    // snow: snow line by latitude ring and elevation, driven by the date (uESSeason +1 = northern mid-winter)
    "  if (uESOn.z > 0.5) { float w = uESSeason * sign(lat);",
    "    float hp = mix(4900.0, 5600.0, smoothstep(0.0, 25.0, al)); hp = mix(hp, 2900.0, smoothstep(25.0, 45.0, al)); hp = mix(hp, 1500.0, smoothstep(45.0, 60.0, al)); hp = mix(hp, 500.0, smoothstep(60.0, 70.0, al)); hp = mix(hp, -300.0, smoothstep(70.0, 80.0, al));",
    "    float line = hp - 3000.0 * smoothstep(15.0, 50.0, al) * max(w, 0.0) + 700.0 * smoothstep(20.0, 60.0, al) * max(-w, 0.0);",
    "    float sn = texture2D(uESN, pA * 9.0).r + (texture2D(uESN, pA * 70.0).g - 0.5) * 0.5 * det; line += (sn - 0.5) * 900.0;",
    "    float veg = smoothstep(0.0, 0.05, c0.g - max(c0.r, c0.b) * 0.95) * (1.0 - smoothstep(0.08, 0.2, lum));",
    "    float sk = smoothstep(line - 150.0, line + 450.0, hM) * (1.0 - wt) * mix(1.0, 0.55, veg);",
    "    vec3 snc = vec3(0.80, 0.84, 0.90) * (0.82 + 0.5 * clamp(lum * 2.0, 0.0, 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, snc, sk * 0.92); }",
    // climate zones following the Sun circuit
    "  if (uESOn.w > 0.5) { vec3 c = diffuseColor.rgb; float veg = smoothstep(0.0, 0.05, c.g - max(c.r, c.b) * 0.9) * (1.0 - wt);",
    "    float w = uESSeason * sign(lat); float trop = 1.0 - smoothstep(14.0, 30.0, al); float wet = exp(-pow((rr - length(uESSun.xz)) / 1.1, 2.0));",
    "    float gr = mix(-w * smoothstep(25.0, 55.0, al), wet * 1.6 - 0.55, trop);",
    "    vec3 green = c * vec3(0.82, 1.14, 0.78); vec3 brown = vec3(dot(c, vec3(0.45, 0.4, 0.15))) * vec3(1.22, 1.0, 0.62);",
    "    float arid = (1.0 - wt) * (1.0 - veg) * smoothstep(0.12, 0.3, lum) * max(-gr, 0.0);",
    "    diffuseColor.rgb = mix(c, gr > 0.0 ? green : brown, clamp(abs(gr), 0.0, 1.0) * 0.4 * veg); diffuseColor.rgb *= 1.0 + arid * vec3(0.12, 0.06, -0.04); }",
    // tides following the Moon: shallows lighten at low water, the coastal strand darkens (wet) and floods at high water
    "  if (uESOn2.x > 0.5) { float a = atan(pA.x, pA.y); float td = (cos(2.0 * (a - uESTide.x)) + 0.46 * cos(2.0 * (a - uESTide.y))) / 1.46 * uESTide.z;",
    "    float nw = wt;",
    "    #ifdef USE_MAP",
    "    vec2 du = fwidth(vUv) * 2.5; vec3 n1 = sqrt(max(texture2D(map, vUv + vec2(du.x, 0.0)).rgb, 0.0)), n2 = sqrt(max(texture2D(map, vUv - vec2(du.x, 0.0)).rgb, 0.0)), n3 = sqrt(max(texture2D(map, vUv + vec2(0.0, du.y)).rgb, 0.0)), n4 = sqrt(max(texture2D(map, vUv - vec2(0.0, du.y)).rgb, 0.0));",
    "    vec4 nb = vec4(n1.b - max(n1.r, n1.g), n2.b - max(n2.r, n2.g), n3.b - max(n3.r, n3.g), n4.b - max(n4.r, n4.g)); nw = smoothstep(0.03, 0.09, max(max(nb.x, nb.y), max(nb.z, nb.w)));",
    "    #endif",
    "    float strand = (1.0 - wt) * nw * (1.0 - smoothstep(4.0, 25.0, hM));",
    "    float shal = wt * smoothstep(0.03, 0.12, lum);",
    "    vec3 c = diffuseColor.rgb;",
    "    c = mix(c, c * vec3(1.25, 1.18, 1.02) + vec3(0.03, 0.028, 0.018), shal * max(-td, 0.0) * 0.85);",
    "    c = mix(c, c * vec3(0.72, 0.86, 1.0), shal * max(td, 0.0) * 0.7);",
    "    c = mix(c, mix(c * 0.62, vec3(0.05, 0.09, 0.11), max(td, 0.0) * 0.6), strand * (0.35 + 0.65 * max(td, 0.0)));",
    "    diffuseColor.rgb = c; }",
    // cloud shadows on the ground, cast along the sun direction from the 2.6 km deck
    "  float shK = 1.0; if (uESOn.x > 0.5 && dayK > 0.002) { vec3 L = esSunDir(pA); vec2 sp = pA + L.xz / max(L.y, 0.2) * 0.0013;",
    "    shK = 1.0 - 0.62 * smoothstep(0.08, 0.75, esCloud(sp, uESMob > 0.5 ? 0.0 : det).x); diffuseColor.rgb *= shK; }",
    // ocean: sun glint following the sun, animated normal-mapped waves close up, fresnel sky reflection
    "  if (uESOn.y > 0.5 && wt > 0.01) {",
    "    vec3 V = normalize(cameraPosition - vESW); vec3 L = esSunDir(pA);",
    "    float cl = 1.0 - smoothstep(800.0, 30000.0, dCam);",
    "    vec3 N = vec3(0.0, 1.0, 0.0);",
    "    if (cl > 0.001) { vec2 wp = vESW.xz + uESWO; vec4 wa = texture2D(uESWv, wp / 0.00005 + vec2(uESWT * 0.021, uESWT * 0.009)), wb = texture2D(uESWv, wp / 0.00025 - vec2(uESWT * 0.004, uESWT * 0.0075));",
    "      vec2 g = (wa.xy - 0.5) * 0.9 + (wb.xy - 0.5) * 1.3; N = normalize(vec3(g.x * cl, 1.0, g.y * cl)); }",
    "    vec3 H = normalize(L + V); float nh = max(dot(N, H), 1e-4), nv = max(dot(N, V), 0.02), nl = dot(N, L);",
    "    float m = mix(0.2, mix(0.12, 0.05, cl), smoothstep(400000.0, 40000.0, dCam)); float m2 = m * m; float t2 = (1.0 - nh * nh) / (nh * nh);",
    "    float Dm = exp(-t2 / m2) / (3.14159 * m2 * nh * nh * nh * nh);",
    "    float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);",
    "    float vis = smoothstep(-0.02, 0.06, L.y) * dayK * shK;",
    "    float spec = Dm * (0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0)) / (4.0 * nv) * max(nl, 0.0);",
    "    vec3 sunC = mix(vec3(1.0, 0.42, 0.15), vec3(1.0, 0.96, 0.9), smoothstep(0.0, 25.0, el));",
    "    totalEmissiveRadiance += wt * (sunC * min(spec, 60.0) * 0.55 * vis + uESHaze.rgb * F * 0.55 * dayK * (0.4 + 0.6 * shK) );",
    "  }",
    "}"
  ].join("\n");
  var D_OUT = "\nif (uESOn2.y > 0.5) outgoingLight = esHaze(outgoingLight, vESW);\n";

  function onDiscMaterial(material) {
    if (!material || material.userData.esDone) return material;
    material.userData.esDone = true;
    var orig = material.onBeforeCompile, origKey = material.customProgramCacheKey;
    material.onBeforeCompile = function (sh, rd) {
      if (orig) orig.call(this, sh, rd);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "varying vec3 vESW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvESW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      var f = sh.fragmentShader;
      f = "varying vec3 vESW;\n" + G_PARS + "\n" + f;
      f = f.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + D_SURF);
      f = f.replace("#include <output_fragment>", D_OUT + "#include <output_fragment>");
      sh.fragmentShader = f;
    };
    material.customProgramCacheKey = function () { return (origKey ? origKey.call(this) : (orig ? orig.toString() : "")) + "|ENOCH_SURFACE1"; };
    if (material.extensions) material.extensions.derivatives = true;
    material.needsUpdate = true;
    return material;
  }

  // ---------- cloud layers ----------
  var CL = { lo: null, hi: null };
  function cloudMat(high) {
    return new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vESW;\nvoid main(){ vec4 w = modelMatrix * vec4(position, 1.0); vESW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nvarying vec3 vESW;\n" + G_PARS + "\n" + (high ? [
        "void main(){\n#include <logdepthbuf_fragment>",
        " vec2 pA = vESW.xz + uESAnc; float D = esCirrus(pA); if (D < 0.01) discard;",
        " float el = esEl(pA); float day = pow(smoothstep(-22.0, 6.0, el), 2.2);",
        " vec3 sunC = mix(vec3(1.0, 0.62, 0.42), vec3(1.0, 0.98, 0.96), smoothstep(-4.0, 8.0, el));",
        " vec3 col = mix(vec3(0.006, 0.009, 0.016), sunC * 0.9 + vec3(0.08, 0.1, 0.14), day);",
        " float a = D * 0.32; col = esHaze(col, vESW);",
        " gl_FragColor = vec4(col, a);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}"
      ] : [
        "void main(){\n#include <logdepthbuf_fragment>",
        " vec2 pA = vESW.xz + uESAnc; float dCam = distance(vESW, cameraPosition) * 2001500.0; float det = uESMob > 0.5 ? 1.0 - smoothstep(8000.0, 60000.0, dCam) : 1.0 - smoothstep(20000.0, 200000.0, dCam);",
        " vec2 cd = esCloud(pA, det); float D = cd.x, St = cd.y; if (D < 0.006) discard;",
        " vec3 L = esSunDir(pA); float el = esEl(pA); float day = pow(smoothstep(-20.0, 7.0, el), 2.4);",
        " float Ds = D; if (uESMob < 0.5) Ds = esCloud(pA + normalize(L.xz + 1e-6) * 0.012, det * 0.5).x;",
        " float lit = clamp(1.0 - max(Ds - D, -0.3) * 1.5, 0.3, 1.15);",
        " float thick = clamp(D * 1.15 + St * 0.9, 0.0, 1.0); bool below = cameraPosition.y < vESW.y;",
        " vec3 sunC = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.97, 0.93), smoothstep(-1.0, 20.0, el));",
        " vec3 sky = vec3(0.30, 0.38, 0.52);",
        " vec3 top = sunC * (0.5 + 0.3 * D + 0.32 * lit) * (1.0 - 0.18 * St * (1.0 - lit)) + sky * 0.16;",
        " vec3 bot = sunC * mix(0.62, 0.11, thick) * (0.65 + 0.35 * lit) + sky * mix(0.32, 0.08, thick);",
        " vec3 col = below ? bot : top;",
        " col = mix(vec3(0.005, 0.007, 0.013) * (1.0 + thick), col, day);",
        " float a = (1.0 - exp(-D * (below ? 3.6 : 2.8))) / (1.0 - exp(below ? -3.6 : -2.8));",
        " col = esHaze(col, vESW);",
        " gl_FragColor = vec4(col, a);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}"
      ]).join("\n")
    });
  }

  // ---------- sky effects around the viewer: sunrise/sunset glow, glare, 22 deg halo + sun dogs, rainbow ----------
  var SKY = null, SKYU = { uSD: { value: new THREE.Vector3(0, 1, 0) }, uP1: { value: new THREE.Vector3() }, uP2: { value: new THREE.Vector3() }, uK: { value: new THREE.Vector4() }, uK2: { value: new THREE.Vector4() }, uSC: { value: new THREE.Vector3(1, 1, 1) } };
  function buildSky() {
    var m = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, SKYU, { uESN: U.uESN, uEST: U.uEST }), transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vD;\nvoid main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: [
        "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform vec3 uSD, uP1, uP2, uSC; uniform vec4 uK, uK2; uniform sampler2D uESN; uniform float uEST; varying vec3 vD;",
        "float g(float x, float c, float w) { float t = (x - c) / w; return exp(-t * t); }",
        "void main(){\n#include <logdepthbuf_fragment>",
        " vec3 d = normalize(vD); float cs = clamp(dot(d, uSD), -1.0, 1.0); float ang = degrees(acos(cs)); vec3 col = vec3(0.0);",
        " float up = smoothstep(-0.03, 0.02, d.y);",
        // sunrise / sunset: warm band along the horizon, strongest toward the sun; pink anti-twilight arch opposite
        " vec2 dh = normalize(d.xz + 1e-6), sh = normalize(uSD.xz + 1e-6); float az = dot(dh, sh);",
        " float hz = exp(-max(d.y, 0.0) * 9.0) * up;",
        " col += vec3(1.0, 0.36, 0.1) * hz * (0.12 + 0.88 * pow(max(az, 0.0), 2.5)) * uK.x * 0.55;",
        " col += vec3(1.0, 0.62, 0.3) * exp(-max(d.y, 0.0) * 3.0) * up * pow(max(az, 0.0), 4.0) * uK.x * 0.22;",
        " col += vec3(0.55, 0.3, 0.42) * g(d.y, 0.07, 0.06) * pow(max(-az, 0.0), 1.5) * uK.x * 0.22;",
        // sun glare / halo (aureole), dimmed through cloud (uK.w)
        " col += uSC * (exp(-ang * 1.1) * 2.2 + exp(-ang * 0.2) * 0.12 + exp(-ang * 0.04) * 0.03) * uK.y * up;",
        // 22 deg halo (red inner edge) and parhelia at the sun's elevation, in high cloud
        " if (uK.z > 0.001) { vec3 hc = vec3(g(ang, 21.8, 0.55), g(ang, 22.3, 0.8), g(ang, 22.9, 1.2)); float hv = 0.6 + 0.4 * texture2D(uESN, vec2(atan(d.x, d.z) * 0.6, d.y * 3.0) + uEST * 0.002).a;",
        "   col += (hc * 0.16 + vec3(0.03) * smoothstep(22.0, 30.0, ang) * exp(-(ang - 22.0) * 0.12)) * hv * uK.z;",
        "   for (int i = 0; i < 2; i++) { vec3 P = i == 0 ? uP1 : uP2; float a2 = degrees(acos(clamp(dot(d, P), -1.0, 1.0)));",
        "     float dy = (d.y - P.y) * 57.3; vec3 sd = vec3(d.x - P.x, 0.0, d.z - P.z); float dxs = dot(sd, normalize(vec3(P.x - uSD.x, 0.0, P.z - uSD.z))) * 57.3;",
        "     float core = exp(-dy * dy / 0.5) * exp(-dxs * dxs / (dxs < 0.0 ? 0.45 : 2.2));",
        "     vec3 pc = dxs < -0.2 ? vec3(1.0, 0.35, 0.12) : dxs < 0.4 ? vec3(1.0, 0.85, 0.45) : vec3(0.75, 0.85, 1.0);",
        "     float tail = exp(-dy * dy / 0.35) * exp(-max(dxs, 0.0) / 5.0) * step(0.0, dxs) * 0.25;",
        "     col += (pc * core * 1.6 + vec3(0.9, 0.93, 1.0) * tail) * uK.z; } }",
        // rainbow: antisolar point, primary 40.6-42.4 deg (red outside), secondary 50-53.5 deg (reversed), bright inside, Alexander band left dark
        " if (uK2.x > 0.001) { float ar = degrees(acos(clamp(-cs, -1.0, 1.0)));",
        "   vec3 p1 = vec3(g(ar, 42.1, 0.55), g(ar, 41.4, 0.55) * 0.9, g(ar, 40.7, 0.6)) + vec3(0.55, 0.2, 0.75) * g(ar, 40.1, 0.4) * 0.35;",
        "   vec3 p2 = vec3(g(ar, 50.6, 0.8), g(ar, 51.5, 0.8) * 0.9, g(ar, 52.6, 0.9)) * 0.35;",
        "   vec3 ins = vec3(0.10, 0.10, 0.11) * smoothstep(41.5, 25.0, ar) * smoothstep(5.0, 30.0, ar);",
        "   float patch = smoothstep(0.32, 0.62, texture2D(uESN, vec2(atan(d.x, d.z) * 0.35 + 0.17, 0.33)).r) * smoothstep(0.0, 0.05, d.y) * (1.0 - smoothstep(0.5, 0.9, d.y));",
        "   col += (p1 * 0.38 + p2 + ins) * patch * uK2.x; }",
        " gl_FragColor = vec4(col, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}"
      ].join("\n")
    });
    SKY = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), m);
    SKY.frustumCulled = false; SKY.renderOrder = 60; SKY.visible = false;
  }

  // ---------- aurora: animated curtains on the oval near the centre (~67 N) and near the rim (~67 S) ----------
  var AUR = [], AURU = { uT: { value: 0 }, uAnc: U.uESAnc, uSun: U.uESSun, uK: { value: new THREE.Vector2(1, 1) }, uESN: U.uESN };
  function buildAurora(mob) {
    var mat = new THREE.ShaderMaterial({
      uniforms: AURU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec3 aA; uniform float uT; uniform vec2 uAnc; varying vec3 vA; varying vec3 vW;\n" +
        "void main(){ vec3 p = position; float th = aA.x; float wob = sin(th * 23.0 + uT * 0.11 + aA.z * 3.0) * 0.012 + sin(th * 61.0 - uT * 0.23) * 0.004; vec2 rd = normalize(p.xz + 1e-6); p.xz += rd * wob;\n" +
        " vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vA = aA; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uT; uniform vec2 uAnc; uniform vec3 uSun; uniform vec2 uK; uniform sampler2D uESN; varying vec3 vA; varying vec3 vW;\n" +
        "void main(){\n#include <logdepthbuf_fragment>\n vec2 pA = vW.xz + uAnc; float el = max(-34.0, (1.0 - pow(distance(pA, uSun.xz) / 3.75, 4.0)) * 90.0); float dark = smoothstep(-6.0, -15.0, el);\n" +
        " float h = vA.y; float th = vA.x; float ring = vA.z;\n" +
        " float rays = texture2D(uESN, vec2(th * 9.0 + uT * 0.004, ring * 0.37)).r; rays = pow(clamp(rays * 1.25 - 0.1, 0.0, 1.0), 2.2) + 0.35 * pow(texture2D(uESN, vec2(th * 41.0 - uT * 0.02, ring * 0.61 + h * 0.08)).g, 3.0);\n" +
        " float act = smoothstep(0.35, 0.75, texture2D(uESN, vec2(th * 1.3 + uT * 0.0006, ring * 0.11 + uT * 0.0002)).b) * 0.85 + 0.15;\n" +
        " float vert = smoothstep(0.0, 0.06, h) * exp(-h * 2.6);\n" +
        " vec3 col = mix(vec3(0.15, 1.0, 0.42), vec3(0.85, 0.16, 0.42), smoothstep(0.35, 0.95, h)) + vec3(0.6, 0.15, 0.55) * exp(-h * 40.0) * 0.4;\n" +
        " float k = (ring < 0.5 ? uK.x : uK.y) * dark * act * rays * vert;\n" +
        " gl_FragColor = vec4(col * k * 1.7, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}"
    });
    var AUR_BAND = new THREE.ShaderMaterial({ uniforms: AURU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec3 aA; varying vec3 vA; varying vec3 vW;\nvoid main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vA = aA; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uT; uniform vec2 uAnc; uniform vec3 uSun; uniform vec2 uK; uniform sampler2D uESN; varying vec3 vA; varying vec3 vW;\n" +
        "void main(){\n#include <logdepthbuf_fragment>\n vec2 pA = vW.xz + uAnc; float el = max(-34.0, (1.0 - pow(distance(pA, uSun.xz) / 3.75, 4.0)) * 90.0); float dark = smoothstep(-6.0, -15.0, el);\n" +
        " float th = vA.x, v = vA.y, ring = vA.z; float sw = texture2D(uESN, vec2(th * 2.0 + uT * 0.0008, ring)).r - 0.5; float vv = v + sw * 1.2;\n" +
        " float prof = exp(-vv * vv * 9.0) * (0.55 + 0.45 * texture2D(uESN, vec2(th * 14.0 + uT * 0.003, v * 0.2 + ring)).g) + 0.5 * exp(-pow((vv + 0.45) * 7.0, 2.0)) * texture2D(uESN, vec2(th * 30.0 - uT * 0.01, ring * 0.5)).r;\n" +
        " float act = smoothstep(0.4, 0.85, texture2D(uESN, vec2(th * 1.3 + uT * 0.0006, ring * 0.11 + uT * 0.0002)).b) * 0.9 + 0.1;\n" +
        " float up = smoothstep(0.0, 0.002, cameraPosition.y - vW.y);\n" +
        " float k = (ring < 0.5 ? uK.x : uK.y) * dark * act * prof * up;\n" +
        " gl_FragColor = vec4(vec3(0.16, 1.0, 0.45) * k * 0.2 + vec3(0.6, 0.12, 0.35) * k * 0.03, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}" });
    [[(90 - 67) / 180 * R, 0], [(90 + 67) / 180 * R, 1]].forEach(function (rg) {
      var N = mob ? 220 : 420, curt = 3, pos = [], at = [], idx = [], r0 = rg[0], ring = rg[1], rnd = rng(9 + ring);
      var ph = [rnd() * 6, rnd() * 6, rnd() * 6];
      for (var c = 0; c < curt; c++) {
        var base = pos.length / 3, off = (c - 1) * 0.05 * (ring ? 1.5 : 1), lo = (95 + 10 * c) * 1000 * MU, hi = (260 + 60 * c) * 1000 * MU;
        for (var i = 0; i <= N; i++) {
          var th = i / N * Math.PI * 2, rr = r0 + off + 0.09 * Math.sin(th * 3 + ph[c]) + 0.05 * Math.sin(th * 7 + ph[c] * 2) + 0.025 * Math.sin(th * 17 + c);
          var x = rr * Math.sin(th), z = rr * Math.cos(th);
          pos.push(x, lo, z, x, hi, z); at.push(th / 6.2832 + c * 0.31, 0, ring + c * 0.17, th / 6.2832 + c * 0.31, 1, ring + c * 0.17);
          if (i < N) { var a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
      }
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aA", new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx);
      var ms = new THREE.Mesh(g, mat); ms.frustumCulled = false; ms.renderOrder = 55; ms.userData.ring = ring; AUR.push(ms);
      // the oval seen from above: a diffuse glowing band at ~110 km under the curtains
      var bp = [], ba = [], bi = [], NB = N;
      for (var j = 0; j <= NB; j++) {
        var t2 = j / NB * Math.PI * 2, rm = r0 + 0.09 * Math.sin(t2 * 3 + ph[1]) + 0.05 * Math.sin(t2 * 7 + ph[1] * 2) + 0.025 * Math.sin(t2 * 17 + 1);
        for (var q = -1; q <= 1; q++) { var rq = rm + q * 0.11 * (ring ? 1.4 : 1); bp.push(rq * Math.sin(t2), 110000 * MU, rq * Math.cos(t2)); ba.push(t2 / 6.2832 + 0.31, q, ring + 0.17); }
        if (j < NB) { var b0 = j * 3; for (var q2 = 0; q2 < 2; q2++) { var a0 = b0 + q2; bi.push(a0, a0 + 3, a0 + 1, a0 + 1, a0 + 3, a0 + 4); } }
      }
      var bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute("aA", new THREE.Float32BufferAttribute(ba, 3)); bg.setIndex(bi);
      var bm = new THREE.Mesh(bg, AUR_BAND); bm.frustumCulled = false; bm.renderOrder = 54; AUR.push(bm);
    });
    // fix: ring flag in the shader is aA.z < 0.5 for the north oval (z = 0..0.34), >= 1 for the rim oval
  }

  // ---------- trees and bushes: instanced impostor cards (CC0 Poly Haven scans in veg_atlas.webp), only on vegetated land ----------
  var TR = { mesh: null, geo: null, U: { uT: { value: 0 }, uMap: { value: null }, uSun: U.uESSun, uAnc: U.uESAnc, uESHaze: U.uESHaze, uESHaze2: U.uESHaze2, uESSunC: U.uESSunC }, last: null, tiles: {}, cap: 6000, n: 0 };
  var TILE_BASE = "https://rebelvue.github.io/enoch-tiles/imagery/";
  function vegTile(L, tx, ty) { // vegetation classification from the map's own imagery (Sentinel-2 cloudless, EOX)
    var k = L + "/" + ty + "/" + tx; if (TR.tiles[k]) return TR.tiles[k];
    var o = TR.tiles[k] = { ok: false, d: null };
    var im = new Image(); im.crossOrigin = "anonymous";
    im.onload = function () { try { var c = document.createElement("canvas"); c.width = c.height = 128; var x = c.getContext("2d"); x.drawImage(im, 0, 0, 128, 128); o.d = x.getImageData(0, 0, 128, 128).data; o.ok = true; TR.last = null; } catch (e) { o.ok = false; } };
    im.src = TILE_BASE + k + ".webp";
    return o;
  }
  function vegAt(ax, az) { // 0..1 vegetated, -1 unknown
    var L = 7, n = 1 << L, u = (ax / R + 1) / 2, v = (az / R + 1) / 2, tx = Math.floor(u * n), ty = Math.floor(v * n);
    if (tx < 0 || ty < 0 || tx >= n || ty >= n) return 0;
    var t = vegTile(L, tx, ty); if (!t.ok) return -1;
    var px = Math.floor((u * n - tx) * 128), py = Math.floor((v * n - ty) * 128), i = (py * 128 + px) * 4, r = t.d[i] / 255, g = t.d[i + 1] / 255, b = t.d[i + 2] / 255;
    var lum = 0.3 * r + 0.59 * g + 0.11 * b, gr = g - Math.max(r, b) * 0.92;
    if (b > g && b > r) return 0; // water
    return clamp(gr * 14, 0, 1) * (1 - smooth(0.28, 0.45, lum)) * smooth(0.03, 0.07, lum + 0.04);
  }
  function buildTrees(mob) {
    TR.cap = mob ? 2200 : 6000;
    var g = new THREE.InstancedBufferGeometry(); var pg = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    g.index = pg.index; g.attributes.position = pg.attributes.position;
    g.setAttribute("aP", new THREE.InstancedBufferAttribute(new Float32Array(TR.cap * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aK", new THREE.InstancedBufferAttribute(new Float32Array(TR.cap * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0; TR.geo = g;
    var mat = new THREE.ShaderMaterial({ uniforms: TR.U, side: THREE.DoubleSide,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec3 aP; attribute vec2 aK; uniform float uT; varying vec2 vU; varying float vK, vSh; varying vec3 vW;\n" +
        "void main(){ vec3 base = (modelMatrix * vec4(aP, 1.0)).xyz; float s = aK.x; vec3 vd = normalize(vec3(cameraPosition.x - base.x, 0.0, cameraPosition.z - base.z) + 1e-9); vec3 rt = vec3(vd.z, 0.0, -vd.x);\n" +
        " float sw = sin(uT * 1.6 + aK.y * 40.0) * 0.03 + sin(uT * 2.9 + aK.y * 17.0) * 0.01; vec3 p = base + rt * position.x * s + vec3(0.0, position.y * s, 0.0) + rt * sw * s * position.y * position.y;\n" +
        " vU = vec2(position.x * (fract(aK.y * 91.0) > 0.5 ? 1.0 : -1.0) + 0.5, position.y); vK = floor(fract(aK.y * 3.7) * 6.0); vSh = position.y; vW = p;\n" +
        " gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform sampler2D uMap; uniform vec3 uSun, uESSunC; uniform vec2 uAnc; uniform vec4 uESHaze, uESHaze2; varying vec2 vU; varying float vK, vSh; varying vec3 vW;\n" +
        "vec3 esHazeCol(vec3 vd) { float sg = max(dot(vd, uESSunC), 0.0); return uESHaze.rgb + uESHaze2.rgb * (pow(sg, 6.0) * 0.8 + pow(sg, 48.0) * 1.2); }\n" +
        "void main(){\n#include <logdepthbuf_fragment>\n vec4 c = texture2D(uMap, vec2((vK + clamp(vU.x, 0.004, 0.996)) / 6.0, clamp(vU.y, 0.004, 0.996))); if (c.a < 0.45) discard;\n" +
        " vec2 pA = vW.xz + uAnc; float el = max(-34.0, (1.0 - pow(distance(pA, uSun.xz) / 3.75, 4.0)) * 90.0); float day = pow(smoothstep(-18.0, 8.0, el), 2.6);\n" +
        " vec3 sunC = mix(vec3(1.0, 0.55, 0.3), vec3(1.0), smoothstep(0.0, 20.0, el)); vec3 col = c.rgb * (0.75 + 0.35 * vSh) * mix(vec3(0.03, 0.04, 0.07), sunC * 0.95, day);\n" +
        " vec3 dv = vW - cameraPosition; float dl = length(dv); float f = (1.0 - exp(-dl * 2001500.0 / uESHaze2.w)) * uESHaze.w; col = mix(col, esHazeCol(dv / max(dl, 1e-12)), f);\n" +
        " gl_FragColor = vec4(col, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}" });
    TR.mesh = new THREE.Mesh(g, mat); TR.mesh.frustumCulled = false; TR.mesh.renderOrder = 41; TR.mesh.visible = false;
    var base = S.base || "";
    new THREE.TextureLoader().load(base + "veg_atlas.webp", function (tx) { tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4; TR.U.uMap.value = tx; });
  }
  var VK = [[0, 9, 16], [1, 8, 14], [2, 12, 22], [3, 10, 20], [4, 1.6, 2.8], [5, 1.4, 2.4]];
  function treesFill(cx, cz, groundFn) { // absolute disc coords of the camera foot
    var aP = TR.geo.attributes.aP.array, aK = TR.geo.attributes.aK.array, n = 0, r = rng(Math.floor(cx * 1e5) * 31 + Math.floor(cz * 1e5)), rad = (S.mob ? 1100 : 1800) * MU, tries = TR.cap * 4, unknown = 0;
    // stratified: denser near the viewer, area ~ r^1.6
    for (var i = 0; i < tries && n < TR.cap; i++) {
      var rr = rad * Math.pow(r(), 1.6) + 6 * MU, a = r() * 6.2832, x = cx + rr * Math.sin(a), z = cz + rr * Math.cos(a);
      var v = vegAt(x, z); if (v < 0) { unknown++; continue; }
      if (r() > v * 0.95) continue;
      // clumping: forest patches from noise
      if (nSamp(0, x * 2400, z * 2400) < 0.42) continue;
      var c = r() < 0.78 ? Math.floor(r() * 4) : 4 + Math.floor(r() * 2), sz = (VK[c][1] + r() * (VK[c][2] - VK[c][1])) * MU;
      var y = groundFn ? groundFn(x, z) : 0; if (y == null || isNaN(y)) continue;
      aP[n * 3] = x - S.anc.x; aP[n * 3 + 1] = y - 0.3 * MU; aP[n * 3 + 2] = z - S.anc.z; aK[n * 2] = sz; aK[n * 2 + 1] = (c + 0.5) / 6 / 3.7 + Math.floor(r() * 50) / 3.7 + r() * 0.0001;
      n++;
    }
    TR.n = n; TR.geo.instanceCount = n; TR.geo.attributes.aP.needsUpdate = true; TR.geo.attributes.aK.needsUpdate = true;
    TR.ax = S.anc.x; TR.az = S.anc.z;
    return unknown;
  }

  // ---------- aircraft near the viewer: moving lights with contrails (spray-trail variant) ----------
  var AC = { fl: [], pts: null, trl: null, U: { uT: { value: 0 }, uDay: { value: 1 }, uPx: { value: 1 }, uSunC: { value: new THREE.Vector3(1, 1, 1) }, uESHaze: U.uESHaze, uESHaze2: U.uESHaze2, uESSunC: U.uESSunC } };
  var AC_SEG = 40;
  function buildAircraft(mob) {
    var N = mob ? 7 : 14; AC.N = N;
    var pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 3 * 3), 3)); pg.setAttribute("aC", new THREE.Float32BufferAttribute(new Float32Array(N * 3 * 4), 4));
    AC.pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: AC.U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec4 aC; uniform float uT, uDay, uPx; varying vec4 vC;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;\n" +
        " float bl = aC.w < 0.0 ? 1.0 : (fract(uT * (aC.w > 1.5 ? 1.1 : 0.0) + aC.w * 0.37) < 0.08 ? 1.0 : (aC.w > 1.5 ? 0.0 : 1.0)); vC = vec4(aC.rgb, bl);\n gl_PointSize = uPx * (aC.w < 0.0 ? 2.6 : 3.2 + 2.0 * (1.0 - uDay));\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uDay; varying vec4 vC;\nvoid main(){\n#include <logdepthbuf_fragment>\n vec2 q = gl_PointCoord - 0.5; float a = exp(-dot(q, q) * 14.0) * vC.a; if (a < 0.01) discard;\n gl_FragColor = vec4(vC.rgb * a, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}" }));
    AC.pts.frustumCulled = false; AC.pts.renderOrder = 58;
    var V = N * (AC_SEG + 1) * 2, tg = new THREE.BufferGeometry(), idx = [];
    tg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute("aT", new THREE.Float32BufferAttribute(new Float32Array(V * 2), 2).setUsage(THREE.DynamicDrawUsage));
    for (var f = 0; f < N; f++) for (var s = 0; s < AC_SEG; s++) { var a = (f * (AC_SEG + 1) + s) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    tg.setIndex(idx);
    AC.trl = new THREE.Mesh(tg, new THREE.ShaderMaterial({ uniforms: AC.U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: "#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec2 aT; varying vec2 vT; varying vec3 vW;\nvoid main(){ vT = aT; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float uDay; uniform vec3 uSunC, uESSunC; uniform vec4 uESHaze, uESHaze2; varying vec2 vT; varying vec3 vW;\n" +
        "void main(){\n#include <logdepthbuf_fragment>\n float age = vT.x, s = vT.y; float a = pow(1.0 - age, 1.4) * exp(-s * s * 2.2) * smoothstep(0.0, 0.02, age); if (a < 0.004) discard;\n" +
        " vec3 col = mix(vec3(0.02, 0.03, 0.05), uSunC * 0.95 + vec3(0.1, 0.12, 0.16), uDay);\n" +
        " vec3 dv = vW - cameraPosition; float dl = length(dv); float f = (1.0 - exp(-dl * 2001500.0 / (uESHaze2.w * 2.5))) * uESHaze.w; float sg = max(dot(dv / max(dl, 1e-12), uESSunC), 0.0); col = mix(col, uESHaze.rgb + uESHaze2.rgb * pow(sg, 6.0) * 0.8, f);\n" +
        " gl_FragColor = vec4(col, a * 0.6 * mix(0.35, 1.0, uDay));\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}" }));
    AC.trl.frustumCulled = false; AC.trl.renderOrder = 57;
  }
  function acSpawn(f, cx, cz, r, fresh) {
    var rad = 160000 * MU, a = r() * 6.2832, d = rad * Math.sqrt(r()) * (fresh ? 1 : 1);
    f.x = cx + d * Math.sin(a); f.z = cz + d * Math.cos(a); f.h = r() * 6.2832; f.alt = (9400 + r() * 2400) * MU; f.v = (215 + r() * 40) * MU;
    f.con = r() < 0.45; f.spray = r() < 0.4; f.ph = r(); f.trail = [];
    // pre-age the trail behind the aircraft
    var life = (f.spray ? 1500 : 160) * (0.6 + r() * 0.8); f.life = life;
    for (var i = AC_SEG; i >= 0; i--) { var tb = life * i / AC_SEG; f.trail.push({ x: f.x - Math.sin(f.h) * f.v * tb, z: f.z - Math.cos(f.h) * f.v * tb, t: -tb }); }
    f.trail.reverse(); f.t = 0;
  }
  function acUpdate(dt, cx, cz, dayK, sunC, camR) {
    var r = AC.r || (AC.r = rng(4242)), spray = !!S.tog.spray, i, s;
    if (!AC.fl.length) for (i = 0; i < AC.N; i++) { AC.fl.push({}); acSpawn(AC.fl[i], cx, cz, r, true); }
    var P = AC.pts.geometry.attributes.position.array, C = AC.pts.geometry.attributes.aC.array, TP = AC.trl.geometry.attributes.position.array, TT = AC.trl.geometry.attributes.aT.array;
    var cam = camR, ax = S.anc.x, az = S.anc.z;
    for (i = 0; i < AC.N; i++) {
      var f = AC.fl[i];
      if (Math.hypot(f.x - cx, f.z - cz) > 190000 * MU) acSpawn(f, cx, cz, r, false);
      f.t += dt; f.x += Math.sin(f.h) * f.v * dt; f.z += Math.cos(f.h) * f.v * dt;
      var life = (spray && f.spray) ? 1500 : 160; f.life = life;
      var step = life / AC_SEG; var last = f.trail[f.trail.length - 1];
      if (f.t - last.t >= step) { f.trail.push({ x: f.x, z: f.z, t: f.t }); if (f.trail.length > AC_SEG + 1) f.trail.shift(); }
      var rx = f.x - ax, rz = f.z - az, ry = f.alt;
      // lights: body (sunlit glint by day), red/green nav, white strobe
      var o = i * 9, oc = i * 12, sx = Math.cos(f.h) * 18 * MU, sz = -Math.sin(f.h) * 18 * MU;
      P[o] = rx; P[o + 1] = ry; P[o + 2] = rz; P[o + 3] = rx - sx; P[o + 4] = ry; P[o + 5] = rz - sz; P[o + 6] = rx + sx; P[o + 7] = ry; P[o + 8] = rz + sz;
      var bd = dayK; C[oc] = mix(0.35, 1.6, bd) * 1; C[oc + 1] = mix(0.35, 1.55, bd); C[oc + 2] = mix(0.4, 1.45, bd); C[oc + 3] = 2 + f.ph; // strobe/body
      C[oc + 4] = 1.4 * (1 - bd * 0.8); C[oc + 5] = 0.05; C[oc + 6] = 0.04; C[oc + 7] = -1;
      C[oc + 8] = 0.05; C[oc + 9] = 1.3 * (1 - bd * 0.8); C[oc + 10] = 0.2; C[oc + 11] = -1;
      // trail ribbon (camera-facing), widening with age
      var on = f.con || (spray && f.spray), tr = f.trail, nT = tr.length;
      for (s = 0; s <= AC_SEG; s++) {
        var k = Math.max(0, nT - 1 - s), p = s === 0 ? { x: f.x, z: f.z, t: f.t } : tr[k], q = tr[Math.max(0, k - 1)];
        var age = clamp((f.t - p.t) / life, 0, 1), w = ((spray && f.spray) ? (60 + 1900 * Math.pow(age, 0.7)) : (25 + 260 * age)) * MU * (on ? 1 : 0);
        var px = p.x - ax, pz = p.z - az, dx = p.x - q.x, dz = p.z - q.z, dl = Math.hypot(dx, dz) || 1e-9; dx /= dl; dz /= dl;
        var vx = cam.x - px, vy = cam.y - ry, vz = cam.z - pz, nx = dz * vy, ny = dx * vz - dz * vx, nz = -dx * vy, nl = Math.hypot(nx, ny, nz) || 1e-9; // side = dir x view
        nx /= nl; ny /= nl; nz /= nl;
        var b = ((i * (AC_SEG + 1)) + s) * 2;
        TP[b * 3] = px + nx * w; TP[b * 3 + 1] = ry + ny * w - age * 300 * MU; TP[b * 3 + 2] = pz + nz * w;
        TP[b * 3 + 3] = px - nx * w; TP[b * 3 + 4] = ry - ny * w - age * 300 * MU; TP[b * 3 + 5] = pz - nz * w;
        TT[b * 2] = s === 0 ? 0 : Math.max(age, 0.021); TT[b * 2 + 1] = 1; TT[b * 2 + 2] = s === 0 ? 0 : Math.max(age, 0.021); TT[b * 2 + 3] = -1;
      }
    }
    AC.pts.geometry.attributes.position.needsUpdate = true; AC.pts.geometry.attributes.aC.needsUpdate = true;
    AC.trl.geometry.attributes.position.needsUpdate = true; AC.trl.geometry.attributes.aT.needsUpdate = true;
    AC.U.uDay.value = dayK; AC.U.uSunC.value.set(sunC[0], sunC[1], sunC[2]);
  }

  // ---------- tides: equilibrium lunar + solar semidiurnal model ----------
  function jd(date) { return date.getTime() / 864e5 + 2440587.5; }
  function astro(date) { // low-precision sun/moon: subsolar/sublunar longitude (deg E), elongation
    var d = jd(date) - 2451545.0, rad = DEG;
    var Ls = (280.46 + 0.9856474 * d) % 360, gs = (357.528 + 0.9856003 * d) * rad, lamS = (Ls + 1.915 * Math.sin(gs) + 0.02 * Math.sin(2 * gs)) * rad;
    var eps = (23.439 - 0.0000004 * d) * rad;
    var Lm = (218.316 + 13.176396 * d) * rad, Mm = (134.963 + 13.064993 * d) * rad, Fm = (93.272 + 13.229350 * d) * rad;
    var lamM = Lm + 6.289 * rad * Math.sin(Mm), betM = 5.128 * rad * Math.sin(Fm);
    function radec(l, b) { var ra = Math.atan2(Math.sin(l) * Math.cos(eps) - Math.tan(b) * Math.sin(eps), Math.cos(l)), dec = Math.asin(Math.sin(b) * Math.cos(eps) + Math.cos(b) * Math.sin(eps) * Math.sin(l)); return [ra, dec]; }
    var gmst = ((280.46061837 + 360.98564736629 * d) % 360) * rad;
    var s = radec(lamS, 0), m = radec(lamM, betM);
    function wrap(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
    return { sLon: wrap(s[0] - gmst), mLon: wrap(m[0] - gmst), sDec: s[1], mDec: m[1], elong: wrap(lamM - lamS) };
  }
  function tideRaw(lonR, A) { var spring = 1 + 0.46 * Math.cos(2 * A.elong); return { h: (Math.cos(2 * (lonR - A.mLon)) + 0.46 * Math.cos(2 * (lonR - A.sLon))), spring: spring }; }
  function getTideAt(lat, lon, date) {
    date = date || (S.state && S.state.date) || new Date();
    var lr = lon * DEG, A = astro(date), t = tideRaw(lr, A), amp = 0.75; // metres, mean coastal M2 + S2 equilibrium amplitude scale
    var h = t.h * amp * (1 - 0.25 * Math.pow(Math.sin(lat * DEG), 2));
    var t2 = tideRaw(lr, astro(new Date(date.getTime() + 6e5))), rising = t2.h > t.h;
    var nextHigh = null, nextLow = null, prev = t.h, dir = rising ? 1 : -1;
    for (var i = 1; i <= 160 && (!nextHigh || !nextLow); i++) {
      var dd = new Date(date.getTime() + i * 6e5), hv = tideRaw(lr, astro(dd)).h;
      if (hv < prev && dir > 0) { if (!nextHigh) nextHigh = new Date(dd.getTime() - 6e5); dir = -1; }
      else if (hv > prev && dir < 0) { if (!nextLow) nextLow = new Date(dd.getTime() - 6e5); dir = 1; }
      prev = hv;
    }
    var phase = Math.abs(Math.cos(A.elong)) > 0.7 ? "spring" : Math.abs(Math.cos(A.elong)) < 0.35 ? "neap" : "mid";
    return { lat: lat, lon: lon, height_m: Math.round(h * 100) / 100, range_m: Math.round(2 * amp * (1 + 0.46 * Math.cos(2 * A.elong)) / 1.46 * 146) / 100, rising: rising, phase: phase,
      moonPhase: (1 - Math.cos(A.elong)) / 2, nextHigh: nextHigh, nextLow: nextLow };
  }
  var TIDE_EL = null;
  function tideReadout(show, lat, lon, date) {
    if (!show) { if (TIDE_EL) TIDE_EL.style.display = "none"; return; }
    if (!TIDE_EL) {
      TIDE_EL = document.createElement("div"); TIDE_EL.id = "es-tide";
      TIDE_EL.style.cssText = "position:fixed;left:12px;top:calc(env(safe-area-inset-top,0px) + 64px);z-index:30;padding:8px 11px;border-radius:14px;background:rgba(18,22,30,.42);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.14);color:#eaf1ff;font:500 12px/1.35 -apple-system,system-ui,sans-serif;pointer-events:none;user-select:none;-webkit-user-select:none;letter-spacing:.01em";
      document.body.appendChild(TIDE_EL);
    }
    var t = getTideAt(lat, lon, date);
    function hm(d) { return d ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--"; }
    TIDE_EL.style.display = "block";
    TIDE_EL.innerHTML = "<div style='opacity:.7;font-size:10px;text-transform:uppercase;letter-spacing:.08em'>Tide</div><div style='font-size:17px;font-weight:600'>" + (t.height_m >= 0 ? "+" : "") + t.height_m.toFixed(2) + " m " + (t.rising ? "&#8599;" : "&#8600;") + "</div><div style='opacity:.8'>" + t.phase + " tide &middot; range " + t.range_m.toFixed(1) + " m</div><div style='opacity:.8'>High " + hm(t.nextHigh) + " &middot; Low " + hm(t.nextLow) + "</div>";
  }

  // ---------- CPU twin of the cloud field (rainbow / halo conditions, ground overcast) ----------
  function cpuFbm(qx, qz, ch) { var a = nSamp(0, qx * 0.385, qz * 0.385), wx = nSamp(3, qx * 0.9 + 0.31, qz * 0.9 + 0.31) - 0.5, wz = nSamp(0, qx * 0.9 + 0.67, qz * 0.9 + 0.67) - 0.5, b = 1 - nSamp(1, qx * 1.85 + wx * 0.9, qz * 1.85 + wz * 0.9), s = nSamp(2, qx * 0.23 + 0.5, qz * 0.23 + 0.5); return [a * 0.56 + b * 0.44, s]; }
  function cpuZone(px, pz) { var rr = Math.hypot(px, pz), rs = Math.hypot(U.uESSun.value.x, U.uESSun.value.z), lat = 90 - rr * 18; var itcz = Math.exp(-Math.pow((rr - rs) / 0.45, 2)), sub = Math.exp(-Math.pow((Math.abs(rr - rs) - 1.75) / 0.55, 2)), mid = Math.exp(-Math.pow((Math.abs(lat) - 52) / 10, 2)); return [0.11 * itcz - 0.11 * sub + 0.09 * mid, clamp(itcz * 1.25 + mid * 0.85, 0, 1)]; }
  function cpuCloud(px, pz) {
    var f = fSamp(px, pz), ph = U.uESPh.value, of = U.uESOff.value;
    var A = cpuFbm(px - f[0] * ph.x * 1.2 + of.x, pz - f[1] * ph.x * 1.2 + of.y), B = cpuFbm(px - f[0] * ph.y * 1.2 + of.z, pz - f[1] * ph.y * 1.2 + of.w);
    var n0 = 0.5 + (mix(A[0], B[0], ph.z) - 0.5) * ph.w, n1 = 0.5 + (mix(A[1], B[1], ph.z) - 0.5) * ph.w, z = cpuZone(px, pz);
    var st = smooth(0.6, 0.8, n1) * z[1], d = smooth(U.uESCov.value, U.uESCov.value + 0.2, n0 + z[0] + st * 0.22); d = d * d * (1.6 - 0.6 * d); d = Math.max(d, st * smooth(0.3, 0.55, n0));
    return [d, st];
  }
  function cpuCirrus(px, pz) {
    var f = fSamp(px, pz), ph = U.uESPh.value, of = U.uESOff.value, z = cpuZone(px, pz);
    function smp(x, y) { var qx = 0.82 * x - 0.57 * y, qy = 0.57 * x + 0.82 * y; return nSamp(3, qx * 0.55, qy * 4.2); } // mat2(0.82,0.57,-0.57,0.82) * q (column-major)
    function cr(x, y) { var qx = 0.82 * x - 0.57 * y, qy = 0.57 * x + 0.82 * y, wx = nSamp(0, qx * 0.7, qy * 0.7) - 0.5, wy = nSamp(1, qx * 0.7 + 0.5, qy * 0.7 + 0.5) - 0.5; return nSamp(3, qx * 0.8 + wx * 0.8, qy * 2.4 + wy * 0.8); }
    var c = mix(cr(px - f[0] * ph.x * 1.5 + of.y, pz - f[1] * ph.x * 1.5 + of.x), cr(px - f[0] * ph.y * 1.5 + of.w, pz - f[1] * ph.y * 1.5 + of.z), ph.z);
    c = 0.5 + (c - 0.5) * ph.w;
    return smooth(0.6, 0.92, c) * clamp(0.45 + 3 * Math.max(z[0], 0) + z[1] * 0.4, 0, 1);
  }

  // ---------- init / update ----------
  var G = null, scn = null;
  function tog(k) { var t = S.state && S.state.toggles; if (t && t[k] !== undefined) return !!t[k]; if (S.tog[k] !== undefined) return S.tog[k]; return DEF[k]; }
  function init(scene, camera, renderer, state) {
    if (S.on) return API;
    S.on = true; S.state = state || window.ENOCH_STATE || {}; scn = scene;
    S.mob = S.state.mobile != null ? !!S.state.mobile : (matchMedia("(pointer: coarse)").matches || "ontouchstart" in window || innerWidth < 900);
    S.base = S.state.assetBase != null ? S.state.assetBase : (window.ENOCH_SURFACE_BASE || "");
    U.uESMob.value = S.mob ? 1 : 0;
    buildNoise(); U.uESN.value = NTEX; buildFlow(S.state.date || new Date()); U.uESF.value = FTEX; U.uESWv.value = waveTex();
    G = new THREE.Group(); G.name = "ENOCH_SURFACE"; scene.add(G);
    var cg = new THREE.CircleGeometry(R, S.mob ? 96 : 160).rotateX(-Math.PI / 2);
    CL.lo = new THREE.Mesh(cg, cloudMat(false)); CL.lo.position.y = CL_LO; CL.lo.renderOrder = 46; CL.lo.frustumCulled = false;
    CL.hi = new THREE.Mesh(cg, cloudMat(true)); CL.hi.position.y = CL_HI; CL.hi.renderOrder = 47; CL.hi.frustumCulled = false;
    G.add(CL.lo); G.add(CL.hi);
    buildSky(); scene.add(SKY);
    buildAurora(S.mob); AUR.forEach(function (m) { G.add(m); });
    buildTrees(S.mob); G.add(TR.mesh);
    buildAircraft(S.mob); G.add(AC.pts); G.add(AC.trl);
    if (S.state.discMaterials) S.state.discMaterials.forEach(onDiscMaterial);
    S.camera = camera; S.renderer = renderer;
    return API;
  }
  var tmpV = new THREE.Vector3();
  function update(state, dt) {
    if (!S.on) return;
    state = state || S.state || window.ENOCH_STATE || {}; S.state = state; dt = Math.min(Math.max(dt || 0.016, 0), 0.25);
    var cam = state.camera || S.camera, date = state.date instanceof Date ? state.date : new Date(state.date || Date.now());
    var anc = state.anchor || state.anc || { x: 0, z: 0 }; S.anc.x = anc.x || 0; S.anc.z = anc.z || 0;
    U.uESAnc.value.set(S.anc.x, S.anc.z); G.position.set(-S.anc.x, 0, -S.anc.z);
    var sp = v3(state.sunPos) || U.uESSun.value, mp = v3(state.moonPos) || U.uESMoon.value;
    U.uESSun.value.copy(sp); U.uESMoon.value.copy(mp);
    var cpx = cam.position.x + S.anc.x, cpz = cam.position.z + S.anc.z, cpy = cam.position.y; // absolute camera
    var groundY = state.ground ? (state.ground(cpx, cpz) || 0) : 0, altM = Math.max(1, (cpy - groundY) / MU), altKm = altM / 1000;
    S.t += dt;
    // weather clock: date-driven + extra visual speed with altitude (real time near the ground)
    var kVis = S.dbg.kVis != null ? S.dbg.kVis : clamp(altKm * 0.15, 1, 3000); S.acc += dt * (kVis - 1);
    var T = (date.getTime() / 1000 + S.acc) / CYC, c0 = Math.floor(T), c1 = Math.floor(T + 0.5), p0 = T - c0, p1 = T + 0.5 - c1, wB = Math.abs(p0 - 0.5) * 2;
    function off(c) { var r = rng(c * 7919 + 13); return [r() * 40, r() * 40]; }
    var o0 = off(c0), o1 = off(c1 + 100000);
    U.uESPh.value.set(p0, p1, wB, 1 / Math.sqrt(wB * wB + (1 - wB) * (1 - wB)));
    U.uESOff.value.set(o0[0], o0[1], o1[0], o1[1]);
    U.uESCov.value = S.dbg.cov != null ? S.dbg.cov : 0.5;
    U.uEST.value = S.t; U.uESWT.value = S.t;
    if (Math.abs(date.getTime() - fLast) > 3 * 3600e3) { fLast = date.getTime(); buildFlow(date); }
    // season: +1 at northern mid-winter (~Jan 20, snow lags the solstice), -1 at southern mid-winter
    var y0 = Date.UTC(date.getUTCFullYear(), 0, 1), doy = (date.getTime() - y0) / 864e5;
    U.uESSeason.value = Math.cos(2 * Math.PI * (doy - 20) / 365.25);
    // tide uniforms from the disc positions of moon and sun (what the viewer sees)
    var am = Math.atan2(mp.x, mp.z), as = Math.atan2(sp.x, sp.z), el = am - as;
    U.uESTide.value.set(am, as, (1 + 0.46 * Math.cos(2 * el)) / 1.46 * 1.0, 1);
    // wave offset (anchor modulo the 0.00025-unit wave tile, in double precision)
    var WP = 0.00025; U.uESWO.value.set(((S.anc.x % WP) + WP) % WP, ((S.anc.z % WP) + WP) % WP);
    // toggles
    var tC = tog("clouds"), tO = tog("ocean"), tS = tog("snow"), tCl = tog("climate"), tT = tog("tides"), tA = tog("atmosphere");
    U.uESOn.value.set(tC ? 1 : 0, tO ? 1 : 0, tS ? 1 : 0, tCl ? 1 : 0); U.uESOn2.value.set(tT ? 1 : 0, tA ? 1 : 0, 0, 0);
    CL.lo.visible = tC; CL.hi.visible = tC;
    // viewer sun direction and colour (the sky's own elevation model)
    var dx = sp.x - cpx, dz = sp.z - cpz, d = Math.hypot(dx, dz) || 1e-9, elD = sunElD(d), elR = elD * DEG;
    var SD = tmpV.set(dx / d * Math.cos(elR), Math.sin(elR), dz / d * Math.cos(elR)); U.uESSunC.value.copy(SD);
    var dayK = Math.pow(smooth(-18, 8, elD), 2.6);
    var sunC = elD > 20 ? [1, 0.96, 0.9] : elD > 4 ? mixC([1, 0.6, 0.32], [1, 0.96, 0.9], (elD - 4) / 16) : elD > -2 ? mixC([1, 0.38, 0.14], [1, 0.6, 0.32], (elD + 2) / 6) : [0.9, 0.3, 0.12];
    // local cloud cover at the viewer (CPU twin)
    var cc = tC ? cpuCloud(cpx, cpz) : [0, 0], ci = tC ? cpuCirrus(cpx, cpz) : 0;
    // haze / aerial perspective colours by sun elevation
    var hz = elD > 25 ? [0.56, 0.66, 0.82] : elD > 6 ? mixC([0.78, 0.62, 0.52], [0.56, 0.66, 0.82], (elD - 6) / 19) : elD > -4 ? mixC([0.42, 0.28, 0.26], [0.78, 0.62, 0.52], (elD + 4) / 10) : elD > -14 ? mixC([0.03, 0.045, 0.09], [0.42, 0.28, 0.26], (elD + 14) / 10) : [0.012, 0.018, 0.036];
    var glow = elD > 25 ? [0.25, 0.22, 0.18] : elD > -4 ? mixC([0.9, 0.38, 0.12], [0.25, 0.22, 0.18], smooth(-4, 25, elD)) : mixC([0, 0, 0], [0.9, 0.38, 0.12], smooth(-12, -4, elD));
    var gray = cc[0] * 0.75; hz = mixC(hz, [hz[0] * 0.8 + 0.08 * dayK, hz[1] * 0.8 + 0.085 * dayK, hz[2] * 0.8 + 0.09 * dayK], gray); glow = mixC(glow, [0, 0, 0], gray * 0.8);
    var hazeK = tA ? (1 - smooth(12, 120, altKm)) : 0;
    U.uESHaze.value.set(hz[0], hz[1], hz[2], hazeK); U.uESHaze2.value.set(glow[0], glow[1], glow[2], mix(42000, 14000, cc[0]) * (S.dbg.hazeD || 1));
    // sky FX sphere around the viewer
    var low = 1 - smooth(8, 40, altKm), skyOn = tA && low > 0.001 && cpy > 0 && Math.hypot(cpx, cpz) < R;
    SKY.visible = skyOn;
    if (skyOn) {
      SKY.position.copy(cam.position); SKY.scale.setScalar(Math.min(0.12, (cam.far || 100) * 0.4));
      SKYU.uSD.value.copy(SD); SKYU.uSC.value.set(sunC[0], sunC[1] * 0.97, sunC[2] * 0.92);
      var setK = smooth(22, 2, elD) * smooth(-9, -1, elD) * (1 - cc[0] * 0.7);
      var glare = smooth(-2, 3, elD) * (1 - cc[0] * 0.85) * low;
      // sun dogs: sun low + high cloud (cirrus) present and the low deck not covering the sun
      var haloK = (tog("sundogs") ? 1 : 0) * smooth(36, 26, elD) * smooth(-1.5, 1.5, elD) * (S.dbg.cirrus != null ? S.dbg.cirrus : smooth(0.12, 0.45, ci)) * (1 - cc[0] * 0.8) * low;
      // rainbow: sun behind the viewer below 42 deg, rain cells toward the antisolar point, sun not covered
      var rain = 0; if (tC) { var ax2 = -dx / d, az2 = -dz / d; for (var k = 1; k <= 3; k++) { var rp = cpuCloud(cpx + ax2 * k * 8000 * MU, cpz + az2 * k * 8000 * MU); rain = Math.max(rain, smooth(0.15, 0.45, rp[1]) * smooth(0.4, 0.7, rp[0])); } }
      var sunClear = tC ? 1 - smooth(0.35, 0.7, cpuCloud(cpx + dx / d * 6000 * MU, cpz + dz / d * 6000 * MU)[0]) : 1;
      var rbK = (tog("rainbow") ? 1 : 0) * smooth(42, 36, elD) * smooth(-0.5, 2, elD) * (S.dbg.rain != null ? S.dbg.rain : rain * sunClear) * low;
      SKYU.uK.value.set(setK * low, glare, haloK, cc[0]); SKYU.uK2.value.set(rbK, 0, 0, 0);
      // parhelia: same elevation as the sun, azimuth offset so the angular distance is 22 deg/(cos el) approx (min deviation of a 60 deg prism with tilt)
      var dev = 22 + 0.0105 * elD * elD, ca = (Math.cos(dev * DEG) - Math.sin(elR) * Math.sin(elR)) / Math.max(1e-4, Math.cos(elR) * Math.cos(elR)), dAz = Math.acos(clamp(ca, -1, 1)), az0 = Math.atan2(SD.x, SD.z);
      SKYU.uP1.value.set(Math.sin(az0 + dAz) * Math.cos(elR), Math.sin(elR), Math.cos(az0 + dAz) * Math.cos(elR));
      SKYU.uP2.value.set(Math.sin(az0 - dAz) * Math.cos(elR), Math.sin(elR), Math.cos(az0 - dAz) * Math.cos(elR));
      S.fx = { el: elD, rain: rbK, halo: haloK, cover: cc[0], cirrus: ci };
    } else S.fx = { el: elD, rain: 0, halo: 0, cover: cc[0], cirrus: ci };
    // aurora: stronger in local winter darkness, activity drifts
    var tAu = tog("aurora"); AUR.forEach(function (m) { m.visible = tAu; });
    var seas = U.uESSeason.value, actv = 0.65 + 0.35 * Math.sin(date.getTime() / 864e5 * 0.9 + 1.3);
    AURU.uT.value = S.t * 60 + date.getTime() / 1000 % 100000 * 0.01; AURU.uK.value.set(actv * (0.55 + 0.5 * Math.max(seas, 0)), actv * (0.55 + 0.5 * Math.max(-seas, 0)));
    // trees near the ground on vegetated imagery
    var tTr = tog("surfaceTrees") && altKm < 3.2 && !!state.ground;
    TR.mesh.visible = tTr && TR.n > 0 && !!TR.U.uMap.value; TR.U.uT.value = S.t;
    if (tTr) {
      var moved = !TR.last || Math.hypot(cpx - TR.last[0], cpz - TR.last[1]) > 350 * MU || TR.ax !== S.anc.x || TR.az !== S.anc.z;
      if (moved && (!TR.wait || S.t > TR.wait)) { var unk = treesFill(cpx, cpz, state.ground); TR.last = unk > TR.cap ? null : [cpx, cpz]; TR.wait = S.t + 0.5; TR.mesh.visible = TR.n > 0 && !!TR.U.uMap.value; }
    }
    // aircraft at ground level
    var tAc = tog("surfaceAircraft") && altKm < 15; AC.pts.visible = AC.trl.visible = tAc;
    if (tAc) { AC.U.uT.value = S.t; AC.U.uPx.value = Math.min(window.devicePixelRatio || 1, 2); acUpdate(dt, cpx, cpz, dayK, sunC, cam.position); }
    // tide readout at the view's ground point
    var showT = tT && tog("tideReadout");
    if (showT || TIDE_EL) { if (!S.tideT || S.t - S.tideT > 1) { S.tideT = S.t; var ll = [90 - Math.hypot(cpx, cpz) / R * 180, Math.atan2(cpx, cpz) / DEG]; tideReadout(showT, ll[0], ll[1], date); } }
  }
  function setToggle(k, v) { S.tog[k] = !!v; }
  function debug(o) { Object.assign(S.dbg, o || {}); return S; }
  function info() { return { fx: S.fx, trees: TR.n, aircraft: AC.N, season: U.uESSeason.value, ph: U.uESPh.value.toArray(), tide: U.uESTide.value.toArray() }; }
  var API = { init: init, update: update, onDiscMaterial: onDiscMaterial, getTideAt: getTideAt, setToggle: setToggle, toggles: DEF, debug: debug, info: info, windAt: windAt, cloudAt: function (x, z) { return cpuCloud(x, z); }, uniforms: U, version: "surface-1" };
  window.ENOCH_SURFACE = API;
})();
