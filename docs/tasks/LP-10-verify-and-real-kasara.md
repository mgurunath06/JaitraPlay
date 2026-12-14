# LP-10 loco-pilot-verify-and-real-kasara (after LP-09)

> **Folder rule (hard):** all work in the repo tree. Nothing under `_codex` except the result note. AGENTS.md token rules.
> This card runs WITHOUT the sandbox (owner-approved) so you can launch Electron and use the GPU. With that freedom:
> touch only the JaitraPlay repo, `.tools\`, and Electron's own temp/cache. Never touch %LOCALAPPDATA%\JaitraPlay\state,
> other apps, system settings, scheduled tasks or the runner. Close every window/process you start.

1. **Real Kasara alignment**: download the OpenStreetMap western-India extract (Geofabrik, ODbL; log in docs/ASSETS.md),
   extract railway lines, tunnels, bridges and stations between Kasara and Igatpuri, and rebuild the Kasara route from
   that real alignment (real curves, real tunnel count and positions), keeping the 1 in 37 grade and all LP-01 tests.
   Cache only the processed route file in the repo, not the raw extract.
2. **Full-valley terrain**: widen the GLO-30 + satellite terrain from a strip to the whole visible valley (several km each
   side) with LOD tiles, so cinema/drone cameras never see the edge of the world.
3. **Verify in the real app (Electron, RTX 3050, 2560x1440, fullscreen)**: for each of the 6 routes, cameras cockpit /
   chase / movie: avg fps, 1% low, GPU ms, VRAM. If any is under 60 avg / 50 1%-low, tune (LOD, shadows, vegetation
   density, res scale) until it passes without making it look worse; report before/after.
4. Save real in-app screenshots to `docs/screens/locopilot/lp10-<route>-<camera>.jpg` (1440p, HUD on for cockpit, off for
   movie). List honestly anything that still looks gamey or flat.
Tests: Kasara route matches OSM (tunnel count, total length within 5%), all LP tests, standard suite.
