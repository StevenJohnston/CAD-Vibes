/**
 * Parametric Ring Saw Configuration, Hardware Presets, Validation & Shareable Config Serialization.
 */

export const BLADE_PRESETS = {
  taurus3: {
    label: 'Taurus 3 Standard (5.75" / 146 mm)',
    bladeOD: 146.0,
    bladeThickness: 1.8,
    bladeRadialHeight: 2.0
  },
  revolution: {
    label: 'Gemini Revolution (6.5" / 165 mm)',
    bladeOD: 165.0,
    bladeThickness: 2.0,
    bladeRadialHeight: 2.2
  },
  compact5: {
    label: 'Compact 5" Mini (125 mm)',
    bladeOD: 125.0,
    bladeThickness: 1.6,
    bladeRadialHeight: 1.8
  }
};

export const BEARING_PRESETS = {
  '608-2RS': {
    label: '608-2RS (8 × 22 × 7 mm) — Recommended',
    bearingName: '608-2RS',
    bearingOD: 22.0,
    bearingID: 8.0,
    bearingWidth: 7.0
  },
  '625-2RS': {
    label: '625-2RS (5 × 16 × 5 mm) — Compact',
    bearingName: '625-2RS',
    bearingOD: 16.0,
    bearingID: 5.0,
    bearingWidth: 5.0
  },
  '688-2RS': {
    label: '688-2RS (8 × 16 × 5 mm) — Low-Profile',
    bearingName: '688-2RS',
    bearingOD: 16.0,
    bearingID: 8.0,
    bearingWidth: 5.0
  },
  '626-2RS': {
    label: '626-2RS (6 × 19 × 6 mm)',
    bearingName: '626-2RS',
    bearingOD: 19.0,
    bearingID: 6.0,
    bearingWidth: 6.0
  }
};

export const MOTOR_PRESETS = {
  '775-dc': {
    label: '775 DC Motor (Ø42 mm, M4×29, Ø5 shaft)',
    motorName: '775 DC 12–24V',
    motorOD: 42.0,
    motorLength: 66.5,
    motorBossOD: 17.5,
    motorMountPitch: 29.0,
    motorShaftOD: 5.0,
    motorShaftLength: 16.0,
    motorMountBolt: 4.0
  },
  '550-dc': {
    label: '550 DC Motor (Ø36 mm, M3×25, Ø3.17 shaft)',
    motorName: '550 DC 12V',
    motorOD: 36.0,
    motorLength: 57.0,
    motorBossOD: 13.0,
    motorMountPitch: 25.0,
    motorShaftOD: 3.17,
    motorShaftLength: 13.0,
    motorMountBolt: 3.0
  },
  'bldc-3536': {
    label: 'BLDC 3536 Outrunner (Ø35 mm, M3×25, Ø5 shaft)',
    motorName: 'BLDC 3536',
    motorOD: 35.0,
    motorLength: 36.0,
    motorBossOD: 14.0,
    motorMountPitch: 25.0,
    motorShaftOD: 5.0,
    motorShaftLength: 15.0,
    motorMountBolt: 3.0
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

export const DEFAULT_PARAMS = {
  // Preset keys (informational, all dimensions below remain freely editable)
  bladePreset: 'taurus3',
  bearingPreset: '608-2RS',
  motorPreset: '775-dc',
  printerPreset: 'bambu-h2s',

  // Diamond Ring Blade
  bladeOD: 146.0,
  bladeThickness: 1.8,
  bladeRadialHeight: 2.0,

  // Bearings & Fasteners
  bearingName: '608-2RS',
  bearingOD: 22.0,
  bearingID: 8.0,
  bearingWidth: 7.0,
  boltSize: 4.0,

  // Drive & Rollers (GT2 6mm belt kit compatible with B07JKT5BZQ 20T 5mm-bore pulley)
  driveWheelOD: 36.0,         // Groove pitch diameter of main friction/grommet drive wheel
  idlerWheelOD: 28.0,         // Groove pitch diameter of upper & lower guide rollers
  motorPulleyTeeth: 20,       // 20T GT2 aluminum pulley on 5mm motor shaft
  drivenPulleyTeeth: 60,      // 60T printed GT2 pulley (3:1 reduction)
  beltWidth: 6.0,             // GT2 6mm belt

  // Motor Dimensions (775 DC default)
  motorName: '775 DC 12–24V',
  motorOD: 42.0,
  motorLength: 66.5,
  motorBossOD: 17.5,
  motorMountPitch: 29.0,
  motorShaftOD: 5.0,
  motorShaftLength: 16.0,
  motorMountBolt: 4.0,

  // Chassis, Water Sump & Worktable
  wallThickness: 4.0,
  sumpWaterDepth: 16.0,       // Depth of blade submerged below nominal water line
  tableWidth: 186.0,
  tableThickness: 6.0,
  includeSplashHood: true,
  includeBeltCover: true,

  // 3D Printer Tolerances & Build Volume (Bambu Lab H2S default)
  bearingFitClearance: 0.12,  // Per-side radial clearance for bearing seats (+0.24 mm diameter)
  boltClearance: 0.20,        // Per-side radial clearance for bolt holes (+0.40 mm diameter)
  slidingClearance: 0.25,     // Per-side clearance for sliding tensioner block & removable worktable
  bedWidth: 340,
  bedDepth: 320,
  bedHeight: 340
};

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Validates and clamps a partial or full ring-saw parameter object so geometry never degenerates.
 */
export function validateParams(raw = {}) {
  const p = { ...DEFAULT_PARAMS, ...raw };

  p.bladeOD = clamp(p.bladeOD, 100, 210, DEFAULT_PARAMS.bladeOD);
  p.bladeThickness = clamp(p.bladeThickness, 1.0, 3.6, DEFAULT_PARAMS.bladeThickness);
  p.bladeRadialHeight = clamp(p.bladeRadialHeight, 1.2, 4.5, DEFAULT_PARAMS.bladeRadialHeight);

  p.bearingOD = clamp(p.bearingOD, 10, 32, DEFAULT_PARAMS.bearingOD);
  p.bearingID = clamp(p.bearingID, 3, Math.min(14, p.bearingOD - 5), DEFAULT_PARAMS.bearingID);
  p.bearingWidth = clamp(p.bearingWidth, 3.5, 12, DEFAULT_PARAMS.bearingWidth);
  p.boltSize = clamp(p.boltSize, 3.0, 6.0, DEFAULT_PARAMS.boltSize);

  // Ensure rollers always have enough radial wall outside their bearing/shaft
  const minDriveOD = Math.max(24, p.bearingID + 14);
  const minIdlerOD = Math.max(20, p.bearingOD + 5.2);
  const maxRollerOD = p.bladeOD * 0.34;
  p.driveWheelOD = clamp(p.driveWheelOD, minDriveOD, maxRollerOD, DEFAULT_PARAMS.driveWheelOD);
  p.idlerWheelOD = clamp(p.idlerWheelOD, minIdlerOD, maxRollerOD * 0.9, Math.max(minIdlerOD, DEFAULT_PARAMS.idlerWheelOD));

  p.motorPulleyTeeth = Math.round(clamp(p.motorPulleyTeeth, 16, 36, DEFAULT_PARAMS.motorPulleyTeeth));
  p.drivenPulleyTeeth = Math.round(clamp(p.drivenPulleyTeeth, 36, 84, DEFAULT_PARAMS.drivenPulleyTeeth));
  p.beltWidth = clamp(p.beltWidth, 5.0, 10.0, DEFAULT_PARAMS.beltWidth);

  p.motorOD = clamp(p.motorOD, 24, 56, DEFAULT_PARAMS.motorOD);
  p.motorLength = clamp(p.motorLength, 28, 95, DEFAULT_PARAMS.motorLength);
  p.motorBossOD = clamp(p.motorBossOD, 8, p.motorOD - 6, DEFAULT_PARAMS.motorBossOD);
  p.motorMountPitch = clamp(p.motorMountPitch, 16, p.motorOD - 4, DEFAULT_PARAMS.motorMountPitch);
  p.motorShaftOD = clamp(p.motorShaftOD, 2.5, 8.0, DEFAULT_PARAMS.motorShaftOD);
  p.motorShaftLength = clamp(p.motorShaftLength, 10, 28, DEFAULT_PARAMS.motorShaftLength);
  p.motorMountBolt = clamp(p.motorMountBolt, 2.5, 5.0, DEFAULT_PARAMS.motorMountBolt);

  p.wallThickness = clamp(p.wallThickness, 2.8, 7.0, DEFAULT_PARAMS.wallThickness);
  p.sumpWaterDepth = clamp(p.sumpWaterDepth, 8.0, 26.0, DEFAULT_PARAMS.sumpWaterDepth);
  p.tableWidth = clamp(p.tableWidth, 140, 260, DEFAULT_PARAMS.tableWidth);
  p.tableThickness = clamp(p.tableThickness, 4.5, 9.0, DEFAULT_PARAMS.tableThickness);
  p.includeSplashHood = Boolean(p.includeSplashHood);
  p.includeBeltCover = Boolean(p.includeBeltCover);

  p.bearingFitClearance = clamp(p.bearingFitClearance, 0.02, 0.35, DEFAULT_PARAMS.bearingFitClearance);
  p.boltClearance = clamp(p.boltClearance, 0.05, 0.45, DEFAULT_PARAMS.boltClearance);
  p.slidingClearance = clamp(p.slidingClearance, 0.10, 0.60, DEFAULT_PARAMS.slidingClearance);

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
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const preset = group[presetKey];
  const next = { ...currentParams, ...preset };
  if (presetGroup === 'blade') next.bladePreset = presetKey;
  if (presetGroup === 'bearing') {
    next.bearingPreset = presetKey;
    next.idlerWheelOD = Math.max(22, Math.round((preset.bearingOD + 6.0) * 2) / 2);
  }
  if (presetGroup === 'motor') next.motorPreset = presetKey;
  if (presetGroup === 'printer') next.printerPreset = presetKey;
  return validateParams(next);
}

/**
 * Serializes params to a compact JSON string or URL-safe base64 config token.
 */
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
    : Buffer.from(trimmed, 'base64').toString('utf8');
  return validateParams(JSON.parse(json));
}
