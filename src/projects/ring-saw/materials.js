/**
 * Active Bambu Lab Filament Supply Mapping for the Stained Glass Ring Saw.
 *
 * Every printable part is assigned the optimal material from the builder's active stock:
 *   1. PETG Basic — White (30106)    : Waterproof monolithic sump, dead-flat worktable, bright splash guard
 *   2. ABS-GF — Red (41200)          : High-stiffness, 95–100°C heat-proof, zero-creep structural C-frame & motor mounts
 *   3. ABS — Black (40101)           : Smooth non-abrasive drivetrain gears/pulleys (ductile for bearing snap-fit!),
 *                                      low-friction sliders inside ABS-GF tracks, heat-safe belt cover, zero-creep spacers
 *   4. TPU 95A HF — Red (51200)      : Self-sealing waterproof drain plug & compliant diamond-safe V-guide tires (deep snap-fit!)
 *   5. PLA Tough+ — Yellow (12401)   : High-visibility safety throat kerf insert & tool-free adjustment knobs
 */

export const RING_SAW_FILAMENTS = {
  PETG_BASIC_WHITE: {
    id: 'PETG_BASIC_WHITE',
    short: 'PETG Basic',
    colorName: 'White',
    code: '30106',
    label: 'PETG Basic — White (30106)',
    plateLabel: 'PETG Basic White',
    plateSlug: 'PETG_Basic_White',
    color: 0xe6ecf2,
    altColor: 0xdbe3ec,
    roughness: 0.34,
    metalness: 0.08,
    density: 1.27,
    printTip: '245–255°C nozzle, 70–80°C bed, slow outer walls for 100% watertight fusion'
  },
  ABS_GF_RED: {
    id: 'ABS_GF_RED',
    short: 'ABS-GF',
    colorName: 'Red',
    code: '41200',
    label: 'ABS-GF — Red (41200)',
    plateLabel: 'ABS-GF Red',
    plateSlug: 'ABS_GF_Red',
    color: 0xb91c1c,
    altColor: 0x991b1b,
    roughness: 0.56,
    metalness: 0.10,
    density: 1.08,
    printTip: '260–275°C hardened nozzle, 100°C bed, enclosed chamber, 4–5 walls, 35–40% gyroid'
  },
  ABS_BLACK: {
    id: 'ABS_BLACK',
    short: 'ABS',
    colorName: 'Black',
    code: '40101',
    label: 'ABS — Black (40101)',
    plateLabel: 'ABS Black',
    plateSlug: 'ABS_Black',
    color: 0x2a303a,
    altColor: 0x3b4351,
    roughness: 0.36,
    metalness: 0.14,
    density: 1.05,
    printTip: '260–270°C nozzle, 100°C bed, enclosed chamber, 0.16 mm layers on gears/pulleys'
  },
  TPU_95A_RED: {
    id: 'TPU_95A_RED',
    short: 'TPU 95A HF',
    colorName: 'Red',
    code: '51200',
    label: 'TPU 95A HF — Red (51200)',
    plateLabel: 'TPU 95A Red',
    plateSlug: 'TPU_95A_Red',
    color: 0xef4444,
    altColor: 0xdc2626,
    roughness: 0.48,
    metalness: 0.05,
    density: 1.21,
    printTip: '225–235°C nozzle, 35–45°C bed, dry spool, 100% walls for zero-O-ring seals & tires'
  },
  PLA_TOUGH_YELLOW: {
    id: 'PLA_TOUGH_YELLOW',
    short: 'PLA Tough+',
    colorName: 'Yellow',
    code: '12401',
    label: 'PLA Tough+ — Yellow (12401)',
    plateLabel: 'PLA Tough+ Yellow',
    plateSlug: 'PLA_Tough_Yellow',
    color: 0xeab308,
    altColor: 0xfacc15,
    roughness: 0.36,
    metalness: 0.08,
    density: 1.24,
    printTip: '215–225°C nozzle, 55°C bed, 4–5 walls, high-vis safety accents'
  }
};

export const FILAMENT_PLATE_ORDER = [
  'PETG_BASIC_WHITE',
  'ABS_GF_RED',
  'ABS_BLACK',
  'TPU_95A_RED',
  'PLA_TOUGH_YELLOW'
];

/**
 * Returns standardized color, PBR finish, and `meta` material fields for a PrintablePart.
 */
export function partFilamentSpec(matKey, materialWhy = '', opts = {}) {
  const f = RING_SAW_FILAMENTS[matKey] || RING_SAW_FILAMENTS.ABS_BLACK;
  const color = opts.color !== undefined ? opts.color : (opts.alt ? f.altColor : f.color);
  return {
    color,
    roughness: opts.roughness !== undefined ? opts.roughness : f.roughness,
    metalness: opts.metalness !== undefined ? opts.metalness : f.metalness,
    meta: {
      material: f.short,
      filament: f.label,
      filamentCode: f.code,
      materialGroup: f.id,
      materialColorName: f.colorName,
      materialDensity: f.density,
      materialWhy
    }
  };
}
