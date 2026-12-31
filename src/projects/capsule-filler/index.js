/**
 * Project Definition: Parametric 10×10 Medical Capsule Filler (v1.0.0).
 * Minimal-hardware 100-hole manual capsule filling press using Bambu TPU 95A accordion
 * bellows springs, zero-support easy-clean PETG / PLA Tough+ plates, selectable standard
 * capsule sizes (000 → 5 incl. 00el & 0el), and a fully configurable multi-size Capsule
 * Tolerance Gauge suite.
 */

import {
  CAPSULE_SIZE_ORDER,
  CAPSULE_SIZES,
  FASTENER_MODE_PRESETS,
  BOLT_HEAD_PRESETS,
  GAUGE_SELECTION_PRESETS,
  PRINTER_PRESETS,
  DEFAULT_PARAMS,
  gaugeSizeKey,
  getSelectedGaugeSizes,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildCapsuleFillerAssembly } from './assembly.js';
import { buildCapsuleFillerAssemblyGuide } from './assembly-guide.js';
import { buildCapsuleFillerUsageDemo } from './usage-demo.js';

export const capsuleFillerProject = {
  id: 'capsule-filler',
  version: '1.1.0',
  name: 'Parametric Medical Capsule Filler',
  shortName: 'Capsule Filler',
  subtitle: 'Minimal-Hardware Configurable Grid Capsule Press (1×1 → 12×12) with Bambu TPU Bellows Springs, Easy-Clean Teardown & Size Gauge (Z-up mm)',
  category: 'Medical & Lab',
  tagline: 'Custom N×M grid (2×2 → 12×12), all sizes (000→5), TPU springs & gauge',
  accent: 'emerald',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05">
      <rect x="7" y="2.5" width="10" height="19" rx="5"></rect>
      <line x1="7" y1="12" x2="17" y2="12"></line>
      <circle cx="10.5" cy="7.5" r="0.8" fill="currentColor" stroke="none"></circle>
      <circle cx="13.5" cy="16.5" r="0.8" fill="currentColor" stroke="none"></circle>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 10×10 Size 00 (0.91 mL), 4× M4 + TPU bellows springs, Bambu H2S & Popular Trio (00, 0, 1) gauge defaults',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Sample Capsules',
    hasGauge: true,
    defaultInspectPartId: 'body_plate'
  },

  // Explicit part -> parameter links for selection highlighting (see
  // src/cad/part-param-links.js). Parts not listed fall back to inference.
  partParams: {
    body_plate: ['capsuleSize', 'bodyClearance', 'bodyHeightTrim', 'slideClearance', 'boltClearance'],
    cap_plate: ['capsuleSize', 'capClearance', 'slideClearance', 'boltClearance'],
    middle_plate: ['capsuleSize', 'slideClearance', 'boltClearance', 'gaugeIncludeMiddleTest'],
    powder_guard: ['includePowderGuard'],
    alignment_tray: ['includeAlignmentTray'],
    tamper_tool: ['includeTamper'],
    powder_spreader: ['includeSpreader'],
    cap_gripper: ['includeCapGripper', 'capClearance'],
    powder_scoop: ['includePowderScoop'],
    gauge_capsule_matrix: ['gaugePreset', 'gaugeTolMin', 'gaugeTolStep', 'gaugeStepCount', 'gaugeIncludeMiddleTest', 'capsuleSize'],
    gauge_hardware_slide: ['slideClearance', 'boltClearance', 'fastenerMode', 'boltHeadType']
  },

  controls: [
    {
      title: 'Capsule Size, Grid & Printer',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'capsule',
          paramKey: 'capsuleSize',
          label: 'Standard Capsule Size (000 Largest → 5 Smallest)',
          options: CAPSULE_SIZES,
          refitOnChange: true,
          hint: 'Automatically scales all hole diameters, plate thicknesses, locking stroke, TPU spring height, tamper pins, and M4 bolt length.'
        },
        {
          key: 'printer',
          paramKey: 'printerPreset',
          label: '3D Printer Build Volume',
          options: PRINTER_PRESETS,
          refitOnBedMode: true
        }
      ],
      sliders: [
        { key: 'gridRows', label: 'Grid Rows (Front–Back · Y)', min: 1, max: 12, step: 1, unit: 'rows', decimals: 0 },
        { key: 'gridCols', label: 'Grid Columns (Left–Right · X)', min: 1, max: 12, step: 1, unit: 'cols', decimals: 0 },
        { key: 'pressStrokePct', label: '3D Press / Lock Preview (0% Fill → 100% Lock)', min: 0, max: 100, step: 5, unit: '%', decimals: 0 }
      ]
    },
    {
      title: 'Minimal Hardware & Bambu TPU Springs',
      titleColor: 'text-orange-400',
      presets: [
        {
          key: 'fastener',
          paramKey: 'fastenerMode',
          label: 'Spring Retainer Hardware',
          options: FASTENER_MODE_PRESETS,
          hint: 'M4 mode uses only 4× M4 screws (25–35 mm) + 4× M4 hex nuts with tool-free snap-on thumb caps for instant length trim & rinse cleaning. Zero-Hardware mode uses 4× flat-printed bayonet pins.'
        },
        {
          key: 'boltHead',
          paramKey: 'boltHeadType',
          label: 'On-Hand M4 Screw Head (Sizes Thumb-Cap Socket)',
          options: BOLT_HEAD_PRESETS
        }
      ],
      sliders: [
        { key: 'springWallThick', label: 'TPU Bellows Spring Wall (Stiffness)', min: 0.90, max: 2.00, step: 0.05, unit: 'mm', decimals: 2 }
      ]
    },
    {
      title: 'Capsule Fit & Slide Tolerances',
      titleColor: 'text-sky-400',
      showGaugeJump: true,
      sliders: [
        { key: 'bodyClearance', label: 'Body Hole Clearance (+Ø)', min: 0.06, max: 0.55, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'capClearance', label: 'Cap Hole Clearance (+Ø)', min: 0.06, max: 0.55, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'bodyHeightTrim', label: 'Brand Capsule Length Trim', min: -0.80, max: 0.80, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'slideClearance', label: 'Linear Guide & Pin Slide Fit', min: 0.10, max: 0.45, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'boltClearance', label: 'M4 Bore & Hex Nut Clearance', min: 0.08, max: 0.40, step: 0.02, unit: 'mm', decimals: 2 }
      ]
    },
    {
      title: 'Configurable Capsule Tolerance Gauge',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      presets: [
        {
          key: 'gauge',
          paramKey: 'gaugePreset',
          label: 'Quick Gauge Size Selection',
          options: GAUGE_SELECTION_PRESETS,
          hint: 'Pick a preset or check individual sizes below so you only print the exact capsule sizes you want to test!'
        }
      ],
      sliders: [
        { key: 'gaugeTolMin', label: 'Gauge Start Clearance (+Ø)', min: 0.04, max: 0.30, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'gaugeTolStep', label: 'Gauge Step Increment', min: 0.02, max: 0.14, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'gaugeStepCount', label: 'Tolerance Columns per Size', min: 3, max: 7, step: 1, unit: 'steps', decimals: 0 }
      ],
      toggles: [
        ...CAPSULE_SIZE_ORDER.map(code => ({
          key: gaugeSizeKey(code),
          label: `Size ${CAPSULE_SIZES[code].shortLabel}`,
          highlight: code === '00' || code === '0' || code === '1' ? 'amber' : undefined
        })),
        {
          key: 'gaugeIncludeMiddleTest',
          label: 'Include Row M (Stepped Middle-Plate Cap-Catch Test)',
          spanFull: true,
          highlight: 'emerald'
        }
      ]
    },
    {
      title: 'Bench Accessories & Non-Slip Feet',
      titleColor: 'text-cyan-400',
      toggles: [
        { key: 'includeTopInstructions', label: 'Engraved Top-Plate Instructions', spanFull: true, highlight: 'emerald' },
        { key: 'includeAlignmentTray', label: 'Funnel Alignment Tray' },
        { key: 'includePowderGuard', label: 'Powder Guard + Spout' },
        { key: 'includeTamper', label: 'Matched Powder Tamper' },
        { key: 'includeSpreader', label: 'Powder Spreader Card' },
        { key: 'includeTpuFeet', label: '4× Bambu TPU Non-Slip Corner Feet', spanFull: true, highlight: 'emerald' },
        { key: 'includeCapGripper', label: 'TPU Cap Gripper (Safe Flipping)', spanFull: true, highlight: 'emerald' },
        { key: 'includePowderScoop', label: 'Powder Scoop (Return Excess Powder)', spanFull: true, highlight: 'emerald' }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildCapsuleFillerAssembly(rawParams);
  },

  buildAssemblyGuide(assembly) {
    return buildCapsuleFillerAssemblyGuide(assembly);
  },

  // Usage demonstration (load / fill / cap / lock / unload / clean) — shown
  // in the separate "Demo" tab, distinct from the assembly Build Guide.
  buildUsageDemo(assembly) {
    return buildCapsuleFillerUsageDemo(assembly);
  },

  getHudMetrics(assembly) {
    const L = assembly.layout;
    const p = assembly.params;
    const wt = assembly.validation && assembly.validation.allWatertight;
    const selGauge = getSelectedGaugeSizes(p);
    const gaugeList = selGauge.length > 0 ? selGauge.join(',') : p.capsuleSize;
    const isM4 = p.fastenerMode === 'm4-bolts';

    return [
      {
        label: 'Capsule:',
        value: `Size ${L.cap.code} (${L.cap.volMl.toFixed(2)} mL · Ø${L.bodyHoleDia.toFixed(2)}/${L.capHoleDia.toFixed(2)} mm)`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Stroke / State:',
        value: `${L.stroke.toFixed(1)} mm (${p.pressStrokePct === 100 ? 'Locked' : p.pressStrokePct === 0 ? 'Fill Ready' : `${p.pressStrokePct}% Pressed`})`,
        colorClass: p.pressStrokePct === 100 ? 'text-amber-300' : 'text-cyan-300'
      },
      {
        label: 'Hardware:',
        value: isM4 ? `4× M4×${L.m4BoltLen} + 4× Nut + 4× TPU Springs` : '0 Metal Parts (4× Bayonet + 4× TPU)',
        colorClass: 'text-white'
      },
      {
        label: 'Footprint:',
        value: `${L.maxPlateW.toFixed(0)} × ${L.maxPlateD.toFixed(0)} mm (${L.gridLabel} · ${L.capsuleCount} caps)`,
        colorClass: 'text-sky-300'
      },
      {
        label: 'Gauge:',
        value: `[${gaugeList}] × ${p.gaugeStepCount}`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Mesh / Est. Filament:',
        value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g`,
        colorClass: wt ? 'text-indigo-300' : 'text-rose-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'CapsuleFiller',
    plateStlHeader: (idx, total, plate) =>
      `Capsule Filler Plate ${idx + 1}/${total}${plate?.plateLabel ? ` (${plate.plateLabel})` : ''} (mm)`,
    plateFilename: (idx, total, bb, plate) => {
      const mat = plate?.plateSlug ? `_${plate.plateSlug}` : '';
      return `capsule_filler_plate_${idx + 1}of${total}${mat}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`;
    },
    gaugeHeaderPrefix: 'CapsuleFiller Tolerance Gauge',
    zipFilename: (params) =>
      `capsule_filler_${params.gridRows}x${params.gridCols}_size_${params.capsuleSize}_${params.fastenerMode}.zip`,
    bedStlHeader: 'Capsule Filler Print Plate',
    jsonFilename: (params) => `capsule_filler_config_${params.gridRows}x${params.gridCols}_size_${params.capsuleSize}.json`,
    packGap: 6.0
  }
};
