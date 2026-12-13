# T-010 — Apply the T-007, T-008 and T-009 patches to the checkout

## Context
T-007, T-008 and T-009 were prepared as patches in `C:\Guru\Learning\_codex\outbox\` instead of being
applied to the checkout. The runner will commit everything to `windows-migration` when it next restarts.
`git apply` without `--index` only writes working-tree files, so it is allowed under AGENTS.md.

## Scope
1. In `C:\Guru\Learning\JaitraPlay` (with the T-001 to T-006 edits still uncommitted), apply in order:
   `T-007-audio-voice.patch`, `T-008-remove-ubuntu-and-harden.patch`, `T-009-docs-v1-1.patch`, using
   `git apply --whitespace=nowarn` (no `--index`, no commits). If a hunk fails, resolve it by hand so that
   the intent of the card is preserved, and list what you resolved.
2. Make sure the renamed HLD/LLD v1.1 files are present and the v1.0 files are removed, as the patch
   intends.
3. Run all suites from AGENTS.md in the real checkout (not tools/ copies). Use Node ≥ 24.15 if jsdom
   requires it (install a newer Node under `_codex\tools` if needed and note it).
4. Write the result note. Do not create more patches.
