# LP-13 loco-pilot-last-stalls-and-1440p

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token + frame-rate rules.
> Runs without the sandbox: touch only the repo, `.tools\` and Electron temp/cache; close everything you start.

LP-12 fixed loading (0.9–2.8 s cold, all routes). Remaining fails of the frame-rate rule:
- Plains **Cockpit** 57.2 avg / **11.2** 1%-low; Speed track **Movie** 54.6 / **6.4** 1%-low. Answer to your question:
  capture a Chrome performance trace (Electron `contentTracing`, categories gpu, v8, blink, disabled-by-default-devtools.timeline)
  around each stall and name the exact operation (late shader compile when cockpit/movie cuts reveal new materials,
  texture/KTX2 or glTF LOD upload, terrain tile upload burst, GC, worker message burst, adaptive-quality switch).
  Fix it at the source: warm every material for every camera before the first frame is shown, spread background
  upgrades over frames with a hard per-frame budget (<= 2 ms), and make adaptive quality changes not recompile shaders.
- Forced 2560x1440: Electron renderer was killed on Kasara twice. The ViewSonic 1440p monitor is the target display —
  find the cause (VRAM on RTX 3050 6 GB? texture/terrain memory) and fix with memory budgets/LOD so Kasara runs.
Pass = every route × camera at native (59.94 Hz display, so avg >= 59 and 1%-low >= 55) and Kasara stable at 1440p.
Also fix the failing DetailGame offline storybook test. Report the before/after table.
