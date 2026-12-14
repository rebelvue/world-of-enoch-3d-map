/* World of Enoch - sky model (classic script, global window.EM).
 * The Sun and Moon are local lights moving inside the firmament, each over the point of the disc where it stands overhead.
 * Sun circuits (1 Enoch 72): the circuit radius follows the date - wide outer circuit near the margins in December (Gate 1),
 * narrow inner circuit near the centre in June (Gate 6), the middle circuit at the equinoxes. r = (90 - lat) / 180 * R.
 * Daylight (option A, pure disc geometry): the Sun's light reaches a set distance along the disc plane from the point
 * beneath it (the "daylight radius", 10,008 km by default). Elevation falls linearly with plane distance, reaching the
 * horizon at the daylight radius, so the edge of day is a soft twilight band, never a hard circle. No spherical or
 * great-circle distance is used anywhere: the same plane distance drives the shader, the readout and the test harness.
 * Observed day lengths live only in the comparison panel and tools/model_tests.js, where the gaps are measured openly.
 */
(function () {
  "use strict";
  var D2R = Math.PI / 180, R = 10, KM = 20015 / R;
  var EM = {
    R: R, KM: KM,
    dayKm: 10008,           // daylight radius (km along the disc plane); horizon where plane distance equals this
    sunH: 3,                // sun height above the disc, scene units (1 unit = 2001.5 km)
    domeK: 1,               // firmament height factor
    RISE: -0.833,           // the sun's centre at the horizon line, as almanacs count sunrise/sunset
    skyAt: null             // set by the map (its ephemeris)
  };
  EM.K = function () { return 10008 / EM.dayKm; };
  // lat/lon (deg) -> disc x,z on the current land layout; window.ENOCH_PROJ.toDisc replaces this when the fitted layout lands
  EM.toDisc = function (la, lo) {
    if (window.ENOCH_PROJ && window.ENOCH_PROJ.toDisc) return window.ENOCH_PROJ.toDisc(la, lo);
    var r = (90 - la) / 180 * R, a = lo * D2R;
    return [r * Math.sin(a), r * Math.cos(a)];
  };
  // disc x,z -> [lat, lon] (deg) on the current land layout
  EM.toLL = function (x, z) { return [90 - Math.hypot(x, z) / R * 180, Math.atan2(x, z) / D2R]; };
  // plane distance (km) between a disc point and the point beneath a body standing over (dec deg, lon rad)
  EM.distKm = function (x, z, dec, bl) {
    var sr = (90 - dec) / 180 * R;
    return Math.hypot(x - sr * Math.sin(bl), z - sr * Math.cos(bl)) * KM;
  };
  // elevation (deg) from plane distance: overhead at the sub-point, horizon at the daylight radius
  EM.elDist = function (distKm, K) {
    var dayKm = 10008 / (K == null ? EM.K() : K);
    return Math.max(-34, 90 * (1 - distKm / dayKm));
  };
  EM.elXZ = function (x, z, dec, bl, K) { return EM.elDist(EM.distKm(x, z, dec, bl), K); };
  // elevation (deg) of a body standing over (dec deg, lon rad) seen from lat/lon (deg), via disc plane distance
  EM.elLL = function (la, lo, dec, bl, K) {
    var p = EM.toDisc(la, lo);
    return EM.elXZ(p[0], p[1], dec, bl, K);
  };
  // Enoch's six gates (1 Enoch 72): Gate 1 southernmost (December), Gate 6 northernmost (June); by the Sun's declination
  EM.gate = function (dec) { return Math.max(1, Math.min(6, 1 + Math.floor((dec + 23.44) / 46.88 * 6))); };
  // circuit position: 0 = inner (June) circuit, 1 = outer (December) circuit
  EM.circ = function (dec) { var rIn = (90 - 23.44) / 180, rOut = (90 + 23.44) / 180, r = (90 - dec) / 180; return Math.max(0, Math.min(1, (r - rIn) / (rOut - rIn))); };
  EM.circName = function (f) { return f > 0.83 ? "outer circuit" : f < 0.17 ? "inner circuit" : f > 0.4 && f < 0.6 ? "middle circuit" : f > 0.5 ? "between middle and outer" : "between inner and middle"; };
  // Moon: illuminated fraction from the Sun-Moon elongation (rad, 0 new, pi full)
  EM.illum = function (ph) { return (1 - Math.cos(ph)) / 2; };
  EM.phaseName = function (ph) {
    var p = ((ph / (2 * Math.PI)) % 1 + 1) % 1, n = ["New Moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full Moon", "Waning gibbous", "Last quarter", "Waning crescent"];
    return n[Math.floor((p * 8 + 0.5) % 8)];
  };
  // model day for a place: sunrise / sunset (minutes after local midnight in the given UTC offset), day length (min)
  // t0: days since J2000 of local midnight. Samples every 2 min, refines each crossing to ~1 s.
  EM.day = function (la, lo, t0, K) {
    var sa = EM.skyAt; if (!sa) return null;
    function e(m) { var k = sa(t0 + m / 1440); return EM.elLL(la, lo, k.sd, k.sl, K) - EM.RISE; }
    var prev = e(0), rise = null, set = null, up = 0, n = 720;
    for (var i = 1; i <= n; i++) {
      var m = i * 2, cur = e(m);
      if ((prev < 0) !== (cur < 0)) {
        var a = m - 2, b = m, fa = prev; for (var j = 0; j < 12; j++) { var c = (a + b) / 2, fc = e(c); if ((fa < 0) === (fc < 0)) { a = c; fa = fc; } else b = c; }
        if (prev < 0) { if (rise === null) rise = (a + b) / 2; } else { if (set === null || rise !== null) set = (a + b) / 2; }
      }
      if (cur >= 0) up += 2; prev = cur;
    }
    return { rise: rise, set: set, len: up, polar: rise === null && set === null ? (prev >= 0 ? "day" : "night") : null };
  };
  // GLSL: elevation of a body over S = (sin dec, cos dec, lon) at anchor-relative q (+uAnc), pure disc plane distance.
  // uDayK = 10008 / daylight km, so the daylight radius in km is 10008 / uDayK.
  EM.GLSL = "\nuniform vec2 uAnE; uniform vec3 uSubP, uMoonS; uniform float uDayK;\n" +
    "float elS(vec2 q, vec3 S){ vec2 p = q + uAnE; float dec = asin(clamp(S.x, -1.0, 1.0)) * 57.2957795;" +
    " float sr = (90.0 - dec) / 18.0; vec2 sp = vec2(sr * sin(S.z), sr * cos(S.z));" +
    " float distKm = length(p - sp) * 2001.5; return max(-34.0, 90.0 * (1.0 - distKm * uDayK / 10008.0)); }\n" +
    "float sunElP(vec2 q){ return elS(q, uSubP); }\n";
  window.EM = EM;
})();
