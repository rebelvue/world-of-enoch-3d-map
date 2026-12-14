/* World of Enoch - detailed 3D building tiles (classic script, three.js r147, no modules).
 * Streams .ebt tiles (gzip binary made by the Enoch generator) below ~3 km, LOD by distance, frustum culled,
 * placed on the map's north-pole azimuthal-equidistant disc, each building sat on the map's own ground.
 * Lighting: sun from the map's sub-solar point (same elevation rule as the map's sky), own shadow map,
 * baked AO, PBR-lite from texture arrays; at night lit windows follow the sun (no years).
 * Building geometry modelled with reference to OpenStreetMap contributors (ODbL).
 */
(function () {
  "use strict";
  var EB = { ready: false, tiles: [], stats: { loaded: 0, drawn: 0, tris: 0, bytes: 0 } };
  var T, O, IDX, base, U, matCache = {}, sScene, sCam, sRT, sDepth, tmpV, tmpV2, enuE = [1, 0], enuN = [0, 1];
  var LOD_M = [0, 450, 1400, 3200], MAX_ALT_KM = 3.0;

  function kAt(lat) { var p = lat * Math.PI / 180; return (Math.PI / 2 - p) / Math.cos(p); }
  function smooth(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  EB.init = function (o) {
    O = o; T = o.THREE; base = (o.base || "https://rebelvue.github.io/enoch-tiles/buildings/").replace(/\/?$/, "/");
    var mob = !!o.mobile, ts = mob ? 256 : 512;
    tmpV = new T.Vector3(); tmpV2 = new T.Vector3();
    U = {
      tA: { value: null }, tN: { value: null },
      uSunL: { value: new T.Vector3(0.4, 0.7, -0.5) }, // sun direction in local east/up/north metres
      uSunC: { value: new T.Color(1, 0.95, 0.88) }, uSkyC: { value: new T.Color(0.45, 0.6, 0.85) }, uGndC: { value: new T.Color(0.42, 0.37, 0.3) },
      uNight: { value: 0 }, uCamL: { value: new T.Vector3() }, uShadow: { value: null }, uShM: { value: new T.Matrix4() }, uShOn: { value: 0 }, uShTex: { value: 1 / 2048 },
      uFade: { value: 1 }
    };
    // shadow map (orthographic, follows the camera; sun-aligned)
    var SR = mob ? 1024 : 2048; U.uShTex.value = 1 / SR;
    sRT = new T.WebGLRenderTarget(SR, SR, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    sScene = new T.Scene(); sCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    sDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    U.uShadow.value = sRT.texture;
    var p1 = fetch(base + "index.json").then(function (r) { return r.json(); }).then(function (j) { IDX = j; LOD_M = j.lod_m || LOD_M; IDX.tiles.forEach(function (t) { t.key = t.x + "_" + t.y; t.st = [null, null, null]; t.mesh = null; t.cur = -1; t.want = -1; EB.tiles.push(t); }); });
    var p2 = loadArrays(base + "tex/" + ts + "/", ts, (o.layers || null));
    return Promise.all([p1, p2]).then(function () { EB.ready = true; if (O.kick) O.kick(); });
  };

  function loadArrays(dir, S, layers) {
    return fetch(base + "index.json").then(function (r) { return r.json(); }).then(function (j) {
      var L = j.layers, n = L.length;
      var A = new Uint8Array(S * S * 4 * n), N = new Uint8Array(S * S * 4 * n);
      var cv = document.createElement("canvas"); cv.width = cv.height = S; var cx = cv.getContext("2d", { willReadFrequently: true });
      function one(name, arr, li) {
        return new Promise(function (res) {
          var im = new Image(); im.crossOrigin = "anonymous";
          im.onload = function () { cx.clearRect(0, 0, S, S); cx.drawImage(im, 0, 0, S, S); arr.set(cx.getImageData(0, 0, S, S).data, li * S * S * 4); res(); };
          im.onerror = function () { res(); }; im.src = dir + name;
        });
      }
      // canvas premultiplies alpha: roughness/height live in alpha, so keep them >= 1 (the bake writes 0.04..1)
      var seq = Promise.resolve();
      L.forEach(function (nm, i) { seq = seq.then(function () { return one(nm + "_a.webp", A, i); }).then(function () { return one(nm + "_n.webp", N, i); }); });
      return seq.then(function () {
        function mk(d) { var t = new T.DataArrayTexture(d, S, S, n); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = O.renderer ? Math.min(8, O.renderer.capabilities.getMaxAnisotropy()) : 1; t.needsUpdate = true; return t; }
        U.tA.value = mk(A); U.tN.value = mk(N); EB.layers = L;
      });
    });
  }

  var VS = [
    "#include <common>", "#include <logdepthbuf_pars_vertex>",
    "attribute float aMat, aAO, aWin, aBid;",
    "uniform mat4 uShM;",
    "varying vec3 vL; varying vec3 vNl; varying vec2 vUv; varying float vMat, vAO, vWin, vBid; varying vec4 vSh;",
    "void main(){ vL = position; vNl = normal; vUv = uv; vMat = aMat; vAO = aAO; vWin = aWin; vBid = aBid;",
    " vec4 wp = modelMatrix * vec4(position, 1.0); vSh = uShM * wp;",
    " gl_Position = projectionMatrix * viewMatrix * wp;",
    " #include <logdepthbuf_vertex>",
    "}"].join("\n");
  var FS = [
    "precision highp sampler2DArray;",
    "#include <common>", "#include <packing>", "#include <logdepthbuf_pars_fragment>",
    "uniform sampler2DArray tA, tN; uniform sampler2D uShadow; uniform vec3 uSunL, uSunC, uSkyC, uGndC, uCamL; uniform float uNight, uShOn, uShTex, uFade;",
    "varying vec3 vL; varying vec3 vNl; varying vec2 vUv; varying float vMat, vAO, vWin, vBid; varying vec4 vSh;",
    "float h1(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453); }",
    "vec3 tbn(vec3 N, vec3 p, vec2 uv, vec3 m){ vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);",
    " vec3 a = cross(dp2, N), b = cross(N, dp1); vec3 Tg = a * du1.x + b * du2.x, Bt = a * du1.y + b * du2.y;",
    " float im = inversesqrt(max(max(dot(Tg, Tg), dot(Bt, Bt)), 1e-12)); return normalize(mat3(Tg * im, Bt * im, N) * m); }",
    "float shad(vec3 c, float ndl){ if (uShOn < 0.5 || c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;",
    " float bias = 0.0015 + 0.004 * (1.0 - ndl); float s = 0.0;",
    " for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { float d = unpackRGBAToDepth(texture2D(uShadow, c.xy + vec2(float(i), float(j)) * uShTex)); s += step(c.z - bias, d); }",
    " return s / 9.0; }",
    "vec3 sky(vec3 r){ float t = clamp(r.y, -0.2, 1.0); vec3 hz = mix(uSkyC * 1.25 + 0.12, uSunC * 0.5, 0.25); return mix(mix(uGndC * 0.7, hz, smoothstep(-0.2, 0.02, t)), uSkyC * 0.8, smoothstep(0.02, 0.6, t)); }",
    "void main(){",
    " #include <logdepthbuf_fragment>",
    " float li = floor(vMat + 0.5);",
    " vec4 A = texture(tA, vec3(vUv, li)); vec4 Nm = texture(tN, vec3(vUv, li)); A.a = A.a * 2.0 - 1.0; Nm.a = Nm.a * 2.0 - 1.0;",
    " if (li == 14.0 && Nm.a < 0.5) discard;", // railing cut-out
    " vec3 alb = pow(A.rgb, vec3(2.2)); float rough = A.a, metal = Nm.b;",
    " float bh = h1(vBid * 1.37 + li);",
    " if (li < 1.5 || li == 7.0) alb *= vec3(0.93 + 0.12 * bh, 0.93 + 0.1 * bh, 0.92 + 0.06 * h1(vBid));", // stone batch tint per building
    " if (li == 8.0 || li == 15.0) alb = mix(alb, alb.gbr * vec3(1.3, 1.0, 0.9), step(0.55, h1(vBid * 3.1 + floor(vUv.x * 0.0))));", // door/awning colour variety
    " vec3 N0 = normalize(vNl); if (!gl_FrontFacing) N0 = -N0;",
    " vec3 N = tbn(N0, vL, vUv, vec3(Nm.rg * 2.0 - 1.0, 1.0));",
    " vec3 V = normalize(uCamL - vL); vec3 Ld = normalize(uSunL);",
    " float ndl = max(dot(N, Ld), 0.0); float ndl0 = max(dot(N0, Ld), 0.0);",
    " vec3 sc = vSh.xyz / vSh.w * 0.5 + 0.5; float sh = shad(sc, ndl0) * step(0.0, uSunL.y) * smoothstep(-0.02, 0.06, uSunL.y);",
    " float cav = mix(1.0, 0.55 + 0.45 * Nm.a, 0.35);",
    " float ao = vAO * cav;",
    " vec3 amb = mix(uGndC, uSkyC, 0.5 + 0.5 * N.y) * 0.55 * ao;",
    " vec3 dif = uSunC * ndl * sh * 2.6;",
    " vec3 col = alb * (1.0 - metal * 0.6) * (amb + dif * mix(1.0, ao, 0.4));",
    " float glass = (li == 10.0 || li == 11.0 || li == 17.0) ? step(Nm.a, 0.35) : 0.0;",
    " vec3 R = reflect(-V, N); float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);",
    " float rk = glass > 0.5 ? 1.0 : metal * (1.0 - rough);",
    " col = mix(col, sky(R) * mix(0.6, 1.0, sh) * ao, clamp(fr * rk + glass * 0.18 + metal * 0.12 * (1.0 - rough), 0.0, 0.9));",
    " vec3 Hh = normalize(Ld + V); col += uSunC * sh * ndl * pow(max(dot(N, Hh), 0.0), mix(8.0, 200.0, 1.0 - rough)) * 0.25 * (1.0 - rough) * (glass > 0.5 ? 1.0 : 0.3);",
    // night: moonlit floor like the map, lit windows by occupancy hash
    " vec3 nc = alb * (vec3(0.012, 0.018, 0.042) + mix(vec3(0.06, 0.075, 0.12), vec3(0.03, 0.04, 0.07), N.y * 0.5 + 0.5) * ao * 0.5);",
    " col = mix(col, nc, uNight);",
    " if (vWin > 0.5 && glass > 0.5) { float shop = step(199.5, vWin); float hs = h1(vWin * 7.31 + vBid * 0.173);",
    "  float on = shop > 0.5 ? step(hs, 0.8) : step(hs, 0.42); vec3 wc = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.86, 0.66), h1(vWin + vBid * 2.0));",
    "  wc = mix(wc, vec3(0.75, 0.85, 1.0), step(0.85, h1(vWin * 3.3 + vBid))); col += uNight * on * wc * (shop > 0.5 ? 1.6 : 0.9) * (0.6 + 0.4 * (1.0 - Nm.a)); }",
    " gl_FragColor = vec4(col, 1.0);",
    " #include <tonemapping_fragment>", "#include <encodings_fragment>",
    "}"].join("\n");

  function material() {
    var m = new T.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide, extensions: { derivatives: true } });
    return m;
  }

  // ---- tile geometry
  function parse(buf) {
    var u8 = new Uint8Array(buf);
    if (!(u8[0] === 69 && u8[1] === 66 && u8[2] === 84)) throw new Error("bad tile");
    var dv = new DataView(buf), hl = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl))), o = 8 + hl, nv = h.nv;
    function take(Ctor, n) { var a = new Ctor(buf, o, n); o += n * Ctor.BYTES_PER_ELEMENT; o += (4 - o % 4) % 4; return a; }
    h.pos = take(Int16Array, nv * 3); h.nrm = take(Int8Array, nv * 3); h.uv = take(Int16Array, nv * 2); h.mat = take(Uint8Array, nv); h.ao = take(Uint8Array, nv); h.win = take(Uint8Array, nv); h.bid = take(Uint16Array, nv);
    h.idx = h.i32 ? take(Uint32Array, h.ni) : take(Uint16Array, h.ni);
    return h;
  }
  function gunzip(buf) {
    var u8 = new Uint8Array(buf);
    if (u8[0] !== 0x1f || u8[1] !== 0x8b) return Promise.resolve(buf); // already inflated by the host
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("no DecompressionStream"));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  function tileMatrix(t) { // local metres (x=east, y=up, z=north) -> absolute disc units
    var R = O.R, M = O.M, lam = t.lon * Math.PI / 180, phi = t.lat * Math.PI / 180, k = (Math.PI / 2 - phi) / Math.cos(phi);
    var c = O.ll(t.lat, t.lon), m = new T.Matrix4();
    m.set(k * M * Math.cos(lam), 0, -M * Math.sin(lam), c[0], 0, M, 0, 0, -k * M * Math.sin(lam), 0, -M * Math.cos(lam), c[1], 0, 0, 0, 1);
    t.c = c; t.k = k; t.lam = lam; return m;
  }
  function groundM(t, e, n) { // map ground under a local point, in metres
    var x = t.c[0] + t.k * O.M * Math.cos(t.lam) * e - O.M * Math.sin(t.lam) * n, z = t.c[1] - t.k * O.M * Math.sin(t.lam) * e - O.M * Math.cos(t.lam) * n;
    var g = O.ground(x, z); return (g == null ? 0 : g) / O.M;
  }
  function build(t, lod, h) {
    var nv = h.nv, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = new Float32Array(nv * 2), Mt = new Float32Array(nv), AO = new Float32Array(nv), W = new Float32Array(nv), B = new Float32Array(nv);
    var gb = h.b.map(function (b) { return groundM(t, b[0], b[1]) + (b[2] || 0); });
    for (var i = 0; i < nv; i++) {
      var bi = h.bid[i];
      P[i * 3] = h.pos[i * 3] / 100; P[i * 3 + 1] = h.pos[i * 3 + 1] / 100 + gb[bi]; P[i * 3 + 2] = h.pos[i * 3 + 2] / 100;
      N[i * 3] = h.nrm[i * 3] / 127; N[i * 3 + 1] = h.nrm[i * 3 + 1] / 127; N[i * 3 + 2] = h.nrm[i * 3 + 2] / 127;
      UV[i * 2] = h.uv[i * 2] / 256; UV[i * 2 + 1] = h.uv[i * 2 + 1] / 256;
      Mt[i] = h.mat[i]; AO[i] = h.ao[i] / 255; W[i] = h.win[i]; B[i] = bi;
    }
    var g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("normal", new T.BufferAttribute(N, 3)); g.setAttribute("uv", new T.BufferAttribute(UV, 2));
    g.setAttribute("aMat", new T.BufferAttribute(Mt, 1)); g.setAttribute("aAO", new T.BufferAttribute(AO, 1)); g.setAttribute("aWin", new T.BufferAttribute(W, 1)); g.setAttribute("aBid", new T.BufferAttribute(B, 1));
    g.setIndex(new T.BufferAttribute(h.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.userData = { raw: h.pos, bid: h.bid, b: h.b, gb: gb, t: performance.now() };
    var m = new T.Mesh(g, material());
    m.matrixAutoUpdate = false; m.matrix.copy(t.mtx || (t.mtx = tileMatrix(t))); m.renderOrder = 7; m.frustumCulled = true;
    m.userData = { tile: t, lod: lod, tris: h.ni / 3 };
    m.onBeforeRender = function (r, s, cam) { // camera in this tile's local metres (for reflections and specular)
      tmpV.setFromMatrixPosition(cam.matrixWorld); tmpV.applyMatrix4(tmpV2m.copy(m.matrixWorld).invert()); U.uCamL.value.copy(tmpV); m.material.uniformsNeedUpdate = true;
    };
    var tw = new T.Mesh(g, sDepth); tw.matrixAutoUpdate = false; tw.frustumCulled = false; m.userData.twin = tw;
    return m;
  }
  var tmpV2m = null;

  function reground(m) { // the map's ground streams in finer later: re-seat buildings when it moves > 0.4 m
    var g = m.geometry, ud = g.userData, t = m.userData.tile, ch = false;
    var gb = ud.b.map(function (b) { return groundM(t, b[0], b[1]) + (b[2] || 0); });
    for (var i = 0; i < gb.length; i++) if (Math.abs(gb[i] - ud.gb[i]) > 0.4) { ch = true; break; }
    if (!ch) return;
    var P = g.attributes.position.array, raw = ud.raw, bid = ud.bid;
    for (var v = 0; v < bid.length; v++) P[v * 3 + 1] = raw[v * 3 + 1] / 100 + gb[bid[v]];
    ud.gb = gb; g.attributes.position.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
  }

  var busy = 0, Q = [];
  function want(t, lod) {
    if (t.st[lod] || busy >= 3) return;
    var f = t.f[String(lod)]; if (!f) { t.st[lod] = { none: true }; return; }
    t.st[lod] = { loading: true }; busy++;
    fetch(base + f.file).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(gunzip).then(function (b) {
      var h = parse(b); EB.stats.bytes += f.bytes;
      t.st[lod] = { mesh: build(t, lod, h) }; EB.stats.loaded++;
    }).catch(function (e) { t.st[lod] = { fail: String(e) }; }).then(function () { busy--; if (O.kick) O.kick(); });
  }
  function show(t, lod) {
    var cur = t.mesh;
    var s = lod >= 0 ? t.st[lod] : null;
    if (lod >= 0 && !(s && s.mesh)) { // not ready: keep whatever is drawn, try coarser
      for (var l = lod + 1; l <= 2; l++) if (t.st[l] && t.st[l].mesh) { s = t.st[l]; break; }
      if (!(s && s.mesh)) s = cur ? { mesh: cur } : null;
    }
    var nm = s && s.mesh ? s.mesh : null;
    if (nm === cur) return;
    if (cur) { O.scene.remove(cur); sScene.remove(cur.userData.twin); }
    if (nm) { O.scene.add(nm); sScene.add(nm.userData.twin); }
    t.mesh = nm;
  }
  function dispose(t, lod) { var s = t.st[lod]; if (s && s.mesh) { if (t.mesh === s.mesh) show(t, -1); s.mesh.geometry.dispose(); s.mesh.material.dispose(); } t.st[lod] = null; }

  EB.covers = function (lat, lon) { if (!IDX) return false; var b = IDX.bbox; return lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3]; };

  // per frame, absolute coords (call it where the map calls buildings(cp, akm, now))
  EB.update = function (cp, akm, now) {
    if (!EB.ready) return false;
    if (!tmpV2m) tmpV2m = new T.Matrix4();
    var on = akm < MAX_ALT_KM && cp.y > 0, drawn = 0, tris = 0;
    var ll = O.toLL(cp.x, cp.z), altM = akm * 1000;
    // sun in local east/up/north, from the map's sub-solar point (elevation: 90 deg at the subpoint, 0 at 3.75 units)
    var sw = O.sunW ? O.sunW() : null; // absolute sub-solar point [x, z]
    if (sw) {
      var dx = sw[0] - cp.x, dz = sw[1] - cp.z, d = Math.hypot(dx, dz), el = (1 - d / 3.75) * Math.PI / 2;
      var lam = ll[1] * Math.PI / 180, ex = Math.cos(lam), ez = -Math.sin(lam), nx = -Math.sin(lam), nz = -Math.cos(lam);
      var he = (dx * ex + dz * ez) / (kAt(ll[0])), hn = dx * nx + dz * nz, hl = Math.hypot(he, hn) || 1;
      var ce = Math.cos(el);
      U.uSunL.value.set(he / hl * ce, Math.sin(el), hn / hl * ce).normalize();
      var night = smooth(3.6, 3.9, d), lowS = smooth(0.0, 0.5, Math.sin(Math.max(el, 0)));
      U.uNight.value = night;
      U.uSunC.value.setRGB(1.0, 0.62 + 0.33 * lowS, 0.38 + 0.5 * lowS);
      U.uSkyC.value.setRGB(0.32 + 0.1 * (1 - lowS), 0.47, 0.68).multiplyScalar(0.55 + 0.45 * lowS);
    }
    EB.tiles.forEach(function (t) {
      if (!on) { show(t, -1); return; }
      var c = t.c || (t.mtx = tileMatrix(t), t.c);
      var dM = Math.hypot(Math.hypot((c[0] - cp.x), (c[1] - cp.z)) / O.M / 1.1, altM) - t.rad * 0.5;
      var lod = dM < LOD_M[1] ? 0 : dM < LOD_M[2] ? 1 : dM < LOD_M[3] ? 2 : -1;
      if (t.cur >= 0 && lod !== t.cur && lod >= 0) { // hysteresis
        var edge = LOD_M[Math.max(lod, t.cur)]; if (Math.abs(dM - edge) < edge * 0.08) lod = t.cur;
      }
      t.cur = lod;
      if (lod >= 0) { want(t, lod); if (lod > 0 && !t.st[lod]) {} }
      if (lod >= 0 && !(t.st[lod] && t.st[lod].mesh)) want(t, 2);
      show(t, lod);
      for (var l = 0; l < 3; l++) if (l !== lod && t.st[l] && t.st[l].mesh && dM > LOD_M[3] * 1.6) dispose(t, l);
      if (t.mesh) { drawn++; tris += t.mesh.userData.tris; if (!t.rg || now - t.rg > 3) { t.rg = now; reground(t.mesh); } }
    });
    EB.stats.drawn = drawn; EB.stats.tris = tris; EB.active = on && drawn > 0;
    return busy > 0;
  };

  // call right before renderer.render(scene, camera), in render (anchor-relative) coords
  EB.preRender = function (renderer, camera, target) {
    if (!EB.active) { U.uShOn.value = 0; return; }
    var M = O.M, L = U.uSunL.value;
    if (L.y < 0.02 || U.uNight.value > 0.98) { U.uShOn.value = 0; return; }
    // sun direction in world (render) coords: local (east, up, north) -> disc axes at the camera longitude
    var ll = O.toLL(camera.position.x + O.anchor.x, camera.position.z + O.anchor.z), lam = ll[1] * Math.PI / 180, k = kAt(ll[0]);
    var wx = L.x * Math.cos(lam) * k - L.z * Math.sin(lam), wz = -L.x * Math.sin(lam) * k - L.z * Math.cos(lam), wy = L.y;
    var dir = tmpV.set(wx * M, wy * M, wz * M).normalize();
    var tg = target ? tmpV2.copy(target) : tmpV2.copy(camera.position);
    var alt = Math.max(0, camera.position.y - tg.y) / M, half = Math.min(700, Math.max(160, alt * 0.9 + 150)) * M;
    sCam.left = -half; sCam.right = half; sCam.top = half; sCam.bottom = -half; sCam.near = 0; sCam.far = 1600 * M; sCam.updateProjectionMatrix();
    sCam.position.copy(tg).addScaledVector(dir, 800 * M); sCam.up.set(0, 1, 0); if (Math.abs(dir.y) > 0.99) sCam.up.set(0, 0, 1);
    sCam.lookAt(tg); sCam.updateMatrixWorld();
    EB.tiles.forEach(function (t) { if (t.mesh) { t.mesh.updateMatrixWorld(); t.mesh.userData.twin.matrixWorld.copy(t.mesh.matrixWorld); } });
    var prevRT = renderer.getRenderTarget(), prevTM = renderer.toneMapping, prevAC = renderer.autoClear, cc = renderer.getClearColor(new T.Color()), ca = renderer.getClearAlpha();
    renderer.setRenderTarget(sRT); renderer.setClearColor(0xffffff, 1); renderer.autoClear = true; renderer.toneMapping = T.NoToneMapping;
    sScene.overrideMaterial = sDepth; renderer.render(sScene, sCam);
    renderer.setRenderTarget(prevRT); renderer.toneMapping = prevTM; renderer.autoClear = prevAC; renderer.setClearColor(cc, ca);
    U.uShM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(sCam.projectionMatrix).multiply(sCam.matrixWorldInverse);
    // the shader does *0.5+0.5 itself: keep uShM as plain clip space
    U.uShM.value.copy(sCam.projectionMatrix).multiply(sCam.matrixWorldInverse);
    U.uShOn.value = 1;
  };

  window.EnochBuildings = EB;
})();
