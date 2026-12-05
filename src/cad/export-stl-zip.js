/**
 * Pure-JS Uncompressed STORE ZIP Builder (IEEE 802.3 CRC32) & Binary STL Export Utilities.
 * Project-agnostic — operates purely on ManifoldMeshBuilder and the PrintablePart contract.
 * Ported & generalized from peaceful-pascal/index.html (L5412-L5500, L8298, L10693-L10705).
 */

import { ManifoldMeshBuilder } from './mesh-builder.js';
import { packBedLayout, packMultiBedLayout } from './bed-packer.js';
import { getPrintableParts } from './part-contract.js';
import { appendSpecTagToMesh } from './spec-tag.js';

const _crc32Table = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

export function crc32Bytes(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) {
    c = _crc32Table[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Builds a standards-compliant STORE ZIP Blob entirely in JS (zero external dependencies).
 * @param {Array<{name: string, data: Uint8Array|string}>} fileList
 * @returns {Blob}
 */
export function createZipBlob(fileList) {
  const encoder = new TextEncoder();
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (let i = 0; i < fileList.length; i++) {
    const item = fileList[i];
    const nameBytes = encoder.encode(item.name);
    const dataBytes = (item.data instanceof Uint8Array) ? item.data : encoder.encode(String(item.data));
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true);      // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(lh, 30).set(nameBytes);

    localChunks.push(new Uint8Array(lh), dataBytes);

    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);

    centralChunks.push(new Uint8Array(ch));
    offset += lh.byteLength + size;
  }

  let centralSize = 0;
  centralChunks.forEach(c => { centralSize += c.byteLength; });

  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, fileList.length, true);
  ev.setUint16(10, fileList.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd)], { type: 'application/zip' });
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports a single PrintablePart directly to a Binary STL file download.
 * Supports optional verbose filename/header overrides and optional 3D Spec Tag Slab embedding.
 */
export function exportSinglePartStl(part, headerPrefix = '', opts = {}) {
  const {
    filenameOverride = null,
    headerOverride = null,
    specTagMesh = null,
    specTagGap = 6.0
  } = opts;
  const header = headerOverride || (headerPrefix ? `${headerPrefix} - ${part.name} (mm)` : `${part.name} (mm)`);
  const exportMesh = specTagMesh ? appendSpecTagToMesh(part.mesh, specTagMesh, specTagGap) : part.mesh;
  const stlBytes = exportMesh.toBinarySTL(header);
  const filename = filenameOverride || part.filename || `${part.id}.stl`;
  triggerBlobDownload(new Blob([stlBytes], { type: 'application/octet-stream' }), filename);
  return { filename, bytes: stlBytes.byteLength, bounds: exportMesh.getBounds(), hasSpecTag: Boolean(specTagMesh) };
}

/**
 * Combines all placements from `packBedLayout` into a single bed-centered ManifoldMeshBuilder.
 */
export function buildPackedBedMesh(packed) {
  const combined = new ManifoldMeshBuilder();
  for (let i = 0; i < packed.placements.length; i++) {
    const pl = packed.placements[i];
    combined.appendRotatedTransformed(pl.part.mesh, pl.rotZ, pl.dx, pl.dy, pl.dz);
  }
  combined.shiftToBedOrigin(true);
  return combined;
}

/**
 * Packs PrintablePart[] onto a print bed and downloads a single combined Binary STL.
 */
export function exportPackedBedStl(parts, opts = {}) {
  const {
    stlHeader = 'Packed Print Bed (mm)',
    buildFilename = (bb) => `print_bed_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    packOptions = {}
  } = opts;

  const packed = packBedLayout(parts, packOptions);
  const combined = buildPackedBedMesh(packed);
  const stlBytes = combined.toBinarySTL(stlHeader);
  const bb = packed.bounds;
  const filename = buildFilename(bb, packed);
  triggerBlobDownload(new Blob([stlBytes], { type: 'application/octet-stream' }), filename);
  return { filename, bounds: bb, count: packed.partCount, fitsBed: packed.fitsBed, bytes: stlBytes.byteLength };
}

/**
 * Exports an already-packed plate object (from packBedLayout or packMultiBedLayout) directly to STL.
 */
export function exportPackedPlateStl(packedPlate, opts = {}) {
  const {
    stlHeader = 'Packed Print Plate (mm)',
    buildFilename = (bb, pl) => `print_plate_${(pl.plateIndex || 0) + 1}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`,
    specTagMesh = null,
    specTagGap = 6.0
  } = opts;
  const baseMesh = buildPackedBedMesh(packedPlate);
  const combined = specTagMesh ? appendSpecTagToMesh(baseMesh, specTagMesh, specTagGap) : baseMesh;
  const stlBytes = combined.toBinarySTL(stlHeader);
  const bb = packedPlate.bounds;
  const filename = buildFilename(bb, packedPlate);
  triggerBlobDownload(new Blob([stlBytes], { type: 'application/octet-stream' }), filename);
  return { filename, bounds: combined.getBounds(), count: packedPlate.partCount, fitsBed: packedPlate.fitsBed, bytes: stlBytes.byteLength, hasSpecTag: Boolean(specTagMesh) };
}

/**
 * Builds and downloads a ZIP archive containing all printable STL files (grouped by category),
 * multi-plate packed-bed STL files fitted to the configured printer volume, optional calibration
 * gauge & structural test STLs, standalone 3D Spec Tag Slab STL, README/BOM text, and config JSON.
 */
export function exportAssemblyZip(parts, opts = {}) {
  const {
    zipFilename = `cad_export_${Date.now()}.zip`,
    readmeText = '',
    configJson = null,
    configFilename = 'params_config.json',
    gaugeParts = [],
    includePackedBed = true,
    packedPlates = null,
    bedStlHeader = 'Packed Print Plate (mm)',
    packOptions = {},
    groupByCategory = true,
    filenameTransform = (name) => name,
    headerTransform = (hdr) => hdr,
    specTagPart = null,
    embedSpecTagInPlates = false,
    specTagGap = 6.0
  } = opts;

  const printable = getPrintableParts(parts);
  const files = [];

  if (specTagPart && specTagPart.mesh) {
    files.push({
      name: specTagPart.filename || filenameTransform('00_spec_tag.stl'),
      data: specTagPart.mesh.toBinarySTL(headerTransform(`${specTagPart.name} (mm)`))
    });
  }

  for (let i = 0; i < printable.length; i++) {
    const p = printable[i];
    const folder = groupByCategory && p.category ? `stl/${p.category}/` : 'stl/';
    const qtyTag = p.qty > 1 ? ` (print ${p.qty}x)` : '';
    files.push({
      name: `${folder}${filenameTransform(p.filename)}`,
      data: p.mesh.toBinarySTL(headerTransform(`${p.name}${qtyTag} (mm)`))
    });
  }

  if (includePackedBed && printable.length > 0) {
    const multi = (packedPlates && Array.isArray(packedPlates.plates) && packedPlates.plates.length > 0)
      ? packedPlates
      : packMultiBedLayout(printable, packOptions);
    for (let i = 0; i < multi.plates.length; i++) {
      const pl = multi.plates[i];
      const rawBedMesh = buildPackedBedMesh(pl);
      const bedMesh = (embedSpecTagInPlates && specTagPart?.mesh)
        ? appendSpecTagToMesh(rawBedMesh, specTagPart.mesh, specTagGap)
        : rawBedMesh;
      const bb = pl.bounds;
      const slug = pl.plateSlug ? `_${pl.plateSlug}` : '';
      const label = pl.plateLabel ? ` (${pl.plateLabel})` : '';
      const basePlateName = multi.plates.length === 1
        ? `print_bed${slug}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`
        : `plate_${String(i + 1).padStart(2, '0')}_of_${String(multi.plates.length).padStart(2, '0')}${slug}_${Math.round(bb.sizeX)}x${Math.round(bb.sizeY)}mm.stl`;
      files.push({
        name: `plates/${filenameTransform(basePlateName)}`,
        data: bedMesh.toBinarySTL(headerTransform(`${bedStlHeader} P${i + 1}/${multi.plates.length}${label} (mm)`))
      });
    }
  }

  for (let i = 0; i < gaugeParts.length; i++) {
    const gp = gaugeParts[i];
    if (gp && gp.mesh) {
      const subDir = gp.meta?.boardGroup === 'structural' ? 'test-sections/' : 'calibration/';
      const rawName = gp.filename || `calibration_${i + 1}.stl`;
      files.push({
        name: `${subDir}${filenameTransform(rawName)}`,
        data: gp.mesh.toBinarySTL(headerTransform(`${gp.name || 'Tolerance Gauge'} (mm)`))
      });
    }
  }

  if (readmeText) {
    files.push({ name: 'README_BOM.txt', data: readmeText });
  }

  if (configJson) {
    const str = typeof configJson === 'string' ? configJson : JSON.stringify(configJson, null, 2);
    files.push({ name: configFilename, data: str });
  }

  const blob = createZipBlob(files);
  triggerBlobDownload(blob, zipFilename);
  return { zipFilename, fileCount: files.length, printableCount: printable.length };
}

/**
 * Exports a suite of standalone calibration gauge boards & structural test sections into a ZIP archive.
 */
export function exportGaugeBoardsZip(gaugeParts, opts = {}) {
  const {
    zipFilename = `calibration_boards_${Date.now()}.zip`,
    headerPrefix = 'Calibration Board',
    readmeText = '',
    filenameTransform = (name) => name,
    headerTransform = (hdr) => hdr,
    specTagPart = null,
    embedSpecTagInStls = false,
    specTagGap = 6.0
  } = opts;

  const valid = (gaugeParts || []).filter(gp => gp && gp.mesh && gp.mesh.indices.length > 0);
  const files = valid.map((gp, idx) => {
    const rawName = gp.filename || `calibration_board_${String(idx + 1).padStart(2, '0')}.stl`;
    const subDir = gp.meta?.boardGroup === 'structural' ? 'test-sections/' : 'calibration/';
    const meshToWrite = (embedSpecTagInStls && specTagPart?.mesh)
      ? appendSpecTagToMesh(gp.mesh, specTagPart.mesh, specTagGap)
      : gp.mesh;
    return {
      name: `${subDir}${filenameTransform(rawName)}`,
      data: meshToWrite.toBinarySTL(headerTransform(`${headerPrefix} - ${gp.name || `Board ${idx + 1}`} (mm)`))
    };
  });

  if (specTagPart && specTagPart.mesh) {
    files.unshift({
      name: specTagPart.filename || filenameTransform('00_spec_tag.stl'),
      data: specTagPart.mesh.toBinarySTL(headerTransform(`${specTagPart.name} (mm)`))
    });
  }

  if (readmeText) {
    files.push({ name: 'CALIBRATION_GUIDE.txt', data: readmeText });
  } else if (valid.length > 0) {
    const lines = [
      'MODULAR 3D-PRINTER TOLERANCE CALIBRATION BOARDS & STRUCTURAL TEST SECTIONS',
      '==========================================================================',
      'All STLs are 100% watertight and pre-oriented flat on Z=0 (ZERO supports).',
      'Print any individual board or structural test kit with your target nozzle & filament.',
      '',
      ...valid.map((gp, i) => {
        const b = gp.bounds;
        const related = (gp.meta?.relatedParts || [])
          .map(rp => `     - ${rp.label}: ${rp.why}`)
          .join('\n');
        const relBlock = related ? `\n   Tests / Calibrates Parts:\n${related}` : '';
        return `${i + 1}. ${filenameTransform(gp.filename)} (${b.sizeX.toFixed(1)} x ${b.sizeY.toFixed(1)} x ${b.sizeZ.toFixed(1)} mm)\n   ${gp.name}\n   ${gp.printOrientationNote || ''}${relBlock}\n`;
      })
    ];
    files.push({ name: 'CALIBRATION_GUIDE.txt', data: lines.join('\n') });
  }

  const blob = createZipBlob(files);
  triggerBlobDownload(blob, zipFilename);
  return { zipFilename, fileCount: files.length, boardCount: valid.length };
}
