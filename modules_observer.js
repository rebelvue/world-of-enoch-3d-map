/* The World of Enoch: observer mode (ground-level sky view).
 *
 * Classic script, no modules, no external data. Load AFTER the main inline
 * script in index.html:
 *   <script src="modules_observer.js"></script>
 *
 * What it does: an "Observer" button drops the camera to eye height (1.7 m)
 * at the current view centre (or the last searched/selected place), drag to
 * look around (azimuth/elevation), compass heading strip, live Sun/Moon
 * elevation and bearing readout, Exit restores the previous camera exactly.
 *
 * HOST HOOKS NEEDED (minimal, exact). The current plug-in state exposes
 * ENOCH_STATE.camera, .anchor, .sunAltAz, .moonAltAz, .model (EM) and
 * ENOCH_ON("frame"/"select"), which this module uses. It is NOT sufficient
 * on its own because index.html calls controls.update() every frame
 * (camera.lookAt(controls.target)) and host canvas gestures would fight the
 * observer drag. Add these five lines in index.html, next to
 * "ENS.camera = camera; ENS.scene = scene; ENS.toggles = show;":
 *
 *   ENS.controls = controls;   // so observer mode can aim the host camera
 *   ENS.ground = ground;       // ground(x, z) -> terrain height in units
 *   ENS.ll = ll;               // ll(lat, lon) -> [x, z] disc coords
 *   ENS.toLL = toLL;           // toLL(x, z) -> [lat, lon]
 *   ENS.kick = kick;           // wake the render loop
 *
 * And guard the host gesture handlers so they ignore input while observing,
 * e.g. at the top of the canvas pointerdown/pointermove/wheel handlers:
 *
 *   if (window.ENOCH_STATE && ENOCH_STATE.observer) return;
 *
 * (This module sets ENOCH_STATE.observer = true/false and also covers the
 * screen with its own drag overlay, so the guard is belt-and-braces for
 * wheel/pinch handlers bound outside the canvas.)
 *
 * Without the hooks the module still loads and runs best-effort: view centre
 * from harkDbg.model(), disc position from EM.toDisc or the azimuthal
 * formula, eye height over y=0, camera re-aimed every animation frame. It
 * will fight controls.update() and may flicker; the hooks above are the
 * supported wiring.
 *
 * Coordinates: disc units, R = 10 = 20,015 km, north at centre, lon 0 down
 * (+z), +90 E right (+x). Camera and controls.target are anchor-relative
 * between frames; absolute = relative + ENOCH_STATE.anchor. Heading is
 * degrees clockwise from local north (toward the disc centre).
 */
(function () {
  "use strict";
  var KM = 2001.5;                 // km per disc unit
  var EYE = 0.0017 / KM;           // 1.7 m eye height, in disc units
  var DEG = Math.PI / 180;

  var S = null;                    // ENOCH_STATE, resolved lazily
  var active = false;
  var obs = { x: 0, z: 0, y: EYE, az: 0, el: 0.12 };  // absolute disc coords; az = atan2(dx, dz)
  var saved = null;                // previous camera {pos, quat, target}
  var lastPlace = null;            // {lat, lon, name} from select/search

  function state() { return S || (S = window.ENOCH_STATE || null); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function norm360(d) { return ((d % 360) + 360) % 360; }

  function toDisc(lat, lon) {
    var st = state();
    if (st && st.ll) return st.ll(lat, lon);
    if (window.EM && EM.toDisc) { var p = EM.toDisc(lat, lon); return [p[0], p[1]]; }
    var r = (90 - lat) / 180 * 10, a = lon * DEG;
    return [r * Math.sin(a), r * Math.cos(a)];
  }
  function groundY(x, z) {
    var st = state();
    return (st && st.ground) ? st.ground(x, z) : 0;
  }
  // local north points toward the disc centre; east is 90 deg clockwise from it
  function headingOf(dx, dz) {
    var r = Math.hypot(obs.x, obs.z);
    if (r < 1e-9) return norm360(Math.atan2(dx, dz) / DEG + 180);
    var nx = -obs.x / r, nz = -obs.z / r;      // north
    var ex = -nz, ez = nx;                     // east
    return norm360(Math.atan2(dx * ex + dz * ez, dx * nx + dz * nz) / DEG);
  }
  function compassName(h) {
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(h / 45) % 8];
  }

  /* ---------- DOM (portrait-first, safe-area aware, no diacritics) ---------- */
  var css = document.createElement("style");
  css.textContent =
    "#obs-enter{position:fixed;right:calc(12px + env(safe-area-inset-right));" +
    "bottom:calc(148px + env(safe-area-inset-bottom));z-index:60;height:44px;padding:0 16px;" +
    "border-radius:22px;border:1px solid rgba(255,255,255,.25);background:rgba(16,22,34,.72);" +
    "color:#fff;font:500 14px system-ui,sans-serif;backdrop-filter:blur(8px);cursor:pointer}" +
    "#obs-ui{position:fixed;inset:0;z-index:61;display:none;touch-action:none;" +
    "font-family:system-ui,sans-serif;color:#fff;-webkit-user-select:none;user-select:none}" +
    "#obs-ui.on{display:block}" +
    "#obs-compass{position:absolute;top:calc(10px + env(safe-area-inset-top));left:50%;" +
    "transform:translateX(-50%);width:min(320px,86vw);text-align:center;padding:7px 10px;" +
    "border-radius:14px;background:rgba(10,14,24,.55);backdrop-filter:blur(8px);font-size:15px}" +
    "#obs-compass b{font-size:19px;font-variant-numeric:tabular-nums}" +
    "#obs-read{position:absolute;left:50%;transform:translateX(-50%);" +
    "bottom:calc(118px + env(safe-area-inset-bottom));width:min(340px,90vw);text-align:center;" +
    "padding:9px 12px;border-radius:14px;background:rgba(10,14,24,.55);" +
    "backdrop-filter:blur(8px);font-size:13.5px;line-height:1.5;font-variant-numeric:tabular-nums}" +
    "#obs-exit{position:absolute;right:calc(12px + env(safe-area-inset-right));" +
    "bottom:calc(148px + env(safe-area-inset-bottom));height:44px;padding:0 18px;border-radius:22px;" +
    "border:1px solid rgba(255,255,255,.35);background:rgba(120,200,255,.28);color:#fff;" +
    "font:600 14px system-ui,sans-serif;cursor:pointer}" +
    "#obs-hint{position:absolute;left:50%;transform:translateX(-50%);" +
    "bottom:calc(196px + env(safe-area-inset-bottom));font-size:12px;opacity:.75;" +
    "text-shadow:0 1px 6px rgba(0,0,0,.8);pointer-events:none}";
  document.head.appendChild(css);

  var enterBtn = document.createElement("button");
  enterBtn.id = "obs-enter"; enterBtn.type = "button";
  enterBtn.textContent = "Observer";
  enterBtn.setAttribute("aria-label", "Enter observer mode at the view centre");
  document.body.appendChild(enterBtn);

  var ui = document.createElement("div");
  ui.id = "obs-ui";
  ui.innerHTML =
    '<div id="obs-compass"><b id="obs-head">--</b> <span id="obs-card"></span></div>' +
    '<div id="obs-hint">Drag to look around</div>' +
    '<div id="obs-read"></div>' +
    '<button id="obs-exit" type="button">Exit observer</button>';
  document.body.appendChild(ui);
  var headEl = ui.querySelector("#obs-head"),
      cardEl = ui.querySelector("#obs-card"),
      readEl = ui.querySelector("#obs-read");

  /* ---------- camera ---------- */
  function apply() {
    var st = state(); if (!st || !st.camera) return;
    var cam = st.camera, a = st.anchor || { x: 0, z: 0 };
    var ce = Math.cos(obs.el);
    var dx = Math.sin(obs.az) * ce, dy = Math.sin(obs.el), dz = Math.cos(obs.az) * ce;
    cam.position.set(obs.x - a.x, obs.y, obs.z - a.z);
    var tx = cam.position.x + dx, ty = cam.position.y + dy, tz = cam.position.z + dz;
    if (st.controls && st.controls.target) st.controls.target.set(tx, ty, tz);
    cam.lookAt(tx, ty, tz);
    if (st.kick) st.kick(); else if (window.harkKick) window.harkKick();
  }

  function readout() {
    var st = state(); if (!st) return;
    var dx = Math.sin(obs.az), dz = Math.cos(obs.az);
    var h = headingOf(dx, dz);
    headEl.textContent = Math.round(h) + "\u00b0";
    cardEl.textContent = compassName(h);
    function body(name, altAz) {
      if (!altAz) return name + " --";
      var el = altAz[0], az = altAz[1];
      var bh = headingOf(Math.sin(az), Math.cos(az));
      return name + " " + el.toFixed(1) + "\u00b0 " +
        (el > 0 ? "up" : "below horizon") + ", bearing " +
        Math.round(bh) + "\u00b0 " + compassName(bh);
    }
    var extra = "";
    if (window.harkDbg && harkDbg.model && st.toLL) {
      var ll = st.toLL(obs.x, obs.z), m = harkDbg.model(ll[0], ll[1]);
      if (m) extra = "<br>Moon " + Math.round(m.moonPct) + "% lit, " + m.phase +
        " \u00b7 Gate " + m.gate;
    }
    readEl.innerHTML = body("Sun", st.sunAltAz) + "<br>" +
      body("Moon", st.moonAltAz) + extra;
  }

  var raf = 0;
  function loop() {
    if (!active) return;
    apply(); readout();
    raf = requestAnimationFrame(loop);
  }

  function enter(place) {
    var st = state();
    if (!st || !st.camera || active) return;
    var lat, lon;
    if (place && place.lat != null) { lat = place.lat; lon = place.lon; }
    else if (lastPlace) { lat = lastPlace.lat; lon = lastPlace.lon; }
    else if (window.harkDbg && harkDbg.model) {
      var m = harkDbg.model(); lat = m.la; lon = m.lo;   // current view centre
    } else { lat = 45; lon = 25; }
    var p = toDisc(lat, lon);
    obs.x = p[0]; obs.z = p[1];
    obs.y = groundY(obs.x, obs.z) + EYE;
    // start looking toward the Sun if it is up, else north (disc centre)
    if (st.sunAltAz && st.sunAltAz[0] > -2) obs.az = st.sunAltAz[1];
    else obs.az = Math.atan2(-obs.x, -obs.z);
    obs.el = 0.12;
    var cam = st.camera;
    saved = {
      pos: cam.position.clone(), quat: cam.quaternion.clone(),
      target: (st.controls && st.controls.target) ? st.controls.target.clone() : null
    };
    active = true; st.observer = true;
    ui.classList.add("on"); enterBtn.style.display = "none";
    apply(); readout(); loop();
  }

  function exit() {
    var st = state(); if (!active) return;
    active = false;
    if (st) st.observer = false;
    cancelAnimationFrame(raf);
    ui.classList.remove("on"); enterBtn.style.display = "";
    if (st && st.camera && saved) {
      st.camera.position.copy(saved.pos);
      st.camera.quaternion.copy(saved.quat);
      if (saved.target && st.controls && st.controls.target)
        st.controls.target.copy(saved.target);
      if (st.kick) st.kick(); else if (window.harkKick) window.harkKick();
    }
    saved = null;
  }

  /* ---------- drag look-around ---------- */
  var drag = null;
  ui.addEventListener("pointerdown", function (e) {
    if (e.target.id === "obs-exit") return;
    drag = { x: e.clientX, y: e.clientY };
    ui.setPointerCapture(e.pointerId);
  });
  ui.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var k = 2.6 / Math.max(innerWidth, innerHeight);   // full swipe ~ 150 deg
    obs.az -= (e.clientX - drag.x) * k;                // drag right, view turns left (grab the sky)
    obs.el = clamp(obs.el + (e.clientY - drag.y) * k, -0.45, 1.45);
    drag = { x: e.clientX, y: e.clientY };
    apply(); readout();
  });
  function endDrag() { drag = null; }
  ui.addEventListener("pointerup", endDrag);
  ui.addEventListener("pointercancel", endDrag);
  ui.querySelector("#obs-exit").addEventListener("click", exit);
  enterBtn.addEventListener("click", function () { enter(); });
  addEventListener("keydown", function (e) {
    if (active && e.key === "Escape") exit();
  });

  /* ---------- host events ---------- */
  if (window.ENOCH_ON) {
    ENOCH_ON("select", function (d) {
      if (d && d.lat != null) lastPlace = { lat: d.lat, lon: d.lon, name: d.name };
    });
    ENOCH_ON("frame", function () { if (active) { apply(); readout(); } });
  }

  window.ENOCH_OBSERVER = {
    enter: enter, exit: exit,
    get active() { return active; },
    look: function (azDeg, elDeg) {   // disc-coords azimuth, for tests/share links
      obs.az = azDeg * DEG; obs.el = clamp(elDeg * DEG, -0.45, 1.45);
      if (active) { apply(); readout(); }
    }
  };
})();
