# T-036 no-git-needed — app must start without git.exe on PATH

Live bug 14 Dec 23:24: app opened from the desktop shortcut showed "Mimo needs a tiny moment" and
"Recognition offline (Core returned an unexpected response)". ui.err.log: every IPC handler failed with
`spawn git ENOENT` (coreStartup.ts ran `git rev-parse HEAD`); Core's /health showed `gitVersion: null`
(version.py also shells out to git). git is not on PATH for the signed-in desktop.

Claude already changed (do not revert, keep behaviour):
- `apps/ui/electron/coreStartup.ts`: `gitHead()` reads .git/HEAD, loose ref, packed-refs directly; if the
  version is unknown it waits for a ready Core instead of throwing.
- `apps/core/jaitra_core/version.py`: same file-based read, git only as fallback.

Do:
1. Unit tests: Python `git_version` (detached HEAD, loose ref, packed-refs, missing .git → dist file) and TS
   `gitHead` (same cases, temp dirs). Search the repo for any other `git` subprocess at runtime (not build
   scripts) and make it file-based the same way.
2. Run the standard AGENTS.md checks. Launch the app the way the desktop shortcut does, with PATH stripped of
   git, and confirm Core `gitVersion` matches HEAD and Setup → Remember people loads. Don't relaunch if
   Jaitra may be using it.
Do not touch `apps/remote/` or `deploy/windows/remote/`.
