/**
 * Project Definition: Parametric 2-Piece Stained Glass Corner Stand.
 * Minimal bottom-corner slotted stands with physics-driven anti-tip depth.
 */

import {
  DEFAULT_PARAMS,
  CONNECTION_PRESETS,
  GLASS_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildStainedGlassStandAssembly } from './assembly.js';

export const stainedGlassStandProject = {
  id: 'stained-glass-stand',
  version: '1.0.0',
  name: 'Stained Glass Corner Stand',
  shortName: 'Glass Stand',
  subtitle: 'Connected or 2-Piece Minimal Bottom-Corner Stand — Rear Tie-Bridge with Zero Bottom Bezel (Z-up mm)',
  category: 'Stained Glass',
  tagline: 'Connected corner cradles (no bottom bezel), adjustable tilt, auto CoM anti-tip depth',
  accent: 'amber',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 4h14l-1.5 14h-11L5 4z"></path>
      <path stroke-linecap="round" stroke-linejoin="round" d="M4 15v5h5M20 15v5h-5"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 250 mm stained glass panel, 10° tilt, 4.5 mm glass (+0.5 mm fit), 10 mm bezel',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Stained Glass & CoM',
    hasGauge: true,
    defaultInspectPartId: 'corner_stand_connected'
  },

  controls: [
    {
      title: 'Connection Style & Edge Presets',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      presets: [
        {
          key: 'connection',
          paramKey: 'connectionMode',
          label: 'Corner Connection Style',
          options: CONNECTION_PRESETS,
          refitOnChange: true,
          hint: 'Connects both corners along the rear foot on the table so zero bezel runs across the bottom of the glass.'
        },
        {
          key: 'glass',
          paramKey: 'glassPreset',
          label: 'Stained Glass Edge / Came Preset',
          options: GLASS_PRESETS,
          refitOnChange: false,
          hint: 'Sets edge thickness & slide-in clearance. Print the 5-min Slot-Fit Gauge to dial in an exact fit.'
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
      title: 'Stained Glass Dimensions & Slot Fit',
      titleColor: 'text-sky-400',
      sliders: [
        { key: 'glassHeight', label: 'Glass Art Height (Drives Depth)', min: 80, max: 600, step: 5, unit: 'mm', decimals: 0 },
        { key: 'glassWidth', label: 'Glass Art Width (Sets Stand Span)', min: 80, max: 600, step: 5, unit: 'mm', decimals: 0 },
        { key: 'glassThickness', label: 'Glass / Came Edge Thickness', min: 2.0, max: 14.0, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'slotClearance', label: 'Slide-In Slot Clearance', min: 0.10, max: 2.00, step: 0.05, unit: 'mm', decimals: 2 }
      ]
    },
    {
      title: 'Corner Stand Angle, Size & Bezel',
      titleColor: 'text-emerald-400',
      sliders: [
        { key: 'tiltAngleDeg', label: 'Display Lean Angle (Back)', min: 0, max: 30, step: 0.5, unit: '°', decimals: 1 },
        { key: 'standWidth', label: 'Corner Stand Width (Bottom Arm)', min: 25, max: 120, step: 1, unit: 'mm', decimals: 0 },
        { key: 'standHeight', label: 'Corner Stand Height (Side Arm)', min: 25, max: 160, step: 1, unit: 'mm', decimals: 0 },
        { key: 'bezelOverlap', label: 'Bezel / Glass Face Overlap', min: 4.0, max: 25.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'bridgeDepth', label: 'Rear Connecting Bridge Depth', min: 6.0, max: 28.0, step: 1.0, unit: 'mm', decimals: 0 }
      ]
    },
    {
      title: 'Anti-Tip Stability Physics (Auto-Depth)',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'stabilityAngleDeg', label: 'Tip-Over Safety Margin Angle', min: 6, max: 24, step: 0.5, unit: '°', decimals: 1 },
        { key: 'extraBackDepth', label: 'Manual Back Depth Trim / Boost', min: -20, max: 40, step: 1, unit: 'mm', decimals: 0 }
      ]
    },
    {
      title: 'Wall Thickness & Print Details',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'wallThickness', label: 'Front / Back Bezel Wall', min: 1.8, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'sideWallThickness', label: 'Outer Corner Cap Wall', min: 2.0, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'baseThickness', label: 'Floor Thickness Under Glass', min: 2.5, max: 10.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'footTipHeight', label: 'Foot Tip Height', min: 2.4, max: 10.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'slotLeadIn', label: 'Slot Entry Lead-In Chamfer', min: 0.0, max: 2.0, step: 0.2, unit: 'mm', decimals: 1 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildStainedGlassStandAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const l = assembly.layout;
    const p = assembly.params;
    const wt = assembly.validation && assembly.validation.allWatertight;

    return [
      {
        label: 'Auto Foot Depth:',
        value: `${l.totalDepth.toFixed(1)} mm (${l.frontFootDepth.toFixed(0)}F / ${l.backFootDepth.toFixed(0)}B)`,
        colorClass: 'text-white'
      },
      {
        label: 'Glass CoM Projection:',
        value: `+${l.comY.toFixed(1)} mm back • ${l.comZ.toFixed(0)} mm high`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Tip Safety (Back / Front):',
        value: `${l.actualBackTipAngleDeg.toFixed(1)}° / ${l.actualFrontTipAngleDeg.toFixed(1)}°`,
        colorClass: l.actualBackTipAngleDeg >= 8.0 ? 'text-emerald-300' : 'text-rose-300'
      },
      {
        label: 'Slot Width & Angle:',
        value: `${l.slotWidth.toFixed(2)} mm @ ${p.tiltAngleDeg.toFixed(1)}° lean`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Corner Cradle (W×H / Bezel):',
        value: `${p.standWidth.toFixed(0)}×${p.standHeight.toFixed(0)} mm • ${p.bezelOverlap.toFixed(1)} mm lip`,
        colorClass: 'text-teal-300'
      },
      {
        label: 'Mesh / Est. PLA (Pair):',
        value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g`,
        colorClass: wt ? 'text-emerald-300' : 'text-rose-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'StainedGlassStand',
    plateStlHeader: (idx, total) => `Stained Glass Corner Stand Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `stained_glass_stand_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'Stained Glass Slot-Fit Gauge',
    zipFilename: (params) =>
      `stained_glass_stand_${Math.round(params.glassHeight)}h_${params.tiltAngleDeg.toFixed(0)}deg_${params.glassThickness.toFixed(1)}mm.zip`,
    bedStlHeader: 'Stained Glass Corner Stand Print Plate',
    jsonFilename: (params) =>
      `stained_glass_stand_config_${Math.round(params.glassHeight)}h_${params.tiltAngleDeg.toFixed(0)}deg.json`,
    packGap: 8.0
  }
};
