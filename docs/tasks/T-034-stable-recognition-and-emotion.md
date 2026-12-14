# T-034 stable-recognition-and-emotion

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token rules.
> Never delete/overwrite face data, embeddings, anchors or backups; additive changes only, with a backup first.

Owner, 14 Dec 20:16: "Camera recognition is still jittery. At least Jaitra must be recognised accurately whether he is
showing thumbs up, waving or smiling — also recognise his emotion."

## 1. Rock-steady identity (Jaitra first)
- Identity belongs to a **tracked person**, not to single frames: keep a per-track identity with temporal voting
  (e.g. weighted over the last ~1–2 s of embeddings) and hysteresis — confirm Jaitra after a few agreeing frames,
  and only drop/switch after sustained disagreement (several seconds), never on one bad frame.
- Keep the label through occlusions and expressions: hand over face, thumbs up near face, waving, big smile, mouth
  open, head turned, looking down. Bridge with body tracking (pose/track continuity + simple appearance cue such as
  clothing colour histogram) while the face is not usable; skip low-quality face crops (blur, too small, extreme yaw)
  instead of letting them vote.
- Use the face album (T-020) so Jaitra's enrolled set covers expressions (smiling, mouth open, side views); add
  expression-diverse samples only under the existing safety rules (track continuity, quarantine, anchors kept).
- UI: the box label must not flicker. Show "Jaitra" steadily; show "Checking…" only before first confirmation.
- Measure on recorded/synthetic sequences with gestures and expressions: label flips per minute (target 0 for a
  continuous Jaitra track), time to first confirm (< 1 s), false accept of other enrolled people (0 in tests).

## 2. Emotion
- Estimate Jaitra's emotion locally from Face Landmarker blendshapes (already on GPU): happy, sad, surprised,
  angry/upset, sleepy/tired, neutral — smoothed over ~1 s, with a confidence; nothing stored except a daily summary
  count (no images, no raw frames).
- Show it in Setup → Camera check, and let Mimo react gently in games (e.g. big smile → cheer; looks upset/tired →
  "Shall we take a break?"). Never punish or comment negatively.
- Tests for the mapping, smoothing and privacy (nothing persisted beyond counts).

## 3. Report
Before/after flip rate and confirm time, what was verified on live camera vs synthetic. If a live check needs the
owner, list the exact 3-step test for him (stand, smile, thumbs up, wave, cover face briefly).

> **Live testing required:** this card runs without the sandbox. Verify on the real EMEET camera and live Core — **nobody will be in front of the PC tonight**. So: (a) live-verify the pipeline end to end on the real camera with the empty room (no false 'Jaitra', no flicker, GPU path, latency); (b) test identity stability on real material that already exists: the enrolled aligned crops and photo-import/album images (read-only), animated into sequences with expression/occlusion/pose/blur augmentations; (c) leave a one-command live test `.tools\livecheck` + the 3-step owner script for tomorrow. Report live vs simulated clearly.

## 4. Owner addition (20:22): robust for everyone, learns during use, proper first-time training
- **Everyone enrolled, not just Jaitra**: same track-level voting/hysteresis for every person; open-set rejection so
  strangers stay "Unknown" (never forced onto the nearest family member).
- **Guided enrollment (elaborate is fine, accuracy first)**: Setup → Remember people → "Teach Mimo my face" wizard,
  ~1–2 min per person, Mimo voice-guided for a 4-year-old and adults: look straight, turn left/right, look up/down,
  smile, open mouth, thumbs up near face, wave, step back (desk + room distance), with/without glasses/cap if relevant.
  Live quality gate per sample (sharpness, size, pose, lighting); progress ring; rejects bad shots; stores aligned
  crops + embeddings (model-proof, as in T-020b); backup before writing. Also offer "add from photos" for extra variety.
- **Per-person calibration**: after enrollment compute each person's own match threshold from their samples vs others
  (genuine vs impostor distances); report estimated false-accept / false-reject per person in Setup.
- **Keeps learning while he plays**: extend the T-020 face album to all people — add high-quality, high-confidence,
  track-continuous samples across expressions/angles/lighting/days, cap per person, diversity-based selection,
  quarantine anything near another person, anchors never removed, periodic re-calibration, one-click rollback.
- **Accuracy evaluation**: held-out per-person test set (from enrollment + album), report verification accuracy,
  flip rate and confirm time before/after in the result and in Setup → Remember people → Accuracy.

## 5. Owner addition (20:23): dead simple for the user — the code does the smart work
- Default experience needs **zero setup steps from the family**: recognition just works and improves on its own.
  No thresholds, sliders, model names, "embeddings", "quarantine" or percentages on normal screens (keep those only
  under an Advanced/grown-up view).
- Enrollment = **one button**: "Teach Mimo who this is" → Mimo guides with voice and pictures, auto-captures only
  when the shot is good (no "capture" button), auto-finishes when it has enough variety, then just asks the name
  (pick a relation from pictures). If someone new keeps appearing, Mimo gently offers: "Who is this? Want to teach me?"
  (grown-up confirms).
- Self-healing: if accuracy drops (new haircut, glasses, lighting), the system notices from its own confidence and
  quietly collects fresh samples, or asks a grown-up once with one tap. Wrong name? One tap "That's not me" fixes it
  and teaches the system.
- Status in plain words with icons only: "I know Jaitra ✅", "Still learning Mother's face 🙂", "Camera is off".
- Everything automatic must still respect the safety rules in sections 1–4.
