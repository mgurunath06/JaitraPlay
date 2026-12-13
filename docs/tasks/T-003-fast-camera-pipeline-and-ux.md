# T-003 — Fast, smooth camera pipeline and friendly recognition UX

## Context
Builds on T-002 (core GPU recognition API). Owner's complaints: the Jaitra setup page is slow; even after
enrolling, it keeps asking to recognise him again (face capture and "Is it you, Jaitra?"); there is no
simple view of who is seen. Required: once recognised, show a rectangle with the name on screen, and never
show the face-capture flow again unless a grown-up asks.

## Scope
1. **GPU detection worker:** move camera processing off the UI thread into a Web Worker using MediaPipe
   Tasks Vision with `delegate: "GPU"` (CPU fallback; show which one is active). Use the Face Detector
   (or Face Landmarker if alignment needs it) every frame. Drive it with `requestVideoFrameCallback`,
   keep one frame in flight, and remove the fixed 200 ms sleep. Desk mode processes at 640 px; room mode
   keeps a higher resolution. Remove the forced tfjs `"cpu"` backend and face-api from the live path
   (keep it only if the T-002 migration needs it).
2. **Tracking and smoothing:** IoU-based track IDs, and a One Euro filter on box and landmark positions.
   Recognition runs per track via the T-002 API at about 2–4 Hz (immediately for a new track), not every
   frame.
3. **Sticky identity:** a track becomes "Jaitra" after 2 agreeing results within 1 s. It keeps the name
   through brief misses and drops it only after about 1.5 s of disagreement or loss. No reset to zero on
   a single miss. Unknown faces are labelled "Unknown".
4. **Overlay:** a canvas over the mirrored preview that draws a smooth rounded rectangle per face with a
   name label (Jaitra in green, Unknown in grey) and an optional confidence. The same component is used
   in Setup → Remember Jaitra and in Camera view.
5. **Enroll once:** after a profile is saved, opening Remember Jaitra shows the live overlay view, not
   capture prompts. Capture screens appear only via a grown-up "Enroll again" button. Remove the automatic
   "Is it you, Jaitra?" re-prompt and hand-raise fallback; if unsure, show "Unknown". Make enrollment
   itself simpler at desk distance: guided capture of 5–8 views with auto-capture when the face is steady,
   centred and large enough, and a progress ring.
6. **Fast open:** pre-load and warm the worker and models at app start (in the background, low priority),
   so the setup page opens instantly. Release the camera when panels close, as today.
7. **Debug HUD** (toggle in grown-up Setup): fps, ms per stage (detect, track, recognise round trip),
   GPU/CPU per model, and box jitter in px.
8. **Measure on the PC:** add a headless benchmark that replays recorded or synthetic frames through the
   worker logic. Targets: processing ≥20 fps in desk mode; identity label changes 0 times over a 60 s
   still sequence; box jitter ≤3 px when still; recognition round trip p95 ≤80 ms. Report actual numbers.
9. **Tests:** tracker, filter, sticky-identity state machine, and enroll-once flow (UI tests). All suites.

## Out of scope
Hand gestures (T-004). Privacy rules stay: no frames or photos saved; crops go only to the loopback core.

## Result note extras
Benchmark numbers against each target, and what the owner should look at in a 2-minute manual check.
