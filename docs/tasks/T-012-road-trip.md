# T-012 — Mimo's Road Trip: a 3D driving game controlled by gestures and face

## Goal
Jaitra loves cars and driving fast. Build a joyful 3D driving game in Road & Rail Town that he controls with
his hands and face (desk mode), his body (room mode), or the keyboard/mouse. Never scary: no crashes, no
losing, no timers.

## Rendering (GPU)
- three.js (same renderer stack as T-011), low-poly stylised 3D world: winding roads, hills, bridges,
  tunnels, a town, a countryside and a seaside; day/sunset lighting; particles (dust, sparkles); a big
  friendly dashboard with a speedometer showing the number. 60 fps at 2560×1440 alongside the camera worker;
  adaptive quality. Car models: code-generated or CC0 (record in docs/ASSETS.md). He picks a car and colour;
  stickers from T-011 can unlock colours.
- Engine, horn and music are synthesised with Web Audio (pitch follows speed) and respect the volume cap.

## Controls (all smoothed with One Euro filters, with a dead zone; neutral learned in a 5 s "hold your wheel" calibration)
| Action | Desk | Room mode | Keyboard/mouse |
|---|---|---|---|
| Steer | **Air steering wheel**: two hands (any pose); the angle of the line between the hand centres = wheel angle | lean the shoulders left/right (pose) | ←/→ or mouse x |
| Steer (alternative, Setup choice) | head roll/yaw from Face Landmarker | — | — |
| Accelerate | thumbs up (either hand) or both hands forward | run on the spot | ↑ |
| Turbo | big smile (`mouthSmile` blendshapes) for 2 s, with a cooldown | jump | Space |
| Brake | open palm | both hands up | ↓ |
| Horn | mouth wide open (`jawOpen`), "beep beep!" | same | H |
| Headlights (tunnels) | both eyes closed ~0.5 s (`eyeBlink`) | — | L |
- Add the MediaPipe **Face Landmarker with blendshapes and the facial transformation matrix** (GPU delegate,
  CPU fallback) to the existing camera worker, sharing the frame with the face detector and gesture recognizer.
  Run only the models a screen needs.
- Show a small live "controls" panel with hand and face indicators so he sees that the car follows him.
- Gesture-to-car latency target: p95 ≤ 100 ms. Measure camera fps with the game running (target ≥ 25) and
  the game fps (target 60). Report the numbers.

## Gameplay and learning
- Tracks: Town Loop (traffic lights), Hill Run (bridges, tunnels), Seaside Sprint. Each run is about 3 minutes.
- **Traffic lights**: stop on red (palm), go on green (thumbs up) — Mimo cheers.
- **Letter and number gates**: drive through the gate Mimo asks for ("find B", "drive through 3"), tied to the
  weekly focus; a wrong gate just makes a silly honk and he tries again.
- **Collectables**: fuel cans to count aloud ("you got 7!"), stars and stickers.
- **Bumps bounce, never crash**; leaving the road gently steers him back. Speed is exciting, with a speed-lines
  effect and a camera shake at turbo (respect the reduced-motion setting).
- Mimo voice lines for encouragement (Windows voice from T-007).

## Privacy
Camera frames are processed live in the worker; nothing is recorded or saved.

## Tests
Steering-angle maths from landmark fixtures, blendshape thresholds/debounce, keyboard fallback, the gate/letter
logic, lap and sticker events, and a headless performance harness. All suites.

## TOP PRIORITY — designed for a 4-year-old (overrides anything above that conflicts)
Jaitra is 4 and cannot read yet. It must be instantly understandable, joyful and impossible to fail.
1. **No reading needed**: every instruction is spoken by Mimo plus big pictures and animated hand demos.
   No text menus; at most a few big words as labels. Buttons ≥120 px; whole cars and colours are tappable.
2. **Start playing in 10 seconds**: one big "GO!" from Road & Rail Town; skip set-up screens. Car or engine
   and colour choice is one tap on big 3D models.
3. **Very few controls by default ("Easy")**: thumbs up = go, open palm = stop, the steering wheel = steer,
   with **strong steering assist** (the vehicle follows the road gently; his steering nudges it and switches
   lanes). Smile-turbo and mouth-horn are fun bonus surprises, not required. Make headlights automatic
   (drop the eye-blink control). Offer "Big kid" mode in grown-up Setup with full controls and less assist.
4. **Learn the gestures as a game**: before the first drive, Mimo shows each gesture with an animated hand
   and says "show me a thumbs up!", and cheers when he does it. Calibration is "hold the wheel like Mimo".
5. **Instant, juicy feedback**: every gesture gets a visible and audible reaction within 100 ms (a wheel icon
   turns, the engine revs, sparkles). Exaggerate the sense of speed (FOV widening, speed lines, whoosh, wind)
   while the real pace stays easy to control.
6. **Constant delight**: animals that wave or moo by the road, rainbows, a jump ramp, a car wash, balloons,
   a tunnel with echoing honks, and the passengers or animals react to his horn. A surprise every ~20 s.
7. **His car**: a number plate that says JAITRA, Mimo cheering his name, and his chosen colour remembered.
8. **Short, natural sessions**: runs of 2–3 minutes that end with a celebration and "park the car" or
   "train arrives home". The grown-up sets a session limit (default 15 min) with a gentle wind-down by Mimo.
9. **Learning is light and positive**: at most one letter, number or colour moment per minute. A wrong choice
   gives a silly honk and a friendly retry — never a fail, score loss or sad sound.
10. **Comfort and safety**: no flashing faster than 3 Hz, a reduced-motion option, the volume cap, no
    frightening sounds, and the camera indicator visible while the camera is in use.
11. **Robust for small hands and faces**: tune thresholds for a 4-year-old (smaller hands, faster movements,
    partial hands in frame). If tracking is lost, the vehicle slows gently and Mimo says "show me your hands!"
    The keyboard and mouse always work.
12. **Owner playtest checklist** in the result note: 6–8 observable things to watch for when Jaitra plays
    (e.g. starts without help, smiles or laughs, steers through a gate, asks to play again).
