# LP-09 loco-pilot-cameras-and-clear-ui

> **Folder rule (hard):** all work in the repo tree (`apps/ui/src/locopilot/`, `apps/ui/public/locopilot/`, `tools/locopilot-*`). Nothing under `_codex` except the result note. Follow AGENTS.md token rules. Physics stays deterministic; extend LP-01 tests, never loosen them.
> Source: owner playtest 14 Dec 13:57 ("graphics not engaging, looks gamey").

1. **Cockpit view**: real cab interior (desk, speedometer, throttle and brake handles that move with his levers,
   wipers, windows, horn button), seen from the driver's seat.
2. **Cinema cameras** so he sees the whole train: fly-by in the same direction (guard van to engine), fly-by in the
   opposite direction, circling/orbit, trackside pass-by, drone over the ghat and viaducts. A **Movie** mode that
   cycles these automatically.
3. **Clear controls for a 4-year-old**: replace the unclear camera button with a strip of picture thumbnails
   (cockpit / outside / movie). **Remove the lean button** from the game (keep body-lean only as a Setup beta).
4. **Terrain visible while he drives himself**: lever mode defaults to an outside chase/movie view with the levers as
   an overlay, not only the cab.
5. **Replace the graphs with pictures**: no charts. Show a small 3D side picture of his train on the hill, engine
   "strength" vs train "heaviness" as picture tokens, a big grip light, and the next signal's colour.
   What-if replay: 3D ghost trains on the parallel tracks in the real scenery, then a podium with engine pictures
   (1st/2nd/3rd) and Mimo's one-line lesson. Remove any line/bar graph from the child screens.
Tests: every camera mode renders every route; UI tests that no graph element remains on child screens; standard suite.
