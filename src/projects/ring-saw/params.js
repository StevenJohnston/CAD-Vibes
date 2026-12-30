/**
 * Parametric Ring Saw Configuration, Hardware Presets, Validation & Shareable Config Serialization.
 * Architecture: Taurus-3 style C-wrapped Primary Drive Belt (blade rides directly on grooved drive belt
 * from under worktable -> bottom sump -> rear -> over top -> into curved front splash guard -> outer return)
 * powered by a high-and-dry rear 775 DC motor + secondary GT2 timing belt reduction well above the waterline.
 */

export const BLADE_PRESETS = {
  taurus3: {
    label: 'Taurus 3 Standard / Separating #1042–43 (5.75" / Round .072")',
    bladeOD: 146.05,
    bladeThickness: 1.83,
    bladeRadialHeight: 1.83,
    bladeProfile: 'round'
  },
  'taurus3-slim': {
    label: 'Taurus 3 Slim #1044 (5.75" / Oval .062"×.072")',
    bladeOD: 146.05,
    bladeThickness: 1.57,
    bladeRadialHeight: 1.83,
    bladeProfile: 'oval'
  },
  'taurus3-dichroic': {
    label: 'Taurus 3 Dichroic #1049 (5.75" / Fine Oval .047"×.062")',
    bladeOD: 146.05,
    bladeThickness: 1.19,
    bladeRadialHeight: 1.57,
    bladeProfile: 'oval'
  },
  'taurus3-mega': {
    label: 'Taurus 3 Mega #1045 (5.75" / Teardrop .072"×.125")',
    bladeOD: 146.05,
    bladeThickness: 1.83,
    bladeRadialHeight: 3.18,
    bladeProfile: 'teardrop'
  },
  'taurus3-slicer': {
    label: 'Taurus 3 Slicer #1046 (5.75" / Flat .037"×.125")',
    bladeOD: 146.05,
    bladeThickness: 0.94,
    bladeRadialHeight: 3.18,
    bladeProfile: 'flat'
  },
  'taurus3-speed': {
    label: 'Taurus 3 Speed #1052 (5.75" / Inv. Teardrop .045"×.125")',
    bladeOD: 146.05,
    bladeThickness: 1.14,
    bladeRadialHeight: 3.18,
    bladeProfile: 'inv-teardrop'
  },
  revolution: {
    label: 'Gemini Revolution (6.5" / 165 mm)',
    bladeOD: 165.0,
    bladeThickness: 2.0,
    bladeRadialHeight: 2.2,
    bladeProfile: 'round'
  },
  compact5: {
    label: 'Compact 5" Mini (125 mm)',
    bladeOD: 125.0,
    bladeThickness: 1.6,
    bladeRadialHeight: 1.8,
    bladeProfile: 'round'
  }
};

export const BEARING_PRESETS = {
  '608-2RS': {
    label: '608-2RS (8 × 22 × 7 mm, Ø11.75 inner land) — Verified',
    bearingName: '608-2RS',
    bearingOD: 22.0,
    bearingID: 8.0,
    bearingWidth: 7.0,
    bearingInnerRaceOD: 11.75
  },
  '627ZZ': {
    label: '627ZZ (7 × 22 × 7 mm) — On-Hand Kit',
    bearingName: '627ZZ',
    bearingOD: 22.0,
    bearingID: 7.0,
    bearingWidth: 7.0,
    bearingInnerRaceOD: 11.0
  },
  '685ZZ': {
    label: '685ZZ (5 × 11 × 5 mm, M5) — On-Hand Kit',
    bearingName: '685ZZ',
    bearingOD: 11.0,
    bearingID: 5.0,
    bearingWidth: 5.0,
    bearingInnerRaceOD: 6.8
  },
  '624ZZ': {
    label: '624ZZ (4 × 13 × 5 mm, Ø6.10 inner land) — Verified',
    bearingName: '624ZZ',
    bearingOD: 13.0,
    bearingID: 4.0,
    bearingWidth: 5.0,
    bearingInnerRaceOD: 6.10
  },
  '687ZZ': {
    label: '687ZZ (7 × 14 × 5 mm) — On-Hand Kit',
    bearingName: '687ZZ',
    bearingOD: 14.0,
    bearingID: 7.0,
    bearingWidth: 5.0,
    bearingInnerRaceOD: 9.0
  },
  '623ZZ': {
    label: '623ZZ (3 × 10 × 4 mm, M3) — On-Hand Kit',
    bearingName: '623ZZ',
    bearingOD: 10.0,
    bearingID: 3.0,
    bearingWidth: 4.0,
    bearingInnerRaceOD: 5.0
  },
  '625-2RS': {
    label: '625-2RS (5 × 16 × 5 mm) — Compact',
    bearingName: '625-2RS',
    bearingOD: 16.0,
    bearingID: 5.0,
    bearingWidth: 5.0,
    bearingInnerRaceOD: 7.8
  },
  '688-2RS': {
    label: '688-2RS (8 × 16 × 5 mm) — Low-Profile',
    bearingName: '688-2RS',
    bearingOD: 16.0,
    bearingID: 8.0,
    bearingWidth: 5.0,
    bearingInnerRaceOD: 10.2
  },
  '626-2RS': {
    label: '626-2RS (6 × 19 × 6 mm)',
    bearingName: '626-2RS',
    bearingOD: 19.0,
    bearingID: 6.0,
    bearingWidth: 6.0,
    bearingInnerRaceOD: 9.5
  }
};

/**
 * Caliper-verified on-hand metric fastener & washer specs (mm).
 * Single source of truth shared across kinematics, printed nut/head pockets, reference fasteners & BOM.
 */
export const VERIFIED_FASTENERS = {
  3: {
    d: 3.0,
    hexAF: 5.4,
    hexHeadH: 2.0,
    shcsOD: 5.4,
    shcsH: 3.0,
    shcsKey: 2.5,
    nutAF: 5.5,
    nutH: 2.3,
    nylocAF: 5.5,
    nylocH: 4.0,
    lengthsHex: [8, 12, 16, 20],
    lengthsShcs: [8, 12, 16, 20]
  },
  4: {
    d: 4.0,
    hexAF: 6.9,
    hexHeadH: 3.0,
    shcsOD: 7.0,
    shcsH: 4.2,
    shcsKey: 3.0,
    nutAF: 7.0,
    nutH: 3.0,
    nylocAF: 6.8,
    nylocH: 4.9,
    washerOD: 8.8,
    washerID: 4.5,
    washerH: 0.8,
    socketWrenchOD: 11.0,
    lengthsHex: [12, 16, 20, 30],
    lengthsShcs: [8, 12, 16, 20, 25, 30, 35, 40]
  },
  5: {
    d: 5.0,
    hexAF: 8.0,
    hexHeadH: 3.7,
    shcsOD: 8.5,
    shcsH: 5.0,
    shcsKey: 4.0,
    nutAF: 8.0,
    nutH: 3.9,
    nylocAF: 7.8,
    nylocH: 4.9,
    washerOD: 9.8,
    washerID: 5.3,
    washerH: 1.0,
    lengthsHex: [16, 20, 25, 30],
    lengthsShcs: [8, 12, 16, 20]
  },
  6: { d: 6.0, hexAF: 10.0, hexHeadH: 4.0, shcsOD: 10.0, shcsH: 6.0, shcsKey: 5.0, nutAF: 10.0, nutH: 5.0, nylocAF: 10.0, nylocH: 6.0 },
  7: { d: 7.0, hexAF: 11.0, hexHeadH: 4.8, shcsOD: 11.5, shcsH: 7.0, shcsKey: 5.5, nutAF: 11.0, nutH: 5.5, nylocAF: 11.0, nylocH: 7.0 },
  8: { d: 8.0, hexAF: 13.0, hexHeadH: 5.3, shcsOD: 13.0, shcsH: 8.0, shcsKey: 6.0, nutAF: 13.0, nutH: 6.5, nylocAF: 13.0, nylocH: 8.0 }
};

export const MOTOR_PRESETS = {
  '775-dc': {
    label: '775 DC Motor (Ø42 × 70 mm, Ø44.5 flux ring, M4×29, +5 boss, +16 Ø5 shaft) — Verified',
    motorName: '775 DC 12–24V',
    motorOD: 42.0,
    motorLength: 70.0,
    motorFluxRingOD: 44.5,
    motorFluxRingLength: 34.0,
    motorFluxRingFromFront: 6.0,
    motorRearProtrusion: 10.0,
    motorSafeThreadDepth: 6.0,
    motorBossOD: 17.5,
    motorBossLength: 5.0,
    motorMountPitch: 29.0,
    motorShaftOD: 5.0,
    motorShaftLength: 16.0,
    motorMountBolt: 4.0,
    motorVentFromRear: 17.0,
    motorVentWidth: 8.0,
    motorPulleyOrientation: 'teeth-near'
  },
  '550-dc': {
    label: '550 DC Motor (Ø36 × 57 mm, M3×25, Ø3.17 shaft)',
    motorName: '550 DC 12V',
    motorOD: 36.0,
    motorLength: 57.0,
    motorFluxRingOD: 38.0,
    motorFluxRingLength: 26.0,
    motorFluxRingFromFront: 5.0,
    motorRearProtrusion: 8.0,
    motorSafeThreadDepth: 5.0,
    motorBossOD: 13.0,
    motorBossLength: 3.5,
    motorMountPitch: 25.0,
    motorShaftOD: 3.17,
    motorShaftLength: 13.0,
    motorMountBolt: 3.0,
    motorVentFromRear: 14.0,
    motorVentWidth: 6.0,
    motorPulleyOrientation: 'teeth-far'
  },
  'bldc-3536': {
    label: 'BLDC 3536 Outrunner (Ø35 × 36 mm, M3×25, Ø5 shaft)',
    motorName: 'BLDC 3536',
    motorOD: 35.0,
    motorLength: 36.0,
    motorFluxRingOD: 35.0,
    motorFluxRingLength: 0.0,
    motorFluxRingFromFront: 0.0,
    motorRearProtrusion: 4.0,
    motorSafeThreadDepth: 5.0,
    motorBossOD: 14.0,
    motorBossLength: 3.0,
    motorMountPitch: 25.0,
    motorShaftOD: 5.0,
    motorShaftLength: 15.0,
    motorMountBolt: 3.0,
    motorVentFromRear: 0.0,
    motorVentWidth: 0.0,
    motorPulleyOrientation: 'teeth-near'
  }
};

export const MOTOR_PULLEY_ORIENTATION_PRESETS = {
  'teeth-near': {
    label: 'Teeth Near Motor (Hub Outboard — Compact Belt Plane)',
    motorPulleyOrientation: 'teeth-near'
  },
  'teeth-far': {
    label: 'Teeth Far from Motor (Hub Inboard — Deep Shaft Grip)',
    motorPulleyOrientation: 'teeth-far'
  }
};

export const PRINTER_PRESETS = {
  'bambu-h2s': {
    label: 'Bambu Lab H2S (340 × 320 × 340 mm)',
    bedWidth: 340,
    bedDepth: 320,
    bedHeight: 340
  },
  'bambu-p1x1': {
    label: 'Bambu P1 / X1 / A1 (256 × 256 × 256 mm)',
    bedWidth: 256,
    bedDepth: 256,
    bedHeight: 256
  },
  'standard-220': {
    label: 'Ender 3 / Prusa MK4 (220 × 220 × 250 mm)',
    bedWidth: 220,
    bedDepth: 220,
    bedHeight: 250
  },
  'mini-180': {
    label: 'Prusa MINI / A1 Mini (180 × 180 × 180 mm)',
    bedWidth: 180,
    bedDepth: 180,
    bedHeight: 180
  }
};

export const BEARING_SNAP_PRESETS = {
  'abs-recommended': {
    label: 'ABS Wheels + TPU V-Tires (Recommended — 0.10 / 0.42 mm)',
    bearingSnapLip: 0.10,
    tpuSnapLip: 0.42
  },
  'petg-standard': {
    label: 'PETG Basic / Matte Wheels (0.26 / 0.42 mm)',
    bearingSnapLip: 0.26,
    tpuSnapLip: 0.42
  },
  'pla-tough': {
    label: 'PLA Tough+ Wheels (0.18 / 0.42 mm)',
    bearingSnapLip: 0.18,
    tpuSnapLip: 0.42
  },
  'cf-gf-rigid': {
    label: 'ABS-GF / PETG-CF / PLA-CF (Gentle 0.12 / 0.42 mm)',
    bearingSnapLip: 0.12,
    tpuSnapLip: 0.42
  },
  'tpu-all': {
    label: 'TPU 95A All Rollers (Deep 0.42 / 0.42 mm)',
    bearingSnapLip: 0.42,
    tpuSnapLip: 0.42
  },
  'none-pressfit': {
    label: 'Press-Fit Only — No Snap Lip (0.00 mm)',
    bearingSnapLip: 0.00,
    tpuSnapLip: 0.00
  }
};

export const THROAT_PRESETS = {
  'open-visibility': {
    label: 'Open-View Low-Profile (GT2-1140mm Belt, Compact 624ZZ P6 @ 132°, Swappable 32 mm Stabilizer)',
    throatPreset: 'open-visibility',
    includeUpperStabilizer: true,
    stabilizerHeightMm: 32.0
  },
  'low-stabilized': {
    label: 'Mid-Throat Low-Profile (GT2-1160mm Belt, Compact 624ZZ P6 @ 136°, Swappable 28 mm Stabilizer)',
    throatPreset: 'low-stabilized',
    includeUpperStabilizer: true,
    stabilizerHeightMm: 28.0
  },
  'tall-1140': {
    label: 'Open-View Legacy P_drive (GT2-1140mm Belt, Compact 624ZZ P6 @ 124°, Swappable 40 mm Stabilizer)',
    throatPreset: 'tall-1140',
    includeUpperStabilizer: true,
    stabilizerHeightMm: 40.0
  }
};

export const AC_ENTRY_PRESETS = {
  'cord-clamp': {
    label: '3-Prong AC Cord Strain Clamp (Printable — Zero Extra Parts)',
    acEntryStyle: 'cord-clamp'
  },
  'iec-c14-switched': {
    label: 'Switched Fused IEC C14 Inlet (27.5 × 47.5 mm Snap-In)',
    acEntryStyle: 'iec-c14-switched'
  }
};

// FROZEN PRINT BASELINE: `01b_rear_chassis_base.stl` (2026-12-23) & `01_water_sump_base.stl` remain
// physically compatible using ALL DEFAULT_PARAMS below. Never change any default parameter here that
// mutates `rear_chassis_base` geometry (03 & 03b C-frame are redesigned for open-view visibility while
// keeping their bottom 34 mm mortise tenons & cross-bolt bores 100% drop-in compatible with frozen 01b!).
export const DEFAULT_PARAMS = {
  bladePreset: 'taurus3',
  bearingPreset: '608-2RS',
  motorPreset: '775-dc',
  printerPreset: 'bambu-h2s',
  bearingSnapPreset: 'abs-recommended',
  throatPreset: 'open-visibility',

  // Diamond Ring Blade — NOMINAL catalog default (not yet caliper-measured!)
  bladeOD: 146.05,
  bladeThickness: 1.83,
  bladeRadialHeight: 1.83,
  bladeProfile: 'round',

  // Primary C-Loop Drive Belt — NOMINAL closed-loop GT2 6mm×2mm default (not yet caliper-measured!)
  primaryBeltWidth: 6.0,      // Nominal 6 mm GT2 timing belt width along X
  primaryBeltThick: 1.5,      // Nominal GT2 belt radial thickness (~0.75 mm toothed/slit side + ~0.75 mm smooth backing)

  // Bearings & Fasteners (Caliper-verified 608-2RS & 624ZZ inner race lands!)
  bearingName: '608-2RS',
  bearingOD: 22.0,
  bearingID: 8.0,
  bearingWidth: 7.0,
  bearingInnerRaceOD: 11.75,  // Verified 608-2RS inner-race land OD (all spacers capped <= Ø11.3 mm!)
  miniBearingInnerRaceOD: 6.1,// Verified 624ZZ inner-race land OD (all contact noses stepped <= Ø5.9 mm!)
  boltSize: 4.0,
  useM4IdlerBushings: true,   // 3D-print stepped Ø8->M4 idler bushings + cap washers for on-hand M4×30 hex bolts!

  // Belt Pulleys, Dual Adjustable Tensioners & Secondary Motor GT2 Reduction
  // Verified 20T Metal GT2 Pulley: 15.8 mm total = 7.5 mm hub (Ø16.0) + 7.0 mm teeth (6.9 mm groove) + 1.3 mm outer flange (Ø16.0)!
  driveWheelOD: 32.0,         // Pitch diameter of exterior TOOTHED rear primary drive gear (P_drive, CCW ~226 deg / ~31T wrap!)
  idlerWheelOD: 28.0,         // Groove diameter of standard 608-2RS smooth flanged interior C-belt idlers (P1–P5, P7–P9)
  p5IdlerOD: 28.0,            // Independent groove diameter override for upper tensioner smooth idler P5 (09e; defaults to 28.0 mm, scales up to 52.0 mm!)
  p6IdlerOD: 18.0,            // Compact splash-guard return smooth idler P6 groove OD (uses on-hand 624ZZ 4×13×5 mm bearing -> Ø21.8 mm flange for max sightline!)
  motorPulleyTeeth: 20,       // Verified on-hand 20T metal GT2 pulley on Ø5 mm motor shaft
  motorPulleyTotalWidth: 15.8,// Verified total axial width: 7.5 mm hub + 7.0 mm toothed groove + 1.3 mm outer flange!
  motorPulleyHubWidth: 7.5,   // Verified Ø16.0 mm shaft-clamping set-screw hub (inner face acts as second flange!)
  motorPulleyFlangeOD: 16.0,  // Verified Ø16.0 mm outer flange & hub OD
  motorPulleyFlangeThick: 1.3,// Verified 1.3 mm outer flange thickness
  motorPulleyGrooveWidth: 6.9,// Verified 6.9–7.0 mm inner belt groove width
  motorPulleyOrientation: 'teeth-near', // 'teeth-near' (compact belt line) | 'teeth-far' (hub inboard, deep root shaft grip!)
  drivenPulleyTeeth: 60,      // 60T printed GT2 pulley on high-and-dry P_drive shaft (3:1 reduction)
  beltWidth: 6.0,             // Nominal secondary motor GT2 timing belt width (not yet caliper-measured)
  primaryTensionerPosMm: 7.5, // Live preview travel of P5 M5×30 tensioner (0..15 mm stroke, mid-travel = 7.5 mm -> 1220 mm belt!)
  gt2TensionerPosMm: 8.0,     // Live preview downward press of secondary GT2 M5×30 backside idler tensioner (0..15 mm stroke)

  // Motor Dimensions (Caliper-verified 775 DC mounted high & dry at rear, above waterline!)
  motorName: '775 DC 12–24V',
  motorOD: 42.0,
  motorLength: 70.0,          // Verified 70 mm main body length (rear cooling vents 17..25 mm from rear end!)
  motorFluxRingOD: 44.5,      // Verified Ø44.5 mm installed magnetic flux ring OD (spine recess widened to Ø46.0 mm!)
  motorFluxRingLength: 34.0,  // Verified 34.0 mm flux ring axial length
  motorFluxRingFromFront: 6.0,// Verified flux ring starts 6.0 mm behind motor front face
  motorRearProtrusion: 10.0,  // Verified +10.0 mm rear shaft & solder-lead protrusion behind 70 mm rear face
  motorSafeThreadDepth: 6.0,  // Verified 6.0 mm max safe M4 front thread depth (M4×12 SHCS + 4 mm flange + 2 mm spacer = exact 6.0 mm!)
  motorBossOD: 17.5,          // Verified Ø17.5 mm front centering boss around shaft
  motorBossLength: 5.0,       // Verified +5.0 mm front boss protrusion past 70 mm motor face
  motorMountPitch: 29.0,      // Verified 29.0 mm center-to-center M4 mounting screw pitch
  motorShaftOD: 5.0,
  motorShaftLength: 16.0,     // Verified +16.0 mm exposed Ø5 mm shaft BEYOND the 5.0 mm front boss
  motorMountBolt: 4.0,
  motorVentFromRear: 17.0,    // Verified side cooling vents starting 17.0 mm from rear end of motor
  motorVentWidth: 8.0,        // Verified 8.0 mm wide side cooling vents (kept 100% uncovered by rear cradle!)

  // Chassis, Water Sump & Worktable
  wallThickness: 4.0,
  sumpWidth: 70.0,            // Water bath outer left-to-right width (mm; symmetrically widens around blade!)
  sumpDepth: 258.0,           // Water bath outer front-to-back depth (mm; +30 mm deeper at the front than min 228 mm to catch blade splash!)
  sumpWaterDepth: 14.0,       // Depth of bottom blade arc submerged in water bath
  tableWidth: 188.0,
  tableDepth: 270.0,          // Total front-to-back worktable depth (mm; default 270 mm = ~131 mm ahead of Taurus 3 blade)
  tableThickness: 6.0,
  includeSplashHood: true,
  includeBeltCover: true,
  includeUpperStabilizer: true,

  // Integrated Dry Drip-Proof Power Supply & Side-Facing PWM Speed Control Bay (Caliper-verified!)
  includeElectronicsBay: true,
  acEntryStyle: 'cord-clamp', // 'cord-clamp' (printable strain-relief saddle) | 'iec-c14-switched' (27.5×47.5 mm switched fused inlet)
  psuLength: 200.0,           // Verified Henxlco 24V 10A 240W PSU length (vertical convection chimney)
  psuWidth: 110.0,            // Verified Henxlco PSU width (terminals at bottom, 41 mm AC/DC barrier from AC-side edge)
  psuHeight: 50.0,            // Verified Henxlco PSU depth (front-to-back)
  pwmLength: 85.0,            // Verified RioRand 30A PWM metal case length (knob face width = 85 mm; +5 mm PCB on terminal side!)
  pwmWidth: 59.0,             // Verified RioRand PWM depth front-to-back (59 mm along X in side-facing right pod!)
  pwmHeight: 32.0,            // Verified RioRand PWM metal case height (32 mm bottom-to-top, PCB flat horizontal!)

  // Lateral Blade-Centering & Stabilization (4x 624ZZ Pinch Bearings w/ Thin TPU Tires + Deep U-Channel Belt/Blade Arches)
  stabilizerHeightMm: 32.0,   // Clear vertical gap (mm) from worktable top to bottom of swappable fixed-height upper stabilizer wheels (default 32 mm = 3.2 cm right below P6=132° visor; print 6, 15, 25, 32 mm arms for the SAME 03 spine!)
  bladeGuideClearance: 0.10,  // Per-side lateral pinch guide clearance from diamond blade face (mm)
  archBeltBackClearance: 0.30,// Radial clearance (mm) between smooth primary belt back and curved arch backing wall (19a/19c); adjusts backing wall thickness ONLY (bolt pattern & frozen 03/03b never move!)
  pinchTireWall: 1.00,        // Radial wall thickness of replaceable snap-on TPU 95A tire case encasing each 624ZZ lateral pinch bearing (1.00 mm -> Ø15.0 mm smooth diamond-safe OD; 0.00 = bare steel 624ZZ!)
  vGuideRadialGap: 0.35,      // Legacy param retained for config compatibility (TPU V-guides removed)
  vGuideGrooveOD: 21.6,       // Legacy param retained for config compatibility (TPU V-guides removed)
  keeperRollerGap: 0.05,      // Legacy param retained for config compatibility (K1–K4 keepers removed)
  archBladeSlotClearance: 0.34, // Legacy param retained for config compatibility (arches reverted to full U-channel)

  // 3D Printer Tolerances & Build Volume (Bambu Lab H2S default)
  bearingFitClearance: 0.04,  // Per-side radial clearance for rigid ABS/ABS-GF bearing seats (+0.08 mm diameter; verified on Board 1)
  absBearingShrinkagePct: 0.5,// Linear cooling shrinkage comp (%) for unfilled ABS Black bearing pockets (09a–09h, 12c; frozen ABS-GF 03/03b & TPU 17a–17h untouched!)
  tpuBearingFitClearance: 0.00,// Per-side radial clearance exclusively for flexible TPU 95A bearing pockets (17a–17d G1–G4 & 17e–17h K1–K4; 0.00 mm = snug elastomeric zero-slop grip — leaves all ABS bearing fits 100% untouched!)
  shaftPinOffset: 0.01,       // Per-side radial offset for printed male drive shaft & idler bushings (+0.01 mm radial = +0.02 mm Ø press-fit, e.g. Ø8.02 mm for 608-2RS; verified on Board 4)
  bearingSnapLip: 0.10,       // Radial snap-fit retention undercut on rigid ABS gears/wheels (mm; scaled for 624ZZ, verified on Board 9)
  tpuSnapLip: 0.42,           // Radial snap-fit retention undercut on flexible TPU 95A V-guide & keeper tires (mm; full-height raised collar gives crisp, tight snap retention!)
  boltClearance: 0.20,        // Per-side radial clearance for bolt holes (+0.40 mm diameter)
  slidingClearance: 0.25,     // Per-side clearance for sliding tensioner block & removable worktable
  mortiseClearance: 0.10,     // Per-side snug structural clearance for C-frame mortise sockets & sump floor cradle (+0.20 mm total; physically verified perfect 2026-12-23)
  dovetailClearance: 0.10,    // Per-side perpendicular cheek clearance for all rigid dovetails (01 rear tenons, 02b front legs, 22d & 23d cleats; leaves frozen 01b unchanged!)
  gt2ToothClearance: 0.06,    // Groove-width & light tip FDM clearance for printed GT2 pulleys (mm)
  gt2ToothDepth: 0.95,        // Printed GT2 pulley groove depth (0.75 mm CNC nominal; 0.95 mm recommended for FDM!)
  bedWidth: 340,
  bedDepth: 320,
  bedHeight: 340
};

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function validateParams(raw = {}) {
  const p = { ...DEFAULT_PARAMS, ...raw };

  p.bladeOD = clamp(p.bladeOD, 110, 195, DEFAULT_PARAMS.bladeOD);
  p.bladeThickness = clamp(p.bladeThickness, 0.85, 3.4, DEFAULT_PARAMS.bladeThickness);
  p.bladeRadialHeight = clamp(p.bladeRadialHeight, 1.2, 4.2, DEFAULT_PARAMS.bladeRadialHeight);
  p.bladeProfile = ['round', 'oval', 'flat', 'teardrop', 'inv-teardrop'].includes(p.bladeProfile)
    ? p.bladeProfile
    : 'round';

  p.primaryBeltWidth = clamp(p.primaryBeltWidth, 5.0, 10.0, DEFAULT_PARAMS.primaryBeltWidth);
  p.primaryBeltThick = clamp(p.primaryBeltThick, 1.0, 4.5, DEFAULT_PARAMS.primaryBeltThick);

  p.bearingOD = clamp(p.bearingOD, 10, 30, DEFAULT_PARAMS.bearingOD);
  p.bearingID = clamp(p.bearingID, 3, Math.min(12, p.bearingOD - 5), DEFAULT_PARAMS.bearingID);
  p.bearingWidth = clamp(p.bearingWidth, 3.5, 11, DEFAULT_PARAMS.bearingWidth);
  p.bearingInnerRaceOD = clamp(
    p.bearingInnerRaceOD,
    p.bearingID + 1.2,
    p.bearingOD - 2.0,
    Math.min(p.bearingOD - 2.4, p.bearingID + Math.min(3.75, (p.bearingOD - p.bearingID) * 0.30))
  );
  p.miniBearingInnerRaceOD = clamp(p.miniBearingInnerRaceOD, 5.2, 7.2, DEFAULT_PARAMS.miniBearingInnerRaceOD);
  p.boltSize = clamp(p.boltSize, 3.0, 6.0, DEFAULT_PARAMS.boltSize);
  p.useM4IdlerBushings = Boolean(p.useM4IdlerBushings);

  const minDriveOD = Math.max(24, p.bearingID + 14);
  // Smooth interior C-belt idlers have zero tooth roots, keeping >= 2.0 mm radial wall over bearing pocket
  const minIdlerOD = Math.max(18, Math.ceil((p.bearingOD + 4.0) * 2) / 2);
  const maxPulleyOD = Math.min(44, p.bladeOD * 0.28);
  p.driveWheelOD = clamp(p.driveWheelOD, minDriveOD, maxPulleyOD, DEFAULT_PARAMS.driveWheelOD);
  p.idlerWheelOD = clamp(p.idlerWheelOD, minIdlerOD, Math.max(minIdlerOD, maxPulleyOD * 0.88), Math.max(minIdlerOD, DEFAULT_PARAMS.idlerWheelOD));
  const rawHasP5 = raw && Object.prototype.hasOwnProperty.call(raw, 'p5IdlerOD') && Number.isFinite(Number(raw.p5IdlerOD));
  p.p5IdlerOD = clamp(rawHasP5 ? p.p5IdlerOD : p.idlerWheelOD, minIdlerOD, 52.0, p.idlerWheelOD);
  // Compact P6 uses 624ZZ (Ø13 mm OD -> min Ø17.0 mm groove) unless enlarged up to idlerWheelOD
  const minP6OD = 17.0;
  p.p6IdlerOD = clamp(p.p6IdlerOD, minP6OD, Math.max(minP6OD, p.idlerWheelOD), DEFAULT_PARAMS.p6IdlerOD);

  p.motorPulleyTeeth = Math.round(clamp(p.motorPulleyTeeth, 16, 36, DEFAULT_PARAMS.motorPulleyTeeth));
  p.motorPulleyTotalWidth = clamp(p.motorPulleyTotalWidth, 12.0, 24.0, DEFAULT_PARAMS.motorPulleyTotalWidth);
  p.motorPulleyHubWidth = clamp(p.motorPulleyHubWidth, 3.0, Math.max(3.5, p.motorPulleyTotalWidth - (p.beltWidth + 1.4)), DEFAULT_PARAMS.motorPulleyHubWidth);
  p.motorPulleyFlangeOD = clamp(p.motorPulleyFlangeOD, 12.0, 28.0, DEFAULT_PARAMS.motorPulleyFlangeOD);
  p.motorPulleyFlangeThick = clamp(p.motorPulleyFlangeThick, 0.8, 2.2, DEFAULT_PARAMS.motorPulleyFlangeThick);
  p.motorPulleyGrooveWidth = clamp(p.motorPulleyGrooveWidth, p.beltWidth + 0.3, 10.5, DEFAULT_PARAMS.motorPulleyGrooveWidth);
  p.motorPulleyOrientation = ['teeth-near', 'teeth-far'].includes(p.motorPulleyOrientation)
    ? p.motorPulleyOrientation
    : DEFAULT_PARAMS.motorPulleyOrientation;
  p.drivenPulleyTeeth = Math.round(clamp(p.drivenPulleyTeeth, 36, 80, DEFAULT_PARAMS.drivenPulleyTeeth));
  p.beltWidth = clamp(p.beltWidth, 5.0, 10.0, DEFAULT_PARAMS.beltWidth);
  p.primaryTensionerPosMm = clamp(p.primaryTensionerPosMm, 0.0, 15.0, DEFAULT_PARAMS.primaryTensionerPosMm);
  p.gt2TensionerPosMm = clamp(p.gt2TensionerPosMm, 0.0, 12.0, DEFAULT_PARAMS.gt2TensionerPosMm);

  p.motorOD = clamp(p.motorOD, 24, 54, DEFAULT_PARAMS.motorOD);
  p.motorLength = clamp(p.motorLength, 28, 90, DEFAULT_PARAMS.motorLength);
  p.motorFluxRingOD = clamp(p.motorFluxRingOD, p.motorOD, p.motorOD + 6.0, Math.max(p.motorOD, DEFAULT_PARAMS.motorFluxRingOD));
  p.motorFluxRingLength = clamp(p.motorFluxRingLength, 0.0, p.motorLength - 4.0, DEFAULT_PARAMS.motorFluxRingLength);
  p.motorFluxRingFromFront = clamp(p.motorFluxRingFromFront, 0.0, Math.max(0.0, p.motorLength - p.motorFluxRingLength), DEFAULT_PARAMS.motorFluxRingFromFront);
  p.motorRearProtrusion = clamp(p.motorRearProtrusion, 0.0, 20.0, DEFAULT_PARAMS.motorRearProtrusion);
  p.motorSafeThreadDepth = clamp(p.motorSafeThreadDepth, 3.5, 10.0, DEFAULT_PARAMS.motorSafeThreadDepth);
  p.motorBossOD = clamp(p.motorBossOD, 8, p.motorOD - 6, DEFAULT_PARAMS.motorBossOD);
  p.motorBossLength = clamp(p.motorBossLength, 1.0, 10.0, DEFAULT_PARAMS.motorBossLength);
  p.motorMountPitch = clamp(p.motorMountPitch, 16, p.motorOD - 4, DEFAULT_PARAMS.motorMountPitch);
  p.motorShaftOD = clamp(p.motorShaftOD, 2.5, 8.0, DEFAULT_PARAMS.motorShaftOD);
  p.motorShaftLength = clamp(p.motorShaftLength, 10, 28, DEFAULT_PARAMS.motorShaftLength);
  p.motorMountBolt = clamp(p.motorMountBolt, 2.5, 5.0, DEFAULT_PARAMS.motorMountBolt);
  p.motorVentFromRear = clamp(p.motorVentFromRear, 0.0, p.motorLength - 10.0, DEFAULT_PARAMS.motorVentFromRear);
  p.motorVentWidth = clamp(p.motorVentWidth, 0.0, Math.max(0.0, p.motorLength - p.motorVentFromRear - 4.0), DEFAULT_PARAMS.motorVentWidth);

  p.wallThickness = clamp(p.wallThickness, 2.8, 6.5, DEFAULT_PARAMS.wallThickness);
  p.sumpWidth = clamp(p.sumpWidth, 66.0, 130.0, DEFAULT_PARAMS.sumpWidth);
  p.sumpDepth = clamp(p.sumpDepth, 210.0, 326.0, DEFAULT_PARAMS.sumpDepth);
  p.sumpWaterDepth = clamp(p.sumpWaterDepth, 8.0, 22.0, DEFAULT_PARAMS.sumpWaterDepth);
  p.tableWidth = clamp(p.tableWidth, 145, 250, DEFAULT_PARAMS.tableWidth);
  p.tableDepth = clamp(p.tableDepth, 155, 340, DEFAULT_PARAMS.tableDepth);
  p.tableThickness = clamp(p.tableThickness, 4.5, 9.0, DEFAULT_PARAMS.tableThickness);
  p.includeSplashHood = Boolean(p.includeSplashHood);
  p.includeBeltCover = Boolean(p.includeBeltCover);
  p.throatPreset = ['open-visibility', 'low-stabilized', 'tall-1140'].includes(p.throatPreset)
    ? p.throatPreset
    : DEFAULT_PARAMS.throatPreset;
  p.includeUpperStabilizer = Boolean(p.includeUpperStabilizer);

  p.includeElectronicsBay = Boolean(p.includeElectronicsBay);
  p.acEntryStyle = ['cord-clamp', 'iec-c14-switched'].includes(p.acEntryStyle) ? p.acEntryStyle : 'cord-clamp';
  p.psuLength = clamp(p.psuLength, 160, 230, DEFAULT_PARAMS.psuLength);
  p.psuWidth = clamp(p.psuWidth, 90, 125, DEFAULT_PARAMS.psuWidth);
  p.psuHeight = clamp(p.psuHeight, 36, 62, DEFAULT_PARAMS.psuHeight);
  p.pwmLength = clamp(p.pwmLength, 72, 102, DEFAULT_PARAMS.pwmLength);
  p.pwmWidth = clamp(p.pwmWidth, 46, 68, DEFAULT_PARAMS.pwmWidth);
  p.pwmHeight = clamp(p.pwmHeight, 26, 44, DEFAULT_PARAMS.pwmHeight);
  p.stabilizerHeightMm = clamp(p.stabilizerHeightMm, 4.0, 40.0, DEFAULT_PARAMS.stabilizerHeightMm);
  p.bladeGuideClearance = clamp(p.bladeGuideClearance, 0.04, 0.30, DEFAULT_PARAMS.bladeGuideClearance);
  p.archBeltBackClearance = clamp(p.archBeltBackClearance, -1.00, 1.40, DEFAULT_PARAMS.archBeltBackClearance);
  p.pinchTireWall = clamp(p.pinchTireWall, 0.00, 1.50, DEFAULT_PARAMS.pinchTireWall);
  p.vGuideRadialGap = clamp(p.vGuideRadialGap, 0.0, 1.0, DEFAULT_PARAMS.vGuideRadialGap);
  p.vGuideGrooveOD = clamp(p.vGuideGrooveOD, 17.0, 24.0, DEFAULT_PARAMS.vGuideGrooveOD);
  p.keeperRollerGap = clamp(p.keeperRollerGap, 0.0, 0.50, DEFAULT_PARAMS.keeperRollerGap);
  p.archBladeSlotClearance = clamp(p.archBladeSlotClearance, 0.18, 0.65, DEFAULT_PARAMS.archBladeSlotClearance);

  p.bearingFitClearance = clamp(p.bearingFitClearance, 0.02, 0.35, DEFAULT_PARAMS.bearingFitClearance);
  p.absBearingShrinkagePct = clamp(p.absBearingShrinkagePct, 0.0, 1.5, DEFAULT_PARAMS.absBearingShrinkagePct);
  p.tpuBearingFitClearance = clamp(p.tpuBearingFitClearance, -0.08, 0.12, DEFAULT_PARAMS.tpuBearingFitClearance);
  p.shaftPinOffset = clamp(p.shaftPinOffset, -0.25, 0.10, DEFAULT_PARAMS.shaftPinOffset);
  p.bearingSnapLip = clamp(p.bearingSnapLip, 0.00, 0.45, DEFAULT_PARAMS.bearingSnapLip);
  p.tpuSnapLip = clamp(p.tpuSnapLip, 0.00, 0.60, DEFAULT_PARAMS.tpuSnapLip);
  p.boltClearance = clamp(p.boltClearance, 0.05, 0.45, DEFAULT_PARAMS.boltClearance);
  p.slidingClearance = clamp(p.slidingClearance, 0.10, 0.60, DEFAULT_PARAMS.slidingClearance);
  p.mortiseClearance = clamp(p.mortiseClearance, 0.05, 0.30, DEFAULT_PARAMS.mortiseClearance);
  p.dovetailClearance = clamp(p.dovetailClearance, 0.05, 0.30, DEFAULT_PARAMS.dovetailClearance);
  p.gt2ToothClearance = clamp(p.gt2ToothClearance, -0.04, 0.20, DEFAULT_PARAMS.gt2ToothClearance);
  p.gt2ToothDepth = clamp(p.gt2ToothDepth, 0.75, 1.15, DEFAULT_PARAMS.gt2ToothDepth);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    blade: BLADE_PRESETS,
    bearing: BEARING_PRESETS,
    motor: MOTOR_PRESETS,
    motorPulleyOrientation: MOTOR_PULLEY_ORIENTATION_PRESETS,
    printer: PRINTER_PRESETS,
    bearingSnap: BEARING_SNAP_PRESETS,
    throat: THROAT_PRESETS,
    acEntry: AC_ENTRY_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const preset = group[presetKey];
  const next = { ...currentParams, ...preset };
  if (presetGroup === 'blade') next.bladePreset = presetKey;
  if (presetGroup === 'bearing') {
    next.bearingPreset = presetKey;
    next.idlerWheelOD = Math.max(20, Math.ceil((preset.bearingOD + 5.6) * 2) / 2);
    next.p5IdlerOD = next.idlerWheelOD;
  }
  if (presetGroup === 'motor') next.motorPreset = presetKey;
  if (presetGroup === 'motorPulleyOrientation') next.motorPulleyOrientation = presetKey;
  if (presetGroup === 'printer') next.printerPreset = presetKey;
  if (presetGroup === 'bearingSnap') next.bearingSnapPreset = presetKey;
  if (presetGroup === 'throat') next.throatPreset = presetKey;
  if (presetGroup === 'acEntry') next.acEntryStyle = presetKey;
  return validateParams(next);
}

export function encodeParamsToString(params) {
  const clean = validateParams(params);
  const json = JSON.stringify(clean);
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(json)));
  }
  return Buffer.from(json, 'utf8').toString('base64');
}

export function decodeParamsFromString(str) {
  const trimmed = String(str || '').trim();
  if (!trimmed) return validateParams(DEFAULT_PARAMS);
  if (trimmed.startsWith('{')) {
    return validateParams(JSON.parse(trimmed));
  }
  const json = typeof atob === 'function'
    ? decodeURIComponent(escape(atob(trimmed)))
    : Buffer.from(trimmed, 'utf8').toString('base64');
  return validateParams(JSON.parse(json));
}
