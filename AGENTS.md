# Workspace Rules — CAD-Vibes / Stained Glass Ring Saw

## Ring Saw: Printed & Frozen Parts (DO NOT MODIFY)

Some Ring Saw parts have already been **physically 3D-printed** with all `DEFAULT_PARAMS` from `src/projects/ring-saw/params.js`. Any future fit, clearance, or alignment adjustments discovered during assembly **must be made exclusively to unprinted mating parts — NEVER to a frozen printed part.**

| Part File | Part ID | Status | Printed Baseline |
| :--- | :--- | :--- | :--- |
| `01b_rear_chassis_base.stl` | `rear_chassis_base` | **PRINTED & FROZEN** (2026-12-23) | All `DEFAULT_PARAMS` (`rearStartY = 116.12`, `rearChassisOuterY = 204.0`, `mortiseClearance = 0.10` **verified perfect**, twin female front dovetail slots `slotNeckHalfX = 5.810`, `slotHeadHalfX = 9.435`, `slotDepth = 7.25`, rear Station 3 PSU dovetail rail `centerX = -12.75`, `neckHalfX = 12.0`, `headHalfX = 17.5`, `depth = 5.5`) |
| `03_cframe_drive_spine.stl` | `cframe_drive_spine` | **PRINTED & FROZEN** (2026-12-30, commit `1b57242`) | Low-profile `open-visibility` (`GT2-1140mm` belt, `cframeTopZ = 271 mm`, compact `624ZZ` `P6` @ `132°`, 8 smooth idlers `P1–P8`, compact high-tucked fixed `-X` stabilizer socket for swappable fixed-height `15_upper_stabilizer_*.stl` arms, two-stage arch bolting, 4× identical straight-on `+X` snap pins, front-side 20 mm vertical M4 accessory slot on `+X` w/ flush `-X` captive hex track, restored flat-dipping lower sump bridge, zero V-guides); mesh hash `e8847e58471a759b`. |
| `03b_cframe_left_bridge.stl` | `cframe_left_bridge` | **PRINTED & FROZEN** (2026-12-30, commit `1b57242`) | Low-profile `open-visibility` (compact `11.0 mm` `P6` nose @ `132°`, 8 smooth idlers `P1–P8`, restored flat-dipping lower sump bridge, wide-open upper inner C-mouth, zero arch/V-guide holes); mesh hash `481af1d99c46fef7`. |

### Strict Rules for Frozen Printed Parts (`01b`, `03`, `03b`)

1. **Never alter geometry of `rear_chassis_base` (`01b`)** in `src/projects/ring-saw/parts/housing-base.js`, or **`cframe_drive_spine` (`03`) / `cframe_left_bridge` (`03b`)** in `src/projects/ring-saw/parts/throat-arm.js` (and keep `01_water_sump_base.stl` drop-in compatible!).
2. **Never alter shared kinematics or `DEFAULT_PARAMS` values that mutate `01b`, `03`, or `03b`** — including:
   - **`01b_rear_chassis_base.stl`:**
     - Envelope & deck (`sumpLeftOuterX = -34.5`, `rearChassisLeftX = -61.0`, `sumpRightOuterX = 35.5`, `rearStartY = 116.12`, `rearChassisOuterY = 204.0`, `baseFloorZ = 10.5`, `tableBottomZ = 119.375`)
     - Twin front female dovetail glue slots (`tenonXs = [-18.4, 19.4]`, `slotNeckHalfX = 5.810`, `slotHeadHalfX = 9.435`, `slotDepth = 7.25`, roofs `Z = 72.575 / 76.475 / 84.175`)
     - Rear Station 3 PSU male dovetail rail (`wallY = 204.0`, `centerX = -12.75`, `neckHalfX = 12.0`, `headHalfX = 17.5`, `depth = 5.5`, `Z = 14.5 / 20.0 / 25.5..72.075`)
     - Both 34 mm C-frame mortise sockets (`mortiseClearance = 0.10` **physically verified perfect**), 3× cross-bolt channels & captive top-drop nut slots, dual vaulted underside bay, and raised 45° motor-cradle V-rail (`motorCradle.track`)
   - **`03_cframe_drive_spine.stl` & `03b_cframe_left_bridge.stl`:**
     - All `X` planes (`spineInnerX = 7.895`, `spineOuterX = 25.895`, `leftBridgeInnerX = -7.895`, `leftBridgeOuterX = -14.895`, `wCore0 = 4.2`, `wCore1 = 10.8`)
     - All 8 idler stations `P1–P8` (incl. `P6` @ `132°` `(-55.4, 188.4)`), `P_drive`, `P5` tensioner slot, 4× snap pins, 5× arch rail bores & 4× curved arc keys, fixed `-X` stabilizer socket, front `+X` vertical M4 accessory slot, and restored lower bridge outline
3. **Decouple mating parts instead of changing shared frozen variables.** If a mating fit needs tuning, introduce or edit a dedicated offset/dimension on the **unprinted mating part** rather than changing a shared parameter (`mortiseClearance`, `slidingClearance`, `boltClearance`, `kin.cframeMortise`, `kin.baseSplit` female slot fields, `spineInnerX`, `leftBridgeInnerX`, etc.) that would regenerate `01b`, `03`, or `03b` differently:
   - Rear base twin-dovetail glue fit → adjust male tenons on `01_water_sump_base.stl` (never `01b`'s female slots!)
   - Rear PSU dovetail cleat fit → adjust `22d_psu_dovetail_mount.stl` (never `01b`'s Station 3 rail!)
   - Pulley / shroud / arch / stabilizer fit → adjust the unprinted mating parts (`09a–09h`, `10a/10b`, `06`, `19a–19d`, `15_*`) — NEVER `03` or `03b`!
4. **Always verify freeze integrity** after any Ring Saw edit by confirming `01b_rear_chassis_base.stl` (`f06549d76d55b5e7`), `03_cframe_drive_spine.stl` (`e8847e58471a759b`), and `03b_cframe_left_bridge.stl` (`481af1d99c46fef7`) all produce bit-identical mesh hashes matching `HARDWARE_INVENTORY.md`.

## Project Context

- Always consult `HARDWARE_INVENTORY.md` for caliper-verified hardware dimensions, on-hand fastener/bearing stock, and frozen printed-part baselines before modifying Ring Saw CAD files.
