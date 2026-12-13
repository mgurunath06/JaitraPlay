# T-002 — Accurate GPU face recognition in the core

## Context
Owner's direction: face recognition must be user-friendly, accurate and fast, even if it takes more work.
Today the UI runs face-api on the tfjs **CPU** backend at 1280 px with a 200 ms sleep, so it is slow and
jittery, and identity flickers. This card moves "who is this?" to the Python core on the RTX 3050.
T-003 (app pipeline and UX) builds on this API. First, copy `C:\Guru\Learning\_codex\AGENTS.md` over the
repo's `AGENTS.md` (the rules changed: the runner now does all git writes).

## Scope
1. **Engine:** ArcFace-class face embedding with ONNX Runtime. Provider order: CUDA, then DirectML, then
   CPU; log and expose the active provider. Reuse `deploy/face_eval` work (buffalo_l / arcface.py) where
   sensible. Put model files under `.local/models` (git-ignored), with a download/verify script that pins
   SHA-256. Record each model's licence in `docs/MODELS.md` (buffalo_l is non-commercial; flag it).
2. **API (loopback only, existing style and validation):**
   - `POST /api/v1/identity/embed`: one or more aligned face crops (112×112 JPEG, base64, bounded size)
     → per crop: best match name or null, similarity, and provider. Crops are processed in memory and
     never written to disk.
   - Enrollment: `POST /api/v1/identity/people/{id}/enroll` takes 5–10 crops and stores **embeddings
     only** (no images) in the existing people store, replacing face-api descriptors. Keep a migration
     path: an old face-api profile is detected, and the UI is told re-enrollment is needed.
   - Thresholds: accept and reject with a margin (best vs second best), configurable in `config.yaml`.
3. **Performance:** load the model once at core start, warm it up, and batch crops. Target ≤15 ms per crop
   on CUDA/DirectML and report the CPU fallback time. Core stays below-normal priority, and the GPU
   session is released after 10 min with no requests (re-created on demand).
4. **Accuracy check:** use `deploy/face_eval` tooling on any labelled clips present. If there are none,
   build a synthetic self-test (same face vs different faces from a small public test set, or augmented
   crops) and report true-accept / false-accept at the chosen threshold.
5. **Tests:** unit tests for crop validation, provider fallback (mocked), threshold/margin logic, the
   no-images-on-disk guarantee, and profile migration. All suites from AGENTS.md.

## Out of scope
UI changes (T-003), gestures (T-004).

## Result note extras
Active provider, measured ms per crop (GPU and CPU), accuracy numbers, and API shapes in one line each.
