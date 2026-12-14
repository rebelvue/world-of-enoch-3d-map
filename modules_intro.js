// Code-based motion-graphics intro + desktop cinematic dressing.
// Desktop (wide viewport) gets the full sequence once per session; phones get a
// shorter fade. Click / tap / key skips. No external assets: canvas 2D only.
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
  var stars = [];
  for (var i = 0; i < (wide ? 420 : 180); i++) stars.push([Math.random(), Math.random(), Math.random() * 1.6 + 0.3, Math.random() * 6.28]);
  var t0 = performance.now(), DUR = wide ? 6400 : 2600, done = false;
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function frame(now) {
    if (done) return;
    var t = (now - t0) / DUR;
    if (t >= 1) return finish();
    x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
    var cx = W / 2, cy = H * 0.46, R = Math.min(W, H) * (wide ? 0.34 : 0.42);
    // stars fade in
    var sa = clamp01(t / 0.25);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], tw = 0.55 + 0.45 * Math.sin(now / 700 + s[3]);
      x.globalAlpha = sa * tw * 0.9; x.fillStyle = "#dfe9ff";
      x.beginPath(); x.arc(s[0] * W, s[1] * H, s[2], 0, 6.29); x.fill();
    }
    x.globalAlpha = 1;
    // firmament dome arc draws itself
    var domeP = ease(clamp01((t - 0.08) / 0.34));
    if (domeP > 0) {
      var grad = x.createLinearGradient(cx, cy - R, cx, cy);
      grad.addColorStop(0, "rgba(140,190,255,0.95)"); grad.addColorStop(1, "rgba(90,140,220,0.25)");
      x.strokeStyle = grad; x.lineWidth = 1.6;
      x.beginPath(); x.arc(cx, cy, R, Math.PI, Math.PI + Math.PI * domeP); x.stroke();
      // waters above: second arc
      x.strokeStyle = "rgba(70,130,210,0.4)"; x.lineWidth = 7;
      x.beginPath(); x.arc(cx, cy, R * 1.045, Math.PI, Math.PI + Math.PI * domeP); x.stroke();
    }
    // disc line + ice rim glow
    var discP = ease(clamp01((t - 0.3) / 0.3));
    if (discP > 0) {
      x.strokeStyle = "rgba(200,230,255,0.9)"; x.lineWidth = 2;
      x.beginPath(); x.moveTo(cx - R * discP, cy); x.lineTo(cx + R * discP, cy); x.stroke();
      var rg = x.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
      rg.addColorStop(0, "rgba(40,90,150,0)"); rg.addColorStop(1, "rgba(120,200,255," + 0.16 * discP + ")");
      x.fillStyle = rg; x.beginPath(); x.ellipse(cx, cy, R * discP, R * 0.16 * discP, 0, 0, 6.29); x.fill();
    }
    // sun travels its circuit under the dome, leaving a trail
    var sunP = ease(clamp01((t - 0.42) / 0.42));
    if (sunP > 0) {
      for (var k = 0; k <= 40; k++) {
        var a = Math.PI + Math.PI * sunP * k / 40;
        var px = cx + Math.cos(a) * R * 0.82, py = cy + Math.sin(a) * R * 0.82;
        x.globalAlpha = 0.05 + 0.2 * k / 40; x.fillStyle = "#ffcf7a";
        x.beginPath(); x.arc(px, py, 2.2, 0, 6.29); x.fill();
      }
      x.globalAlpha = 1;
      var sa2 = Math.PI + Math.PI * sunP;
      var sx = cx + Math.cos(sa2) * R * 0.82, sy = cy + Math.sin(sa2) * R * 0.82;
      var sg = x.createRadialGradient(sx, sy, 0, sx, sy, R * 0.22);
      sg.addColorStop(0, "rgba(255,246,220,1)"); sg.addColorStop(0.18, "rgba(255,205,110,0.85)"); sg.addColorStop(1, "rgba(255,160,60,0)");
      x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, R * 0.22, 0, 6.29); x.fill();
      x.fillStyle = "#fff8e6"; x.beginPath(); x.arc(sx, sy, Math.max(4, R * 0.028), 0, 6.29); x.fill();
    }
    // title reveal with letter spacing animation
    var titleP = clamp01((t - 0.55) / 0.3);
    if (titleP > 0) {
      var fs = wide ? 54 : 30;
      x.globalAlpha = ease(titleP);
      x.fillStyle = "#f4f8ff"; x.textAlign = "center";
      x.font = "600 " + fs + "px Georgia, 'Times New Roman', serif";
      var title = "THE WORLD OF ENOCH";
      var spacing = (1 - ease(titleP)) * (wide ? 26 : 12) + 4;
      var widths = [], total = 0;
      for (var c = 0; c < title.length; c++) { var w = x.measureText(title[c]).width; widths.push(w); total += w + spacing; }
      var px2 = cx - total / 2;
      for (var c2 = 0; c2 < title.length; c2++) { x.fillText(title[c2], px2 + widths[c2] / 2, cy + R * 0.34); px2 += widths[c2] + spacing; }
      x.globalAlpha = ease(clamp01((t - 0.72) / 0.22)) * 0.85;
      x.font = (wide ? 16 : 12.5) + "px system-ui, sans-serif"; x.fillStyle = "#bcd2f2";
      x.fillText("The firmament, the gates of the sun, and the ends of the earth", cx, cy + R * 0.34 + (wide ? 38 : 26));
      x.globalAlpha = 1;
    }
    // fade to scene at the end
    var fade = clamp01((t - 0.9) / 0.1);
    if (fade > 0) { x.fillStyle = "rgba(0,0,0," + (1 - fade) + ")"; }
    cv.style.opacity = String(1 - fade);
    requestAnimationFrame(frame);
  }
  function finish() {
    if (done) return; done = true;
    try { sessionStorage.setItem("enoch-intro", "1"); } catch (e) {}
    cv.style.transition = "opacity .5s"; cv.style.opacity = "0";
    setTimeout(function () { cv.remove(); if (window.harkKick) harkKick(); }, 520);
  }
  cv.addEventListener("pointerdown", finish);
  addEventListener("keydown", finish, { once: true });
  requestAnimationFrame(frame);
  window.ENOCH_INTRO = { skip: finish };
})();
