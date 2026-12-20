# ROUTE-03 - Kashmir: Jammu Tawi -> Srinagar Vande Bharat (Chenab + Anji bridges)

Owner (20 Dec): Kashmir Vande Bharat. Real line (USBRL): Jammu Tawi - Katra - Reasi - Banihal - Qazigund - Srinagar.
Vande Bharat started Katra-Srinagar in June 2025 and was extended to Jammu Tawi in April 2026.
- Route as compressed legs: Shivalik foothills from Jammu, Katra (Vaishno Devi hills), the Anji Khad cable-stayed
  bridge, the Chenab arch bridge (world's highest railway arch, 359 m above the river - make the height felt: deep
  gorge, clouds below, slow pan option), many tunnels, the long Pir Panjal tunnel (~11 km, compress but keep it
  dramatic), then the snowy Kashmir valley (chinar trees, Dal-lake-style water, snow on peaks) into Srinagar.
- Train: Vande Bharat in its cold-weather version (snow on the roof, heated windscreen look, frosty breath effect
  outside optional). Snow weather option on this route (ties into LP-18 weather; physics uses wet/snowy mu).
- Pairing: Vande Bharat and WDP-4D passenger only (add to the ROUTE-01 table).
Original procedural/CC0 assets only, landmarks as original shapes (no logos), route visible <= 3 s.
Tests: route loads and completes in auto-drive (sim); bridges/tunnels present; picker filtering.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

