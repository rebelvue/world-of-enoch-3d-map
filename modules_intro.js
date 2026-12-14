// Movie-scene intro, 10 seconds, code only. Three acts with letterbox bars:
// I. Black. A single star. Camera pushes through cloud layers toward dawn light.
// II. Sun breaks over the ice rim, flare wipe, firmament dome revealed in silhouette.
// III. Pull back: the whole disc under the dome, title card, fade to the live scene.
// Film grain, vignette, slow dolly, parallax, light rays. Click/tap/key skips.
(function () {
  "use strict";
  try { if (sessionStorage.getItem("enoch-intro") && !/[?&]intro/.test(location.search)) return; } catch (e) {}
  var cv = document.createElement("canvas");
  cv.style.cssText = "position:fixed;inset:0;z-index:200;background:#000;cursor:pointer";
  document.body.appendChild(cv);
  var x = cv.getContext("2d"), W, H, DPR = Math.min(devicePixelRatio || 1, 2);
  function size() { W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; x.setTransform(DPR, 0, 0, DPR, 0, 0); }
  size(); addEventListener("resize", size);
  var stars = [], clouds = [], i;
  for (i = 0; i < 380; i++) stars.push({ x: Math.random(), y: Math.random() * 0.75, s: 0.4 + Math.random() * 1.4, tw: Math.random() * 6.28, d: 0.3 + Math.random() * 0.7 });
  for (i = 0; i < 70; i++) clouds.push({ x: Math.random() * 1.4 - 0.2, y: 0.35 + Math.random() * 0.6, w: 140 + Math.random() * 340, d: 0.4 + Math.random() * 1.6, o: 0.05 + Math.random() * 0.13 });
  var t0 = performance.now(), DUR = 10000, done = false;
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function ease(t) { return t * t * (3 - 2 * t); }
  function frame(now) {
    if (done) return;
    var t = (now - t0) / DUR;
    if (t >= 1) return finish();
    var bar = H * 0.11 * ease(seg(t, 0, 0.06)) * (1 - seg(t, 0.93, 1));
    // camera: slow dolly push, then pull back for the reveal
    var push = ease(seg(t, 0.05, 0.55)), pull = ease(seg(t, 0.62, 0.9));
    var zoom = 1 + push * 0.55 - pull * 0.35;
    var panX = Math.sin(t * 3.1) * W * 0.012, panY = -push * H * 0.05 + pull * H * 0.03;
    var cx = W / 2 + panX, horizon = H * (0.72 - push * 0.1 + pull * 0.04) + panY;
    // sky gradient: night to dawn to day
    var dawn = ease(seg(t, 0.18, 0.55));
    var sky = x.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "rgb(" + (2 + dawn * 18) + "," + (4 + dawn * 30) + "," + (14 + dawn * 58) + ")");
    sky.addColorStop(0.62, "rgb(" + (8 + dawn * 70) + "," + (12 + dawn * 62) + "," + (34 + dawn * 66) + ")");
    sky.addColorStop(1, "rgb(" + (14 + dawn * 120) + "," + (16 + dawn * 74) + "," + (30 + dawn * 40) + ")");
    x.fillStyle = sky; x.fillRect(0, 0, W, H);
    // stars, parallax, fading with dawn
    for (i = 0; i < stars.length; i++) {
      var s = stars[i], tw = 0.55 + 0.45 * Math.sin(now / 700 + s.tw);
      x.globalAlpha = (1 - dawn * 0.85) * tw * seg(t, 0.02, 0.12);
      x.fillStyle = "#e6efff";
      x.beginPath(); x.arc((s.x - 0.5) * W * zoom * s.d + cx, s.y * H * zoom + panY * s.d, s.s, 0, 6.29); x.fill();
    }
    x.globalAlpha = 1;
    // sun rises over the rim (act II)
    var rise = ease(seg(t, 0.3, 0.62));
    var sunX = cx + W * 0.16, sunY = horizon + H * 0.16 - rise * H * 0.34;
    if (rise > 0) {
      var glow = x.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(W, H) * 0.62);
      glow.addColorStop(0, "rgba(255,236,190," + 0.95 * rise + ")");
      glow.addColorStop(0.12, "rgba(255,196,105," + 0.55 * rise + ")");
      glow.addColorStop(0.45, "rgba(255,150,70," + 0.16 * rise + ")");
      glow.addColorStop(1, "rgba(255,140,60,0)");
      x.fillStyle = glow; x.fillRect(0, 0, W, H);
      // light rays
      x.save(); x.translate(sunX, sunY); x.rotate(now / 26000);
      for (i = 0; i < 12; i++) {
        x.rotate(Math.PI / 6);
        var ray = x.createLinearGradient(0, 0, Math.max(W, H) * 0.55, 0);
        ray.addColorStop(0, "rgba(255,220,160," + 0.13 * rise + ")"); ray.addColorStop(1, "rgba(255,220,160,0)");
        x.fillStyle = ray;
        x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.max(W, H) * 0.55, -H * 0.02); x.lineTo(Math.max(W, H) * 0.55, H * 0.02); x.closePath(); x.fill();
      }
      x.restore();
      x.fillStyle = "#fff6dd";
      x.beginPath(); x.arc(sunX, sunY, H * 0.028 * zoom, 0, 6.29); x.fill();
      // anamorphic streak
      var streak = x.createLinearGradient(sunX - W * 0.5, 0, sunX + W * 0.5, 0);
      streak.addColorStop(0, "rgba(255,220,170,0)"); streak.addColorStop(0.5, "rgba(255,230,190," + 0.5 * rise + ")"); streak.addColorStop(1, "rgba(255,220,170,0)");
      x.fillStyle = streak; x.fillRect(sunX - W * 0.5, sunY - 1.2, W, 2.4);
    }
    // cloud layers drifting past camera (parallax foreground)
    for (i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      var qx = ((c.x + t * 0.03 * c.d) % 1.4 - 0.2) * W, qy = c.y * H + panY * c.d;
      var cg = x.createRadialGradient(qx, qy, 0, qx, qy, c.w * zoom);
      var warm = dawn;
      cg.addColorStop(0, "rgba(" + (200 + warm * 55) + "," + (215 + warm * 25) + ",255," + c.o * (0.5 + dawn * 0.7) + ")");
      cg.addColorStop(1, "rgba(220,235,255,0)");
      x.fillStyle = cg;
      x.beginPath(); x.ellipse(qx, qy, c.w * zoom, c.w * 0.3 * zoom, 0, 0, 6.29); x.fill();
    }
    // the disc and firmament revealed (act III pull-back)
    var reveal = ease(seg(t, 0.58, 0.86));
    if (reveal > 0) {
      var R = Math.min(W, H) * 0.42 * (0.55 + reveal * 0.45), cy = horizon - R * 0.06;
      x.globalAlpha = reveal;
      var dg = x.createLinearGradient(cx, cy - R, cx, cy);
      dg.addColorStop(0, "rgba(165,210,255,0.95)"); dg.addColorStop(1, "rgba(95,150,230,0.3)");
      x.strokeStyle = dg; x.lineWidth = 1.8;
      x.beginPath(); x.arc(cx, cy, R, Math.PI, 2 * Math.PI); x.stroke();
      x.strokeStyle = "rgba(75,140,220,0.45)"; x.lineWidth = 9;
      x.beginPath(); x.arc(cx, cy, R * 1.05, Math.PI, 2 * Math.PI); x.stroke();
      var disc = x.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
      disc.addColorStop(0, "rgba(46,110,150,0.92)"); disc.addColorStop(0.8, "rgba(24,70,110,0.95)"); disc.addColorStop(1, "rgba(190,230,255,0.98)");
      x.fillStyle = disc;
      x.beginPath(); x.ellipse(cx, cy, R, R * 0.17, 0, 0, 6.29); x.fill();
      x.globalAlpha = 1;
    }
    // title card
    var titleP = seg(t, 0.74, 0.9);
    if (titleP > 0) {
      var wide = W >= 901, fs = wide ? 54 : 29;
      x.globalAlpha = ease(titleP);
      x.fillStyle = "#f6f9ff"; x.textAlign = "center";
      x.shadowColor = "rgba(0,0,0,0.65)"; x.shadowBlur = 18;
      x.font = "600 " + fs + "px Georgia, 'Times New Roman', serif";
      var title = "THE WORLD OF ENOCH", spacing = (1 - ease(titleP)) * (wide ? 26 : 12) + 4;
      var widths = [], total = 0;
      for (i = 0; i < title.length; i++) { var w = x.measureText(title[i]).width; widths.push(w); total += w + spacing; }
      var px = cx - total / 2, ty = H * 0.8;
      for (i = 0; i < title.length; i++) { x.fillText(title[i], px + widths[i] / 2, ty); px += widths[i] + spacing; }
      x.shadowBlur = 0;
      x.globalAlpha = ease(seg(t, 0.86, 0.96)) * 0.9;
      x.font = (wide ? 16 : 12.5) + "px system-ui, sans-serif"; x.fillStyle = "#c8dcf6";
      x.fillText("The firmament, the gates of the sun, and the ends of the earth", cx, ty + (wide ? 38 : 26));
      x.globalAlpha = 1;
    }
    // film grain + vignette
    x.globalAlpha = 0.05;
    for (i = 0; i < 260; i++) { x.fillStyle = Math.random() > 0.5 ? "#fff" : "#000"; x.fillRect(Math.random() * W, Math.random() * H, 1.3, 1.3); }
    x.globalAlpha = 1;
    var vg = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.55)");
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
    // letterbox bars
    x.fillStyle = "#000"; x.fillRect(0, 0, W, bar); x.fillRect(0, H - bar, W, bar);
    cv.style.opacity = String(1 - seg(t, 0.95, 1));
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
