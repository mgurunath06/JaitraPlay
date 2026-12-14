# T-033 questions-api-checking

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token rules. Don't touch face data.

Owner screenshot 14 Dec 18:41: Animal Sounds shows "Mimo needs a tiny moment — The question helpers are reconnecting",
top-right "API · CHECKING", no questions appear. The Core answers on 127.0.0.1:8765 (FastAPI 404 for /health and
/api/health, so the server is up). Likely after the T-032 startup changes.
**Root cause found by Claude (18:50):** POST /api/v1/activities/animal_sounds/question returns **422 extra_forbidden: "fresh"** — the live Core on 8765 is the OLD 13-Dec process (runner Python), older than the UI which now sends `fresh`. Claude is restarting the Core from the repo .venv. Your job: make this impossible to recur:
- UI↔Core version handshake: Core exposes its git version; Electron at launch restarts a stale/mismatched Core automatically (via deploy\windows\run-core.ps1) and logs it.
- Make the question endpoint tolerant: ignore unknown request fields (log once) instead of 422, so an older Core never blanks a game.
- Then continue with the checks below only if still needed.

1. Find which endpoint the UI's API check and question provider call, and why it fails (wrong path/port after T-032,
   old Core process from 13 Dec still serving, question DB path, Ollama model/qwen3 setting from T-027, CORS).
2. Fix the root cause. Questions must always come from the offline/procedural pool instantly even if Ollama or the
   refill queue is down — never block the child on "reconnecting".
3. Make the health check status specific (which part is down).
Tests: standard suite; test that the game serves a question within 500 ms with Ollama unavailable.
If the fix needs the old Core restarted, write the exact steps for Claude/owner in the result.
