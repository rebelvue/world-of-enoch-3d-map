/* World of Enoch - Genesis modules: the module's own disc world (used by Creation and Flood, drawn on the genesis camera
 * layer so the map's own world stays untouched). Same frame as index.html: R = 10, dome 10.3, waters above 10.36.
 * Disc imagery: earth_disc_today_4k.webp; relief: height_today.webp (white = 8,848 m) + normal_today_1k.webp.
 */
(function () {
  "use strict";
  var G = window.ENOCH_GENESIS, T = window.THREE, R = G.R, U = G.U;

  G.makeWorld = function () {
    var W = { group: new T.Group(), u: {} };
    W.group.name = "genesis-world"; W.group.userData.genesis = true;
    var map = G.tex("earth_disc_today_4k.webp"), hm = G.tex("height_today.webp"), nm = G.tex("normal_today_1k.webp");
    var u = W.u = {
      uMap: U(map), uH: U(hm), uN: U(nm), uT: U(0),
      uLevel: U(0), uSeaFill: U(1), uVeg: U(1), uDeep: U(0), uAmb: U(0.18), uSunXZ: U(new T.Vector2(0, 5)), uSunOn: U(1),
      uDiv: U(0), uDivA: U(0), uStorm: U(0), uMud: U(0), uWet: U(0), uLight: U(1), uSunCol: U(new T.Vector3(1, 0.96, 0.9))
    };
    // ---- the disc
    var dg = new T.CircleGeometry(R, 256).rotateX(-Math.PI / 2);
    var disc = new T.Mesh(dg, G.mat({
      uniforms: u,
      vs: "varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = position; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: [
        "uniform sampler2D uMap, uH, uN; uniform float uT, uLevel, uSeaFill, uVeg, uDeep, uAmb, uSunOn, uDiv, uDivA, uStorm, uMud, uWet, uLight; uniform vec2 uSunXZ; uniform vec3 uSunCol;",
        "varying vec2 vUv; varying vec3 vW;",
        "void main(){ //BEGIN",
        " vec3 alb = gSR(texture2D(uMap, vUv).rgb);",
        " float h = texture2D(uH, vUv).r * 8848.0;",
        " vec3 nt = texture2D(uN, vUv).rgb * 2.0 - 1.0; vec3 N = normalize(vec3(nt.x * 1.6, max(nt.z, 0.2), -nt.y * 1.6));",
        " float lum = dot(alb, vec3(0.3, 0.59, 0.11));",
        " float isSea = step(h, 1.0) * step(alb.r * 1.08 + 0.002, alb.b);",
        " float snow = smoothstep(0.30, 0.55, lum) * step(alb.b, alb.r * 1.35 + 0.05);",
        // barren ground: the same relief, no plant cover (green pixels become bare soil and rock)
        " float green = smoothstep(-0.004, 0.02, alb.g - alb.r * 0.98);",
        " vec3 soil = mix(gSR(vec3(0.43, 0.36, 0.28)), gSR(vec3(0.58, 0.50, 0.40)), gFBM3(vW * 9.0)) * (0.55 + 1.4 * lum);",
        " vec3 bare = mix(alb, soil, green * (1.0 - snow));",
        " float grow = smoothstep(0.0, 0.12, uVeg * 1.2 - gFBM(vec3(vW.xz * 1.3, 0.0)) * 0.6 + (1.0 - h / 3000.0) * 0.05);",
        " vec3 land = mix(bare, alb, grow);",
        " land *= mix(1.0, 0.62, uWet * (1.0 - snow));",
        // light: before the luminaries a sourceless light (optionally divided), afterwards the sun's local spotlight
        " vec3 Ld = normalize(mix(vec3(0.25, 1.0, 0.15), vec3(uSunXZ.x - vW.x, 3.0, uSunXZ.y - vW.z), uSunOn));",
        " float dS = length(vW.xz - uSunXZ);",
        " float spot = mix(1.0, smoothstep(10.5, 1.5, dS) * 0.92 + 0.08, uSunOn);",
        " float div = mix(1.0, smoothstep(-0.18, 0.28, dot(normalize(vW.xz + 1e-4), vec2(cos(uDivA), sin(uDivA)))), uDiv);",
        " float L = spot * div * uLight;",
        " float dif = max(dot(N, Ld), 0.0) * 0.75 + 0.25;",
        // water: present seas and anything under the water level
        " float wl = smoothstep(-6.0, 6.0, uLevel - h);",
        " float wet = max(isSea * uSeaFill, wl);",
        " float depth = isSea > 0.5 ? max(uLevel, 0.0) + 900.0 : max(uLevel - h, 0.0);",
        " vec2 q = vW.xz * 160.0; float wv = gVN(vec3(q, uT * 0.4)) - gVN(vec3(q * 1.9 + 3.0, uT * 0.6));",
        " vec3 Nw = normalize(vec3(wv * 0.08, 1.0, (gVN(vec3(q.yx * 1.3, uT * 0.5)) - 0.5) * 0.08));",
        " vec3 Vd = normalize(cameraPosition - vW);",
        " float fr = 0.02 + 0.98 * pow(1.0 - max(dot(Vd, Nw), 0.0), 5.0);",
        " vec3 deep = mix(gSR(vec3(0.02, 0.07, 0.13)), gSR(vec3(0.13, 0.12, 0.10)), uMud * 0.8);",
        " vec3 shal = mix(gSR(vec3(0.05, 0.30, 0.34)), gSR(vec3(0.33, 0.28, 0.20)), uMud);",
        " vec3 wc = mix(land * 0.55, shal, 1.0 - exp(-depth / 18.0));",
        " wc = mix(wc, deep, 1.0 - exp(-depth / 380.0));",
        " vec3 skyC = mix(gSR(vec3(0.50, 0.62, 0.78)), gSR(vec3(0.20, 0.22, 0.25)), uStorm);",
        " wc = wc * (0.55 + 0.45 * dif) + skyC * fr * 0.55 * (0.4 + 0.6 * L);",
        " vec3 col = mix(land * dif, wc, wet) * L * uSunCol;",
        " col += (1.0 - L) * mix(land * 0.006, wc * 0.02, wet);", // never pitch black: faint night floor
        " col = mix(col, col * 0.35 + gSR(vec3(0.05, 0.055, 0.06)) * 0.4 * L, uStorm * 0.7);",
        // the primordial deep: dark water everywhere (Gen 1:2)
        " vec3 dk = gSR(vec3(0.010, 0.016, 0.022)) * (0.6 + 0.8 * gFBM(vec3(vW.xz * 3.0, uT * 0.05))) + skyC * fr * 0.02;",
        " col = mix(col, dk, uDeep);",
        " gl_FragColor = vec4(col, 1.0); //TONE",
        "}"].join("\n")
    }));
    disc.name = "genesis-disc"; W.disc = disc; W.group.add(disc);

    // ---- the edge: the ice wall (photographic ice texture) and the outer waters out to the base of the firmament
    var side = new T.Mesh(new T.CylinderGeometry(R, R, 0.5, 512, 1, true), G.mat({
      uniforms: { uI: U(G.tex("ice_wall.webp", { repeat: true })), uL: u.uLight, uDeep: u.uDeep },
      vs: "varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: "uniform sampler2D uI; uniform float uL, uDeep; varying vec2 vUv; varying vec3 vW; void main(){ //BEGIN\n vec3 c = gSR(texture2D(uI, vec2(vUv.x * 160.0, vUv.y * 2.0)).rgb); float rock = smoothstep(0.82, 0.70, vUv.y); c = mix(c, gSR(vec3(0.20, 0.16, 0.13)) * (0.5 + gFBM3(vW * 40.0)), rock); c *= 0.55 * uL * (1.0 - uDeep * 0.97) + 0.01; gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    side.position.y = -0.25; W.group.add(side);
    var outer = new T.Mesh(new T.RingGeometry(R, 10.3, 512, 1).rotateX(-Math.PI / 2), G.mat({
      uniforms: u,
      vs: "varying vec3 vW; void main(){ vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: "uniform float uLight, uDeep, uT, uStorm; varying vec3 vW; void main(){ //BEGIN\n vec3 Vd = normalize(cameraPosition - vW); float fr = 0.02 + 0.98 * pow(1.0 - max(Vd.y, 0.0), 5.0); float ice = smoothstep(10.03, 10.0, length(vW.xz)) + 0.5 * smoothstep(0.62, 0.8, gFBM(vec3(vW.xz * 22.0, 1.0))) * smoothstep(10.12, 10.02, length(vW.xz)); vec3 c = mix(gSR(vec3(0.015, 0.04, 0.07)), gSR(vec3(0.75, 0.80, 0.85)), ice) * 0.6 + gSR(vec3(0.5, 0.6, 0.75)) * fr * 0.35; c *= uLight * (1.0 - uDeep * 0.95); c = mix(c, c * 0.4, uStorm); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    outer.position.y = 0.0002; W.group.add(outer);
    var under = new T.Mesh(new T.CircleGeometry(10.3, 128).rotateX(Math.PI / 2), G.mat({
      uniforms: {}, vs: "varying vec3 vW; void main(){ vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: "varying vec3 vW; void main(){ //BEGIN\n vec3 c = gSR(vec3(0.09, 0.07, 0.06)) * (0.4 + 0.8 * gFBM(vW * 3.0)); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    under.position.y = -0.5; W.group.add(under);

    // ---- the firmament (Gen 1:6-8): a clear vault; uGrow raises it from the rim; up to 8 "windows of heaven" (Gen 7:11)
    var wins = []; for (var i = 0; i < 8; i++) wins.push(new T.Vector4(0, 1, 0, 0));
    u.uGrow = U(1); u.uWin = U(wins); u.uDomeA = U(1);
    var dome = new T.Mesh(new T.SphereGeometry(10.3, 160, 64, 0, Math.PI * 2, 0, Math.PI / 2), G.mat({
      uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide,
      vs: "uniform float uGrow; varying vec3 vW, vN; void main(){ vec3 p = position; p.y *= uGrow; vW = p; vN = normalize(normal * vec3(1.0, 1.0 / max(uGrow, 0.05), 1.0)); vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: [
        "uniform float uT, uGrow, uDomeA, uLight; uniform vec4 uWin[8]; varying vec3 vW, vN;",
        "void main(){ //BEGIN",
        " vec3 Vd = normalize(cameraPosition - vW); float fr = pow(1.0 - abs(dot(Vd, normalize(vN))), 3.0);",
        " vec3 c = gSR(vec3(0.62, 0.78, 0.95)); float a = (0.035 + 0.30 * fr) * uDomeA;",
        " float edge = smoothstep(0.0, 0.25, vW.y / max(uGrow, 0.01));", // the rising rim front
        " vec3 dn = normalize(vec3(vW.x, vW.y / max(uGrow, 0.05), vW.z));",
        " for (int i = 0; i < 8; i++){ vec4 w = uWin[i]; if (w.w > 0.001){",
        "   float d = acos(clamp(dot(dn, w.xyz), -1.0, 1.0)); float rr = 0.035 * w.w;",
        "   float ring = smoothstep(rr * 1.35, rr, d) - smoothstep(rr, rr * 0.75, d);",
        "   float hole = smoothstep(rr, rr * 0.8, d);",
        "   vec3 tg = normalize(cross(w.xyz, vec3(0.0, 1.0, 0.0)) + 1e-4); float s = dot(dn, tg) * 400.0;",
        "   float fall = gVN(vec3(s, dn.y * 30.0 + uT * 3.0, float(i))) * 0.6 + 0.4;",
        "   c = mix(c, mix(gSR(vec3(0.20, 0.32, 0.42)), gSR(vec3(0.75, 0.85, 0.92)), fall), hole);",
        "   a = max(a, hole * 0.92 * uDomeA); c += gSR(vec3(0.9, 0.95, 1.0)) * ring * 0.8; a = max(a, ring * 0.7 * uDomeA); } }",
        " gl_FragColor = vec4(c * (0.35 + 0.65 * uLight), a * edge); //TONE",
        "}"].join("\n")
    }));
    dome.renderOrder = 10; W.dome = dome; W.group.add(dome);

    // ---- the waters above the firmament (Gen 1:7); uLift lifts them from the deep onto the vault
    u.uAbove = U(1); u.uLift = U(1);
    var above = new T.Mesh(new T.SphereGeometry(10.36, 160, 48, 0, Math.PI * 2, 0, Math.PI / 2), G.mat({
      uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide,
      vs: "uniform float uLift; varying vec3 vW, vP; void main(){ vec3 p = position; p.y *= uLift; vP = position; vW = p; vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
      fs: [
        "uniform float uT, uAbove, uLight, uLift; varying vec3 vW, vP;",
        "void main(){ //BEGIN",
        " vec3 n = normalize(vP); float w = gFBM(n * 18.0 + vec3(0.0, uT * 0.02, 0.0)); float w2 = gFBM(n * 70.0 - vec3(uT * 0.03));",
        " vec3 c = mix(gSR(vec3(0.03, 0.12, 0.22)), gSR(vec3(0.18, 0.42, 0.56)), w * 0.8 + w2 * 0.3);",
        " vec3 Vd = normalize(cameraPosition - vW); float fr = pow(1.0 - abs(dot(Vd, n)), 2.0);",
        " c += gSR(vec3(0.6, 0.75, 0.85)) * fr * 0.25;",
        " float a = (0.55 + 0.35 * fr) * uAbove;",
        " gl_FragColor = vec4(c * (0.5 + 0.5 * uLight), a); //TONE",
        "}"].join("\n")
    }));
    above.renderOrder = 5; W.above = above; W.group.add(above);

    // ---- stars on the underside of the firmament (Gen 1:16)
    var rnd = G.rng(77), NS = 5000, sp = new Float32Array(NS * 3), ss = new Float32Array(NS * 2);
    for (i = 0; i < NS; i++) {
      var th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 0.97), r = 10.24;
      sp[i * 3] = Math.sin(ph) * Math.cos(th) * r; sp[i * 3 + 1] = Math.cos(ph) * r; sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
      var m = Math.pow(rnd(), 6); ss[i * 2] = 0.6 + m * 3.2; ss[i * 2 + 1] = rnd();
    }
    var sg = new T.BufferGeometry(); sg.setAttribute("position", new T.BufferAttribute(sp, 3)); sg.setAttribute("aS", new T.BufferAttribute(ss, 2));
    u.uStars = U(1); u.uPx = U(innerHeight * Math.min(devicePixelRatio || 1, 2));
    var stars = new T.Points(sg, G.mat({
      uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vs: "attribute vec2 aS; uniform float uStars, uGrow; varying float vB; varying vec3 vC; void main(){ vec3 p = position; p.y *= uGrow; vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; gl_PointSize = aS.x * (devicePixelRatio_ > 0.0 ? 1.0 : 1.0); vB = uStars * (0.35 + 0.65 * aS.x / 3.8); vC = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.85, 1.0), aS.y); //END\n}".replace("(devicePixelRatio_ > 0.0 ? 1.0 : 1.0)", "1.5"),
      fs: "varying float vB; varying vec3 vC; void main(){ //BEGIN\n vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(vC * vB * a, a * vB); //TONE\n}"
    }));
    stars.frustumCulled = false; stars.renderOrder = 4; W.stars = stars; W.group.add(stars);

    // ---- the two great lights (Gen 1:16): glow sprites standing over their subpoints
    function lightPt(col, size) {
      var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(3), 3));
      var uu = { uC: U(new T.Vector3().fromArray(col)), uS: U(size), uA: U(1), uPh: U(-1), uPx: u.uPx };
      var p = new T.Points(g, G.mat({
        uniforms: uu, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        vs: "uniform float uS, uPx; void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; gl_PointSize = clamp(uS * uPx / max(-mvPosition.z, 0.001), 3.0, 900.0); //END\n}",
        fs: "uniform vec3 uC; uniform float uA, uPh; void main(){ //BEGIN\n vec2 d = (gl_PointCoord - 0.5) * 2.0; float r = length(d); float core = smoothstep(0.16, 0.10, r); float glow = exp(-r * 5.5) * 0.9 + exp(-r * 14.0);" +
          " float lit = 1.0; if (uPh >= 0.0){ float z = sqrt(max(0.0, 1.0 - (r / 0.16) * (r / 0.16))); vec3 n = vec3(d / 0.16, z); vec3 L = vec3(sin(uPh), 0.0, -cos(uPh)); lit = clamp(dot(n, L) * 4.0, 0.06, 1.0); glow *= 0.25; }" +
          " vec3 c = uC * (core * lit * 2.5 + glow * 0.6); gl_FragColor = vec4(c * uA, 1.0); //TONE\n}"
      }));
      p.frustumCulled = false; p.renderOrder = 12; p.userData.u = uu; return p;
    }
    W.sun = lightPt([1.0, 0.86, 0.62], 0.9); W.moon = lightPt([0.85, 0.88, 0.95], 0.35);
    W.group.add(W.sun, W.moon);

    // ---- the light of the first day: a sourceless radiance under the vault
    W.glow = lightPt([1.0, 0.95, 0.85], 14.0); W.glow.position.set(0, 4.5, 0); W.glow.userData.u.uA.value = 0; W.group.add(W.glow);

    // ---- mist over the face of the waters (Gen 1:2) and storm cloud deck (Gen 7)
    function sheet(y, kind) {
      var g = new T.CircleGeometry(R + 0.2, 128).rotateX(-Math.PI / 2);
      var uu = { uT: u.uT, uA: U(0), uL: u.uLight, uK: U(kind), uSunXZ: u.uSunXZ, uSunOn: u.uSunOn };
      var me = new T.Mesh(g, G.mat({
        uniforms: uu, transparent: true, depthWrite: false,
        vs: "varying vec3 vW; void main(){ vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}",
        fs: [
          "uniform float uT, uA, uL, uK, uSunOn; uniform vec2 uSunXZ; varying vec3 vW;",
          "void main(){ //BEGIN",
          " vec2 q = vW.xz; float n;",
          " if (uK < 0.5) { n = gFBM(vec3(q * 1.6 + vec2(uT * 0.02, -uT * 0.013), uT * 0.01)); n = smoothstep(0.42, 0.85, n); }",
          " else { vec2 sw = vec2(gFBM3(vec3(q * 0.6, uT * 0.01)), gFBM3(vec3(q.yx * 0.6, 3.0))) * 2.0; n = gFBM(vec3(q * 2.4 + sw + uT * 0.004, uT * 0.006)); n = smoothstep(0.30, 0.62, n); }",
          " float edge = smoothstep(10.2, 9.6, length(q));",
          " float spot = mix(1.0, smoothstep(10.5, 1.5, length(q - uSunXZ)) * 0.9 + 0.1, uSunOn);",
          " vec3 c = uK < 0.5 ? gSR(vec3(0.62, 0.66, 0.70)) : mix(gSR(vec3(0.16, 0.17, 0.19)), gSR(vec3(0.52, 0.53, 0.55)), n * n);",
          " gl_FragColor = vec4(c * (0.25 + 0.75 * uL * spot), n * uA * edge); //TONE",
          "}"].join("\n")
      }));
      me.position.y = y; me.renderOrder = 3; me.userData.u = uu; return me;
    }
    W.mist = sheet(0.0012, 0); W.cloud = sheet(0.0055, 1);
    W.group.add(W.mist, W.cloud);

    // ---- helpers
    W.setSun = function (x, z, y) { u.uSunXZ.value.set(x, z); W.sun.position.set(x, y == null ? 3 : y, z); };
    W.setMoon = function (x, z, ph) { W.moon.position.set(x, 3, z); W.moon.userData.u.uPh.value = ph == null ? -1 : ph; };
    W.tick = function (dt) { u.uT.value += dt; u.uPx.value = innerHeight * Math.min(devicePixelRatio || 1, 2) * 0.5; };
    // subsolar point from the map's ephemeris when present (EM.skyAt), else a simple day-of-year formula
    W.sunFor = function (date) {
      var n = date.getTime() / 86400000 - 10957.5, dec, lon;
      if (window.EM && window.EM.skyAt) { var k = window.EM.skyAt(n); dec = k.sd; lon = k.sl; }
      else { var dy = (n % 365.25 + 365.25) % 365.25; dec = -23.44 * Math.cos((dy + 10 + 79) / 365.25 * 2 * Math.PI); lon = -((n % 1 + 1) % 1 - 0.5) * 2 * Math.PI; }
      var r = (90 - dec) / 180 * R; return { x: r * Math.sin(lon), z: r * Math.cos(lon), dec: dec, lon: lon };
    };
    G.layerOnly(W.group);
    return W;
  };
})();
