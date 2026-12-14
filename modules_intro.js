// Cinematic cutscene intro, code only. A speed run through the atmosphere:
// starfield streaks, cloud deck rush, firmament reveal, sun pass, title.
// Camera shake, micro jitter, motion blur (frame accumulation) and zoom blur
// (radial streak passes). Desktop ~12 s, phone ~7 s. Click/tap/key skips.
(function () {
  "use strict";
  var wide = innerWidth >= 901;
  try { if (sessionStorage.getItem("enoch-intro") && !/[?&]intro/.test(location.search)) return; } catch (e) {}
  var cv = document.createElement("canvas");
  cv.style.cssText = "position:fixed;inset:0;z-index:200;background:#000;cursor:pointer";
  document.body.appendChild(cv);
  var x = cv.getContext("2d"), W, H, DPR = Math.min(devicePixelRatio || 1, 2);
  function size() { W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; x.setTransform(DPR, 0, 0, DPR, 0, 0); }
  size(); addEventListener("resize", size);
  var stars = [], clouds = [], i;
  for (i = 0; i < 520; i++) stars.push({ a: Math.random() * 6.283, r: Math.random(), s: 0.4 + Math.random() * 1.5, tw: Math.random() * 6.28 });
  for (i = 0; i < 90; i++) clouds.push({ a: Math.random() * 6.283, r: Math.random(), w: 60 + Math.random() * 220, o: 0.05 + Math.random() * 0.16 });
  var t0 = performance.now(), DUR = wide ? 12000 : 7000, done = false, seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function frame(now) {
    if (done) return;
    var t = (now - t0) / DUR;
    if (t >= 1) return finish();
    // speed profile: slow drift, hard acceleration, settle
    var speed = 0.15 + 2.6 * Math.pow(seg(t, 0.12, 0.55), 2) * (1 - seg(t, 0.62, 0.85) * 0.85);
    // camera shake + micro jitter, scaled by speed
    var shake = speed * (wide ? 5 : 3.5);
    var jx = (rnd() - 0.5) * shake + Math.sin(now / 47) * shake * 0.35;
    var jy = (rnd() - 0.5) * shake + Math.cos(now / 53) * shake * 0.35;
    var cx = W / 2 + jx, cy = H * 0.46 + jy;
    var R = Math.min(W, H) * (0.1 + 0.3 * ease(seg(t, 0.3, 0.8))); // approach zoom
    // motion blur: translucent black wash instead of clear
    x.fillStyle = "rgba(0,0,0," + (0.34 - Math.min(speed, 2.4) * 0.07) + ")";
    x.fillRect(0, 0, W, H);
    // starfield rushing past: radial streaks = zoom blur
    var stretch = 4 + speed * 46;
    for (i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.r += 0.0006 * speed * (0.4 + s.r * 2.2);
      if (s.r > 1.25) { s.r = Math.random() * 0.08; s.a = Math.random() * 6.283; }
      var rr = s.r * Math.max(W, H) * 0.72;
      var px = cx + Math.cos(s.a) * rr, py = cy + Math.sin(s.a) * rr * 0.82;
      var tx = cx + Math.cos(s.a) * Math.max(rr - stretch * s.r, 0), ty = cy + Math.sin(s.a) * Math.max(rr - stretch * s.r, 0) * 0.82;
      var tw = 0.55 + 0.45 * Math.sin(now / 600 + s.tw);
      x.strokeStyle = "rgba(215,232,255," + (0.75 * tw * clamp01(s.r * 3)) + ")";
      x.lineWidth = s.s;
      x.beginPath(); x.moveTo(tx, ty); x.lineTo(px, py); x.stroke();
    }
    // atmosphere: blue glow builds, cloud deck rushes under the camera
    var atm = seg(t, 0.18, 0.5) * (1 - seg(t, 0.78, 0.95) * 0.6);
    if (atm > 0) {
      var ag = x.createRadialGradient(cx, cy + R * 1.4, R * 0.2, cx, cy + R * 1.4, Math.max(W, H) * 0.75);
      ag.addColorStop(0, "rgba(70,150,255," + 0.34 * atm + ")");
      ag.addColorStop(0.55, "rgba(40,100,210," + 0.16 * atm + ")");
      ag.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = ag; x.fillRect(0, 0, W, H);
      for (i = 0; i < clouds.length; i++) {
        var c = clouds[i];
        c.r += 0.0011 * speed * (0.3 + c.r * 2.6);
        if (c.r > 1.3) { c.r = Math.random() * 0.1; c.a = Math.random() * 6.283; }
        var cr = c.r * Math.max(W, H) * 0.8;
        var qx = cx + Math.cos(c.a) * cr, qy = cy + Math.sin(c.a) * cr * 0.6 + H * 0.16;
        var cg = x.createRadialGradient(qx, qy, 0, qx, qy, c.w * (0.3 + c.r));
        cg.addColorStop(0, "rgba(235,245,255," + c.o * atm * clamp01(c.r * 2.4) + ")");
        cg.addColorStop(1, "rgba(235,245,255,0)");
        x.fillStyle = cg;
        x.beginPath(); x.ellipse(qx, qy, c.w * (0.3 + c.r), c.w * 0.32 * (0.3 + c.r), c.a, 0, 6.29); x.fill();
      }
    }
    // firmament dome + waters draw in as we arrive
    var domeP = ease(seg(t, 0.42, 0.72));
    if (domeP > 0) {
      var grad = x.createLinearGradient(cx, cy - R, cx, cy);
      grad.addColorStop(0, "rgba(150,200,255,0.95)"); grad.addColorStop(1, "rgba(90,140,220,0.25)");
      x.strokeStyle = grad; x.lineWidth = 1.7;
      x.beginPath(); x.arc(cx, cy, R, Math.PI, Math.PI + Math.PI * domeP); x.stroke();
      x.strokeStyle = "rgba(70,130,210,0.42)"; x.lineWidth = 8;
      x.beginPath(); x.arc(cx, cy, R * 1.05, Math.PI, Math.PI + Math.PI * domeP); x.stroke();
      // disc + ice rim
      x.strokeStyle = "rgba(205,235,255,0.92)"; x.lineWidth = 2;
      x.beginPath(); x.moveTo(cx - R * domeP, cy); x.lineTo(cx + R * domeP, cy); x.stroke();
      var rg = x.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
      rg.addColorStop(0, "rgba(40,90,150,0)"); rg.addColorStop(1, "rgba(130,205,255," + 0.2 * domeP + ")");
      x.fillStyle = rg; x.beginPath(); x.ellipse(cx, cy, R * domeP, R * 0.16 * domeP, 0, 0, 6.29); x.fill();
    }
    // sun sweeps its circuit with a hot trail
    var sunP = ease(seg(t, 0.55, 0.88));
    if (sunP > 0) {
      for (var k = 0; k <= 46; k++) {
        var a = Math.PI + Math.PI * sunP * k / 46;
        x.globalAlpha = 0.04 + 0.2 * k / 46; x.fillStyle = "#ffcf7a";
        x.beginPath(); x.arc(cx + Math.cos(a) * R * 0.82, cy + Math.sin(a) * R * 0.82, 2.4, 0, 6.29); x.fill();
      }
      x.globalAlpha = 1;
      var sa = Math.PI + Math.PI * sunP, sx = cx + Math.cos(sa) * R * 0.82, sy = cy + Math.sin(sa) * R * 0.82;
      var sg = x.createRadialGradient(sx, sy, 0, sx, sy, R * 0.3);
      sg.addColorStop(0, "rgba(255,248,225,1)"); sg.addColorStop(0.16, "rgba(255,208,112,0.9)"); sg.addColorStop(1, "rgba(255,160,60,0)");
      x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, R * 0.3, 0, 6.29); x.fill();
      x.fillStyle = "#fff8e6"; x.beginPath(); x.arc(sx, sy, Math.max(4, R * 0.032), 0, 6.29); x.fill();
    }
    // title, letter-spaced reveal, held
    var titleP = seg(t, 0.7, 0.88);
    if (titleP > 0) {
      var fs = wide ? 56 : 30;
      x.globalAlpha = ease(titleP);
      x.fillStyle = "#f4f8ff"; x.textAlign = "center";
      x.font = "600 " + fs + "px Georgia, 'Times New Roman', serif";
      var title = "THE WORLD OF ENOCH", spacing = (1 - ease(titleP)) * (wide ? 30 : 14) + 4;
      var widths = [], total = 0;
      for (i = 0; i < title.length; i++) { var w = x.measureText(title[i]).width; widths.push(w); total += w + spacing; }
      var px2 = cx - total / 2;
      for (i = 0; i < title.length; i++) { x.fillText(title[i], px2 + widths[i] / 2, cy + R * 0.42); px2 += widths[i] + spacing; }
      x.globalAlpha = ease(seg(t, 0.84, 0.96)) * 0.88;
      x.font = (wide ? 16.5 : 12.5) + "px system-ui, sans-serif"; x.fillStyle = "#bcd2f2";
      x.fillText("The firmament, the gates of the sun, and the ends of the earth", cx, cy + R * 0.42 + (wide ? 40 : 27));
      x.globalAlpha = 1;
    }
    cv.style.opacity = String(1 - seg(t, 0.94, 1));
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return; done = true;
    try { sessionStorage.setItem("enoch-intro", "1"); } catch (e) {}
    cv.style.transition = "opacity .6s"; cv.style.opacity = "0";
    setTimeout(function () { cv.remove(); if (window.harkKick) harkKick(); }, 620);
  }
  cv.addEventListener("pointerdown", finish);
  addEventListener("keydown", finish, { once: true });
  requestAnimationFrame(frame);
  window.ENOCH_INTRO = { skip: finish };
})();
