# LP-07 loco-pilot-fleet-and-builder

> **Folder rule (hard):** all work in the repo tree (`apps/ui/src/locopilot/`, `apps/ui/public/locopilot/`, `tools/locopilot-*`). Nothing under `_codex` except the result note. Follow AGENTS.md token rules. Physics stays deterministic; extend LP-01 tests, never loosen them.
> Source: owner playtest 14 Dec 13:57 ("graphics not engaging, looks gamey").

1. **Build one vehicle at a time, any mix** (replace fixed 8/16/20 sets). Palette with pictures:
   engines (WAP-7, WDP-4D, WAG-9; allow 2 engines = double-header), passenger (chair car, AC 3-tier, sleeper, general,
   pantry), goods (BOXN coal, tank, container flat, covered wagon), guard van/SLR, **Vande Bharat cars** (driving
   car added automatically at both ends, middle cars added one by one, alternate cars motored),
   **Bullet train cars** (E5-style nose car both ends, middle cars one by one, max 16).
   Rules shown with pictures, never blocking: guard van goes last on loco-hauled trains; VB and bullet cars only join
   their own kind; bullet only on the high-speed line. Count shown big. Physics mass/power from each vehicle.
2. **Speeds**: speedometer to 200 (350 for bullet).
   - Vande Bharat chair car: 160 service / 180 design. Add **Vande Bharat Sleeper**: up to 200 km/h on the speed track
     (Wikipedia: 184 max, 200 potential).
   - WAP-7HS variant 160. Loco-hauled stay at their real maxima (WAP-7 140, WDP-4D 135); Mimo explains why VB is faster.
   - **Bullet train (E5-based, Mumbai–Ahmedabad HSR)**: 320 km/h service, design 350; allow a "trial run" to 330.
     Standard gauge, own route (see LP-08).
3. **Feel of speed**: closer trackside objects (poles, OHE masts, boards), subtle camera shake, speed lines/motion
   blur at high speed, wind and rail sound rising with speed.
Tests: builder rules, VB/bullet mass+power scale with car count, VB-sleeper reaches 200 on speed track, bullet reaches
320 and trial 330, existing Kasara tests unchanged.
