# Builder Hardware Inventory & Design Philosophy

Reference context for CAD iterations and BOM decisions. Dimensions marked **Verified** were measured directly with digital calipers; items marked **Nominal** use catalog/standard defaults until measured.

## Build Philosophy
- **3D-print as much as possible** (frame, sump, worktable, large pulleys, belt idlers, guide roller tires, spacers, clamps, knobs, throat insert, external switch actuator).
- **100% on-hand fastener compatibility:** Every bolted joint in the Ring Saw is sized to use strictly the on-hand metric fastener stock listed below (zero specialty bolt purchases required!).
- **Plastic-over-bearing blade guides:** Press-fit **3D-printed TPU 95A grooved tires over standard `624ZZ` bearings** rather than buying steel V-groove bearings (`V624ZZ`). All spacer contact noses stay strictly inside the measured inner-race land OD so zero plastic touches bearing seals/shields.

## Printed & Frozen Parts — Ring Saw (DO NOT MODIFY)

Parts listed here are **already physically 3D-printed**. Any fit, clearance, or alignment tweaks discovered during assembly **must be absorbed exclusively in unprinted mating parts** (never modify the frozen part's geometry or shared parameters that alter it).

| STL File | Part ID | Printed Date | Print Config | Freeze Rule |
| :--- | :--- | :---: | :--- | :--- |
| **`01b_rear_chassis_base.stl`** | `rear_chassis_base` | 2026-12-23 | All `DEFAULT_PARAMS` (`mortiseClearance=0.10` **verified perfect**, `slidingClearance=0.25`, `boltClearance=0.20`) | **FROZEN.** Keep all rear-chassis geometry, 34 mm C-frame mortise sockets, twin front female dovetail slots, Station 3 rear PSU male dovetail rail, vaulted underside bay, and motor-cradle V-rail unchanged; adjust only unprinted mating parts (`01`, `03`, `03b`, `11`, `20`, `22d`). |
| **`03_cframe_drive_spine.stl`** | `cframe_drive_spine` | 2026-12-30 | Low-profile `open-visibility` commit `1b57242` (`GT2-1140mm` belt, `cframeTopZ = 271 mm`, compact `Ø18 mm 624ZZ` P6 @ `132°`, 8 smooth idlers `P1–P8`, compact high-tucked fixed `-X` stabilizer socket, two-stage arch bolting, 4× identical straight-on `+X` snap pins, front-side 20 mm vertical M4 accessory slot on `+X` w/ flush `-X` captive hex track, restored flat-dipping lower bridge, zero V-guides; mesh hash `e8847e58471a759b`) | **FROZEN (2026-12-30).** Never alter `03` geometry or shared kinematics that mutate `e8847e58471a759b`; absorb all future fit/pulley/shroud/arch/stabilizer tweaks strictly in unprinted mating parts. |
| **`03b_cframe_left_bridge.stl`** | `cframe_left_bridge` | 2026-12-30 | Low-profile `open-visibility` commit `1b57242` (compact `11.0 mm` P6 nose @ `132°`, 8 smooth idlers `P1–P8`, restored flat-dipping lower bridge, wide-open upper inner C-mouth, zero arch/V-guide holes; mesh hash `481af1d99c46fef7`) | **FROZEN (2026-12-30).** Never alter `03b` geometry or shared kinematics that mutate `481af1d99c46fef7`; absorb all future fit/pulley/shroud tweaks strictly in unprinted mating parts. |

### Verified Fit Notes
- **C-Frame Mortise Fit (`0.10 mm/side` / `+0.20 mm` total):** Physically verified **perfect** between frozen `03_cframe_drive_spine.stl` + `03b_cframe_left_bridge.stl` and frozen `01b_rear_chassis_base.stl` (2026-12-23).

### Frozen `03_cframe_drive_spine.stl` Interface Baseline (at `DEFAULT_PARAMS`)
- **Spine X Planes & Core Layers (mm):** `spineInnerX = 7.895`, `spineOuterX = 25.895` (`spineThick = 18.0`), `wCore0 = 4.2`, `wCoverNut = 10.0`, `wCore1 = 10.8`, `wDriveOuterPocket = 10.8`, `zFlangeStart = 14.0` (4.0 mm motor flange), `bPocketD = 7.2`.
- **Envelope & Seats (mm):** `cframeTopZ = 272.0`, `cframeRearY = 202.5`, `zMotorTop = 211.0`, `zMotorPodTop = 187.0`, `tableBottomZ = 119.375`, `sumpCradle.zSeat = 16.020`.
- **Rear Base Mortise Tenon (`01b`):** `Y = 120.600..196.900`, `X = 7.895..25.895`, `Z = 85.875..119.375` (2.5 mm 45° bottom chamfers); 2× `Ø4.4 mm` cross-bolt bores at `(154.0, 100.375)` and `(190.0, 100.375)`.
- **`P_drive` Dual Bearing Bore:** `(73.162, 195.100)`, `Ø22.08 mm` pockets (`bearingPocketR = 11.04`), `Ø16.4 mm` center bore (`driveCenterBoreR = 8.2`), 45° conical outer stop.
- **7× Fixed Idler Bores (`Ø4.4 mm` + `7.25 mm` AF hex at `w = 4.2..18.0`):** `P1 (-75.180, 81.572)`, `P2 (-9.917, 32.520)`, `P3 (74.763, 68.464)`, `P4 (86.921, 139.091)`, `P6 (-77.501, 168.083)`, `P7 (105.779, 215.481)`, `P8 (107.731, 178.239)`.
- **Primary Tensioner Tower (`04`/`05`):** `Y = 9.917`, slot `W = 18.0 × Z = 223.730..266.930`, M5 lead channel `W = 5.70` (`w = 4.2..10.8`).
- **Secondary GT2 Tensioner (`12a`–`12d`):** `Y = 137.0`, slot `W = 11.4 × Z = 172.0..200.0`, `-X` flange recess `W = 13.9 × Z = 170.85..201.15 × D = 2.3`, captive M5 nut pocket (`8.35 mm` AF) `Z = 202.95..207.35` (`w = 0..14.0`).
- **775 Motor Mount (`11`/`11b`/`11c`):** `(170.452, 151.880)` ±3.0 mm Y slots; `Ø46.0 mm` flux-ring recess (`w = 0..14.0`), `Ø18.3 mm` pilot slot, 2× `Ø4.4 mm` M4 slots at `Z = 151.88 ± 14.5`.
- **Belt Cover (`12`):** 3× `Ø4.4 mm` bolts + `7.35 mm` AF captive hex (`w = 0..10.0`) + `+X` 45° conical sockets (`R = 4.45`, `1.35 + 2.25 mm`) at `(194.952, 179.380)`, `(194.952, 127.380)`, `(55.162, 224.644)`.
- **Splash Shroud Bayonet Pins (`06`):** 4× `-X` 45° mushroom pins (`neckR = 3.0`, `headR = 4.3`, `neckH = 2.2`, `flareH = 1.3`, `headH = 1.5`, `totalH = 5.0`) at `(-69.501, 215.340)`, `(-49.501, 233.563)`, `(66.000, 258.000)`, `(127.030, 142.130)`.
- **Curved Belt Guide Rails (`19a`–`19d`):** 5× `Ø4.4 mm` bores + `7.35 mm` AF hexes at `L1 (-42.910, 58.204)`, `L2 (22.320, 49.037)`, `L3 (76.092, 99.180)`, `U1 (70.822, 166.132)`, `U2 (-45.281, 194.006)`; 4× `-X` arc keys (`r = 74.025..75.425` around `(0, 126.875)`, `keyH = 1.6`).
- **V-Guides (`G1–G4`) & Upper Stabilizer (`15a`–`15c`):** `G1 (-43.308, 82.028)`, `G2 (36.645, 177.313)`, `G3 (-17.185, 186.805)`, `G4 (43.308, 82.028)` (±2.0 mm radial `Ø4.4 mm` / `7.45 mm` hex slots); stabilizer blade-tangent M4 slot `(-90.880, 164.049)..(-89.321, 175.118)` with `7.35 mm` `-X` nut track and `8.0 mm` `+X` guide track.

### Frozen `03b_cframe_left_bridge.stl` Interface Baseline (at `DEFAULT_PARAMS`)
- **Plate X Planes & Outboard Collar (mm):** `leftBridgeInnerX = -7.895`, `leftBridgeOuterX = -14.895` (`leftBridgeWall = 3.0`, `leftBridgeThick = 7.0`), `leftBridgeDriveOuterX = -18.9475`, `leftBridgeDrivePocketD = 8.0525` (`bearingSnapLip = 0.10`), `yBridgeRear = 123.731`.
- **Rear Base Mortise Tenon (`01b`):** `Y = 120.600..130.900`, `X = -14.895..-7.895`, `Z = 85.875..119.375` (`yLeftFootRear = 131.8`); 1× `Ø4.4 mm` cross-bolt bore at `(126.0, 100.375)`.
- **Recessed Socket Pockets:** `Ø14.0 mm` circular counterbores/tracks (`idlerSocketDia = 14.0`, `m4SocketDia = 14.0`) at `P1–P8`, `G1–G4`, `L1–L3`, `U1–U2`, and `P5` vertical slot.

### Frozen `01b_rear_chassis_base.stl` Interface Baseline (at `DEFAULT_PARAMS`)
- **Envelope & Planes (mm):** `sumpLeftOuterX = -34.5`, `rearChassisLeftX = -61.0`, `sumpRightOuterX = 35.5`, `rearStartY = 116.120`, `rearChassisOuterY = 204.0`, `baseFloorZ = 10.5`, `tableBottomZ = 119.375`.
- **Twin Front Female Dovetail Glue Slots (`01`):** `tenonXs = [-18.4, 19.4]`, `slotNeckHalfX = 5.810`, `slotHeadHalfX = 9.435`, `slotDepth = 7.25` (slope `0.50`), 2-stage roof `Z = 72.575 / 76.475 / 84.175`.
- **Station 3 Rear PSU Male Dovetail Rail (`22d`):** `wallY = 204.0`, `centerX = -12.75`, `neckHalfX = 12.0`, `headHalfX = 17.5`, `depth = 5.5` (exact 45°), `zCorbelBot = 14.5`, `zCorbelMid = 20.0`, `zRailBot = 25.5`, `zRailTop = 72.075` (`railH = 46.575`).
- **C-Frame Mortise Sockets (Verified Perfect at `0.10 mm/side`):** Spine `X = 7.795..25.995 × Y = 120.5..197.0`, Left Bridge `X = -14.995..-7.795 × Y = 120.5..131.0`, `zSlotFloor = 85.375`; cross-bolts at `Y = 126` (from `-X`, M4×35) and `Y = 154, 190` (from `+X`, M4×40) at `Z = 100.375`.
- **Motor Cradle V-Rail & Deck Bolts (`11`):** `motorCradleBolts` at `(-51.405, 170.452)` and `(-28.805, 170.452)`; raised 45° V-rail `railBotHalfW = 5.2`, `railTopHalfW = 2.6`, `railHeight = 2.6`, `Y = 157.952..182.952`.

## Caliper-Verified Fastener & Tool Stock (Verified)

| Fastener / Tool | Head / Nut Thickness (mm) | Head OD / Hex AF (mm) | On-Hand Lengths (mm, fully threaded) |
| :--- | :---: | :---: | :--- |
| **M3 Socket Head Cap (SHCS)** | `3.0` | `Ø5.4` | `8, 12, 16, 20` |
| **M4 Socket Head Cap (SHCS)** | `4.2` | `Ø7.0` | `8, 12, 16, 20, 25, 30, 35, 40` |
| **M5 Socket Head Cap (SHCS)** | — | — | `8, 12, 16, 20` |
| **M3 Hex Head Bolt** | `2.0` | `5.4` AF | `8, 12, 16, 20` |
| **M4 Hex Head Bolt** | `3.0` | `6.9` AF | `12, 16, 20, 30` |
| **M5 Hex Head Bolt** | `3.7` | `8.0` AF | `16, 20, 25, 30` |
| **M3 Hex Nut / Lock Nut (Nyloc)** | `2.3` / `4.0` | `5.5` / `5.5` AF | — |
| **M4 Hex Nut / Lock Nut (Nyloc)** | `3.0` / `4.9` | `7.0` / `6.8` AF | — |
| **M5 Hex Nut / Lock Nut (Nyloc)** | `3.9` / `4.9` | `8.0` / `7.8` AF | — |
| **M4 Flat Washer** | `0.8` | `Ø8.8` OD × `Ø4.5` ID | — |
| **M5 Flat Washer** | `1.0` | `Ø9.8` OD × `Ø5.3` ID | — |
| **7 mm Socket Wrench** | — | `Ø11.0` OD | Clears `Ø14.0 mm` recessed Left Bridge pockets by `+3.0 mm` |

## On-Hand Bearing Stock

| Bearing | ID × OD × Width (mm) | Inner Race Land OD | Status / Allocation |
| :--- | :---: | :---: | :--- |
| **`608-2RS`** | `8 × 22 × 7` | **`Ø11.75 mm`** (Verified) | **10× allocated (1× spare, default main bearing):** 3× P_drive (2× spine + 1× left bridge), 7× smooth C-belt idlers (`P1–P5, P7, P8`). All printed contact noses capped at `≤ Ø11.3 mm`. |
| **`624ZZ`** | `4 × 13 × 5` | **`Ø6.10 mm`** (Verified) | **6× allocated (4× spare):** 2× Under-Table Pinch Bridge, 2× Rear-Reaching Upper Stabilizer Foot (`15b`), 1× Compact Ø18 mm `P6` Smooth Idler (`09f`), 1× Secondary GT2 Tensioner Idler (`12c`). All printed contact noses stepped to `≤ Ø5.86 mm`. |
| **`623ZZ`** | `3 × 10 × 4` | `Ø5.00 mm` (Nominal) | **0× allocated (~10× spare):** Arch keeper rollers (`K1–K4`) removed; belt groove + deep flat-wall U-channel arches (`19a–19d`) handle containment cleanly. |
| **`627ZZ`** | `7 × 22 × 7` | Nominal | ~10× available |
| **`685ZZ`** | `5 × 11 × 5` | Nominal | ~10× available |
| **`687ZZ`** | `7 × 14 × 5` | Nominal | ~10× available |
| **`693ZZ`** | `3 × 8 × 4` | Nominal | ~10× available |

## Drivetrain Hardware

| Component | Key Dimensions | Status |
| :--- | :--- | :---: |
| **775 DC Motor** | `Ø42.0 × 70.0 mm` can, `Ø17.5 × 5.0 mm` front boss, `29.0 mm` M4 pitch (`6.0 mm` max safe thread depth), `Ø5.0 × 16.0 mm` shaft, `8.0 mm` vents starting `17.0 mm` from rear, **magnetic flux ring `Ø44.5 mm` OD × `34.0 mm` long starting `6.0 mm` from front face**, `+10.0 mm` rear shaft/lead protrusion | **Verified** |
| **20T Metal GT2 Motor Pulley** | `Ø5.0 mm` bore, **`15.8 mm` total axial width** = `7.5 mm` hub (`Ø16.0 mm` OD, acts as inner flange) + `7.0 mm` toothed section (`6.9 mm` inner groove) + `1.3 mm` outer flange (`Ø16.0 mm` OD) | **Verified** |
| **Diamond Ring Blade** | `Ø146.05 × 1.83 × 1.83 mm` round (Taurus 3 Standard `#1042–43`) | **Nominal (not yet measured)** |
| **Primary & Secondary GT2 Belts** | Closed-loop GT2 `6.0 mm` wide × `2.0 mm` pitch (`1.5 mm` primary / `1.4 mm` secondary) | **Nominal (not yet measured)** |

## Power & Speed-Control Hardware (Amazon.ca — Caliper-Verified)

| Component | Amazon ASIN | Verified Specs & Dimensions | CAD Integration |
| :--- | :--- | :--- | :--- |
| **Henxlco 24V 10A 240W Switching PSU** | `B083QLZXPX` | **`200 × 110 × 50 mm`**. Backplate has **4× M3 mounting holes (`85 × 126 mm` spacing; viewing from back: `15 mm` from left, `10 mm` from right, `61 mm` from bottom)**. Bottom terminal strip (`15.5 mm` recess height, `27 mm` clear shroud depth from perforated front): L→R `L, N, GND, 3× COM, 3× +V, +V ADJ`; **`41 mm` from left edge (perforated view) to gap between `GND` and first `COM`**. Green Power LED `6 mm` from right edge, `20 mm` from bottom. `110V/220V` selector switch sealed inaccessible (verify `110V` before closing!). | Bolted directly via 4× `M3×8` SHCS inside drip-proof rear vertical chimney `22a_psu_backpack_housing.stl` + `22b_psu_rear_service_cover.stl` with downward-sloping 45° rain-shedding louvers, overhanging top drip roof, bottom intake vents, sealed `41 mm` AC/DC isolation barrier, and fully walled lower DC pass-through chase. |
| **RioRand 7–70V 30A PWM DC Motor Speed Controller** | `B071NQ5G71` | **Metal case `85 × 59 × 32 mm`** (PCB bottom-down, knob front) + **`5 mm` PCB sticking out left** (`90 mm` total width) carrying back-to-front: `Brake/Stop/Run` slide switch (`11 mm` housing / `13.5 mm` actuator from back edge, base top `15 mm` from bottom, `2.6 × 3.0 × 5.0 mm` tab pointing UP sliding `4 mm` L↔R, `1 mm` top clearance, `3 mm` side clearance) + `P+, P-, M+, M-` terminals (wires exit straight left, housing `10 mm` from top). **Attached knob** centered `42.5 mm` from right, `19 mm` from top, `14.5 mm` shaft/nut protrusion, `Ø12 mm` panel hole, removable `Ø23 × 15 mm` cap. **2× M3 bottom mounting holes** centered `5 mm` from back edge, `13 mm` from right edge, and `67 mm` apart (`5 mm` from left edge). `1 mm` sheet mounting slots (`3 mm` wide, `5–5.5 mm` deep) at back-right base (`4.5 mm` from back), front top-right (`6 mm` from top), and bottom front-left (`3.5 mm` from front). **Inline 30A blade fuse holder: `38 × 13 × 26 mm`**. | Side-facing dry drip-proof pod `23a_pwm_control_pod.stl` + `23b_pwm_side_cover.stl` (PCB horizontal bottom-down, bolted firmly via 2× `M3×8` SHCS through `23a`'s 3.6 mm floor shelf + zero-nut printed alignment pegs in `1 mm` slots, `Ø23 mm` knob facing right `+X` under sloped drip brow, 45° rain-shedding louvers, lower `38×13×26 mm` fuse cradle, and large Safety-Yellow external slide switch actuator `23c_pwm_switch_slider.stl` + `23e_pwm_switch_knob.stl` with `23b` slot centered at `Y = 98.0 mm`). |
