# T-024b — No dependency on Codex: use standard installs and the project folder only

## Goal (owner's rule)
JaitraPlay must keep working if the owner stops using Codex. All code and project files live in
`C:\Guru\Learning\JaitraPlay`. Runtime tools are **standard installs** the owner can see and use.
`C:\Guru\Learning\_codex` is only the Codex runner's workspace; deleting it must not break the app.

## Scope
1. **Ollama: use the owner's standard install.** The owner has installed Ollama from ollama.com (tray app,
   service on http://127.0.0.1:11434) and pulled `qwen3:1.7b`.
   - The core's Ollama provider talks to that endpoint (configurable in config.yaml).
   - If the endpoint isn't running, try starting the standard `ollama.exe` from PATH or
     `%LOCALAPPDATA%\Programs\Ollama`. Never use `_codex\tools\ollama`.
   - Do not kill the owner's Ollama server during games. Instead unload the model (`keep_alive: 0`)
     while Road Trip/Express/3D games are in the foreground, and reload it on demand.
   - If `qwen3:1.7b` is missing, show a clear message in Setup with the one-line `ollama pull` command, and
     fall back to the other providers and the offline bank.
2. **uv / Python / Node:** the launcher and scripts use the standard user installs on PATH (uv from its
   official installer, Node from the user's install). Remove any `_codex\tools` or `_codex\logs\bin`
   paths. If uv is missing, the launcher shows a friendly message with the official install command.
3. Find and remove every other `_codex` reference in code, config, scripts, launcher, tests and runtime
   config. The only places allowed to mention it are AGENTS.md and the docs describing the optional Codex
   workflow. Generated output such as the installer goes to `JaitraPlay\dist-installer\` (git-ignored).
   Shortcuts point only into JaitraPlay.
4. Verify: run the full suites and a live smoke test (core start, Ollama provider generates 5 validated
   questions via the standard Ollama, the app launches) with no `_codex` paths on PATH.
5. Update README and docs/WINDOWS_SETUP.md: the final folder layout, "how to run without Codex", and
   "how to stop using Codex" (disable the "JaitraPlay Codex Runner" task, delete `_codex`).
