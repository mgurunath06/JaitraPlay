# T-015 — Playtest helper and gesture tuning lab

## Goal
Today's biggest unknown is live camera speed and how gestures work for a 4-year-old. Make that measurable in
one click, and collect tuning data during real play (numbers only, never images).

## Scope
1. **Setup → Camera check** (grown-up): a 30 s guided check. It shows and saves the camera fps, the worker
   fps per model (face, hands, Face Landmarker), GPU vs CPU, and p50/p95 gesture-to-reaction latency while the
   adult does thumbs up, palm, wheel, smile and mouth open. Pass/warn/fail with plain advice (lighting,
   distance, camera busy in another app).
2. **Tuning log**: during Road Trip, Express and gesture games, record per-event numbers only — gesture
   name, confidence, hold time, hand size in px, landmark visibility, blendshape values, false triggers
   (an event fired with no matching game action) and misses (assist had to step in) — in SQLite, with a
   7-day retention. No frames, crops or images, ever. A grown-up can view a summary and clear it.
3. **Export**: `deploy/windows/export-tuning.ps1` writes a compact JSON summary to `C:\Guru\Learning\_codex\outbox\tuning-summary.json`,
   so a later Codex card can re-tune thresholds from real data.
4. **Auto-tune helper**: a pure function that proposes new thresholds from a summary, with tests using
   synthetic child-like distributions (smaller hands, faster movement).
5. Tests and all suites. Follow the "TOP PRIORITY — designed for a 4-year-old" rules in docs/tasks/T-012-road-trip.md (no reading needed, Mimo speaks, big targets, instant feedback, never failing, keyboard/mouse fallback). Apply changes directly in the checkout. Use the existing GPU camera worker; run only the models a screen needs.
