/**
 * Project Versioning, Parameter Diffing & Verbose Export Filename Utilities.
 * Project-agnostic — works uniformly across every project in the Parametric 3D CAD Studio.
 */

const PARAM_ALIAS_MAP = {
  // Common tolerances & clearances
  bearingFitClearance: { file: 'bearFit', tag: 'BFIT' },
  absBearingShrinkagePct: { file: 'absShrk', tag: 'ABSS' },
  bearingSnapPreset: { file: 'snapMat', tag: 'SNPM' },
  bearingSnapLip: { file: 'snapLip', tag: 'SNAP' },
  tpuSnapLip: { file: 'tpuSnap', tag: 'TSNP' },
  boltClearance: { file: 'boltClr', tag: 'BOLT' },
  slidingClearance: { file: 'slideClr', tag: 'SLIDE' },
  gt2ToothClearance: { file: 'gt2Clr', tag: 'GT2C' },
  gt2ToothDepth: { file: 'gt2Dep', tag: 'GT2D' },
  bladeGuideClearance: { file: 'pinchClr', tag: 'PINCH' },
  vGuideRadialGap: { file: 'vGap', tag: 'VGAP' },
  fitClearance: { file: 'fitClr', tag: 'FIT' },
  threadClearance: { file: 'thrClr', tag: 'THRD' },
  slotClearance: { file: 'slotClr', tag: 'SLOT' },
  foilChannelClearance: { file: 'foilClr', tag: 'FCLR' },

  // Ring Saw presets & key dimensions
  bladePreset: { file: 'blade', tag: 'BLAD' },
  bearingPreset: { file: 'brg', tag: 'BRG' },
  motorPreset: { file: 'motor', tag: 'MOTR' },
  printerPreset: { file: 'bed', tag: 'BED' },
  bladeOD: { file: 'bladeOD', tag: 'BLOD' },
  bladeThickness: { file: 'bladeW', tag: 'BLW' },
  bladeRadialHeight: { file: 'bladeH', tag: 'BLH' },
  primaryBeltThick: { file: 'beltT', tag: 'BLTT' },
  driveWheelOD: { file: 'drvOD', tag: 'DRVO' },
  idlerWheelOD: { file: 'idlOD', tag: 'IDLO' },
  p5IdlerOD: { file: 'p5OD', tag: 'P5OD' },
  drivenPulleyTeeth: { file: 'drvT', tag: 'DRVT' },
  motorPulleyTeeth: { file: 'motT', tag: 'MOTT' },
  primaryTensionerPosMm: { file: 'p5Pos', tag: 'P5P' },
  gt2TensionerPosMm: { file: 'gt2Pos', tag: 'GT2P' },
  tableWidth: { file: 'tblW', tag: 'TBLW' },
  tableThickness: { file: 'tblT', tag: 'TBLT' },
  sumpWaterDepth: { file: 'water', tag: 'WATR' },
  wallThickness: { file: 'wall', tag: 'WALL' },
  stabilizerHeightMm: { file: 'stabH', tag: 'STBH' },
  useM4IdlerBushings: { file: 'm4Bush', tag: 'M4BS' },
  includeSplashHood: { file: 'hood', tag: 'HOOD' },
  includeBeltCover: { file: 'cover', tag: 'COVR' },
  includeUpperStabilizer: { file: 'stab', tag: 'STAB' },

  // Other studio projects
  fitPreset: { file: 'fit', tag: 'FITP' },
  openingPreset: { file: 'open', tag: 'OPEN' },
  cornerPreset: { file: 'corner', tag: 'CORN' },
  ductPreset: { file: 'duct', tag: 'DUCT' },
  layoutPreset: { file: 'layout', tag: 'LAY' },
  fastenerPreset: { file: 'fast', tag: 'FAST' },
  tSlotPreset: { file: 'tslot', tag: 'TSLT' },
  scalePreset: { file: 'scale', tag: 'SCAL' },
  foilPreset: { file: 'foil', tag: 'FOIL' },
  rollerPreset: { file: 'roller', tag: 'ROLR' },
  pumpPreset: { file: 'pump', tag: 'PUMP' },
  hostRimWidth: { file: 'rimW', tag: 'RIMW' },
  hostRimDepth: { file: 'rimD', tag: 'RIMD' },
  hostHeight: { file: 'hostH', tag: 'HSTH' },
  trayHeight: { file: 'trayH', tag: 'TRYH' },
  wallDraftDeg: { file: 'draft', tag: 'DRFT' },
  floorThickness: { file: 'floor', tag: 'FLR' },
  wallCornerRadius: { file: 'corR', tag: 'CORR' },
  floorRadius: { file: 'flrR', tag: 'FLRR' },
  protrusionWidth: { file: 'protW', tag: 'PRTW' },
  protrusionDepth: { file: 'protD', tag: 'PRTD' },
  protrusionOffsetX: { file: 'protX', tag: 'PRTX' },
  protrusionWallRadius: { file: 'pWallR', tag: 'PWLR' },
  protrusionTipRadius: { file: 'pTipR', tag: 'PTPR' },
  protrusionMatchesDraft: { file: 'pDraft', tag: 'PDRF' },
  enablePebbleFloor: { file: 'pebble', tag: 'PEBL' },
  pebbleSize: { file: 'pebSz', tag: 'PEBS' },
  pebbleDepth: { file: 'pebD', tag: 'PEBD' },
  pebbleMargin: { file: 'pebM', tag: 'PEBM' },
  rimBevel: { file: 'bevel', tag: 'BEVL' },
  slotHeight: { file: 'slotH', tag: 'SLTH' },
  targetAreaPct: { file: 'area', tag: 'AREA' },
  transitionLength: { file: 'loftL', tag: 'LOFT' },
  sealWidth: { file: 'sealW', tag: 'SELW' },
  sealHeight: { file: 'sealH', tag: 'SELH' },
  sealDepth: { file: 'sealD', tag: 'SELD' },
  sealLipWidth: { file: 'lipW', tag: 'LIPW' },
  sillClearance: { file: 'sill', tag: 'SILL' },
  cornerMargin: { file: 'jamb', tag: 'JAMB' },
  ductOD: { file: 'ductOD', tag: 'DCOD' },
  collarLength: { file: 'colL', tag: 'COLL' },
  longArmLength: { file: 'longL', tag: 'LNGL' },
  shortArmLength: { file: 'shortL', tag: 'SHRL' },
  armWidth: { file: 'armW', tag: 'ARMW' },
  armThickness: { file: 'armT', tag: 'ARMT' },
  lSquareLength: { file: 'sqL', tag: 'SQL' },
  boltHeadLength: { file: 'headL', tag: 'HDLN' },
  knobDia: { file: 'knobD', tag: 'KNBD' },
  knobHeight: { file: 'knobH', tag: 'KNBH' },
  foilWidth: { file: 'foilW', tag: 'FOLW' },
  glassThickness: { file: 'glass', tag: 'GLAS' },
  spoolOD: { file: 'splOD', tag: 'SPOD' },
  spoolCoreID: { file: 'splID', tag: 'SPID' },
  rollerOD: { file: 'rolOD', tag: 'RLOD' },
  bodyWidth: { file: 'bodyW', tag: 'BDYW' },
  baseThickness: { file: 'baseT', tag: 'BAST' },
  guideChannelLength: { file: 'chanL', tag: 'CHNL' },
  flangeDiameter: { file: 'flgOD', tag: 'FLOD' },
  flangeThickness: { file: 'flgT', tag: 'FLGT' },
  stemDiameter: { file: 'stemD', tag: 'STMD' },
  threadPitch: { file: 'pitch', tag: 'PTCH' },
  stemHeight: { file: 'stemH', tag: 'STMH' },
  nutDiameter: { file: 'nutD', tag: 'NUTD' },
  nutHeight: { file: 'nutH', tag: 'NUTH' },
  rimHeight: { file: 'rimH', tag: 'RIMH' },
  gasketThickness: { file: 'gskT', tag: 'GSKT' },
  gasketCount: { file: 'gskN', tag: 'GSKN' },
  washerThickness: { file: 'wshT', tag: 'WSHT' },
  filmThickness: { file: 'film', tag: 'FILM' },
  valveDiscThickness: { file: 'vlvT', tag: 'VLVT' },
  hoseBarbOD: { file: 'barb', tag: 'BARB' },

  // Grinder Splash Shield
  grinderPreset: { file: 'grndr', tag: 'GRND' },
  buildMode: { file: 'mode', tag: 'MODE' },
  enclosureWidth: { file: 'encW', tag: 'ENCW' },
  enclosureDepth: { file: 'encD', tag: 'ENCD' },
  enclosureHeight: { file: 'encH', tag: 'ENCH' },
  footSpacingX: { file: 'ftX', tag: 'FTX' },
  footSpacingY: { file: 'ftY', tag: 'FTY' },
  footDiameter: { file: 'ftDia', tag: 'FTD' },
  footClearance: { file: 'ftClr', tag: 'FTCL' },
  footOffsetY: { file: 'ftOff', tag: 'FTOF' },
  footDripRimHeight: { file: 'ftRim', tag: 'FTRM' },
  cordHoleDia: { file: 'crdD', tag: 'CRDD' },
  cordOffsetX: { file: 'crdX', tag: 'CRDX' },
  cordHeightZ: { file: 'crdZ', tag: 'CRDZ' },
  cordPassDia: { file: 'crdP', tag: 'CRDP' },
  includeCordGrommet: { file: 'grom', tag: 'GROM' },
  frontDripLipHeight: { file: 'lipH', tag: 'LIPH' },
  channelHeight: { file: 'chH', tag: 'CHH' },
  includeTopRimRails: { file: 'topR', tag: 'TOPR' },

  // GT2 Belt Grooving Jig (Zero-Hardware Mastercraft/Dremel Ring Saw Companion)
  noseThreadPreset: { file: 'nose', tag: 'NOSE' },
  noseThreadDia: { file: 'nosD', tag: 'NOSD' },
  noseThreadPitch: { file: 'nosP', tag: 'NOSP' },
  noseThreadLen: { file: 'nosL', tag: 'NOSL' },
  noseThreadClearance: { file: 'nosC', tag: 'NOSC' },
  depthThreadClearance: { file: 'depC', tag: 'DEPC' },
  beltWidth: { file: 'bltW', tag: 'BLTW' },
  beltThickness: { file: 'bltT', tag: 'BLTT' },
  beltToothHeight: { file: 'tthH', tag: 'TTHH' },
  grooveClearance: { file: 'grvC', tag: 'GRVC' },
  grooveDepth: { file: 'grvD', tag: 'GRVD' },
  burrOD: { file: 'burD', tag: 'BURD' },
  burrStickout: { file: 'burS', tag: 'BURS' },
  depthOffsetMm: { file: 'zOff', tag: 'ZOFF' },
  includeClampEar: { file: 'clmp', tag: 'CLMP' },
  includeDepthGauge: { file: 'dgag', tag: 'DGAG' },
  beltTrackClearance: { file: 'trkC', tag: 'TRKC' },
  beltVerticalClearance: { file: 'vrtC', tag: 'VRTC' },
  dovetailClearance: { file: 'dtClr', tag: 'DTCL' },

  // 10×10 Medical Capsule Filler
  capsuleSize: { file: 'capSz', tag: 'CAPSZ' },
  fastenerMode: { file: 'hw', tag: 'HWMOD' },
  boltHeadType: { file: 'm4hd', tag: 'M4HD' },
  bodyClearance: { file: 'bdyClr', tag: 'BDYC' },
  capClearance: { file: 'capClr', tag: 'CAPC' },
  bodyHeightTrim: { file: 'hTrim', tag: 'HTRM' },
  slideClearance: { file: 'sldClr', tag: 'SLDC' },
  springWallThick: { file: 'sprW', tag: 'SPRW' },
  pressStrokePct: { file: 'press', tag: 'PRSS' },
  gaugePreset: { file: 'gPre', tag: 'GPRE' },
  gaugeTolMin: { file: 'gMin', tag: 'GMIN' },
  gaugeTolStep: { file: 'gStp', tag: 'GSTP' },
  gaugeStepCount: { file: 'gCnt', tag: 'GCNT' },
  gaugeIncludeMiddleTest: { file: 'gMid', tag: 'GMID' },
  includeAlignmentTray: { file: 'tray', tag: 'TRAY' },
  includePowderGuard: { file: 'grd', tag: 'GRD' },
  includeTamper: { file: 'tamp', tag: 'TAMP' },
  includeSpreader: { file: 'sprd', tag: 'SPRD' },
  includeTpuFeet: { file: 'feet', tag: 'FEET' }
};

export function getProjectVersion(project) {
  const raw = String(project?.version || '1.0.0').trim().replace(/^v/i, '');
  return raw || '1.0.0';
}

function sanitizeToken(str) {
  return String(str)
    .trim()
    .replace(/[^a-zA-Z0-9.\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function makeFallbackFileKey(key) {
  const cleaned = String(key || '').replace(/^include/, 'inc').replace(/Preset$/, '');
  return cleaned.length <= 10 ? cleaned : cleaned.slice(0, 10);
}

function makeFallbackTagKey(key) {
  const parts = String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 5).toUpperCase();
  const abbrev = parts.map((w, idx) => (idx === 0 ? w.slice(0, 2) : w.slice(0, 2))).join('');
  return abbrev.slice(0, 5).toUpperCase();
}

function isToleranceParam(key, groupTitle = '') {
  const t = `${key} ${groupTitle}`.toLowerCase();
  return t.includes('tolerance') || t.includes('clearance') || t.includes('fit') || t.includes('gap');
}

function formatNumberClean(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 1e-6 && decimals === 0) return String(Math.round(n));
  const fixed = n.toFixed(Math.max(0, decimals));
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : '')) : fixed;
}

function formatValueForFile(val, spec) {
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') {
    const dec = spec?.decimals !== undefined ? spec.decimals : 2;
    const str = formatNumberClean(val, dec);
    return str.replace('-', 'm');
  }
  return sanitizeToken(String(val)).toLowerCase();
}

function formatValueForTag(val, spec) {
  if (typeof val === 'boolean') return val ? 'ON' : 'OFF';
  if (typeof val === 'number') {
    const dec = spec?.decimals !== undefined ? spec.decimals : 2;
    return formatNumberClean(val, dec);
  }
  const clean = String(val).toUpperCase().replace(/[^A-Z0-9.\-/]+/g, '');
  return clean.length > 9 ? clean.slice(0, 9) : clean;
}

function valuesEqual(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 1e-5;
  }
  return a === b;
}

/**
 * Extracts ordered, user-facing control metadata from a project definition.
 */
export function getProjectControlSpecs(project) {
  const specs = [];
  const seen = new Set();

  (project?.controls || []).forEach(group => {
    const gTitle = group.title || '';
    (group.presets || []).forEach(pr => {
      if (!pr.paramKey || seen.has(pr.paramKey)) return;
      seen.add(pr.paramKey);
      specs.push({
        key: pr.paramKey,
        kind: 'preset',
        label: pr.label || pr.paramKey,
        groupTitle: gTitle,
        isTolerance: isToleranceParam(pr.paramKey, gTitle)
      });
    });
    (group.sliders || []).forEach(sl => {
      if (!sl.key || seen.has(sl.key)) return;
      seen.add(sl.key);
      specs.push({
        key: sl.key,
        kind: 'slider',
        label: sl.label || sl.key,
        decimals: sl.decimals !== undefined ? sl.decimals : 2,
        unit: sl.unit || '',
        groupTitle: gTitle,
        isTolerance: isToleranceParam(sl.key, gTitle)
      });
    });
    (group.toggles || []).forEach(tg => {
      if (!tg.key || seen.has(tg.key)) return;
      seen.add(tg.key);
      specs.push({
        key: tg.key,
        kind: 'toggle',
        label: tg.label || tg.key,
        groupTitle: gTitle,
        isTolerance: isToleranceParam(tg.key, gTitle)
      });
    });
  });

  return specs;
}

/**
 * Computes full active-vs-default settings report for filenames, JSON metadata, README, and 3D Spec Tag.
 */
export function getExportSettingsReport(project, rawParams) {
  const version = getProjectVersion(project);
  const validate = typeof project?.validateParams === 'function'
    ? project.validateParams
    : (x) => ({ ...(project?.defaultParams || {}), ...(x || {}) });

  const defaults = validate(project?.defaultParams || {});
  const active = validate(rawParams || {});
  const specs = getProjectControlSpecs(project);

  // If a preset changed, track which derived keys were set purely by that preset vs overridden
  const entries = [];
  const usedTagKeys = new Set();

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const val = active[spec.key];
    const defVal = defaults[spec.key];
    if (val === undefined) continue;

    const alias = PARAM_ALIAS_MAP[spec.key];
    const fileKey = alias ? alias.file : makeFallbackFileKey(spec.key);
    let tagKey = alias ? alias.tag : makeFallbackTagKey(spec.key);
    if (usedTagKeys.has(tagKey)) {
      let n = 2;
      while (usedTagKeys.has(`${tagKey.slice(0, 4)}${n}`)) n++;
      tagKey = `${tagKey.slice(0, 4)}${n}`;
    }
    usedTagKeys.add(tagKey);

    const changed = !valuesEqual(val, defVal);
    entries.push({
      key: spec.key,
      fileKey,
      tagKey,
      label: spec.label,
      kind: spec.kind,
      isTolerance: spec.isTolerance,
      value: val,
      defaultValue: defVal,
      fileVal: formatValueForFile(val, spec),
      tagVal: formatValueForTag(val, spec),
      changed
    });
  }

  // Sort modified entries: tolerances first, then presets, then sliders, then toggles
  const kindRank = { preset: 1, slider: 2, toggle: 3 };
  const modified = entries
    .filter(e => e.changed)
    .sort((a, b) => {
      if (a.isTolerance !== b.isTolerance) return a.isTolerance ? -1 : 1;
      const ra = kindRank[a.kind] || 9;
      const rb = kindRank[b.kind] || 9;
      return ra - rb;
    });

  return {
    projectId: project?.id || 'cad-project',
    projectName: project?.name || 'CAD Project',
    shortName: project?.shortName || project?.id || 'CAD',
    version,
    defaults,
    active,
    entries,
    modified
  };
}

/**
 * Builds the version + adjusted-settings suffix, e.g.:
 *   "v1.0.0" (when all defaults)
 *   "v1.0.0_bearFit0.16_boltClr0.24_slideClr0.3" (when adjusted)
 */
export function buildVerboseSuffix(project, params, opts = {}) {
  const { maxLen = 115 } = opts;
  const report = getExportSettingsReport(project, params);
  const tokens = [`v${report.version}`];
  let len = tokens[0].length;
  let omitted = 0;

  for (let i = 0; i < report.modified.length; i++) {
    const m = report.modified[i];
    const tok = `${m.fileKey}${m.fileVal}`;
    const reserve = (i < report.modified.length - 1) ? 10 : 0;
    if (len + 1 + tok.length + reserve <= maxLen) {
      tokens.push(tok);
      len += 1 + tok.length;
    } else {
      omitted = report.modified.length - i;
      break;
    }
  }

  if (omitted > 0) {
    tokens.push(`plus${omitted}mod`);
  }

  return {
    suffix: tokens.join('_'),
    report
  };
}

/**
 * Injects `_v<version>[_<adjusted_settings>]` right before the file extension.
 * Safe for nested zip paths (e.g. `stl/throat/03_cframe_drive_spine.stl`).
 */
export function decorateFilename(rawPath, project, params, opts = {}) {
  const str = String(rawPath || 'export.stl');
  const lastDot = str.lastIndexOf('.');
  const lastSlash = Math.max(str.lastIndexOf('/'), str.lastIndexOf('\\'));
  const hasExt = lastDot > lastSlash;
  const stem = hasExt ? str.slice(0, lastDot) : str;
  const ext = hasExt ? str.slice(lastDot) : '';
  const { suffix } = buildVerboseSuffix(project, params, opts);
  return `${stem}_${suffix}${ext}`;
}

/**
 * Builds a concise ≤80-byte binary STL header embedding project version and modified settings.
 */
export function buildExportStlHeader(prefix, partName, project, params) {
  const { report } = buildVerboseSuffix(project, params, { maxLen: 40 });
  const modStr = report.modified.length > 0
    ? ` [${report.modified.slice(0, 3).map(m => `${m.tagKey}=${m.tagVal}`).join(' ')}]`
    : '';
  const base = prefix ? `${prefix} v${report.version}${modStr} - ${partName} (mm)` : `${partName} v${report.version}${modStr} (mm)`;
  return base.slice(0, 79);
}

/**
 * Builds an enriched JSON export payload with project version & modified-settings summary
 * while staying 100% compatible with every project's `decodeParamsFromString`.
 */
export function buildVersionedConfigPayload(project, params) {
  const report = getExportSettingsReport(project, params);
  const modifiedMap = {};
  report.modified.forEach(m => {
    modifiedMap[m.key] = { value: m.value, default: m.defaultValue };
  });
  return {
    ...report.active,
    _meta: {
      projectId: report.projectId,
      projectName: report.projectName,
      version: report.version,
      modifiedCount: report.modified.length,
      modifiedParams: modifiedMap
    }
  };
}

/**
 * Formats a short human-readable summary pill for the Export UI bar.
 */
export function formatExportBadgeText(project, params) {
  const report = getExportSettingsReport(project, params);
  if (report.modified.length === 0) {
    return `v${report.version} • defaults`;
  }
  const preview = report.modified.slice(0, 3).map(m => `${m.fileKey}=${m.fileVal}`).join(', ');
  const extra = report.modified.length > 3 ? ` +${report.modified.length - 3}` : '';
  return `v${report.version} • ${report.modified.length} mod (${preview}${extra})`;
}
