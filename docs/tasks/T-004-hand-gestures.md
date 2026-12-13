# T-004 — Fast, reliable hand gestures on the GPU

## Context
Builds on T-003's GPU worker. Today gestures come only from body pose (raise hand, both hands, wave).
At desk distance the hands are clearly visible, so add proper hand gestures.

## Scope
1. Add the MediaPipe **Gesture Recognizer** (hand landmarks plus built-in gestures) to the T-003 worker
   with `delegate: "GPU"` and a CPU fallback, for up to 2 hands.
2. Gestures: thumbs up, thumbs down, open palm, closed fist, pointing up, victory, I-love-you, and
   **finger count 0–5** (from landmarks), plus the existing raise hand, both hands and wave. In room mode,
   keep the pose-based ones.
3. Stability: a gesture fires only after it has been held for about 250 ms (configurable), with a cooldown
   per gesture and left/right handedness. Attribute a gesture to the recognised person (T-003 track) when
   hands and face clearly belong together; otherwise attribute it to nobody.
4. Expose a typed `jaitra:gesture` event (name, hand, person, confidence, timestamp) that games can use.
   Show the current gesture in the overlay and the debug HUD.
5. Performance: face detection and hands share one frame and one worker. Keep ≥20 fps in desk mode with
   both running, and gesture latency p95 ≤300 ms from hold start to event. Report actual numbers using the
   T-003 benchmark harness.
6. Tests: finger counting from landmark fixtures, the debounce/cooldown state machine, and the event
   contract. All suites.

## Out of scope
New games that use gestures (later card).

## Result note extras
Per-gesture accuracy on any fixtures or recordings available, fps and latency numbers, and the 2-minute
manual check for the owner.
