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

export class CADViewport {
  /**
   * @param {HTMLElement} container
   * @param {object} [opts]
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.onSelectPart = opts.onSelectPart || null;

    this.mode = 'assembled';
    this.cutaway = false;
    this.showHardware = true;
    this.showWireframe = false;
    this.animateParts = false;
    this.explodeFactor = 1.0;
    this.animationSpeed = 3.2; // rad/s base drive speed
    this.selectedPartId = null;
    this.hiddenPartIds = new Set();
    this.searchMatchedIds = null;
    this.searchForceShowIds = null;
    this.colorOverrides = new Map();

    this._animatedEntries = [];
    this._pickableMeshes = [];
    this._partMeshesById = new Map();
    this._partEntries = []; // [{ part, holder, mesh, mat, parent, leaderLine, forceOpaque }]
    this._selectionLines = [];
    this._geoCache = new Map(); // ManifoldMeshBuilder -> THREE.BufferGeometry
    this._edgeGeoCache = new WeakMap(); // THREE.BufferGeometry -> THREE.EdgesGeometry
    this._passedThroughIds = new Set();
    this._cameraMovedSincePick = true;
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
   * Immediately updates selection highlight outlines in place (zero scene rebuild).
   */
  setSelectedPart(partId) {
    this.selectedPartId = partId || null;
    this._refreshSelectionOutlines();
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
      const { part, mat, forceOpaque } = this._partEntries[i];
      if (forceOpaque || !part.cutawayGroup) continue;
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
    this._refreshSelectionOutlines();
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

  _refreshSelectionOutlines() {
    this._clearSelectionOutlines();
    if (!this.selectedPartId || this.showWireframe) return;

    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible) continue;
      if (entry.part.id !== this.selectedPartId) continue;

      const edgeGeo = this._getOrCreateEdgeGeometry(entry.mesh.geometry);
      const edgeLine = new THREE.LineSegments(
        edgeGeo,
        new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
      );
      entry.parent.add(edgeLine);
      this._selectionLines.push(edgeLine);

      if (this.mode === 'assembled' || this.mode === 'exploded') {
        const xrayLine = new THREE.LineSegments(
          edgeGeo,
          new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.28,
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
      this._pointerDownPos = {
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        pointerType: e.pointerType
      };
    });

    this._boundWindowPointerMove = (e) => {
      if (!this._pointerDownPos) return;
      this._needsRender = true;
      const dist = Math.hypot(e.clientX - this._pointerDownPos.x, e.clientY - this._pointerDownPos.y);
      if (dist > 5) {
        this._cameraMovedSincePick = true;
        this._passedThroughIds.clear();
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
      this._cameraMovedSincePick = true;
      this._passedThroughIds.clear();
    }, { passive: true });

    dom.addEventListener('touchstart', (e) => {
      this._needsRender = true;
      if (e.touches && e.touches.length > 1) {
        this._cameraMovedSincePick = true;
        this._passedThroughIds.clear();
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
        return;
      }
      if (down.pointerType === 'mouse' && down.button !== 0) return;
      if (this._pickableMeshes.length === 0) return;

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
        this._cameraMovedSincePick = false;
        this.onSelectPart(null, { hitStack: [], layerIndex: -1 });
        return;
      }

      // Layered click-through: if the camera hasn't moved, click through the already-selected piece
      // (and any outer pieces already clicked through) to reach arbitrarily deep layers behind it.
      let chosenId = orderedPartIds[0];
      if (this._cameraMovedSincePick) {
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

      const layerIndex = orderedPartIds.indexOf(chosenId);
      this.onSelectPart(chosenId, { hitStack: orderedPartIds, layerIndex });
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

  _addPartVisual(part, geo, mat, parent, holder, { visible = true, forceOpaque = false, leaderLine = null } = {}) {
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
      mesh,
      mat,
      parent,
      leaderLine,
      forceOpaque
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
      gaugeParts = [],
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
    this._disposeGroup(this.partsGroup, true);
    this._disposeGroup(this.overlayGroup, false);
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
    this._pruneGeoCache(activeMeshes);

    this._rebuildBedGrid(bedSize.width, bedSize.depth, bedSize.height, mode === 'bed');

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
    } else if (mode === 'part') {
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

  _computeVisiblePartsBox() {
    this.cadRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    for (let i = 0; i < this._partEntries.length; i++) {
      const entry = this._partEntries[i];
      if (!entry.holder.visible) continue;
      const geo = entry.mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      tmpBox.copy(geo.boundingBox).applyMatrix4(entry.mesh.matrixWorld);
      box.union(tmpBox);
    }
    return box;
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

  fitCameraToBox(box, rawViewDir, margin = 1.18, minDist = 50) {
    if (!this.camera || !this.controls || !box || box.isEmpty()) return;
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

    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(viewDir, reqDist);
    this.controls.update();
    this._needsRender = true;
  }

  _startLoop() {
    const tick = () => {
      this._animId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this._clock.getDelta());

      if (this.animateParts && (this.mode === 'assembled' || this.mode === 'exploded')) {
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
    this._disposeGroup(this.partsGroup, true);
    this._disposeGroup(this.overlayGroup, false);
    this._disposeGroup(this._bedGridGroup, false);
    this._pruneGeoCache(new Set());
    this.controls.dispose();
    this.renderer.dispose();
  }
}
