/* World of Enoch - Genesis modules: 1. Creation timeline (Genesis 1:1-31), step by step on the module's own disc world.
 * Steps (scrub value v = step index + progress): 0 darkness on the deep, 1 light, 2 firmament dividing the waters,
 * 3 dry land, 4 vegetation, 5 luminaries set in the firmament, 6 waters and air filled (coast set, Mount Carmel),
 * 7 land creatures (plain set), 8 "very good" (whole disc).
 */
(function () {
  "use strict";
  var G = window.ENOCH_GENESIS, T = window.THREE, U = G.U;
  G.addStr("en", {
    "c.s0": "Day 1 \u00b7 The deep", "c.s1": "Day 1 \u00b7 Light", "c.s2": "Day 2 \u00b7 The firmament", "c.s3": "Day 3 \u00b7 Dry land", "c.s4": "Day 3 \u00b7 Grass, herb and tree",
    "c.s5": "Day 4 \u00b7 Lights in the firmament", "c.s6": "Day 5 \u00b7 Sea and air filled", "c.s7": "Day 6 \u00b7 Living creatures on the land", "c.s8": "Day 6 \u00b7 Very good",
    "c.n2": "The waters above are lifted onto the vault; the waters below stay on the disc.", "c.n3": "Water level falling: ", "c.n6": "Mount Carmel coast, real scale.", "c.n7": "Plain of Sharon, real scale."
  });
  G.addStr("ro", {
    "c.s0": "Ziua 1 \u00b7 Adancul", "c.s1": "Ziua 1 \u00b7 Lumina", "c.s2": "Ziua 2 \u00b7 Taria", "c.s3": "Ziua 3 \u00b7 Uscatul", "c.s4": "Ziua 3 \u00b7 Iarba, verdeata si pomi",
    "c.s5": "Ziua 4 \u00b7 Luminatori pe tarie", "c.s6": "Ziua 5 \u00b7 Marea si vazduhul pline", "c.s7": "Ziua 6 \u00b7 Vietuitoare pe uscat", "c.s8": "Ziua 6 \u00b7 Foarte bune",
    "c.n2": "Apele de deasupra sunt ridicate pe bolta; apele de dedesubt raman pe disc.", "c.n3": "Nivelul apei scade: ", "c.n6": "Coasta Muntelui Carmel, scara reala.", "c.n7": "Campia Saron, scara reala."
  });
  var VERSES = [["gen1_1", "gen1_2"], ["gen1_3", "gen1_4", "gen1_5"], ["gen1_6", "gen1_7", "gen1_8"], ["gen1_9", "gen1_10"], ["gen1_11", "gen1_13"],
    ["gen1_14", "gen1_16", "gen1_17", "gen1_19"], ["gen1_20", "gen1_21", "gen1_23"], ["gen1_24", "gen1_27"], ["gen1_31"]];
  var ticks = []; for (var i = 0; i < 9; i++) ticks.push({ v: i });
  var W, S, SU, terr, water, birds, herd, trees, pod, podU;
  var mod = {
    label: "g.mode.creation", domain: { min: 0, max: 9, ticks: ticks }, speed: 0.14, start: 0,
    build: function (C) {
      W = G.makeWorld(); C.root.add(W.group); W.group.visible = false;
      // ---- coast set (Mount Carmel, 32.82N 34.96E): sea to the west (local +x), Carmel ridge inland
      S = G.makeSet("life", 32.82, 34.96, 0); SU = G.setUniforms(); SU.uFogD.value = 14000;
      S.add(G.skyDome(SU, 50000));
      terr = G.terrain(SU, {
        size: 40000, n: 256, kind: 0, h: function (x, z) {
          var coast = 700 + 900 * (G.fbm2(z * 0.00025, 3.1, 4) - 0.5) + 250 * (G.fbm2(z * 0.0015, 8.7, 3) - 0.5);
          var d = coast - x; // metres inland (negative offshore)
          if (d < 0) return Math.max(-120, d * 0.018 - 1.5);
          var beach = Math.min(d, 120) * 0.025;
          var ridge = 520 * Math.exp(-Math.pow((x + 7000 + z * 0.35) / 3200, 2)) * (0.55 + 0.6 * G.ridge2(x * 0.00018, z * 0.00018, 5));
          var plain = d * 0.0022 + 22 * G.fbm2(x * 0.0009, z * 0.0009, 4);
          var wadis = -18 * Math.pow(Math.max(0, 1 - Math.abs(G.fbm2(x * 0.0005 + 3, z * 0.0005, 3) - 0.5) * 9), 2) * Math.min(1, d / 800);
          return beach + G.smooth(0, 400, d) * (plain + ridge + wadis);
        }
      });
      S.add(terr);
      water = G.water(SU, terr, 40000, { waves: 0.9 }); S.add(water);
      trees = G.trees(SU, 2600, terr, function (x, z, h, r) { return h > 6 && h < 480 && r() < 0.65 && Math.abs(x + 1800) < 12000 && Math.abs(z) < 9000; }, 11, [1, 1, 0, 4, 5, 4]);
      S.add(trees);
      birds = G.birds(SU, 60, [2230, 26, 360], 110, 21); S.add(birds);
      herd = G.herd(SU, 70, terr, [-2250, 0, -60], 150, 31); S.add(herd);
      pod = dolphins(SU); S.add(pod);
      G.layerOnly(S); C.root.add(S);
    },
    enter: function (C) { W.group.visible = true; S.visible = false; },
    exit: function (C) { W.group.visible = false; S.visible = false; },
    exclusive: true,
    set: function (v, C) {
      var u = W.u, s = Math.min(8, Math.floor(v)), f = v - s, e = G.smooth(0, 1, f);
      function at(k) { return v >= k ? 1 : 0; }
      var life = s === 6 || s === 7;
      S.visible = life; W.group.visible = !life;
      // the deep and darkness (Gen 1:2), lifted by light (Gen 1:3)
      u.uDeep.value = s === 0 ? 1 : s === 1 ? 1 - 0.55 * e : s === 2 ? 0.45 - 0.2 * e : s === 3 ? 0.25 * (1 - G.smooth(0, 0.25, f)) : 0;
      u.uLight.value = s === 0 ? 0.03 : s === 1 ? 0.03 + 0.97 * G.smooth(0, 0.4, f) : 1;
      W.glow.userData.u.uA.value = s === 0 ? 0 : s <= 4 ? (s === 1 ? G.smooth(0, 0.35, f) : 1) * 0.55 : s === 5 ? 0.55 * (1 - e) : 0;
      W.mist.userData.u.uA.value = s === 0 ? 0.25 + 0.55 * G.smooth(0.1, 0.7, f) : s === 1 ? 0.8 * (1 - e) : 0;
      // the light divided from the darkness, Day and Night (Gen 1:4-5)
      u.uDiv.value = s === 1 ? G.smooth(0.45, 0.8, f) : s >= 2 && s <= 4 ? 1 : s === 5 ? 1 - e : 0;
      u.uDivA.value = v * 1.4;
      // the firmament rises from the rim and lifts the waters above (Gen 1:6-8)
      u.uGrow.value = s < 2 ? 0.001 : s === 2 ? Math.max(0.001, G.smooth(0, 0.75, f)) : 1;
      u.uDomeA.value = s < 2 ? 0 : s === 2 ? G.smooth(0, 0.2, f) : 1;
      u.uLift.value = s < 2 ? 0.0005 : s === 2 ? Math.max(0.0005, G.smooth(0.15, 0.9, f)) : 1;
      u.uAbove.value = s < 2 ? 0 : s === 2 ? G.smooth(0.05, 0.3, f) : 1;
      // dry land (Gen 1:9-10): the waters gathered, peaks first
      u.uLevel.value = s <= 2 ? 9000 : s === 3 ? 9000 * Math.pow(1 - G.smooth(0.05, 0.95, f), 1.6) : 0;
      u.uVeg.value = s <= 3 ? 0 : s === 4 ? G.smooth(0.05, 0.95, f) : 1;
      // luminaries (Gen 1:14-19); the stars on the underside of the vault
      u.uSunOn.value = s < 5 ? 0 : s === 5 ? G.smooth(0.1, 0.6, f) : 1;
      u.uStars.value = s < 5 ? 0 : s === 5 ? G.smooth(0.3, 0.9, f) : 1;
      W.sun.visible = s >= 5; W.moon.visible = s >= 5;
      W.sun.userData.u.uA.value = s === 5 ? G.smooth(0.05, 0.4, f) : 1;
      W.moon.userData.u.uA.value = s === 5 ? G.smooth(0.4, 0.8, f) : 1;
      var ang = 1.2 - v * 0.35; // the sun on the middle (equinox) circuit, moving west
      W.setSun(Math.sin(ang) * 5, Math.cos(ang) * 5, 3);
      W.setMoon(Math.sin(ang + 2.6) * 5.6, Math.cos(ang + 2.6) * 5.6, 1.6);
      // coast and plain sets: late-afternoon Sun over the sea (west), elevation by scene
      if (life) {
        var el = s === 6 ? 16 : 24; G.setSunDir(S, SU, el, -1, 0.15); // disc direction ~ west of Carmel
        var p = G.ll(32.82, 34.96), wv = G.ll(32.82, 30.0); G.setSunDir(S, SU, el, wv.x - p.x, wv.z - p.z);
        herd.visible = s === 7; birds.visible = true; pod.visible = s === 6;
      }
      mod.v = v;
    },
    update: function (dt, C) {
      W.tick(dt);
      if (S.visible) { G.setTick(S, SU, C.camera, dt); podU.uT.value = SU.uT.value; }
    },
    shot: function (si) {
      var wp = function (p, t, d) { return { p: p, t: t, dur: d == null ? 3.2 : d, frame: W.group }; };
      var sp = function (p, t, d) { return { p: p, t: t, dur: d == null ? 3.0 : d, frame: S }; };
      switch (si) {
        case 0: return wp([1.6, 0.55, 6.4], [0, 0.0, 2.6], 0);
        case 1: return wp([0, 7.5, 21], [0, 0, 0]);
        case 2: return wp([0, 5.0, 29], [0, 3.2, 0]);
        case 3: var j = G.ll(31.78, 35.22); return wp([j.x + 0.5, 2.2, j.z + 3.4], [j.x, 0, j.z]);
        case 4: var e = G.ll(40, 20); return wp([e.x - 0.8, 3.6, e.z + 5.2], [e.x, 0, e.z + 0.4]);
        case 5: return wp([0.4, 0.9, 9.4], [0, 3.6, 0]);
        case 6: return sp([2650, 30, 520], [600, 18, -120]);
        case 7: var hc = terr.userData.hAt(-2030, 140), ht = terr.userData.hAt(-2250, -60); return sp([-2030, hc + 5, 140], [-2250, ht + 1.5, -60]);
        default: return wp([0, 16, 31], [0, 0, 0], 3.6);
      }
    },
    caption: function (v, si) {
      var q = G.quote(VERSES[si]), note = "";
      if (si === 2) note = G.t("c.n2");
      if (si === 3) note = G.t("c.n3") + G.fmt(Math.round(W.u.uLevel.value)) + " m";
      if (si === 6) note = G.t("c.n6"); if (si === 7) note = G.t("c.n7");
      return { title: G.t("c.s" + si), step: G.t("g.step") + " " + (si + 1) + "/9", text: q.text, ref: q.ref, note: note };
    }
  };
  // a pod of dolphins arcing through the swell (Gen 1:21 "every living creature that moveth, which the waters brought forth")
  function dolphins(SU) {
    var prof = [], i;
    for (i = 0; i <= 16; i++) { var t = i / 16, r = Math.sin(Math.PI * Math.pow(t, 0.8)) * 0.24 * (1 - 0.35 * t); prof.push(new T.Vector2(Math.max(r, 0.005), (t - 0.5) * 2.3)); }
    var body = new T.LatheGeometry(prof, 12); body.rotateX(Math.PI / 2);
    var fin = new T.BufferGeometry(); fin.setAttribute("position", new T.Float32BufferAttribute([0, 0.18, -0.05, 0, 0.5, 0.25, 0, 0.18, 0.35, 0.35, 0, 0.95, -0.35, 0, 0.95, 0, 0, 0.8], 3)); fin.computeVertexNormals();
    [body, fin].forEach(function (g) { var n = g.attributes.position.count; g.setAttribute("aH", new T.BufferAttribute(new Float32Array(n), 1)); });
    var m = G.mergeGeos([body, fin]);
    var g = new T.InstancedBufferGeometry(); g.index = m.index; g.setAttribute("position", m.attributes.position); g.setAttribute("normal", m.attributes.normal);
    var rnd = G.rng(41), N = 14, O = new Float32Array(N * 4);
    for (i = 0; i < N; i++) { O[i * 4] = 2420 + rnd() * 140; O[i * 4 + 1] = 0; O[i * 4 + 2] = 330 + rnd() * 220; O[i * 4 + 3] = rnd(); }
    g.setAttribute("aO", new T.InstancedBufferAttribute(O, 4)); g.instanceCount = N;
    podU = Object.assign({}, SU, { uT: U(0) });
    var me = new T.Mesh(g, G.mat({
      uniforms: podU, side: T.DoubleSide,
      vs: G.SETGLSL + [
        "\nattribute vec4 aO; varying vec3 vP, vN;",
        "void main(){",
        " float per = 3.2 + aO.w * 1.5; float ph = fract(uT / per + aO.w); float jump = ph < 0.42 ? ph / 0.42 : -1.0;",
        " float travel = uT * 7.0 + aO.w * 50.0; float yaw = 2.2 + aO.w * 0.4;",
        " vec3 dir = vec3(cos(yaw), 0.0, sin(yaw));",
        " float hy = jump >= 0.0 ? 4.0 * jump * (1.0 - jump) * 2.2 - 0.4 : -2.5 + 0.4 * sin(uT + aO.w * 9.0);",
        " float pitch = jump >= 0.0 ? (0.5 - jump) * 2.2 : 0.0;",
        " vec3 p = position * (0.9 + 0.3 * aO.w); float cp = cos(pitch), sp = sin(pitch); p = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);",
        " vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), dir)); vec3 wp = aO.xyz + dir * mod(travel, 240.0) + side * p.x + vec3(0.0, p.y + hy, 0.0) - dir * p.z;",
        " vN = side * normal.x + vec3(0.0, normal.y, 0.0) - dir * normal.z; vP = wp;",
        " vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition; //END\n}"].join("\n"),
      fs: G.SETGLSL + "\nvarying vec3 vP, vN; void main(){ //BEGIN\n if (vP.y < -0.6) discard; vec3 n = normalize(vN); vec3 alb = mix(gSR(vec3(0.62, 0.64, 0.66)), gSR(vec3(0.16, 0.18, 0.21)), smoothstep(-0.3, 0.4, n.y)); vec3 c = gLit(alb, n) + pow(max(dot(reflect(-uSunD, n), normalize(uCam - vP)), 0.0), 30.0) * uSunC * 0.4; c = gFog(c, vP); gl_FragColor = vec4(c, 1.0); //TONE\n}"
    }));
    me.frustumCulled = false; return me;
  }
  G.register("creation", mod);
})();
