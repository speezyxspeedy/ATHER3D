# PROJECT REAL DRIVE — Feature Gap Matrix

| Domain | Baseline (`racing.ts`) | Target Upgrade |
|---|---|---|
| Vehicle Models | 1 primitive box/cylinder car | 6 detailed vehicle classes with clearcoat paint, glass, mirrors, calipers, lights, indicators & full cockpit |
| Physics | 2D Euler velocity | 120 Hz fixed-step 4-wheel suspension, weight transfer, FWD/RWD/AWD, ABS/TCS/ESC, slip, tire temp/wear |
| Engine & Gearbox | Linear force + fake gear text | Torque curve, RPM, HP, auto/manual 6-speed + R, clutch, engine braking, overheating & damage |
| Cameras | Single chase cam | 7 modes: Chase, Hood, Bumper, Cockpit, Wheel, Cinematic, Replay + FOV & shake |
| Environment & Weather | Clear golden hour + oval track | Day/night + 6 weather modes, wet grip, puddles, city skyline, forest, streetlights, garage pit, traffic AI |
| Modes & Garage | 3-Lap Race + Best Lap save | 5 modes + full Garage (paint, finish, rims, spoiler, engine/suspension/brake/gearbox upgrades) + progression save |
| Audio | Single sawtooth oscillator | Layered RPM engine, turbo, tire screech, rain/wind, collision, horn, indicator ticks |
