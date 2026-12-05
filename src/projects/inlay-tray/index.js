/**
 * Project Definition: Parametric Tapered Inlay Tray.
 * Visible by default at the top of the CAD Studio sidebar.
 */

import {
  DEFAULT_PARAMS,
  FIT_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildInlayTrayAssembly } from './assembly.js';

export const inlayTrayProject = {
  id: 'inlay-tray',
  version: '1.0.0',
  name: 'Tapered Inlay Tray',
  shortName: 'Inlay Tray',
  subtitle: 'Custom-Fit 5° Tapered Hollow Inlay Tray with Back Protrusion & Adjustable Corner Radii (Z-up mm)',
  category: 'Organizers & Inserts',
  tagline: '139×105×35 mm, 5° draft, 40×13 mm back notch, all radii tunable',
  accent: 'emerald',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M3 6h6v3h6V6h6l-2 12H5L3 6z"></path>
      <path stroke-linecap="round" stroke-linejoin="round" d="M7 14h10"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 139×105×35 mm host tray (5° draft, 40×13 mm back protrusion, 8/6/8/12 mm radii)',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Host Tray Cavity',
    hasGauge: true,
    defaultInspectPartId: 'inlay_tray_main'
  },

  controls: [
    {
      title: 'Fit & Printer Presets',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'fit',
          paramKey: 'fitPreset',
          label: 'Drop-In Fit Clearance Preset',
          options: FIT_PRESETS,
          refitOnChange: false,
          hint: 'Leaves uniform clearance between the host tray inner cavity and the inlay tray outer wall.'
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
      title: 'Corner & Floor Radii (All Adjustable)',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'wallCornerRadius', label: 'Outer Wall Corner Radius', min: 0.5, max: 20, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'floorRadius', label: 'Wall-to-Floor Fillet Radius', min: 0.0, max: 12, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'protrusionWallRadius', label: 'Protrusion Off-Wall Radius', min: 0.5, max: 14, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'protrusionTipRadius', label: 'Protrusion Tip Radius', min: 0.5, max: 16, step: 0.5, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: 'Host Tray Inner Dimensions',
      titleColor: 'text-sky-400',
      sliders: [
        { key: 'hostRimWidth', label: 'Host Rim Inner Width (X)', min: 60, max: 280, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'hostRimDepth', label: 'Host Rim Inner Depth (Y)', min: 50, max: 240, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'hostHeight', label: 'Host Inner Height (Z)', min: 10, max: 100, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'wallDraftDeg', label: 'Outward Wall Draft Angle', min: 0, max: 15, step: 0.5, unit: '°', decimals: 1 }
      ]
    },
    {
      title: 'Back-Wall Inward Protrusion',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'protrusionWidth', label: 'Protrusion Length (Along Back)', min: 10, max: 110, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'protrusionDepth', label: 'Protrusion Depth (Inward)', min: 2, max: 45, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'protrusionOffsetX', label: 'Protrusion Center Offset (X)', min: -35, max: 35, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        {
          key: 'protrusionMatchesDraft',
          label: 'Protrusion Tapers with Wall Draft (Mold-Style)',
          spanFull: true,
          highlight: 'emerald'
        }
      ]
    },
    {
      title: 'Inner Floor Pebble Texture',
      titleColor: 'text-lime-400',
      showGaugeJump: true,
      toggles: [
        {
          key: 'enablePebbleFloor',
          label: 'Organic Pebble Bottom Texture (Inner Floor)',
          spanFull: true,
          highlight: 'emerald'
        }
      ],
      sliders: [
        { key: 'pebbleSize', label: 'Avg Pebble Size (~3–6 mm)', min: 2.5, max: 9.0, step: 0.25, unit: 'mm', decimals: 2 },
        { key: 'pebbleDepth', label: 'Pebble Depth / Height', min: 0.20, max: 1.20, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'pebbleMargin', label: 'Smooth Wall Border Margin', min: 0.8, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 }
      ]
    },
    {
      title: 'Inlay Tray Shell & Clearance',
      titleColor: 'text-amber-400',
      sliders: [
        { key: 'fitClearance', label: 'Per-Side Fit Clearance', min: 0.0, max: 2.0, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'trayHeight', label: 'Inlay Tray Height', min: 10, max: 60, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'wallThickness', label: 'Wall Thickness', min: 1.2, max: 5.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'floorThickness', label: 'Floor Thickness', min: 1.2, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'rimBevel', label: 'Top Rim Bevel', min: 0.0, max: 1.5, step: 0.1, unit: 'mm', decimals: 1 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildInlayTrayAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const l = assembly.layout;
    const p = assembly.params;
    const wt = assembly.validation && assembly.validation.allWatertight;

    return [
      {
        label: 'Inlay Rim (Outer):',
        value: `${l.inlayRimWidth.toFixed(1)}×${l.inlayRimDepth.toFixed(1)} mm`,
        colorClass: 'text-white'
      },
      {
        label: 'Inlay Floor (Outer):',
        value: `${l.inlayFloorWidth.toFixed(1)}×${l.inlayFloorDepth.toFixed(1)} mm`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Draft & Height:',
        value: `${p.wallDraftDeg.toFixed(1)}° (${(90 + p.wallDraftDeg).toFixed(1)}°) • ${p.trayHeight.toFixed(1)} mm`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Radii (W/F/PW/PT):',
        value: `${p.wallCornerRadius.toFixed(1)} / ${p.floorRadius.toFixed(1)} / ${p.protrusionWallRadius.toFixed(1)} / ${p.protrusionTipRadius.toFixed(1)} mm`,
        colorClass: 'text-teal-300'
      },
      {
        label: 'Clearance / Wall:',
        value: `${p.fitClearance.toFixed(2)} mm • ${p.wallThickness.toFixed(1)} mm`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Mesh / Est. PLA:',
        value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g`,
        colorClass: wt ? 'text-emerald-300' : 'text-rose-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'InlayTray',
    plateStlHeader: (idx, total) => `Tapered Inlay Tray Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `inlay_tray_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'InlayTray Pebble Texture Sample Swatch',
    zipFilename: (params) =>
      `inlay_tray_${Math.round(params.hostRimWidth)}x${Math.round(params.hostRimDepth)}x${Math.round(params.trayHeight)}mm.zip`,
    bedStlHeader: 'Tapered Inlay Tray Print Plate',
    jsonFilename: (params) =>
      `inlay_tray_config_${Math.round(params.hostRimWidth)}x${Math.round(params.hostRimDepth)}.json`,
    packGap: 6.0
  }
};
