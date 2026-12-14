// Genesis creation sequence, in-engine. The real 3D scene is the film:
// black, light, firmament, waters, land, lights in the firmament, title.
// Overlay is only letterbox, captions and fades. 12 seconds, skippable.
(function () {
  "use strict";
  try { if (sessionStorage.getItem("enoch-intro") && !/[?&]intro/.test(location.search)) return; } catch (e) {}
  var DUR = 12000, t0 = null, done = false, saved = null;
  var wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;inset:0;z-index:200;pointer-events:auto;cursor:pointer";
  wrap.innerHTML =
    '<div id="gi-black" style="position:absolute;inset:0;background:#000;opacity:1"></div>' +
    '<div id="gi-top" style="position:absolute;left:0;right:0;top:0;height:11vh;background:#000"></div>' +
    '<div id="gi-bot" style="position:absolute;left:0;right:0;bottom:0;height:11vh;background:#000"></div>' +
    '<div id="gi-cap" style="position:absolute;left:6vw;right:6vw;bottom:15vh;text-align:center;color:#f2f6ff;font-family:Georgia,serif;font-size:clamp(17px,3.4vw,30px);letter-spacing:.04em;text-shadow:0 2px 18px #000;opacity:0"></div>' +
    '<div id="gi-ref" style="position:absolute;left:0;right:0;bottom:12.2vh;text-align:center;color:#9db8dd;font:12px system-ui;letter-spacing:.22em;opacity:0"></div>' +
    '<div id="gi-title" style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0">' +
    '<div style="color:#f6f9ff;font-family:Georgia,serif;font-weight:600;font-size:clamp(26px,6vw,58px);letter-spacing:.14em;text-shadow:0 2px 26px #000;text-align:center">THE WORLD OF ENOCH</div>' +
    '<div style="color:#c8dcf6;font:13px system-ui;letter-spacing:.08em;margin-top:14px;text-shadow:0 1px 12px #000">The firmament, the gates of the sun, and the ends of the earth</div></div>';
  document.body.appendChild(wrap);
  var black = wrap.querySelector("#gi-black"), cap = wrap.querySelector("#gi-cap"),
      ref = wrap.querySelector("#gi-ref"), title = wrap.querySelector("#gi-title");
  var ACTS = [
    [0.02, 0.16, "In the beginning God created the heaven and the earth.", "GENESIS 1:1"],
    [0.18, 0.34, "And God said, Let there be light: and there was light.", "GENESIS 1:3"],
    [0.36, 0.52, "Let there be a firmament in the midst of the waters.", "GENESIS 1:6"],
    [0.54, 0.68, "Let the waters be gathered together, and let the dry land appear.", "GENESIS 1:9"],
    [0.70, 0.84, "Let there be lights in the firmament of the heaven.", "GENESIS 1:14"]
  ];
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function ease(t) { return t * t * (3 - 2 * t); }
  // camera keyframes: [t, pos, target] in disc units (R=10)
  var KEYS = [
    [0.00, [0, 26, 34], [0, 0, 0]],
    [0.20, [6, 10, 20], [0, 1, 0]],
    [0.42, [13, 3.2, 9], [0, 1.4, 0]],
    [0.62, [7, 5.5, 15], [0, 0.6, 0]],
    [0.82, [0, 13, 24], [0, 0.4, 0]],
    [1.00, [0, 16, 27], [0, 0.4, 0]]
  ];
  function camAt(t, camera, controls) {
    var a = KEYS[0], b = KEYS[KEYS.length - 1];
    for (var i = 0; i < KEYS.length - 1; i++) if (t >= KEYS[i][0] && t <= KEYS[i + 1][0]) { a = KEYS[i]; b = KEYS[i + 1]; break; }
    var k = ease(seg(t, a[0], b[0]));
    for (var j = 0; j < 3; j++) {
      camera.position.setComponent(j, a[1][j] + (b[1][j] - a[1][j]) * k);
      controls.target.setComponent(j, a[2][j] + (b[2][j] - a[2][j]) * k);
    }
    camera.lookAt(controls.target);
  }
  function frame(now) {
    if (done) return;
    var S = window.ENOCH_STATE;
    if (!S || !S.camera || !S.controls) { requestAnimationFrame(frame); return; }
    if (t0 === null) {
      t0 = now;
      saved = { pos: S.camera.position.clone(), tgt: S.controls.target.clone(),
                dome: S.toggles.dome, sky: S.toggles.sky, cities: S.toggles.cities, borders: S.toggles.borders };
      S.controls.enabled = false;
      S.toggles.dome = false; S.toggles.sky = false; S.toggles.cities = false; S.toggles.borders = false;
    }
    var t = (now - t0) / DUR;
    if (t >= 1) return finish();
    // creation order: light (sky) -> firmament (dome) -> land detail (cities/borders)
    S.toggles.sky = t > 0.2;
    S.toggles.dome = t > 0.4;
    S.toggles.cities = t > 0.58 && saved.cities;
    S.toggles.borders = t > 0.58 && saved.borders;
    black.style.opacity = String(1 - ease(seg(t, 0.14, 0.3)) * 0.96 - ease(seg(t, 0.9, 1)) * 0.04);
    camAt(t, S.camera, S.controls);
    var shown = false;
    ACTS.forEach(function (a) {
      if (t >= a[0] && t <= a[1]) {
        shown = true;
        cap.textContent = a[2]; ref.textContent = a[3];
        var o = ease(seg(t, a[0], a[0] + 0.035)) * (1 - ease(seg(t, a[1] - 0.035, a[1])));
        cap.style.opacity = String(o); ref.style.opacity = String(o * 0.85);
      }
    });
    if (!shown) { cap.style.opacity = "0"; ref.style.opacity = "0"; }
    title.style.opacity = String(ease(seg(t, 0.86, 0.94)) * (1 - ease(seg(t, 0.97, 1))));
    if (S.kick) S.kick();
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return; done = true;
    try { sessionStorage.setItem("enoch-intro", "1"); } catch (e) {}
    var S = window.ENOCH_STATE;
    if (S && saved) {
      S.toggles.dome = saved.dome; S.toggles.sky = saved.sky;
      S.toggles.cities = saved.cities; S.toggles.borders = saved.borders;
      S.camera.position.copy(saved.pos); S.controls.target.copy(saved.tgt);
      S.controls.enabled = true; S.controls.update();
      if (S.kick) S.kick();
    }
    wrap.style.transition = "opacity .6s"; wrap.style.opacity = "0";
    setTimeout(function () { wrap.remove(); }, 620);
  }
  wrap.addEventListener("pointerdown", finish);
  addEventListener("keydown", finish, { once: true });
  requestAnimationFrame(frame);
  window.ENOCH_INTRO = { skip: finish };
})();
