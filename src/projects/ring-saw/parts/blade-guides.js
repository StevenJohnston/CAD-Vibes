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

export function buildBladeGuides(params, kin) {
  const parts = [];
  const tol = params.slidingClearance;

  // Live animation angular velocity ratios relative to P_drive (1.0 rad/s):
  // Blade moves downward (-Z) at front cut -> left pinch bearing spins +Y, right spins -Y!
  const pinchSpinRatio = kin.driveBeltPulleyR / kin.pinchBearingR;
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
        ...partFilamentSpec('TPU_95A_RED', 'Narrow 5.8 mm elastomeric Shore 95A roller spins freely inside the extended blade-covering arch channel (0.40 mm/side air gap, zero arch rub!) with a crisp 45° angular V-groove that locks the diamond blade dead-center.'),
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
          ? `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, bearing pocket UP — ZERO supports, exact 45° angular V-groove!). Narrow ${st.width.toFixed(1)} mm width clears the 6.6 mm arch channel by 0.40 mm/side; thumb-snap one 624ZZ (4×13×5 mm) past the ${snapMetrics.lip.toFixed(2)} mm compact retention lip until seated flush.`
          : `TPU 95A HF — Red (51200). Print flat on Z=0 (0.16 mm layers, 100% walls, bearing pocket UP — ZERO supports, exact 45° angular V-groove!). Narrow ${st.width.toFixed(1)} mm width clears the 6.6 mm arch channel by 0.40 mm/side; press one 624ZZ (4×13×5 mm) bearing into the +X pocket.`
      }));

      // 4b & 4c. Symmetric Interchangeable Wide-Flange V-Guide Standoff Sleeves (all 8 identical!)
      //          Because the 624ZZ bearing sits dead-center on X = 0 inside the narrow V-roller, right (18a–d)
      //          and left (18e–h) sleeves have the EXACT same length — zero left/right mix-ups!
      //          Wide Ø8.9 mm flange spans squarely across the 4.4 mm radial slots (zero tilt!) and stays
      //          strictly clear of the extended blade-covering arch cheeks across the full ±2.0 mm slot!
      const bearingRightX = st.width * 0.5 - kin.vGuideBearingRightOffset;
      const bearingLeftX = bearingRightX - kin.vGuideBearingW;
      const spacerLenR = Math.max(1.8, kin.spineInnerX - bearingRightX - 0.10);
      const xBridgeFace = kin.leftBridgeInnerX + 0.05;
      const spacerLenL = Math.max(1.8, bearingLeftX - xBridgeFace - 0.05);
      const spacerLen = Math.min(spacerLenR, spacerLenL);
      const innerR = kin.m4HoleR;
      const rBarrel = kin.miniBearingSafeLandR; // Verified Ø5.86 mm <= Ø6.10 mm 624ZZ inner race land (zero shield rub!)
      const clearToRoller = Math.max(0.8, (kin.spineInnerX - 0.05) - st.width * 0.5 - 0.35);
      const flangeH = Math.min(1.4, clearToRoller * 0.52);
      const bevelH = Math.min(1.5, Math.max(0.4, clearToRoller - flangeH));
      const rFlange = Math.min(4.5, rBarrel + bevelH);

      const buildVGuideSleeveMesh = (len) => {
        const sm = new ManifoldMeshBuilder();
        if (rFlange > rBarrel + 0.35 && flangeH + bevelH < len - 0.5) {
          addRevolveProfile(sm, [
            { r: innerR, z: 0 },
            { r: rFlange - 0.25, z: 0 },
            { r: rFlange, z: 0.25 },
            { r: rFlange, z: flangeH },
            { r: rBarrel, z: flangeH + bevelH },
            { r: rBarrel, z: len - 0.2 },
            { r: rBarrel - 0.2, z: len },
            { r: innerR, z: len }
          ], { segments: 32, closedLoop: true });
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
  // 4b. PRINTABLE: Dual Curved Low-Friction U-Channel Primary Belt Guide Rails (19a–19d)
  //     2-piece support-free ABS Black sandwich (Seamless L-Channel + Left Cheek Cap) spanning
  //     Lower Sump (P1->P4, ~127°) and Upper Arch (P4->P6, ~90°). Continuously corrals the
  //     primary C-belt cheeks with ~0.30 mm low-friction running clearance so the belt cannot
  //     walk or peel off the ring blade, while staying strictly clear of diamond blade grit!
  // =========================================================================
  {
    const rails = kin.beltGuideRails;
    const rk = kin.railSpineKeys;
    const xSpinePad = kin.spineInnerX - 0.10;
    const xBridgePad = kin.leftBridgeInnerX + 0.10;
    const slotHalfX = rails.slotHalfX;
    // Slight 0.04 mm parting clearance at X = -slotHalfX so Main L-Rail and Left Cap clamp cleanly with zero bind
    const mainCheekT = Math.max(1.8, xSpinePad - slotHalfX);
    const mainSlotW = Math.max(4.0, (slotHalfX * 2) - 0.02);
    const mainTotalW = mainCheekT + mainSlotW;
    const capCheekT = Math.max(1.8, (-slotHalfX - 0.02) - xBridgePad);
    // Continuous curved step-lap tongue-and-groove interlock between Main L-Channel (19a/19c) and Left Cheek Cap (19b/19d)!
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
      const rTongueIn = rSeat + 0.95; // 75.025 mm -> step-lap rabbet inner edge sits at 74.775 mm, clear of Ø12.0 mm socket pockets!
      const rCapStepOut = Math.max(rSeat + 0.55, rTongueIn - tol);
      const lugR = rails.lugOuterR;
      const cz = kin.bladeCenterZ;
      const mr = rails.m4Recess;
      const sortedM4Bolts = [...section.bolts].sort((a, b) => a.theta - b.theta);
      const lugHalfAng = Math.asin(Math.min(0.45, (lugR + 1.4) / rOut));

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
        const steps = Math.max(2, Math.ceil(((endA - startA) * 180 / Math.PI) / 4.5));
        const arr = [];
        for (let i = 0; i <= steps; i++) {
          const a = startA + (i / steps) * (endA - startA);
          arr.push({ x: Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
        }
        return arr;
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

      const sampleArcRev = (segA, segB, rad) => {
        const segs = Math.max(3, Math.ceil(((segB - segA) * 180 / Math.PI) / 3.5));
        const arr = [];
        for (let i = 0; i <= segs; i++) {
          const a = segB - (i / segs) * (segB - segA);
          arr.push({ x: Math.cos(a) * rad, y: cz + Math.sin(a) * rad });
        }
        return arr;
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
      const appendDedup = (target, src) => {
        for (let i = 0; i < src.length; i++) {
          const p = src[i];
          const prev = target[target.length - 1];
          if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) target.push(p);
        }
      };

      // Step-lap tongue angular inset past M4 lugs & span ends so tongues sit strictly inside backingPolyNoLugs & clear 19b's M4 cups!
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

      // 2. Build full-arc inner cheek & 19b/19d upper contour (rabbet between M4 lugs, full R=7.50 mm cups around M4 lugs!)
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

      // Main rail cheek contour (matches backingPoly vertex-for-vertex!)
      const cheekPolyMain = ensureCCW2D([...outerPts, ptSeatEnd, ...cheekArcRev, ptSeatStart]);

      const exposedTopFwd = [];
      segBuilt.forEach(sb => {
        appendDedup(exposedTopFwd, sb.segSeatRev.slice().reverse());
        if (sb.winOuter) {
          appendDedup(exposedTopFwd, sb.winOuter);
        }
      });
      const cheekStepPoly = ensureCCW2D([...exposedTopFwd, ...cheekArcRev]);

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

      const cheekPolyCap = hasLap
        ? ensureCCW2D([...capOuterFull, ptCapEnd, ...cheekArcRev, ptCapStart])
        : ensureCCW2D([...capOuterFull, ptSeatEnd, ...cheekArcRev, ptSeatStart]);
      const capUpperPoly = ensureCCW2D([...capUpperOuter, ...cheekArcRev]);

      const m4BoltHoles = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, kin.m4HoleR, 24));
      const keyPocketPolys = (rk[section.id] || []).map(k =>
        makeArcKeyPoly(cz, k.theta, k.pocketHalfAng, rk.rPocketIn, rk.rPocketOut, 8)
      );

      // Part A: Main Seamless L-Channel Rail (with flat M4 mating bosses at wMainM4Top & uninterrupted 2.6 mm belt backing!)
      const mbMain = new ManifoldMeshBuilder();
      const hasKeys = keyPocketPolys.length > 0 && rk.pocketD > 0.3 && rk.pocketD < mainCheekT - 0.5;
      const wMainM4Top = mr ? Math.min(mainTotalW - 0.4, Math.max(mainCheekT + 1.0, mr.mainTopW)) : mainTotalW;

      if (hasKeys) {
        const wPock = rk.pocketD;
        mbMain.addTriangulatedZ(cheekPolyMain, [...m4BoltHoles, ...keyPocketPolys], 0, false);
        mbMain.addWallLoop(cheekPolyMain, 0, wPock, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, 0, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addWallLoop(kp, 0, wPock, true));
        keyPocketPolys.forEach(kp => mbMain.addTriangulatedZ(kp, [], wPock, false));
        mbMain.addWallLoop(cheekPolyMain, wPock, mainCheekT, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, wPock, mainCheekT, true));
      } else {
        mbMain.addTriangulatedZ(cheekPolyMain, m4BoltHoles, 0, false);
        mbMain.addWallLoop(cheekPolyMain, 0, mainCheekT, false);
        m4BoltHoles.forEach(h => mbMain.addWallLoop(h, 0, mainCheekT, true));
      }
      mbMain.addTriangulatedZ(cheekStepPoly, [], mainCheekT, true);

      // Emit each curved backing segment, stepping M4 lugs flat at wMainM4Top to mate with 19b/19d's raised clamping bosses!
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
      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_main`,
        name: `${section.label} Full Belt+Blade U-Channel Arch Rail (${Math.round(section.spanDeg)}°${hasFlush ? ', Slurry-Flushing' : ''})`,
        category: 'guides',
        filename: `${mainCode}_${section.id}_belt_guide_rail.stl`,
        mesh: mbMain,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth fiber-free ABS forms a seamless low-friction water-lubricated U-channel enclosing BOTH the primary GT2 belt AND the full diamond ring blade (+1.5 mm past blade inner rim), mating solidly with 19b/19d’s recessed M4 nut bosses so the arches bolt shut before installing 03b.'),
        assemblyTransform: {
          position: [xSpinePad, 0, 0],
          rotation: SIDE_PROFILE_NEG
        },
        explodedOffset: expMain,
        printOrientationNote: `ABS — Black (40101). Print flat on its +X spine face (Z=0, 4 walls, 35% gyroid — ZERO supports!). Extended inner lip covers both the belt and full diamond blade (+${kin.railBladeCoverMm.toFixed(1)} mm past blade inner rim); recessed curved arc sockets drop directly onto frozen 03_cframe_drive_spine's registration keys${hasFlush ? `, and ${flushWins.length} bottom slurry-escape flush ports drain silica grit straight into the sump` : ''}. Clamps shut with ${capCode} on the existing M4×${boltLenTxt} Hex bolts BEFORE installing 03b!`
      }));

      // Part B: Removable Left Cheek Retention Cap (prints flat on -X bridge face Z=0 -> ZERO supports!)
      //   - Recessed Ø12.0 mm × 3.60 mm 7 mm socket pockets at the existing M4 lugs let you spin standard M4 hex nuts
      //     (0.60 mm sub-flush!) onto the captive M4×20 (or M4×30) bolts to lock BOTH arches shut BEFORE adding 03b!
      //   - 2-stage zero-support sequential bridges (3.60->3.80 parallel chord slot, 3.80->4.00 square, 4.00+ round Ø4.4 bore)
      //     eliminate floating circular overhangs with zero drilling required!
      const mbCap = new ManifoldMeshBuilder();
      const wStep = hasLap ? (capCheekT - lapDepth) : capCheekT;

      // Helper: builds Stage-1 parallel-chord slot polygon (strictly inside rSocket circle) & Stage-2 square polygon!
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
        const wNutSeat = Math.max(wStep + 0.30, Math.min(capCheekT - 0.65, mr.nutDepth)); // 3.60 mm
        const bh = mr.bridgeLayerH || 0.20;
        const wBridge1 = Number((wNutSeat + bh).toFixed(3));                              // 3.80 mm
        const wBridge2 = Number((wBridge1 + bh).toFixed(3));                              // 4.00 mm
        const wCapM4Top = Math.max(capCheekT + 0.80, mr.capTopW);                         // 6.00 mm (2.40 mm solid wall!)

        const m4SockPolys = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, mr.socketR, 32));
        const seqPolys = sortedM4Bolts.map(b => makeSeqBridgePolys(b, mr.socketR));
        const m4SlotPolys = seqPolys.map(s => s.slotPoly);
        const m4SqPolys = seqPolys.map(s => s.sqPoly);
        const m4BossPolys = sortedM4Bolts.map(b => makeCircle2D(b.y, b.z, mr.bossR, 32));

        // Layer 0 [0 .. wStep]: Full cap + M4 socket cups with Ø12.0 mm circular socket pockets
        mbCap.addTriangulatedZ(cheekPolyCap, m4SockPolys, 0, false);
        mbCap.addWallLoop(cheekPolyCap, 0, wStep, false);
        m4SockPolys.forEach(h => mbCap.addWallLoop(h, 0, wStep, true));

        // Step at wStep: Rabbet floors between M4 lugs cap cleanly UPWARD (+w)
        capRabbetPolys.forEach(rp => mbCap.addTriangulatedZ(rp, [], wStep, true));

        // Layer 1 [wStep .. wNutSeat]: Full inner cheek + full R=7.50 mm M4 socket cups
        mbCap.addWallLoop(capUpperPoly, wStep, wNutSeat, false);
        m4SockPolys.forEach(h => mbCap.addWallLoop(h, wStep, wNutSeat, true));

        // Stage-1 Sequential Bridge [wNutSeat .. wBridge1]: Parallel-chord slot (100% straight bridging!)
        m4SockPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [m4SlotPolys[i]], wNutSeat, false));
        mbCap.addWallLoop(capUpperPoly, wNutSeat, wBridge1, false);
        m4SlotPolys.forEach(h => mbCap.addWallLoop(h, wNutSeat, wBridge1, true));

        // Stage-2 Sequential Bridge [wBridge1 .. wBridge2]: Perpendicular square (100% straight bridging!)
        m4SlotPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [m4SqPolys[i]], wBridge1, false));
        mbCap.addWallLoop(capUpperPoly, wBridge1, wBridge2, false);
        m4SqPolys.forEach(h => mbCap.addWallLoop(h, wBridge1, wBridge2, true));

        // Layer 4 [wBridge2 .. capCheekT]: Round Ø4.4 mm M4 bore cleanly supported on square bridge
        m4SqPolys.forEach((sp, i) => mbCap.addTriangulatedZ(sp, [m4BoltHoles[i]], wBridge2, false));
        mbCap.addWallLoop(capUpperPoly, wBridge2, capCheekT, false);
        m4BoltHoles.forEach(h => mbCap.addWallLoop(h, wBridge2, capCheekT, true));

        // Step at capCheekT: Cap inner cheek & lug collars, raising Ø8.10 mm solid clamping bosses to wCapM4Top!
        mbCap.addTriangulatedZ(capUpperPoly, m4BossPolys, capCheekT, true);
        m4BossPolys.forEach((bp, i) => {
          const hole = m4BoltHoles[i];
          mbCap.addWallLoop(bp, capCheekT, wCapM4Top, false);
          mbCap.addWallLoop(hole, capCheekT, wCapM4Top, true);
          mbCap.addTriangulatedZ(bp, [hole], wCapM4Top, true);
        });
      } else {
        mbCap.addTriangulatedZ(cheekPolyCap, m4BoltHoles, 0, false);
        mbCap.addWallLoop(cheekPolyCap, 0, capCheekT, false);
        m4BoltHoles.forEach(h => mbCap.addWallLoop(h, 0, capCheekT, true));
        mbCap.addTriangulatedZ(cheekPolyCap, m4BoltHoles, capCheekT, true);
      }
      mbCap.ensureOutwardWinding();

      parts.push(createPart({
        id: `belt_guide_rail_${section.id}_cap`,
        name: `${section.label} Full Belt+Blade Arch Left Cap (${Math.round(section.spanDeg)}°, Recessed M4 Nuts)`,
        category: 'guides',
        filename: `${capCode}_${section.id}_belt_guide_cap.stl`,
        mesh: mbCap,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth fiber-free ABS removable -X cheek cap extends +1.5 mm past the blade inner rim and recesses the existing M4 hex nuts 0.60 mm sub-flush inside Ø12.0 mm 7 mm socket pockets so both arches bolt shut BEFORE lowering 03b.', { alt: true }),
        cutawayGroup: true,
        assemblyTransform: {
          position: [xBridgePad, 0, 0],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: expCap,
        printOrientationNote: `ABS — Black (40101). Print flat on Z=0 (4 walls, 35% gyroid — ZERO supports, 2-stage sequential bridges inside the Ø12.0 mm M4 socket pockets!). Extended cheek covers both belt & full blade (+${kin.railBladeCoverMm.toFixed(1)} mm past blade inner rim); tighten ${sortedM4Bolts.length}× M4 standard hex nuts sub-flush onto the M4×${boltLenTxt} bolts with a 7 mm socket BEFORE adding frozen 03b.`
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

  return parts;
}
