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
import { addCylinder, addStackedZLayers } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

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

// Standard ISO metric fastener dimension table (DIN 933 / DIN 912 / DIN 934 / DIN 985, mm)
const METRIC_SPECS = {
  3: { d: 3.0, hexAF: 5.5,  hexHeadH: 2.0, shcsOD: 5.5,  shcsH: 3.0, shcsKey: 2.5, nutH: 2.4, nylocH: 4.0 },
  4: { d: 4.0, hexAF: 7.0,  hexHeadH: 2.8, shcsOD: 7.0,  shcsH: 4.0, shcsKey: 3.0, nutH: 3.2, nylocH: 5.0 },
  5: { d: 5.0, hexAF: 8.0,  hexHeadH: 3.5, shcsOD: 8.5,  shcsH: 5.0, shcsKey: 4.0, nutH: 4.0, nylocH: 5.0 },
  6: { d: 6.0, hexAF: 10.0, hexHeadH: 4.0, shcsOD: 10.0, shcsH: 6.0, shcsKey: 5.0, nutH: 5.0, nylocH: 6.0 },
  7: { d: 7.0, hexAF: 11.0, hexHeadH: 4.8, shcsOD: 11.5, shcsH: 7.0, shcsKey: 5.5, nutH: 5.5, nylocH: 7.0 },
  8: { d: 8.0, hexAF: 13.0, hexHeadH: 5.3, shcsOD: 13.0, shcsH: 8.0, shcsKey: 6.0, nutH: 6.5, nylocH: 8.0 }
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
  const hexAF = opts.hexAF || spec.hexAF;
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
 * Builds every bolt and nut in the Stained Glass Ring Saw assembly.
 */
export function buildFasteners(params, kin) {
  const parts = [];
  const ROT_POS_Z = [0, 0, 0];
  const ROT_NEG_Z = [Math.PI, 0, 0];
  const ROT_POS_X = [0, Math.PI * 0.5, 0];
  const ROT_NEG_X = [0, -Math.PI * 0.5, 0];
  const ROT_POS_Y = [-Math.PI * 0.5, 0, 0];
  const ROT_NEG_Y = [Math.PI * 0.5, 0, 0];
  const ROT_FACEPLATE_IN = [-Math.PI * 0.75, 0, 0]; // Points +Z_local inward perpendicular to 45° front control face (0, +cos45, -sin45)!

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
  //    + 5x Double-Shear Curved Belt Guide Rail M4×30 Hex Bolts + 5x M4 Nyloc Nuts (L1–L3, U1–U2)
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
        [xHeadSeat, st.y, st.z],
        ROT_NEG_X,
        [54, exp[1], exp[2]]
      ));

      parts.push(makeNutPart(
        `ref_vguide_nut_${idx + 1}`,
        `Double-Shear V-Guide Axle Nyloc Nut M4 (G${idx + 1})`,
        nutMesh,
        [xNutSeat, st.y, st.z],
        ROT_NEG_X,
        [-98, exp[1], exp[2]]
      ));
    });

    kin.beltGuideRailBolts.forEach((b, idx) => {
      const isUpper = idx >= kin.beltGuideRails.lower.bolts.length;
      const expZ = isUpper ? 28 : -28;
      parts.push(makeBoltPart(
        `ref_rail_bolt_${idx + 1}`,
        `Double-Shear Belt Guide Rail Hex Bolt M4×${shankLen} (${b.name})`,
        boltMesh,
        [xHeadSeat, b.y, b.z],
        ROT_NEG_X,
        [54, 0, expZ]
      ));

      parts.push(makeNutPart(
        `ref_rail_nut_${idx + 1}`,
        `Double-Shear Belt Guide Rail Nyloc Nut M4 (${b.name})`,
        nutMesh,
        [xNutSeat, b.y, b.z],
        ROT_NEG_X,
        [-98, 0, expZ]
      ));
    });
  }

  // =========================================================================
  // 3. Under-Table & Upper Stabilizer Radially Aligned Pinch-Bearing M4 Bolts + Nyloc Nuts
  // =========================================================================
  {
    const spec = getMetricSpec(4.0);
    const nutMesh = buildNutMesh(4.0, { nyloc: true, hexRot: 0 });

    const addPinchFastenerPair = (prefix, label, cfg, expBase) => {
      const headDist = 3.4; // Seated on front hex/slot recess floor (hexD = 3.4 mm)
      const nutDist = cfg.axisToFront + kin.pinchBearingW * 0.5;
      const shankLen = (nutDist + spec.nylocH + 1.5) - headDist;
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
    if (params.includeUpperStabilizer) {
      const ph = kin.pinchHigh;
      addPinchFastenerPair(
        'high',
        'Upper Stabilizer',
        ph,
        [-42, -74, 24]
      );

      // M4×45 Clamp Lock Hex Bolt (head pressed into taller 15c_stabilizer_lock_knob -> tip ends flush inside spineInnerX!)
      // + Captive M4 Hex Nut recessed flush inside the spine's tilted -X anti-rotation nut channel (w = 0..wCore0)
      const clampOuterX = kin.stabClampOuterX;
      const xHeadSeat = clampOuterX + 14.0 - 4.0; // Seated on 11.0+3.0 mm knob's hex pocket floor (hexD = 4.0 mm)
      const xNutSeat = kin.spineInnerX + kin.wCore0;
      const xTipTarget = Math.max(kin.spineInnerX + 0.15, xNutSeat - spec.nutH - 0.8);
      const lockShankLen = xHeadSeat - xTipTarget;
      const lockBoltMesh = buildHexBoltMesh(4.0, lockShankLen, { hexRot: 0 });
      const lockNutMesh = buildNutMesh(4.0, { nyloc: false, hexRot: -ph.tiltRad });

      parts.push(makeBoltPart(
        'ref_stabilizer_lock_bolt',
        `Upper Stabilizer Lock Hex Bolt (M4×${Math.ceil(lockShankLen / 5) * 5})`,
        lockBoltMesh,
        [xHeadSeat, ph.clampY, ph.clampZ],
        ROT_NEG_X,
        [104, -22, 22]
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
  // 4. Primary C-Belt Long-Travel Pull Tensioner (P5, 36 mm stroke): M5×60 Hex Bolt + M5 Hex Nut
  //    Nut sits at bottom of tall enclosed ABS 05_tensioner_knob (stemH = 3.5 mm above cframeTopZ!)
  // =========================================================================
  {
    const pt = kin.primaryTensioner;
    const spec = getMetricSpec(5.0);
    const studLen = 60.0;
    const zHeadSeat = pt.zActive + pt.headPocketBot + 0.2 + spec.hexHeadH;
    const boltMesh = buildHexBoltMesh(5.0, studLen, { hexRot: 0 });

    parts.push(makeBoltPart(
      'ref_primary_tensioner_bolt',
      'Primary C-Belt Tensioner Pull Hex Bolt (M5×60)',
      boltMesh,
      [kin.leadCenterX, pt.y, zHeadSeat],
      ROT_POS_Z,
      [0, 8, 66]
    ));

    // M5 hex nut seated on the solid 3.5 mm thrust floor inside tall enclosed ABS 05_tensioner_knob
    const zNutSeat = kin.cframeTopZ + 3.5;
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
  // 5. Secondary GT2 Belt Tensioner: M5 Leadscrew + Captive M5 Nut, M4 Axle Bolt + M4 Nyloc Nut
  // =========================================================================
  {
    const gt = kin.gt2Tensioner;
    const spec5 = getMetricSpec(5.0);
    const spec4 = getMetricSpec(4.0);
    const gt2BoltLen = Math.max(40, Math.ceil((kin.zMotorTop - (gt.zMin + gt.blockTopH) + 9.0) / 5) * 5);

    // M5 push-down hex bolt (head pressed into 12b_gt2_tensioner_knob, shank points DOWN -Z into 12a's 0.8 mm thrust-seat dimple)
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

    // M4 idler axle hex bolt (head flush-recessed at hexD = 3.2 mm inside flush-recessed 12a, shank -> +X through 12d + 624ZZ + Nyloc nut)
    const xHeadSeat = gt.blockStartX + 3.2;
    const xNutSeat = gt.bearingStartX + gt.bearingW;
    const axleShankLen = (xNutSeat + spec4.nylocH + 1.5) - xHeadSeat;
    const axleBoltMesh = buildHexBoltMesh(4.0, axleShankLen, { hexRot: Math.PI / 6 });
    const axleNutMesh = buildNutMesh(4.0, { nyloc: true, hexRot: Math.PI / 6 });

    parts.push(makeBoltPart(
      'ref_gt2_tensioner_axle',
      'GT2 Tensioner Idler Axle Hex Bolt (M4)',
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
  // 6. 2x Motor Bulkhead Mount Low-Profile Button Head Screws (ISO 7380, 2.2 mm head height!)
  // =========================================================================
  {
    const mDia = params.motorMountBolt;
    const pitchHalf = params.motorMountPitch * 0.5;
    const headH = Math.min(2.2, mDia * 0.58); // Low-profile ISO 7380 button-head maximizes motor shaft reach into 20T pulley!
    const motorBoltMesh = buildSocketHeadBoltMesh(mDia, 10.0, { headH, headOD: mDia * 1.9 });

    [
      { tag: 'top', label: 'Upper', zSign: +1 },
      { tag: 'bot', label: 'Lower', zSign: -1 }
    ].forEach(({ tag, label, zSign }) => {
      parts.push(makeBoltPart(
        `ref_motor_mount_bolt_${tag}`,
        `${label} Motor Mount Button Head Screw (M${Math.round(mDia)}×10 ISO 7380)`,
        motorBoltMesh,
        [kin.spineOuterX, kin.motorY, kin.motorZ + zSign * pitchHalf],
        ROT_NEG_X,
        [48, 12, zSign * 6]
      ));
    });
  }

  // =========================================================================
  // 7. 3x Horizontal Base-Integrated Mortise Cross-Bolts + 3x Top-Drop Captive M4 Hex Nuts
  //    (locking BOTH C-frame tenons directly inside 01_water_sump_base.stl — zero loose brackets!)
  //    + 2x Slotted Motor Cradle Deck Bolts + 2x Underside Deck Nuts
  //    + 2x Top Motor Clamp Strap Bolts & Captive Nuts!
  // =========================================================================
  {
    const bDia = params.boltSize;
    const spec = getMetricSpec(bDia);
    const zTop = kin.tableBottomZ;
    const zDeckNutTop = kin.rearAccessBay.zDeckNutTop; // Underside captive hex-nut bearing ceiling in 01_water_sump_base.stl
    const zDeckNutBot = zDeckNutTop - spec.nutH;
    const cm = kin.cframeMortise;

    const deckNutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: 0 });

    // 7a. 3x Horizontal Base-Integrated Mortise Cross-Bolts (heads bear on exterior right wall X = sumpRightOuterX,
    //     threading straight through monolithic base walls & C-frame tenons into 3x top-drop captive M4 hex nuts!)
    const xCrossHeadSeat = kin.sumpRightOuterX;
    const captiveNutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: 0 });
    cm.crossBolts.forEach((cb, idx) => {
      const shankLen = Math.ceil(((xCrossHeadSeat - (cb.nutX1 - spec.nutH)) + 2.5) / 5) * 5;
      const crossBoltMesh = buildHexBoltMesh(bDia, shankLen, { hexRot: 0 });

      parts.push(makeBoltPart(
        `ref_mortise_cross_bolt_${idx + 1}`,
        `Base-Integrated Mortise Cross-Bolt #${idx + 1} (M${Math.round(bDia)}×${shankLen})`,
        crossBoltMesh,
        [xCrossHeadSeat, cb.y, cb.z],
        ROT_NEG_X,
        [58, 0, -10]
      ));
      parts.push(makeNutPart(
        `ref_mortise_cross_nut_${idx + 1}`,
        `Top-Drop Captive Mortise Hex Nut #${idx + 1} (M${Math.round(bDia)})`,
        captiveNutMesh,
        [cb.nutX1, cb.y, cb.z],
        ROT_NEG_X,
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
  // 9. 3x Bolted Belt Safety Cover Mounting Hex Bolts + 3x Flush Captive Hex Nuts (Optional)
  //    Heads sit cleanly on the OUTER +X face of 12_upper_belt_cover.stl (X = beltCoverOuterX)
  //    passing through 3 full-depth perimeter bosses into flush -X captive nuts in cframe_drive_spine!
  // =========================================================================
  if (params.includeBeltCover) {
    const bDia = params.boltSize;
    const spec = getMetricSpec(bDia);
    const xHeadSeat = kin.beltCoverOuterX;
    const xNutSeat = kin.spineInnerX + kin.wCore0; // Recessed flush inside spine -X hex pockets [0..wCore0]!
    const shankLen = Math.ceil(((xHeadSeat - (xNutSeat - spec.nutH)) + 0.5) / 5) * 5;
    const boltMesh = buildHexBoltMesh(bDia, shankLen, { hexRot: Math.PI / 6 });
    const nutMesh = buildNutMesh(bDia, { nyloc: false, hexRot: Math.PI / 6 });

    kin.beltCoverBolts.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_belt_cover_bolt_${idx + 1}`,
        `Belt Cover Mount Hex Bolt #${idx + 1} (M${Math.round(bDia)}×${shankLen})`,
        boltMesh,
        [xHeadSeat, b.y, b.z],
        ROT_NEG_X,
        [118, 0, 12]
      ));

      parts.push(makeNutPart(
        `ref_belt_cover_nut_${idx + 1}`,
        `Belt Cover Flush Captive Nut #${idx + 1} (M${Math.round(bDia)})`,
        nutMesh,
        [xNutSeat, b.y, b.z],
        ROT_NEG_X,
        [8, 0, 12]
      ));
    });
  }

  // =========================================================================
  // 10. 2x M3×8 Radial D-Flat Locking Set Screws + 2x Captive M3 Hex Nuts
  //     inside twin 08c_drive_shaft_collar_right & 08d_drive_shaft_collar_left!
  // =========================================================================
  {
    const flatX = kin.shaftSnugR - kin.shaftFlatDepth;
    const xNut0 = flatX + 1.6;
    const xNut1 = xNut0 + 2.9;
    const colOutR = Math.max(xNut1 + 2.4, kin.shaftSnugR + 6.8, 10.8);
    const bossHalfY = 3.8;
    const bossX = Math.sqrt(Math.max(1, colOutR * colOutR - bossHalfY * bossHalfY));
    const drivenEndX = kin.beltPlaneX + (kin.drivenPulleyBodyW - kin.drivenBeltCenterZ) + kin.drivenPulleyHubH;
    const xRightColCenter = drivenEndX + 0.05 + 3.65;
    const xLeftColCenter = kin.leftBridgeDriveOuterX - kin.driveShaftCollarW - 0.10 + 3.65;

    // Collar rotation [0, +PI/2, 0] maps local (+x) -> world (-Z), so radial set screw enters from -Z pointing +Z onto D-flat!
    const setScrewLen = Math.max(6.0, bossX - flatX);
    const setScrewMesh = buildSocketHeadBoltMesh(3.0, setScrewLen, { headH: 2.0, headOD: 5.0 });
    const m3NutMesh = buildNutMesh(3.0, { nyloc: false, hexRot: Math.PI / 6 });

    [
      { tag: 'right', label: 'Right', x: xRightColCenter, expX: 74 },
      { tag: 'left',  label: 'Left',  x: xLeftColCenter,  expX: -86 }
    ].forEach(({ tag, label, x, expX }) => {
      parts.push(makeBoltPart(
        `ref_shaft_collar_screw_${tag}`,
        `${label} Shaft Collar M3×8 Set Screw`,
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
  // 11. Integrated Dry Electronics Bay Fasteners (Henxlco 24V PSU + RioRand 30A PWM)
  // =========================================================================
  if (kin.electronics && kin.electronics.enabled) {
    const el = kin.electronics;
    const psu = el.psu;
    const pwm = el.pwm;
    const tie = el.tieBracket;
    const m4Nut = buildNutMesh(4.0, { nyloc: false, hexRot: Math.PI / 6 });
    const m4_20 = buildHexBoltMesh(4.0, 20.0, { hexRot: Math.PI / 6 });
    const m4_16 = buildHexBoltMesh(4.0, 16.0, { hexRot: Math.PI / 6 });
    const m4_14 = buildHexBoltMesh(4.0, 14.0, { hexRot: Math.PI / 6 });
    const m4_12 = buildHexBoltMesh(4.0, 12.0, { hexRot: Math.PI / 6 });
    const m4_10 = buildHexBoltMesh(4.0, 10.0, { hexRot: Math.PI / 6 });

    // 11a–11b. Independent Rear & Rear-Right Dovetail Mount Cleat Bolts (OR legacy 22d tie bracket bolts!)
    if (el.psuDovetailBolts && el.psuDovetailBolts.length > 0) {
      const psuHexW = el.psuDovetailHexW || 4.6;
      el.psuDovetailBolts.forEach((b, idx) => {
        parts.push(makeBoltPart(
          `ref_psu_dovetail_bolt_${idx + 1}`,
          `PSU Rear Dovetail Cleat Bolt #${idx + 1} (M4×12)`,
          m4_12,
          [b.x, psu.frontOuterY - psuHexW, b.z],
          ROT_POS_Y,
          [0, 32, 18]
        ));
        parts.push(makeNutPart(
          `ref_psu_dovetail_nut_${idx + 1}`,
          `PSU Rear Dovetail Cleat Nut #${idx + 1} (M4)`,
          m4Nut,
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
          m4Nut,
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
          m4Nut,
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
          `PWM Side Dovetail Cleat Bolt #${idx + 1} (M4×12)`,
          m4_12,
          [pwm.innerWallX - pwmHexW, b.y, b.z],
          ROT_POS_X,
          [42, 16, 18]
        ));
        parts.push(makeNutPart(
          `ref_pwm_dovetail_nut_${idx + 1}`,
          `PWM Side Dovetail Cleat Nut #${idx + 1} (M4)`,
          m4Nut,
          [pwm.cavMinX, b.y, b.z],
          ROT_POS_X,
          [72, 16, 18]
        ));
      });
    }

    // 11c. Optional Lower M4×14 Interlock Bolts (and legacy upper firewall ear bolt only if rear dovetail disabled)
    el.joinLowerBoltsX.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_dock_join_x_bolt_${idx + 1}`,
        `PSU-to-PWM Lower Joiner Bolt #${idx + 1} (M4×14)`,
        m4_14,
        [pwm.cavMinX, b.y, b.z],
        ROT_NEG_X,
        [38, 40, 0]
      ));
      parts.push(makeNutPart(
        `ref_dock_join_x_nut_${idx + 1}`,
        `PSU-to-PWM Lower Joiner Nut #${idx + 1} (M4)`,
        m4Nut,
        [psu.cavMaxX, b.y, b.z],
        ROT_NEG_X,
        [-6, 40, 0]
      ));
    });
    if (!(el.psuDovetailBolts && el.psuDovetailBolts.length > 0)) {
      parts.push(makeBoltPart(
        'ref_dock_join_upper_bolt',
        'PSU-to-PWM Upper Firewall Ear Bolt (M4×14)',
        m4_14,
        [el.joinUpperBoltY.x, psu.frontInnerY, el.joinUpperBoltY.z],
        ROT_NEG_Y,
        [34, 68, 0]
      ));
      parts.push(makeNutPart(
        'ref_dock_join_upper_nut',
        'PSU-to-PWM Upper Firewall Ear Nut (M4)',
        m4Nut,
        [el.joinUpperBoltY.x, psu.frontOuterY - 7.5, el.joinUpperBoltY.z],
        ROT_POS_Y,
        [34, 34, 0]
      ));
    }

    // 11d. 6× M4×14 Bolts + Captive Hex Nuts for 22b_psu_rear_service_cover.stl
    psu.coverBolts.forEach((b, idx) => {
      parts.push(makeBoltPart(
        `ref_psu_cover_bolt_${idx + 1}`,
        `PSU Rear Cover Hex Bolt #${idx + 1} (M4×14)`,
        m4_14,
        [b.x, psu.coverOuterY, b.z],
        ROT_NEG_Y,
        [0, 128, 0]
      ));
      parts.push(makeNutPart(
        `ref_psu_cover_nut_${idx + 1}`,
        `PSU Rear Cover Captive Nut #${idx + 1} (M4)`,
        m4Nut,
        [b.x, psu.housingRearRimY - 5.2, b.z],
        ROT_NEG_Y,
        [0, 66, 0]
      ));
    });

    // 11e. 2× M4×14 Bolts + Hex Nuts for 22c_ac_cord_strain_clamp.stl (cord-clamp mode only)
    if (!el.isIecEntry) {
      psu.acClampBolts.forEach((cb, idx) => {
        parts.push(makeBoltPart(
          `ref_ac_clamp_bolt_${idx + 1}`,
          `AC Cord Strain Clamp Hex Bolt #${idx + 1} (M4×14)`,
          m4_14,
          [cb.x, psu.coverOuterY, cb.z],
          ROT_NEG_Y,
          [0, 128, -14]
        ));
        parts.push(makeNutPart(
          `ref_ac_clamp_nut_${idx + 1}`,
          `AC Cord Strain Clamp Hex Nut #${idx + 1} (M4)`,
          m4Nut,
          [cb.x, psu.housingRearRimY - 12.2, cb.z],
          ROT_NEG_Y,
          [0, 78, -14]
        ));
      });
    }

    // 11f. 4× M4×12 Bolts + Captive Hex Nuts for 23b_pwm_side_cover.stl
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
        m4Nut,
        [pwm.cavMaxX - 4.2, b.y, b.z],
        ROT_NEG_X,
        [74, 16, 0]
      ));
    });

    // 11g. 2× M4×12 Bolts + Nuts for 45° yellow 23c_speed_dial_faceplate.stl
    const plateT = pwm.faceplateThick || 3.8;
    const fpTabThick = pwm.faceplateTabThick || 4.6;
    const invS2 = Math.SQRT1_2;
    pwm.faceplateBolts.forEach((fb, idx) => {
      parts.push(makeBoltPart(
        `ref_speed_faceplate_bolt_${idx + 1}`,
        `Speed Dial Faceplate Bolt #${idx + 1} (M4×12)`,
        m4_12,
        [pwm.midX, fb.y - plateT * invS2, fb.z + plateT * invS2],
        ROT_FACEPLATE_IN,
        [64, -36, 46]
      ));
      parts.push(makeNutPart(
        `ref_speed_faceplate_nut_${idx + 1}`,
        `Speed Dial Faceplate Nut #${idx + 1} (M4)`,
        m4Nut,
        [pwm.midX, fb.y + fpTabThick * invS2, fb.z - fpTabThick * invS2],
        ROT_FACEPLATE_IN,
        [64, -8, 18]
      ));
    });
  }

  return parts;
}
