# T-027 — Switch the local AI to qwen3:4b and add a model picker in Setup

## Context (checked by Claude 14 Dec 08:28 via http://127.0.0.1:11434/api/tags)
JaitraPC's standard Ollama (port 11434, T-024b) has only `qwen3:1.7b`. Owner approved upgrading to
`qwen3:4b`. GPU is an RTX 3050 6 GB shared with the camera/face models, so stay ≤ ~3 GB for the LLM.
Run this after T-026 (paths must stay in the main repo hierarchy, nothing under `_codex`).

## Scope
1. `ollama pull qwen3:4b` into the standard Ollama store (not `_codex`, not the repo). If the sandbox blocks
   the download, finish everything else and put the exact one-line command in the result note.
2. Replace the hard-coded `MODEL = "qwen3:1.7b"` in `apps/core/jaitra_core/providers/ollama.py` with a setting:
   default `qwen3:4b`, falls back automatically to any installed `qwen3:*` (smallest that fits) and then to the
   built-in/procedural questions if none is installed. Never block a game waiting for the model.
3. **Setup → Learning → AI model:** list installed Ollama models (from `/api/tags`) with size, show which is
   active, let the grown-up pick one (2-second hold to change), show the `ollama pull …` hint for a missing
   default. Persist the choice in the app settings (not in the repo).
4. Keep T-022/T-023 behaviour: background refill only when idle, unload during games (`keep_alive: 0`),
   validation and dedupe unchanged. Story Nook and question refill both use the selected model.
5. Measure on the real GPU with `qwen3:4b` vs `qwen3:1.7b`: cold load time, seconds per validated question,
   seconds for a 6-page story, peak VRAM, and the validation pass rate (30 questions each). Confirm the camera
   pipeline still runs at its normal fps while the model is unloaded during play.
6. Tests: setting persistence, fallback order (4b → other qwen3 → none), picker lists models, missing-model hint,
   no blocking. All suites, ruff, mypy, build.
7. Result note: the before/after numbers table and where the picker is.
