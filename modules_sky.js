/* modules_sky.js - sky completeness for The World of Enoch (classic script, no ES modules).
 *
 * HOST HOOKS (exact):
 *   Load order: three.min.js, enoch_sky.js, index.html main script, THEN this file:
 *     <script src="modules_sky.js"></script>
 *   It auto-initialises once window.ENOCH_STATE, window.ENOCH_ON and window.THREE exist
 *   (it polls briefly if loaded early), adds one THREE.Group to ENOCH_STATE.world, and
 *   subscribes to ENOCH_ON("frame", ...) to follow ENOCH_STATE.dayT / ENOCH_STATE.sky.
 *   Optional host wiring:
 *     - Toggle keys: if the host emits ENOCH_ON("toggle", {key, on}) with key one of
 *       "skyStars" | "skyConstellations" | "skyPlanets" | "eclipseBanner", visibility follows.
 *       Or call window.ENOCH_SKY_MODULE.setVisible({stars:true, constellations:true,
 *       planets:true, eclipseBanner:true}) directly (any subset).
 *     - Eclipse dimming: read window.ENOCH_ECLIPSE.dimming (1 = no dimming, ~0.08 = totality)
 *       each frame and multiply sunlight/daylight by it; ENOCH_ECLIPSE.moonDimming likewise
 *       for moonlight. ENOCH_ECLIPSE.onChange = fn(state) fires on type/phase change.
 *     - Banner: if the host page has an element with id "eclipse-banner", its text/visibility
 *       is driven; otherwise the module creates its own minimal glass banner (top centre).
 *     - Manual use without the host: ENOCH_SKY_MODULE.update(dayT) returns the eclipse state;
 *       ENOCH_SKY_MODULE.eclipseAt(dayT), .planetsAt(dayT), .starVisibility(lat, lon, dayT)
 *       are pure and work with no THREE/document (Node-testable).
 *   dayT convention matches the host: days since J2000 (EM.skyAt(dayT) -> {sd, sl, md, ml, st, ph}).
 *
 * MODEL NOTES (option A): ground elevation/visibility uses EM.elLL - pure disc-plane distance,
 * the same law as Sun/Moon daylight. Star/planet dome placement is azimuthal like the land
 * layout: circuit radius r = (90 - dec)/180 * R, angle = sub-point longitude, lifted onto the
 * dome shell (radius 10.28) so southern stars sit low near the rim. Catalogue values are
 * hand-entered standard bright-star RA/Dec/magnitude (J2000 approx); no NASA data anywhere.
 * Planet longitudes are simple mean-longitude models (documented below), good to a few degrees:
 * enough to place them on their circuits and show morning/evening visibility, not an almanac.
 */
(function () {
  "use strict";
  var D2R = Math.PI / 180, R = 10, DOME_R = 10.28;

  /* ---------- ephemeris fallback (same formulas as index.html skyAt) ---------- */
  function skyAtFallback(n) {
    var e = (23.439 - 4e-7 * n) * D2R, gst = (280.46061837 + 360.98564736629 * n) % 360;
    function eq(lam, bet) {
      var sl = Math.sin(lam), dec = Math.asin(Math.sin(bet) * Math.cos(e) + Math.cos(bet) * Math.sin(e) * sl);
      var ra = Math.atan2(sl * Math.cos(e) - Math.tan(bet) * Math.sin(e), Math.cos(lam));
      return [dec / D2R, ra - gst * D2R];
    }
    var g = (357.528 + 0.9856003 * n) * D2R, ls = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R;
    var Mm = (134.963 + 13.064993 * n) * D2R, F = (93.272 + 13.22935 * n) * D2R, D = (297.85 + 12.190749 * n) * D2R;
    var lm = (218.316 + 13.176396 * n + 6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D)) * D2R, bm = 5.128 * Math.sin(F) * D2R;
    var s = eq(ls, 0), m = eq(lm, bm);
    return { sd: s[0], sl: s[1], md: m[0], ml: m[1], st: -gst * D2R, ph: ((lm - ls) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), sunLon: ls, moonLon: lm, moonLat: bm, gst: gst };
  }
  function skyAt(n) {
    var EM = (typeof window !== "undefined" && window.EM) || null;
    if (EM && EM.skyAt) { var k = EM.skyAt(n); if (k.sunLon == null) { var f = skyAtFallback(n); k = { sd: k.sd, sl: k.sl, md: k.md, ml: k.ml, st: k.st, ph: k.ph, sunLon: f.sunLon, moonLon: f.moonLon, moonLat: f.moonLat, gst: f.gst }; } return k; }
    return skyAtFallback(n);
  }
  function elLL(la, lo, dec, bl) {
    var EM = (typeof window !== "undefined" && window.EM) || null;
    if (EM && EM.elLL) return EM.elLL(la, lo, dec, bl);
    var r1 = (90 - la) / 180 * R, r2 = (90 - dec) / 180 * R, a = lo * D2R;
    var distKm = Math.hypot(r1 * Math.sin(a) - r2 * Math.sin(bl), r1 * Math.cos(a) - r2 * Math.cos(bl)) * 2001.5;
    return Math.max(-34, 90 * (1 - distKm / 10008));
  }
  function wrapPi(x) { return ((x + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  function smooth(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  /* ---------- 1. eclipses ---------- */
  // Solar: elongation ph ~ 0 (new Moon) AND Moon near the Sun's declination / ecliptic latitude ~ 0.
  // Lunar: ph ~ pi (full Moon) AND the same node proximity. Separation is the Sun-Moon angular
  // separation on the sky from declinations + sub-point longitude difference.
  function eclipseAt(dayT) {
    var k = skyAt(dayT);
    var elongDeg = Math.abs(wrapPi(k.ph)) / D2R;              // 0 = new, 180 = full
    var decDiff = k.md - k.sd;
    var dLon = wrapPi(k.ml - k.sl);
    var cosSep = Math.sin(k.sd * D2R) * Math.sin(k.md * D2R) +
                 Math.cos(k.sd * D2R) * Math.cos(k.md * D2R) * Math.cos(dLon);
    var sepDeg = Math.acos(Math.max(-1, Math.min(1, cosSep))) / D2R;
    var moonLatDeg = (k.moonLat || 0) / D2R;
    var type = "none", phase = "none", dimming = 1, moonDimming = 1, coverage = 0;
    if (elongDeg < 12 && Math.abs(decDiff) < 6) {              // solar geometry
      coverage = clamp01(1 - sepDeg / 1.6);                    // discs overlap inside ~1.6 deg
      if (coverage > 0) {
        type = "solar";
        phase = sepDeg < 0.35 ? "total" : "partial";
        dimming = 1 - 0.92 * Math.pow(coverage, 1.6);          // totality floor ~0.08, never pitch black
      }
    } else if (elongDeg > 168 && Math.abs(k.md + k.sd) < 6) { // lunar: Moon near antisolar declination
      var antiSep = 180 - sepDeg;                              // Moon vs antisolar point
      coverage = clamp01(1 - antiSep / 1.8);
      if (coverage > 0) {
        type = "lunar";
        phase = antiSep < 0.7 ? "total" : antiSep < 1.3 ? "partial" : "penumbral";
        moonDimming = 1 - 0.85 * Math.pow(coverage, 1.4);
      }
    }
    var label = type === "none" ? "" :
      (phase === "total" ? "Total " : phase === "penumbral" ? "Penumbral " : "Partial ") +
      (type === "solar" ? "solar eclipse" : "lunar eclipse");
    return {
      active: type !== "none", type: type, phase: phase, label: label,
      separationDeg: sepDeg, elongationDeg: elongDeg, decDiffDeg: decDiff, moonLatDeg: moonLatDeg,
      coverage: coverage, dimming: dimming, moonDimming: moonDimming, dayT: dayT
    };
  }
  function nextEclipse(fromDayT, maxDays) {
    maxDays = maxDays || 400;
    var prev = eclipseAt(fromDayT), best = null;
    for (var d = 0.25; d <= maxDays; d += 0.25) {
      var e = eclipseAt(fromDayT + d);
      if (e.active && (!best || e.coverage > best.coverage)) best = e;
      if (best && !e.active && d > best.dayT - fromDayT + 2) break;
      prev = e;
    }
    return best;
  }
  var ECLIPSE = { active: false, type: "none", phase: "none", label: "", dimming: 1, moonDimming: 1,
                  separationDeg: 180, elongationDeg: 0, decDiffDeg: 0, coverage: 0, onChange: null, at: eclipseAt, next: nextEclipse };
  if (typeof window !== "undefined") window.ENOCH_ECLIPSE = ECLIPSE;

  /* ---------- 2. bright-star catalogue + constellations ---------- */
  // [name, RA hours, Dec deg, magnitude]
  var STARS = [
    ["Sirius", 6.752, -16.72, -1.46],
    ["Canopus", 6.399, -52.7, -0.74],
    ["Arcturus", 14.261, 19.18, -0.05],
    ["Vega", 18.616, 38.78, 0.03],
    ["Capella", 5.278, 45.99, 0.08],
    ["Rigel", 5.242, -8.2, 0.13],
    ["Procyon", 7.655, 5.22, 0.34],
    ["Betelgeuse", 5.919, 7.41, 0.42],
    ["Achernar", 1.629, -57.24, 0.46],
    ["Hadar", 14.064, -60.37, 0.61],
    ["Altair", 19.846, 8.87, 0.76],
    ["Acrux", 12.443, -63.1, 0.76],
    ["Aldebaran", 4.599, 16.51, 0.86],
    ["Antares", 16.49, -26.43, 0.96],
    ["Spica", 13.42, -11.16, 0.97],
    ["Pollux", 7.755, 28.03, 1.14],
    ["Fomalhaut", 22.961, -29.62, 1.16],
    ["Deneb", 20.69, 45.28, 1.25],
    ["Mimosa", 12.795, -59.69, 1.25],
    ["Regulus", 10.139, 11.97, 1.35],
    ["Adhara", 6.977, -28.97, 1.5],
    ["Castor", 7.577, 31.89, 1.58],
    ["Shaula", 17.56, -37.1, 1.63],
    ["Bellatrix", 5.419, 6.35, 1.64],
    ["Elnath", 5.438, 28.61, 1.68],
    ["Alnilam", 5.604, -1.2, 1.69],
    ["Alnitak", 5.679, -1.94, 1.74],
    ["Alnair", 22.137, -46.96, 1.74],
    ["Alioth", 12.901, 55.96, 1.77],
    ["Dubhe", 11.062, 61.75, 1.79],
    ["Mirfak", 3.405, 49.86, 1.79],
    ["Wezen", 7.14, -26.39, 1.84],
    ["Sargas", 17.622, -42.99, 1.87],
    ["Kaus Australis", 18.403, -34.38, 1.85],
    ["Avior", 8.375, -59.51, 1.86],
    ["Alkaid", 13.792, 49.31, 1.86],
    ["Menkalinan", 5.992, 44.95, 1.9],
    ["Atria", 16.811, -69.03, 1.91],
    ["Alhena", 6.629, 16.4, 1.92],
    ["Peacock", 20.427, -56.73, 1.94],
    ["Alsephina", 8.745, -54.71, 1.96],
    ["Mirzam", 6.378, -17.96, 1.98],
    ["Alphard", 9.46, -8.66, 1.98],
    ["Polaris", 2.53, 89.26, 1.98],
    ["Hamal", 2.119, 23.46, 2.0],
    ["Diphda", 0.727, -17.99, 2.04],
    ["Nunki", 18.921, -26.3, 2.05],
    ["Menkent", 14.111, -36.37, 2.06],
    ["Alpheratz", 0.139, 29.09, 2.06],
    ["Mirach", 1.162, 35.62, 2.05],
    ["Rasalhague", 17.588, 12.56, 2.07],
    ["Kochab", 14.845, 74.16, 2.08],
    ["Saiph", 5.796, -9.67, 2.09],
    ["Algol", 3.136, 40.96, 2.09],
    ["Denebola", 11.817, 14.57, 2.11],
    ["Almach", 2.065, 42.33, 2.1],
    ["Mintaka", 5.533, -0.3, 2.23],
    ["Sadr", 20.371, 40.26, 2.2],
    ["Eltanin", 17.943, 51.49, 2.23],
    ["Schedar", 0.675, 56.54, 2.24],
    ["Naos", 8.06, -40.0, 2.25],
    ["Caph", 0.153, 59.15, 2.27],
    ["Dschubba", 16.006, -22.62, 2.29],
    ["Merak", 11.031, 56.38, 2.37],
    ["Ankaa", 0.438, -42.31, 2.39],
    ["Girtab", 17.708, -39.03, 2.39],
    ["Enif", 21.736, 9.88, 2.39],
    ["Algenib", 0.220, 15.18, 2.84],
    ["Scheat", 23.063, 28.08, 2.44],
    ["Sabik", 17.173, -15.72, 2.43],
    ["Phecda", 11.897, 53.69, 2.44],
    ["Aludra", 7.401, -29.3, 2.45],
    ["Markab", 23.079, 15.21, 2.49],
    ["Navi", 0.945, 60.72, 2.47],
    ["Aljanah", 20.77, 33.97, 2.48],
    ["Acrab", 16.091, -19.81, 2.62],
    ["Ruchbah", 1.431, 60.24, 2.68],
    ["Mizar", 13.399, 54.93, 2.27],
    ["Segin", 1.907, 63.67, 3.38],
    ["Megrez", 12.257, 57.03, 3.31],
    ["Albireo", 19.512, 27.96, 3.18],
    ["Tarazed", 19.77, 10.61, 2.72],
    ["Alshain", 19.922, 6.41, 3.71],
    ["Sheliak", 18.835, 33.36, 3.52],
    ["Sulafat", 18.982, 32.69, 3.25],
    ["Wei", 16.836, -34.29, 2.29],
    ["Lesath", 17.513, -37.3, 2.69],
    ["Ascella", 19.043, -29.88, 2.6],
    ["Kaus Media", 18.35, -29.83, 2.7],
    ["Kaus Borealis", 18.466, -25.42, 2.82],
    ["Alnasl", 18.096, -30.42, 2.99],
    ["Phi Sagittarii", 18.756, -26.99, 3.17],
    ["Tau Sagittarii", 19.115, -27.67, 3.32],
    ["Algieba", 10.333, 19.84, 2.08],
    ["Zosma", 11.235, 20.52, 2.56],
    ["Ras Elased", 9.764, 23.77, 2.98],
    ["Adhafera", 10.278, 23.42, 3.33],
    ["Chertan", 11.237, 15.43, 3.32],
    ["Wasat", 7.34, 21.98, 3.53],
    ["Alzirr", 6.755, 12.9, 3.35],
    ["Mebsuta", 6.732, 25.13, 2.86],
    ["Tejat", 6.383, 22.51, 2.86],
    ["Alcyone", 3.791, 24.11, 2.87],
    ["Ain", 4.329, 19.18, 3.53],
    ["Hyadum I", 4.329, 15.87, 3.65],
    ["Gacrux", 12.519, -57.11, 1.63],
    ["Delta Crucis", 12.252, -58.75, 2.79],
    ["Epsilon Crucis", 12.892, -60.4, 3.59],
    ["Rigil Kentaurus", 14.66, -60.83, -0.27],
    ["Muhlifain", 12.691, -48.96, 2.21],
    ["Aspidiske", 9.289, -59.27, 2.25],
    ["Suhail", 9.133, -43.43, 2.21],
    ["Markeb", 9.368, -55.01, 2.48],
    ["Regor", 8.158, -47.34, 1.75],
    ["Zubeneschamali", 15.283, -9.38, 2.61],
    ["Zubenelgenubi", 14.848, -16.04, 2.75],
    ["Unukalhai", 15.737, 6.43, 2.65],
    ["Kornephoros", 16.504, 21.49, 2.77],
    ["Beta Trianguli Australis", 15.917, -63.43, 2.85],
    ["Gamma Trianguli Australis", 15.313, -68.68, 2.87],
    ["Beta Gruis", 22.711, -46.88, 2.07],
    ["Gamma Gruis", 21.916, -37.36, 3.0],
    ["Alderamin", 21.309, 62.59, 2.44],
    ["Alfirk", 21.48, 70.56, 3.23],
    ["Errai", 23.656, 77.63, 3.21],
    ["Izar", 14.749, 27.07, 2.37],
    ["Muphrid", 13.911, 18.4, 2.68],
    ["Seginus", 14.535, 38.31, 3.03],
    ["Nekkar", 15.032, 40.39, 3.49],
    ["Alphekka", 15.578, 26.71, 2.23],
    ["Zeta Herculis", 16.688, 31.61, 2.81],
    ["Rasalgethi", 17.244, 14.39, 3.35],
    ["Marfik", 17.715, 4.57, 3.83],
    ["Sigma Octantis", 21.477, -88.96, 5.42],
    ["Chi Octantis", 18.102, -87.61, 5.3],
    ["Beta Hydri", 0.429, -77.25, 2.8],
    ["Alpha Hydri", 1.988, -61.57, 2.86],
    ["Alpha Tucanae", 22.311, -60.26, 2.86],
    ["Gamma Phoenicis", 1.473, -43.32, 3.41],
    ["Beta Phoenicis", 1.103, -46.72, 3.3],
    ["Alpha Doradus", 4.567, -55.05, 3.3],
    ["Beta Reticuli", 3.735, -64.81, 3.84],
    ["Alpha Muscae", 12.62, -69.14, 2.69],
    ["Beta Muscae", 12.772, -68.11, 3.05],
    ["Alpha Circini", 14.708, -64.98, 3.19],
    ["Gamma Normae", 16.33, -50.16, 4.01],
    ["Alpha Arae", 17.531, -49.88, 2.84],
    ["Beta Arae", 17.425, -55.53, 2.85],
    ["Beta Pavonis", 20.746, -66.2, 3.42],
    ["Alpha Indi", 20.628, -47.29, 3.11],
    ["Beta Indi", 20.905, -58.45, 3.67],
    ["Alpha Telescopii", 18.456, -45.97, 3.49]
  ];
  var STAR_BY_NAME = {};
  STARS.forEach(function (s, i) { STAR_BY_NAME[s[0]] = i; });
  var CONSTELLATIONS = {
    "Crux": [["Acrux", "Mimosa"], ["Acrux", "Gacrux"], ["Mimosa", "Delta Crucis"], ["Delta Crucis", "Gacrux"], ["Gacrux", "Epsilon Crucis"], ["Epsilon Crucis", "Mimosa"]],
    "Centaurus pointers": [["Rigil Kentaurus", "Hadar"], ["Hadar", "Menkent"]],
    "Orion": [["Betelgeuse", "Bellatrix"], ["Bellatrix", "Mintaka"], ["Mintaka", "Alnilam"], ["Alnilam", "Alnitak"], ["Alnitak", "Saiph"], ["Saiph", "Rigel"], ["Rigel", "Mintaka"], ["Betelgeuse", "Alnitak"]],
    "Ursa Major": [["Dubhe", "Merak"], ["Merak", "Phecda"], ["Phecda", "Megrez"], ["Megrez", "Dubhe"], ["Megrez", "Alioth"], ["Alioth", "Mizar"], ["Mizar", "Alkaid"]],
    "Cassiopeia": [["Caph", "Schedar"], ["Schedar", "Navi"], ["Navi", "Ruchbah"], ["Ruchbah", "Segin"]],
    "Cygnus": [["Deneb", "Sadr"], ["Sadr", "Albireo"], ["Sadr", "Aljanah"]],
    "Lyra": [["Vega", "Sheliak"], ["Sheliak", "Sulafat"], ["Sulafat", "Vega"]],
    "Aquila": [["Altair", "Tarazed"], ["Altair", "Alshain"]],
    "Scorpius": [["Acrab", "Dschubba"], ["Dschubba", "Antares"], ["Antares", "Wei"], ["Wei", "Sargas"], ["Sargas", "Shaula"], ["Shaula", "Lesath"]],
    "Sagittarius": [["Alnasl", "Kaus Media"], ["Kaus Media", "Kaus Australis"], ["Kaus Australis", "Ascella"], ["Ascella", "Nunki"], ["Nunki", "Kaus Borealis"], ["Kaus Borealis", "Kaus Media"]],
    "Leo": [["Regulus", "Algieba"], ["Algieba", "Zosma"], ["Zosma", "Denebola"], ["Denebola", "Chertan"], ["Chertan", "Regulus"]],
    "Taurus": [["Aldebaran", "Ain"], ["Ain", "Hyadum I"], ["Aldebaran", "Elnath"]],
    "Gemini": [["Castor", "Pollux"], ["Pollux", "Wasat"], ["Castor", "Mebsuta"], ["Mebsuta", "Tejat"], ["Pollux", "Alhena"]],
    "Canis Major": [["Sirius", "Mirzam"], ["Sirius", "Wezen"], ["Wezen", "Adhara"], ["Adhara", "Aludra"]],
    "Perseus": [["Mirfak", "Algol"], ["Mirfak", "Almach"]],
    "Andromeda": [["Alpheratz", "Mirach"], ["Mirach", "Almach"]],
    "Pegasus": [["Markab", "Scheat"], ["Scheat", "Alpheratz"], ["Alpheratz", "Algenib"], ["Algenib", "Markab"], ["Markab", "Enif"]],
    "Triangulum Australe": [["Atria", "Beta Trianguli Australis"], ["Beta Trianguli Australis", "Gamma Trianguli Australis"], ["Gamma Trianguli Australis", "Atria"]],
    "Grus": [["Alnair", "Beta Gruis"], ["Beta Gruis", "Gamma Gruis"]],
    "Phoenix": [["Ankaa", "Beta Phoenicis"], ["Beta Phoenicis", "Gamma Phoenicis"]],
    "Musca": [["Alpha Muscae", "Beta Muscae"]],
    "Ara": [["Alpha Arae", "Beta Arae"]],
    "Bootes": [["Arcturus", "Izar"], ["Arcturus", "Muphrid"], ["Izar", "Seginus"], ["Seginus", "Nekkar"], ["Nekkar", "Arcturus"]],
    "Corona Borealis": [["Alphekka", "Nekkar"]],
    "Hercules": [["Rasalgethi", "Kornephoros"], ["Kornephoros", "Zeta Herculis"]],
    "Cepheus": [["Alderamin", "Alfirk"], ["Alfirk", "Errai"]],
    "Libra": [["Zubenelgenubi", "Zubeneschamali"]],
    "Ophiuchus": [["Rasalhague", "Sabik"], ["Sabik", "Marfik"]],
    "Hydrus": [["Beta Hydri", "Alpha Hydri"]],
    "Pavo": [["Peacock", "Beta Pavonis"]],
    "Indus": [["Alpha Indi", "Beta Indi"]]
  };
  // dome position for a catalogue star (local, before sidereal rotation.y = sky.st)
  function starDomePos(raH, dec) {
    var rho = (90 - dec) / 180 * DOME_R, a = raH * 15 * D2R;
    var y = Math.sqrt(Math.max(0.0004, DOME_R * DOME_R - rho * rho));
    return [rho * Math.sin(a), y, rho * Math.cos(a)];
  }
  // model visibility of a named star from lat/lon at dayT (disc-plane elevation law)
  function starVisibility(name, la, lo, dayT) {
    var i = STAR_BY_NAME[name]; if (i == null) return null;
    var s = STARS[i], k = skyAt(dayT), gst = (k.gst != null ? k.gst : -k.st / D2R);
    var lon = (s[1] * 15 - gst) * D2R;
    return { name: name, dec: s[2], mag: s[3], elevationDeg: elLL(la, lo, s[2], lon), subLonDeg: wrapPi(lon) / D2R };
  }
  function cruxReport(la, lo, dayT) {
    var names = ["Acrux", "Mimosa", "Gacrux", "Delta Crucis"];
    var maxEl = -99, hoursUp = 0, allUpAt = null;
    for (var h = 0; h < 24; h += 0.25) {
      var t = Math.floor(dayT) + h / 24, els = names.map(function (n) { return starVisibility(n, la, lo, t).elevationDeg; });
      var mn = Math.min.apply(null, els);
      if (mn > maxEl) maxEl = mn;
      if (mn > 0) { hoursUp += 0.25; if (allUpAt == null) allUpAt = h; }
    }
    return { lat: la, lon: lo, maxMinElevationDeg: maxEl, hoursAllFourUp: hoursUp, firstAllUpUTC: allUpAt };
  }

  /* ---------- 3. five visible planets (simple mean-longitude models) ---------- */
  // [name, mean longitude at J2000 deg, rate deg/day, eccentricity-ish amplitude deg, incl deg,
  //  node deg, colour, sprite size, circuit height units, geocentric correction amplitude deg]
  var PLANETS = [
    ["Mercury", 252.25, 4.09233445, 23.4, 7.0, 48.3, 0xc9b8a6, 0.16, 2.72, 0],
    ["Venus",   181.98, 1.60213034, 0.8, 3.4, 76.7, 0xfff2d8, 0.30, 2.86, 0],
    ["Mars",    355.45, 0.52402068, 10.7, 1.85, 49.6, 0xff9a66, 0.22, 3.14, 18],
    ["Jupiter",  34.40, 0.08308529, 5.6, 1.3, 100.5, 0xf2ddba, 0.34, 3.28, 11],
    ["Saturn",   49.94, 0.03337191, 6.4, 2.5, 113.7, 0xe8d9a8, 0.30, 3.42, 6]
  ];
  function planetsAt(dayT) {
    var k = skyAt(dayT), e = 23.439 * D2R, gst = (k.gst != null ? k.gst : -k.st / D2R) * D2R;
    return PLANETS.map(function (p) {
      var L = (p[1] + p[2] * dayT) * D2R;
      var lam = L + p[3] * D2R * Math.sin(L - p[5] * D2R);            // crude equation of centre
      if (p[9]) lam += p[9] * D2R * Math.sin(lam - k.sunLon);          // outer-planet geocentric swing
      if (!p[9]) { // inner planets: elongation oscillates within its bound (Mercury 28 deg, Venus 47 deg)
        var maxEl = (p[0] === "Mercury" ? 28 : 47) * D2R;
        lam = k.sunLon + maxEl * Math.sin(wrapPi(L - k.sunLon));
      }
      var bet = p[4] * D2R * Math.sin(lam - p[5] * D2R);
      var dec = Math.asin(Math.sin(bet) * Math.cos(e) + Math.cos(bet) * Math.sin(e) * Math.sin(lam)) / D2R;
      var ra = Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(bet) * Math.sin(e), Math.cos(lam));
      var lon = ra - gst;                                              // sub-point longitude (rad)
      var elong = Math.abs(wrapPi(lam - k.sunLon)) / D2R;
      return { name: p[0], eclipticLonDeg: ((lam / D2R) % 360 + 360) % 360, dec: dec, subLon: lon,
               elongationDeg: elong, morning: wrapPi(lam - k.sunLon) < 0,
               colour: p[6], size: p[7], height: p[8] };
    });
  }

  /* ---------- rendering (only when host + THREE are present) ---------- */
  var vis = { stars: true, constellations: true, planets: true, eclipseBanner: true };
  var group = null, starGroup = null, lineGroup = null, planetGroup = null, planetSprites = {}, bannerEl = null, inited = false;
  function glowTexture(THREE, hex) {
    var c = document.createElement("canvas"); c.width = c.height = 128;
    var x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    var col = "#" + hex.toString(16).padStart(6, "0");
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.18, col); g.addColorStop(0.45, col + "55"); g.addColorStop(1, col + "00");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  function buildScene(THREE, world) {
    group = new THREE.Group(); group.name = "enoch-sky-module";
    // catalogue stars: points sized by magnitude, on the dome shell
    var pos = new Float32Array(STARS.length * 3), col = new Float32Array(STARS.length * 3), siz = new Float32Array(STARS.length);
    STARS.forEach(function (s, i) {
      var p = starDomePos(s[1], s[2]);
      pos.set(p, i * 3);
      var b = Math.max(0.25, Math.min(1.15, 1.05 - s[3] * 0.22));
      var warm = s[3] < 0.5 ? [1, 0.97, 0.92] : [0.92, 0.95, 1];
      col.set([warm[0] * b, warm[1] * b, warm[2] * b], i * 3);
      siz[i] = Math.max(1.6, 5.2 - s[3] * 0.85);
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aC", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aS", new THREE.BufferAttribute(siz, 1));
    var starMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPx: { value: (typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1) } },
      vertexShader: "attribute vec3 aC; attribute float aS; uniform float uPx; varying vec3 vC;" +
        "void main(){ vC = aC; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aS * uPx; gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec3 vC; void main(){ vec2 pc = gl_PointCoord - 0.5; float d = length(pc) * 2.0;" +
        " if (d >= 1.0) discard; float a = exp(-d * d * 3.5); gl_FragColor = vec4(vC * a, 1.0); }"
    });
    var points = new THREE.Points(g, starMat);
    points.frustumCulled = false; points.renderOrder = 4;
    starGroup = new THREE.Group(); starGroup.add(points); group.add(starGroup);
    // constellation lines
    var lp = [];
    Object.keys(CONSTELLATIONS).forEach(function (cn) {
      CONSTELLATIONS[cn].forEach(function (pair) {
        var a = STARS[STAR_BY_NAME[pair[0]]], b = STARS[STAR_BY_NAME[pair[1]]];
        if (!a || !b) return;
        lp.push.apply(lp, starDomePos(a[1], a[2])); lp.push.apply(lp, starDomePos(b[1], b[2]));
      });
    });
    var lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(lp), 3));
    var lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
      color: 0x8fb8dd, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending }));
    lines.frustumCulled = false; lines.renderOrder = 4;
    lineGroup = new THREE.Group(); lineGroup.add(lines); group.add(lineGroup);
    // planets: glow sprites on their circuits (positions updated per frame)
    planetGroup = new THREE.Group();
    PLANETS.forEach(function (p) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(THREE, p[6]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
      sp.scale.set(p[7] * 0.22, p[7] * 0.22, 1); sp.renderOrder = 6; sp.name = "planet-" + p[0];
      planetSprites[p[0]] = sp; planetGroup.add(sp);
    });
    group.add(planetGroup);
    world.add(group);
    applyVis();
  }
  function applyVis() {
    if (starGroup) starGroup.visible = vis.stars;
    if (lineGroup) lineGroup.visible = vis.constellations;
    if (planetGroup) planetGroup.visible = vis.planets;
    if (bannerEl && !vis.eclipseBanner) bannerEl.style.display = "none";
  }
  function ensureBanner() {
    if (typeof document === "undefined") return null;
    bannerEl = document.getElementById("eclipse-banner");
    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.id = "eclipse-banner";
      bannerEl.style.cssText = "position:fixed;top:calc(env(safe-area-inset-top,0px) + 64px);left:50%;transform:translateX(-50%);" +
        "z-index:40;padding:8px 16px;border-radius:999px;background:rgba(10,14,24,.72);color:#ffe9c4;" +
        "font:600 13px system-ui,sans-serif;letter-spacing:.04em;backdrop-filter:blur(8px);" +
        "border:1px solid rgba(255,220,160,.35);pointer-events:none;display:none;white-space:nowrap";
      document.body.appendChild(bannerEl);
    }
    return bannerEl;
  }
  var lastEclipseKey = "";
  function update(dayT) {
    var e = eclipseAt(dayT);
    var key = e.type + "/" + e.phase;
    ECLIPSE.active = e.active; ECLIPSE.type = e.type; ECLIPSE.phase = e.phase; ECLIPSE.label = e.label;
    ECLIPSE.dimming = e.dimming; ECLIPSE.moonDimming = e.moonDimming; ECLIPSE.coverage = e.coverage;
    ECLIPSE.separationDeg = e.separationDeg; ECLIPSE.elongationDeg = e.elongationDeg; ECLIPSE.decDiffDeg = e.decDiffDeg;
    if (key !== lastEclipseKey) { lastEclipseKey = key; if (ECLIPSE.onChange) ECLIPSE.onChange(ECLIPSE); }
    var b = ensureBanner();
    if (b) {
      if (e.active && vis.eclipseBanner) { b.textContent = e.label + "  ·  " + Math.round(e.coverage * 100) + "%"; b.style.display = "block"; }
      else b.style.display = "none";
    }
    if (group) {
      var k = skyAt(dayT);
      if (starGroup) starGroup.rotation.y = k.st;
      if (lineGroup) lineGroup.rotation.y = k.st;
      planetsAt(dayT).forEach(function (p) {
        var sp = planetSprites[p.name]; if (!sp) return;
        var r = (90 - p.dec) / 180 * R;
        sp.position.set(r * Math.sin(p.subLon), p.height, r * Math.cos(p.subLon));
      });
    }
    return e;
  }
  function init() {
    if (inited || typeof window === "undefined") return false;
    if (!window.THREE || !window.ENOCH_STATE || !window.ENOCH_STATE.world) return false;
    buildScene(window.THREE, window.ENOCH_STATE.world);
    inited = true;
    if (window.ENOCH_ON) {
      window.ENOCH_ON("frame", function () { update(window.ENOCH_STATE.dayT || 0); });
      window.ENOCH_ON("toggle", function (d) {
        if (!d) return;
        if (d.key === "skyStars") vis.stars = !!d.on;
        else if (d.key === "skyConstellations") vis.constellations = !!d.on;
        else if (d.key === "skyPlanets") vis.planets = !!d.on;
        else if (d.key === "eclipseBanner") vis.eclipseBanner = !!d.on;
        else return;
        applyVis();
      });
    }
    update(window.ENOCH_STATE.dayT || 0);
    return true;
  }
  var api = {
    init: init, update: update, eclipseAt: eclipseAt, nextEclipse: nextEclipse,
    planetsAt: planetsAt, starVisibility: starVisibility, cruxReport: cruxReport,
    STARS: STARS, CONSTELLATIONS: CONSTELLATIONS, PLANETS: PLANETS,
    setVisible: function (v) { Object.assign(vis, v || {}); applyVis(); },
    getVisible: function () { return Object.assign({}, vis); }
  };
  if (typeof window !== "undefined") {
    window.ENOCH_SKY_MODULE = api;
    if (!init()) {
      var tries = 0, iv = setInterval(function () { if (init() || ++tries > 100) clearInterval(iv); }, 100);
    }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
