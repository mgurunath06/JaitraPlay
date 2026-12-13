# T-018a2 — Road Trip + Jaitra Express overhaul: no tired arms, real speed, AAA-feel graphics, constant fun

## Owner's live playtest feedback (Jaitra, 4, played both games today)
1. The train has no speedometer. Car and train both need one.
2. They must be able to go up to **220 km/h**, with a clear way to accelerate.
3. **His hand hurts from holding it up.** Hands must only be needed to *change state* (start, speed up,
   slow down, stop, change lane), never held up continuously.
4. He needs a way to **change lanes**.
5. Graphics can improve drastically. Add many more interactions (horn and more) so he is engaged all the
   time. "Think like one of the top 10 game developers in the world."

Read docs/tasks/T-012-road-trip.md and T-013 first (including the 4-year-old rules); this card overrides
anything that conflicts. Reuse the existing renderer, camera worker and tuning log.

## A. Controls: gesture = event, not hold (fixes the sore arm)
- **Cruise control is always on.** The vehicle keeps its current speed with hands down. Losing hand tracking
  **never slows or stops** the vehicle any more (replace the old "slow down if tracking is lost" rule); Mimo
  only nudges if a gate or red light needs an action.
- One-shot gestures (fire once, about 300 ms hold, then hands can drop):
  | Gesture | Effect |
  |---|---|
  | Thumbs up (flash it) | Start, or **speed up one step** (+20 km/h); flash again for more |
  | Both fists pushed forward ("pump") | Bigger boost (+40) |
  | Big smile | **NITRO** burst to the top of the current gear, with flames and whoosh |
  | Open palm | Smooth stop (brake to 0), with a brake-light glow |
  | Point left / point right (one flick) | **Change lane** left or right (car); choose the track at the next junction (train) |
  | Head tilt left/right (no hands!) | Also changes lane, a hands-free alternative |
  | Mouth open | Horn (car) / whistle (train) |
  | Wave | Wave to people and animals, who wave back; wipers in rain |
  | Clap (two hands together) | Lights on/off, or a party horn tune |
- The steering wheel becomes **optional** ("Big kid" mode); default is auto-steer along the lane plus lane
  changes.
- Keyboard and mouse: ↑/↓ speed steps, ←/→ lanes, Space nitro, H horn, plus big on-screen tap buttons for
  every action (horn, lane ←/→, go, stop, nitro). Show a small gesture legend with animated hand icons.
- Re-tune every gesture threshold for a child (smaller hands, quick flicks), with debounce and cooldowns.
  Log to the tuning log.

## B. Speed and dashboard
- Top speed **220 km/h** for car and train, through gears/steps with a smooth acceleration curve; the world
  must *feel* faster as speed rises (FOV widening, speed lines, motion blur, camera shake, wind and engine
  pitch, a sonic "whoosh" past objects). Speed stays safe and controllable thanks to auto-steer.
- **Big animated speedometer in both games**: an analog dial with a sweeping needle plus large digital
  numbers, a gear indicator, a nitro gauge and a fuel gauge. Mimo calls out milestones ("100!", "150!",
  "two hundred and twenty — top speed!"), turning speed into number learning.
- Train: three trains to unlock — a classic steam engine, a modern Indian-style semi-high-speed electric
  express and a sleek bullet train (original designs, no real brand names/logos); the speedometer is styled
  per train.

## C. Lanes and road/rail layout
- Car: a 3-lane highway plus town roads. Lane changes are animated with the indicator light blinking and a
  "tick-tock" sound. Slow cars, buses and trucks to **overtake** (lane change to pass, cheer), coins and
  stars in lanes, boost pads, jump ramps (big air, safe landing), a toll gate (count coins to open), a petrol
  pump (refuel by counting), a car wash, a tunnel with echoing horn, a bridge over a river with boats that
  honk back.
- Train: double track with crossovers. The train switches track by pointing; it races and waves past another
  train on the parallel track; stations, level crossings with cars waiting (they honk when he whistles),
  tunnels, a viaduct, a high-speed straight to hit 220.

## D. Engagement loop (every 15–20 s something happens)
- Short missions shown as big picture icons and spoken by Mimo: "Overtake 3 buses", "Reach 200!",
  "Collect 5 stars", "Honk at the cows", "Stop at the red light", "Pick up 4 passengers". Finishing gives
  a sticker or unlock (new car, paint, horn sound, train).
- Living world: animals, people, birds, kites, hot-air balloons, fireworks at night, rain or rainbow
  weather changes, day→sunset→night drive.
- Fun horns to unlock (classic, musical, animal, train-style); headlights, hazard lights and a party-lights
  mode.
- Co-driver Mimo: reacts to everything (cheers at overtakes, laughs at horn spam, "wow, so fast!"), never
  scolds.
- Session wind-down still applies (grown-up limit); the end is a parking or station-arrival celebration.

## E. Graphics overhaul (target: looks like a polished modern kids' racing game)
- three.js with physically based materials, an HDR environment map (CC0 sky HDRIs, e.g. Poly Haven), soft
  real-time shadows, post-processing (bloom, tone mapping, subtle SSAO, vignette, motion blur at speed),
  glossy car paint with reflections, spinning wheels, suspension bounce, brake/headlight glow, dust/spark/
  water particles, instanced trees/grass/buildings for density, procedural terrain with hills, a river and
  a city skyline, dynamic time of day.
- Higher-quality vehicle models: CC0 sources such as Quaternius or Kenney (record in docs/ASSETS.md), or
  well-made code-generated stylised models. No real brands or characters.
- Performance: 60 fps at 2560×1440 on the RTX 3050 with the camera worker running; adaptive quality
  (shadow map size, post-FX, render scale) if fps drops. Report measured fps per game.

## F. Tests and report
- Tests: the gesture event state machine (no continuous hold needed; a tracking loss keeps cruise), the speed
  model to 220 with steps/nitro, the lane-change logic, mission completion, and the keyboard/tap fallbacks.
  All suites.
- Result note: the exact new control list (as the owner will explain it to a 4-year-old), fps numbers,
  and an 8-point playtest checklist.
