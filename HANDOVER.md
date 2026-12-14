# HANDOVER for Muse - The World of Enoch

Written by Hark for Levi (David Daragiu) on 2026-12-14 02:30 EET. Snapshot of `main` at commit **26684e8**.
Also read `HANDOFF.md` (full change log, every subsystem with function names) and `FEATURES.md` (done / not done checklist). This file is the summary; those two files are the detail.

## 1. Live URL and build version
- Live app (Hark-hosted Page): https://hark.com/site/c38fa708-62d3-426e-b65f-e825840d47ac
- Source repo (public): https://github.com/rebelvue/world-of-enoch-3d-map (branch `main`)
- Mirror on GitHub Pages (service worker works here): https://rebelvue.github.io/world-of-enoch-3d-map/ (if Pages is enabled on the repo)
- Tile host repo (public): https://github.com/rebelvue/enoch-tiles -> https://rebelvue.github.io/enoch-tiles/
- Build version: `main` 26684e8 ("v2 phase 1: Enoch sun circuits/gates ..."). The Hark Page was last confirmed in sync at 0052525; 75812c1 and 26684e8 are pushed, and the next publish happens when the current batch finishes (see section 8).

## 2. Stack, install, run, build, deploy
- Plain static web app. No framework, no bundler, no build step, no npm dependencies at runtime.
- WebGL: three.js **r147** (`three.min.js`, local) + `OrbitControls.js` r147 (local, classic script). Classic `<script>` tags only: no ES modules, no unpkg r148+ examples.
- Data is shipped as local `.js` files that set `window.*` globals. Never `fetch()` local files (the Hark host serves the page inside a sandboxed iframe; local fetches and service workers fail there). Remote tiles (CORS *) are fetched normally.
- Run locally:
  ```
  cd world-of-enoch
  python3 -m http.server 8765      # or: npx serve
  open http://localhost:8765/
  ```
- Check JS: extract inline scripts and run `node --check`. Headless test that has worked: Playwright 1.48 Chromium with `--use-gl=swiftshader --ignore-gpu-blocklist`, capture `pageerror`, screenshot. A debug hook `window.harkDbg` exists (setDate, setUTC, speed, season, live, model(lat,lon,tzMin), elAt, ts()).
- Deploy: (a) push to `main` -> GitHub Pages mirror; (b) Hark republishes the Hark Page (section 9).
- Bake tools (Python 3, numpy, Pillow, rasterio/GDAL for some): `tools/bake/` (imagery/height tile bakes), `tools/buildings/` (procedural building generator pilot, loader `buildings.js`, Playwright shot script). Source rasters are not included (8.9 GB); scripts download them (EOX, Copernicus, GEBCO).
- Environment variables: none required. To push to GitHub you need your own GitHub access (see ACCESS.md).

## 3. Project structure
| File | What it does |
|---|---|
| `index.html` (~319 KB) | The whole app: scene, disc, dome, waters above, ice wall, Sheol, pillars, streaming tiles, labels, search, UI, time scrubber, presets, shaders |
| `enoch_sky.js` | `window.EM`: Sun circuit/gate, daylight model, Moon phase, model sunrise/sunset/day length, GLSL chunk shared by all ground shaders |
| `three.min.js`, `OrbitControls.js` | three.js r147 |
| `borders_data.js` | `window.BORDERS.modern` country polylines |
| `countries_info.js/.json`, `country_ids.webp` | Tap-to-select countries (id colour map + info) |
| `cities_data.js` | Natural Earth populated places (lazy) |
| `airports_data.js` | OurAirports for simulated aircraft |
| `tz_data.js` | Time zone polygons (lazy) for the clock HUD |
| `earth_disc_today_4k/1k.webp`, `height_today.webp`, `normal_today*.webp` | Base disc imagery/height/normal (baked from enoch-tiles L3/L5) |
| `night_lights_4k/8k.webp` | City lights from GHSL built-up (JRC) |
| `ice_wall.webp`, `veg_atlas.webp` | Ice wall texture; photoreal tree/bush impostors (Poly Haven CC0) |
| `sw.js` | Tile cache service worker (only on real origins) |
| `chart.js`, `datalabels.js`, `hark*.css/js` | Hark Page shell/helper files added by the Hark builder |
| `source_data/countries.geojson` | Source for borders/ids |
| `edit_queue.md` | Backlog with full specs |
| `tools/` | Bake and building-generator scripts (not loaded by the app) |

Work in progress on other branches of the same repo (may not exist yet when you read this; each has `modules/INTEGRATION.md`): `features` (Enoch geography, tour, historical overlays), `surface` (clouds, ocean, snow, tides, haze, aurora, rainbows, sun dogs), `sky` (native firmament star/planet/eclipse engine), `discmap` (distance-fitted disc + flight tools), `genesis` (creation, flood, storehouses, cross section, expeditions), `lab` (navigation, experiment lab, sky events, sensitivity), `ui` (Enoch calendar, living layers, presentation/TikTok export, RO/EN, accessibility, offline).

## 4. Model
### Coordinates and disc geometry
- Scene units: disc radius **R = 10 units = 20,015 km** (1 unit = 2,001.5 km). Real scale, no exaggeration.
- North at the centre. Current land layout: r = (90 - lat)/180 * R, x = r sin(lon), z = r cos(lon); lon 0 points down (+z), +90 E points right (+x). Y is up.
- Floating origin: a `world` group shifted by `anchor` for precision at close zoom; dynamic near/far.
- NOTE: this layout is the azimuthal-equidistant formula. Levi's decision (section 5) replaces it with a disc fitted to measured distances (branch `discmap`, tiles `enoch-tiles/disc2/`). New code must get positions through `window.ENOCH_PROJ?.toDisc(lat,lon)` with the formula above only as fallback.
### Firmament
- Dome radius 10.3 units (just beyond the rim), stars set on its inner surface at radius 10.28; black void outside; waters above the firmament as a shell above the dome (Gen 1:6-8). Firmament height factor `EM.domeK = 1`.
- Ice wall at the rim: 60 m cliff then ice sheet rising to ~4 km at true scale (1 Enoch 18:10). Pillars (1 Sam 2:8, Job 9:6), Sheol cavern below (1 Enoch 22), abyss fire and seven prison stars (1 Enoch 18:11-16, 21).
### Sun and Moon (enoch_sky.js, current values)
| Parameter | Value |
|---|---|
| `EM.dayKm` daylight radius | 10,008 km |
| `EM.sunH` Sun height | 3 units (6,005 km) above the disc |
| `EM.domeK` firmament height factor | 1 |
| `EM.RISE` horizon threshold | -0.833 deg |
| Sun circuit | r = (90 - dec)/180 * R from the date's declination: outer circuit December (Gate 1), inner June (Gate 6), middle at equinoxes |
| Gates | `EM.gate(dec)`: 6 bins over -23.44..+23.44 |
| Circuit position | `EM.circ(dec)` 0 inner .. 1 outer |
| Moon phase | illuminated fraction (1 - cos elongation)/2, lit limb faces the Sun, earthshine floor 0.07 |
| Sky speeds | Live, 24 min/d, 1 min/d, 10 s/d, 1 s/d, 1 s/week, Paused; date advances; Season button freezes date only; no auto-return; "Return to live" button |
- KNOWN VIOLATION OF OPTION A: `EM.elLL` and the GLSL `elS()` currently compute Sun elevation from a spherical great-circle distance between the viewer and the point under the Sun. That is globe math driving rendering. It is being replaced by pure disc-plane geometry on branch `sky` (same API names: EM.elLL, EM.elXZ, EM.day, EM.GLSL elS/sunElP, uniforms uSubP/uMoonS/uDayK). Day-length numbers below come from the current (spherical) version and will change after the swap.
### Stars
- Current main: one star layer on the dome's inner surface rotating about the centre axis. Real catalogue, constellations, Milky Way, planets, eclipses and calibrated star placement are being built on branch `sky`.

## 5. Decision already made (Levi, 2026-12-14): OPTION A
Pure disc geometry. Everything derived from one model: the sky seen from the ground comes from the same firmament, Sun, Moon and star positions seen from above. Flight routes follow their path across the disc; flight time = disc distance / aircraft speed. Observed values (ephemerides, sunrise tables, airline distances and block times, star alt/az) appear ONLY in a clearly labeled comparison panel, used for calibration and testing, never to drive rendering. When constraints cannot all fit (southern routes, Southern Cross over Sydney, Cape Town and Ushuaia), report which constraint breaks first and by how much, adjust southern spacing, star mapping and parameters, retest, and show the remaining gaps in the test report. No disclaimers inside the app. Never replace the model with a globe or heliocentric system.

## 6. Known gaps and failing tests (as of 26684e8)
Measured so far:
- Day length (current spherical EM, to be redone under option A): Bucharest 21 Dec 07:48-16:38 = 8 h 50 min, 21 Jun 15 h 32 min; Sydney, Cape Town, Ushuaia opposite. Before 26684e8 the old 3.75-unit disc model gave ~1.5 h winter days at 46N (fixed).
- Antarctic December daylight: in the current version points south of 84S and the ice wall are evaluated as 84S, so the lit sector follows the Sun round the rim and the centre stays dark. Not yet re-verified under pure disc geometry.
- Moon phase: illuminated fraction from Sun-Moon elongation; phase on three test dates (2026-12-14, 2026-12-24, 2027-01-03) not yet reported.
Not yet measured (tests running in the current batch, results go into `TEST_REPORT_SKY.md` and `TEST_REPORT_MAP.md` on branches `sky` / `discmap`):
- Southern flight routes on the disc vs observed: Sydney-Santiago (observed ~11,300 km), Perth-Johannesburg (~8,300 km), Buenos Aires-Cape Town, Auckland-Santiago. On the current AE layout southern routes come out much longer than observed; the fitted disc will report exact gaps.
- Southern Cross seen from Sydney, Cape Town and Ushuaia at the same moment on a firmament rotating about the centre axis.
- Sunrise/sunset azimuth at both solstices; eclipse dates and paths; star motion Bucharest vs Sydney.

## 7. Data sources, credits, licences
| Data | Source | Licence / credit |
|---|---|---|
| Base imagery tiles L0-L7 | Sentinel-2 cloudless 2020 by EOX (contains modified Copernicus Sentinel data) | CC BY-NC-SA 4.0 |
| Close-zoom imagery | Esri World Imagery (streamed, never baked) | Esri terms; credit in menu |
| Heights L0-L6 | Copernicus DEM GLO-90 (ESA/DLR/Airbus) + GEBCO 2024 | Copernicus DEM licence; GEBCO public domain-style |
| Close-zoom terrain | Mapterhorn (Copernicus GLO-30 + national open data) | see mapterhorn.com/attribution; Israel box excluded (ASTER) |
| Night lights | GHSL GHS-BUILT-S R2023A (European Commission JRC) | CC BY 4.0 |
| Time zones | timezone-boundary-builder 2026f (OSM) | ODbL |
| Borders, cities | Natural Earth | public domain |
| Airports | OurAirports | public domain |
| Buildings (current) | OpenFreeMap / OpenMapTiles (OSM) | ODbL, (c) OpenStreetMap contributors |
| Tree/bush impostors | Poly Haven scans | CC0 |
| Scripture | KJV; 1 Enoch (R.H. Charles 1917) | public domain |
| Library | three.js r147 | MIT |
Hard rules on data: no NASA data or NASA-derived products anywhere (Levi, 2026-11-17). Never bake or trace Google Earth/Maps data (Google terms).

## 8. Known bugs, unfinished features, task list
- Option A swap of `EM` (spherical -> disc plane): in progress (branch `sky`).
- Hark Page publish of 75812c1 / 26684e8 not yet confirmed live.
- Remaining v2 items in progress on `main` (agent enoch-v2-fix): camera presets (Above, Side, At the rim, Ground over Jerusalem, Hades), altitude readout, label culling, waters-above label on the dome, city dots scaling, city labels below 800 km, Arctic centre detail, Enoch feature visibility, every toggle visible or removed, search for biblical places, prediction panel + model sliders, portrait-first mobile layout, shareable links.
- Building pilot (modern West Jerusalem, `tools/buildings/`): generator + loader written, 30 tiles baked locally (52.6 MB, not in this ZIP), never rendered in a browser yet; Holy Trinity Cathedral landmark not modelled.
- Small white ice fill at the north pole in imagery (Sentinel-2 has no data there).
- Service worker inactive on hark.com/site (sandboxed iframe).
- Full backlog: `edit_queue.md`; module branches listed in section 3; Levi's three prompts of 2026-12-14 (fix list, complete model, 12 new features) are the current task list.

## 9. Bringing Muse's changes back into Hark
- Preferred: push to a branch of https://github.com/rebelvue/world-of-enoch-3d-map (e.g. `muse/<topic>`) and open a pull request into `main`. Hark pulls `main` (or the branch Levi names), checks it (`node --check`, headless Chromium, 0 page errors) and republishes the Hark Page. Other bots also push to `main`: always `git pull --rebase` first, keep commits small, describe them in `HANDOFF.md` and tick `FEATURES.md`.
- Alternative: give Levi a ZIP or individual files; he attaches them in the Hark chat and asks Hark to import them.
- Accepted formats: the app must stay a static site: `.html`, classic `.js` (no ES modules, no build step), `.css`, images `.webp/.png/.jpg`, data as `.js` globals. Large tiles/binaries go to the `enoch-tiles` repo (GitHub Pages, CORS *), not into the app repo.
- Size limits: GitHub blocks files over 100 MB and recommends repos under ~1 GB; GitHub Pages sites up to 1 GB with ~100 GB/month soft bandwidth. Keep `index.html` edits surgical (it is ~319 KB) and put new subsystems in separate `.js` files.
- Deployment: GitHub Pages deploys automatically from `main`; the Hark Page is republished by Hark on request.
- Rules to respect: section 5 (option A), section 7 (no NASA, no Google data), photoreal only (no cartoon primitives, never box buildings), real scale, minimal glass UI, no text selection on iOS, portrait-first, all countries treated equally, Romanian text without diacritics.
