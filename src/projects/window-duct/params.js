/**
 * Parametric Window Exhaust Duct Adapter Configuration, Presets & Serialization.
 * Transitions a 100 mm (4") flexible duct in the corner of a window (offset vertically
 * to clear a window sill ledge) into an efficient constant-area window slot designed
 * to sit flush alongside a nominal 2x2 (38.1 x 38.1 mm) filler bar.
 */

export const OPENING_PRESETS = {
  '2x2-std': {
    label: '1-1/5" Slot in 2×2 Seal (30.5 mm slot / 38.1 mm seal)',
    slotHeight: 30.5,
    sealHeight: 38.1,
    sealDepth: 38.1,
    sealWidth: 268,
    targetAreaPct: 105
  },
  '1-5-slot': {
    label: '1-1/2" Clear Slot (38.1 mm slot / 44.5 mm seal)',
    slotHeight: 38.1,
    sealHeight: 44.5,
    sealDepth: 38.1,
    sealWidth: 222,
    targetAreaPct: 105
  },
  'low-1in': {
    label: '1" Ultra-Low Slot (25.4 mm slot / 32.0 mm seal)',
    slotHeight: 25.4,
    sealHeight: 32.0,
    sealDepth: 38.1,
    sealWidth: 310,
    targetAreaPct: 105
  },
  '2in-med': {
    label: '2" Medium Slot (50.8 mm slot / 57.2 mm seal)',
    slotHeight: 50.8,
    sealHeight: 57.2,
    sealDepth: 38.1,
    sealWidth: 178,
    targetAreaPct: 105
  },
  '2x4-tall': {
    label: '2×4 Lumber Match (82.0 mm slot / 88.9 mm seal)',
    slotHeight: 82.0,
    sealHeight: 88.9,
    sealDepth: 38.1,
    sealWidth: 132,
    targetAreaPct: 105
  }
};

export const CORNER_PRESETS = {
  left: {
    label: 'Left Corner (100 mm Duct at Left Jamb)',
    cornerSide: 'left'
  },
  right: {
    label: 'Right Corner (100 mm Duct at Right Jamb)',
    cornerSide: 'right'
  },
  center: {
    label: 'Centered (Symmetrical Transition)',
    cornerSide: 'center'
  }
};

export const DUCT_PRESETS = {
  '100mm': {
    label: '100 mm / 4" Flex Duct (Ø99.0 mm Spigot OD)',
    ductLabel: '100 mm (4")',
    ductOD: 99.0
  },
  '100mm-snug': {
    label: '100 mm / 4" Snug Fit (Ø100.5 mm Spigot OD)',
    ductLabel: '100 mm (4" Snug)',
    ductOD: 100.5
  },
  '125mm': {
    label: '125 mm / 5" Flex Duct (Ø124.0 mm Spigot OD)',
    ductLabel: '125 mm (5")',
    ductOD: 124.0
  },
  '75mm': {
    label: '75 mm / 3" Flex Duct (Ø74.0 mm Spigot OD)',
    ductLabel: '75 mm (3")',
    ductOD: 74.0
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
  openingPreset: '2x2-std',
  cornerPreset: 'left',
  ductPreset: '100mm',
  printerPreset: 'bambu-h2s',

  // Outlet Slot & Aerodynamic Loft
  slotHeight: 30.5,             // 1-1/5" (1.20") clear internal slot opening height (mm)
  targetAreaPct: 105,           // Target outlet cross-section area vs circular bore (%)
  transitionLength: 165,        // Smooth loft length indoors from window seal to collar (mm)
  wallThickness: 3.0,           // Duct shell wall thickness (mm)
  autoFitSealToSlot: false,     // When ON, automatically shrinks/grows seal width & height to hug slot

  // Window Seal Block (fits inside the window track / under the sash alongside a 2x2)
  sealWidth: 268,               // Horizontal width of window seal block (mm)
  sealHeight: 38.1,             // Vertical height of window seal block (1.50" = exact 2x2)
  sealDepth: 38.1,              // Front-to-back depth in window track (1.50" = exact 2x2)
  sealLipWidth: 5.0,            // 45-deg self-supporting interior stop flange lip (mm)
  includeWeatherstripGroove: true,

  // Window Sill Offset & Corner Spigot
  cornerSide: 'left',           // 'left' | 'right' | 'center'
  sillClearance: 28.0,          // Vertical lift of Ø100mm duct bottom above window sill base (mm)
  cornerMargin: 8.0,            // Clearance from corner jamb edge to duct collar outer wall (mm)
  ductLabel: '100 mm (4")',
  ductOD: 99.0,                 // Spigot outer diameter for 100mm / 4" flexible duct (mm)
  collarLength: 44.0,           // Straight hose spigot length for worm-gear clamp (mm)
  includeHoseBarbs: true,       // Self-supporting 45-deg hose retention beads + depth stop

  // Companion Printable Accessories & Reference Overlay
  includeLouverInsert: true,    // Snap-in exterior grille + vertical sash-load support ribs
  include2x2Coupler: true,      // Slip-on 2x2 lumber end-cap coupler for airtight butt joint
  sillPreviewDepth: 75.0,       // Reference interior window sill ledge depth for 3D overlay (mm)

  // 3D Print Fit Tolerances
  fitClearance: 0.22,           // Sliding clearance for snap-in louver & 2x2 coupler (mm)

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
  const p = { ...DEFAULT_PARAMS, ...raw };

  p.wallThickness = clamp(p.wallThickness, 2.0, 6.0, DEFAULT_PARAMS.wallThickness);
  p.ductOD = clamp(p.ductOD, 65.0, 165.0, DEFAULT_PARAMS.ductOD);
  p.collarLength = clamp(p.collarLength, 22.0, 90.0, DEFAULT_PARAMS.collarLength);

  p.slotHeight = clamp(p.slotHeight, 16.0, 110.0, DEFAULT_PARAMS.slotHeight);
  p.targetAreaPct = clamp(p.targetAreaPct, 80, 135, DEFAULT_PARAMS.targetAreaPct);
  p.transitionLength = clamp(p.transitionLength, 80.0, 260.0, DEFAULT_PARAMS.transitionLength);
  p.autoFitSealToSlot = Boolean(p.autoFitSealToSlot);

  p.sealWidth = clamp(p.sealWidth, 100.0, 340.0, DEFAULT_PARAMS.sealWidth);
  p.sealHeight = clamp(p.sealHeight, 22.0, 125.0, DEFAULT_PARAMS.sealHeight);
  p.sealDepth = clamp(p.sealDepth, 14.0, 70.0, DEFAULT_PARAMS.sealDepth);
  p.sealLipWidth = clamp(p.sealLipWidth, 0.0, 18.0, DEFAULT_PARAMS.sealLipWidth);
  p.includeWeatherstripGroove = Boolean(p.includeWeatherstripGroove);

  if (!['left', 'right', 'center'].includes(p.cornerSide)) {
    p.cornerSide = DEFAULT_PARAMS.cornerSide;
  }
  p.cornerPreset = p.cornerSide;

  p.sillClearance = clamp(p.sillClearance, -50.0, 130.0, DEFAULT_PARAMS.sillClearance);
  p.cornerMargin = clamp(p.cornerMargin, 0.0, 50.0, DEFAULT_PARAMS.cornerMargin);
  p.includeHoseBarbs = Boolean(p.includeHoseBarbs);

  p.includeLouverInsert = Boolean(p.includeLouverInsert);
  p.include2x2Coupler = Boolean(p.include2x2Coupler);
  p.sillPreviewDepth = clamp(p.sillPreviewDepth, 20.0, 160.0, DEFAULT_PARAMS.sillPreviewDepth);

  p.fitClearance = clamp(p.fitClearance, 0.08, 0.50, DEFAULT_PARAMS.fitClearance);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    opening: OPENING_PRESETS,
    corner: CORNER_PRESETS,
    duct: DUCT_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const next = { ...currentParams, ...group[presetKey] };
  if (presetGroup === 'opening') next.openingPreset = presetKey;
  if (presetGroup === 'corner') next.cornerPreset = presetKey;
  if (presetGroup === 'duct') next.ductPreset = presetKey;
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
