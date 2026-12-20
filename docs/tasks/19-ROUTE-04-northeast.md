# ROUTE-04 - North-East India: Guwahati -> New Jalpaiguri Vande Bharat + Barak valley hill line

Owner (20 Dec): a train for NE India.
1. Guwahati -> New Jalpaiguri (the NE's first Vande Bharat, 2023): Brahmaputra and the Saraighat bridge area
   (original silhouette), Assam tea gardens, paddy fields, rivers, bamboo villages, distant Bhutan hills, NJP at the
   end. Vande Bharat (and WAP-7 + LHB as an option).
2. Lumding -> Silchar hill section (Barak valley): steep green hills, many tunnels and tall viaducts, waterfalls,
   misty jungle; WDP-4D passenger and a short goods run (WDG-4 + mixed goods from GOODS-01 if present).
Add both to the ROUTE-01 pairing table. Original procedural/CC0 assets, route visible <= 3 s.
Tests: both routes load and complete in auto-drive (sim); picker filtering.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

