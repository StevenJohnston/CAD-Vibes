/**
 * Shared PrintablePart & AssemblyBundle Data Contract.
 * Project-agnostic bridge connecting any parametric CAD project to viewport, bed-packer, and exporters.
 */

import { computeConvexHullXY, boundsToRectPoly2D } from './geom2d.js';

/**
 * @typedef {Object} AssemblyTransform
 * @property {[number, number, number]} position - Translation [x, y, z] in assembled CAD Z-up mm space.
 * @property {[number, number, number]} rotation - Euler XYZ rotation [rx, ry, rz] in radians in CAD Z-up space.
 * @property {[number, number, number]} [pivot]  - Optional local pivot [px, py, pz] applied before rotation.
 */

/**
 * @typedef {Object} PartAnimation
 * @property {'x'|'y'|'z'} axis         - Local rotation axis in part's coordinate frame (or assembled axis if worldAxis=true).
 * @property {[number, number, number]} [pivot] - Local pivot point around which the part rotates.
 * @property {number} speedMultiplier   - Angular velocity multiplier relative to base animation speed (rad/s).
 */

/**
 * @typedef {Object} PrintablePart
 * @property {string} id
 * @property {string} name
 * @property {string} category
 * @property {string} filename
 * @property {import('./mesh-builder.js').ManifoldMeshBuilder} mesh - Watertight mesh in optimal print-bed orientation (Z >= 0).
 * @property {{minX:number,maxX:number,minY:number,maxY:number,minZ:number,maxZ:number,sizeX:number,sizeY:number,sizeZ:number}} bounds
 * @property {Array<{x:number,y:number}>} bedFootprintPoly - 2D CCW convex hull for print-bed packing.
 * @property {boolean} printable          - If false, shown in Assembled/Exploded views but excluded from Print Bed & STL/ZIP.
 * @property {number} qty                 - Quantity required per machine build (expanded automatically by bed packer).
 * @property {number} color               - Hex color (e.g. 0x64748b).
 * @property {number} roughness           - PBR roughness (0..1).
 * @property {number} metalness           - PBR metalness (0..1).
 * @property {number} opacity             - Material opacity (0..1).
 * @property {boolean} cutawayGroup       - If true, becomes translucent when viewport cutaway mode is enabled.
 * @property {AssemblyTransform} assemblyTransform
 * @property {[number, number, number]} explodedOffset - CAD Z-up mm offset applied at 100% exploded view.
 * @property {PartAnimation|null} animation
 * @property {string} printOrientationNote
 * @property {object} [meta]              - Optional extra metadata (material suggestion, infill %, weight estimate, etc.).
 */

/**
 * Normalizes and constructs a standard PrintablePart object from a partial specification.
 * Automatically computes `bounds` and `bedFootprintPoly` from `mesh` if omitted.
 */
export function createPart(spec) {
  if (!spec || !spec.id || !spec.mesh) {
    throw new Error('createPart requires at least { id, mesh }');
  }
  const mesh = spec.mesh;
  const printable = spec.printable !== undefined ? Boolean(spec.printable) : true;
  const bounds = spec.bounds || mesh.getBounds();
  const bedFootprintPoly =
    (spec.bedFootprintPoly && spec.bedFootprintPoly.length >= 3)
      ? spec.bedFootprintPoly
      : (printable
          ? (computeConvexHullXY(mesh.positions) || boundsToRectPoly2D(bounds))
          : boundsToRectPoly2D(bounds));
  const filename = spec.filename || `${spec.id}.stl`;
  const at = spec.assemblyTransform || {};

  return {
    id: String(spec.id),
    name: spec.name || String(spec.id),
    category: spec.category || (printable ? 'parts' : 'hardware'),
    filename,
    mesh,
    bounds,
    bedFootprintPoly,
    printable,
    qty: Math.max(1, Math.round(spec.qty || 1)),
    color: spec.color !== undefined ? spec.color : 0x64748b,
    roughness: spec.roughness !== undefined ? spec.roughness : 0.44,
    metalness: spec.metalness !== undefined ? spec.metalness : 0.14,
    opacity: spec.opacity !== undefined ? spec.opacity : 1.0,
    cutawayGroup: Boolean(spec.cutawayGroup),
    assemblyTransform: {
      position: Array.isArray(at.position) ? [at.position[0] || 0, at.position[1] || 0, at.position[2] || 0] : [0, 0, 0],
      rotation: Array.isArray(at.rotation) ? [at.rotation[0] || 0, at.rotation[1] || 0, at.rotation[2] || 0] : [0, 0, 0],
      pivot: Array.isArray(at.pivot) ? [at.pivot[0] || 0, at.pivot[1] || 0, at.pivot[2] || 0] : [0, 0, 0]
    },
    explodedOffset: Array.isArray(spec.explodedOffset)
      ? [spec.explodedOffset[0] || 0, spec.explodedOffset[1] || 0, spec.explodedOffset[2] || 0]
      : [0, 0, 0],
    animation: spec.animation || null,
    printOrientationNote: spec.printOrientationNote || '',
    meta: spec.meta || {}
  };
}

/**
 * Filters a part catalog down to printable parts only.
 */
export function getPrintableParts(parts) {
  return (parts || []).filter(p => p && p.printable !== false && p.mesh && p.mesh.indices.length > 0);
}

/**
 * Runs topological watertightness validation across all printable parts in an assembly.
 */
export function validateAssemblyManifold(parts) {
  const results = [];
  let allWatertight = true;
  let totalTriangles = 0;
  let totalVolumeCm3 = 0;
  const meshCache = new Map();

  for (const part of getPrintableParts(parts)) {
    let v = meshCache.get(part.mesh);
    if (!v) {
      v = part.mesh.validateManifold();
      meshCache.set(part.mesh, v);
    }
    if (!v.watertight) allWatertight = false;
    totalTriangles += v.triangleCount * part.qty;
    totalVolumeCm3 += (v.signedVolumeMm3 / 1000) * part.qty;
    results.push({ id: part.id, name: part.name, qty: part.qty, ...v });
  }

  return {
    allWatertight,
    totalTriangles,
    totalVolumeCm3,
    parts: results
  };
}
