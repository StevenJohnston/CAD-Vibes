/**
 * Project Definition: Parametric Ring Saw GT2 Belt Grooving Jig (v2.0.0).
 * Zero-hardware, direct nose-thread screw-in router fixture for corded Mastercraft / Dremel
 * rotary tools: unscrew the nose shroud, screw straight into the indexed micro-depth sleeve,
 * clamp the full-length tight belt tunnel with 2 tapered printed wedge pins, and pull your
 * closed GT2 loop smoothly through with zero bowing and zero metal fasteners!
 */

import {
  DEFAULT_PARAMS,
  BLADE_PRESETS,
  NOSE_THREAD_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildBeltGroovingJigAssembly } from './assembly.js';

export const beltGroovingJigProject = {
  id: 'belt-grooving-jig',
  version: '2.0.0',
  name: 'GT2 Belt Grooving Jig',
  shortName: 'Belt Groover',
  subtitle: 'Zero-Hardware Mastercraft / Dremel Nose-Thread Screw-In Belt Groover — Tight 4-Sided Anti-Bow Tunnel (Z-up mm)',
  category: 'Stained Glass',
  tagline: 'Screw-in nose thread mount, 0 metal bolts & tight anti-bow belt tunnel',
  accent: 'amber',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <rect x="3" y="15" width="18" height="4.5" rx="1.2"></rect>
      <path d="M8.5 3h7v5.5a3.5 3.5 0 0 1-7 0V3z"></path>
      <path d="M12 12v3M6 15v-4.5h12V15"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to Mastercraft AC (M18×1.5) + Taurus 3 Standard (2.13×0.75 mm) + Zero-Hardware Bambu H2S defaults',

  features: {
    hasAnimation: true,
    animateLabel: 'Spin Bit',
    hasExtraOverlay: false,
    extraOverlayLabel: '',
    hasGauge: true,
    defaultInspectPartId: 'belt_track_base'
  },

  controls: [
    {
      title: 'Mastercraft Nose Thread, Blade & Printer Presets',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      presets: [
        {
          key: 'noseThread',
          paramKey: 'noseThreadPreset',
          label: 'Rotary Tool Removable Shroud Nose Thread',
          options: NOSE_THREAD_PRESETS,
          hint: 'Print Calibration Board 1 (~10 min) first! Screw your Mastercraft nose into all 4 labeled test rings (M17.5 / M18 / M19 / 3/4"-12) to guarantee a perfect fit.'
        },
        {
          key: 'blade',
          paramKey: 'bladePreset',
          label: 'Ring Saw Target Blade (Sets Groove Width)',
          options: BLADE_PRESETS,
          hint: 'Synced 1-to-1 with the Ring Saw blade catalog (blade width + 0.30 mm seating clearance).'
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
      title: 'Mastercraft Nose Thread & Bit Geometry',
      titleColor: 'text-emerald-400',
      sliders: [
        { key: 'noseThreadDia', label: 'Exposed Nose Thread OD', min: 14.5, max: 24.0, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'noseThreadPitch', label: 'Exposed Nose Thread Pitch', min: 1.00, max: 2.50, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'noseThreadLen', label: 'Exposed Nose Thread Length', min: 8.0, max: 16.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'burrOD', label: 'Diamond / Grinding Bit Ø', min: 1.00, max: 3.20, step: 0.10, unit: 'mm', decimals: 2 },
        { key: 'burrStickout', label: 'Bit Stickout Past Nose Threads', min: 22.0, max: 42.0, step: 1.0, unit: 'mm', decimals: 0 }
      ]
    },
    {
      title: 'GT2 Belt & Groove Dimensions',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'beltWidth', label: 'GT2 Belt Width', min: 5.0, max: 10.0, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'beltThickness', label: 'GT2 Belt Total Thickness', min: 1.10, max: 2.60, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'beltToothHeight', label: 'GT2 Tooth Height (Cord Guard)', min: 0.50, max: 1.20, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'bladeThickness', label: 'Ring Blade Width', min: 0.85, max: 2.80, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'grooveClearance', label: 'Groove Seating Clearance', min: 0.10, max: 0.70, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'grooveDepth', label: 'Target Groove Depth (≤ Tooth H!)', min: 0.40, max: 1.20, step: 0.05, unit: 'mm', decimals: 2 }
      ]
    },
    {
      title: 'Live Depth Preview & Bench Options',
      titleColor: 'text-sky-400',
      sliders: [
        { key: 'depthOffsetMm', label: 'Preview Screw-In Depth (0 = Cut)', min: -4.0, max: 5.5, step: 0.20, unit: 'mm', decimals: 2 }
      ],
      toggles: [
        { key: 'includeClampEar', label: 'Right-Side Workbench C-Clamp Tab (Left Loop Side Flush & Open)', spanFull: true, highlight: 'amber' },
        { key: 'includeDepthGauge', label: 'Pocket 0.75 mm Backing Feeler & Groove Go-Gauge', spanFull: true, highlight: 'emerald' }
      ]
    },
    {
      title: 'Tight Belt Tunnel & Thread Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      sliders: [
        { key: 'beltTrackClearance', label: 'Belt Width Glide (+total, Tight)', min: 0.10, max: 0.55, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'beltVerticalClearance', label: 'Tunnel Roof Height Above Teeth', min: 0.06, max: 0.40, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'noseThreadClearance', label: 'Mastercraft Nose Thread Fit (+rad)', min: 0.10, max: 0.45, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'depthThreadClearance', label: 'Coarse Depth Barrel Thread Fit (+rad)', min: 0.12, max: 0.45, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'dovetailClearance', label: 'Bridge Clevis & Wedge Pin Fit', min: 0.06, max: 0.26, step: 0.01, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildBeltGroovingJigAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const m = assembly.layout.metrics;
    const p = assembly.params;
    const cordSafe = m.grooveDepth <= p.beltToothHeight + 0.05 && m.remainingBackingT >= 0.55;
    const wt = assembly.validation && assembly.validation.allWatertight;

    return [
      {
        label: 'Nose Mount:',
        value: `Ø${p.noseThreadDia.toFixed(1)}×${p.noseThreadPitch.toFixed(2)} mm (M${m.depthMajorDia.toFixed(0)}×2 depth • ${m.depthPerFluteMm.toFixed(2)} mm/flute)`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Target Groove:',
        value: `${m.targetGrooveW.toFixed(2)} × ${m.grooveDepth.toFixed(2)} mm (${m.cheekW.toFixed(2)} mm cheeks • ${m.remainingBackingT.toFixed(2)} mm backing ${cordSafe ? '✓' : '⚠'})`,
        colorClass: cordSafe ? 'text-amber-300' : 'text-rose-300'
      },
      {
        label: 'Anti-Bow Tunnel:',
        value: `${m.tunnelLenMm.toFixed(0)} mm 4-sided (+${p.beltVerticalClearance.toFixed(2)} mm roof • Ø${m.cutterPortDiaMm.toFixed(0)} mm port)`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'External Hardware:',
        value: '0 bolts / 0 nuts (100% 3D-printed!)',
        colorClass: 'text-white'
      },
      {
        label: 'Mesh / Est. Filament:',
        value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g (${assembly.packedPlates.plateCount} plate${assembly.packedPlates.plateCount === 1 ? '' : 's'})`,
        colorClass: wt ? 'text-indigo-300' : 'text-rose-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'BeltGroovingJig',
    plateStlHeader: (idx, total) => `GT2 Belt Grooving Jig Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `gt2_belt_grooving_jig_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'GT2 Belt Grooving Jig Thread & Belt Gauge',
    zipFilename: (params) =>
      `gt2_belt_grooving_jig_${params.noseThreadPreset}_${params.bladePreset}.zip`,
    bedStlHeader: 'GT2 Belt Grooving Jig Print Plate',
    jsonFilename: (params) => `belt_grooving_jig_config_${params.noseThreadPreset}.json`,
    packGap: 5.5
  }
};
