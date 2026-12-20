# LP-18 - Loco Pilot: faster acceleration, sense of speed, varied engine sound, time of day + weather, effective horn

Owner playtest feedback (16 & 20 Dec 2026). Build on the live PC, no sandbox, per AGENTS.md.
Free assets only (CC0 / CC-BY, credit in ASSETS.md). Frame-rate rule from AGENTS.md applies to every part
(native 1920x1080, avg >= 57 fps, 1% low >= 54, route visible <= 3 s), measured in the real Electron app in
Cockpit and Chase, before and after.

Code: `apps/ui/src/locopilot/` ; assets `apps/ui/public/locopilot/`.

IMPORTANT (git): Do NOT run any git command (no add/commit/checkout/push). Leave ALL changes uncommitted; the operator commits.
IMPORTANT (live app): If Jaitra is actively playing (Core on 127.0.0.1:8765 shows an active session or input in the
last 2 minutes), do the code, unit tests and `npm run build` now, but DEFER launching the live app, the live fps
measurement and any relaunch until the game is idle. State clearly in the result what was verified live vs deferred.

## 1. Acceleration  (owner, 20 Dec: 0-100 km/h currently takes MORE THAN 15 s - too slow, must feel much faster)
Keep the physics real (LP-01 tests must still pass). What-if always uses the real, non-boosted values.
- Report the current notch 0->8 ramp (must be <= 1.5 s, no hidden smoothing) and the current measured 0-60 and
  0-100 km/h for WAP-7 + 12 LHB coaches on Plains, and for VB16.
- "Kid boost" tuning value in ONE config file, default ON in Auto-drive and Easy; multiplies tractive effort and
  power (start 2.0, tune up to ~3.0 as needed), excluded from What-if so the lessons stay honest.
  Targets WITH Kid boost, WAP-7 + 12 coaches on Plains: 0-60 km/h <= 7 s and 0-100 km/h <= 13 s; VB16 clearly
  snappier. Tune to hit these and report the actual measured times.
- Start feel: small forward lurch of the cab camera + a coupler clunk-clunk-clunk ripple down the rake on start.

## 2. Varied engine sound  (owner, 20 Dec)
Each engine must sound clearly different, and the sound must change with what the train is doing.
- Distinct, recognisable loops per engine: WAP-7 electric whine, WDP-4D EMD diesel throb, VB16 EMU hum (and the
  LP-20 steam chuff + whistle and coal freight when those land - keep the sound system able to add engines).
- Sound varies continuously: rail-joint clack rate tied to speed (joint every ~13 m), motor/engine pitch and
  volume rise with throttle notch and speed, wind roar rises with speed, audible idle-vs-load difference.
- All within the app volume cap; mixes under the horn ducking in section 5.

## 3. Time of day + weather
- Time of day: continuous sun/moon cycle on one game clock. Default one full day = 8 min driving, random start
  time (or picker value). Sun position, sky colour, fog colour, shadow direction, light intensity, stars at night,
  headlight + cab + signal + station lights come on at dusk automatically. Blend 4 presets (dawn/day/dusk/night)
  on the existing HDR sky.
- Weather: Clear, Cloudy, Rain (monsoon), Fog (ghats). Rain = instanced GPU streaks, wet darkened rail shine,
  cab wipers, rain sound; physics mu drops to the wet value (LP-04) so wheel slip can happen. Fog = height fog,
  lower visibility, visible headlight beams. Weather changes gradually (60-90 s) during a run; "Surprise me" default.
- Picker: two picture buttons on the route postcard screen: Sun/Moon (Day, Night, Changing) and Weather
  (Sun, Clouds, Rain, Fog, Surprise). Default Changing + Surprise. Icons only, Mimo says the name.
- Mimo one line per change: "It is getting dark, lights on!" / "Rain! Careful, the rails are slippery."

## 4. Feeling of speed  (each behind a quality flag so adaptive quality can drop it)
- Camera FOV kick: FOV widens with speed (cockpit 60->72, chase 55->68, eased).
- Camera shake/sway: subtle cab sway and rail-joint bumps, frequency rising with speed (bump every 13 m);
  small amplitude, never nauseating.
- Motion blur on near objects only (track, sleepers, near grass) above 60 km/h.
- Near-track detail density: sleepers, ballast, OHE masts (~60 m on electrified routes), km posts, fence posts,
  bushes close to the line present and flashing past - the biggest speed cue.
- Faint speed-line streaks at screen edges above 100 km/h (not cartoonish).
- Sound cues as in section 2.
- Big speed number + needle pulse at 50/100/150 km/h; Mimo cheers once at each.
- Chase camera closer and lower to the rails by default.

## 5. Horn  ("not effective" = too weak and nothing happens)
- Sound: real two-tone Indian loco horn (free CC0/CC-BY sample), louder vs other sounds (duck engine and music
  ~50% while it plays, still under the app volume cap). Press-and-hold = sounds as long as held; short tap = one
  short blast. Latency < 50 ms from tap to sound (preload and reuse the audio buffer). Report measured latency.
- Big horn button, always visible, bottom-right, sound-wave animation while sounding; keyboard H also works.
- World reacts within ~150 m ahead: birds fly off the wires, cows/goats walk away, people on platforms and at
  level crossings turn and wave, the gate man waves his flag, echo in tunnels and ghat valleys. Mimo praises a
  horn before a level crossing or tunnel ("Good honk!").
- Whistle board (W/L sign) before level crossings and tunnels; the horn button glows near one.

## Done when
- LP-01 physics tests pass; What-if uses real (non-boosted) values. Core/UI/ruff/mypy/build pass, or pre-existing
  failures recorded honestly.
- Report: 0-60 / 0-100 times (real and Kid boost) per engine, horn latency, fps avg and 1%-low before/after in
  Cockpit + Chase at day, night and rain. Mark each as verified live or deferred.
- 4 screenshots (dawn, day, dusk/night, rain) under `docs/tasks/LP-18-results/`.
- Do NOT relaunch the live app if Jaitra is using it.
- Leave changes uncommitted (operator commits). Write the result note to
  C:\Guru\Learning\_codex\outbox\LP-18.result.md in the exact AGENTS.md format.
