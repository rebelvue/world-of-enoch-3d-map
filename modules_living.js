// Living earth layer: procedural cloud deck over the disc, aurora curtain at the rim,
// and a tide readout from the Moon's position. Classic script, no external data.
// Host: window.ENOCH_STATE.world, THREE, EM, ENOCH_ON. Self-mounts a toggle button.
(function () {
  "use strict";
  var on = false, group = null, clouds = null, aurora = null, panel = null, btn = null, timer = null;
  function cloudTexture() {
    var c = document.createElement("canvas"); c.width = c.height = 1024;
    var x = c.getContext("2d"), img = x.createImageData(1024, 1024);
    function hash(a, b) { var v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }
    function noise(px, py) {
      var xi = Math.floor(px), yi = Math.floor(py), xf = px - xi, yf = py - yi;
      xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
      return hash(xi, yi) * (1 - xf) * (1 - yf) + hash(xi + 1, yi) * xf * (1 - yf) + hash(xi, yi + 1) * (1 - xf) * yf + hash(xi + 1, yi + 1) * xf * yf;
    }
    for (var j = 0; j < 1024; j++) for (var i = 0; i < 1024; i++) {
      var u = i / 1024 * 2 - 1, v = j / 1024 * 2 - 1, r = Math.hypot(u, v);
      var n = 0, amp = 0.55, f = 5;
      for (var o = 0; o < 5; o++) { n += amp * noise(u * f + 40, v * f + 40); amp *= 0.55; f *= 2.1; }
      var a = Math.max(0, Math.min(1, (n - 0.52) * 2.6)) * Math.max(0, 1 - Math.max(0, r - 0.92) * 8);
      var k = (j * 1024 + i) * 4;
      img.data[k] = 245; img.data[k + 1] = 248; img.data[k + 2] = 252; img.data[k + 3] = a * 205;
    }
    x.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); return t;
  }
  function build() {
    group = new THREE.Group();
    clouds = new THREE.Mesh(new THREE.CircleGeometry(9.9, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, opacity: 0.85 }));
    clouds.position.y = 0.012; clouds.renderOrder = 3; clouds.frustumCulled = false;
    group.add(clouds);
    var auroraMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 } },
      vertexShader: "varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uT; varying vec2 vUv; varying vec3 vP;" +
        "float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }" +
        "float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }" +
        "void main(){ float ang = atan(vP.x, vP.z); float rays = 0.35 + 0.65 * n(vec2(ang * 26.0 + uT * 0.12, vUv.y * 2.0 - uT * 0.05));" +
        " float band = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));" +
        " vec3 col = mix(vec3(0.1, 0.95, 0.45), vec3(0.45, 0.25, 0.9), vUv.y);" +
        " gl_FragColor = vec4(col * rays * band * 0.5, rays * band * 0.5); }"
    });
    aurora = new THREE.Mesh(new THREE.CylinderGeometry(9.85, 9.85, 1.1, 160, 1, true), auroraMat);
    aurora.position.y = 0.55; aurora.renderOrder = 4; aurora.frustumCulled = false;
    group.add(aurora);
    group.visible = false;
    window.ENOCH_STATE.world.add(group);
  }
  function tideText() {
    var st = window.ENOCH_STATE, k = window.EM && EM.skyAt ? EM.skyAt(st.dayT) : null;
    if (!k) return "Tides follow the Moon circuit.";
    var pct = Math.round(EM.illum(k.ph) * 100);
    var spring = pct > 85 || pct < 15;
    return (spring ? "Spring tides" : "Neap tides") + " - Moon " + pct + "% lit, " + EM.phaseName(k.ph) + ". High water follows the Moon overhead point around the disc.";
  }
  function tick() {
    if (!on) return;
    var t = performance.now() / 1000;
    if (clouds) clouds.rotation.y = t * 0.0022;
    if (aurora) aurora.material.uniforms.uT.value = t;
    if (panel) { var tx = panel.querySelector(".enoch-living-text"); if (!tx) { tx = document.createElement("span"); tx.className = "enoch-living-text"; panel.appendChild(tx); } tx.textContent = tideText(); }
    if (window.harkKick) harkKick();
  }
  function mount() {
    if (!window.THREE || !window.ENOCH_STATE || !ENOCH_STATE.world) { setTimeout(mount, 600); return; }
    build();
    btn = document.createElement("button"); btn.id = "enoch-living-btn";
    btn.textContent = "Living earth";
    btn.setAttribute("aria-pressed", "false");
    btn.style.cssText = "position:fixed;left:12px;bottom:300px;z-index:40;padding:9px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(10,16,26,.62);color:#fff;font:13px system-ui;backdrop-filter:blur(8px)";
    panel = document.createElement("div"); panel.id = "enoch-living-panel";
    panel.style.cssText = "position:fixed;left:12px;bottom:344px;z-index:40;max-width:240px;padding:10px 12px;border-radius:14px;background:rgba(10,16,26,.66);color:#eaf2ff;font:12.5px/1.45 system-ui;backdrop-filter:blur(8px);display:none";
    btn.addEventListener("click", function () {
      on = !on; btn.setAttribute("aria-pressed", String(on));
      group.visible = on; panel.style.display = on ? "block" : "none";
      if (on) { tick(); timer = setInterval(tick, 120); } else clearInterval(timer);
      if (window.harkKick) harkKick();
    });
    document.body.appendChild(btn); document.body.appendChild(panel);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  window.ENOCH_LIVING = { toggle: function () { if (btn) btn.click(); }, active: function () { return on; } };
})();
