/**
 * Non-Printed Reference Fasteners (ISO Metric Bolts & Nuts) for the Stained Glass Ring Saw.
 *
 * Renders all bolts (hex head bolts & socket head cap screws) and nuts (standard hex nuts & Nyloc lock nuts)
 * across the entire ring saw assembly in crisp watertight 6-sided hex geometry:
 *   - All Bolts: Silvery Blue (metallic)
 *   - All Nuts:  Grey Blue (matte/satin steel)
 *
 * All parts are marked `printable: false, category: 'hardware'` so they render in Assembled & Exploded
 * views when Reference Hardware is toggled on, while remaining excluded from Print Bed & STL/ZIP exports.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { ensureCCW2D, makeCircle2D, makeHex2D } from '../../../cad/geom2d.js';
import { addCylinder, addTube, addStackedZLayers } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { VERIFIED_FASTENERS } from '../params.js';

// Material palette requested by user:
//   - Bolts: Silvery Blue (luminous cool silver-blue with metallic sheen)
//   - Nuts:  Grey Blue (distinct cooler slate grey-blue contrasting cleanly with bolts)
export const BOLT_STYLE = {
  color: 0xa6cef2,
  roughness: 0.24,
  metalness: 0.58
};

export const NUT_STYLE = {
  color: 0x607b96,
  roughness: 0.36,
  metalness: 0.42
};

export const WASHER_STYLE = {
  color: 0x94a3b8,
  roughness: 0.28,
  metalness: 0.72
};

// Caliper-verified M3/M4/M5 fastener dimensions from params.js (plus ISO fallbacks for M6–M8)
const METRIC_SPECS = {
  3: {
    d: 3.0,
    hexAF: VERIFIED_FASTENERS[3].hexAF,
    hexHeadH: VERIFIED_FASTENERS[3].hexHeadH,
    shcsOD: VERIFIED_FASTENERS[3].shcsOD,
    shcsH: VERIFIED_FASTENERS[3].shcsH,
    shcsKey: 2.5,
    nutAF: VERIFIED_FASTENERS[3].nutAF,
    nutH: VERIFIED_FASTENERS[3].nutH,
    nylocAF: VERIFIED_FASTENERS[3].nylocAF,
    nylocH: VERIFIED_FASTENERS[3].nylocH
  },
  4: {
    d: 4.0,
    hexAF: VERIFIED_FASTENERS[4].hexAF,
    hexHeadH: VERIFIED_FASTENERS[4].hexHeadH,
    shcsOD: VERIFIED_FASTENERS[4].shcsOD,
    shcsH: VERIFIED_FASTENERS[4].shcsH,
    shcsKey: 3.0,
    nutAF: VERIFIED_FASTENERS[4].nutAF,
    nutH: VERIFIED_FASTENERS[4].nutH,
    nylocAF: VERIFIED_FASTENERS[4].nylocAF,
    nylocH: VERIFIED_FASTENERS[4].nylocH,
    washerOD: VERIFIED_FASTENERS[4].washerOD,
    washerID: VERIFIED_FASTENERS[4].washerID,
    washerH: VERIFIED_FASTENERS[4].washerH
  },
  5: {
    d: 5.0,
    hexAF: VERIFIED_FASTENERS[5].hexAF,
    hexHeadH: VERIFIED_FASTENERS[5].hexHeadH,
    shcsOD: VERIFIED_FASTENERS[5].shcsOD || 8.5,
    shcsH: VERIFIED_FASTENERS[5].shcsH || 5.0,
    shcsKey: 4.0,
    nutAF: VERIFIED_FASTENERS[5].nutAF,
    nutH: VERIFIED_FASTENERS[5].nutH,
    nylocAF: VERIFIED_FASTENERS[5].nylocAF,
    nylocH: VERIFIED_FASTENERS[5].nylocH,
    washerOD: VERIFIED_FASTENERS[5].washerOD,
    washerID: VERIFIED_FASTENERS[5].washerID,
    washerH: VERIFIED_FASTENERS[5].washerH
  },
  6: { d: 6.0, hexAF: 10.0, hexHeadH: 4.0, shcsOD: 10.0, shcsH: 6.0, shcsKey: 5.0, nutAF: 10.0, nutH: 5.0, nylocAF: 10.0, nylocH: 6.0 },
  7: { d: 7.0, hexAF: 11.0, hexHeadH: 4.8, shcsOD: 11.5, shcsH: 7.0, shcsKey: 5.5, nutAF: 11.0, nutH: 5.5, nylocAF: 11.0, nylocH: 7.0 },
  8: { d: 8.0, hexAF: 13.0, hexHeadH: 5.3, shcsOD: 13.0, shcsH: 8.0, shcsKey: 6.0, nutAF: 13.0, nutH: 6.5, nylocAF: 13.0, nylocH: 8.0 }
};

function getMetricSpec(dia) {
  const key = Math.max(3, Math.min(8, Math.round(dia)));
  const base = METRIC_SPECS[key] || METRIC_SPECS[4];
  return { ...base, d: dia };
}

/**
 * Adds a true 6-sided chamfered hexagonal prism (solid, watertight) from zLow to zHigh.
 * Optional bottom and top chamfers bevel the outer hex corners cleanly.
 */
function addChamferedHexPrism(mb, zLow, zHigh, hexAF, hexRot = 0, bevelBot = 0, bevelTop = 0) {
  const h = zHigh - zLow;
  if (h <= 1e-4) return;
  const bb = Math.max(0, Math.min(bevelBot, hexAF * 0.14, h * 0.3));
  const bt = Math.max(0, Math.min(bevelTop, hexAF * 0.14, h * 0.3));

  const rings = [];
  if (bb > 1e-4) {
    rings.push({ z: zLow, poly: makeHex2D(0, 0, hexAF - bb * 1.8, hexRot) });
    rings.push({ z: zLow + bb, poly: makeHex2D(0, 0, hexAF, hexRot) });
  } else {
    rings.push({ z: zLow, poly: makeHex2D(0, 0, hexAF, hexRot) });
  }

  if (bt > 1e-4) {
    rings.push({ z: zHigh - bt, poly: makeHex2D(0, 0, hexAF, hexRot) });
    rings.push({ z: zHigh, poly: makeHex2D(0, 0, hexAF - bt * 1.8, hexRot) });
  } else {
    rings.push({ z: zHigh, poly: makeHex2D(0, 0, hexAF, hexRot) });
  }

  // Bottom cap
  mb.addTriangulatedZ(rings[0].poly, [], rings[0].z, false);

  // Side & chamfer quad strips connecting consecutive 6-vertex rings
  for (let r = 0; r < rings.length - 1; r++) {
    const p0 = rings[r].poly;
    const p1 = rings[r + 1].poly;
    const za = rings[r].z;
    const zb = rings[r + 1].z;
    const n = p0.length;
    for (let i = 0; i < n; i++) {
      const nxt = (i + 1) % n;
      const v00 = mb.addVertex(p0[i].x, p0[i].y, za);
      const v01 = mb.addVertex(p0[nxt].x, p0[nxt].y, za);
      const v11 = mb.addVertex(p1[nxt].x, p1[nxt].y, zb);
      const v10 = mb.addVertex(p1[i].x, p1[i].y, zb);
      mb.addQuadIdx(v00, v01, v11, v10);
    }
  }

  // Top cap
  const last = rings[rings.length - 1];
  mb.addTriangulatedZ(last.poly, [], last.z, true);
}

/**
 * Builds a watertight ISO Hex Head Bolt along local +Z:
 *   - Bearing face under head sits at z = 0
 *   - 6-sided chamfered hex head occupies [-headH, 0]
 *   - Cylindrical shank with chamfered tip occupies [0, shankLen]
 */
function buildHexBoltMesh(dia, shankLen, opts = {}) {
  const spec = getMetricSpec(dia);
  const headH = opts.headH || spec.hexHeadH;
  const hexAF = opts.hexAF || spec.hexAF;
  const hexRot = opts.hexRot || 0;
  const bevel = Math.min(0.45, dia * 0.09);

  const mb = new ManifoldMeshBuilder();
  addChamferedHexPrism(mb, -headH, 0, hexAF, hexRot, bevel, 0);
  addCylinder(mb, 0, 0, 0, shankLen, spec.d * 0.5, 18, 0, Math.min(0.45, spec.d * 0.12));
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Builds a watertight ISO Socket Head Cap Screw (DIN 912) along local +Z:
 *   - Bearing face under head sits at z = 0
 *   - Cylindrical cap head with recessed 6-sided Allen drive socket occupies [-headH, 0]
 *   - Cylindrical shank with chamfered tip occupies [0, shankLen]
 */
function buildSocketHeadBoltMesh(dia, shankLen, opts = {}) {
  const spec = getMetricSpec(dia);
  const headH = opts.headH || spec.shcsH;
  const headR = (opts.headOD || spec.shcsOD) * 0.5;
  const keyAF = spec.shcsKey;
  const socketD = Math.min(headH * 0.52, spec.d * 0.55);

  const headCircle = makeCircle2D(0, 0, headR, 24);
  const socketHex = makeHex2D(0, 0, keyAF, 0);

  const mb = new ManifoldMeshBuilder();
  addStackedZLayers(mb, [
    { zLow: -headH, zHigh: -headH + socketD, outer: headCircle, holes: [socketHex] },
    { zLow: -headH + socketD, zHigh: 0, outer: headCircle, holes: [] }
  ]);
  addCylinder(mb, 0, 0, 0, shankLen, spec.d * 0.5, 18, 0, Math.min(0.45, spec.d * 0.12));
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Builds a watertight ISO Hex Nut or Nyloc Lock Nut along local +Z:
 *   - Bearing face sits at z = 0
 *   - 6-sided hex body occupies [0, hexH] with slightly oversized bore (d/2 + 0.06) to prevent z-fighting with bolt shank
 *   - If nyloc = true, adds a tapered cylindrical nylon-insert collar crown from hexH to totalH
 */
function buildNutMesh(dia, opts = {}) {
  const spec = getMetricSpec(dia);
  const nyloc = Boolean(opts.nyloc);
  const hexAF = opts.hexAF || (nyloc ? (spec.nylocAF || spec.hexAF) : (spec.nutAF || spec.hexAF));
  const hexRot = opts.hexRot || 0;
  const boreR = spec.d * 0.5 + 0.06;
  const totalH = opts.height || (nyloc ? spec.nylocH : spec.nutH);
  const hexH = nyloc ? Math.min(spec.nutH, totalH * 0.70) : totalH;

  const hexPoly = ensureCCW2D(makeHex2D(0, 0, hexAF, hexRot));
  const borePoly = makeCircle2D(0, 0, boreR, 18);

  const mb = new ManifoldMeshBuilder();
  if (nyloc && totalH > hexH + 0.35) {
    const collarR = Math.max(boreR + 0.45, hexAF * 0.44);
    const collarTopR = Math.max(boreR + 0.25, collarR - 0.35);
    const collarBase = makeCircle2D(0, 0, collarR, 22);
    const collarTop = makeCircle2D(0, 0, collarTopR, 22);
    const zMid = hexH + (totalH - hexH) * 0.55;
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: hexH, outer: hexPoly, holes: [borePoly] },
      { zLow: hexH, zHigh: zMid, outer: collarBase, holes: [borePoly] },
      { zLow: zMid, zHigh: totalH, outer: collarTop, holes: [borePoly] }
    ]);
  } else {
    // Crisp 6-sided hex nut with subtle top chamfer lip
    const ch = Math.min(0.32, hexH * 0.12);
    const hexChamf = ensureCCW2D(makeHex2D(0, 0, hexAF - ch * 1.4, hexRot));
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: hexH - ch, outer: hexPoly, holes: [borePoly] },
      { zLow: hexH - ch, zHigh: hexH, outer: hexChamf, holes: [borePoly] }
    ]);
  }
  mb.ensureOutwardWinding();
  return mb;
}

/**
 * Helper: Creates a reference bolt PrintablePart in silvery blue.
 */
function makeBoltPart(id, name, mesh, position, rotation, explodedOffset) {
  return createPart({
    id,
    name,
    category: 'hardware',
    filename: `${id}.stl`,
    mesh,
    printable: false,
    qty: 1,
    color: BOLT_STYLE.color,
    roughness: BOLT_STYLE.roughness,
    metalness: BOLT_STYLE.metalness,
    assemblyTransform: { position, rotation },
    explodedOffset
  });
}

/**
 * Helper: Creates a reference nut PrintablePart in grey blue.
 */
function makeNutPart(id, name, mesh, position, rotation, explodedOffset) {
  return createPart({
    id,
    name,
    category: 'hardware',
    filename: `${id}.stl`,
    mesh,
    printable: false,
    qty: 1,
    color: NUT_STYLE.color,
    roughness: NUT_STYLE.roughness,
    metalness: NUT_STYLE.metalness,
    assemblyTransform: { position, rotation },
    explodedOffset
  });
}

/**
 * Builds a watertight flat steel washer along local +Z occupying [0, thick].
 */
function buildWasherMesh(od, id, thick) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, thick, od * 0.5, id * 0.5, 28, Math.min(0.15, thick * 0.2), Math.min(0.15, thick * 0.2));
  mb.ensureOutwardWinding();
  return mb;
}

function makeWasherPart(id, name, mesh, position, rotation, explodedOffset) {
  return createPart({
    id,
    name,
    category: 'hardware',
    filename: `${id}.stl`,
    mesh,
    printable: false,
    qty: 1,
    color: WASHER_STYLE.color,
    roughness: WASHER_STYLE.roughness,
    metalness: WASHER_STYLE.metalness,
    assemblyTransform: { position, rotation },
    explodedOffset
  });
}

/**
 * Builds every bolt, nut, and steel washer in the Stained Glass Ring Saw assembly.
 */
export function buildFasteners(params, kin) {
  const parts = [];
  const ROT_POS_Z = [0, 0, 0];
  const ROT_NEG_Z = [Math.PI, 0, 0];
  const ROT_POS_X = [0, Math.PI * 0.5, 0];
  const ROT_NEG_X = [0, -Math.PI * 0.5, 0];
  const ROT_POS_Y = [-Math.PI * 0.5, 0, 0];
  const ROT_NEG_Y = [Math.PI * 0.5, 0, 0];

  // =========================================================================
  // 1. 8x Double-Shear Smooth Belt Idler Axle Hex Bolts + 8x Nyloc Nuts (P1–P8)
  //    All bolt heads seat in right spine at axleHeadSeatX (+11.7 mm), spanning through
  //    pulleys & Left Axle Bridge to M4 Nyloc nuts at axleNutSeatX (-10.5 mm) -> exact M4×30!
  // =========================================================================
  {
    const idlerDia = kin.idlerBoltDia;
    const spec = getMetricSpec(idlerDia);
    const idlerStations = [
      { st: kin.p1, exp: [-30, -18, -8] },
      { st: kin.p2, exp: [-30, 0, -24] },
      { st: kin.p3, exp: [-30, 14, -12] },
      { st: kin.p4, exp: [-30, 16, 4] },
      { st: kin.p5, exp: [-30, 8, 36] },
      { st: kin.p6, exp: [-30, -22, 26] },
      { st: kin.p7, exp: [-30, 24, 24] },
      { st: kin.p8, exp: [-30, 24, -6] }
    ];

    const nutMesh = buildNutMesh(idlerDia, { nyloc: true, hexRot: Math.PI / 6 });
    const xHeadSeat = kin.axleHeadSeatX;
    const xNutSeat = kin.axleNutSeatX;
    const rawShankLen = (xHeadSeat - xNutSeat) + spec.nylocH + 1.5;
    const shankLen = Math.ceil(rawShankLen / 5) * 5; // Exact standard bolt length (M4×30 default!)
    const boltMesh = buildHexBoltMesh(idlerDia, shankLen, { hexRot: Math.PI / 6 });

    idlerStations.forEach(({ st, exp }, idx) => {
      const isTens = st.role === 'tensioner';

      parts.push(makeBoltPart(
        `ref_idler_bolt_${idx + 1}`,
        `Double-Shear Idler Axle Hex Bolt M${Math.round(idlerDia)}×${shankLen} (${st.name})`,
        boltMesh,
        [xHeadSeat, st.y, st.z],
        ROT_NEG_X,
        [isTens ? 64 : 52, exp[1], exp[2]]
      ));

      parts.push(makeNutPart(
        `ref_idler_nut_${idx + 1}`,
        `Double-Shear Idler Axle Nyloc Nut M${Math.round(idlerDia)} (${st.name})`,
        nutMesh,
        [xNutSeat, st.y, st.z],
        ROT_NEG_X,
        [-98, exp[1], exp[2]]
      ));
    });
  }

  // =========================================================================
  // 2. 4x Double-Shear Plastic V-Guide Roller M4×30 Hex Bolts + 4x M4 Nyloc Nuts (G1–G4)
  //    + 5x Pre-Assembly Curved Belt Guide Rail M4×20 Hex Bolts + 5x Recessed Standard M4 Hex Nuts (L1–L3, U1–U2)
  // =========================================================================
  {
    const spec = getMetricSpec(4.0);
    const vExps = [
      [-20, -16, -22],
      [-20,  14,  24],
      [-20,  -8,  34],
      [-20,  16, -22]
    ];
    const xHeadSeat = kin.axleHeadSeatX;
    const xNutSeat = kin.axleNutSeatX;
    const shankLen = Math.ceil(((xHeadSeat - xNutSeat) + spec.nylocH + 1.5) / 5) * 5;
    const boltMesh = buildHexBoltMesh(4.0, shankLen, { hexRot: Math.PI / 6 });
    const nutMesh = buildNutMesh(4.0, { nyloc: true, hexRot: Math.PI / 6 });

    kin.vGuideStations.forEach((st, idx) => {
      const exp = vExps[idx] || [-20, 0, 0];
      // Align M4 hex bolt flats parallel to the radial slot (ROT_NEG_X maps local X->+Z, Y->+Y, so flat angle = PI/2 - theta!)
      const slotBoltMesh = buildHexBoltMesh(4.0, shankLen, { hexRot: Math.PI * 0.5 - st.theta });
      parts.push(makeBoltPart(
        `ref_vguide_bolt_${idx + 1}`,
        `Double-Shear V-Guide Axle Hex Bolt M4×${shankLen} (G${idx + 1})`,
        slotBoltMesh,
        [xHeadSeat, st.rollerY, st.rollerZ],
        ROT_NEG_X,
        [54, exp[1], exp[2]]
      ));

      parts.push(makeNutPart(
        `ref_vguide_nut_${idx + 1}`,
        `Double-Shear V-Guide Axle Nyloc Nut M4 (G${idx + 1})`,
        nutMesh,
        [xNutSeat, st.rollerY, st.rollerZ],
        ROT_NEG_X,
        [-98, exp[1], exp[2]]
      ));
    });

    // 5× Existing M4 Arch Bolts (L1–L3, U1–U2) now use on-hand M4×20 Hex Bolts + Recessed Standard M4 Hex Nuts
    // inside 19b/19d's Ø12.0 mm socket pockets so both belt+blade arches bolt shut BEFORE adding frozen 03b!
    // (Using M4×30 Hex bolts + outer Nyloc nuts on 03b ALSO fits with zero geometry changes!)
    const mr = kin.beltGuideRails.m4Recess;
    const railBoltLen = mr ? mr.boltLen : shankLen;
    const railNutSeatX = mr ? mr.nutSeatX : xNutSeat;
    const railBoltMesh = buildHexBoltMesh(4.0, railBoltLen, { hexRot: Math.PI / 6 });
    const railRecessedNutMesh = buildNutMesh(4.0, { nyloc: false, hexRot: Math.PI / 6 });

    kin.beltGuideRailBolts.forEach((b, idx) => {
      const isUpper = idx >= kin.beltGuideRails.lower.bolts.length;
      const expZ = isUpper ? 28 : -28;
      parts.push(makeBoltPart(
        `ref_rail_bolt_${idx + 1}`,
        `Pre-Assembly Arch Clamp Hex Bolt M4×${railBoltLen} (${b.name})`,
        railBoltMesh,
        [xHeadSeat, b.y, b.z],
        ROT_NEG_X,
        [54, 0, expZ]
      ));

      parts.push(makeNutPart(
        `ref_rail_nut_${idx + 1}`,
        `Recessed Arch Cap Hex Nut M4 (${b.name}, sub-flush before 03b)`,
        railRecessedNutMesh,
        [railNutSeatX, b.y, b.z],
        ROT_NEG_X,
        [-78, 0, expZ]
      ));
    });

    // 4× Sub-Flush M3×12 Hex Bolts + 4× Standard M3 Hex Nuts clamping K1–K4 (623ZZ) Arch Keeper Rollers inside 19a–19d!
    if (kin.bladeKeepers && kin.bladeKeepers.enabled && kin.bladeKeepers.stations.length > 0) {
      const bk = kin.bladeKeepers;
      const kNutMesh = buildNutMesh(3.0, { nyloc: false, hexRot: Math.PI / 6 });
      const kExps = [
        [28,   0, -30],
        [28,  24,  -8],
        [28,  24,  12],
        [28, -18,  26]
      ];
      bk.stations.forEach((st, idx) => {
        const exp = kExps[idx] || [28, 0, 0];
        const kBoltMesh = buildHexBoltMesh(3.0, bk.m3BoltLen, { hexRot: Math.PI * 0.5 - st.theta });
        parts.push(makeBoltPart(
          `ref_keeper_bolt_${idx + 1}`,
          `Sub-Flush Arch Keeper Axle Hex Bolt M3×${bk.m3BoltLen} (${st.id.toUpperCase()})`,
          kBoltMesh,
          [bk.m3HeadSeatX, st.y, st.z],
          ROT_NEG_X,
          [exp[0], exp[1], exp[2]]
        ));
        parts.push(makeNutPart(
          `ref_keeper_nut_${idx + 1}`,
          `Sub-Flush Arch Keeper Hex Nut M3 (${st.id.toUpperCase()})`,
          kNutMesh,
          [bk.m3NutSeatX, st.y, st.z],
          ROT_NEG_X,
          [-74, exp[1], exp[2]]
        ));
      });
    }
  }

  // =========================================================================
  // 3. Under-Table & Upper Stabilizer Radially Aligned Pinch-Bearing M4 Bolts + Nyloc Nuts
  // =========================================================================
  {
    const spec = getMetricSpec(4.0);
    const nutMesh = buildNutMesh(4.0, { nyloc: true, hexRot: 0 });

    const addPinchFastenerPair = (prefix, label, cfg, expBase) => {
      const headDist = 3.6; // Seated on front hex/slot recess floor (hexD = 3.6 mm for verified 3.0 mm M4 hex head!)
      const nutDist = cfg.axisToFront + kin.pinchBearingW * 0.5;
      const shankLen = Math.ceil(((nutDist + spec.nylocH + 1.2) - headDist) / 5) * 5; // Exact on-hand M4×20 Hex!
      const boltMesh = buildHexBoltMesh(4.0, shankLen, { hexRot: 0 });
      const rot = [-Math.PI * 0.5 + cfg.tiltRad, 0, 0];
      const yHeadSeat = cfg.originY + headDist * cfg.cos;
      const zHeadSeat = cfg.originZ + headDist * cfg.sin;
      const yNutSeat = cfg.originY + nutDist * cfg.cos;
      const zNutSeat = cfg.originZ + nutDist * cfg.sin;

      [
        { side: 'l', tag: 'Left',  x: cfg.xLeft,  expX: -12 },
        { side: 'r', tag: 'Right', x: cfg.xRight, expX: +12 }
      ].forEach(({ side, tag, x, expX }) => {
        parts.push(makeBoltPart(
          `ref_pinch_bolt_${prefix}_${side}`,
          `${label} ${tag} Pinch Hex Bolt (M4×20)`,
          boltMesh,
          [x, yHeadSeat, zHeadSeat],
          rot,
          [expBase[0] + expX, expBase[1] - 20, expBase[2]]
        ));

        parts.push(makeNutPart(
          `ref_pinch_nut_${prefix}_${side}`,
          `${label} ${tag} Pinch Nyloc Nut (M4)`,
          nutMesh,
          [x, yNutSeat, zNutSeat],
          rot,
          [expBase[0] + expX, expBase[1] + 22, expBase[2]]
        ));
      });
    };

    // Under-table pinch bridge pair (always present, radially aligned!)
    addPinchFastenerPair(
      'low',
      'Under-Table',
      kin.pinchLow,
      [0, -48, -14]
    );

    // Adjustable upper stabilizer pair + clamp lock bolt & nut (optional, radially aligned!)
    if (kin.hasUpperStabilizer) {
      const ph = kin.pinchHigh;
      addPinchFastenerPair(
        'high',
        'Upper Stabilizer',
        ph,
        [-42, -74, 24]
      );

      // On-hand M4×40 SHCS (head pressed into scalloped 15c_stabilizer_lock_knob over 0.8 mm steel M4 flat washer!)
      // + Captive M4 Hex Nut recessed flush inside the spine's tilted -X anti-rotation nut channel (w = 0..wCore0)
      const clampOuterX = kin.stabClampOuterX;
      const washerH = spec.washerH || 0.8;
      const lockShankLen = kin.stabLockBoltLen || 40.0;
      const xHeadSeat = kin.stabBoltSeatX;
      const xNutSeat = kin.spineInnerX + kin.wCore0;
      const lockBoltMesh = buildSocketHeadBoltMesh(4.0, lockShankLen);
      const lockWasherMesh = buildWasherMesh(spec.washerOD || 8.8, spec.washerID || 4.5, washerH);
      const lockNutMesh = buildNutMesh(4.0, { nyloc: false, hexRot: -ph.tiltRad });

      parts.push(makeBoltPart(
        'ref_stabilizer_lock_bolt',
        `Upper Stabilizer Lock Socket Head Bolt (M4×${Math.round(lockShankLen)} SHCS)`,
        lockBoltMesh,
        [xHeadSeat, ph.clampY, ph.clampZ],
        ROT_NEG_X,
        [104, -22, 22]
      ));

      parts.push(makeWasherPart(
        'ref_stabilizer_lock_washer',
        'Upper Stabilizer Flat Steel Washer (M4: 8.8×4.5×0.8 mm)',
        lockWasherMesh,
        [clampOuterX + washerH, ph.clampY, ph.clampZ],
        ROT_NEG_X,
        [82, -22, 22]
      ));

      parts.push(makeNutPart(
        'ref_stabilizer_lock_nut',
        'Upper Stabilizer Flush Captive Hex Nut (M4)',
        lockNutMesh,
        [xNutSeat, ph.clampY, ph.clampZ],
        ROT_NEG_X,
        [8, -22, 22]
      ));
    }
  }

  // =========================================================================
  // 4. Primary C-Belt Pull Tensioner (P5, 15 mm stroke): On-Hand M5×30 Hex Bolt + M5 Washer + M5 Hex Nut
  //    Steel M5 hex nut rides steel-on-steel directly atop 1.0 mm M5 flat washer inside 05_tensioner_knob!
  // =========================================================================
  {
    const pt = kin.primaryTensioner;
    const spec = getMetricSpec(5.0);
    const washerH = spec.washerH || 1.0;
    const studLen = 30.0;
    const zHeadSeat = pt.zActive + pt.headPocketBot + 0.2 + spec.hexHeadH;
    const boltMesh = buildHexBoltMesh(5.0, studLen, { hexRot: 0 });
    const washerMesh = buildWasherMesh(spec.washerOD || 9.8, spec.washerID || 5.3, washerH);

    parts.push(makeBoltPart(
      'ref_primary_tensioner_bolt',
      'Primary C-Belt Tensioner Pull Hex Bolt (M5×30)',
      boltMesh,
      [kin.leadCenterX, pt.y, zHeadSeat],
      ROT_POS_Z,
      [0, 8, 66]
    ));

    parts.push(makeWasherPart(
      'ref_primary_tensioner_washer',
      'Primary C-Belt Tensioner Steel Thrust Washer (M5: 9.8×5.3×1.0 mm)',
      washerMesh,
      [kin.leadCenterX, pt.y, kin.cframeTopZ],
      ROT_POS_Z,
      [0, 8, 82]
    ));

    // M5 hex nut pressed into bottom hex socket of 05_tensioner_knob directly atop the 1.0 mm M5 steel washer!
    const zNutSeat = kin.cframeTopZ + washerH;
    const nutMesh = buildNutMesh(5.0, { nyloc: false, hexRot: 0 });

    parts.push(makeNutPart(
      'ref_primary_tensioner_nut',
      'Primary C-Belt Tensioner Knob Hex Nut (M5)',
      nutMesh,
      [kin.leadCenterX, pt.y, zNutSeat],
      ROT_POS_Z,
      [0, 8, 104]
    ));
  }

  // =========================================================================
  // 5. Secondary GT2 Belt Tensioner: On-Hand M5×30 Leadscrew + Captive M5 Nut, M4 Axle Bolt + M4 Nyloc Nut
  // =========================================================================
  {
    const gt = kin.gt2Tensioner;
    const spec5 = getMetricSpec(5.0);
    const spec4 = getMetricSpec(4.0);
    const gt2BoltLen = gt.leadBoltLenMm || 30;

    // M5×30 push-down hex bolt (head pressed into compact 12b_gt2_tensioner_knob, shank points DOWN -Z into 12a's thrust dimple)
    const zTip = gt.zActive + gt.blockTopH - 0.8;
    const zHeadSeat = zTip + gt2BoltLen;
    const leadBoltMesh = buildHexBoltMesh(5.0, gt2BoltLen, { hexRot: 0 });

    parts.push(makeBoltPart(
      'ref_gt2_tensioner_screw',
      `GT2 Tensioner Leadscrew Hex Bolt (M5×${gt2BoltLen})`,
      leadBoltMesh,
      [kin.leadCenterX, gt.y, zHeadSeat],
      ROT_NEG_Z,
      [0, 4, 82]
    ));

    // Captive M5 hex nut inside rear spine top bridge (gt.nutZBot .. gt.nutZTop)
    const zCaptiveNut = gt.nutZBot + 0.5 * ((gt.nutZTop - gt.nutZBot) - spec5.nutH);
    const captiveNutMesh = buildNutMesh(5.0, { nyloc: false, hexRot: 0 });

    parts.push(makeNutPart(
      'ref_gt2_tensioner_nut',
      'GT2 Tensioner Captive Bridge Hex Nut (M5)',
      captiveNutMesh,
      [kin.leadCenterX, gt.y, zCaptiveNut],
      ROT_POS_Z,
      [10, 4, 34]
    ));

    // M4 idler axle bolt (head flush-recessed at hexD = 3.5 mm inside 12a, shank -> +X through 12d + 624ZZ + Nyloc nut)
    const xHeadSeat = gt.blockStartX + 3.5;
    const xNutSeat = gt.bearingStartX + gt.bearingW;
    const axleShankLen = Math.ceil(((xNutSeat + spec4.nylocH + 1.2) - xHeadSeat) / 5) * 5;
    const axleIsShcs = axleShankLen > 30;
    const axleBoltMesh = axleIsShcs
      ? buildSocketHeadBoltMesh(4.0, axleShankLen)
      : buildHexBoltMesh(4.0, axleShankLen, { hexRot: Math.PI / 6 });
    const axleNutMesh = buildNutMesh(4.0, { nyloc: true, hexRot: Math.PI / 6 });

    parts.push(makeBoltPart(
      'ref_gt2_tensioner_axle',
      `GT2 Tensioner Idler Axle ${axleIsShcs ? 'SHCS' : 'Hex Bolt'} (M4×${axleShankLen})`,
      axleBoltMesh,
      [xHeadSeat, gt.y, gt.zActive],
      ROT_POS_X,
      [-44, 4, 24]
    ));

    parts.push(makeNutPart(
      'ref_gt2_tensioner_axle_nut',
      'GT2 Tensioner Idler Axle Nyloc Nut (M4)',
      axleNutMesh,
      [xNutSeat, gt.y, gt.zActive],
      ROT_POS_X,
      [80, 4, 24]
    ));
  }

  // =========================================================================
  // 6. 2x On-Hand M4×12 SHCS Motor Bulkhead Screws (seated on 2.0 mm printed 11c standoff washers -> exact 6.0 mm safe depth!)
  // =========================================================================
  {
    const mDia = params.motorMountBolt;
    const pitchHalf = params.motorMountPitch * 0.5;
    const spacerT = kin.motorMountSpacerT || 2.0;
    const motorBoltMesh = buildSocketHeadBoltMesh(mDia, 12.0);

    [
      { tag: 'top', label: 'Upper', zSign: +1 },
      { tag: 'bot', label: 'Lower', zSign: -1 }
    ].forEach(({ tag, label, zSign }) => {
      parts.push(makeBoltPart(
        `ref_motor_mount_bolt_${tag}`,
        `${label} Motor Mount Socket Head Screw (M${Math.round(mDia)}×12 SHCS + 2 mm Standoff)`,
        motorBoltMesh,
        [kin.spineOuterX + spacerT, kin.motorY, kin.motorZ + zSign * pitchHalf],
        ROT_NEG_X,
        [48, 12, zSign * 6]
      ));
    });
  }

  // =========================================================================
  // 7. 3x Split-Entry Horizontal Base-Integrated Mortise Cross-Bolts (1× M4×35 SHCS from LEFT + 2× M4×40 SHCS from RIGHT)
  //    + 2x Slotted Motor Cradle Deck Bolts (M4×20 Hex) + 2x Top Motor Clamp Strap Bolts (M4×20 Hex)!
  // =========================================================================
  {
    const bDia = params.boltSize;
    const spec = getMetricSpec(bDia);
    const zTop = kin.tableBottomZ;
    const zDeckNutTop = kin.rearAccessBay.zDeckNutTop;
    const zDeckNutBot = zDeckNutTop - spec.nutH;
    const cm = kin.cframeMortise;

    const deckNutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: 0 });
    const captiveNutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: 0 });

    // 7a. 3x Split-Entry Mortise Cross-Bolts (100% on-hand SHCS lengths!)
    cm.crossBolts.forEach((cb, idx) => {
      const isLeft = Boolean(cb.fromLeft);
      const shankLen = cb.boltLen || (isLeft ? 35 : 40);
      const crossBoltMesh = buildSocketHeadBoltMesh(bDia, shankLen);
      const xHeadSeat = isLeft ? kin.sumpLeftOuterX : kin.sumpRightOuterX;
      const xNutSeat = isLeft ? cb.nutX0 : cb.nutX1;
      const rot = isLeft ? ROT_POS_X : ROT_NEG_X;

      parts.push(makeBoltPart(
        `ref_mortise_cross_bolt_${idx + 1}`,
        `Base-Integrated Mortise Cross-Bolt #${idx + 1} (${isLeft ? 'Left' : 'Right'} Entry, M${Math.round(bDia)}×${shankLen} SHCS)`,
        crossBoltMesh,
        [xHeadSeat, cb.y, cb.z],
        rot,
        [isLeft ? -58 : 58, 0, -10]
      ));
      parts.push(makeNutPart(
        `ref_mortise_cross_nut_${idx + 1}`,
        `Top-Drop Captive Mortise Hex Nut #${idx + 1} (M${Math.round(bDia)})`,
        captiveNutMesh,
        [xNutSeat, cb.y, cb.z],
        rot,
        [0, 0, 56]
      ));
    });

    // 7b. 2x Slotted Motor Cradle Deck Mount Bolts + 2x Underside Captive Deck Hex Nuts
    const zCradleEarTop = zTop + 5.8;
    const cradleDeckLen = Math.ceil(((zCradleEarTop - zDeckNutBot) + 2.0) / 5) * 5;
    const cradleDeckBoltMesh = buildHexBoltMesh(bDia, cradleDeckLen, { hexRot: 0 });
    kin.motorCradleBolts.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_motor_cradle_deck_bolt_${idx + 1}`,
        `Motor Cradle Slotted Deck Bolt #${idx + 1} (M${Math.round(bDia)}×${cradleDeckLen})`,
        cradleDeckBoltMesh,
        [b.x, b.y, zCradleEarTop],
        ROT_NEG_Z,
        [-28, 38, 36]
      ));
      parts.push(makeNutPart(
        `ref_motor_cradle_deck_nut_${idx + 1}`,
        `Motor Cradle Deck Underside Captive Nut #${idx + 1} (M${Math.round(bDia)})`,
        deckNutMesh,
        [b.x, b.y, zDeckNutTop],
        ROT_NEG_Z,
        [-28, 38, -52]
      ));
    });

    // 7d. 2x Top Motor Clamp Strap Bolts (unified M4×20!) + 2x Captive Hex Nuts inside lowered 11_motor_rear_cradle
    const mc = kin.motorCradle;
    const zStrapTop = kin.motorZ + 1.5 + 0.4 + 6.0;
    const zStrapNutBot = Math.max(zTop + 15.6, (kin.motorZ + 1.5) - 12.0);
    const strapBoltLen = Math.ceil(((zStrapTop - zStrapNutBot) + 1.5) / 5) * 5;
    const strapBoltMesh = buildHexBoltMesh(bDia, strapBoltLen, { hexRot: 0 });
    const strapNutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: Math.PI / 6 });
    [-1, +1].forEach((s, idx) => {
      const by = kin.motorY + s * mc.boltOffsetY;
      parts.push(makeBoltPart(
        `ref_motor_clamp_bolt_${idx + 1}`,
        `Motor Top Clamp Strap Hex Bolt #${idx + 1} (M${Math.round(bDia)}×${strapBoltLen})`,
        strapBoltMesh,
        [mc.centerX, by, zStrapTop],
        ROT_NEG_Z,
        [-28, 38, 72]
      ));
      parts.push(makeNutPart(
        `ref_motor_clamp_nut_${idx + 1}`,
        `Motor Top Clamp Captive Nut #${idx + 1} (M${Math.round(bDia)})`,
        strapNutMesh,
        [mc.centerX, by, zStrapNutBot + 0.4],
        ROT_POS_Z,
        [-14, 38, 18]
      ));
    });
  }

  // =========================================================================
  // 8. (ZERO Fasteners for 06_full_splash_shroud.stl — 100% tool-free slot-in
  //    & slide-down 45° mushroom bayonet lock!)
  // =========================================================================

  // =========================================================================
  // 9. 3x Bolted Belt Safety Cover Mounting M4×40 SHCS + 3x Deep Captive Hex Nuts (w = wCoverNut = 10.0 mm!)
  // =========================================================================
  if (params.includeBeltCover) {
    const bDia = params.boltSize;
    const spec = getMetricSpec(bDia);
    const xHeadSeat = kin.beltCoverOuterX;
    const xNutSeat = kin.spineInnerX + (kin.wCoverNut || 10.0);
    const shankLen = Math.ceil(((xHeadSeat - (xNutSeat - spec.nutH)) + 0.5) / 5) * 5;
    const boltMesh = buildSocketHeadBoltMesh(bDia, shankLen);
    const nutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: Math.PI / 6 });

    kin.beltCoverBolts.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_belt_cover_bolt_${idx + 1}`,
        `Belt Cover Mount Socket Head Bolt #${idx + 1} (M${Math.round(bDia)}×${shankLen} SHCS)`,
        boltMesh,
        [xHeadSeat, b.y, b.z],
        ROT_NEG_X,
        [118, 0, 12]
      ));

      parts.push(makeNutPart(
        `ref_belt_cover_nut_${idx + 1}`,
        `Belt Cover Deep Captive Nut #${idx + 1} (M${Math.round(bDia)})`,
        nutMesh,
        [xNutSeat, b.y, b.z],
        ROT_NEG_X,
        [8, 0, 12]
      ));
    });
  }

  // =========================================================================
  // 10. 2x On-Hand M3×8 SHCS Radial D-Flat Locking Set Screws + 2x Captive M3 Hex Nuts
  //     inside twin 08c_drive_shaft_collar_right & 08d_drive_shaft_collar_left!
  // =========================================================================
  {
    const cs = kin.driveShaftCollarSpec;
    const xNut1 = cs.xNut1;
    const bossX = cs.bossX;
    const xRightColCenter = cs.rightScrewX;
    const xLeftColCenter = cs.leftScrewX;

    // Verified M3×8 SHCS (3.0 mm head H, Ø5.4 mm OD) enters from -Z pointing +Z onto molded D-flat lock dimple!
    const setScrewMesh = buildSocketHeadBoltMesh(3.0, 8.0);
    const m3NutMesh = buildNutMesh(3.0, { nyloc: false, hexRot: Math.PI / 6 });

    [
      { tag: 'right', label: 'Right', x: xRightColCenter, expX: 74 },
      { tag: 'left',  label: 'Left',  x: xLeftColCenter,  expX: -86 }
    ].forEach(({ tag, label, x, expX }) => {
      parts.push(makeBoltPart(
        `ref_shaft_collar_screw_${tag}`,
        `${label} Shaft Collar M3×8 SHCS Lock Screw`,
        setScrewMesh,
        [x, kin.pDrive.y, kin.pDrive.z - bossX],
        ROT_POS_Z,
        [expX, 0, -24]
      ));
      parts.push(makeNutPart(
        `ref_shaft_collar_nut_${tag}`,
        `${label} Shaft Collar Captive M3 Nut`,
        m3NutMesh,
        [x, kin.pDrive.y, kin.pDrive.z - xNut1 + 0.25],
        ROT_POS_Z,
        [expX, 0, -10]
      ));
    });
  }

  // =========================================================================
  // 11. Integrated Drip-Proof Electronics Bay Fasteners (100% On-Hand Lengths!)
  // =========================================================================
  if (kin.electronics && kin.electronics.enabled) {
    const el = kin.electronics;
    const psu = el.psu;
    const pwm = el.pwm;
    const tie = el.tieBracket;
    const m3_12_shcs = buildSocketHeadBoltMesh(3.0, 12.0);
    const m3_8_shcs = buildSocketHeadBoltMesh(3.0, 8.0);
    const m4NutFlat = buildNutMesh(4.0, { nyloc: false, hexRot: 0 });
    const m4NutVert = buildNutMesh(4.0, { nyloc: false, hexRot: Math.PI / 6 });
    const m4_20 = buildHexBoltMesh(4.0, 20.0, { hexRot: 0 });
    const m4_16 = buildHexBoltMesh(4.0, 16.0, { hexRot: 0 });
    const m4_12 = buildHexBoltMesh(4.0, 12.0, { hexRot: 0 });

    // 11a-psu. 4× On-Hand M3×12 SHCS fastening Henxlco PSU via its real 85×126 mm rear M3 holes!
    (psu.mountBolts || []).forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_psu_rear_mount_bolt_${idx + 1}`,
        `Henxlco PSU Rear Mount SHCS #${idx + 1} (M3×12, ${b.role})`,
        m3_12_shcs,
        [b.x, psu.frontOuterY, b.z],
        ROT_POS_Y,
        [0, 32, 0]
      ));
    });

    // 11a-pwm. 2× On-Hand M3×8 SHCS fastening RioRand 30A PWM upward through 23a's 3.6 mm floor shelf!
    (pwm.mountBolts || []).forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_pwm_bottom_mount_bolt_${idx + 1}`,
        `RioRand PWM Bottom Shelf Mount SHCS #${idx + 1} (M3×8, ${b.role})`,
        m3_8_shcs,
        [b.x, b.y, pwm.seatZ - 3.6],
        ROT_POS_Z,
        [64, 16, -18]
      ));
    });

    // 11a–11b. Independent Rear & Rear-Right Dovetail Mount Cleat Bolts (4× + 2× M4×12 Hex!)
    if (el.psuDovetailBolts && el.psuDovetailBolts.length > 0) {
      const psuHexW = el.psuDovetailHexW || 4.6;
      el.psuDovetailBolts.forEach((b, idx) => {
        parts.push(makeBoltPart(
          `ref_psu_dovetail_bolt_${idx + 1}`,
          `PSU Rear Dovetail Cleat Bolt #${idx + 1} (M4×12 Hex)`,
          m4_12,
          [b.x, psu.frontOuterY - psuHexW, b.z],
          ROT_POS_Y,
          [0, 32, 18]
        ));
        parts.push(makeNutPart(
          `ref_psu_dovetail_nut_${idx + 1}`,
          `PSU Rear Dovetail Cleat Nut #${idx + 1} (M4)`,
          m4NutFlat,
          [b.x, psu.frontInnerY, b.z],
          ROT_POS_Y,
          [0, 62, 18]
        ));
      });
    } else {
      tie.baseBolts.forEach((b, idx) => {
        parts.push(makeBoltPart(
          `ref_dock_base_bolt_${idx + 1}`,
          `Dock-to-Sump Rear Foot Hex Bolt #${idx + 1} (M4×20)`,
          m4_20,
          [b.x, b.y, 1.8],
          ROT_POS_Z,
          [0, 20, -48]
        ));
        parts.push(makeNutPart(
          `ref_dock_base_nut_${idx + 1}`,
          `Dock-to-Sump Hex Nut #${idx + 1} (M4)`,
          m4NutFlat,
          [b.x, b.y, psu.chamberFloorZ + tie.thickZ],
          ROT_POS_Z,
          [0, 26, -12]
        ));
      });
      tie.dockBolts.forEach((b, idx) => {
        parts.push(makeBoltPart(
          `ref_dock_floor_bolt_${idx + 1}`,
          `PSU Dock Floor Tie Bolt #${idx + 1} (M4×16)`,
          m4_16,
          [b.x, b.y, psu.chamberFloorZ + tie.thickZ],
          ROT_NEG_Z,
          [0, 48, 12]
        ));
        parts.push(makeNutPart(
          `ref_dock_floor_nut_${idx + 1}`,
          `PSU Dock Floor Tie Nut #${idx + 1} (M4)`,
          m4NutFlat,
          [b.x, b.y, 2.2],
          ROT_POS_Z,
          [0, 48, -36]
        ));
      });
    }
    if (el.pwmDovetailBolts && el.pwmDovetailBolts.length > 0) {
      const pwmHexW = el.pwmDovetailHexW || 4.05;
      el.pwmDovetailBolts.forEach((b, idx) => {
        parts.push(makeBoltPart(
          `ref_pwm_dovetail_bolt_${idx + 1}`,
          `PWM Side Dovetail Cleat Bolt #${idx + 1} (M4×12 Hex)`,
          m4_12,
          [pwm.innerWallX - pwmHexW, b.y, b.z],
          ROT_POS_X,
          [42, 16, 18]
        ));
        parts.push(makeNutPart(
          `ref_pwm_dovetail_nut_${idx + 1}`,
          `PWM Side Dovetail Cleat Nut #${idx + 1} (M4)`,
          m4NutFlat,
          [pwm.cavMinX, b.y, b.z],
          ROT_POS_X,
          [72, 16, 18]
        ));
      });
    }

    // 11c. 2× Lower M4×12 Interlock Bolts (3.2 + 3.6 + 3.0 = 9.8 mm -> exact M4×12 Hex!)
    el.joinLowerBoltsX.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_dock_join_x_bolt_${idx + 1}`,
        `PSU-to-PWM Lower Joiner Bolt #${idx + 1} (M4×12 Hex)`,
        m4_12,
        [pwm.cavMinX, b.y, b.z],
        ROT_NEG_X,
        [38, 40, 0]
      ));
      parts.push(makeNutPart(
        `ref_dock_join_x_nut_${idx + 1}`,
        `PSU-to-PWM Lower Joiner Nut #${idx + 1} (M4)`,
        m4NutFlat,
        [psu.cavMaxX, b.y, b.z],
        ROT_NEG_X,
        [-6, 40, 0]
      ));
    });
    if (!(el.psuDovetailBolts && el.psuDovetailBolts.length > 0)) {
      parts.push(makeBoltPart(
        'ref_dock_join_upper_bolt',
        'PSU-to-PWM Upper Firewall Ear Bolt (M4×12 Hex)',
        m4_12,
        [el.joinUpperBoltY.x, psu.frontInnerY, el.joinUpperBoltY.z],
        ROT_NEG_Y,
        [34, 68, 0]
      ));
      parts.push(makeNutPart(
        'ref_dock_join_upper_nut',
        'PSU-to-PWM Upper Firewall Ear Nut (M4)',
        m4NutFlat,
        [el.joinUpperBoltY.x, psu.frontOuterY - 7.5, el.joinUpperBoltY.z],
        ROT_POS_Y,
        [34, 34, 0]
      ));
    }

    // 11d. 6× On-Hand M4×12 Hex Bolts + Captive Hex Nuts for 22b_psu_rear_service_cover.stl
    psu.coverBolts.forEach((b, idx) => {
      const isMid = b.role && b.role.startsWith('mid');
      parts.push(makeBoltPart(
        `ref_psu_cover_bolt_${idx + 1}`,
        `PSU Rear Cover Hex Bolt #${idx + 1} (M4×12)`,
        m4_12,
        [b.x, psu.coverOuterY, b.z],
        ROT_NEG_Y,
        [0, 128, 0]
      ));
      parts.push(makeNutPart(
        `ref_psu_cover_nut_${idx + 1}`,
        `PSU Rear Cover Captive Nut #${idx + 1} (M4)`,
        isMid ? m4NutVert : m4NutFlat,
        [b.x, psu.housingRearRimY - 4.2, b.z],
        ROT_NEG_Y,
        [0, 66, 0]
      ));
    });

    // 11e. 2× On-Hand M4×16 Hex Bolts + Hex Nuts for flush-mounted 22c_ac_cord_strain_clamp.stl (cord-clamp mode only)
    if (!el.isIecEntry) {
      const clampH = psu.acClampTotalH || 8.6;
      psu.acClampBolts.forEach((cb, idx) => {
        parts.push(makeBoltPart(
          `ref_ac_clamp_bolt_${idx + 1}`,
          `AC Cord Strain Clamp Hex Bolt #${idx + 1} (M4×16)`,
          m4_16,
          [cb.x, psu.coverOuterY, cb.z],
          ROT_NEG_Y,
          [0, 128, -14]
        ));
        parts.push(makeNutPart(
          `ref_ac_clamp_nut_${idx + 1}`,
          `AC Cord Strain Clamp Hex Nut #${idx + 1} (M4)`,
          m4NutFlat,
          [cb.x, psu.housingRearRimY - clampH, cb.z],
          ROT_NEG_Y,
          [0, 78, -14]
        ));
      });
    }

    // 11f. 4× On-Hand M4×12 Hex Bolts + Captive Hex Nuts for 23b_pwm_side_cover.stl
    pwm.coverBolts.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_pwm_cover_bolt_${idx + 1}`,
        `PWM Side Cover Hex Bolt #${idx + 1} (M4×12)`,
        m4_12,
        [pwm.outerMaxX, b.y, b.z],
        ROT_NEG_X,
        [124, 16, 0]
      ));
      parts.push(makeNutPart(
        `ref_pwm_cover_nut_${idx + 1}`,
        `PWM Side Cover Captive Nut #${idx + 1} (M4)`,
        m4NutFlat,
        [pwm.cavMaxX - 4.2, b.y, b.z],
        ROT_NEG_X,
        [74, 16, 0]
      ));
    });
  }

  return parts;
}
