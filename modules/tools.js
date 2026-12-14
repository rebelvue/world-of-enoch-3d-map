/* World of Enoch - native disc tools (classic script, three.js r147, no fetch).
 * Pure disc geometry: every distance here is the straight-line distance on the plane between
 * two positions of the fitted disc map (disc2), in km. No globe formulas are used anywhere.
 *
 * Coordinates: "disc km" (x, y). Origin = north centre. x = scene x, y = scene z (y grows toward
 * lon 0 of the old layout, i.e. screen-down when viewed from above with north-up framing).
 * Scene units = km * unitsPerKm (default R / 20015 with R = 10).
 *
 * Needs (optional, all classic globals):
 *   window.DISC2_AIRPORTS  [[IATA, city, x_km, y_km, weight], ...]   (modules/disc2_places.js)
 *   window.DISC2_CITIES    [[name, country, x_km, y_km, pop], ...]   (modules/disc2_places.js)
 *   window.DISC2_OBSERVED  published distances / block times, comparison panel ONLY (modules/disc2_observed.js)
 *
 * API: window.DiscTools
 *   getCompass(x, y)            -> {north:[nx,ny], east:[ex,ey], south, west}  north = toward centre
 *   bearing(x1, y1, x2, y2)     -> degrees 0..360 from local north, through east (compass convention)
 *   distKm(a, b)                -> km on the disc ({x,y} or [x,y])
 *   flightMinutes(km, opt)      -> km / speed * 60 + allowance (defaults 880 km/h, 30 min)
 *   find(query)                 -> best place match {name, code, x, y, kind}
 *   route(from, to, opt)        -> {km, mi, bearing, minutes, path:[[x,y],...]}  (opt.via: [place,...])
 *   attach(opt)                 -> installs measure + route UI and 3D overlays into an existing scene
 *   PRESETS                     -> preset routes
 */
(function () {
  'use strict';
  var RKM = 20015, KM2MI = 0.621371;
  var CFG = { speedKmh: 880, allowanceMin: 30, cruiseKm: 11, arcLift: 1 };

  function xy(p) { return Array.isArray(p) ? { x: p[0], y: p[1] } : p; }
  function distKm(a, b) { a = xy(a); b = xy(b); return Math.hypot(b.x - a.x, b.y - a.y); }

  /* Local "magnetic centre" compass. North points to the centre from every location.
   * East is the observer's right hand when facing north. Seen from above (camera over the disc,
   * looking down, scene x to the right and scene z down the screen) east runs COUNTER-clockwise
   * around the centre, which matches the existing layout (lon 0 down, +90 E to the right). */
  function getCompass(x, y) {
    var r = Math.hypot(x, y);
    if (r < 1e-9) return { north: [0, 0], east: [0, 0], south: [0, 0], west: [0, 0], atCentre: true };
    var n = [-x / r, -y / r], e = [-n[1], n[0]];
    return { north: n, east: e, south: [-n[0], -n[1]], west: [-e[0], -e[1]], atCentre: false };
  }
  function bearing(x1, y1, x2, y2) {
    var c = getCompass(x1, y1), dx = x2 - x1, dy = y2 - y1;
    if (c.atCentre) return NaN; // every direction is south at the centre
    var b = Math.atan2(dx * c.east[0] + dy * c.east[1], dx * c.north[0] + dy * c.north[1]) * 180 / Math.PI;
    return (b + 360) % 360;
  }
  function compassName(b) {
    var n = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return isNaN(b) ? '-' : n[Math.round(b / 22.5) % 16];
  }
  function flightMinutes(km, opt) {
    opt = opt || {};
    var v = opt.speedKmh || CFG.speedKmh, al = opt.allowanceMin == null ? CFG.allowanceMin : opt.allowanceMin;
    return km / v * 60 + al;
  }
  function hm(min) { if (min == null || isNaN(min)) return '-'; var s = min < 0 ? '-' : ''; min = Math.abs(Math.round(min)); return s + Math.floor(min / 60) + 'h ' + ('0' + (min % 60)).slice(-2) + 'm'; }

  // ---- place search (airports first, then cities) ----
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  var IDX = null;
  function index() {
    if (IDX) return IDX;
    IDX = [];
    (window.DISC2_AIRPORTS || []).forEach(function (a) { IDX.push({ code: a[0], name: a[1], x: a[2], y: a[3], w: a[4] || 1, kind: 'airport', key: norm(a[0] + ' ' + a[1]) }); });
    (window.DISC2_CITIES || []).forEach(function (c) { IDX.push({ code: '', name: c[0], country: c[1], x: c[2], y: c[3], w: Math.log10((c[4] || 1) + 10), kind: 'city', key: norm(c[0] + ' ' + c[1]) }); });
    return IDX;
  }
  function search(q, n) {
    q = norm(q).trim(); if (!q) return [];
    var out = [];
    index().forEach(function (p) {
      var s = 0;
      if (p.code && norm(p.code) === q) s = 100;
      else if (norm(p.name) === q) s = 80 + p.w;
      else if (norm(p.name).indexOf(q) === 0) s = 50 + p.w;
      else if (p.key.indexOf(q) >= 0) s = 20 + p.w;
      if (s) out.push([s, p]);
    });
    out.sort(function (a, b) { return b[0] - a[0]; });
    return out.slice(0, n || 8).map(function (o) { return o[1]; });
  }
  function find(q) { if (q && typeof q === 'object') return q; return search(q, 1)[0] || null; }
  function label(p) { return p ? (p.code ? p.code + ' ' + p.name : p.name + (p.country ? ', ' + p.country : '')) : '?'; }

  function route(from, to, opt) {
    opt = opt || {};
    var a = find(from), b = find(to); if (!a || !b) return null;
    var pts = [a].concat((opt.via || []).map(find).filter(Boolean)).concat([b]);
    var km = 0, path = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var p = pts[i], q = pts[i + 1], d = distKm(p, q), n = Math.max(2, Math.ceil(d / 50));
      km += d;
      for (var k = (i ? 1 : 0); k <= n; k++) path.push([p.x + (q.x - p.x) * k / n, p.y + (q.y - p.y) * k / n]);
    }
    var br = bearing(a.x, a.y, pts[1].x, pts[1].y);
    return { from: a, to: b, via: pts.slice(1, -1), km: km, mi: km * KM2MI, bearing: br, compass: compassName(br), minutes: flightMinutes(km, opt), path: path, speedKmh: opt.speedKmh || CFG.speedKmh, allowanceMin: opt.allowanceMin == null ? CFG.allowanceMin : opt.allowanceMin };
  }

  var PRESETS = [
    { id: 'syd-scl', name: 'Sydney - Santiago', from: 'SYD', to: 'SCL' },
    { id: 'per-jnb', name: 'Perth - Johannesburg', from: 'PER', to: 'JNB' },
    { id: 'eze-cpt', name: 'Buenos Aires - Cape Town', from: 'EZE', to: 'CPT' },
    { id: 'otp-jrs', name: 'Bucharest - Jerusalem', from: 'OTP', to: 'Jerusalem' },
    { id: 'jfk-lhr', name: 'New York - London', from: 'JFK', to: 'LHR' }
  ];

  // Comparison rows: disc values computed here; observed values read only from DISC2_OBSERVED.
  function compare(opt) {
    var obs = window.DISC2_OBSERVED || [];
    return obs.map(function (o) {
      var r = route(o.from, o.to, opt);
      var row = { id: o.id, name: o.name, discKm: r ? r.km : null, discMin: r ? r.minutes : null, obsKm: o.km, obsMin: o.blockMin, obsNote: o.note, timeSrc: o.timeSrc, kmSrc: o.kmSrc };
      row.gapKm = r && o.km ? r.km - o.km : null; row.gapPct = row.gapKm != null ? row.gapKm / o.km * 100 : null;
      row.gapMin = r && o.blockMin ? r.minutes - o.blockMin : null;
      row.passKm = row.gapPct != null ? Math.abs(row.gapPct) <= 3 : null;
      row.passMin = row.gapMin != null ? Math.abs(row.gapMin) <= 30 : null;
      return row;
    });
  }

  // ---------------- 3D + UI ----------------
  var CSS = '.dt-panel{position:fixed;left:10px;right:10px;bottom:12px;max-width:420px;margin:0 auto;z-index:50;padding:10px 12px;border-radius:16px;background:rgba(14,18,28,.62);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);border:1px solid rgba(255,255,255,.14);color:#eef2f8;font:13px/1.35 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;-webkit-user-select:none;user-select:none}' +
    '.dt-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dt-panel input{flex:1;min-width:0;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;color:#fff;padding:7px 9px;font:inherit}' +
    '.dt-b{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff;border-radius:999px;padding:6px 10px;font:inherit;cursor:pointer}.dt-b.on{background:#f0c36a;color:#1a1408;border-color:#f0c36a}' +
    '.dt-big{font-size:20px;font-weight:650;letter-spacing:.2px}.dt-mute{color:rgba(238,242,248,.66);font-size:12px}.dt-chips{display:flex;gap:6px;overflow-x:auto;padding:6px 0 2px;scrollbar-width:none}' +
    '.dt-cmp{margin-top:8px;border-top:1px solid rgba(255,255,255,.14);padding-top:6px}.dt-cmp h4{margin:0 0 4px;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:#f0c36a}.dt-cmp table{width:100%;border-collapse:collapse;font-size:11.5px}.dt-cmp td,.dt-cmp th{padding:2px 3px;text-align:right;white-space:nowrap}.dt-cmp td:first-child,.dt-cmp th:first-child{text-align:left}.dt-bad{color:#ff8a7a}.dt-ok{color:#8fe3a0}' +
    '.dt-sug{position:absolute;left:12px;right:12px;bottom:100%;margin-bottom:6px;background:rgba(14,18,28,.92);border-radius:12px;overflow:hidden}.dt-sug div{padding:7px 10px;border-bottom:1px solid rgba(255,255,255,.07)}';

  function attach(opt) {
    var THREE = opt.THREE || window.THREE, scene = opt.scene, camera = opt.camera, dom = opt.dom || document.body;
    var upk = opt.unitsPerKm || (10 / RKM);
    var origin = opt.origin || function () { return { x: 0, z: 0 }; };      // floating origin of the host app (scene = world - origin)
    var heightAt = opt.heightAt || function () { return 0; };               // ground height (scene units) at disc km
    var onPick = opt.pick || null;                                          // (clientX, clientY) -> {x,y} disc km or null
    Object.keys(opt.cfg || {}).forEach(function (k) { CFG[k] = opt.cfg[k]; });
    if (!document.getElementById('dt-css')) { var st = document.createElement('style'); st.id = 'dt-css'; st.textContent = CSS; document.head.appendChild(st); }
    var grp = new THREE.Group(); grp.name = 'disc-tools'; grp.renderOrder = 999; scene.add(grp);
    var lineMat = new THREE.LineBasicMaterial({ color: 0xf0c36a, transparent: true, opacity: 0.95, depthTest: false });
    var dotMat = new THREE.PointsMaterial({ color: 0xffffff, size: opt.dotPx || 9, sizeAttenuation: false, depthTest: false });
    var ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2(), hit = new THREE.Vector3();

    function toScene(x, y, hKm) { var o = origin(); return new THREE.Vector3(x * upk - o.x, heightAt(x, y) + (hKm || 0) * upk, y * upk - o.z); }
    function defaultPick(cx, cy) {
      var rc = dom.getBoundingClientRect(); v2.set((cx - rc.left) / rc.width * 2 - 1, -(cy - rc.top) / rc.height * 2 + 1);
      ray.setFromCamera(v2, camera); if (!ray.ray.intersectPlane(plane, hit)) return null;
      var o = origin(), x = (hit.x + o.x) / upk, y = (hit.z + o.z) / upk;
      return Math.hypot(x, y) <= RKM ? { x: x, y: y } : null;
    }
    function clear() { while (grp.children.length) { var c = grp.children.pop(); c.geometry && c.geometry.dispose(); } }
    function drawPath(path, arc) {
      // arc: height above ground along the path (km), parabolic up to cruise, real scale x arcLift
      var n = path.length, pos = [];
      for (var i = 0; i < n; i++) {
        var t = n > 1 ? i / (n - 1) : 0, hk = arc ? CFG.cruiseKm * CFG.arcLift * Math.min(1, 4 * t * (1 - t) * 2.2) : 0.05;
        var v = toScene(path[i][0], path[i][1], hk); pos.push(v.x, v.y, v.z);
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      var l = new THREE.Line(g, lineMat); l.renderOrder = 999; l.frustumCulled = false; grp.add(l);
    }
    function drawDots(pts) {
      var pos = []; pts.forEach(function (p) { var v = toScene(p.x, p.y, 0.05); pos.push(v.x, v.y, v.z); });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      var d = new THREE.Points(g, dotMat); d.renderOrder = 1000; d.frustumCulled = false; grp.add(d);
    }

    // ---- UI ----
    var el = document.createElement('div'); el.className = 'dt-panel'; el.innerHTML =
      '<div class="dt-row"><button class="dt-b" data-m="route">Flight route</button><button class="dt-b" data-m="measure">Measure</button><button class="dt-b" data-m="cmp">Observed</button><span style="flex:1"></span><button class="dt-b" data-m="x">\u2715</button></div>' +
      '<div class="dt-route" style="margin-top:8px;position:relative"><div class="dt-sug" hidden></div><div class="dt-row"><input class="dt-from" placeholder="From (city or IATA)" autocomplete="off"><input class="dt-to" placeholder="To" autocomplete="off"><button class="dt-b dt-go">Go</button></div>' +
      '<div class="dt-chips"></div></div>' +
      '<div class="dt-out" style="margin-top:6px"></div><div class="dt-cmp" hidden></div>';
    (opt.container || document.body).appendChild(el);
    var $ = function (s) { return el.querySelector(s); }, mode = 'route', mpts = [], last = null;
    PRESETS.forEach(function (p) { var b = document.createElement('button'); b.className = 'dt-b'; b.textContent = p.name; b.onclick = function () { show(p.from, p.to, p.name); }; $('.dt-chips').appendChild(b); });
    function setMode(m) {
      mode = m; el.querySelectorAll('[data-m]').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
      $('.dt-route').hidden = m !== 'route'; if (m === 'measure') { mpts = []; clear(); $('.dt-out').innerHTML = '<span class="dt-mute">Tap two points on the disc.</span>'; }
    }
    el.querySelectorAll('[data-m]').forEach(function (b) {
      b.onclick = function () {
        var m = b.dataset.m;
        if (m === 'x') { clear(); $('.dt-out').innerHTML = ''; $('.dt-cmp').hidden = true; return; }
        if (m === 'cmp') { var c = $('.dt-cmp'); c.hidden = !c.hidden; if (!c.hidden) renderCmp(); b.classList.toggle('on', !c.hidden); return; }
        setMode(m);
      };
    });
    function sug(inp) {
      var box = $('.dt-sug'), r = search(inp.value, 6);
      if (!r.length || document.activeElement !== inp) { box.hidden = true; return; }
      box.innerHTML = ''; r.forEach(function (p) { var d = document.createElement('div'); d.textContent = label(p); d.onpointerdown = function (e) { e.preventDefault(); inp.value = p.code || p.name; inp._p = p; box.hidden = true; }; box.appendChild(d); });
      box.hidden = false;
    }
    ['.dt-from', '.dt-to'].forEach(function (s) { var i = $(s); i.oninput = function () { i._p = null; sug(i); }; i.onblur = function () { $('.dt-sug').hidden = true; }; });
    $('.dt-go').onclick = function () { var f = $('.dt-from'), t = $('.dt-to'); show(f._p || f.value, t._p || t.value); };

    function show(from, to, name, ropt) {
      setMode('route');
      var r = route(from, to, ropt); clear();
      if (!r) { $('.dt-out').innerHTML = '<span class="dt-bad">Place not found.</span>'; return null; }
      last = r; drawPath(r.path, true); drawDots([r.from, r.to].concat(r.via));
      $('.dt-from').value = r.from.code || r.from.name; $('.dt-to').value = r.to.code || r.to.name;
      $('.dt-out').innerHTML = '<div class="dt-mute">' + (name ? name + ' \u00b7 ' : '') + label(r.from) + ' \u2192 ' + label(r.to) + '</div>' +
        '<div class="dt-big">' + Math.round(r.km).toLocaleString('en-US') + ' km \u00b7 ' + hm(r.minutes) + '</div>' +
        '<div class="dt-mute">' + Math.round(r.mi).toLocaleString('en-US') + ' mi \u00b7 initial bearing ' + r.bearing.toFixed(0) + '\u00b0 ' + r.compass + ' \u00b7 ' + r.speedKmh + ' km/h + ' + r.allowanceMin + ' min \u00b7 disc distance</div>';
      if (!$('.dt-cmp').hidden) renderCmp();
      if (opt.onRoute) opt.onRoute(r);
      return r;
    }
    function renderCmp() {
      var rows = compare();
      var h = '<h4>Observed (published) - comparison only, not used to draw the map</h4><table><tr><th>Route</th><th>Disc km</th><th>Publ. km</th><th>Gap</th><th>Disc time</th><th>Sched.</th><th>Gap</th></tr>';
      rows.forEach(function (r) {
        h += '<tr><td>' + r.name + '</td><td>' + (r.discKm == null ? '-' : Math.round(r.discKm).toLocaleString('en-US')) + '</td><td>' + (r.obsKm ? Math.round(r.obsKm).toLocaleString('en-US') : '-') + '</td>' +
          '<td class="' + (r.passKm ? 'dt-ok' : 'dt-bad') + '">' + (r.gapPct == null ? '-' : (r.gapPct > 0 ? '+' : '') + r.gapPct.toFixed(0) + '%') + '</td>' +
          '<td>' + hm(r.discMin) + '</td><td>' + (r.obsMin ? hm(r.obsMin) : (r.obsNote || '-')) + '</td><td class="' + (r.passMin ? 'dt-ok' : 'dt-bad') + '">' + (r.gapMin == null ? '-' : hm(r.gapMin)) + '</td></tr>';
      });
      $('.dt-cmp').innerHTML = h + '</table><div class="dt-mute" style="margin-top:4px">Published = airline great-circle km and timetable block time (gate to gate). Disc = straight line on this map at ' + CFG.speedKmh + ' km/h + ' + CFG.allowanceMin + ' min.</div>';
      $('.dt-cmp').hidden = false;
    }
    function mDraw() {
      clear(); drawDots(mpts);
      if (mpts.length === 2) {
        var a = mpts[0], b = mpts[1], d = distKm(a, b), br = bearing(a.x, a.y, b.x, b.y);
        drawPath([[a.x, a.y], [b.x, b.y]], false);
        $('.dt-out').innerHTML = '<div class="dt-big">' + Math.round(d).toLocaleString('en-US') + ' km \u00b7 ' + Math.round(d * KM2MI).toLocaleString('en-US') + ' mi</div><div class="dt-mute">Bearing ' + br.toFixed(0) + '\u00b0 ' + compassName(br) + ' (north = toward the centre) \u00b7 disc distance</div>';
        return { km: d, mi: d * KM2MI, bearing: br };
      }
      $('.dt-out').innerHTML = '<span class="dt-mute">Tap the second point.</span>';
      return null;
    }
    function tap(e) {
      if (mode !== 'measure') return;
      var p = onPick ? onPick(e.clientX, e.clientY) : defaultPick(e.clientX, e.clientY); if (!p) return;
      if (mpts.length >= 2) mpts = [];
      mpts.push(p); mDraw();
    }
    var down = null;
    dom.addEventListener('pointerdown', function (e) { down = [e.clientX, e.clientY]; });
    dom.addEventListener('pointerup', function (e) { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8) tap(e); down = null; });
    setMode('route');
    return { el: el, show: show, measure: function (a, b) { setMode('measure'); mpts = [xy(a), xy(b)]; return mDraw(); }, compare: renderCmp, group: grp, setMode: setMode, last: function () { return last; } };
  }

  window.DiscTools = { RKM: RKM, CFG: CFG, getCompass: getCompass, bearing: bearing, compassName: compassName, distKm: distKm, flightMinutes: flightMinutes, hm: hm, search: search, find: find, route: route, compare: compare, attach: attach, PRESETS: PRESETS };
  window.getCompass = window.getCompass || getCompass;
})();
