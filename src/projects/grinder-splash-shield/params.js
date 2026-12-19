/**
 * Parametric Inland Stained Glass Grinder Splash Shield Configuration & Presets.
 *
 * Default geometry matches the user's exact specification (converted to CAD mm):
 *   - Outer Width (X):       15.0"  = 381.0 mm
 *   - Outer Depth (Y):       13.0"  = 330.2 mm
 *   - Outer Height (Z):      13.0"  = 330.2 mm  (NO TOP — 100% open top & open front!)
 *   - Grinder Foot Spacing:   9.5" L-R (241.3 mm) × 7.5" F-B (190.5 mm)
 *   - Grinder Foot Diameter:  2.0" (50.8 mm) + clearance so feet poke cleanly through the floor
 *                             and mate directly with the tabletop (Z = 0)
 *   - Power Cord Pass-Through: Rear wall circular cutout sized for a 3-prong grounded plug
 *                             + optional 2-piece snap-in splash grommet
 */

export const GRINDER_PRESETS = {
  'inland-wiz': {
    label: 'Inland Grinder — 15"×13"×13" (9.5"×7.5" Feet, 2" Ø)',
    enclosureWidth: 381.0,
    enclosureDepth: 330.2,
    enclosureHeight: 330.2,
    footSpacingX: 241.3,
    footSpacingY: 190.5,
    footDiameter: 50.8,
    footClearance: 3.2,
    footOffsetY: 0.0,
    cordHoleDia: 42.0,
    cordOffsetX: 0.0,
    cordHeightZ: 44.0
  },
  'inland-compact': {
    label: 'Inland Compact — 14"×12"×12" (9.5"×7.5" Feet, 2" Ø)',
    enclosureWidth: 355.6,
    enclosureDepth: 304.8,
    enclosureHeight: 304.8,
    footSpacingX: 241.3,
    footSpacingY: 190.5,
    footDiameter: 50.8,
    footClearance: 3.2,
    footOffsetY: 0.0,
    cordHoleDia: 42.0,
    cordOffsetX: 0.0,
    cordHeightZ: 44.0
  },
  'inland-tall': {
    label: 'Inland Tall Shield — 16"×14"×15" (9.5"×7.5" Feet)',
    enclosureWidth: 406.4,
    enclosureDepth: 355.6,
    enclosureHeight: 381.0,
    footSpacingX: 241.3,
    footSpacingY: 190.5,
    footDiameter: 50.8,
    footClearance: 3.2,
    footOffsetY: 0.0,
    cordHoleDia: 42.0,
    cordOffsetX: 0.0,
    cordHeightZ: 44.0
  }
};

export const BUILD_MODE_PRESETS = {
  'modular-interlock': {
    label: 'Modular Interlocking Kit (Zero-Support Flat Panels)'
  },
  'single-piece': {
    label: 'Single-Piece Monolithic Shell (Large Printer / Slicer Cut)'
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
  'large-420': {
    label: 'Large Format 420 (420 × 420 × 420 mm)',
    bedWidth: 420,
    bedDepth: 420,
    bedHeight: 420
  }
};

export const FOOT_PATTERN_PRESETS = {
  'smooth': {
    label: 'Smooth (Flat Circular TPU Pad)'
  },
  'spikey': {
    label: 'Spikey (Blunted 45° Pyramids — No Flat Rim/Valleys)'
  },
  'grid': {
    label: 'Grid (Full 45° V-Ridge Crosshatch — No Flat Spots)'
  }
};

export const DEFAULT_PARAMS = {
  grinderPreset: 'inland-wiz',
  buildMode: 'modular-interlock',
  printerPreset: 'bambu-h2s',

  // Overall Outer Enclosure Dimensions (mm) — 15" W × 13" D × 13" H, NO TOP
  enclosureWidth: 381.0,        // 15.0 in (left-to-right outer width, X)
  enclosureDepth: 330.2,        // 13.0 in (front-to-back outer depth, Y)
  enclosureHeight: 330.2,       // 13.0 in (total wall height from tabletop, Z; open top!)

  // Inland Grinder Foot Locator Pockets (Sealed Floor + Center M12 T14 Threads for Separate Feet!)
  footSpacingX: 241.3,          // 9.5 in center-to-center left-to-right (X)
  footSpacingY: 190.5,          // 7.5 in center-to-center front-to-back (Y)
  footDiameter: 50.8,           // ~2.0 in nominal rubber foot diameter
  footClearance: 3.2,           // Locator ring inner diameter clearance (54.0 mm ID ring)
  footOffsetY: 0.0,             // Front(-)/Back(+) shift of the 4-foot pattern relative to floor center
  footDripRimHeight: 2.5,       // Raised locator / drip-dam ring around each grinder foot pocket
  sealFootPockets: true,        // Seal the floor under the 4 feet (protects cooling) & add center threads!
  footThreadDia: 12.0,          // Angle-izer M12 coarse FDM thread major diameter (mm)
  footThreadPitch: 2.8,         // Coarse 45° FDM thread pitch matching Angle-izer (mm)
  footThreadClearance: 0.14,    // Radial internal thread clearance (T14 = 0.14 mm, snugger than T16!)
  footThreadBossHeight: 5.0,    // Low center boss inside grinder foot cone for 9 mm thread engagement (0 = flush)
  includeThreadedFeet: true,    // Generate 4 separate thread-in custom feet (print in TPU 95A or PETG!)
  footPadDia: 36.0,             // Thread-in custom foot pad outer diameter (mm; Radius = Ø/2)
  footPadHeight: 2.4,           // Thread-in custom foot pad thickness beneath floor (mm; thin TPU >= 0.8 mm!)
  footPadPattern: 'smooth',     // Bottom grip surface pattern: 'smooth' | 'spikey' | 'grid'

  // Bottom Floor Material-Saving Center Circular Cutout & Raised Splash Lip
  includeCenterCutout: true,    // Carve circular center cutout under grinder body to save filament
  centerCutoutDia: 165.0,       // Center circular cutout diameter (mm)
  centerCutoutLipHeight: 4.5,   // Raised circular drip-dam lip around center cutout (mm)

  // Ergonomic 45° Front-Top Side Wall Cut & Corner Rigidity Bracing
  frontTopChamfer: 80.0,        // 45° angled cut leg off front-top corners of Left & Right walls (mm; 0 = square)
  includeCornerBraces: true,    // Add long gusseted corner braces, tall buttress towers & positive peg locks
  cornerBraceArmLength: 120.0,  // Length of each Top Rear Corner Brace Cap arm along Back & Side walls (mm)
  cornerGussetSize: 68.0,       // 45° top rear corner gusset leg length (mm; bottom gussets scale proportionally)
  cornerPostArm: 48.0,          // Wrap-around arm length of full-height Rear Corner Posts & Floor Buttresses (mm)
  cornerTowerHeight: 48.0,      // Monolithic corner buttress tower height molded into all 4 floor tiles (mm)

  // Rear Power Cord Pass-Through Hole (Back Wall)
  cordHoleDia: 42.0,            // Sized for a standard 3-prong NEMA 5-15 plug head
  cordOffsetX: 0.0,             // Horizontal offset from back-wall center (-Left / +Right)
  cordHeightZ: 44.0,            // Center height above tabletop (Z = 0)
  cordPassDia: 9.5,             // Inner bore of the optional 2-piece snap-in cord splash grommet
  includeCordGrommet: true,     // Printable 2-piece snap-in splash grommet that closes around the cord

  // Shell Thickness, Drip Lip & Modular Interlock Details
  wallThickness: 4.0,           // Left / Back / Right wall thickness (mm)
  floorThickness: 4.0,          // Bottom floor plate thickness (thin so grinder feet touch tabletop!)
  frontDripLipHeight: 6.0,      // Low front spill-containment lip along floor front edge (0 = open flush)
  channelHeight: 10.0,          // Height of integral floor U-channel wall tracks (mm)
  fitClearance: 0.25,           // Dovetail & vertical peg interlock fit clearance (mm)
  bracePanelClearance: 0.20,    // Per-side clearance between braces/channels and wall panes (slot = wall + 2×clr)
  includeTopRimRails: true,     // Sleek perimeter U-channel edge caps along wall tops (top stays 100% open!)
  includeWallDripLip: true,     // Separate slot-in watershed drip lip rails (keeps all walls 100% flat for Engineering Plate!)

  // Printer Build Volume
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
  const p = { ...DEFAULT_PARAMS, ...(raw || {}) };

  if (!GRINDER_PRESETS[p.grinderPreset]) p.grinderPreset = DEFAULT_PARAMS.grinderPreset;
  if (!BUILD_MODE_PRESETS[p.buildMode]) p.buildMode = DEFAULT_PARAMS.buildMode;
  if (!PRINTER_PRESETS[p.printerPreset]) p.printerPreset = DEFAULT_PARAMS.printerPreset;

  p.enclosureWidth = clamp(p.enclosureWidth, 240, 560, DEFAULT_PARAMS.enclosureWidth);
  p.enclosureDepth = clamp(p.enclosureDepth, 220, 500, DEFAULT_PARAMS.enclosureDepth);
  p.enclosureHeight = clamp(p.enclosureHeight, 180, 500, DEFAULT_PARAMS.enclosureHeight);

  p.wallThickness = clamp(p.wallThickness, 2.4, 7.0, DEFAULT_PARAMS.wallThickness);
  p.floorThickness = clamp(p.floorThickness, 2.4, 10.0, DEFAULT_PARAMS.floorThickness);
  p.frontDripLipHeight = clamp(p.frontDripLipHeight, 0.0, 25.0, DEFAULT_PARAMS.frontDripLipHeight);
  p.channelHeight = clamp(p.channelHeight, 6.0, 18.0, DEFAULT_PARAMS.channelHeight);
  p.fitClearance = clamp(p.fitClearance, 0.00, 0.50, DEFAULT_PARAMS.fitClearance);
  p.bracePanelClearance = clamp(p.bracePanelClearance, 0.05, 0.60, DEFAULT_PARAMS.bracePanelClearance);
  p.includeTopRimRails = Boolean(p.includeTopRimRails);
  p.includeWallDripLip = Boolean(p.includeWallDripLip);

  p.footDiameter = clamp(p.footDiameter, 20.0, 85.0, DEFAULT_PARAMS.footDiameter);
  p.footClearance = clamp(p.footClearance, 0.5, 16.0, DEFAULT_PARAMS.footClearance);
  const footHoleR = 0.5 * (p.footDiameter + p.footClearance);
  const sideRailReserve = 12.0 + p.wallThickness;

  const maxFootSpanX = Math.max(40, p.enclosureWidth - 2 * (sideRailReserve + footHoleR + 4.0));
  const minFootSpanX = Math.min(maxFootSpanX, Math.max(40, 2 * footHoleR + 24.0));
  p.footSpacingX = clamp(p.footSpacingX, minFootSpanX, maxFootSpanX, Math.min(DEFAULT_PARAMS.footSpacingX, maxFootSpanX));

  const maxFootSpanY = Math.max(40, p.enclosureDepth - 2 * (sideRailReserve + footHoleR + 4.0));
  const minFootSpanY = Math.min(maxFootSpanY, Math.max(40, 2 * footHoleR + 24.0));
  p.footSpacingY = clamp(p.footSpacingY, minFootSpanY, maxFootSpanY, Math.min(DEFAULT_PARAMS.footSpacingY, maxFootSpanY));

  const maxFootOffY = Math.max(0, (p.enclosureDepth * 0.5) - (p.footSpacingY * 0.5 + footHoleR + sideRailReserve + 4.0));
  p.footOffsetY = clamp(p.footOffsetY, -maxFootOffY, maxFootOffY, DEFAULT_PARAMS.footOffsetY);
  p.footDripRimHeight = clamp(p.footDripRimHeight, 0.0, 12.0, DEFAULT_PARAMS.footDripRimHeight);

  // Sealed foot pockets + Angle-izer M12 T14 center threads & separate custom thread-in feet
  p.sealFootPockets = Boolean(p.sealFootPockets);
  p.footThreadDia = clamp(p.footThreadDia, 10.0, Math.min(24.0, footHoleR * 1.4), DEFAULT_PARAMS.footThreadDia);
  p.footThreadPitch = clamp(p.footThreadPitch, 2.0, 3.2, DEFAULT_PARAMS.footThreadPitch);
  p.footThreadClearance = clamp(p.footThreadClearance, 0.08, 0.36, DEFAULT_PARAMS.footThreadClearance);
  p.footThreadBossHeight = clamp(p.footThreadBossHeight, 0.0, 9.0, DEFAULT_PARAMS.footThreadBossHeight);
  p.includeThreadedFeet = Boolean(p.includeThreadedFeet);
  p.footPadDia = clamp(p.footPadDia, Math.max(14.0, p.footThreadDia + 3.0), 72.0, DEFAULT_PARAMS.footPadDia);
  p.footPadHeight = clamp(p.footPadHeight, 0.8, 20.0, DEFAULT_PARAMS.footPadHeight);
  if (!FOOT_PATTERN_PRESETS[p.footPadPattern]) p.footPadPattern = DEFAULT_PARAMS.footPadPattern;

  // Center floor circular cutout + raised drip-dam lip (safely clears all 4 foot collars & seam dovetails)
  p.includeCenterCutout = Boolean(p.includeCenterCutout);
  p.centerCutoutLipHeight = clamp(p.centerCutoutLipHeight, 0.0, 12.0, DEFAULT_PARAMS.centerCutoutLipHeight);
  const footCollarOuterR = footHoleR + 2.6;
  const centerLipWall = 3.0;
  const innerTrackEnd = 6.0 + p.wallThickness + 2.0 * p.bracePanelClearance;
  const halfFootX = p.footSpacingX * 0.5;
  const minFootDistFromOrigin = Math.min(
    Math.hypot(halfFootX, p.footOffsetY - p.footSpacingY * 0.5),
    Math.hypot(halfFootX, p.footOffsetY + p.footSpacingY * 0.5)
  );
  const maxRFromFeet = minFootDistFromOrigin - footCollarOuterR - centerLipWall - 8.0;
  const seamReserve = p.buildMode === 'modular-interlock' ? 36.0 : 14.0;
  const minHalfInner = Math.min(p.enclosureWidth * 0.5, p.enclosureDepth * 0.5) - innerTrackEnd;
  const maxRFromSeam = minHalfInner - centerLipWall - seamReserve;
  const maxCenterCutoutDia = Math.max(40.0, Math.min(260.0, Math.floor(2.0 * Math.min(maxRFromFeet, maxRFromSeam))));
  p.centerCutoutDia = clamp(p.centerCutoutDia, 40.0, maxCenterCutoutDia, Math.min(DEFAULT_PARAMS.centerCutoutDia, maxCenterCutoutDia));

  // Ergonomic 45° front-top chamfer & structural corner bracing
  p.includeCornerBraces = Boolean(p.includeCornerBraces);
  const maxFrontChamfer = Math.max(
    0.0,
    Math.min(
      160.0,
      p.enclosureDepth * 0.5 - 45.0,
      (p.enclosureHeight - p.floorThickness) * 0.48 - 25.0
    )
  );
  p.frontTopChamfer = clamp(p.frontTopChamfer, 0.0, maxFrontChamfer, Math.min(DEFAULT_PARAMS.frontTopChamfer, maxFrontChamfer));

  p.bedWidth = clamp(p.bedWidth, 160, 600, DEFAULT_PARAMS.bedWidth);
  p.bedDepth = clamp(p.bedDepth, 160, 600, DEFAULT_PARAMS.bedDepth);
  p.bedHeight = clamp(p.bedHeight, 160, 600, DEFAULT_PARAMS.bedHeight);

  const minBedXY = Math.min(p.bedWidth, p.bedDepth);
  const maxPostArm = Math.max(24.0, Math.min(110.0, p.enclosureWidth * 0.5 - 22.0, p.enclosureDepth * 0.5 - 22.0));
  p.cornerPostArm = clamp(p.cornerPostArm, 24.0, maxPostArm, Math.min(DEFAULT_PARAMS.cornerPostArm, maxPostArm));

  const maxTowerH = Math.max(24.0, Math.min(110.0, p.enclosureHeight * 0.36, p.bedHeight - p.floorThickness - 20.0));
  p.cornerTowerHeight = clamp(p.cornerTowerHeight, Math.max(18.0, p.channelHeight), maxTowerH, Math.min(DEFAULT_PARAMS.cornerTowerHeight, maxTowerH));

  const maxBraceArm = Math.max(
    p.cornerPostArm + 12.0,
    Math.min(
      240.0,
      minBedXY - 16.0,
      Math.max(p.enclosureWidth * 0.5, p.enclosureDepth - p.frontTopChamfer)
    )
  );
  p.cornerBraceArmLength = clamp(
    p.cornerBraceArmLength,
    Math.max(40.0, p.cornerPostArm + 6.0),
    maxBraceArm,
    Math.min(DEFAULT_PARAMS.cornerBraceArmLength, maxBraceArm)
  );

  const maxGusset = Math.max(20.0, Math.min(140.0, p.cornerBraceArmLength - innerTrackEnd - 6.0));
  p.cornerGussetSize = clamp(p.cornerGussetSize, 18.0, maxGusset, Math.min(DEFAULT_PARAMS.cornerGussetSize, maxGusset));

  p.cordHoleDia = clamp(p.cordHoleDia, 16.0, 64.0, DEFAULT_PARAMS.cordHoleDia);
  const cordR = p.cordHoleDia * 0.5;
  const maxCordOffX = Math.max(0, p.enclosureWidth * 0.5 - 26.0 - cordR);
  p.cordOffsetX = clamp(p.cordOffsetX, -maxCordOffX, maxCordOffX, DEFAULT_PARAMS.cordOffsetX);

  const minCordZ = p.floorThickness + p.channelHeight + cordR + 4.0;
  const maxCordZ = Math.max(minCordZ + 5.0, p.floorThickness + (p.enclosureHeight - p.floorThickness) * 0.48 - cordR - 6.0);
  p.cordHeightZ = clamp(p.cordHeightZ, minCordZ, maxCordZ, Math.max(minCordZ, Math.min(DEFAULT_PARAMS.cordHeightZ, maxCordZ)));

  p.cordPassDia = clamp(p.cordPassDia, 5.0, Math.max(6.0, p.cordHoleDia - 8.0), DEFAULT_PARAMS.cordPassDia);
  p.includeCordGrommet = Boolean(p.includeCordGrommet);

  return p;
}

export function applyPreset(params, presetType, presetKey) {
  const next = { ...params };
  if (presetType === 'grinder' && GRINDER_PRESETS[presetKey]) {
    next.grinderPreset = presetKey;
    Object.assign(next, GRINDER_PRESETS[presetKey]);
  } else if (presetType === 'buildMode' && BUILD_MODE_PRESETS[presetKey]) {
    next.buildMode = presetKey;
  } else if (presetType === 'printer' && PRINTER_PRESETS[presetKey]) {
    next.printerPreset = presetKey;
    const pr = PRINTER_PRESETS[presetKey];
    next.bedWidth = pr.bedWidth;
    next.bedDepth = pr.bedDepth;
    next.bedHeight = pr.bedHeight;
  } else if (presetType === 'footPattern' && FOOT_PATTERN_PRESETS[presetKey]) {
    next.footPadPattern = presetKey;
  }
  return validateParams(next);
}

export function encodeParamsToString(params) {
  return JSON.stringify(validateParams(params), null, 2);
}

export function decodeParamsFromString(str) {
  const parsed = JSON.parse(str);
  return validateParams(parsed);
}
