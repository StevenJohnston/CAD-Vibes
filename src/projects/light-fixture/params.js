/**
 * Wall Light Fixture (bare, no glass) — configuration, presets & serialization.
 *
 * Reference model of an existing wall-mounted light fixture, used to test-fit a
 * glass shade design. Supports two printable build styles:
 *   - screw-together: 3 support-free parts (Body + Top Pole, threaded Wall Tube,
 *                     threaded Bulb) that screw flush into each other with FDM threads.
 *   - single-stl:     1 watertight all-in-one STL laid flat on the bed.
 */

export const BUILD_MODE_PRESETS = {
  'screw-together': {
    label: 'Screw-Together (3 Parts, Support-Free FDM Threads)'
  },
  'single-stl': {
    label: 'Single-Piece STL (All-in-One, Lay-Flat Print)'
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
  buildMode: 'screw-together',
  printerPreset: 'bambu-h2s',

  // Body (vertical cylinder)
  bodyDiameter: 35.0,
  bodyHeight: 50.0,

  // Wall arm tube (horizontal, 90° off the wall)
  tubeDiameter: 13.0,
  tubeHeight: 30.0,          // tube centreline above body bottom
  tubeLength: 60.0,          // exposed length, wall face -> body surface

  // Top pole
  poleDiameter: 9.0,
  poleHeight: 30.0,

  // Radial M3 screw holes near the body bottom
  screwCount: 3,
  screwHoleDiameter: 3.0,
  screwHeight: 6.0,          // hole centreline above body bottom
  screwDepth: 6.0,           // radial blind-hole depth
  showScrews: false,         // show M3 screws (hardware preview)
  screwProtrusion: 4.0,      // how far the screw shank sticks out past the body

  // Bulb (hangs from the centre of the body bottom)
  bulbDiameter: 12.0,
  bulbLength: 25.0,

  // Screw-together FDM threads
  threadPitch: 2.0,          // coarse FDM pitch (mm/turn)
  threadClearance: 0.30,     // radial nut clearance (mm)

  showWall: true,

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
  const D = DEFAULT_PARAMS;

  if (!BUILD_MODE_PRESETS[p.buildMode]) p.buildMode = D.buildMode;

  p.bodyDiameter = clamp(p.bodyDiameter, 20, 80, D.bodyDiameter);
  p.bodyHeight = clamp(p.bodyHeight, 20, 150, D.bodyHeight);

  p.tubeDiameter = clamp(p.tubeDiameter, 6, Math.min(40, p.bodyDiameter - 3.0), D.tubeDiameter);
  const tubeMargin = p.tubeDiameter * 0.5 + 1.0;
  p.tubeHeight = clamp(p.tubeHeight, tubeMargin, p.bodyHeight - tubeMargin, D.tubeHeight);
  p.tubeLength = clamp(p.tubeLength, 5, 250, D.tubeLength);

  p.poleDiameter = clamp(p.poleDiameter, 2, p.bodyDiameter, D.poleDiameter);
  p.poleHeight = clamp(p.poleHeight, 0, 150, D.poleHeight);

  p.screwCount = Math.round(clamp(p.screwCount, 2, 6, D.screwCount));
  if (p.screwCount === 5) p.screwCount = 6; // hole angles land cleanly on the 96-segment grid
  p.screwHoleDiameter = clamp(p.screwHoleDiameter, 2.0, 5.0, D.screwHoleDiameter);
  const sr = p.screwHoleDiameter * 0.5;
  p.screwHeight = clamp(p.screwHeight, sr + 0.8, p.bodyHeight - sr - 0.8, D.screwHeight);
  p.screwDepth = clamp(p.screwDepth, 1.0, p.bodyDiameter * 0.5 - 1.5, D.screwDepth);
  p.showScrews = Boolean(p.showScrews);
  p.screwProtrusion = clamp(p.screwProtrusion, 0, 20, D.screwProtrusion);

  p.bulbDiameter = clamp(p.bulbDiameter, 5, 60, D.bulbDiameter);
  p.bulbLength = clamp(p.bulbLength, p.bulbDiameter * 0.5 + 0.5, 200, D.bulbLength);

  p.threadPitch = clamp(p.threadPitch, 1.5, 3.0, D.threadPitch);
  p.threadClearance = clamp(p.threadClearance, 0.10, 0.60, D.threadClearance);

  p.showWall = Boolean(p.showWall);

  p.bedWidth = Math.round(clamp(p.bedWidth, 150, 500, D.bedWidth));
  p.bedDepth = Math.round(clamp(p.bedDepth, 150, 500, D.bedDepth));
  p.bedHeight = Math.round(clamp(p.bedHeight, 150, 500, D.bedHeight));

  return p;
}

export function applyPreset(currentParams, presetGroup, presetKey) {
  const maps = {
    buildMode: BUILD_MODE_PRESETS,
    printer: PRINTER_PRESETS
  };
  const group = maps[presetGroup];
  if (!group || !group[presetKey]) return validateParams(currentParams);
  const { label, ...values } = group[presetKey];
  const next = { ...currentParams, ...values };
  if (presetGroup === 'buildMode') next.buildMode = presetKey;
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
