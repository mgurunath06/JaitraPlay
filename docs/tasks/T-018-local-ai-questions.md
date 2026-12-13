# T-018 — Local AI questions on the GPU with Ollama

## Context
Ollama is **not installed** on the PC. Install it where your sandbox can write, so do not use the system
installer: use Ollama's official standalone Windows zip (from ollama.com / its GitHub releases; verify the
download over HTTPS and record the version and SHA-256) and extract it to `C:\Guru\Learning\_codex\tools\ollama`.
Set `OLLAMA_MODELS` to `C:\Guru\Learning\_codex\tools\ollama\models`. Bind it to 127.0.0.1 only.

## Scope
1. **Choose the model by measurement**: shortlist 2–3 current small instruction models that fit about
   ≤3.5 GB of VRAM at Q4 (the RTX 3050 has 6 GB, and face recognition and games also use the GPU). Generate 30
   questions across the existing quiz kinds and weekly letters for a 4-year-old with each, and score them
   with the existing safety/answer validator plus a rubric (correct, age-appropriate, short, single clear
   answer). Measure tokens/s and VRAM. Pick the best; record all results and licences in docs/MODELS.md.
2. **Provider**: add a "local" question provider in the core that talks to Ollama, placed **first** in the
   fallback order (local → MWAPI → StartupAPI → OpenRouter → offline bank), using the existing validation,
   repeat filter and refill rules. Structured JSON output.
3. **Lifecycle**: the core's idle manager starts `ollama serve` on demand (below-normal priority) and stops it
   or unloads the model (`keep_alive`) after 10 min idle. Never run model generation while Road Trip or
   Express is in the foreground (pause refills during them) so the games keep 60 fps.
4. Health: show local provider status, the model and VRAM in `/api/v1/health` and Setup.
5. Tests with a mocked Ollama API; a real smoke test that generates 5 validated questions. All suites.
