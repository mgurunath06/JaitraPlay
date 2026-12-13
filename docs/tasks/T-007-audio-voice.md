# T-007 — Audio cap, Mimo's voice and desk-distance voice input

## Scope
1. **Volume cap:** one master gain (Web Audio) applied to all app sounds, plus the TTS volume, with a
   child-safe ceiling set in grown-up Setup (default 70%). Windows default output device; no HDMI-specific
   code.
2. **Mimo's voice:** list the installed Windows speech voices in Setup with a preview, prefer an English
   (India) voice if installed, and remember the choice. Fall back gracefully when there are no voices.
3. **Voice input at desk distance:** re-tune the capture defaults for a close mic (EMEET on the monitor).
   Make the Vosk model install work on Windows (script under `deploy/windows/`, model under
   `%LOCALAPPDATA%\JaitraPlay\models`). Rewrite `capture-voice-sample.py` without arecord/pactl (use
   `sounddevice`). Voice stays an optional, gated beta; tap-only play remains the default.
4. Tests for the gain cap, voice selection persistence and the Windows capture script's argument handling.
   All suites.
