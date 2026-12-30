/**
 * Multi-Project Parametric 3D CAD Studio Controller.
 * Wires the Left Project Sidebar (including hidden/secret project toggling),
 * Dynamic Project Controls, Shared CADViewport, and STL/ZIP Exporters.
 */

import { PROJECTS, getProjectById } from './projects/registry.js';
import {
  parseRoute,
  buildProjectUrl,
  syncRouteUrl,
  subscribeRouteChanges
} from './router.js';
import { CADViewport } from './cad/viewport.js';
import { packBedLayout } from './cad/bed-packer.js';
import {
  exportSinglePartStl,
  exportPackedPlateStl,
  exportAssemblyZip,
  exportGaugeBoardsZip,
  triggerBlobDownload
} from './cad/export-stl-zip.js';
import {
  getProjectVersion,
  buildVerboseSuffix,
  decorateFilename,
  buildExportStlHeader,
  buildVersionedConfigPayload,
  formatExportBadgeText,
  getExportSettingsReport
} from './cad/export-meta.js';
import { buildSpecTagPart } from './cad/spec-tag.js';
import { resolveParamKeysForParts } from './cad/part-param-links.js';

// =========================================================================
// Accent Styles & Hidden-Project Persistence
// =========================================================================
const ACCENT_STYLES = {
  amber: {
    badgeBg: 'from-amber-500 to-orange-300',
    iconBg: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    activeCard: 'bg-amber-500/10 border-amber-500/50 text-white'
  },
  sky: {
    badgeBg: 'from-sky-500 to-cyan-300',
    iconBg: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    activeCard: 'bg-sky-500/10 border-sky-500/50 text-white'
  },
  emerald: {
    badgeBg: 'from-emerald-500 to-teal-300',
    iconBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    activeCard: 'bg-emerald-500/10 border-emerald-500/50 text-white'
  },
  violet: {
    badgeBg: 'from-violet-500 to-fuchsia-300',
    iconBg: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    activeCard: 'bg-violet-500/10 border-violet-500/50 text-white'
  }
};

const STORAGE_HIDDEN_KEY = 'cadStudio.hiddenProjectOverrides.v1';
const STORAGE_COLLAPSED_KEY = 'cadStudio.projectsSidebarCollapsed.v1';
const STORAGE_SPEC_TAG_KEY = 'cadStudio.embedSpecTagInStl.v1';
const STORAGE_GUIDE_PROGRESS_KEY = 'cadStudio.buildGuideProgress.v1';

function loadGuideProgressStore() {
  try {
    const raw = window.localStorage.getItem(STORAGE_GUIDE_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch {
    return {};
  }
}

function saveGuideProgressStore(store) {
  try {
    window.localStorage.setItem(STORAGE_GUIDE_PROGRESS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors in private browsing modes
  }
}

function loadHiddenOverrides() {
  try {
    const raw = window.localStorage.getItem(STORAGE_HIDDEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch {
    return {};
  }
}

function saveHiddenOverrides(map) {
  try {
    window.localStorage.setItem(STORAGE_HIDDEN_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors in private browsing modes
  }
}

// =========================================================================
// Application State
// =========================================================================
const hiddenOverrides = loadHiddenOverrides();
// Always default to false on page load so hidden projects stay secret until toggled!
let showHiddenProjects = false;

const projectParamsCache = new Map();
const projectDisplayStateCache = new Map();
let activeProject = null;
let stateParams = null;
let assembly = null;
let currentMode = 'assembled';
let activePlateIndex = 0;
let activeGaugeBoardIndex = -1; // -1 = All Boards gallery when multiple boards exist
let selectedGaugePartId = null;
let selectedGaugePartIds = [];
let returnToGaugeBoardIndex = null;
let returnToGuideStepIndex = null;
let activeGuide = null; // Current tour (Build Guide or Usage Demo) data
let activeGuideKind = 'build'; // 'build' | 'demo'
const tourStepIndices = { build: 0, demo: 0 };
let guideStepIndex = 0; // Working index for activeGuideKind (stashed on kind switch)
let guideProgressPct = 0;
let guideGhostPrior = true;
let guideShowFullContext = false;
let guideOutlineOpen = false;
let guideSpinActive = false;
let guideSeqState = { phase: 'idle', progress: 0, pauseRemaining: 0, pauseDuration: 0.5, activeClipLabel: '', activePartIds: [], onlyPartIds: null };
const expandedGuideGroups = new Set();
let activeRightTab = 'design'; // 'design' | 'parts' | 'guide' | 'demo'
const guideProgressStore = loadGuideProgressStore();
let selectedPartIds = [];
let inspectPartId = null;
let inspectPartItems = []; // Array<{ id: string, qty: number }> for single or multi-part Custom Print Plate
let activeCustomPlate = null;
let customPlateFocusIds = [];
let showExtraOverlay = true;
let mainAnimate = false;
let kitViewMode = 'assembled'; // 'assembled' | 'exploded' | 'plate'
let kitExplodePct = 75;
let kitCutaway = false;
let kitShowHardware = true;
let kitAnimate = false;
let selectedKitSubPartId = null;
let selectedKitSubPartIds = [];
let rebuildTimer = null;
let rebuildRafId = null;
let lastRebuildMs = 20;
let partsBomDirty = true;
let inspectDropdownDirty = true;
let lastPickMeta = null;
let hiddenPanelOpen = false;
let activeColorUndoSession = null;
let partSearchQuery = '';
let partSearchIsolatedId = null;
let partSearchDropdownOpen = false;
let partSearchHighlightIdx = -1;
let embedSpecTagInStl = true;
let cachedSpecTagPart = null;

try {
  const savedSpecTag = window.localStorage.getItem(STORAGE_SPEC_TAG_KEY);
  if (savedSpecTag !== null) embedSpecTagInStl = savedSpecTag === '1';
} catch {
  // ignore storage errors
}

function getActiveSpecTagPart() {
  if (!activeProject || !stateParams) return null;
  if (!cachedSpecTagPart) {
    cachedSpecTagPart = buildSpecTagPart(activeProject, stateParams);
  }
  return cachedSpecTagPart;
}

function buildVersionedReadmeHeader(project, params) {
  const report = getExportSettingsReport(project, params);
  const lines = [
    `PROJECT: ${report.projectName} (${report.projectId}) — v${report.version}`,
    `EXPORT SUFFIX: ${buildVerboseSuffix(project, params).suffix}`,
    report.modified.length > 0
      ? `MODIFIED FROM DEFAULTS (${report.modified.length}): ${report.modified.map(m => `${m.key}=${m.value} (default ${m.defaultValue})`).join(', ')}`
      : 'MODIFIED FROM DEFAULTS: None (using project defaults)',
    '-------------------------------------------------------------------------',
    ''
  ];
  return lines.join('\n');
}

const QUICK_COLOR_SWATCHES = [
  { name: 'Sky', hex: 0x38bdf8 },
  { name: 'Emerald', hex: 0x34d399 },
  { name: 'Amber', hex: 0xfbbf24 },
  { name: 'Rose', hex: 0xf43f5e },
  { name: 'Violet', hex: 0xa78bfa },
  { name: 'Orange', hex: 0xfb923c },
  { name: 'Silver', hex: 0xe2e8f0 },
  { name: 'Slate', hex: 0x64748b }
];

function getActiveDisplayState() {
  if (!activeProject) {
    return { hiddenPartIds: new Set(), colorOverrides: new Map(), history: [] };
  }
  let st = projectDisplayStateCache.get(activeProject.id);
  if (!st) {
    st = {
      hiddenPartIds: new Set(),
      colorOverrides: new Map(),
      history: []
    };
    projectDisplayStateCache.set(activeProject.id, st);
  }
  return st;
}

function hexIntToCss(hexInt) {
  return `#${((Number(hexInt) || 0) >>> 0).toString(16).padStart(6, '0')}`;
}

function cssHexToInt(cssStr) {
  const cleaned = String(cssStr || '').replace(/^#/, '').trim();
  const parsed = parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? (parsed & 0xffffff) : 0x64748b;
}

function getResolvedPartColor(part) {
  if (!part) return 0x64748b;
  const st = getActiveDisplayState();
  return st.colorOverrides.has(part.id) ? st.colorOverrides.get(part.id) : part.color;
}

// Active project dynamic control bindings (cleared & rebuilt on project switch)
const presetSelectMap = new Map();
const sliderInputMap = new Map();
const toggleInputMap = new Map();
// Part-selection parameter highlighting (see src/cad/part-param-links.js):
// effective control key -> { el, section } DOM refs retained at mount time,
// plus every mounted control section so section highlights can be cleared.
const paramHighlightEls = new Map();
const paramHighlightSections = new Set();
const highlightedParamKeys = new Set();

function isProjectHidden(project) {
  if (!project) return false;
  if (Object.prototype.hasOwnProperty.call(hiddenOverrides, project.id)) {
    return Boolean(hiddenOverrides[project.id]);
  }
  return Boolean(project.defaultHidden);
}

function setProjectHidden(projectId, hidden) {
  hiddenOverrides[projectId] = Boolean(hidden);
  saveHiddenOverrides(hiddenOverrides);
}

function getVisibleProjects() {
  if (showHiddenProjects) return PROJECTS.slice();
  return PROJECTS.filter(p => !isProjectHidden(p));
}

// =========================================================================
// DOM References
// =========================================================================
const els = {
  mobileBackdrop: document.getElementById('mobile-backdrop'),
  projectSidebar: document.getElementById('project-sidebar'),
  btnCollapseProjects: document.getElementById('btn-collapse-projects'),
  collapseChevronIcon: document.getElementById('collapse-chevron-icon'),
  btnCloseProjects: document.getElementById('btn-close-projects'),
  mobileProjectsBtn: document.getElementById('mobile-projects-btn'),
  projectCountLabel: document.getElementById('project-count-label'),
  projectList: document.getElementById('project-list'),
  btnToggleHidden: document.getElementById('btn-toggle-hidden'),
  iconHiddenOff: document.getElementById('icon-hidden-off'),
  iconHiddenOn: document.getElementById('icon-hidden-on'),

  viewportWrap: document.getElementById('viewport-container'),
  emptyWorkspace: document.getElementById('empty-workspace'),
  projectIconWrap: document.getElementById('project-icon-wrap'),
  projectTitle: document.getElementById('project-title'),
  projectVersionBadge: document.getElementById('project-version-badge'),
  projectSubtitle: document.getElementById('project-subtitle'),
  manifoldBadge: document.getElementById('manifold-badge'),
  btnCopyProjectLink: document.getElementById('btn-copy-project-link'),

  sidebar: document.getElementById('sidebar'),
  mobileSidebarBtn: document.getElementById('mobile-sidebar-btn'),
  closeSidebarBtn: document.getElementById('btn-close-sidebar'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  tabModeGuide: document.getElementById('tab-mode-guide'),
  tabModeDemo: document.getElementById('tab-mode-demo'),
  tabModeGauge: document.getElementById('tab-mode-gauge'),
  camBtns: Array.from(document.querySelectorAll('.cam-btn')),

  ctxAssembled: document.getElementById('ctx-assembled'),
  ctxExplode: document.getElementById('ctx-explode'),
  ctxGuide: document.getElementById('ctx-guide'),
  ctxPart: document.getElementById('ctx-part'),
  ctxBed: document.getElementById('ctx-bed'),
  ctxGauge: document.getElementById('ctx-gauge'),
  ctxExtraOverlayWrap: document.getElementById('ctx-extra-overlay-wrap'),
  chkExtraOverlay: document.getElementById('chk-extra-overlay'),
  extraOverlayLabel: document.getElementById('extra-overlay-label'),
  ctxAnimateWrap: document.getElementById('ctx-animate-wrap'),

  btnGuidePrevTop: document.getElementById('btn-guide-prev-top'),
  guideStepPill: document.getElementById('guide-step-pill'),
  btnGuideNextTop: document.getElementById('btn-guide-next-top'),
  btnGuideReplay: document.getElementById('btn-guide-replay'),
  sliderGuideApproach: document.getElementById('slider-guide-approach'),
  valGuideApproach: document.getElementById('val-guide-approach'),
  chkGuideGhost: document.getElementById('chk-guide-ghost'),
  wrapGuideFullCtx: document.getElementById('wrap-guide-full-ctx'),
  chkGuideFullCtx: document.getElementById('chk-guide-full-ctx'),
  btnGuideRefocus: document.getElementById('btn-guide-refocus'),
  btnGuideSpin: document.getElementById('btn-guide-spin'),
  guideSpinDot: document.getElementById('guide-spin-dot'),
  guideSpinLabel: document.getElementById('guide-spin-label'),

  guideStatusPill: document.getElementById('guide-status-pill'),
  guideStatusDot: document.getElementById('guide-status-dot'),
  guideStatusText: document.getElementById('guide-status-text'),
  guideStatusBarTrack: document.getElementById('guide-status-bar-track'),
  guideStatusBar: document.getElementById('guide-status-bar'),

  guideBottomBar: document.getElementById('guide-bottom-bar'),
  guideBarBadge: document.getElementById('guide-bar-badge'),
  guideBarTitle: document.getElementById('guide-bar-title'),
  guideBarSub: document.getElementById('guide-bar-sub'),
  btnGuidePrevBar: document.getElementById('btn-guide-prev-bar'),
  btnGuideDoneNextBar: document.getElementById('btn-guide-done-next-bar'),
  guideTimelineDots: document.getElementById('guide-timeline-dots'),
  hudMetricsWrap: document.getElementById('hud-metrics-wrap'),

  chkCutaway: document.getElementById('chk-cutaway'),
  chkHardware: document.getElementById('chk-hardware'),
  btnAnimate: document.getElementById('btn-animate'),
  animDot: document.getElementById('anim-dot'),
  animLabel: document.getElementById('anim-label'),
  sliderExplode: document.getElementById('slider-explode'),
  valExplode: document.getElementById('val-explode'),
  inspectPartLabel: document.getElementById('inspect-part-label'),
  selectInspectPart: document.getElementById('select-inspect-part'),
  customPlateBadge: document.getElementById('custom-plate-badge'),
  selectAddInspectPart: document.getElementById('select-add-inspect-part'),
  customPlateFitPill: document.getElementById('custom-plate-fit-pill'),
  btnClearCustomPlate: document.getElementById('btn-clear-custom-plate'),
  btnBackToGauge: document.getElementById('btn-back-to-gauge'),
  btnDownloadInspectStl: document.getElementById('btn-download-inspect-stl'),
  plateButtons: document.getElementById('plate-buttons'),
  bedFitPill: document.getElementById('bed-fit-pill'),
  gaugeBoardButtons: document.getElementById('gauge-board-buttons'),
  gaugeSummaryText: document.getElementById('gauge-summary-text'),
  btnDownloadActiveGauge: document.getElementById('btn-download-active-gauge'),
  btnDownloadAllGauges: document.getElementById('btn-download-all-gauges'),
  ctxKitMiniApp: document.getElementById('ctx-kit-miniapp'),
  kitViewTabs: Array.from(document.querySelectorAll('.kit-view-tab')),
  kitExplodeWrap: document.getElementById('kit-explode-wrap'),
  sliderKitExplode: document.getElementById('slider-kit-explode'),
  valKitExplode: document.getElementById('val-kit-explode'),
  kitAsmToggles: document.getElementById('kit-asm-toggles'),
  chkKitCutaway: document.getElementById('chk-kit-cutaway'),
  chkKitHardware: document.getElementById('chk-kit-hardware'),
  btnKitAnimate: document.getElementById('btn-kit-animate'),
  kitAnimDot: document.getElementById('kit-anim-dot'),
  kitAnimLabel: document.getElementById('kit-anim-label'),
  btnWireframe: document.getElementById('btn-wireframe'),

  ctxPieceTools: document.getElementById('ctx-piece-tools'),
  btnToggleHiddenParts: document.getElementById('btn-toggle-hidden-parts'),
  hiddenPartsBadge: document.getElementById('hidden-parts-badge'),
  btnUndoPartAction: document.getElementById('btn-undo-part-action'),
  btnResetPartOverrides: document.getElementById('btn-reset-part-overrides'),

  ctxPartSearch: document.getElementById('ctx-part-search'),
  inputPartSearch: document.getElementById('input-part-search'),
  partSearchCount: document.getElementById('part-search-count'),
  btnClearPartSearch: document.getElementById('btn-clear-part-search'),
  btnTogglePartDropdown: document.getElementById('btn-toggle-part-dropdown'),
  partSearchDropdown: document.getElementById('part-search-dropdown'),

  infoBanner: document.getElementById('info-banner'),
  infoBannerTitle: document.getElementById('info-banner-title'),
  infoBannerLayer: document.getElementById('info-banner-layer'),
  infoBannerDims: document.getElementById('info-banner-dims'),
  infoBannerNote: document.getElementById('info-banner-note'),
  infoBannerSelectionList: document.getElementById('info-banner-selection-list'),
  infoBannerActions: document.getElementById('info-banner-actions'),
  btnInspectSelected: document.getElementById('btn-inspect-selected'),
  btnInspectSelectedLabel: document.getElementById('btn-inspect-selected-label'),
  btnHideSelected: document.getElementById('btn-hide-selected'),
  btnHideSelectedLabel: document.getElementById('btn-hide-selected-label'),
  inputPartColor: document.getElementById('input-part-color'),
  partColorSwatches: document.getElementById('part-color-swatches'),
  btnResetPartColor: document.getElementById('btn-reset-part-color'),
  btnClearSelection: document.getElementById('btn-clear-selection'),
  infoBannerLinks: document.getElementById('info-banner-links'),

  hiddenPartsPanel: document.getElementById('hidden-parts-panel'),
  hiddenPanelCount: document.getElementById('hidden-panel-count'),
  btnCloseHiddenPanel: document.getElementById('btn-close-hidden-panel'),
  hiddenPartsList: document.getElementById('hidden-parts-list'),
  btnPanelUndo: document.getElementById('btn-panel-undo'),
  btnPanelResetAll: document.getElementById('btn-panel-reset-all'),

  warningsBanner: document.getElementById('warnings-banner'),
  hudMetricsBar: document.getElementById('hud-metrics-bar'),

  stabDesign: document.getElementById('stab-design'),
  stabParts: document.getElementById('stab-parts'),
  stabGuide: document.getElementById('stab-guide'),
  stabDemo: document.getElementById('stab-demo'),
  panelDesign: document.getElementById('panel-design'),
  panelParts: document.getElementById('panel-parts'),
  panelGuide: document.getElementById('panel-guide'),
  btnOpenGuideFromBom: document.getElementById('btn-open-guide-from-bom'),
  btnOpenDemoFromBom: document.getElementById('btn-open-demo-from-bom'),
  guideProgressHeading: document.getElementById('guide-progress-heading'),
  guideProgressText: document.getElementById('guide-progress-text'),
  guideProgressBar: document.getElementById('guide-progress-bar'),
  btnGuideToggleOutline: document.getElementById('btn-guide-toggle-outline'),
  btnGuideResetProgress: document.getElementById('btn-guide-reset-progress'),
  guidePhasePills: document.getElementById('guide-phase-pills'),
  guideOutlineDrawer: document.getElementById('guide-outline-drawer'),
  guideStepContent: document.getElementById('guide-step-content'),
  dynamicControlsRoot: document.getElementById('dynamic-controls-root'),
  btnReset: document.getElementById('btn-reset'),

  btnCopyLink: document.getElementById('btn-copy-link'),
  btnExportJson: document.getElementById('btn-export-json'),
  inputImportJson: document.getElementById('input-import-json'),

  partsCountLabel: document.getElementById('parts-count-label'),
  printablePartsList: document.getElementById('printable-parts-list'),
  hardwareBomList: document.getElementById('hardware-bom-list'),

  exportVersionSummary: document.getElementById('export-version-summary'),
  chkEmbedSpecTag: document.getElementById('chk-embed-spec-tag'),
  btnExportSpecTag: document.getElementById('btn-export-spec-tag'),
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

async function copyPartName(partName) {
  const text = String(partName || '').trim();
  if (!text) return;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (!ok) throw new Error('execCommand copy failed');
    }
    showToast(`Copied "${text}"`);
  } catch {
    showToast(`Could not copy "${text}"`, true);
  }
}

els.infoBannerTitle.addEventListener('click', () => {
  const partName = els.infoBannerTitle.dataset.copyPartName;
  if (partName) copyPartName(partName);
});

// =========================================================================
// Three.js Viewport Instance
// =========================================================================
const viewport = new CADViewport(els.viewportWrap, {
  onGuideProgressChange(progress) {
    guideProgressPct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
    if (els.sliderGuideApproach) els.sliderGuideApproach.value = String(guideProgressPct);
    if (els.valGuideApproach) els.valGuideApproach.textContent = `${guideProgressPct}%`;
  },
  onGuideSequenceState(seqState) {
    guideSeqState = seqState;
    updateGuideStatusPill(seqState);
  },
  onSelectPart(partId, pickMeta = null) {
    activeColorUndoSession = null;
    lastPickMeta = pickMeta;
    const rawNextIds = Array.isArray(pickMeta?.nextSelectedIds)
      ? pickMeta.nextSelectedIds
      : (partId ? [partId] : []);

    if (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed' || (currentMode === 'guide' || currentMode === 'demo')) {
      const validIds = rawNextIds.filter(id => Boolean(getPartById(id)));
      selectedPartIds = validIds;
      const primaryId = (partId && validIds.includes(partId))
        ? partId
        : (validIds.length > 0 ? validIds[validIds.length - 1] : null);
      viewport.setSelectedParts(selectedPartIds, primaryId);

      if (selectedPartIds.length > 0) {
        syncInspectFromSelection(selectedPartIds);
      }

      updateSelectionInfoBanner();
      markPartsBomDirty();

      if (pickMeta?.action === 'remove' && pickMeta.hitStack?.length > 1) {
        const removedPart = getPartById(pickMeta.toggledId);
        const nextLayerNum = ((pickMeta.layerIndex + 1) % pickMeta.hitStack.length) + 1;
        if (removedPart) {
          showToast(`Deselected "${removedPart.name}" — Shift/Ctrl+click again for layer ${nextLayerNum}/${pickMeta.hitStack.length}`);
        }
      }
      return;
    }

    if (currentMode === 'part') {
      if (isCustomPlateActive()) {
        const onPlateSet = new Set(inspectPartItems.map(it => it.id));
        const validIds = rawNextIds.filter(id => onPlateSet.has(id));
        customPlateFocusIds = validIds;
        const primaryId = (partId && validIds.includes(partId))
          ? partId
          : (validIds.length > 0 ? validIds[validIds.length - 1] : null);
        viewport.setSelectedParts(customPlateFocusIds, primaryId);
        updateSelectionInfoBanner();
      } else if (inspectPartId) {
        viewport.setSelectedPart(inspectPartId);
        updateSelectionInfoBanner();
      }
      return;
    }

    if (currentMode === 'gauge') {
      if (isKitMiniAssemblyActive()) {
        const activeKit = getActiveGaugePart();
        const miniParts = activeKit?.meta?.miniAssembly || [];
        const miniIdSet = new Set(miniParts.map(p => p.id));
        const validIds = rawNextIds.filter(id => miniIdSet.has(id));
        selectedKitSubPartIds = validIds;
        selectedKitSubPartId = (partId && validIds.includes(partId))
          ? partId
          : (validIds.length > 0 ? validIds[validIds.length - 1] : null);
        viewport.setSelectedParts(selectedKitSubPartIds, selectedKitSubPartId);
        updateSelectionInfoBanner();
      } else {
        const gParts = assembly?.gauge?.parts || [];
        const gIdSet = new Set(gParts.map(p => p.id));
        const validIds = rawNextIds.filter(id => gIdSet.has(id));
        selectedGaugePartIds = validIds;
        selectedGaugePartId = (partId && validIds.includes(partId))
          ? partId
          : (validIds.length > 0 ? validIds[validIds.length - 1] : null);
        selectedKitSubPartIds = [];
        selectedKitSubPartId = null;
        viewport.setSelectedParts(selectedGaugePartIds, selectedGaugePartId);
        updateGaugeControls();
        updateSelectionInfoBanner();
      }
    }
  }
});

// =========================================================================
// Multi-Selection & On-the-Fly Custom Print Plate Helpers
// =========================================================================
function getTotalInspectCopies() {
  let total = 0;
  for (let i = 0; i < inspectPartItems.length; i++) {
    total += Math.max(1, Math.round(inspectPartItems[i].qty || 1));
  }
  return total;
}

function isCustomPlateActive() {
  return getTotalInspectCopies() > 1;
}

function getExpandedInspectParts() {
  const expanded = [];
  if (!assembly?.parts) return expanded;
  for (let i = 0; i < inspectPartItems.length; i++) {
    const item = inspectPartItems[i];
    const part = getPartById(item.id);
    if (!part || !part.printable) continue;
    const count = Math.max(1, Math.min(50, Math.round(item.qty || 1)));
    for (let c = 0; c < count; c++) {
      expanded.push(part);
    }
  }
  return expanded;
}

function recomputeCustomPlate() {
  if (!assembly?.parts) {
    inspectPartItems = [];
    inspectPartId = null;
    activeCustomPlate = null;
    customPlateFocusIds = [];
    return;
  }

  const validPrintableIds = new Set((assembly.printableParts || []).map(p => p.id));
  const seen = new Set();
  inspectPartItems = inspectPartItems
    .filter(it => {
      if (!it || !validPrintableIds.has(it.id) || seen.has(it.id)) return false;
      seen.add(it.id);
      return true;
    })
    .map(it => ({ id: it.id, qty: Math.max(1, Math.min(50, Math.round(it.qty || 1))) }));

  if (inspectPartItems.length === 0) {
    const fallbackId = (inspectPartId && validPrintableIds.has(inspectPartId))
      ? inspectPartId
      : (assembly.printableParts[0]?.id || assembly.parts[0]?.id || null);
    if (fallbackId && validPrintableIds.has(fallbackId)) {
      inspectPartItems = [{ id: fallbackId, qty: 1 }];
    }
  }

  inspectPartId = inspectPartItems[0]?.id || assembly.printableParts[0]?.id || assembly.parts[0]?.id || null;
  const onPlateSet = new Set(inspectPartItems.map(it => it.id));
  customPlateFocusIds = customPlateFocusIds.filter(id => onPlateSet.has(id));

  if (isCustomPlateActive() && stateParams) {
    const expanded = getExpandedInspectParts();
    const packGap = activeProject?.exportConfig?.packGap || 5.5;
    activeCustomPlate = packBedLayout(expanded, {
      bedWidth: stateParams.bedWidth,
      bedDepth: stateParams.bedDepth,
      bedHeight: stateParams.bedHeight,
      gap: packGap,
      expandQty: false
    });
  } else {
    activeCustomPlate = null;
    customPlateFocusIds = [];
  }
}

function setInspectSinglePart(partId, { syncSelection = false } = {}) {
  const part = getPartById(partId);
  if (part && part.printable) {
    inspectPartItems = [{ id: part.id, qty: 1 }];
    inspectPartId = part.id;
  } else {
    inspectPartItems = [];
    inspectPartId = partId || null;
  }
  customPlateFocusIds = [];
  if (syncSelection) {
    selectedPartIds = inspectPartId ? [inspectPartId] : [];
  }
  recomputeCustomPlate();
  updateInspectControls();
  updateBottomPlateButtonLabel();
}

function syncInspectFromSelection(ids) {
  if (!assembly?.parts || !Array.isArray(ids)) return;
  const printableIds = [];
  const seen = new Set();
  for (let i = 0; i < ids.length; i++) {
    const p = getPartById(ids[i]);
    if (p && p.printable && !seen.has(p.id)) {
      seen.add(p.id);
      printableIds.push(p.id);
    }
  }
  if (printableIds.length === 0) return;

  const prevQty = new Map(inspectPartItems.map(it => [it.id, it.qty]));
  inspectPartItems = printableIds.map(id => ({ id, qty: prevQty.get(id) || 1 }));
  customPlateFocusIds = [];
  recomputeCustomPlate();
  updateInspectControls();
  updateBottomPlateButtonLabel();
}

function addPartToCustomPlate(partId, { incrementIfPresent = true, refit = true } = {}) {
  const part = getPartById(partId);
  if (!part || !part.printable) return;

  const existing = inspectPartItems.find(it => it.id === part.id);
  if (existing) {
    if (incrementIfPresent) {
      existing.qty = Math.min(50, existing.qty + 1);
    }
  } else {
    inspectPartItems.push({ id: part.id, qty: 1 });
  }
  selectedPartIds = inspectPartItems.map(it => it.id);
  recomputeCustomPlate();
  updateInspectControls();
  updateBottomPlateButtonLabel();
  markPartsBomDirty();

  if (currentMode === 'part') {
    viewport.setSelectedParts(isCustomPlateActive() ? customPlateFocusIds : (inspectPartId ? [inspectPartId] : []));
    renderCurrentView(refit);
  } else {
    viewport.setSelectedParts(selectedPartIds, part.id);
    updateSelectionInfoBanner();
  }
}

function removePartFromCustomPlate(partId, { refit = true } = {}) {
  const idx = inspectPartItems.findIndex(it => it.id === partId);
  if (idx < 0) return;

  if (inspectPartItems.length <= 1) {
    if (inspectPartItems[0].qty > 1) {
      inspectPartItems[0].qty = 1;
    } else {
      return;
    }
  } else {
    inspectPartItems.splice(idx, 1);
  }
  customPlateFocusIds = customPlateFocusIds.filter(id => id !== partId);
  selectedPartIds = inspectPartItems.map(it => it.id);
  recomputeCustomPlate();
  updateInspectControls();
  updateBottomPlateButtonLabel();
  markPartsBomDirty();

  if (currentMode === 'part') {
    viewport.setSelectedParts(isCustomPlateActive() ? customPlateFocusIds : (inspectPartId ? [inspectPartId] : []));
    renderCurrentView(refit);
  } else {
    viewport.setSelectedParts(selectedPartIds);
    updateSelectionInfoBanner();
  }
}

function adjustCustomPlatePartQty(partId, delta) {
  const item = inspectPartItems.find(it => it.id === partId);
  if (!item) return;
  const nextQty = item.qty + delta;
  if (nextQty <= 0) {
    if (inspectPartItems.length > 1) {
      removePartFromCustomPlate(partId, { refit: true });
    }
    return;
  }
  item.qty = Math.min(50, nextQty);
  selectedPartIds = inspectPartItems.map(it => it.id);
  recomputeCustomPlate();
  updateInspectControls();
  updateBottomPlateButtonLabel();
  markPartsBomDirty();

  if (currentMode === 'part') {
    viewport.setSelectedParts(isCustomPlateActive() ? customPlateFocusIds : (inspectPartId ? [inspectPartId] : []));
    renderCurrentView(true);
  }
}

function togglePartInMultiSelection(partId) {
  const part = getPartById(partId);
  if (!part) return;
  activeColorUndoSession = null;
  lastPickMeta = null;

  if (currentMode === 'part') {
    if (!part.printable) return;
    const exists = inspectPartItems.some(it => it.id === part.id);
    if (exists) {
      if (inspectPartItems.length > 1 || inspectPartItems[0].qty > 1) {
        removePartFromCustomPlate(part.id, { refit: true });
        showToast(`Removed "${part.name}" from custom plate`);
      } else {
        addPartToCustomPlate(part.id, { incrementIfPresent: true, refit: true });
        showToast(`Added 2nd copy of "${part.name}" to custom plate`);
      }
    } else {
      addPartToCustomPlate(part.id, { incrementIfPresent: false, refit: true });
      showToast(`Added "${part.name}" to custom plate (${getTotalInspectCopies()} pcs)`);
    }
    return;
  }

  const st = getActiveDisplayState();
  if (st.hiddenPartIds.has(part.id)) {
    unhidePart(part.id);
  }

  const idx = selectedPartIds.indexOf(part.id);
  if (idx >= 0) {
    selectedPartIds.splice(idx, 1);
  } else {
    selectedPartIds.push(part.id);
  }
  viewport.resetClickThrough();
  viewport.setSelectedParts(selectedPartIds, selectedPartIds.includes(part.id) ? part.id : null);
  if (selectedPartIds.length > 0) {
    syncInspectFromSelection(selectedPartIds);
  }
  updateSelectionInfoBanner();
  markPartsBomDirty();
}

function removePartFromActiveSelection(partId) {
  activeColorUndoSession = null;
  lastPickMeta = null;
  viewport.resetClickThrough();

  if (currentMode === 'gauge') {
    if (isKitMiniAssemblyActive()) {
      selectedKitSubPartIds = selectedKitSubPartIds.filter(id => id !== partId);
      selectedKitSubPartId = selectedKitSubPartIds[selectedKitSubPartIds.length - 1] || null;
      viewport.setSelectedParts(selectedKitSubPartIds, selectedKitSubPartId);
      updateSelectionInfoBanner();
    } else {
      selectedGaugePartIds = selectedGaugePartIds.filter(id => id !== partId);
      selectedGaugePartId = selectedGaugePartIds[selectedGaugePartIds.length - 1] || null;
      viewport.setSelectedParts(selectedGaugePartIds, selectedGaugePartId);
      updateGaugeControls();
      updateSelectionInfoBanner();
    }
    return;
  }

  selectedPartIds = selectedPartIds.filter(id => id !== partId);
  viewport.setSelectedParts(selectedPartIds);
  if (selectedPartIds.length > 0) {
    syncInspectFromSelection(selectedPartIds);
  }
  updateSelectionInfoBanner();
  markPartsBomDirty();
}

function clearActiveSelection() {
  activeColorUndoSession = null;
  lastPickMeta = null;
  viewport.resetClickThrough();

  if (currentMode === 'part') {
    if (customPlateFocusIds.length > 0) {
      customPlateFocusIds = [];
      viewport.setSelectedParts([]);
      updateSelectionInfoBanner();
    }
    return;
  }

  if (currentMode === 'gauge') {
    if (isKitMiniAssemblyActive()) {
      selectedKitSubPartIds = [];
      selectedKitSubPartId = null;
      viewport.setSelectedParts([]);
      updateSelectionInfoBanner();
    } else {
      selectedGaugePartIds = [];
      selectedGaugePartId = null;
      viewport.setSelectedParts([]);
      updateGaugeControls();
      updateSelectionInfoBanner();
    }
    return;
  }

  selectedPartIds = [];
  viewport.setSelectedParts([]);
  updateSelectionInfoBanner();
  markPartsBomDirty();
}

function updateBottomPlateButtonLabel() {
  if (!els.btnExportPlate) return;
  if (currentMode === 'part' && isCustomPlateActive()) {
    els.btnExportPlate.textContent = `Custom Plate (${getTotalInspectCopies()}) STL`;
  } else {
    els.btnExportPlate.textContent = 'Active Plate STL';
  }
}

function updateInspectControls() {
  if (!assembly) return;
  const customActive = isCustomPlateActive();
  const totalCopies = getTotalInspectCopies();

  if (els.inspectPartLabel) els.inspectPartLabel.classList.toggle('hidden', customActive);
  if (els.selectInspectPart) {
    els.selectInspectPart.classList.toggle('hidden', customActive);
    if (!customActive && inspectPartId) {
      els.selectInspectPart.value = inspectPartId;
    }
  }
  if (els.customPlateBadge) {
    els.customPlateBadge.classList.toggle('hidden', !customActive);
    if (customActive) {
      els.customPlateBadge.textContent = inspectPartItems.length === 1
        ? `Custom Plate (${totalCopies}×)`
        : `Custom Plate (${inspectPartItems.length} parts · ${totalCopies} pcs)`;
    }
  }
  if (els.btnClearCustomPlate) {
    els.btnClearCustomPlate.classList.toggle('hidden', !customActive);
  }
  if (els.customPlateFitPill) {
    if (customActive && activeCustomPlate && stateParams) {
      const bb = activeCustomPlate.bounds;
      const fits = activeCustomPlate.fitsBed;
      els.customPlateFitPill.textContent = `${bb.sizeX.toFixed(0)}×${bb.sizeY.toFixed(0)}×${bb.sizeZ.toFixed(0)} mm ${fits ? '✓ Fits' : '⚠ Overflow'} (${stateParams.bedWidth}×${stateParams.bedDepth})`;
      els.customPlateFitPill.className = fits
        ? 'px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
        : 'px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-rose-950/90 text-rose-300 border border-rose-500/50';
      els.customPlateFitPill.classList.remove('hidden');
    } else {
      els.customPlateFitPill.classList.add('hidden');
    }
  }
  if (els.btnDownloadInspectStl) {
    els.btnDownloadInspectStl.textContent = customActive ? 'Download Plate STL' : 'Download STL';
  }

  // Refresh the "+ Add part…" dropdown labels so quantities on plate stay live
  if (els.selectAddInspectPart && assembly?.printableParts) {
    const qtyById = new Map(inspectPartItems.map(it => [it.id, it.qty]));
    els.selectAddInspectPart.innerHTML = '';
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = customActive ? '+ Add part / copy…' : '+ Add to plate…';
    els.selectAddInspectPart.appendChild(ph);
    assembly.printableParts.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      const q = qtyById.get(p.id);
      const prefix = q ? `[${q}×] ` : '';
      opt.textContent = `${prefix}${p.name} (${p.bounds.sizeX.toFixed(0)}×${p.bounds.sizeY.toFixed(0)})`;
      els.selectAddInspectPart.appendChild(opt);
    });
    els.selectAddInspectPart.value = '';
  }
}

// =========================================================================
// Piece Visibility, Custom Colors, Hidden List, Undo & Reset All
// =========================================================================
function getPartById(partId) {
  if (!partId || !assembly?.parts) return null;
  return assembly.parts.find(p => p.id === partId) || null;
}

function getActiveEditableParts() {
  if (!assembly?.parts) return [];
  if (currentMode === 'part') {
    if (isCustomPlateActive()) {
      const targetIds = customPlateFocusIds.length > 0
        ? customPlateFocusIds
        : inspectPartItems.map(it => it.id);
      return targetIds.map(getPartById).filter(Boolean);
    }
    const p = getPartById(inspectPartId);
    return p ? [p] : [];
  }
  if (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed' || (currentMode === 'guide' || currentMode === 'demo')) {
    return selectedPartIds.map(getPartById).filter(Boolean);
  }
  return [];
}

function formatHistoryEntryLabel(entry) {
  if (!entry) return '';
  if (entry.type === 'hide') return `Hide "${entry.partName}"`;
  if (entry.type === 'hideBatch') return `Hide ${entry.items.length} pieces`;
  if (entry.type === 'unhide') return `Unhide "${entry.partName}"`;
  if (entry.type === 'color') {
    return entry.nextHasOverride
      ? `Recolor "${entry.partName}"`
      : `Reset color of "${entry.partName}"`;
  }
  if (entry.type === 'colorBatch') {
    return entry.nextHasOverride
      ? `Recolor ${entry.items.length} pieces`
      : `Reset color of ${entry.items.length} pieces`;
  }
  if (entry.type === 'resetAll') return 'Reset all hidden & colors';
  return 'Last action';
}

function syncPartColorSwatchesInDom(partId, hexInt) {
  const css = hexIntToCss(hexInt);
  document.querySelectorAll(`[data-part-swatch-id="${CSS.escape(partId)}"]`).forEach(el => {
    el.style.backgroundColor = css;
  });
}

function updateSelectedPartActionBar(partsInput) {
  const parts = Array.isArray(partsInput)
    ? partsInput.filter(Boolean)
    : (partsInput ? [partsInput] : []);
  const assemblyParts = parts.filter(part => assembly?.parts?.some(p => p.id === part.id));
  const showActions = assemblyParts.length > 0 && (
    currentMode === 'assembled' ||
    currentMode === 'exploded' ||
    currentMode === 'part' ||
    currentMode === 'bed' ||
    (currentMode === 'guide' || currentMode === 'demo')
  );

  els.infoBannerActions.classList.toggle('hidden', !showActions);
  if (!showActions) return;

  const printableSel = assemblyParts.filter(p => p.printable);
  const showInspectBtn =
    (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed' || (currentMode === 'guide' || currentMode === 'demo')) &&
    printableSel.length > 0;
  if (els.btnInspectSelected) {
    els.btnInspectSelected.classList.toggle('hidden', !showInspectBtn);
    if (showInspectBtn && els.btnInspectSelectedLabel) {
      els.btnInspectSelectedLabel.textContent = printableSel.length > 1
        ? `Custom Plate (${printableSel.length}) ↗`
        : 'Inspect STL ↗';
    }
  }

  const canHide = currentMode === 'assembled' || currentMode === 'exploded';
  els.btnHideSelected.classList.toggle('hidden', !canHide);
  if (canHide && els.btnHideSelectedLabel) {
    els.btnHideSelectedLabel.textContent = assemblyParts.length > 1
      ? `Hide ${assemblyParts.length} Pieces`
      : 'Hide Piece';
  }

  const st = getActiveDisplayState();
  const hasAnyOverride = assemblyParts.some(p => st.colorOverrides.has(p.id));
  const primaryPart = assemblyParts[assemblyParts.length - 1];
  const resolved = getResolvedPartColor(primaryPart);
  const allSameColor = assemblyParts.every(p => getResolvedPartColor(p) === resolved);
  els.inputPartColor.value = hexIntToCss(resolved);
  els.btnResetPartColor.classList.toggle('hidden', !hasAnyOverride);

  // Highlight active quick swatch if all selected parts match it
  els.partColorSwatches.querySelectorAll('button[data-swatch-hex]').forEach(btn => {
    const swHex = parseInt(btn.dataset.swatchHex, 10);
    const active = allSameColor && swHex === resolved;
    btn.classList.toggle('ring-2', active);
    btn.classList.toggle('ring-white', active);
    btn.classList.toggle('scale-110', active);
  });

  if (els.btnClearSelection) {
    const showClear =
      (currentMode === 'part' && isCustomPlateActive() && customPlateFocusIds.length > 0) ||
      (currentMode !== 'part' && assemblyParts.length > 1);
    els.btnClearSelection.classList.toggle('hidden', !showClear);
    if (showClear) {
      els.btnClearSelection.textContent = (currentMode === 'part' && isCustomPlateActive())
        ? 'Plate Summary'
        : 'Clear';
    }
  }
}

function updatePieceOverridesUI() {
  const st = getActiveDisplayState();
  const allParts = assembly?.parts || [];
  const hiddenParts = allParts.filter(p => st.hiddenPartIds.has(p.id));
  const hiddenCount = hiddenParts.length;
  const colorCount = st.colorOverrides.size;
  const canUndo = st.history.length > 0;
  const canReset = hiddenCount > 0 || colorCount > 0;
  const isAsmOrExp = currentMode === 'assembled' || currentMode === 'exploded';

  // Toolbar visibility & badge
  const showTools = currentMode !== 'gauge' && !isTourMode(currentMode);
  els.ctxPieceTools.classList.toggle('hidden', !showTools);
  els.btnToggleHiddenParts.classList.toggle('hidden', !isAsmOrExp);
  if (els.ctxPartSearch) {
    els.ctxPartSearch.classList.toggle('hidden', !isAsmOrExp);
    if (!isAsmOrExp && partSearchDropdownOpen) {
      closePartSearchDropdown();
    }
  }

  els.hiddenPartsBadge.textContent = String(hiddenCount);
  els.hiddenPartsBadge.className = hiddenCount > 0
    ? 'px-1 rounded bg-amber-500/25 text-amber-300 font-mono text-[9px]'
    : 'px-1 rounded bg-slate-700/90 text-slate-300 font-mono text-[9px]';
  els.btnToggleHiddenParts.className = hiddenPanelOpen && isAsmOrExp
    ? 'px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/50 text-[10px] font-semibold transition inline-flex items-center gap-1'
    : hiddenCount > 0
      ? 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/35 text-[10px] font-semibold transition inline-flex items-center gap-1'
      : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-semibold transition inline-flex items-center gap-1';

  const lastEntry = canUndo ? st.history[st.history.length - 1] : null;
  const undoTitle = lastEntry ? `Undo: ${formatHistoryEntryLabel(lastEntry)} (Ctrl+Z)` : 'Nothing to undo';

  els.btnUndoPartAction.disabled = !canUndo;
  els.btnUndoPartAction.title = undoTitle;
  els.btnPanelUndo.disabled = !canUndo;
  els.btnPanelUndo.title = undoTitle;

  const resetTitle = canReset
    ? `Reset ${hiddenCount} hidden piece(s) and ${colorCount} custom color(s)`
    : 'No hidden pieces or custom colors to reset';
  els.btnResetPartOverrides.disabled = !canReset;
  els.btnResetPartOverrides.title = resetTitle;
  els.btnPanelResetAll.disabled = !canReset;
  els.btnPanelResetAll.title = resetTitle;

  // Floating Hidden List panel
  els.hiddenPanelCount.textContent = String(hiddenCount);
  const showPanel = hiddenPanelOpen && isAsmOrExp;
  els.hiddenPartsPanel.classList.toggle('hidden', !showPanel);

  els.hiddenPartsList.innerHTML = '';
  if (hiddenParts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'px-2 py-4 text-center text-[10px] text-slate-500 leading-relaxed';
    empty.textContent = 'No hidden pieces. Click a piece in the 3D view and press Hide Piece.';
    els.hiddenPartsList.appendChild(empty);
  } else {
    hiddenParts.forEach(part => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-950/75 border border-slate-800/90 hover:border-slate-700 transition';

      const left = document.createElement('div');
      left.className = 'flex items-center gap-2 min-w-0';

      const swatch = document.createElement('span');
      swatch.className = 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/25';
      swatch.dataset.partSwatchId = part.id;
      swatch.style.backgroundColor = hexIntToCss(getResolvedPartColor(part));

      const name = document.createElement('span');
      name.className = 'text-[11px] text-slate-200 hover:text-sky-300 truncate cursor-pointer transition';
      name.title = `${part.name} — Click to copy`;
      name.textContent = part.name;
      name.addEventListener('click', (e) => {
        e.stopPropagation();
        copyPartName(part.name);
      });

      left.append(swatch, name);
      if (!part.printable) {
        const refTag = document.createElement('span');
        refTag.className = 'text-[9px] font-mono px-1 rounded bg-slate-800 text-slate-400 shrink-0';
        refTag.textContent = 'Ref';
        left.appendChild(refTag);
      }

      const unhideBtn = document.createElement('button');
      unhideBtn.type = 'button';
      unhideBtn.title = `Unhide ${part.name}`;
      unhideBtn.className = 'px-2 py-0.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-200 border border-sky-500/35 text-[10px] font-semibold transition inline-flex items-center gap-1 shrink-0';
      unhideBtn.innerHTML = `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg><span>Unhide</span>`;
      unhideBtn.addEventListener('click', () => unhidePart(part.id));

      row.append(left, unhideBtn);
      els.hiddenPartsList.appendChild(row);
    });
  }
}

function hidePart(partId) {
  hideParts([partId]);
}

function hideParts(partIds) {
  const st = getActiveDisplayState();
  const targets = [];
  const seen = new Set();
  for (const id of (partIds || [])) {
    if (!id || seen.has(id) || st.hiddenPartIds.has(id)) continue;
    const part = getPartById(id);
    if (part) {
      seen.add(id);
      targets.push(part);
    }
  }
  if (targets.length === 0) return;

  activeColorUndoSession = null;
  for (const part of targets) {
    st.hiddenPartIds.add(part.id);
  }
  if (targets.length === 1) {
    st.history.push({ type: 'hide', partId: targets[0].id, partName: targets[0].name });
  } else {
    st.history.push({
      type: 'hideBatch',
      items: targets.map(p => ({ partId: p.id, partName: p.name }))
    });
  }

  const hiddenNow = new Set(targets.map(p => p.id));
  const hadSelectedHidden = selectedPartIds.some(id => hiddenNow.has(id));
  if (hadSelectedHidden) {
    selectedPartIds = selectedPartIds.filter(id => !hiddenNow.has(id));
    lastPickMeta = null;
    viewport.resetClickThrough();
    viewport.setSelectedParts(selectedPartIds);
    updateSelectionInfoBanner();
  } else {
    viewport.resetClickThrough();
  }

  hiddenPanelOpen = true;
  if (currentMode === 'assembled' || currentMode === 'exploded') {
    viewport.setVisibilityState({ hiddenPartIds: st.hiddenPartIds });
  } else {
    renderCurrentView(false);
  }
  updatePieceOverridesUI();
  markPartsBomDirty();
  showToast(targets.length === 1 ? `Hidden "${targets[0].name}"` : `Hidden ${targets.length} pieces`);
}

function unhidePart(partId) {
  const part = getPartById(partId);
  const st = getActiveDisplayState();
  if (!st.hiddenPartIds.has(partId)) return;

  activeColorUndoSession = null;
  st.hiddenPartIds.delete(partId);
  st.history.push({ type: 'unhide', partId, partName: part ? part.name : partId });

  if (currentMode === 'assembled' || currentMode === 'exploded') {
    viewport.setVisibilityState({ hiddenPartIds: st.hiddenPartIds });
  } else {
    renderCurrentView(false);
  }
  updatePieceOverridesUI();
  markPartsBomDirty();
  if (part) showToast(`Unhid "${part.name}"`);
}

function applyPartColor(partId, hexInt, opts = {}) {
  applyPartsColor([partId], hexInt, opts);
}

function applyPartsColor(partIds, hexInt, { live = false } = {}) {
  const st = getActiveDisplayState();
  const targets = [];
  const seen = new Set();
  for (const id of (partIds || [])) {
    if (!id || seen.has(id)) continue;
    const part = getPartById(id);
    if (part) {
      seen.add(id);
      targets.push(part);
    }
  }
  if (targets.length === 0) return;

  const normalizedHex = (Number(hexInt) || 0) & 0xffffff;
  const sessionKey = targets.map(p => p.id).join(',');

  if (live) {
    if (activeColorUndoSession && activeColorUndoSession.key === sessionKey) {
      activeColorUndoSession.entry.nextColor = normalizedHex;
    } else {
      const entry = targets.length === 1
        ? {
            type: 'color',
            partId: targets[0].id,
            partName: targets[0].name,
            prevHasOverride: st.colorOverrides.has(targets[0].id),
            prevColor: st.colorOverrides.has(targets[0].id) ? st.colorOverrides.get(targets[0].id) : targets[0].color,
            nextHasOverride: true,
            nextColor: normalizedHex
          }
        : {
            type: 'colorBatch',
            items: targets.map(p => ({
              partId: p.id,
              partName: p.name,
              prevHasOverride: st.colorOverrides.has(p.id),
              prevColor: st.colorOverrides.has(p.id) ? st.colorOverrides.get(p.id) : p.color
            })),
            nextHasOverride: true,
            nextColor: normalizedHex
          };
      st.history.push(entry);
      activeColorUndoSession = { key: sessionKey, entry };
    }
  } else {
    activeColorUndoSession = null;
    const allAlreadySame = targets.every(p => st.colorOverrides.has(p.id) && st.colorOverrides.get(p.id) === normalizedHex);
    if (allAlreadySame) return;
    if (targets.length === 1) {
      const p = targets[0];
      st.history.push({
        type: 'color',
        partId: p.id,
        partName: p.name,
        prevHasOverride: st.colorOverrides.has(p.id),
        prevColor: st.colorOverrides.has(p.id) ? st.colorOverrides.get(p.id) : p.color,
        nextHasOverride: true,
        nextColor: normalizedHex
      });
    } else {
      st.history.push({
        type: 'colorBatch',
        items: targets.map(p => ({
          partId: p.id,
          partName: p.name,
          prevHasOverride: st.colorOverrides.has(p.id),
          prevColor: st.colorOverrides.has(p.id) ? st.colorOverrides.get(p.id) : p.color
        })),
        nextHasOverride: true,
        nextColor: normalizedHex
      });
    }
  }

  for (const p of targets) {
    st.colorOverrides.set(p.id, normalizedHex);
    viewport.setPartColor(p.id, normalizedHex);
    syncPartColorSwatchesInDom(p.id, normalizedHex);
  }
  viewport.colorOverrides = st.colorOverrides;
  updateSelectedPartActionBar(getActiveEditableParts());
  updatePieceOverridesUI();
}

function resetPartsColor(partIds) {
  const st = getActiveDisplayState();
  const targets = [];
  const seen = new Set();
  for (const id of (partIds || [])) {
    if (!id || seen.has(id) || !st.colorOverrides.has(id)) continue;
    const part = getPartById(id);
    if (part) {
      seen.add(id);
      targets.push(part);
    }
  }
  if (targets.length === 0) return;

  activeColorUndoSession = null;
  if (targets.length === 1) {
    const p = targets[0];
    const prevColor = st.colorOverrides.get(p.id);
    st.colorOverrides.delete(p.id);
    st.history.push({
      type: 'color',
      partId: p.id,
      partName: p.name,
      prevHasOverride: true,
      prevColor,
      nextHasOverride: false,
      nextColor: p.color
    });
  } else {
    st.history.push({
      type: 'colorBatch',
      items: targets.map(p => ({
        partId: p.id,
        partName: p.name,
        prevHasOverride: true,
        prevColor: st.colorOverrides.get(p.id)
      })),
      nextHasOverride: false,
      nextColor: null
    });
    for (const p of targets) {
      st.colorOverrides.delete(p.id);
    }
  }

  viewport.colorOverrides = st.colorOverrides;
  for (const p of targets) {
    viewport.setPartColor(p.id, p.color);
    syncPartColorSwatchesInDom(p.id, p.color);
  }
  updateSelectedPartActionBar(getActiveEditableParts());
  updatePieceOverridesUI();
  showToast(targets.length === 1
    ? `Restored default color for "${targets[0].name}"`
    : `Restored default color for ${targets.length} pieces`);
}

function resetAllPartOverrides() {
  const st = getActiveDisplayState();
  if (st.hiddenPartIds.size === 0 && st.colorOverrides.size === 0) return;

  activeColorUndoSession = null;
  st.history.push({
    type: 'resetAll',
    prevHiddenIds: Array.from(st.hiddenPartIds),
    prevColorOverrides: Array.from(st.colorOverrides.entries())
  });

  st.hiddenPartIds.clear();
  st.colorOverrides.clear();
  viewport.resetClickThrough();

  renderCurrentView(false);
  updatePieceOverridesUI();
  markPartsBomDirty();
  const activeParts = getActiveEditableParts();
  if (activeParts.length > 0) updateSelectedPartActionBar(activeParts);
  showToast('Reset all hidden pieces and custom colors');
}

function undoLastPartAction() {
  const st = getActiveDisplayState();
  if (st.history.length === 0) return;

  activeColorUndoSession = null;
  const entry = st.history.pop();
  const label = formatHistoryEntryLabel(entry);

  if (entry.type === 'hide') {
    st.hiddenPartIds.delete(entry.partId);
    if (currentMode === 'assembled' || currentMode === 'exploded') {
      viewport.setVisibilityState({ hiddenPartIds: st.hiddenPartIds });
      const p = getPartById(entry.partId);
      if (p) {
        selectedPartIds = [p.id];
        viewport.setSelectedParts(selectedPartIds, p.id);
        syncInspectFromSelection(selectedPartIds);
        lastPickMeta = null;
        updateSelectionInfoBanner();
      }
    } else {
      renderCurrentView(false);
    }
    markPartsBomDirty();
  } else if (entry.type === 'hideBatch') {
    const restoredIds = [];
    for (const item of (entry.items || [])) {
      st.hiddenPartIds.delete(item.partId);
      if (getPartById(item.partId)) restoredIds.push(item.partId);
    }
    if (currentMode === 'assembled' || currentMode === 'exploded') {
      viewport.setVisibilityState({ hiddenPartIds: st.hiddenPartIds });
      if (restoredIds.length > 0) {
        selectedPartIds = restoredIds;
        viewport.setSelectedParts(selectedPartIds);
        syncInspectFromSelection(selectedPartIds);
        lastPickMeta = null;
        updateSelectionInfoBanner();
      }
    } else {
      renderCurrentView(false);
    }
    markPartsBomDirty();
  } else if (entry.type === 'unhide') {
    st.hiddenPartIds.add(entry.partId);
    if (selectedPartIds.includes(entry.partId)) {
      selectedPartIds = selectedPartIds.filter(id => id !== entry.partId);
      viewport.setSelectedParts(selectedPartIds);
      lastPickMeta = null;
      updateSelectionInfoBanner();
    }
    if (currentMode === 'assembled' || currentMode === 'exploded') {
      viewport.setVisibilityState({ hiddenPartIds: st.hiddenPartIds });
    } else {
      renderCurrentView(false);
    }
    markPartsBomDirty();
  } else if (entry.type === 'color') {
    const part = getPartById(entry.partId);
    if (entry.prevHasOverride) {
      st.colorOverrides.set(entry.partId, entry.prevColor);
    } else {
      st.colorOverrides.delete(entry.partId);
    }
    const restoredHex = entry.prevHasOverride ? entry.prevColor : (part ? part.color : 0x64748b);
    viewport.colorOverrides = st.colorOverrides;
    viewport.setPartColor(entry.partId, restoredHex);
    syncPartColorSwatchesInDom(entry.partId, restoredHex);
    const activeParts = getActiveEditableParts();
    if (activeParts.length > 0) updateSelectedPartActionBar(activeParts);
  } else if (entry.type === 'colorBatch') {
    for (const item of (entry.items || [])) {
      const part = getPartById(item.partId);
      if (item.prevHasOverride) {
        st.colorOverrides.set(item.partId, item.prevColor);
      } else {
        st.colorOverrides.delete(item.partId);
      }
      const restoredHex = item.prevHasOverride ? item.prevColor : (part ? part.color : 0x64748b);
      viewport.setPartColor(item.partId, restoredHex);
      syncPartColorSwatchesInDom(item.partId, restoredHex);
    }
    viewport.colorOverrides = st.colorOverrides;
    const activeParts = getActiveEditableParts();
    if (activeParts.length > 0) updateSelectedPartActionBar(activeParts);
  } else if (entry.type === 'resetAll') {
    st.hiddenPartIds = new Set(entry.prevHiddenIds || []);
    st.colorOverrides = new Map(entry.prevColorOverrides || []);
    if (selectedPartIds.some(id => st.hiddenPartIds.has(id))) {
      selectedPartIds = selectedPartIds.filter(id => !st.hiddenPartIds.has(id));
      viewport.setSelectedParts(selectedPartIds);
      lastPickMeta = null;
      updateSelectionInfoBanner();
    }
    renderCurrentView(false);
    markPartsBomDirty();
    const activeParts = getActiveEditableParts();
    if (activeParts.length > 0) updateSelectedPartActionBar(activeParts);
  }

  updatePieceOverridesUI();
  showToast(`Undid: ${label}`);
}

function mountQuickColorSwatches() {
  els.partColorSwatches.innerHTML = '';
  QUICK_COLOR_SWATCHES.forEach(sw => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = sw.name;
    btn.dataset.swatchHex = String(sw.hex);
    btn.className = 'w-3.5 h-3.5 rounded-full border border-white/30 hover:scale-110 transition cursor-pointer';
    btn.style.backgroundColor = hexIntToCss(sw.hex);
    btn.addEventListener('click', () => {
      const parts = getActiveEditableParts();
      if (parts.length === 0) return;
      applyPartsColor(parts.map(p => p.id), sw.hex, { live: false });
    });
    els.partColorSwatches.appendChild(btn);
  });
}
mountQuickColorSwatches();

// =========================================================================
// Left Project Sidebar & Hidden-Projects Controls
// =========================================================================
function renderProjectSidebar() {
  const visible = getVisibleProjects();
  els.projectCountLabel.textContent = String(visible.length);
  els.projectList.innerHTML = '';

  // Update discreet footer toggle icon state
  els.btnToggleHidden.setAttribute('aria-pressed', String(showHiddenProjects));
  els.iconHiddenOff.classList.toggle('hidden', showHiddenProjects);
  els.iconHiddenOn.classList.toggle('hidden', !showHiddenProjects);
  els.btnToggleHidden.className = showHiddenProjects
    ? 'w-7 h-7 flex items-center justify-center rounded-lg text-amber-400 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 transition shrink-0'
    : 'w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-300 hover:bg-slate-800/80 border border-transparent transition shrink-0';

  if (visible.length === 0) {
    const emptyNote = document.createElement('div');
    emptyNote.className = 'px-2 py-4 text-center text-[11px] text-slate-500 rail-label';
    emptyNote.textContent = 'No projects visible.';
    els.projectList.appendChild(emptyNote);
    return;
  }

  visible.forEach(project => {
    const isActive = activeProject && activeProject.id === project.id;
    const hidden = isProjectHidden(project);
    const accent = ACCENT_STYLES[project.accent] || ACCENT_STYLES.sky;

    const card = document.createElement('div');
    card.role = 'button';
    card.tabIndex = 0;
    card.title = project.name;
    card.className = `project-card group relative flex items-start gap-2.5 px-2.5 py-2 rounded-xl border transition cursor-pointer ${
      isActive
        ? accent.activeCard
        : hidden
          ? 'bg-slate-950/40 hover:bg-slate-800/70 border-dashed border-slate-700/80 text-slate-300'
          : 'bg-slate-950/50 hover:bg-slate-800/70 border-slate-800/80 text-slate-300'
    }`;

    const iconBox = document.createElement('div');
    iconBox.className = `w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${accent.iconBg}`;
    iconBox.innerHTML = project.iconSvg;

    const textCol = document.createElement('div');
    textCol.className = 'min-w-0 flex-1 rail-label';

    const titleRow = document.createElement('div');
    titleRow.className = 'flex items-center justify-between gap-1.5';

    const titleEl = document.createElement('span');
    titleEl.className = `text-[11px] font-semibold truncate ${isActive ? 'text-white' : 'text-slate-200'}`;
    titleEl.textContent = project.shortName || project.name;
    titleRow.appendChild(titleEl);

    const verPill = document.createElement('span');
    verPill.className = 'text-[9px] font-mono px-1 rounded bg-slate-800/90 text-slate-400 border border-slate-700/70 shrink-0';
    verPill.textContent = `v${getProjectVersion(project)}`;
    titleRow.appendChild(verPill);

    if (hidden && showHiddenProjects) {
      const badge = document.createElement('span');
      badge.className = 'text-[9px] font-mono uppercase px-1.5 py-0.25 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0';
      badge.textContent = 'Hidden';
      titleRow.appendChild(badge);
    }

    const taglineEl = document.createElement('div');
    taglineEl.className = 'text-[10px] text-slate-400 truncate mt-0.5';
    taglineEl.textContent = project.tagline || project.category || '';

    textCol.append(titleRow, taglineEl);
    card.append(iconBox, textCol);

    // When hidden mode is revealed, allow toggling any project's hidden state right from the card!
    if (showHiddenProjects) {
      const hideBtn = document.createElement('button');
      hideBtn.type = 'button';
      hideBtn.title = hidden ? 'Unhide project (make public)' : 'Mark project as hidden';
      hideBtn.className = `rail-label p-1 rounded-md transition shrink-0 mt-0.5 ${
        hidden
          ? 'text-amber-400 hover:bg-amber-500/20'
          : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-slate-200 hover:bg-slate-700/70'
      }`;
      hideBtn.innerHTML = hidden
        ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
             <path stroke-linecap="round" stroke-linejoin="round" d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
             <path stroke-linecap="round" stroke-linejoin="round" d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
             <line x1="1" y1="1" x2="23" y2="23"></line>
           </svg>`
        : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
             <path stroke-linecap="round" stroke-linejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
             <circle cx="12" cy="12" r="3"></circle>
           </svg>`;
      hideBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextHidden = !hidden;
        setProjectHidden(project.id, nextHidden);
        renderProjectSidebar();
        showToast(nextHidden ? `"${project.name}" marked hidden` : `"${project.name}" is now visible`);
      });
      card.appendChild(hideBtn);
    }

    const activate = () => {
      if (!activeProject || activeProject.id !== project.id) {
        selectProject(project.id, null, { historyMode: 'push' });
      }
      closeMobileDrawers();
    };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });

    els.projectList.appendChild(card);
  });
}

function toggleShowHiddenProjects() {
  showHiddenProjects = !showHiddenProjects;

  // If hiding secret projects while currently viewing a hidden one, switch to a visible project
  // and update the URL route accordingly.
  if (!showHiddenProjects && activeProject && isProjectHidden(activeProject)) {
    const fallback = getVisibleProjects()[0] || null;
    if (fallback) {
      selectProject(fallback.id, null, { historyMode: 'replace' });
    } else {
      clearActiveProject();
      syncRouteUrl(null, { replace: true });
    }
  } else if (showHiddenProjects && !activeProject) {
    const first = getVisibleProjects()[0] || null;
    if (first) selectProject(first.id, null, { historyMode: 'replace' });
  }

  renderProjectSidebar();
}

// =========================================================================
// Dynamic Project Controls Mounting
// =========================================================================
function mountProjectControls(project) {
  els.dynamicControlsRoot.innerHTML = '';
  presetSelectMap.clear();
  sliderInputMap.clear();
  toggleInputMap.clear();
  paramHighlightEls.clear();
  paramHighlightSections.clear();
  highlightedParamKeys.clear();

  (project.controls || []).forEach(group => {
    const section = document.createElement('section');
    section.className = 'space-y-2.5 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3';
    paramHighlightSections.add(section);

    // Header row
    const headerRow = document.createElement('div');
    headerRow.className = 'flex items-center justify-between';
    const titleEl = document.createElement('span');
    titleEl.className = `text-[10px] font-bold uppercase tracking-wider ${group.titleColor || 'text-sky-400'}`;
    titleEl.textContent = group.title;
    headerRow.appendChild(titleEl);

    if (group.showGaugeJump && project.features?.hasGauge !== false) {
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'text-[10px] text-amber-300 hover:text-amber-200 underline';
      jumpBtn.textContent = 'Preview Gauge';
      jumpBtn.addEventListener('click', () => setMode('gauge', true));
      headerRow.appendChild(jumpBtn);
    }
    section.appendChild(headerRow);

    // Preset Dropdowns
    (group.presets || []).forEach(preset => {
      const wrap = document.createElement('div');
      wrap.className = 'space-y-1';

      const lbl = document.createElement('label');
      lbl.className = 'text-[11px] text-slate-300 font-medium block';
      lbl.textContent = preset.label;

      const select = document.createElement('select');
      select.className = 'w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100';
      Object.entries(preset.options || {}).forEach(([optKey, optObj]) => {
        const opt = document.createElement('option');
        opt.value = optKey;
        opt.textContent = optObj.label;
        select.appendChild(opt);
      });

      select.addEventListener('change', () => {
        if (!activeProject) return;
        stateParams = activeProject.applyPreset(stateParams, preset.key, select.value);
        projectParamsCache.set(activeProject.id, stateParams);
        syncControlsFromParams();
        const refit = Boolean(preset.refitOnChange) || (Boolean(preset.refitOnBedMode) && currentMode === 'bed');
        rebuildAssembly(refit);
      });

      wrap.append(lbl, select);
      if (preset.hint) {
        const hintEl = document.createElement('p');
        hintEl.className = 'text-[10px] text-slate-500 leading-snug';
        hintEl.textContent = preset.hint;
        wrap.appendChild(hintEl);
      }
      section.appendChild(wrap);
      presetSelectMap.set(preset.paramKey, select);
      paramHighlightEls.set(preset.paramKey || preset.key, { el: wrap, section });
    });

    // Range Sliders
    if (group.sliders && group.sliders.length > 0) {
      const slidersWrap = document.createElement('div');
      slidersWrap.className = 'space-y-2.5';
      group.sliders.forEach(spec => {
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
          if (!activeProject) return;
          const num = parseFloat(input.value);
          stateParams = activeProject.validateParams({ ...stateParams, [spec.key]: num });
          projectParamsCache.set(activeProject.id, stateParams);
          valEl.textContent = `${Number(stateParams[spec.key]).toFixed(spec.decimals)} ${spec.unit}`;
          scheduleRebuild(false);
        });

        wrap.append(row, input);
        slidersWrap.appendChild(wrap);
        sliderInputMap.set(spec.key, { input, valEl, spec });
        paramHighlightEls.set(spec.key, { el: wrap, section });
      });
      section.appendChild(slidersWrap);
    }

    // Boolean Checkboxes / Toggles
    if (group.toggles && group.toggles.length > 0) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-2 gap-2 pt-1';

      group.toggles.forEach(toggle => {
        const labelEl = document.createElement('label');
        const colSpan = toggle.spanFull ? 'col-span-2 ' : '';
        let tone = 'bg-slate-900/90 border-slate-800 text-slate-200';
        let accentInput = 'text-sky-500';
        if (toggle.highlight === 'emerald') {
          tone = 'bg-emerald-950/40 border-emerald-700/40 text-emerald-200 font-medium';
          accentInput = 'text-emerald-500';
        } else if (toggle.highlight === 'amber') {
          tone = 'bg-amber-950/35 border-amber-700/40 text-amber-200 font-medium';
          accentInput = 'text-amber-500';
        }
        labelEl.className = `${colSpan}flex items-center gap-2 border rounded-lg px-2.5 py-1.5 cursor-pointer`;
        labelEl.classList.add(...tone.split(' '));

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.className = `rounded bg-slate-800 border-slate-600 ${accentInput}`;
        input.addEventListener('change', () => {
          if (!activeProject) return;
          stateParams = activeProject.validateParams({ ...stateParams, [toggle.key]: input.checked });
          projectParamsCache.set(activeProject.id, stateParams);
          rebuildAssembly(false);
        });

        const txt = document.createElement('span');
        txt.className = 'text-[11px]';
        txt.textContent = toggle.label;

        labelEl.append(input, txt);
        grid.appendChild(labelEl);
        toggleInputMap.set(toggle.key, input);
        paramHighlightEls.set(toggle.key, { el: labelEl, section });
      });
      section.appendChild(grid);
    }

    els.dynamicControlsRoot.appendChild(section);
  });
}

// =========================================================================
// Part-Selection Parameter Highlighting
// =========================================================================
function findPartForHighlight(partId) {
  if (!partId || !assembly) return null;
  return assembly.parts?.find(p => p.id === partId)
    || assembly.gauge?.parts?.find(p => p.id === partId)
    || (typeof getActiveGaugePart === 'function'
      ? getActiveGaugePart()?.meta?.miniAssembly?.find(p => p.id === partId)
      : null)
    || null;
}

function getSelectedPartsForHighlight() {
  if (!activeProject || !assembly) return [];
  let ids = [];
  if (currentMode === 'part') {
    if (isCustomPlateActive()) {
      ids = customPlateFocusIds.length > 0
        ? customPlateFocusIds
        : inspectPartItems.map(it => it.id);
    } else {
      ids = inspectPartId ? [inspectPartId] : [];
    }
  } else if (currentMode === 'gauge') {
    ids = (typeof isKitMiniAssemblyActive === 'function' && isKitMiniAssemblyActive())
      ? selectedKitSubPartIds
      : selectedGaugePartIds;
  } else {
    ids = selectedPartIds;
  }
  return ids.map(findPartForHighlight).filter(Boolean);
}

function applyParamHighlights(keys) {
  const wanted = new Set(keys);
  highlightedParamKeys.clear();
  for (const key of wanted) highlightedParamKeys.add(key);

  const highlightedSections = new Set();
  for (const [key, { el, section }] of paramHighlightEls) {
    el.classList.toggle('param-highlight', wanted.has(key));
    if (wanted.has(key)) highlightedSections.add(section);
  }
  for (const section of paramHighlightSections) {
    section.classList.toggle('param-highlight', highlightedSections.has(section));
  }
}

function syncParamHighlights() {
  if (!activeProject || !assembly || paramHighlightEls.size === 0) {
    applyParamHighlights([]);
    return;
  }
  const parts = getSelectedPartsForHighlight();
  if (parts.length === 0) {
    applyParamHighlights([]);
    return;
  }
  applyParamHighlights(resolveParamKeysForParts(activeProject, parts));
}

function syncControlsFromParams() {
  if (!stateParams) return;
  presetSelectMap.forEach((select, paramKey) => {
    if (stateParams[paramKey] !== undefined) {
      select.value = String(stateParams[paramKey]);
    }
  });
  sliderInputMap.forEach(({ input, valEl, spec }, key) => {
    const v = stateParams[key];
    if (v !== undefined) {
      input.value = String(v);
      valEl.textContent = `${Number(v).toFixed(spec.decimals)} ${spec.unit}`;
    }
  });
  toggleInputMap.forEach((input, key) => {
    input.checked = Boolean(stateParams[key]);
  });
}

// =========================================================================
// Project Selection & Switching
// =========================================================================
function clearActiveProject() {
  activeProject = null;
  stateParams = null;
  assembly = null;
  selectedPartIds = [];
  inspectPartItems = [];
  inspectPartId = null;
  activeCustomPlate = null;
  customPlateFocusIds = [];
  selectedGaugePartIds = [];
  selectedGaugePartId = null;
  selectedKitSubPartIds = [];
  selectedKitSubPartId = null;
  lastPickMeta = null;
  activeColorUndoSession = null;
  hiddenPanelOpen = false;
  viewport.setSelectedParts([]);
  viewport.resetClickThrough();
  document.title = 'Parametric 3D CAD Studio';
  els.projectTitle.textContent = 'Parametric 3D CAD Studio';
  els.projectSubtitle.textContent = 'Select a project from the sidebar';
  els.manifoldBadge.textContent = 'Idle';
  els.btnCopyProjectLink?.classList.add('hidden');
  els.hudMetricsBar.innerHTML = '';
  els.dynamicControlsRoot.innerHTML = '';
  presetSelectMap.clear();
  sliderInputMap.clear();
  toggleInputMap.clear();
  paramHighlightEls.clear();
  paramHighlightSections.clear();
  highlightedParamKeys.clear();
  els.printablePartsList.innerHTML = '';
  els.hardwareBomList.innerHTML = '';
  els.emptyWorkspace.classList.remove('hidden');
  updatePieceOverridesUI();
  viewport.renderScene({ mode: 'assembled', parts: [], refitCamera: false });
}

function selectProject(projectId, initialRawParams = null, options = {}) {
  const project = getProjectById(projectId);
  if (!project) return;
  const { historyMode = 'push', routeCfg = null } = options;

  activeProject = project;
  lastPickMeta = null;
  activeColorUndoSession = null;
  els.emptyWorkspace.classList.add('hidden');
  els.btnCopyProjectLink?.classList.remove('hidden');

  // Stop live animation when switching projects so labels stay synced
  mainAnimate = false;
  kitAnimate = false;
  guideSpinActive = false;
  activeGuide = null;
  returnToGuideStepIndex = null;
  selectedPartIds = [];
  inspectPartItems = [];
  activeCustomPlate = null;
  customPlateFocusIds = [];
  selectedGaugePartIds = [];
  selectedGaugePartId = null;
  selectedKitSubPartIds = [];
  selectedKitSubPartId = null;
  partSearchQuery = '';
  partSearchIsolatedId = null;
  partSearchDropdownOpen = false;
  partSearchHighlightIdx = -1;
  if (els.inputPartSearch) els.inputPartSearch.value = '';
  if (els.partSearchDropdown) els.partSearchDropdown.classList.add('hidden');
  viewport.animateParts = false;
  viewport.setSelectedParts([]);
  viewport.setHoveredParts([]);
  viewport.searchMatchedIds = null;
  viewport.searchForceShowIds = null;
  viewport.resetClickThrough();

  // Header & document title (never leaks hidden projects when another is active)
  const accent = ACCENT_STYLES[project.accent] || ACCENT_STYLES.sky;
  const projVer = getProjectVersion(project);
  document.title = `${project.name} v${projVer} — 3D CAD Studio`;
  els.projectTitle.textContent = project.name;
  els.projectVersionBadge.textContent = `v${projVer}`;
  els.projectSubtitle.textContent = project.subtitle;
  els.projectIconWrap.className = `w-8 h-8 rounded-xl bg-gradient-to-tr ${accent.badgeBg} flex items-center justify-center text-slate-950 shadow-md shrink-0`;
  els.projectIconWrap.innerHTML = project.iconSvg;

  // Feature-specific toolbar controls
  const feats = project.features || {};
  const hasOverlay = Boolean(feats.hasExtraOverlay);
  els.ctxExtraOverlayWrap.classList.toggle('hidden', !hasOverlay);
  if (hasOverlay) {
    els.extraOverlayLabel.textContent = feats.extraOverlayLabel || 'Overlay';
    showExtraOverlay = true;
    els.chkExtraOverlay.checked = true;
  }

  const hasAnim = feats.hasAnimation !== false;
  els.ctxAnimateWrap.classList.toggle('hidden', !hasAnim);
  els.animDot.className = 'w-1.5 h-1.5 rounded-full bg-slate-500';
  els.animLabel.textContent = feats.animateLabel || 'Animate';

  const hasGauge = feats.hasGauge !== false;
  els.tabModeGauge.classList.toggle('hidden', !hasGauge);
  els.btnExportGauge.classList.toggle('hidden', !hasGauge);
  if (!hasGauge && currentMode === 'gauge') {
    currentMode = 'assembled';
  }

  const hasGuide = typeof project.buildAssemblyGuide === 'function';
  const hasDemo = typeof project.buildUsageDemo === 'function';
  els.tabModeGuide.classList.toggle('hidden', !hasGuide);
  els.stabGuide.classList.toggle('hidden', !hasGuide);
  els.btnOpenGuideFromBom.classList.toggle('hidden', !hasGuide);
  if (els.tabModeDemo) els.tabModeDemo.classList.toggle('hidden', !hasDemo);
  if (els.stabDemo) els.stabDemo.classList.toggle('hidden', !hasDemo);
  if (els.btnOpenDemoFromBom) els.btnOpenDemoFromBom.classList.toggle('hidden', !hasDemo);
  if (!hasGuide && currentMode === 'guide') currentMode = 'assembled';
  if (!hasDemo && currentMode === 'demo') currentMode = 'assembled';
  if (!hasGuide && activeRightTab === 'guide') setRightSidebarTab('design', { syncMode: false });
  if (!hasDemo && activeRightTab === 'demo') setRightSidebarTab('design', { syncMode: false });
  tourStepIndices.build = 0;
  tourStepIndices.demo = 0;
  if (hasGuide) tourStepIndices.build = Math.max(0, getGuideProgress(project.id, 'build').stepIndex || 0);
  if (hasDemo) tourStepIndices.demo = Math.max(0, getGuideProgress(project.id, 'demo').stepIndex || 0);
  activeGuideKind = currentMode === 'demo' && hasDemo ? 'demo' : 'build';
  guideStepIndex = tourStepIndices[activeGuideKind];

  // Load params (explicit override -> session cache -> defaults)
  if (initialRawParams) {
    stateParams = project.validateParams(initialRawParams);
  } else if (projectParamsCache.has(project.id)) {
    stateParams = project.validateParams(projectParamsCache.get(project.id));
  } else {
    stateParams = project.validateParams(project.defaultParams);
  }
  projectParamsCache.set(project.id, stateParams);

  activePlateIndex = 0;
  activeGaugeBoardIndex = -1;
  selectedGaugePartId = null;
  selectedGaugePartIds = [];
  returnToGaugeBoardIndex = null;
  inspectPartId = feats.defaultInspectPartId || null;
  inspectPartItems = inspectPartId ? [{ id: inspectPartId, qty: 1 }] : [];
  activeCustomPlate = null;
  customPlateFocusIds = [];

  mountProjectControls(project);
  syncControlsFromParams();
  renderProjectSidebar();
  syncModeChrome(currentMode);

  if (historyMode === 'push') {
    syncRouteUrl(project.id, { replace: false, cfg: routeCfg });
  } else if (historyMode === 'replace') {
    syncRouteUrl(project.id, { replace: true, cfg: routeCfg });
  }

  rebuildAssembly(true);
}

// =========================================================================
// Rebuild & Render Pipeline
// =========================================================================
function scheduleRebuild(refitCamera = false) {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  if (rebuildRafId) {
    cancelAnimationFrame(rebuildRafId);
    rebuildRafId = null;
  }
  const delay = lastRebuildMs > 55 ? Math.min(110, Math.round(lastRebuildMs * 0.75)) : 20;
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    rebuildRafId = requestAnimationFrame(() => {
      rebuildRafId = null;
      rebuildAssembly(refitCamera);
    });
  }, delay);
}

function markPartsBomDirty() {
  partsBomDirty = true;
  if (!els.panelParts.classList.contains('hidden')) {
    updatePartsAndBomPanel();
  }
}

function markInspectDropdownDirty() {
  inspectDropdownDirty = true;
  if (currentMode === 'part') {
    syncInspectPartDropdown();
  }
}

function rebuildAssembly(refitCamera = false) {
  if (!activeProject || !stateParams) return;

  const t0 = performance.now();
  cachedSpecTagPart = null;
  assembly = activeProject.buildAssembly(stateParams);
  stateParams = assembly.params;
  projectParamsCache.set(activeProject.id, stateParams);

  if (currentMode === 'bed') {
    if (activePlateIndex >= assembly.packedPlates.plateCount) {
      activePlateIndex = 0;
    }
  } else {
    activePlateIndex = 0;
  }

  // Prune selections & recompute custom plate against rebuilt assembly/bed size
  const validPartIds = new Set(assembly.parts.map(p => p.id));
  selectedPartIds = selectedPartIds.filter(id => validPartIds.has(id));
  recomputeCustomPlate();
  syncParamHighlights();
  if (currentMode === 'part') {
    viewport.setSelectedParts(isCustomPlateActive() ? customPlateFocusIds : (inspectPartId ? [inspectPartId] : []));
  } else if (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed' || (currentMode === 'guide' || currentMode === 'demo')) {
    viewport.setSelectedParts(selectedPartIds);
  }

  updateHudAndBadges();
  rebuildActiveGuide();
  markInspectDropdownDirty();
  updateInspectControls();
  updateBottomPlateButtonLabel();
  markPartsBomDirty();
  if (currentMode === 'bed') {
    updatePlateButtons();
  }
  updateGaugeControls();
  updatePieceOverridesUI();
  syncPartSearchUI();
  if (isTourMode(currentMode) || activeRightTab === 'guide' || activeRightTab === 'demo') {
    renderGuidePanel();
  }
  renderCurrentView(refitCamera);
  lastRebuildMs = performance.now() - t0;
}

function updateHudAndBadges() {
  if (!activeProject || !assembly) return;
  const { validation, printableParts } = assembly;

  // Dynamic project HUD metrics
  const metrics = activeProject.getHudMetrics ? activeProject.getHudMetrics(assembly) : [];
  els.hudMetricsBar.innerHTML = '';
  metrics.forEach(item => {
    const div = document.createElement('div');
    const lbl = document.createElement('span');
    lbl.className = 'text-slate-400 mr-1';
    lbl.textContent = item.label;
    const val = document.createElement('span');
    val.className = `font-mono font-semibold ${item.colorClass || 'text-white'}`;
    val.textContent = item.value;
    div.append(lbl, val);
    els.hudMetricsBar.appendChild(div);
  });

  if (validation.allWatertight) {
    els.manifoldBadge.textContent = `${printableParts.length} STLs • 100% Watertight`;
    els.manifoldBadge.className = 'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-emerald-950/90 text-emerald-300 border border-emerald-500/40';
  } else {
    els.manifoldBadge.textContent = 'Check Manifold';
    els.manifoldBadge.className = 'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-rose-950/90 text-rose-300 border border-rose-500/50';
  }

  const warnings = assembly.warnings || [];
  if (warnings.length > 0) {
    els.warningsBanner.textContent = 'Note: ' + warnings.join(' • ');
    els.warningsBanner.classList.remove('hidden');
  } else {
    els.warningsBanner.classList.add('hidden');
  }

  const hasGaugeMeta = Boolean(assembly.gaugeMeta);
  if (currentMode === 'gauge' || !hasGaugeMeta) {
    els.gaugeSummaryText.textContent = assembly.gauge?.summary || '';
  } else {
    els.gaugeSummaryText.textContent = assembly.gaugeMeta.summary || '';
  }

  // Live export filename version & modified-settings badge
  const { suffix } = buildVerboseSuffix(activeProject, stateParams);
  els.exportVersionSummary.textContent = formatExportBadgeText(activeProject, stateParams);
  els.exportVersionSummary.title = `Download filename suffix: _${suffix}`;

  // Dynamic mode tab label when project includes printable structural test sections
  const hasTestSections = hasGaugeMeta
    ? Boolean(assembly.gaugeMeta.hasTests)
    : (assembly.gauge?.parts || []).some(gp => gp.meta?.boardGroup === 'structural');
  els.tabModeGauge.textContent = hasTestSections ? 'Gauges & Tests' : 'Tolerance Gauge';
}

function updatePlateButtons() {
  if (!assembly) return;
  const { packedPlates } = assembly;
  els.plateButtons.innerHTML = '';
  packedPlates.plates.forEach((pl, idx) => {
    const btn = document.createElement('button');
    const active = idx === activePlateIndex;
    btn.className = active
      ? 'px-2 py-0.5 rounded-lg bg-sky-600 text-white font-semibold text-[11px] transition'
      : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition';
    btn.textContent = pl.plateLabel
      ? `P${idx + 1}: ${pl.plateLabel} (${pl.partCount})`
      : `P${idx + 1} (${pl.partCount})`;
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

function getActiveGaugePart() {
  const gParts = assembly?.gauge?.parts || [];
  if (gParts.length === 0) return assembly?.gauge?.primaryPart || null;
  if (activeGaugeBoardIndex >= 0 && activeGaugeBoardIndex < gParts.length) {
    return gParts[activeGaugeBoardIndex];
  }
  if (selectedGaugePartId) {
    const hit = gParts.find(p => p.id === selectedGaugePartId);
    if (hit) return hit;
  }
  return assembly?.gauge?.primaryPart || gParts[0];
}

function getActiveMiniAssemblyKit() {
  if (currentMode !== 'gauge') return null;
  const gParts = assembly?.gauge?.parts || [];
  if (activeGaugeBoardIndex >= 0 && activeGaugeBoardIndex < gParts.length) {
    const gp = gParts[activeGaugeBoardIndex];
    if (Array.isArray(gp?.meta?.miniAssembly) && gp.meta.miniAssembly.length > 0) {
      return gp;
    }
  }
  return null;
}

function isKitMiniAssemblyActive() {
  return Boolean(getActiveMiniAssemblyKit() && (kitViewMode === 'assembled' || kitViewMode === 'exploded'));
}

function updateKitMiniAppControls() {
  const gParts = assembly?.gauge?.parts || [];
  const activeG = getActiveGaugePart();
  const isSingleSelected = activeGaugeBoardIndex >= 0 && activeGaugeBoardIndex < gParts.length;
  const hasMiniOnSelected = Boolean(
    activeG &&
    Array.isArray(activeG.meta?.miniAssembly) &&
    activeG.meta.miniAssembly.length > 0 &&
    (isSingleSelected || Boolean(selectedGaugePartId))
  );

  els.ctxKitMiniApp.classList.toggle('hidden', !hasMiniOnSelected);
  if (!hasMiniOnSelected) return;

  // In gallery mode with a kit clicked, highlight 'plate' until user switches to Assembled/Exploded
  const displayedView = isSingleSelected ? kitViewMode : 'plate';
  els.kitViewTabs.forEach(btn => {
    const active = btn.dataset.kitView === displayedView;
    btn.className = active
      ? 'kit-view-tab px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-600 text-white shadow-xs transition'
      : 'kit-view-tab px-2 py-0.5 rounded-md text-[10px] font-semibold text-slate-400 hover:text-white hover:bg-slate-800/80 transition';
  });

  const in3D = isSingleSelected && (kitViewMode === 'assembled' || kitViewMode === 'exploded');
  els.kitExplodeWrap.classList.toggle('hidden', !(isSingleSelected && kitViewMode === 'exploded'));
  els.kitAsmToggles.classList.toggle('hidden', !in3D);
  els.sliderKitExplode.value = String(kitExplodePct);
  els.valKitExplode.textContent = `${kitExplodePct}%`;
  els.chkKitCutaway.checked = kitCutaway;
  els.chkKitHardware.checked = kitShowHardware;

  const hasAnim = activeG.meta.miniAssembly.some(p => p.animation && p.animation.speedMultiplier);
  els.btnKitAnimate.classList.toggle('hidden', !hasAnim);
  els.kitAnimDot.className = kitAnimate
    ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse'
    : 'w-1.5 h-1.5 rounded-full bg-slate-500';
  els.kitAnimLabel.textContent = kitAnimate ? 'Spinning' : 'Spin';
}

function updateGaugeControls() {
  // Lightweight path when NOT viewing the Gauge tab and project declares lazy `gaugeMeta`
  // so we never trigger full 14-board calibration mesh builds during Assembled/Exploded slider drags!
  if (currentMode !== 'gauge' && assembly?.gaugeMeta) {
    const meta = assembly.gaugeMeta;
    const multi = (meta.count || 0) > 1;
    els.ctxKitMiniApp.classList.add('hidden');
    if (multi) {
      els.btnExportGauge.textContent = meta.hasTests
        ? `Gauges & Tests (${meta.count})`
        : `Gauges (${meta.count} ZIP)`;
    } else {
      els.btnExportGauge.textContent = 'Gauge STL';
    }
    return;
  }

  const gParts = assembly?.gauge?.parts || [];
  const multi = gParts.length > 1;
  const testParts = gParts.filter(gp => gp.meta?.boardGroup === 'structural');
  const hasTests = testParts.length > 0;

  if (activeGaugeBoardIndex >= gParts.length || (activeGaugeBoardIndex === -2 && !hasTests)) {
    activeGaugeBoardIndex = -1;
  }
  if (selectedGaugePartId && !gParts.some(p => p.id === selectedGaugePartId)) {
    selectedGaugePartId = null;
  }
  const validGaugeSet = new Set(gParts.map(p => p.id));
  selectedGaugePartIds = selectedGaugePartIds.filter(id => validGaugeSet.has(id));
  if (selectedGaugePartIds.length === 0 && selectedGaugePartId) {
    selectedGaugePartIds = [selectedGaugePartId];
  }

  els.gaugeBoardButtons.classList.toggle('hidden', !multi);
  els.btnDownloadAllGauges.classList.toggle('hidden', !multi);

  if (multi) {
    els.gaugeBoardButtons.innerHTML = '';

    const makeBtn = (label, title, isActive, tone, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = title;
      if (tone === 'structural') {
        btn.className = isActive
          ? 'px-2 py-0.5 rounded-lg bg-sky-600 text-white font-semibold text-[11px] transition'
          : 'px-2 py-0.5 rounded-lg bg-sky-950/70 hover:bg-sky-900/80 text-sky-200 border border-sky-500/35 text-[11px] transition';
      } else {
        btn.className = isActive
          ? 'px-2 py-0.5 rounded-lg bg-amber-600 text-white font-semibold text-[11px] transition'
          : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition';
      }
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    };

    els.gaugeBoardButtons.appendChild(
      makeBtn(`All (${gParts.length})`, 'Show all calibration boards & test sections in gallery layout', activeGaugeBoardIndex === -1, 'default', () => {
        activeGaugeBoardIndex = -1;
        selectedGaugePartId = null;
        selectedGaugePartIds = [];
        selectedKitSubPartId = null;
        selectedKitSubPartIds = [];
        viewport.setSelectedParts([]);
        updateGaugeControls();
        renderCurrentView(true);
      })
    );

    if (hasTests) {
      els.gaugeBoardButtons.appendChild(
        makeBtn(`Test Kits (${testParts.length})`, 'Show only printable structural test sections', activeGaugeBoardIndex === -2, 'structural', () => {
          activeGaugeBoardIndex = -2;
          selectedGaugePartId = null;
          selectedGaugePartIds = [];
          selectedKitSubPartId = null;
          selectedKitSubPartIds = [];
          viewport.setSelectedParts([]);
          updateGaugeControls();
          renderCurrentView(true);
        })
      );
    }

    let insertedDivider = false;
    gParts.forEach((gp, idx) => {
      const isStruct = gp.meta?.boardGroup === 'structural';
      if (isStruct && !insertedDivider) {
        insertedDivider = true;
        const sep = document.createElement('span');
        sep.className = 'text-slate-600 px-0.5';
        sep.textContent = '|';
        els.gaugeBoardButtons.appendChild(sep);
      }
      const shortLabel = gp.meta?.boardLabel || `B${idx + 1}`;
      els.gaugeBoardButtons.appendChild(
        makeBtn(shortLabel, gp.name, activeGaugeBoardIndex === idx, isStruct ? 'structural' : 'default', () => {
          activeGaugeBoardIndex = idx;
          selectedGaugePartId = gp.id;
          selectedGaugePartIds = [gp.id];
          selectedKitSubPartId = null;
          selectedKitSubPartIds = [];
          viewport.setSelectedParts(isStruct && kitViewMode !== 'plate' ? [] : [gp.id]);
          updateGaugeControls();
          renderCurrentView(true);
        })
      );
    });
  }

  const activeG = getActiveGaugePart();
  const isMultiSelectedBoards = multi && activeGaugeBoardIndex < 0 && selectedGaugePartIds.length > 1;
  const isSpecificBoard = multi && (activeGaugeBoardIndex >= 0 || Boolean(selectedGaugePartId));

  if (isMultiSelectedBoards) {
    els.gaugeSummaryText.textContent = `${selectedGaugePartIds.length} calibration boards / kits selected (custom plate STL ready)`;
    els.btnDownloadActiveGauge.textContent = `Download ${selectedGaugePartIds.length} Boards Plate STL`;
    els.btnDownloadActiveGauge.classList.remove('hidden');
    els.btnExportGauge.textContent = `${selectedGaugePartIds.length} Boards STL`;
  } else if (isSpecificBoard && activeG) {
    els.gaugeSummaryText.textContent = activeG.meta?.boardSummary || activeG.name;
    const isStruct = activeG.meta?.boardGroup === 'structural';
    const bTag = isStruct
      ? (activeG.meta?.boardLabel?.split('·')[0]?.trim() || 'Test')
      : (activeG.meta?.boardNumber ? `Board ${activeG.meta.boardNumber}` : 'Selected');
    els.btnDownloadActiveGauge.textContent = `Download ${bTag} STL`;
    els.btnDownloadActiveGauge.classList.remove('hidden');
    els.btnExportGauge.textContent = `${bTag} STL`;
  } else if (activeGaugeBoardIndex === -2 && hasTests) {
    els.gaugeSummaryText.textContent = `${testParts.length} printable structural test kits (click any kit to download STL or grab ZIP)`;
    els.btnDownloadActiveGauge.classList.add('hidden');
    els.btnExportGauge.textContent = `Test Kits (${testParts.length} ZIP)`;
  } else if (multi) {
    els.gaugeSummaryText.textContent = assembly?.gauge?.summary || `${gParts.length} calibration boards`;
    els.btnDownloadActiveGauge.classList.add('hidden');
    els.btnExportGauge.textContent = hasTests ? `Gauges & Tests (${gParts.length})` : `Gauges (${gParts.length} ZIP)`;
  } else {
    els.gaugeSummaryText.textContent = assembly?.gauge?.summary || '';
    els.btnDownloadActiveGauge.textContent = 'Download Gauge STL';
    els.btnDownloadActiveGauge.classList.toggle('hidden', !activeG);
    els.btnExportGauge.textContent = 'Gauge STL';
  }

  els.btnDownloadAllGauges.textContent = activeGaugeBoardIndex === -2 && hasTests
    ? `Test Kits (${testParts.length} .zip)`
    : (hasTests ? `All Gauges & Tests (.zip)` : 'All Boards (.zip)');

  updateKitMiniAppControls();
  syncParamHighlights();
}

function syncInspectPartDropdown() {
  if (!activeProject || !assembly) return;
  inspectDropdownDirty = false;
  const { printableParts } = assembly;
  els.selectInspectPart.innerHTML = '';
  printableParts.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.bounds.sizeX.toFixed(0)}×${p.bounds.sizeY.toFixed(0)}×${p.bounds.sizeZ.toFixed(0)})`;
    els.selectInspectPart.appendChild(opt);
  });
  els.selectInspectPart.value = inspectPartId || '';
  updateInspectControls();
}

function updatePartsAndBomPanel() {
  if (!activeProject || !assembly) return;
  partsBomDirty = false;
  const { printableParts, hardwareBom, validation } = assembly;
  const valMap = new Map(validation.parts.map(v => [v.id, v]));
  const stlPrefix = activeProject.exportConfig?.stlHeaderPrefix || activeProject.shortName;

  // Parts & BOM sidebar list
  const displayState = getActiveDisplayState();
  const selectedSet = new Set(selectedPartIds);
  const customPlateQtyMap = new Map(inspectPartItems.map(it => [it.id, it.qty]));
  const inCustomPlateMode = currentMode === 'part' && isCustomPlateActive();

  els.partsCountLabel.textContent = `${printableParts.length} printable STLs • ${assembly.packedPlates.plateCount} plate(s)`;
  els.printablePartsList.innerHTML = '';

  printableParts.forEach(part => {
    const v = valMap.get(part.id);
    const isHidden = displayState.hiddenPartIds.has(part.id);
    const plateQty = customPlateQtyMap.get(part.id) || 0;
    const isInMulti = inCustomPlateMode ? plateQty > 0 : selectedSet.has(part.id);

    const card = document.createElement('div');
    card.title = 'Click to inspect • Shift/Ctrl+click to toggle in multi-selection / custom print plate';
    card.className = isHidden
      ? 'bg-slate-950/45 hover:bg-slate-900 border border-dashed border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 transition cursor-pointer opacity-75'
      : isInMulti
        ? 'bg-cyan-950/35 hover:bg-cyan-950/50 border border-cyan-500/60 rounded-xl p-2.5 flex items-center justify-between gap-2 transition cursor-pointer'
        : 'bg-slate-950/75 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/50 rounded-xl p-2.5 flex items-center justify-between gap-2 transition cursor-pointer';

    const left = document.createElement('div');
    left.className = 'min-w-0';
    const title = document.createElement('div');
    title.className = 'text-[11px] font-semibold text-slate-100 truncate flex items-center gap-1.5';
    const swatch = document.createElement('span');
    swatch.className = 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/20';
    swatch.dataset.partSwatchId = part.id;
    swatch.style.backgroundColor = hexIntToCss(getResolvedPartColor(part));
    const nameSpan = document.createElement('span');
    nameSpan.className = 'truncate cursor-pointer hover:text-sky-300 transition';
    nameSpan.title = `${part.name} — Click to copy`;
    nameSpan.textContent = part.name;
    nameSpan.addEventListener('click', (e) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey) return;
      e.stopPropagation();
      copyPartName(part.name);
    });
    title.append(swatch, nameSpan);

    if (part.meta?.material) {
      const matBadge = document.createElement('span');
      matBadge.className = 'text-[9px] font-mono px-1.5 py-0.25 rounded bg-slate-800/90 text-slate-200 border border-slate-700 shrink-0';
      matBadge.textContent = part.meta.material;
      if (part.meta.filament) {
        matBadge.title = part.meta.materialWhy
          ? `${part.meta.filament} — ${part.meta.materialWhy}`
          : part.meta.filament;
      }
      title.appendChild(matBadge);
    }

    if (isHidden) {
      const hiddenBadge = document.createElement('span');
      hiddenBadge.className = 'text-[9px] font-mono uppercase px-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0';
      hiddenBadge.textContent = 'Hidden';
      title.appendChild(hiddenBadge);
    }

    const sub = document.createElement('div');
    sub.className = 'text-[10px] font-mono text-slate-400 mt-0.5';
    sub.textContent = `${part.bounds.sizeX.toFixed(1)}×${part.bounds.sizeY.toFixed(1)}×${part.bounds.sizeZ.toFixed(1)} mm • ${v ? v.triangleCount : 0} tris • ${v && v.watertight ? 'OK' : 'ERR'}`;
    left.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    const visBtn = document.createElement('button');
    visBtn.type = 'button';
    visBtn.title = isHidden ? `Unhide ${part.name}` : `Hide ${part.name} in assembly`;
    visBtn.className = isHidden
      ? 'p-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/40 transition'
      : 'p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 transition';
    visBtn.innerHTML = isHidden
      ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
           <path stroke-linecap="round" stroke-linejoin="round" d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
           <path stroke-linecap="round" stroke-linejoin="round" d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
           <line x1="1" y1="1" x2="23" y2="23"></line>
         </svg>`
      : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
           <path stroke-linecap="round" stroke-linejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
           <circle cx="12" cy="12" r="3"></circle>
         </svg>`;
    visBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isHidden) unhidePart(part.id);
      else hidePart(part.id);
    });

    const plateBtn = document.createElement('button');
    plateBtn.type = 'button';
    plateBtn.title = isInMulti
      ? (inCustomPlateMode ? `Remove ${part.name} from custom plate` : `Deselect ${part.name}`)
      : `Add ${part.name} to multi-selection / custom print plate`;
    plateBtn.className = isInMulti
      ? 'px-1.5 py-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/40 text-cyan-200 border border-cyan-400/50 text-[10px] font-bold transition'
      : 'px-1.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600/30 text-emerald-300 hover:text-emerald-100 border border-slate-700 hover:border-emerald-500/40 text-[10px] font-bold transition';
    plateBtn.textContent = isInMulti ? (plateQty > 1 && inCustomPlateMode ? `✓${plateQty}×` : '✓') : '+';
    plateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePartInMultiSelection(part.id);
    });

    const inspectBtn = document.createElement('button');
    inspectBtn.className = 'px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-semibold';
    inspectBtn.textContent = 'View';
    inspectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        togglePartInMultiSelection(part.id);
        return;
      }
      setInspectSinglePart(part.id, { syncSelection: true });
      setMode('part', true);
    });

    const stlBtn = document.createElement('button');
    stlBtn.className = 'px-2 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-200 border border-sky-500/30 text-[10px] font-semibold';
    stlBtn.textContent = 'STL';
    stlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const specMesh = embedSpecTagInStl ? getActiveSpecTagPart()?.mesh : null;
      const res = exportSinglePartStl(part, stlPrefix, {
        filenameOverride: decorateFilename(part.filename || `${part.id}.stl`, activeProject, stateParams),
        headerOverride: buildExportStlHeader(stlPrefix, part.name, activeProject, stateParams),
        specTagMesh: specMesh
      });
      showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${(res.bytes / 1024).toFixed(1)} KB)`);
    });

    actions.append(visBtn, plateBtn, inspectBtn, stlBtn);
    card.append(left, actions);
    card.addEventListener('click', (e) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        e.preventDefault();
        togglePartInMultiSelection(part.id);
        return;
      }
      setInspectSinglePart(part.id, { syncSelection: true });
      setMode('part', true);
    });
    els.printablePartsList.appendChild(card);
  });

  // Hardware BOM
  els.hardwareBomList.innerHTML = '';
  (hardwareBom || []).forEach(item => {
    const li = document.createElement('li');
    li.className = 'flex items-start gap-2 leading-snug';
    const qtyTag = document.createElement('span');
    qtyTag.className = 'px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px] shrink-0';
    qtyTag.textContent = `${item.qty}×`;
    const desc = document.createElement('span');
    desc.textContent = item.item;
    li.append(qtyTag, desc);
    els.hardwareBomList.appendChild(li);
  });
}

function setInfoBannerTitle(text, copyablePartName = '') {
  els.infoBannerTitle.textContent = text;
  if (copyablePartName) {
    els.infoBannerTitle.dataset.copyPartName = copyablePartName;
    els.infoBannerTitle.title = 'Click to copy part name';
    els.infoBannerTitle.className = 'font-bold text-white hover:text-sky-300 truncate cursor-pointer transition';
  } else {
    delete els.infoBannerTitle.dataset.copyPartName;
    els.infoBannerTitle.title = '';
    els.infoBannerTitle.className = 'font-bold text-white truncate';
  }
}

function renderBannerSelectionChips({ mode = 'selection', items = [], focusedIds = new Set() } = {}) {
  const container = els.infoBannerSelectionList;
  if (!container) return;
  container.innerHTML = '';

  if (!items || items.length === 0) {
    container.classList.add('hidden');
    return;
  }

  items.forEach(entry => {
    const part = entry.part;
    if (!part) return;
    const isFocused = focusedIds.has(part.id);

    const chip = document.createElement('div');
    chip.className = isFocused
      ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-cyan-100 text-[10px] max-w-[230px] transition'
      : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/80 hover:bg-slate-800/90 border border-slate-700/80 text-slate-200 text-[10px] max-w-[230px] transition';

    const dot = document.createElement('span');
    dot.className = 'w-2 h-2 rounded-full shrink-0 border border-white/25';
    dot.dataset.partSwatchId = part.id;
    dot.style.backgroundColor = hexIntToCss(getResolvedPartColor(part));

    const nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.className = 'truncate font-medium hover:text-sky-300 transition text-left';
    nameBtn.textContent = part.name;

    if (mode === 'plate') {
      nameBtn.title = `${part.name} — Click to highlight on bed`;
      nameBtn.addEventListener('click', () => {
        if (customPlateFocusIds.length === 1 && customPlateFocusIds[0] === part.id) {
          customPlateFocusIds = [];
        } else {
          customPlateFocusIds = [part.id];
        }
        viewport.setSelectedParts(customPlateFocusIds, customPlateFocusIds[0] || null);
        updateSelectionInfoBanner();
      });
    } else {
      nameBtn.title = `${part.name} — Click to copy name`;
      nameBtn.addEventListener('click', () => copyPartName(part.name));
    }

    chip.append(dot, nameBtn);

    if (!part.printable) {
      const refTag = document.createElement('span');
      refTag.className = 'px-1 rounded bg-slate-800 text-slate-400 font-mono text-[8px] uppercase shrink-0';
      refTag.textContent = 'Ref';
      chip.appendChild(refTag);
    }

    if (mode === 'plate') {
      const qty = Math.max(1, Math.round(entry.qty || 1));
      const qtyWrap = document.createElement('span');
      qtyWrap.className = 'inline-flex items-center gap-0.5 ml-0.5 pl-1 border-l border-slate-700/80 shrink-0';

      const minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.title = qty > 1 ? 'Decrease copies on plate' : 'Remove from plate';
      minusBtn.className = 'w-3.5 h-3.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center font-mono text-[10px] leading-none transition';
      minusBtn.textContent = '−';
      minusBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustCustomPlatePartQty(part.id, -1);
      });

      const qtyLbl = document.createElement('span');
      qtyLbl.className = 'font-mono text-[9px] text-cyan-300 px-0.5 tabular-nums';
      qtyLbl.textContent = `${qty}×`;

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.title = 'Add another copy to custom plate';
      plusBtn.className = 'w-3.5 h-3.5 rounded bg-slate-800 hover:bg-emerald-600/50 text-emerald-300 hover:text-white flex items-center justify-center font-mono text-[10px] leading-none transition';
      plusBtn.textContent = '+';
      plusBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustCustomPlatePartQty(part.id, +1);
      });

      qtyWrap.append(minusBtn, qtyLbl, plusBtn);
      chip.appendChild(qtyWrap);
    }

    const canRemove = mode !== 'plate' || inspectPartItems.length > 1 || (entry.qty || 1) > 1;
    if (canRemove) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.title = mode === 'plate' ? `Remove ${part.name} from custom plate` : `Deselect ${part.name}`;
      rmBtn.className = 'ml-0.5 w-3.5 h-3.5 rounded hover:bg-rose-500/30 text-slate-400 hover:text-rose-200 flex items-center justify-center text-[9px] leading-none shrink-0 transition';
      rmBtn.textContent = '✕';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (mode === 'plate') {
          removePartFromCustomPlate(part.id, { refit: true });
        } else {
          removePartFromActiveSelection(part.id);
        }
      });
      chip.appendChild(rmBtn);
    }

    container.appendChild(chip);
  });

  container.classList.remove('hidden');
}

function showBannerLayerBadgeIfApplicable(targetPartId = null) {
  const showLayerBadge =
    (currentMode === 'assembled' || currentMode === 'exploded' || (currentMode === 'guide' || currentMode === 'demo') || isKitMiniAssemblyActive()) &&
    lastPickMeta &&
    Array.isArray(lastPickMeta.hitStack) &&
    lastPickMeta.hitStack.length > 1 &&
    lastPickMeta.layerIndex >= 0 &&
    (!targetPartId || lastPickMeta.hitStack[lastPickMeta.layerIndex] === targetPartId);

  if (showLayerBadge) {
    els.infoBannerLayer.textContent = `Layer ${lastPickMeta.layerIndex + 1}/${lastPickMeta.hitStack.length}`;
    els.infoBannerLayer.classList.remove('hidden');
  } else {
    els.infoBannerLayer.classList.add('hidden');
  }
}

function updateInfoBanner(part, { keepSelectionList = false } = {}) {
  if (!part) {
    setInfoBannerTitle('', '');
    els.infoBanner.classList.add('hidden');
    els.infoBannerLayer.classList.add('hidden');
    if (els.infoBannerSelectionList) {
      els.infoBannerSelectionList.classList.add('hidden');
      els.infoBannerSelectionList.innerHTML = '';
    }
    els.infoBannerActions.classList.add('hidden');
    els.infoBannerLinks.classList.add('hidden');
    els.infoBannerLinks.innerHTML = '';
    return;
  }
  const b = part.bounds;
  setInfoBannerTitle(
    `${part.name}${part.printable ? '' : ' (Reference Hardware — Not Printed)'}`,
    part.name
  );
  const matTag = part.meta?.filament || part.meta?.material || '';
  els.infoBannerDims.textContent = matTag
    ? `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm • ${matTag}`
    : `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm`;
  els.infoBannerNote.textContent = part.printOrientationNote || (part.printable ? 'Print flat on Z=0.' : 'Excluded automatically from Print Bed & STL/ZIP exports.');

  showBannerLayerBadgeIfApplicable(part.id);

  if (!keepSelectionList && els.infoBannerSelectionList) {
    els.infoBannerSelectionList.classList.add('hidden');
    els.infoBannerSelectionList.innerHTML = '';
  }

  updateSelectedPartActionBar([part]);

  // Optional clickable Part Inspector links for calibration gauge boards
  const related = part.meta?.relatedParts;
  if (Array.isArray(related) && related.length > 0 && assembly?.parts) {
    const validLinks = related.filter(rp => assembly.parts.some(p => p.id === rp.id && p.printable));
    if (validLinks.length > 0) {
      els.infoBannerLinks.innerHTML = '';
      const hdr = document.createElement('div');
      hdr.className = 'text-[10px] text-amber-300/95 font-semibold';
      hdr.textContent = part.meta.calibratesDesc
        ? `Useful for — ${part.meta.calibratesDesc}`
        : 'Useful for these parts (click to inspect):';
      els.infoBannerLinks.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'flex flex-wrap gap-1.5';
      validLinks.forEach(rp => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.title = `${rp.why} — Click to open in Part Inspector`;
        btn.className = 'group inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-sky-600/30 border border-slate-700 hover:border-sky-400/60 text-left transition';
        const lbl = document.createElement('span');
        lbl.className = 'text-[10px] font-semibold text-sky-300 group-hover:text-white';
        lbl.textContent = rp.label;
        const why = document.createElement('span');
        why.className = 'text-[9px] text-slate-400 group-hover:text-slate-200 hidden sm:inline';
        why.textContent = `· ${rp.why}`;
        const arrow = document.createElement('span');
        arrow.className = 'text-[10px] text-sky-400 group-hover:text-white ml-0.5';
        arrow.textContent = '↗';
        btn.append(lbl, why, arrow);
        btn.addEventListener('click', () => {
          const gParts = assembly?.gauge?.parts || [];
          const idx = gParts.findIndex(gp => gp.id === part.id);
          returnToGaugeBoardIndex = idx >= 0 ? idx : activeGaugeBoardIndex;
          setInspectSinglePart(rp.id, { syncSelection: true });
          setMode('part', true);
        });
        grid.appendChild(btn);
      });
      els.infoBannerLinks.appendChild(grid);
      els.infoBannerLinks.classList.remove('hidden');
    } else {
      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
    }
  } else {
    els.infoBannerLinks.classList.add('hidden');
    els.infoBannerLinks.innerHTML = '';
  }

  els.infoBanner.classList.remove('hidden');
}

function updateSelectionInfoBanner() {
  syncParamHighlights();
  if (!assembly) {
    updateInfoBanner(null);
    return;
  }

  if (currentMode === 'part') {
    if (isCustomPlateActive() && activeCustomPlate) {
      const plateItems = inspectPartItems
        .map(it => ({ part: getPartById(it.id), qty: it.qty }))
        .filter(it => Boolean(it.part));
      const focusedSet = new Set(customPlateFocusIds);
      const focusedParts = customPlateFocusIds.map(getPartById).filter(Boolean);
      const totalCopies = getTotalInspectCopies();
      const bb = activeCustomPlate.bounds;
      const fits = activeCustomPlate.fitsBed;

      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
      els.infoBannerLayer.classList.add('hidden');

      if (focusedParts.length === 1) {
        const fp = focusedParts[0];
        const b = fp.bounds;
        setInfoBannerTitle(fp.name, fp.name);
        const matTag = fp.meta?.filament || fp.meta?.material || '';
        els.infoBannerDims.textContent = matTag
          ? `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm • ${matTag}`
          : `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm`;
        els.infoBannerNote.textContent = fp.printOrientationNote || 'Print flat on Z=0.';
      } else if (focusedParts.length > 1) {
        setInfoBannerTitle(`${focusedParts.length} Parts Focused on Custom Plate`, '');
        els.infoBannerDims.textContent = `${bb.sizeX.toFixed(1)} × ${bb.sizeY.toFixed(1)} × ${bb.sizeZ.toFixed(1)} mm`;
        els.infoBannerNote.textContent = 'Adjust copies or remove parts below, or click Download Plate STL to export the packed plate.';
      } else {
        setInfoBannerTitle(
          `Custom Print Plate — ${plateItems.length} ${plateItems.length === 1 ? 'Part' : 'Parts'} (${totalCopies} pcs)`,
          ''
        );
        els.infoBannerDims.textContent = `${bb.sizeX.toFixed(1)} × ${bb.sizeY.toFixed(1)} × ${bb.sizeZ.toFixed(1)} mm • ${fits ? 'Fits Bed' : 'Overflow'}`;
        els.infoBannerNote.textContent = `Auto-packed flat on Z=0 (${activeCustomPlate.minGap.toFixed(1)} mm min gap). Click any part on the bed to inspect, adjust copies below, or click Download Plate STL.`;
      }

      renderBannerSelectionChips({ mode: 'plate', items: plateItems, focusedIds: focusedSet });
      updateSelectedPartActionBar(focusedParts.length > 0 ? focusedParts : plateItems.map(it => it.part));
      els.infoBanner.classList.remove('hidden');
      return;
    }

    const p = getPartById(inspectPartId);
    updateInfoBanner(p);
    return;
  }

  if (currentMode === 'gauge') {
    const allGaugeParts = assembly.gauge?.parts || [];
    const miniKit = getActiveMiniAssemblyKit();
    const useMiniKit3D = Boolean(miniKit && (kitViewMode === 'assembled' || kitViewMode === 'exploded'));

    if (useMiniKit3D) {
      const subParts = selectedKitSubPartIds
        .map(id => miniKit.meta.miniAssembly.find(p => p.id === id))
        .filter(Boolean);
      if (subParts.length === 0) {
        updateInfoBanner(miniKit);
      } else if (subParts.length === 1) {
        updateInfoBanner(subParts[0]);
      } else {
        setInfoBannerTitle(`${subParts.length} Kit Sub-Parts Selected`, '');
        els.infoBannerDims.textContent = miniKit.name;
        els.infoBannerNote.textContent = 'Shift/Ctrl+click to add, remove, or click through overlapping kit layers.';
        showBannerLayerBadgeIfApplicable();
        renderBannerSelectionChips({ mode: 'selection', items: subParts.map(part => ({ part })) });
        els.infoBannerActions.classList.add('hidden');
        els.infoBannerLinks.classList.add('hidden');
        els.infoBannerLinks.innerHTML = '';
        els.infoBanner.classList.remove('hidden');
      }
      return;
    }

    const multi = allGaugeParts.length > 1;
    const selectedBoards = selectedGaugePartIds
      .map(id => allGaugeParts.find(p => p.id === id))
      .filter(Boolean);

    if (multi && activeGaugeBoardIndex < 0 && selectedBoards.length > 1) {
      setInfoBannerTitle(`${selectedBoards.length} Calibration Boards / Kits Selected`, '');
      els.infoBannerDims.textContent = 'Ready to pack into 1 STL plate';
      els.infoBannerNote.textContent = 'Shift/Ctrl+click additional boards in the gallery, or click Download to pack all selected boards flat on Z=0 into one STL.';
      els.infoBannerLayer.classList.add('hidden');
      renderBannerSelectionChips({ mode: 'selection', items: selectedBoards.map(part => ({ part })) });
      els.infoBannerActions.classList.add('hidden');
      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
      els.infoBanner.classList.remove('hidden');
      return;
    }

    const activeG = getActiveGaugePart();
    if (!multi || activeGaugeBoardIndex >= 0 || selectedGaugePartId) {
      updateInfoBanner(activeG);
    } else if (activeGaugeBoardIndex === -2) {
      const testCount = allGaugeParts.filter(gp => gp.meta?.boardGroup === 'structural').length;
      setInfoBannerTitle(`${testCount} Printable Structural Test Sections`);
      els.infoBannerDims.textContent = 'Click any test kit or Shift/Ctrl+click multiple';
      els.infoBannerNote.textContent = 'Compact Z=0 support-free sub-assembly kits (~20–40 min each) that physically prove double-shear rigidity, P5 & GT2 belt tensioners, D-flat drive lock, pinch guides, throat kerf, and portal base clamping before printing the full machine.';
      els.infoBannerLayer.classList.add('hidden');
      if (els.infoBannerSelectionList) {
        els.infoBannerSelectionList.classList.add('hidden');
        els.infoBannerSelectionList.innerHTML = '';
      }
      els.infoBannerActions.classList.add('hidden');
      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
      els.infoBanner.classList.remove('hidden');
    } else {
      const hasStruct = allGaugeParts.some(gp => gp.meta?.boardGroup === 'structural');
      setInfoBannerTitle(hasStruct
        ? `${allGaugeParts.length} Calibration Boards & Structural Test Kits`
        : `${allGaugeParts.length} Standalone Multi-Step Calibration Boards`);
      els.infoBannerDims.textContent = 'Click any board or Shift/Ctrl+click multiple';
      els.infoBannerNote.textContent = hasStruct
        ? 'Top rows = multi-step tolerance gauges & mock blade; bottom rows = structural sub-assembly test kits. Select one or Shift/Ctrl+click several to pack & download STL with versioned filename + optional 3D spec tag.'
        : 'Each board is an independent, reusable Z=0 print-ready tolerance gauge STL. Select any board (or Shift/Ctrl+click multiple) to pack & download.';
      els.infoBannerLayer.classList.add('hidden');
      if (els.infoBannerSelectionList) {
        els.infoBannerSelectionList.classList.add('hidden');
        els.infoBannerSelectionList.innerHTML = '';
      }
      els.infoBannerActions.classList.add('hidden');
      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
      els.infoBanner.classList.remove('hidden');
    }
    return;
  }

  // Assembled / Exploded / Bed / Guide multi-selection banner
  const selParts = selectedPartIds.map(getPartById).filter(Boolean);
  if (selParts.length === 0) {
    updateInfoBanner(null);
    return;
  }
  if (selParts.length === 1) {
    updateInfoBanner(selParts[0]);
    return;
  }

  const printableCount = selParts.filter(p => p.printable).length;
  const refCount = selParts.length - printableCount;
  setInfoBannerTitle(`${selParts.length} Parts Selected`, '');
  els.infoBannerDims.textContent = refCount > 0
    ? `${printableCount} printable • ${refCount} ref HW`
    : `${printableCount} printable STLs`;
  els.infoBannerNote.textContent = printableCount > 1
    ? 'Hold Shift/Ctrl + click to add, remove, or click through layers. Open Custom Plate to pack & export these parts together.'
    : 'Hold Shift/Ctrl + click to add, remove, or click through overlapping layers.';

  showBannerLayerBadgeIfApplicable();
  renderBannerSelectionChips({ mode: 'selection', items: selParts.map(part => ({ part })) });
  updateSelectedPartActionBar(selParts);
  els.infoBannerLinks.classList.add('hidden');
  els.infoBannerLinks.innerHTML = '';
  els.infoBanner.classList.remove('hidden');
}

function renderCurrentView(refitCamera = false, { animateGuideCamera = false, skipGuideCameraFit = false } = {}) {
  if (!assembly || !stateParams) return;
  const bedSize = {
    width: stateParams.bedWidth,
    depth: stateParams.bedDepth,
    height: stateParams.bedHeight
  };
  const activePlate = currentMode === 'bed'
    ? (assembly.packedPlates.plates[activePlateIndex] || assembly.packedBed)
    : null;
  const currentGuideStep = (currentMode === 'guide' || currentMode === 'demo') ? getActiveGuideStep() : null;
  const extraCadObjects =
    ((currentMode === 'assembled' && showExtraOverlay) || (isTourMode(currentMode) && (currentGuideStep?.showExtraOverlay ?? currentGuideStep?.showWater))) &&
    typeof assembly.createExtraOverlays === 'function'
      ? assembly.createExtraOverlays(isTourMode(currentMode) ? (currentGuideStep?.sampleStage || 'both') : 'both', isTourMode(currentMode) ? (currentGuideStep?.sampleOptions || null) : null)
      : [];

  const allGaugeParts = currentMode === 'gauge' ? (assembly.gauge?.parts || []) : [];
  const visibleGaugeParts =
    (activeGaugeBoardIndex >= 0 && activeGaugeBoardIndex < allGaugeParts.length)
      ? [allGaugeParts[activeGaugeBoardIndex]]
      : (activeGaugeBoardIndex === -2
          ? allGaugeParts.filter(gp => gp.meta?.boardGroup === 'structural')
          : allGaugeParts);

  const displayState = getActiveDisplayState();
  const miniKit = getActiveMiniAssemblyKit();
  const useMiniKit3D = Boolean(miniKit && (kitViewMode === 'assembled' || kitViewMode === 'exploded'));

  if (useMiniKit3D) {
    viewport.cutaway = kitCutaway;
    viewport.showHardware = kitShowHardware;
    viewport.explodeFactor = kitExplodePct / 100;
    viewport.animateParts = kitAnimate;

    viewport.renderScene({
      mode: kitViewMode,
      parts: miniKit.meta.miniAssembly,
      packedBed: activePlate,
      gaugeParts: [],
      inspectPartId,
      bedSize,
      refitCamera,
      extraCadObjects: [],
      hiddenPartIds: new Set(),
      searchMatchedIds: null,
      searchForceShowIds: null,
      colorOverrides: new Map(),
      minCameraDist: 65
    });
  } else if ((currentMode === 'guide' || currentMode === 'demo') && currentGuideStep) {
    const baseCtx = guideShowFullContext ? currentGuideStep.fullContextIds : currentGuideStep.contextIds;
    const highlightIds = new Set(currentGuideStep.highlightIds || currentGuideStep.activeIds);
    const visibleIds = new Set([...baseCtx, ...currentGuideStep.activeIds, ...highlightIds]);
    const activeIds = new Set(currentGuideStep.activeIds);
    const focusIds = (Array.isArray(currentGuideStep.focusIds) && currentGuideStep.focusIds.length > 0)
      ? new Set(currentGuideStep.focusIds)
      : (currentGuideStep.cameraFocus === 'active'
        ? (highlightIds.size > 0 ? highlightIds : visibleIds)
        : visibleIds);

    viewport.cutaway = false;
    viewport.showHardware = true;
    viewport.animateParts = Boolean(guideSpinActive && currentGuideStep.spinDemo);

    viewport.renderScene({
      mode: currentMode,
      parts: assembly.parts,
      packedBed: null,
      gaugeParts: [],
      guideState: {
        visibleIds,
        activeIds,
        highlightIds,
        ghostPrior: currentGuideStep.ghostPrior !== undefined ? currentGuideStep.ghostPrior : guideGhostPrior,
        progress: guideProgressPct / 100,
        clips: currentGuideStep.clips || [],
        cameraDir: currentGuideStep.cameraDir,
        focusIds,
        animateCamera: animateGuideCamera,
        skipCameraFit: skipGuideCameraFit
      },
      inspectPartId,
      bedSize,
      refitCamera,
      extraCadObjects,
      hiddenPartIds: new Set(),
      searchMatchedIds: null,
      searchForceShowIds: null,
      colorOverrides: displayState.colorOverrides
    });
  } else {
    viewport.cutaway = els.chkCutaway.checked;
    viewport.showHardware = els.chkHardware.checked;
    viewport.explodeFactor = (parseInt(els.sliderExplode.value, 10) || 0) / 100;
    viewport.animateParts = mainAnimate;

    const searchFilter = (currentMode === 'assembled' || currentMode === 'exploded')
      ? computePartSearchFilter()
      : { matchedIds: null, forceShowIds: null };

    viewport.renderScene({
      mode: currentMode,
      parts: assembly.parts,
      packedBed: activePlate,
      inspectPackedPlate: currentMode === 'part' ? activeCustomPlate : null,
      gaugeParts: visibleGaugeParts,
      inspectPartId,
      bedSize,
      refitCamera,
      extraCadObjects,
      hiddenPartIds: displayState.hiddenPartIds,
      searchMatchedIds: searchFilter.matchedIds,
      searchForceShowIds: searchFilter.forceShowIds,
      colorOverrides: displayState.colorOverrides
    });
  }

  updateSelectionInfoBanner();
}

function syncModeChrome(mode) {
  currentMode = mode;
  els.modeTabs.forEach(btn => {
    const active = btn.dataset.mode === mode;
    if (btn.dataset.mode === 'guide' || btn.dataset.mode === 'demo') {
      const isDemoTab = btn.dataset.mode === 'demo';
      btn.className = active
        ? `mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl ${isDemoTab ? 'bg-cyan-600' : 'bg-emerald-600'} text-white shadow-sm transition inline-flex items-center gap-1`
        : `mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl ${isDemoTab ? 'text-cyan-300 hover:text-white hover:bg-cyan-950/60' : 'text-emerald-300 hover:text-white hover:bg-emerald-950/60'} transition inline-flex items-center gap-1`;
      const builder = btn.dataset.mode === 'demo' ? activeProject?.buildUsageDemo : activeProject?.buildAssemblyGuide;
      if (typeof builder !== 'function') {
        btn.classList.add('hidden');
      }
      return;
    }
    btn.className = active
      ? 'mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl bg-sky-600 text-white shadow-sm transition'
      : 'mode-tab px-2.5 py-1.5 text-[11px] font-semibold rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 transition';
  });

  const isAsmOrExp = mode === 'assembled' || mode === 'exploded';
  const isGuide = isTourMode(mode);
  els.ctxAssembled.classList.toggle('hidden', !isAsmOrExp);
  els.ctxExplode.classList.toggle('hidden', mode !== 'exploded');
  els.ctxGuide.classList.toggle('hidden', !isGuide);
  els.ctxPart.classList.toggle('hidden', mode !== 'part');
  els.ctxBed.classList.toggle('hidden', mode !== 'bed');
  els.ctxGauge.classList.toggle('hidden', mode !== 'gauge');

  els.guideBottomBar.classList.toggle('hidden', !isGuide);
  els.guideStatusPill?.classList.toggle('hidden', !isGuide);
  els.hudMetricsWrap.classList.toggle('hidden', isGuide);

  if (mode !== 'part') {
    returnToGaugeBoardIndex = null;
    returnToGuideStepIndex = null;
  }
  const hasGaugeBoards = assembly?.gaugeMeta
    ? (assembly.gaugeMeta.count || 0) > 0
    : (assembly?.gauge?.parts?.length || 0) > 0;
  const showBackGuide = mode === 'part' && returnToGuideStepIndex !== null && Boolean(activeGuide);
  const showBackGauge = mode === 'part' && !showBackGuide && returnToGaugeBoardIndex !== null && hasGaugeBoards;
  els.btnBackToGauge.classList.toggle('hidden', !(showBackGuide || showBackGauge));
  if (showBackGuide) {
    els.btnBackToGauge.textContent = `← Back to Step ${returnToGuideStepIndex + 1}`;
  } else if (showBackGauge) {
    const gPart = assembly.gauge.parts[returnToGaugeBoardIndex];
    const bNum = gPart?.meta?.boardNumber;
    els.btnBackToGauge.textContent = bNum ? `← Back to Board ${bNum}` : '← Back to Gauge';
  }
}

function setMode(mode, refitCamera = true) {
  lastPickMeta = null;
  activeColorUndoSession = null;
  viewport.setHoveredParts([]);
  if (!isTourMode(mode)) {
    guideSpinActive = false;
    viewport.stopGuideSequence();
  }
  viewport.resetClickThrough();

  syncModeChrome(mode);

  if (mode === 'bed') {
    if (assembly && activePlateIndex >= assembly.packedPlates.plateCount) {
      activePlateIndex = 0;
    }
    viewport.setSelectedParts(selectedPartIds);
    updatePlateButtons();
  } else if (mode === 'part') {
    recomputeCustomPlate();
    if (inspectDropdownDirty) syncInspectPartDropdown();
    else updateInspectControls();
    viewport.setSelectedParts(isCustomPlateActive() ? customPlateFocusIds : (inspectPartId ? [inspectPartId] : []));
  } else if (isTourMode(mode)) {
    switchTourKind(mode === 'demo' ? 'demo' : 'build');
    setRightSidebarTab(mode, { syncMode: false });
    guideProgressPct = 0;
    viewport.setSelectedParts(selectedPartIds);
    renderGuidePanel();
  } else if (mode === 'gauge') {
    const miniKit = getActiveMiniAssemblyKit();
    const useMiniKit3D = Boolean(miniKit && (kitViewMode === 'assembled' || kitViewMode === 'exploded'));
    viewport.setSelectedParts(useMiniKit3D ? selectedKitSubPartIds : selectedGaugePartIds);
  } else {
    viewport.setSelectedParts(selectedPartIds);
    if (activeRightTab === 'guide') {
      setRightSidebarTab('design', { syncMode: false });
    }
  }

  if (!isTourMode(mode) && (activeRightTab === 'guide' || activeRightTab === 'demo')) {
    setRightSidebarTab(mode === 'part' ? 'parts' : 'design', { syncMode: false });
  }

  updateGaugeControls();
  updateBottomPlateButtonLabel();
  updatePieceOverridesUI();
  syncPartSearchUI();
  markPartsBomDirty();
  syncParamHighlights();
  renderCurrentView(refitCamera, {
    animateGuideCamera: false,
    skipGuideCameraFit: isTourMode(mode)
  });

  if (isTourMode(mode)) {
    playCurrentStepSequence({ rotateCamera: true });
  } else if (mode === 'part' && !isCustomPlateActive()) {
    els.selectInspectPart.focus({ preventScroll: true });
  }
}

// =========================================================================
// Sidebar Collapse & Mobile Drawers
// =========================================================================
function setProjectsCollapsed(collapsed) {
  els.projectSidebar.classList.toggle('is-collapsed', collapsed);
  els.collapseChevronIcon.style.transform = collapsed ? 'rotate(180deg)' : '';
  els.btnCollapseProjects.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
  try {
    window.localStorage.setItem(STORAGE_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // ignore
  }
  setTimeout(() => viewport.resize(), 220);
}

function closeMobileDrawers() {
  els.projectSidebar.classList.add('-translate-x-full');
  els.sidebar.classList.add('translate-x-full');
  els.mobileBackdrop.classList.add('hidden');
}

els.btnCollapseProjects.addEventListener('click', () => {
  setProjectsCollapsed(!els.projectSidebar.classList.contains('is-collapsed'));
});

els.mobileProjectsBtn.addEventListener('click', () => {
  els.sidebar.classList.add('translate-x-full');
  els.projectSidebar.classList.remove('-translate-x-full');
  els.mobileBackdrop.classList.remove('hidden');
});
els.btnCloseProjects.addEventListener('click', closeMobileDrawers);

els.mobileSidebarBtn.addEventListener('click', () => {
  els.projectSidebar.classList.add('-translate-x-full');
  els.sidebar.classList.remove('translate-x-full');
  els.mobileBackdrop.classList.remove('hidden');
});
els.closeSidebarBtn.addEventListener('click', closeMobileDrawers);
els.mobileBackdrop.addEventListener('click', closeMobileDrawers);

// Discreet Hidden-Projects Toggle (Footer Icon + Ctrl+Shift+H shortcut)
els.btnToggleHidden.addEventListener('click', toggleShowHiddenProjects);
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
    e.preventDefault();
    toggleShowHiddenProjects();
  }
});

// =========================================================================
// Global Viewport & Right-Sidebar Event Wiring
// =========================================================================
els.modeTabs.forEach(btn => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode, true));
});
els.camBtns.forEach(btn => {
  btn.addEventListener('click', () => viewport.setCameraPreset(btn.dataset.cam));
});

els.chkCutaway.addEventListener('change', () => {
  viewport.setCutaway(els.chkCutaway.checked);
});
els.chkHardware.addEventListener('change', () => {
  const filter = computePartSearchFilter();
  viewport.setVisibilityState({
    showHardware: els.chkHardware.checked,
    searchMatchedIds: filter.matchedIds,
    searchForceShowIds: filter.forceShowIds
  });
  syncPartSearchUI();
});
els.chkExtraOverlay.addEventListener('change', () => {
  showExtraOverlay = els.chkExtraOverlay.checked;
  renderCurrentView(false);
});
els.btnAnimate.addEventListener('click', () => {
  mainAnimate = !mainAnimate;
  viewport.animateParts = mainAnimate;
  viewport.requestRender();
  els.animDot.className = mainAnimate
    ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse'
    : 'w-1.5 h-1.5 rounded-full bg-slate-500';
  const idleLabel = activeProject?.features?.animateLabel || 'Animate';
  els.animLabel.textContent = mainAnimate ? 'Running' : idleLabel;
});

// Structural Test Kit Mini-App Controls (Assembled / Exploded / Print Plate + X-Ray + Hardware + Spin)
els.kitViewTabs.forEach(btn => {
  btn.addEventListener('click', () => {
    const nextView = btn.dataset.kitView;
    if (!nextView) return;
    // If user clicked Assembled/Exploded while a kit was selected in gallery mode, zoom straight into that kit!
    if (activeGaugeBoardIndex < 0 && selectedGaugePartId && assembly?.gauge?.parts) {
      const hitIdx = assembly.gauge.parts.findIndex(p => p.id === selectedGaugePartId);
      if (hitIdx >= 0) activeGaugeBoardIndex = hitIdx;
    }
    kitViewMode = nextView;
    selectedKitSubPartId = null;
    selectedKitSubPartIds = [];
    viewport.setSelectedParts(nextView === 'plate' ? selectedGaugePartIds : []);
    viewport.resetClickThrough();
    updateGaugeControls();
    renderCurrentView(true);
  });
});

els.sliderKitExplode.addEventListener('input', () => {
  kitExplodePct = parseInt(els.sliderKitExplode.value, 10) || 0;
  els.valKitExplode.textContent = `${kitExplodePct}%`;
  viewport.setExplodeFactor(kitExplodePct / 100);
});

els.chkKitCutaway.addEventListener('change', () => {
  kitCutaway = els.chkKitCutaway.checked;
  viewport.setCutaway(kitCutaway);
});

els.chkKitHardware.addEventListener('change', () => {
  kitShowHardware = els.chkKitHardware.checked;
  viewport.setVisibilityState({ showHardware: kitShowHardware });
});

els.btnKitAnimate.addEventListener('click', () => {
  kitAnimate = !kitAnimate;
  viewport.animateParts = kitAnimate;
  viewport.requestRender();
  updateKitMiniAppControls();
});
els.btnWireframe.addEventListener('click', () => {
  const nextWire = !viewport.showWireframe;
  els.btnWireframe.className = nextWire
    ? 'px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-mono border border-sky-400'
    : 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono border border-slate-700';
  viewport.setWireframe(nextWire);
});

// Piece Visibility, Custom Color, Multi-Select Inspect/Clear, Hidden List, Undo & Reset All Wiring
els.btnInspectSelected?.addEventListener('click', () => {
  const printableSel = selectedPartIds
    .map(getPartById)
    .filter(p => p && p.printable);
  if (printableSel.length === 0) return;
  syncInspectFromSelection(printableSel.map(p => p.id));
  setMode('part', true);
});

els.btnClearSelection?.addEventListener('click', () => {
  clearActiveSelection();
});

els.btnHideSelected.addEventListener('click', () => {
  const parts = getActiveEditableParts();
  if (parts.length === 0) return;
  if (currentMode === 'assembled' || currentMode === 'exploded') {
    hideParts(parts.map(p => p.id));
  }
});

els.inputPartColor.addEventListener('input', () => {
  const parts = getActiveEditableParts();
  if (parts.length === 0) return;
  applyPartsColor(parts.map(p => p.id), cssHexToInt(els.inputPartColor.value), { live: true });
});

els.inputPartColor.addEventListener('change', () => {
  activeColorUndoSession = null;
});

els.btnResetPartColor.addEventListener('click', () => {
  const parts = getActiveEditableParts();
  if (parts.length === 0) return;
  resetPartsColor(parts.map(p => p.id));
});

els.btnToggleHiddenParts.addEventListener('click', () => {
  hiddenPanelOpen = !hiddenPanelOpen;
  updatePieceOverridesUI();
});

els.btnCloseHiddenPanel.addEventListener('click', () => {
  hiddenPanelOpen = false;
  updatePieceOverridesUI();
});

els.btnUndoPartAction.addEventListener('click', undoLastPartAction);
els.btnPanelUndo.addEventListener('click', undoLastPartAction);
els.btnResetPartOverrides.addEventListener('click', resetAllPartOverrides);
els.btnPanelResetAll.addEventListener('click', resetAllPartOverrides);

// =========================================================================
// Part Search & Dropdown Filter (Assembled / Exploded)
// =========================================================================
function getPartSearchMatches(query) {
  const allParts = assembly?.parts || [];
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matched = tokens.length === 0
    ? allParts.slice()
    : allParts.filter(part => {
        const hay = [
          part.name,
          part.id,
          part.filename,
          part.category,
          part.meta?.filament,
          part.meta?.material
        ].filter(Boolean).join(' ').toLowerCase();
        return tokens.every(tok => hay.includes(tok));
      });
  // Printable parts first, then reference hardware (preserving assembly order within each group)
  return matched.sort((a, b) => Number(Boolean(b.printable)) - Number(Boolean(a.printable)));
}

function computePartSearchFilter() {
  const allParts = assembly?.parts || [];
  if (partSearchIsolatedId && allParts.some(p => p.id === partSearchIsolatedId)) {
    const matches = getPartSearchMatches(partSearchQuery);
    return {
      isFiltering: true,
      matchedIds: new Set([partSearchIsolatedId]),
      forceShowIds: new Set([partSearchIsolatedId]),
      matches,
      visibleCount: 1
    };
  }
  partSearchIsolatedId = null;

  const trimmed = partSearchQuery.trim();
  if (!trimmed) {
    return {
      isFiltering: false,
      matchedIds: null,
      forceShowIds: null,
      matches: getPartSearchMatches(''),
      visibleCount: allParts.length
    };
  }

  const matches = getPartSearchMatches(trimmed);
  const matchedIds = new Set(matches.map(p => p.id));
  const showHw = Boolean(els.chkHardware?.checked);
  const hasPrintableMatch = matches.some(p => p.printable);
  // If user searches specifically for hardware (e.g. "624ZZ" or "bolt") while Ref Hardware is unchecked, reveal matched hardware!
  const forceShowIds = (!showHw && !hasPrintableMatch && matches.length > 0)
    ? new Set(matchedIds)
    : null;
  const visibleCount = matches.filter(p => p.printable || showHw || (forceShowIds && forceShowIds.has(p.id))).length;
  return {
    isFiltering: true,
    matchedIds,
    forceShowIds,
    matches,
    visibleCount
  };
}

function closePartSearchDropdown() {
  partSearchDropdownOpen = false;
  partSearchHighlightIdx = -1;
  if (els.partSearchDropdown) {
    els.partSearchDropdown.classList.add('hidden');
  }
}

function renderPartSearchDropdown() {
  if (!els.partSearchDropdown) return;
  if (!partSearchDropdownOpen) {
    els.partSearchDropdown.classList.add('hidden');
    return;
  }

  const filter = computePartSearchFilter();
  const st = getActiveDisplayState();
  const dd = els.partSearchDropdown;
  dd.innerHTML = '';

  // Header quick-action row when filtering or isolating
  if (filter.isFiltering) {
    const bar = document.createElement('div');
    bar.className = 'px-2.5 py-1.5 bg-slate-950/80 flex items-center justify-between gap-2 text-[10px] sticky top-0 z-10';

    const left = document.createElement('span');
    left.className = 'text-slate-400 truncate';
    left.textContent = partSearchIsolatedId
      ? 'Isolating 1 selected piece'
      : `${filter.matches.length} matching piece${filter.matches.length === 1 ? '' : 's'}`;

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1 shrink-0';

    if (partSearchIsolatedId && partSearchQuery.trim() && filter.matches.length > 1) {
      const btnAllMatches = document.createElement('button');
      btnAllMatches.type = 'button';
      btnAllMatches.className = 'px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/40 font-semibold transition';
      btnAllMatches.textContent = `Show all ${filter.matches.length}`;
      btnAllMatches.addEventListener('mousedown', (e) => {
        e.preventDefault();
        partSearchIsolatedId = null;
        els.inputPartSearch.value = partSearchQuery;
        applyPartSearchFilter();
      });
      actions.appendChild(btnAllMatches);
    }

    if (!partSearchIsolatedId && filter.matches.length > 1) {
      const btnSelectAll = document.createElement('button');
      btnSelectAll.type = 'button';
      btnSelectAll.title = 'Select all matching parts (ready for Custom Print Plate)';
      btnSelectAll.className = 'px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40 font-semibold transition';
      btnSelectAll.textContent = `Select All (${filter.matches.length})`;
      btnSelectAll.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const stCur = getActiveDisplayState();
        const matchIds = filter.matches
          .filter(p => !stCur.hiddenPartIds.has(p.id))
          .map(p => p.id);
        if (matchIds.length > 0) {
          selectedPartIds = matchIds;
          lastPickMeta = null;
          viewport.resetClickThrough();
          viewport.setSelectedParts(selectedPartIds);
          syncInspectFromSelection(selectedPartIds);
          updateSelectionInfoBanner();
          markPartsBomDirty();
          closePartSearchDropdown();
          showToast(`Selected ${matchIds.length} matching parts`);
        }
      });
      actions.appendChild(btnSelectAll);
    }

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold transition';
    btnClear.textContent = 'Show All';
    btnClear.addEventListener('mousedown', (e) => {
      e.preventDefault();
      clearPartSearch();
    });
    actions.appendChild(btnClear);

    bar.append(left, actions);
    dd.appendChild(bar);
  }

  if (filter.matches.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'px-3 py-3 text-[11px] text-slate-400 text-center';
    empty.textContent = `No parts matching "${partSearchQuery.trim()}"`;
    dd.appendChild(empty);
    dd.classList.remove('hidden');
    return;
  }

  if (partSearchHighlightIdx >= filter.matches.length) {
    partSearchHighlightIdx = filter.matches.length - 1;
  }

  const selectedSet = new Set(selectedPartIds);
  filter.matches.forEach((part, idx) => {
    const isIsolated = partSearchIsolatedId === part.id;
    const isSelected = selectedSet.has(part.id);
    const isHighlighted = idx === partSearchHighlightIdx;
    const isManuallyHidden = st.hiddenPartIds.has(part.id);

    const row = document.createElement('button');
    row.type = 'button';
    row.role = 'option';
    row.dataset.partId = part.id;
    row.title = 'Click to isolate • Shift/Ctrl+click to toggle in multi-selection';
    row.className = [
      'w-full text-left px-2.5 py-1.5 flex items-center gap-2 transition',
      isHighlighted
        ? 'bg-sky-500/25 text-white'
        : isIsolated || isSelected
          ? 'bg-sky-950/60 text-sky-100 hover:bg-sky-900/60'
          : 'text-slate-200 hover:bg-slate-800/80'
    ].join(' ');

    const dot = document.createElement('span');
    dot.className = 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/25';
    dot.style.backgroundColor = hexIntToCss(getResolvedPartColor(part));

    const textWrap = document.createElement('div');
    textWrap.className = 'min-w-0 flex-1';

    const title = document.createElement('div');
    title.className = 'text-[11px] font-medium truncate leading-tight';
    title.textContent = part.name;

    const sub = document.createElement('div');
    sub.className = 'text-[9px] font-mono text-slate-400 truncate leading-tight mt-0.5';
    sub.textContent = part.filename || part.id;

    textWrap.append(title, sub);
    row.append(dot, textWrap);

    if (isSelected) {
      const selTag = document.createElement('span');
      selTag.className = 'px-1 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 font-mono text-[8px] uppercase shrink-0';
      selTag.textContent = '✓';
      row.appendChild(selTag);
    }
    if (!part.printable) {
      const hwTag = document.createElement('span');
      hwTag.className = 'px-1 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 font-mono text-[8px] uppercase shrink-0';
      hwTag.textContent = 'HW';
      row.appendChild(hwTag);
    }
    if (isManuallyHidden) {
      const hidTag = document.createElement('span');
      hidTag.className = 'px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[8px] uppercase shrink-0';
      hidTag.textContent = 'Hidden';
      row.appendChild(hidTag);
    }

    row.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        togglePartInMultiSelection(part.id);
        renderPartSearchDropdown();
        return;
      }
      selectPartFromSearch(part.id);
    });

    dd.appendChild(row);
  });

  dd.classList.remove('hidden');

  if (partSearchHighlightIdx >= 0) {
    const activeRow = dd.querySelectorAll('button[role="option"]')[partSearchHighlightIdx];
    if (activeRow) activeRow.scrollIntoView({ block: 'nearest' });
  }
}

function syncPartSearchUI() {
  if (!els.inputPartSearch) return;
  const filter = computePartSearchFilter();
  const hasActive = filter.isFiltering;

  if (els.partSearchCount) {
    if (hasActive) {
      const total = assembly?.parts?.length || 0;
      els.partSearchCount.textContent = `${filter.visibleCount}/${total}`;
      els.partSearchCount.className = filter.visibleCount > 0
        ? 'absolute right-6 px-1 rounded bg-sky-500/20 text-sky-300 font-mono text-[9px] pointer-events-none'
        : 'absolute right-6 px-1 rounded bg-rose-500/20 text-rose-300 font-mono text-[9px] pointer-events-none';
    } else {
      els.partSearchCount.className = 'hidden absolute right-6 px-1 rounded bg-sky-500/20 text-sky-300 font-mono text-[9px] pointer-events-none';
    }
  }
  if (els.btnClearPartSearch) {
    els.btnClearPartSearch.classList.toggle('hidden', !hasActive);
  }
  if (els.btnTogglePartDropdown) {
    els.btnTogglePartDropdown.classList.toggle('hidden', hasActive);
  }
  els.inputPartSearch.classList.toggle('border-sky-500/70', hasActive);
  els.inputPartSearch.classList.toggle('border-slate-700', !hasActive);

  if (partSearchDropdownOpen) {
    renderPartSearchDropdown();
  }
}

function applyPartSearchFilter({ selectSingle = false } = {}) {
  const filter = computePartSearchFilter();
  if (currentMode === 'assembled' || currentMode === 'exploded') {
    viewport.setVisibilityState({
      searchMatchedIds: filter.matchedIds,
      searchForceShowIds: filter.forceShowIds
    });

    if (partSearchIsolatedId) {
      const p = getPartById(partSearchIsolatedId);
      if (p) {
        selectedPartIds = [p.id];
        if (p.printable) syncInspectFromSelection([p.id]);
        viewport.setSelectedParts(selectedPartIds, p.id);
        lastPickMeta = null;
        updateSelectionInfoBanner();
      }
    } else if (selectSingle && filter.matches.length === 1) {
      const p = filter.matches[0];
      selectedPartIds = [p.id];
      if (p.printable) syncInspectFromSelection([p.id]);
      viewport.setSelectedParts(selectedPartIds, p.id);
      lastPickMeta = null;
      updateSelectionInfoBanner();
    } else if (filter.matchedIds && selectedPartIds.some(id => !filter.matchedIds.has(id))) {
      selectedPartIds = selectedPartIds.filter(id => filter.matchedIds.has(id));
      viewport.setSelectedParts(selectedPartIds);
      lastPickMeta = null;
      updateSelectionInfoBanner();
    }
  }
  syncPartSearchUI();
}

function selectPartFromSearch(partId) {
  const part = getPartById(partId);
  if (!part) return;
  const st = getActiveDisplayState();
  if (st.hiddenPartIds.has(partId)) {
    unhidePart(partId);
  }
  partSearchIsolatedId = part.id;
  if (!partSearchQuery.trim()) {
    els.inputPartSearch.value = part.name;
  }
  closePartSearchDropdown();
  applyPartSearchFilter();
}

function clearPartSearch({ keepFocus = false } = {}) {
  partSearchQuery = '';
  partSearchIsolatedId = null;
  partSearchHighlightIdx = -1;
  if (els.inputPartSearch) {
    els.inputPartSearch.value = '';
    if (keepFocus) els.inputPartSearch.focus();
  }
  closePartSearchDropdown();
  if (currentMode === 'assembled' || currentMode === 'exploded') {
    viewport.setVisibilityState({ searchMatchedIds: null, searchForceShowIds: null });
  }
  syncPartSearchUI();
}

if (els.inputPartSearch) {
  els.inputPartSearch.addEventListener('focus', () => {
    partSearchDropdownOpen = true;
    partSearchHighlightIdx = -1;
    renderPartSearchDropdown();
  });

  els.inputPartSearch.addEventListener('input', () => {
    partSearchQuery = els.inputPartSearch.value;
    partSearchIsolatedId = null;
    partSearchDropdownOpen = true;
    partSearchHighlightIdx = -1;
    applyPartSearchFilter({ selectSingle: true });
  });

  els.inputPartSearch.addEventListener('keydown', (e) => {
    const filter = computePartSearchFilter();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      partSearchDropdownOpen = true;
      if (filter.matches.length > 0) {
        partSearchHighlightIdx = (partSearchHighlightIdx + 1) % filter.matches.length;
      }
      renderPartSearchDropdown();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      partSearchDropdownOpen = true;
      if (filter.matches.length > 0) {
        partSearchHighlightIdx = partSearchHighlightIdx <= 0
          ? filter.matches.length - 1
          : partSearchHighlightIdx - 1;
      }
      renderPartSearchDropdown();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (partSearchHighlightIdx >= 0 && filter.matches[partSearchHighlightIdx]) {
        selectPartFromSearch(filter.matches[partSearchHighlightIdx].id);
      } else if (filter.matches.length === 1) {
        selectPartFromSearch(filter.matches[0].id);
      } else {
        closePartSearchDropdown();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (partSearchDropdownOpen) {
        closePartSearchDropdown();
      } else if (partSearchQuery || partSearchIsolatedId) {
        clearPartSearch();
      } else {
        els.inputPartSearch.blur();
      }
    }
  });
}

if (els.btnClearPartSearch) {
  els.btnClearPartSearch.addEventListener('click', () => {
    clearPartSearch({ keepFocus: false });
  });
}

if (els.btnTogglePartDropdown) {
  els.btnTogglePartDropdown.addEventListener('click', (e) => {
    e.stopPropagation();
    partSearchDropdownOpen = !partSearchDropdownOpen;
    if (partSearchDropdownOpen) {
      els.inputPartSearch.focus();
      renderPartSearchDropdown();
    } else {
      closePartSearchDropdown();
    }
  });
}

document.addEventListener('pointerdown', (e) => {
  if (!partSearchDropdownOpen || !els.ctxPartSearch) return;
  if (!els.ctxPartSearch.contains(e.target)) {
    closePartSearchDropdown();
  }
});

window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const isTextField = tag === 'input' || tag === 'textarea' || tag === 'select';

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
    if (isTextField && document.activeElement?.type !== 'color' && document.activeElement?.type !== 'checkbox' && document.activeElement?.type !== 'range') {
      return;
    }
    const st = getActiveDisplayState();
    if (st.history.length > 0) {
      e.preventDefault();
      undoLastPartAction();
    }
    return;
  }

  if (isTextField) return;

  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
    if ((currentMode === 'assembled' || currentMode === 'exploded') && els.inputPartSearch) {
      e.preventDefault();
      els.inputPartSearch.focus();
      els.inputPartSearch.select();
    }
  } else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'h') {
    if ((currentMode === 'assembled' || currentMode === 'exploded') && selectedPartIds.length > 0) {
      e.preventDefault();
      hideParts(selectedPartIds);
    }
  } else if (e.key === 'Escape') {
    if (partSearchDropdownOpen) {
      e.preventDefault();
      closePartSearchDropdown();
    } else if (partSearchQuery || partSearchIsolatedId) {
      e.preventDefault();
      clearPartSearch();
    } else if (currentMode === 'part' && customPlateFocusIds.length > 0) {
      e.preventDefault();
      clearActiveSelection();
    } else if (
      (currentMode === 'assembled' || currentMode === 'exploded' || currentMode === 'bed' || (currentMode === 'guide' || currentMode === 'demo')) &&
      selectedPartIds.length > 0
    ) {
      e.preventDefault();
      clearActiveSelection();
    } else if (currentMode === 'gauge' && (selectedGaugePartIds.length > 0 || selectedKitSubPartIds.length > 0)) {
      e.preventDefault();
      clearActiveSelection();
    }
  }
});

els.sliderExplode.addEventListener('input', () => {
  const pct = parseInt(els.sliderExplode.value, 10) || 0;
  els.valExplode.textContent = `${pct}%`;
  viewport.setExplodeFactor(pct / 100);
});

els.btnBackToGauge.addEventListener('click', () => {
  if (returnToGuideStepIndex !== null && activeGuide) {
    guideStepIndex = Math.max(0, Math.min(activeGuide.steps.length - 1, returnToGuideStepIndex));
    returnToGuideStepIndex = null;
    setMode('guide', true);
    return;
  }
  if (returnToGaugeBoardIndex !== null) {
    activeGaugeBoardIndex = returnToGaugeBoardIndex;
    const gPart = assembly?.gauge?.parts?.[activeGaugeBoardIndex];
    selectedGaugePartId = gPart ? gPart.id : null;
    selectedGaugePartIds = gPart ? [gPart.id] : [];
  }
  returnToGaugeBoardIndex = null;
  updateGaugeControls();
  setMode('gauge', true);
});

function stepInspectPart(delta) {
  if (isCustomPlateActive()) return;
  const opts = els.selectInspectPart.options;
  if (!opts || opts.length === 0) return;
  const curIdx = Math.max(0, els.selectInspectPart.selectedIndex);
  const nextIdx = (curIdx + delta + opts.length) % opts.length;
  els.selectInspectPart.selectedIndex = nextIdx;
  setInspectSinglePart(els.selectInspectPart.value, { syncSelection: true });
  viewport.setSelectedPart(inspectPartId);
  renderCurrentView(true);
}

els.selectInspectPart.addEventListener('change', () => {
  setInspectSinglePart(els.selectInspectPart.value, { syncSelection: true });
  viewport.setSelectedPart(inspectPartId);
  renderCurrentView(true);
});

els.selectAddInspectPart?.addEventListener('change', () => {
  const chosenId = els.selectAddInspectPart.value;
  els.selectAddInspectPart.value = '';
  if (!chosenId) return;
  const part = getPartById(chosenId);
  if (!part) return;
  addPartToCustomPlate(chosenId, { incrementIfPresent: true, refit: true });
  const item = inspectPartItems.find(it => it.id === chosenId);
  const qtyText = item && item.qty > 1 ? ` (${item.qty}×)` : '';
  showToast(`Added "${part.name}"${qtyText} to custom plate (${getTotalInspectCopies()} pcs)`);
});

els.btnClearCustomPlate?.addEventListener('click', () => {
  const keepId = customPlateFocusIds[0] || inspectPartItems[0]?.id || assembly?.printableParts?.[0]?.id;
  setInspectSinglePart(keepId, { syncSelection: true });
  viewport.setSelectedPart(inspectPartId);
  markPartsBomDirty();
  renderCurrentView(true);
  showToast('Reset Part Inspector to single part');
});

els.selectInspectPart.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
    e.preventDefault();
    stepInspectPart(+1);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
    e.preventDefault();
    stepInspectPart(-1);
  }
});

window.addEventListener('keydown', (e) => {
  if (currentMode !== 'part' || isCustomPlateActive()) return;
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
    e.preventDefault();
    stepInspectPart(+1);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
    e.preventDefault();
    stepInspectPart(-1);
  }
});

function downloadInspectOrCustomPlateStl() {
  if (!activeProject || !assembly) return;
  const prefix = activeProject.exportConfig?.stlHeaderPrefix || activeProject.shortName;
  const specMesh = embedSpecTagInStl ? getActiveSpecTagPart()?.mesh : null;

  if (isCustomPlateActive()) {
    recomputeCustomPlate();
    if (!activeCustomPlate || activeCustomPlate.partCount === 0) return;
    const totalCopies = getTotalInspectCopies();
    const singleUnique = inspectPartItems.length === 1 ? getPartById(inspectPartItems[0].id) : null;
    const res = exportPackedPlateStl(activeCustomPlate, {
      stlHeader: buildExportStlHeader(
        prefix,
        `Custom Plate (${totalCopies} pcs)`,
        activeProject,
        stateParams
      ),
      buildFilename: (bb) => {
        const sizeTag = `${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm`;
        const base = singleUnique
          ? `${(singleUnique.filename || singleUnique.id).replace(/\.stl$/i, '')}_${totalCopies}x_plate_${sizeTag}.stl`
          : `${activeProject.id}_custom_plate_${totalCopies}pcs_${sizeTag}.stl`;
        return decorateFilename(base, activeProject, stateParams);
      },
      specTagMesh: specMesh
    });
    const fitNote = res.fitsBed ? '' : ' — exceeds configured bed';
    showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${res.count} pcs, ${(res.bytes / 1024).toFixed(0)} KB${fitNote})`);
    return;
  }

  const part = assembly.parts.find(p => p.id === inspectPartId);
  if (!part) return;
  const res = exportSinglePartStl(part, prefix, {
    filenameOverride: decorateFilename(part.filename || `${part.id}.stl`, activeProject, stateParams),
    headerOverride: buildExportStlHeader(prefix, part.name, activeProject, stateParams),
    specTagMesh: specMesh
  });
  showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${(res.bytes / 1024).toFixed(1)} KB)`);
}

els.btnDownloadInspectStl.addEventListener('click', downloadInspectOrCustomPlateStl);

// Right Sidebar Tabs
function setRightSidebarTab(tab, { syncMode = true } = {}) {
  const hasGuide = Boolean(activeProject && typeof activeProject.buildAssemblyGuide === 'function');
  const hasDemo = Boolean(activeProject && typeof activeProject.buildUsageDemo === 'function');
  const nextTab = (tab === 'guide' && !hasGuide) || (tab === 'demo' && !hasDemo) ? 'design' : tab;
  activeRightTab = nextTab;

  els.panelDesign.classList.toggle('hidden', nextTab !== 'design');
  els.panelParts.classList.toggle('hidden', nextTab !== 'parts');
  els.panelGuide.classList.toggle('hidden', nextTab !== 'guide' && nextTab !== 'demo');

  els.stabDesign.className = nextTab === 'design'
    ? 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg bg-sky-600 text-white whitespace-nowrap truncate transition'
    : 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg text-slate-400 hover:text-slate-200 whitespace-nowrap truncate transition';
  els.stabParts.className = nextTab === 'parts'
    ? 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg bg-sky-600 text-white whitespace-nowrap truncate transition'
    : 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg text-slate-400 hover:text-slate-200 whitespace-nowrap truncate transition';
  els.stabGuide.className = nextTab === 'guide'
    ? 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg bg-emerald-600 text-white whitespace-nowrap truncate transition'
    : 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg text-emerald-300/90 hover:text-white whitespace-nowrap truncate transition';
  if (!hasGuide) els.stabGuide.classList.add('hidden');
  if (els.stabDemo) {
    els.stabDemo.className = nextTab === 'demo'
      ? 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg bg-cyan-600 text-white whitespace-nowrap truncate transition'
      : 'flex-1 min-w-0 px-1.5 py-1.5 text-[11px] font-semibold rounded-lg text-cyan-300/90 hover:text-white whitespace-nowrap truncate transition';
    if (!hasDemo) els.stabDemo.classList.add('hidden');
  }

  if (nextTab === 'parts' && partsBomDirty) {
    updatePartsAndBomPanel();
  }
  if (nextTab === 'guide' || nextTab === 'demo') {
    if (syncMode && currentMode !== nextTab) {
      setMode(nextTab, true);
    } else {
      switchTourKind(nextTab === 'demo' ? 'demo' : 'build');
      renderGuidePanel();
    }
  }
}

els.stabDesign.addEventListener('click', () => setRightSidebarTab('design'));
els.stabParts.addEventListener('click', () => setRightSidebarTab('parts'));
els.stabGuide.addEventListener('click', () => setRightSidebarTab('guide'));
els.stabDemo?.addEventListener('click', () => setRightSidebarTab('demo'));
els.btnOpenDemoFromBom?.addEventListener('click', () => setMode('demo', true));
els.btnOpenGuideFromBom?.addEventListener('click', () => setMode('guide', true));

// =========================================================================
// Interactive 3D Build Guide Controller
// =========================================================================
function isTourMode(mode) {
  return mode === 'guide' || mode === 'demo';
}

function tourProgressKey(projectId, kind = activeGuideKind) {
  // Build-guide progress keeps its legacy plain-projectId key; demo gets its own.
  return kind === 'demo' ? `${projectId}::demo` : projectId;
}

function getGuideProgress(projectId = activeProject?.id, kind = activeGuideKind) {
  if (!projectId) return { stepIndex: 0, completedStepIds: [], checkedSubsteps: {} };
  const key = tourProgressKey(projectId, kind);
  let entry = guideProgressStore[key];
  if (!entry || typeof entry !== 'object') {
    entry = { stepIndex: 0, completedStepIds: [], checkedSubsteps: {} };
    guideProgressStore[key] = entry;
  }
  if (!Array.isArray(entry.completedStepIds)) entry.completedStepIds = [];
  if (!entry.checkedSubsteps || typeof entry.checkedSubsteps !== 'object') entry.checkedSubsteps = {};
  return entry;
}

function persistGuideProgress() {
  saveGuideProgressStore(guideProgressStore);
}

function tourBuilderFor(kind) {
  if (kind === 'demo') return typeof activeProject?.buildUsageDemo === 'function' ? activeProject.buildUsageDemo : null;
  return typeof activeProject?.buildAssemblyGuide === 'function' ? activeProject.buildAssemblyGuide : null;
}

function rebuildActiveGuide() {
  const builder = tourBuilderFor(activeGuideKind);
  if (!activeProject || !assembly || !builder) {
    activeGuide = null;
    return;
  }
  activeGuide = builder(assembly);
  if (guideStepIndex >= activeGuide.steps.length) {
    guideStepIndex = Math.max(0, activeGuide.steps.length - 1);
  }
  tourStepIndices[activeGuideKind] = guideStepIndex;
}

// Switch the active tour kind, preserving each tour's own step position.
function switchTourKind(kind) {
  if (kind === activeGuideKind && activeGuide) return;
  tourStepIndices[activeGuideKind] = guideStepIndex;
  activeGuideKind = kind;
  // A demo is a story: always start at the beginning. Build Guide resumes.
  guideStepIndex = kind === 'demo' ? 0 : (tourStepIndices[kind] || 0);
  activeGuide = null;
  rebuildActiveGuide();
}

function getTourCompletionToast() {
  return activeGuide?.completionToast || 'All steps complete — happy stained glass cutting!';
}

function getActiveGuideStep() {
  if (!activeGuide || !activeGuide.steps || activeGuide.steps.length === 0) return null;
  const idx = Math.max(0, Math.min(activeGuide.steps.length - 1, guideStepIndex));
  return activeGuide.steps[idx];
}

function updateGuideStatusPill(st) {
  if (!els.guideStatusPill || !isTourMode(currentMode)) return;
  els.guideStatusPill.classList.remove('hidden');

  const phase = st?.phase || 'idle';
  const pct = Math.round(Math.max(0, Math.min(1, st?.progress ?? (guideProgressPct / 100))) * 100);

  if (phase === 'rotating') {
    els.guideStatusPill.className = 'pointer-events-auto bg-sky-950/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-sky-500/50 shadow-lg max-w-[min(32rem,100%)] text-[11px]';
    els.guideStatusDot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-pulse shrink-0';
    els.guideStatusText.className = 'font-semibold text-sky-100 truncate';
    els.guideStatusText.textContent = st.onlyPartIds?.length === 1
      ? '⟳ Rotating camera to frame part…'
      : '⟳ Rotating camera to frame step…';
    els.guideStatusBarTrack.classList.add('hidden');
  } else if (phase === 'pausing') {
    const rem = Math.max(0, Number(st.pauseRemaining) || 0);
    const dur = Math.max(0.1, Number(st.pauseDuration) || 0.5);
    const barPct = Math.max(0, Math.min(100, (rem / dur) * 100));
    els.guideStatusPill.className = 'pointer-events-auto bg-amber-950/92 backdrop-blur-md px-3 py-1.5 rounded-xl border border-amber-500/55 shadow-lg max-w-[min(32rem,100%)] text-[11px]';
    els.guideStatusDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0';
    els.guideStatusText.className = 'font-semibold text-amber-100 truncate tabular-nums';
    els.guideStatusText.textContent = `⏸ Pausing — animation starts in ${rem.toFixed(1)}s…`;
    els.guideStatusBarTrack.classList.remove('hidden');
    els.guideStatusBar.className = 'h-full bg-amber-400 transition-[width] duration-75';
    els.guideStatusBar.style.width = `${barPct.toFixed(1)}%`;
  } else if (phase === 'animating') {
    els.guideStatusPill.className = 'pointer-events-auto bg-emerald-950/92 backdrop-blur-md px-3 py-1.5 rounded-xl border border-emerald-500/55 shadow-lg max-w-[min(32rem,100%)] text-[11px]';
    els.guideStatusDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0';
    els.guideStatusText.className = 'font-semibold text-emerald-100 truncate tabular-nums';
    const label = st.activeClipLabel ? `Installing: ${st.activeClipLabel}` : 'Installing parts…';
    els.guideStatusText.textContent = `▶ ${label} (${pct}%)`;
    els.guideStatusBarTrack.classList.remove('hidden');
    els.guideStatusBar.className = 'h-full bg-emerald-400 transition-[width] duration-75';
    els.guideStatusBar.style.width = `${pct}%`;
  } else if (phase === 'done') {
    els.guideStatusPill.className = 'pointer-events-auto bg-slate-900/88 backdrop-blur-md px-3 py-1.5 rounded-xl border border-emerald-500/40 shadow-lg max-w-[min(32rem,100%)] text-[11px]';
    els.guideStatusDot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
    els.guideStatusText.className = 'font-semibold text-emerald-200 truncate';
    els.guideStatusText.textContent = '✓ Seated (100%) — Press Replay or ▶ on any part to re-animate';
    els.guideStatusBarTrack.classList.add('hidden');
  } else {
    els.guideStatusPill.className = 'pointer-events-auto bg-slate-900/88 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/70 shadow-lg max-w-[min(32rem,100%)] text-[11px]';
    els.guideStatusDot.className = 'w-2 h-2 rounded-full bg-sky-400 shrink-0';
    els.guideStatusText.className = 'font-semibold text-slate-200 truncate tabular-nums';
    els.guideStatusText.textContent = `↔ Animation scrubbed to ${pct}%`;
    els.guideStatusBarTrack.classList.add('hidden');
  }

  // Highlight active animating part rows in the right sidebar without rebuilding DOM
  const activeSet = new Set(st?.activePartIds || []);
  els.guideStepContent?.querySelectorAll('[data-guide-part-ids]').forEach(row => {
    const ids = (row.dataset.guidePartIds || '').split(',').filter(Boolean);
    const isMovingNow = phase === 'animating' && ids.some(id => activeSet.has(id));
    row.classList.toggle('ring-1', isMovingNow);
    row.classList.toggle('ring-amber-400/80', isMovingNow);
    row.classList.toggle('bg-amber-950/35', isMovingNow);
  });
}

function playCurrentStepSequence({ rotateCamera = true } = {}) {
  const step = getActiveGuideStep();
  if (!step || !isTourMode(currentMode)) return;
  const baseCtx = guideShowFullContext ? step.fullContextIds : step.contextIds;
  const highlightIds = new Set(step.highlightIds || step.activeIds);
  const visibleIds = new Set([...baseCtx, ...step.activeIds, ...highlightIds]);
  const focusIds = (Array.isArray(step.focusIds) && step.focusIds.length > 0)
    ? new Set(step.focusIds)
    : (step.cameraFocus === 'active'
      ? (highlightIds.size > 0 ? highlightIds : visibleIds)
      : visibleIds);

  guideProgressPct = 0;
  if (els.sliderGuideApproach) els.sliderGuideApproach.value = '0';
  if (els.valGuideApproach) els.valGuideApproach.textContent = '0%';

  viewport.playGuideSequence({
    pauseDuration: 0.5,
    animDuration: step.animDuration || 1.65,
    cameraDuration: 0.85,
    focusPartIds: focusIds,
    cameraDir: step.cameraDir || [0.92, 0.72, 1.15],
    onlyPartIds: null,
    rotateCamera,
    ensureVisibleRotation: true,
    margin: 1.24,
    minDist: 92
  });
}

function playSingleGuideParts(partIds) {
  const step = getActiveGuideStep();
  if (!step || !isTourMode(currentMode)) return;
  const validIds = (Array.isArray(partIds) ? partIds : [partIds]).filter(Boolean);
  if (validIds.length === 0) return;

  viewport.setHoveredParts([]);
  guideProgressPct = 0;
  if (els.sliderGuideApproach) els.sliderGuideApproach.value = '0';
  if (els.valGuideApproach) els.valGuideApproach.textContent = '0%';

  const animDuration = validIds.length === 1
    ? 1.25
    : Number(Math.min(3.4, 0.95 + validIds.length * 0.28).toFixed(2));

  viewport.playGuideSequence({
    pauseDuration: 0.5,
    animDuration,
    cameraDuration: 0.82,
    focusPartIds: new Set(validIds),
    cameraDir: step.cameraDir || [0.92, 0.72, 1.15],
    onlyPartIds: validIds,
    rotateCamera: true,
    ensureVisibleRotation: true,
    margin: 1.38,
    minDist: 86
  });
}

function goToGuideStep(nextIdx, { playAnim = true, animateCam = true } = {}) {
  if (!activeGuide || !activeGuide.steps.length) return;
  const clamped = Math.max(0, Math.min(activeGuide.steps.length - 1, nextIdx));
  guideStepIndex = clamped;
  const prog = getGuideProgress();
  prog.stepIndex = clamped;
  persistGuideProgress();

  selectedPartIds = [];
  viewport.setHoveredParts([]);
  viewport.setSelectedParts([]);
  lastPickMeta = null;
  updateSelectionInfoBanner();

  const step = getActiveGuideStep();
  if (!step?.spinDemo) {
    guideSpinActive = false;
  }
  guideProgressPct = playAnim ? 0 : 100;
  renderGuidePanel();

  if (isTourMode(currentMode)) {
    renderCurrentView(true, {
      animateGuideCamera: animateCam,
      skipGuideCameraFit: playAnim
    });
    if (playAnim) {
      playCurrentStepSequence({ rotateCamera: animateCam });
    }
  } else {
    setMode(activeGuideKind === 'demo' ? 'demo' : 'guide', true);
  }

  // Smoothly scroll the guide panel back to top so the user sees the new step header immediately
  if (els.panelGuide) {
    els.panelGuide.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function toggleGuideStepCompleted(stepId, forceState = null) {
  const prog = getGuideProgress();
  const set = new Set(prog.completedStepIds);
  const nextDone = forceState !== null ? Boolean(forceState) : !set.has(stepId);
  if (nextDone) set.add(stepId);
  else set.delete(stepId);
  prog.completedStepIds = Array.from(set);
  persistGuideProgress();
  renderGuidePanel();
}

function toggleGuideSubstep(stepId, subIdx) {
  const prog = getGuideProgress();
  const list = new Set(Array.isArray(prog.checkedSubsteps[stepId]) ? prog.checkedSubsteps[stepId] : []);
  if (list.has(subIdx)) list.delete(subIdx);
  else list.add(subIdx);
  prog.checkedSubsteps[stepId] = Array.from(list);
  persistGuideProgress();
  renderGuidePanel();
}

function extractShortCode(part) {
  const fn = part?.filename || '';
  const m = fn.match(/^(\d+[a-z]?)/i);
  return m ? m[1] : '';
}

function groupGuidePrintableParts(partIds) {
  const byId = new Map((assembly?.parts || []).map(p => [p.id, p]));
  const printableParts = partIds.map(id => byId.get(id)).filter(p => p && p.printable);

  // Smart sibling grouping (keeps Step 8 / Step 10 compact & clean while preserving per-part 3D highlight!)
  const GROUP_RULES = [
    { match: /^belt_idler_p\d+$/, key: 'grp_idlers', label: 'Smooth C-Belt Idlers (P1–P8)', code: '09a–h' },
    { match: /^idler_bushing_\d+$/, key: 'grp_bushings', label: 'Stepped Idler Bushings (P1–P8)', code: '10a' },
    { match: /^idler_spacer_\d+$/, key: 'grp_ispacers', label: 'Right Idler Standoffs (P1–P8)', code: '10' },
    { match: /^idler_cap_washer_\d+$/, key: 'grp_icaps', label: 'Left Idler Bridge Spacers (P1–P8)', code: '10b' },
    { match: /^idler_left_spacer_\d+$/, key: 'grp_ilspacers', label: 'Left Idler Bridge Spacers (P1–P8)', code: '10b' },
    { match: /^vguide_roller_\d+$/, key: 'grp_vguides', label: 'TPU V-Groove Guard Rollers (G1–G4)', code: '17a–d' },
    { match: /^vguide_spacer_\d+$/, key: 'grp_vsp_r', label: 'Right V-Guide Sleeves (G1–G4)', code: '18a–d' },
    { match: /^vguide_left_spacer_\d+$/, key: 'grp_vsp_l', label: 'Left V-Guide Sleeves (G1–G4)', code: '18e–h' },
    { match: /^anti_slip_foot_\d+$/, key: 'grp_feet', label: 'Snap-In TPU Anti-Slip Feet', code: '20' },
    { match: /^front_leg_tpu_cap_\d+$/, key: 'grp_leg_caps', label: 'TPU Leg Vibration Cushion Caps', code: '20c' },
    { match: /^dock_foot_/, key: 'grp_dock_feet', label: 'Slide-In TPU Dock Feet', code: '20b' },
    { match: /^motor_mount_washer_/, key: 'grp_mot_washers', label: 'Motor Mount Standoff Washers', code: '11c' }
  ];

  const grouped = [];
  const groupBuckets = new Map();

  for (const part of printableParts) {
    const rule = GROUP_RULES.find(r => r.match.test(part.id));
    if (rule) {
      let bucket = groupBuckets.get(rule.key);
      if (!bucket) {
        bucket = {
          isGroup: true,
          code: rule.code,
          label: rule.label,
          material: part.meta?.material || '',
          filament: part.meta?.filament || '',
          color: getResolvedPartColor(part),
          parts: [],
          ids: []
        };
        groupBuckets.set(rule.key, bucket);
        grouped.push(bucket);
      }
      bucket.parts.push(part);
      bucket.ids.push(part.id);
    } else {
      grouped.push({
        isGroup: false,
        code: extractShortCode(part),
        label: part.name,
        material: part.meta?.material || '',
        filament: part.meta?.filament || '',
        color: getResolvedPartColor(part),
        parts: [part],
        ids: [part.id]
      });
    }
  }
  return grouped;
}

function updateGuideToolbarAndBottomBar(step) {
  if (!activeGuide || !step) return;
  const total = activeGuide.steps.length;
  const prog = getGuideProgress();
  const completedSet = new Set(prog.completedStepIds);
  const isFirst = step.index === 0;
  const isLast = step.index === total - 1;
  const isDone = completedSet.has(step.id);

  els.guideStepPill.textContent = `Step ${step.number}/${total}`;
  els.btnGuidePrevTop.disabled = isFirst;
  els.btnGuideNextTop.disabled = isLast;
  els.sliderGuideApproach.value = String(guideProgressPct);
  els.valGuideApproach.textContent = `${guideProgressPct}%`;
  els.chkGuideGhost.checked = step.ghostPrior !== undefined ? step.ghostPrior : guideGhostPrior;
  els.wrapGuideFullCtx.classList.toggle('hidden', !step.hasIsolatedContext);
  els.chkGuideFullCtx.checked = guideShowFullContext;

  els.btnGuideSpin.classList.toggle('hidden', !step.spinDemo);
  els.guideSpinDot.className = guideSpinActive
    ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse'
    : 'w-1.5 h-1.5 rounded-full bg-slate-500';
  els.guideSpinLabel.textContent = guideSpinActive ? 'Spinning' : 'Spin Test';

  // Bottom scrubber bar
  els.guideBarBadge.textContent = `${step.number} / ${total}`;
  els.guideBarTitle.textContent = step.title;
  els.guideBarSub.textContent = step.subassemblyLabel || step.phaseShort;
  els.btnGuidePrevBar.disabled = isFirst;
  if (isLast) {
    els.btnGuideDoneNextBar.textContent = isDone
      ? (activeGuideKind === 'demo' ? '✓ Demo Complete!' : '✓ Build Complete!')
      : (activeGuideKind === 'demo' ? '✓ Finish Demo!' : '✓ Finish Build!');
  } else {
    els.btnGuideDoneNextBar.textContent = isDone ? 'Next Step ▶' : (activeGuideKind === 'demo' ? '✓ Next ▶' : '✓ Done & Next ▶');
  }

  // Timeline dots grouped subtly by phase (compact for 57 granular steps + auto-centered active pill)
  els.guideTimelineDots.innerHTML = '';
  let lastPhase = null;
  let activeDotEl = null;
  activeGuide.steps.forEach((st, idx) => {
    if (lastPhase !== null && st.phaseId !== lastPhase) {
      const sep = document.createElement('span');
      sep.className = 'w-px h-3 bg-slate-700/90 mx-0.5 shrink-0';
      els.guideTimelineDots.appendChild(sep);
    }
    lastPhase = st.phaseId;

    const dotBtn = document.createElement('button');
    dotBtn.type = 'button';
    dotBtn.title = `Step ${st.number}: ${st.title}${completedSet.has(st.id) ? ' (Done)' : ''}`;
    const isCur = idx === step.index;
    const stDone = completedSet.has(st.id);
    dotBtn.className = isCur
      ? 'h-3 px-2 rounded-full bg-emerald-400 text-slate-950 font-mono text-[9px] font-bold flex items-center justify-center shrink-0 ring-2 ring-emerald-300/60 transition'
      : stDone
        ? 'w-2 h-2 rounded-full bg-emerald-600/85 hover:bg-emerald-400 shrink-0 transition'
        : 'w-2 h-2 rounded-full bg-slate-700 hover:bg-slate-500 shrink-0 transition';
    if (isCur) {
      dotBtn.textContent = String(st.number);
      activeDotEl = dotBtn;
    }
    dotBtn.addEventListener('click', () => goToGuideStep(idx));
    els.guideTimelineDots.appendChild(dotBtn);
  });
  if (activeDotEl) {
    activeDotEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

function renderGuidePanel() {
  if (!activeGuide || !activeGuide.steps.length) {
    els.guideStepContent.innerHTML = '';
    return;
  }

  const step = getActiveGuideStep();
  const total = activeGuide.steps.length;
  const prog = getGuideProgress();
  const completedSet = new Set(prog.completedStepIds);
  const doneCount = activeGuide.steps.filter(s => completedSet.has(s.id)).length;
  const pct = Math.round((doneCount / Math.max(1, total)) * 100);

  updateGuideToolbarAndBottomBar(step);

  // Progress bar & phase pills
  if (els.guideProgressHeading) {
    els.guideProgressHeading.textContent = activeGuideKind === 'demo' ? 'Usage Demo Progress' : 'Assembly Progress';
  }
  els.guideProgressText.textContent = `${doneCount} / ${total} steps completed (${pct}%)`;
  els.guideProgressBar.style.width = `${pct}%`;
  els.btnGuideToggleOutline.textContent = guideOutlineOpen ? 'All Steps ▴' : 'All Steps ▾';

  els.guidePhasePills.innerHTML = '';
  activeGuide.phases.forEach(ph => {
    const isActivePhase = ph.id === step.phaseId;
    const phaseSteps = activeGuide.steps.filter(s => s.phaseId === ph.id);
    const phaseDone = phaseSteps.length > 0 && phaseSteps.every(s => completedSet.has(s.id));
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.title = `${ph.title} (${ph.count} steps)`;
    pill.className = isActivePhase
      ? 'px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-semibold transition'
      : phaseDone
        ? 'px-2 py-0.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-500/40 text-[10px] font-medium transition'
        : 'px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 text-[10px] font-medium transition';
    pill.textContent = `${phaseDone ? '✓ ' : ''}${ph.short}`;
    pill.addEventListener('click', () => goToGuideStep(ph.firstStepIndex));
    els.guidePhasePills.appendChild(pill);
  });

  // Collapsible All-Steps Outline Drawer
  els.guideOutlineDrawer.classList.toggle('hidden', !guideOutlineOpen);
  if (guideOutlineOpen) {
    els.guideOutlineDrawer.innerHTML = '';
    let prevPhaseId = null;
    activeGuide.steps.forEach((st, idx) => {
      if (st.phaseId !== prevPhaseId) {
        prevPhaseId = st.phaseId;
        const pHdr = document.createElement('div');
        pHdr.className = 'px-1.5 pt-1.5 pb-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-400/90';
        pHdr.textContent = st.phaseTitle;
        els.guideOutlineDrawer.appendChild(pHdr);
      }
      const isCur = idx === step.index;
      const isStDone = completedSet.has(st.id);
      const row = document.createElement('div');
      row.className = isCur
        ? 'flex items-center gap-2 px-2 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/45 text-white cursor-pointer'
        : 'flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-800/80 text-slate-300 cursor-pointer transition';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = isStDone;
      chk.title = isStDone ? 'Mark step incomplete' : 'Mark step complete';
      chk.className = 'rounded bg-slate-800 border-slate-600 text-emerald-500 shrink-0 cursor-pointer';
      chk.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleGuideStepCompleted(st.id, chk.checked);
      });

      const num = document.createElement('span');
      num.className = 'font-mono text-[10px] text-slate-400 w-5 shrink-0';
      num.textContent = `${st.number}.`;

      const lbl = document.createElement('span');
      lbl.className = `text-[11px] truncate flex-1 ${isStDone && !isCur ? 'line-through text-slate-500' : ''}`;
      lbl.textContent = st.title;

      row.append(chk, num, lbl);
      row.addEventListener('click', () => goToGuideStep(idx));
      els.guideOutlineDrawer.appendChild(row);
    });
  }

  // Active Step Card
  const root = els.guideStepContent;
  root.innerHTML = '';

  const isStepDone = completedSet.has(step.id);

  // 1. Step Header
  const headerCard = document.createElement('section');
  headerCard.className = 'bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2';

  const topMeta = document.createElement('div');
  topMeta.className = 'flex items-center justify-between gap-2';

  const badges = document.createElement('div');
  badges.className = 'flex items-center gap-1.5 flex-wrap';

  const stepTag = document.createElement('span');
  stepTag.className = 'px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono text-[10px] font-bold';
  stepTag.textContent = `STEP ${step.number} OF ${total}`;

  const subTag = document.createElement('span');
  subTag.className = 'px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-medium';
  subTag.textContent = step.subassemblyLabel;

  badges.append(stepTag, subTag);

  const doneToggle = document.createElement('button');
  doneToggle.type = 'button';
  doneToggle.className = isStepDone
    ? 'px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold transition shrink-0'
    : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-emerald-600/30 text-slate-300 hover:text-emerald-200 border border-slate-700 hover:border-emerald-500/50 text-[10px] font-semibold transition shrink-0';
  doneToggle.textContent = isStepDone ? '✓ Done' : 'Mark Done';
  doneToggle.addEventListener('click', () => toggleGuideStepCompleted(step.id));

  topMeta.append(badges, doneToggle);

  const h2 = document.createElement('h2');
  h2.className = 'text-sm font-bold text-white leading-snug';
  h2.textContent = step.title;

  const summary = document.createElement('p');
  summary.className = 'text-[11px] text-slate-400 leading-relaxed';
  summary.textContent = step.summary;

  headerCard.append(topMeta, h2, summary);
  root.appendChild(headerCard);

  // 2. Optional Callout Banner (Danger / Warning / Tip)
  if (step.callout) {
    const toneMap = {
      danger: 'bg-rose-950/75 border-rose-500/55 text-rose-100',
      warning: 'bg-amber-950/70 border-amber-500/50 text-amber-100',
      tip: 'bg-sky-950/65 border-sky-500/40 text-sky-100'
    };
    const titleToneMap = {
      danger: 'text-rose-300',
      warning: 'text-amber-300',
      tip: 'text-sky-300'
    };
    const iconMap = { danger: '⚠', warning: '!', tip: '★' };
    const t = step.callout.tone || 'tip';

    const box = document.createElement('section');
    box.className = `rounded-xl border p-2.5 space-y-1 ${toneMap[t] || toneMap.tip}`;
    const cTitle = document.createElement('div');
    cTitle.className = `text-[11px] font-bold flex items-center gap-1.5 ${titleToneMap[t] || titleToneMap.tip}`;
    cTitle.textContent = `${iconMap[t] || '•'} ${step.callout.title}`;
    const cBody = document.createElement('p');
    cBody.className = 'text-[11px] leading-snug opacity-95';
    cBody.textContent = step.callout.text;
    box.append(cTitle, cBody);
    root.appendChild(box);
  }

  // 3. 3D-Printed Parts Needed This Step — Broken Down Part-by-Part with Individual ▶ Animations!
  const stepClipIds = new Set((step.clips || []).map(c => c.partId));
  const activeSetForStep = new Set(step.activeIds);
  const marriedOnlyIds = (step.highlightIds || []).filter(id => !activeSetForStep.has(id));
  const isPureMarriageStep = step.activeIds.length === 0 && marriedOnlyIds.length > 0;
  const displayPrintedSourceIds = isPureMarriageStep ? marriedOnlyIds : step.activeIds;
  const printedGroups = groupGuidePrintableParts(displayPrintedSourceIds);

  // When a step marries a pre-built sub-assembly (e.g. C-frame drop-in, PSU/PWM dock slide, PSU cover close),
  // show a dedicated banner button to animate the whole sub-assembly marriage cleanly!
  if (marriedOnlyIds.length > 0 && !isPureMarriageStep) {
    const marryAnimIds = marriedOnlyIds.filter(id => stepClipIds.has(id));
    if (marryAnimIds.length > 0) {
      const mCard = document.createElement('section');
      mCard.dataset.guidePartIds = marryAnimIds.join(',');
      mCard.className = 'bg-sky-950/55 border border-sky-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 transition';

      const mLeft = document.createElement('div');
      mLeft.className = 'min-w-0';
      const mTitle = document.createElement('div');
      mTitle.className = 'text-[10px] font-bold uppercase tracking-wider text-sky-300';
      mTitle.textContent = 'Sub-Assembly Installed This Step';
      const mSub = document.createElement('div');
      mSub.className = 'text-[11px] text-slate-200 truncate mt-0.5';
      mSub.textContent = `${marryAnimIds.length} pre-assembled parts move together`;
      mLeft.append(mTitle, mSub);

      const mPlayBtn = document.createElement('button');
      mPlayBtn.type = 'button';
      mPlayBtn.title = 'Rotate camera, pause 0.5s, and animate this entire sub-assembly into place';
      mPlayBtn.className = 'px-2 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-500/50 text-emerald-100 border border-emerald-500/50 text-[10px] font-bold shrink-0 transition';
      mPlayBtn.textContent = '▶ Animate Unit';
      mPlayBtn.addEventListener('click', () => playSingleGuideParts(marryAnimIds));

      mCard.addEventListener('mouseenter', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts(marryAnimIds);
      });
      mCard.addEventListener('mouseleave', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
      });

      mCard.append(mLeft, mPlayBtn);
      root.appendChild(mCard);
    }
  }

  if (printedGroups.length > 0) {
    const sec = document.createElement('section');
    sec.className = 'bg-slate-950/65 border border-slate-800 rounded-xl p-2.5 space-y-2';

    const hdr = document.createElement('div');
    hdr.className = 'flex items-center justify-between gap-2';
    const hdrTitle = document.createElement('span');
    hdrTitle.className = 'text-[10px] font-bold uppercase tracking-wider text-cyan-400';
    hdrTitle.textContent = isPureMarriageStep
      ? 'Sub-Assembly Installed (Click ▶ to Animate)'
      : '3D-Printed Parts (▶ Animate Each Part)';
    const countSpan = document.createElement('span');
    const totalPrintedCount = printedGroups.reduce((sum, g) => sum + g.parts.length, 0);
    countSpan.className = 'text-[10px] font-mono text-slate-400 shrink-0';
    countSpan.textContent = `${totalPrintedCount} pc${totalPrintedCount === 1 ? '' : 's'}`;
    hdr.append(hdrTitle, countSpan);

    const list = document.createElement('div');
    list.className = 'space-y-1.5';

    const buildSinglePrintedRow = (part, { compact = false } = {}) => {
      const code = extractShortCode(part);
      const canAnim = stepClipIds.has(part.id);
      const row = document.createElement('div');
      row.dataset.guidePartIds = part.id;
      row.className = compact
        ? 'flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-slate-950/85 hover:bg-slate-800/90 border border-slate-800/80 hover:border-amber-400/50 transition cursor-pointer'
        : 'flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800/95 border border-slate-800 hover:border-amber-400/50 transition cursor-pointer';

      const left = document.createElement('div');
      left.className = 'flex items-center gap-2 min-w-0 flex-1';

      const dot = document.createElement('span');
      dot.className = compact
        ? 'w-2 h-2 rounded-full shrink-0 border border-white/25'
        : 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/25';
      dot.style.backgroundColor = hexIntToCss(getResolvedPartColor(part));

      const textCol = document.createElement('div');
      textCol.className = 'min-w-0 flex-1';

      const titleLine = document.createElement('div');
      titleLine.className = compact
        ? 'flex items-center gap-1.5 text-[10px] font-medium text-slate-200'
        : 'flex items-center gap-1.5 text-[11px] font-semibold text-slate-100';
      if (code) {
        const codeBadge = document.createElement('span');
        codeBadge.className = 'px-1 rounded bg-slate-800 text-sky-300 border border-slate-700 font-mono text-[9px] shrink-0';
        codeBadge.textContent = code;
        titleLine.appendChild(codeBadge);
      }
      const nameSpan = document.createElement('span');
      nameSpan.className = 'truncate';
      nameSpan.textContent = part.name;
      nameSpan.title = part.name;
      titleLine.appendChild(nameSpan);

      textCol.appendChild(titleLine);
      if (!compact) {
        const subLine = document.createElement('div');
        subLine.className = 'text-[9px] text-slate-400 truncate mt-0.5';
        subLine.textContent = part.meta?.filament || part.meta?.material || '3D-Printed STL';
        textCol.appendChild(subLine);
      }

      left.append(dot, textCol);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1 shrink-0';

      if (canAnim) {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.title = `Rotate camera, pause 0.5s, and animate ${part.name}`;
        playBtn.className = 'px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-500/45 text-emerald-200 hover:text-white border border-emerald-500/45 text-[10px] font-bold transition';
        playBtn.textContent = '▶';
        playBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          playSingleGuideParts([part.id]);
        });
        actions.appendChild(playBtn);
      }

      const inspectBtn = document.createElement('button');
      inspectBtn.type = 'button';
      inspectBtn.title = `Inspect ${part.name} in Part Inspector`;
      inspectBtn.className = 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-sky-600/40 text-sky-300 hover:text-white border border-slate-700 text-[10px] font-semibold transition';
      inspectBtn.textContent = 'STL ↗';
      inspectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        returnToGuideStepIndex = step.index;
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          addPartToCustomPlate(part.id, { incrementIfPresent: false, refit: true });
        } else {
          setInspectSinglePart(part.id, { syncSelection: true });
        }
        setMode('part', true);
        closeMobileDrawers();
      });
      actions.appendChild(inspectBtn);

      row.addEventListener('mouseenter', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([part.id]);
      });
      row.addEventListener('mouseleave', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
      });
      row.addEventListener('click', (e) => {
        if (!isTourMode(currentMode)) return;
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          togglePartInMultiSelection(part.id);
          return;
        }
        selectedPartIds = [part.id];
        lastPickMeta = null;
        viewport.setSelectedParts(selectedPartIds, part.id);
        syncInspectFromSelection(selectedPartIds);
        updateSelectionInfoBanner();
      });

      row.append(left, actions);
      return row;
    };

    printedGroups.forEach((grp, gIdx) => {
      if (grp.parts.length === 1) {
        list.appendChild(buildSinglePrintedRow(grp.parts[0], { compact: false }));
        return;
      }

      const groupKey = `${step.id}:printed:${grp.code || gIdx}`;
      const autoExpand = grp.parts.length <= 4;
      const isExpanded = autoExpand
        ? !expandedGuideGroups.has(`${groupKey}:collapsed`)
        : expandedGuideGroups.has(groupKey);
      const toggleGroupExpand = () => {
        if (autoExpand) {
          if (expandedGuideGroups.has(`${groupKey}:collapsed`)) expandedGuideGroups.delete(`${groupKey}:collapsed`);
          else expandedGuideGroups.add(`${groupKey}:collapsed`);
        } else {
          if (expandedGuideGroups.has(groupKey)) expandedGuideGroups.delete(groupKey);
          else expandedGuideGroups.add(groupKey);
        }
        renderGuidePanel();
      };
      const animIds = grp.ids.filter(id => stepClipIds.has(id));

      const card = document.createElement('div');
      card.className = 'rounded-lg bg-slate-900/80 border border-slate-800 overflow-hidden';

      const grpRow = document.createElement('div');
      grpRow.dataset.guidePartIds = grp.ids.join(',');
      grpRow.className = 'flex items-center justify-between gap-1.5 px-2 py-1.5 hover:bg-slate-800/90 transition cursor-pointer';

      const left = document.createElement('div');
      left.className = 'flex items-center gap-2 min-w-0 flex-1';

      const dot = document.createElement('span');
      dot.className = 'w-2.5 h-2.5 rounded-full shrink-0 border border-white/25';
      dot.style.backgroundColor = hexIntToCss(grp.color);

      const textCol = document.createElement('div');
      textCol.className = 'min-w-0 flex-1';

      const titleLine = document.createElement('div');
      titleLine.className = 'flex items-center gap-1.5 text-[11px] font-semibold text-slate-100';
      const qtyBadge = document.createElement('span');
      qtyBadge.className = 'px-1 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] shrink-0';
      qtyBadge.textContent = `${grp.parts.length}×`;
      titleLine.appendChild(qtyBadge);
      if (grp.code) {
        const codeBadge = document.createElement('span');
        codeBadge.className = 'px-1 rounded bg-slate-800 text-sky-300 border border-slate-700 font-mono text-[9px] shrink-0';
        codeBadge.textContent = grp.code;
        titleLine.appendChild(codeBadge);
      }
      const nameSpan = document.createElement('span');
      nameSpan.className = 'truncate';
      nameSpan.textContent = grp.label;
      nameSpan.title = grp.label;
      titleLine.appendChild(nameSpan);

      const subLine = document.createElement('div');
      subLine.className = 'text-[9px] text-slate-400 truncate mt-0.5';
      subLine.textContent = grp.filament || grp.material || '3D-Printed STL Group';

      textCol.append(titleLine, subLine);
      left.append(dot, textCol);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1 shrink-0';

      if (animIds.length > 0) {
        const playAllBtn = document.createElement('button');
        playAllBtn.type = 'button';
        playAllBtn.title = `Rotate camera, pause 0.5s, and animate all ${animIds.length} parts in sequence`;
        playAllBtn.className = 'px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-500/45 text-emerald-200 hover:text-white border border-emerald-500/45 text-[10px] font-bold transition';
        playAllBtn.textContent = '▶ All';
        playAllBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          playSingleGuideParts(animIds);
        });
        actions.appendChild(playAllBtn);
      }

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.title = isExpanded ? 'Collapse individual parts' : `Expand all ${grp.parts.length} individual parts`;
      toggleBtn.className = 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-semibold transition';
      toggleBtn.textContent = isExpanded ? '▴' : `${grp.parts.length} ▾`;
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleGroupExpand();
      });
      actions.appendChild(toggleBtn);

      grpRow.addEventListener('mouseenter', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts(grp.ids);
      });
      grpRow.addEventListener('mouseleave', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
      });
      grpRow.addEventListener('click', toggleGroupExpand);

      grpRow.append(left, actions);
      card.appendChild(grpRow);

      if (isExpanded) {
        const childrenWrap = document.createElement('div');
        childrenWrap.className = 'px-1.5 pb-1.5 pt-1 border-t border-slate-800/80 bg-slate-950/45 space-y-1';
        grp.parts.forEach(childPart => {
          childrenWrap.appendChild(buildSinglePrintedRow(childPart, { compact: true }));
        });
        card.appendChild(childrenWrap);
      }

      list.appendChild(card);
    });

    sec.append(hdr, list);
    root.appendChild(sec);
  }

  // 4. Hardware, Fasteners & Tools Needed This Step (+ Individual Per-Item ▶ Animations!)
  const hwSourceIds = isPureMarriageStep ? (step.highlightIds || []) : step.activeIds;
  const stepHwParts = hwSourceIds.map(id => getPartById(id)).filter(p => p && !p.printable);
  const stepHwIds = stepHwParts.map(p => p.id);

  if ((step.hardware && step.hardware.length > 0) || stepHwParts.length > 0) {
    const sec = document.createElement('section');
    sec.className = 'bg-slate-950/65 border border-slate-800 rounded-xl p-2.5 space-y-2';

    const hdr = document.createElement('div');
    hdr.className = 'flex items-center justify-between gap-2';
    const hdrTitle = document.createElement('span');
    hdrTitle.className = 'text-[10px] font-bold uppercase tracking-wider text-amber-400';
    hdrTitle.textContent = 'Hardware & Tools Needed';
    hdr.appendChild(hdrTitle);

    if (stepHwIds.length > 0) {
      const hdrActions = document.createElement('div');
      hdrActions.className = 'flex items-center gap-1.5 shrink-0';

      const hwAnimIds = stepHwIds.filter(id => stepClipIds.has(id));
      if (hwAnimIds.length > 0) {
        const animHwBtn = document.createElement('button');
        animHwBtn.type = 'button';
        animHwBtn.title = 'Rotate camera, pause 0.5s, and animate hardware parts';
        animHwBtn.className = 'px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-500/45 text-emerald-200 border border-emerald-500/40 text-[9px] font-bold transition';
        animHwBtn.textContent = hwAnimIds.length > 1 ? `▶ All (${hwAnimIds.length})` : '▶ Animate';
        animHwBtn.addEventListener('click', () => playSingleGuideParts(hwAnimIds));
        hdrActions.appendChild(animHwBtn);
      }

      const glowBtn = document.createElement('button');
      glowBtn.type = 'button';
      glowBtn.className = 'text-[9px] text-amber-300/90 hover:text-amber-200 underline';
      glowBtn.textContent = 'Glow';
      glowBtn.addEventListener('mouseenter', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts(stepHwIds);
      });
      glowBtn.addEventListener('mouseleave', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
      });
      glowBtn.addEventListener('click', () => {
        if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts(stepHwIds);
      });
      hdrActions.appendChild(glowBtn);
      hdr.appendChild(hdrActions);
    }

    sec.appendChild(hdr);

    if (step.hardware && step.hardware.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'space-y-1 text-[11px] text-slate-300';
      step.hardware.forEach(hw => {
        const li = document.createElement('li');
        li.className = 'flex items-start gap-2 leading-snug';
        const tag = document.createElement('span');
        tag.className = hw.tool
          ? 'px-1.5 py-0.25 rounded bg-slate-800 text-sky-300 font-mono text-[9px] shrink-0 mt-0.5'
          : 'px-1.5 py-0.25 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[9px] shrink-0 mt-0.5';
        tag.textContent = hw.tool ? 'TOOL' : `${hw.qty}×`;
        const txt = document.createElement('span');
        txt.textContent = hw.label;
        li.append(tag, txt);
        ul.appendChild(li);
      });
      sec.appendChild(ul);
    }

    // Individual modeled hardware parts breakdown (each with hover glow & ▶ animate!)
    if (stepHwParts.length > 0) {
      const hwKey = `${step.id}:hw`;
      const autoExpandHw = stepHwParts.length <= 4;
      const hwExpanded = autoExpandHw ? !expandedGuideGroups.has(`${hwKey}:collapsed`) : expandedGuideGroups.has(hwKey);

      const hwWrap = document.createElement('div');
      hwWrap.className = 'pt-1.5 border-t border-slate-800/80 space-y-1';

      const toggleRow = document.createElement('button');
      toggleRow.type = 'button';
      toggleRow.className = 'w-full flex items-center justify-between text-[10px] font-semibold text-slate-400 hover:text-amber-200 transition';
      toggleRow.innerHTML = `<span>Individual Hardware Animations (${stepHwParts.length} pc${stepHwParts.length === 1 ? '' : 's'})</span><span class="font-mono">${hwExpanded ? '▴ Hide' : '▾ Expand'}</span>`;
      toggleRow.addEventListener('click', () => {
        if (autoExpandHw) {
          if (expandedGuideGroups.has(`${hwKey}:collapsed`)) expandedGuideGroups.delete(`${hwKey}:collapsed`);
          else expandedGuideGroups.add(`${hwKey}:collapsed`);
        } else {
          if (expandedGuideGroups.has(hwKey)) expandedGuideGroups.delete(hwKey);
          else expandedGuideGroups.add(hwKey);
        }
        renderGuidePanel();
      });
      hwWrap.appendChild(toggleRow);

      if (hwExpanded) {
        const hwList = document.createElement('div');
        hwList.className = 'space-y-1 pt-0.5 max-h-48 overflow-y-auto pr-0.5';
        stepHwParts.forEach(hwPart => {
          const canAnim = stepClipIds.has(hwPart.id);
          const row = document.createElement('div');
          row.dataset.guidePartIds = hwPart.id;
          row.className = 'flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-slate-900/85 hover:bg-slate-800/90 border border-slate-800/90 hover:border-amber-400/50 transition cursor-pointer';

          const left = document.createElement('div');
          left.className = 'flex items-center gap-1.5 min-w-0 flex-1';
          const dot = document.createElement('span');
          dot.className = 'w-2 h-2 rounded-full shrink-0 border border-white/25';
          dot.style.backgroundColor = hexIntToCss(getResolvedPartColor(hwPart));
          const lbl = document.createElement('span');
          lbl.className = 'text-[10px] text-slate-200 truncate';
          lbl.textContent = hwPart.name;
          lbl.title = hwPart.name;
          left.append(dot, lbl);
          row.appendChild(left);

          if (canAnim) {
            const pBtn = document.createElement('button');
            pBtn.type = 'button';
            pBtn.title = `Rotate camera, pause 0.5s, and animate ${hwPart.name}`;
            pBtn.className = 'px-1.5 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-500/45 text-emerald-200 hover:text-white border border-emerald-500/45 text-[9px] font-bold shrink-0 transition';
            pBtn.textContent = '▶';
            pBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              playSingleGuideParts([hwPart.id]);
            });
            row.appendChild(pBtn);
          }

          row.addEventListener('mouseenter', () => {
            if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([hwPart.id]);
          });
          row.addEventListener('mouseleave', () => {
            if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
          });
          row.addEventListener('click', (e) => {
            if (!isTourMode(currentMode)) return;
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
              togglePartInMultiSelection(hwPart.id);
              return;
            }
            selectedPartIds = [hwPart.id];
            lastPickMeta = null;
            viewport.setSelectedParts(selectedPartIds, hwPart.id);
            updateSelectionInfoBanner();
          });

          hwList.appendChild(row);
        });
        hwWrap.appendChild(hwList);
      }
      sec.appendChild(hwWrap);
    }

    root.appendChild(sec);
  }

  // 5. Ordered Micro-Instructions Checklist (hovering highlights referenced parts in 3D!)
  if (step.instructions && step.instructions.length > 0) {
    const sec = document.createElement('section');
    sec.className = 'bg-slate-950/65 border border-slate-800 rounded-xl p-2.5 space-y-2';

    const hdr = document.createElement('div');
    hdr.className = 'text-[10px] font-bold uppercase tracking-wider text-emerald-400';
    hdr.textContent = 'Step-by-Step Instructions';

    const ol = document.createElement('div');
    ol.className = 'space-y-1.5';
    const checkedList = new Set(Array.isArray(prog.checkedSubsteps[step.id]) ? prog.checkedSubsteps[step.id] : []);

    step.instructions.forEach((ins, idx) => {
      const isChecked = checkedList.has(idx);
      const validIds = (ins.partIds || []).filter(id => Boolean(getPartById(id)));
      const row = document.createElement('label');
      row.className = `flex items-start gap-2 p-2 rounded-lg border transition cursor-pointer ${
        isChecked
          ? 'bg-emerald-950/25 border-emerald-800/40 text-slate-400'
          : 'bg-slate-900/80 hover:bg-slate-800/90 border-slate-800 hover:border-emerald-500/40 text-slate-200'
      }`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isChecked;
      cb.className = 'mt-0.5 rounded bg-slate-800 border-slate-600 text-emerald-500 shrink-0';
      cb.addEventListener('change', () => toggleGuideSubstep(step.id, idx));

      const body = document.createElement('div');
      body.className = 'flex-1 text-[11px] leading-relaxed';

      const numSpan = document.createElement('span');
      numSpan.className = 'font-mono font-bold text-emerald-400 mr-1';
      numSpan.textContent = `${idx + 1}.`;

      const txtSpan = document.createElement('span');
      txtSpan.className = isChecked ? 'line-through opacity-75' : '';
      txtSpan.textContent = ins.text;

      body.append(numSpan, txtSpan);

      if (validIds.length > 0) {
        row.addEventListener('mouseenter', () => {
          if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts(validIds);
        });
        row.addEventListener('mouseleave', () => {
          if ((currentMode === 'guide' || currentMode === 'demo')) viewport.setHoveredParts([]);
        });
      }

      row.append(cb, body);
      ol.appendChild(row);
    });

    sec.append(hdr, ol);
    root.appendChild(sec);
  }

  // 6. Verify Before Continuing
  if (step.verify) {
    const vBox = document.createElement('section');
    vBox.className = 'bg-emerald-950/45 border border-emerald-500/35 rounded-xl p-2.5 space-y-1';
    const vTitle = document.createElement('div');
    vTitle.className = 'text-[10px] font-bold uppercase tracking-wider text-emerald-300';
    vTitle.textContent = '✓ Verify Before Moving On';
    const vTxt = document.createElement('p');
    vTxt.className = 'text-[11px] text-emerald-100/90 leading-snug';
    vTxt.textContent = step.verify;
    vBox.append(vTitle, vTxt);
    root.appendChild(vBox);
  }

  // 7. Bottom Step Action Buttons inside Sidebar
  const navRow = document.createElement('div');
  navRow.className = 'grid grid-cols-2 gap-2 pt-1 pb-2';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.disabled = step.index === 0;
  prevBtn.className = 'py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 text-[11px] font-semibold transition';
  prevBtn.textContent = '◀ Previous';
  prevBtn.addEventListener('click', () => goToGuideStep(step.index - 1));

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-md transition';
  const isLast = step.index === total - 1;
  nextBtn.textContent = isLast
    ? (isStepDone ? '✓ Completed!' : (activeGuideKind === 'demo' ? '✓ Finish Demo!' : '✓ Finish Build!'))
    : (isStepDone ? 'Next Step ▶' : (activeGuideKind === 'demo' ? '✓ Next ▶' : '✓ Done & Next ▶'));
  nextBtn.addEventListener('click', () => {
    if (!isStepDone) toggleGuideStepCompleted(step.id, true);
    if (!isLast) {
      goToGuideStep(step.index + 1);
    } else {
      showToast(getTourCompletionToast());
    }
  });

  navRow.append(prevBtn, nextBtn);
  root.appendChild(navRow);
}

// Build Guide Toolbar & Bottom Bar Event Wiring
els.btnGuidePrevTop?.addEventListener('click', () => goToGuideStep(guideStepIndex - 1));
els.btnGuideNextTop?.addEventListener('click', () => goToGuideStep(guideStepIndex + 1));
els.btnGuidePrevBar?.addEventListener('click', () => goToGuideStep(guideStepIndex - 1));
els.btnGuideDoneNextBar?.addEventListener('click', () => {
  const step = getActiveGuideStep();
  if (!step || !activeGuide) return;
  const prog = getGuideProgress();
  if (!prog.completedStepIds.includes(step.id)) {
    toggleGuideStepCompleted(step.id, true);
  }
  if (step.index < activeGuide.steps.length - 1) {
    goToGuideStep(step.index + 1);
  } else {
    showToast(getTourCompletionToast());
  }
});

els.btnGuideReplay?.addEventListener('click', () => {
  if (!isTourMode(currentMode)) return;
  playCurrentStepSequence({ rotateCamera: true });
});

els.sliderGuideApproach?.addEventListener('input', () => {
  guideProgressPct = parseInt(els.sliderGuideApproach.value, 10) || 0;
  els.valGuideApproach.textContent = `${guideProgressPct}%`;
  viewport.setGuideProgress(guideProgressPct / 100, { stopSeq: true });
});

els.chkGuideGhost?.addEventListener('change', () => {
  guideGhostPrior = els.chkGuideGhost.checked;
  viewport.setGuideGhostPrior(guideGhostPrior);
});

els.chkGuideFullCtx?.addEventListener('change', () => {
  guideShowFullContext = els.chkGuideFullCtx.checked;
  renderCurrentView(true, { animateGuideCamera: true, skipGuideCameraFit: false });
});

els.btnGuideRefocus?.addEventListener('click', () => {
  const step = getActiveGuideStep();
  if (!step || !isTourMode(currentMode)) return;
  const baseCtx = guideShowFullContext ? step.fullContextIds : step.contextIds;
  const highlightIds = new Set(step.highlightIds || step.activeIds);
  const visibleIds = new Set([...baseCtx, ...step.activeIds, ...highlightIds]);
  const focusIds = (Array.isArray(step.focusIds) && step.focusIds.length > 0)
    ? new Set(step.focusIds)
    : (step.cameraFocus === 'active'
      ? (highlightIds.size > 0 ? highlightIds : visibleIds)
      : visibleIds);
  const dir = Array.isArray(step.cameraDir) ? step.cameraDir : [0.92, 0.72, 1.15];
  viewport.focusCameraOnPartIds(focusIds, dir, { animate: true, duration: 0.7, margin: 1.24, minDist: 92, ensureVisibleRotation: false });
});

els.btnGuideSpin?.addEventListener('click', () => {
  guideSpinActive = !guideSpinActive;
  viewport.animateParts = guideSpinActive;
  viewport.requestRender();
  const step = getActiveGuideStep();
  if (step) updateGuideToolbarAndBottomBar(step);
});

els.btnGuideToggleOutline?.addEventListener('click', () => {
  guideOutlineOpen = !guideOutlineOpen;
  renderGuidePanel();
});

els.btnGuideResetProgress?.addEventListener('click', () => {
  if (!activeProject) return;
  guideProgressStore[tourProgressKey(activeProject.id)] = { stepIndex: 0, completedStepIds: [], checkedSubsteps: {} };
  persistGuideProgress();
  goToGuideStep(0);
  showToast(activeGuideKind === 'demo' ? 'Reset Usage Demo progress' : 'Reset Build Guide progress');
});

// Keyboard Shortcuts in Build Guide Mode (← / → step, Space replay, R refocus, Enter complete & next)
window.addEventListener('keydown', (e) => {
  if (!isTourMode(currentMode) || !activeGuide) return;
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === 'ArrowRight') {
    e.preventDefault();
    if (guideStepIndex < activeGuide.steps.length - 1) goToGuideStep(guideStepIndex + 1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    if (guideStepIndex > 0) goToGuideStep(guideStepIndex - 1);
  } else if (e.key === ' ') {
    e.preventDefault();
    playCurrentStepSequence({ rotateCamera: true });
  } else if (e.key.toLowerCase() === 'r') {
    e.preventDefault();
    els.btnGuideRefocus?.click();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    els.btnGuideDoneNextBar?.click();
  }
});

// Reset
els.btnReset.addEventListener('click', () => {
  if (!activeProject) return;
  stateParams = activeProject.validateParams(activeProject.defaultParams);
  projectParamsCache.set(activeProject.id, stateParams);
  syncControlsFromParams();
  syncRouteUrl(activeProject.id, { replace: true, cfg: null });
  rebuildAssembly(true);
  showToast(activeProject.resetMessage || `Reset ${activeProject.name} to defaults`);
});

// Direct Project Link (top header button — always clean project URL)
els.btnCopyProjectLink?.addEventListener('click', async () => {
  if (!activeProject) return;
  const url = buildProjectUrl(activeProject.id, { absolute: true });
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Copied link to ${activeProject.shortName || activeProject.name}!`);
  } catch {
    showToast(`Direct link: ${url}`);
  }
});

// Share / Save / Load Config
els.btnCopyLink.addEventListener('click', async () => {
  if (!activeProject || !stateParams) return;
  const report = getExportSettingsReport(activeProject, stateParams);
  const hasCustomParams = report.modified.length > 0;
  const cfg = hasCustomParams ? activeProject.encodeParamsToString(stateParams) : null;
  const url = buildProjectUrl(activeProject.id, { cfg, absolute: true });
  syncRouteUrl(activeProject.id, { replace: true, cfg });
  try {
    await navigator.clipboard.writeText(url);
    showToast(hasCustomParams
      ? 'Shareable parametric config URL copied to clipboard!'
      : `Copied direct link to ${activeProject.shortName || activeProject.name}!`);
  } catch {
    showToast('Shareable project URL ready!');
  }
});

els.btnExportJson.addEventListener('click', () => {
  if (!activeProject || !stateParams) return;
  const payload = buildVersionedConfigPayload(activeProject, stateParams);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const baseFilename = activeProject.exportConfig?.jsonFilename
    ? activeProject.exportConfig.jsonFilename(stateParams)
    : `${activeProject.id}_config.json`;
  const filename = decorateFilename(baseFilename, activeProject, stateParams);
  triggerBlobDownload(blob, filename);
  showToast(`Saved ${filename}`);
});

els.inputImportJson.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !activeProject) return;
  try {
    const text = await file.text();
    stateParams = activeProject.decodeParamsFromString(text);
    projectParamsCache.set(activeProject.id, stateParams);
    syncControlsFromParams();
    rebuildAssembly(true);
    showToast(`Loaded config from ${file.name}`);
  } catch (err) {
    showToast(`Invalid config JSON: ${err.message}`, true);
  }
  e.target.value = '';
});

// 3D Spec Tag Slab Toggle & Standalone Download
els.chkEmbedSpecTag.checked = embedSpecTagInStl;
els.chkEmbedSpecTag.addEventListener('change', () => {
  embedSpecTagInStl = els.chkEmbedSpecTag.checked;
  try {
    window.localStorage.setItem(STORAGE_SPEC_TAG_KEY, embedSpecTagInStl ? '1' : '0');
  } catch {
    // ignore
  }
  showToast(embedSpecTagInStl
    ? '3D Version + Settings Slab will be embedded in STL downloads'
    : '3D Spec Slab disabled for single/plate STL downloads');
});

els.btnExportSpecTag.addEventListener('click', () => {
  if (!activeProject || !stateParams) return;
  const tagPart = getActiveSpecTagPart();
  if (!tagPart) return;
  const prefix = activeProject.exportConfig?.stlHeaderPrefix || activeProject.shortName;
  const res = exportSinglePartStl(tagPart, prefix, {
    filenameOverride: tagPart.filename,
    headerOverride: buildExportStlHeader(prefix, 'Spec Tag Slab', activeProject, stateParams)
  });
  showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
});

// Export Buttons
function downloadAllGaugeBoardsZip() {
  if (!activeProject || !assembly?.gauge?.parts?.length) return;
  const allG = assembly.gauge.parts;
  const testsOnly = activeGaugeBoardIndex === -2;
  const gParts = testsOnly
    ? allG.filter(gp => gp.meta?.boardGroup === 'structural')
    : allG;
  const baseZipName = testsOnly
    ? `${activeProject.id}_structural_test_kits.zip`
    : (allG.some(gp => gp.meta?.boardGroup === 'structural')
        ? `${activeProject.id}_calibration_and_test_kits.zip`
        : `${activeProject.id}_calibration_boards.zip`);
  const specTagPart = getActiveSpecTagPart();
  const headerPrefix = activeProject.exportConfig?.gaugeHeaderPrefix || `${activeProject.shortName} Calibration`;
  const res = exportGaugeBoardsZip(gParts, {
    zipFilename: decorateFilename(baseZipName, activeProject, stateParams),
    headerPrefix,
    filenameTransform: (name) => decorateFilename(name, activeProject, stateParams),
    headerTransform: (hdr) => buildExportStlHeader(headerPrefix, hdr, activeProject, stateParams),
    specTagPart,
    embedSpecTagInStls: embedSpecTagInStl
  });
  showToast(`Downloaded ${res.zipFilename} (${res.boardCount} kits + spec tag + guide)!`);
}

function downloadActiveGaugeBoardStl() {
  if (!activeProject || !assembly?.gauge) return;
  const gParts = assembly.gauge.parts || [];
  const prefix = activeProject.exportConfig?.gaugeHeaderPrefix || `${activeProject.shortName} Calibration`;
  const specMesh = embedSpecTagInStl ? getActiveSpecTagPart()?.mesh : null;

  if (activeGaugeBoardIndex < 0 && selectedGaugePartIds.length > 1) {
    const selectedBoards = selectedGaugePartIds
      .map(id => gParts.find(p => p.id === id))
      .filter(p => p && p.mesh && p.mesh.indices.length > 0);
    if (selectedBoards.length > 1) {
      const packed = packBedLayout(selectedBoards, {
        bedWidth: stateParams.bedWidth,
        bedDepth: stateParams.bedDepth,
        bedHeight: stateParams.bedHeight,
        gap: activeProject.exportConfig?.packGap || 5.5,
        expandQty: false
      });
      const res = exportPackedPlateStl(packed, {
        stlHeader: buildExportStlHeader(prefix, `Custom Boards (${selectedBoards.length})`, activeProject, stateParams),
        buildFilename: (bb) => decorateFilename(
          `${activeProject.id}_custom_gauges_${selectedBoards.length}pcs_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
          activeProject,
          stateParams
        ),
        specTagMesh: specMesh
      });
      showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${res.count} boards, ${(res.bytes / 1024).toFixed(0)} KB)`);
      return;
    }
  }

  const target = getActiveGaugePart();
  if (!target) return;
  const res = exportSinglePartStl(target, prefix, {
    filenameOverride: decorateFilename(target.filename || `${target.id}.stl`, activeProject, stateParams),
    headerOverride: buildExportStlHeader(prefix, target.name, activeProject, stateParams),
    specTagMesh: specMesh
  });
  showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${(res.bytes / 1024).toFixed(1)} KB)`);
}

els.btnDownloadActiveGauge.addEventListener('click', downloadActiveGaugeBoardStl);
els.btnDownloadAllGauges.addEventListener('click', downloadAllGaugeBoardsZip);

els.btnExportGauge.addEventListener('click', () => {
  if (!activeProject || !assembly?.gauge) return;
  const gParts = assembly.gauge.parts || [];
  const multi = gParts.length > 1;
  const isSpecificBoard = multi && (activeGaugeBoardIndex >= 0 || selectedGaugePartIds.length > 0 || Boolean(selectedGaugePartId));
  if (multi && !isSpecificBoard) {
    downloadAllGaugeBoardsZip();
  } else {
    downloadActiveGaugeBoardStl();
  }
});

els.btnExportPlate.addEventListener('click', () => {
  if (!activeProject || !assembly) return;
  if (currentMode === 'part' && isCustomPlateActive()) {
    downloadInspectOrCustomPlateStl();
    return;
  }
  const plate = assembly.packedPlates.plates[activePlateIndex];
  if (!plate) return;
  const exp = activeProject.exportConfig || {};
  const total = assembly.packedPlates.plateCount;
  const specMesh = embedSpecTagInStl ? getActiveSpecTagPart()?.mesh : null;
  const res = exportPackedPlateStl(plate, {
    stlHeader: buildExportStlHeader(
      exp.stlHeaderPrefix || activeProject.shortName,
      `Plate ${activePlateIndex + 1}/${total}`,
      activeProject,
      stateParams
    ),
    buildFilename: (bb) => {
      const base = exp.plateFilename
        ? exp.plateFilename(activePlateIndex, total, bb, plate)
        : `${activeProject.id}_plate_${activePlateIndex + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`;
      return decorateFilename(base, activeProject, stateParams);
    },
    specTagMesh: specMesh
  });
  showToast(`Downloaded ${res.filename}${res.hasSpecTag ? ' + Spec Tag' : ''} (${res.count} parts, ${(res.bytes / 1024).toFixed(0)} KB)`);
});

els.btnExportZip.addEventListener('click', () => {
  if (!activeProject || !assembly) return;
  const exp = activeProject.exportConfig || {};
  const baseZipName = exp.zipFilename ? exp.zipFilename(stateParams) : `${activeProject.id}_stl_pack.zip`;
  const specTagPart = getActiveSpecTagPart();
  const versionBanner = buildVersionedReadmeHeader(activeProject, stateParams);
  const fullReadme = assembly.readmeText ? `${versionBanner}${assembly.readmeText}` : versionBanner;
  const configPayload = buildVersionedConfigPayload(activeProject, stateParams);
  const prefix = exp.stlHeaderPrefix || activeProject.shortName;

  const res = exportAssemblyZip(assembly.parts, {
    zipFilename: decorateFilename(baseZipName, activeProject, stateParams),
    readmeText: fullReadme,
    configJson: configPayload,
    configFilename: decorateFilename('params_config.json', activeProject, stateParams),
    gaugeParts: assembly.gauge?.parts || [],
    includePackedBed: true,
    packedPlates: assembly.packedPlates,
    bedStlHeader: exp.bedStlHeader || `${activeProject.name} Print Plate`,
    filenameTransform: (name) => decorateFilename(name, activeProject, stateParams),
    headerTransform: (hdr) => buildExportStlHeader(prefix, hdr, activeProject, stateParams),
    specTagPart,
    embedSpecTagInPlates: embedSpecTagInStl,
    packOptions: {
      bedWidth: stateParams.bedWidth,
      bedDepth: stateParams.bedDepth,
      bedHeight: stateParams.bedHeight,
      gap: exp.packGap || 5.5
    }
  });
  showToast(`Downloaded ${res.zipFilename} (${res.fileCount} files incl. STLs, plates, spec tag & BOM)!`);
});

// =========================================================================
// Initial Boot & Client-Side Route Synchronization
// =========================================================================
function decodeRouteParams(project, cfg) {
  if (!project || !cfg) return null;
  try {
    return project.decodeParamsFromString(cfg);
  } catch (err) {
    console.warn('Could not parse config from URL:', err);
    return null;
  }
}

function applyRoute(route, { isBoot = false } = {}) {
  const visible = getVisibleProjects();
  let targetProject = null;
  let decodedParams = null;
  let missingProjectId = null;

  if (route.projectId) {
    const requested = getProjectById(route.projectId);
    if (requested) {
      // Allow direct links to any project, including hidden/unlisted ones
      targetProject = requested;
      decodedParams = decodeRouteParams(requested, route.cfg);
    } else {
      missingProjectId = route.projectId;
    }
  }

  if (!targetProject) {
    targetProject = visible[0] || null;
  }

  if (isBoot) {
    renderProjectSidebar();
  }

  if (targetProject) {
    const validCfg = decodedParams ? route.cfg : null;
    const needsCanonicalize =
      isBoot ||
      Boolean(missingProjectId) ||
      route.source === 'redirect' ||
      route.source === 'hash-query' ||
      route.source === 'query';
    const historyMode = needsCanonicalize ? 'replace' : 'none';
    const sameProject = activeProject && activeProject.id === targetProject.id;

    if (isBoot || !sameProject || decodedParams) {
      selectProject(targetProject.id, decodedParams, { historyMode, routeCfg: validCfg });
    } else if (needsCanonicalize) {
      syncRouteUrl(targetProject.id, { replace: true, cfg: validCfg });
    }

    if (missingProjectId) {
      showToast(
        `Project "${missingProjectId}" not found — loaded ${targetProject.shortName || targetProject.name}`,
        true
      );
    }
  } else {
    clearActiveProject();
    if (isBoot) {
      syncRouteUrl(null, { replace: true });
    }
  }
}

(function boot() {
  try {
    if (window.localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1') {
      els.projectSidebar.classList.add('is-collapsed');
      els.collapseChevronIcon.style.transform = 'rotate(180deg)';
      els.btnCollapseProjects.title = 'Expand sidebar';
    }
  } catch {
    // ignore
  }

  applyRoute(parseRoute(), { isBoot: true });
  subscribeRouteChanges((nextRoute) => applyRoute(nextRoute, { isBoot: false }));
})();
