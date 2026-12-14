# LP-11b loco-pilot-smooth-and-fix-looks

> **Resume:** LP-11 stopped at the Codex usage limit; its partial work is already committed (2fd6e46 on windows-migration). Continue from that state — check what is done, do not redo it.

> **Folder rule (hard):** repo tree only; nothing under `_codex` except the result note. AGENTS.md token rules.
> Runs without the sandbox: touch only the repo, `.tools\` and Electron temp/cache; close everything you start.

Answers to LP-10 questions: profile at the display's native resolution (it is 1920x1080 right now; target 60 avg and
1%-low >= 50 there, report 1440p too if it can be forced). What-if budget for 14 km routes: <= 1.5 s total, run
progressively in the worker during the arrival animation; the child must never wait.

1. **Stutter (1% lows 9–57 fps)**: find the cause with Chrome performance traces in Electron (shader compile on first
   view, texture/terrain tile uploads, GC from per-frame allocations, worker message bursts). Fix: precompile all
   materials (`renderer.compileAsync`) and pre-upload textures during the loading screen, stream terrain tiles off the
   main thread with a per-frame upload budget, zero per-frame allocations in the render/HUD loop, transfer physics
   frames as typed arrays. Target 1% low >= 50 on all 6 routes × 3 cameras. Report before/after table.
2. **Obvious look bugs from lp10 screenshots**: big gaps between Vande Bharat cars (must be a continuous set with
   gangway bellows, cars ~1 m apart); sleepers/ballast oversized (check broad gauge 1676 mm, sleeper spacing ~0.6 m);
   trees are blob spheres (use the Poly Haven scanned tree/bush models with LOD and impostors, real Indian mix:
   mango, neem, coconut on Konkan); one repeated rock texture on the ghat (vary with 3+ rock sets, triplanar, scale
   breakup); parallel tracks direction check.
3. Re-capture `lp11-<route>-<camera>.jpg` and update lp10.md numbers.
Tests: standard suite + all LP tests; add a perf regression test for zero allocations per frame in the loop.
