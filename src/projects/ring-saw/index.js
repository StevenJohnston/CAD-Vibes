/**
 * Project Definition: Parametric Stained Glass Ring Saw.
 * Marked `defaultHidden: true` so it remains hidden in the studio sidebar until revealed.
 */

import {
  DEFAULT_PARAMS,
  BLADE_PRESETS,
  BEARING_PRESETS,
  MOTOR_PRESETS,
  MOTOR_PULLEY_ORIENTATION_PRESETS,
  PRINTER_PRESETS,
  BEARING_SNAP_PRESETS,
  THROAT_PRESETS,
  AC_ENTRY_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildRingSawAssembly } from './assembly.js';
import { buildRingSawAssemblyGuide } from './assembly-guide.js';

export const ringSawProject = {
  id: 'ring-saw',
  version: '2.3.0',
  name: 'Stained Glass Ring Saw',
  shortName: 'Ring Saw',
  subtitle: 'Parametric 3D-Printable Mechanical Assembly (Z-up mm)',
  category: 'Stained Glass',
  tagline: 'Belt-driven diamond ring saw, water sump & guides',
  accent: 'sky',
  defaultHidden: true,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
      <circle cx="12" cy="12" r="8"></circle>
      <circle cx="12" cy="12" r="3"></circle>
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to Taurus 3 + 608-2RS + 775 DC + Bambu H2S defaults',

  features: {
    hasAnimation: true,
    animateLabel: 'Spin Blade',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Water Bath',
    hasGauge: true,
    hasAssemblyGuide: true,
    defaultInspectPartId: 'housing_sump_base'
  },

  // Explicit part -> parameter links for selection highlighting (see
  // src/cad/part-param-links.js). Parts not listed fall back to inference.
  partParams: {
    housing_sump_base: ['sumpWidth', 'sumpDepth', 'sumpWaterDepth', 'wallThickness', 'mortiseClearance', 'dovetailClearance'],
    rear_chassis_base: ['sumpWidth', 'sumpDepth', 'sumpWaterDepth', 'wallThickness', 'mortiseClearance', 'dovetailClearance', 'printerPreset'],
    cframe_drive_spine: ['throatPreset', 'bladeOD', 'driveWheelOD', 'idlerWheelOD', 'p6IdlerOD', 'p5IdlerOD', 'mortiseClearance', 'bearingFitClearance', 'bearingSnapPreset'],
    cframe_left_bridge: ['throatPreset', 'driveWheelOD', 'idlerWheelOD', 'p6IdlerOD', 'p5IdlerOD', 'mortiseClearance', 'bearingFitClearance'],
    ref_diamond_blade: ['bladePreset', 'bladeOD', 'bladeThickness', 'bladeRadialHeight', 'sumpWaterDepth'],
    belt_safety_cover: ['includeBeltCover', 'primaryBeltThick', 'gt2ToothClearance'],
    upper_splash_hood: ['includeSplashHood', 'sumpWaterDepth'],
    upper_stabilizer_foot: ['includeUpperStabilizer', 'stabilizerHeightMm', 'bearingFitClearance'],
    belt_guide_rail_lower_main: ['archBeltBackClearance', 'primaryBeltThick', 'boltClearance', 'slidingClearance'],
    belt_guide_rail_lower_cap: ['archBeltBackClearance', 'primaryBeltThick', 'boltClearance', 'slidingClearance'],
    belt_guide_rail_upper_main: ['archBeltBackClearance', 'primaryBeltThick', 'boltClearance', 'slidingClearance'],
    belt_guide_rail_upper_cap: ['archBeltBackClearance', 'primaryBeltThick', 'boltClearance', 'slidingClearance'],
    removable_worktable: ['tableWidth', 'tableDepth', 'tableThickness', 'includeUpperStabilizer'],
    psu_backpack_housing: ['includeElectronicsBay', 'acEntryStyle', 'psuLength', 'psuWidth', 'psuHeight'],
    pwm_control_pod: ['includeElectronicsBay', 'pwmLength', 'pwmWidth', 'pwmHeight'],
    driven_gt2_pulley: ['drivenPulleyTeeth', 'motorPulleyOrientation', 'bearingFitClearance', 'gt2ToothClearance', 'gt2ToothDepth'],
    primary_belt_drive_pulley: ['driveWheelOD', 'throatPreset', 'primaryBeltThick', 'bearingFitClearance'],
    ref_motor_775: ['motorPreset', 'motorPulleyOrientation', 'drivenPulleyTeeth', 'motorPulleyTeeth']
  },

  controls: [
    {
      title: 'Hardware & Printer Presets',
      titleColor: 'text-sky-400',
      presets: [
        { key: 'blade', paramKey: 'bladePreset', label: 'Diamond Ring Blade', options: BLADE_PRESETS, refitOnChange: true },
        {
          key: 'throat',
          paramKey: 'throatPreset',
          label: 'C-Frame Throat & Primary Belt Layout',
          options: THROAT_PRESETS,
          hint: 'Open-View Low-Profile (GT2-1140mm belt, 271 mm frame height) positions compact 624ZZ P6 at 132° with a clean wide-open C-frame and swappable fixed-height one-piece upper stabilizers (32 mm default wheel gap)!'
        },
        {
          key: 'bearing',
          paramKey: 'bearingPreset',
          label: 'Sealed Bearings',
          options: BEARING_PRESETS,
          hint: '608-2RS stainless/hybrid recommended for wet glass slurry; fits Ø5 mm motor shaft + 16 mm metal GT2 pulley.'
        },
        { key: 'motor', paramKey: 'motorPreset', label: 'Motor', options: MOTOR_PRESETS },
        {
          key: 'motorPulleyOrientation',
          paramKey: 'motorPulleyOrientation',
          label: 'Metal GT2 Gear Orientation (15.8 mm / 7.5 mm hub)',
          options: MOTOR_PULLEY_ORIENTATION_PRESETS,
          hint: 'Auto-aligns belt, 60T pulley, tensioner idler, spacers, drive shaft, and belt cover to keep teeth dead-inline.'
        },
        { key: 'printer', paramKey: 'printerPreset', label: '3D Printer Build Volume', options: PRINTER_PRESETS, refitOnBedMode: true }
      ],
      toggles: [
        {
          key: 'useM4IdlerBushings',
          label: '3D-Printed Bearing→M4 Idler Bushings (No M8 Bolts)',
          spanFull: true,
          highlight: 'emerald'
        }
      ]
    },
    {
      title: 'Blade & Drive Kinematics',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'bladeOD', label: 'Diamond Blade OD', min: 115, max: 190, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'bladeThickness', label: 'Blade Width (Lateral)', min: 0.9, max: 3.0, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'bladeRadialHeight', label: 'Blade Depth (Front-Back)', min: 1.4, max: 4.0, step: 0.1, unit: 'mm', decimals: 2 },
        { key: 'primaryBeltThick', label: 'Primary GT2 Belt Thickness', min: 1.0, max: 4.2, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'driveWheelOD', label: 'Toothed C-Belt Drive Gear Ø', min: 26, max: 42, step: 1, unit: 'mm', decimals: 0 },
        { key: 'idlerWheelOD', label: 'Smooth C-Belt Idlers Ø (608-2RS)', min: 20, max: 34, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'p6IdlerOD', label: 'Compact P6 Return Idler Ø (624ZZ)', min: 17.0, max: 28.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'p5IdlerOD', label: 'Upper Tensioner Idler Ø (P5)', min: 20, max: 52, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'drivenPulleyTeeth', label: 'Motor GT2 Driven Teeth', min: 40, max: 76, step: 2, unit: 'T', decimals: 0 },
        { key: 'motorPulleyTeeth', label: 'Motor GT2 Pinion Teeth', min: 16, max: 30, step: 2, unit: 'T', decimals: 0 },
        { key: 'primaryTensionerPosMm', label: 'Primary C-Belt Tensioner (P5, M5×30)', min: 0, max: 15, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'gt2TensionerPosMm', label: 'Secondary GT2 Belt Tensioner (M5×30)', min: 0, max: 12, step: 0.5, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: 'Sump, Worktable & Guards',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'sumpWidth', label: 'Water Bath Width (L–R)', min: 70, max: 130, step: 2, unit: 'mm', decimals: 0 },
        { key: 'sumpDepth', label: 'Water Bath Depth (Front Ext)', min: 228, max: 320, step: 2, unit: 'mm', decimals: 0 },
        { key: 'sumpWaterDepth', label: 'Blade Water Immersion', min: 8, max: 22, step: 1, unit: 'mm', decimals: 0 },
        { key: 'tableWidth', label: 'Worktable Width', min: 150, max: 240, step: 2, unit: 'mm', decimals: 0 },
        { key: 'tableDepth', label: 'Worktable Depth (Front-Back)', min: 160, max: 336, step: 2, unit: 'mm', decimals: 0 },
        { key: 'wallThickness', label: 'Sump Wall Thickness', min: 3.2, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'tableThickness', label: 'Worktable Deck Thickness', min: 4.5, max: 8.5, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'stabilizerHeightMm', label: 'Swappable Stabilizer Wheel Gap', min: 4, max: 40, step: 1, unit: 'mm', decimals: 0 }
      ],
      toggles: [
        { key: 'includeSplashHood', label: 'Splash Hood' },
        { key: 'includeBeltCover', label: 'Belt Cover' },
        { key: 'includeUpperStabilizer', label: 'Swappable Fixed-Height Upper Stabilizer (2× 624ZZ)', spanFull: true, highlight: 'emerald' }
      ]
    },
    {
      title: 'Power Supply & PWM Speed Control',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'acEntry',
          paramKey: 'acEntryStyle',
          label: '110V AC Power Entry Style',
          options: AC_ENTRY_PRESETS,
          hint: 'Rear vertical drip-proof chimney for Henxlco 24V 10A PSU (B083QLZXPX) + dry right-side RioRand 30A PWM pod (B071NQ5G71) w/ 45° front speed dial.'
        }
      ],
      toggles: [
        {
          key: 'includeElectronicsBay',
          label: 'Dry PSU Backpack + Right-Side PWM Speed Control Bay',
          spanFull: true,
          highlight: 'emerald'
        }
      ],
      sliders: [
        { key: 'psuLength', label: '24V PSU Length (Vertical)', min: 170, max: 225, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'psuWidth', label: '24V PSU Width (Terminals)', min: 95, max: 120, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'psuHeight', label: '24V PSU Depth (Thickness)', min: 40, max: 58, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'pwmLength', label: 'RioRand PWM Case Length', min: 76, max: 98, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'pwmWidth', label: 'RioRand PWM Case Depth', min: 50, max: 68, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'pwmHeight', label: 'RioRand PWM Case Height', min: 26, max: 42, step: 0.5, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: '3D Print Fit Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      presets: [
        {
          key: 'bearingSnap',
          paramKey: 'bearingSnapPreset',
          label: 'Bearing Snap-Fit Profile (Material-Specific)',
          options: BEARING_SNAP_PRESETS,
          hint: 'Preset to ABS Black (0.10 mm lip) for wheels/idlers + TPU 95A HF (0.42 mm raised-collar snap lip) for V-tires. Print Board 9 to verify!'
        }
      ],
      sliders: [
        { key: 'bearingFitClearance', label: 'Bearing Press-Fit (+radial)', min: 0.02, max: 0.28, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'absBearingShrinkagePct', label: 'ABS Bearing Shrinkage Comp.', min: 0.0, max: 1.5, step: 0.1, unit: '%', decimals: 1 },
        { key: 'tpuBearingFitClearance', label: 'TPU Roller Bearing Fit (+radial)', min: -0.08, max: 0.12, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'shaftPinOffset', label: 'Shaft / Bushing Pin Offset (radial)', min: -0.22, max: 0.08, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'bearingSnapLip', label: 'Wheel Bearing Snap Lip (+radial)', min: 0.00, max: 0.45, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'tpuSnapLip', label: 'TPU V-Tire Snap Lip (+radial)', min: 0.00, max: 0.60, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'boltClearance', label: 'Bolt Clearance (+radial)', min: 0.10, max: 0.35, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'slidingClearance', label: 'Sliding Fit Clearance', min: 0.15, max: 0.45, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'mortiseClearance', label: 'C-Frame Mortise Fit (/side)', min: 0.05, max: 0.25, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'dovetailClearance', label: 'Dovetail Cheek Fit (/side)', min: 0.05, max: 0.30, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'gt2ToothClearance', label: 'GT2 Pulley Tooth Clearance', min: -0.04, max: 0.20, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'gt2ToothDepth', label: 'GT2 Pulley Tooth Depth', min: 0.75, max: 1.15, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'bladeGuideClearance', label: 'Pinch Guide Clearance (/side)', min: 0.04, max: 0.28, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'archBeltBackClearance', label: 'Belt-to-Arch Back Clearance (radial)', min: -1.00, max: 1.40, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'pinchTireWall', label: 'Pinch Bearing TPU Tire Wall', min: 0.00, max: 1.50, step: 0.05, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    const asm = buildRingSawAssembly(rawParams);
    asm.warnings = asm.kin.warnings || [];
    asm.createExtraOverlays = () => [asm.createWaterOverlay()];
    return asm;
  },

  buildAssemblyGuide(assembly) {
    return buildRingSawAssemblyGuide(assembly);
  },

  getHudMetrics(assembly) {
    const m = assembly.kin.metrics;
    const fls = assembly.kin.frontLegSupport;
    const legSummary = fls && fls.enabled
      ? ` • ${fls.stanceWidthMm.toFixed(0)} mm slide-in dovetail legs`
      : '';
    return [
      {
        label: 'Envelope:',
        value: `${m.overallWidthMm.toFixed(0)}×${m.overallDepthMm.toFixed(0)}×${m.overallHeightMm.toFixed(0)} mm`,
        colorClass: 'text-white'
      },
      {
        label: 'Worktable:',
        value: `${m.tableWidthMm.toFixed(0)}×${m.tableDepthMm.toFixed(0)} mm (${m.tableFrontReachMm.toFixed(0)} mm ahead of blade${legSummary})`,
        colorClass: 'text-teal-300'
      },
      {
        label: 'Water Bath:',
        value: `${m.sumpOuterWidthMm.toFixed(0)}×${m.sumpOuterDepthMm.toFixed(0)} mm (+${m.sumpFrontAheadBladeMm.toFixed(0)} mm ahead of blade)`,
        colorClass: 'text-sky-300'
      },
      {
        label: 'Open Ring Throat:',
        value: `${m.usableThroatDepthMm.toFixed(0)} × ${m.usableThroatHeightMm.toFixed(0)} mm (free span ${m.unsupportedBladeSpanMm.toFixed(0)} mm)`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Belts:',
        value: `GT2-${assembly.kin.nominalPrimaryBeltMm}mm C-Belt ${Math.round(m.primaryBeltMinMm)}–${Math.round(m.primaryBeltMaxMm)}mm (now ${Math.round(m.primaryBeltLengthMm)}, ${m.primaryDriveTeeth}T @ ${m.primaryDriveWrapDeg.toFixed(0)}° / ~${m.primaryDriveEngagedTeeth}T) • Sec GT2 ${Math.round(m.gt2BeltTotalMinMm)}–${Math.round(m.gt2BeltTotalMaxMm)}mm (${m.gt2MotorWrapDeg.toFixed(0)}° wrap)`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Blade:',
        value: `~${Math.round(m.bladeRpm)} RPM (${m.bladeSurfaceMps.toFixed(1)} m/s)`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Motor Above Water:',
        value: `+${m.motorAboveWaterMm.toFixed(0)} mm`,
        colorClass: 'text-sky-300'
      },
      {
        label: 'Est. Filament:',
        value: `~${assembly.estFilamentGrams} g (5 spools)`,
        colorClass: 'text-indigo-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'RingSaw',
    plateStlHeader: (idx, total, plate) =>
      `Stained Glass Ring Saw Plate ${idx + 1}/${total}${plate?.plateLabel ? ` (${plate.plateLabel})` : ''} (mm)`,
    plateFilename: (idx, total, bb, plate) => {
      const mat = plate?.plateSlug ? `_${plate.plateSlug}` : '';
      return `ring_saw_plate_${idx + 1}of${total}${mat}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`;
    },
    gaugeHeaderPrefix: 'RingSaw Calibration',
    zipFilename: (params) =>
      `stained_glass_ring_saw_${Math.round(params.bladeOD)}mm_${params.bearingName}.zip`,
    bedStlHeader: 'Stained Glass Ring Saw Print Plate',
    jsonFilename: (params) => `ring_saw_config_${Math.round(params.bladeOD)}mm.json`,
    packGap: 5.5
  }
};
