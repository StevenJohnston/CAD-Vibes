/**
 * Application Controller: Wires Tailwind UI Controls <-> saw/params <-> saw/assembly
 * <-> cad/viewport & cad/export-stl-zip.
 */

import {
  DEFAULT_PARAMS,
  BLADE_PRESETS,
  BEARING_PRESETS,
  MOTOR_PRESETS,
  PRINTER_PRESETS,
  validateParams,
  applyPreset,
  encodeParamsToString,
  decodeParamsFromString
} from './saw/params.js';
import { buildRingSawAssembly } from './saw/assembly.js';
import { CADViewport } from './cad/viewport.js';
import {
  exportSinglePartStl,
  exportPackedPlateStl,
  exportAssemblyZip,
  triggerBlobDownload
} from './cad/export-stl-zip.js';

// =========================================================================
// State
// =========================================================================
let stateParams = loadInitialParams();
let assembly = null;
let currentMode = 'assembled';
let activePlateIndex = 0;
let inspectPartId = 'housing_sump_base';
let showWaterOverlay = true;
let rebuildTimer = null;

function loadInitialParams() {
  try {
    const hash = window.location.hash || '';
    const match = hash.match(/cfg=([^&]+)/);
    if (match && match[1]) {
      return decodeParamsFromString(decodeURIComponent(match[1]));
    }
  } catch (err) {
    console.warn('Could not parse config from URL hash:', err);
  }
  return validateParams(DEFAULT_PARAMS);
}

// =========================================================================
// DOM References
// =========================================================================
const els = {
  viewportWrap: document.getElementById('viewport-container'),
  sidebar: document.getElementById('sidebar'),
  mobileSidebarBtn: document.getElementById('mobile-sidebar-btn'),
  closeSidebarBtn: document.getElementById('btn-close-sidebar'),
  manifoldBadge: document.getElementById('manifold-badge'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  camBtns: Array.from(document.querySelectorAll('.cam-btn')),

  ctxAssembled: document.getElementById('ctx-assembled'),
  ctxExplode: document.getElementById('ctx-explode'),
  ctxPart: document.getElementById('ctx-part'),
  ctxBed: document.getElementById('ctx-bed'),
  ctxGauge: document.getElementById('ctx-gauge'),

  chkCutaway: document.getElementById('chk-cutaway'),
  chkHardware: document.getElementById('chk-hardware'),
  chkWater: document.getElementById('chk-water'),
  btnAnimate: document.getElementById('btn-animate'),
  animDot: document.getElementById('anim-dot'),
  animLabel: document.getElementById('anim-label'),
  sliderExplode: document.getElementById('slider-explode'),
  valExplode: document.getElementById('val-explode'),
  selectInspectPart: document.getElementById('select-inspect-part'),
  btnDownloadInspectStl: document.getElementById('btn-download-inspect-stl'),
  plateButtons: document.getElementById('plate-buttons'),
  bedFitPill: document.getElementById('bed-fit-pill'),
  gaugeSummaryText: document.getElementById('gauge-summary-text'),
  btnWireframe: document.getElementById('btn-wireframe'),

  infoBanner: document.getElementById('info-banner'),
  infoBannerTitle: document.getElementById('info-banner-title'),
  infoBannerDims: document.getElementById('info-banner-dims'),
  infoBannerNote: document.getElementById('info-banner-note'),
  warningsBanner: document.getElementById('warnings-banner'),

  hudEnvelope: document.getElementById('hud-envelope'),
  hudThroat: document.getElementById('hud-throat'),
  hudBelt: document.getElementById('hud-belt'),
  hudSpeed: document.getElementById('hud-speed'),
  hudDry: document.getElementById('hud-dry'),
  hudWeight: document.getElementById('hud-weight'),

  stabDesign: document.getElementById('stab-design'),
  stabParts: document.getElementById('stab-parts'),
  panelDesign: document.getElementById('panel-design'),
  panelParts: document.getElementById('panel-parts'),
  btnReset: document.getElementById('btn-reset'),

  presetBlade: document.getElementById('preset-blade'),
  presetBearing: document.getElementById('preset-bearing'),
  presetMotor: document.getElementById('preset-motor'),
  presetPrinter: document.getElementById('preset-printer'),
  slidersKinematics: document.getElementById('sliders-kinematics'),
  slidersChassis: document.getElementById('sliders-chassis'),
  slidersTolerances: document.getElementById('sliders-tolerances'),
  chkSplashHood: document.getElementById('chk-splash-hood'),
  chkBeltCover: document.getElementById('chk-belt-cover'),
  chkUpperStabilizer: document.getElementById('chk-upper-stabilizer'),
  btnJumpGauge: document.getElementById('btn-jump-gauge'),

  btnCopyLink: document.getElementById('btn-copy-link'),
  btnExportJson: document.getElementById('btn-export-json'),
  inputImportJson: document.getElementById('input-import-json'),

  partsCountLabel: document.getElementById('parts-count-label'),
  printablePartsList: document.getElementById('printable-parts-list'),
  hardwareBomList: document.getElementById('hardware-bom-list'),

  btnExportGauge: document.getElementById('btn-export-gauge'),
  btnExportPlate: document.getElementById('btn-export-plate'),
  btnExportZip: document.getElementById('btn-export-zip'),
  toast: document.getElementById('toast')
};

// =========================================================================
// Toast Helper
// =========================================================================
let toastTimer = null;
function showToast(msg, isError = false) {
  els.toast.textContent = msg;
  els.toast.className = `fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl text-xs font-medium shadow-2xl transition-opacity duration-200 pointer-events-none ${
    isError
      ? 'bg-rose-950/95 border border-rose-500/60 text-rose-100'
      : 'bg-slate-900/95 border border-cyan-500/50 text-cyan-100'
  }`;
  els.toast.style.opacity = '1';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.style.opacity = '0';
  }, 3000);
}

// =========================================================================
// Slider Metadata & Dynamic Builder
// =========================================================================
const SLIDER_GROUPS = {
  kinematics: [
    { key: 'bladeOD', label: 'Diamond Blade OD', min: 115, max: 190, step: 1, unit: 'mm', decimals: 0 },
    { key: 'bladeThickness', label: 'Blade Thickness', min: 1.2, max: 3.0, step: 0.1, unit: 'mm', decimals: 1 },
    { key: 'primaryBeltThick', label: 'Primary C-Belt Thickness', min: 2.2, max: 4.8, step: 0.2, unit: 'mm', decimals: 1 },
    { key: 'driveWheelOD', label: 'Rear Belt Drive Pulley Ø', min: 26, max: 42, step: 1, unit: 'mm', decimals: 0 },
    { key: 'idlerWheelOD', label: 'Belt Return Idlers Ø (5×)', min: 20, max: 32, step: 0.5, unit: 'mm', decimals: 1 },
    { key: 'drivenPulleyTeeth', label: 'Motor GT2 Driven Teeth', min: 40, max: 76, step: 2, unit: 'T', decimals: 0 },
    { key: 'motorPulleyTeeth', label: 'Motor GT2 Pinion Teeth', min: 16, max: 30, step: 2, unit: 'T', decimals: 0 }
  ],
  chassis: [
    { key: 'tableWidth', label: 'Worktable Width', min: 150, max: 240, step: 2, unit: 'mm', decimals: 0 },
    { key: 'sumpWaterDepth', label: 'Blade Water Immersion', min: 8, max: 22, step: 1, unit: 'mm', decimals: 0 },
    { key: 'wallThickness', label: 'Sump Wall Thickness', min: 3.2, max: 6.0, step: 0.2, unit: 'mm', decimals: 1 },
    { key: 'tableThickness', label: 'Worktable Deck Thickness', min: 4.5, max: 8.5, step: 0.5, unit: 'mm', decimals: 1 },
    { key: 'stabilizerHeightMm', label: 'Upper Stabilizer Height', min: 8, max: 30, step: 1, unit: 'mm', decimals: 0 }
  ],
  tolerances: [
    { key: 'bearingFitClearance', label: 'Bearing Press-Fit (+radial)', min: 0.04, max: 0.28, step: 0.02, unit: 'mm', decimals: 2 },
    { key: 'boltClearance', label: 'Bolt Clearance (+radial)', min: 0.10, max: 0.35, step: 0.02, unit: 'mm', decimals: 2 },
    { key: 'slidingClearance', label: 'Sliding Fit Clearance', min: 0.15, max: 0.45, step: 0.05, unit: 'mm', decimals: 2 },
    { key: 'bladeGuideClearance', label: 'Pinch Guide Clearance (/side)', min: 0.04, max: 0.28, step: 0.02, unit: 'mm', decimals: 2 },
    { key: 'vGuideRadialGap', label: 'Plastic V-Guide Guard Gap', min: 0.00, max: 0.80, step: 0.05, unit: 'mm', decimals: 2 }
  ]
};

const sliderInputMap = new Map();

function populatePresetSelect(selectEl, presetMap) {
  selectEl.innerHTML = '';
  Object.entries(presetMap).forEach(([key, obj]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = obj.label;
    selectEl.appendChild(opt);
  });
}

function mountSliders(container, specs) {
  container.innerHTML = '';
  specs.forEach(spec => {
    const wrap = document.createElement('div');
    wrap.className = 'space-y-1';

    const row = document.createElement('div');
    row.className = 'flex justify-between text-[11px]';
    const lbl = document.createElement('span');
    lbl.className = 'text-slate-300';
    lbl.textContent = spec.label;
    const valEl = document.createElement('span');
    valEl.className = 'font-mono text-sky-300';
    row.append(lbl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.className = 'w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer';

    input.addEventListener('input', () => {
      const num = parseFloat(input.value);
      stateParams = validateParams({ ...stateParams, [spec.key]: num });
      valEl.textContent = `${stateParams[spec.key].toFixed(spec.decimals)} ${spec.unit}`;
      scheduleRebuild(false);
    });

    wrap.append(row, input);
    container.appendChild(wrap);
    sliderInputMap.set(spec.key, { input, valEl, spec });
  });
}

function syncControlsFromParams() {
  els.presetBlade.value = stateParams.bladePreset;
  els.presetBearing.value = stateParams.bearingPreset;
  els.presetMotor.value = stateParams.motorPreset;
  els.presetPrinter.value = stateParams.printerPreset;
  els.chkSplashHood.checked = stateParams.includeSplashHood;
  els.chkBeltCover.checked = stateParams.includeBeltCover;
  els.chkUpperStabilizer.checked = stateParams.includeUpperStabilizer;

  sliderInputMap.forEach(({ input, valEl, spec }, key) => {
    const v = stateParams[key];
    input.value = String(v);
    valEl.textContent = `${Number(v).toFixed(spec.decimals)} ${spec.unit}`;
  });
}

// =========================================================================
// Three.js Viewport Instance
// =========================================================================
const viewport = new CADViewport(els.viewportWrap, {
  onSelectPart(partId) {
    viewport.selectedPartId = partId;
    if (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed') {
      const part = assembly?.parts.find(p => p.id === partId);
      if (part) {
        if (part.printable) inspectPartId = part.id;
        updateInfoBanner(part);
        renderCurrentView(false);
      }
    }
  }
});

// =========================================================================
// Rebuild & Render Pipeline
// =========================================================================
function scheduleRebuild(refitCamera = false) {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    rebuildAssembly(refitCamera);
  }, 35);
}

function rebuildAssembly(refitCamera = false) {
  assembly = buildRingSawAssembly(stateParams);
  stateParams = assembly.params;

  if (activePlateIndex >= assembly.packedPlates.plateCount) {
    activePlateIndex = 0;
  }
  if (!assembly.parts.some(p => p.id === inspectPartId)) {
    inspectPartId = assembly.printableParts[0]?.id || assembly.parts[0]?.id;
  }

  updateHudAndBadges();
  updatePartDropdownAndBom();
  updatePlateButtons();
  renderCurrentView(refitCamera);
}

function updateHudAndBadges() {
  const { kin, validation, estFilamentGrams, printableParts } = assembly;
  const m = kin.metrics;

  els.hudEnvelope.textContent = `${m.overallWidthMm.toFixed(0)}×${m.overallDepthMm.toFixed(0)}×${m.overallHeightMm.toFixed(0)} mm`;
  els.hudThroat.textContent = `${m.usableThroatDepthMm.toFixed(0)} × ${m.usableThroatHeightMm.toFixed(0)} mm (free span ${m.unsupportedBladeSpanMm.toFixed(0)} mm)`;
  els.hudBelt.textContent = `C-Belt ~${Math.round(m.primaryBeltLengthMm)}mm (${m.primaryBeltWrapDeg.toFixed(0)}°) • GT2-${kin.motorBeltLengthMm}mm`;
  els.hudSpeed.textContent = `~${Math.round(m.bladeRpm)} RPM (${m.bladeSurfaceMps.toFixed(1)} m/s)`;
  els.hudDry.textContent = `+${m.motorAboveWaterMm.toFixed(0)} mm`;
  els.hudWeight.textContent = `~${estFilamentGrams} g`;

  if (validation.allWatertight) {
    els.manifoldBadge.textContent = `${printableParts.length} STLs • 100% Watertight`;
    els.manifoldBadge.className = 'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-emerald-950/90 text-emerald-300 border border-emerald-500/40';
  } else {
    els.manifoldBadge.textContent = 'Check Manifold';
    els.manifoldBadge.className = 'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-rose-950/90 text-rose-300 border border-rose-500/50';
  }

  if (kin.warnings.length > 0) {
    els.warningsBanner.textContent = 'Note: ' + kin.warnings.join(' • ');
    els.warningsBanner.classList.remove('hidden');
  } else {
    els.warningsBanner.classList.add('hidden');
  }

  els.gaugeSummaryText.textContent = assembly.gauge.summary;
}

function updatePlateButtons() {
  const { packedPlates } = assembly;
  els.plateButtons.innerHTML = '';
  packedPlates.plates.forEach((pl, idx) => {
    const btn = document.createElement('button');
    const active = idx === activePlateIndex;
    btn.className = active
      ? 'px-2 py-0.5 rounded-lg bg-sky-600 text-white font-semibold text-[11px] transition'
      : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition';
    btn.textContent = `P${idx + 1} (${pl.partCount})`;
    btn.addEventListener('click', () => {
      activePlateIndex = idx;
      updatePlateButtons();
      renderCurrentView(true);
    });
    els.plateButtons.appendChild(btn);
  });

  const activePlate = packedPlates.plates[activePlateIndex];
  if (activePlate) {
    const bb = activePlate.bounds;
    const fits = activePlate.fitsBed;
    els.bedFitPill.textContent = `${bb.sizeX.toFixed(0)}×${bb.sizeY.toFixed(0)}×${bb.sizeZ.toFixed(0)} mm ${fits ? '✓ Fits' : '⚠ Overflow'} (${stateParams.bedWidth}×${stateParams.bedDepth})`;
    els.bedFitPill.className = fits
      ? 'px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
      : 'px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-rose-950/90 text-rose-300 border border-rose-500/50';
  }
}

function updatePartDropdownAndBom() {
  const { printableParts, hardwareBom, validation } = assembly;
  const valMap = new Map(validation.parts.map(v => [v.id, v]));

  // Part Inspector select
  els.selectInspectPart.innerHTML = '';
  printableParts.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.bounds.sizeX.toFixed(0)}×${p.bounds.sizeY.toFixed(0)}×${p.bounds.sizeZ.toFixed(0)})`;
    els.selectInspectPart.appendChild(opt);
  });
  els.selectInspectPart.value = inspectPartId;

  // Parts & BOM sidebar list
  els.partsCountLabel.textContent = `${printableParts.length} printable STLs • ${assembly.packedPlates.plateCount} plate(s)`;
  els.printablePartsList.innerHTML = '';

  printableParts.forEach(part => {
    const v = valMap.get(part.id);
    const card = document.createElement('div');
    card.className = 'bg-slate-950/75 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 rounded-xl p-2.5 flex items-center justify-between gap-2 transition cursor-pointer';

    const left = document.createElement('div');
    left.className = 'min-w-0';
    const title = document.createElement('div');
    title.className = 'text-[11px] font-semibold text-slate-100 truncate flex items-center gap-1.5';
    const swatch = document.createElement('span');
    swatch.className = 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/20';
    swatch.style.backgroundColor = `#${part.color.toString(16).padStart(6, '0')}`;
    const nameSpan = document.createElement('span');
    nameSpan.className = 'truncate';
    nameSpan.textContent = part.name;
    title.append(swatch, nameSpan);

    const sub = document.createElement('div');
    sub.className = 'text-[10px] font-mono text-slate-400 mt-0.5';
    sub.textContent = `${part.bounds.sizeX.toFixed(1)}×${part.bounds.sizeY.toFixed(1)}×${part.bounds.sizeZ.toFixed(1)} mm • ${v ? v.triangleCount : 0} tris • ${v && v.watertight ? 'OK' : 'ERR'}`;
    left.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    const inspectBtn = document.createElement('button');
    inspectBtn.className = 'px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-semibold';
    inspectBtn.textContent = 'View';
    inspectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      inspectPartId = part.id;
      els.selectInspectPart.value = part.id;
      setMode('part', true);
    });

    const stlBtn = document.createElement('button');
    stlBtn.className = 'px-2 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-200 border border-sky-500/30 text-[10px] font-semibold';
    stlBtn.textContent = 'STL';
    stlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = exportSinglePartStl(part, 'RingSaw');
      showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
    });

    actions.append(inspectBtn, stlBtn);
    card.append(left, actions);
    card.addEventListener('click', () => {
      inspectPartId = part.id;
      els.selectInspectPart.value = part.id;
      setMode('part', true);
    });
    els.printablePartsList.appendChild(card);
  });

  // Hardware BOM
  els.hardwareBomList.innerHTML = '';
  hardwareBom.forEach(item => {
    const li = document.createElement('li');
    li.className = 'flex items-start gap-2 leading-snug';
    li.innerHTML = `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px] shrink-0">${item.qty}×</span><span>${item.item}</span>`;
    els.hardwareBomList.appendChild(li);
  });
}

function updateInfoBanner(part) {
  if (!part) {
    els.infoBanner.classList.add('hidden');
    return;
  }
  const b = part.bounds;
  els.infoBannerTitle.textContent = `${part.name}${part.printable ? '' : ' (Reference Hardware — Not Printed)'}`;
  els.infoBannerDims.textContent = `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm`;
  els.infoBannerNote.textContent = part.printOrientationNote || (part.printable ? 'Print flat on Z=0.' : 'Excluded automatically from Print Bed & STL/ZIP exports.');
  els.infoBanner.classList.remove('hidden');
}

function renderCurrentView(refitCamera = false) {
  if (!assembly) return;
  const bedSize = {
    width: stateParams.bedWidth,
    depth: stateParams.bedDepth,
    height: stateParams.bedHeight
  };
  const activePlate = assembly.packedPlates.plates[activePlateIndex] || assembly.packedBed;
  const extraCadObjects = (currentMode === 'assembled' && showWaterOverlay)
    ? [assembly.createWaterOverlay()]
    : [];

  viewport.renderScene({
    mode: currentMode,
    parts: assembly.parts,
    packedBed: activePlate,
    gaugeParts: assembly.gauge.parts,
    inspectPartId,
    bedSize,
    refitCamera,
    extraCadObjects
  });

  if (currentMode === 'part') {
    const p = assembly.parts.find(x => x.id === inspectPartId);
    updateInfoBanner(p);
  } else if (currentMode === 'gauge') {
    updateInfoBanner(assembly.gauge.primaryPart);
  } else if (!viewport.selectedPartId) {
    els.infoBanner.classList.add('hidden');
  }
}

function setMode(mode, refitCamera = true) {
  currentMode = mode;
  viewport.selectedPartId = mode === 'part' ? inspectPartId : null;

  els.modeTabs.forEach(btn => {
    const active = btn.dataset.mode === mode;
    btn.className = active
      ? 'mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl bg-sky-600 text-white shadow-sm transition'
      : 'mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 transition';
  });

  const isAsmOrExp = mode === 'assembled' || mode === 'exploded';
  els.ctxAssembled.classList.toggle('hidden', !isAsmOrExp);
  els.ctxExplode.classList.toggle('hidden', mode !== 'exploded');
  els.ctxPart.classList.toggle('hidden', mode !== 'part');
  els.ctxBed.classList.toggle('hidden', mode !== 'bed');
  els.ctxGauge.classList.toggle('hidden', mode !== 'gauge');

  renderCurrentView(refitCamera);
}

// =========================================================================
// Event Wiring
// =========================================================================
populatePresetSelect(els.presetBlade, BLADE_PRESETS);
populatePresetSelect(els.presetBearing, BEARING_PRESETS);
populatePresetSelect(els.presetMotor, MOTOR_PRESETS);
populatePresetSelect(els.presetPrinter, PRINTER_PRESETS);

mountSliders(els.slidersKinematics, SLIDER_GROUPS.kinematics);
mountSliders(els.slidersChassis, SLIDER_GROUPS.chassis);
mountSliders(els.slidersTolerances, SLIDER_GROUPS.tolerances);

els.presetBlade.addEventListener('change', () => {
  stateParams = applyPreset(stateParams, 'blade', els.presetBlade.value);
  syncControlsFromParams();
  rebuildAssembly(true);
});
els.presetBearing.addEventListener('change', () => {
  stateParams = applyPreset(stateParams, 'bearing', els.presetBearing.value);
  syncControlsFromParams();
  rebuildAssembly(false);
});
els.presetMotor.addEventListener('change', () => {
  stateParams = applyPreset(stateParams, 'motor', els.presetMotor.value);
  syncControlsFromParams();
  rebuildAssembly(false);
});
els.presetPrinter.addEventListener('change', () => {
  stateParams = applyPreset(stateParams, 'printer', els.presetPrinter.value);
  syncControlsFromParams();
  rebuildAssembly(currentMode === 'bed');
});

els.chkSplashHood.addEventListener('change', () => {
  stateParams = validateParams({ ...stateParams, includeSplashHood: els.chkSplashHood.checked });
  rebuildAssembly(false);
});
els.chkBeltCover.addEventListener('change', () => {
  stateParams = validateParams({ ...stateParams, includeBeltCover: els.chkBeltCover.checked });
  rebuildAssembly(false);
});
els.chkUpperStabilizer.addEventListener('change', () => {
  stateParams = validateParams({ ...stateParams, includeUpperStabilizer: els.chkUpperStabilizer.checked });
  rebuildAssembly(false);
});

els.modeTabs.forEach(btn => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode, true));
});
els.camBtns.forEach(btn => {
  btn.addEventListener('click', () => viewport.setCameraPreset(btn.dataset.cam));
});

els.chkCutaway.addEventListener('change', () => {
  viewport.cutaway = els.chkCutaway.checked;
  renderCurrentView(false);
});
els.chkHardware.addEventListener('change', () => {
  viewport.showHardware = els.chkHardware.checked;
  renderCurrentView(false);
});
els.chkWater.addEventListener('change', () => {
  showWaterOverlay = els.chkWater.checked;
  renderCurrentView(false);
});
els.btnAnimate.addEventListener('click', () => {
  viewport.animateParts = !viewport.animateParts;
  els.animDot.className = viewport.animateParts
    ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse'
    : 'w-1.5 h-1.5 rounded-full bg-slate-500';
  els.animLabel.textContent = viewport.animateParts ? 'Running' : 'Spin Blade';
});
els.btnWireframe.addEventListener('click', () => {
  viewport.showWireframe = !viewport.showWireframe;
  els.btnWireframe.className = viewport.showWireframe
    ? 'px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-mono border border-sky-400'
    : 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono border border-slate-700';
  renderCurrentView(false);
});

els.sliderExplode.addEventListener('input', () => {
  const pct = parseInt(els.sliderExplode.value, 10) || 0;
  els.valExplode.textContent = `${pct}%`;
  viewport.explodeFactor = pct / 100;
  renderCurrentView(false);
});

els.selectInspectPart.addEventListener('change', () => {
  inspectPartId = els.selectInspectPart.value;
  viewport.selectedPartId = inspectPartId;
  renderCurrentView(true);
});

els.btnDownloadInspectStl.addEventListener('click', () => {
  const part = assembly?.parts.find(p => p.id === inspectPartId);
  if (!part) return;
  const res = exportSinglePartStl(part, 'RingSaw');
  showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
});

els.btnJumpGauge.addEventListener('click', () => setMode('gauge', true));

// Sidebar Tabs
els.stabDesign.addEventListener('click', () => {
  els.panelDesign.classList.remove('hidden');
  els.panelParts.classList.add('hidden');
  els.stabDesign.className = 'flex-1 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 text-white transition';
  els.stabParts.className = 'flex-1 py-1.5 text-xs font-semibold rounded-lg text-slate-400 hover:text-slate-200 transition';
});
els.stabParts.addEventListener('click', () => {
  els.panelDesign.classList.add('hidden');
  els.panelParts.classList.remove('hidden');
  els.stabParts.className = 'flex-1 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 text-white transition';
  els.stabDesign.className = 'flex-1 py-1.5 text-xs font-semibold rounded-lg text-slate-400 hover:text-slate-200 transition';
});

// Mobile Drawer
els.mobileSidebarBtn.addEventListener('click', () => els.sidebar.classList.remove('translate-x-full'));
els.closeSidebarBtn.addEventListener('click', () => els.sidebar.classList.add('translate-x-full'));

// Reset
els.btnReset.addEventListener('click', () => {
  stateParams = validateParams(DEFAULT_PARAMS);
  syncControlsFromParams();
  rebuildAssembly(true);
  showToast('Reset to Taurus 3 + 608-2RS + 775 DC + Bambu H2S defaults');
});

// Share / Save / Load Config
els.btnCopyLink.addEventListener('click', async () => {
  const token = encodeParamsToString(stateParams);
  const url = `${window.location.origin}${window.location.pathname}#cfg=${encodeURIComponent(token)}`;
  window.history.replaceState(null, '', `#cfg=${encodeURIComponent(token)}`);
  try {
    await navigator.clipboard.writeText(url);
    showToast('Shareable parametric config URL copied to clipboard!');
  } catch {
    showToast('Updated page URL hash with parametric config!');
  }
});

els.btnExportJson.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(stateParams, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `ring_saw_config_${Math.round(stateParams.bladeOD)}mm.json`);
  showToast('Saved parametric JSON config');
});

els.inputImportJson.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    stateParams = decodeParamsFromString(text);
    syncControlsFromParams();
    rebuildAssembly(true);
    showToast(`Loaded config from ${file.name}`);
  } catch (err) {
    showToast(`Invalid config JSON: ${err.message}`, true);
  }
  e.target.value = '';
});

// Export Buttons
els.btnExportGauge.addEventListener('click', () => {
  if (!assembly) return;
  const res = exportSinglePartStl(assembly.gauge.primaryPart, 'RingSaw Calibration');
  showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
});

els.btnExportPlate.addEventListener('click', () => {
  if (!assembly) return;
  const plate = assembly.packedPlates.plates[activePlateIndex];
  if (!plate) return;
  const res = exportPackedPlateStl(plate, {
    stlHeader: `Stained Glass Ring Saw Plate ${activePlateIndex + 1}/${assembly.packedPlates.plateCount} (mm)`,
    buildFilename: (bb) =>
      `ring_saw_plate_${activePlateIndex + 1}of${assembly.packedPlates.plateCount}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`
  });
  showToast(`Downloaded ${res.filename} (${res.count} parts, ${(res.bytes / 1024).toFixed(0)} KB)`);
});

els.btnExportZip.addEventListener('click', () => {
  if (!assembly) return;
  const res = exportAssemblyZip(assembly.parts, {
    zipFilename: `stained_glass_ring_saw_${Math.round(stateParams.bladeOD)}mm_${stateParams.bearingName}.zip`,
    readmeText: assembly.readmeText,
    configJson: stateParams,
    gaugeParts: assembly.gauge.parts,
    includePackedBed: true,
    bedStlHeader: 'Stained Glass Ring Saw Print Plate',
    packOptions: {
      bedWidth: stateParams.bedWidth,
      bedDepth: stateParams.bedDepth,
      bedHeight: stateParams.bedHeight,
      gap: 5.5
    }
  });
  showToast(`Downloaded ${res.zipFilename} (${res.fileCount} files incl. STLs, plates, gauge & BOM)!`);
});

// =========================================================================
// Initial Boot
// =========================================================================
syncControlsFromParams();
rebuildAssembly(true);
setMode('assembled', true);
