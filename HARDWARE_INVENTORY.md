# Builder Hardware Inventory & Design Philosophy

Reference context for future CAD iterations and BOM decisions.

## Build Philosophy
- **3D-print as much as possible** (frame, sump, worktable, large pulleys, belt idlers, guide roller tires, spacers, clamps, knobs, throat insert).
- **Only buy what cannot be reliably printed:**
  1. Motor (+ PWM speed controller / power supply)
  2. Bearings (use on-hand stock below whenever possible!)
  3. Belts (primary C-drive belt + secondary GT2 timing belt)
  4. Small high-RPM gears/pulleys (e.g., 20T aluminum GT2 motor pinion — large 60T driven pulley and all C-belt pulleys are 3D-printed)
  5. Diamond ring blade & standard fasteners/shaft rod
- **Plastic-over-bearing blade guides:** For V-groove / inner-rim blade alignment guides, press-fit **3D-printed plastic (PETG/TPU) grooved tires over standard bearings** rather than buying steel V-groove bearings (`V624ZZ`). The guides act as non-contact / light-contact guard rails (`~0.35 mm` radial gap) to prevent the blade from deflecting out of line while minimizing diamond-blade wear.

## On-Hand Bearing Stock (~10× of each)
All are standard ISO metric deep-groove metal-shielded (`ZZ`) bearings:

| Bearing | ID × OD × Width (mm) | Bolt / Shaft | Notes / Current Allocation |
| :--- | :--- | :--- | :--- |
| **`624ZZ`** | `4 × 13 × 5` | M4 | **9× allocated in default saw (1× spare!):** 2× Under-Table Pinch Bridge, 2× Adjustable Upper Stabilizer Foot, 4× inside 3D-printed Stepped Belt-Flanged V-Groove Inner Guides (`G1–G4`), 1× inside Secondary GT2 Backside Tensioner Idler (`12c`) |
| **`623ZZ`** | `3 × 10 × 4` | M3 | Available (~10×) for ultra-compact rollers or micro-guides |
| **`627ZZ`** | `7 × 22 × 7` | Ø7 mm | Available (~10×); same OD & width as `608` (`22 × 7 mm`) |
| **`685ZZ`** | `5 × 11 × 5` | M5 | Available (~10×); compact M5 bore, selectable as main bearing preset |
| **`687ZZ`** | `7 × 14 × 5` | Ø7 mm | Available (~10×); thin-section Ø7 bore |
| **`693ZZ`** | `3 × 8 × 4` | M3 | Available (~10×); micro-roller / secondary guide applications |

## Power & Speed-Control Hardware (Amazon.ca)

| Component | Amazon ASIN | Key Specs & Dimensions | CAD Integration |
| :--- | :--- | :--- | :--- |
| **Henxlco 24V 10A 240W Switching PSU** | `B083QLZXPX` | `200 × 110 × 50 mm`, 630 g, passive perforated aluminum cage, 9-pos terminal strip (`L/N/GND`, `3× -V`, `3× +V`, LED, `+V ADJ`), left-side `110V/220V` selector switch (**set to `110V` before powering on!**), no AC cord/switch included | Mounted vertically behind rear dry firewall in `22a_psu_backpack_housing.stl` + `22b_psu_rear_service_cover.stl` (`+13.5 mm` elevated dry floor, internal AC/DC isolation barrier, left `110V` switch window, printable `22c_ac_cord_strain_clamp.stl` or optional switched IEC C14 inlet, locked to existing sump rear foot holes via `22d_dock_base_tie_bracket.stl` — zero sump re-print!) |
| **RioRand 7–70V 30A PWM DC Motor Speed Controller** | `B071NQ5G71` | `86.4 × 58.4 × 35.6 mm` (`3.4" × 2.3" × 1.4"`), green anodized perforated aluminum case, 12 kHz PWM, 4-pos terminal block (`P+, P-, M+, M-`) + PCB-edge 3-position `Run / Stop / Brake` slide switch on `58.4 mm` short edge, detachable `15 cm` `B100K` rotary potentiometer, inline 30A blade fuse | Housed vertically in right-side dry `23a_pwm_control_pod.stl` + `23b_pwm_side_cover.stl` (strictly flush inside `188 mm` worktable width, with `Run/Stop/Brake` finger access window, snap-in 30A fuse caddy, and 45° safety-yellow `23c_speed_dial_faceplate.stl` mounting the 15 cm remote speed knob right behind the right worktable corner) |
