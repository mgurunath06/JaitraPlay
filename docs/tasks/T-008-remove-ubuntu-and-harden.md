# T-008 — Remove Ubuntu support, fix Windows test failures, harden

## Scope
1. **Delete** all Ubuntu/Linux deployment assets and code paths: `deploy/systemd/`, `run.sh`,
   `render-dev-units.sh`, `run-core.sh`, `run-ui.sh`, Linux-only scripts, WSL/SwiftShader switches,
   ALSA/pactl references and the Ubuntu runbook. Port anything still useful (smoke test, provider health
   check, face-eval setup, diagnostics collector) to PowerShell/Python that works on Windows.
2. **Fix the remaining Windows test failures:** CSV newline handling in face_eval
   (`newline=""`), and the oversized ElevenLabs test parameter (shorten the generated ID).
   Goal: 100% of core tests pass on Windows.
3. **Dependencies:** pin the `latest` versions in package.json to the exact versions now in the lockfile.
   Resolve the npm audit findings (critical and high first) without breaking the build; list anything left.
   Split large Vite chunks if easy.
4. **Docs in repo:** rewrite README.md and cloud.md for Windows (install, start, update, logs,
   troubleshooting, the Codex runner workflow) and remove Ubuntu content. Add docs/WINDOWS_SETUP.md.
5. All suites green; report counts.
