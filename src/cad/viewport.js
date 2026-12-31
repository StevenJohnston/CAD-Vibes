/**
 * Reusable Interactive Three.js CAD Viewport (ES Module).
 * Project-agnostic — renders any PrintablePart[] catalog across 5 CAD modes:
 *   'assembled' | 'exploded' | 'part' | 'bed' | 'gauge'
 * Ported & generalized from peaceful-pascal/index.html (L8370-L8500, L8559-L8572, L9451+).
 *
 * Performance architecture:
 *   - Caches Three.js BufferGeometry per ManifoldMeshBuilder across mode switches & view updates
 *   - Caches EdgesGeometry per BufferGeometry & shares it across selection + X-ray outlines
 *   - Supports zero-rebuild in-place updates for explode slider, part selection, cutaway,
 *     wireframe, visibility/hide, and custom part colors
 *   - Renders on demand (0% GPU/CPU burn when idle; wakes immediately on OrbitControls/animation/edits)
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function easeInOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) * 0.5;
}

/**
 * Evaluates a multi-waypoint CAD offset polyline [[dx,dy,dz], ..., [0,0,0]] at normalized u in [0, 1].
 * For 2-point paths, applies smooth cubic ease-in-out.
 * For 3+ point kinematic paths (e.g. bayonet push + drop, worktable hook + drop), allocates time
 * proportionally across segments (with a minimum segment floor so short locking drops remain clear)
 * and eases each stage distinctly so every mechanical motion reads clearly.
 */
export function evalWaypointPath(waypoints, u, segFractions = null) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) return [0, 0, 0];
  if (waypoints.length === 1) return [waypoints[0][0] || 0, waypoints[0][1] || 0, waypoints[0][2] || 0];
  const clamped = Math.max(0, Math.min(1, u));
  if (clamped <= 0) return [waypoints[0][0] || 0, waypoints[0][1] || 0, waypoints[0][2] || 0];
  if (clamped >= 1) {
    const last = waypoints[waypoints.length - 1];
    return [last[0] || 0, last[1] || 0, last[2] || 0];
  }

  if (waypoints.length === 2) {
    const e = easeInOutCubic(clamped);
    const a = waypoints[0];
    const b = waypoints[1];
    return [
      a[0] + (b[0] - a[0]) * e,
      a[1] + (b[1] - a[1]) * e,
      a[2] + (b[2] - a[2]) * e
    ];
  }

  // Explicit segment fractions (e.g. uniform 1/N for a densely sampled
  // path that must stay parameter-locked to another clip) override the
  // length-derived weights below.
  if (Array.isArray(segFractions) && segFractions.length === waypoints.length - 1) {
    let acc = 0;
    for (let i = 0; i < segFractions.length; i++) {
      const frac = segFractions[i];
      const nextAcc = acc + frac;
      if (u <= nextAcc || i === segFractions.length - 1) {
        const localU = frac > 1e-6 ? Math.max(0, Math.min(1, (u - acc) / frac)) : 1;
        const e = easeInOutCubic(localU);
        const a = waypoints[i];
        const b = waypoints[i + 1];
        return [
          a[0] + (b[0] - a[0]) * e,
          a[1] + (b[1] - a[1]) * e,
          a[2] + (b[2] - a[2]) * e
        ];
      }
      acc = nextAcc;
    }
    return [0, 0, 0];
  }

  const segWeights = [];
  let totalW = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const len = Math.hypot((b[0] - a[0]) || 0, (b[1] - a[1]) || 0, (b[2] - a[2]) || 0);
    // Dwells (duplicate waypoints) get a clear pause; real moves keep a small
    // floor so short shakes/presses stay snappy instead of mushy.
    const w = len === 0 ? 14 : Math.max(len, 6);
    segWeights.push(w);
    totalW += w;
  }

  let acc = 0;
  for (let i = 0; i < segWeights.length; i++) {
    const frac = segWeights[i] / totalW;
    const nextAcc = acc + frac;
    if (clamped <= nextAcc || i === segWeights.length - 1) {
      const localU = frac > 1e-6 ? Math.max(0, Math.min(1, (clamped - acc) / frac)) : 1;
      const e = easeInOutCubic(localU);
      const a = waypoints[i];
      const b = waypoints[i + 1];
      return [
        a[0] + (b[0] - a[0]) * e,
        a[1] + (b[1] - a[1]) * e,
        a[2] + (b[2] - a[2]) * e
      ];
    }
    acc = nextAcc;
  }
  return [0, 0, 0];
}

export class CADViewport {
  /**
   * @param {HTMLElement} container
   * @param {object} [opts]
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.onSelectPart = opts.onSelectPart || null;
    this.onGuideApproachChange = opts.onGuideApproachChange || null;
    this.onGuideProgressChange = opts.onGuideProgressChange || null;
    this.onGuideSequenceState = opts.onGuideSequenceState || null;

    this.mode = 'assembled';
    this.cutaway = false;
    this.showHardware = true;
    this.showWireframe = false;
    this.animateParts = false;
    this.explodeFactor = 1.0;
    this.animationSpeed = 3.2; // rad/s base drive speed
    this.selectedPartId = null;
    this.selectedPartIds = new Set();
    this.hoveredPartIds = new Set();
    this.guideState = null;
    this.hiddenPartIds = new Set();
    this.searchMatchedIds = null;
    this.searchForceShowIds = null;
    this.colorOverrides = new Map();

    this._animatedEntries = [];
    this._pickableMeshes = [];
    this._partMeshesById = new Map();
    this._partEntries = []; // [{ part, holder, spinGroup, mesh, mat, parent, leaderLine, forceOpaque, isGuideActive, guideClip }]
    this._guideExtraObjects = []; // extraCadObjects from the last guide renderScene (progress-animated overlays hook in here)
    this._selectionLines = [];
    this._guideHighlightLines = [];
    this._movingHighlightLines = [];
    this._movingPartIds = new Set();
    this._hoverHighlightLines = [];
    this._guideSeq = null;
    this._lastSeqNotifyAt = 0;
    this._orbitSwingSign = 1;
    this._cameraTween = null;
    this._geoCache = new Map(); // ManifoldMeshBuilder -> THREE.BufferGeometry
    this._edgeGeoCache = new WeakMap(); // THREE.BufferGeometry -> THREE.EdgesGeometry
    this._passedThroughIds = new Set();
    this._cameraMovedSincePick = true;
    this._pickSession = null;
    this._lastNormalPick = null;
    this._clock = new THREE.Clock();
    this._animId = null;
    this._needsRender = true;
    this._bedGridGroup = null;
    this._lastBedConfig = { width: 340, depth: 320, height: 340, showBuildVolume: false };
    this._pointerDownPos = null;
    this._boundWindowPointerMove = null;
    this._boundWindowPointerUp = null;

    this._initScene();
    this._bindEvents();
    this._startLoop();
  }

  requestRender() {
    this._needsRender = true;
  }

  /** 'guide' (Build Guide) and 'demo' (Usage Demonstration) share one engine. */
  isGuideMode(mode = this.mode) {
    return mode === 'guide' || mode === 'demo';
  }

  _initScene() {
    const w = Math.max(300, this.container.clientWidth || 800);
    const h = Math.max(260, this.container.clientHeight || 600);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d16);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.5, 6000);
    this.camera.position.set(240, 210, 290);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxDistance = 2400;
    this.controls.minDistance = 20;
    this.controls.addEventListener('change', () => {
      this._needsRender = true;
    });

    // Studio 3-point CAD lighting
    this.scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.45);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(180, 280, 220);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
    rimLight.position.set(-220, 140, -180);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x818cf8, 0.42);
    fillLight.position.set(60, -120, 160);
    this.scene.add(fillLight);

    this._bedGridGroup = new THREE.Group();
    this.scene.add(this._bedGridGroup);
    this._rebuildBedGrid(340, 320, 340, false, true);

    // Master CAD Z-up -> Three.js Y-up group:
    // Pure right-handed rotation Rx(-90 deg) maps CAD (x, y, z) -> Three (x, z, -y)
    this.cadRoot = new THREE.Group();
    this.cadRoot.rotation.x = -Math.PI * 0.5;
    this.scene.add(this.cadRoot);

    this.overlayGroup = new THREE.Group();
    this.cadRoot.add(this.overlayGroup);

    this.partsGroup = new THREE.Group();
    this.cadRoot.add(this.partsGroup);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
  }

  resetClickThrough() {
    this._passedThroughIds.clear();
    this._pickSession = null;
    this._lastNormalPick = null;
    this._cameraMovedSincePick = true;
  }

  _getResolvedColor(part) {
    if (this.colorOverrides && this.colorOverrides.has(part.id)) {
      return this.colorOverrides.get(part.id);
    }
    return part.color;
  }

  _getOrCreateGeometry(meshBuilder) {
    let geo = this._geoCache.get(meshBuilder);
    if (!geo) {
      geo = meshBuilder.toThreeBufferGeometry(false);
      this._geoCache.set(meshBuilder, geo);
    }
    return geo;
  }

  _getOrCreateEdgeGeometry(geo) {
    let edgeGeo = this._edgeGeoCache.get(geo);
    if (!edgeGeo) {
      edgeGeo = new THREE.EdgesGeometry(geo, 32);
      this._edgeGeoCache.set(geo, edgeGeo);
    }
    return edgeGeo;
  }

  _pruneGeoCache(keepMeshes) {
    if (this._geoCache.size === 0) return;
    for (const [mb, geo] of this._geoCache.entries()) {
      if (!keepMeshes.has(mb)) {
        const edgeGeo = this._edgeGeoCache.get(geo);
        if (edgeGeo) {
          edgeGeo.dispose();
          this._edgeGeoCache.delete(geo);
        }
        geo.dispose();
        this._geoCache.delete(mb);
      }
    }
  }

  /**
   * Immediately updates the rendered material color of a part in place (no geometry rebuild).
   * @param {string} partId
   * @param {number} colorHex
   */
  setPartColor(partId, colorHex) {
    const meshes = this._partMeshesById.get(partId);
    if (!meshes) return;
    for (let i = 0; i < meshes.length; i++) {
      const mat = meshes[i].material;
      if (mat && mat.color) {
        mat.color.setHex(colorHex);
      }
    }
    this._needsRender = true;
  }

  /**
   * Immediately updates multi-part selection highlight outlines in place (zero scene rebuild).
   * @param {Iterable<string>|null|undefined} partIds
   * @param {string|null} [primaryPartId]
   */
  setSelectedParts(partIds, primaryPartId = null) {
    const next = new Set();
    if (partIds) {
      for (const id of partIds) {
        if (id) next.add(id);
      }
    }
    this.selectedPartIds = next;
    if (primaryPartId && next.has(primaryPartId)) {
      this.selectedPartId = primaryPartId;
    } else if (next.size > 0) {
      let last = null;
      for (const id of next) last = id;
      this.selectedPartId = last;
    } else {
      this.selectedPartId = null;
    }
    this._refreshSelectionOutlines();
    this._needsRender = true;
  }

  /**
   * Immediately updates single-part selection highlight outlines in place (zero scene rebuild).
   */
  setSelectedPart(partId) {
    this.setSelectedParts(partId ? [partId] : [], partId || null);
  }

  /**
   * Immediately highlights one or more hovered parts (e.g. from Build Guide chips/steps) in place.
   */
  setHoveredParts(partIds) {
    const next = new Set(Array.isArray(partIds) ? partIds : (partIds ? [partIds] : []));
    if (next.size === this.hoveredPartIds.size && Array.from(next).every(id => this.hoveredPartIds.has(id))) {
      return;
    }
    this.hoveredPartIds = next;
    this._refreshHoverOutlines();
    this._needsRender = true;
  }

  /**
   * Updates interactive Build Guide clip timeline progress (0 = staged, 1 = seated) in place.
   * When `onlyPartIds` (a Set) is provided, only matching clips animate across [0, 1] while
   * all other parts remain cleanly seated at [0, 0, 0].
   */
  setGuideProgress(progress, { stopSeq = true, onlyPartIds = null } = {}) {
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    if (stopSeq) {
      this._guideSeq = null;
    }
    if (this.guideState) {
      this.guideState.progress = p;
    }
    if (!this.isGuideMode()) {
      this._needsRender = true;
      return { activeClipLabel: '', activePartIds: [] };
    }

    const nextMoving = new Set();
    const activeLabels = [];
    let primaryLabel = '';

    // Compute normalized [subMinT0, subMaxT1] for targeted multi-part subsets so group plays cascade smoothly!
    let subMinT0 = Infinity;
    let subMaxT1 = -Infinity;
    if (onlyPartIds && onlyPartIds.size > 1) {
      for (let i = 0; i < this._partEntries.length; i++) {
        const entry = this._partEntries[i];
        if (entry.guideClip && onlyPartIds.has(entry.part.id)) {
          subMinT0 = Math.min(subMinT0, entry.guideClip.t0 ?? 0);
          subMaxT1 = Math.max(subMaxT1, entry.guideClip.t1 ?? 1);
        }
      }
    }
    const hasSubWindow = Number.isFinite(subMinT0) && Number.isFinite(subMaxT1) && (subMaxT1 - subMinT0) > 0.001;

    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      const { part, holder, spinGroup, leaderLine, guideClip } = entry;
      if (!guideClip) continue;

      const at = part.assemblyTransform;
      const inSubset = !onlyPartIds || onlyPartIds.has(part.id);

      let localU = 1;
      if (inSubset) {
        if (onlyPartIds && !hasSubWindow) {
          localU = p;
        } else {
          const rawT0 = guideClip.t0 ?? 0;
          const rawT1 = guideClip.t1 ?? 1;
          const t0 = hasSubWindow ? (rawT0 - subMinT0) / (subMaxT1 - subMinT0) : rawT0;
          const t1 = hasSubWindow ? (rawT1 - subMinT0) / (subMaxT1 - subMinT0) : rawT1;
          const span = Math.max(0.001, t1 - t0);
          if (p <= t0) localU = 0;
          else if (p >= t1) localU = 1;
          else localU = (p - t0) / span;
        }
      }

      const [dx, dy, dz] = evalWaypointPath(guideClip.waypoints, localU, guideClip.segFractions);
      holder.position.set(at.position[0] + dx, at.position[1] + dy, at.position[2] + dz);

      // Optional threaded spin rotation (bolts, nuts, tensioner knobs, drain handle)
      if (guideClip.spin && spinGroup) {
        const turns = Number(guideClip.spin.turns) || 0;
        const axis = guideClip.spin.axis || 'z';
        const angle = guideClip.spin.mode === 'return'
          ? Math.sin(Math.max(0, Math.min(1, localU)) * Math.PI) * turns * Math.PI * 2
          : guideClip.spin.mode === 'hold'
            ? easeInOutCubic(Math.max(0, Math.min(1, localU))) * turns * Math.PI * 2
            : guideClip.spin.mode === 'pre'
              ? turns * Math.PI * 2 // already flipped: stay at full angle for the whole clip
              : (1 - easeInOutCubic(localU)) * turns * Math.PI * 2;
        spinGroup.rotation.set(
          axis === 'x' ? angle : 0,
          axis === 'y' ? angle : 0,
          axis === 'z' ? angle : 0
        );
      }

      const isMoving = inSubset && localU > 0.001 && localU < 0.995;
      if (isMoving) {
        nextMoving.add(part.id);
        if (guideClip.label && !activeLabels.includes(guideClip.label)) {
          activeLabels.push(guideClip.label);
        }
      }

      if (leaderLine) {
        const showLine = holder.visible && inSubset && localU < 0.985;
        leaderLine.visible = showLine;
        if (showLine && leaderLine.material) {
          leaderLine.material.color.setHex(isMoving ? 0xfbbf24 : 0x34d399);
          leaderLine.material.opacity = isMoving
            ? Math.max(0.2, 0.85 * (1 - localU * 0.65))
            : 0.42;
        }
      }
    }

    if (activeLabels.length > 0) {
      primaryLabel = activeLabels.length > 1
        ? `${activeLabels[0]} (+${activeLabels.length - 1})`
        : activeLabels[0];
    }

    // Update golden moving-part highlight outlines only when the moving set changes
    let movingChanged = nextMoving.size !== this._movingPartIds.size;
    if (!movingChanged) {
      for (const id of nextMoving) {
        if (!this._movingPartIds.has(id)) {
          movingChanged = true;
          break;
        }
      }
    }
    if (movingChanged) {
      this._movingPartIds = nextMoving;
      this._refreshMovingHighlights();
    }

    this._updateGuideExtras(p);

    if (stopSeq && this.onGuideSequenceState) {
      this.onGuideSequenceState({
        phase: p >= 0.999 ? 'done' : 'idle',
        progress: p,
        pauseRemaining: 0,
        pauseDuration: 0,
        activeClipLabel: primaryLabel,
        activePartIds: Array.from(nextMoving),
        onlyPartIds: onlyPartIds ? Array.from(onlyPartIds) : null
      });
    }

    this._needsRender = true;
    return { activeClipLabel: primaryLabel, activePartIds: Array.from(nextMoving) };
  }

  /**
   * Plays the full choreographed Build Guide sequence:
   *   1) Smooth spherical camera rotation to frame the active step / part(s)
   *   2) Exact wall-clock pause (default 0.5 seconds) with parts staged & trajectory lines visible
   *   3) Sequential / multi-waypoint / threaded-spin part installation animation (progress 0 -> 1)
   */
  playGuideSequence({
    pauseDuration = 0.5,
    animDuration = 1.6,
    cameraDuration = 0.85,
    focusPartIds = null,
    cameraDir = null,
    onlyPartIds = null,
    rotateCamera = true,
    ensureVisibleRotation = true,
    margin = 1.24,
    minDist = 92
  } = {}) {
    if (!this.isGuideMode()) return;

    const onlySet = (onlyPartIds && onlyPartIds.length > 0)
      ? new Set(onlyPartIds)
      : (onlyPartIds instanceof Set && onlyPartIds.size > 0 ? onlyPartIds : null);

    // Stage target clip(s) at t=0 immediately (all others remain seated when onlySet is active)
    this._guideSeq = null;
    this.setGuideProgress(0, { stopSeq: false, onlyPartIds: onlySet });

    let startedCam = false;
    if (rotateCamera && cameraDir) {
      startedCam = this.focusCameraOnPartIds(focusPartIds, cameraDir, {
        animate: true,
        duration: cameraDuration,
        margin,
        minDist,
        ensureVisibleRotation
      });
    }

    const pauseSec = Math.max(0, Number(pauseDuration) || 0);
    const now = performance.now();
    this._guideSeq = {
      phase: startedCam ? 'rotating' : (pauseSec > 0 ? 'pausing' : 'animating'),
      pauseDuration: pauseSec,
      pauseStartMs: now,
      animDuration: Math.max(0.45, Number(animDuration) || 1.5),
      animStartMs: now,
      onlyPartIds: onlySet,
      progress: 0
    };
    this._lastSeqNotifyAt = 0;

    if (this.onGuideProgressChange) this.onGuideProgressChange(0);
    if (this.onGuideApproachChange) this.onGuideApproachChange(1);
    this._notifyGuideSeqState(true, '', []);
    this._needsRender = true;
  }

  stopGuideSequence() {
    this._guideSeq = null;
    if (this._movingPartIds.size > 0) {
      this._movingPartIds.clear();
      this._clearMovingHighlights();
    }
    this._needsRender = true;
  }

  _notifyGuideSeqState(force = false, activeClipLabel = '', activePartIds = []) {
    if (!this.onGuideSequenceState || !this._guideSeq) return;
    const now = performance.now();
    if (!force && (now - this._lastSeqNotifyAt) < 70) return;
    this._lastSeqNotifyAt = now;
    const seq = this._guideSeq;
    const pauseRemaining = seq.phase === 'pausing'
      ? Math.max(0, seq.pauseDuration - (now - seq.pauseStartMs) / 1000)
      : (seq.phase === 'rotating' ? seq.pauseDuration : 0);
    this.onGuideSequenceState({
      phase: seq.phase,
      progress: seq.progress,
      pauseRemaining,
      pauseDuration: seq.pauseDuration,
      activeClipLabel,
      activePartIds,
      onlyPartIds: seq.onlyPartIds ? Array.from(seq.onlyPartIds) : null
    });
  }

  /**
   * Drives progress-animated overlay objects (e.g. sample capsules that
   * pour into the Alignment Tray, shake with it, then flip/settle). The
   * overlay's `userData.updateSamplePose(progress, trayOffset)` receives
   * the Alignment Tray's current clip offset (holder − assemblyTransform),
   * or null when no tray entry is rendered.
   */
  _updateGuideExtras(p) {
    if (!this._guideExtraObjects || this._guideExtraObjects.length === 0) return;
    let trayOffset = null;
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (entry.part && entry.part.id === 'alignment_tray' && entry.holder) {
        const at = entry.part.assemblyTransform || { position: [0, 0, 0] };
        trayOffset = [
          entry.holder.position.x - (at.position[0] || 0),
          entry.holder.position.y - (at.position[1] || 0),
          entry.holder.position.z - (at.position[2] || 0)
        ];
        break;
      }
    }
    for (const obj of this._guideExtraObjects) {
      if (obj && obj.userData && typeof obj.userData.updateSamplePose === 'function') {
        obj.userData.updateSamplePose(p, trayOffset);
      }
    }
  }

  /**
   * Toggles ghosting of previously installed parts in Build Guide mode in place (zero scene rebuild).
   */
  setGuideGhostPrior(enabled) {
    if (!this.guideState) return;
    this.guideState.ghostPrior = Boolean(enabled);
    if (!this.isGuideMode()) return;
    for (let i = 0; i < this._partEntries.length; i++) {
      const { part, mat, isGuideActive } = this._partEntries[i];
      if (isGuideActive) continue;
      const isGhost = this.guideState.ghostPrior || (this.cutaway && part.cutawayGroup);
      const baseOpacity = isGhost ? Math.min(part.opacity, 0.24) : part.opacity;
      const transparent = baseOpacity < 0.99;
      mat.opacity = baseOpacity;
      mat.transparent = transparent;
      mat.depthWrite = !transparent;
      mat.roughness = isGhost ? 0.35 : part.roughness;
      mat.metalness = isGhost ? 0.05 : part.metalness;
      mat.side = transparent ? THREE.DoubleSide : THREE.FrontSide;
      mat.needsUpdate = true;
    }
    this._needsRender = true;
  }

  /**
   * Immediately updates explode positions and leader lines in place (60 FPS smooth slider drag).
   */
  setExplodeFactor(factor) {
    this.explodeFactor = Math.max(0, Math.min(1, Number(factor) || 0));
    if (this.mode !== 'exploded') {
      this._needsRender = true;
      return;
    }
    const exp = this.explodeFactor;
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      const { part, holder, leaderLine } = entry;
      const at = part.assemblyTransform;
      const eo = part.explodedOffset;
      const px = at.position[0] + eo[0] * exp;
      const py = at.position[1] + eo[1] * exp;
      const pz = at.position[2] + eo[2] * exp;
      holder.position.set(px, py, pz);

      if (leaderLine) {
        const showLine = holder.visible && exp > 0.05;
        leaderLine.visible = showLine;
        if (showLine) {
          const posAttr = leaderLine.geometry.getAttribute('position');
          posAttr.setXYZ(1, px, py, pz);
          posAttr.needsUpdate = true;
        }
      }
    }
    this._needsRender = true;
  }

  /**
   * Immediately toggles cutaway X-ray transparency on existing materials (zero scene rebuild).
   */
  setCutaway(enabled) {
    this.cutaway = Boolean(enabled);
    for (let i = 0; i < this._partEntries.length; i++) {
      const { part, mat, forceOpaque, isGuideActive } = this._partEntries[i];
      if (forceOpaque) continue;
      if (this.isGuideMode()) {
        if (isGuideActive) continue;
        const isGhost = Boolean(this.guideState?.ghostPrior) || (this.cutaway && part.cutawayGroup);
        const baseOpacity = isGhost ? Math.min(part.opacity, 0.24) : part.opacity;
        const transparent = baseOpacity < 0.99;
        mat.opacity = baseOpacity;
        mat.transparent = transparent;
        mat.depthWrite = !transparent;
        mat.roughness = isGhost ? 0.35 : part.roughness;
        mat.metalness = isGhost ? 0.05 : part.metalness;
        mat.side = transparent ? THREE.DoubleSide : THREE.FrontSide;
        mat.needsUpdate = true;
        continue;
      }
      if (!part.cutawayGroup) continue;
      const isCutawayGhost = this.cutaway && part.cutawayGroup;
      const baseOpacity = isCutawayGhost ? Math.min(part.opacity, 0.22) : part.opacity;
      const transparent = baseOpacity < 0.99;
      mat.opacity = baseOpacity;
      mat.transparent = transparent;
      mat.depthWrite = !transparent;
      mat.roughness = isCutawayGhost ? 0.25 : part.roughness;
      mat.metalness = isCutawayGhost ? 0.05 : part.metalness;
      mat.side = transparent ? THREE.DoubleSide : THREE.FrontSide;
      mat.needsUpdate = true;
    }
    this._needsRender = true;
  }

  /**
   * Immediately toggles wireframe mode on existing materials (zero scene rebuild).
   */
  setWireframe(enabled) {
    this.showWireframe = Boolean(enabled);
    for (let i = 0; i < this._partEntries.length; i++) {
      this._partEntries[i].mat.wireframe = this.showWireframe;
    }
    this._refreshGuideHighlights();
    this._refreshMovingHighlights();
    this._refreshSelectionOutlines();
    this._refreshHoverOutlines();
    this._needsRender = true;
  }

  _isPartVisible(part) {
    if (this.hiddenPartIds && this.hiddenPartIds.has(part.id)) return false;
    if (this.searchMatchedIds instanceof Set) {
      if (!this.searchMatchedIds.has(part.id)) return false;
      if (this.searchForceShowIds instanceof Set && this.searchForceShowIds.has(part.id)) return true;
    }
    return Boolean(part.printable || this.showHardware);
  }

  /**
   * Immediately toggles hardware / hidden / search-filtered part visibility in place (zero scene rebuild).
   */
  setVisibilityState({ showHardware, hiddenPartIds, searchMatchedIds, searchForceShowIds } = {}) {
    if (showHardware !== undefined) this.showHardware = Boolean(showHardware);
    if (hiddenPartIds instanceof Set) this.hiddenPartIds = hiddenPartIds;
    if (searchMatchedIds !== undefined) {
      this.searchMatchedIds = searchMatchedIds instanceof Set ? searchMatchedIds : null;
    }
    if (searchForceShowIds !== undefined) {
      this.searchForceShowIds = searchForceShowIds instanceof Set ? searchForceShowIds : null;
    }

    if (this.mode !== 'assembled' && this.mode !== 'exploded') {
      this._needsRender = true;
      return;
    }

    this._pickableMeshes.length = 0;
    const exp = this.mode === 'exploded' ? this.explodeFactor : 0;
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      const { part, holder, mesh, leaderLine } = entry;
      const visible = this._isPartVisible(part);
      holder.visible = visible;
      if (visible) {
        this._pickableMeshes.push(mesh);
      }
      if (leaderLine) {
        leaderLine.visible = visible && exp > 0.05;
      }
    }
    this._refreshSelectionOutlines();
    this._needsRender = true;
  }

  _clearSelectionOutlines() {
    for (let i = 0; i < this._selectionLines.length; i++) {
      const line = this._selectionLines[i];
      if (line.parent) line.parent.remove(line);
      if (line.material) line.material.dispose();
    }
    this._selectionLines.length = 0;
  }

  _clearGuideHighlights() {
    for (let i = 0; i < this._guideHighlightLines.length; i++) {
      const line = this._guideHighlightLines[i];
      if (line.parent) line.parent.remove(line);
      if (line.material) line.material.dispose();
    }
    this._guideHighlightLines.length = 0;
  }

  _clearMovingHighlights() {
    for (let i = 0; i < this._movingHighlightLines.length; i++) {
      const line = this._movingHighlightLines[i];
      if (line.parent) line.parent.remove(line);
      if (line.material) line.material.dispose();
    }
    this._movingHighlightLines.length = 0;
  }

  _refreshMovingHighlights() {
    this._clearMovingHighlights();
    if (!this.isGuideMode() || this._movingPartIds.size === 0 || this.showWireframe) return;

    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible || !this._movingPartIds.has(entry.part.id)) continue;

      const edgeGeo = this._getOrCreateEdgeGeometry(entry.mesh.geometry);
      const goldLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.96 })
      );
      entry.parent.add(goldLine);
      this._movingHighlightLines.push(goldLine);
    }
  }

  _clearHoverOutlines() {
    for (let i = 0; i < this._hoverHighlightLines.length; i++) {
      const line = this._hoverHighlightLines[i];
      if (line.parent) line.parent.remove(line);
      if (line.material) line.material.dispose();
    }
    this._hoverHighlightLines.length = 0;
  }

  _refreshGuideHighlights() {
    this._clearGuideHighlights();
    if (!this.isGuideMode() || this.showWireframe) return;

    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible || !entry.isGuideActive) continue;

      const edgeGeo = this._getOrCreateEdgeGeometry(entry.mesh.geometry);
      const edgeLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.72 })
      );
      entry.parent.add(edgeLine);
      this._guideHighlightLines.push(edgeLine);
    }
  }

  _refreshHoverOutlines() {
    this._clearHoverOutlines();
    if (this.hoveredPartIds.size === 0 || this.showWireframe) return;

    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible || !this.hoveredPartIds.has(entry.part.id)) continue;

      const edgeGeo = this._getOrCreateEdgeGeometry(entry.mesh.geometry);
      const solidLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 })
      );
      entry.parent.add(solidLine);
      this._hoverHighlightLines.push(solidLine);

      const xrayLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.45,
          depthTest: false,
          depthWrite: false
        })
      );
      xrayLine.renderOrder = 1000;
      entry.parent.add(xrayLine);
      this._hoverHighlightLines.push(xrayLine);
    }
  }

  _refreshSelectionOutlines() {
    this._clearSelectionOutlines();
    const activeIds = this.selectedPartIds.size > 0
      ? this.selectedPartIds
      : (this.selectedPartId ? new Set([this.selectedPartId]) : null);
    if (!activeIds || activeIds.size === 0 || this.showWireframe) return;

    const multi = activeIds.size > 1;
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible) continue;
      if (!activeIds.has(entry.part.id)) continue;

      const isPrimary = multi && entry.part.id === this.selectedPartId;
      const edgeGeo = this._getOrCreateEdgeGeometry(entry.mesh.geometry);
      const edgeLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({
          color: isPrimary ? 0x67e8f9 : 0x22d3ee,
          transparent: true,
          opacity: isPrimary ? 0.95 : 0.85
        })
      );
      entry.parent.add(edgeLine);
      this._selectionLines.push(edgeLine);

      if (this.mode === 'assembled' || this.mode === 'exploded' || this.isGuideMode()) {
        const xrayLine = new THREE.LineSegments(
          edgeGeo,
          new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: isPrimary ? 0.36 : 0.26,
            depthTest: false,
            depthWrite: false
          })
        );
        xrayLine.renderOrder = 999;
        entry.parent.add(xrayLine);
        this._selectionLines.push(xrayLine);
      }
    }
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this._needsRender = true;
      this._cameraTween = null;
      this._pointerDownPos = {
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        pointerType: e.pointerType,
        additive: Boolean(e.shiftKey || e.ctrlKey || e.metaKey)
      };
    });

    this._boundWindowPointerMove = (e) => {
      if (!this._pointerDownPos) return;
      this._needsRender = true;
      const dist = Math.hypot(e.clientX - this._pointerDownPos.x, e.clientY - this._pointerDownPos.y);
      if (dist > 5) {
        this._cameraMovedSincePick = true;
        this._passedThroughIds.clear();
        this._pickSession = null;
        this._lastNormalPick = null;
      }
    };
    window.addEventListener('pointermove', this._boundWindowPointerMove);

    this._boundWindowPointerUp = (e) => {
      if (e.target !== dom) {
        this._pointerDownPos = null;
      }
    };
    window.addEventListener('pointerup', this._boundWindowPointerUp);

    dom.addEventListener('wheel', () => {
      this._needsRender = true;
      this._cameraTween = null;
      this._cameraMovedSincePick = true;
      this._passedThroughIds.clear();
      this._pickSession = null;
      this._lastNormalPick = null;
    }, { passive: true });

    dom.addEventListener('touchstart', (e) => {
      this._needsRender = true;
      if (e.touches && e.touches.length > 1) {
        this._cameraMovedSincePick = true;
        this._passedThroughIds.clear();
        this._pickSession = null;
        this._lastNormalPick = null;
      }
    }, { passive: true });

    dom.addEventListener('pointerup', (e) => {
      if (!this._pointerDownPos || !this.onSelectPart) return;
      const down = this._pointerDownPos;
      this._pointerDownPos = null;

      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (dist > 5) {
        this._cameraMovedSincePick = true;
        this._passedThroughIds.clear();
        this._pickSession = null;
        this._lastNormalPick = null;
        return;
      }
      if (down.pointerType === 'mouse' && down.button !== 0) return;
      if (this._pickableMeshes.length === 0) return;

      const additive = Boolean(e.shiftKey || e.ctrlKey || e.metaKey || down.additive);

      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, this.camera);
      const hits = raycaster.intersectObjects(this._pickableMeshes, false);

      // Deduplicate hit parts front-to-back along the click ray
      const orderedPartIds = [];
      const seen = new Set();
      for (let i = 0; i < hits.length; i++) {
        const pid = hits[i].object.userData.partId;
        if (pid && !seen.has(pid)) {
          seen.add(pid);
          orderedPartIds.push(pid);
        }
      }

      if (orderedPartIds.length === 0) {
        this._passedThroughIds.clear();
        this._pickSession = null;
        this._lastNormalPick = null;
        this._cameraMovedSincePick = false;
        if (additive) {
          // Shift/Ctrl-clicking empty space commits the current multi-selection without clearing it
          return;
        }
        this.onSelectPart(null, {
          hitStack: [],
          layerIndex: -1,
          additive: false,
          action: 'clear',
          toggledId: null,
          nextSelectedIds: []
        });
        return;
      }

      // Shift/Ctrl multi-select with full layered click-through support:
      // Clicking repeatedly at the same spot without moving the camera cycles through every layer
      // along the ray while preserving the base selection snapshot (never stranding outer shells!).
      if (additive) {
        const CLICK_THROUGH_PX = 10;
        const currentSelected = this.selectedPartIds.size > 0
          ? new Set(this.selectedPartIds)
          : (this.selectedPartId ? new Set([this.selectedPartId]) : new Set());

        const sameSpotAsSession = Boolean(
          !this._cameraMovedSincePick &&
          this._pickSession &&
          Math.hypot(e.clientX - this._pickSession.screenX, e.clientY - this._pickSession.screenY) <= CLICK_THROUGH_PX
        );

        const transitioningFromNormal = Boolean(
          !sameSpotAsSession &&
          !this._cameraMovedSincePick &&
          this._lastNormalPick &&
          Math.hypot(e.clientX - this._lastNormalPick.screenX, e.clientY - this._lastNormalPick.screenY) <= CLICK_THROUGH_PX &&
          currentSelected.size === 1 &&
          currentSelected.has(this._lastNormalPick.partId) &&
          orderedPartIds.includes(this._lastNormalPick.partId) &&
          orderedPartIds.length > 1
        );

        this._cameraMovedSincePick = false;
        this._passedThroughIds.clear();

        if (transitioningFromNormal) {
          const normPartId = this._lastNormalPick.partId;
          const normIdx = orderedPartIds.indexOf(normPartId);
          const nextId = orderedPartIds[(normIdx + 1) % orderedPartIds.length];
          const baseSelectedIds = new Set(currentSelected);
          const nextSelected = new Set(baseSelectedIds);
          let action = 'add';
          if (nextSelected.has(nextId)) {
            nextSelected.delete(nextId);
            action = 'remove';
          } else {
            nextSelected.add(nextId);
            action = 'add';
          }
          this._pickSession = {
            screenX: e.clientX,
            screenY: e.clientY,
            baseSelectedIds,
            passedThroughIds: new Set([normPartId]),
            lastChosenId: nextId,
            lastAction: action
          };
          this._lastNormalPick = null;
          this.onSelectPart(nextId, {
            hitStack: orderedPartIds,
            layerIndex: orderedPartIds.indexOf(nextId),
            additive: true,
            action,
            toggledId: nextId,
            nextSelectedIds: Array.from(nextSelected)
          });
          return;
        }

        if (sameSpotAsSession) {
          const session = this._pickSession;
          if (session.lastChosenId) {
            session.passedThroughIds.add(session.lastChosenId);
          }
          const prevIdx = session.lastChosenId ? orderedPartIds.indexOf(session.lastChosenId) : -1;
          const len = orderedPartIds.length;
          const start = prevIdx >= 0 ? (prevIdx + 1) % len : 0;
          let nextId = null;
          for (let step = 0; step < len; step++) {
            const cand = orderedPartIds[(start + step) % len];
            if (!session.passedThroughIds.has(cand)) {
              nextId = cand;
              break;
            }
          }

          if (nextId !== null) {
            const nextSelected = new Set(session.baseSelectedIds);
            let action = 'add';
            if (nextSelected.has(nextId)) {
              nextSelected.delete(nextId);
              action = 'remove';
            } else {
              nextSelected.add(nextId);
              action = 'add';
            }
            session.lastChosenId = nextId;
            session.lastAction = action;
            this.onSelectPart(nextId, {
              hitStack: orderedPartIds,
              layerIndex: orderedPartIds.indexOf(nextId),
              additive: true,
              action,
              toggledId: nextId,
              nextSelectedIds: Array.from(nextSelected)
            });
            return;
          }

          // Exhausted all layers at this click spot: restore base selection & reset session
          const restoredIds = Array.from(session.baseSelectedIds);
          const removedOrRestoredId = session.lastChosenId;
          const primaryId = restoredIds.length > 0 ? restoredIds[restoredIds.length - 1] : null;
          this._pickSession = null;
          this.onSelectPart(primaryId, {
            hitStack: orderedPartIds,
            layerIndex: -1,
            additive: true,
            action: 'restore-base',
            toggledId: removedOrRestoredId,
            nextSelectedIds: restoredIds
          });
          return;
        }

        // Fresh Shift/Ctrl click at a new spot (or after camera moved): commit prior selection as base
        const baseSelectedIds = new Set(currentSelected);
        const chosenId = orderedPartIds[0];
        const nextSelected = new Set(baseSelectedIds);
        let action = 'add';
        if (nextSelected.has(chosenId)) {
          nextSelected.delete(chosenId);
          action = 'remove';
        } else {
          nextSelected.add(chosenId);
          action = 'add';
        }
        this._pickSession = {
          screenX: e.clientX,
          screenY: e.clientY,
          baseSelectedIds,
          passedThroughIds: new Set(),
          lastChosenId: chosenId,
          lastAction: action
        };
        this._lastNormalPick = null;
        this.onSelectPart(chosenId, {
          hitStack: orderedPartIds,
          layerIndex: 0,
          additive: true,
          action,
          toggledId: chosenId,
          nextSelectedIds: Array.from(nextSelected)
        });
        return;
      }

      // Normal click (no Shift/Ctrl): single-part layered click-through
      this._pickSession = null;
      let chosenId = orderedPartIds[0];
      if (this._cameraMovedSincePick || this.selectedPartIds.size > 1) {
        this._passedThroughIds.clear();
        this._cameraMovedSincePick = false;
        chosenId = orderedPartIds[0];
      } else {
        const selIdx = this.selectedPartId ? orderedPartIds.indexOf(this.selectedPartId) : -1;
        if (selIdx >= 0) {
          for (let i = 0; i <= selIdx; i++) {
            this._passedThroughIds.add(orderedPartIds[i]);
          }
          let nextId = null;
          for (let i = selIdx + 1; i < orderedPartIds.length; i++) {
            if (!this._passedThroughIds.has(orderedPartIds[i])) {
              nextId = orderedPartIds[i];
              break;
            }
          }
          if (nextId) {
            chosenId = nextId;
          } else {
            this._passedThroughIds.clear();
            chosenId = orderedPartIds[0];
          }
        } else {
          const hasPassedInRay = orderedPartIds.some(id => this._passedThroughIds.has(id));
          if (hasPassedInRay) {
            const nextUnpassed = orderedPartIds.find(id => !this._passedThroughIds.has(id));
            if (nextUnpassed) {
              chosenId = nextUnpassed;
            } else {
              this._passedThroughIds.clear();
              chosenId = orderedPartIds[0];
            }
          } else {
            this._passedThroughIds.clear();
            chosenId = orderedPartIds[0];
          }
        }
      }

      this._lastNormalPick = { screenX: e.clientX, screenY: e.clientY, partId: chosenId };
      const layerIndex = orderedPartIds.indexOf(chosenId);
      this.onSelectPart(chosenId, {
        hitStack: orderedPartIds,
        layerIndex,
        additive: false,
        action: 'replace',
        toggledId: chosenId,
        nextSelectedIds: [chosenId]
      });
    });
  }

  resize() {
    if (!this.renderer || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 10 && h > 10) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this._needsRender = true;
    }
  }

  _disposeGroup(group, preserveCachedGeos = false) {
    for (let i = group.children.length - 1; i >= 0; i--) {
      const ch = group.children[i];
      group.remove(ch);
      ch.traverse(obj => {
        if (obj.geometry && !(preserveCachedGeos && obj.userData?.cachedGeo)) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  _rebuildBedGrid(width, depth, height, showBuildVolume, force = false) {
    const prev = this._lastBedConfig;
    if (
      !force &&
      prev.width === width &&
      prev.depth === depth &&
      prev.height === height &&
      prev.showBuildVolume === showBuildVolume
    ) {
      return;
    }

    this._disposeGroup(this._bedGridGroup, false);
    this._lastBedConfig = { width, depth, height, showBuildVolume };

    const gridSpan = Math.max(width, depth, 260);
    const divisions = Math.max(10, Math.round(gridSpan / 10));
    const grid = new THREE.GridHelper(gridSpan, divisions, 0x1e3a5f, 0x131c2e);
    grid.position.y = -0.08;
    this._bedGridGroup.add(grid);

    if (showBuildVolume) {
      const hw = width * 0.5;
      const hd = depth * 0.5;
      const bedPts = [
        new THREE.Vector3(-hw, 0.15, -hd),
        new THREE.Vector3( hw, 0.15, -hd),
        new THREE.Vector3( hw, 0.15,  hd),
        new THREE.Vector3(-hw, 0.15,  hd)
      ];
      this._bedGridGroup.add(
        new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints(bedPts),
          new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 })
        )
      );

      const plateMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      plateMesh.rotation.x = -Math.PI * 0.5;
      plateMesh.position.y = -0.02;
      this._bedGridGroup.add(plateMesh);

      if (height > 20) {
        const rawBox = new THREE.BoxGeometry(width, height, depth);
        const boxGeo = new THREE.EdgesGeometry(rawBox);
        rawBox.dispose();
        const boxLine = new THREE.LineSegments(
          boxGeo,
          new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35 })
        );
        boxLine.position.y = height * 0.5;
        this._bedGridGroup.add(boxLine);
      }
    }
  }

  _createMaterial(part, forceOpaque = false) {
    const isCutawayGhost = !forceOpaque && this.cutaway && part.cutawayGroup;
    const baseOpacity = forceOpaque ? 1.0 : (isCutawayGhost ? Math.min(part.opacity, 0.22) : part.opacity);
    const transparent = baseOpacity < 0.99;

    return new THREE.MeshStandardMaterial({
      color: this._getResolvedColor(part),
      roughness: isCutawayGhost ? 0.25 : part.roughness,
      metalness: isCutawayGhost ? 0.05 : part.metalness,
      transparent,
      opacity: baseOpacity,
      depthWrite: !transparent,
      wireframe: this.showWireframe,
      side: transparent ? THREE.DoubleSide : THREE.FrontSide
    });
  }

  _addPartVisual(part, geo, mat, parent, holder, { visible = true, forceOpaque = false, leaderLine = null, isGuideActive = false, guideClip = null, spinGroup = null } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.partId = part.id;
    mesh.userData.cachedGeo = true;
    parent.add(mesh);

    if (visible) {
      this._pickableMeshes.push(mesh);
    }

    let list = this._partMeshesById.get(part.id);
    if (!list) {
      list = [];
      this._partMeshesById.set(part.id, list);
    }
    list.push(mesh);

    this._partEntries.push({
      part,
      holder,
      spinGroup,
      mesh,
      mat,
      parent,
      leaderLine,
      forceOpaque,
      isGuideActive,
      guideClip
    });

    return mesh;
  }

  /**
   * Renders parts according to the active view mode.
   */
  renderScene(payload) {
    const {
      mode = this.mode,
      parts = [],
      packedBed = null,
      inspectPackedPlate = null,
      gaugeParts = [],
      guideState = null,
      inspectPartId = null,
      bedSize = this._lastBedConfig,
      refitCamera = false,
      extraCadObjects = [],
      hiddenPartIds,
      searchMatchedIds,
      searchForceShowIds,
      colorOverrides,
      minCameraDist = 120
    } = payload;

    this.mode = mode;
    this.guideState = this.isGuideMode(mode) ? guideState : null;
    if (!this.isGuideMode(mode)) {
      this._guideSeq = null;
      this._movingPartIds.clear();
    }
    if (hiddenPartIds instanceof Set) {
      this.hiddenPartIds = hiddenPartIds;
    }
    if (searchMatchedIds !== undefined) {
      this.searchMatchedIds = searchMatchedIds instanceof Set ? searchMatchedIds : null;
    }
    if (searchForceShowIds !== undefined) {
      this.searchForceShowIds = searchForceShowIds instanceof Set ? searchForceShowIds : null;
    }
    if (colorOverrides instanceof Map) {
      this.colorOverrides = colorOverrides;
    }

    this._clearSelectionOutlines();
    this._clearGuideHighlights();
    this._clearMovingHighlights();
    this._clearHoverOutlines();
    this._disposeGroup(this.partsGroup, true);
    this._disposeGroup(this.overlayGroup, false);
    this._guideExtraObjects = [];
    this._animatedEntries = [];
    this._pickableMeshes = [];
    this._partMeshesById.clear();
    this._partEntries = [];

    // Keep cached BufferGeometries for all meshes in the active assembly/gauge so switching
    // modes (Assembled <-> Exploded <-> Part <-> Bed) is near-instant, while purging stale assemblies!
    const activeMeshes = new Set();
    for (let i = 0; i < parts.length; i++) {
      if (parts[i]?.mesh) activeMeshes.add(parts[i].mesh);
    }
    for (let i = 0; i < gaugeParts.length; i++) {
      if (gaugeParts[i]?.mesh) activeMeshes.add(gaugeParts[i].mesh);
    }
    if (packedBed && packedBed.placements) {
      for (let i = 0; i < packedBed.placements.length; i++) {
        if (packedBed.placements[i]?.part?.mesh) activeMeshes.add(packedBed.placements[i].part.mesh);
      }
    }
    if (inspectPackedPlate && inspectPackedPlate.placements) {
      for (let i = 0; i < inspectPackedPlate.placements.length; i++) {
        if (inspectPackedPlate.placements[i]?.part?.mesh) activeMeshes.add(inspectPackedPlate.placements[i].part.mesh);
      }
    }
    this._pruneGeoCache(activeMeshes);

    const isCustomPlate = mode === 'part' && Boolean(inspectPackedPlate && inspectPackedPlate.placements && inspectPackedPlate.placements.length > 1);
    this._rebuildBedGrid(bedSize.width, bedSize.depth, bedSize.height, mode === 'bed' || isCustomPlate);

    if (mode === 'assembled' || mode === 'exploded') {
      const exp = mode === 'exploded' ? this.explodeFactor : 0;

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part.mesh || part.mesh.indices.length === 0) continue;

        const visible = this._isPartVisible(part);

        const at = part.assemblyTransform;
        const eo = part.explodedOffset;
        const px = at.position[0] + eo[0] * exp;
        const py = at.position[1] + eo[1] * exp;
        const pz = at.position[2] + eo[2] * exp;

        const holder = new THREE.Group();
        holder.position.set(px, py, pz);
        holder.rotation.order = 'XYZ';
        holder.rotation.set(at.rotation[0], at.rotation[1], at.rotation[2]);
        holder.visible = visible;

        const spinGroup = new THREE.Group();
        const anim = part.animation;
        const piv = (anim && anim.pivot) ? anim.pivot : at.pivot;
        spinGroup.position.set(piv[0], piv[1], piv[2]);

        const offsetGroup = new THREE.Group();
        offsetGroup.position.set(-piv[0], -piv[1], -piv[2]);

        let leaderLine = null;
        if (mode === 'exploded' && Math.hypot(eo[0], eo[1], eo[2]) > 5) {
          const linePts = [
            new THREE.Vector3(at.position[0], at.position[1], at.position[2]),
            new THREE.Vector3(px, py, pz)
          ];
          const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
          const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25 });
          leaderLine = new THREE.Line(lineGeo, lineMat);
          leaderLine.visible = visible && exp > 0.05;
          this.overlayGroup.add(leaderLine);
        }

        const geo = this._getOrCreateGeometry(part.mesh);
        const mat = this._createMaterial(part, false);
        this._addPartVisual(part, geo, mat, offsetGroup, holder, {
          visible,
          forceOpaque: false,
          leaderLine
        });

        spinGroup.add(offsetGroup);
        holder.add(spinGroup);
        this.partsGroup.add(holder);

        if (anim && anim.speedMultiplier) {
          this._animatedEntries.push({
            group: spinGroup,
            axis: anim.axis || 'z',
            speedMultiplier: anim.speedMultiplier
          });
        }
      }

      if (mode === 'assembled' && extraCadObjects && extraCadObjects.length > 0) {
        extraCadObjects.forEach(obj => this.overlayGroup.add(obj));
      }

      this._refreshSelectionOutlines();

      if (refitCamera) {
        const box = this._computeVisiblePartsBox();
        this.fitCameraToBox(box, new THREE.Vector3(0.92, 0.72, 1.15), 1.18, minCameraDist);
      }
    } else if (this.isGuideMode(mode)) {
      const gs = guideState || {
        visibleIds: new Set(),
        activeIds: new Set(),
        highlightIds: null,
        ghostPrior: false,
        progress: 1,
        clips: []
      };
      const highlightSet = gs.highlightIds instanceof Set ? gs.highlightIds : gs.activeIds;
      const clipMap = new Map();
      if (Array.isArray(gs.clips)) {
        for (let c = 0; c < gs.clips.length; c++) {
          const cl = gs.clips[c];
          if (cl && cl.partId) clipMap.set(cl.partId, cl);
        }
      }
      const pInit = Math.max(0, Math.min(1, gs.progress !== undefined ? Number(gs.progress) : 1));
      this._movingPartIds.clear();

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part.mesh || part.mesh.indices.length === 0) continue;
        if (!gs.visibleIds.has(part.id)) continue;

        const isHighlighted = highlightSet.has(part.id);
        const guideClip = clipMap.get(part.id) || null;

        let localU = 1;
        if (guideClip) {
          const span = Math.max(0.001, (guideClip.t1 ?? 1) - (guideClip.t0 ?? 0));
          if (pInit <= (guideClip.t0 ?? 0)) localU = 0;
          else if (pInit >= (guideClip.t1 ?? 1)) localU = 1;
          else localU = (pInit - (guideClip.t0 ?? 0)) / span;
        }

        const [dx, dy, dz] = guideClip ? evalWaypointPath(guideClip.waypoints, localU, guideClip.segFractions) : [0, 0, 0];
        const at = part.assemblyTransform;
        const px = at.position[0] + dx;
        const py = at.position[1] + dy;
        const pz = at.position[2] + dz;

        const holder = new THREE.Group();
        holder.position.set(px, py, pz);
        holder.rotation.order = 'XYZ';
        holder.rotation.set(at.rotation[0], at.rotation[1], at.rotation[2]);
        holder.visible = true;

        const spinGroup = new THREE.Group();
        const anim = part.animation;
        const b = part.bounds;
        const hasExplicitPivot = Boolean((anim && anim.pivot) || (at.pivot && (at.pivot[0] !== 0 || at.pivot[1] !== 0 || at.pivot[2] !== 0)));
        const piv = (anim && anim.pivot)
          ? anim.pivot
          : (hasExplicitPivot
              ? at.pivot
              : (guideClip?.spin && b
                  ? [0.5 * (b.minX + b.maxX), 0.5 * (b.minY + b.maxY), 0.5 * (b.minZ + b.maxZ)]
                  : at.pivot));
        spinGroup.position.set(piv[0], piv[1], piv[2]);

        if (guideClip?.spin) {
          const turns = Number(guideClip.spin.turns) || 0;
          const axis = guideClip.spin.axis || 'z';
          const angle = guideClip.spin.mode === 'return'
            ? Math.sin(Math.max(0, Math.min(1, localU)) * Math.PI) * turns * Math.PI * 2
            : guideClip.spin.mode === 'hold'
              ? easeInOutCubic(Math.max(0, Math.min(1, localU))) * turns * Math.PI * 2
              : guideClip.spin.mode === 'pre'
                ? turns * Math.PI * 2 // already flipped: stay at full angle for the whole clip
                : (1 - easeInOutCubic(localU)) * turns * Math.PI * 2;
          spinGroup.rotation.set(
            axis === 'x' ? angle : 0,
            axis === 'y' ? angle : 0,
            axis === 'z' ? angle : 0
          );
        }

        const offsetGroup = new THREE.Group();
        offsetGroup.position.set(-piv[0], -piv[1], -piv[2]);

        // Multi-waypoint 3D insertion trajectory polyline anchored at the part's true seated center
        let leaderLine = null;
        if (guideClip && guideClip.showTrail !== false && Array.isArray(guideClip.waypoints) && guideClip.waypoints.length >= 2) {
          const seatedCenter = b
            ? new THREE.Vector3(0.5 * (b.minX + b.maxX), 0.5 * (b.minY + b.maxY), 0.5 * (b.minZ + b.maxZ))
            : new THREE.Vector3(0, 0, 0);
          seatedCenter.applyEuler(new THREE.Euler(at.rotation[0], at.rotation[1], at.rotation[2], 'XYZ'));
          seatedCenter.add(new THREE.Vector3(at.position[0], at.position[1], at.position[2]));

          const linePts = guideClip.waypoints.map(wp => new THREE.Vector3(
            seatedCenter.x + (wp[0] || 0),
            seatedCenter.y + (wp[1] || 0),
            seatedCenter.z + (wp[2] || 0)
          ));
          const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
          const lineMat = new THREE.LineBasicMaterial({
            color: 0x34d399,
            transparent: true,
            opacity: 0.65,
            depthTest: false,
            depthWrite: false
          });
          leaderLine = new THREE.Line(lineGeo, lineMat);
          leaderLine.renderOrder = 995;
          leaderLine.visible = localU < 0.985;
          this.overlayGroup.add(leaderLine);
        }

        const geo = this._getOrCreateGeometry(part.mesh);
        const isGhost = !isHighlighted && (Boolean(gs.ghostPrior) || (this.cutaway && part.cutawayGroup));
        const baseOpacity = isGhost ? Math.min(part.opacity, 0.24) : part.opacity;
        const transparent = baseOpacity < 0.99;

        const mat = new THREE.MeshStandardMaterial({
          color: this._getResolvedColor(part),
          roughness: isGhost ? 0.35 : part.roughness,
          metalness: isGhost ? 0.05 : part.metalness,
          emissive: isHighlighted ? new THREE.Color(0x09303b) : new THREE.Color(0x000000),
          emissiveIntensity: isHighlighted ? 0.48 : 0.0,
          transparent,
          opacity: baseOpacity,
          depthWrite: !transparent,
          wireframe: this.showWireframe,
          side: transparent ? THREE.DoubleSide : THREE.FrontSide
        });

        this._addPartVisual(part, geo, mat, offsetGroup, holder, {
          visible: true,
          forceOpaque: isHighlighted,
          leaderLine,
          isGuideActive: isHighlighted,
          guideClip,
          spinGroup
        });

        spinGroup.add(offsetGroup);
        holder.add(spinGroup);
        this.partsGroup.add(holder);

        if (anim && anim.speedMultiplier) {
          this._animatedEntries.push({
            group: spinGroup,
            axis: anim.axis || 'z',
            speedMultiplier: anim.speedMultiplier
          });
        }
      }

      if (extraCadObjects && extraCadObjects.length > 0) {
        extraCadObjects.forEach(obj => this.overlayGroup.add(obj));
      }
      this._guideExtraObjects = Array.isArray(extraCadObjects) ? extraCadObjects : [];
      this._updateGuideExtras(pInit);

      this._refreshGuideHighlights();
      this._refreshMovingHighlights();
      this._refreshSelectionOutlines();
      this._refreshHoverOutlines();

      if (refitCamera && !gs.skipCameraFit) {
        const camDir = Array.isArray(gs.cameraDir)
          ? new THREE.Vector3(gs.cameraDir[0], gs.cameraDir[1], gs.cameraDir[2])
          : new THREE.Vector3(0.92, 0.72, 1.15);
        this.focusCameraOnPartIds(gs.focusIds || null, camDir, {
          animate: Boolean(gs.animateCamera),
          margin: 1.24,
          minDist: 92
        });
      }
    } else if (mode === 'part') {
      if (isCustomPlate) {
        for (let i = 0; i < inspectPackedPlate.placements.length; i++) {
          const pl = inspectPackedPlate.placements[i];
          if (!pl?.part?.mesh) continue;
          const geo = this._getOrCreateGeometry(pl.part.mesh);
          const mat = this._createMaterial(pl.part, true);
          const holder = new THREE.Group();
          holder.position.set(pl.dx, pl.dy, pl.dz);
          holder.rotation.z = pl.rotZ;
          this._addPartVisual(pl.part, geo, mat, holder, holder, { visible: true, forceOpaque: true });
          this.partsGroup.add(holder);
        }

        const bb = inspectPackedPlate.bounds;
        if (bb && bb.sizeX > 0 && bb.sizeY > 0) {
          const pad = 3;
          const borderPts = [
            new THREE.Vector3(bb.minX - pad, bb.minY - pad, 0.2),
            new THREE.Vector3(bb.maxX + pad, bb.minY - pad, 0.2),
            new THREE.Vector3(bb.maxX + pad, bb.maxY + pad, 0.2),
            new THREE.Vector3(bb.minX - pad, bb.maxY + pad, 0.2)
          ];
          this.overlayGroup.add(
            new THREE.LineLoop(
              new THREE.BufferGeometry().setFromPoints(borderPts),
              new THREE.LineBasicMaterial({
                color: inspectPackedPlate.fitsBed ? 0x10b981 : 0xf43f5e,
                transparent: true,
                opacity: 0.72
              })
            )
          );
        }

        this._refreshSelectionOutlines();

        if (refitCamera) {
          const box = this._computeVisiblePartsBox();
          if (!box.isEmpty()) {
            this.fitCameraToBox(box, new THREE.Vector3(0.28, 1.28, 0.88), 1.18, 85);
          }
        }
      } else {
        const target = parts.find(p => p.id === inspectPartId) || parts.find(p => p.printable) || parts[0];
        if (target && target.mesh) {
          const geo = this._getOrCreateGeometry(target.mesh);
          const mat = this._createMaterial(target, true);
          const holder = new THREE.Group();
          const b = target.bounds;
          holder.position.set(-0.5 * (b.minX + b.maxX), -0.5 * (b.minY + b.maxY), -b.minZ);
          this._addPartVisual(target, geo, mat, holder, holder, { visible: true, forceOpaque: true });
          this.partsGroup.add(holder);

          const hw = b.sizeX * 0.5 + 3;
          const hh = b.sizeY * 0.5 + 3;
          const borderPts = [
            new THREE.Vector3(-hw, -hh, 0.15),
            new THREE.Vector3( hw, -hh, 0.15),
            new THREE.Vector3( hw,  hh, 0.15),
            new THREE.Vector3(-hw,  hh, 0.15)
          ];
          this.overlayGroup.add(
            new THREE.LineLoop(
              new THREE.BufferGeometry().setFromPoints(borderPts),
              new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.55 })
            )
          );
        }

        this._refreshSelectionOutlines();

        if (refitCamera) {
          const box = this._computeVisiblePartsBox();
          this.fitCameraToBox(box, new THREE.Vector3(0.85, 0.85, 1.05), 1.24, 55);
        }
      }
    } else if (mode === 'bed') {
      if (packedBed && packedBed.placements) {
        for (let i = 0; i < packedBed.placements.length; i++) {
          const pl = packedBed.placements[i];
          const geo = this._getOrCreateGeometry(pl.part.mesh);
          const mat = this._createMaterial(pl.part, true);
          const holder = new THREE.Group();
          holder.position.set(pl.dx, pl.dy, pl.dz);
          holder.rotation.z = pl.rotZ;
          this._addPartVisual(pl.part, geo, mat, holder, holder, { visible: true, forceOpaque: true });
          this.partsGroup.add(holder);
        }

        const bb = packedBed.bounds;
        if (bb.sizeX > 0 && bb.sizeY > 0) {
          const pad = 3;
          const borderPts = [
            new THREE.Vector3(bb.minX - pad, bb.minY - pad, 0.2),
            new THREE.Vector3(bb.maxX + pad, bb.minY - pad, 0.2),
            new THREE.Vector3(bb.maxX + pad, bb.maxY + pad, 0.2),
            new THREE.Vector3(bb.minX - pad, bb.maxY + pad, 0.2)
          ];
          this.overlayGroup.add(
            new THREE.LineLoop(
              new THREE.BufferGeometry().setFromPoints(borderPts),
              new THREE.LineBasicMaterial({
                color: packedBed.fitsBed ? 0x10b981 : 0xf43f5e,
                transparent: true,
                opacity: 0.72
              })
            )
          );
        }
      }

      this._refreshSelectionOutlines();

      if (refitCamera) {
        const box = this._computeVisiblePartsBox();
        if (!box.isEmpty()) {
          this.fitCameraToBox(box, new THREE.Vector3(0.0, 1.38, 0.78), 1.18, 120);
        }
      }
    } else if (mode === 'gauge') {
      const singleBoard = gaugeParts.length === 1;
      for (let i = 0; i < gaugeParts.length; i++) {
        const gp = gaugeParts[i];
        const geo = this._getOrCreateGeometry(gp.mesh);
        const mat = this._createMaterial(gp, true);
        const holder = new THREE.Group();
        const at = gp.assemblyTransform;
        if (singleBoard) {
          holder.position.set(0, 0, 0);
        } else {
          holder.position.set(at.position[0], at.position[1], at.position[2]);
        }
        this._addPartVisual(gp, geo, mat, holder, holder, { visible: true, forceOpaque: true });
        this.partsGroup.add(holder);
      }

      this._refreshSelectionOutlines();

      const box = this._computeVisiblePartsBox();
      if (!box.isEmpty()) {
        const pad = 4;
        const sizeX = box.max.x - box.min.x;
        const sizeY = box.max.z - box.min.z;
        const cx = 0.5 * (box.min.x + box.max.x);
        const cy = -0.5 * (box.min.z + box.max.z);
        const borderPts = [
          new THREE.Vector3(cx - sizeX * 0.5 - pad, cy - sizeY * 0.5 - pad, 0.15),
          new THREE.Vector3(cx + sizeX * 0.5 + pad, cy - sizeY * 0.5 - pad, 0.15),
          new THREE.Vector3(cx + sizeX * 0.5 + pad, cy + sizeY * 0.5 + pad, 0.15),
          new THREE.Vector3(cx - sizeX * 0.5 - pad, cy + sizeY * 0.5 + pad, 0.15)
        ];
        this.overlayGroup.add(
          new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(borderPts),
            new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.65 })
          )
        );
        if (refitCamera) {
          this.fitCameraToBox(box, new THREE.Vector3(0.25, 1.35, 0.85), 1.2, 48);
        }
      }
    }

    this._needsRender = true;
  }

  _computeVisiblePartsBox(filterPartIds = null, { useSeated = false } = {}) {
    this.cadRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    const savedPos = new THREE.Vector3();
    const savedRot = new THREE.Euler();
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible) continue;
      if (filterPartIds && !filterPartIds.has(entry.part.id)) continue;

      let restored = false;
      if (useSeated && entry.guideClip) {
        savedPos.copy(entry.holder.position);
        const at = entry.part.assemblyTransform;
        entry.holder.position.set(at.position[0], at.position[1], at.position[2]);
        if (entry.spinGroup && entry.guideClip.spin) {
          savedRot.copy(entry.spinGroup.rotation);
          entry.spinGroup.rotation.set(0, 0, 0);
        }
        entry.holder.updateMatrixWorld(true);
        restored = true;
      }

      const geo = entry.mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      tmpBox.copy(geo.boundingBox).applyMatrix4(entry.mesh.matrixWorld);
      box.union(tmpBox);

      if (restored) {
        entry.holder.position.copy(savedPos);
        if (entry.spinGroup && entry.guideClip.spin) {
          entry.spinGroup.rotation.copy(savedRot);
        }
        entry.holder.updateMatrixWorld(true);
      }
    }
    return box;
  }

  /**
   * Computes optimal camera position & target for a Box3 and either snaps or smoothly orbits to it.
   * Returns true if a camera tween was started.
   */
  focusCameraOnPartIds(filterPartIds, rawViewDir, { animate = true, duration = 0.85, margin = 1.24, minDist = 88, ensureVisibleRotation = false } = {}) {
    let box = this._computeVisiblePartsBox(filterPartIds, { useSeated: true });
    if (box.isEmpty()) {
      box = this._computeVisiblePartsBox(null, { useSeated: true });
    }
    if (box.isEmpty()) return false;
    const dirVec = Array.isArray(rawViewDir)
      ? new THREE.Vector3(rawViewDir[0], rawViewDir[1], rawViewDir[2])
      : (rawViewDir || new THREE.Vector3(0.92, 0.72, 1.15));
    return this.fitCameraToBox(box, dirVec, margin, minDist, { animate, duration, ensureVisibleRotation });
  }

  setCameraPreset(preset) {
    const box = this._computeVisiblePartsBox();
    if (box.isEmpty()) return;
    this.resetClickThrough();
    const dirs = {
      iso: new THREE.Vector3(0.92, 0.72, 1.15),
      front: new THREE.Vector3(0.0, 0.18, 1.0),
      side: new THREE.Vector3(1.0, 0.15, 0.0),
      left: new THREE.Vector3(-1.0, 0.15, 0.0),
      top: new THREE.Vector3(0.0, 1.0, 0.08)
    };
    const dir = dirs[preset] || dirs.iso;
    this.fitCameraToBox(box, dir, 1.18, 60);
  }

  fitCameraToBox(box, rawViewDir, margin = 1.18, minDist = 50, { animate = false, duration = 0.85, ensureVisibleRotation = false } = {}) {
    if (!this.camera || !this.controls || !box || box.isEmpty()) return false;
    this.resetClickThrough();
    this.resize();
    const center = new THREE.Vector3();
    box.getCenter(center);

    const viewDir = rawViewDir.clone();
    if (viewDir.lengthSq() < 1e-8) viewDir.set(0.8, 0.7, 1);
    viewDir.normalize();

    const worldUp = Math.abs(viewDir.y) > 0.985
      ? new THREE.Vector3(0, 0, -1)
      : new THREE.Vector3(0, 1, 0);
    const camRight = new THREE.Vector3().crossVectors(worldUp, viewDir).normalize();
    const camUp = new THREE.Vector3().crossVectors(viewDir, camRight).normalize();

    const halfV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const aspect = Math.max(0.35, this.camera.aspect || 1);
    const halfH = halfV * aspect;

    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z)
    ];

    let reqDist = minDist;
    const delta = new THREE.Vector3();
    for (let i = 0; i < corners.length; i++) {
      delta.subVectors(corners[i], center);
      const px = Math.abs(delta.dot(camRight));
      const py = Math.abs(delta.dot(camUp));
      const pz = delta.dot(viewDir);
      const dx = pz + (px * margin) / halfH;
      const dy = pz + (py * margin) / halfV;
      if (dx > reqDist) reqDist = dx;
      if (dy > reqDist) reqDist = dy;
    }

    const endPos = center.clone().addScaledVector(viewDir, reqDist);
    if (animate) {
      const startTarget = this.controls.target.clone();
      const startOffset = this.camera.position.clone().sub(startTarget);
      const endOffset = endPos.clone().sub(center);

      const startSph = new THREE.Spherical().setFromVector3(
        startOffset.lengthSq() > 1 ? startOffset : endOffset
      );
      const endSph = new THREE.Spherical().setFromVector3(endOffset);
      startSph.phi = Math.max(0.12, Math.min(Math.PI - 0.12, startSph.phi));
      endSph.phi = Math.max(0.12, Math.min(Math.PI - 0.12, endSph.phi));

      let dTheta = endSph.theta - startSph.theta;
      while (dTheta > Math.PI) dTheta -= Math.PI * 2;
      while (dTheta < -Math.PI) dTheta += Math.PI * 2;

      const angDiff = Math.hypot(dTheta, endSph.phi - startSph.phi);
      // Guarantee a smooth, clearly visible orbital rotation even when replaying the same angle
      if (ensureVisibleRotation && angDiff < 0.30) {
        const swing = 0.48 * this._orbitSwingSign;
        this._orbitSwingSign = -this._orbitSwingSign;
        endSph.theta += swing;
        dTheta = endSph.theta - startSph.theta;
        while (dTheta > Math.PI) dTheta -= Math.PI * 2;
        while (dTheta < -Math.PI) dTheta += Math.PI * 2;
      }

      this._cameraTween = {
        startMs: performance.now(),
        duration: Math.max(0.35, Number(duration) || 0.85),
        startSph,
        endSph,
        dTheta,
        startTarget,
        endTarget: center.clone()
      };
      this._needsRender = true;
      return true;
    }

    this._cameraTween = null;
    this.controls.target.copy(center);
    this.camera.position.copy(endPos);
    this.controls.update();
    this._needsRender = true;
    return false;
  }

  _startLoop() {
    const tmpSph = new THREE.Spherical();
    const tmpVec = new THREE.Vector3();

    const tick = () => {
      this._animId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this._clock.getDelta());
      const now = performance.now();

      if (this._cameraTween) {
        const tw = this._cameraTween;
        const u = Math.min(1, (now - tw.startMs) / (tw.duration * 1000));
        const e = easeInOutCubic(u);

        tmpSph.radius = tw.startSph.radius + (tw.endSph.radius - tw.startSph.radius) * e;
        tmpSph.phi = tw.startSph.phi + (tw.endSph.phi - tw.startSph.phi) * e;
        tmpSph.theta = tw.startSph.theta + tw.dTheta * e;
        tmpVec.setFromSpherical(tmpSph);

        this.controls.target.lerpVectors(tw.startTarget, tw.endTarget, e);
        this.camera.position.copy(this.controls.target).add(tmpVec);
        this.controls.update();
        if (u >= 1) this._cameraTween = null;
        this._needsRender = true;
      }

      if (this._guideSeq && this.isGuideMode()) {
        const seq = this._guideSeq;
        if (seq.phase === 'rotating') {
          if (!this._cameraTween) {
            if (seq.pauseDuration > 0) {
              seq.phase = 'pausing';
              seq.pauseStartMs = now;
              this._notifyGuideSeqState(true, '', []);
            } else {
              seq.phase = 'animating';
              seq.animStartMs = now;
              this._notifyGuideSeqState(true, '', []);
            }
          } else {
            this._notifyGuideSeqState(false, '', []);
          }
          this._needsRender = true;
        } else if (seq.phase === 'pausing') {
          const pauseElapsed = (now - seq.pauseStartMs) / 1000;
          if (pauseElapsed >= seq.pauseDuration) {
            seq.phase = 'animating';
            seq.animStartMs = now;
            this._notifyGuideSeqState(true, '', []);
          } else {
            this._notifyGuideSeqState(false, '', []);
          }
          this._needsRender = true;
        } else if (seq.phase === 'animating') {
          const animElapsed = (now - seq.animStartMs) / 1000;
          const p = Math.min(1, animElapsed / seq.animDuration);
          seq.progress = p;
          const info = this.setGuideProgress(p, { stopSeq: false, onlyPartIds: seq.onlyPartIds });
          if (this.onGuideProgressChange) this.onGuideProgressChange(p);
          if (this.onGuideApproachChange) this.onGuideApproachChange(1 - p);

          if (p >= 1) {
            const donePayload = {
              phase: 'done',
              progress: 1,
              pauseRemaining: 0,
              pauseDuration: seq.pauseDuration,
              activeClipLabel: '',
              activePartIds: [],
              onlyPartIds: seq.onlyPartIds ? Array.from(seq.onlyPartIds) : null
            };
            this._guideSeq = null;
            if (this.onGuideSequenceState) this.onGuideSequenceState(donePayload);
          } else {
            this._notifyGuideSeqState(false, info.activeClipLabel, info.activePartIds);
          }
          this._needsRender = true;
        }
      }

      if (this.animateParts && (this.mode === 'assembled' || this.mode === 'exploded' || this.isGuideMode())) {
        for (let i = 0; i < this._animatedEntries.length; i++) {
          const e = this._animatedEntries[i];
          const step = dt * this.animationSpeed * e.speedMultiplier;
          if (e.axis === 'x') e.group.rotation.x += step;
          else if (e.axis === 'y') e.group.rotation.y += step;
          else e.group.rotation.z += step;
        }
        if (this._animatedEntries.length > 0) {
          this._needsRender = true;
        }
      }

      // OrbitControls.update() triggers 'change' listener -> sets _needsRender = true while damping
      this.controls.update();

      if (this._needsRender) {
        this._needsRender = false;
        this.renderer.render(this.scene, this.camera);
      }
    };
    tick();
  }

  dispose() {
    if (this._animId !== null) cancelAnimationFrame(this._animId);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this._boundWindowPointerMove) window.removeEventListener('pointermove', this._boundWindowPointerMove);
    if (this._boundWindowPointerUp) window.removeEventListener('pointerup', this._boundWindowPointerUp);
    this._clearSelectionOutlines();
    this._clearGuideHighlights();
    this._clearMovingHighlights();
    this._clearHoverOutlines();
    this._disposeGroup(this.partsGroup, true);
    this._disposeGroup(this.overlayGroup, false);
    this._disposeGroup(this._bedGridGroup, false);
    this._pruneGeoCache(new Set());
    this.controls.dispose();
    this.renderer.dispose();
  }
}
