# GAME BUG TRACKER

| ID | Description | Status | Resolution |
|---|---|---|---|
| `RD-001` | Traffic spawned near player start causing immediate camera obstruction | `FIXED` | Shifted `TrafficManager` spawn indices to `wpIdx >= 3` ahead of player grid |
| `RD-002` | Primitive box car & cone trees in initial prototype | `FIXED` | Replaced with `SculptedCarGeometry` + `EnvironmentBuilder` multi-tier towers & layered canopies |
| `RD-003` | No in-session repair mechanic for `VehicleDamageState` | `FIXED` | Added Infield Service Pit repair trigger at `(0, -12)` |
