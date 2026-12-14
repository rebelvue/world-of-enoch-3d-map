/* World of Enoch - distance and flight-time tool (classic script, no ES modules).
 *
 * Host hooks (all optional, read at use time so load order after enoch_sky.js is enough):
 *   window.EM.toDisc(lat, lon)   disc-plane position [x, z] in scene units (fitted layout plugs in here);
 *                                falls back to the azimuthal formula r = (90 - lat) / 180 * 10.
 *   window.EM.KM                 km per scene unit (default 2001.5).
 *   window.ENOCH_STATE.world     THREE.Group carrying the floating-origin offset; the route line is
 *                                added there in absolute disc coords when present.
 *   window.THREE                 used only for the route line; the tool works without it.
 *   window.ENOCH_ON("frame", fn) not required; the line rides the world group.
 *
 * Option A: distances are disc-plane straight lines from the model geometry. Observed values for the
 * six harness routes appear only in a clearly labeled comparison line and never drive the model.
 * Load with: <script src="modules_tools.js"></script> after enoch_sky.js. Self-mounts its button/panel.
 * API: window.ENOCH_TOOLS = { cities, distanceKm(a, b), flightHours(km), open(), close(), setRoute(a, b) }
 */
(function () {
  "use strict";
  var R = 10, KM = 2001.5, SPEED = 850; // km/h cruise
  var CITIES = [
    ["Bucharest", 44.43, 26.10], ["Jerusalem", 31.78, 35.21], ["London", 51.51, -0.13],
    ["New York", 40.71, -74.01], ["Sydney", -33.87, 151.21], ["Santiago", -33.45, -70.67],
    ["Perth", -31.95, 115.86], ["Johannesburg", -26.20, 28.05], ["Buenos Aires", -34.60, -58.38],
    ["Cape Town", -33.92, 18.42], ["Auckland", -36.85, 174.76], ["Ushuaia", -54.80, -68.30],
    ["Oradea", 47.07, 21.93], ["Paris", 48.85, 2.35], ["Berlin", 52.52, 13.40],
    ["Rome", 41.90, 12.50], ["Madrid", 40.42, -3.70], ["Athens", 37.98, 23.73],
    ["Istanbul", 41.01, 28.98], ["Cairo", 30.04, 31.24], ["Dubai", 25.20, 55.27],
    ["Mumbai", 19.08, 72.88], ["Singapore", 1.35, 103.82], ["Tokyo", 35.68, 139.69],
    ["Beijing", 39.90, 116.40], ["Moscow", 55.76, 37.62], ["Reykjavik", 64.15, -21.94],
    ["Toronto", 43.65, -79.38], ["Chicago", 41.88, -87.63], ["Los Angeles", 34.05, -118.24],
    ["Mexico City", 19.43, -99.13], ["Lima", -12.05, -77.04], ["Sao Paulo", -23.55, -46.63],
    ["Lagos", 6.52, 3.37], ["Nairobi", -1.29, 36.82], ["Addis Ababa", 9.03, 38.74],
    ["Karachi", 24.86, 67.00], ["Bangkok", 13.76, 100.50], ["Jakarta", -6.21, 106.85],
    ["Manila", 14.60, 120.98], ["Seoul", 37.57, 126.98], ["Anchorage", 61.22, -149.90],
    ["Honolulu", 21.31, -157.86], ["North Pole", 90, 0]
  ];
  // Observed comparison only (harness routes, tools/model_tests.js). Never used by the model.
  var OBSERVED = {
    "Santiago|Sydney": 11300, "Johannesburg|Perth": 8300, "Buenos Aires|Cape Town": 6900,
    "Auckland|Santiago": 9650, "Bucharest|Jerusalem": 1615, "London|New York": 5570
  };
  function toDisc(la, lo) {
    if (window.EM && window.EM.toDisc) return window.EM.toDisc(la, lo);
    var r = (90 - la) / 180 * R, a = lo * Math.PI / 180;
    return [r * Math.sin(a), r * Math.cos(a)];
  }
  function kmPerUnit() { return (window.EM && window.EM.KM) || KM; }
  function distanceKm(a, b) {
    var p = toDisc(a[1], a[2]), q = toDisc(b[1], b[2]);
    return Math.hypot(p[0] - q[0], p[1] - q[1]) * kmPerUnit();
  }
  function fmtKm(v) { return Math.round(v).toLocaleString("en-US") + " km"; }
  function fmtTime(h) {
    var t = Math.round(h * 60);
    return Math.floor(t / 60) + "h " + String(t % 60).padStart(2, "0") + "m";
  }

  var css = document.createElement("style");
  css.textContent =
    ".enoch-tools-btn{position:fixed;left:12px;bottom:196px;z-index:6;height:40px;padding:0 14px;border-radius:20px;" +
    "border:1px solid rgb(255 255 255/.22);background:rgb(16 20 28/.72);color:#fff;font:500 13px system-ui,sans-serif;" +
    "backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);touch-action:manipulation;cursor:pointer}" +
    ".enoch-tools{position:fixed;left:12px;right:12px;bottom:244px;z-index:6;max-width:420px;margin:0 auto;box-sizing:border-box;" +
    "padding:14px;border-radius:18px;border:1px solid rgb(255 255 255/.16);background:rgb(14 18 26/.86);color:#fff;" +
    "font:400 14px/1.45 system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}" +
    ".enoch-tools[hidden]{display:none}.enoch-tools h2{margin:0 0 10px;font-size:15px;font-weight:600}" +
    ".enoch-tools label{display:block;margin:0 0 8px;font-size:12px;color:rgb(255 255 255/.65)}" +
    ".enoch-tools select{display:block;width:100%;margin-top:4px;padding:10px;border-radius:10px;border:1px solid rgb(255 255 255/.2);" +
    "background:rgb(255 255 255/.08);color:#fff;font-size:15px}" +
    ".enoch-tools .out{margin-top:10px;font-variant-numeric:tabular-nums}" +
    ".enoch-tools .cmp{margin-top:6px;font-size:12.5px;color:rgb(255 214 150/.92)}" +
    ".enoch-tools .note{margin-top:6px;font-size:12px;color:rgb(255 255 255/.55)}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.className = "enoch-tools-btn"; btn.type = "button"; btn.textContent = "Distance";
  btn.setAttribute("aria-expanded", "false");
  var panel = document.createElement("section");
  panel.className = "enoch-tools"; panel.hidden = true;
  panel.innerHTML = "<h2>Distance on the disc</h2>" +
    "<label>From<select id='enoch-tools-a'></select></label>" +
    "<label>To<select id='enoch-tools-b'></select></label>" +
    "<div class='out' id='enoch-tools-out'></div><div class='cmp' id='enoch-tools-cmp'></div>" +
    "<div class='note'>Straight line across the disc plane, flight time at 850 km/h cruise, no wind or stops.</div>";
  document.body.appendChild(btn); document.body.appendChild(panel);

  var selA = panel.querySelector("#enoch-tools-a"), selB = panel.querySelector("#enoch-tools-b");
  var out = panel.querySelector("#enoch-tools-out"), cmp = panel.querySelector("#enoch-tools-cmp");
  CITIES.forEach(function (c, i) {
    selA.add(new Option(c[0], i)); selB.add(new Option(c[0], i));
  });
  selA.value = "0"; selB.value = "1"; // Bucharest to Jerusalem

  var line = null;
  function drawRoute(a, b) {
    var S = window.ENOCH_STATE;
    if (!window.THREE || !S || !S.world) return;
    if (line) { S.world.remove(line); line.geometry.dispose(); line.material.dispose(); line = null; }
    var p = toDisc(a[1], a[2]), q = toDisc(b[1], b[2]), pts = [], N = 96;
    var lift = Math.min(1.2, Math.hypot(p[0] - q[0], p[1] - q[1]) * 0.09);
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      pts.push(new THREE.Vector3(
        p[0] + (q[0] - p[0]) * t,
        0.012 + Math.sin(t * Math.PI) * lift,
        p[1] + (q[1] - p[1]) * t));
    }
    line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0xffd696, transparent: true, opacity: 0.9, depthTest: false }));
    line.renderOrder = 8; line.frustumCulled = false;
    S.world.add(line);
  }
  function update() {
    var a = CITIES[+selA.value], b = CITIES[+selB.value], d = distanceKm(a, b);
    out.textContent = a[0] + " to " + b[0] + ": " + fmtKm(d) + " on the disc, about " +
      fmtTime(d / SPEED) + " flying.";
    var key = [a[0], b[0]].sort().join("|"), obs = OBSERVED[key];
    cmp.textContent = obs
      ? "Comparison only (observed): " + fmtKm(obs) + ", about " + fmtTime(obs / SPEED) +
        " flying. Disc is " + (d / obs).toFixed(2) + "x the observed distance."
      : "";
    if (!panel.hidden) drawRoute(a, b);
  }
  selA.addEventListener("change", update);
  selB.addEventListener("change", update);
  function open(o) {
    panel.hidden = !o; btn.setAttribute("aria-expanded", String(o));
    if (o) update();
    else if (line && window.ENOCH_STATE && window.ENOCH_STATE.world) {
      window.ENOCH_STATE.world.remove(line); line = null;
    }
    if (window.harkKick) window.harkKick();
  }
  btn.addEventListener("click", function () { open(panel.hidden); });
  update();

  window.ENOCH_TOOLS = {
    cities: CITIES, distanceKm: distanceKm,
    flightHours: function (km) { return km / SPEED; },
    open: function () { open(true); }, close: function () { open(false); },
    setRoute: function (nameA, nameB) {
      CITIES.forEach(function (c, i) {
        if (c[0] === nameA) selA.value = String(i);
        if (c[0] === nameB) selB.value = String(i);
      });
      update();
    }
  };
})();
