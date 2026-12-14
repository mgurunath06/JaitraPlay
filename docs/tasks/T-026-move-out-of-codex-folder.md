# T-026 — Nothing of the app lives in <runner>: move installer, tools and envs into the main repo hierarchy

Here `<runner>` denotes the runner directory specified in AGENTS.md.

## Owner decision (14 Dec 08:23)
"I don't want any installers or code in the [runner] folder. It should all be in the main folder with the main
hierarchy." `<runner>` is ONLY for the Codex runner machinery (runner.ps1, config.json,
inbox/running/done/outbox result notes, logs). The app must build, run, test and package from
`C:\Guru\Learning\JaitraPlay` alone.

## Scope
1. **Inventory** `<runner>` recursively (sizes) and list everything that is app code, build output, tools,
   environments or models: e.g. `outbox\installer\`, `outbox\JAITRA Play.lnk`, `outbox\*.patch`,
   `outbox\T-009-docs-v1-1\`, `T001-work\`, `tools\` (uv, Python, T021venv and other uv envs, ollama, cached
   models), anything the repo's `.venv`, scripts, installer.nsi or docs point to.
2. **Move into the repo hierarchy** (copy, verify, then remove the `<runner>` copy):
   - Installer build output → `JaitraPlay\dist-installer\` (build script writes there from now on).
   - Portable tools the app or build needs (uv, Python) → `JaitraPlay\.tools\` ; rebuild `JaitraPlay\.venv`
     from there so nothing points into `<runner>`. Ollama: use the standard install (T-024b); if anything still
     needs the `<runner>\tools\ollama` copy, move what is needed under `JaitraPlay\.tools\ollama\`.
   - Desktop shortcut target and `deploy\windows\*.ps1`, `installer.nsi`, `setup-installed.ps1`, docs:
     all paths relative to the repo / standard locations, never `<runner>`.
   - Patches, old work folders and duplicate docs: if already applied (check git), delete; otherwise move to
     `JaitraPlay\docs\archive\` and say so.
3. **Never commit big or private things:** make sure `.gitignore` covers `.tools/`, `.venv/`,
   `dist-installer/`, `dist/`, model files, and any face data. Run `git status` and confirm nothing over
   5 MB and no identity/people files are staged. Do NOT move `<runner>\backups\` (face data) into the repo;
   leave it and list it in the result note.
4. `git grep -n "[_]codex"` must return only AGENTS.md / runner docs that describe the Codex process. Fix the rest.
5. **Verify from the new locations:** all suites, ruff, mypy, build, launcher test, installer build into
   `dist-installer\` (hash recorded). Core starts from the rebuilt `.venv`.
6. **Result note:** what moved where (table), what was deleted, sizes freed in `<runner>`, and anything that
   could not be moved (with the reason). If the sandbox blocks a step (e.g. a locked file because the app is
   running), finish everything else and list the exact one-line commands the owner should run.
