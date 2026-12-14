// UI coordination: one information panel at a time, compact module buttons,
// panels capped and scrollable so nothing overlaps the time bar or each other.
(function () {
  "use strict";
  var css = document.createElement("style");
  css.textContent =
    ".enoch-cal,.enoch-tools{max-height:52vh;overflow-y:auto;bottom:308px!important}" +
    "#enoch-living-panel{bottom:308px!important;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:6!important}" +
    ".enoch-tools-btn{bottom:150px!important;height:34px!important;font-size:12.5px!important}" +
    ".enoch-cal-btn{bottom:190px!important;height:34px!important;font-size:12.5px!important}" +
    "#enoch-living-btn{bottom:230px!important;padding:7px 12px!important;font-size:12.5px!important}";
  document.head.appendChild(css);
  function panels() {
    return [
      { el: document.querySelector(".enoch-cal"), btn: document.querySelector(".enoch-cal-btn") },
      { el: document.querySelector(".enoch-tools"), btn: document.querySelector(".enoch-tools-btn") },
      { el: document.getElementById("enoch-living-panel"), btn: document.getElementById("enoch-living-btn") }
    ].filter(function (p) { return p.el; });
  }
  function isOpen(el) { return el && !el.hidden && el.style.display !== "none" && getComputedStyle(el).display !== "none"; }
  document.addEventListener("click", function (ev) {
    var list = panels(), clicked = null;
    list.forEach(function (p) { if (p.btn && (ev.target === p.btn || p.btn.contains(ev.target))) clicked = p; });
    if (!clicked) return;
    // module handler already ran (button before document bubble): if its panel
    // is now open, close every other panel so information never stacks.
    if (isOpen(clicked.el)) list.forEach(function (p) {
      if (p !== clicked && isOpen(p.el)) {
        if (p.el.id === "enoch-living-panel") { p.el.style.display = "none"; } // hide readout only, layer stays on
        else if (p.el.classList.contains("enoch-cal") && window.ENOCH_CALENDAR) ENOCH_CALENDAR.close();
        else if (p.el.classList.contains("enoch-tools") && window.ENOCH_TOOLS) ENOCH_TOOLS.close();
        else p.el.hidden = true;
      }
    });
  });
})();
// Living earth on by default + X close on every info panel/tooltip.
(function () {
  "use strict";
  var tries = 0;
  (function autoLiving() {
    if (window.ENOCH_LIVING && !ENOCH_LIVING.active()) { ENOCH_LIVING.toggle(); return; }
    if (++tries < 40) setTimeout(autoLiving, 400);
  })();
  function addX(el, close) {
    if (!el || el.querySelector(".enoch-x")) return;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    var b = document.createElement("button");
    b.className = "enoch-x"; b.textContent = "×"; b.setAttribute("aria-label", "Close");
    b.style.cssText = "position:absolute;top:6px;right:6px;z-index:5;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(10,16,26,.55);color:#fff;font-size:17px;line-height:1;cursor:pointer";
    b.addEventListener("click", function (ev) { ev.stopPropagation(); close(); });
    el.appendChild(b);
  }
  setInterval(function () {
    addX(document.querySelector(".enoch-cal"), function () { if (window.ENOCH_CALENDAR) ENOCH_CALENDAR.close(); });
    addX(document.querySelector(".enoch-tools"), function () { if (window.ENOCH_TOOLS) ENOCH_TOOLS.close(); });
    addX(document.getElementById("enoch-living-panel"), function () {
      var p = document.getElementById("enoch-living-panel"); if (p) p.style.display = "none";
    });
    addX(document.getElementById("eclipse-banner"), function () {
      var p = document.getElementById("eclipse-banner"); if (p) p.style.display = "none";
    });
  }, 800);
})();
