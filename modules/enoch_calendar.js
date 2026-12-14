/* World of Enoch - Enoch calendar (1 Enoch 72-82, Jubilees 6), classic script.
 * window.ENOCH_CAL: fromDate(date) -> Enoch date, toDate({year, month, day} | {year, doy}) -> Date (local midnight),
 *   yearStart(y), equinox(y), festivals, months, info.
 * UI: date pill (Modern / Enoch / Both), interactive wheel sheet.
 *
 * EPOCH (documented in the info panel): an Enoch year has 364 days = 52 weeks = 4 seasons x 91 days, months of
 * 30, 30, 31 days (the 31st day closes each season: 1 Enoch 75:1-2, 82:4-6). Day 1 of month 1 is a Wednesday, the
 * fourth day, when the luminaries were made (Genesis 1:14-19). Year Y starts on the first Wednesday on or after the
 * calendar date of the March equinox of Y as dated in Jerusalem (UTC+2). The 364-day count runs from there; when the
 * next year's start falls 371 days later, the 7 days between are an added week (days 365-371) so the year stays with
 * the equinox. Days are civil days (midnight to midnight) in the viewer's time zone.
 */
(function () {
  "use strict";
  var DAY = 86400000;
  var MLEN = [30, 30, 31, 30, 30, 31, 30, 30, 31, 30, 30, 31];
  var MSTART = []; (function () { var s = 0; for (var i = 0; i < 12; i++) { MSTART.push(s); s += MLEN[i]; } })();
  // 1 Enoch 72: the portal (gate) the sun rises in during each month, and the day length in parts (of 18) by month end
  var GATE = [4, 5, 6, 6, 5, 4, 3, 2, 1, 1, 2, 3];
  var PARTS = [10, 11, 12, 11, 10, 9, 8, 7, 6, 7, 8, 9];
  // 1 Enoch 82:13-20: leaders of the four seasons (the quarter days)
  var LEADERS = ["Milki'el", "Hel'emmelek", "Mel'eyal", "Narel"];

  // ---------- March equinox (Meeus, Astronomical Algorithms ch. 27) ----------
  var PT = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226], [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074]];
  var eqC = {};
  function equinox(y) { // Date (UTC instant) of the March equinox
    if (eqC[y]) return eqC[y];
    var Y = (y - 2000) / 1000, J0 = 2451623.80984 + 365242.37404 * Y + 0.05169 * Y * Y - 0.00411 * Y * Y * Y - 0.00057 * Y * Y * Y * Y;
    if (y < 1000) { Y = y / 1000; J0 = 1721139.29189 + 365242.13740 * Y + 0.06134 * Y * Y + 0.00111 * Y * Y * Y - 0.00071 * Y * Y * Y * Y; }
    var T = (J0 - 2451545) / 36525, W = (35999.373 * T - 2.47) * Math.PI / 180, dl = 1 + 0.0334 * Math.cos(W) + 0.0007 * Math.cos(2 * W), S = 0;
    for (var i = 0; i < PT.length; i++) S += PT[i][0] * Math.cos((PT[i][1] + PT[i][2] * T) * Math.PI / 180);
    var jde = J0 + 0.00001 * S / dl, dT = 69 / 86400; // TT -> UT (Delta T ~69 s in the 2020s; negligible for a date)
    return (eqC[y] = new Date((jde - dT - 2440587.5) * DAY));
  }
  // local-midnight Date for a civil date
  function ymd(y, m, d) { var x = new Date(y, m - 1, d); x.setFullYear(y); x.setHours(0, 0, 0, 0); return x; }
  function dayNum(dt) { return Math.round((ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()) - ymd(1970, 1, 1)) / DAY); } // DST-safe day index
  var ysC = {};
  function yearStart(y) { // local-midnight Date of 1/1 of Enoch year y
    if (ysC[y]) return ysC[y];
    var e = new Date(equinox(y).getTime() + 2 * 3600000); // Jerusalem standard time
    var d0 = ymd(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate());
    var add = (3 - d0.getDay() + 7) % 7; // 3 = Wednesday
    return (ysC[y] = ymd(d0.getFullYear(), d0.getMonth() + 1, d0.getDate() + add));
  }
  function fromDate(date) {
    date = date ? new Date(date) : new Date();
    var n = dayNum(date), y = date.getFullYear();
    if (n < dayNum(yearStart(y))) y--;
    var s = dayNum(yearStart(y)), len = dayNum(yearStart(y + 1)) - s, doy = n - s + 1;
    var r = { year: y, doy: doy, yearLength: len, added: doy > 364, month: 0, day: 0, season: 0, weekday: 0, sabbath: false, gate: 0, parts: 0 };
    r.weekday = ((doy - 1 + 3) % 7) + 1; // 1 = Sunday .. 7 = Sabbath; day 1 is a Wednesday (4)
    r.sabbath = r.weekday === 7;
    if (!r.added) {
      for (var m = 11; m >= 0; m--) if (doy > MSTART[m]) { r.month = m + 1; r.day = doy - MSTART[m]; break; }
      r.season = Math.ceil(r.month / 3); r.gate = GATE[r.month - 1]; r.parts = PARTS[r.month - 1];
      r.quarterDay = r.day === 31 ? LEADERS[r.season - 1] : null;
    } else { r.month = 13; r.day = doy - 364; r.season = 4; r.gate = 3; r.parts = 9; }
    r.festivals = festivalsOn(r.month, r.day);
    return r;
  }
  function toDate(e) {
    var y = e.year, doy = e.doy != null ? e.doy : (e.month === 13 ? 364 + e.day : MSTART[e.month - 1] + e.day);
    var s = yearStart(y); return ymd(s.getFullYear(), s.getMonth() + 1, s.getDate() + doy - 1);
  }
  // ---------- festivals (Leviticus 23, Jubilees 6, 1 Enoch 75/82; Qumran-calendar dates where scripture leaves a weekday) ----------
  var FEST = [
    { k: "f_newyear", m: 1, d: 1, ref: "Exodus 12:2 · Jubilees 6:23" },
    { k: "f_passover", m: 1, d: 14, ref: "Leviticus 23:5" },
    { k: "f_unleavened", m: 1, d: 15, to: 21, ref: "Leviticus 23:6-8" },
    { k: "f_firstfruits", m: 1, d: 26, ref: "Leviticus 23:10-11 (day after the Sabbath after the feast)" },
    { k: "f_shavuot", m: 3, d: 15, ref: "Jubilees 6:17-21 · Leviticus 23:15-16" },
    { k: "f_wine", m: 5, d: 3, ref: "Temple Scroll 11QT 19-21" },
    { k: "f_oil", m: 6, d: 22, ref: "Temple Scroll 11QT 21-22" },
    { k: "f_trumpets", m: 7, d: 1, ref: "Leviticus 23:24" },
    { k: "f_atonement", m: 7, d: 10, ref: "Leviticus 23:27" },
    { k: "f_tabernacles", m: 7, d: 15, to: 21, ref: "Leviticus 23:34" },
    { k: "f_eighth", m: 7, d: 22, ref: "Leviticus 23:36" },
    { k: "f_q1", m: 1, d: 1, q: 1, ref: "Jubilees 6:23-29" }, { k: "f_q2", m: 4, d: 1, q: 1, ref: "Jubilees 6:23-29" },
    { k: "f_q3", m: 7, d: 1, q: 1, ref: "Jubilees 6:23-29" }, { k: "f_q4", m: 10, d: 1, q: 1, ref: "Jubilees 6:23-29" },
    { k: "f_day31", m: 3, d: 31, q: 1, ref: "1 Enoch 75:1-2 · 82:11-20" }, { k: "f_day31", m: 6, d: 31, q: 1, ref: "1 Enoch 75:1-2 · 82:11-20" },
    { k: "f_day31", m: 9, d: 31, q: 1, ref: "1 Enoch 75:1-2 · 82:11-20" }, { k: "f_day31", m: 12, d: 31, q: 1, ref: "1 Enoch 75:1-2 · 82:11-20" }
  ];
  function festivalsOn(m, d) { return FEST.filter(function (f) { return f.m === m && d >= f.d && d <= (f.to || f.d); }); }

  var CAL = window.ENOCH_CAL = {
    MLEN: MLEN, GATE: GATE, PARTS: PARTS, LEADERS: LEADERS, FEST: FEST,
    equinox: equinox, yearStart: yearStart, fromDate: fromDate, toDate: toDate, festivalsOn: festivalsOn,
    mode: "both" // "modern" | "enoch" | "both"
  };
  try { var sm = localStorage.getItem("enoch.calmode"); if (sm) CAL.mode = sm; } catch (e) {}

  // ---------- UI ----------
  var U = window.ENOCH_UI; if (!U) return;
  var t = U.t;
  var SEAS_COL = ["#7fbf7b", "#e9c46a", "#d08c60", "#8fb3d9"]; // spring, summer, autumn, winter
  function seasCol(i) { var P = U.palette("seasons"); return (P || SEAS_COL)[i]; }
  function wdName(w) { return t("wd" + w); }
  function enochLine(e, short) {
    if (e.added) return t("cal_added", { d: e.day }) + " · " + e.year;
    var s = t("cal_mday", { m: e.month, d: e.day });
    if (!short) s += " · " + wdName(e.weekday);
    return s;
  }
  function modernLine(d) {
    var I = window.ENOCH_I18N, lang = I ? I.lang : "en";
    try { return d.toLocaleDateString(lang === "ro" ? "ro-RO" : "en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/[\u0103\u00e2\u00ee\u0219\u021b\u015f\u0163\u0102\u00c2\u00ce\u0218\u021a]/g, function (c) { return { "\u0103": "a", "\u00e2": "a", "\u00ee": "i", "\u0219": "s", "\u021b": "t", "\u015f": "s", "\u0163": "t", "\u0102": "A", "\u00c2": "A", "\u00ce": "I", "\u0218": "S", "\u021a": "T" }[c]; }); }
    catch (x) { return d.toDateString(); }
  }
  CAL.modernLine = modernLine; CAL.enochLine = enochLine;
  var pill = null, lastKey = "";
  function pillUpdate(force) {
    if (!pill) return;
    var d = U.date(), e = fromDate(d), k = CAL.mode + dayNum(d) + (window.ENOCH_I18N ? ENOCH_I18N.lang : "");
    if (!force && k === lastKey) return; lastKey = k;
    var fest = e.festivals.filter(function (f) { return !f.q; })[0] || e.festivals[0];
    var en = "<b>" + U.esc(enochLine(e, CAL.mode === "both")) + "</b>" + (e.sabbath ? " <i>\u00b7 " + U.esc(t("sabbath")) + "</i>" : "");
    var sub = "<small>" + U.esc(t("gate_n", { n: e.gate })) + (fest ? " \u00b7 " + U.esc(t(fest.k)) : "") + "</small>";
    var html = CAL.mode === "modern" ? "<b>" + U.esc(modernLine(d)) + "</b>" : CAL.mode === "enoch" ? en + sub : "<b>" + U.esc(modernLine(d)) + "</b><span>" + en.replace(/<\/?b>/g, "") + "</span>" + sub;
    pill.innerHTML = html;
    pill.setAttribute("aria-label", t("cal_title") + ": " + pill.textContent);
  }
  function mountPill() {
    if (pill) return;
    pill = U.el("button", "eu eu-glass eu-pill"); pill.type = "button"; pill.id = "eu-datepill";
    pill.addEventListener("click", function () { U.openSheet("cal"); });
    document.body.appendChild(pill); pillUpdate(true);
    setInterval(function () { pillUpdate(false); }, 1000);
    U.on("time", function () { pillUpdate(true); if (U.openId === "cal") drawWheel(); });
    U.on("lang", function () { pillUpdate(true); });
  }
  CAL.setMode = function (m) { CAL.mode = m; try { localStorage.setItem("enoch.calmode", m); } catch (e) {} pillUpdate(true); U.emit("calmode", m); };

  // wheel: 364 day ticks clockwise from the top (1/1 at 12 o'clock), seasons coloured, month numbers, gates ring
  var SV = "http://www.w3.org/2000/svg", wheel = null, selDoy = null, selYear = null;
  function polar(cx, cy, r, a) { return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; }
  function arc(cx, cy, r0, r1, a0, a1) {
    var p0 = polar(cx, cy, r1, a0), p1 = polar(cx, cy, r1, a1), p2 = polar(cx, cy, r0, a1), p3 = polar(cx, cy, r0, a0), lg = a1 - a0 > Math.PI ? 1 : 0;
    return "M" + p0 + "A" + r1 + "," + r1 + " 0 " + lg + " 1 " + p1 + "L" + p2 + "A" + r0 + "," + r0 + " 0 " + lg + " 0 " + p3 + "Z";
  }
  function doyAngle(doy) { return (doy - 0.5) / 364 * Math.PI * 2; }
  function drawWheel() {
    if (!wheel) return;
    var now = fromDate(U.date()); if (selYear == null) { selYear = now.year; selDoy = Math.min(364, now.doy); }
    var cx = 170, cy = 170, s = "";
    // season + month bands
    for (var m = 0; m < 12; m++) {
      var a0 = MSTART[m] / 364 * 2 * Math.PI, a1 = (MSTART[m] + MLEN[m]) / 364 * 2 * Math.PI, col = seasCol(Math.floor(m / 3));
      s += '<path d="' + arc(cx, cy, 128, 150, a0 + 0.004, a1 - 0.004) + '" fill="' + col + '" fill-opacity="0.28" stroke="' + col + '" stroke-opacity="0.55" stroke-width="1"/>';
      var pm = polar(cx, cy, 139, (a0 + a1) / 2);
      s += '<text x="' + pm[0].toFixed(1) + '" y="' + (pm[1] + 4).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="600" fill="#fff">' + (m + 1) + "</text>";
      // gates ring
      var pg = polar(cx, cy, 112, (a0 + a1) / 2);
      s += '<text x="' + pg[0].toFixed(1) + '" y="' + (pg[1] + 3.5).toFixed(1) + '" text-anchor="middle" font-size="9.5" fill="rgba(255,255,255,.66)">' + GATE[m] + "</text>";
    }
    // day ticks, sabbaths, festivals
    for (var d = 1; d <= 364; d++) {
      var a = doyAngle(d), wk = ((d - 1 + 3) % 7) + 1, e = null, mm = 0, dd = 0;
      for (var q = 11; q >= 0; q--) if (d > MSTART[q]) { mm = q + 1; dd = d - MSTART[q]; break; }
      var fs = festivalsOn(mm, dd), big = fs.filter(function (f) { return !f.q; }).length, qd = fs.length && !big;
      var r0 = 152, r1 = wk === 7 ? 160 : 156;
      var p0 = polar(cx, cy, r0, a), p1 = polar(cx, cy, r1, a);
      s += '<line x1="' + p0[0].toFixed(1) + '" y1="' + p0[1].toFixed(1) + '" x2="' + p1[0].toFixed(1) + '" y2="' + p1[1].toFixed(1) + '" stroke="' + (wk === 7 ? "#fff" : "rgba(255,255,255,.32)") + '" stroke-width="' + (wk === 7 ? 1.3 : 0.7) + '"/>';
      if (big || qd) { var pf = polar(cx, cy, 165, a); s += '<circle cx="' + pf[0].toFixed(1) + '" cy="' + pf[1].toFixed(1) + '" r="' + (big ? 2.6 : 1.8) + '" fill="' + (big ? "#e9c46a" : "#9ad1ff") + '"/>'; }
    }
    // inner day/night parts dial for the selected month
    var se = fromDate(toDate({ year: selYear, doy: selDoy })), parts = se.parts, dayFrac = parts / 18;
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="98" fill="rgba(0,0,0,.25)" stroke="rgba(255,255,255,.12)"/>';
    s += '<path d="' + arc(cx, cy, 92, 97, -Math.PI * dayFrac, Math.PI * dayFrac) + '" fill="#e9c46a" fill-opacity=".85"/>';
    s += '<path d="' + arc(cx, cy, 92, 97, Math.PI * dayFrac, 2 * Math.PI - Math.PI * dayFrac) + '" fill="#3c5a8a" fill-opacity=".9"/>';
    // today marker + selection
    var an = doyAngle(Math.min(364, now.doy)), pn = polar(cx, cy, 170, an), pn2 = polar(cx, cy, 126, an);
    if (now.year === selYear) s += '<line x1="' + pn[0].toFixed(1) + '" y1="' + pn[1].toFixed(1) + '" x2="' + pn2[0].toFixed(1) + '" y2="' + pn2[1].toFixed(1) + '" stroke="#2fbf71" stroke-width="2.4" stroke-linecap="round"/>';
    var as = doyAngle(selDoy), ps = polar(cx, cy, 158, as);
    s += '<circle cx="' + ps[0].toFixed(1) + '" cy="' + ps[1].toFixed(1) + '" r="9" fill="none" stroke="#fff" stroke-width="2"/>';
    // centre text
    s += '<text x="' + cx + '" y="' + (cy - 26) + '" text-anchor="middle" font-size="12" fill="rgba(255,255,255,.6)">' + U.esc(t("cal_year", { y: se.year })) + "</text>";
    s += '<text x="' + cx + '" y="' + (cy + 2) + '" text-anchor="middle" font-size="22" font-weight="600" fill="#fff">' + U.esc(se.added ? t("cal_added", { d: se.day }) : t("cal_mday", { m: se.month, d: se.day })) + "</text>";
    s += '<text x="' + cx + '" y="' + (cy + 22) + '" text-anchor="middle" font-size="12.5" fill="' + (se.sabbath ? "#e9c46a" : "rgba(255,255,255,.82)") + '">' + U.esc(wdName(se.weekday) + (se.sabbath ? " \u00b7 " + t("sabbath") : "")) + "</text>";
    s += '<text x="' + cx + '" y="' + (cy + 40) + '" text-anchor="middle" font-size="11.5" fill="rgba(255,255,255,.62)">' + U.esc(t("gate_n", { n: se.gate }) + " \u00b7 " + t("parts", { d: parts, n: 18 - parts })) + "</text>";
    wheel.innerHTML = s;
    var info = document.getElementById("eu-cal-day");
    if (info) {
      var dt = toDate({ year: selYear, doy: selDoy }), fs2 = se.festivals;
      var h = '<div class="eu-lbl"><span>' + U.esc(modernLine(dt)) + "</span><span>" + U.esc(t("season_n", { s: t("season" + se.season) })) + "</span></div>";
      if (se.quarterDay) h += '<p class="eu-p">' + U.esc(t("leader", { n: se.quarterDay })) + "</p>";
      fs2.forEach(function (f) { h += '<p class="eu-p"><b style="color:' + (f.q ? "#9ad1ff" : "#e9c46a") + '">' + U.esc(t(f.k)) + '</b> <span class="eu-ref">' + U.esc(f.ref) + "</span></p>"; });
      if (!fs2.length && !se.quarterDay) h += '<p class="eu-ref">' + U.esc(t("no_feast")) + "</p>";
      info.innerHTML = h;
    }
  }
  function wheelPick(ev) {
    var r = wheel.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * 340 - 170, y = (ev.clientY - r.top) / r.height * 340 - 170;
    if (Math.hypot(x, y) < 60) return false;
    var a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI;
    selDoy = Math.max(1, Math.min(364, Math.floor(a / (2 * Math.PI) * 364) + 1)); drawWheel(); return true;
  }
  U.sheet("cal", "cal_title", function (b) {
    var now = fromDate(U.date()); selYear = now.year; selDoy = Math.min(364, now.doy);
    var modes = U.el("div", "eu-row");
    ["modern", "enoch", "both"].forEach(function (m) {
      var x = U.el("button", "eu-btn", U.esc(t("mode_" + m))); x.type = "button"; x.setAttribute("aria-pressed", String(CAL.mode === m)); x.dataset.mode = m;
      x.addEventListener("click", function () { CAL.setMode(m); modes.querySelectorAll("button").forEach(function (y) { y.setAttribute("aria-pressed", String(y.dataset.mode === m)); }); });
      modes.appendChild(x);
    });
    b.appendChild(modes);
    var wrap = U.el("div"); wrap.style.cssText = "display:flex;justify-content:center;touch-action:none";
    wheel = document.createElementNS(SV, "svg"); wheel.setAttribute("viewBox", "0 0 340 340"); wheel.setAttribute("role", "img"); wheel.setAttribute("aria-label", t("cal_wheel"));
    wheel.style.cssText = "width:min(340px,86vw);height:auto;display:block";
    var drag = false;
    wheel.addEventListener("pointerdown", function (e) { if (wheelPick(e)) { drag = true; try { wheel.setPointerCapture(e.pointerId); } catch (x) {} } });
    wheel.addEventListener("pointermove", function (e) { if (drag) wheelPick(e); });
    wheel.addEventListener("pointerup", function () { drag = false; });
    wrap.appendChild(wheel); b.appendChild(wrap);
    var nav = U.el("div", "eu-row"); nav.style.justifyContent = "center";
    [["\u2039", -1, "prev_day"], [t("today"), 0, "today"], ["\u203a", 1, "next_day"]].forEach(function (n) {
      var x = U.el("button", "eu-btn", U.esc(n[0])); x.type = "button"; x.setAttribute("aria-label", t(n[2]));
      x.addEventListener("click", function () { if (n[1] === 0) { var e = fromDate(U.date()); selYear = e.year; selDoy = Math.min(364, e.doy); } else { selDoy += n[1]; if (selDoy < 1) { selYear--; selDoy = 364; } if (selDoy > 364) { selYear++; selDoy = 1; } } drawWheel(); });
      nav.appendChild(x);
    });
    var go = U.el("button", "eu-btn on", U.esc(t("go_day"))); go.type = "button";
    go.addEventListener("click", function () { var d = toDate({ year: selYear, doy: selDoy }), c = U.date(); d.setHours(c.getHours(), c.getMinutes()); U.setDate(d); U.toast(t("went_to", { d: modernLine(d) })); });
    nav.appendChild(go); b.appendChild(nav);
    var day = U.el("div", "eu-card"); day.id = "eu-cal-day"; b.appendChild(day);
    var leg = U.el("div", "eu-legend", '<span><i style="background:#fff"></i>' + U.esc(t("sabbath")) + '</span><span><i style="background:#e9c46a;border-radius:50%"></i>' + U.esc(t("festival")) + '</span><span><i style="background:#9ad1ff;border-radius:50%"></i>' + U.esc(t("quarter")) + '</span><span><i style="background:#2fbf71"></i>' + U.esc(t("today")) + "</span>");
    b.appendChild(leg);
    var inf = U.el("details", "eu-card"); inf.innerHTML = "<summary style=\"min-height:44px;display:flex;align-items:center;cursor:pointer\"><b>" + U.esc(t("epoch_h")) + "</b></summary>" + '<p class="eu-p">' + U.esc(t("epoch_p1")) + '</p><p class="eu-p">' + U.esc(t("epoch_p2", { d: modernLine(yearStart(now.year)), e: equinox(now.year).toISOString().slice(0, 16).replace("T", " ") })) + '</p><p class="eu-p">' + U.esc(t("epoch_p3")) + '</p><p class="eu-ref">1 Enoch 72:6-32 \u00b7 74:10-12 \u00b7 75:1-2 \u00b7 82:4-20 \u00b7 Jubilees 6:23-38 \u00b7 Genesis 1:14-19</p>';
    b.appendChild(inf);
    drawWheel();
  });
  U.tile({ id: "cal", order: 10, title: "cal_title", sub: "cal_sub", open: function () { U.openSheet("cal"); } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountPill); else mountPill();
  CAL._draw = drawWheel; CAL._sel = function (y, doy) { selYear = y; selDoy = doy; drawWheel(); };
})();
