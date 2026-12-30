/**
 * Project Definition: Vacuum Valve Tag — add a one-way vacuum valve to any zip bag.
 * Visible by default in the CAD Studio sidebar.
 */

import {
  DEFAULT_PARAMS,
  PUMP_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildVacuumValveAssembly } from './assembly.js';

export const vacuumValveProject = {
  id: 'vacuum-valve',
  version: '1.0.0',
  name: 'Zip Bag Vacuum Valve Tag',
  shortName: 'Vacuum Valve',
  subtitle: 'Screw-In TPU Umbrella Check Valve that Turns Any Zip Bag into a Vacuum Bag (Z-up mm)',
  category: 'Kitchen & Storage',
  tagline: 'PETG clamp + TPU check valve & gasket, pump/hose ready',
  accent: 'emerald',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5 4h14v16H5z"></path>
      <circle cx="12" cy="13" r="3.6"></circle>
      <path stroke-linecap="round" stroke-linejoin="round" d="M12 9.4V3M10 5l2-2 2 2"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to M24×3 stem, Ø44 mm flange, slip washer, 0.8 mm TPU valve & 1/4" hose adapter defaults',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Bag Film & Airflow',
    hasGauge: true,
    defaultInspectPartId: 'vac_base'
  },

  // Explicit part -> parameter links for selection highlighting (see
  // src/cad/part-param-links.js). Parts not listed fall back to inference.
  partParams: {
    vac_base: ['pumpPreset', 'flangeDiameter', 'flangeThickness', 'stemDiameter', 'threadPitch', 'stemHeight', 'includeAirChannels', 'threadClearance'],
    vac_gasket_inner: ['gasketThickness', 'gasketCount'],
    vac_gasket_outer: ['gasketThickness', 'gasketCount', 'rimHeight'],
    vac_washer: ['washerThickness', 'includeSlipWasher'],
    vac_nut: ['nutDiameter', 'nutHeight', 'rimHeight', 'threadClearance'],
    vac_valve: ['valveDiscThickness', 'includeValveRetainingLip'],
    vac_pump_gasket: ['includePumpAdapter', 'hoseBarbOD', 'filmThickness'],
    vac_pump_adapter: ['includePumpAdapter', 'hoseBarbOD', 'pumpPreset'],
    vac_hole_template: ['includeHoleTemplate', 'flangeDiameter']
  },

  controls: [
    {
      title: 'Pump & Printer',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'pump',
          paramKey: 'pumpPreset',
          label: 'Pump Connection',
          options: PUMP_PRESETS,
          hint: 'Hand pumps with a cup nozzle press straight onto the nut rim. Pick a tubing size to add a TPU hose-barb adapter.'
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
      title: 'Base (Inside Bag) & Thread',
      titleColor: 'text-sky-400',
      sliders: [
        { key: 'flangeDiameter', label: 'Inner Flange Ø', min: 34, max: 70, step: 1, unit: 'mm', decimals: 0 },
        { key: 'flangeThickness', label: 'Flange Thickness', min: 2.0, max: 4.0, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'stemDiameter', label: 'Stem Thread Major Ø', min: 20, max: 32, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'threadPitch', label: 'Thread Pitch', min: 2.0, max: 4.0, step: 0.25, unit: 'mm', decimals: 2 },
        { key: 'stemHeight', label: 'Stem Height Above Flange', min: 8, max: 18, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        { key: 'includeAirChannels', label: 'Air Channels Under Flange (stops film blocking holes)', spanFull: true, highlight: 'emerald' }
      ]
    },
    {
      title: 'Nut, Gasket, Washer & Bag Stack',
      titleColor: 'text-indigo-400',
      sliders: [
        { key: 'nutDiameter', label: 'Nut Grip Ø', min: 31, max: 60, step: 1, unit: 'mm', decimals: 0 },
        { key: 'nutHeight', label: 'Nut Thread Height', min: 4, max: 12, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'rimHeight', label: 'Guard Rim Height', min: 1.5, max: 8, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'gasketThickness', label: 'TPU Gasket Thickness', min: 0.6, max: 3.0, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'gasketCount', label: 'Gaskets (1 = under film, 2 = both sides)', min: 1, max: 2, step: 1, unit: '', decimals: 0 },
        { key: 'washerThickness', label: 'PETG Slip Washer Thickness', min: 0.6, max: 2.5, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'filmThickness', label: 'Bag Film Thickness (preview)', min: 0.03, max: 0.5, step: 0.01, unit: 'mm', decimals: 2 }
      ],
      toggles: [
        { key: 'includeSlipWasher', label: 'PETG Slip Washer (lets nut spin without gripping gasket/film)', spanFull: true, highlight: 'emerald' }
      ]
    },
    {
      title: 'TPU Check Valve & Extras',
      titleColor: 'text-orange-400',
      sliders: [
        { key: 'valveDiscThickness', label: 'Valve Disc Thickness', min: 0.4, max: 1.6, step: 0.05, unit: 'mm', decimals: 2 },
        { key: 'hoseBarbOD', label: 'Hose Barb Ø', min: 5, max: 14, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        { key: 'includeValveRetainingLip', label: 'Recessed 45° Retaining Lip (traps valve disc perimeter)', spanFull: true, highlight: 'amber' },
        { key: 'includePumpAdapter', label: 'PETG Pump Hose Adapter (Base Groove Seal)' },
        { key: 'includeHoleTemplate', label: 'Bag Hole Template' }
      ]
    },
    {
      title: '3D Print Fit Tolerances',
      titleColor: 'text-amber-400',
      showGaugeJump: true,
      sliders: [
        { key: 'threadClearance', label: 'Nut Thread Clearance', min: 0.10, max: 0.60, step: 0.02, unit: 'mm', decimals: 2 }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildVacuumValveAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const L = assembly.layout;
    const p = assembly.params;
    const engageGood = L.engagement >= p.threadPitch * 1.5;
    const valveGood = L.valveTopEnvelopeZ <= L.rimTopZ - 0.3;
    return [
      {
        label: 'Thread:',
        value: `M${p.stemDiameter.toFixed(0)}×${p.threadPitch.toFixed(2)} (+${p.threadClearance.toFixed(2)})`,
        colorClass: 'text-white'
      },
      {
        label: 'Engagement:',
        value: `${L.engagement.toFixed(1)} mm (${(L.engagement / p.threadPitch).toFixed(1)} turns)`,
        colorClass: engageGood ? 'text-emerald-300' : 'text-amber-300'
      },
      {
        label: 'Bag Hole:',
        value: `Ø${(L.holeR * 2).toFixed(1)} mm`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Valve:',
        value: `Ø${(L.valveR * 2).toFixed(1)}×${p.valveDiscThickness.toFixed(2)} mm ${L.includeValveRetainingLip ? '✓ Captive Lip' : (valveGood ? '✓ Below Rim' : '⚠ Above Rim')}`,
        colorClass: valveGood ? 'text-emerald-300' : 'text-amber-300'
      },
      {
        label: 'Pump:',
        value: p.includePumpAdapter ? `Ø${p.hoseBarbOD.toFixed(1)} barb` : `Ø${(L.rimOR * 2).toFixed(1)} rim`,
        colorClass: 'text-sky-300'
      },
      {
        label: 'Est. Filament:',
        value: `~${assembly.estFilamentGrams} g`,
        colorClass: 'text-indigo-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'VacuumValve',
    plateStlHeader: (idx, total, plate) =>
      `Vacuum Valve Tag Plate ${idx + 1}/${total}${plate?.plateLabel ? ` (${plate.plateLabel})` : ''} (mm)`,
    plateFilename: (idx, total, bb, plate) => {
      const mat = plate?.plateSlug ? `_${plate.plateSlug}` : '';
      return `vacuum_valve_plate_${idx + 1}of${total}${mat}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`;
    },
    gaugeHeaderPrefix: 'VacuumValve Thread Fit Gauge',
    zipFilename: (params) =>
      `vacuum_valve_M${Math.round(params.stemDiameter)}_${params.pumpPreset}.zip`,
    bedStlHeader: 'Vacuum Valve Tag Print Plate',
    jsonFilename: (params) => `vacuum_valve_config_${params.pumpPreset}.json`,
    packGap: 6.0
  }
};
