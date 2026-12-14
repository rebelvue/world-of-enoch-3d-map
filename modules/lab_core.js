/* World of Enoch - LAB core (classic script, global window.ENOCH_LAB).
 * One model for every lab tool: the disc (north-pole azimuthal equidistant, R = 10 units = 20,015 km, north = centre),
 * the Sun, Moon, stars and planets standing over their sub-points inside the firmament, and the app's daylight law
 * (elevation = 90 deg - ground arc x K, K = 10008 / daylight radius km, from enoch_sky.js / window.EM).
 * Order of sources for every sky value: window.ENOCH_SKY (native firmament module) -> window.EM (the map's own model)
 * -> the identical formulas ported below (so the lab also runs on its own, e.g. modules/lab_test.html).
 * Distances, bearings and the compass are pure disc geometry (window.ENOCH_DISCMAP when present, else computed here).
 */
(function () {
  "use strict";
  var D2R = Math.PI / 180, R = 10, KM = 20015 / R, RKM = 20015;
  var LAB = window.ENOCH_LAB = window.ENOCH_LAB || {};
  LAB.version = "lab-1";
  LAB.tabs = LAB.tabs || [];
  var SCRIPT = document.currentScript && document.currentScript.src || "";
  LAB.base = LAB.base || (SCRIPT ? SCRIPT.replace(/modules\/[^\/]*$/, "") : "");

  // ---------------------------------------------------------------- strings (window.ENOCH_I18N when present)
  var EN = {
    lab: "Lab", close: "Close", nav: "Navigate", exp: "Experiments", sky: "Sky events", model: "Model",
    model_src: "Model source", observed: "Observed (comparison)", result: "Result in the model", setup: "Setup",
    params: "Parameters", meas: "Measurements", run: "Run", reset: "Reset", fix: "Celestial fix", log: "Log",
    ship: "Ship", aircraft: "Aircraft", heading: "Heading", speed: "Speed", wind: "Wind", warp: "Time",
    dest: "Destination", autopilot: "Autopilot", sundial: "Sundial", gnomon: "Shadow stick", astrolabe: "Astrolabe",
    starcomp: "Star compass", magcomp: "Compass", lst: "Local solar time", pos_est: "Estimate", pos_act: "Actual",
    err: "Error", dist: "Distance run", course: "Course", body: "Body", go: "Go", save: "Save", del: "Delete",
    presets: "Presets", compare: "Compare", export_md: "Report .md", export_csv: "Data .csv", param: "Parameter",
    metric: "Metric", cities: "Cities", date: "Date", none_obs: "No observed dataset for this experiment yet"
  };
  LAB.t = function (k) {
    var I = window.ENOCH_I18N, v;
    try {
      if (I) { v = typeof I.t === "function" ? I.t("lab." + k) : (I["lab." + k] || I[k]); if (v && v !== "lab." + k) return v; }
    } catch (e) { }
    return EN[k] || k;
  };
  var t = LAB.t;

  // ---------------------------------------------------------------- storage (localStorage, fallback memory)
  var MEM = {};
  LAB.store = {
    get: function (k, d) { try { var v = localStorage.getItem("enochlab." + k); if (v != null) return JSON.parse(v); } catch (e) { } return k in MEM ? JSON.parse(MEM[k]) : d; },
    set: function (k, v) { var s = JSON.stringify(v); MEM[k] = s; try { localStorage.setItem("enochlab." + k, s); return "local"; } catch (e) { return "memory"; } }
  };

  // ---------------------------------------------------------------- model
  var M = LAB.M = {};
  M.R = R; M.KM = KM; M.RKM = RKM;
  M.P0 = { sunH_km: 3 * KM, moonH_km: 3 * KM, firmH_km: 10.3 * KM, circK: 1, dayKm: 10008, mag: 1, acKmh: 900 };
  LAB.P = LAB.P || JSON.parse(JSON.stringify(M.P0));
  // pull params from the native modules when present
  M.syncParams = function () {
    var S = window.ENOCH_SKY, EM = window.EM;
    try { if (S && S.getParams) { var g = S.getParams() || {}; ["sunH_km", "moonH_km", "firmH_km", "circK", "dayKm", "mag"].forEach(function (k) { if (typeof g[k] === "number") LAB.P[k] = g[k]; }); } } catch (e) { }
    if (EM && !(S && S.getParams)) { if (EM.dayKm) LAB.P.dayKm = EM.dayKm; if (EM.sunH) LAB.P.sunH_km = EM.sunH * KM; }
  };
  M.src = function () { return window.ENOCH_SKY && window.ENOCH_SKY.predict ? "ENOCH_SKY" : window.EM && window.EM.skyAt ? "EM (map)" : "lab (same formulas)"; };

  M.ll = function (la, lo) { var r = (90 - la) / 180 * R, a = lo * D2R; return [r * Math.sin(a), r * Math.cos(a)]; };
  M.toLL = function (x, z) { return [90 - Math.hypot(x, z) / R * 180, Math.atan2(x, z) / D2R]; };
  M.dayN = function (d) { return (d instanceof Date ? d.getTime() : d) / 86400000 - 10957.5; };
  M.dateN = function (n) { return new Date((n + 10957.5) * 86400000); };
  // the map's ephemeris, ported verbatim (index.html skyAt) plus the ecliptic values the lab needs (eclipses, planets)
  M.skyX = function (n) {
    var d2r = D2R, e = (23.439 - 4e-7 * n) * d2r, gst = (280.46061837 + 360.98564736629 * n) % 360;
    function eq(lam, bet) { var sl = Math.sin(lam), dec = Math.asin(Math.sin(bet) * Math.cos(e) + Math.cos(bet) * Math.sin(e) * sl); var ra = Math.atan2(sl * Math.cos(e) - Math.tan(bet) * Math.sin(e), Math.cos(lam)); return [dec / d2r, ra - gst * d2r, ra]; }
    var g = (357.528 + 0.9856003 * n) * d2r, ls = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * d2r;
    var Mm = (134.963 + 13.064993 * n) * d2r, F = (93.272 + 13.22935 * n) * d2r, D = (297.85 + 12.190749 * n) * d2r;
    var lm = (218.316 + 13.176396 * n + 6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D)) * d2r, bm = 5.128 * Math.sin(F) * d2r;
    var s = eq(ls, 0), m = eq(lm, bm);
    return { sd: s[0], sl: s[1], sra: s[2], md: m[0], ml: m[1], mra: m[2], st: -gst * d2r, gst: gst * d2r, ph: ((lm - ls) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), ls: ls, lm: lm, bm: bm, eps: e, rs: 1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g) };
  };
  M.sky = function (n) { var EM = window.EM; if (EM && EM.skyAt) { var k = EM.skyAt(n), x = M.skyX(n); for (var q in x) if (!(q in k)) k[q] = x[q]; return k; } return M.skyX(n); };
  M.K = function (P) { return 10008 / ((P || LAB.P).dayKm); };
  // elevation (deg) of a body standing over (dec deg, sub-lon rad) seen from lat/lon - the map's law (EM.elLL)
  M.el = function (la, lo, dec, bl, K) {
    la *= D2R; dec *= D2R; K = K == null ? M.K() : K;
    var c = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(lo * D2R - bl);
    return Math.max(-34, 90 - Math.acos(Math.max(-1, Math.min(1, c))) / D2R * K);
  };
  // circuit scale: the Sun's circuit radius x circK (1 = the map), returned as the equivalent sub-point declination
  M.circDec = function (dec, P) { var r = (90 - dec) * (P || LAB.P).circK; return 90 - Math.min(r, 180); };
  // compass: local north = towards the centre; east = 90 deg clockwise seen from above
  M.frame = function (x, z) {
    var D = window.ENOCH_DISCMAP, r = Math.hypot(x, z), N = null;
    if (D && D.getCompass) { try { var c = D.getCompass(x, z); if (c && c.north) N = [c.north[0], c.north[1]]; else if (c && isFinite(c.x)) N = [c.x, c.z]; } catch (e) { N = null; } }
    if (!N || !isFinite(N[0])) N = r < 1e-9 ? [0, -1] : [-x / r, -z / r];
    var l = Math.hypot(N[0], N[1]) || 1; N = [N[0] / l, N[1] / l];
    return { N: N, E: [-N[1], N[0]] }; // east = along increasing longitude (cos lon, -sin lon)
  };
  M.azXZ = function (ox, oz, tx, tz) { var F = M.frame(ox, oz), vx = tx - ox, vz = tz - oz; var a = Math.atan2(vx * F.E[0] + vz * F.E[1], vx * F.N[0] + vz * F.N[1]) / D2R; return (a + 360) % 360; };
  M.az = function (la, lo, dec, bl) { var o = M.ll(la, lo), tg = M.ll(dec, bl / D2R); if (Math.hypot(tg[0] - o[0], tg[1] - o[1]) < 1e-9) return 0; return M.azXZ(o[0], o[1], tg[0], tg[1]); };
  M.discKm = function (a, b) { var D = window.ENOCH_DISCMAP; if (D && D.distanceKm) { try { var v = D.distanceKm(a, b); if (isFinite(v)) return v; } catch (e) { } } var p = M.ll(a[0], a[1]), q = M.ll(b[0], b[1]); return Math.hypot(p[0] - q[0], p[1] - q[1]) * KM; };
  M.bearing = function (a, b) { var p = M.ll(a[0], a[1]), q = M.ll(b[0], b[1]); return M.azXZ(p[0], p[1], q[0], q[1]); };
  M.flightH = function (a, b, kmh) { return M.discKm(a, b) / (kmh || LAB.P.acKmh); };
  // step along the disc from x,z by km along compass heading (deg)
  M.stepXZ = function (x, z, hdg, km) { var F = M.frame(x, z), h = hdg * D2R, u = km / KM; return [x + (F.N[0] * Math.cos(h) + F.E[0] * Math.sin(h)) * u, z + (F.N[1] * Math.cos(h) + F.E[1] * Math.sin(h)) * u]; };
  M.wrap = function (a) { return ((a % 360) + 360) % 360; };
  M.lst = function (lo, k) { return ((12 + (lo - k.sl / D2R) / 15) % 24 + 48) % 24; }; // local apparent solar time (h)

  // ---- one call for everything the instruments read: sun, moon (alt/az/phase) at a place and date
  M.at = function (la, lo, date, P) {
    P = P || LAB.P; var n = M.dayN(date), k = M.sky(n), S = window.ENOCH_SKY, out = null;
    if (S && S.predict && P === LAB.P) { try { out = S.predict({ lat: la, lon: lo }, date instanceof Date ? date : M.dateN(n)); } catch (e) { out = null; } }
    var sd = M.circDec(k.sd, P);
    var r = {
      k: k, n: n, src: out ? "ENOCH_SKY" : M.src(),
      sunAlt: M.el(la, lo, sd, k.sl, M.K(P)), sunAz: M.az(la, lo, sd, k.sl),
      moonAlt: M.el(la, lo, k.md, k.ml, 1), moonAz: M.az(la, lo, k.md, k.ml),
      illum: (1 - Math.cos(k.ph)) / 2, ph: k.ph, lst: M.lst(lo, k), sunDec: sd
    };
    if (out) {
      var su = out.sun || out.Sun, mo = out.moon || out.Moon;
      if (su) { if (isFinite(su.alt)) r.sunAlt = su.alt; if (isFinite(su.az)) r.sunAz = su.az; }
      if (mo) { if (isFinite(mo.alt)) r.moonAlt = mo.alt; if (isFinite(mo.az)) r.moonAz = mo.az; if (isFinite(mo.illum)) r.illum = mo.illum; }
      r.native = out;
    }
    return r;
  };
  // a fixed star (RA h, Dec deg) seen from a place: same law as the Moon (K = 1), azimuth by disc geometry
  M.star = function (la, lo, raH, dec, k) { var bl = raH * 15 * D2R - k.gst; return { alt: M.el(la, lo, dec, bl, 1), az: M.az(la, lo, dec, bl), bl: bl }; };
  // rise / set / day length in the lab's parameters (minutes after local midnight; tzMin = UTC offset)
  M.day = function (la, lo, t0, P) {
    P = P || LAB.P; var K = M.K(P), th = -(16 / 60) - (34 / 60) * P.mag;
    function e(m) { var k = M.sky(t0 + m / 1440); return M.el(la, lo, M.circDec(k.sd, P), k.sl, K) - th; }
    var prev = e(0), rise = null, set = null, up = 0;
    for (var i = 1; i <= 720; i++) {
      var m = i * 2, cur = e(m);
      if ((prev < 0) !== (cur < 0)) { var a = m - 2, b = m, fa = prev; for (var j = 0; j < 12; j++) { var c = (a + b) / 2, fc = e(c); if ((fa < 0) === (fc < 0)) { a = c; fa = fc; } else b = c; } if (prev < 0) { if (rise === null) rise = (a + b) / 2; } else if (set === null) set = (a + b) / 2; }
      if (cur >= 0) up += 2; prev = cur;
    }
    return { rise: rise, set: set, len: up, polar: rise === null && set === null ? (prev >= 0 ? "day" : "night") : null };
  };
  // local midnight (days since J2000) of a calendar date in an IANA zone, and the zone's offset (min)
  M.tzOff = function (tz, date) {
    try { var f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(date), o = {}; f.forEach(function (p) { o[p.type] = p.value; }); var u = Date.UTC(+o.year, o.month - 1, +o.day, +o.hour % 24, +o.minute); return Math.round((u - date.getTime()) / 60000); } catch (e) { return 0; }
  };
  M.t0 = function (y, mo, d, tz) { var g = new Date(Date.UTC(y, mo - 1, d, 12)), off = M.tzOff(tz, g); return { t0: (Date.UTC(y, mo - 1, d) - off * 60000) / 86400000 - 10957.5, off: off }; };
  // observed sunrise / sunset (standard almanac algorithm, Almanac for Computers 1990) - comparison panels only
  M.almanac = function (la, lo, y, mo, d, off) {
    function one(rise) {
      var N = Math.floor(275 * mo / 9) - Math.floor((mo + 9) / 12) * (1 + Math.floor((y - 4 * Math.floor(y / 4) + 2) / 3)) + d - 30;
      var lh = lo / 15, tt = N + ((rise ? 6 : 18) - lh) / 24, Ma = 0.9856 * tt - 3.289;
      var L = M.wrap(Ma + 1.916 * Math.sin(Ma * D2R) + 0.020 * Math.sin(2 * Ma * D2R) + 282.634);
      var RA = M.wrap(Math.atan(0.91764 * Math.tan(L * D2R)) / D2R); RA += Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90; RA /= 15;
      var sd = 0.39782 * Math.sin(L * D2R), cd = Math.cos(Math.asin(sd));
      var ch = (Math.cos(90.833 * D2R) - sd * Math.sin(la * D2R)) / (cd * Math.cos(la * D2R));
      if (ch > 1 || ch < -1) return null;
      var H = rise ? 360 - Math.acos(ch) / D2R : Math.acos(ch) / D2R; H /= 15;
      var T = H + RA - 0.06571 * tt - 6.622, UT = ((T - lh) % 24 + 24) % 24;
      return ((UT * 60 + off) % 1440 + 1440) % 1440;
    }
    var r = one(true), s = one(false); return { rise: r, set: s, len: r != null && s != null ? ((s - r) + 1440) % 1440 : null };
  };

  // ---------------------------------------------------------------- reference places (lat, lon, IANA zone)
  M.CITIES = [
    { id: "buc", name: "Bucharest", la: 44.4268, lo: 26.1025, tz: "Europe/Bucharest" },
    { id: "jer", name: "Jerusalem", la: 31.7683, lo: 35.2137, tz: "Asia/Jerusalem" },
    { id: "syd", name: "Sydney", la: -33.8688, lo: 151.2093, tz: "Australia/Sydney" },
    { id: "cpt", name: "Cape Town", la: -33.9249, lo: 18.4241, tz: "Africa/Johannesburg" },
    { id: "ush", name: "Ushuaia", la: -54.8019, lo: -68.3030, tz: "America/Argentina/Ushuaia" },
    { id: "nyc", name: "New York", la: 40.7128, lo: -74.0060, tz: "America/New_York" },
    { id: "tyo", name: "Tokyo", la: 35.6762, lo: 139.6503, tz: "Asia/Tokyo" }
  ];
  M.city = function (id) { for (var i = 0; i < M.CITIES.length; i++) if (M.CITIES[i].id === id) return M.CITIES[i]; return null; };

  // ---------------------------------------------------------------- bright stars (J2000 RA h, Dec deg, V mag)
  M.STARS = [["Sirius", 6.752, -16.716, -1.46], ["Canopus", 6.399, -52.696, -0.74], ["Arcturus", 14.261, 19.182, -0.05], ["Rigil Kentaurus", 14.660, -60.834, -0.27], ["Vega", 18.616, 38.784, 0.03], ["Capella", 5.278, 45.998, 0.08], ["Rigel", 5.242, -8.202, 0.13], ["Procyon", 7.655, 5.225, 0.34], ["Achernar", 1.629, -57.237, 0.46], ["Betelgeuse", 5.919, 7.407, 0.5], ["Hadar", 14.064, -60.373, 0.61], ["Altair", 19.846, 8.868, 0.76], ["Acrux", 12.443, -63.099, 0.76], ["Aldebaran", 4.599, 16.509, 0.86], ["Antares", 16.490, -26.432, 0.96], ["Spica", 13.420, -11.161, 0.97], ["Pollux", 7.755, 28.026, 1.14], ["Fomalhaut", 22.961, -29.622, 1.16], ["Deneb", 20.690, 45.280, 1.25], ["Mimosa", 12.795, -59.689, 1.25], ["Regulus", 10.139, 11.967, 1.35], ["Adhara", 6.977, -28.972, 1.5], ["Castor", 7.577, 31.888, 1.58], ["Gacrux", 12.519, -57.113, 1.63], ["Shaula", 17.560, -37.104, 1.62], ["Bellatrix", 5.419, 6.350, 1.64], ["Elnath", 5.438, 28.608, 1.65], ["Miaplacidus", 9.220, -69.717, 1.68], ["Alnilam", 5.604, -1.202, 1.69], ["Alnitak", 5.679, -1.943, 1.77], ["Alnair", 22.137, -46.961, 1.74], ["Alioth", 12.900, 55.960, 1.77], ["Dubhe", 11.062, 61.751, 1.79], ["Mirfak", 3.405, 49.861, 1.79], ["Kaus Australis", 18.403, -34.385, 1.85], ["Alkaid", 13.792, 49.313, 1.86], ["Avior", 8.375, -59.510, 1.86], ["Menkalinan", 5.992, 44.948, 1.9], ["Atria", 16.811, -69.028, 1.91], ["Alhena", 6.629, 16.399, 1.93], ["Peacock", 20.427, -56.735, 1.94], ["Polaris", 2.530, 89.264, 1.98], ["Mirzam", 6.378, -17.956, 1.98], ["Alphard", 9.460, -8.659, 1.98], ["Hamal", 2.120, 23.462, 2.0], ["Diphda", 0.727, -17.987, 2.04], ["Nunki", 18.921, -26.297, 2.05], ["Alpheratz", 0.140, 29.090, 2.06], ["Kochab", 14.845, 74.156, 2.08], ["Rasalhague", 17.582, 12.560, 2.08], ["Mizar", 13.399, 54.925, 2.23], ["Mintaka", 5.533, -0.299, 2.23], ["Schedar", 0.675, 56.537, 2.24], ["Caph", 0.153, 59.150, 2.27], ["Merak", 11.031, 56.382, 2.37], ["Phecda", 11.897, 53.695, 2.44], ["Gamma Cas", 0.945, 60.717, 2.47], ["Delta Cas", 1.430, 60.235, 2.68], ["Delta Crucis", 12.252, -58.749, 2.79], ["Megrez", 12.257, 57.033, 3.31], ["Sigma Octantis", 21.147, -88.956, 5.42]];
  M.starBy = function (nm) { for (var i = 0; i < M.STARS.length; i++) if (M.STARS[i][0] === nm) return M.STARS[i]; return null; };

  // ---------------------------------------------------------------- host adapters (main app or standalone)
  LAB.host = LAB.host || {};
  LAB.host.state = function () { return LAB.state || window.ENOCH_STATE || null; };
  LAB.now = function () { var s = LAB.host.state(); if (LAB.simDate) return LAB.simDate; if (s && s.date) return s.date; return new Date(); };
  LAB.host.setTime = function (date) {
    var d = date instanceof Date ? date : new Date(date);
    if (window.ENOCH_SKY && window.ENOCH_SKY.setTime) { try { window.ENOCH_SKY.setTime(d); return "ENOCH_SKY"; } catch (e) { } }
    if (window.harkDbg && window.harkDbg.setUTC) { window.harkDbg.setUTC(d.toISOString()); return "map"; }
    if (LAB.standalone && LAB.standalone.setTime) { LAB.standalone.setTime(d); return "standalone"; }
    LAB.simDate = d; return "lab";
  };
  LAB.host.flyTo = function (la, lo, altKm, tilt) {
    if (window.harkDbg && window.harkDbg.jump) { window.harkDbg.jump(la, lo, altKm / KM, tilt == null ? 0.8 : tilt); return "map"; }
    if (LAB.standalone && LAB.standalone.flyTo) { LAB.standalone.flyTo(la, lo, altKm, tilt); return "standalone"; }
    return "none";
  };
  LAB.emit = function (ev, d) { (LAB._on && LAB._on[ev] || []).forEach(function (f) { try { f(d); } catch (e) { console.warn(e); } }); };
  LAB.on = function (ev, f) { LAB._on = LAB._on || {}; (LAB._on[ev] = LAB._on[ev] || []).push(f); };

  // ---------------------------------------------------------------- formatting
  LAB.f = {
    hm: function (m) { if (m == null || !isFinite(m)) return "-"; m = ((m % 1440) + 1440) % 1440; var h = Math.floor(m / 60), mi = Math.floor(m % 60); return (h < 10 ? "0" : "") + h + ":" + (mi < 10 ? "0" : "") + mi; },
    dur: function (m) { if (m == null || !isFinite(m)) return "-"; var h = Math.floor(m / 60), mi = Math.round(m - h * 60); if (mi === 60) { h++; mi = 0; } return h + "h " + (mi < 10 ? "0" : "") + mi + "m"; },
    deg: function (v, d) { return isFinite(v) ? v.toFixed(d == null ? 1 : d) + "\u00b0" : "-"; },
    ll: function (la, lo) { return Math.abs(la).toFixed(2) + "\u00b0" + (la >= 0 ? "N" : "S") + " " + Math.abs(lo).toFixed(2) + "\u00b0" + (lo >= 0 ? "E" : "W"); },
    km: function (v) { return !isFinite(v) ? "-" : v >= 100 ? Math.round(v).toLocaleString("en-US") + " km" : v >= 1 ? v.toFixed(1) + " km" : Math.round(v * 1000) + " m"; },
    m: function (v) { return !isFinite(v) ? "-" : Math.abs(v) >= 1000 ? (v / 1000).toFixed(2) + " km" : Math.abs(v) >= 1 ? v.toFixed(2) + " m" : (v * 100).toFixed(1) + " cm"; },
    utc: function (d) { return d.toISOString().slice(0, 16).replace("T", " ") + " UTC"; },
    ymd: function (d) { return d.toISOString().slice(0, 10); }
  };

  // ---------------------------------------------------------------- UI shell
  var CSS = "" +
    "#enl-fab{position:fixed;z-index:60;left:calc(env(safe-area-inset-left) + 12px);top:calc(env(safe-area-inset-top) + 64px);min-width:52px;height:44px;padding:0 14px;border-radius:22px;border:1px solid rgba(255,255,255,.18);background:rgba(18,22,34,.55);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);color:#eaf0ff;font:600 14px/44px -apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,system-ui,sans-serif;letter-spacing:.02em;cursor:pointer;-webkit-user-select:none;user-select:none;touch-action:manipulation}" +
    "#enl-sheet{position:fixed;z-index:61;left:0;right:0;bottom:0;max-height:calc(100% - env(safe-area-inset-top) - 24px);height:78%;display:none;flex-direction:column;background:linear-gradient(180deg,rgba(14,18,30,.86),rgba(8,10,18,.94));backdrop-filter:blur(22px) saturate(1.3);-webkit-backdrop-filter:blur(22px) saturate(1.3);border-top:1px solid rgba(255,255,255,.14);border-radius:22px 22px 0 0;color:#e8edf8;font:14px/1.4 -apple-system,BlinkMacSystemFont,'SF Pro Text',Inter,system-ui,sans-serif;-webkit-user-select:none;user-select:none;box-shadow:0 -12px 40px rgba(0,0,0,.45)}" +
    "#enl-sheet.on{display:flex}#enl-sheet.full{height:calc(100% - env(safe-area-inset-top) - 8px)}" +
    ".enl-hd{display:flex;align-items:center;gap:8px;padding:8px 10px 0 16px;flex:none}.enl-hd b{font-size:17px;flex:1;letter-spacing:.01em}" +
    ".enl-x{width:44px;height:44px;border:0;border-radius:22px;background:rgba(255,255,255,.08);color:#fff;font-size:20px;cursor:pointer}" +
    ".enl-tabs{display:flex;gap:6px;padding:8px 12px;overflow-x:auto;flex:none;scrollbar-width:none}.enl-tabs::-webkit-scrollbar{display:none}" +
    ".enl-chip{flex:none;height:44px;padding:0 14px;border-radius:22px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#cfd8ea;font:600 13px/42px inherit;font-family:inherit;cursor:pointer;white-space:nowrap}" +
    ".enl-chip.on{background:linear-gradient(180deg,#f3d58a,#c99a3d);color:#1a1408;border-color:transparent}" +
    ".enl-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px calc(env(safe-area-inset-bottom) + 18px)}" +
    ".enl-sec{margin:10px 0;padding:12px;border-radius:16px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07)}" +
    ".enl-sec h4{margin:0 0 8px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9fb0cf;font-weight:700}" +
    ".enl-sec.obs{background:rgba(120,170,255,.07);border-color:rgba(140,180,255,.25)}.enl-sec.obs h4{color:#9cc2ff}" +
    ".enl-row{display:flex;align-items:center;gap:10px;min-height:44px}.enl-row label{flex:1;color:#c8d2e6;font-size:13px}.enl-row output{min-width:86px;text-align:right;font-variant-numeric:tabular-nums;color:#fff;font-weight:600;font-size:13px}" +
    ".enl-row input[type=range]{flex:1.4;height:44px;accent-color:#e9c46a;background:transparent}" +
    ".enl-row select,.enl-in{height:44px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.3);color:#fff;font:14px inherit;font-family:inherit;padding:0 10px;min-width:120px}" +
    ".enl-btn{height:44px;min-width:44px;padding:0 14px;border-radius:14px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#fff;font:600 13px inherit;font-family:inherit;cursor:pointer}" +
    ".enl-btn.pri{background:linear-gradient(180deg,#f3d58a,#c99a3d);color:#1a1408;border:0}.enl-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}" +
    ".enl-tbl{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}.enl-tbl td,.enl-tbl th{padding:6px 4px;border-bottom:1px solid rgba(255,255,255,.07);text-align:right}.enl-tbl td:first-child,.enl-tbl th:first-child{text-align:left;color:#c8d2e6}.enl-tbl th{color:#8fa0c0;font-weight:600;font-size:11.5px}" +
    ".enl-cv{display:block;width:100%;border-radius:12px;background:#05070c;touch-action:none}" +
    ".enl-kv{display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:13px}.enl-kv span:nth-child(odd){color:#9fb0cf}.enl-kv span:nth-child(even){text-align:right;font-weight:600;font-variant-numeric:tabular-nums}" +
    ".enl-note{font-size:12px;color:#9fb0cf;margin:4px 0 0}.enl-src{font-size:11px;color:#7f8fae;margin-top:6px}" +
    ".enl-list button{display:flex;width:100%;text-align:left;gap:10px;align-items:center;min-height:52px;padding:8px 10px;margin:4px 0;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.04);color:#e8edf8;font:13px inherit;font-family:inherit;cursor:pointer}" +
    ".enl-list button i{font-style:normal;color:#e9c46a;font-weight:700;min-width:74px;font-size:12px}.enl-list button small{display:block;color:#93a3c2;font-size:11.5px}" +
    ".enl-mh{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8fa0c0;margin:14px 2px 2px}" +
    "@media (min-width:760px){#enl-sheet{left:auto;right:16px;bottom:16px;width:420px;border-radius:22px;height:min(86%,860px)}}";

  LAB.ui = {
    el: function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; },
    sec: function (parent, title, cls) { var s = LAB.ui.el("div", "enl-sec" + (cls ? " " + cls : "")); if (title) s.appendChild(LAB.ui.el("h4", null, title)); parent.appendChild(s); return s; },
    slider: function (parent, o) {
      var row = LAB.ui.el("div", "enl-row"), lab = LAB.ui.el("label", null, o.label), inp = document.createElement("input"), out = document.createElement("output");
      inp.type = "range"; inp.min = o.min; inp.max = o.max; inp.step = o.step || (o.max - o.min) / 100; inp.value = o.value; inp.setAttribute("aria-label", o.label);
      if (o.id) inp.dataset.k = o.id;
      function show() { var v = +inp.value; out.textContent = o.fmt ? o.fmt(v) : v + (o.unit || ""); }
      inp.addEventListener("input", function () { show(); if (o.onInput) o.onInput(+inp.value); });
      show(); row.appendChild(lab); row.appendChild(inp); row.appendChild(out); parent.appendChild(row);
      return { input: inp, set: function (v) { inp.value = v; show(); }, get: function () { return +inp.value; } };
    },
    select: function (parent, label, opts, value, on) {
      var row = LAB.ui.el("div", "enl-row"), s = document.createElement("select"); row.appendChild(LAB.ui.el("label", null, label));
      opts.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; s.appendChild(op); }); s.value = value; s.setAttribute("aria-label", label);
      s.addEventListener("change", function () { on && on(s.value); }); row.appendChild(s); parent.appendChild(row); return s;
    },
    btn: function (parent, label, on, pri) { var b = LAB.ui.el("button", "enl-btn" + (pri ? " pri" : ""), label); b.type = "button"; b.addEventListener("click", on); parent.appendChild(b); return b; },
    kv: function (parent, pairs) { var g = LAB.ui.el("div", "enl-kv"); LAB.ui.setKV(g, pairs); parent.appendChild(g); return g; },
    setKV: function (g, pairs) { g.innerHTML = pairs.map(function (p) { return "<span>" + p[0] + "</span><span>" + p[1] + "</span>"; }).join(""); },
    table: function (parent, head, rows) { var tb = LAB.ui.el("table", "enl-tbl"); LAB.ui.setTable(tb, head, rows); parent.appendChild(tb); return tb; },
    setTable: function (tb, head, rows) { tb.innerHTML = (head ? "<tr>" + head.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr>" : "") + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join(""); },
    canvas: function (parent, hCss) {
      var c = LAB.ui.el("canvas", "enl-cv"); c.style.height = hCss + "px"; parent.appendChild(c);
      c.fit = function () { var dpr = Math.min(window.devicePixelRatio || 1, 2.5), w = c.clientWidth || 360; if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hCss * dpr); } var g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); c.W = w; c.H = hCss; return g; };
      return c;
    },
    chips: function (parent, items, cur, on) {
      var bar = LAB.ui.el("div", "enl-tabs"); bar.style.padding = "4px 0"; var bs = {};
      items.forEach(function (it) { var b = LAB.ui.el("button", "enl-chip" + (it[0] === cur ? " on" : ""), it[1]); b.type = "button"; b.dataset.id = it[0]; b.addEventListener("click", function () { for (var k in bs) bs[k].classList.toggle("on", k === it[0]); on(it[0]); }); bs[it[0]] = b; bar.appendChild(b); });
      parent.appendChild(bar); bar.select = function (id) { for (var k in bs) bs[k].classList.toggle("on", k === id); }; return bar;
    },
    download: function (name, text, mime) {
      try {
        var b = new Blob([text], { type: mime || "text/plain" }), u = URL.createObjectURL(b), a = document.createElement("a");
        a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 1500); return true;
      } catch (e) { return false; }
    }
  };

  // ---- chart: lines {name, color, pts:[[x,y]...]}
  LAB.ui.chart = function (cv, o) {
    var g = cv.fit(), W = cv.W, H = cv.H, L = 44, Rr = 10, T = 14, B = 30;
    g.clearRect(0, 0, W, H); g.fillStyle = "#070a12"; g.fillRect(0, 0, W, H);
    var xs = [], ys = []; o.lines.forEach(function (l) { l.pts.forEach(function (p) { if (isFinite(p[1])) { xs.push(p[0]); ys.push(p[1]); } }); });
    if (!xs.length) { g.fillStyle = "#8fa0c0"; g.font = "12px system-ui"; g.fillText("no data", W / 2 - 20, H / 2); return; }
    var x0 = o.xmin != null ? o.xmin : Math.min.apply(0, xs), x1 = o.xmax != null ? o.xmax : Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
    if (o.ymin != null) y0 = o.ymin; if (o.ymax != null) y1 = o.ymax;
    if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; } var pad = (y1 - y0) * 0.08; y0 -= pad; y1 += pad; if (x1 - x0 < 1e-12) x1 = x0 + 1;
    function X(v) { return L + (v - x0) / (x1 - x0) * (W - L - Rr); } function Y(v) { return T + (1 - (v - y0) / (y1 - y0)) * (H - T - B); }
    g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 1; g.fillStyle = "#8697b8"; g.font = "10.5px system-ui";
    for (var i = 0; i <= 4; i++) { var yv = y0 + (y1 - y0) * i / 4, yy = Y(yv); g.beginPath(); g.moveTo(L, yy); g.lineTo(W - Rr, yy); g.stroke(); g.fillText(o.yfmt ? o.yfmt(yv) : yv.toFixed(1), 2, yy + 3); }
    for (i = 0; i <= 4; i++) { var xv = x0 + (x1 - x0) * i / 4; g.fillText(o.xfmt ? o.xfmt(xv) : +xv.toPrecision(3) + "", X(xv) - 10, H - 12); }
    if (o.xlabel) { g.fillStyle = "#6f80a0"; g.fillText(o.xlabel, W - Rr - g.measureText(o.xlabel).width, H - 1); }
    o.lines.forEach(function (l) {
      g.strokeStyle = l.color; g.lineWidth = l.w || 1.8; g.setLineDash(l.dash || []); g.beginPath(); var pen = false;
      l.pts.forEach(function (p) { if (!isFinite(p[1])) { pen = false; return; } var px = X(p[0]), py = Y(p[1]); if (!pen) g.moveTo(px, py); else g.lineTo(px, py); pen = true; }); g.stroke(); g.setLineDash([]);
      if (l.dots) { g.fillStyle = l.color; l.pts.forEach(function (p) { if (isFinite(p[1])) { g.beginPath(); g.arc(X(p[0]), Y(p[1]), 2.4, 0, 7); g.fill(); } }); }
    });
    if (o.legend !== false) { var lx = L + 4, ly = T + 4; g.font = "10.5px system-ui"; o.lines.forEach(function (l) { if (!l.name) return; var w = g.measureText(l.name).width + 18; if (lx + w > W - Rr) { lx = L + 4; ly += 14; } g.fillStyle = l.color; g.fillRect(lx, ly + 3, 10, 3); g.fillStyle = "#cbd5ea"; g.fillText(l.name, lx + 13, ly + 8); lx += w; }); }
    return { X: X, Y: Y };
  };

  var root = null, sheet = null, body = null, tabBar = null, cur = null, fab = null;
  LAB.register = function (tab) { LAB.tabs.push(tab); if (sheet) buildTabs(); };
  function buildTabs() {
    tabBar.innerHTML = ""; var order = ["nav", "exp", "sky", "model"];
    LAB.tabs.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });
    LAB.tabs.forEach(function (tb) { var b = LAB.ui.el("button", "enl-chip" + (cur === tb ? " on" : ""), t(tb.id)); b.type = "button"; b.dataset.tab = tb.id; b.addEventListener("click", function () { LAB.open(tb.id); }); tabBar.appendChild(b); });
  }
  function buildShell() {
    if (sheet) return;
    var st = document.createElement("style"); st.id = "enl-css"; st.textContent = CSS; document.head.appendChild(st);
    fab = LAB.ui.el("button", null, t("lab")); fab.id = "enl-fab"; fab.type = "button"; fab.setAttribute("aria-label", t("lab"));
    fab.addEventListener("click", function () { if (sheet.classList.contains("on")) LAB.close(); else LAB.open(cur ? cur.id : "nav"); });
    sheet = LAB.ui.el("div"); sheet.id = "enl-sheet"; sheet.setAttribute("role", "dialog");
    var hd = LAB.ui.el("div", "enl-hd"); var ttl = LAB.ui.el("b", null, "World of Enoch " + t("lab")); var x = LAB.ui.el("button", "enl-x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", t("close")); x.addEventListener("click", LAB.close);
    hd.appendChild(ttl); hd.appendChild(x); tabBar = LAB.ui.el("div", "enl-tabs"); body = LAB.ui.el("div", "enl-body");
    sheet.appendChild(hd); sheet.appendChild(tabBar); sheet.appendChild(body);
    ["touchstart", "touchmove", "pointerdown", "wheel"].forEach(function (ev) { sheet.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    document.body.appendChild(fab); document.body.appendChild(sheet); buildTabs();
  }
  LAB.open = function (id, sub) {
    buildShell(); var tb = null; LAB.tabs.forEach(function (x) { if (x.id === id) tb = x; }); if (!tb) tb = LAB.tabs[0];
    if (cur && cur !== tb && cur.hide) cur.hide();
    cur = tb; sheet.classList.add("on"); sheet.classList.toggle("full", !!tb.full);
    if (!tb.node) { tb.node = LAB.ui.el("div"); tb.build(tb.node); }
    body.innerHTML = ""; body.appendChild(tb.node); body.scrollTop = 0; buildTabs();
    if (tb.show) tb.show(sub); LAB.emit("open", id); return tb;
  };
  LAB.close = function () { if (!sheet) return; if (cur && cur.hide) cur.hide(); sheet.classList.remove("on"); LAB.emit("close"); };
  LAB.current = function () { return sheet && sheet.classList.contains("on") ? cur : null; };

  // ---------------------------------------------------------------- lifecycle
  LAB.init = function (scene, camera, renderer, state) {
    LAB.scene = scene || (state && state.scene) || null; LAB.camera = camera || (state && state.camera) || null; LAB.renderer = renderer || null; LAB.state = state || window.ENOCH_STATE || null;
    LAB.world = (state && state.world) || scene || null;
    M.syncParams(); buildShell();
    LAB.tabs.forEach(function (tb) { if (tb.init) try { tb.init(); } catch (e) { console.warn("lab init " + tb.id, e); } });
    LAB.ready = true; LAB.emit("init");
    var q = /[?&]lab=([a-z]+)(?:[:\/]([a-z0-9_]+))?/.exec(location.search); if (q) LAB.open(q[1], q[2]);
    return LAB;
  };
  LAB.update = function (state, dt) {
    if (state) LAB.state = state; dt = Math.min(dt || 0.016, 0.25);
    LAB.tabs.forEach(function (tb) { if (tb.tick) try { tb.tick(dt, cur === tb && sheet && sheet.classList.contains("on")); } catch (e) { if (!tb._warned) { tb._warned = 1; console.warn("lab tick " + tb.id, e); } } });
  };
  // auto-hook into the map: ENOCH_ON("frame") drives update when the host did not call init itself
  LAB.autoInit = function () {
    if (LAB.ready || LAB.manual) return;
    var S = window.ENOCH_STATE;
    if (S && S.scene && window.ENOCH_ON) { LAB.init(S.scene, S.camera, null, S); window.ENOCH_ON("frame", function (d) { LAB.update(window.ENOCH_STATE, d && d.dt); }); }
  };
  window.addEventListener("load", function () { setTimeout(LAB.autoInit, 300); });
})();
