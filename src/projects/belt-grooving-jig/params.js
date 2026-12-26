/**
 * Parametric Ring Saw GT2 Belt Grooving Jig (v2.0.0) — Zero-Hardware Mastercraft / Dremel Screw-In Edition.
 *
 * Designed specifically as a simple, rock-solid, 100% 3D-printable companion fixture for the Ring Saw:
 *   - Unscrew the small nose shroud from your corded Mastercraft (or Dremel) rotary tool and screw
 *     the tool's own nose threads straight into the printed Depth Sleeve.
 *   - ZERO external hardware required (0 bolts, 0 nuts, 0 washers) — uses 45° printable coarse FDM
 *     threads for micro-depth adjustment (0.20 mm/flute) + self-tightening tapered wedge lock pins!
 *   - Tight 4-sided enclosed belt tunnel runs continuously right up to ±3.5 mm from the spinning bit
 *     so the GT2 belt cannot bow upward into a deeper cut or pop out of place!
 */

// Synced 1-to-1 with src/projects/ring-saw/params.js so groove widths match the Ring Saw blade catalog!
export const BLADE_PRESETS = {
  taurus3: {
    label: 'Taurus 3 Standard / Separating #1042–43 (Round 1.83 mm → 2.13 mm groove)',
    bladeThickness: 1.83,
    grooveClearance: 0.30,
    burrOD: 2.00
  },
  'taurus3-slim': {
    label: 'Taurus 3 Slim #1044 (Oval 1.57 mm → 1.87 mm groove)',
    bladeThickness: 1.57,
    grooveClearance: 0.30,
    burrOD: 1.80
  },
  'taurus3-dichroic': {
    label: 'Taurus 3 Dichroic #1049 (Fine Oval 1.19 mm → 1.49 mm groove)',
    bladeThickness: 1.19,
    grooveClearance: 0.30,
    burrOD: 1.50
  },
  'taurus3-mega': {
    label: 'Taurus 3 Mega #1045 (Teardrop 1.83 mm → 2.13 mm groove)',
    bladeThickness: 1.83,
    grooveClearance: 0.30,
    burrOD: 2.00
  },
  'taurus3-slicer': {
    label: 'Taurus 3 Slicer #1046 (Flat 0.94 mm → 1.24 mm groove)',
    bladeThickness: 0.94,
    grooveClearance: 0.30,
    burrOD: 1.20
  },
  'taurus3-speed': {
    label: 'Taurus 3 Speed #1052 (Inv. Teardrop 1.14 mm → 1.44 mm groove)',
    bladeThickness: 1.14,
    grooveClearance: 0.30,
    burrOD: 1.40
  },
  revolution: {
    label: 'Gemini Revolution 6.5" (Round 2.00 mm → 2.30 mm groove)',
    bladeThickness: 2.00,
    grooveClearance: 0.30,
    burrOD: 2.20
  }
};

// Mastercraft AC corded rotary tools (~10 yrs old) varied across OEM batches — print the 4-in-1
// Nose Thread Finder calibration board (~10 min) to test-screw your exact tool before printing the sleeve!
export const NOSE_THREAD_PRESETS = {
  'mastercraft-m18': {
    label: 'Mastercraft AC Corded — M18 × 1.5 mm (Most Common — Verify w/ Thread Finder!)',
    toolName: 'Mastercraft AC (M18×1.5)',
    noseThreadDia: 18.0,
    noseThreadPitch: 1.50,
    noseThreadLen: 11.0,
    burrStickout: 28.0
  },
  'mastercraft-m19': {
    label: 'Mastercraft / Metric Clone — M19 × 2.0 mm',
    toolName: 'Mastercraft Metric (M19×2.0)',
    noseThreadDia: 19.0,
    noseThreadPitch: 2.00,
    noseThreadLen: 11.0,
    burrStickout: 28.0
  },
  'dremel-34-12': {
    label: 'Dremel Standard / Compatible — 3/4"-12 UNS (Ø19.05 × 2.12 mm)',
    toolName: 'Dremel 3/4"-12',
    noseThreadDia: 19.05,
    noseThreadPitch: 2.12,
    noseThreadLen: 12.0,
    burrStickout: 28.0
  },
  'mastercraft-m17.5': {
    label: 'Older Compact Mastercraft — M17.5 × 1.5 mm',
    toolName: 'Mastercraft Compact (M17.5×1.5)',
    noseThreadDia: 17.5,
    noseThreadPitch: 1.50,
    noseThreadLen: 10.5,
    burrStickout: 26.0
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
  bladePreset: 'taurus3',
  noseThreadPreset: 'mastercraft-m18',
  printerPreset: 'bambu-h2s',

  // GT2 Belt & Target Ring-Saw Blade Groove (synced with Ring Saw defaults!)
  beltWidth: 6.0,          // Nominal 6 mm GT2 timing belt width (mm)
  beltThickness: 1.50,     // Nominal GT2 belt thickness (~0.75 mm tooth + ~0.75 mm fiberglass backing)
  beltToothHeight: 0.75,   // Standard GT2 tooth height (cords sit immediately below tooth root!)
  bladeThickness: 1.83,    // Taurus 3 Standard #1042-43 diamond ring blade width
  grooveClearance: 0.30,   // Seating clearance added to blade thickness (= 2.13 mm target groove)
  grooveDepth: 0.75,       // Target groove depth (<= tooth height keeps 100% of fiberglass cords intact!)

  // Mastercraft / Rotary Tool Removable Shroud Nose Thread & Bit
  toolName: 'Mastercraft AC (M18×1.5)',
  noseThreadDia: 18.0,     // Major OD of exposed male nose threads after removing shroud (mm)
  noseThreadPitch: 1.50,   // Pitch of exposed nose threads (mm)
  noseThreadLen: 11.0,     // Length of male nose threads behind collet (mm)
  burrOD: 2.00,            // Cylindrical diamond burr / grinding bit diameter (mm)
  burrStickout: 28.0,      // Bit tip protrusion past the FRONT end of the nose threads (mm)

  // Live Depth Preview (visual assembly preview only — exported STLs always stay nominal!)
  depthOffsetMm: 0.0,      // Live screw-in depth preview (-4.0 .. +6.0 mm; 0 = exact target cut depth!)

  // Simple Options
  includeClampEar: true,   // Right-side flat C-clamp tab (leaves left belt-loop side 100% flush & open!)
  includeDepthGauge: true, // Pocket 0.75 mm backing feeler + groove width go-tooth

  // 3D Print Fit Tolerances (Tight anti-bow belt tunnel + smooth FDM threads!)
  beltTrackClearance: 0.22,     // Total belt width clearance (+0.11 mm/side — tight, zero wander!)
  beltVerticalClearance: 0.15,  // Tight hold-down roof clearance above belt teeth (eliminates bowing!)
  noseThreadClearance: 0.22,    // Radial clearance on Mastercraft internal nose threads (mm)
  depthThreadClearance: 0.22,   // Radial clearance on coarse M34×2.0 printed depth barrel & lock ring (mm)
  dovetailClearance: 0.12,      // Per-side perpendicular cheek clearance on bridge-to-base dovetails (mm)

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

  p.beltWidth = clamp(p.beltWidth, 5.0, 10.0, DEFAULT_PARAMS.beltWidth);
  p.beltThickness = clamp(p.beltThickness, 1.10, 3.00, DEFAULT_PARAMS.beltThickness);
  p.beltToothHeight = clamp(p.beltToothHeight, 0.45, Math.min(1.40, p.beltThickness - 0.35), DEFAULT_PARAMS.beltToothHeight);
  p.bladeThickness = clamp(p.bladeThickness, 0.80, 3.00, DEFAULT_PARAMS.bladeThickness);
  p.grooveClearance = clamp(p.grooveClearance, 0.10, 0.80, DEFAULT_PARAMS.grooveClearance);
  p.grooveDepth = clamp(p.grooveDepth, 0.35, Math.max(0.45, p.beltThickness - 0.30), DEFAULT_PARAMS.grooveDepth);

  p.noseThreadDia = clamp(p.noseThreadDia, 14.5, 24.0, DEFAULT_PARAMS.noseThreadDia);
  p.noseThreadPitch = clamp(p.noseThreadPitch, 1.00, 2.60, DEFAULT_PARAMS.noseThreadPitch);
  p.noseThreadLen = clamp(p.noseThreadLen, 8.0, 16.0, DEFAULT_PARAMS.noseThreadLen);
  p.burrOD = clamp(p.burrOD, 1.00, 3.50, DEFAULT_PARAMS.burrOD);
  p.burrStickout = clamp(p.burrStickout, 22.0, 42.0, DEFAULT_PARAMS.burrStickout);

  p.depthOffsetMm = clamp(p.depthOffsetMm, -4.0, 6.0, 0.0);

  p.includeClampEar = Boolean(p.includeClampEar);
  p.includeDepthGauge = Boolean(p.includeDepthGauge);

  p.beltTrackClearance = clamp(p.beltTrackClearance, 0.10, 0.60, DEFAULT_PARAMS.beltTrackClearance);
  p.beltVerticalClearance = clamp(p.beltVerticalClearance, 0.06, 0.45, DEFAULT_PARAMS.beltVerticalClearance);
  p.noseThreadClearance = clamp(p.noseThreadClearance, 0.10, 0.45, DEFAULT_PARAMS.noseThreadClearance);
  p.depthThreadClearance = clamp(p.depthThreadClearance, 0.12, 0.45, DEFAULT_PARAMS.depthThreadClearance);
  p.dovetailClearance = clamp(p.dovetailClearance, 0.06, 0.28, DEFAULT_PARAMS.dovetailClearance);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    blade: BLADE_PRESETS,
    noseThread: NOSE_THREAD_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const next = { ...currentParams, ...group[presetKey] };
  if (presetGroup === 'blade') next.bladePreset = presetKey;
  if (presetGroup === 'noseThread') next.noseThreadPreset = presetKey;
  if (presetGroup === 'printer') next.printerPreset = presetKey;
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
    : Buffer.from(trimmed, 'base64').toString('utf8');
  return validateParams(JSON.parse(json));
}
