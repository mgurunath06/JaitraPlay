# T-013 — Jaitra Express: a 3D train game with learning stations

## Goal
A calm-but-exciting train game in Road & Rail Town, reusing T-012's renderer, control layer and audio.
It runs on rails, so it can never crash.

## Scope
1. 3D low-poly railway world on the GPU (60 fps at 1440p): stations, tunnels, bridges, a turntable, smoke and
   steam particles. Pick an engine and a colour; carriages are added as he plays.
2. Controls: speed with thumbs up / open palm (or ↑/↓); the whistle with mouth open (or W); **point left or right
   at a junction** to choose the track (or ←/→). Room mode: arms like pistons to go, both hands up to stop.
3. **Learning stations**: "stop at station B", "pick up 3 passengers" (count them boarding), "which station
   rhymes with cat?", colour signals (red/green). Content is tied to the weekly focus and the question bank.
   If the local or online question providers are available, use them for variety with the existing safety
   validation; otherwise use the offline bank.
4. Passengers wave when they see him (fun reaction to his gestures); Mimo is the guard who blows the whistle.
5. Stickers and unlocks shared with T-011 and T-012. Never losing, no timers.
6. Performance and latency targets as in T-012; report the measurements. Tests for junction choice,
   station logic, counting, and the keyboard fallback. All suites.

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
