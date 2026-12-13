# T-011 — Mimo's Island: new home, places, daily playlist, stickers (+ game health check)

## Goal
Replace the flat 12-tile hub with **Mimo's Island**, a living GPU-rendered home world for Jaitra (a young
early reader who loves cars and trains). It must feel premium, smooth and joyful at 2560×1440 on the RTX 3050,
and stay fully usable with mouse-only and tap-only play.

## Part A — Health check first (report in result note, then fix)
Play through every existing game and quiz headlessly (desk mode, 2560×1440 and 1920×1080). List bugs, dead
ends, layout problems, slow screens and anything confusing for a young child. Fix everything you can within
this card; list what remains.

## Part B — Island home (GPU)
1. Render the island with **three.js (WebGL2; use WebGPU if available and stable in Electron, else WebGL2)**:
   low-poly stylised 3D, soft lighting and shadows, gentle animated water, clouds, birds and a small train that
   circles the island (it foreshadows Road & Rail Town). Target a steady 60 fps at 2560×1440 with the camera
   worker running; adaptive quality (shadow resolution, pixel ratio) if fps drops. Measure and report.
2. **Seven places** as clickable landmarks with a hover glow, a name label and Mimo flying to them:
   - Word Woods (letters/sounds/reading): Sound Hunt, Letter Labels, Two-Letter Words, Build With Letter
     Cards, Read With Mimo
   - Number Garden (counting, shapes, time, patterns): Time with Mimo, counting quiz, shapes quiz
   - Puzzle Tower (memory, thinking): Memory Match, Picture Guess, Riddle & Discovery Garden
   - Story Nook (stories, listening): Mimo's Storybook, rhymes quiz
   - Move & Play Arena (gesture/room mode): Air Writing, Body Letters
   - Make Studio (creative): empty placeholder "coming soon" with a friendly animation
   - Road & Rail Town (cars and trains): entry for T-012 and T-013 (placeholder until they exist)
   The manners, animal-sounds and daily-routine quizzes go where they fit best; document the mapping.
3. Inside a place: large game cards with a picture, a name, Mimo reading the name aloud on hover/tap, and play
   icons — 🖱 desk, 🧍 room mode, ✋ gestures, 🎤 voice (only if enabled).
4. **"Today with Mimo"**: a daily playlist of 3 short activities from different places, biased to the grown-up
   weekly literacy focus and to what he hasn't played recently. One big "Play today's adventure" button.
5. **Sticker book**: earn a sticker per completed activity (gentle — no timers, no losing, no streak guilt).
   Occasional unlocks (new island decorations, a new car colour for T-012). Stored locally in SQLite via the core.
6. Performance and comfort: instant return to the island (keep the scene warm), no motion sickness (gentle
   camera moves, reduced-motion setting in grown-up Setup), and the volume cap respected for all sounds.
7. Assets: code-generated or **CC0 only** (e.g. Kenney.nl). Record every asset source and licence in
   docs/ASSETS.md. No copyrighted characters.
8. Tests: navigation map, playlist selection rules, sticker persistence, an fps benchmark harness (headless
   GPU if possible; otherwise report what was and was not measurable). All suites.
