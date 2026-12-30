/**
 * Clean Open-View Lateral Blade-Centering & Stabilization System (Uses On-Hand 624ZZ Bearings!):
 *   1. Fixed Under-Table Twin Pinch-Bearing Bridge (2x 624ZZ w/ thin TPU tires straddling +/-X below worktable)
 *   2. Height-Adjustable REAR-REACHING Upper Blade Stabilizer Foot + Rear-Bridged Clamp + Yellow Lock Knob
 *      (2x 624ZZ w/ thin TPU tires reaching from BEHIND the blade — ZERO plastic crosses in front of the cut!)
 *   3. Snap-In Zero-Clearance Worktable Throat Insert (2.7 mm narrow yellow kerf protecting under-table bearings)
 *   4. Dual Full Flat-Wall U-Channel Belt+Blade Arch Rails (19a/19b Lower + 19c/19d Upper — NO stepped wrap-around
 *      T-slot lips, NO V-guides, NO keeper rollers; deep +2.0 mm cheeks past blade inner rim prevent belt or blade wander!)
 *
 * Every printable part is 100% watertight manifold and pre-oriented FLAT on Z = 0 with ZERO supports!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  filletPolygon2D,
  makeCircle2D,
  makeHex2D,
  makeRoundedRect2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import {
  addTube,
  addRevolveProfile
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Proper right-handed Three.js Euler XYZ rotations:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: local (u, v, w) -> world (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: local (u, v, w) -> world (-w, -u, +v)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const SIDE_PROFILE_NEG = [Math.PI * 0.5, -Math.PI * 0.5, 0];

/**
 * Watertight vertex-for-vertex quad loft between two matching CCW polygons at zBot -> zTop.
 */
function addLoftWallLoop(mb, polyBot, polyTop, zBot, zTop, invert = false) {
  const n = polyBot.length;
  if (n !== polyTop.length || n < 3) return;
  for (let i = 0; i < n; i++) {
    const nxt = (i + 1) % n;
    const v00 = mb.addVertex(polyBot[i].x, polyBot[i].y, zBot);
    const v01 = mb.addVertex(polyBot[nxt].x, polyBot[nxt].y, zBot);
    const v11 = mb.addVertex(polyTop[nxt].x, polyTop[nxt].y, zTop);
    const v10 = mb.addVertex(polyTop[i].x, polyTop[i].y, zTop);
    if (!invert) mb.addQuadIdx(v00, v01, v11, v10);
    else mb.addQuadIdx(v01, v00, v10, v11);
  }
}

/**
 * Helper: Builds a watertight flat-printed pinch-bearing plate (local z = 0..thickY) with:
 *   - Recessed anti-rotation hex/Nyloc channel recesses at z = 0..hexD on BOTH sides
 *   - Dual horizontal M4 adjustment slots (±slotHalfTravel along X on BOTH left & right for exact blade centering!)
 *   - Raised bearing inner-race standoff bosses at z = thickY..thickY+standoffY (ZERO overhangs!)
 *   - Optional `tanTilt` shears the outer contour linearly in local Y (`-z * tanTilt`) so world-horizontal
 *     ledges (top edge, sump saddle ears, bottom edge) stay 100% horizontal while the bearing face tilts
 *     radially to align with the curved ring blade!
 */
function buildPinchBearingBody(mb, outerPoly, opts) {
  const {
    thickY,
    standoffY,
    hexD,
    leftX,
    rightX,
    bearingZ,
    m4HoleR,
    m4HexAF,
    bossR = 2.93, // Verified <= Ø5.86 mm clears 624ZZ Ø6.10 mm inner-race land (zero shield rub!)
    slotHalfTravel = 1.5,
    tanTilt = 0,
    skipEdgeMatch = null
  } = opts;

  const shiftY = (poly, dy) => Math.abs(dy) < 1e-7 ? poly : poly.map(p => ({ x: p.x, y: p.y + dy }));
  const outer0 = outerPoly;
  const outerHex = shiftY(outerPoly, -hexD * tanTilt);
  const outerTop = shiftY(outerPoly, -thickY * tanTilt);
  const hexChannelW = m4HexAF + 0.20; // 7.45 mm: slides M4 hex head or Nyloc smoothly anti-rotation & clears 7.0 mm SHCS!

  const slotL = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, m4HoleR * 2, 10);
  const recessL = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, hexChannelW, 10);
  const bossLPoly = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, bossR * 2, 10);

  const slotR = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, m4HoleR * 2, 10);
  const recessR = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, hexChannelW, 10);
  const bossRPoly = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, bossR * 2, 10);

  const addOuterWall = (polyA, polyB, zA, zB) => {
    const n = polyA.length;
    for (let i = 0; i < n; i++) {
      const nxt = (i + 1) % n;
      if (skipEdgeMatch && skipEdgeMatch(polyA[i], polyA[nxt])) continue;
      const v00 = mb.addVertex(polyA[i].x, polyA[i].y, zA);
      const v01 = mb.addVertex(polyA[nxt].x, polyA[nxt].y, zA);
      const v11 = mb.addVertex(polyB[nxt].x, polyB[nxt].y, zB);
      const v10 = mb.addVertex(polyB[i].x, polyB[i].y, zB);
      mb.addQuadIdx(v00, v01, v11, v10);
    }
  };

  // Layer 0 [0 .. hexD]: flat bed face with anti-rotation hex/Nyloc slot channels on BOTH sides
  mb.addTriangulatedZ(outer0, [recessL, recessR], 0, false);
  if (skipEdgeMatch) addOuterWall(outer0, outerHex, 0, hexD);
  else if (Math.abs(tanTilt) > 1e-7) addLoftWallLoop(mb, outer0, outerHex, 0, hexD, false);
  else mb.addWallLoop(outer0, 0, hexD, false);
  mb.addWallLoop(recessL, 0, hexD, true);
  mb.addWallLoop(recessR, 0, hexD, true);

  // Step at z = hexD: recessL -> slotL and recessR -> slotR
  mb.addTriangulatedZ(recessL, [slotL], hexD, false);
  mb.addTriangulatedZ(recessR, [slotR], hexD, false);

  // Layer 1 [hexD .. thickY]: solid body with dual horizontal M4 adjustment slots
  if (skipEdgeMatch) addOuterWall(outerHex, outerTop, hexD, thickY);
  else if (Math.abs(tanTilt) > 1e-7) addLoftWallLoop(mb, outerHex, outerTop, hexD, thickY, false);
  else mb.addWallLoop(outer0, hexD, thickY, false);
  mb.addWallLoop(slotL, hexD, thickY, true);
  mb.addWallLoop(slotR, hexD, thickY, true);

  // Top face of main body at z = thickY EXCLUDING the two raised boss footprints
  mb.addTriangulatedZ(outerTop, [bossLPoly, bossRPoly], thickY, true);

  // Layer 2 [thickY .. thickY + standoffY]: two raised inner-race standoff bosses (pure upward islands!)
  const zTop = thickY + standoffY;
  mb.addWallLoop(bossLPoly, thickY, zTop, false);
  mb.addWallLoop(slotL, thickY, zTop, true);
  mb.addTriangulatedZ(bossLPoly, [slotL], zTop, true);

  mb.addWallLoop(bossRPoly, thickY, zTop, false);
  mb.addWallLoop(slotR, thickY, zTop, true);
  mb.addTriangulatedZ(bossRPoly, [slotR], zTop, true);
}

export function buildPinchTpuTireMesh(kin) {
  const pt = kin.pinchTire;
  const mb = new ManifoldMeshBuilder();
  const rOut = pt.outerR;
  const ch = pt.chamfer;
  const w = pt.width;
  const zFloor = pt.floorH;
  const rPocket = pt.bearingPocketR;
  const rBore = pt.boreR;
  const lm = pt.snapMetrics;

  const prof = [
    { r: rBore, z: 0 },
    { r: rOut - ch, z: 0 },
    { r: rOut, z: ch },
    { r: rOut, z: w - ch },
    { r: rOut - ch, z: w }
  ];
  if (lm && lm.active) {
    prof.push({ r: lm.entryR, z: w });
    prof.push({ r: lm.lipR, z: w - lm.entryH });
    prof.push({ r: lm.lipR, z: w - lm.entryH - lm.crestH });
    prof.push({ r: rPocket, z: w - lm.totalH });
  } else {
    prof.push({ r: rPocket, z: w });
  }
  prof.push({ r: rPocket, z: zFloor });
  prof.push({ r: rBore, z: zFloor });

  addRevolveProfile(mb, prof, { segments: 48, closedLoop: true });
  mb.ensureOutwardWinding();
  mb.shiftToBedOrigin(true);
  return mb;
}

export function buildBladeGuides(params, kin) {
  const parts = [];
  const tol = params.slidingClearance;

  // Live animation angular velocity ratios relative to P_drive (1.0 rad/s):
  // Blade moves downward (-Z) at front cut -> left pinch bearing spins +Y, right spins -Y!
  const pinchSpinRatio = kin.driveBeltPulleyR / (kin.pinchOuterR || kin.pinchBearingR);

  // =========================================================================
  // 1. PRINTABLE: Fixed Under-Table Twin Pinch-Bearing Bridge (2x 624ZZ)
  //    Tilted radially by pl.tiltRad (~+12.6 deg) so the 624ZZ bearings point straight
  //    at the ring center and roll 100% tangent to the blade with ZERO axial friction!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const pl = kin.pinchLow;

    const xOuterL = kin.sumpLeftOuterX + 0.15;
    const xInnerL = kin.sumpInnerMinX + tol;
    const xInnerR = kin.sumpInnerMaxX - tol;
    const xOuterR = kin.sumpRightOuterX - 0.15;

    const yAtFront = (zWorld) => (zWorld - pl.originZ) / pl.cos;
    const yTop0 = yAtFront(kin.tableBottomZ - 0.15);
    const ySaddle0 = yAtFront(pl.saddleZ + 0.15);
    const yBot0 = yAtFront(pl.bottomZ);

    const bridgePoly = ensureCCW2D([
      { x: -xOuterR, y: yTop0 },
      { x: -xOuterL, y: yTop0 },
      { x: -xOuterL, y: ySaddle0 },
      { x: -xInnerL, y: ySaddle0 },
      { x: -xInnerL, y: yBot0 },
      { x: -xInnerR, y: yBot0 },
      { x: -xInnerR, y: ySaddle0 },
      { x: -xOuterR, y: ySaddle0 }
    ]);

    buildPinchBearingBody(mb, bridgePoly, {
      thickY: pl.bridgeThickY,
      standoffY: pl.standoffY,
      hexD: 3.6, // Clears verified 3.0 mm M4 hex head cleanly!
      leftX: -pl.xLeft,
      rightX: -pl.xRight,
      bearingZ: 0,
      m4HoleR: kin.m4HoleR,
      m4HexAF: kin.m4BoltHexAF || kin.m4HexAF,
      bossR: kin.miniBearingSafeLandR,
      slotHalfTravel: 1.5,
      tanTilt: pl.tan
    });
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'under_table_pinch_bridge',
      name: `Under-Table Radially Aligned Pinch Bridge (2× 624ZZ, ${pl.tiltDeg.toFixed(1)}°)`,
      category: 'guides',
      filename: '14_under_table_pinch_bridge.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Maximum glass-fiber stiffness keeps the 0.10 mm lateral pinch-bearing gap rock-solid under heavy side cutting loads with zero wet creep.'),
      assemblyTransform: {
        position: [0, pl.originY, pl.originZ],
        rotation: [-Math.PI * 0.5 + pl.tiltRad, 0, Math.PI]
      },
      explodedOffset: [0, -48, -14],
      printOrientationNote: `ABS-GF — Red (41200). Print flat on Z=0 (4 walls, 35% gyroid, front face down, raised bearing standoffs UP — ZERO supports!). Outer walls slope ${pl.tiltDeg.toFixed(1)}° so the 624ZZ axles point directly at the ring center for pure-tangent zero-friction rolling.`
    }));
  }

  // =========================================================================
  // 2. PRINTABLE (Optional): Sleek ONE-PIECE Sculpted Rear-Reaching Upper Blade Stabilizer
  //    - 15_upper_stabilizer.stl         (single unified sculpted swan-neck arm + rounded pinch yoke +
  //                                       integral -X tangent guide key & captive M4 nut — can NEVER fall out!)
  //    - 15c_stabilizer_lock_knob.stl    (yellow fluted thumbscrew grip sitting FLUSH on 03 +X w/ M4×30 SHCS)
  //    - 15f/15g_stabilizer_front_washer (Ø5.86 × 1.0 mm inner-race washers under front M4×16 Hex heads)
  // =========================================================================
  if (kin.hasUpperStabilizer) {
    const ph = kin.pinchHigh;
    const armSpanS = ph.armSpanS;
    const rearOff = ph.slotRearOffset;
    const hexD = ph.nylocRecessD || 5.2;
    const thickY = ph.thickY;
    const armX0 = kin.stabArmX0;          // 0.000 mm (sleek left cheek aligned on blade centerplane!)
    const armX1 = kin.stabArmX1;          // +7.745 mm (glides flush on 03's -X inner face!)
    const xNutSeat = kin.stabNutSeatX;    // +4.145 mm (3.60 mm solid clamping flange + 3.60 mm key!)
    const armXKey = kin.stabKeyEndX;      // +11.345 mm (engages 03's 4.2 mm -X guide track cleanly!)

    // 2a. Sleek One-Piece Sculpted Rear-Reaching Upper Stabilizer (15_upper_stabilizer.stl)
    //     Reaches strictly from BEHIND the diamond blade (+Y interior of ring) so ZERO plastic crosses X = 0
    //     in front of the cutting edge, and sweeps in ONE compact curved swan-neck rib directly onto 03's -X face!
    //     Local frame via rotation [PI/2 + tiltRad, 0, 0]:
    //       local +x -> +X_saw, local +y -> +T_hat (up-rearward tangent), local +z -> -R_hat (forward toward blade!).
    {
      const mb = new ManifoldMeshBuilder();

      // 1. Compact Rounded Pill-Shaped Pinch-Bearing Yoke (x = -14.8..+14.8, y = -5.8..+6.0, z = 0..8.7 + 1.5 mm bosses!)
      const yokeHalfX = Math.max(Math.abs(ph.xLeft) + 6.3, armX1 + 6.8); // 14.82 mm (25 mm slimmer than old 54.8 mm brick!)
      const yokeBotY = -5.8;
      const yokeTopY = +6.0;
      const yokeR = 5.4;
      const yokeFlatX = yokeHalfX - yokeR; // 9.42 mm (> armX1 = 7.745 mm -> exact flat portal on y = +6.0!)
      const footCtrl = [
        { x: -yokeHalfX, y: yokeBotY, r: yokeR },
        { x: +yokeHalfX, y: yokeBotY, r: yokeR },
        { x: +yokeHalfX, y: yokeTopY, r: yokeR },
        // Exact portal vertices on top edge (CCW right -> left, including xNutSeat!) matched 1-to-1 by the swan-neck arm!
        { x: armX1,      y: yokeTopY, r: 0 },
        { x: xNutSeat,   y: yokeTopY, r: 0 },
        { x: armX0,      y: yokeTopY, r: 0 },
        { x: -yokeHalfX, y: yokeTopY, r: yokeR }
      ];
      const footPoly = ensureCCW2D(filletPolygon2D(footCtrl, 6));
      const isYokePortalEdge = (a, b) =>
        Math.abs(a.y - yokeTopY) < 1e-4 && Math.abs(b.y - yokeTopY) < 1e-4 &&
        Math.max(a.x, b.x) <= armX1 + 1e-4 && Math.min(a.x, b.x) >= armX0 - 1e-4;

      buildPinchBearingBody(mb, footPoly, {
        thickY,
        standoffY: ph.standoffY,
        hexD,
        leftX: ph.xLeft,
        rightX: ph.xRight,
        bearingZ: 0,
        m4HoleR: kin.m4HoleR,
        m4HexAF: kin.m4HexAF,
        bossR: kin.miniBearingSafeLandR,
        slotHalfTravel: 1.5,
        skipEdgeMatch: isYokePortalEdge
      });

      // 2. Sleek Parametric Swappable Fixed-Height Swan-Neck Arm + Rounded Carriage + Integral Anti-Rotation Key
      //    Built in native (u=y, v=z, w=x) and merged via right-handed (u, v, w) -> (w, u, v), stitching 100% watertight on y = +6.0!
      //    Automatically connects ANY wheel-bottom gap height (4..32 mm) directly to 03's fixed invariant -X socket!
      const mbArm = new ManifoldMeshBuilder();
      const yC = armSpanS;
      const zC = -rearOff;
      const kRot = ph.keyLocalRot || 0;
      const rCar = 8.4; // Comfortably wraps rotated 11.4×7.4 mm stadium key & M4 hex pocket at ANY stabilizer height!
      const zBackFlat = Math.min(-3.0, zC - rCar); // Clean flat rear bed-landing pad on Z_print = 0!
      const uMid = 0.50 * (yokeTopY + yC);
      const vMidRear = 0.52 * (0.0 + zBackFlat) + 0.6;
      const vMidFront = 0.46 * (thickY + (zC + rCar - 0.6)) + 0.6;

      // Parametric organic curved swan-neck silhouette in (u = y, v = z) with exact 3-vertex portal on u = yokeTopY (6.0)!
      const armCtrl = [
        { x: yokeTopY,       y: thickY,    r: 0 }, // Portal top-front (6.0, 8.7)
        { x: yokeTopY,       y: hexD,      r: 0 }, // Portal mid-step  (6.0, 5.2) — matches yoke hexD seam!
        { x: yokeTopY,       y: 0.0,       r: 0 }, // Portal rear      (6.0, 0.0)
        // Graceful concave rear neck sweeping cleanly into the flat rear bed-landing pad of the carriage
        { x: yokeTopY + 3.2, y: Math.min(-0.5, zBackFlat * 0.08), r: 5 },
        { x: uMid,           y: vMidRear,  r: 14 },
        { x: yC - rCar,      y: zBackFlat, r: 3.5 },
        // Compact rounded carriage head enclosing rotated M4 hex nut pocket & integral 11.4×7.4 mm stadium key!
        { x: yC + rCar,      y: zBackFlat, r: 4.5 },
        { x: yC + rCar,      y: zC + rCar, r: 5.5 },
        // Sleek outer sweeping arch returning gracefully to the yoke front shoulder
        { x: uMid + 1.2,     y: vMidFront, r: 14 },
        { x: yokeTopY + 3.8, y: thickY,    r: 5 }
      ];
      const armPoly = ensureCCW2D(filletPolygon2D(armCtrl, 6));
      const nutHexHole = makeHex2D(yC, zC, kin.m4HexAF, kRot);
      const boltHole = makeCircle2D(yC, zC, kin.m4HoleR, 24);
      const keyHalfSpan = 2.0; // ±2.0 mm + Ø7.4 mm ends = 11.4 × 7.4 mm stadium (0.30 mm uniform fit in 03's 12×8 mm socket!)
      const keyPoly = makeSlot2D(
        yC - Math.cos(kRot) * keyHalfSpan, zC - Math.sin(kRot) * keyHalfSpan,
        yC + Math.cos(kRot) * keyHalfSpan, zC + Math.sin(kRot) * keyHalfSpan,
        7.4, 10
      );

      const addArmOuterWall = (wA, wB) => {
        const n = armPoly.length;
        for (let i = 0; i < n; i++) {
          const nxt = (i + 1) % n;
          // Skip the 2 exact portal edges along u = yokeTopY (stitched seamlessly to the pinch yoke!)
          if (Math.abs(armPoly[i].x - yokeTopY) < 1e-4 && Math.abs(armPoly[nxt].x - yokeTopY) < 1e-4) continue;
          const v00 = mbArm.addVertex(armPoly[i].x, armPoly[i].y, wA);
          const v01 = mbArm.addVertex(armPoly[nxt].x, armPoly[nxt].y, wA);
          const v11 = mbArm.addVertex(armPoly[nxt].x, armPoly[nxt].y, wB);
          const v10 = mbArm.addVertex(armPoly[i].x, armPoly[i].y, wB);
          mbArm.addQuadIdx(v00, v01, v11, v10);
        }
      };

      // Layer A [armX0 .. xNutSeat]: Sleek left face w/ recessed captive anti-rotation M4 hex nut pocket (1.15 mm sub-flush!)
      mbArm.addTriangulatedZ(armPoly, [nutHexHole], armX0, false);
      addArmOuterWall(armX0, xNutSeat);
      mbArm.addWallLoop(nutHexHole, armX0, xNutSeat, true);

      // Step at xNutSeat: captive M4 hex pocket steps down to Ø4.4 mm M4 through-bore
      mbArm.addTriangulatedZ(nutHexHole, [boltHole], xNutSeat, false);

      // Layer B [xNutSeat .. armX1]: Solid 3.60 mm ABS-GF clamping flange
      addArmOuterWall(xNutSeat, armX1);
      mbArm.addWallLoop(boltHole, xNutSeat, armX1, true);

      // Face at armX1 (mating face against 03 -X) excluding integral anti-rotation stadium key!
      mbArm.addTriangulatedZ(armPoly, [keyPoly], armX1, true);

      // Layer C [armX1 .. armXKey]: Integral 3.60 mm rounded anti-rotation stadium key engaging 03's fixed -X socket!
      mbArm.addWallLoop(keyPoly, armX1, armXKey, false);
      mbArm.addWallLoop(boltHole, armX1, armXKey, true);
      mbArm.addTriangulatedZ(keyPoly, [boltHole], armXKey, true);

      // Merge mbArm into mb via right-handed cyclic permutation (u, v, w) -> (w, u, v) (preserves exact outward winding!)
      const armPos = mbArm.positions;
      const armIdx = mbArm.indices;
      const armVertMap = new Int32Array(armPos.length / 3);
      for (let i = 0; i < armVertMap.length; i++) {
        armVertMap[i] = mb.addVertex(armPos[i * 3 + 2], armPos[i * 3], armPos[i * 3 + 1]);
      }
      for (let i = 0; i < armIdx.length; i += 3) {
        mb.addTriIdx(armVertMap[armIdx[i]], armVertMap[armIdx[i + 1]], armVertMap[armIdx[i + 2]]);
      }

      mb.ensureOutwardWinding();

      // Seat the carriage's flat rear landing pad cleanly on Z_print = 0 (bearing bosses point straight UP!)
      const zBedShift = -mb.getBounds().minZ;
      if (Math.abs(zBedShift) > 1e-6) mb.translate(0, 0, zBedShift);

      const gapTag = Math.round(ph.wheelGapMm);
      parts.push(createPart({
        id: 'upper_stabilizer_foot',
        name: `Swappable Fixed-Height Upper Stabilizer (${gapTag} mm Table Gap, 2× 624ZZ, ${Math.abs(ph.tiltDeg).toFixed(1)}°)`,
        category: 'guides',
        filename: `15_upper_stabilizer_${gapTag}mm.stl`,
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', `Sleek one-piece swappable fixed-height swan-neck stabilizer (${gapTag} mm clear gap under wheels above table) plugging directly into 03's compact fixed -X anti-rotation socket — swap different printed heights in 10 seconds with yellow knob 15c!`),
        assemblyTransform: {
          position: [0, ph.originY + zBedShift * ph.cos, ph.originZ + zBedShift * ph.sin],
          rotation: [Math.PI * 0.5 + ph.tiltRad, 0, 0]
        },
        explodedOffset: [-18, -28, 22],
        printOrientationNote: `ABS-GF — Red (41200). Pre-oriented on its flat rear carriage pad at Z=0 with both Ø5.86 mm 624ZZ bearing bosses pointing straight UP (laser-round bearing seats, zero support scarring on bearing faces — enable auto tree supports under the yoke & 3.6 mm key, 4 walls, 40% gyroid). Print extra heights (e.g. 6, 15, 32 mm) anytime — 03 never changes!`
      }));

      // 2a-ii. Twin Printable Front Inner-Race Cap Washers (15f / 15g, Ø5.86 × 1.00 mm ABS Black)
      const washT = ph.frontWasherT || 1.0;
      const washMb = new ManifoldMeshBuilder();
      addTube(washMb, 0, 0, 0, washT, kin.miniBearingSafeLandR, kin.m4HoleR, 28, 0.15, 0.15);
      washMb.ensureOutwardWinding();
      washMb.shiftToBedOrigin(true);
      const washStartDist = ph.thickY + ph.standoffY + kin.pinchBearingW;
      const yWash = ph.originY - washStartDist * ph.cos;
      const zWash = ph.originZ - washStartDist * ph.sin;
      [
        { side: 'l', code: '15f', tag: 'Left',  x: ph.xLeft,  expX: -12 },
        { side: 'r', code: '15g', tag: 'Right', x: ph.xRight, expX: +12 }
      ].forEach(({ side, code, tag, x, expX }) => {
        parts.push(createPart({
          id: `upper_stabilizer_front_washer_${side}`,
          name: `Upper Stabilizer ${tag} Front 624ZZ Inner-Race Cap Washer (Ø${(kin.miniBearingSafeLandR * 2).toFixed(1)}×${washT.toFixed(1)} mm)`,
          category: 'guides',
          filename: `${code}_stabilizer_front_washer_${side}.stl`,
          mesh: washMb,
          printable: true,
          qty: 1,
          ...partFilamentSpec('ABS_BLACK', 'Stepped Ø5.86 mm cap washer sits strictly inside the verified Ø6.10 mm 624ZZ inner-race land under the front M4×16 Hex bolt head — zero shield drag and compact 3 mm low-profile front clearance!', { alt: true }),
          assemblyTransform: {
            position: [x, yWash, zWash],
            rotation: [Math.PI * 0.5 + ph.tiltRad, 0, 0]
          },
          explodedOffset: [18 + expX, -52, 22],
          printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (100% walls, ZERO supports). Place between the front M4×16 Hex bolt head and the front face of each upper 624ZZ bearing.'
        }));
      });
    }

    // 2b. Press-On Fluted Stabilizer Lock Thumb-Knob for On-Hand M4×30 SHCS + 0.8 mm M4 Washer (15c_stabilizer_lock_knob.stl)
    //     Sits FLUSH against 03_cframe_drive_spine's flat +X outer wall!
    {
      const mb = new ManifoldMeshBuilder();
      const washerH = kin.fasteners?.M4?.washerH || 0.8;
      const floorH = Math.max(2.0, kin.stabKnobFloorH || 3.5);
      const shcsRecessD = 5.4;
      const totalH = floorH + shcsRecessD;
      const stemR = 5.2;
      const outerR = 10.2;
      const fluteDepth = 1.2;
      const flutes = 14;
      const segs = flutes * 4;
      const zFlareBot = Math.min(1.2, floorH * 0.35);
      const zFlareTop = Math.min(totalH - 2.4, zFlareBot + (outerR - stemR));
      const zChamfBot = totalH - 0.8;

      const makeFlutedRing = (rMax, depth) => {
        const pts = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const r = rMax - depth * 0.5 * (1 - Math.cos(flutes * a));
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }
        return ensureCCW2D(pts);
      };
      const ringAtZ = (z) => {
        if (z <= zFlareBot + 1e-5) return makeFlutedRing(stemR, 0);
        if (z >= zFlareTop - 1e-5) return makeFlutedRing(outerR, fluteDepth);
        const t = (z - zFlareBot) / Math.max(1e-4, zFlareTop - zFlareBot);
        return makeFlutedRing(stemR + t * (outerR - stemR), t * fluteDepth);
      };

      const borePoly = makeCircle2D(0, 0, kin.m4HoleR, 28);
      const shcsPocketPts = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = (i % 2 === 0) ? 3.50 : 3.68;
        shcsPocketPts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      const shcsPocket = ensureCCW2D(shcsPocketPts);
      const topChamfRing = makeFlutedRing(outerR - 0.8, fluteDepth * 0.6);

      const zPts = [0, zFlareBot, floorH, zFlareTop, zChamfBot, totalH]
        .sort((a, b) => a - b)
        .filter((z, idx, arr) => idx === 0 || z - arr[idx - 1] > 1e-3);

      mb.addTriangulatedZ(ringAtZ(0), [borePoly], 0, false);
      for (let i = 0; i < zPts.length - 1; i++) {
        const za = zPts[i];
        const zb = zPts[i + 1];
        const zMid = 0.5 * (za + zb);
        const pA = ringAtZ(za);
        const pB = zb >= totalH - 1e-3 ? topChamfRing : ringAtZ(zb);
        addLoftWallLoop(mb, pA, pB, za, zb, false);
        const innerHole = zMid < floorH ? borePoly : shcsPocket;
        mb.addWallLoop(innerHole, za, zb, true);
        if (Math.abs(zb - floorH) < 1e-3) {
          mb.addTriangulatedZ(shcsPocket, [borePoly], floorH, true);
        }
      }
      mb.addTriangulatedZ(topChamfRing, [shcsPocket], totalH, true);
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      const clampOuterX = kin.stabClampOuterX;
      parts.push(createPart({
        id: 'stabilizer_lock_knob',
        name: `Press-On Fluted Stabilizer Lock Knob (M4×${Math.round(kin.stabLockBoltLen || 30)} SHCS)`,
        category: 'guides',
        filename: '15c_stabilizer_lock_knob.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PLA_TOUGH_YELLOW', `High-visibility safety-yellow press-on thumb grip sitting FLUSH against 03’s +X wall for on-hand M4×${Math.round(kin.stabLockBoltLen || 30)} SHCS + 0.8 mm M4 flat washer; open top accepts a 3 mm hex key.`),
        assemblyTransform: {
          position: [clampOuterX + washerH, ph.clampY, ph.clampZ],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [64, -12, 22],
        printOrientationNote: `PLA Tough+ — Yellow (12401). Print stem-down flat on Z=0 (4 walls, ZERO supports — 45° grip flare!). Press an M4×${Math.round(kin.stabLockBoltLen || 30)} SHCS into the scalloped Ø7.15 mm top socket, add an M4 flat washer (0.8 mm) under the stem, and thread from +X into the captive M4 nut inside 15_upper_stabilizer.stl.`
      }));
    }
  }

  // =========================================================================
  // 2c. PRINTABLE: 4x Identical Thin Snap-On TPU 95A Pinch Bearing Cases/Tires (624ZZ!)
  // =========================================================================
  if (kin.pinchTire && kin.pinchTire.enabled) {
    const pt = kin.pinchTire;
    const sharedTireMesh = buildPinchTpuTireMesh(kin);
    const hasSnap = Boolean(pt.snapMetrics && pt.snapMetrics.active);
    const addPinchTirePair = (prefix, fileCodes, label, cfg, thickY, expBase) => {
      const isRear = Boolean(cfg.rearReaching);
      const startDist = thickY + cfg.standoffY;
      const farDist = startDist + kin.pinchBearingW + pt.floorH;
      const sign = isRear ? -1 : +1;
      const yFar = cfg.originY + sign * farDist * cfg.cos;
      const zFar = cfg.originZ + sign * farDist * cfg.sin;
      const rotTire = isRear
        ? [-Math.PI * 0.5 + cfg.tiltRad, 0, 0]
        : [Math.PI * 0.5 + cfg.tiltRad, 0, 0];
      const spinSign = isRear ? -1 : +1;
      const specs = [
        { side: 'l', code: fileCodes[0], tag: 'Left',  x: cfg.xLeft,  spin: -pinchSpinRatio * spinSign, expX: -12 },
        { side: 'r', code: fileCodes[1], tag: 'Right', x: cfg.xRight, spin: +pinchSpinRatio * spinSign, expX: +12 }
      ];
      specs.forEach(({ side, code, tag, x, spin, expX }) => {
        parts.push(createPart({
          id: `pinch_tpu_tire_${prefix}_${side}`,
          name: `${label} ${tag} Pinch Bearing TPU Tire (Ø${pt.od.toFixed(1)} mm / ${pt.wall.toFixed(2)} mm wall over 624ZZ${hasSnap ? ', Snap-Fit' : ''})`,
          category: 'guides',
          filename: `${code}_pinch_tpu_tire_${prefix}_${side}.stl`,
          mesh: sharedTireMesh,
          printable: true,
          qty: 1,
          ...partFilamentSpec('TPU_95A_RED', 'Thin replaceable Shore 95A elastomeric tire wraps the 624ZZ steel pinch bearing so ZERO bare metal contacts the diamond-coated ring blade — whisper-quiet, zero diamond grit wear, and shields the bearing from glass slurry.'),
          assemblyTransform: {
            position: [x, yFar, zFar],
            rotation: rotTire
          },
          explodedOffset: [expBase[0] + expX, expBase[1] + (isRear ? -14 : 18), expBase[2]],
          animation: {
            axis: 'z',
            pivot: [0, 0, pt.floorH + kin.pinchBearingW * 0.5],
            speedMultiplier: spin
          },
          printOrientationNote: hasSnap
            ? `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, snap-fit mouth UP — ZERO supports, ${pt.wall.toFixed(2)} mm thin wall!). All ${kin.hasUpperStabilizer ? '4' : '2'} pinch bearing TPU tires are 100% identical; thumb-snap one 624ZZ (4×13×5 mm) past the ${pt.snapMetrics.lip.toFixed(2)} mm TPU snap lip until seated, then mount with the open snap mouth facing the ${prefix === 'low' ? '14' : '15b'} plate.`
            : `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls — ZERO supports!). Press one 624ZZ (4×13×5 mm) into the Ø${(pt.bearingPocketR * 2).toFixed(2)} mm sleeve.`
        }));
      });
    };

    addPinchTirePair('low', ['14b', '14c'], 'Under-Table', kin.pinchLow, kin.pinchLow.bridgeThickY, [0, -48, -14]);
    if (kin.hasUpperStabilizer) {
      addPinchTirePair('high', ['15d', '15e'], 'Upper Stabilizer', kin.pinchHigh, kin.pinchHigh.thickY, [18, -32, 22]);
    }
  }

  // =========================================================================
  // 3. PRINTABLE: Top-Drop-In 45-deg Beveled Zero-Clearance Worktable Throat Insert
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const ti = kin.throatInsert;
    const fitTol = Math.min(0.20, tol * 0.8);

    const outHW = ti.outerHW - fitTol;
    const outYMin = ti.yMin - ti.brimPadY + fitTol;
    const outYMax = ti.yMax + ti.brimPadY - fitTol;

    const inHW = ti.innerHW - fitTol;
    const inYMin = ti.yMin + fitTol;
    const inYMax = ti.yMax - fitTol;

    const kHW = ti.kerfHW;
    const kFrontY = Math.max(inYMin + 3.2, kin.frontCutY - 3.6);
    const zBevel = ti.bevelH;
    const zEnd = kin.tableThickness - 0.20;

    const topPoly = ensureCCW2D([
      { x: -outHW, y: outYMin },
      { x:  outHW, y: outYMin },
      { x:  outHW, y: outYMax },
      { x:  kHW,   y: outYMax },
      { x:  kHW,   y: kFrontY },
      { x: -kHW,   y: kFrontY },
      { x: -kHW,   y: outYMax },
      { x: -outHW, y: outYMax }
    ]);

    const lowerPoly = ensureCCW2D([
      { x: -inHW, y: inYMin },
      { x:  inHW, y: inYMin },
      { x:  inHW, y: inYMax },
      { x:  kHW,  y: inYMax },
      { x:  kHW,  y: kFrontY },
      { x: -kHW,  y: kFrontY },
      { x: -kHW,  y: inYMax },
      { x: -inHW, y: inYMax }
    ]);

    mb.addTriangulatedZ(topPoly, [], 0, false);
    for (let i = 0; i < topPoly.length; i++) {
      const nxt = (i + 1) % topPoly.length;
      const v00 = mb.addVertex(topPoly[i].x, topPoly[i].y, 0);
      const v01 = mb.addVertex(topPoly[nxt].x, topPoly[nxt].y, 0);
      const v11 = mb.addVertex(lowerPoly[nxt].x, lowerPoly[nxt].y, zBevel);
      const v10 = mb.addVertex(lowerPoly[i].x, lowerPoly[i].y, zBevel);
      mb.addQuadIdx(v00, v01, v11, v10);
    }
    mb.addWallLoop(lowerPoly, zBevel, zEnd, false);
    mb.addTriangulatedZ(lowerPoly, [], zEnd, true);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'worktable_throat_insert',
      name: `Top-Drop 45° Zero-Clearance Throat Insert (${(kHW * 2).toFixed(1)} mm kerf)`,
      category: 'table',
      filename: '16_worktable_throat_insert.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('PLA_TOUGH_YELLOW', 'High-visibility yellow kerf marker on the white worktable, crisp stiff 2.7 mm slot, smooth glass slide, and fast consumable reprint when worn.'),
      cutawayGroup: true,
      assemblyTransform: {
        position: [0, 0, kin.tableTopZ],
        rotation: [0, Math.PI, 0]
      },
      explodedOffset: [0, -108, 64],
      printOrientationNote: 'PLA Tough+ — Yellow (12401). Pre-flipped flat on its top glass face (Z=0, 4 walls, ZERO supports!). High-vis consumable throat plate drops in from ABOVE into the worktable 45° beveled seat.'
    }));
  }

  // =========================================================================
  // 4. PRINTABLE: Dual Full Flat-Wall U-Channel Belt+Blade Arch Rails (19a–19d)
  //    Clean flat-wall U-channel (+2.00 mm past `bladeInnerR`, NO wrap-around lips, NO V-guides,
  //    NO keeper rollers!) with INDEPENDENT TWO-STAGE BOLTING on BOTH Lower & Upper arches:
  //      1) Pre-load outward-facing (-X) M4×12 Hex cap studs into captive hex pockets on the +X back of 19a/19c;
  //      2) Bolt 19a & 19c solidly onto 03 FIRST via upward-printed Ø12.0 mm socket pockets (L1–L3, U1–U2);
  //         03's solid flat -X face traps all 5 embedded cap-stud hex heads flush behind 19a & 19c!
  //      3) Route belt & drop diamond blade effortlessly inside the rock-solid bolted U-channel rails;
  //      4) Drop left caps 19b & 19d over the 5 protruding embedded studs (LC1–LC3, UC1–UC2) and tighten
  //         5× M4 hex nuts sub-flush inside Ø12.0 mm socket pockets BEFORE lowering 03b!
  // =========================================================================
  {
    const rails = kin.beltGuideRails;
    const rk = kin.railSpineKeys;
    const xSpinePad = kin.spineInnerX - 0.10;
    const xBridgePad = kin.leftBridgeInnerX + 0.10;
    const slotHalfX = rails.slotHalfX;
    const mainCheekT = Math.max(1.8, xSpinePad - slotHalfX);
    const mainSlotW = Math.max(4.0, (slotHalfX * 2) - 0.02);
    const mainTotalW = mainCheekT + mainSlotW;
    const capCheekT = Math.max(1.8, (-slotHalfX - 0.02) - xBridgePad);
    const lapDepth = Math.min(1.8, Math.max(0, capCheekT - 1.7));
    const tongueH = Math.max(0, lapDepth - 0.25);
    const hasLap = tongueH >= 0.6;

    const makeArcKeyPoly = (cz, theta, halfAng, rInKey, rOutKey, segs = 8) => {
      const pts = [];
      const a0k = theta - halfAng;
      const a1k = theta + halfAng;
      for (let i = 0; i <= segs; i++) {
        const a = a0k + (i / segs) * (a1k - a0k);
        pts.push({ x: Math.cos(a) * rOutKey, y: cz + Math.sin(a) * rOutKey });
      }
      for (let i = segs; i >= 0; i--) {
        const a = a0k + (i / segs) * (a1k - a0k);
        pts.push({ x: Math.cos(a) * rInKey, y: cz + Math.sin(a) * rInKey });
      }
      return ensureCCW2D(pts);
    };

    const buildBeltGuideRailSection = (section, mainCode, capCode, expMain, expCap) => {
      const a0 = section.aStart;
      const a1 = section.aEnd;
      const rIn = rails.innerR;
      const rSeat = rails.seatR;
      const rOut = rails.outerR;
      const rTongueIn = rSeat + 0.95;
      const rCapStepOut = Math.max(rSeat + 0.55, rTongueIn - tol);
      const lugR = rails.lugOuterR;
      const cz = kin.bladeCenterZ;
      const mr = rails.m4Recess;
      const sortedSpineBolts = [...section.bolts].sort((a, b) => a.theta - b.theta);
      const sortedCapBolts = [...(section.capBolts || [])].sort((a, b) => a.theta - b.theta);
      const allMainBolts = [...sortedSpineBolts, ...sortedCapBolts].sort((a, b) => a.theta - b.theta);
      const lugHalfAng = Math.asin(Math.min(0.45, (lugR + 0.25) / rails.boltR));

      const rawWins = [...(section.flushWindows || [])].sort((a, b) => a.a0 - b.a0);
      const flushWins = rawWins.filter(w => {
        if (w.a0 <= a0 + 0.04 || w.a1 >= a1 - 0.04 || w.a1 - w.a0 < 0.04) return false;
        for (const b of allMainBolts) {
          if (w.a1 > b.theta - lugHalfAng - 0.020 && w.a0 < b.theta + lugHalfAng + 0.020) return false;
        }
        return true;
      });

      const sampleArcFwd = (startA, endA, rad) => {
        const steps = Math.max(2, Math.ceil(((endA - startA) * 180 / Math.PI) / 4.5));
        const arr = [];
        for (let i = 0; i <= steps; i++) {
          const a = startA + (i / steps) * (endA - startA);
          arr.push({ x: Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
        }
        return arr;
      };

      const sampleArcRev = (segA, segB, rad) => {
        const segs = Math.max(3, Math.ceil(((segB - segA) * 180 / Math.PI) / 3.5));
        const arr = [];
        for (let i = 0; i <= segs; i++) {
          const a = segB - (i / segs) * (segB - segA);
          arr.push({ x: Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
        }
        return arr;
      };

      const appendDedup = (target, src) => {
        for (let i = 0; i < src.length; i++) {
          const p = src[i];
          const prev = target[target.length - 1];
          if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) target.push(p);
        }
      };

      const buildLugCapArc = (b, capSegs = 12) => {
        const arr = [];
        const capHalfSweep = Math.PI * 0.46;
        for (let i = 0; i <= capSegs; i++) {
          const ca = (b.theta - capHalfSweep) + (i / capSegs) * (2 * capHalfSweep);
          arr.push({ x: b.y + Math.cos(ca) * lugR, y: b.z + Math.sin(ca) * lugR });
        }
        return arr;
      };

      // Builds an outer contour slice with ears for all bolts ('all') or spine-only bolts ('spineOnly')
      const buildOuterSlice = (segA, segB, mode = 'all') => {
        const pts = [];
        const capEarCaps = [];
        const spineSocks = [];
        const capHoles = [];
        const lugIntervals = [];
        const pushArc = (startA, endA) => {
          if (endA <= startA + 1e-4) return;
          const arc = sampleArcFwd(startA, endA, rOut);
          for (let i = 0; i < arc.length; i++) {
            if (i === 0 && pts.length > 0) continue;
            pts.push(arc[i]);
          }
        };
        let curA = segA;
        const localBolts = allMainBolts.filter(b => b.theta > segA + 0.004 && b.theta < segB - 0.004);
        localBolts.forEach(b => {
          const bStart = Math.max(curA + 0.004, b.theta - lugHalfAng);
          const bEnd = Math.min(segB - 0.004, b.theta + lugHalfAng);
          lugIntervals.push({ bolt: b, bStart, bEnd });
          pushArc(curA, bStart);
          const isCap = b.kind === 'cap';
          const emitEar = mode === 'all' || (mode === 'spineOnly' && !isCap);
          if (emitEar) {
            const lugArc = buildLugCapArc(b, 12);
            const ptStart = { x: Math.cos(bStart) * rOut, y: cz + Math.sin(bStart) * rOut };
            const ptEnd = { x: Math.cos(bEnd) * rOut, y: cz + Math.sin(bEnd) * rOut };
            lugArc.forEach(p => pts.push(p));
            pts.push(ptEnd);
            if (isCap) {
              const hole = makeCircle2D(b.y, b.z, kin.m4HoleR, 24);
              const baseArcRev = sampleArcFwd(bStart, bEnd, rOut).reverse();
              const capPoly = ensureCCW2D([ptStart, ...lugArc, ptEnd, ...baseArcRev.slice(1, -1)]);
              capEarCaps.push({ bolt: b, capPoly, hole });
              capHoles.push(hole);
            } else {
              spineSocks.push(makeCircle2D(b.y, b.z, mr.socketR, 32));
            }
          } else {
            pushArc(bStart, bEnd);
          }
          curA = bEnd;
        });
        pushArc(curA, segB);
        return { pts, capEarCaps, spineSocks, capHoles, lugIntervals };
      };

      const backingSpans = [];
      let spanStart = a0;
      flushWins.forEach(w => {
        backingSpans.push({ a0: spanStart, a1: w.a0, winAfter: w });
        spanStart = w.a1;
      });
      backingSpans.push({ a0: spanStart, a1: a1, winAfter: null });

      const outerPts = [];
      const tongueAngPad = 0.55 / Math.max(20, rOut);
      const tongueEndInset = 0.12 / Math.max(20, rOut);

      const segBuilt = backingSpans.map(sp => {
        const builtAll = buildOuterSlice(sp.a0, sp.a1, 'all');
        const segOuter = builtAll.pts;
        const segCapEarCaps = builtAll.capEarCaps;
        const segSpineSocks = builtAll.spineSocks;
        const segCapHoles = builtAll.capHoles;
        const segOuterSpineOnly = segCapEarCaps.length > 0 ? buildOuterSlice(sp.a0, sp.a1, 'spineOnly').pts : segOuter;
        appendDedup(outerPts, segOuter);
        let winOuter = null;
        if (sp.winAfter) {
          winOuter = buildOuterSlice(sp.winAfter.a0, sp.winAfter.a1, 'all').pts;
          appendDedup(outerPts, winOuter);
        }
        const segSeatRev = sampleArcRev(sp.a0, sp.a1, rSeat);
        const backingPoly = ensureCCW2D([...segOuter, ...segSeatRev]);
        const backingPolySpineOnly = ensureCCW2D([...segOuterSpineOnly, ...segSeatRev]);

        const tonguePolys = [];
        if (hasLap) {
          let tCur = sp.a0 + tongueEndInset;
          const cuts = builtAll.lugIntervals.map(iv => [iv.bStart - tongueAngPad, iv.bEnd + tongueAngPad]);
          cuts.push([sp.a1 - tongueEndInset, sp.a1]);
          for (const [c0, c1] of cuts) {
            if (c0 - tCur >= 0.035) {
              const tOutArc = sampleArcFwd(tCur, c0, rOut - 0.06);
              const tInArcRev = sampleArcRev(tCur, c0, rTongueIn);
              tonguePolys.push(ensureCCW2D([...tOutArc, ...tInArcRev]));
            }
            tCur = Math.max(tCur, c1);
          }
        }
        return {
          sp, segOuter, winOuter, segSeatRev,
          segSpineSocks, segCapHoles, segCapEarCaps,
          backingPoly, backingPolySpineOnly, tonguePolys
        };
      });

      // Full-arc smooth inner cheek extending +2.0 mm past bladeInnerR with gentle end lead-in flare
      const innerSegs = Math.max(20, Math.ceil(((a1 - a0) * 180 / Math.PI) / 3.5));
      const flareAng = Math.min((4.5 * Math.PI) / 180, (a1 - a0) * 0.12);
      const flareDepth = Math.min(0.55, (rSeat - rIn) * 0.42);
      const cheekArcRev = [];
      for (let i = 0; i <= innerSegs; i++) {
        const a = a1 - (i / innerSegs) * (a1 - a0);
        const dEnd = Math.min(a - a0, a1 - a);
        const flareT = flareAng > 1e-4 ? Math.max(0, 1 - dEnd / flareAng) : 0;
        const rCheek = rIn + flareT * flareDepth;
        cheekArcRev.push({ x: Math.cos(a) * rCheek, y: cz + Math.sin(a) * rCheek });
      }

      const ptSeatEnd = { x: Math.cos(a1) * rSeat, y: cz + Math.sin(a1) * rSeat };
      const ptSeatStart = { x: Math.cos(a0) * rSeat, y: cz + Math.sin(a0) * rSeat };
      const ptCapEnd = { x: Math.cos(a1) * rCapStepOut, y: cz + Math.sin(a1) * rCapStepOut };
      const ptCapStart = { x: Math.cos(a0) * rCapStepOut, y: cz + Math.sin(a0) * rCapStepOut };

      const cheekPolyMain = ensureCCW2D([...outerPts, ptSeatEnd, ...cheekArcRev, ptSeatStart]);

      const exposedTopFwd = [];
      segBuilt.forEach(sb => {
        appendDedup(exposedTopFwd, sb.segSeatRev.slice().reverse());
        if (sb.winOuter) appendDedup(exposedTopFwd, sb.winOuter);
      });
      const cheekStepPoly = ensureCCW2D([...exposedTopFwd, ...cheekArcRev]);

      // Left Cap (19b/19d) ONLY carries lug ears at embedded Cap-Stud stations (LC1–LC3, UC1–UC2)!
      // Main-to-Spine lugs (L1–L3, U1–U2) remain completely outside 19b/19d's smooth outer rim!
      const capOuterFull = [];
      const capUpperOuter = [];
      const capRabbetPolys = [];
      {
        let curA = a0;
        const pushRabbetSpan = (rA, rB) => {
          if (rB <= rA + 1e-4) return;
          const outArc = sampleArcFwd(rA, rB, rOut);
          const stepArc = sampleArcFwd(rA, rB, rCapStepOut);
          appendDedup(capOuterFull, outArc);
          appendDedup(capUpperOuter, stepArc);
          if (hasLap) capRabbetPolys.push(ensureCCW2D([...outArc, ...stepArc.slice().reverse()]));
        };
        sortedCapBolts.forEach(b => {
          const bStart = Math.max(curA + 0.004, b.theta - lugHalfAng);
          const bEnd = Math.min(a1 - 0.004, b.theta + lugHalfAng);
          pushRabbetSpan(curA, bStart);
          const ptOutStart = { x: Math.cos(bStart) * rOut, y: cz + Math.sin(bStart) * rOut };
          const ptOutEnd = { x: Math.cos(bEnd) * rOut, y: cz + Math.sin(bEnd) * rOut };
          const lugArc = buildLugCapArc(b, 12);
          appendDedup(capOuterFull, [ptOutStart, ...lugArc, ptOutEnd]);
          appendDedup(capUpperOuter, [ptOutStart, ...lugArc, ptOutEnd]);
          curA = bEnd;
        });
        pushRabbetSpan(curA, a1);
      }

      const cheekPolyCap = ensureCCW2D([...capOuterFull, hasLap ? ptCapEnd : ptSeatEnd, ...cheekArcRev, hasLap ? ptCapStart : ptSeatStart]);
      const capUpperPoly = ensureCCW2D([...capUpperOuter, ...cheekArcRev]);

      // Zero-support 2-stage sequential bridge helpers (circle -> slot -> square -> round bore, and hex -> slot -> square -> round bore!)
      const makeCircleSeqBridgePolys = (b, rSock) => {
        const rSlot = rSock - 0.05;
        const hwSlot = kin.m4HoleR + 0.08;
        const halfSq = kin.m4HoleR + 0.04;
        const aHalf = Math.asin(Math.min(0.95, hwSlot / rSlot));
        const ux = Math.cos(b.theta), uz = Math.sin(b.theta);
        const vx = -uz, vz = ux;
        const toW = (lx, ly) => ({ x: b.y + lx * ux + ly * vx, y: b.z + lx * uz + ly * vz });

        const slotPts = [];
        const arcSteps = 5;
        for (let i = 0; i <= arcSteps; i++) {
          const a = -aHalf + (i / arcSteps) * (2 * aHalf);
          slotPts.push(toW(Math.cos(a) * rSlot, Math.sin(a) * rSlot));
        }
        for (let i = 0; i <= arcSteps; i++) {
          const a = (Math.PI - aHalf) + (i / arcSteps) * (2 * aHalf);
          slotPts.push(toW(Math.cos(a) * rSlot, Math.sin(a) * rSlot));
        }
        const sqPts = [
          toW(-halfSq, -halfSq),
          toW(+halfSq, -halfSq),
          toW(+halfSq, +halfSq),
          toW(-halfSq, +halfSq)
        ];
        return { slotPoly: ensureCCW2D(slotPts), sqPoly: ensureCCW2D(sqPts) };
      };

      const makeHexSeqBridgePolys = (b, hexAF) => {
        const rHex = hexAF / Math.sqrt(3);
        const hwSlot = kin.m4HoleR + 0.08;
        const uSlotHalf = Math.max(kin.m4HoleR + 0.25, rHex - hwSlot / Math.sqrt(3) - 0.08);
        const halfSq = kin.m4HoleR + 0.04;
        const ux = Math.cos(b.theta), uz = Math.sin(b.theta);
        const vx = -uz, vz = ux;
        const toW = (lx, ly) => ({ x: b.y + lx * ux + ly * vx, y: b.z + lx * uz + ly * vz });
        const slotPoly = ensureCCW2D([
          toW(-uSlotHalf, -hwSlot),
          toW(+uSlotHalf, -hwSlot),
          toW(+uSlotHalf, +hwSlot),
          toW(-uSlotHalf, +hwSlot)
        ]);
        const sqPoly = ensureCCW2D([
          toW(-halfSq, -halfSq),
          toW(+halfSq, -halfSq),
          toW(+halfSq, +halfSq),
          toW(-halfSq, +halfSq)
        ]);
        return { slotPoly, sqPoly };
      };

      const spineBoltHoles = sortedSpineBolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
      const spineSockPolys = sortedSpineBolts.map(b => makeCircle2D(b.y, b.z, mr.socketR, 32));
      const capBoltHoles = sortedCapBolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
      const capHexPolys = sortedCapBolts.map(b => makeHex2D(b.y, b.z, kin.m4HexAF, b.theta));
      const capHexBridges = sortedCapBolts.map(b => makeHexSeqBridgePolys(b, kin.m4HexAF));
      const capHexSlotPolys = capHexBridges.map(s => s.slotPoly);
      const capHexSqPolys = capHexBridges.map(s => s.sqPoly);

      const keyPocketPolys = (rk[section.id] || []).map(k =>
        makeArcKeyPoly(cz, k.theta, k.pocketHalfAng, rk.rPocketIn, rk.rPocketOut, 8)
      );

      // Part A: Main Seamless Flat-Wall U-Channel Arch Rail (19a Lower / 19c Upper)
      //   - Captive anti-rotation M4 hex head pockets on +X bed face (w = 0..3.25 mm) for embedded Cap Studs!
      //   - Upward-printed Ø12.0 mm 7 mm socket counterbores (w = 3.80..11.075 mm) for Stage 1 Main-to-Spine M4×12 bolts!
      const mbMain = new ManifoldMeshBuilder();
      const bh = mr.bridgeLayerH || 0.20;
      const hasKeys = keyPocketPolys.length > 0 && rk.pocketD > 0.3 && rk.pocketD < mainCheekT - 1.5;
      const wPock = hasKeys ? rk.pocketD : 0;
      const wStudHead = Number(Math.max(wPock + 0.40, Math.min(mainCheekT - 1.10, mr.studHeadDepth || 3.25)).toFixed(3));
      const wStudB1 = Number((wStudHead + bh).toFixed(3));
      const wStudB2 = Number((wStudB1 + bh).toFixed(3));
      const wSpineNut = Number(Math.max(wStudB2 + 0.10, Math.min(mainCheekT - 0.35, mr.spineNutW || 3.80)).toFixed(3));
      const wMainCapTop = Math.min(mainTotalW - 0.4, Math.max(mainCheekT + 1.0, mr.mainTopW));

      // Bed face (w = 0): spine arc-key pockets, Main-to-Spine M4 bores, and Embedded Cap-Stud captive hex pockets!
      mbMain.addTriangulatedZ(cheekPolyMain, [...spineBoltHoles, ...capHexPolys, ...(hasKeys ? keyPocketPolys : [])], 0, false);

      if (hasKeys) {
        mbMain.addWallLoop(cheekPolyMain, 0, wPock, false);
        spineBoltHoles.forEach(h => mbMain.addWallLoop(h, 0, wPock, true));
        capHexPolys.forEach(h => mbMain.addWallLoop(h, 0, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addWallLoop(kp, 0, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addTriangulatedZ(kp, [], wPock, false));
      }

      // [wPock .. wStudHead]: Embedded Cap-Stud captive hex pockets (3.25 mm deep -> 0.25 mm sub-flush against 03!)
      mbMain.addWallLoop(cheekPolyMain, wPock, wStudHead, false);
      spineBoltHoles.forEach(h => mbMain.addWallLoop(h, wPock, wStudHead, true));
      capHexPolys.forEach(h => mbMain.addWallLoop(h, wPock, wStudHead, true));

      // [wStudHead .. wStudB1]: Zero-support sequential bridge Stage 1 (hex -> parallel-chord slot)
      capHexPolys.forEach((hp, i) => mbMain.addTriangulatedZ(hp, [capHexSlotPolys[i]], wStudHead, false));
      mbMain.addWallLoop(cheekPolyMain, wStudHead, wStudB1, false);
      spineBoltHoles.forEach(h => mbMain.addWallLoop(h, wStudHead, wStudB1, true));
      capHexSlotPolys.forEach(h => mbMain.addWallLoop(h, wStudHead, wStudB1, true));

      // [wStudB1 .. wStudB2]: Zero-support sequential bridge Stage 2 (slot -> square)
      capHexSlotPolys.forEach((sp, i) => mbMain.addTriangulatedZ(sp, [capHexSqPolys[i]], wStudB1, false));
      mbMain.addWallLoop(cheekPolyMain, wStudB1, wStudB2, false);
      spineBoltHoles.forEach(h => mbMain.addWallLoop(h, wStudB1, wStudB2, true));
      capHexSqPolys.forEach(h => mbMain.addWallLoop(h, wStudB1, wStudB2, true));

      // [wStudB2 .. wSpineNut]: Square -> round M4 bore on cap studs; solid 3.80 mm clamping flange on spine bolts!
      capHexSqPolys.forEach((sq, i) => mbMain.addTriangulatedZ(sq, [capBoltHoles[i]], wStudB2, false));
      mbMain.addWallLoop(cheekPolyMain, wStudB2, wSpineNut, false);
      spineBoltHoles.forEach(h => mbMain.addWallLoop(h, wStudB2, wSpineNut, true));
      capBoltHoles.forEach(h => mbMain.addWallLoop(h, wStudB2, wSpineNut, true));

      // [wSpineNut .. mainCheekT]: Main-to-Spine holes widen UPWARD to Ø12.0 mm 7 mm socket counterbores (ZERO overhangs!)
      spineSockPolys.forEach((sp, i) => mbMain.addTriangulatedZ(sp, [spineBoltHoles[i]], wSpineNut, true));
      mbMain.addWallLoop(cheekPolyMain, wSpineNut, mainCheekT, false);
      spineSockPolys.forEach(h => mbMain.addWallLoop(h, wSpineNut, mainCheekT, true));
      capBoltHoles.forEach(h => mbMain.addWallLoop(h, wSpineNut, mainCheekT, true));

      // U-channel floor step at w = mainCheekT
      mbMain.addTriangulatedZ(cheekStepPoly, [], mainCheekT, true);

      // Backing wall & lug columns [mainCheekT .. mainTotalW] + step-lap tongues
      segBuilt.forEach(sb => {
        const segHasCapLugs = sb.segCapEarCaps.length > 0 && wMainCapTop < mainTotalW - 0.1;
        if (segHasCapLugs) {
          mbMain.addWallLoop(sb.backingPoly, mainCheekT, wMainCapTop, false);
          sb.segSpineSocks.forEach(h => mbMain.addWallLoop(h, mainCheekT, wMainCapTop, true));
          sb.segCapHoles.forEach(h => mbMain.addWallLoop(h, mainCheekT, wMainCapTop, true));
          sb.segCapEarCaps.forEach(ear => mbMain.addTriangulatedZ(ear.capPoly, [ear.hole], wMainCapTop, true));
          mbMain.addWallLoop(sb.backingPolySpineOnly, wMainCapTop, mainTotalW, false);
          sb.segSpineSocks.forEach(h => mbMain.addWallLoop(h, wMainCapTop, mainTotalW, true));
        } else {
          mbMain.addWallLoop(sb.backingPoly, mainCheekT, mainTotalW, false);
          sb.segSpineSocks.forEach(h => mbMain.addWallLoop(h, mainCheekT, mainTotalW, true));
          sb.segCapHoles.forEach(h => mbMain.addWallLoop(h, mainCheekT, mainTotalW, true));
        }

        const topOuter = segHasCapLugs ? sb.backingPolySpineOnly : sb.backingPoly;
        const topHoles = segHasCapLugs ? sb.segSpineSocks : [...sb.segSpineSocks, ...sb.segCapHoles];
        if (hasLap && sb.tonguePolys.length > 0) {
          mbMain.addTriangulatedZ(topOuter, [...topHoles, ...sb.tonguePolys], mainTotalW, true);
          sb.tonguePolys.forEach(tp => {
            mbMain.addWallLoop(tp, mainTotalW, mainTotalW + tongueH, false);
            mbMain.addTriangulatedZ(tp, [], mainTotalW + tongueH, true);
          });
        } else {
          mbMain.addTriangulatedZ(topOuter, topHoles, mainTotalW, true);
        }
      });
      mbMain.ensureOutwardWinding();
      mbMain.transformInPlace((x, y, z) => [-x, y, z]);
      mbMain.ensureOutwardWinding();

      const hasFlush = flushWins.length > 0;
      const spineBoltLenTxt = mr ? mr.spineBoltLen : 12;
      const capBoltLenTxt = mr ? mr.capBoltLen : 12;
      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_main`,
        name: `${section.label} Full Belt+Blade U-Channel Arch Rail (${Math.round(section.spanDeg)}°, Independent Bolt-Down${hasFlush ? ', Slurry-Flushing' : ''})`,
        category: 'guides',
        filename: `${mainCode}_${section.id}_belt_guide_rail.stl`,
        mesh: mbMain,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', `Smooth fiber-free flat-wall U-channel ABS arch (+${kin.railBladeCoverMm.toFixed(1)} mm past blade inner rim) with ${sortedCapBolts.length}× embedded +X captive hex pockets for outward M4×${capBoltLenTxt} cap studs AND ${sortedSpineBolts.length}× dedicated upward Ø12 mm socket pockets so ${mainCode} bolts rock-solid to 03 BEFORE routing the belt, blade, or ${capCode}!`),
        assemblyTransform: {
          position: [xSpinePad, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: expMain,
        printOrientationNote: `ABS — Black (40101). Print flat on its +X spine face (Z=0, 4 walls, 35% gyroid — ZERO supports, 2-stage sequential bridges inside the ${sortedCapBolts.length}× +X embedded hex pockets!). Pre-load ${sortedCapBolts.length}× M4×${capBoltLenTxt} Hex cap studs pointing outward (-X) into the back hex pockets, then bolt ${mainCode} solidly onto 03 using ${sortedSpineBolts.length}× M4×${spineBoltLenTxt} Hex bolts + M4 hex nuts BEFORE routing the belt, blade, or ${capCode}!`
      }));

      // Part B: Independently Bolted Left Cheek Retention Cap (19b Lower / 19d Upper)
      //   Drops straight over the embedded outward (-X) M4×12 cap studs protruding from 19a/19c!
      const mbCap = new ManifoldMeshBuilder();
      const wStep = hasLap ? (capCheekT - lapDepth) : capCheekT;

      if (hasLap && mr) {
        const wNutSeat = Math.max(wStep + 0.30, Math.min(capCheekT - 0.50, mr.nutDepth));
        const wBridge1 = Number((wNutSeat + bh).toFixed(3));
        const wBridge2 = Number((wBridge1 + bh).toFixed(3));
        const wCapM4Top = Math.max(capCheekT + 0.80, mr.capTopW);

        const m4SockPolys = sortedCapBolts.map(b => makeCircle2D(b.y, b.z, mr.socketR, 32));
        const seqPolys = sortedCapBolts.map(b => makeCircleSeqBridgePolys(b, mr.socketR));
        const m4SlotPolys = seqPolys.map(s => s.slotPoly);
        const m4SqPolys = seqPolys.map(s => s.sqPoly);
        const m4BossPolys = sortedCapBolts.map(b => makeCircle2D(b.y, b.z, mr.bossR, 32));

        mbCap.addTriangulatedZ(cheekPolyCap, m4SockPolys, 0, false);
        mbCap.addWallLoop(cheekPolyCap, 0, wStep, false);
        m4SockPolys.forEach(h => mbCap.addWallLoop(h, 0, wStep, true));

        capRabbetPolys.forEach(rp => mbCap.addTriangulatedZ(rp, [], wStep, true));

        mbCap.addWallLoop(capUpperPoly, wStep, wNutSeat, false);
        m4SockPolys.forEach(h => mbCap.addWallLoop(h, wStep, wNutSeat, true));

        m4SockPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [m4SlotPolys[i]], wNutSeat, false));
        mbCap.addWallLoop(capUpperPoly, wNutSeat, wBridge1, false);
        m4SlotPolys.forEach(h => mbCap.addWallLoop(h, wNutSeat, wBridge1, true));

        m4SlotPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [m4SqPolys[i]], wBridge1, false));
        mbCap.addWallLoop(capUpperPoly, wBridge1, wBridge2, false);
        m4SqPolys.forEach(h => mbCap.addWallLoop(h, wBridge1, wBridge2, true));

        m4SqPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [capBoltHoles[i]], wBridge2, false));
        mbCap.addWallLoop(capUpperPoly, wBridge2, capCheekT, false);
        capBoltHoles.forEach(h => mbCap.addWallLoop(h, wBridge2, capCheekT, true));

        mbCap.addTriangulatedZ(capUpperPoly, m4BossPolys, capCheekT, true);
        m4BossPolys.forEach((bp, i) => {
          const hole = capBoltHoles[i];
          mbCap.addWallLoop(bp, capCheekT, wCapM4Top, false);
          mbCap.addWallLoop(hole, capCheekT, wCapM4Top, true);
          mbCap.addTriangulatedZ(bp, [hole], wCapM4Top, true);
        });
      } else {
        mbCap.addTriangulatedZ(cheekPolyCap, capBoltHoles, 0, false);
        mbCap.addWallLoop(cheekPolyCap, 0, capCheekT, false);
        capBoltHoles.forEach(h => mbCap.addWallLoop(h, 0, capCheekT, true));
        mbCap.addTriangulatedZ(cheekPolyCap, capBoltHoles, capCheekT, true);
      }
      mbCap.ensureOutwardWinding();

      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_cap`,
        name: `${section.label} Full Belt+Blade Arch Left Cap (${Math.round(section.spanDeg)}°, ${sortedCapBolts.length}× Embedded Cap-Stud Nuts)`,
        category: 'guides',
        filename: `${capCode}_${section.id}_belt_guide_cap.stl`,
        mesh: mbCap,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', `Independently bolted -X cheek cap drops straight onto ${mainCode}'s ${sortedCapBolts.length}× embedded outward M4×${capBoltLenTxt} studs AFTER belt & blade installation, recessing all M4 hex nuts & bolt tips sub-flush inside Ø12.0 mm 7 mm socket pockets BEFORE adding 03b!`, { alt: true }),
        cutawayGroup: true,
        assemblyTransform: {
          position: [xBridgePad, 0, 0],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: expCap,
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (4 walls, 35% gyroid — ZERO supports, 2-stage sequential bridges inside the Ø12.0 mm M4 socket pockets!). Drops cleanly over the ${sortedCapBolts.length}× embedded M4×${capBoltLenTxt} studs protruding from bolted-down ${mainCode}; tighten ${sortedCapBolts.length}× M4 standard hex nuts sub-flush with a 7 mm socket BEFORE adding 03b.`
      }));
    };

    buildBeltGuideRailSection(rails.lower, '19a', '19b', [12, 0, -28], [-58, 0, -28]);
    buildBeltGuideRailSection(rails.upper, '19c', '19d', [12, 0,  28], [-58, 0,  28]);
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: 4x Standard 624ZZ Pinch Bearings (Under-Table + Rear Upper Stabilizer)
  // =========================================================================
  const addPinchPairRefs = (prefix, label, cfg, thickY, expBase) => {
    const isRear = Boolean(cfg.rearReaching);
    const startDist = thickY + cfg.standoffY;
    const sign = isRear ? -1 : +1;
    const yStart = cfg.originY + sign * startDist * cfg.cos;
    const zStart = cfg.originZ + sign * startDist * cfg.sin;
    const rot = isRear
      ? [Math.PI * 0.5 + cfg.tiltRad, 0, 0]
      : [-Math.PI * 0.5 + cfg.tiltRad, 0, 0];
    const spinSign = isRear ? -1 : +1;
    const specs = [
      { side: 'l', tag: 'Left',  x: cfg.xLeft,  spin: +pinchSpinRatio * spinSign, expX: -12 },
      { side: 'r', tag: 'Right', x: cfg.xRight, spin: -pinchSpinRatio * spinSign, expX: +12 }
    ];

    specs.forEach(({ side, tag, x, spin, expX }) => {
      const mb = new ManifoldMeshBuilder();
      addTube(mb, 0, 0, 0, kin.pinchBearingW, kin.pinchBearingR, kin.pinchBearingID * 0.5, 28, 0.3, 0.2);
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: `ref_pinch_bearing_${prefix}_${side}`,
        name: `${label} ${tag} Pinch Bearing (624ZZ, ${cfg.tiltDeg.toFixed(1)}° radial)`,
        category: 'hardware',
        filename: `ref_pinch_bearing_${prefix}_${side}.stl`,
        mesh: mb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [x, yStart, zStart],
          rotation: rot
        },
        explodedOffset: [expBase[0] + expX, expBase[1] + (isRear ? -8 : 8), expBase[2]],
        animation: {
          axis: 'z',
          pivot: [0, 0, kin.pinchBearingW * 0.5],
          speedMultiplier: spin
        }
      }));
    });
  };

  addPinchPairRefs('low', 'Under-Table', kin.pinchLow, kin.pinchLow.bridgeThickY, [0, -48, -14]);

  if (kin.hasUpperStabilizer) {
    addPinchPairRefs('high', 'Upper Stabilizer', kin.pinchHigh, kin.pinchHigh.thickY, [18, -32, 22]);
  }

  return parts;
}
