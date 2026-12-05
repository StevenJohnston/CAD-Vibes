/**
 * Project Definition: Parametric 100mm (4") Window Exhaust Duct Adapter.
 * Visible by default in the CAD Studio sidebar.
 */

import {
  DEFAULT_PARAMS,
  OPENING_PRESETS,
  CORNER_PRESETS,
  DUCT_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildWindowDuctAssembly } from './assembly.js';

export const windowDuctProject = {
  id: 'window-duct',
  version: '1.0.0',
  name: '100mm Window Exhaust Duct',
  shortName: 'Window Duct',
  subtitle: 'Constant-Area Corner & Sill-Offset 100 mm (4") Flex Duct to 2×2 Window Seal Adapter (Z-up mm)',
  category: 'Workshop & Ventilation',
  tagline: 'Corner 100mm spigot, sill lift, auto-area slot & 2×2 seal',
  accent: 'sky',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <circle cx="7.5" cy="7.5" r="4.5"></circle>
      <path stroke-linecap="round" stroke-linejoin="round" d="M3 15h18v5H3z"></path>
      <path stroke-linecap="round" stroke-linejoin="round" d="M3 7.5L3 15M12 7.5L21 15"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 100mm (4") Corner Duct + 1-1/5" Slot in 2×2 (38.1 mm) Window Seal defaults',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Window, Sill & 2×2',
    hasGauge: true,
    defaultInspectPartId: 'window_duct_adapter'
  },

  controls: [
    {
      title: 'Opening, Corner & Duct Presets',
      titleColor: 'text-sky-400',
      presets: [
        {
          key: 'opening',
          paramKey: 'openingPreset',
          label: 'Window Opening / Lumber Match',
          options: OPENING_PRESETS,
          refitOnChange: true,
          hint: 'Default gives a 1-1/5" (30.5 mm) clear airflow opening inside an exact 1.5" (38.1 mm) 2×2 window seal.'
        },
        {
          key: 'corner',
          paramKey: 'cornerPreset',
          label: '100 mm Duct Corner Placement',
          options: CORNER_PRESETS,
          refitOnChange: false,
          hint: 'Hugs the left or right window jamb corner cleanly so the 2×2 fills the remaining window span.'
        },
        {
          key: 'duct',
          paramKey: 'ductPreset',
          label: 'Flexible Duct Spigot Size',
          options: DUCT_PRESETS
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
      title: 'Outlet Shape & Efficient Airflow',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'slotHeight', label: 'Outlet Opening Height', min: 18, max: 96, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'targetAreaPct', label: 'Target Flow Area (vs Bore)', min: 85, max: 130, step: 1, unit: '%', decimals: 0 },
        { key: 'transitionLength', label: 'Aerodynamic Loft Length', min: 90, max: 240, step: 5, unit: 'mm', decimals: 0 },
        { key: 'wallThickness', label: 'Duct Wall Thickness', min: 2.2, max: 5.0, step: 0.2, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        {
          key: 'autoFitSealToSlot',
          label: 'Auto-Fit Window Seal Width & Height to Slot',
          spanFull: true,
          highlight: 'emerald'
        }
      ]
    },
    {
      title: 'Window Seal Dimensions (Track Fit)',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'sealWidth', label: 'Window Seal Width', min: 115, max: 335, step: 1, unit: 'mm', decimals: 0 },
        { key: 'sealHeight', label: 'Window Seal Height', min: 24, max: 115, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'sealDepth', label: 'Window Seal Track Depth', min: 15, max: 65, step: 1, unit: 'mm', decimals: 1 },
        { key: 'sealLipWidth', label: 'Interior Stop Flange Lip', min: 0, max: 15, step: 1, unit: 'mm', decimals: 0 }
      ],
      toggles: [
        { key: 'includeWeatherstripGroove', label: 'Weatherstrip Groove' },
        { key: 'includeLouverInsert', label: 'Grille & Sash Support' },
        {
          key: 'include2x2Coupler',
          label: 'Flush 2×2 Lumber Joiner Sleeve (Zero Sash Lift)',
          spanFull: true,
          highlight: 'amber'
        }
      ]
    },
    {
      title: 'Window Sill Offset & 100mm Spigot',
      titleColor: 'text-indigo-400',
      sliders: [
        { key: 'sillClearance', label: 'Sill Ledge Vertical Offset', min: -50, max: 120, step: 1, unit: 'mm', decimals: 0 },
        { key: 'cornerMargin', label: 'Corner Jamb Clearance', min: 2, max: 40, step: 1, unit: 'mm', decimals: 0 },
        { key: 'ductOD', label: 'Flex Duct Spigot Outer Ø', min: 70, max: 155, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'collarLength', label: 'Hose Spigot Collar Length', min: 25, max: 80, step: 1, unit: 'mm', decimals: 0 },
        { key: 'sillPreviewDepth', label: 'Preview Sill Ledge Depth', min: 25, max: 140, step: 5, unit: 'mm', decimals: 0 }
      ],
      toggles: [
        { key: 'includeHoseBarbs', label: 'Hose Clamp Retention Beads & Stop', spanFull: true }
      ]
    },
    {
      title: '3D Print Fit Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      sliders: [
        { key: 'fitClearance', label: 'Insert & 2×2 Coupler Clearance', min: 0.10, max: 0.45, step: 0.02, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildWindowDuctAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const l = assembly.layout;
    const m = l.metrics;
    const p = assembly.params;
    const areaGood = m.actualAreaRatioPct >= 95;
    const overhangGood = m.maxLoftOverhangDeg <= 48;

    return [
      {
        label: 'Slot Opening:',
        value: `${l.slotWidth.toFixed(0)}×${l.slotHeight.toFixed(1)} mm (${(l.slotHeight / 25.4).toFixed(2)}")`,
        colorClass: 'text-white'
      },
      {
        label: 'Flow Area:',
        value: `${m.outletAreaCm2.toFixed(1)} / ${m.inletAreaCm2.toFixed(1)} cm² (${m.actualAreaRatioPct.toFixed(0)}%)`,
        colorClass: areaGood ? 'text-emerald-300' : 'text-amber-300'
      },
      {
        label: 'Window Seal:',
        value: `${l.sealWidth.toFixed(0)}×${l.sealHeight.toFixed(1)}×${l.sealDepth.toFixed(0)} mm`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Sill Offset / Corner:',
        value: `${p.sillClearance >= 0 ? '+' : ''}${p.sillClearance.toFixed(0)} mm • ${p.cornerSide.toUpperCase()}`,
        colorClass: 'text-sky-300'
      },
      {
        label: 'Max Overhang:',
        value: `${m.maxLoftOverhangDeg.toFixed(1)}° ${overhangGood ? '✓ No Supports' : '⚠ Steep'}`,
        colorClass: overhangGood ? 'text-emerald-300' : 'text-amber-300'
      },
      {
        label: 'Est. PETG/PLA:',
        value: `~${assembly.estFilamentGrams} g`,
        colorClass: 'text-indigo-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'WindowDuct',
    plateStlHeader: (idx, total) => `Window Exhaust Duct Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `window_duct_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'WindowDuct Hose Fit Gauge',
    zipFilename: (params) =>
      `window_duct_${Math.round(params.ductOD)}mm_${params.cornerSide}_slot${Math.round(params.slotHeight)}mm.zip`,
    bedStlHeader: 'Window Exhaust Duct Print Plate',
    jsonFilename: (params) => `window_duct_config_${params.openingPreset}_${params.cornerSide}.json`,
    packGap: 6.0
  }
};
