/* World of Enoch - 364-day Enoch calendar (classic script, no ES modules).
 *
 * The year of 1 Enoch 72: twelve months of 30 days plus four intercalary days at the ends of the
 * quarters (after months 3, 6, 9 and 12), 364 days in all, beginning at the March equinox.
 * Conversion note (option A): the year start is anchored to the observed March equinox date as a
 * calendar epoch, the same way a civil date is; the calendar arithmetic itself is pure Enoch.
 *
 * Host hooks (all optional, read at use time):
 *   window.ENOCH_STATE.dayT / .date   current model date (follows the time scrubber); falls back to today.
 *   window.ENOCH_ON("time", fn)       refresh when the host date changes; also polls once a second
 *                                     while open, so it stays correct without the event.
 *   window.EM.skyAt(dayT) + EM.gate   current Sun gate for the panel; falls back to a declination estimate.
 *   window.harkKick()                 wake the render loop after toggling, when present.
 *
 * Load with: <script src="modules_calendar.js"></script> after enoch_sky.js. Self-mounts button/panel.
 * API: window.ENOCH_CALENDAR = { convert(date) -> {year, month, day, intercalary, dayOfYear, season},
 *                                open(), close(), refresh() }
 */
(function () {
  "use strict";
  var MONTHS = ["Month 1", "Month 2", "Month 3", "Month 4", "Month 5", "Month 6",
    "Month 7", "Month 8", "Month 9", "Month 10", "Month 11", "Month 12"];
  var SEASONS = ["Spring quarter", "Summer quarter", "Autumn quarter", "Winter quarter"];
  var DAY = 86400000;

  function equinox(year) { return Date.UTC(year, 2, 20); } // March equinox epoch, 20 March
  function convert(date) {
    var t = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    var y = date.getUTCFullYear();
    if (t < equinox(y)) y -= 1;
    var doy = Math.floor((t - equinox(y)) / DAY) + 1; // 1..366 in a leap span; Enoch year is 364
    var capped = Math.min(doy, 364);
    // quarters of 91 days: 30 + 30 + 30 + 1 intercalary
    var q = Math.floor((capped - 1) / 91), inQ = (capped - 1) % 91; // 0..90
    var intercalary = inQ === 90;
    var month = q * 3 + Math.min(2, Math.floor(inQ / 30));
    var day = intercalary ? 31 : (inQ % 30) + 1;
    return {
      year: y, month: month + 1, monthName: MONTHS[month], day: day,
      intercalary: intercalary, dayOfYear: capped, season: SEASONS[q], quarter: q + 1
    };
  }
  function currentDate() {
    var S = window.ENOCH_STATE;
    if (S && S.date instanceof Date && !isNaN(S.date)) return S.date;
    return new Date();
  }
  function currentGate(date) {
    var S = window.ENOCH_STATE;
    if (window.EM && window.EM.skyAt && window.EM.gate && S && typeof S.dayT === "number") {
      return window.EM.gate(window.EM.skyAt(S.dayT).sd);
    }
    var start = Date.UTC(date.getUTCFullYear(), 0, 0);
    var doy = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / DAY);
    var dec = -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365.25);
    return window.EM && window.EM.gate ? window.EM.gate(dec)
      : Math.max(1, Math.min(6, 1 + Math.floor((dec + 23.44) / 46.88 * 6)));
  }

  var css = document.createElement("style");
  css.textContent =
    ".enoch-cal-btn{position:fixed;left:12px;bottom:248px;z-index:6;height:40px;padding:0 14px;border-radius:20px;" +
    "border:1px solid rgb(255 255 255/.22);background:rgb(16 20 28/.72);color:#fff;font:500 13px system-ui,sans-serif;" +
    "backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);touch-action:manipulation;cursor:pointer}" +
    ".enoch-cal{position:fixed;left:12px;right:12px;bottom:296px;z-index:6;max-width:420px;margin:0 auto;box-sizing:border-box;" +
    "padding:14px;border-radius:18px;border:1px solid rgb(255 255 255/.16);background:rgb(14 18 26/.86);color:#fff;" +
    "font:400 14px/1.5 system-ui,sans-serif;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}" +
    ".enoch-cal[hidden]{display:none}.enoch-cal h2{margin:0 0 6px;font-size:15px;font-weight:600}" +
    ".enoch-cal .big{font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}" +
    ".enoch-cal .sub{color:rgb(255 255 255/.68);font-size:13px}" +
    ".enoch-cal .grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:10px}" +
    ".enoch-cal .grid span{text-align:center;padding:5px 0;border-radius:7px;background:rgb(255 255 255/.06);" +
    "font-size:11.5px;font-variant-numeric:tabular-nums;color:rgb(255 255 255/.75)}" +
    ".enoch-cal .grid span.on{background:rgb(255 214 150/.85);color:#1a1408;font-weight:700}" +
    ".enoch-cal .grid span.inter{background:rgb(150 200 255/.18);color:rgb(190 220 255/.95)}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.className = "enoch-cal-btn"; btn.type = "button"; btn.textContent = "Enoch calendar";
  btn.setAttribute("aria-expanded", "false");
  var panel = document.createElement("section");
  panel.className = "enoch-cal"; panel.hidden = true;
  document.body.appendChild(btn); document.body.appendChild(panel);

  function refresh() {
    if (panel.hidden) return;
    var date = currentDate(), e = convert(date), gate = currentGate(date);
    var cells = "";
    for (var d = 1; d <= 30; d++) {
      cells += "<span class='" + (!e.intercalary && d === e.day ? "on" : "") + "'>" + d + "</span>";
    }
    cells += "<span class='inter" + (e.intercalary ? " on" : "") + "' title='Intercalary day'>+</span>";
    panel.innerHTML =
      "<h2>Enoch calendar, 364 days</h2>" +
      "<div class='big'>" + (e.intercalary
        ? "Intercalary day, end of quarter " + e.quarter
        : e.monthName + ", day " + e.day) + "</div>" +
      "<div class='sub'>Year beginning at the March equinox " + e.year + " · day " + e.dayOfYear +
      " of 364 · " + e.season + " · Sun in Gate " + gate + " of six</div>" +
      "<div class='sub'>Civil date: " + date.toUTCString().slice(0, 16) +
      ". Twelve months of 30 days, four intercalary days at the quarter ends (1 Enoch 72).</div>" +
      "<div class='grid'>" + cells + "</div>";
  }
  var timer = null;
  function open(o) {
    panel.hidden = !o; btn.setAttribute("aria-expanded", String(o));
    if (timer) { clearInterval(timer); timer = null; }
    if (o) { refresh(); timer = setInterval(refresh, 1000); }
    if (window.harkKick) window.harkKick();
  }
  btn.addEventListener("click", function () { open(panel.hidden); });
  if (window.ENOCH_ON) window.ENOCH_ON("time", refresh);

  window.ENOCH_CALENDAR = {
    convert: convert, refresh: refresh,
    open: function () { open(true); }, close: function () { open(false); }
  };
})();
