# LP-12 loco-pilot-route-loading-fast (PRIORITY)

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token rules.
> Runs without the sandbox: touch only the repo, `.tools\` and Electron temp/cache; close everything you start.

Owner playtest 14 Dec 18:41 (screenshot): Drive screen sits on **"Preparing the route..."** far too long with an empty
scene; also a **"Test camera" panel with a black preview, gesture text and "Camera off"** is overlapping the
Outside/Movie buttons and the HUD.

1. Measure in the real Electron app (cold start and second run) how long "Preparing the route" takes for every route
   and what it waits on (terrain/valley worker, GLB/KTX2 decode, shader compile, what-if, OSM route, network).
2. Target: train visible and drivable in **<= 3 s** cold, <= 1 s warm. Show the scene immediately with near tiles +
   low LOD, stream the rest in the background; precompute heavy terrain/route data at build time into compact binary
   files in the repo; cache decoded assets between runs; never block on what-if or anything network.
   If loading still takes > 1 s, show a fun loading animation (engine arriving at the platform) with progress, never a blank.
3. Remove the camera/gesture test panel from the Drive screen entirely (body lean is a Setup beta only). Fix the HUD
   overlap so nothing covers the camera picture buttons or speed panel at 1920x1080 and 2560x1440.
4. Report before/after load times per route in the result.
Tests: load-time regression test (scene ready <= 3 s in a headless/CI budget-scaled check), UI test that the camera
panel is not rendered on Drive, standard suite.
