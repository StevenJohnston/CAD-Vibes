/**
 * Project Definition: Parametric Stained Glass Copper Foil Applicator.
 * Visible by default in the CAD studio sidebar.
 */

import {
  DEFAULT_PARAMS,
  FOIL_PRESETS,
  ROLLER_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildFoilApplicatorAssembly } from './assembly.js';

export const foilApplicatorProject = {
  id: 'foil-applicator',
  version: '1.0.0',
  name: 'Copper Foil Applicator',
  shortName: 'Foil Applicator',
  subtitle: 'Parametric Stained Glass Tabletop Dispenser & Centering Foiler (Z-up mm)',
  category: 'Stained Glass',
  tagline: 'Liner peeler, swap-in foil guides, centering roller & fid',
  accent: 'amber',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <circle cx="9" cy="11" r="6"></circle>
      <circle cx="9" cy="11" r="2.2"></circle>
      <path d="M9 17h11a1 1 0 0 0 1-1v-2.5a1 1 0 0 0-1-1h-5.2"></path>
      <path d="M17 12.5V8.5"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 7/32" Copper Foil + 624ZZ Bearing + Bambu H2S defaults',

  features: {
    hasAnimation: true,
    animateLabel: 'Feed Spool',
    hasExtraOverlay: false,
    extraOverlayLabel: '',
    hasGauge: true,
    defaultInspectPartId: 'foiler_guide_insert'
  },

  controls: [
    {
      title: 'Foil, Roller & Printer Presets',
      titleColor: 'text-amber-400',
      presets: [
        {
          key: 'foil',
          paramKey: 'foilPreset',
          label: 'Copper Foil Tape Width',
          options: FOIL_PRESETS,
          refitOnChange: false,
          hint: 'Auto-sizes the centering channel insert, grooved roller, and spool hub centering shim.'
        },
        {
          key: 'roller',
          paramKey: 'rollerPreset',
          label: 'Front Guide Roller Hardware',
          options: ROLLER_PRESETS,
          hint: 'Use an on-hand 624ZZ bearing or switch to 100% 3D-printed pin axles.'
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
      title: 'Foil Roll & Glass Geometry',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'foilWidth', label: 'Copper Foil Width', min: 4.0, max: 11.0, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'glassThickness', label: 'Stained Glass Thickness', min: 2.0, max: 5.5, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'spoolOD', label: 'Foil Roll Outer Ø', min: 85, max: 125, step: 1, unit: 'mm', decimals: 0 },
        { key: 'spoolCoreID', label: 'Spool Core Inner Ø', min: 52, max: 80, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'rollerOD', label: 'Centering Roller Ø', min: 17, max: 30, step: 1, unit: 'mm', decimals: 0 }
      ]
    },
    {
      title: 'Dispenser Ergonomics & Extras',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'bodyWidth', label: 'Weighted Base Width', min: 38, max: 68, step: 2, unit: 'mm', decimals: 0 },
        { key: 'baseThickness', label: 'Base Plate Thickness', min: 7, max: 13, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'guideChannelLength', label: 'Centering Channel Length', min: 36, max: 64, step: 2, unit: 'mm', decimals: 0 }
      ],
      toggles: [
        { key: 'includeSpoolCover', label: 'Retainer Cap' },
        { key: 'includeBurnisherFid', label: 'Burnisher Fid' },
        { key: 'includeWeightedCavities', label: 'Underside Ballast Pockets (Pennies / M10 Washers)', spanFull: true, highlight: 'amber' }
      ]
    },
    {
      title: '3D Print Fit Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      sliders: [
        { key: 'fitClearance', label: 'Snap / Keyway Clearance', min: 0.08, max: 0.35, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'foilChannelClearance', label: 'Foil Track Glide Clearance', min: 0.15, max: 0.70, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'bearingFitClearance', label: 'Bearing Press-Fit (+radial)', min: 0.04, max: 0.28, step: 0.02, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildFoilApplicatorAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const m = assembly.layout.metrics;
    const p = assembly.params;
    return [
      {
        label: 'Envelope:',
        value: `${m.overallWidthMm.toFixed(0)}×${m.overallDepthMm.toFixed(0)}×${m.overallHeightMm.toFixed(0)} mm`,
        colorClass: 'text-white'
      },
      {
        label: 'Foil Tape:',
        value: `${p.foilLabel} (${p.foilWidth.toFixed(2)} mm • track ${m.foilTrackW.toFixed(2)} mm)`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Glass Edge:',
        value: `${p.glassThickness.toFixed(1)} mm (${m.sideWrapMm >= 0 ? '+' : ''}${m.sideWrapMm.toFixed(2)} mm wrap/side)`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Roller:',
        value: `${p.bearingName} (Ø${p.rollerOD.toFixed(0)} mm)`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Est. PLA/PETG:',
        value: `~${assembly.estFilamentGrams} g`,
        colorClass: 'text-indigo-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'FoilApplicator',
    plateStlHeader: (idx, total) => `Copper Foil Applicator Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `foil_applicator_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'FoilApplicator Calibration',
    zipFilename: (params) =>
      `copper_foil_applicator_${params.foilPreset}_${params.rollerPreset}.zip`,
    bedStlHeader: 'Copper Foil Applicator Print Plate',
    jsonFilename: (params) => `foil_applicator_config_${params.foilPreset}.json`,
    packGap: 5.5
  }
};
