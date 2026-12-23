# Workspace Rules — CAD-Vibes / Stained Glass Ring Saw

## Ring Saw: Printed & Frozen Parts (DO NOT MODIFY)

Some Ring Saw parts have already been **physically 3D-printed** with all `DEFAULT_PARAMS` from `src/projects/ring-saw/params.js`. Any future fit, clearance, or alignment adjustments discovered during assembly **must be made exclusively to unprinted mating parts — NEVER to a frozen printed part.**

| Part File | Part ID | Status | Printed Baseline |
| :--- | :--- | :--- | :--- |
| `03_cframe_drive_spine.stl` | `cframe_drive_spine` | **PRINTED & FROZEN** (2026-12-21) | All `DEFAULT_PARAMS` (`taurus3`, `608-2RS`, `775-dc`, `low-stabilized`, `bearingFitClearance: 0.04`, `boltClearance: 0.20`, `slidingClearance: 0.25`, `mortiseClearance: 0.10`) |
| `03b_cframe_left_bridge.stl` | `cframe_left_bridge` | **PRINTED & FROZEN** (2026-12-23) | All `DEFAULT_PARAMS` (`leftBridgeInnerX = -7.895`, `leftBridgeOuterX = -14.895`, `leftBridgeWall = 3.0`, `leftBridgeThick = 7.0`, `leftBridgeDrivePocketD = 8.0525`, `bearingSnapLip = 0.10`, `mortiseClearance = 0.10` **verified perfect**) |
| `01b_rear_chassis_base.stl` | `rear_chassis_base` | **PRINTED & FROZEN** (2026-12-23) | All `DEFAULT_PARAMS` (`rearStartY = 116.12`, `rearChassisOuterY = 204.0`, `mortiseClearance = 0.10` **verified perfect**, twin female front dovetail slots `slotNeckHalfX = 5.810`, `slotHeadHalfX = 9.435`, `slotDepth = 7.25`, rear Station 3 PSU dovetail rail `centerX = -12.75`, `neckHalfX = 12.0`, `headHalfX = 17.5`, `depth = 5.5`) |

### Strict Rules for Frozen Printed Parts (`03`, `03b`, `01b`)

1. **Never alter geometry of `cframe_drive_spine` (`03`), `cframe_left_bridge` (`03b`), or `rear_chassis_base` (`01b`)** in `src/projects/ring-saw/parts/throat-arm.js` or `src/projects/ring-saw/parts/housing-base.js`.
2. **Never alter shared kinematics or `DEFAULT_PARAMS` values that mutate `03`, `03b`, or `01b`** — including:
   - **`03_cframe_drive_spine.stl`:**
     - Spine X planes & wall depths (`spineInnerX = 7.895`, `spineOuterX = 25.895`, `spineThick = 18.0`, `wCore0 = 4.2`, `wCore1 = 10.8`, `wCoverNut = 10.0`, `wDriveOuterPocket = 10.8`, `zFlangeStart = 14.0`, `bPocketD = 7.2`)
     - Outer silhouette, C-mouth, top/rear envelopes (`cframeTopZ = 272.0`, `cframeRearY = 202.5`, `zMotorTop = 211.0`, `zMotorPodTop = 187.0`, `sumpCradle.zSeat = 16.020`)
     - `P_drive` bearing bore (`Y = 73.162, Z = 195.100`, `bearingPocketR = 11.04`, `driveCenterBoreR = 8.2`)
     - All 7 fixed idler centers & pockets (`P1–P4, P6–P8`, `idlerAxleClearanceR = 2.2`, `idlerHexAF = 7.25`)
     - `P5` primary tensioner slot & M5 channel (`Y = 9.917`, `W = 18.0`, `Z = 223.730..266.930`)
     - Secondary GT2 tensioner slot, recessed flange pocket & captive M5 nut pocket (`Y = 137.0`, `W = 11.4`, `Z = 172.0..200.0`, recess `W = 13.9 × Z = 170.85..201.15 × D = 2.3`, nut `Z = 202.95..207.35`)
     - 775 motor recess & ±3.0 mm mount slots (`Y = 170.452, Z = 151.880`, `motorRecessR = 23.0`, pilot `Ø18.3`, M4 pitch `29.0`)
     - Belt-cover 3× bolts, captive hexes & `+X` 45° conical locating sockets (`(194.952, 179.380)`, `(194.952, 127.380)`, `(55.162, 224.644)`)
     - Splash-shroud 4× integral `-X` 45° mushroom bayonet pins (`neckR = 3.0`, `headR = 4.3`, `totalH = 5.0`)
     - Curved belt-guide-rail 5× M4 bores (`L1–L3, U1–U2`) & 4× `-X` curved arc registration keys (`r = 74.025..75.425`, `keyH = 1.6`)
     - V-guide `G1–G4` ±2.0 mm radial M4 slots & captive hex channels
     - Upper stabilizer blade-tangent M4 slot, inner nut track & outer `8.0 mm` guide channel
     - Integral bottom mortise tenon (`Y = 120.6..196.9`, `Z = 85.875..119.375`) & 2× cross-bolt bores (`Y = 154.0` and `Y = 190.0` at `Z = 100.375`)
   - **`03b_cframe_left_bridge.stl`:**
     - Plate X planes (`leftBridgeInnerX = -7.895`, `leftBridgeOuterX = -14.895`, `leftBridgeWall = 3.0`, `leftBridgeThick = 7.0`, `leftBridgeDriveOuterX = -18.9475`, `leftBridgeDrivePocketD = 8.0525`, `bearingSnapLip = 0.10`)
     - All `Ø14.0 mm` recessed Nyloc socket pockets & slots (`P1–P8`, `G1–G4`, `L1–L3`, `U1–U2`), `P5` vertical slot, outboard `P_drive` bearing collar
     - Integral bottom mortise tenon (`Y = 120.6..130.9`, `Z = 85.875..119.375`, `yLeftFootRear = 131.8`) & cross-bolt bore (`Y = 126.0, Z = 100.375`)
   - **`01b_rear_chassis_base.stl`:**
     - Envelope & deck (`sumpLeftOuterX = -34.5`, `rearChassisLeftX = -61.0`, `sumpRightOuterX = 35.5`, `rearStartY = 116.12`, `rearChassisOuterY = 204.0`, `baseFloorZ = 10.5`, `tableBottomZ = 119.375`)
     - Twin front female dovetail glue slots (`tenonXs = [-18.4, 19.4]`, `slotNeckHalfX = 5.810`, `slotHeadHalfX = 9.435`, `slotDepth = 7.25`, roofs `Z = 72.575 / 76.475 / 84.175`)
     - Rear Station 3 PSU male dovetail rail (`wallY = 204.0`, `centerX = -12.75`, `neckHalfX = 12.0`, `headHalfX = 17.5`, `depth = 5.5`, `Z = 14.5 / 20.0 / 25.5..72.075`)
     - Both 34 mm C-frame mortise sockets (`mortiseClearance = 0.10` **physically verified perfect**), 3× cross-bolt channels & captive top-drop nut slots, dual vaulted underside bay, and raised 45° motor-cradle V-rail (`motorCradle.track`)
3. **Decouple mating parts instead of changing shared frozen variables.** If a mating fit needs tuning, introduce or edit a dedicated offset/dimension on the **unprinted mating part** rather than changing a shared parameter (`mortiseClearance`, `slidingClearance`, `bearingFitClearance`, `boltClearance`, `kin.cframeMortise`, `kin.baseSplit` female slot fields, etc.) that would regenerate `03`, `03b`, or `01b` differently:
   - Rear base twin-dovetail glue fit → adjust male tenons on `01_water_sump_base.stl` (never `01b`'s female slots!)
   - Rear PSU dovetail cleat fit → adjust `22d_psu_dovetail_mount.stl` (never `01b`'s Station 3 rail!)
   - Sump bottom cradle fit → adjust `01_water_sump_base.stl`
   - Double-shear axial stack / pulley / bearing fit → adjust `07b`, `08b`–`08e`, `09*`, `10a`/`10b` (never `03` or `03b`!)
   - Primary P5 tensioner fit → adjust `04_upper_tensioner_block.stl` / `05_tensioner_knob.stl`
   - Secondary GT2 tensioner fit → adjust `12a_gt2_tensioner_block.stl` / `12b`–`12d`
   - Belt cover alignment / clearance → adjust `12_upper_belt_cover.stl`
   - Splash shroud bayonet fit → adjust `06_full_splash_shroud.stl`
   - Belt guide rail & arc key fit → adjust `19a`–`19d`
   - V-guide / upper stabilizer fit → adjust `17*`/`18*` or `15a`–`15c`
   - Motor mounting / standoff / rear support → adjust `11_motor_rear_cradle.stl`, `11b`, `11c`
4. **Always verify freeze integrity** after any Ring Saw edit by confirming `03_cframe_drive_spine.stl`, `03b_cframe_left_bridge.stl`, and `01b_rear_chassis_base.stl` produce identical mesh hashes and match the frozen baselines recorded in `HARDWARE_INVENTORY.md`.

## Project Context

- Always consult `HARDWARE_INVENTORY.md` for caliper-verified hardware dimensions, on-hand fastener/bearing stock, and frozen printed-part baselines before modifying Ring Saw CAD files.
