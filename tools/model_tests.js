#!/usr/bin/env node
/* Repeatable model tests for The World of Enoch.
 * Option A rule: observed values below are comparison data only. They never drive rendering.
 * The harness measures (1) the model currently shipped in enoch_sky.js, which since 2026-12-14 is pure disc-plane
 * geometry (option A), and (2) an independent pure disc-plane baseline recomputed here from the land layout, Sun
 * circuits and daylight radius. The two columns should agree within the sunrise/sunset horizon offset (EM.RISE).
 */
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

global.window = globalThis;
require(path.join(root, "enoch_sky.js"));
const EM = globalThis.EM;

// Reuse the app's own low-precision ephemeris from index.html so tests measure the shipped sky.
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const start = html.indexOf("function skyAt(n)");
if (start < 0) throw new Error("skyAt not found in index.html");
let depth = 0, end = -1;
for (let i = html.indexOf("{", start); i < html.length; i++) {
  if (html[i] === "{") depth++;
  if (html[i] === "}" && --depth === 0) { end = i + 1; break; }
}
const skyAt = eval("(" + html.slice(start, end).replace("function skyAt", "function") + ")");
EM.skyAt = skyAt;

const R = EM.R, KM = EM.KM;
const disc = (lat, lon) => {
  const r = (90 - lat) / 180 * R, a = lon * Math.PI / 180;
  return [r * Math.sin(a), r * Math.cos(a)];
};
const t0For = (y, m, d, tzMin) => (Date.UTC(y, m - 1, d) - tzMin * 60000) / 86400000 - 10957.5;
const fmtH = min => min == null ? "none" : Math.floor(min / 60) + "h " + String(Math.round(min % 60)).padStart(2, "0") + "m";
const fmtClock = min => { if (min == null) return "--:--"; const t = Math.round(min) % 1440; return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };

function pureDiscDay(lat, lon, t0) {
  const [x, z] = disc(lat, lon);
  let up = 0;
  for (let min = 0; min < 1440; min++) {
    const k = skyAt(t0 + min / 1440);
    const sr = (90 - k.sd) / 180 * R;
    const sx = sr * Math.sin(k.sl), sz = sr * Math.cos(k.sl);
    if (Math.hypot(x - sx, z - sz) * KM <= EM.dayKm) up++;
  }
  return up;
}

const places = [
  { name: "Bucharest", lat: 44.43, lon: 26.10, tz: { dec: 120, jun: 180, mar: 120 }, observed: { dec: 530, jun: 932 } },
  { name: "Jerusalem", lat: 31.78, lon: 35.22, tz: { dec: 120, jun: 180, mar: 120 }, observed: { dec: 604, jun: 854 } },
  { name: "Sydney", lat: -33.87, lon: 151.21, tz: { dec: 660, jun: 600, mar: 660 }, observed: { dec: 865, jun: 594 } },
  { name: "Cape Town", lat: -33.93, lon: 18.42, tz: { dec: 120, jun: 120, mar: 120 }, observed: { dec: 865, jun: 593 } },
  { name: "Ushuaia", lat: -54.80, lon: -68.30, tz: { dec: -180, jun: -180, mar: -180 }, observed: { dec: 1040, jun: 432 } }
];
const dates = [
  { key: "dec", label: "21 Dec 2026", y: 2026, m: 12, d: 21 },
  { key: "jun", label: "21 Jun 2026", y: 2026, m: 6, d: 21 },
  { key: "mar", label: "20 Mar 2026", y: 2026, m: 3, d: 20 }
];

const dayRows = [];
for (const date of dates) {
  for (const p of places) {
    const t0 = t0For(date.y, date.m, date.d, p.tz[date.key]);
    const current = EM.day(p.lat, p.lon, t0);
    dayRows.push({
      date: date.label, place: p.name,
      currentRise: fmtClock(current.rise), currentSet: fmtClock(current.set), currentLenMin: current.len,
      pureDiscLenMin: pureDiscDay(p.lat, p.lon, t0),
      observedLenMin: p.observed[date.key] || null
    });
  }
}

const routes = [
  ["Sydney", [-33.87, 151.21], "Santiago", [-33.45, -70.67], 11300],
  ["Perth", [-31.95, 115.86], "Johannesburg", [-26.20, 28.05], 8300],
  ["Buenos Aires", [-34.60, -58.38], "Cape Town", [-33.93, 18.42], 6900],
  ["Auckland", [-36.85, 174.76], "Santiago", [-33.45, -70.67], 9650],
  ["Bucharest", [44.43, 26.10], "Jerusalem", [31.78, 35.22], 1615],
  ["New York", [40.71, -74.01], "London", [51.51, -0.13], 5570]
].map(([a, pa, b, pb, observedKm]) => {
  const [x1, z1] = disc(pa[0], pa[1]), [x2, z2] = disc(pb[0], pb[1]);
  const discKm = Math.hypot(x1 - x2, z1 - z2) * KM;
  return { route: a + " to " + b, discKm: Math.round(discKm), observedKm, ratio: +(discKm / observedKm).toFixed(2) };
});

const moonRows = ["2026-12-14", "2026-12-24", "2027-01-03"].map(iso => {
  const n = Date.parse(iso + "T00:00:00Z") / 86400000 - 10957.5;
  const k = skyAt(n);
  return { date: iso + " 00:00 UTC", illuminatedPct: +(EM.illum(k.ph) * 100).toFixed(1), phase: EM.phaseName(k.ph) };
});

function antarcticLit(isoHour) {
  const n = Date.parse(isoHour) / 86400000 - 10957.5;
  const k = skyAt(n);
  const sr = (90 - k.sd) / 180 * R, sx = sr * Math.sin(k.sl), sz = sr * Math.cos(k.sl);
  let current = 0, pure = 0, total = 0;
  for (let lon = -180; lon < 180; lon += 15) {
    total++;
    if (EM.elLL(-84, lon, k.sd, k.sl) >= EM.RISE) current++;
    const [x, z] = disc(-84, lon);
    if (Math.hypot(x - sx, z - sz) * KM <= EM.dayKm) pure++;
  }
  return { time: isoHour, currentLitPoints: current + "/" + total, pureDiscLitPoints: pure + "/" + total };
}
const antarcticRows = [0, 6, 12, 18].map(h =>
  antarcticLit("2026-12-21T" + String(h).padStart(2, "0") + ":00:00Z"));

const report = {
  generatedAt: new Date().toISOString(),
  parameters: { discRadiusKm: R * KM, daylightRadiusKm: EM.dayKm, sunHeightKm: EM.sunH * KM, domeK: EM.domeK },
  dayLength: dayRows,
  routes,
  moon: moonRows,
  antarcticDecember: antarcticRows,
  southernCross: "NOT MEASURED: current main has no star catalogue or constellation engine to test."
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log("# World of Enoch model test report");
  console.log("");
  console.log("Generated: " + report.generatedAt);
  console.log("Parameters: disc radius " + report.parameters.discRadiusKm + " km, daylight radius " +
    report.parameters.daylightRadiusKm + " km, Sun height " + Math.round(report.parameters.sunHeightKm) + " km.");
  console.log("Observed values are comparison data only and do not drive rendering.");
  console.log("");
  console.log("## Day length");
  console.log("");
  console.log("| Date | Place | Shipped model (pure disc) | Independent baseline | Observed approx |");
  console.log("|---|---|---:|---:|---:|");
  for (const r of dayRows) {
    console.log("| " + r.date + " | " + r.place + " | " + fmtH(r.currentLenMin) +
      " (" + r.currentRise + "-" + r.currentSet + ") | " + fmtH(r.pureDiscLenMin) + " | " +
      (r.observedLenMin ? fmtH(r.observedLenMin) : "not recorded") + " |");
  }
  console.log("");
  console.log("## Route distances on the current disc layout");
  console.log("");
  console.log("| Route | Disc km | Observed km | Ratio |");
  console.log("|---|---:|---:|---:|");
  for (const r of routes) console.log("| " + r.route + " | " + r.discKm.toLocaleString("en-US") + " | " + r.observedKm.toLocaleString("en-US") + " | " + r.ratio + "x |");
  console.log("");
  console.log("## Moon phase");
  console.log("");
  for (const r of moonRows) console.log("- " + r.date + ": " + r.illuminatedPct + "% illuminated, " + r.phase);
  console.log("");
  console.log("## Antarctic ring, 21 December, points at 84S every 15 degrees of longitude");
  console.log("");
  for (const r of antarcticRows) console.log("- " + r.time + ": shipped model lit " + r.currentLitPoints + ", independent baseline lit " + r.pureDiscLitPoints);
  console.log("");
  console.log("## Southern Cross");
  console.log("");
  console.log(report.southernCross);
}
