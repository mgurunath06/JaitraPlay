# GOODS-01 - A real goods train (containers + mixed goods) on freight corridors

Owner (20 Dec): add a goods train specifically. Coal freight (LP-22) stays as is; this is a separate engine choice.
- Engine: WAG-12B style 12,000 hp twin-section electric freight loco (original model/livery, no logos), real
  physics (very high tractive effort, ~100 km/h top on the corridor), also WAG-9 and WDG-4 diesel as alternatives.
- Rakes (picture picker): double-stack containers (BLCS-style flat wagons, colourful container boxes), mixed goods
  (BCN covered wagons, BTPN tank wagons, flat wagons with steel coils), always a brake van / EOTT at the end.
  Wagon counts 20 / 45 / 90 (long-haul), heavy-train braking and grade behaviour like coal.
- Routes (add to the ROUTE-01 pairing table; goods only - passenger engines may not use them):
  1. Mumbai (JNPT port) -> Ahmedabad - Western Dedicated Freight Corridor style: port cranes and container stacks at
     start, Gujarat plains, rivers, salt pans, double-stack under high OHE, Ahmedabad yard at the end.
  2. West Bengal (Dankuni / Howrah area) -> Delhi - Eastern corridor style: Hooghly, Bengal paddy fields, coal belt
     near Dhanbad, Ganga plains, Kanpur/Prayagraj bridges as original silhouettes, Delhi yard.
  Both as compressed legs (like LP-21), route visible <= 3 s.
- What-if: compare WAG-12B vs WAG-9 vs WDG-4 on the same rake.
Tests: physics (start, braking distance, grade), picker filtering, both routes complete in auto-drive (sim).
IMPORTANT: never build into dist/ui or releases/, never run publish-ui.ps1, never restart Core or relaunch - Claude publishes. Verify builds with --outDir C:/Temp/<card>-verify. Node: prepend C:\Users\mguru\AppData\Local\Programs\node-v26.15.0-win-x64 to PATH. Free assets only (credit docs/ASSETS.md).
ON-SCREEN TEST BUDGET: code + unit tests + builds first with no app windows. Then ONE on-screen batch at the end, <= 5 minutes total, one app launch, only if nobody touched the PC in the last 5 min; abort and close at once on any input. Mark anything not measured as deferred.
Done when: tsc (UI + electron), vitest, Core pytest, ruff, mypy, temp-outDir build pass; result note in AGENTS.md format.

