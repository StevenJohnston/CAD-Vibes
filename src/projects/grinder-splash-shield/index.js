/**
 * Project Definition: Parametric Inland Stained Glass Grinder Splash Shield.
 * Open-top, open-front 15"×13"×13" splash enclosure with 4 tabletop-mating grinder
 * foot cutouts (9.5"×7.5", Ø2" feet) and rear power cord pass-through + splash grommet.
 */

import {
  DEFAULT_PARAMS,
  GRINDER_PRESETS,
  BUILD_MODE_PRESETS,
  PRINTER_PRESETS,
  FOOT_PATTERN_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './params.js';
import { buildGrinderSplashShieldAssembly } from './assembly.js';

export const grinderSplashShieldProject = {
  id: 'grinder-splash-shield',
  version: '1.1.0',
  name: 'Grinder Splash Shield',
  shortName: 'Splash Shield',
  subtitle: 'Open-Top 15"×13"×13" Inland Grinder Shield — Center Cutout + Drip Lip, 45° Front Cut & Gusseted Corners (Z-up mm)',
  category: 'Stained Glass',
  tagline: '15"×13"×13" open-top shield, lipped center cutout, 45° front chamfer, reinforced gusset corners',
  accent: 'sky',
  defaultHidden: false,
  iconSvg: `
    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
      <path stroke-linecap="round" stroke-linejoin="round" d="M4 5v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5"></path>
      <circle cx="8.5" cy="18" r="1.4"></circle>
      <circle cx="15.5" cy="18" r="1.4"></circle>
      <path stroke-linecap="round" stroke-linejoin="round" d="M4 11h16"></path>
    </svg>
  `,

  defaultParams: DEFAULT_PARAMS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString,
  resetMessage: 'Reset to 15"×13"×13" Inland Grinder splash shield (lipped Ø165 mm floor cutout, 80 mm 45° front chamfer, gusseted peg-locked corners)',

  features: {
    hasAnimation: false,
    animateLabel: '',
    hasExtraOverlay: true,
    extraOverlayLabel: 'Inland Grinder Ghost',
    hasGauge: true,
    defaultInspectPartId: 'floor_fl'
  },

  controls: [
    {
      title: 'Grinder, Build Mode & Printer Presets',
      titleColor: 'text-sky-400',
      showGaugeJump: true,
      presets: [
        {
          key: 'grinder',
          paramKey: 'grinderPreset',
          label: 'Grinder Shield Size Preset',
          options: GRINDER_PRESETS,
          refitOnChange: true
        },
        {
          key: 'buildMode',
          paramKey: 'buildMode',
          label: '3D Print Build Architecture',
          options: BUILD_MODE_PRESETS,
          refitOnChange: true,
          hint: 'Modular Interlocking Kit splits cleanly into flat zero-support panels that fit standard 220–340 mm print beds.'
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
      title: 'Splash Shield Outer Dimensions & 45° Front Cut',
      titleColor: 'text-cyan-400',
      sliders: [
        { key: 'enclosureWidth', label: 'Outer Width (15" = 381 mm)', min: 260, max: 520, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'enclosureDepth', label: 'Outer Depth (13" = 330.2 mm)', min: 240, max: 460, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'enclosureHeight', label: 'Wall Height (13" = 330.2 mm)', min: 200, max: 460, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'frontTopChamfer', label: 'Front-Top 45° Side Chamfer (0 = Square)', min: 0, max: 140, step: 5.0, unit: 'mm', decimals: 0 }
      ]
    },
    {
      title: 'Bottom Floor Center Cutout & Splash Lip',
      titleColor: 'text-indigo-400',
      sliders: [
        { key: 'centerCutoutDia', label: 'Center Material-Saving Cutout Ø', min: 60, max: 220, step: 5.0, unit: 'mm', decimals: 0 },
        { key: 'centerCutoutLipHeight', label: 'Center Cutout Drip-Dam Lip Height', min: 0.0, max: 10.0, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        {
          key: 'includeCenterCutout',
          label: 'Include Circular Center Floor Cutout + Splash Lip',
          spanFull: true,
          highlight: 'indigo'
        }
      ]
    },
    {
      title: 'Grinder Foot Rings, Sealed Threads & Custom Feet',
      titleColor: 'text-emerald-400',
      presets: [
        {
          key: 'footPattern',
          paramKey: 'footPadPattern',
          label: 'Thread-In Foot Bottom Surface Pattern',
          options: FOOT_PATTERN_PRESETS,
          hint: 'All 3 patterns print upright flat on Z = 0 with zero supports (45° self-supporting studs/waffle tread for TPU 95A).'
        }
      ],
      sliders: [
        { key: 'footSpacingX', label: 'Foot Spacing L-R (9.5" = 241.3 mm)', min: 120, max: 360, step: 0.1, unit: 'mm', decimals: 1 },
        { key: 'footSpacingY', label: 'Foot Spacing F-B (7.5" = 190.5 mm)', min: 100, max: 320, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'footDiameter', label: 'Grinder Foot Ø (2" = 50.8 mm)', min: 24, max: 76, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'footClearance', label: 'Foot Ring Drop-In Clearance', min: 1.0, max: 12.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'footOffsetY', label: 'Foot Pattern Shift (-Front / +Back)', min: -40, max: 40, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'footDripRimHeight', label: 'Foot Locator Ring Height', min: 0.0, max: 10.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'footThreadDia', label: 'Foot Center Thread Ø (Angle-izer M12)', min: 10, max: 22, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'footThreadClearance', label: 'Thread Clearance (T14 = 0.14 mm)', min: 0.08, max: 0.32, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'footThreadBossHeight', label: 'Center Thread Boss Height (0 = Flush)', min: 0.0, max: 8.0, step: 0.5, unit: 'mm', decimals: 1 },
        { key: 'footPadDia', label: 'Thread-In Foot Pad Ø (Radius = Ø/2)', min: 16, max: 70, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'footPadHeight', label: 'Thread-In Foot Thickness (Thin TPU ≥ 0.8 mm)', min: 0.8, max: 18.0, step: 0.2, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        {
          key: 'sealFootPockets',
          label: 'Seal Floor Under Feet + Add Center M12 Threads',
          spanFull: true,
          highlight: 'emerald'
        },
        {
          key: 'includeThreadedFeet',
          label: 'Include 4× Separate Thread-In Feet (TPU 95A / PETG)',
          spanFull: true,
          highlight: 'amber'
        }
      ]
    },
    {
      title: 'Rear Power Cord Pass-Through & Grommet',
      titleColor: 'text-amber-400',
      sliders: [
        { key: 'cordHoleDia', label: 'Cord / 3-Prong Plug Hole Ø', min: 18, max: 60, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'cordOffsetX', label: 'Cord Hole X Offset (-Left / +Right)', min: -120, max: 120, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'cordHeightZ', label: 'Cord Hole Center Height (Z)', min: 28, max: 120, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'cordPassDia', label: 'Grommet Inner Cord Bore Ø', min: 6.0, max: 16.0, step: 0.5, unit: 'mm', decimals: 1 }
      ],
      toggles: [
        {
          key: 'includeCordGrommet',
          label: 'Include 2-Piece Snap-In Cord Splash Grommet',
          spanFull: true,
          highlight: 'amber'
        }
      ]
    },
    {
      title: 'Wall Thickness, Corner Rigidity & Interlock Fit',
      titleColor: 'text-teal-400',
      sliders: [
        { key: 'wallThickness', label: 'Splash Wall Thickness', min: 2.4, max: 6.0, step: 0.02, unit: 'mm', decimals: 2 },
        { key: 'floorThickness', label: 'Floor Plate Thickness', min: 2.4, max: 8.0, step: 0.2, unit: 'mm', decimals: 1 },
        { key: 'frontDripLipHeight', label: 'Front Floor Spill Lip (0 = Flush)', min: 0.0, max: 20.0, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'channelHeight', label: 'Floor Wall-Track Channel Height', min: 6.0, max: 16.0, step: 1.0, unit: 'mm', decimals: 0 },
        { key: 'cornerBraceArmLength', label: 'Top Corner Brace Arm Length', min: 50, max: 220, step: 5.0, unit: 'mm', decimals: 0 },
        { key: 'cornerGussetSize', label: 'Top Corner Gusset Size', min: 24, max: 130, step: 4.0, unit: 'mm', decimals: 0 },
        { key: 'cornerPostArm', label: 'Vertical Corner Post Wrap Arm', min: 24, max: 100, step: 2.0, unit: 'mm', decimals: 0 },
        { key: 'cornerTowerHeight', label: 'Floor Corner Buttress Height', min: 18, max: 100, step: 2.0, unit: 'mm', decimals: 0 },
        { key: 'fitClearance', label: 'Dovetail & Peg Interlock Clearance', min: 0.00, max: 0.45, step: 0.01, unit: 'mm', decimals: 2 },
        { key: 'bracePanelClearance', label: 'Brace-to-Panel Slot Clearance (Per Side)', min: 0.06, max: 0.50, step: 0.02, unit: 'mm', decimals: 2 }
      ],
      toggles: [
        {
          key: 'includeCornerBraces',
          label: 'Reinforced Gusseted Corners, Tall Buttresses & Peg Locks',
          spanFull: true,
          highlight: 'emerald'
        },
        {
          key: 'includeTopRimRails',
          label: 'Top & 45° Edge Stiffener Caps (Top Stays 100% Open)',
          spanFull: true,
          highlight: 'sky'
        },
        {
          key: 'includeWallDripLip',
          label: 'Slide-In 45° Dovetail Drip Lip Rails (6× Split, Flat Engineering-Plate Walls)',
          spanFull: true,
          highlight: 'cyan'
        }
      ]
    }
  ],

  buildAssembly(rawParams) {
    return buildGrinderSplashShieldAssembly(rawParams);
  },

  getHudMetrics(assembly) {
    const l = assembly.layout;
    const p = assembly.params;
    const wt = assembly.validation && assembly.validation.allWatertight;

    return [
      {
        label: 'Outer Envelope (No Top):',
        value: `${l.widthIn.toFixed(1)}"×${l.depthIn.toFixed(1)}"×${l.heightIn.toFixed(1)}" (${l.W.toFixed(0)}×${l.D.toFixed(0)}×${l.H.toFixed(0)} mm)`,
        colorClass: 'text-white'
      },
      {
        label: 'Grinder Foot Pockets:',
        value: p.sealFootPockets
          ? `Sealed Ø${l.footHoleDia.toFixed(0)} rings • 4× M${p.footThreadDia.toFixed(0)}×${p.footThreadPitch.toFixed(1)} (T${Math.round(p.footThreadClearance * 100)})`
          : `${l.footSpacingXIn.toFixed(1)}"×${l.footSpacingYIn.toFixed(1)}" • 4× Ø${l.footHoleDia.toFixed(1)} open`,
        colorClass: 'text-emerald-300'
      },
      {
        label: 'Power Cord Cutout:',
        value: `Ø${p.cordHoleDia.toFixed(0)} mm @ Z=${p.cordHeightZ.toFixed(0)} mm${p.includeCordGrommet ? ` (+Ø${p.cordPassDia.toFixed(1)} grommet)` : ''}`,
        colorClass: 'text-amber-300'
      },
      {
        label: 'Floor Center Cutout:',
        value: p.includeCenterCutout
          ? `Ø${p.centerCutoutDia.toFixed(0)} mm • ${p.centerCutoutLipHeight.toFixed(1)} mm drip lip`
          : 'Solid floor (disabled)',
        colorClass: p.includeCenterCutout ? 'text-indigo-300' : 'text-slate-400'
      },
      {
        label: 'Front 45° Cut & Corners:',
        value: `${p.frontTopChamfer > 0.5 ? `${p.frontTopChamfer.toFixed(0)} mm 45° cut` : 'Square'} • ${p.includeCornerBraces ? `${p.cornerBraceArmLength.toFixed(0)} mm braces / ${p.cornerGussetSize.toFixed(0)} mm gussets` : 'Standard joints'}`,
        colorClass: 'text-cyan-300'
      },
      {
        label: 'Parts & Print Plates:',
        value: `${assembly.printableParts.length} parts • ${assembly.packedPlates.plateCount} plate${assembly.packedPlates.plateCount === 1 ? '' : 's'} (${p.bedWidth}×${p.bedDepth})`,
        colorClass: assembly.packedPlates.allFit ? 'text-sky-300' : 'text-rose-300'
      },
      {
        label: 'Mesh / Est. PETG:',
        value: `${wt ? '✓ Manifold' : '⚠ Check'} • ~${assembly.estFilamentGrams} g`,
        colorClass: wt ? 'text-emerald-300' : 'text-rose-300'
      }
    ];
  },

  exportConfig: {
    stlHeaderPrefix: 'GrinderSplashShield',
    plateStlHeader: (idx, total) => `Inland Grinder Splash Shield Plate ${idx + 1}/${total} (mm)`,
    plateFilename: (idx, total, bb) =>
      `grinder_splash_shield_plate_${idx + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    gaugeHeaderPrefix: 'Grinder Splash Shield Fit Gauge',
    zipFilename: (params) =>
      `inland_grinder_splash_shield_${Math.round(params.enclosureWidth)}x${Math.round(params.enclosureDepth)}x${Math.round(params.enclosureHeight)}mm.zip`,
    bedStlHeader: 'Inland Grinder Splash Shield Print Plate',
    jsonFilename: (params) =>
      `grinder_splash_shield_config_${Math.round(params.enclosureWidth)}x${Math.round(params.enclosureDepth)}.json`,
    packGap: 6.0
  }
};
