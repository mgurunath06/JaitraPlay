# T-014 — Apply the T-011, T-012 and T-013 patches to the checkout

## Context
As with T-010, T-011 to T-013 were delivered as patches in `C:\Guru\Learning\_codex\outbox\` instead of being
applied to `C:\Guru\Learning\JaitraPlay`. `git apply` without `--index` writes working-tree files only, which
AGENTS.md allows. The runner commits later.

## Scope
1. In the checkout (main, with the earlier T-001..T-010 edits uncommitted), apply in order with
   `git apply --whitespace=nowarn` (no `--index`, no commits): `T-011-mimos-island.patch`,
   `T-012-road-trip.patch`, `T-013-jaitra-express.patch` (if T-013 produced one; otherwise skip it). If a hunk
   conflicts (e.g. a task card already copied into docs/tasks), resolve it so the card's intent is kept, and list
   what you resolved.
2. Run all suites from AGENTS.md in the real checkout, plus the island and road fps harnesses if they run.
3. Edit the repo's `AGENTS.md`: add the rule "Apply your changes directly in the checkout. Do not deliver
   patches or work in copies under _codex\tools unless a card says so. The current branch is fine; the runner
   moves the changes to windows-migration when it commits." Make the same edit in
   `C:\Guru\Learning\_codex\AGENTS.md`.
4. Write the result note. Do not create more patches.
