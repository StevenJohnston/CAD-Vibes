/**
 * Parametric Vacuum Valve Tag — configuration, presets & serialization.
 *
 * A screw-together one-way check valve that turns any zip bag into a vacuum bag:
 *   base (inside bag, PETG) + TPU gasket + bag film + nut (outside, PETG)
 *   + TPU umbrella valve disc + optional TPU hose adapter for a pump.
 */

export const PUMP_PRESETS = {
  'hand-cup': {
    label: 'Hand Vacuum Pump Cup (presses on Ø31 mm nut rim)',
    pumpLabel: 'hand pump cup',
    includePumpAdapter: false,
    hoseBarbOD: 8.0
  },
  'tube-1-4': {
    label: '1/4" (6.35 mm) ID Tubing → Ø8 mm Hose Barb Adapter',
    pumpLabel: '1/4" ID tubing',
    includePumpAdapter: true,
    hoseBarbOD: 8.0
  },
  'tube-5-16': {
    label: '5/16" (7.9 mm) ID Tubing → Ø9.5 mm Hose Barb Adapter',
    pumpLabel: '5/16" ID tubing',
    includePumpAdapter: true,
    hoseBarbOD: 9.5
  },
  'tube-3-8': {
    label: '3/8" (9.5 mm) ID Tubing → Ø11 mm Hose Barb Adapter',
    pumpLabel: '3/8" ID tubing',
    includePumpAdapter: true,
    hoseBarbOD: 11.0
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
  pumpPreset: 'tube-1-4',
  printerPreset: 'bambu-h2s',
  pumpLabel: '1/4" ID tubing',

  // Base (inside the bag)
  flangeDiameter: 44.0,        // Inner clamp flange Ø (mm)
  flangeThickness: 2.6,        // Flange plate thickness incl. air channels (mm)
  includeAirChannels: true,    // Radial channels under flange so bag film can't block holes
  stemHeight: 12.0,            // Threaded stem height above flange (mm)

  // Thread (FDM trapezoid, 45° flanks)
  stemDiameter: 24.0,          // Thread major Ø (mm)
  threadPitch: 3.0,            // mm per turn
  threadClearance: 0.30,       // Radial nut clearance (mm)

  // Nut (outside the bag)
  nutDiameter: 36.0,           // Grip Ø (mm)
  nutHeight: 6.0,              // Threaded body height (mm)
  rimHeight: 5.0,              // Raised guard rim height (mm)

  // TPU gasket, slip washer & bag film
  gasketThickness: 1.2,
  gasketCount: 1,
  includeSlipWasher: true,     // Low-friction PETG washer so the nut spins without grabbing TPU/film
  washerThickness: 1.2,        // Slip washer thickness (mm)
  filmThickness: 0.15,         // Single bag wall thickness for the stack-up preview (mm)

  // TPU umbrella check valve
  valveDiscThickness: 0.8,     // Thinner = opens easier, thicker = seals harder (mm)
  includeValveRetainingLip: true, // Recessed 45° PETG lip traps the valve disc perimeter

  // Pump interface & extras
  includePumpAdapter: true,
  hoseBarbOD: 8.0,
  includeHoleTemplate: true,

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

  p.stemDiameter = clamp(p.stemDiameter, 20.0, 32.0, DEFAULT_PARAMS.stemDiameter);
  p.threadPitch = clamp(p.threadPitch, 2.0, 4.0, DEFAULT_PARAMS.threadPitch);
  p.threadClearance = clamp(p.threadClearance, 0.10, 0.60, DEFAULT_PARAMS.threadClearance);

  p.flangeDiameter = clamp(p.flangeDiameter, p.stemDiameter + 12, 70.0, DEFAULT_PARAMS.flangeDiameter);
  p.flangeThickness = clamp(p.flangeThickness, 2.0, 4.0, DEFAULT_PARAMS.flangeThickness);
  p.includeAirChannels = Boolean(p.includeAirChannels);
  p.stemHeight = clamp(p.stemHeight, 8.0, 18.0, DEFAULT_PARAMS.stemHeight);

  // Nut must clear the pump rim (stem Ø + ~7.5 mm) with a comfortable grip margin
  p.nutDiameter = clamp(p.nutDiameter, p.stemDiameter + 11, 60.0, DEFAULT_PARAMS.nutDiameter);
  p.nutHeight = clamp(p.nutHeight, 4.0, 12.0, DEFAULT_PARAMS.nutHeight);
  p.rimHeight = clamp(p.rimHeight, 1.5, 8.0, DEFAULT_PARAMS.rimHeight);

  p.gasketThickness = clamp(p.gasketThickness, 0.6, 3.0, DEFAULT_PARAMS.gasketThickness);
  p.gasketCount = Math.round(clamp(p.gasketCount, 1, 2, DEFAULT_PARAMS.gasketCount));
  p.includeSlipWasher = Boolean(p.includeSlipWasher);
  p.washerThickness = clamp(p.washerThickness, 0.6, 2.5, DEFAULT_PARAMS.washerThickness);
  p.filmThickness = clamp(p.filmThickness, 0.03, 0.5, DEFAULT_PARAMS.filmThickness);

  p.valveDiscThickness = clamp(p.valveDiscThickness, 0.4, 1.6, DEFAULT_PARAMS.valveDiscThickness);
  p.includeValveRetainingLip = Boolean(p.includeValveRetainingLip);

  p.includePumpAdapter = Boolean(p.includePumpAdapter);
  p.hoseBarbOD = clamp(p.hoseBarbOD, 5.0, 14.0, DEFAULT_PARAMS.hoseBarbOD);
  p.includeHoleTemplate = Boolean(p.includeHoleTemplate);
  if (typeof p.pumpLabel !== 'string') p.pumpLabel = DEFAULT_PARAMS.pumpLabel;

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, DEFAULT_PARAMS.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, DEFAULT_PARAMS.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, DEFAULT_PARAMS.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    pump: PUMP_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const { label, ...values } = group[presetKey];
  const next = { ...currentParams, ...values };
  if (presetGroup === 'pump') next.pumpPreset = presetKey;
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
