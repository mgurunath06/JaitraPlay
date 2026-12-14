# LP-08 loco-pilot-real-world-corridor

> **Folder rule (hard):** all work in the repo tree (`apps/ui/src/locopilot/`, `apps/ui/public/locopilot/`, `tools/locopilot-*`). Nothing under `_codex` except the result note. Follow AGENTS.md token rules. Physics stays deterministic; extend LP-01 tests, never loosen them.
> Source: owner playtest 14 Dec 13:57 ("graphics not engaging, looks gamey").

1. **Real terrain, not gamey**: build each route from real elevation data (Copernicus GLO-30 DEM, free) and real
   satellite colour for the far landscape (e.g. Sentinel-2 cloudless; log licence in docs/ASSETS.md), with PBR detail
   textures + scanned vegetation near the track. Kasara Ghat: the real Kasara–Igatpuri area (around 19.67 N 73.48 E),
   real ridges/valleys/tunnels. Add new **Mumbai–Ahmedabad high-speed line** (viaduct, standard gauge) for the bullet
   train and a straight **speed track** for 200 km/h runs. Cache the processed tiles in the repo assets, not online.
2. **Multi-track corridor**: 4–6 parallel tracks on plains/suburban sections (like Kalyan–Kasara), merging to 2 on the
   ghat; crossovers, platforms on every line, OHE gantries spanning all tracks.
3. **Traffic on other tracks**: local EMUs, goods trains, express trains, occasionally overtaking or passing in the
   opposite direction; a train ahead on his line makes his signals go yellow. Deterministic schedules.
4. **Signals and boards**: Indian multi-aspect colour-light signals (red / yellow / double yellow / green) with block
   logic, speed-limit boards, caution boards, whistle boards, gradient posts, kilometre stones, station name boards.
   His train obeys them: auto-drive follows; in lever mode Mimo warns and the guardian brakes before a red or overspeed.
Tests: block logic (red holds train, aspects step correctly), traffic never collides, all routes load, auto-drive
completes every route obeying every signal and limit.
