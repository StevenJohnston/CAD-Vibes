/**
 * Parametric Stained Glass Corner Stand — Watertight Manifold Meshes.
 *
 * Supports 3 connection modes (all with ZERO bezel along the bottom middle of the glass):
 *   1. 'connected-1pc' (Default): Single monolithic stand where Left & Right corner cradles
 *      are fused by a sleek low-profile rear connecting bridge on the table (Z = 0).
 *      Prints upright flat on Z = 0 with ZERO supports (max overhang = tiltAngleDeg <= 30°).
 *   2. 'connected-bar': 3-piece modular assembly — Left & Right corner stands (printed flat
 *      on their outer side walls) + a drop-in Rear Connecting Tie-Bar that locks into captive
 *      rear-foot pockets on both stands.
 *   3. 'separate-2pc': 2 independent Left & Right corner stands (works for any glass width).
 *
 * Every region boundary shares exact vertices so all exported STLs are 100% watertight manifolds.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';

const DEG2RAD = Math.PI / 180;

/**
 * Computes the exact physics-based foot depths, bridge geometry, and side-view 2D profile.
 */
export function computeStandProfileData(params) {
  const theta = params.tiltAngleDeg * DEG2RAD;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  const slotWidth = params.glassThickness + params.slotClearance;
  const halfSlot = slotWidth * 0.5;
  const halfOuter = halfSlot + params.wallThickness;

  // Elevate glass bottom center so the lowest slot corner (back-bottom) has >= baseThickness under it
  const glassBottomZ = params.baseThickness + halfSlot * sinT;

  // Map glass-plane coordinates (u = up along glass, n = perpendicular toward back) to side-view (y, z)
  const pt = (u, n) => ({
    y: u * sinT + n * cosT,
    z: glassBottomZ + u * cosT - n * sinT
  });

  // Key cradle heights along the glass plane
  const uBezel = params.bezelOverlap;
  const uTop = params.standHeight;
  const leadIn = Math.min(params.slotLeadIn, params.wallThickness * 0.55, (uTop - uBezel) * 0.4);
  const uLead = uTop - leadIn;
  const uFrontJoin = Math.max(0.5, Math.min(uBezel * 0.5, 6.0));
  const uGusset = uBezel + (uTop - uBezel) * 0.62;

  // --- Center of Mass & Tipping Stability Physics ---
  const comY = (params.glassHeight * 0.5) * sinT;
  const comZ = glassBottomZ + (params.glassHeight * 0.5) * cosT;
  const tanStab = Math.tan(params.stabilityAngleDeg * DEG2RAD);

  // Structural minimums so the front & back toes always clear the cradle cleanly
  const fJoin = pt(uFrontJoin, -halfOuter);
  const bBezel = pt(uBezel, halfOuter);
  const bTopOuter = pt(uTop, halfOuter);
  const bGusset = pt(uGusset, halfOuter);

  const isConnected = params.connectionMode !== 'separate-2pc';
  const minBackForBridge = isConnected ? bBezel.y + params.bridgeDepth + 3.0 : bBezel.y + 8.0;

  const minFrontDepth = Math.max(10.0, -fJoin.y + 5.0, halfOuter * cosT + 6.0);
  const minBackDepth = Math.max(14.0, minBackForBridge, bGusset.y + 4.0, halfOuter * cosT + 8.0);

  // Physics-driven depth to guarantee >= stabilityAngleDeg bump resistance in both directions
  const physicsBackDepth = comY + comZ * tanStab;
  const physicsFrontDepth = comZ * tanStab - comY;

  const backFootDepth = Math.max(minBackDepth, physicsBackDepth + params.extraBackDepth);
  const frontFootDepth = Math.max(minFrontDepth, physicsFrontDepth);
  const totalDepth = frontFootDepth + backFootDepth;

  // Actual achieved tipping angles (degrees)
  const actualBackTipAngleDeg = Math.atan2(backFootDepth - comY, comZ) / DEG2RAD;
  const actualFrontTipAngleDeg = Math.atan2(frontFootDepth + comY, comZ) / DEG2RAD;

  // Clamp foot tip height so it never rises above the front/back join points
  const tipH = Math.max(2.4, Math.min(params.footTipHeight, fJoin.z - 1.0, bBezel.z - 1.0));

  // Rear connecting bridge profile (strictly behind B_bezel — zero bezel along the bottom!)
  const maxBridgeDepth = Math.max(5.0, backFootDepth - bBezel.y - 2.0);
  const effectiveBridgeDepth = Math.min(params.bridgeDepth, maxBridgeDepth);
  const bridgeY0 = backFootDepth - effectiveBridgeDepth;
  const slopeT = (backFootDepth - bridgeY0) / Math.max(1e-4, backFootDepth - bBezel.y);
  const bridgeTopZ = tipH + slopeT * (bBezel.z - tipH);

  // Horizontal span metrics
  const sideClearance = params.slotClearance * 0.5;
  const outerX = params.glassWidth * 0.5 + sideClearance + params.sideWallThickness;
  const totalSpanWidth = outerX * 2;
  const innerOpenSpan = Math.max(0, totalSpanWidth - 2 * params.standWidth);

  // 3-piece modular tie-bar pocket metrics (captive pocket in the rear foot)
  const rearPocketLip = 2.6;
  const pocketFloorZ = Math.max(1.4, Math.min(1.8, tipH * 0.35));
  const pocketY1 = backFootDepth - rearPocketLip;
  const pocketY0 = Math.max(bBezel.y + 2.0, pocketY1 - Math.max(5.0, effectiveBridgeDepth - rearPocketLip));
  const tP0 = (backFootDepth - pocketY0) / Math.max(1e-4, backFootDepth - bBezel.y);
  const tP1 = (backFootDepth - pocketY1) / Math.max(1e-4, backFootDepth - bBezel.y);
  const pocketTopZ0 = tipH + tP0 * (bBezel.z - tipH);
  const pocketTopZ1 = tipH + tP1 * (bBezel.z - tipH);
  const socketDepth = Math.max(4.0, Math.min(10.0, (params.standWidth - params.sideWallThickness - params.bezelOverlap) * 0.65));

  // Key 2D side-view vertices (y = depth toward back, z = vertical height)
  const V = {
    F_bot: { y: -frontFootDepth, z: 0 },
    R_br_bot: { y: bridgeY0, z: 0 },
    R_bot: { y: backFootDepth, z: 0 },
    R_tip: { y: backFootDepth, z: tipH },
    R_br_top: { y: bridgeY0, z: bridgeTopZ },
    F_tip: { y: -frontFootDepth, z: tipH },

    // Captive pocket vertices on rear foot (used in 'connected-bar' mode)
    P_top_back: { y: pocketY1, z: pocketTopZ1 },
    P_bot_back: { y: pocketY1, z: pocketFloorZ },
    P_bot_front: { y: pocketY0, z: pocketFloorZ },
    P_top_front: { y: pocketY0, z: pocketTopZ0 },

    // Front outer wall
    F_join: fJoin,
    F_bezel: pt(uBezel, -halfOuter),
    F_outer_top: pt(uTop, -halfOuter),

    // Slot interior
    F_slot_top: pt(uTop, -halfSlot - leadIn),
    F_slot_lead: pt(uLead, -halfSlot),
    F_slot_bezel: pt(uBezel, -halfSlot),
    F_slot_floor: pt(0, -halfSlot),
    B_slot_floor: pt(0, halfSlot),
    B_slot_bezel: pt(uBezel, halfSlot),
    B_slot_lead: pt(uLead, halfSlot),
    B_slot_top: pt(uTop, halfSlot + leadIn),

    // Back outer wall & rear gusset anchor
    B_outer_top: bTopOuter,
    B_gusset: bGusset,
    B_bezel: bBezel
  };

  return {
    theta,
    sinT,
    cosT,
    slotWidth,
    halfSlot,
    halfOuter,
    glassBottomZ,
    comY,
    comZ,
    physicsBackDepth,
    physicsFrontDepth,
    frontFootDepth,
    backFootDepth,
    totalDepth,
    actualBackTipAngleDeg,
    actualFrontTipAngleDeg,
    tipH,
    leadIn,
    effectiveBridgeDepth,
    bridgeY0,
    bridgeTopZ,
    outerX,
    totalSpanWidth,
    innerOpenSpan,
    pocketY0,
    pocketY1,
    pocketFloorZ,
    pocketTopZ1,
    socketDepth,
    V,
    pt
  };
}

/**
 * Helper to project side-view (y, z) vertices into 2D (x, y) and deduplicate consecutive points.
 */
function make2DPoly(pts, mirrorX = false) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const q = { x: mirrorX ? -pts[i].y : pts[i].y, y: pts[i].z };
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(q.x - prev.x, q.y - prev.y) > 1e-5) {
      out.push(q);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 1e-5) out.pop();
  }
  return out;
}

/**
 * Builds the single monolithic 1-piece connected stand (Left + Rear Bridge + Right).
 * Oriented upright flat on Z = 0 for direct zero-support printing.
 */
function buildConnectedOnePieceMesh(params, profile) {
  const raw = new ManifoldMeshBuilder();
  const V = profile.V;
  const poly = (pts) => make2DPoly(pts, false);

  const x0 = 0;
  const x1 = params.sideWallThickness;
  const x2 = params.sideWallThickness + params.bezelOverlap;
  const x3 = params.standWidth;
  const totalW = profile.totalSpanWidth;
  const x4 = totalW - x3;
  const x5 = totalW - x2;
  const x6 = totalW - x1;
  const x7 = totalW;

  // All profiles share exact split vertices (R_br_bot, R_br_top, F_bezel, B_slot_bezel, F_slot_bezel)
  const P1 = poly([
    V.F_bot, V.R_br_bot, V.R_bot, V.R_tip, V.B_gusset, V.B_outer_top,
    V.B_slot_top, V.F_slot_top, V.F_outer_top, V.F_bezel, V.F_join, V.F_tip
  ]);

  const P2 = poly([
    V.F_bot, V.R_br_bot, V.R_bot, V.R_tip, V.B_gusset, V.B_outer_top,
    V.B_slot_top, V.B_slot_lead, V.B_slot_bezel, V.B_slot_floor,
    V.F_slot_floor, V.F_slot_bezel, V.F_slot_lead, V.F_slot_top,
    V.F_outer_top, V.F_bezel, V.F_join, V.F_tip
  ]);

  const P3 = poly([
    V.F_bot, V.R_br_bot, V.R_bot, V.R_tip, V.R_br_top, V.B_bezel,
    V.B_slot_bezel, V.B_slot_floor, V.F_slot_floor, V.F_slot_bezel,
    V.F_bezel, V.F_join, V.F_tip
  ]);

  // Low-profile rear connecting bridge (strictly behind glass, zero bezel!)
  const P_bridge = poly([
    V.R_br_bot, V.R_bot, V.R_tip, V.R_br_top
  ]);

  // Exact step caps
  const CapSlotSideWall = poly([
    V.F_slot_floor, V.B_slot_floor, V.B_slot_bezel, V.B_slot_lead,
    V.B_slot_top, V.F_slot_top, V.F_slot_lead, V.F_slot_bezel
  ]);

  const CapFrontUpperEar = poly([
    V.F_bezel, V.F_slot_bezel, V.F_slot_lead, V.F_slot_top, V.F_outer_top
  ]);

  const CapBackUpperEar = poly([
    V.R_tip, V.B_gusset, V.B_outer_top, V.B_slot_top, V.B_slot_lead,
    V.B_slot_bezel, V.B_bezel, V.R_br_top
  ]);

  const CapInnerFace = poly([
    V.F_bot, V.R_br_bot, V.R_br_top, V.B_bezel, V.B_slot_bezel,
    V.B_slot_floor, V.F_slot_floor, V.F_slot_bezel, V.F_bezel, V.F_join, V.F_tip
  ]);

  // Left outer cap -> Left vertical arm -> Left bottom arm -> Rear bridge -> Right bottom arm -> Right vertical arm -> Right outer cap
  raw.addTriangulatedZ(P1, [], x0, false);
  raw.addWallLoop(P1, x0, x1, false);
  raw.addTriangulatedZ(CapSlotSideWall, [], x1, true);

  raw.addWallLoop(P2, x1, x2, false);
  raw.addTriangulatedZ(CapFrontUpperEar, [], x2, true);
  raw.addTriangulatedZ(CapBackUpperEar, [], x2, true);

  raw.addWallLoop(P3, x2, x3, false);

  if (x4 > x3 + 0.5) {
    // Open middle span bridged only by the low rear tie-bar (zero bottom bezel)
    raw.addTriangulatedZ(CapInnerFace, [], x3, true);
    raw.addWallLoop(P_bridge, x3, x4, false);
    raw.addTriangulatedZ(CapInnerFace, [], x4, false);
  } else {
    // Stands meet directly if glassWidth is very narrow
    raw.addWallLoop(P3, x3, x4, false);
  }

  raw.addWallLoop(P3, x4, x5, false);
  raw.addTriangulatedZ(CapFrontUpperEar, [], x5, false);
  raw.addTriangulatedZ(CapBackUpperEar, [], x5, false);

  raw.addWallLoop(P2, x5, x6, false);
  raw.addTriangulatedZ(CapSlotSideWall, [], x6, false);

  raw.addWallLoop(P1, x6, x7, false);
  raw.addTriangulatedZ(P1, [], x7, true);

  // Map extrusion coordinates (xb=y, yb=z, zb=x_from_left) -> upright CAD Z-up (X=zb-outerX, Y=xb, Z=yb)
  // Determinant = +1 (right-handed cyclic permutation, preserves outward normals)
  const upright = new ManifoldMeshBuilder();
  const outerX = profile.outerX;
  upright.appendMapped(raw, (xb, yb, zb) => [zb - outerX, xb, yb], false);
  return upright;
}

/**
 * Builds a single Left or Right corner stand mesh in flat-on-side print-bed space (Z = 0).
 * Optionally cuts a captive rear-foot tie-bar pocket at the inner end (for 'connected-bar' mode).
 */
function buildSingleCornerStandMesh(params, profile, side, withTiePocket = false) {
  const mb = new ManifoldMeshBuilder();
  const mirrorX = side === 'right';
  const V = profile.V;
  const poly = (pts) => make2DPoly(pts, mirrorX);

  const z0 = 0;
  const z1 = params.sideWallThickness;
  const z2 = params.sideWallThickness + params.bezelOverlap;
  const z3 = params.standWidth;
  const zSocket = z3 - profile.socketDepth;

  const P1 = poly([
    V.F_bot, V.R_bot, V.R_tip, V.B_gusset, V.B_outer_top,
    V.B_slot_top, V.F_slot_top, V.F_outer_top, V.F_bezel, V.F_join, V.F_tip
  ]);

  const P2 = poly([
    V.F_bot, V.R_bot, V.R_tip, V.B_gusset, V.B_outer_top,
    V.B_slot_top, V.B_slot_lead, V.B_slot_bezel, V.B_slot_floor,
    V.F_slot_floor, V.F_slot_bezel, V.F_slot_lead, V.F_slot_top,
    V.F_outer_top, V.F_bezel, V.F_join, V.F_tip
  ]);

  const P3 = withTiePocket
    ? poly([
        V.F_bot, V.R_bot, V.R_tip, V.P_top_back, V.P_top_front, V.B_bezel,
        V.B_slot_bezel, V.B_slot_floor, V.F_slot_floor, V.F_slot_bezel,
        V.F_bezel, V.F_join, V.F_tip
      ])
    : poly([
        V.F_bot, V.R_bot, V.R_tip, V.B_bezel,
        V.B_slot_bezel, V.B_slot_floor, V.F_slot_floor, V.F_slot_bezel,
        V.F_bezel, V.F_join, V.F_tip
      ]);

  const P3_pocketed = withTiePocket
    ? poly([
        V.F_bot, V.R_bot, V.R_tip, V.P_top_back, V.P_bot_back, V.P_bot_front, V.P_top_front, V.B_bezel,
        V.B_slot_bezel, V.B_slot_floor, V.F_slot_floor, V.F_slot_bezel,
        V.F_bezel, V.F_join, V.F_tip
      ])
    : null;

  const CapSlotSideWall = poly([
    V.F_slot_floor, V.B_slot_floor, V.B_slot_bezel, V.B_slot_lead,
    V.B_slot_top, V.F_slot_top, V.F_slot_lead, V.F_slot_bezel
  ]);

  const CapFrontUpperEar = poly([
    V.F_bezel, V.F_slot_bezel, V.F_slot_lead, V.F_slot_top, V.F_outer_top
  ]);

  const CapBackUpperEar = withTiePocket
    ? poly([
        V.R_tip, V.B_gusset, V.B_outer_top, V.B_slot_top, V.B_slot_lead,
        V.B_slot_bezel, V.B_bezel, V.P_top_front, V.P_top_back
      ])
    : poly([
        V.R_tip, V.B_gusset, V.B_outer_top, V.B_slot_top, V.B_slot_lead,
        V.B_slot_bezel, V.B_bezel
      ]);

  const CapPocketFloor = withTiePocket
    ? poly([V.P_top_back, V.P_bot_back, V.P_bot_front, V.P_top_front])
    : null;

  // Assemble watertight shell
  mb.addTriangulatedZ(P1, [], z0, false);
  mb.addWallLoop(P1, z0, z1, false);
  mb.addTriangulatedZ(CapSlotSideWall, [], z1, true);

  mb.addWallLoop(P2, z1, z2, false);
  mb.addTriangulatedZ(CapFrontUpperEar, [], z2, true);
  mb.addTriangulatedZ(CapBackUpperEar, [], z2, true);

  if (withTiePocket && zSocket > z2 + 0.5) {
    mb.addWallLoop(P3, z2, zSocket, false);
    mb.addTriangulatedZ(CapPocketFloor, [], zSocket, true);
    mb.addWallLoop(P3_pocketed, zSocket, z3, false);
    mb.addTriangulatedZ(P3_pocketed, [], z3, true);
  } else {
    mb.addWallLoop(P3, z2, z3, false);
    mb.addTriangulatedZ(P3, [], z3, true);
  }

  return mb;
}

/**
 * Builds the drop-in Rear Connecting Tie-Bar for 'connected-bar' (3-piece) mode.
 * Prints flat on Z = 0 with zero supports and drops cleanly into both rear-foot pockets.
 */
function buildRearTieBarMesh(params, profile) {
  const mb = new ManifoldMeshBuilder();
  const clearance = 0.25;

  const barLen = profile.innerOpenSpan + 2 * Math.max(2.0, profile.socketDepth - clearance);
  const barDepth = Math.max(3.6, (profile.pocketY1 - profile.pocketY0) - 2 * clearance);
  const barHeight = Math.max(2.6, profile.pocketTopZ1 - profile.pocketFloorZ);

  const hx = barLen * 0.5;
  const hy = barDepth * 0.5;
  const rect = [
    { x: -hx, y: -hy },
    { x: hx, y: -hy },
    { x: hx, y: hy },
    { x: -hx, y: hy }
  ];

  mb.addExtrudedPolygon(rect, 0, barHeight);
  return mb;
}

/**
 * Builds all printable parts for the active connection mode.
 */
export function buildCornerStandParts(params, profile) {
  if (params.connectionMode === 'connected-1pc') {
    const mesh = buildConnectedOnePieceMesh(params, profile);
    return [
      createPart({
        id: 'corner_stand_connected',
        name: 'Connected Corner Stand (1-Piece)',
        category: 'stands',
        filename: 'stained_glass_stand_connected.stl',
        mesh,
        printable: true,
        qty: 1,
        color: 0x334155,
        roughness: 0.42,
        metalness: 0.14,
        assemblyTransform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          pivot: [0, 0, 0]
        },
        explodedOffset: [0, 0, 0],
        printOrientationNote: `Print upright flat on Z = 0 (ZERO supports! Max wall angle is ${params.tiltAngleDeg.toFixed(1)}°). Rear connecting bridge keeps the entire middle bottom completely free of bezel.`
      })
    ];
  }

  const outerX = profile.outerX;
  const withPocket = params.connectionMode === 'connected-bar';
  const leftMesh = buildSingleCornerStandMesh(params, profile, 'left', withPocket);
  const rightMesh = buildSingleCornerStandMesh(params, profile, 'right', withPocket);

  const printNote =
    `Print flat on outer side face (Z = 0, ZERO supports!). Continuous perimeters wrap around the ${params.tiltAngleDeg.toFixed(1)}° slot and ${profile.backFootDepth.toFixed(0)} mm rear foot for maximum strength.`;

  const parts = [
    createPart({
      id: 'corner_stand_left',
      name: 'Left Corner Stand',
      category: 'stands',
      filename: 'stained_glass_stand_left.stl',
      mesh: leftMesh,
      printable: true,
      qty: 1,
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.14,
      assemblyTransform: {
        position: [-outerX, 0, 0],
        rotation: [Math.PI * 0.5, Math.PI * 0.5, 0],
        pivot: [0, 0, 0]
      },
      explodedOffset: [-26, 0, 0],
      printOrientationNote: printNote
    }),
    createPart({
      id: 'corner_stand_right',
      name: 'Right Corner Stand',
      category: 'stands',
      filename: 'stained_glass_stand_right.stl',
      mesh: rightMesh,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.42,
      metalness: 0.14,
      assemblyTransform: {
        position: [outerX, 0, 0],
        rotation: [Math.PI * 0.5, -Math.PI * 0.5, 0],
        pivot: [0, 0, 0]
      },
      explodedOffset: [26, 0, 0],
      printOrientationNote: printNote
    })
  ];

  if (withPocket) {
    const tieMesh = buildRearTieBarMesh(params, profile);
    const barCenterY = (profile.pocketY0 + profile.pocketY1) * 0.5;
    parts.push(
      createPart({
        id: 'rear_tie_bar',
        name: 'Rear Connecting Tie-Bar',
        category: 'stands',
        filename: 'stained_glass_rear_tie_bar.stl',
        mesh: tieMesh,
        printable: true,
        qty: 1,
        color: 0x64748b,
        roughness: 0.40,
        metalness: 0.16,
        assemblyTransform: {
          position: [0, barCenterY, profile.pocketFloorZ],
          rotation: [0, 0, 0],
          pivot: [0, 0, 0]
        },
        explodedOffset: [0, 18, 22],
        printOrientationNote: 'Print flat on Z = 0 (ZERO supports). Drops into the rear-foot pockets of the Left & Right stands to lock spacing with zero bottom bezel.'
      })
    );
  }

  return parts;
}
