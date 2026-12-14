/* World of Enoch - Genesis modules: close-up set kit (metres, real scale).
 * A set lives in a group scaled to 1 unit = 1 m at its disc position (ENOCH_GENESIS.makeSet) and is drawn only on the
 * genesis camera layer. Kit: sky with the model Sun / overcast / night / aurora, terrain from a height function,
 * water with depth colour and shore foam, rain / snow / marine-snow particles that follow the camera, birds, grazing
 * animals, impostor trees (veg_atlas.webp), and the ark (Gen 6:15: 300 x 50 x 30 cubits = 137 x 23 x 14 m).
 */
(function () {
  "use strict";
  var G = window.ENOCH_GENESIS, T = window.THREE, U = G.U;

  // uniforms shared by everything in one set
  G.setUniforms = function () {
    return {
      uT: U(0), uSunD: U(new T.Vector3(0.3, 0.5, -0.8).normalize()), uSunC: U(new T.Vector3(1, 0.95, 0.88)),
      uOver: U(0), uNight: U(0), uFogD: U(25000), uAur: U(0), uCam: U(new T.Vector3()), uRain: U(0), uWet: U(0), uLevel: U(-1e5), uMoon: U(0.3)
    };
  };
  // GLSL shared by the set shaders: sky colour along a direction, fog, sun + sky light
  G.SETGLSL = [
    "uniform float uT, uOver, uNight, uFogD, uAur, uMoon; uniform vec3 uSunD, uSunC, uCam;",
    "vec3 gSky(vec3 d){",
    " float se = uSunD.y; float day = smoothstep(-0.12, 0.10, se);",
    " float h = clamp(d.y, -0.2, 1.0);",
    " vec3 zen = mix(gSR(vec3(0.020, 0.035, 0.075)), gSR(vec3(0.20, 0.42, 0.78)), day);",
    " vec3 hor = mix(gSR(vec3(0.045, 0.065, 0.11)), gSR(vec3(0.68, 0.78, 0.88)), day);",
    " float low = smoothstep(0.35, -0.05, se) * smoothstep(-0.18, 0.02, se);", // golden / blue hour
    " vec3 sd = normalize(vec3(uSunD.x, 0.0, uSunD.z) + 1e-4); float toS = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), sd), 0.0);",
    " hor = mix(hor, gSR(vec3(0.95, 0.55, 0.28)), low * (0.35 + 0.65 * toS * toS));",
    " vec3 c = mix(hor, zen, pow(max(h, 0.0), 0.55));",
    " float mu = max(dot(d, uSunD), 0.0);",
    " c += uSunC * (pow(mu, 900.0) * 30.0 + pow(mu, 12.0) * 0.35 + pow(mu, 3.0) * 0.08) * smoothstep(-0.05, 0.02, se) * (1.0 - uOver * 0.9);",
    " vec3 ov = mix(gSR(vec3(0.04, 0.045, 0.05)), gSR(vec3(0.46, 0.48, 0.50)), day) * (0.75 + 0.25 * h);",
    " c = mix(c, ov, uOver);",
    // stars and aurora at night (aurora australis over the rim)
    " float nt = uNight * (1.0 - uOver);",
    " vec3 sp = floor(d * 420.0); float st = step(0.9965, gH13(sp)) * smoothstep(0.0, 0.2, d.y);",
    " c += vec3(st) * nt * 0.6;",
    " if (uAur > 0.001 && d.y > 0.0){",
    "  float az = atan(d.x, d.z); float band = gFBM3(vec3(az * 3.0, uT * 0.05, 0.0)); float cur = gFBM(vec3(az * 26.0 + band * 6.0, uT * 0.12, d.y * 2.0));",
    "  float v = smoothstep(0.05, 0.22, d.y) * smoothstep(0.75, 0.25, d.y) * smoothstep(0.45, 0.75, band + 0.25);",
    "  float rays = pow(cur, 2.0) * v; vec3 ac = mix(gSR(vec3(0.15, 0.95, 0.45)), gSR(vec3(0.75, 0.25, 0.70)), smoothstep(0.35, 0.7, d.y));",
    "  c += ac * rays * uAur * nt * 1.6; }",
    " return c; }",
    "vec3 gFog(vec3 c, vec3 wp){ float dist = length(wp - uCam); float f = 1.0 - exp(-dist / uFogD); vec3 d = normalize(wp - uCam); return mix(c, gSky(vec3(d.x, max(d.y, 0.02), d.z)), clamp(f, 0.0, 1.0)); }",
    "vec3 gLit(vec3 alb, vec3 n){ float se = uSunD.y; float day = smoothstep(-0.10, 0.12, se);",
    " float dif = max(dot(n, uSunD), 0.0) * smoothstep(-0.05, 0.08, se) * (1.0 - uOver * 0.85);",
    " vec3 amb = mix(gSR(vec3(0.045, 0.06, 0.10)) * (0.6 + uMoon), gSR(vec3(0.38, 0.45, 0.55)), day) * (0.55 + 0.45 * n.y) * (1.0 - uOver * 0.4);",
    " return alb * (uSunC * dif * 1.25 + amb); }",
    ""].join("\n");

  G.skyDome = function (SU, radius) {
    var m = new T.Mesh(new T.SphereGeometry(radius || 60000, 64, 32), G.mat({
      uniforms: SU, side: T.BackSide, depthWrite: false,
      vs: "varying vec3 vD; void main(){ vD = normalize(position); vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: G.SETGLSL + "\nvarying vec3 vD; void main(){ //BEGIN\n vec3 d = normalize(vD); vec3 c = gSky(d); if (d.y < 0.0) c = mix(c, gSky(vec3(d.x, 0.01, d.z)) * 0.6, smoothstep(0.0, -0.1, d.y)); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    m.renderOrder = -100; m.frustumCulled = false; m.userData.follow = true;
    return m;
  };

  // ---------------------------------------------------------------- terrain
  // opt: { size (m), n (grid), h(x, z) -> m, kind: 0 coast/steppe, 1 alpine (Ararat), 2 seabed/trench rock, 3 ice shelf, 4 snow/firn }
  G.terrain = function (SU, opt) {
    var S = opt.size, N = opt.n, g = new T.PlaneGeometry(S, S, N, N).rotateX(-Math.PI / 2), p = g.attributes.position;
    var hmin = 1e9, hmax = -1e9, HD = new Float32Array((N + 1) * (N + 1));
    for (var i = 0; i < p.count; i++) { var y = opt.h(p.getX(i), p.getZ(i)); p.setY(i, y); HD[i] = y; if (y < hmin) hmin = y; if (y > hmax) hmax = y; }
    g.computeVertexNormals();
    // height texture (for water depth and foam): row 0 = -S/2 in z
    var ht = new T.DataTexture(HD, N + 1, N + 1, T.RedFormat, T.FloatType); ht.magFilter = ht.minFilter = T.LinearFilter; ht.needsUpdate = true;
    var u = Object.assign({}, SU, { uKind: U(opt.kind || 0), uS: U(S), uHT: ht && U(ht) });
    var me = new T.Mesh(g, G.mat({
      uniforms: u,
      vs: "varying vec3 vP, vN; void main(){ vP = position; vN = normal; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: G.SETGLSL + [
        "\nuniform float uKind, uWet, uLevel, uRain; varying vec3 vP, vN;",
        "void main(){ //BEGIN",
        " vec3 n = normalize(vN); float slope = 1.0 - n.y; float hgt = vP.y;",
        " float d1 = gFBM(vP * 0.004), d2 = gFBM(vP * 0.05), d3 = gVN(vP * 0.6);",
        " vec3 alb;",
        " if (uKind < 0.5){", // Levant coast: dry grass, scrub, limestone, beach sand
        "  vec3 grass = mix(gSR(vec3(0.33, 0.36, 0.17)), gSR(vec3(0.52, 0.48, 0.28)), d1);",
        "  vec3 scrub = gSR(vec3(0.19, 0.24, 0.12)) * (0.7 + 0.6 * d2);",
        "  vec3 rock = mix(gSR(vec3(0.60, 0.57, 0.50)), gSR(vec3(0.42, 0.39, 0.34)), d2);",
        "  vec3 sand = gSR(vec3(0.78, 0.70, 0.55)) * (0.85 + 0.2 * d3);",
        "  alb = mix(grass, scrub, smoothstep(0.45, 0.65, d2 + d1 * 0.3));",
        "  alb = mix(alb, rock, smoothstep(0.18, 0.35, slope + (d2 - 0.5) * 0.2));",
        "  alb = mix(sand, alb, smoothstep(2.0, 9.0, hgt + d2 * 4.0));",
        "  alb = mix(alb, gSR(vec3(0.34, 0.30, 0.24)), smoothstep(0.5, -3.0, hgt));",
        " } else if (uKind < 1.5){", // Ararat: steppe, lava rock, scree, snow and ice above ~4,000 m
        "  vec3 steppe = mix(gSR(vec3(0.42, 0.38, 0.24)), gSR(vec3(0.30, 0.31, 0.17)), d1);",
        "  vec3 lava = mix(gSR(vec3(0.22, 0.19, 0.17)), gSR(vec3(0.36, 0.30, 0.26)), d2) * (0.8 + 0.4 * d3);",
        "  vec3 scree = gSR(vec3(0.46, 0.42, 0.38)) * (0.8 + 0.3 * d2);",
        "  alb = mix(steppe, lava, smoothstep(1700.0, 2600.0, hgt + d1 * 600.0));",
        "  alb = mix(alb, scree, smoothstep(0.25, 0.45, slope) * smoothstep(1500.0, 2500.0, hgt));",
        "  float sn = smoothstep(3750.0, 4300.0, hgt + (d1 - 0.5) * 900.0 + (0.5 - slope) * 600.0) * (1.0 - smoothstep(0.55, 0.85, slope));",
        "  alb = mix(alb, gSR(vec3(0.90, 0.92, 0.95)) * (0.9 + 0.1 * d3), sn);",
        "  alb = mix(alb, alb * 0.55, uWet * smoothstep(uLevel + 40.0, uLevel - 5.0, hgt));",
        "  alb = mix(alb, gSR(vec3(0.30, 0.27, 0.21)), 0.6 * uWet * smoothstep(uLevel + 300.0, uLevel, hgt));",
        " } else if (uKind < 2.5){", // abyssal rock and sediment
        "  vec3 sed = mix(gSR(vec3(0.40, 0.37, 0.31)), gSR(vec3(0.28, 0.26, 0.23)), d2);",
        "  vec3 rk = mix(gSR(vec3(0.16, 0.15, 0.14)), gSR(vec3(0.30, 0.28, 0.25)), d2 * d3);",
        "  alb = mix(sed, rk, smoothstep(0.25, 0.5, slope));",
        " } else {", // ice shelf top: wind-packed snow, sastrugi
        "  alb = gSR(vec3(0.90, 0.93, 0.97)) * (0.88 + 0.12 * d2) * (0.92 + 0.08 * d3);",
        "  alb = mix(alb, gSR(vec3(0.62, 0.76, 0.86)), smoothstep(0.3, 0.7, slope) * 0.6);",
        " }",
        " vec3 nn = normalize(n + vec3(d3 - 0.5, 0.0, gVN(vP.zyx * 0.6) - 0.5) * 0.25);",
        " vec3 c = gLit(alb, nn);",
        " c = gFog(c, vP);",
        " gl_FragColor = vec4(c, 1.0); //TONE",
        "}"].join("\n")
    }));
    me.userData.H = { data: HD, N: N, S: S, min: hmin, max: hmax, tex: ht };
    me.userData.hAt = function (x, z) {
      var fx = (x / S + 0.5) * N, fz = (z / S + 0.5) * N, i = G.clamp(Math.floor(fx), 0, N - 1), j = G.clamp(Math.floor(fz), 0, N - 1), a = fx - i, b = fz - j, W = N + 1;
      var h00 = HD[j * W + i], h10 = HD[j * W + i + 1], h01 = HD[(j + 1) * W + i], h11 = HD[(j + 1) * W + i + 1];
      return h00 * (1 - a) * (1 - b) + h10 * a * (1 - b) + h01 * (1 - a) * b + h11 * a * b;
    };
    return me;
  };

  // ---------------------------------------------------------------- water surface with depth colour and shore foam
  G.water = function (SU, terr, size, opt) {
    opt = opt || {};
    var u = Object.assign({}, SU, { uHT: U(terr ? terr.userData.H.tex : null), uS: U(terr ? terr.userData.H.S : 1), uHas: U(terr ? 1 : 0), uMud: U(opt.mud || 0), uWv: U(opt.waves || 1), uY: U(0) });
    var g = new T.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2);
    var me = new T.Mesh(g, G.mat({
      uniforms: u, transparent: true, depthWrite: true,
      vs: "uniform float uY; varying vec3 vP; void main(){ vP = position; vP.y += uY; vec4 mvPosition = modelViewMatrix * vec4(vP, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: G.SETGLSL + [
        "\nuniform sampler2D uHT; uniform float uS, uHas, uMud, uWv, uY, uRain; varying vec3 vP;",
        "float wav(vec2 p){ return sin(dot(p, vec2(0.021, 0.013)) + uT * 0.9) * 0.5 + sin(dot(p, vec2(-0.017, 0.029)) + uT * 1.3) * 0.35 + (gVN(vec3(p * 0.15, uT * 0.5)) - 0.5) * 0.6 + (gVN(vec3(p * 0.9, uT * 1.1)) - 0.5) * 0.25; }",
        "void main(){ //BEGIN",
        " vec2 q = vP.xz; float e = 0.6;",
        " float hx = wav(q + vec2(e, 0.0)) - wav(q - vec2(e, 0.0)), hz = wav(q + vec2(0.0, e)) - wav(q - vec2(0.0, e));",
        " float rr = uRain * (gVN(vec3(q * 3.0, uT * 8.0)) - 0.5);",
        " vec3 n = normalize(vec3(-(hx + rr) * 0.35 * uWv, 1.0, -(hz - rr) * 0.35 * uWv));",
        " vec3 V = normalize(uCam - vP); float dist = length(uCam - vP);",
        " n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(400.0, 6000.0, dist) * 0.8));",
        " float fr = 0.02 + 0.98 * pow(1.0 - max(dot(V, n), 0.0), 5.0);",
        " vec3 rd = reflect(-V, n); rd.y = abs(rd.y); vec3 refl = gSky(rd);",
        " float depth = 60.0; if (uHas > 0.5){ vec2 tc = q / uS + 0.5; float hb = texture2D(uHT, vec2(tc.x, 1.0 - tc.y)).r; depth = uY - hb; if (tc.x < 0.0 || tc.x > 1.0 || tc.y < 0.0 || tc.y > 1.0) depth = 400.0; }",
        " if (depth < -0.5) discard;",
        " vec3 deep = mix(gSR(vec3(0.010, 0.050, 0.075)), gSR(vec3(0.10, 0.09, 0.07)), uMud);",
        " vec3 shal = mix(gSR(vec3(0.06, 0.32, 0.33)), gSR(vec3(0.36, 0.30, 0.21)), uMud);",
        " vec3 body = mix(shal, deep, 1.0 - exp(-max(depth, 0.0) / 9.0));",
        " vec3 c = gLit(body, vec3(0.0, 1.0, 0.0)) * 0.9 + refl * fr;",
        " float foam = smoothstep(2.5, 0.0, depth) * (0.55 + 0.45 * gVN(vec3(q * 0.4, uT * 0.7)));",
        " foam += smoothstep(0.72, 0.9, gVN(vec3(q * 0.08, uT * 0.2)) * (0.6 + 0.4 * uWv)) * 0.25 * uWv;",
        " c = mix(c, gLit(vec3(0.85), vec3(0.0, 1.0, 0.0)), clamp(foam, 0.0, 1.0));",
        " float a = clamp(0.55 + 0.45 * (1.0 - exp(-max(depth, 0.0) / 3.0)) + fr, 0.0, 1.0);",
        " c = gFog(c, vP);",
        " gl_FragColor = vec4(c, a); //TONE",
        "}"].join("\n")
    }));
    me.renderOrder = 2;
    return me;
  };

  // ---------------------------------------------------------------- particles that follow the camera (rain, snow, hail, marine snow)
  // kind: 0 rain streaks, 1 snow flakes, 2 hail, 3 marine snow (lit by the camera lamp)
  G.precip = function (SU, kind, count, box) {
    var rnd = G.rng(1000 + kind), P = new Float32Array(count * 3), A = new Float32Array(count);
    for (var i = 0; i < count; i++) { P[i * 3] = rnd() * box; P[i * 3 + 1] = rnd() * box; P[i * 3 + 2] = rnd() * box; A[i] = rnd(); }
    var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("aR", new T.BufferAttribute(A, 1));
    var u = Object.assign({}, SU, { uB: U(box), uK: U(kind), uA: U(0), uWind: U(new T.Vector3(0, 0, 0)), uPx: U(innerHeight), uFall: U([9, 1.2, 14, 0.04][kind]) });
    var pts = new T.Points(g, G.mat({
      uniforms: u, transparent: true, depthWrite: false, blending: kind === 0 ? T.NormalBlending : T.NormalBlending,
      vs: G.SETGLSL + [
        "\nattribute float aR; uniform float uB, uK, uA, uPx, uFall; uniform vec3 uWind; varying float vA, vR;",
        "void main(){",
        " vec3 off = uWind * uT + vec3(sin(uT * 0.7 + aR * 30.0), 0.0, cos(uT * 0.5 + aR * 20.0)) * (uK > 0.5 && uK < 1.5 ? 0.6 : 0.0);",
        " off.y -= uT * uFall * (0.75 + 0.5 * aR);",
        " vec3 p = mod(position + off - uCam, uB) - uB * 0.5 + uCam;",
        " vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;",
        " float d = max(-mvPosition.z, 0.05);",
        " float sz = uK < 0.5 ? 0.9 : uK < 1.5 ? 0.035 : uK < 2.5 ? 0.02 : 0.012;",
        " gl_PointSize = clamp(sz * uPx / d * (uK < 0.5 ? 0.06 : 1.0) + (uK < 0.5 ? 6.0 : 0.0), 1.0, uK < 0.5 ? 40.0 : 24.0);",
        " vA = uA * smoothstep(uB * 0.5, uB * 0.3, length(p - uCam)) * smoothstep(0.2, 1.5, d); vR = aR;",
        " //END\n}"].join("\n"),
      fs: G.SETGLSL + [
        "\nuniform float uK; varying float vA, vR;",
        "void main(){ //BEGIN",
        " vec2 d = gl_PointCoord - 0.5; float a;",
        " if (uK < 0.5) a = smoothstep(0.05, 0.0, abs(d.x)) * smoothstep(0.5, 0.2, abs(d.y)) * 0.35;",
        " else a = smoothstep(0.5, 0.15, length(d));",
        " vec3 c = uK < 0.5 ? gSR(vec3(0.75, 0.80, 0.85)) : uK < 2.5 ? gSR(vec3(0.95, 0.97, 1.0)) : gSR(vec3(0.85, 0.82, 0.75));",
        " c = gLit(c, vec3(0.0, 1.0, 0.0)) + (uK > 2.5 ? c * 0.5 : vec3(0.0));",
        " gl_FragColor = vec4(c, a * vA); //TONE",
        "}"].join("\n")
    }));
    pts.frustumCulled = false; pts.renderOrder = 20; pts.userData.u = u;
    return pts;
  };

  // ---------------------------------------------------------------- birds (instanced, flapping), Gen 1:20-21
  G.birds = function (SU, count, center, spread, seed) {
    // a gull-like planform: body spindle and two swept, cambered wings (wing weight aW drives the flap)
    var V = [], W = [];
    function tri(a, b, c, wa, wb, wc) { V.push.apply(V, a); V.push.apply(V, b); V.push.apply(V, c); W.push(wa, wb, wc); }
    var span = 0.62, chord = 0.17;
    for (var s = -1; s <= 1; s += 2) {
      var r0 = [0.04 * s, 0, -0.06], r1 = [0.04 * s, 0, 0.10], m0 = [0.30 * s * span / 0.62, 0.025, 0.02], m1 = [0.28 * s * span / 0.62, 0.02, 0.10 + chord * 0.2], tip = [span * s, -0.01, 0.14];
      tri(r0, m0, r1, 0, 0.5, 0); tri(r1, m0, m1, 0, 0.5, 0.5); tri(m0, tip, m1, 0.5, 1, 0.5);
    }
    tri([0, 0.02, -0.22], [0.04, 0, 0.05], [-0.04, 0, 0.05], 0, 0, 0); tri([0, 0.02, -0.22], [-0.04, 0, 0.05], [0, -0.03, 0.05], 0, 0, 0); tri([0, 0.02, -0.22], [0, -0.03, 0.05], [0.04, 0, 0.05], 0, 0, 0);
    tri([0.035, 0, 0.05], [0, 0.01, 0.24], [-0.035, 0, 0.05], 0, 0, 0);
    var g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(V, 3)); g.setAttribute("aW", new T.Float32BufferAttribute(W, 1));
    var rnd = G.rng(seed || 5), O = new Float32Array(count * 4);
    for (var i = 0; i < count; i++) { O[i * 4] = (rnd() - 0.5) * spread; O[i * 4 + 1] = (rnd() - 0.5) * spread * 0.25; O[i * 4 + 2] = (rnd() - 0.5) * spread; O[i * 4 + 3] = rnd(); }
    g.setAttribute("aO", new T.InstancedBufferAttribute(O, 4)); g.instanceCount = count;
    var u = Object.assign({}, SU, { uC: U(new T.Vector3().fromArray(center)), uScale: U(1.6), uR: U(spread * 0.6) });
    var me = new T.Mesh(g, G.mat({
      uniforms: u, side: T.DoubleSide,
      vs: G.SETGLSL + [
        "\nattribute float aW; attribute vec4 aO; uniform vec3 uC; uniform float uScale, uR; varying vec3 vP; varying float vW;",
        "void main(){",
        " float ph = uT * (5.5 + aO.w * 2.0) + aO.w * 40.0; float fl = sin(ph) * 0.55 * aW + aW * aW * 0.1;",
        " float gl = smoothstep(0.2, 0.6, sin(uT * 0.3 + aO.w * 12.0)); fl *= 1.0 - gl * 0.85;", // glide phases
        " vec3 p = position * uScale; p.y += fl * abs(p.x);",
        " float ang = uT * (0.05 + aO.w * 0.03) + aO.w * 6.28; vec3 path = vec3(cos(ang), 0.0, sin(ang)) * uR * (0.6 + 0.4 * aO.w);",
        " vec3 dir = normalize(vec3(-sin(ang), 0.0, cos(ang))); vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), dir));",
        " vec3 w = uC + aO.xyz + path + vec3(0.0, sin(uT * 0.4 + aO.w * 9.0) * 6.0, 0.0);",
        " vec3 wp = w + side * p.x + vec3(0.0, p.y, 0.0) + dir * (-p.z);",
        " vP = wp; vW = aW;",
        " vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}"].join("\n"),
      fs: G.SETGLSL + "\nvarying vec3 vP; varying float vW; void main(){ //BEGIN\n vec3 alb = mix(gSR(vec3(0.85, 0.86, 0.86)), gSR(vec3(0.18, 0.18, 0.19)), smoothstep(0.75, 0.95, vW)); vec3 c = gLit(alb, normalize(vec3(0.0, gl_FrontFacing ? 1.0 : -0.4, 0.0))); c = gFog(c, vP); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    me.frustumCulled = false;
    return me;
  };

  // ---------------------------------------------------------------- grazing animals (instanced), Gen 1:24
  G.herd = function (SU, count, terr, center, spread, seed) {
    // a bovid silhouette from merged, tapered pieces (barrel body, neck, head, four legs), ~2.3 m long, ~1.4 m at the withers
    var parts = [];
    function piece(geo, sx, sy, sz, x, y, z, rx, head) {
      geo.scale(sx, sy, sz); if (rx) geo.rotateX(rx); geo.translate(x, y, z);
      var n = geo.attributes.position.count, hd = new Float32Array(n); for (var i = 0; i < n; i++) hd[i] = head ? 1 : 0;
      geo.setAttribute("aH", new T.BufferAttribute(hd, 1)); parts.push(geo);
    }
    piece(new T.SphereGeometry(0.5, 14, 10), 0.85, 1.12, 2.1, 0, 1.12, 0, 0, 0);
    piece(new T.SphereGeometry(0.5, 12, 8), 0.55, 0.62, 1.1, 0, 1.32, -1.05, -0.6, 1);
    piece(new T.SphereGeometry(0.5, 12, 8), 0.42, 0.48, 0.85, 0, 1.12, -1.55, -1.0, 1);
    var legs = [[0.26, -0.72], [-0.26, -0.72], [0.26, 0.72], [-0.26, 0.72]];
    legs.forEach(function (l) { var lg = new T.LatheGeometry([new T.Vector2(0.05, 0), new T.Vector2(0.07, 0.35), new T.Vector2(0.085, 0.7), new T.Vector2(0.11, 0.95)], 6); piece(lg, 1, 1, 1, l[0], 0, l[1], 0, 0); });
    var merged = mergeGeos(parts);
    var g = new T.InstancedBufferGeometry(); g.index = merged.index; g.setAttribute("position", merged.attributes.position); g.setAttribute("normal", merged.attributes.normal); g.setAttribute("aH", merged.attributes.aH);
    var rnd = G.rng(seed || 9), O = new Float32Array(count * 4);
    for (var i = 0; i < count; i++) {
      var a = rnd() * 6.283, r = Math.sqrt(rnd()) * spread, x = center[0] + Math.cos(a) * r, z = center[2] + Math.sin(a) * r * 0.6;
      O[i * 4] = x; O[i * 4 + 1] = terr ? terr.userData.hAt(x, z) : 0; O[i * 4 + 2] = z; O[i * 4 + 3] = rnd();
    }
    g.setAttribute("aO", new T.InstancedBufferAttribute(O, 4)); g.instanceCount = count;
    var me = new T.Mesh(g, G.mat({
      uniforms: SU,
      vs: G.SETGLSL + [
        "\nattribute vec4 aO; attribute float aH; varying vec3 vP, vN; varying float vR;",
        "void main(){",
        " float yaw = aO.w * 6.283 + sin(uT * 0.05 + aO.w * 10.0) * 0.4; vec3 p = position * (0.85 + 0.3 * aO.w);",
        " float graze = smoothstep(-0.2, 0.6, sin(uT * 0.35 + aO.w * 25.0)); if (aH > 0.5){ p.y -= graze * 0.75 * smoothstep(-0.8, -1.7, p.z); }",
        " float c = cos(yaw), s = sin(yaw); vec3 q = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); vec3 n = vec3(c * normal.x - s * normal.z, normal.y, s * normal.x + c * normal.z);",
        " vP = q + aO.xyz + vec3(0.0, -0.05, 0.0); vN = n; vR = aO.w;",
        " vec4 mvPosition = modelViewMatrix * vec4(vP, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}"].join("\n"),
      fs: G.SETGLSL + "\nvarying vec3 vP, vN; varying float vR; void main(){ //BEGIN\n vec3 alb = mix(gSR(vec3(0.33, 0.22, 0.14)), gSR(vec3(0.58, 0.50, 0.40)), step(0.6, vR)) * (0.75 + 0.3 * gVN(vP * 3.0)); alb = mix(alb, gSR(vec3(0.12, 0.10, 0.09)), step(0.85, vR)); vec3 c = gLit(alb, normalize(vN)); c = gFog(c, vP); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    me.frustumCulled = false;
    return me;
  };
  function mergeGeos(list) {
    var pos = [], nor = [], ah = [], idx = [], base = 0;
    list.forEach(function (g) {
      var p = g.attributes.position, n = g.attributes.normal, a = g.attributes.aH;
      for (var i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); ah.push(a.getX(i)); }
      if (g.index) for (i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base); else for (i = 0; i < p.count; i++) idx.push(i + base);
      base += p.count;
    });
    var m = new T.BufferGeometry(); m.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); m.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); m.setAttribute("aH", new T.Float32BufferAttribute(ah, 1)); m.setIndex(idx);
    return m;
  }
  G.mergeGeos = mergeGeos;

  // ---------------------------------------------------------------- impostor trees and shrubs (veg_atlas.webp, CC0 Poly Haven scans), Gen 1:11
  G.trees = function (SU, count, terr, okFn, seed, cells) {
    var rnd = G.rng(seed || 3), O = [], S = terr.userData.H.S, tries = 0;
    cells = cells || [0, 1, 4, 1, 5];
    while (O.length < count * 4 && tries++ < count * 30) {
      var x = (rnd() - 0.5) * S * 0.9, z = (rnd() - 0.5) * S * 0.9, h = terr.userData.hAt(x, z);
      if (!okFn(x, z, h, rnd)) continue;
      O.push(x, h, z, cells[Math.floor(rnd() * cells.length)] + rnd() * 0.5);
    }
    var n = O.length / 4, g = new T.InstancedBufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aO", new T.InstancedBufferAttribute(new Float32Array(O), 4)); g.instanceCount = n;
    var tx = G.tex("veg_atlas.webp");
    var me = new T.Mesh(g, G.mat({
      uniforms: Object.assign({}, SU, { uA: U(tx) }), side: T.DoubleSide,
      vs: G.SETGLSL + [
        "\nattribute vec4 aO; varying vec2 vUv; varying vec3 vP; varying float vC;",
        "void main(){",
        " float cell = floor(aO.w); float rr = fract(aO.w) * 2.0; float hgt = (cell < 3.5 ? 7.0 : 2.2) * (0.7 + 0.6 * rr);",
        " vec3 toC = uCam - aO.xyz; vec3 rt = normalize(vec3(toC.z, 0.0, -toC.x));",
        " float sway = sin(uT * 1.3 + aO.x * 0.1) * 0.03 * position.y * position.y;",
        " vec3 wp = aO.xyz + rt * (position.x * hgt + sway * hgt) + vec3(0.0, position.y * hgt - 0.2, 0.0);",
        " vUv = vec2((cell + position.x + 0.5) / 6.0, position.y); vP = wp; vC = rr;",
        " vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}"].join("\n"),
      fs: G.SETGLSL + "\nuniform sampler2D uA; varying vec2 vUv; varying vec3 vP; varying float vC; void main(){ //BEGIN\n vec4 t = texture2D(uA, vUv); if (t.a < 0.45) discard; vec3 alb = gSR(t.rgb) * (0.85 + 0.25 * vC); vec3 c = gLit(alb, normalize(vec3(0.0, 1.0, 0.0) + (uCam - vP) * 0.0)) * 0.95; c = gFog(c, vP); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    me.frustumCulled = false;
    return me;
  };

  // ---------------------------------------------------------------- the ark (Gen 6:14-16): gopher wood pitched within and without, a window of a cubit above
  G.ark = function (SU) {
    var L = 137.16, B = 22.86, H = 13.72, NL = 72, NV = 28, pos = [], uvs = [], idx = [];
    function plan(s) { var e = Math.abs(2 * s - 1); return Math.max(0.12, Math.pow(1 - Math.pow(e, 5), 0.22)); }
    function sheer(s) { var e = 2 * s - 1; return H * 0.80 * (1 + 0.10 * e * e); }
    // hull: flat bottom, round bilge, near-vertical topsides with slight flare
    for (var i = 0; i <= NL; i++) {
      var s = i / NL, x = (s - 0.5) * L, hb = B / 2 * plan(s), hs = sheer(s), rb = Math.min(3.0, hb * 0.6);
      for (var j = 0; j <= NV; j++) {
        var v = j / NV * 2 - 1, a = Math.abs(v), sg = v < 0 ? -1 : 1, y, z;
        // arc-length parameter: 0..0.35 flat bottom, 0.35..0.55 bilge, 0.55..1 side
        if (a < 0.35) { z = (a / 0.35) * (hb - rb); y = 0; }
        else if (a < 0.55) { var th = (a - 0.35) / 0.2 * Math.PI / 2; z = hb - rb + Math.sin(th) * rb; y = rb - Math.cos(th) * rb; }
        else { var k = (a - 0.55) / 0.45; z = hb + k * 0.35; y = rb + k * (hs - rb); }
        pos.push(x, y, z * sg); uvs.push(s * L, (a < 0.35 ? a * 10 : y + 20) * (1));
      }
    }
    for (i = 0; i < NL; i++) for (j = 0; j < NV; j++) { var q = i * (NV + 1) + j; idx.push(q, q + NV + 1, q + 1, q + 1, q + NV + 1, q + NV + 2); }
    var hull = new T.BufferGeometry(); hull.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); hull.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2)); hull.setIndex(idx); hull.computeVertexNormals();
    // deckhouse: walls rising from the deck to the window gap, then a low pitched roof (overhang 0.6 m)
    var dp = [], du = [], di = [];
    function addQuad(a, b, c, d, ua, ub) { var o = dp.length / 3; dp.push.apply(dp, a.concat(b, c, d)); du.push(ua[0], ua[1], ub[0], ua[1], ub[0], ub[1], ua[0], ub[1]); di.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    var NR = 40;
    for (i = 0; i < NR; i++) {
      var s0 = 0.06 + 0.88 * i / NR, s1 = 0.06 + 0.88 * (i + 1) / NR, x0 = (s0 - 0.5) * L, x1 = (s1 - 0.5) * L;
      var b0 = B / 2 * plan(s0) - 0.6, b1 = B / 2 * plan(s1) - 0.6, y0 = sheer(s0), y1 = sheer(s1), w0 = H - 0.46 - 0.6, w1 = w0;
      // deck surface strip
      addQuad([x0, y0, -b0], [x1, y1, -b1], [x1, y1, b1], [x0, y0, b0], [x0, 0], [x1, b0 * 2]);
      for (var sd = -1; sd <= 1; sd += 2) {
        addQuad([x0, y0, sd * b0], [x1, y1, sd * b1], [x1, w1, sd * b1], [x0, w0, sd * b0], [x0, y0 + 30], [x1, w0 + 30]);
        // roof slope from eave (overhang) to ridge
        addQuad([x0, w0 + 0.46, sd * (b0 + 0.6)], [x1, w1 + 0.46, sd * (b1 + 0.6)], [x1, H + 1.1, 0], [x0, H + 1.1, 0], [x0, 60], [x1, 66]);
      }
    }
    var house = new T.BufferGeometry(); house.setAttribute("position", new T.Float32BufferAttribute(dp, 3)); house.setAttribute("uv", new T.Float32BufferAttribute(du, 2)); house.setIndex(di); house.computeVertexNormals();
    var uM = U(new T.Matrix4());
    var mat = G.mat({
      uniforms: Object.assign({}, SU, { uM: uM }), side: T.DoubleSide,
      vs: "uniform mat4 uM; varying vec2 vUv; varying vec3 vP, vN, vL; void main(){ vUv = uv; vL = position; vN = normalize(mat3(uM) * normal); vP = (uM * vec4(position, 1.0)).xyz; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: G.SETGLSL + [
        "\nuniform float uWet; varying vec2 vUv; varying vec3 vP, vN, vL;",
        "void main(){ //BEGIN",
        " float plank = fract(vUv.y / 0.42); float seam = smoothstep(0.0, 0.06, plank) * smoothstep(1.0, 0.94, plank);",
        " float but = step(0.985, fract(vUv.x / 7.3 + floor(vUv.y / 0.42) * 0.37));",
        " float grain = gVN(vec3(vUv.x * 0.8, vUv.y * 9.0, 0.0)) * 0.6 + gVN(vec3(vUv.x * 6.0, vUv.y * 40.0, 1.0)) * 0.4;",
        " vec3 pitch = gSR(vec3(0.075, 0.060, 0.045)) * (0.75 + 0.5 * grain);",
        " vec3 wood = gSR(vec3(0.36, 0.26, 0.17)) * (0.7 + 0.5 * grain);",
        " float worn = smoothstep(0.62, 0.8, gFBM(vec3(vUv * 0.15, 2.0)));",
        " vec3 alb = mix(pitch, wood, worn * 0.45) * (0.65 + 0.35 * seam) * (1.0 - but * 0.4);",
        " float rr = vUv.y > 59.0 ? 1.0 : 0.0; alb = mix(alb, gSR(vec3(0.12, 0.10, 0.08)) * (0.7 + 0.6 * grain), rr);",
        " vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);",
        " vec3 c = gLit(alb, n); float sp = pow(max(dot(reflect(-uSunD, n), normalize(uCam - vP)), 0.0), 24.0) * 0.12 * (1.0 - uOver); c += uSunC * sp * (0.4 + uWet);",
        " c = gFog(c, vP);",
        " gl_FragColor = vec4(c, 1.0); //TONE",
        "}"].join("\n")
    });
    var grp = new T.Group(); grp.add(new T.Mesh(hull, mat), new T.Mesh(house, mat));
    grp.userData.size = [L, B, H];
    grp.userData.sync = function () { grp.updateMatrix(); uM.value.copy(grp.matrix); };
    return grp;
  };

  // ---------------------------------------------------------------- per-frame helpers
  var vtmp = new T.Vector3();
  G.setTick = function (set, SU, cam, dt) {
    SU.uT.value += dt;
    set.updateMatrixWorld(true);
    vtmp.copy(cam.position); set.worldToLocal(vtmp); SU.uCam.value.copy(vtmp);
    set.children.forEach(function (c) { if (c.userData.follow) { c.position.copy(vtmp); } });
  };
  // sun direction into a set's local frame from the model: elevation (deg) and disc-plane direction (dx, dz) to the subpoint
  var q0 = new T.Vector3(), mi = new T.Matrix4();
  G.setSunDir = function (set, SU, el, dx, dz) {
    var e = el * Math.PI / 180, l = Math.hypot(dx, dz) || 1;
    q0.set(dx / l * Math.cos(e), Math.sin(e), dz / l * Math.cos(e));
    set.updateMatrixWorld(true); mi.copy(set.matrixWorld).invert(); q0.transformDirection(mi);
    SU.uSunD.value.copy(q0).normalize();
    var se = SU.uSunD.value.y, warm = G.smooth(0.35, -0.02, se);
    SU.uSunC.value.set(1.0, 0.95 - 0.35 * warm, 0.88 - 0.6 * warm);
    SU.uNight.value = G.smooth(-0.02, -0.2, se);
  };
  G.sunDirAt = function (la, lo, date) { // model Sun seen from a place: height from EM (daylight model), direction towards its subpoint
    var n = date.getTime() / 86400000 - 10957.5, sd, sl;
    if (window.EM && window.EM.skyAt) { var k = window.EM.skyAt(n); sd = k.sd; sl = k.sl; }
    else { var dy = (n % 365.25 + 365.25) % 365.25; sd = -23.44 * Math.cos((dy + 10 + 79) / 365.25 * 2 * Math.PI); sl = -(((n % 1) + 1) % 1 - 0.5) * 2 * Math.PI; }
    var el;
    if (window.EM && window.EM.elLL) el = window.EM.elLL(Math.max(la, -84), lo, sd, sl);
    else { var D = Math.PI / 180, la2 = Math.max(la, -84) * D, c = Math.sin(la2) * Math.sin(sd * D) + Math.cos(la2) * Math.cos(sd * D) * Math.cos(lo * D - sl); el = Math.max(-34, 90 - Math.acos(G.clamp(c, -1, 1)) / D); }
    var p = G.ll(la, lo), r = (90 - sd) / 180 * G.R, sx = r * Math.sin(sl), sz = r * Math.cos(sl);
    return { el: el, dx: sx - p.x, dz: sz - p.z, dec: sd, lon: sl };
  };
})();
