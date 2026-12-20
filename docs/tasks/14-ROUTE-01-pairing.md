# ROUTE-01 - Each train runs only on routes that suit it (+ two new Maglev corridors)

Owner (20 Dec): not every train on every route. Pick realistic Indian pairings. The route picker shows only the
routes allowed for the chosen engine (picture cards, Mimo says the name); if a saved/previous choice is no longer
allowed, fall back to that engine's first route. What-if comparisons only offer engines allowed on that route.
Put the pairing table in ONE data file (`apps/ui/src/locopilot/data.ts` or a new `routes-by-engine.ts`) so the
owner can edit it.

Pairing (map onto the existing route ids; list the final table in the result note):
- Steam (heritage): scenic mountain routes only - Kasara ghat, Konkan, and the new Nilgiri route from ROUTE-02
  once it exists.
- Coal freight (WAG-9 + BOXN): mountain/ghat freight routes - Kasara ghat (with bankers), Konkan, and the new
  Araku valley route from ROUTE-02 once it exists.
- Maglev: ONLY dedicated maglev guideways - Chennai -> Rameswaram (Pamban) -> Kanyakumari (exists), plus NEW
  Mumbai -> Delhi (long fast corridor: Mumbai coast, Gujarat plains, Aravalli hills, Delhi skyline; ~4 compressed
  legs like LP-21, top speed sections) and NEW Chennai -> Bangalore (Eastern Ghats climb, Bangalore plateau, 2 legs).
  Maglev never appears on ordinary rail routes.
- Vande Bharat, WAP-7 + LHB, WDP-4D: the ordinary rail routes (plains, HSR/speed track, desert, coastal, Chennai
  suburban, island etc.) - WDP-4D also on non-electrified routes; electric locos only where there is OHE.
New maglev corridors: original procedural/CC0 assets only, reuse the LP-21 guideway/station kit, Indian landmarks as
simple original silhouettes (no logos). Tests: pairing table validity (every engine has >= 2 routes, every route
>= 1 engine), picker filtering, fallback, What-if filtering, both new corridors load and complete in auto-drive (sim).
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

