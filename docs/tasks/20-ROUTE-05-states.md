# ROUTE-05 - Kerala, Karnataka, Andhra Pradesh, Rajasthan

Owner (20 Dec): represent these states. Each as compressed legs, original procedural/CC0 assets, landmarks as
original shapes (no logos/trademarks), regional touches (station name boards in English + the state's script as
original text, local houses, crops, people's clothing colours), route visible <= 3 s. Add all to the ROUTE-01 pairing
table and to the route picker with a picture card; Mimo says the state and route name.
1. Kerala - Thiruvananthapuram -> Kochi -> Kasaragod coastal line (Kerala has a Vande Bharat on this corridor):
   backwaters with houseboats, coconut palms, paddy, Arabian Sea glimpses, monsoon option. Vande Bharat, WAP-7 + LHB.
2. Karnataka - Sakleshpur -> Subrahmanya ghat (Western Ghats "green route"): dense rainforest, many tunnels and tall
   bridges, waterfalls, mist; plus a short Bengaluru -> Mysuru plains leg with palace-style skyline. WDP-4D passenger,
   Coal/Goods freight on the ghat, Steam allowed on the ghat (scenic).
3. Andhra Pradesh - Vijayawada -> Rajahmundry (long Godavari river bridges) -> Visakhapatnam (port, hills, Bay of
   Bengal); Araku valley from ROUTE-02 also counts as AP - make sure both say Andhra Pradesh. Vande Bharat, WAP-7,
   Goods on the port end.
4. Rajasthan - Jaipur -> Jodhpur -> Jaisalmer: pink-city skyline, hill forts, blue-city houses, golden sandstone fort,
   sand dunes, camels, desert heat shimmer, sandstorm weather option. If the existing "desert" route is Rajasthan-like,
   upgrade it into this rather than duplicating. WDP-4D + LHB, Vande Bharat, Steam heritage run (royal-heritage look).
Tests: every route loads and completes in auto-drive (sim) with each allowed engine; picker filtering; no duplicate
routes. Final batch: one screenshot per state + 20 s fps on one of them.
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

