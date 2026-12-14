# T-021b — Verify English relations (Claude already made the change)

## What Claude changed directly (13 Dec ~22:50, not yet run on the PC)
Owner decision: plain English relations only, no regional names.
- `apps/core/jaitra_core/relations.json`: Mother, Father, Sister, Brother, Grandmother, Grandfather, Aunt,
  Uncle, Cousin, Friend, Teacher, Helper / Nanny, Driver, Other (one label each, no nicknames).
- `apps/core/jaitra_core/identity.py`: `SIDED` = grandmother/grandfather/aunt/uncle keep an optional
  `side`; `parse_relation()` maps old keys (father_mother, elder_sister, father_younger_brother…), labels
  and regional names (Aaji, Nani, Nanamma, Thatha, Babai, Atta…) to English key + side; regional nicknames
  that were auto-filled are cleared; owner-typed nicknames kept; custom typed relations stay as typed.
- UI: `identity/Relationship.tsx` (English select + Side select for sided relations, empty nickname,
  greeting uses nickname else name, description "Leela — Grandmother (Mother's side)"),
  `camera/FaceNames.tsx` quick picks (Jaitra, Mother, Father, Grandmother, Grandfather, Friend),
  `identity/PeoplePanel.tsx` voice prompt falls back to "Dad".
- Tests updated: core `test_family.py` (relation snapshot/migration, English list, custom names),
  `test_faces.py` (no default nickname); UI `Family.test.tsx`, `FaceNames.test.tsx`, `PeoplePanel.test.tsx`.
- Claude ran only the relation tests in Python (17 passed). Nothing else was run.

## Scope (keep it small)
1. Run all suites, ruff, mypy, tsc/build. Fix anything broken by the change above (minimal edits).
2. `git grep -niE "nanna|amma\b|ammamma|nanamma|nainamma|thatha|babai|pinni|pedananna|peddamma|mavayya|atta\b|akka|chelli|tammudu|aaji|ajoba|dadi|nani\b"`
   across the repo. Anything left outside the LEGACY/REGIONAL_NAMES migration tables in identity.py and
   its tests → switch to English (voice lines, docs, Hub, greetings, family.py folder hints).
3. Confirm the live people store migrates cleanly on start (backup first, ids/embeddings unchanged):
   test against a temp copy of `<runner>\backups\identity-2026-12-13\`.
4. Result note: the relation list as shown in Setup, test counts, and the grep result.
