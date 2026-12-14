/* World of Enoch - UI modules core (classic script, window.ENOCH_UI).
 * Shared by enoch_calendar.js, enoch_layers.js, enoch_present.js, enoch_i18n.js, enoch_offline.js.
 * - proj(lat, lon): disc position through window.ENOCH_PROJ.toDisc(lat, lon) when the refit projection is loaded,
 *   else the current formula r = (90 - lat) / 180 * R, x = r sin(lon), z = r cos(lon).
 * - env(): window.ENOCH_STATE (main app) or a stand-in until it exists; on(ev, fn) uses ENOCH_ON when present.
 * - glass UI: one launcher button + bottom sheets (portrait first, 44 px targets, safe-area insets, 100dvh, no selection).
 */
(function () {
  "use strict";
  if (window.ENOCH_UI) return;
  var R = 10, D2R = Math.PI / 180;
  var U = window.ENOCH_UI = { R: R, version: 1, mods: {}, tiles: [] };

  // ---------- projection ----------
  var projV = 0;
  U.projVersion = function () { var P = window.ENOCH_PROJ; return P ? (P.version || 1) : 0; };
  U.proj = function (lat, lon) {
    var P = window.ENOCH_PROJ;
    if (P && typeof P.toDisc === "function") {
      var p = P.toDisc(lat, lon);
      if (p) { if (p.length >= 2) return [+p[0], +p[1]]; if (p.x != null) return [+p.x, p.z != null ? +p.z : +p.y]; }
    }
    var r = (90 - lat) / 180 * R, a = lon * D2R;
    return [r * Math.sin(a), r * Math.cos(a)];
  };
  // inverse of the fallback (used only to read the app's own disc-baked textures, which use the original formula)
  U.projOld = function (lat, lon) { var r = (90 - lat) / 180 * R, a = lon * D2R; return [r * Math.sin(a), r * Math.cos(a)]; };
  // modules rebuild their geometry when the projection changes (ENOCH_PROJ loaded later or refit)
  setInterval(function () { var v = U.projVersion(); if (v !== projV) { projV = v; U.emit("proj", v); } }, 1500);

  // ---------- state / events ----------
  var L = {};
  U.on = function (ev, fn) {
    (L[ev] = L[ev] || []).push(fn);
    if (window.ENOCH_ON && /^(frame|time|toggle|season|preset|select)$/.test(ev)) return window.ENOCH_ON(ev, fn);
    return function () { L[ev] = (L[ev] || []).filter(function (f) { return f !== fn; }); };
  };
  U.emit = function (ev, d) { (L[ev] || []).slice().forEach(function (f) { try { f(d, window.ENOCH_STATE); } catch (e) { if (window.console) console.warn("ENOCH_UI " + ev, e); } }); };
  U.state = function () { return window.ENOCH_STATE || null; };
  U.date = function () { var S = window.ENOCH_STATE; return S && S.date ? S.date : new Date(); };
  U.kick = function () { if (window.harkKick) window.harkKick(); };
  // set the map's sky date (local calendar date + minutes); hooks in order: ENOCH_SETDATE (preferred), harkDbg.setDate
  U.setDate = function (d) {
    if (window.ENOCH_SETDATE) return window.ENOCH_SETDATE(d);
    if (window.harkDbg && window.harkDbg.setDate) return window.harkDbg.setDate(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes());
    if (window.ENOCH_STATE && window.ENOCH_STATE.__mock) { window.ENOCH_STATE.dayT = d.getTime() / 86400000 - 10957.5; U.emit("time", d); }
  };
  U.t = function (k, a) { var I = window.ENOCH_I18N; var s = I ? I.t(k) : k; if (a) for (var x in a) s = s.split("{" + x + "}").join(a[x]); return s; };
  U.reduced = function () { var A = window.ENOCH_A11Y; return !!(A && A.reducedMotion); };
  U.palette = function (name) { var A = window.ENOCH_A11Y; return A && A.palette ? A.palette(name) : null; };

  // ---------- DOM helpers ----------
  U.el = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  U.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  var CSS = [
    ":root{--eu-tap:44px;--eu-glass:rgb(18 18 22 / .52);--eu-line:rgb(255 255 255 / .12);--eu-txt:#f4f4f6;--eu-dim:rgb(255 255 255 / .62);--eu-gold:#e9c46a;--eu-fs:1}",
    ".eu,.eu *{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}",
    ".eu{font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Inter','Segoe UI',Roboto,sans-serif;color:var(--eu-txt);font-size:calc(14px * var(--eu-fs));line-height:1.35}",
    ".eu-glass{background:var(--eu-glass);-webkit-backdrop-filter:blur(18px) saturate(1.3);backdrop-filter:blur(18px) saturate(1.3);border:1px solid var(--eu-line)}",
    ".eu-btn{min-width:var(--eu-tap);min-height:var(--eu-tap);border-radius:22px;border:1px solid var(--eu-line);background:rgb(255 255 255 / .07);color:var(--eu-txt);font:inherit;font-size:calc(13px * var(--eu-fs));padding:0 14px;cursor:pointer;touch-action:manipulation;display:inline-flex;align-items:center;justify-content:center;gap:6px}",
    ".eu-btn[aria-pressed=true],.eu-btn.on{background:rgb(233 196 106 / .22);border-color:rgb(233 196 106 / .6);color:#fff}",
    ".eu-btn:active{transform:scale(.97)}",
    ".eu-launch{position:fixed;z-index:6;left:max(10px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 84px);width:var(--eu-tap);height:var(--eu-tap);border-radius:50%;display:grid;place-items:center;padding:0;cursor:pointer;color:#fff}",
    ".eu-launch svg{width:20px;height:20px}",
    ".eu-pill{position:fixed;z-index:6;left:max(10px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 34px);min-height:var(--eu-tap);max-width:calc(100vw - 150px);padding:4px 12px;border-radius:22px;display:flex;flex-direction:column;justify-content:center;cursor:pointer;font-size:calc(12px * var(--eu-fs));line-height:1.25;color:var(--eu-txt);text-align:left}",
    ".eu-pill b{font-weight:600;color:#fff}.eu-pill i{font-style:normal;color:var(--eu-gold)}.eu-pill small{color:var(--eu-dim);font-size:calc(11px * var(--eu-fs))}",
    ".eu-sheet{position:fixed;z-index:20;left:0;right:0;bottom:0;max-height:86dvh;max-height:86vh;border-radius:22px 22px 0 0;border-width:1px 0 0;padding:8px max(14px,env(safe-area-inset-left)) calc(14px + env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-right));transform:translateY(105%);transition:transform .32s cubic-bezier(.2,.8,.2,1);display:flex;flex-direction:column;overflow:hidden}",
    "@supports (max-height:86dvh){.eu-sheet{max-height:86dvh}}",
    ".eu-sheet.open{transform:none}",
    ".eu-sheet__grip{width:40px;height:5px;border-radius:3px;background:rgb(255 255 255 / .3);margin:2px auto 6px;flex:none}",
    ".eu-sheet__top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;min-height:var(--eu-tap)}",
    ".eu-sheet__top h2{margin:0;font-size:calc(17px * var(--eu-fs));font-weight:600;letter-spacing:.01em}",
    ".eu-x{width:var(--eu-tap);height:var(--eu-tap);border:0;background:none;color:var(--eu-dim);font-size:20px;cursor:pointer;margin-right:-8px}",
    ".eu-sheet__body{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;flex:1;padding-bottom:4px}",
    ".eu-hub{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:4px 0 6px}",
    ".eu-tile{min-height:76px;border-radius:16px;border:1px solid var(--eu-line);background:rgb(255 255 255 / .06);color:var(--eu-txt);font:inherit;text-align:left;padding:12px;cursor:pointer;display:flex;flex-direction:column;gap:3px}",
    ".eu-tile b{font-size:calc(15px * var(--eu-fs));font-weight:600}.eu-tile span{color:var(--eu-dim);font-size:calc(12px * var(--eu-fs))}",
    ".eu-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}",
    ".eu-h{margin:14px 0 6px;font-size:calc(11px * var(--eu-fs));text-transform:uppercase;letter-spacing:.08em;color:var(--eu-dim)}",
    ".eu-p{margin:4px 0;color:rgb(255 255 255 / .86);font-size:calc(13px * var(--eu-fs))}.eu-ref{color:var(--eu-dim);font-size:calc(12px * var(--eu-fs))}",
    ".eu-tog{display:flex;width:100%;justify-content:space-between;align-items:center;min-height:var(--eu-tap);padding:0;border:0;background:none;color:var(--eu-txt);font:inherit;font-size:calc(14px * var(--eu-fs));cursor:pointer;text-align:left;gap:10px}",
    ".eu-tog::after{content:'';flex:none;width:44px;height:26px;border-radius:13px;background:rgb(255 255 255 / .18);background-image:radial-gradient(circle at 13px 13px,#fff 10px,transparent 10.5px);transition:background .2s}",
    ".eu-tog[aria-pressed=true]::after{background-color:#2fbf71;background-image:radial-gradient(circle at 31px 13px,#fff 10px,transparent 10.5px)}",
    ".eu-range{width:100%;height:var(--eu-tap);-webkit-appearance:none;appearance:none;background:none;touch-action:none}",
    ".eu-range::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:rgb(255 255 255 / .25)}",
    ".eu-range::-webkit-slider-thumb{-webkit-appearance:none;width:26px;height:26px;border-radius:50%;background:#fff;margin-top:-11px;box-shadow:0 1px 6px #0008}",
    ".eu-lbl{display:flex;justify-content:space-between;color:var(--eu-dim);font-size:calc(12px * var(--eu-fs))}",
    ".eu-card{border-radius:14px;border:1px solid var(--eu-line);background:rgb(255 255 255 / .05);padding:10px 12px;margin:8px 0}",
    ".eu-toast{position:fixed;z-index:40;left:50%;bottom:calc(env(safe-area-inset-bottom) + 150px);transform:translateX(-50%);padding:10px 16px;border-radius:18px;max-width:86vw;font-size:calc(13px * var(--eu-fs));pointer-events:none;opacity:0;transition:opacity .3s}",
    ".eu-toast.on{opacity:1}",
    ".eu-legend{display:flex;flex-wrap:wrap;gap:6px 12px;margin:6px 0}.eu-legend span{display:inline-flex;align-items:center;gap:6px;font-size:calc(12px * var(--eu-fs));color:rgb(255 255 255 / .85)}.eu-legend i{width:12px;height:12px;border-radius:3px;display:inline-block}",
    ".eu-ramp{height:10px;border-radius:5px;margin:6px 0 2px}",
    "html.eu-lg{--eu-fs:1.25}html.eu-lg .x-app{font-size:118%}html.eu-lg .x-label,html.eu-lg .x-city{font-size:115%}",
    "html.eu-hideui .eu-launch,html.eu-hideui .eu-pill{opacity:0;pointer-events:none}",
    "@media (prefers-reduced-motion:reduce){.eu-sheet{transition:none}}html.eu-rm .eu-sheet,html.eu-rm .eu-toast{transition:none}"
  ].join("\n");
  function injectCSS() { if (document.getElementById("eu-css")) return; var s = document.createElement("style"); s.id = "eu-css"; s.textContent = CSS; document.head.appendChild(s); }

  // ---------- sheets ----------
  var open = null, sheets = {};
  U.sheet = function (id, title, render) {
    injectCSS();
    var S = sheets[id];
    if (!S) {
      var el = U.el("section", "eu eu-glass eu-sheet"); el.id = "eu-" + id; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "false");
      el.innerHTML = '<div class="eu-sheet__grip"></div><div class="eu-sheet__top"><h2></h2><button class="eu-x" type="button" aria-label="Close">\u2715</button></div><div class="eu-sheet__body"></div>';
      document.body.appendChild(el);
      S = sheets[id] = { el: el, h: el.querySelector("h2"), body: el.querySelector(".eu-sheet__body"), render: render, title: title };
      el.querySelector(".eu-x").addEventListener("click", function () { U.close(); });
      swipeClose(el);
    }
    S.render = render || S.render; S.title = title || S.title;
    return S;
  };
  function swipeClose(el) {
    var y0 = null, grip = el.querySelector(".eu-sheet__grip"), top = el.querySelector(".eu-sheet__top");
    [grip, top].forEach(function (g) {
      g.addEventListener("pointerdown", function (e) { y0 = e.clientY; });
      g.addEventListener("pointerup", function (e) { if (y0 != null && e.clientY - y0 > 50) U.close(); y0 = null; });
    });
  }
  U.openSheet = function (id) {
    var S = sheets[id]; if (!S) return;
    if (open && open !== S) open.el.classList.remove("open");
    S.h.textContent = typeof S.title === "function" ? S.title() : U.t(S.title);
    S.body.innerHTML = ""; if (S.render) S.render(S.body, S);
    S.el.querySelector(".eu-x").setAttribute("aria-label", U.t("close"));
    S.el.classList.add("open"); open = S; U.openId = id; U.emit("sheet", id);
  };
  U.refresh = function () { if (open) { var id = U.openId; U.openSheet(id); } };
  U.close = function () { if (open) open.el.classList.remove("open"); open = null; U.openId = null; U.emit("sheet", null); };
  var toastT = 0, toastEl = null;
  U.toast = function (msg, ms) {
    injectCSS();
    if (!toastEl) { toastEl = U.el("div", "eu eu-glass eu-toast"); toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add("on"); clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, ms || 2200);
  };

  // ---------- hub (launcher) ----------
  // modules register tiles: U.tile({id, title, sub, open: fn}) - title/sub are i18n keys
  U.tile = function (t) { U.tiles = U.tiles.filter(function (x) { return x.id !== t.id; }); U.tiles.push(t); U.tiles.sort(function (a, b) { return (a.order || 50) - (b.order || 50); }); };
  U.sheet("hub", "hub_title", function (b) {
    var g = U.el("div", "eu-hub");
    U.tiles.forEach(function (t) {
      var x = U.el("button", "eu-tile", "<b>" + U.esc(U.t(t.title)) + "</b><span>" + U.esc(U.t(t.sub)) + "</span>");
      x.type = "button"; x.dataset.tile = t.id;
      x.addEventListener("click", function () { t.open(); });
      g.appendChild(x);
    });
    b.appendChild(g);
  });
  function mountLauncher() {
    injectCSS();
    if (document.getElementById("eu-launch")) return;
    var b = U.el("button", "eu eu-glass eu-launch"); b.id = "eu-launch"; b.type = "button";
    b.setAttribute("aria-label", U.t("hub_title"));
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/><circle cx="12" cy="12" r="2.4"/></svg>';
    b.addEventListener("click", function () { if (U.openId === "hub") U.close(); else U.openSheet("hub"); });
    document.body.appendChild(b);
    U.on("lang", function () { b.setAttribute("aria-label", U.t("hub_title")); });
  }
  U.mount = mountLauncher;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountLauncher); else mountLauncher();

  // ---------- three.js helpers ----------
  // add an object in absolute disc coordinates: ENOCH_STATE.world carries the floating-origin anchor offset
  U.add = function (obj) { var S = window.ENOCH_STATE; var p = S && (S.world || S.scene); if (p) p.add(obj); return !!p; };
  U.remove = function (obj) { if (obj && obj.parent) obj.parent.remove(obj); };
  // camera altitude in km (render space y; scene units * 2001.5 km)
  U.camKm = function () { var S = window.ENOCH_STATE; return S && S.camera ? S.camera.position.y * 2001.5 : 1e5; };
  // log-depth aware shader chunk wrappers (the main renderer uses logarithmicDepthBuffer)
  U.LD = {
    vp: "#include <common>\n#include <logdepthbuf_pars_vertex>\n", vm: "#include <logdepthbuf_vertex>\n",
    fp: "#include <common>\n#include <logdepthbuf_pars_fragment>\n", fm: "#include <logdepthbuf_fragment>\n"
  };
})();
