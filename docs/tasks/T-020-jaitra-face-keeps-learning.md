# T-020 — Jaitra's face keeps learning while he plays (self-learning face album)

## Owner request (20:39)
"Jaitra sits in front of the game the whole time. You will see all kinds of faces of him, all expressions,
all sides of his face. Use that to learn his face better so it can recognise him from anywhere."

## Goal
After the one-time enrollment (T-018a), the app quietly collects good, *varied* views of Jaitra during
normal play (angles, expressions, lighting, distance) and adds them to his profile, so recognition keeps
improving with no extra effort from the owner. It must never learn the wrong person by mistake.
Everything stays on the PC (embeddings + small thumbnails in %LOCALAPPDATA%\JaitraPlay), nothing uploaded.
Works for any enrolled person; switched ON by default only for the main player (Jaitra).

## Scope
1. **Who is safe to learn from (the core rule).** A crop may be added only when all of these hold:
   - Its track was **strongly accepted as Jaitra** (similarity ≥ accept threshold + margin, for ≥ 1 s) earlier
     in the *same continuous track*. Identity is carried along the track, which is how new side views and
     expressions get learned even when that view alone scores lower.
   - The track never swapped: IoU continuity each frame, no other face overlapping or crossing it, and the
     track was never lost in between. If two faces are in view, only learn when they stay clearly apart.
   - The crop's own similarity is still above a lower "floor" (set from leave-one-out stats, not a guess),
     and it does **not** match any other enrolled person better than Jaitra.
   - Quality gates: face ≥ 64 px, not blurred (Laplacian variance), landmarks confident, eyes/nose visible
     enough for alignment, not heavily occluded by hand/toy.
2. **Learn variety, not repeats.** Bin each candidate by yaw (5 bins, roughly −75…+75°), pitch (3),
   expression from Face Landmarker blendshapes (neutral, smile/laugh, mouth open, eyes closed/squint,
   frown/cry, tongue/puffed cheeks), lighting (dark/normal/bright) and distance (desk/room).
   Keep up to ~6 per bin and ~400 total; add a crop only if its bin is under-filled or it is more diverse
   (lower similarity to the bin's existing samples) and better quality than the worst one there.
   Rate-limit to at most a few saves per minute so play is never slowed (GPU work stays off the frame loop).
3. **Quarantine before trust.** New samples go into "pending". Promote to "trusted" only after they are
   consistent with the trusted set (leave-one-out) and have been seen across at least 2 separate play
   sessions or 10 minutes. Pending samples help only as a weak tie-breaker, never on their own.
   A nightly/idle check re-scores everything and drops outliers. The original enrollment crops are
   "anchors": they are never removed and always define the identity.
4. **Matching update.** Recognise against the per-bin gallery (best-match of the closest pose/expression bin
   plus the anchor template), so a side view is compared with side views. Keep the margin rule against other
   people. Per-person thresholds recalibrate automatically as the album grows (numbers to the tuning log).
   Growing up: slowly favour recent trusted samples; anchors stay.
5. **Short "lost face" bridge (session only).** When Jaitra turns away or bends over a toy, keep his identity
   for that track for a few seconds using track continuity plus a simple clothing/colour appearance cue
   learned in *this* session only (discarded when the app closes). Never use the body cue to add face samples
   or to name a new track on its own.
6. **Grown-up controls (Setup → Remember people → Jaitra → Face album):**
   - A grid of thumbnails grouped by angle and expression, with a coverage map showing which views are still
     thin ("needs more left-side views", in pictures).
   - Tap a thumbnail → "Not Jaitra" removes it (and re-checks anything learned near it).
   - Toggles: Keep learning ON/OFF, Pause for today; buttons: Undo today's learning, Reset to enrollment only.
   - Storage: aligned 112 px thumbnails + embeddings only, no full frames, no video. "Delete all photos" keeps
     embeddings working.
7. **Tests:** track-swap rejection, two-faces-in-view, other-person-better-match rejection, quality gates,
   bin capacity and diversity replacement, quarantine promotion, outlier removal, anchors never removed,
   undo/reset, "Not Jaitra" removal, matching against bins, recalibration, session body cue discarded on exit.
   Include a synthetic replay test: a sequence where a second child enters and the tracks cross must add
   zero samples to Jaitra. All suites, ruff, mypy, build.
8. **Measure:** with recorded or synthetic embeddings, report recognition rate by yaw bin and expression
   before vs after learning, and the false-accept rate on other people (must not increase).
9. **Result note:** in plain words — how it learns, how the owner checks the album and removes a wrong photo,
   and the before/after numbers. Note anything unverified on the live camera.

## Constraints
- Run fully on the PC. No network. Keep the frame loop at 60 fps; learning work runs at low priority.
- If %LOCALAPPDATA% is not writable in the sandbox, test against a temp data dir and say so; the code must
  use the real path in production.
- Never add a sample to anyone because of the body/clothing cue alone.
