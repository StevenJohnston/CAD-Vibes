# Builder Hardware Inventory & Design Philosophy

Reference context for CAD iterations and BOM decisions. Dimensions marked **Verified** were measured directly with digital calipers; items marked **Nominal** use catalog/standard defaults until measured.

## Build Philosophy
- **3D-print as much as possible** (frame, sump, worktable, large pulleys, belt idlers, guide roller tires, spacers, clamps, knobs, throat insert, external switch actuator).
- **100% on-hand fastener compatibility:** Every bolted joint in the Ring Saw is sized to use strictly the on-hand metric fastener stock listed below (zero specialty bolt purchases required!).
- **Plastic-over-bearing blade guides:** Press-fit **3D-printed TPU 95A grooved tires over standard `624ZZ` bearings** rather than buying steel V-groove bearings (`V624ZZ`). All spacer contact noses stay strictly inside the measured inner-race land OD so zero plastic touches bearing seals/shields.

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
| **`608-2RS`** | `8 × 22 × 7` | **`Ø11.75 mm`** (Verified) | **11× allocated (default main bearing):** 3× P_drive (2× spine + 1× left bridge), 8× C-belt idlers (`P1–P8`). All printed contact noses capped at `≤ Ø11.3 mm`. |
| **`624ZZ`** | `4 × 13 × 5` | **`Ø6.10 mm`** (Verified) | **9× allocated (1× spare):** 2× Under-Table Pinch Bridge, 2× Upper Stabilizer Foot, 4× TPU V-Groove Guides (`G1–G4`), 1× Secondary GT2 Tensioner Idler (`12c`). All printed contact noses stepped to `≤ Ø5.9 mm`. |
| **`623ZZ`** | `3 × 10 × 4` | Nominal | ~10× available |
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
| **RioRand 7–70V 30A PWM DC Motor Speed Controller** | `B071NQ5G71` | **Metal case `85 × 59 × 32 mm`** (PCB bottom-down, knob front) + **`5 mm` PCB sticking out left** (`90 mm` total width) carrying back-to-front: `Brake/Stop/Run` slide switch (`11 mm` housing / `13.5 mm` actuator from back edge, base top `15 mm` from bottom, `2.6 × 3.0 × 5.0 mm` tab pointing UP sliding `4 mm` L↔R, `1 mm` top clearance, `3 mm` side clearance) + `P+, P-, M+, M-` terminals (wires exit straight left, housing `10 mm` from top). **Attached knob** centered `42.5 mm` from right, `19 mm` from top, `14.5 mm` shaft/nut protrusion, `Ø12 mm` panel hole, removable `Ø23 × 15 mm` cap. `1 mm` sheet mounting slots (`3 mm` wide, `5–5.5 mm` deep) at back-right base (`4.5 mm` from back), front top-right (`6 mm` from top), and bottom front-left (`3.5 mm` from front). **Inline 30A blade fuse holder: `38 × 13 × 26 mm`**. | Side-facing dry drip-proof pod `23a_pwm_control_pod.stl` + `23b_pwm_side_cover.stl` (PCB horizontal bottom-down, `Ø23 mm` knob facing right `+X` under sloped drip brow, 45° rain-shedding louvers, zero-nut printed alignment pegs in `1 mm` slots, lower `38×13×26 mm` fuse cradle, and large Safety-Yellow external slide switch actuator `23c_pwm_switch_slider.stl` extending `Brake/Stop/Run` right next to the speed dial). |
