/**
 * Project Definition: Wall Light Fixture (bare, no glass) — reference model for
 * test-fitting a glass shade.
 */

import {
  DEFAULT_PARAMS,
  BUILD_MODE_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildLightFixtureAssembly } from './assembly.js';

export const lightFixtureProject = {
  id: 'light-fixture',
  version: '1.1.0',
  name: 'Wall Light Fixture (Shade Test Model)',
  shortName: 'Light Fixture',
  subtitle: 'Bare Wall-Arm Light Fixture — Support-Free Screw-Together or Single-Piece STL (Z-up mm)',
  category: 'Stained Glass',
  tagline: 'Screw-together or single-STL test fixture for glass shade fit-checks',
  accent: 'amber',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M2 9h7M9 5h6v9H9zM12 2v3"></path>
      <path stroke-linecap="round" stroke-linejoin="round" d="M10.5 14v3.5a1.5 1.5 0 003 0V14"></path>
      <path stroke-linecap="round" stroke-linejoin="round" d="M2 4v10"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to screw-together Ø35×50 body, Ø13 wall tube at 30 mm, Ø9×30 pole, 3× M3 at 6 mm, Ø12×25 bulb',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: false,
    extraOverlayLabel: '',
    hasGauge: false,
    defaultInspectPartId: 'lf_body'
  },

  // Explicit part -> parameter links for selection highlighting (see
  // src/cad/part-param-links.js). Parts not listed fall back to inference.
  partParams: {
    lf_body: ['buildMode', 'bodyDiameter', 'bodyHeight', 'screwCount', 'screwHoleDiameter', 'screwHeight', 'screwDepth'],
    lf_tube: ['buildMode', 'tubeDiameter', 'tubeHeight', 'tubeLength'],
    lf_bulb: ['bulbDiameter', 'bulbLength', 'threadPitch', 'threadClearance'],
    lf_screws: ['showScrews', 'screwCount', 'screwHoleDiameter', 'screwHeight', 'screwDepth', 'screwProtrusion'],
    lf_wall: ['showWall', 'tubeLength']
  },

  controls: [
    {
      title: 'Print Style & Printer',
      titleColor: 'text-amber-400',
      presets: [
        {
          key: 'buildMode',
          paramKey: 'buildMode',
          label: 'Assembly / Export Style',
          options: BUILD_MODE_PRESETS,
          refitOnChange: true,
          hint: 'Screw-Together prints 3 support-free parts with coarse FDM threads (Body+Pole, Wall Tube, Bulb). Single-Piece fuses everything into 1 lay-flat STL.'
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
      title: 'Body',
      titleColor: 'text-sky-400',
      sliders: [
        { key: 'bodyDiameter', label: 'Body Ø', min: 20, max: 80, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'bodyHeight', label: 'Body Height', min: 20, max: 150, step: 0.5, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: 'Wall Tube & Top Pole',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'tubeDiameter', label: 'Wall Tube Ø', min: 6, max: 40, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'tubeHeight', label: 'Tube Centre Above Body Bottom', min: 4, max: 140, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'tubeLength', label: 'Tube Length (Wall → Body)', min: 5, max: 250, step: 1, unit: 'mm', decimals: 0 },
        { key: 'poleDiameter', label: 'Top Pole Ø', min: 2, max: 80, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'poleHeight', label: 'Top Pole Height', min: 0, max: 150, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        { key: 'showWall', label: 'Show Wall Surface', spanFull: true }
      ]
    },
    {
      title: 'M3 Shade Screw Holes',
      titleColor: 'text-emerald-400',
      sliders: [
        { key: 'screwCount', label: 'Screw Count', min: 2, max: 6, step: 1, unit: '', decimals: 0 },
        { key: 'screwHoleDiameter', label: 'Hole Ø', min: 2.0, max: 5.0, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'screwHeight', label: 'Hole Centre Above Body Bottom', min: 1.5, max: 100, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'screwDepth', label: 'Hole Depth', min: 1, max: 39, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'screwProtrusion', label: 'Screw Stick-Out (preview)', min: 0, max: 20, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        { key: 'showScrews', label: 'Show M3 Screws', spanFull: true, highlight: 'emerald' }
      ]
    },
    {
      title: 'Bulb',
      titleColor: 'text-orange-400',
      sliders: [
        { key: 'bulbDiameter', label: 'Bulb Ø', min: 5, max: 60, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'bulbLength', label: 'Bulb Length Below Body', min: 4, max: 200, step: 0.5, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: 'Screw-Together Thread Fit',
      titleColor: 'text-indigo-400',
      sliders: [
        { key: 'threadPitch', label: 'FDM Thread Pitch', min: 1.5, max: 3.0, step: 0.25, unit: 'mm', decimals: 2 },
        { key: 'threadClearance', label: 'Thread Clearance', min: 0.10, max: 0.60, step: 0.02, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildLightFixtureAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const L = assembly.layout;
    const p = assembly.params;
    const wt = assembly.validation && assembly.validation.allWatertight;
    return [
      {
        label: 'Mode:',
        value: L.isSingle
          ? 'Single STL (1 pc)'
          : `Screw-Together (3 pcs • +${p.threadClearance.toFixed(2)} mm)`,
        colorClass: 'text-amber-300'
      },
      { label: 'Body:', value: `Ø${p.bodyDiameter.toFixed(1)} × ${p.bodyHeight.toFixed(1)} mm`, colorClass: 'text-white' },
      { label: 'Wall Tube:', value: `Ø${p.tubeDiameter.toFixed(1)} @ ${p.tubeHeight.toFixed(1)} mm`, colorClass: 'text-sky-300' },
      { label: 'Screws:', value: `${L.activeScrewCols.length}× Ø${p.screwHoleDiameter.toFixed(1)} @ ${p.screwHeight.toFixed(1)} mm`, colorClass: 'text-emerald-300' },
      { label: 'Overall Height:', value: `${(L.poleTopZ - L.bulbTipZ).toFixed(1)} mm (${(-L.bulbTipZ).toFixed(0)} mm bulb)`, colorClass: 'text-indigo-300' },
      { label: 'Mesh / Filament:', value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g`, colorClass: wt ? 'text-emerald-300' : 'text-rose-300' }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'LightFixture',
    plateStlHeader: (idx, total) => `Light Fixture Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `light_fixture_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'Light Fixture Gauge',
    zipFilename: (params) =>
      `light_fixture_${params.buildMode}_${Math.round(params.bodyDiameter)}x${Math.round(params.bodyHeight)}.zip`,
    bedStlHeader: 'Light Fixture Print Plate',
    jsonFilename: (params) => `light_fixture_${params.buildMode}_config.json`,
    packGap: 6.0
  }
};
