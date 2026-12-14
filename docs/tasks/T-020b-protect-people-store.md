# T-020b — Never lose enrolled faces (backups, safe migrations, model-proof enrollment)

## Owner request (20:50)
"I have already enrolled him. It must remember the enrollment even after many versions of the code. It must
not be deleted."

## Current state (checked by Claude, read-only)
- `%LOCALAPPDATA%\JaitraPlay\state\identity\people\jaitra.json`: version 2, model buffalo_l-w600k-r50,
  6 embeddings (512-d), saved 13 Dec 18:35. Stored outside the repo, so code updates don't touch it.
- `fee735dc-….json` (Gurunath M, father): legacy face-api 128-d descriptor, needs re-enrolling.
- A copy of both files is in `<runner>\backups\identity-2026-12-13\`. Do not modify it.
- Risk: only embeddings are stored. If the face model ever changes, they become unusable and the child
  has to be enrolled again.

## Scope
1. **Rule in AGENTS.md (add verbatim):** "Never delete, reset, truncate or overwrite anything under
   %LOCALAPPDATA%\JaitraPlay\state (people, face album, jaitra.db) or its backups — not in code, tests,
   scripts or cleanup. Tests use temp dirs only. Any schema/model migration must back up first, be
   additive, and keep the old file until the new one is verified."
2. **Automatic backups:** on core start and once a day, copy `state\identity\` (people + face album
   metadata/thumbnails) and `jaitra.db` (SQLite online backup API, not a file copy) to
   `%LOCALAPPDATA%\JaitraPlay\backups\<yyyy-mm-dd_hhmm>\`. Keep the last 14 daily + one per month.
   Also back up before every enroll/rename/forget/reset and before any migration.
   Setup → Remember people → "Backups": list dates, "Restore this backup" (confirm, 2-second hold), and
   "Export to folder…" for an off-PC copy.
3. **Model-proof enrollment:** from now on, store the aligned 112 px face crops used for enrollment (and the
   T-020 trusted album crops) next to the embeddings. Add a re-embed migration: if the app's face model
   differs from a profile's `model`, recompute embeddings from the stored crops automatically, keeping the
   old embeddings in the backup. Only if there are no crops (old profiles) show "Please add a few views
   again" — never delete the profile.
4. **Load-safety:** a profile file that fails to parse, or has an unknown version or model, is kept as-is,
   logged and skipped — never deleted or overwritten. Writes are atomic (write temp + fsync + rename).
5. Jaitra's profile: keep the existing 6 embeddings as anchors. Make sure he is marked as the main player
   (relationship currently `other`; set the main-player flag, don't rename or re-create him).
6. Tests (temp dirs): backup rotation, restore, the SQLite backup copy is consistent, re-embed migration
   from crops, corrupt/unknown-version file left untouched, atomic writes, nothing under the real
   %LOCALAPPDATA% touched by tests.
7. Result note: where the backups are, how to restore, and confirmation that Jaitra's profile was untouched
   (same 6 embeddings, same id).
