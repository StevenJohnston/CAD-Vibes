/**
 * 4-Layer Lateral Blade-Centering & Stabilization System (Uses On-Hand 624ZZ Bearings!):
 *   1. Fixed Under-Table Twin Pinch-Bearing Bridge (2x 624ZZ straddling +/-X right below worktable)
 *   2. Height-Adjustable Upper Blade Stabilizer Foot + Clamp + Knurled Lock Knob (2x 624ZZ right above glass)
 *   3. 3x 3D-Printed Plastic V-Groove Inner Guard Rollers pressed over 624ZZ Bearings + Spacers (G1, G2, G3)
 *   4. Snap-In Zero-Clearance Worktable Throat Insert (2.7 mm narrow kerf protecting under-table bearings)
 *
 * Every printable part is 100% watertight manifold and pre-oriented FLAT on Z = 0 with ZERO supports!
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import {
  addTube,
  addGroovedPulley,
  addRevolveProfile,
  addKnurledKnob
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Proper right-handed Three.js Euler XYZ rotations:
//   FRONT_PROFILE = [-PI/2, 0, PI]:  local (x, y, z) -> world (-x, +z, +y)
//     -> Prints flat on front face (z=0), raised bearing standoffs print straight UP (+z),
//        and world Z_saw = +y_local, world Y_saw = frontY + z_local!
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: local (u, v, w) -> world (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: local (u, v, w) -> world (-w, -u, +v)
const FRONT_PROFILE = [-Math.PI * 0.5, 0, Math.PI];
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
 *   - Front anti-rotation hex-head channel recesses at z = 0..hexD on BOTH sides
 *   - Dual horizontal M4 adjustment slots (±slotHalfTravel along X on BOTH left & right for exact blade centering!)
 *   - Rear raised bearing inner-race standoff bosses at z = thickY..thickY+standoffY (ZERO overhangs!)
 *   - Optional `tanTilt` shears the outer contour linearly in local Y (`-z * tanTilt`) so world-horizontal
 *     ledges (top edge, sump saddle ears, bottom edge) stay 100% horizontal while the bearing face tilts
 *     radially to align with the curved ring blade!
 */
function buildPinchBearingBody(mb, outerPoly, opts) {
  const {
    thickY,
    standoffY,
    hexD,
    leftX,       // local x (= -worldX) of slotted left bearing
    rightX,      // local x (= -worldX) of slotted right bearing
    bearingZ,    // local y (= tilted tangent coord) of both bearings
    m4HoleR,
    m4HexAF,
    bossR = 2.93, // Verified <= Ø5.86 mm clears 624ZZ Ø6.10 mm inner-race land (zero shield rub!)
    slotHalfTravel = 1.5,
    tanTilt = 0
  } = opts;

  const shiftY = (poly, dy) => Math.abs(dy) < 1e-7 ? poly : poly.map(p => ({ x: p.x, y: p.y + dy }));
  const outer0 = outerPoly;
  const outerHex = shiftY(outerPoly, -hexD * tanTilt);
  const outerTop = shiftY(outerPoly, -thickY * tanTilt);
  const hexChannelW = m4HexAF + 0.20; // 7.45 mm: slides 6.9 mm M4 hex head smoothly anti-rotation (corners 7.97 mm) & clears 7.0 mm SHCS!

  const slotL = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, m4HoleR * 2, 10);
  const recessL = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, hexChannelW, 10);
  const bossLPoly = makeSlot2D(leftX - slotHalfTravel, bearingZ, leftX + slotHalfTravel, bearingZ, bossR * 2, 10);

  const slotR = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, m4HoleR * 2, 10);
  const recessR = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, hexChannelW, 10);
  const bossRPoly = makeSlot2D(rightX - slotHalfTravel, bearingZ, rightX + slotHalfTravel, bearingZ, bossR * 2, 10);

  // Layer 0 [0 .. hexD]: front face with anti-rotation hex-head slot channels on BOTH sides
  mb.addTriangulatedZ(outer0, [recessL, recessR], 0, false);
  if (Math.abs(tanTilt) > 1e-7) addLoftWallLoop(mb, outer0, outerHex, 0, hexD, false);
  else mb.addWallLoop(outer0, 0, hexD, false);
  mb.addWallLoop(recessL, 0, hexD, true);
  mb.addWallLoop(recessR, 0, hexD, true);

  // Step at z = hexD: recessL -> slotL and recessR -> slotR (downward-facing floor inside front recesses -> faces -z)
  mb.addTriangulatedZ(recessL, [slotL], hexD, false);
  mb.addTriangulatedZ(recessR, [slotR], hexD, false);

  // Layer 1 [hexD .. thickY]: solid body with dual horizontal M4 adjustment slots
  if (Math.abs(tanTilt) > 1e-7) addLoftWallLoop(mb, outerHex, outerTop, hexD, thickY, false);
  else mb.addWallLoop(outer0, hexD, thickY, false);
  mb.addWallLoop(slotL, hexD, thickY, true);
  mb.addWallLoop(slotR, hexD, thickY, true);

  // Top face of main body at z = thickY EXCLUDING the two raised boss footprints (exact edge matching!)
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
  const vGuideSpinRatio = (kin.driveBeltPulleyR / kin.vGuideContactR) * (kin.bladeInnerR / kin.bladeR);

  // =========================================================================
  // 1. PRINTABLE: Fixed Under-Table Twin Pinch-Bearing Bridge (2x 624ZZ)
  //    Tilted radially by pl.tiltRad (~+12.6 deg) so the 624ZZ bearings point straight
  //    at the ring center and roll 100% tangent to the blade with ZERO axial friction!
  //    Slides cleanly into the matching angled top-rim saddle notches of 01_water_sump_base.stl
  //    while keeping its top, saddle ears, and bottom edge 100% world-horizontal!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const pl = kin.pinchLow;

    const xOuterL = kin.sumpLeftOuterX + 0.15;
    const xInnerL = kin.sumpInnerMinX + tol;
    const xInnerR = kin.sumpInnerMaxX - tol;
    const xOuterR = kin.sumpRightOuterX - 0.15;

    // Project world-horizontal planes onto the front face (z_local = 0) of the tilted bridge frame
    const yAtFront = (zWorld) => (zWorld - pl.originZ) / pl.cos;
    const yTop0 = yAtFront(kin.tableBottomZ - 0.15);
    const ySaddle0 = yAtFront(pl.saddleZ + 0.15);
    const yBot0 = yAtFront(pl.bottomZ);

    // Tilted FRONT_PROFILE maps x_local = -X_saw, y_local = tangent along blade, z_local = radial toward ring center!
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
  // 2. PRINTABLE (Optional): Height-Adjustable Tangent-Tracking Upper Blade Stabilizer
  //    - 15a_upper_stabilizer_clamp.stl (slides along tilted blade-tangent slot + traps foot T-head)
  //    - 15b_upper_stabilizer_foot.stl  (2x 624ZZ pinch bearings radially aligned to ring center!)
  //    - 15c_stabilizer_lock_knob.stl   (knurled M4 tool-free height lock thumbscrew)
  // =========================================================================
  if (kin.hasUpperStabilizer) {
    const ph = kin.pinchHigh;
    const armSpanS = ph.armSpanS; // Fixed printed arm span along the tilted blade tangent!
    const footHeadHalfZ = 11.5;
    const stemInnerX = kin.spineOuterX + 0.35;
    const stemOuterX = stemInnerX + kin.stabStemWidth;
    const tHeadOuterX = stemOuterX + 3.25;

    // 2a. Upper Stabilizer Foot (15b_upper_stabilizer_foot.stl)
    //     Built with local y = 0 at tilted bearing centerline so assemblyTransform tracks along the blade tangent!
    {
      const mb = new ManifoldMeshBuilder();
      const forkLeftX = ph.xLeft - 9.0; // Generous 3.7+ mm solid wall outboard of ±1.5 mm left centering slot!
      const forkBotZ = -7.3;
      const forkTopZ = +7.3;
      const headBotZ = armSpanS - footHeadHalfZ;
      const headTopZ = armSpanS + footHeadHalfZ;
      // Reinforced 45-deg structural knee gusset strictly clearing right pinch bearing AND spine P6 nose across full stroke!
      const rBossIdlerRef = Math.max(15.5, kin.idlerBeltPulleyR + 2.5, kin.idlerSocketR + 4.8);
      const spineP6NoseBotZ = Math.min(
        kin.p6.z - rBossIdlerRef,
        Math.max(ph.maxZ + forkTopZ + 2.2, Math.min(ph.slotMinZ, ph.slotMaxZ) - 6.0 - 4.0 - 4.0)
      );
      const cornerArmX = Math.max(ph.xRight + 6.4, stemInnerX - 13.5);
      const maxGussetRise = Math.max(0.0, (spineP6NoseBotZ - (ph.maxZ + forkTopZ)) - 1.2);
      const gussetRise = Math.min(10.5, maxGussetRise, Math.max(0.0, stemInnerX - cornerArmX));
      const effCornerArmX = gussetRise > 0.4 ? Math.max(cornerArmX, stemInnerX - gussetRise) : stemInnerX;

      // Outer L-profile + top T-head in (x_local = -X_saw, y_local = tangent coord along blade)
      const footPoly = ensureCCW2D([
        { x: -forkLeftX, y: forkBotZ },
        { x: -stemOuterX, y: forkBotZ },
        { x: -stemOuterX, y: headBotZ },
        { x: -tHeadOuterX, y: headBotZ },
        { x: -tHeadOuterX, y: headTopZ },
        { x: -stemInnerX, y: headTopZ },
        ...(gussetRise > 0.4
          ? [
              { x: -stemInnerX, y: forkTopZ + gussetRise },
              { x: -effCornerArmX, y: forkTopZ }
            ]
          : [
              { x: -stemInnerX, y: forkTopZ }
            ]),
        { x: -forkLeftX, y: forkTopZ }
      ]);

      buildPinchBearingBody(mb, footPoly, {
        thickY: ph.thickY,
        standoffY: ph.standoffY,
        hexD: 3.6, // Clears verified 3.0 mm M4 hex head cleanly!
        leftX: -ph.xLeft,
        rightX: -ph.xRight,
        bearingZ: 0,
        m4HoleR: kin.m4HoleR,
        m4HexAF: kin.m4BoltHexAF || kin.m4HexAF,
        bossR: kin.miniBearingSafeLandR,
        slotHalfTravel: 1.5
      });
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'upper_stabilizer_foot',
        name: `Adjustable Radially Aligned Upper Stabilizer Foot (2× 624ZZ, ${Math.abs(ph.tiltDeg).toFixed(1)}°)`,
        category: 'guides',
        filename: '15b_upper_stabilizer_foot.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', 'Cantilevered L-arm needs maximum glass-fiber flexural rigidity so the upper 624ZZ pinch bearings never flex under side-cutting loads.'),
        assemblyTransform: {
          position: [0, ph.originY, ph.originZ],
          rotation: [-Math.PI * 0.5 + ph.tiltRad, 0, Math.PI]
        },
        explodedOffset: [-42, -74, 24],
        printOrientationNote: `ABS-GF — Red (41200). Print flat on Z=0 (4 walls, 40% gyroid, front face down, raised bearing standoffs UP — ZERO supports!). Tilted ${Math.abs(ph.tiltDeg).toFixed(1)}° along the ring tangent so the 624ZZ pinch bearings track the blade curve cleanly.`
      }));
    }

    // 2b. Upper Stabilizer Clamp Block (15a_upper_stabilizer_clamp.stl)
    //     Prints flat on its +X outer backplate (w = 0..18.5 mm, ZERO overhangs, ZERO supports!)
    //     Traps 15b's T-head positively on all 6 axes and rides cleanly in cframe_drive_spine's tilted tangent slot!
    {
      const mb = new ManifoldMeshBuilder();
      const capT = 4.0;
      const shoulderDepth = kin.stabShoulderDepth; // 3.65 mm (+0.40 mm clearance over 3.25 mm T-head shoulder!)
      const stemDepth = kin.stabStemWidth + 0.5;   // Captures reinforced 9.2 mm vertical stem + clearance
      const keyDepth = 4.0;                        // Anti-rotation guide key sliding inside cframe_drive_spine's tilted slot!
      const w1 = capT;
      const w2 = w1 + shoulderDepth;
      const w3 = w2 + stemDepth;
      const w4 = w3 + keyDepth;
      const clampOuterX = kin.stabClampOuterX;     // w = w3 sits flush against spineOuterX!

      // Centered on the clamp bolt (u = 0, v = 0) in tilted SIDE_PROFILE_NEG frame:
      //   rotation = [PI/2 + tiltRad, -PI/2, 0] maps (-u) -> +R_hat (front->back), (+v) -> +T_hat (up along blade), (+w) -> -X_saw!
      const uFrontEar = +6.0;
      const uPockFront = -(ph.slotFrontOffset - tol);
      const uPockBack = -(ph.slotFrontOffset + ph.thickY + tol);
      const uBackWall = -(ph.slotFrontOffset + ph.thickY + 4.2);
      const vBot = -(footHeadHalfZ + 4.0);
      const vTop = +(footHeadHalfZ + 4.0);
      const vPockBot = -(footHeadHalfZ + tol);
      const vPockTop = +(footHeadHalfZ + tol);

      // Outer body with collinear split vertices at (uPockBack, vBot) and (uPockFront, vBot)
      // so Layer 1b can cleanly open the bottom stem exit with ZERO T-junctions!
      const outerClosed = ensureCCW2D([
        { x: uBackWall, y: vBot },
        { x: uPockBack, y: vBot },
        { x: uPockFront, y: vBot },
        { x: uFrontEar, y: vBot },
        { x: uFrontEar, y: vTop },
        { x: uBackWall, y: vTop }
      ]);

      // Open-bottom outer polygon for Layer 1b (stem exits downward through vBot..vPockBot,
      // with exact collinear split vertices at vPockBot matching pocketRect & stemExitRect!)
      const outerStemOpen = ensureCCW2D([
        { x: uBackWall, y: vBot },
        { x: uPockBack, y: vBot },
        { x: uPockBack, y: vPockBot },
        { x: uPockBack, y: vPockTop },
        { x: uPockFront, y: vPockTop },
        { x: uPockFront, y: vPockBot },
        { x: uPockFront, y: vBot },
        { x: uFrontEar, y: vBot },
        { x: uFrontEar, y: vTop },
        { x: uBackWall, y: vTop }
      ]);

      // T-head pocket hole inside Layer 1a (traps the 3.05 mm T-head shoulder on all 4 sides!)
      const pocketRect = ensureCCW2D([
        { x: uPockBack, y: vPockBot },
        { x: uPockFront, y: vPockBot },
        { x: uPockFront, y: vPockTop },
        { x: uPockBack, y: vPockTop }
      ]);

      // Exact opening rectangle removed at w = w2 (transition from pocketRect -> open-bottom stem channel)
      const stemExitRect = ensureCCW2D([
        { x: uPockBack, y: vBot },
        { x: uPockFront, y: vBot },
        { x: uPockFront, y: vPockBot },
        { x: uPockBack, y: vPockBot }
      ]);

      // Anti-rotation guide key on Layer 2 (w3..w4), centered on M4 bolt at (0, 0)
      const keyW = 7.4; // Slides smoothly inside 8.0 mm tilted slot in cframe_drive_spine!
      const keyH = 16.0; // Clean 16 mm anti-rotation key stays strictly inside stabGuideTrack across full 8..30 mm stroke!
      const keyPoly = makeRoundedRect2D(0, 0, keyW, keyH, 1.5, 4);
      const boltHole = makeCircle2D(0, 0, kin.m4HoleR, 24);

      // Layer 0 [0 .. w1]: Solid outer backplate
      mb.addTriangulatedZ(outerClosed, [boltHole], 0, false);
      mb.addWallLoop(outerClosed, 0, w1, false);
      mb.addWallLoop(boltHole, 0, w1, true);

      // Step at w1: T-head pocket opens (upward-facing pocket floor in +w!)
      mb.addTriangulatedZ(pocketRect, [], w1, true);

      // Layer 1a [w1 .. w2]: Closed 4-sided pocket capturing the T-head shoulder
      mb.addWallLoop(outerClosed, w1, w2, false);
      mb.addWallLoop(pocketRect, w1, w2, true);
      mb.addWallLoop(boltHole, w1, w2, true);

      // Step at w2: bottom stem exit opens (upward-facing ledge in +w — zero overhang!)
      mb.addTriangulatedZ(stemExitRect, [], w2, true);

      // Layer 1b [w2 .. w3]: Open-bottom channel allowing foot stem to exit downward along tangent
      mb.addWallLoop(outerStemOpen, w2, w3, false);
      mb.addWallLoop(boltHole, w2, w3, true);

      // Step at w3: steps inward from outerStemOpen down to anti-rotation guide key (upward-facing in +w!)
      mb.addTriangulatedZ(outerStemOpen, [keyPoly], w3, true);

      // Layer 2 [w3 .. w4]: Anti-rotation guide key + top cap
      mb.addWallLoop(keyPoly, w3, w4, false);
      mb.addWallLoop(boltHole, w3, w4, true);
      mb.addTriangulatedZ(keyPoly, [boltHole], w4, true);

      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'upper_stabilizer_clamp',
        name: 'Upper Stabilizer Tangent-Slide Clamp',
        category: 'guides',
        filename: '15a_upper_stabilizer_clamp.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth unfilled ABS slides smoothly inside the ABS-GF spine tangent track without fiber-on-fiber galling, and clamps the ABS-GF T-head rigidly.'),
        assemblyTransform: {
          position: [clampOuterX, ph.clampY, ph.clampZ],
          rotation: [Math.PI * 0.5 + ph.tiltRad, -Math.PI * 0.5, 0]
        },
        explodedOffset: [54, -22, 22],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (4 walls, outer clamp plate down, T-pocket and anti-rotation guide key UP — ZERO supports!). Slides smoothly in the ABS-GF spine track.'
      }));
    }

    // 2c. Press-On Fluted Stabilizer Lock Thumb-Knob for On-Hand M4×40 SHCS + 0.8 mm M4 Washer (15c_stabilizer_lock_knob.stl)
    //     Prints stem-down flat on Z=0 with a 45° outward grip flare & upward-facing dead-flat SHCS bearing floor
    //     (0° overhang, ZERO supports!). Scalloped Ø7.15 mm bore grips the knurled Ø7.0×4.2 mm M4 SHCS head while
    //     remaining open at top for a 3 mm hex key; bolt tip ends cleanly inside spineInnerX!
    {
      const mb = new ManifoldMeshBuilder();
      const washerH = kin.fasteners?.M4?.washerH || 0.8;
      const floorH = Math.max(2.0, kin.stabKnobFloorH || 4.2);
      const shcsRecessD = 5.4; // Encloses verified 4.2 mm tall M4 SHCS head cleanly with open top for 3 mm Allen key!
      const totalH = floorH + shcsRecessD;
      const stemR = 5.2;
      const outerR = 10.2;
      const fluteDepth = 1.2;
      const flutes = 14;
      const segs = flutes * 4;
      const zFlareBot = Math.min(2.0, floorH * 0.45);
      const zFlareTop = Math.min(totalH - 2.6, zFlareBot + (outerR - stemR)); // Exact <= 45° self-supporting flare!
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
      // 24-rib scalloped interference bore gripping the Ø7.0 mm knurled SHCS head without slipping!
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
        const pA = zb >= totalH - 1e-3 ? ringAtZ(za) : ringAtZ(za);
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
        name: `Press-On Fluted Stabilizer Lock Knob (M4×${Math.round(kin.stabLockBoltLen || 40)} SHCS)`,
        category: 'guides',
        filename: '15c_stabilizer_lock_knob.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PLA_TOUGH_YELLOW', 'High-visibility safety-yellow press-on thumb grip for on-hand M4×40 SHCS + 0.8 mm M4 flat washer; open top accepts a 3 mm hex key.'),
        assemblyTransform: {
          position: [clampOuterX + washerH, ph.clampY, ph.clampZ],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [86, -22, 22],
        printOrientationNote: `PLA Tough+ — Yellow (12401). Print stem-down flat on Z=0 (4 walls, ZERO supports — 45° grip flare!). Press an M4×${Math.round(kin.stabLockBoltLen || 40)} SHCS into the scalloped Ø7.15 mm top socket, add an M4 flat washer (0.8 mm) under the stem, and tighten into the spine nut track.`
      }));
    }
  }

  // =========================================================================
  // 2c. PRINTABLE: 4x Identical Thin Snap-On TPU 95A Pinch Bearing Cases/Tires (624ZZ!)
  //     Encases all 624ZZ lateral pinch bearings (14 Under-Table L/R + 15b Upper Stabilizer L/R) in a
  //     replaceable 1.00 mm Shore 95A elastomeric sleeve so ZERO bare steel ever touches the diamond blade!
  //     Snap-fit mouth faces the 14/15b plate (+0.33 mm air gap to plate, clears Ø5.86 mm inner-race boss);
  //     closed 0.48 mm rear TPU shelf shields the 624ZZ metal shield & clears the M4 Nyloc nut cleanly.
  // =========================================================================
  if (kin.pinchTire && kin.pinchTire.enabled) {
    const pt = kin.pinchTire;
    const sharedTireMesh = buildPinchTpuTireMesh(kin);
    const hasSnap = Boolean(pt.snapMetrics && pt.snapMetrics.active);
    const addPinchTirePair = (prefix, fileCodes, label, cfg, thickY, expBase) => {
      const startDist = thickY + cfg.standoffY; // Front face of 624ZZ
      const rearDist = startDist + kin.pinchBearingW + pt.floorH; // Outer rear face (local z = 0) of TPU tire!
      const yRear = cfg.originY + rearDist * cfg.cos;
      const zRear = cfg.originZ + rearDist * cfg.sin;
      const rotTire = [Math.PI * 0.5 + cfg.tiltRad, 0, 0]; // Local +Z points FORWARD toward 14/15b plate!
      const specs = [
        { side: 'l', code: fileCodes[0], tag: 'Left',  x: cfg.xLeft,  spin: -pinchSpinRatio, expX: -12 },
        { side: 'r', code: fileCodes[1], tag: 'Right', x: cfg.xRight, spin: +pinchSpinRatio, expX: +12 }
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
            position: [x, yRear, zRear],
            rotation: rotTire
          },
          explodedOffset: [expBase[0] + expX, expBase[1] + 18, expBase[2]],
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
      addPinchTirePair('high', ['15d', '15e'], 'Upper Stabilizer', kin.pinchHigh, kin.pinchHigh.thickY, [-42, -74, 24]);
    }
  }

  // =========================================================================
  // 3. PRINTABLE: Top-Drop-In 45-deg Beveled Zero-Clearance Worktable Throat Insert
  //    Drops in from ABOVE into 02_removable_worktable.stl's 45-deg beveled seat so
  //    downward glass cutting force & blade drag wedge it TIGHTER (never falls into sump!).
  //    Pre-flipped upside down on Z=0 so the top glass face prints mirror-smooth with ZERO supports!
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
    const zEnd = kin.tableThickness - 0.20; // 0.2 mm clear of under-table pinch bridge!

    // Print orientation: z=0 is glass work surface (tableTopZ), z=zEnd is underside (tableBottomZ+0.2)
    // Exact 8-vertex CCW top & lower contours for clean 45-deg support-free loft!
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

    // Bottom cap at z=0 (top glass face in assembled saw!)
    mb.addTriangulatedZ(topPoly, [], 0, false);
    // 45-deg beveled loft from topPoly (z=0) inward to lowerPoly (z=zBevel)
    for (let i = 0; i < topPoly.length; i++) {
      const nxt = (i + 1) % topPoly.length;
      const v00 = mb.addVertex(topPoly[i].x, topPoly[i].y, 0);
      const v01 = mb.addVertex(topPoly[nxt].x, topPoly[nxt].y, 0);
      const v11 = mb.addVertex(lowerPoly[nxt].x, lowerPoly[nxt].y, zBevel);
      const v10 = mb.addVertex(lowerPoly[i].x, lowerPoly[i].y, zBevel);
      mb.addQuadIdx(v00, v01, v11, v10);
    }
    // Straight lower skirt [zBevel .. zEnd] + top cap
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
  // 4. PRINTABLE: 4x Support-Free Plastic V-Groove Inner Guard Rollers (pressed over 624ZZ!)
  //    + 8x Precision Standoff Sleeves (G1 lower-front sump, G2 upper-rear arch, G3 upper-front arch, G4 lower-rear sump).
  //    Smooth inner U/V-groove floats at ~0.35 mm guard-rail gap around the diamond blade (adjustable via ±2 mm slots)
  //    with ZERO overhangs and ZERO supports (continuous belt containment is now handled by the curved U-channel rails!).
  // =========================================================================
  {
    const vExps = [
      [-28, -16, -22], // G1 lower-front sump
      [-28,  14,  24], // G2 upper-rear arch (+54 deg)
      [-28,  -8,  34], // G3 upper-front arch (+106 deg)
      [-28,  16, -22]  // G4 lower-rear sump (-52 deg)
    ];

    const pocketDepth = kin.vGuidePocketDepth;
    const snapMetrics = kin.vGuideSnapMetrics;
    const hasCompactSnap = Boolean(snapMetrics && snapMetrics.active);
    const grooveRootW = kin.vGuideGrooveRootW;
    const flangeThick = kin.vGuideFlangeThick;

    kin.vGuideStations.forEach((st, idx) => {
      const letter = String.fromCharCode(97 + idx);
      const exp = vExps[idx] || [-28, 0, 0];
      // 4a. Printable Support-Free Narrow 5.80 mm Angular 45° V-Groove Guard Roller over 624ZZ (4×13×5 mm)
      //     Fits strictly INSIDE the extended blade-covering arch U-channel (±3.30 mm) with 0.40 mm/side air gap!
      const rmb = new ManifoldMeshBuilder();
      addGroovedPulley(rmb, {
        outerR: st.rOut,
        grooveR: st.rRoot,
        width: st.width,
        flangeThick,
        grooveType: 'V-angular',
        grooveFlatWidth: grooveRootW,
        boreR: 4.1, // Ø8.2 mm clears M4 inner-race spacer so bolt clamps ONLY the 624ZZ inner race!
        bearingPocketR: kin.vGuideBearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: kin.vGuideSnapLip,
        snapLipProfile: snapMetrics,
        snapCollarH: kin.vGuideSnapCollarH,
        snapCollarR: kin.vGuideSnapCollarR,
        doubleBearingPocket: false,
        lipChamfer: 0.25,
        segments: 48
      });
      rmb.ensureOutwardWinding();
      rmb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: `vguide_roller_${idx + 1}`,
        name: `${st.name} (Ø${(st.rRoot * 2).toFixed(1)} mm Groove / Ø${(st.rOut * 2).toFixed(1)} mm OD, ${st.width.toFixed(1)} mm Narrow 45° V${hasCompactSnap ? ', Snap-Fit' : ''})`,
        category: 'guides',
        filename: `17${letter}_vguide_roller_g${idx + 1}.stl`,
        mesh: rmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('TPU_95A_RED', 'Narrow 5.8 mm elastomeric Shore 95A roller spins freely inside the extended blade-covering arch channel (0.40 mm/side air gap, zero arch rub!) with a crisp 45° angular V-groove and raised +X deep TPU snap-fit collar that locks the 624ZZ bearing tight.'),
        assemblyTransform: {
          position: [-st.width * 0.5, st.rollerY, st.rollerZ],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: exp,
        animation: {
          axis: 'z',
          pivot: [0, 0, st.width * 0.5],
          speedMultiplier: +vGuideSpinRatio // Inside the ring -> spins SAME direction as blade!
        },
        printOrientationNote: hasCompactSnap
          ? `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, bearing pocket & raised snap collar UP — ZERO supports, exact 45° angular V-groove!). Narrow ${st.width.toFixed(1)} mm rim clears the arch channel cleanly while the raised +X collar delivers a full ${snapMetrics.lip.toFixed(2)} mm radial TPU snap lip (Ø${(snapMetrics.lipR * 2).toFixed(2)} mm throat over Ø${(kin.vGuideBearingPocketR * 2).toFixed(2)} mm snug TPU seat) — firm thumb-press one 624ZZ (4×13×5 mm) until it pops home.`
          : `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, bearing pocket UP — ZERO supports, exact 45° angular V-groove!). Narrow ${st.width.toFixed(1)} mm width clears the 6.6 mm arch channel by 0.40 mm/side; press one 624ZZ (4×13×5 mm) bearing into the +X pocket.`
      }));

      // 4b & 4c. Symmetric Interchangeable Wide-Flange V-Guide Standoff Sleeves (all 8 identical!)
      //          Because the 624ZZ bearing sits dead-center on X = 0 inside the narrow V-roller, right (18a–d)
      //          and left (18e–h) sleeves have the EXACT same length — zero left/right mix-ups!
      //          Maximized wide base flange (Ø16.5 mm at defaults) completely spans & seals the 4.4 × 8.4 mm
      //          radial slots while staying strictly clear of 19a–19d arches and flush inside frozen 03/03b!
      const vs = kin.vGuideSleeve;
      const bearingRightX = st.width * 0.5 - kin.vGuideBearingRightOffset;
      const bearingLeftX = bearingRightX - kin.vGuideBearingW;
      const spacerLenR = Math.max(1.8, kin.spineInnerX - bearingRightX - 0.10);
      const xBridgeFace = kin.leftBridgeInnerX + 0.05;
      const spacerLenL = Math.max(1.8, bearingLeftX - xBridgeFace - 0.05);
      const spacerLen = vs ? vs.len : Math.min(spacerLenR, spacerLenL);
      const innerR = kin.m4HoleR;
      const rBarrel = vs ? vs.rBarrel : kin.miniBearingSafeLandR; // Verified Ø5.86 mm <= Ø6.10 mm 624ZZ inner race land (zero shield rub!)
      const flangeH = vs ? vs.flangeH : 1.80;
      const bevelH = vs ? vs.bevelH : 1.40;
      const rFlange = vs ? vs.rFlange : 8.25;

      const buildVGuideSleeveMesh = (len) => {
        const sm = new ManifoldMeshBuilder();
        const rGussetBase = Math.min(rFlange - 0.25, rBarrel + bevelH);
        if (rFlange > rBarrel + 0.35 && flangeH + bevelH < len - 0.5) {
          const prof = [
            { r: innerR, z: 0 },
            { r: rFlange - 0.25, z: 0 },
            { r: rFlange, z: 0.25 }
          ];
          if (rGussetBase < rFlange - 0.30) {
            prof.push(
              { r: rFlange, z: Math.max(0.45, flangeH - 0.25) },
              { r: rFlange - 0.25, z: flangeH },
              { r: rGussetBase, z: flangeH },
              { r: rBarrel, z: flangeH + bevelH }
            );
          } else {
            prof.push(
              { r: rFlange, z: flangeH },
              { r: rBarrel, z: flangeH + Math.min(bevelH, rFlange - rBarrel) }
            );
          }
          prof.push(
            { r: rBarrel, z: len - 0.2 },
            { r: rBarrel - 0.2, z: len },
            { r: innerR, z: len }
          );
          addRevolveProfile(sm, prof, { segments: 44, closedLoop: true });
        } else {
          addTube(sm, 0, 0, 0, len, rBarrel, innerR, 28, 0.25, 0.15);
        }
        sm.ensureOutwardWinding();
        sm.shiftToBedOrigin(true);
        return sm;
      };

      const smb = buildVGuideSleeveMesh(spacerLen);
      parts.push(createPart({
        id: `vguide_spacer_${idx + 1}`,
        name: `Symmetric Wide-Flange V-Guide Sleeve (G${idx + 1} Right, ${spacerLen.toFixed(1)} mm)`,
        category: 'guides',
        filename: `18${letter}_vguide_spacer_g${idx + 1}.stl`,
        mesh: smb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Rigid zero-creep wide-flange sleeve spans the 4.4 mm radial slot squarely and passes cleanly past the TPU snap lip onto the 624ZZ inner race.', { alt: true }),
        assemblyTransform: {
          position: [kin.spineInnerX - 0.05, st.rollerY, st.rollerZ],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.4, exp[1], exp[2]],
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, wide Ø${(rFlange * 2).toFixed(1)} mm flange down — ZERO supports!). All 8 V-guide sleeves (18a–18h) are 100% identical & interchangeable.`
      }));

      const leftLetter = String.fromCharCode(97 + kin.vGuideStations.length + idx); // e, f, g, h
      const lmb = buildVGuideSleeveMesh(spacerLen);
      parts.push(createPart({
        id: `vguide_left_spacer_${idx + 1}`,
        name: `Symmetric Wide-Flange V-Guide Sleeve (G${idx + 1} Left, ${spacerLen.toFixed(1)} mm)`,
        category: 'guides',
        filename: `18${leftLetter}_vguide_left_spacer_g${idx + 1}.stl`,
        mesh: lmb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Rigid zero-creep wide-flange sleeve spans the 4.4 mm left-bridge radial slot squarely in double shear.', { alt: true }),
        assemblyTransform: {
          position: [xBridgeFace, st.rollerY, st.rollerZ],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 20, exp[1], exp[2]],
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (100% walls, wide Ø${(rFlange * 2).toFixed(1)} mm flange down — ZERO supports!). Identical & interchangeable with 18a–18d.`
      }));
    });
  }

  // =========================================================================
  // 4a-ii. PRINTABLE: 4x Adjustable Double-Shear 623ZZ (3x10x4 mm) Inner-Rim Keeper Rollers (K1–K4)
  //        Mounted directly inside 19a–19d's ±1.50 mm radial M3 slots (ZERO holes in frozen 03/03b!),
  //        bracketing P4 (+8°) tightly at -15.8° & +27.5°, splitting the lower sump (-90°), and
  //        guiding the blade dead-center into P6 (+132.5°)!
  // =========================================================================
  if (kin.bladeKeepers && kin.bladeKeepers.enabled && kin.bladeKeepers.stations.length > 0) {
    const bk = kin.bladeKeepers;
    const kSpinRatio = (kin.driveBeltPulleyR / bk.rContact) * (kin.bladeInnerR / kin.bladeR);
    const hasKSnap = Boolean(bk.snapMetrics && bk.snapMetrics.active);

    // Build shared 100% support-free TPU 95A 45° angular V-groove roller mesh over on-hand 623ZZ (3×10×4 mm)
    const buildKeeperRollerMesh = () => {
      const rmb = new ManifoldMeshBuilder();
      addGroovedPulley(rmb, {
        outerR: bk.outR,
        grooveR: bk.rootR,
        width: bk.width,
        flangeThick: bk.flangeThick,
        grooveType: 'V-angular',
        grooveFlatWidth: bk.grooveRootW,
        boreR: 4.05, // Ø8.10 mm clears stepped Ø4.70 mm M3 inner-race nose by +1.70 mm/side while leaving 1.0 mm 623ZZ outer-race shelf!
        bearingPocketR: bk.bearingPocketR,
        bearingPocketDepth: bk.pocketDepth,
        bearingSnapLip: kin.vGuideSnapLip,
        snapLipProfile: bk.snapMetrics,
        snapCollarH: bk.snapCollarH,
        snapCollarR: bk.snapCollarR,
        doubleBearingPocket: false,
        lipChamfer: 0.22,
        segments: 44
      });
      rmb.ensureOutwardWinding();
      rmb.shiftToBedOrigin(true);
      return rmb;
    };

    const kExps = [
      [-26,   0, -30], // K1 bottom sump (-90°)
      [-26,  24,  -8], // K2 lower-rear P4-bracket (-15.8°)
      [-26,  24,  12], // K3 upper-rear P4-bracket (+27.5°)
      [-26, -18,  26]  // K4 upper-front P6-lead (+132.5°)
    ];
    const sharedKMesh = buildKeeperRollerMesh();

    bk.stations.forEach((st, idx) => {
      const code = String.fromCharCode(101 + idx); // e, f, g, h -> 17e..17h
      const exp = kExps[idx] || [-26, 0, 0];
      parts.push(createPart({
        id: `keeper_roller_${idx + 1}`,
        name: `${st.name} (Ø${(bk.rootR * 2).toFixed(1)} mm Groove / Ø${(bk.outR * 2).toFixed(1)} mm OD, ${bk.width.toFixed(1)} mm Narrow 45° V${hasKSnap ? ', Snap-Fit' : ''})`,
        category: 'guides',
        filename: `17${code}_keeper_roller_${st.id}.stl`,
        mesh: sharedKMesh,
        printable: true,
        qty: 1,
        ...partFilamentSpec('TPU_95A_RED', 'Compact 5.2 mm Shore 95A TPU V-groove roller over on-hand 623ZZ (3×10×4 mm) bearing mounts directly inside 19a–19d’s ±1.5 mm radial M3 slots (zero C-frame mods!) to press the diamond blade gently into the belt groove across P4, the sump bottom, and P6.'),
        assemblyTransform: {
          position: [-bk.width * 0.5, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: exp,
        animation: {
          axis: 'z',
          pivot: [0, 0, bk.width * 0.5],
          speedMultiplier: +kSpinRatio
        },
        printOrientationNote: `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, bearing pocket UP — ZERO supports, exact 45° angular V-groove!). All ${bk.stations.length} arch keeper rollers (17e–17${String.fromCharCode(100 + bk.stations.length)}) are 100% identical; snap one on-hand 623ZZ (3×10×4 mm) bearing into each roller and mount inside 19a–19d with two 18i stepped M3 sleeves on an M3×${bk.m3BoltLen} Hex bolt + sub-flush M3 nut.`
      }));

      // Twin symmetric wide-flange stepped M3 inner-race sleeves (all 8 identical & interchangeable!)
      // Wide Ø6.8 mm base flange (0.55 mm thick, strictly outside the 5.20 mm roller width!) spans squarely
      // across the 3.40 mm radial M3 slot while stepping at <=45° to Ø4.70 mm (<= Ø5.0 mm 623ZZ inner-race land!),
      // sliding smoothly WITH the M3 bolt across the entire ±1.50 mm slot with zero interference!
      const kSleeveLen = Number((bk.archBeltHalfX - bk.bearingW * 0.5 - 0.05).toFixed(3)); // 1.200 mm!
      const rKInner = kin.m3HoleR;   // 1.70 mm
      const rKBarrel = bk.safeLandR; // 2.35 mm (Ø4.70 mm <= Ø5.00 mm 623ZZ inner-race land!)
      const kFlangeH = 0.50;         // Stays strictly inside X = ±2.75..±3.25 (+0.15 mm clear of ±2.60 roller face!)
      const kBevelH = 0.50;          // Exact 45.0° self-supporting step down to rKBarrel (0° overhang!)
      const rKFlange = Number(Math.min(3.40, rKBarrel + kBevelH + 0.50).toFixed(2)); // Ø6.70 mm base spans 3.40 mm M3 slot!
      const buildKeeperSleeveMesh = () => {
        const sm = new ManifoldMeshBuilder();
        addRevolveProfile(sm, [
          { r: rKInner, z: 0 },
          { r: rKFlange - 0.15, z: 0 },
          { r: rKFlange, z: 0.15 },
          { r: rKFlange, z: kFlangeH },
          { r: rKBarrel, z: kFlangeH + kBevelH },
          { r: rKBarrel, z: kSleeveLen - 0.12 },
          { r: rKBarrel - 0.12, z: kSleeveLen },
          { r: rKInner, z: kSleeveLen }
        ], { segments: 32, closedLoop: true });
        sm.ensureOutwardWinding();
        sm.shiftToBedOrigin(true);
        return sm;
      };
      const kSleeveMesh = buildKeeperSleeveMesh();
      const rightLet = String.fromCharCode(105 + idx); // i, j, k, l
      const leftLet = String.fromCharCode(105 + bk.stations.length + idx); // m, n, o, p

      parts.push(createPart({
        id: `keeper_spacer_right_${idx + 1}`,
        name: `Symmetric Wide-Flange M3 Keeper Sleeve (${st.id.toUpperCase()} Right, ${kSleeveLen.toFixed(2)} mm)`,
        category: 'guides',
        filename: `18${rightLet}_keeper_sleeve_${st.id}_r.stl`,
        mesh: kSleeveMesh,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero-creep stepped M3 inner-race sleeve spans squarely across 19a/19c’s radial slot and contacts ONLY the 623ZZ inner race across the full ±1.50 mm adjustment stroke.', { alt: true }),
        assemblyTransform: {
          position: [bk.archBeltHalfX, st.y, st.z],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] * 0.4, exp[1], exp[2]],
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 100% walls, wide Ø${(rKFlange * 2).toFixed(1)} mm flange down — ZERO supports!). All ${bk.stations.length * 2} M3 keeper sleeves (18i–18${String.fromCharCode(104 + bk.stations.length * 2)}) are 100% identical & interchangeable.`
      }));

      parts.push(createPart({
        id: `keeper_spacer_left_${idx + 1}`,
        name: `Symmetric Wide-Flange M3 Keeper Sleeve (${st.id.toUpperCase()} Left, ${kSleeveLen.toFixed(2)} mm)`,
        category: 'guides',
        filename: `18${leftLet}_keeper_sleeve_${st.id}_l.stl`,
        mesh: kSleeveMesh,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero-creep stepped M3 inner-race sleeve spans squarely across 19b/19d’s radial slot in double shear.', { alt: true }),
        assemblyTransform: {
          position: [-bk.archBeltHalfX - 0.02, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [exp[0] - 18, exp[1], exp[2]],
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 100% walls, wide Ø${(rKFlange * 2).toFixed(1)} mm flange down — ZERO supports!). Identical & interchangeable with 18i–18l.`
      }));
    });
  }

  // =========================================================================
  // 4b. PRINTABLE: Dual Stepped T-Slot Blade-Corralling Belt Guide Arches (19a–19d)
  //     2-piece support-free ABS Black sandwich (Main L-Channel + Left Cheek Cap) spanning
  //     Lower Sump (-156.5° -> +7.4° across P1 & P4!) and Upper Arch (+8.6° -> +158.5° across P4 & P6!):
  //       1. Outer belt channel (±3.25 mm = 6.50 mm wide, 0.22 mm behind belt back) tracks the 6.0 mm GT2 belt.
  //       2. Integral stepped blade-keeper cheeks narrow inside the belt tooth tips (R = 69.5..71.85 mm) to a
  //          2.51 mm (±1.255 mm) blade corridor — geometrically preventing the 1.83 mm blade from climbing onto
  //          the 0.75 mm belt teeth — with clean angular scallops around all 8 V-rollers (G1–G4 & K1–K4)!
  //       3. Continuous pulley-gap bridges extend right across P1, P4, and P6 (R = 68.6..71.5 mm, +0.38 mm clear
  //          of symmetric 90° pulley flanges across ALL X!) for 316° unbroken lateral blade containment!
  //       4. Integral ±1.50 mm radial M3 slots with sub-flush hex pockets & Ø4.70 mm integral 623ZZ inner-race
  //          bosses hold K1–K4 double-shear inside 19a–19d BEFORE lowering frozen 03b (zero C-frame mods!).
  // =========================================================================
  {
    const rails = kin.beltGuideRails;
    const rk = kin.railSpineKeys;
    const bk = kin.bladeKeepers;
    const xSpinePad = kin.spineInnerX - 0.10;
    const xBridgePad = kin.leftBridgeInnerX + 0.10;
    const slotHalfX = (bk && bk.enabled) ? bk.archBeltHalfX : rails.slotHalfX;
    // Slight 0.04 mm parting clearance at X = -slotHalfX so Main L-Rail and Left Cap clamp cleanly with zero bind
    const mainCheekT = Math.max(1.8, xSpinePad - slotHalfX);
    const mainSlotW = Math.max(4.0, (slotHalfX * 2) - 0.02);
    const mainTotalW = mainCheekT + mainSlotW;
    const capCheekT = Math.max(1.8, (-slotHalfX - 0.02) - xBridgePad);
    // Continuous curved step-lap tongue-and-groove interlock between Main L-Channel (19a/19c) and Left Cheek Cap (19b/19d)!
    const lapDepth = Math.min(1.8, Math.max(0, capCheekT - 1.7));
    const tongueH = Math.max(0, lapDepth - 0.25);
    const hasLap = tongueH >= 0.6;
    const useSteppedArches = Boolean(bk && bk.enabled);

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

    // Helper: builds a 2-stage zero-support sequential bridge for an elongated radial stadium slot
    // (Stage 1 narrows width to straight parallel chords; Stage 2 shortens ends to a strictly-nested rectangle!)
    const makeRadialSlotSeqPolys = (st, rSlotIn, rSlotOut, outerW, innerW) => {
      const rOuter = outerW * 0.5;
      const rInner = innerW * 0.5;
      const rSlot = rOuter - 0.05;
      const hw1 = rInner + 0.08; // Strictly inside outerW/2
      const hw2 = rInner + 0.04; // Strictly nested 0.04 mm inside hw1 (zero shared boundary!)
      const halfEnd = rInner + 0.04;
      const aHalf = Math.asin(Math.min(0.95, hw1 / Math.max(1e-4, rSlot)));
      const ux = st.ux, uz = st.uz;
      const vx = -uz, vz = ux;
      const cz = kin.bladeCenterZ;
      const toW = (r, t) => ({ x: r * ux + t * vx, y: cz + r * uz + t * vz });

      // Stage-1 parallel-chord bridge (stretches full radial slot length between the two outer semicircles!)
      const st1 = [];
      const arcSteps = 4;
      for (let i = 0; i <= arcSteps; i++) {
        const a = -aHalf + (i / arcSteps) * (2 * aHalf);
        st1.push(toW(rSlotOut + Math.cos(a) * rSlot, Math.sin(a) * rSlot));
      }
      for (let i = 0; i <= arcSteps; i++) {
        const a = (Math.PI - aHalf) + (i / arcSteps) * (2 * aHalf);
        st1.push(toW(rSlotIn + Math.cos(a) * rSlot, Math.sin(a) * rSlot));
      }
      // Stage-2 straight-ended rectangle strictly inside st1 and strictly enclosing final rounded M3 slot!
      const st2 = [
        toW(rSlotIn - halfEnd, -hw2),
        toW(rSlotOut + halfEnd, -hw2),
        toW(rSlotOut + halfEnd, +hw2),
        toW(rSlotIn - halfEnd, +hw2)
      ];
      return { stage1: ensureCCW2D(st1), stage2: ensureCCW2D(st2) };
    };

    const buildBeltGuideRailSection = (section, mainCode, capCode, expMain, expCap) => {
      const a0 = section.aStart;
      const a1 = section.aEnd;
      const isLower = section.id === 'lower';
      const rIn = useSteppedArches ? bk.archLipInnerR : rails.innerR;
      const rSeat = rails.archSeatR || rails.seatR;
      const rOut = rails.outerR;
      const rTongueIn = rails.seatR + 0.95; // Keeps step-lap rabbet cleanly clear of Ø12.0 mm M4 socket pockets!
      const rCapStepOut = Math.max(rSeat + 0.55, rTongueIn - tol);
      const lugR = rails.lugOuterR;
      const cz = kin.bladeCenterZ;
      const mr = rails.m4Recess;
      const sortedM4Bolts = [...section.bolts].sort((a, b) => a.theta - b.theta);
      const lugHalfAng = Math.asin(Math.min(0.45, (lugR + 1.4) / rOut));

      // Pulley-gap bridge span extending beyond [a0 .. a1] across P1/P4 (Lower) and P4/P6 (Upper)!
      const aBridgeStart = useSteppedArches ? (isLower ? bk.p1BridgeEndRad : bk.p4UpperStartRad) : a0;
      const aBridgeEnd = useSteppedArches ? (isLower ? bk.p4LowerEndRad : bk.p6BridgeEndRad) : a1;
      const hasStartBridge = useSteppedArches && (a0 - aBridgeStart > 0.03);
      const hasEndBridge = useSteppedArches && (aBridgeEnd - a1 > 0.03);

      // Keeper roller stations (623ZZ, K1–K4) hosted inside this arch section
      const secKeepers = useSteppedArches
        ? bk.stations.filter(st => st.arch === section.id).sort((a, b) => a.theta - b.theta)
        : [];
      const kLugR = useSteppedArches ? bk.lugR : 6.5;
      const kSlotHalf = useSteppedArches ? bk.slotHalfTravel : 1.5;
      const kEarHalfAng = Math.asin(Math.min(0.35, kLugR / Math.max(20, rIn)));

      // Filter optional slurry-escape flush windows so every window stays strictly clear of all M4 bolt lugs & rail ends
      const rawWins = [...(section.flushWindows || [])].sort((a, b) => a.a0 - b.a0);
      const flushWins = rawWins.filter(w => {
        if (w.a0 <= a0 + 0.04 || w.a1 >= a1 - 0.04 || w.a1 - w.a0 < 0.04) return false;
        for (const b of sortedM4Bolts) {
          if (w.a1 > b.theta - lugHalfAng - 0.025 && w.a0 < b.theta + lugHalfAng + 0.025) return false;
        }
        return true;
      });

      const sampleArcFwd = (startA, endA, rad) => {
        const steps = Math.max(2, Math.ceil(((endA - startA) * 180 / Math.PI) / 4.0));
        const arr = [];
        for (let i = 0; i <= steps; i++) {
          const a = startA + (i / steps) * (endA - startA);
          arr.push({ x: Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
        }
        return arr;
      };

      const sampleArcRev = (segA, segB, rad) => {
        const segs = Math.max(2, Math.ceil(((segB - segA) * 180 / Math.PI) / 3.5));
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

      // Helper: emits CCW outer contour slice across [segA .. segB] (with or without the R=7.50 mm M4 lug ears!)
      const buildOuterSlice = (segA, segB, includeLugs = true) => {
        const pts = [];
        const earCaps = [];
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
        const localBolts = sortedM4Bolts.filter(b => b.theta > segA + 0.004 && b.theta < segB - 0.004);
        localBolts.forEach(b => {
          const bStart = Math.max(curA + 0.004, b.theta - lugHalfAng);
          const bEnd = Math.min(segB - 0.004, b.theta + lugHalfAng);
          lugIntervals.push({ bolt: b, bStart, bEnd });
          pushArc(curA, bStart);
          if (includeLugs) {
            const lugArc = buildLugCapArc(b, 12);
            const ptStart = { x: Math.cos(bStart) * rOut, y: cz + Math.sin(bStart) * rOut };
            const ptEnd = { x: Math.cos(bEnd) * rOut, y: cz + Math.sin(bEnd) * rOut };
            lugArc.forEach(p => pts.push(p));
            pts.push(ptEnd);
            // Exact vertex-matched crescent cap for stepping the M4 lug flat at wMainM4Top on 19a/19c!
            const baseArcRev = sampleArcFwd(bStart, bEnd, rOut).reverse();
            const capPoly = ensureCCW2D([ptStart, ...lugArc, ptEnd, ...baseArcRev.slice(1, -1)]);
            earCaps.push({ bolt: b, capPoly, hole: makeCircle2D(b.y, b.z, kin.m4HoleR, 24) });
          } else {
            pushArc(bStart, bEnd);
          }
          curA = bEnd;
        });
        pushArc(curA, segB);
        return { pts, earCaps, lugIntervals };
      };

      // Build ordered solid backing spans interleaved with slurry-flush windows (exact shared boundary vertices!)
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
        const builtWithLugs = buildOuterSlice(sp.a0, sp.a1, true);
        const segOuter = builtWithLugs.pts;
        const segM4EarCaps = builtWithLugs.earCaps;
        const segOuterNoLugs = segM4EarCaps.length > 0 ? buildOuterSlice(sp.a0, sp.a1, false).pts : segOuter;
        appendDedup(outerPts, segOuter);
        let winOuter = null;
        if (sp.winAfter) {
          winOuter = buildOuterSlice(sp.winAfter.a0, sp.winAfter.a1, true).pts;
          appendDedup(outerPts, winOuter);
        }
        const segSeatRev = sampleArcRev(sp.a0, sp.a1, rSeat);
        const segM4Holes = segM4EarCaps.map(e => e.hole);
        const backingPoly = ensureCCW2D([...segOuter, ...segSeatRev]);
        const backingPolyNoLugs = ensureCCW2D([...segOuterNoLugs, ...segSeatRev]);

        // Disjoint curved step-lap tongue islands between M4 lugs (inset 0.06 mm from rOut -> zero shared-boundary degeneracy!)
        const tonguePolys = [];
        if (hasLap) {
          let tCur = sp.a0 + tongueEndInset;
          const cuts = builtWithLugs.lugIntervals.map(iv => [iv.bStart - tongueAngPad, iv.bEnd + tongueAngPad]);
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
          segM4Holes, segM4EarCaps,
          backingPoly, backingPolyNoLugs, tonguePolys
        };
      });

      // 2. Build full-arc inner boundary (walking REV aBridgeEnd -> aBridgeStart) with rounded inward U-ears for K1–K4
      //    plus clean P1/P4/P6 pulley-gap bridge outer arcs (strictly clear of symmetric 90° pulley flanges across ALL X!)
      const startBridgeOuter = hasStartBridge ? sampleArcFwd(aBridgeStart, a0, bk.pBridgeOuterR) : [];
      const endBridgeOuter = hasEndBridge ? sampleArcFwd(a1, aBridgeEnd, bk.pBridgeOuterR) : [];

      const innerArcRev = [];
      if (hasEndBridge) {
        appendDedup(innerArcRev, sampleArcRev(a1, aBridgeEnd, bk.pBridgeInnerR));
      }
      // Main arch inner arc [a1 -> a0] with smooth rounded inward U-ears centered on each K station!
      {
        const keepersDesc = [...secKeepers].sort((a, b) => b.theta - a.theta);
        let curA = a1;
        for (const kst of keepersDesc) {
          const aHigh = Math.min(curA - 0.004, kst.theta + kEarHalfAng);
          const aLow = Math.max(a0 + 0.004, kst.theta - kEarHalfAng);
          if (curA > aHigh + 1e-4) {
            appendDedup(innerArcRev, sampleArcRev(aHigh, curA, rIn));
          }
          // Rounded U-ear around inner slot end (r = kOrbitR - kSlotHalf, radius = kLugR)
          const rInEnd = kst.rOrbit - kSlotHalf;
          const cyEar = rInEnd * kst.ux;
          const czEar = cz + rInEnd * kst.uz;
          const earSegs = 12;
          for (let i = 0; i <= earSegs; i++) {
            const ca = (kst.theta + Math.PI * 0.5) + (i / earSegs) * Math.PI;
            appendDedup(innerArcRev, [{ x: cyEar + Math.cos(ca) * kLugR, y: czEar + Math.sin(ca) * kLugR }]);
          }
          appendDedup(innerArcRev, [{ x: Math.cos(aLow) * rIn, y: cz + Math.sin(aLow) * rIn }]);
          curA = aLow;
        }
        if (curA > a0 + 1e-4) {
          appendDedup(innerArcRev, sampleArcRev(a0, curA, rIn));
        }
      }
      if (hasStartBridge) {
        appendDedup(innerArcRev, sampleArcRev(aBridgeStart, a0, bk.pBridgeInnerR));
      }

      const ptSeatEnd = { x: Math.cos(a1) * rSeat, y: cz + Math.sin(a1) * rSeat };
      const ptSeatStart = { x: Math.cos(a0) * rSeat, y: cz + Math.sin(a0) * rSeat };
      const ptCapEnd = { x: Math.cos(a1) * rCapStepOut, y: cz + Math.sin(a1) * rCapStepOut };
      const ptCapStart = { x: Math.cos(a0) * rCapStepOut, y: cz + Math.sin(a0) * rCapStepOut };

      // Main rail cheek contour (matches segBuilt[*].backingPoly vertex-for-vertex along exposedTopFwd!)
      const cheekMainPts = [];
      appendDedup(cheekMainPts, outerPts);
      appendDedup(cheekMainPts, [ptSeatEnd]);
      appendDedup(cheekMainPts, endBridgeOuter);
      appendDedup(cheekMainPts, innerArcRev);
      appendDedup(cheekMainPts, startBridgeOuter);
      appendDedup(cheekMainPts, [ptSeatStart]);
      const cheekPolyMain = ensureCCW2D(cheekMainPts);

      const exposedTopFwd = [];
      segBuilt.forEach(sb => {
        appendDedup(exposedTopFwd, sb.segSeatRev.slice().reverse());
        if (sb.winOuter) {
          appendDedup(exposedTopFwd, sb.winOuter);
        }
      });
      const cheekStepPts = [];
      appendDedup(cheekStepPts, exposedTopFwd);
      appendDedup(cheekStepPts, endBridgeOuter);
      appendDedup(cheekStepPts, innerArcRev);
      appendDedup(cheekStepPts, startBridgeOuter);
      const cheekStepPoly = ensureCCW2D(cheekStepPts);

      // Left cap full-arc outer contour with exact vertex-matched rabbet floor segments between M4 lugs!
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
          if (hasLap) {
            capRabbetPolys.push(ensureCCW2D([...outArc, ...stepArc.slice().reverse()]));
          }
        };
        sortedM4Bolts.forEach(b => {
          const bStart = Math.max(curA + 0.004, b.theta - lugHalfAng);
          const bEnd = Math.min(a1 - 0.004, b.theta + lugHalfAng);
          pushRabbetSpan(curA, bStart);
          const ptOutStart = { x: Math.cos(bStart) * rOut, y: cz + Math.sin(bStart) * rOut };
          const ptOutEnd = { x: Math.cos(bEnd) * rOut, y: cz + Math.sin(bEnd) * rOut };
          const lugArc = buildLugCapArc(b, 12);
          appendDedup(capOuterFull, [ptOutStart, ...lugArc, ptOutEnd]);
          // Upper cap stays FULL R=7.50 mm around each M4 lug so the Ø12.0 mm socket cup has 1.45+ mm solid walls!
          appendDedup(capUpperOuter, [ptOutStart, ...lugArc, ptOutEnd]);
          curA = bEnd;
        });
        pushRabbetSpan(curA, a1);
      }

      const cheekCapPts = [];
      appendDedup(cheekCapPts, capOuterFull);
      appendDedup(cheekCapPts, [hasLap ? ptCapEnd : ptSeatEnd]);
      appendDedup(cheekCapPts, endBridgeOuter);
      appendDedup(cheekCapPts, innerArcRev);
      appendDedup(cheekCapPts, startBridgeOuter);
      appendDedup(cheekCapPts, [hasLap ? ptCapStart : ptSeatStart]);
      const cheekPolyCap = ensureCCW2D(cheekCapPts);

      const capUpperPts = [];
      appendDedup(capUpperPts, capUpperOuter);
      appendDedup(capUpperPts, endBridgeOuter);
      appendDedup(capUpperPts, innerArcRev);
      appendDedup(capUpperPts, startBridgeOuter);
      const capUpperPoly = ensureCCW2D(capUpperPts);

      // 3. Build disjoint Stepped Blade-Keeper Lip Polygons (0° overhang upward islands on BOTH 19a/19c & 19b/19d!)
      //    Covers the full [aBridgeStart .. aBridgeEnd] span MINUS clean angular scallop cutouts around ALL
      //    8 inner-rim TPU V-groove rollers (G1–G4 & K1–K4) so every roller spins freely inside the 6.50 mm channel!
      const bladeLipSpecs = []; // { basePoly, topPoly } for 45° chamfered top inner edge!
      const lipHeightMain = useSteppedArches ? Math.max(0.8, (slotHalfX - bk.archBladeHalfX)) : 0; // 1.995 mm -> X = ±1.255 mm!
      const lipHeightCap = useSteppedArches ? Math.max(0.8, ((slotHalfX + 0.02) - bk.archBladeHalfX)) : 0; // symmetric at X = -1.255 mm!
      const lipChamf = 0.35;
      if (useSteppedArches && lipHeightMain >= 0.8) {
        // Compute angular exclusion intervals for every G roller & K roller near this arch
        const exclusions = [];
        kin.vGuideStations.forEach(g => {
          const halfA = Math.asin(Math.min(0.45, (g.rOut + 1.25) / Math.max(20, g.rRollerOrbit)));
          exclusions.push([g.theta - halfA, g.theta + halfA]);
        });
        secKeepers.forEach(kst => {
          const halfA = Math.asin(Math.min(0.35, (bk.outR + 1.25) / Math.max(20, kst.rOrbit)));
          exclusions.push([kst.theta - halfA, kst.theta + halfA]);
        });
        exclusions.sort((a, b) => a[0] - b[0]);

        // Subtract exclusions from each zone independently so radial bounds stay strictly inset inside cheekStepPoly!
        const zones = [];
        if (hasStartBridge) {
          zones.push({ z0: aBridgeStart + 0.008, z1: a0 - 0.006, rMin: bk.pBridgeInnerR + 0.12, rMax: bk.pBridgeOuterR - 0.10 });
        }
        zones.push({ z0: a0 + 0.006, z1: a1 - 0.006, rMin: rIn + 0.12, rMax: bk.archLipOuterR });
        if (hasEndBridge) {
          zones.push({ z0: a1 + 0.006, z1: aBridgeEnd - 0.008, rMin: bk.pBridgeInnerR + 0.12, rMax: bk.pBridgeOuterR - 0.10 });
        }

        const makeLipRingFixed = (segA, segB, rMin, rMax, steps) => {
          const outArc = [];
          const inArc = [];
          for (let i = 0; i <= steps; i++) {
            const a = segA + (i / steps) * (segB - segA);
            outArc.push({ x: Math.cos(a) * rMax, y: cz + Math.sin(a) * rMax });
          }
          for (let i = steps; i >= 0; i--) {
            const a = segA + (i / steps) * (segB - segA);
            inArc.push({ x: Math.cos(a) * rMin, y: cz + Math.sin(a) * rMin });
          }
          return ensureCCW2D([...outArc, ...inArc]);
        };

        const pushLipSpan = (segA, segB, rMin, rMax) => {
          if (segB - segA < 0.032) return;
          const steps = Math.max(3, Math.ceil(((segB - segA) * 180 / Math.PI) / 4.0));
          const angCh = Math.min((segB - segA) * 0.25, lipChamf / Math.max(20, rMax));
          const basePoly = makeLipRingFixed(segA, segB, rMin, rMax, steps);
          const topPoly = makeLipRingFixed(segA + angCh, segB - angCh, rMin + lipChamf, rMax - lipChamf, steps);
          bladeLipSpecs.push({ basePoly, topPoly });
        };

        for (const z of zones) {
          let cur = z.z0;
          for (const [e0, e1] of exclusions) {
            if (e1 <= cur) continue;
            if (e0 >= z.z1) break;
            pushLipSpan(cur, Math.min(z.z1, e0), z.rMin, z.rMax);
            cur = Math.max(cur, e1);
          }
          pushLipSpan(cur, z.z1, z.rMin, z.rMax);
        }
      }
      const bladeLipBasePolys = bladeLipSpecs.map(s => s.basePoly);

      // 4. Build K1–K4 radial M3 adjustment slots, recessed pockets, & 2-stage sequential bridges!
      //    Inner walls stay 100% flat around the ±1.50 mm radial slots so the sliding stepped 18i–18p sleeves
      //    glide smoothly with the M3 bolts across the ENTIRE ±1.50 mm adjustment stroke with ZERO roller collision!
      const kSlotHoles = [];
      const kHexRecesses = [];
      const kHexBridge1 = [];
      const kHexBridge2 = [];
      const kWrenchRecesses = [];
      const kWrenchBridge1 = [];
      const kWrenchBridge2 = [];

      secKeepers.forEach(kst => {
        const rInS = kst.rOrbit - kSlotHalf;
        const rOutS = kst.rOrbit + kSlotHalf;
        const y0 = rInS * kst.ux, z0 = cz + rInS * kst.uz;
        const y1 = rOutS * kst.ux, z1 = cz + rOutS * kst.uz;
        kSlotHoles.push(makeSlot2D(y0, z0, y1, z1, kin.m3HoleR * 2, 10));
        kHexRecesses.push(makeSlot2D(y0, z0, y1, z1, bk.m3HexPocketW, 10));
        const hSeq = makeRadialSlotSeqPolys(kst, rInS, rOutS, bk.m3HexPocketW, kin.m3HoleR * 2);
        kHexBridge1.push(hSeq.stage1);
        kHexBridge2.push(hSeq.stage2);

        kWrenchRecesses.push(makeSlot2D(y0, z0, y1, z1, bk.m3WrenchPocketW, 12));
        const wSeq = makeRadialSlotSeqPolys(kst, rInS, rOutS, bk.m3WrenchPocketW, kin.m3HoleR * 2);
        kWrenchBridge1.push(wSeq.stage1);
        kWrenchBridge2.push(wSeq.stage2);
      });

      const m4BoltHoles = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
      const keyPocketPolys = (rk[section.id] || []).map(k =>
        makeArcKeyPoly(cz, k.theta, k.pocketHalfAng, rk.rPocketIn, rk.rPocketOut, 8)
      );

      // =====================================================================
      // Part A: Main Seamless Stepped L-Channel Arch Rail (19a Lower / 19c Upper)
      // =====================================================================
      const mbMain = new ManifoldMeshBuilder();
      const hasKeys = keyPocketPolys.length > 0 && rk.pocketD > 0.3 && rk.pocketD < mainCheekT - 0.5;
      const wMainM4Top = mr ? Math.min(mainTotalW - 0.4, Math.max(mainCheekT + 1.0, mr.mainTopW)) : mainTotalW;
      const hasK = secKeepers.length > 0;
      const wKHex = hasK ? bk.m3HexPocketD : 0; // 2.60 mm (> rk.pocketD = 1.85 mm!)
      const bh = (mr && mr.bridgeLayerH) || 0.20;
      const wKHexB1 = Number((wKHex + bh).toFixed(3)); // 2.80 mm
      const wKHexB2 = Number((wKHexB1 + bh).toFixed(3)); // 3.00 mm

      // Layer 0 [0 .. wPock]: Outer +X spine face with M4 bores, frozen arc-key sockets & recessed M3 hex channels!
      const mainHolesBottom = [...m4BoltHoles, ...(hasKeys ? keyPocketPolys : []), ...(hasK ? kHexRecesses : [])];
      mbMain.addTriangulatedZ(cheekPolyMain, mainHolesBottom, 0, false);

      let wCur = 0;
      if (hasKeys) {
        const wPock = rk.pocketD;
        mbMain.addWallLoop(cheekPolyMain, wCur, wPock, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wCur, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addWallLoop(kp, wCur, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addTriangulatedZ(kp, [], wPock, false));
        kHexRecesses.forEach(h => mbMain.addWallLoop(h, wCur, wPock, true));
        wCur = wPock;
      }

      if (hasK) {
        // [wCur .. wKHex]: recessed anti-rotation M3 hex-head slots
        mbMain.addWallLoop(cheekPolyMain, wCur, wKHex, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wCur, wKHex, true));
        kHexRecesses.forEach(h => mbMain.addWallLoop(h, wCur, wKHex, true));

        // Stage-1 Sequential Bridge [wKHex .. wKHexB1]
        kHexRecesses.forEach((hr, i) => mbMain.addTriangulatedZ(hr, [kHexBridge1[i]], wKHex, false));
        mbMain.addWallLoop(cheekPolyMain, wKHex, wKHexB1, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wKHex, wKHexB1, true));
        kHexBridge1.forEach(h => mbMain.addWallLoop(h, wKHex, wKHexB1, true));

        // Stage-2 Sequential Bridge [wKHexB1 .. wKHexB2]
        kHexBridge1.forEach((b1, i) => mbMain.addTriangulatedZ(b1, [kHexBridge2[i]], wKHexB1, false));
        mbMain.addWallLoop(cheekPolyMain, wKHexB1, wKHexB2, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wKHexB1, wKHexB2, true));
        kHexBridge2.forEach(h => mbMain.addWallLoop(h, wKHexB1, wKHexB2, true));

        // Transition to crisp M3 through-slots [wKHexB2 .. mainCheekT]
        kHexBridge2.forEach((b2, i) => mbMain.addTriangulatedZ(b2, [kSlotHoles[i]], wKHexB2, false));
        mbMain.addWallLoop(cheekPolyMain, wKHexB2, mainCheekT, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wKHexB2, mainCheekT, true));
        kSlotHoles.forEach(h => mbMain.addWallLoop(h, wKHexB2, mainCheekT, true));
      } else {
        mbMain.addWallLoop(cheekPolyMain, wCur, mainCheekT, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wCur, mainCheekT, true));
      }

      // Top face of main cheek at w = mainCheekT EXCLUDING K slots & blade-keeper lip islands!
      mbMain.addTriangulatedZ(cheekStepPoly, [...kSlotHoles, ...bladeLipBasePolys], mainCheekT, true);

      // Upward Island Group B: Stepped Blade-Keeper Lips [mainCheekT .. mainCheekT + lipHeightMain] (0° overhang!)
      if (bladeLipSpecs.length > 0) {
        const wLipTop = mainCheekT + lipHeightMain;
        const wLipChamf = Math.max(mainCheekT + 0.3, wLipTop - lipChamf);
        bladeLipSpecs.forEach(({ basePoly, topPoly }) => {
          mbMain.addWallLoop(basePoly, mainCheekT, wLipChamf, false);
          addLoftWallLoop(mbMain, basePoly, topPoly, wLipChamf, wLipTop, false);
          mbMain.addTriangulatedZ(topPoly, [], wLipTop, true);
        });
      }

      // Upward Island Group C: Curved belt-backing segments, M4 clamping lugs, & continuous step-lap tongues!
      segBuilt.forEach(sb => {
        const segHasLugs = Boolean(mr) && sb.segM4EarCaps.length > 0 && wMainM4Top < mainTotalW - 0.1;
        if (segHasLugs) {
          mbMain.addWallLoop(sb.backingPoly, mainCheekT, wMainM4Top, false);
          sb.segM4Holes.forEach(h => mbMain.addWallLoop(h, mainCheekT, wMainM4Top, true));
          sb.segM4EarCaps.forEach(ear => mbMain.addTriangulatedZ(ear.capPoly, [ear.hole], wMainM4Top, true));
          mbMain.addWallLoop(sb.backingPolyNoLugs, wMainM4Top, mainTotalW, false);
        } else {
          mbMain.addWallLoop(sb.backingPoly, mainCheekT, mainTotalW, false);
          sb.segM4Holes.forEach(h => mbMain.addWallLoop(h, mainCheekT, mainTotalW, true));
        }

        const topOuter = segHasLugs ? sb.backingPolyNoLugs : sb.backingPoly;
        const topHoles = segHasLugs ? [] : sb.segM4Holes;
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
      // Mirror local X so SIDE_PROFILE_NEG maps (u, v, w) -> (xSpinePad - w, +Y_saw, +Z_saw)
      mbMain.transformInPlace((x, y, z) => [-x, y, z]);
      mbMain.ensureOutwardWinding();

      const hasFlush = flushWins.length > 0;
      const boltLenTxt = mr ? mr.boltLen : 20;
      const kListTxt = secKeepers.map(k => k.id.toUpperCase()).join('+');
      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_main`,
        name: `${section.label} Stepped T-Slot Belt+Blade Arch (${Math.round(((aBridgeEnd - aBridgeStart) * 180) / Math.PI)}°${kListTxt ? `, ${kListTxt} 623ZZ` : ''}${hasFlush ? ', Slurry-Flushing' : ''})`,
        category: 'guides',
        filename: `${mainCode}_${section.id}_belt_guide_rail.stl`,
        mesh: mbMain,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Stepped T-slot ABS arch tracks the 6.0 mm GT2 belt at ±3.25 mm while narrowing inside the belt tooth tips to a ±1.255 mm (2.51 mm) blade corridor bridging across P1/P4/P6 — geometrically blocking lateral blade derailment — and hosts adjustable double-shear 623ZZ inner-rim keeper rollers with zero C-frame mods!'),
        assemblyTransform: {
          position: [xSpinePad, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: expMain,
        printOrientationNote: `ABS — Black (40101). Print flat on its +X spine face (Z=0, 4 walls, 35% gyroid — ZERO supports!). Pre-load ${secKeepers.length}× M3×${bk.m3BoltLen} Hex bolts into the recessed +X ${kListTxt} slots before dropping onto frozen 03's arc keys; stepped blade-keeper lips & P1/P4/P6 bridge fingers print straight UP at 0° overhang!`
      }));

      // =====================================================================
      // Part B: Removable Left Cheek Retention Cap (19b Lower / 19d Upper)
      //   - Recessed Ø12.0 mm × 3.60 mm M4 socket pockets + 9.40 mm × 3.40 mm M3 wrench slots (all sub-flush!)
      //   - 2-stage zero-support sequential bridges on BOTH M4 pockets AND K1–K4 M3 slots!
      //   - Symmetric stepped blade-keeper lips (±1.255 mm) & integral Ø4.70 mm 623ZZ standoff bosses print UP!
      // =====================================================================
      const mbCap = new ManifoldMeshBuilder();
      const wStep = hasLap ? (capCheekT - lapDepth) : capCheekT;

      const makeSeqBridgePolys = (b, rSock) => {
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

      if (hasLap && mr) {
        const wM4Seat = Math.max(wStep + 0.50, Math.min(capCheekT - 0.65, mr.nutDepth)); // 3.60 mm
        const wM4B1 = Number((wM4Seat + bh).toFixed(3));                                // 3.80 mm
        const wM4B2 = Number((wM4B1 + bh).toFixed(3));                                  // 4.00 mm
        const wKSeat = hasK ? Math.max(wStep + 0.30, Math.min(wM4Seat - bh, bk.m3WrenchPocketD)) : wM4Seat; // 3.40 mm
        const wKB1 = Number((wKSeat + bh).toFixed(3));                                  // 3.60 mm
        const wKB2 = Number((wKB1 + bh).toFixed(3));                                    // 3.80 mm
        const wCapM4Top = Math.max(capCheekT + 0.80, mr.capTopW);                       // 6.00 mm

        const m4SockPolys = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, mr.socketR, 32));
        const seqPolys = sortedM4Bolts.map(b => makeSeqBridgePolys(b, mr.socketR));
        const m4SlotPolys = seqPolys.map(s => s.slotPoly);
        const m4SqPolys = seqPolys.map(s => s.sqPoly);
        const m4BossPolys = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, mr.bossR, 32));

        // Helper: returns active M4 & K hole polygons in any open Z interval (zMid)
        const m4At = (zMid) => (zMid < wM4Seat ? m4SockPolys : (zMid < wM4B1 ? m4SlotPolys : (zMid < wM4B2 ? m4SqPolys : m4BoltHoles)));
        const kAt = (zMid) => (!hasK ? [] : (zMid < wKSeat ? kWrenchRecesses : (zMid < wKB1 ? kWrenchBridge1 : (zMid < wKB2 ? kWrenchBridge2 : kSlotHoles))));

        // Collect strictly ascending unique Z-breaks from 0 -> capCheekT
        const rawBreaks = [0, wStep, wM4Seat, wM4B1, wM4B2, capCheekT];
        if (hasK) rawBreaks.push(wKSeat, wKB1, wKB2);
        rawBreaks.sort((a, b) => a - b);
        const zBreaks = [rawBreaks[0]];
        for (let i = 1; i < rawBreaks.length; i++) {
          if (rawBreaks[i] - zBreaks[zBreaks.length - 1] > 1e-4) zBreaks.push(rawBreaks[i]);
        }

        // Bottom cap at w = 0
        mbCap.addTriangulatedZ(cheekPolyCap, [...m4SockPolys, ...(hasK ? kWrenchRecesses : [])], 0, false);

        for (let i = 0; i < zBreaks.length - 1; i++) {
          const za = zBreaks[i];
          const zb = zBreaks[i + 1];
          const zMid = 0.5 * (za + zb);
          const outerP = zMid < wStep ? cheekPolyCap : capUpperPoly;
          const holes = [...m4At(zMid), ...kAt(zMid)];

          mbCap.addWallLoop(outerP, za, zb, false);
          holes.forEach(h => mbCap.addWallLoop(h, za, zb, true));

          // Emit exact transition step caps at zb (for all internal Z breaks!)
          if (i < zBreaks.length - 2) {
            if (Math.abs(zb - wStep) < 1e-4) {
              capRabbetPolys.forEach(rp => mbCap.addTriangulatedZ(rp, [], zb, true));
            }
            if (Math.abs(zb - wM4Seat) < 1e-4) {
              m4SockPolys.forEach((sp, j) => mbCap.addTriangulatedZ(sp, [m4SlotPolys[j]], zb, false));
            }
            if (Math.abs(zb - wM4B1) < 1e-4) {
              m4SlotPolys.forEach((sp, j) => mbCap.addTriangulatedZ(sp, [m4SqPolys[j]], zb, false));
            }
            if (Math.abs(zb - wM4B2) < 1e-4) {
              m4SqPolys.forEach((sp, j) => mbCap.addTriangulatedZ(sp, [m4BoltHoles[j]], zb, false));
            }
            if (hasK && Math.abs(zb - wKSeat) < 1e-4) {
              kWrenchRecesses.forEach((wp, j) => mbCap.addTriangulatedZ(wp, [kWrenchBridge1[j]], zb, false));
            }
            if (hasK && Math.abs(zb - wKB1) < 1e-4) {
              kWrenchBridge1.forEach((b1, j) => mbCap.addTriangulatedZ(b1, [kWrenchBridge2[j]], zb, false));
            }
            if (hasK && Math.abs(zb - wKB2) < 1e-4) {
              kWrenchBridge2.forEach((b2, j) => mbCap.addTriangulatedZ(b2, [kSlotHoles[j]], zb, false));
            }
          }
        }

        // Top face of cap cheek at w = capCheekT EXCLUDING M4 bosses, K slots & blade-keeper lip islands!
        mbCap.addTriangulatedZ(capUpperPoly, [...m4BossPolys, ...kSlotHoles, ...bladeLipBasePolys], capCheekT, true);

        // Upward Island Group 1: M4 Clamping Bosses [capCheekT .. wCapM4Top]
        m4BossPolys.forEach((bp, i) => {
          const hole = m4BoltHoles[i];
          mbCap.addWallLoop(bp, capCheekT, wCapM4Top, false);
          mbCap.addWallLoop(hole, capCheekT, wCapM4Top, true);
          mbCap.addTriangulatedZ(bp, [hole], wCapM4Top, true);
        });

        // Upward Island Group 2: Symmetric Stepped Blade-Keeper Lips [capCheekT .. capCheekT + lipHeightCap]
        if (bladeLipSpecs.length > 0) {
          const wLipTop = capCheekT + lipHeightCap;
          const wLipChamf = Math.max(capCheekT + 0.3, wLipTop - lipChamf);
          bladeLipSpecs.forEach(({ basePoly, topPoly }) => {
            mbCap.addWallLoop(basePoly, capCheekT, wLipChamf, false);
            addLoftWallLoop(mbCap, basePoly, topPoly, wLipChamf, wLipTop, false);
            mbCap.addTriangulatedZ(topPoly, [], wLipTop, true);
          });
        }
      } else {
        mbCap.addTriangulatedZ(cheekPolyCap, [...m4BoltHoles, ...kSlotHoles], 0, false);
        mbCap.addWallLoop(cheekPolyCap, 0, capCheekT, false);
        [...m4BoltHoles, ...kSlotHoles].forEach(h => mbCap.addWallLoop(h, 0, capCheekT, true));
        mbCap.addTriangulatedZ(cheekPolyCap, [...m4BoltHoles, ...kSlotHoles], capCheekT, true);
      }
      mbCap.ensureOutwardWinding();

      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_cap`,
        name: `${section.label} Stepped T-Slot Arch Left Cap (${Math.round(((aBridgeEnd - aBridgeStart) * 180) / Math.PI)}°${kListTxt ? `, ${kListTxt} M3 Slots` : ''}, Sub-Flush Nuts)`,
        category: 'guides',
        filename: `${capCode}_${section.id}_belt_guide_cap.stl`,
        mesh: mbCap,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Removable -X stepped blade-corralling arch cap locks both belt and diamond blade inside a 2.51 mm (±1.255 mm) stepped corridor across P1/P4/P6 and houses sub-flush M4 & M3 hex nut pockets so the entire belt+blade+K1–K4 sandwich adjusts and bolts shut BEFORE lowering frozen 03b.', { alt: true }),
        cutawayGroup: true,
        assemblyTransform: {
          position: [xBridgePad, 0, 0],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: expCap,
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (4 walls, 35% gyroid — ZERO supports, 2-stage sequential bridges on all M4 & M3 pockets!). Tighten ${sortedM4Bolts.length}× M4 hex nuts sub-flush (7 mm socket), slide ${kListTxt} 623ZZ keeper rollers gently against the real blade, and lock ${secKeepers.length}× M3 hex nuts sub-flush (5.5 mm nut driver) BEFORE adding frozen 03b.`
      }));
    };

    buildBeltGuideRailSection(rails.lower, '19a', '19b', [12, 0, -28], [-58, 0, -28]);
    buildBeltGuideRailSection(rails.upper, '19c', '19d', [12, 0,  28], [-58, 0,  28]);
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: 7x Standard 624ZZ Bearings (4x Radially Aligned Pinch + 3x Inside V-Rollers)
  //    (All M4 bolts & Nyloc/hex nuts are rendered in fasteners.js)
  // =========================================================================
  const addPinchPairRefs = (prefix, label, cfg, thickY, expBase) => {
    const startDist = thickY + cfg.standoffY;
    const yStart = cfg.originY + startDist * cfg.cos;
    const zStart = cfg.originZ + startDist * cfg.sin;
    const rot = [-Math.PI * 0.5 + cfg.tiltRad, 0, 0];
    const specs = [
      { side: 'l', tag: 'Left',  x: cfg.xLeft,  spin: +pinchSpinRatio, expX: -12 },
      { side: 'r', tag: 'Right', x: cfg.xRight, spin: -pinchSpinRatio, expX: +12 }
    ];

    specs.forEach(({ side, tag, x, spin, expX }) => {
      // Standard 624ZZ bearing (4 x 13 x 5 mm) from on-hand bearing kit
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
        explodedOffset: [expBase[0] + expX, expBase[1] + 8, expBase[2]],
        animation: {
          axis: 'z',
          pivot: [0, 0, kin.pinchBearingW * 0.5],
          speedMultiplier: spin
        }
      }));
    });
  };

  // Under-table 624ZZ pinch pair (radially aligned!)
  addPinchPairRefs(
    'low',
    'Under-Table',
    kin.pinchLow,
    kin.pinchLow.bridgeThickY,
    [0, -48, -14]
  );

  // Adjustable upper stabilizer 624ZZ pinch pair (radially aligned!)
  if (kin.hasUpperStabilizer) {
    addPinchPairRefs(
      'high',
      'Upper Stabilizer',
      kin.pinchHigh,
      kin.pinchHigh.thickY,
      [-42, -74, 24]
    );
  }

  // 4x Standard 624ZZ Bearings (4 x 13 x 5 mm) seated inside Flanged Plastic V-Groove Rollers (G1–G4)
  {
    const vExps = [
      [-20, -16, -22],
      [-20,  14,  24],
      [-20,  -8,  34],
      [-20,  16, -22]
    ];

    kin.vGuideStations.forEach((st, idx) => {
      const mb = new ManifoldMeshBuilder();
      addTube(mb, 0, 0, 0, kin.vGuideBearingW, kin.vGuideBearingOD * 0.5, kin.vGuideBearingID * 0.5, 28, 0.3, 0.2);
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: `ref_vguide_bearing_${idx + 1}`,
        name: `Inner V-Guide Bearing G${idx + 1} (624ZZ inside support-free TPU tire)`,
        category: 'hardware',
        filename: `ref_vguide_bearing_${idx + 1}.stl`,
        mesh: mb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [st.width * 0.5 - kin.vGuideBearingRightOffset - kin.vGuideBearingW, st.rollerY, st.rollerZ],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: vExps[idx] || [-20, 0, 0],
        animation: {
          axis: 'z',
          pivot: [0, 0, kin.vGuideBearingW * 0.5],
          speedMultiplier: +vGuideSpinRatio
        }
      }));
    });
  }

  // 4x On-Hand 623ZZ Bearings (3 x 10 x 4 mm) seated inside Arch Keeper Rollers (K1–K4)
  if (kin.bladeKeepers && kin.bladeKeepers.enabled && kin.bladeKeepers.stations.length > 0) {
    const bk = kin.bladeKeepers;
    const kSpinRatio = (kin.driveBeltPulleyR / bk.rContact) * (kin.bladeInnerR / kin.bladeR);
    const kExps = [
      [-18,   0, -30],
      [-18,  24,  -8],
      [-18,  24,  12],
      [-18, -18,  26]
    ];
    const shared623Mb = new ManifoldMeshBuilder();
    addTube(shared623Mb, 0, 0, 0, bk.bearingW, bk.bearingOD * 0.5, bk.bearingID * 0.5, 28, 0.25, 0.18);
    shared623Mb.ensureOutwardWinding();

    bk.stations.forEach((st, idx) => {
      parts.push(createPart({
        id: `ref_keeper_bearing_${idx + 1}`,
        name: `Arch Keeper Bearing ${st.id.toUpperCase()} (623ZZ 3×10×4 mm inside TPU tire)`,
        category: 'hardware',
        filename: `ref_keeper_bearing_${st.id}.stl`,
        mesh: shared623Mb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [bk.width * 0.5 - bk.bearingRightOffset - bk.bearingW, st.y, st.z],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: kExps[idx] || [-18, 0, 0],
        animation: {
          axis: 'z',
          pivot: [0, 0, bk.bearingW * 0.5],
          speedMultiplier: +kSpinRatio
        }
      }));
    });
  }

  return parts;
}
