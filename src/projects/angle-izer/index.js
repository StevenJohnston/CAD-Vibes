/**
 * Project Definition: 100% 3D-Printable Parametric Angle-izer Multi-Angle Template Tool.
 * Visible by default in the CAD Studio sidebar.
 */

import {
  DEFAULT_PARAMS,
  LAYOUT_PRESETS,
  FASTENER_PRESETS,
  TSLOT_PRESETS,
  SCALE_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildAngleizerAssembly } from './assembly.js';

export const angleIzerProject = {
  id: 'angle-izer',
  version: '1.0.0',
  name: '100% Printable Angle-izer',
  shortName: 'Angle-izer',
  subtitle: 'Max-Diagonal Flat-Print Multi-Angle Template Tool with FDM Coarse Threads (PLA Tough+)',
  category: 'Workshop & Layout',
  tagline: '430 mm H2S diagonal arms, flush T-bolts & star-knobs',
  accent: 'emerald',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M4 18L10 6l10 2-6 12-10-2z"></path>
      <circle cx="10" cy="6" r="1.7" fill="currentColor"></circle>
      <circle cx="20" cy="8" r="1.7" fill="currentColor"></circle>
      <circle cx="14" cy="20" r="1.7" fill="currentColor"></circle>
      <circle cx="4" cy="18" r="1.7" fill="currentColor"></circle>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to Bambu H2S 430 mm Max-Diagonal + Lay-Flat M12×2.8 PLA Tough+ defaults',

  features: {
    hasAnimation: true,
    animateLabel: 'Spin Knobs',
    hasExtraOverlay: false,
    extraOverlayLabel: '',
    hasGauge: true,
    defaultInspectPartId: 'angleizer_bolt_1'
  },

  controls: [
    {
      title: 'Layout, Fastener & Printer Presets',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'layout',
          paramKey: 'layoutPreset',
          label: 'Arm Setup & Bed Diagonal Preset',
          options: LAYOUT_PRESETS,
          refitOnChange: true,
          hint: 'Auto-splits across flat XY diagonal plates — never tilts arms vertically on Z.'
        },
        {
          key: 'fastener',
          paramKey: 'fastenerPreset',
          label: '100% Printable Fastener Style',
          options: FASTENER_PRESETS,
          hint: 'Prolonged ~20 mm rectangular T-head + upper slot key lug locks solid against spinning (zero supports).'
        },
        {
          key: 'tSlot',
          paramKey: 'tSlotPreset',
          label: 'T-Slot Channel Profile (Anti-Bow)',
          options: TSLOT_PRESETS,
          hint: 'Reverse-Chamfer pulls both ruler rails INWARD as you tighten (prints upside-down, 0° overhangs!).'
        },
        {
          key: 'scale',
          paramKey: 'scalePreset',
          label: 'Engraved Ruler Markings',
          options: SCALE_PRESETS
        },
        {
          key: 'printer',
          paramKey: 'printerPreset',
          label: '3D Printer Build Volume',
          options: PRINTER_PRESETS,
          refitOnBedMode: true
        }
      ]
    },
    {
      title: 'Ruler Arm Dimensions & 90° Square',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'longArmLength', label: 'Long Arm Length', min: 160, max: 440, step: 5, unit: 'mm', decimals: 0 },
        { key: 'shortArmLength', label: 'Short / Cross Arm Length', min: 140, max: 440, step: 5, unit: 'mm', decimals: 0 },
        { key: 'armWidth', label: 'Arm Width', min: 28, max: 42, step: 1, unit: 'mm', decimals: 0 },
        { key: 'armThickness', label: 'Arm Thickness', min: 4.5, max: 8.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'lSquareLength', label: '90° L-Square Leg Length', min: 120, max: 320, step: 5, unit: 'mm', decimals: 0 }
      ],
      toggles: [
        { key: 'includeLSquare', label: 'Fixed 90° L-Square Piece', spanFull: true, highlight: 'amber' },
        { key: 'flushShortArms', label: 'Optional Flush-Ground Short Arms (≤45°)', spanFull: true }
      ]
    },
    {
      title: 'Printable Fasteners & 3D Preview',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'boltHeadLength', label: 'Anti-Spin Bolt Head Length', min: 10, max: 40, step: 1, unit: 'mm', decimals: 0 },
        { key: 'knobDia', label: 'Star-Knob Outer Ø', min: 26, max: 38, step: 1, unit: 'mm', decimals: 0 },
        { key: 'knobHeight', label: 'Star-Knob Height', min: 10, max: 17, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'previewAngle', label: 'Preview Pose Angle', min: 35, max: 145, step: 5, unit: '°', decimals: 0 }
      ],
      toggles: [
        { key: 'includeSpareFastener', label: '+1 Spare Bolt & Knob', highlight: 'emerald' },
        { key: 'includeFrictionWashers', label: 'Printed Washers' }
      ]
    },
    {
      title: 'PLA Tough+ Thread Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      sliders: [
        { key: 'threadClearance', label: 'Thread Radial Clearance', min: 0.14, max: 0.44, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'slotClearance', label: 'T-Slot Slide Clearance', min: 0.15, max: 0.50, step: 0.05, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildAngleizerAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const m = assembly.layout.metrics;
    const p = assembly.params;
    const plates = assembly.packedPlates.plateCount;
    const allFit = assembly.packedPlates.allFit;
    return [
      {
        label: 'Max Flat Diag:',
        value: `${m.longestArm.toFixed(0)} / ${m.maxDiagMm.toFixed(0)} mm`,
        colorClass: m.longestArm <= m.maxDiagMm + 0.5 ? 'text-emerald-300' : 'text-rose-300'
      },
      {
        label: 'Arms:',
        value: `${p.armCount}× (${p.longArmLength.toFixed(0)}/${p.shortArmLength.toFixed(0)} mm${p.flushShortArms && m.flushFootLengthMm > 0 ? ' • Flush' : ''}${p.includeLSquare ? ` + ${p.lSquareLength.toFixed(0)}mm 90°L` : ''})`,
        colorClass: 'text-white'
      },
      {
        label: 'Fasteners:',
        value: `M${p.threadDia.toFixed(0)} ${p.boltHeadLength.toFixed(0)}mm Head • ${p.tSlotStyle === 'reverse-chamfer' ? 'Rev-Chamf' : (p.tSlotStyle === 'flat-90' ? 'Flat 90°' : '45° Bevel')}`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Plates:',
        value: `${plates} flat ${allFit ? '✓' : '⚠'}`,
        colorClass: allFit ? 'text-cyan-300' : 'text-rose-300'
      },
      {
        label: 'Est. PLA Tough+:',
        value: `~${assembly.estFilamentGrams} g`,
        colorClass: 'text-indigo-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'Angleizer',
    plateStlHeader: (idx, total) => `100% Printable Angle-izer Flat Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `angleizer_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'Angleizer Thread & Slot Calibration',
    zipFilename: (params) =>
      `angleizer_${params.armCount}arm_${Math.round(params.longArmLength)}mm_m${Math.round(params.threadDia)}_${params.boltOrientation}.zip`,
    bedStlHeader: '100% Printable Angle-izer Flat Plate',
    jsonFilename: (params) => `angleizer_config_${params.layoutPreset}.json`,
    packGap: 5.5
  }
};
