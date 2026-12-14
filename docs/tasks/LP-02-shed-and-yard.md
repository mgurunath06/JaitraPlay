# LP-02 loco-pilot-shed-and-yard (needs LP-01)

> **Folder rule (hard):** all code, assets, tests and docs go in the normal repo tree at `C:\Guru\Learning\JaitraPlay` (game code `apps/ui/src/locopilot/`, assets `apps/ui/public/locopilot/`, card copy `docs/tasks/`). Create NOTHING under `C:\Guru\Learning\_codex` except the result note. No tools/deps under `_codex`; portable tools go in `JaitraPlay\.tools\`.
> Keep the result note short (AGENTS.md format); Claude reads only that.

Standalone entry for Jaitra Loco Pilot: its own tile (Road & Rail Town is fine as the doorway, but the game screen,
assets and saves are separate — `apps/ui/src/locopilot/` only, save key `locopilot.*`). Tap/mouse only; no camera/mic needed.

1. **Loco Shed**: 3D turntable in a shed; tap WAP-7 / WDP-4D / Vande Bharat; Mimo says the name and one fact
   ("Electric engine — it needs the wire on top!"). Greyed with a gentle reason if route isn't electrified.
2. **Yard**: drag/tap coaches (chair car, AC 3-tier, sleeper, general, pantry) behind the engine, 1–24; count shown as
   dots + big number. Guard van/SLR auto-locked last; tap guard → green flag wave + whistle. VB: pick 8/16/20 cars.
3. **Route picker**: postcards Plains / Kasara Ghat / Konkan / Desert.
4. Before start: "heavy bar vs pull bar" preview from LP-01 (pre-reader icons, no text needed).
5. Pre-reader UX: big targets (≥ 96 px at 1440p), voice for every choice, undo, no fail states.
Tests: component tests for builder rules (SLR last, max 24, VB fixed sets, electric/route check) + standard tests.
