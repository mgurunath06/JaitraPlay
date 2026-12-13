# T-017 — Make Studio: Colouring Book and Music Pads

Follow the "TOP PRIORITY — designed for a 4-year-old" rules in docs/tasks/T-012-road-trip.md (no reading needed, Mimo speaks, big targets, instant feedback, never failing, keyboard/mouse fallback). Apply changes directly in the checkout. Use the existing GPU camera worker; run only the models a screen needs.
1. **Colouring Book**: big outline pictures (cars, trains, animals, Mimo) with tap-to-fill and a free brush
   (big round brushes, rainbow brush, glitter), stamps (cars, trains, stars), undo, and clear with confirm.
   GPU canvas (WebGL or OffscreenCanvas), smooth at 1440p. Drawings save to **his gallery** in
   %LOCALAPPDATA%\JaitraPlay (PNG, local only), which a grown-up can delete from Setup. Outline art must be
   original/code-generated or CC0 (docs/ASSETS.md).
2. **Music Pads**: 8 big colourful pads (drums, train whistle, car horn, animal sounds, notes of a scale),
   played by click/tap, keys, or gestures (pointing at a pad with a fingertip, clapping via two hands close
   together). A "Mimo plays, you copy" mode and a simple loop recorder for a 4-bar beat. Web Audio,
   synthesised or CC0 samples, with the volume cap.
3. Tests for fill, undo, gallery save/delete, pad mapping and loop timing. All suites.
