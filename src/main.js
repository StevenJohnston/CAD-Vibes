/**
 * Multi-Project Parametric 3D CAD Studio Controller.
 * Wires the Left Project Sidebar (including hidden/secret project toggling),
 * Dynamic Project Controls, Shared CADViewport, and STL/ZIP Exporters.
 */

import { PROJECTS, getProjectById } from './projects/registry.js';
import { CADViewport } from './cad/viewport.js';
import {
  exportSinglePartStl,
  exportPackedPlateStl,
  exportAssemblyZip,
  exportGaugeBoardsZip,
  triggerBlobDownload
} from './cad/export-stl-zip.js';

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
let activeProject = null;
let stateParams = null;
let assembly = null;
let currentMode = 'assembled';
let activePlateIndex = 0;
let activeGaugeBoardIndex = -1; // -1 = All Boards gallery when multiple boards exist
let selectedGaugePartId = null;
let returnToGaugeBoardIndex = null;
let inspectPartId = null;
let showExtraOverlay = true;
let rebuildTimer = null;

// Active project dynamic control bindings (cleared & rebuilt on project switch)
const presetSelectMap = new Map();
const sliderInputMap = new Map();
const toggleInputMap = new Map();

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

function parseUrlHash() {
  const hash = (window.location.hash || '').replace(/^#/, '');
  const out = { projectId: null, cfg: null };
  if (!hash) return out;
  const params = new URLSearchParams(hash);
  if (params.has('project')) out.projectId = params.get('project');
  if (params.has('cfg')) out.cfg = params.get('cfg');
  return out;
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
  projectSubtitle: document.getElementById('project-subtitle'),
  manifoldBadge: document.getElementById('manifold-badge'),

  sidebar: document.getElementById('sidebar'),
  mobileSidebarBtn: document.getElementById('mobile-sidebar-btn'),
  closeSidebarBtn: document.getElementById('btn-close-sidebar'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  tabModeGauge: document.getElementById('tab-mode-gauge'),
  camBtns: Array.from(document.querySelectorAll('.cam-btn')),

  ctxAssembled: document.getElementById('ctx-assembled'),
  ctxExplode: document.getElementById('ctx-explode'),
  ctxPart: document.getElementById('ctx-part'),
  ctxBed: document.getElementById('ctx-bed'),
  ctxGauge: document.getElementById('ctx-gauge'),
  ctxExtraOverlayWrap: document.getElementById('ctx-extra-overlay-wrap'),
  chkExtraOverlay: document.getElementById('chk-extra-overlay'),
  extraOverlayLabel: document.getElementById('extra-overlay-label'),
  ctxAnimateWrap: document.getElementById('ctx-animate-wrap'),

  chkCutaway: document.getElementById('chk-cutaway'),
  chkHardware: document.getElementById('chk-hardware'),
  btnAnimate: document.getElementById('btn-animate'),
  animDot: document.getElementById('anim-dot'),
  animLabel: document.getElementById('anim-label'),
  sliderExplode: document.getElementById('slider-explode'),
  valExplode: document.getElementById('val-explode'),
  selectInspectPart: document.getElementById('select-inspect-part'),
  btnBackToGauge: document.getElementById('btn-back-to-gauge'),
  btnDownloadInspectStl: document.getElementById('btn-download-inspect-stl'),
  plateButtons: document.getElementById('plate-buttons'),
  bedFitPill: document.getElementById('bed-fit-pill'),
  gaugeBoardButtons: document.getElementById('gauge-board-buttons'),
  gaugeSummaryText: document.getElementById('gauge-summary-text'),
  btnDownloadActiveGauge: document.getElementById('btn-download-active-gauge'),
  btnDownloadAllGauges: document.getElementById('btn-download-all-gauges'),
  btnWireframe: document.getElementById('btn-wireframe'),

  infoBanner: document.getElementById('info-banner'),
  infoBannerTitle: document.getElementById('info-banner-title'),
  infoBannerDims: document.getElementById('info-banner-dims'),
  infoBannerNote: document.getElementById('info-banner-note'),
  infoBannerLinks: document.getElementById('info-banner-links'),
  warningsBanner: document.getElementById('warnings-banner'),
  hudMetricsBar: document.getElementById('hud-metrics-bar'),

  stabDesign: document.getElementById('stab-design'),
  stabParts: document.getElementById('stab-parts'),
  panelDesign: document.getElementById('panel-design'),
  panelParts: document.getElementById('panel-parts'),
  dynamicControlsRoot: document.getElementById('dynamic-controls-root'),
  btnReset: document.getElementById('btn-reset'),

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
    } else if (currentMode === 'gauge') {
      const gPart = assembly?.gauge?.parts?.find(p => p.id === partId);
      if (gPart) {
        selectedGaugePartId = gPart.id;
        updateGaugeControls();
        updateInfoBanner(gPart);
        renderCurrentView(false);
      }
    }
  }
});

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
      selectProject(project.id);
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

  // If hiding secret projects while currently viewing a hidden one, immediately switch to a visible project
  // and clear any hidden project reference from the URL hash!
  if (!showHiddenProjects && activeProject && isProjectHidden(activeProject)) {
    const hashInfo = parseUrlHash();
    if (hashInfo.projectId === activeProject.id) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    const fallback = getVisibleProjects()[0] || null;
    if (fallback) {
      selectProject(fallback.id);
    } else {
      clearActiveProject();
    }
  } else if (showHiddenProjects && !activeProject) {
    const first = getVisibleProjects()[0] || null;
    if (first) selectProject(first.id);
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

  (project.controls || []).forEach(group => {
    const section = document.createElement('section');
    section.className = 'space-y-2.5 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3';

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
      });
      section.appendChild(grid);
    }

    els.dynamicControlsRoot.appendChild(section);
  });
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
  document.title = 'Parametric 3D CAD Studio';
  els.projectTitle.textContent = 'Parametric 3D CAD Studio';
  els.projectSubtitle.textContent = 'Select a project from the sidebar';
  els.manifoldBadge.textContent = 'Idle';
  els.hudMetricsBar.innerHTML = '';
  els.dynamicControlsRoot.innerHTML = '';
  els.printablePartsList.innerHTML = '';
  els.hardwareBomList.innerHTML = '';
  els.emptyWorkspace.classList.remove('hidden');
  viewport.renderScene({ mode: 'assembled', parts: [], refitCamera: false });
}

function selectProject(projectId, initialRawParams = null) {
  const project = getProjectById(projectId);
  if (!project) return;

  activeProject = project;
  els.emptyWorkspace.classList.add('hidden');

  // Stop live animation when switching projects so labels stay synced
  viewport.animateParts = false;
  viewport.selectedPartId = null;

  // Header & document title (never leaks hidden projects when another is active)
  const accent = ACCENT_STYLES[project.accent] || ACCENT_STYLES.sky;
  document.title = `${project.name} — 3D CAD Studio`;
  els.projectTitle.textContent = project.name;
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
  returnToGaugeBoardIndex = null;
  inspectPartId = feats.defaultInspectPartId || null;

  mountProjectControls(project);
  syncControlsFromParams();
  renderProjectSidebar();
  rebuildAssembly(true);
  setMode(currentMode, true);
}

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
  if (!activeProject || !stateParams) return;

  assembly = activeProject.buildAssembly(stateParams);
  stateParams = assembly.params;
  projectParamsCache.set(activeProject.id, stateParams);

  if (activePlateIndex >= assembly.packedPlates.plateCount) {
    activePlateIndex = 0;
  }
  if (!assembly.parts.some(p => p.id === inspectPartId)) {
    inspectPartId = assembly.printableParts[0]?.id || assembly.parts[0]?.id;
  }

  updateHudAndBadges();
  updatePartDropdownAndBom();
  updatePlateButtons();
  updateGaugeControls();
  renderCurrentView(refitCamera);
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

  els.gaugeSummaryText.textContent = assembly.gauge?.summary || '';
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

function updateGaugeControls() {
  const gParts = assembly?.gauge?.parts || [];
  const multi = gParts.length > 1;

  if (activeGaugeBoardIndex >= gParts.length) {
    activeGaugeBoardIndex = -1;
  }
  if (selectedGaugePartId && !gParts.some(p => p.id === selectedGaugePartId)) {
    selectedGaugePartId = null;
  }

  els.gaugeBoardButtons.classList.toggle('hidden', !multi);
  els.btnDownloadAllGauges.classList.toggle('hidden', !multi);

  if (multi) {
    els.gaugeBoardButtons.innerHTML = '';

    const makeBtn = (label, title, isActive, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = title;
      btn.className = isActive
        ? 'px-2 py-0.5 rounded-lg bg-amber-600 text-white font-semibold text-[11px] transition'
        : 'px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition';
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    };

    els.gaugeBoardButtons.appendChild(
      makeBtn(`All (${gParts.length})`, 'Show all calibration boards in gallery layout', activeGaugeBoardIndex === -1, () => {
        activeGaugeBoardIndex = -1;
        selectedGaugePartId = null;
        viewport.selectedPartId = null;
        updateGaugeControls();
        renderCurrentView(true);
      })
    );

    gParts.forEach((gp, idx) => {
      const shortLabel = gp.meta?.boardLabel || `B${idx + 1}`;
      els.gaugeBoardButtons.appendChild(
        makeBtn(shortLabel, gp.name, activeGaugeBoardIndex === idx, () => {
          activeGaugeBoardIndex = idx;
          selectedGaugePartId = gp.id;
          viewport.selectedPartId = gp.id;
          updateGaugeControls();
          renderCurrentView(true);
        })
      );
    });
  }

  const activeG = getActiveGaugePart();
  const isSpecificBoard = multi && (activeGaugeBoardIndex >= 0 || Boolean(selectedGaugePartId));

  if (isSpecificBoard && activeG) {
    els.gaugeSummaryText.textContent = activeG.meta?.boardSummary || activeG.name;
    const bNum = activeG.meta?.boardNumber ? `Board ${activeG.meta.boardNumber}` : 'Selected';
    els.btnDownloadActiveGauge.textContent = `Download ${bNum} STL`;
    els.btnDownloadActiveGauge.classList.remove('hidden');
    els.btnExportGauge.textContent = `${bNum} STL`;
  } else if (multi) {
    els.gaugeSummaryText.textContent = assembly?.gauge?.summary || `${gParts.length} calibration boards`;
    els.btnDownloadActiveGauge.classList.add('hidden');
    els.btnExportGauge.textContent = `Gauges (${gParts.length} ZIP)`;
  } else {
    els.gaugeSummaryText.textContent = assembly?.gauge?.summary || '';
    els.btnDownloadActiveGauge.textContent = 'Download Gauge STL';
    els.btnDownloadActiveGauge.classList.toggle('hidden', !activeG);
    els.btnExportGauge.textContent = 'Gauge STL';
  }
}

function updatePartDropdownAndBom() {
  if (!activeProject || !assembly) return;
  const { printableParts, hardwareBom, validation } = assembly;
  const valMap = new Map(validation.parts.map(v => [v.id, v]));
  const stlPrefix = activeProject.exportConfig?.stlHeaderPrefix || activeProject.shortName;

  // Part Inspector select
  els.selectInspectPart.innerHTML = '';
  printableParts.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.bounds.sizeX.toFixed(0)}×${p.bounds.sizeY.toFixed(0)}×${p.bounds.sizeZ.toFixed(0)})`;
    els.selectInspectPart.appendChild(opt);
  });
  els.selectInspectPart.value = inspectPartId || '';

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
      const res = exportSinglePartStl(part, stlPrefix);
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

function updateInfoBanner(part) {
  if (!part) {
    els.infoBanner.classList.add('hidden');
    els.infoBannerLinks.classList.add('hidden');
    els.infoBannerLinks.innerHTML = '';
    return;
  }
  const b = part.bounds;
  els.infoBannerTitle.textContent = `${part.name}${part.printable ? '' : ' (Reference Hardware — Not Printed)'}`;
  els.infoBannerDims.textContent = `${b.sizeX.toFixed(1)} × ${b.sizeY.toFixed(1)} × ${b.sizeZ.toFixed(1)} mm`;
  els.infoBannerNote.textContent = part.printOrientationNote || (part.printable ? 'Print flat on Z=0.' : 'Excluded automatically from Print Bed & STL/ZIP exports.');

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
          inspectPartId = rp.id;
          els.selectInspectPart.value = rp.id;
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

function renderCurrentView(refitCamera = false) {
  if (!assembly || !stateParams) return;
  const bedSize = {
    width: stateParams.bedWidth,
    depth: stateParams.bedDepth,
    height: stateParams.bedHeight
  };
  const activePlate = assembly.packedPlates.plates[activePlateIndex] || assembly.packedBed;
  const extraCadObjects =
    (currentMode === 'assembled' && showExtraOverlay && typeof assembly.createExtraOverlays === 'function')
      ? assembly.createExtraOverlays()
      : [];

  const allGaugeParts = assembly.gauge?.parts || [];
  const visibleGaugeParts =
    (activeGaugeBoardIndex >= 0 && activeGaugeBoardIndex < allGaugeParts.length)
      ? [allGaugeParts[activeGaugeBoardIndex]]
      : allGaugeParts;

  viewport.renderScene({
    mode: currentMode,
    parts: assembly.parts,
    packedBed: activePlate,
    gaugeParts: visibleGaugeParts,
    inspectPartId,
    bedSize,
    refitCamera,
    extraCadObjects
  });

  if (currentMode === 'part') {
    const p = assembly.parts.find(x => x.id === inspectPartId);
    updateInfoBanner(p);
  } else if (currentMode === 'gauge') {
    const multi = allGaugeParts.length > 1;
    const activeG = getActiveGaugePart();
    if (!multi || activeGaugeBoardIndex >= 0 || selectedGaugePartId) {
      updateInfoBanner(activeG);
    } else {
      els.infoBannerTitle.textContent = `${allGaugeParts.length} Standalone Multi-Step Calibration Boards`;
      els.infoBannerDims.textContent = 'Click any board or use tabs above';
      els.infoBannerNote.textContent = 'Each board is an independent, reusable Z=0 print-ready tolerance gauge STL. Select any board to see which Ring Saw parts it calibrates (with direct Part Inspector links) and download individually.';
      els.infoBannerLinks.classList.add('hidden');
      els.infoBannerLinks.innerHTML = '';
      els.infoBanner.classList.remove('hidden');
    }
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

  if (mode !== 'part') {
    returnToGaugeBoardIndex = null;
  }
  const showBack = mode === 'part' && returnToGaugeBoardIndex !== null && (assembly?.gauge?.parts?.length || 0) > 0;
  els.btnBackToGauge.classList.toggle('hidden', !showBack);
  if (showBack) {
    const gPart = assembly.gauge.parts[returnToGaugeBoardIndex];
    const bNum = gPart?.meta?.boardNumber;
    els.btnBackToGauge.textContent = bNum ? `← Back to Board ${bNum}` : '← Back to Gauge';
  }

  renderCurrentView(refitCamera);

  if (mode === 'part') {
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
  viewport.cutaway = els.chkCutaway.checked;
  renderCurrentView(false);
});
els.chkHardware.addEventListener('change', () => {
  viewport.showHardware = els.chkHardware.checked;
  renderCurrentView(false);
});
els.chkExtraOverlay.addEventListener('change', () => {
  showExtraOverlay = els.chkExtraOverlay.checked;
  renderCurrentView(false);
});
els.btnAnimate.addEventListener('click', () => {
  viewport.animateParts = !viewport.animateParts;
  els.animDot.className = viewport.animateParts
    ? 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse'
    : 'w-1.5 h-1.5 rounded-full bg-slate-500';
  const idleLabel = activeProject?.features?.animateLabel || 'Animate';
  els.animLabel.textContent = viewport.animateParts ? 'Running' : idleLabel;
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

els.btnBackToGauge.addEventListener('click', () => {
  if (returnToGaugeBoardIndex !== null) {
    activeGaugeBoardIndex = returnToGaugeBoardIndex;
    const gPart = assembly?.gauge?.parts?.[activeGaugeBoardIndex];
    selectedGaugePartId = gPart ? gPart.id : null;
  }
  returnToGaugeBoardIndex = null;
  updateGaugeControls();
  setMode('gauge', true);
});

function stepInspectPart(delta) {
  const opts = els.selectInspectPart.options;
  if (!opts || opts.length === 0) return;
  const curIdx = Math.max(0, els.selectInspectPart.selectedIndex);
  const nextIdx = (curIdx + delta + opts.length) % opts.length;
  els.selectInspectPart.selectedIndex = nextIdx;
  inspectPartId = els.selectInspectPart.value;
  viewport.selectedPartId = inspectPartId;
  renderCurrentView(true);
}

els.selectInspectPart.addEventListener('change', () => {
  inspectPartId = els.selectInspectPart.value;
  viewport.selectedPartId = inspectPartId;
  renderCurrentView(true);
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
  if (currentMode !== 'part') return;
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

els.btnDownloadInspectStl.addEventListener('click', () => {
  if (!activeProject || !assembly) return;
  const part = assembly.parts.find(p => p.id === inspectPartId);
  if (!part) return;
  const res = exportSinglePartStl(part, activeProject.exportConfig?.stlHeaderPrefix || activeProject.shortName);
  showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
});

// Right Sidebar Tabs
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

// Reset
els.btnReset.addEventListener('click', () => {
  if (!activeProject) return;
  stateParams = activeProject.validateParams(activeProject.defaultParams);
  projectParamsCache.set(activeProject.id, stateParams);
  syncControlsFromParams();
  rebuildAssembly(true);
  showToast(activeProject.resetMessage || `Reset ${activeProject.name} to defaults`);
});

// Share / Save / Load Config
els.btnCopyLink.addEventListener('click', async () => {
  if (!activeProject || !stateParams) return;
  const token = activeProject.encodeParamsToString(stateParams);
  const hash = `#project=${encodeURIComponent(activeProject.id)}&cfg=${encodeURIComponent(token)}`;
  const url = `${window.location.origin}${window.location.pathname}${hash}`;
  if (!isProjectHidden(activeProject)) {
    window.history.replaceState(null, '', hash);
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Shareable parametric config URL copied to clipboard!');
  } catch {
    showToast('Shareable config URL ready!');
  }
});

els.btnExportJson.addEventListener('click', () => {
  if (!activeProject || !stateParams) return;
  const blob = new Blob([JSON.stringify(stateParams, null, 2)], { type: 'application/json' });
  const filename = activeProject.exportConfig?.jsonFilename
    ? activeProject.exportConfig.jsonFilename(stateParams)
    : `${activeProject.id}_config.json`;
  triggerBlobDownload(blob, filename);
  showToast('Saved parametric JSON config');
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

// Export Buttons
function downloadAllGaugeBoardsZip() {
  if (!activeProject || !assembly?.gauge?.parts?.length) return;
  const gParts = assembly.gauge.parts;
  const res = exportGaugeBoardsZip(gParts, {
    zipFilename: `${activeProject.id}_calibration_boards.zip`,
    headerPrefix: activeProject.exportConfig?.gaugeHeaderPrefix || `${activeProject.shortName} Calibration`
  });
  showToast(`Downloaded ${res.zipFilename} (${res.boardCount} boards + guide)!`);
}

function downloadActiveGaugeBoardStl() {
  if (!activeProject || !assembly?.gauge) return;
  const target = getActiveGaugePart();
  if (!target) return;
  const res = exportSinglePartStl(
    target,
    activeProject.exportConfig?.gaugeHeaderPrefix || `${activeProject.shortName} Calibration`
  );
  showToast(`Downloaded ${res.filename} (${(res.bytes / 1024).toFixed(1)} KB)`);
}

els.btnDownloadActiveGauge.addEventListener('click', downloadActiveGaugeBoardStl);
els.btnDownloadAllGauges.addEventListener('click', downloadAllGaugeBoardsZip);

els.btnExportGauge.addEventListener('click', () => {
  if (!activeProject || !assembly?.gauge) return;
  const gParts = assembly.gauge.parts || [];
  const multi = gParts.length > 1;
  const isSpecificBoard = multi && (activeGaugeBoardIndex >= 0 || Boolean(selectedGaugePartId));
  if (multi && !isSpecificBoard) {
    downloadAllGaugeBoardsZip();
  } else {
    downloadActiveGaugeBoardStl();
  }
});

els.btnExportPlate.addEventListener('click', () => {
  if (!activeProject || !assembly) return;
  const plate = assembly.packedPlates.plates[activePlateIndex];
  if (!plate) return;
  const exp = activeProject.exportConfig || {};
  const total = assembly.packedPlates.plateCount;
  const res = exportPackedPlateStl(plate, {
    stlHeader: exp.plateStlHeader
      ? exp.plateStlHeader(activePlateIndex, total, plate)
      : `${activeProject.name} Plate ${activePlateIndex + 1}/${total} (mm)`,
    buildFilename: (bb) => exp.plateFilename
      ? exp.plateFilename(activePlateIndex, total, bb, plate)
      : `${activeProject.id}_plate_${activePlateIndex + 1}of${total}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`
  });
  showToast(`Downloaded ${res.filename} (${res.count} parts, ${(res.bytes / 1024).toFixed(0)} KB)`);
});

els.btnExportZip.addEventListener('click', () => {
  if (!activeProject || !assembly) return;
  const exp = activeProject.exportConfig || {};
  const res = exportAssemblyZip(assembly.parts, {
    zipFilename: exp.zipFilename ? exp.zipFilename(stateParams) : `${activeProject.id}_stl_pack.zip`,
    readmeText: assembly.readmeText,
    configJson: stateParams,
    gaugeParts: assembly.gauge?.parts || [],
    includePackedBed: true,
    packedPlates: assembly.packedPlates,
    bedStlHeader: exp.bedStlHeader || `${activeProject.name} Print Plate`,
    packOptions: {
      bedWidth: stateParams.bedWidth,
      bedDepth: stateParams.bedDepth,
      bedHeight: stateParams.bedHeight,
      gap: exp.packGap || 5.5
    }
  });
  showToast(`Downloaded ${res.zipFilename} (${res.fileCount} files incl. STLs, plates, gauge & BOM)!`);
});

// =========================================================================
// Initial Boot
// =========================================================================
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

  const visible = getVisibleProjects();
  const hashInfo = parseUrlHash();

  // Only honor a URL hash target if it points to a currently visible (non-hidden) project!
  let initialProject = null;
  let initialParams = null;

  if (hashInfo.projectId) {
    const requested = getProjectById(hashInfo.projectId);
    if (requested && !isProjectHidden(requested)) {
      initialProject = requested;
      if (hashInfo.cfg) {
        try {
          initialParams = requested.decodeParamsFromString(hashInfo.cfg);
        } catch (err) {
          console.warn('Could not parse config from URL hash:', err);
        }
      }
    }
  }

  if (!initialProject) {
    initialProject = visible[0] || null;
  }

  renderProjectSidebar();
  if (initialProject) {
    selectProject(initialProject.id, initialParams);
  } else {
    clearActiveProject();
  }
})();
