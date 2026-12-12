/**
 * High-and-Dry Rear Motor Support Cradle (seated on Z = tableBottomZ dry rear chassis deck,
 * well ABOVE the waterline!), Dry Upper-Right Secondary GT2 Belt Safety Cover,
 * and Non-Printed Reference Hardware (775 DC Motor, 20T Aluminum GT2 Pulley, Secondary GT2 Belt).
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  cleanPoly2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import {
  addStackedZLayers,
  addCylinder,
  addTube,
  addToothedPulley,
  addGroovedPulley,
  addRevolveProfile,
  addKnurledKnob
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';
import { partFilamentSpec } from '../materials.js';

// Proper Three.js Euler XYZ (Rx * Ry * Rz) rotations mapping local side-profile coords:
//   SIDE_PROFILE_POS = [PI/2,  PI/2, 0]: (u, v, w) -> (+w, +u, +v)
//   SIDE_PROFILE_NEG = [PI/2, -PI/2, 0]: (u, v, w) -> (-w, -u, +v)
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

export function buildMotorMount(params, kin) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Bolted Slotted Rear Motor Support Cradle (11_motor_rear_cradle.stl)
  //    + Bolted Top Motor Clamp Strap (11b_motor_clamp_strap.stl)
  //    Bolts squarely onto the 100% solid dry rear chassis deck (Z = tableBottomZ) via 2x M4
  //    bolts in ±3.5 mm Y-adjustment slots (sliding cleanly with the motor during coarse GT2
  //    belt adjustment!), and clamps the heavy 775 motor tail in 360 deg via 2x M4 clamp bolts!
  // =========================================================================
  {
    const mc = kin.motorCradle;
    const mt = mc.track;
    const tol = params.slidingClearance;
    const zDeck = kin.tableBottomZ;
    const zCenter = kin.motorZ;
    const motorR = params.motorOD * 0.5 + 0.35; // Snug saddle fit around 775 motor OD
    const zTop = zCenter + 1.5;
    const boltDY = mc.boltOffsetY;
    const chHW = Math.max(2.3, kin.boltHoleR + 0.1); // 4.6 mm M4 clamp bolt channel width
    const nutHW = kin.boltHexAF * 0.5 + 0.15;        // Traps M4 hex nut anti-rotation!
    const yHalf = Math.max(boltDY + nutHW + 0.5, boltDY + chHW + 1.5);
    const strapHalfY = yHalf + 1.3;                  // Extra outer ear meat for 45-deg X-centering interlock notch!
    const keyDepthY = 1.4;                           // Inward 45-deg trapezoidal X-centering tooth depth
    const lipInY = strapHalfY + tol;                 // Inner face of raised Y-bracketing stops (exact sliding clearance!)
    const cradleLipOutY = lipInY + 2.4;              // 2.4 mm thick raised Y-bracketing outer stop walls
    const zLipTop = zTop + 4.0;                      // Brackets 11b_motor_clamp_strap cleanly in Y & X while keeping 0.4 mm Z gap!
    const earH = 5.8; // Base mounting flange thickness
    const earHalfY = kin.gt2Tensioner.motorSlotTravel + 7.2; // ±10.2 mm ear Y-span around ±3.0 mm M4 slot!
    const slotHalfY = kin.gt2Tensioner.motorSlotTravel + kin.boltHoleR; // Clears ±3.0 mm M4 slide cleanly!
    const keelHalfY = mt.keelHalfY;
    const keelEndCh = Math.min(1.4, Math.max(0.6, (keelHalfY - earHalfY) * 0.72));

    const wEar = mc.earHalfX - mc.widthX * 0.5;          // 9.0 mm side mounting ear
    const slotW = Math.max(4.6, kin.boltHoleR * 2 + 0.2);
    const wEarCenter = mc.earHalfX - mc.earOffsetX;      // 4.5 mm from outer edge to M4 deck bolt centerline
    const wL0 = 0;
    const wL1 = Math.max(1.8, wEarCenter - slotW * 0.5);
    const wL2 = Math.min(wEar - 1.8, wEarCenter + slotW * 0.5);
    const wBody0 = wEar;
    const wCenter = mc.earHalfX;
    const wMid0 = wCenter - slotW * 0.5;
    const wMid1 = wCenter + slotW * 0.5;
    const wBody1 = wEar + mc.widthX;
    const wKeelL0 = Math.max(wBody0 + 0.6, wCenter - mt.keelTopHalfW);
    const wKeelL1 = Math.min(wMid0 - 0.15, wCenter - mt.keelBotHalfW);
    const wKeelR1 = Math.max(wMid1 + 0.15, wCenter + mt.keelBotHalfW);
    const wKeelR0 = Math.min(wBody1 - 0.6, wCenter + mt.keelTopHalfW);
    const wR1 = wBody1 + (wEar - wL2);
    const wR2 = wBody1 + (wEar - wL1);
    const wTotal = mc.earHalfX * 2;
    // Deep centered captive M4 hex-nut pocket reaching past wCenter - 4.6 mm (clears 8.08 mm M4 nut corners cleanly!)
    const wNutL = Math.max(wBody0 + 2.2, wCenter - (kin.boltHexAF / Math.sqrt(3) + 0.45));
    const tNutKeel = Math.max(0, Math.min(1, (wNutL - wKeelL0) / Math.max(1e-4, wKeelL1 - wKeelL0)));

    const zNutBot = Math.max(zDeck + 4.0, zTop - 15.0);
    const zNutTop = zNutBot + 4.2;                   // Captive M4 hex nut pocket (strictly clear of motor OD curve!)
    const zTipBot = Math.max(zDeck + 1.8, zNutBot - 6.0); // 6.0 mm blind vertical bolt-tip relief (M4×25 NEVER bottoms out!)

    // Full side mounting ear rectangle (with exact collinear splits at ±slotHalfY)
    const earFullPoly = ensureCCW2D([
      { x: -earHalfY, y: zDeck },
      { x: -slotHalfY, y: zDeck },
      { x:  slotHalfY, y: zDeck },
      { x:  earHalfY, y: zDeck },
      { x:  earHalfY, y: zDeck + earH },
      { x:  slotHalfY, y: zDeck + earH },
      { x: -slotHalfY, y: zDeck + earH },
      { x: -earHalfY, y: zDeck + earH }
    ]);
    const earFrontPillar = ensureCCW2D([
      { x: -earHalfY, y: zDeck }, { x: -slotHalfY, y: zDeck },
      { x: -slotHalfY, y: zDeck + earH }, { x: -earHalfY, y: zDeck + earH }
    ]);
    const earRearPillar = ensureCCW2D([
      { x: slotHalfY, y: zDeck }, { x: earHalfY, y: zDeck },
      { x: earHalfY, y: zDeck + earH }, { x: slotHalfY, y: zDeck + earH }
    ]);
    const earSlotStrip = ensureCCW2D([
      { x: -slotHalfY, y: zDeck }, { x: slotHalfY, y: zDeck },
      { x: slotHalfY, y: zDeck + earH }, { x: -slotHalfY, y: zDeck + earH }
    ]);

    // Curved bottom U-saddle profile with:
    //   1) Underside 45-deg beveled linear V-keel (drops into 01_water_sump_base's rear deck V-track!)
    //   2) Top raised outer Y-bracketing stops + inward 45-deg trapezoidal X-centering teeth (captures 11b_motor_clamp_strap!)
    // Exact collinear splits at (±earHalfY, zDeck) and (±slotHalfY, zDeck) match earFullPoly 1-to-1!
    const segs = 20;
    const makeSaddlePoly = (withClampSlots, cutOutEar = false, keelDrop = 0, toothInset = 0) => {
      const zK = zDeck - keelDrop;
      const lipInner = lipInY - toothInset;
      const pts = cutOutEar
        ? [
            { x: -yHalf, y: zDeck },
            { x: -keelHalfY, y: zDeck },
            { x: -keelHalfY + keelEndCh, y: zDeck },
            { x: -earHalfY, y: zDeck },
            { x: -earHalfY, y: zDeck + earH },
            { x: -slotHalfY, y: zDeck + earH },
            { x:  slotHalfY, y: zDeck + earH },
            { x:  earHalfY, y: zDeck + earH },
            { x:  earHalfY, y: zDeck },
            { x:  keelHalfY - keelEndCh, y: zDeck },
            { x:  keelHalfY, y: zDeck },
            { x:  yHalf, y: zDeck }
          ]
        : [
            { x: -yHalf, y: zDeck },
            { x: -keelHalfY, y: zDeck },
            { x: -keelHalfY + keelEndCh, y: zK },
            { x: -earHalfY, y: zK },
            { x: -slotHalfY, y: zK },
            { x:  slotHalfY, y: zK },
            { x:  earHalfY, y: zK },
            { x:  keelHalfY - keelEndCh, y: zK },
            { x:  keelHalfY, y: zDeck },
            { x:  yHalf, y: zDeck }
          ];
      // +Y raised outer stop wall + inward X-centering tooth
      pts.push(
        { x: yHalf, y: zTop - 3.0 },
        { x: cradleLipOutY, y: zTop },
        { x: cradleLipOutY, y: zLipTop },
        { x: lipInner, y: zLipTop },
        { x: lipInner, y: zTop }
      );
      if (withClampSlots) {
        pts.push(
          { x: boltDY + chHW, y: zTop },
          { x: boltDY + chHW, y: zNutTop },
          { x: boltDY + nutHW, y: zNutTop },
          { x: boltDY + nutHW, y: zNutBot },
          { x: boltDY + chHW, y: zNutBot },
          { x: boltDY + chHW, y: zTipBot },
          { x: boltDY - chHW, y: zTipBot },
          { x: boltDY - chHW, y: zNutBot },
          { x: boltDY - nutHW, y: zNutBot },
          { x: boltDY - nutHW, y: zNutTop },
          { x: boltDY - chHW, y: zNutTop },
          { x: boltDY - chHW, y: zTop }
        );
      } else {
        pts.push(
          { x: boltDY + chHW, y: zTop },
          { x: boltDY - chHW, y: zTop }
        );
      }
      pts.push({ x: motorR, y: zTop });
      for (let i = 0; i <= segs; i++) {
        const a = 0 - (i / segs) * Math.PI;
        pts.push({ x: Math.cos(a) * motorR, y: zCenter + Math.sin(a) * motorR });
      }
      if (withClampSlots) {
        pts.push(
          { x: -boltDY + chHW, y: zTop },
          { x: -boltDY + chHW, y: zNutTop },
          { x: -boltDY + nutHW, y: zNutTop },
          { x: -boltDY + nutHW, y: zNutBot },
          { x: -boltDY + chHW, y: zNutBot },
          { x: -boltDY + chHW, y: zTipBot },
          { x: -boltDY - chHW, y: zTipBot },
          { x: -boltDY - chHW, y: zNutBot },
          { x: -boltDY - nutHW, y: zNutBot },
          { x: -boltDY - nutHW, y: zNutTop },
          { x: -boltDY - chHW, y: zNutTop },
          { x: -boltDY - chHW, y: zTop }
        );
      } else {
        pts.push(
          { x: -boltDY + chHW, y: zTop },
          { x: -boltDY - chHW, y: zTop }
        );
      }
      // -Y raised outer stop wall + inward X-centering tooth
      pts.push(
        { x: -lipInner, y: zTop },
        { x: -lipInner, y: zLipTop },
        { x: -cradleLipOutY, y: zLipTop },
        { x: -cradleLipOutY, y: zTop },
        { x: -yHalf, y: zTop - 3.0 }
      );
      return ensureCCW2D(pts);
    };

    const saddleOuter = makeSaddlePoly(false, false, 0, 0);
    const saddleAtNutL = makeSaddlePoly(false, false, mt.keelDepth * tNutKeel, keyDepthY * tNutKeel);
    const saddleKeyed = makeSaddlePoly(false, false, mt.keelDepth, keyDepthY);
    const saddleAboveEar = makeSaddlePoly(false, true, 0, 0);
    const saddleSlottedKeyed = makeSaddlePoly(true, false, mt.keelDepth, keyDepthY);

    // Side-load centered captive M4 hex nut pocket windows (span wNutL .. wBody1 with exact splits at ±chHW on top & bottom!)
    const makeNutWin = (sx) => ensureCCW2D([
      { x: sx - nutHW, y: zNutBot },
      { x: sx - chHW,  y: zNutBot },
      { x: sx + chHW,  y: zNutBot },
      { x: sx + nutHW, y: zNutBot },
      { x: sx + nutHW, y: zNutTop },
      { x: sx + chHW,  y: zNutTop },
      { x: sx - chHW,  y: zNutTop },
      { x: sx - nutHW, y: zNutTop }
    ]);
    const nutWinPos = makeNutWin(+boltDY);
    const nutWinNeg = makeNutWin(-boltDY);

    const stemOnlyPos = ensureCCW2D([
      { x: boltDY - chHW, y: zNutTop }, { x: boltDY + chHW, y: zNutTop },
      { x: boltDY + chHW, y: zTop }, { x: boltDY - chHW, y: zTop }
    ]);
    const stemOnlyNeg = ensureCCW2D([
      { x: -boltDY - chHW, y: zNutTop }, { x: -boltDY + chHW, y: zNutTop },
      { x: -boltDY + chHW, y: zTop }, { x: -boltDY - chHW, y: zTop }
    ]);
    const tipClearPos = ensureCCW2D([
      { x: boltDY - chHW, y: zTipBot }, { x: boltDY + chHW, y: zTipBot },
      { x: boltDY + chHW, y: zNutBot }, { x: boltDY - chHW, y: zNutBot }
    ]);
    const tipClearNeg = ensureCCW2D([
      { x: -boltDY - chHW, y: zTipBot }, { x: -boltDY + chHW, y: zTipBot },
      { x: -boltDY + chHW, y: zNutBot }, { x: -boltDY - chHW, y: zNutBot }
    ]);

    const mb = new ManifoldMeshBuilder();
    // Left Ear: [wL0 .. wL1] solid -> [wL1 .. wL2] vertical Y-slot -> [wL2 .. wBody0] solid
    mb.addTriangulatedZ(earFullPoly, [], wL0, false);
    mb.addWallLoop(earFullPoly, wL0, wL1, false);
    mb.addTriangulatedZ(earSlotStrip, [], wL1, true);
    mb.addWallLoop(earFrontPillar, wL1, wL2, false);
    mb.addWallLoop(earRearPillar, wL1, wL2, false);
    mb.addTriangulatedZ(earSlotStrip, [], wL2, false);
    mb.addWallLoop(earFullPoly, wL2, wBody0, false);

    // Step at wBody0: Left ear expands cleanly to full curved U-saddle
    mb.addTriangulatedZ(saddleAboveEar, [], wBody0, false);

    // Saddle Body Left Cheek [wBody0 .. wMid0]: opens centered captive M4 hex-nut pockets cleanly at wNutL (+w, ZERO overhangs!)
    mb.addWallLoop(saddleOuter, wBody0, wKeelL0, false);
    if (wNutL > wKeelL0 + 0.05 && wNutL < wKeelL1 - 0.05) {
      addLoftWallLoop(mb, saddleOuter, saddleAtNutL, wKeelL0, wNutL, false);
      mb.addTriangulatedZ(nutWinPos, [], wNutL, true);
      mb.addTriangulatedZ(nutWinNeg, [], wNutL, true);
      addLoftWallLoop(mb, saddleAtNutL, saddleKeyed, wNutL, wKeelL1, false);
      mb.addWallLoop(nutWinPos, wNutL, wKeelL1, true);
      mb.addWallLoop(nutWinNeg, wNutL, wKeelL1, true);
      mb.addWallLoop(saddleKeyed, wKeelL1, wMid0, false);
      mb.addWallLoop(nutWinPos, wKeelL1, wMid0, true);
      mb.addWallLoop(nutWinNeg, wKeelL1, wMid0, true);
    } else if (wNutL <= wKeelL0 + 0.05) {
      mb.addTriangulatedZ(nutWinPos, [], wKeelL0, true);
      mb.addTriangulatedZ(nutWinNeg, [], wKeelL0, true);
      addLoftWallLoop(mb, saddleOuter, saddleKeyed, wKeelL0, wKeelL1, false);
      mb.addWallLoop(nutWinPos, wKeelL0, wKeelL1, true);
      mb.addWallLoop(nutWinNeg, wKeelL0, wKeelL1, true);
      mb.addWallLoop(saddleKeyed, wKeelL1, wMid0, false);
      mb.addWallLoop(nutWinPos, wKeelL1, wMid0, true);
      mb.addWallLoop(nutWinNeg, wKeelL1, wMid0, true);
    } else {
      addLoftWallLoop(mb, saddleOuter, saddleKeyed, wKeelL0, wKeelL1, false);
      mb.addWallLoop(saddleKeyed, wKeelL1, wNutL, false);
      mb.addTriangulatedZ(nutWinPos, [], wNutL, true);
      mb.addTriangulatedZ(nutWinNeg, [], wNutL, true);
      mb.addWallLoop(saddleKeyed, wNutL, wMid0, false);
      mb.addWallLoop(nutWinPos, wNutL, wMid0, true);
      mb.addWallLoop(nutWinNeg, wNutL, wMid0, true);
    }

    // Step at wMid0: upper bolt stem channels & 6 mm lower blind tip-relief channels open (+w) into centered nut pockets!
    mb.addTriangulatedZ(stemOnlyPos, [], wMid0, true);
    mb.addTriangulatedZ(stemOnlyNeg, [], wMid0, true);
    mb.addTriangulatedZ(tipClearPos, [], wMid0, true);
    mb.addTriangulatedZ(tipClearNeg, [], wMid0, true);

    // Saddle Body Center Core [wMid0 .. wMid1]: open M4 clamp-bolt stem + nut + 6 mm tip relief!
    mb.addWallLoop(saddleSlottedKeyed, wMid0, wMid1, false);

    // Step at wMid1: upper bolt stem & lower tip relief close (-w, 4.6 mm bridge), while nut insertion windows stay open to +X!
    mb.addTriangulatedZ(stemOnlyPos, [], wMid1, false);
    mb.addTriangulatedZ(stemOnlyNeg, [], wMid1, false);
    mb.addTriangulatedZ(tipClearPos, [], wMid1, false);
    mb.addTriangulatedZ(tipClearNeg, [], wMid1, false);

    // Saddle Body Right Cheek [wMid1 .. wBody1]: keyed -> 45-deg return loft -> flat outer + nut insertion windows!
    mb.addWallLoop(saddleKeyed, wMid1, wKeelR1, false);
    addLoftWallLoop(mb, saddleKeyed, saddleOuter, wKeelR1, wKeelR0, false);
    mb.addWallLoop(saddleOuter, wKeelR0, wBody1, false);
    mb.addWallLoop(nutWinPos, wMid1, wBody1, true);
    mb.addWallLoop(nutWinNeg, wMid1, wBody1, true);

    // Step at wBody1: U-saddle steps inward to Right Ear (excluding nut windows, faces +w!)
    mb.addTriangulatedZ(saddleAboveEar, [nutWinPos, nutWinNeg], wBody1, true);

    // Right Ear: [wBody1 .. wR1] solid -> [wR1 .. wR2] vertical Y-slot -> [wR2 .. wTotal] solid
    mb.addWallLoop(earFullPoly, wBody1, wR1, false);
    mb.addTriangulatedZ(earSlotStrip, [], wR1, true);
    mb.addWallLoop(earFrontPillar, wR1, wR2, false);
    mb.addWallLoop(earRearPillar, wR1, wR2, false);
    mb.addTriangulatedZ(earSlotStrip, [], wR2, false);
    mb.addWallLoop(earFullPoly, wR2, wTotal, false);
    mb.addTriangulatedZ(earFullPoly, [], wTotal, true);

    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'motor_rear_cradle',
      name: `${params.motorName} Self-Aligning V-Track Rear Support Cradle`,
      category: 'motor',
      filename: '11_motor_rear_cradle.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_GF_RED', 'Directly cradles the hot 775 DC motor can (65–80°C under load) — 95–100°C HDT & high stiffness prevent motor sag or softening.'),
      assemblyTransform: {
        position: [mc.centerX - mc.earHalfX, kin.motorY, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-28, 38, 18],
      printOrientationNote: 'ABS-GF — Red (41200). Print flat on its side at Z=0 (4 walls, 35% gyroid, ZERO supports — 45° V-keel, X-centering teeth, and 4.6 mm bolt slots print cleanly!). Integral 45° underside keel drops directly into the base deck V-track (locks X & yaw while gliding ±3 mm along Y), and raised top stops self-align 11b_motor_clamp_strap.'
    }));

    // 1b. PRINTABLE: Bolted Top Motor Clamp Strap (11b_motor_clamp_strap.stl)
    //     Slots directly between 11_motor_rear_cradle's raised Y-stops and engages its 45-deg
    //     X-centering teeth via matching notched outer ear ends (zero X/Y drift during assembly!)
    {
      const mbCap = new ManifoldMeshBuilder();
      const capW = mc.widthX;
      const capMid0 = capW * 0.5 - chHW;
      const capMid1 = capW * 0.5 + chHW;
      const cKeyL0 = Math.max(0.6, capW * 0.5 - mt.keelTopHalfW);
      const cKeyL1 = Math.min(capMid0 - 0.15, capW * 0.5 - mt.keelBotHalfW);
      const cKeyR1 = Math.max(capMid1 + 0.15, capW * 0.5 + mt.keelBotHalfW);
      const cKeyR0 = Math.min(capW - 0.6, capW * 0.5 + mt.keelTopHalfW);
      const zCapBot = zTop + 0.4; // 0.4 mm clamping compression gap!
      const zEarTop = zCapBot + 6.0;
      const outerR = motorR + 3.8;
      // Keep outer arch STRICTLY clear of the M4 hex bolt head corners (4.04 mm + 0.65 mm wrench margin!) on every motor preset!
      const boltHeadClear = Math.max(chHW + 0.8, kin.boltHexAF / Math.sqrt(3) + 0.65);
      const aEarMin = Math.asin(Math.max(-0.9, Math.min(0.9, (zEarTop - zCenter) / outerR)));
      const aEarLim = Math.acos(Math.max(-0.95, Math.min(0.95, (boltDY - boltHeadClear) / outerR)));
      const aEar = Math.max(aEarMin, aEarLim);

      const innerArcPts = [];
      for (let i = 0; i <= segs; i++) {
        const a = Math.PI - (i / segs) * Math.PI;
        const px = Math.cos(a) * motorR;
        const pz = zCenter + Math.sin(a) * motorR;
        if (pz > zCapBot + 0.05) innerArcPts.push({ x: px, y: pz });
      }
      const xInnerStart = Math.sqrt(Math.max(1, motorR * motorR - (zCapBot - zCenter) ** 2));
      const innerArch = [{ x: -xInnerStart, y: zCapBot }, ...innerArcPts, { x: xInnerStart, y: zCapBot }];

      const outerArch = Array.from({ length: segs + 1 }, (_, i) => {
        const a = aEar + (i / segs) * (Math.PI - 2 * aEar);
        return { x: Math.cos(a) * outerR, y: zCenter + Math.sin(a) * outerR };
      });

      const strapNotchedY = strapHalfY - keyDepthY; // Exact uniform `tol` clearance against cradle's centering teeth!
      const makeStrapSolid = (endY) => ensureCCW2D([
        { x: -endY, y: zCapBot },
        { x: -boltDY - chHW, y: zCapBot },
        { x: -boltDY + chHW, y: zCapBot },
        ...innerArch,
        { x: boltDY - chHW, y: zCapBot },
        { x: boltDY + chHW, y: zCapBot },
        { x: endY, y: zCapBot },
        { x: endY, y: zEarTop },
        { x: boltDY + chHW, y: zEarTop },
        { x: boltDY - chHW, y: zEarTop },
        ...outerArch,
        { x: -boltDY + chHW, y: zEarTop },
        { x: -boltDY - chHW, y: zEarTop },
        { x: -endY, y: zEarTop }
      ]);

      const strapOuter = makeStrapSolid(strapHalfY);
      const strapNotched = makeStrapSolid(strapNotchedY);

      const strapMidCenter = ensureCCW2D([
        { x: -boltDY + chHW, y: zCapBot },
        ...innerArch,
        { x: boltDY - chHW, y: zCapBot },
        { x: boltDY - chHW, y: zEarTop },
        ...outerArch,
        { x: -boltDY + chHW, y: zEarTop }
      ]);
      const strapMidLeft = ensureCCW2D([
        { x: -strapNotchedY, y: zCapBot }, { x: -boltDY - chHW, y: zCapBot },
        { x: -boltDY - chHW, y: zEarTop }, { x: -strapNotchedY, y: zEarTop }
      ]);
      const strapMidRight = ensureCCW2D([
        { x: boltDY + chHW, y: zCapBot }, { x: strapNotchedY, y: zCapBot },
        { x: strapNotchedY, y: zEarTop }, { x: boltDY + chHW, y: zEarTop }
      ]);
      const strapSlotL = ensureCCW2D([
        { x: -boltDY - chHW, y: zCapBot }, { x: -boltDY + chHW, y: zCapBot },
        { x: -boltDY + chHW, y: zEarTop }, { x: -boltDY - chHW, y: zEarTop }
      ]);
      const strapSlotR = ensureCCW2D([
        { x: boltDY - chHW, y: zCapBot }, { x: boltDY + chHW, y: zCapBot },
        { x: boltDY + chHW, y: zEarTop }, { x: boltDY - chHW, y: zEarTop }
      ]);

      mbCap.addTriangulatedZ(strapOuter, [], 0, false);
      mbCap.addWallLoop(strapOuter, 0, cKeyL0, false);
      addLoftWallLoop(mbCap, strapOuter, strapNotched, cKeyL0, cKeyL1, false);
      mbCap.addWallLoop(strapNotched, cKeyL1, capMid0, false);
      mbCap.addTriangulatedZ(strapSlotL, [], capMid0, true);
      mbCap.addTriangulatedZ(strapSlotR, [], capMid0, true);
      mbCap.addWallLoop(strapMidLeft, capMid0, capMid1, false);
      mbCap.addWallLoop(strapMidCenter, capMid0, capMid1, false);
      mbCap.addWallLoop(strapMidRight, capMid0, capMid1, false);
      mbCap.addTriangulatedZ(strapSlotL, [], capMid1, false);
      mbCap.addTriangulatedZ(strapSlotR, [], capMid1, false);
      mbCap.addWallLoop(strapNotched, capMid1, cKeyR1, false);
      addLoftWallLoop(mbCap, strapNotched, strapOuter, cKeyR1, cKeyR0, false);
      mbCap.addWallLoop(strapOuter, cKeyR0, capW, false);
      mbCap.addTriangulatedZ(strapOuter, [], capW, true);
      mbCap.ensureOutwardWinding();

      parts.push(createPart({
        id: 'motor_clamp_strap',
        name: `${params.motorName} Self-Centering Top Retention Clamp Strap`,
        category: 'motor',
        filename: '11b_motor_clamp_strap.stl',
        mesh: mbCap,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_GF_RED', 'Direct contact with the warm 775 motor housing — high HDT and zero bolt-clamping creep.', { alt: true }),
        assemblyTransform: {
          position: [mc.centerX - capW * 0.5, kin.motorY, 0],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: [-28, 38, 56],
        printOrientationNote: 'ABS-GF — Red (41200). Print flat on its side at Z=0 (4 walls, ZERO supports!). Notched ear ends drop straight into 11_motor_rear_cradle\'s raised Y-stops and 45° X-centering teeth to self-align on both axes before bolting.'
      }));
    }
  }

  // =========================================================================
  // 2. PRINTABLE (Optional): Bolted 3-Point Dry Upper-Right Secondary GT2 Belt Safety Cover
  //    Encloses the 60T driven pulley, ±3.5 mm slotted 20T motor pulley, drive shaft end,
  //    AND GT2 backside idler tensioner with >= 2.8 mm internal clearance, and bolts solidly
  //    onto cframe_drive_spine via 3 full-depth corner mounting bosses (ZERO floating!).
  // =========================================================================
  if (params.includeBeltCover) {
    const mb = new ManifoldMeshBuilder();
    const wallT = 3.2;
    const coverDepth = kin.beltCoverOuterX - kin.spineOuterX;
    const gt = kin.gt2Tensioner;
    const [bRearTop, bRearBot, bFrontTop] = kin.beltCoverBolts;

    const rDrvClear = kin.drivenPulleyFlangeR + 5.0;
    const rMotClear = Math.max(kin.motorPulleyFlangeR + 6.5, 19.0);
    const y0 = Math.min(kin.pDrive.y - rDrvClear, bFrontTop.y - 6.0);
    const y1 = Math.max(kin.motorY + gt.motorSlotTravel + rMotClear + 2.0, bRearTop.y + 6.0);
    // Keep bottom cleanly clear of the flush rear base top deck (Z = tableBottomZ)!
    const z0 = Math.max(
      kin.tableBottomZ + 2.0,
      Math.min(kin.pDrive.z - Math.max(rDrvClear, rMotClear) - 1.5, bRearBot.z - 5.5)
    );
    const z1 = Math.min(
      kin.zMotorTop - 0.6,
      Math.max(
        kin.pDrive.z + Math.max(rDrvClear, rMotClear) + 2.0,
        gt.zMax + gt.idlerFlangeR + wallT + 1.8,
        bRearTop.z + 5.5,
        bFrontTop.z + 5.5
      )
    );

    const outerCover = makeRoundedRect2D(
      0.5 * (y0 + y1),
      0.5 * (z0 + z1),
      y1 - y0,
      z1 - z0,
      6.0,
      6
    );

    // Notched inner cavity leaves 3 solid full-depth perimeter mounting boss pads around
    // bRearTop, bRearBot, and bFrontTop while clearing the 20T & 60T pulleys by >= 4.5 mm!
    const inY0 = y0 + wallT;
    const inY1 = y1 - wallT;
    const inZ0 = z0 + wallT;
    const inZ1 = z1 - wallT;
    const bossPad = 5.2; // >= 3.0 mm solid PETG wall around M4 through-bore!
    const notchRearY = Math.min(inY1 - 4.0, bRearTop.y - bossPad);
    const notchRearTopZ = Math.min(inZ1 - 4.0, bRearTop.z - bossPad);
    const notchRearBotZ = Math.max(inZ0 + 4.0, bRearBot.z + bossPad);
    const notchFrontY = Math.max(inY0 + 4.0, bFrontTop.y + bossPad);
    const notchFrontTopZ = Math.min(inZ1 - 4.0, bFrontTop.z - bossPad);

    const innerCavity = ensureCCW2D([
      { x: inY0,        y: inZ0 },
      { x: notchRearY,  y: inZ0 },
      { x: notchRearY,  y: notchRearBotZ },
      { x: inY1,        y: notchRearBotZ },
      { x: inY1,        y: notchRearTopZ },
      { x: notchRearY,  y: notchRearTopZ },
      { x: notchRearY,  y: inZ1 },
      { x: notchFrontY, y: inZ1 },
      { x: notchFrontY, y: notchFrontTopZ },
      { x: inY0,        y: notchFrontTopZ }
    ]);

    const coverBoltHoles = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, kin.boltHoleR, 22));

    const ventSlots = [
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z - 9, kin.motorY - 16, kin.pDrive.z - 9, 4.0, 6),
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z,     kin.motorY - 16, kin.pDrive.z,     4.0, 6),
      makeSlot2D(kin.pDrive.y + 18, kin.pDrive.z + 9, kin.motorY - 16, kin.pDrive.z + 9, 4.0, 6)
    ];

    const ci = kin.beltCoverInterlock;
    const spigotBaseRings = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, ci.spigotR, 28));
    const spigotTipRings = kin.beltCoverBolts.map(b => makeCircle2D(b.y, b.z, ci.spigotR - ci.spigotChamf, 28));

    // Layer 0 [0 .. wallT]: Closed outer face with cooling vents + 3 bolt bores
    mb.addTriangulatedZ(outerCover, [...ventSlots, ...coverBoltHoles], 0, false);
    mb.addWallLoop(outerCover, 0, wallT, false);
    ventSlots.forEach(v => mb.addWallLoop(v, 0, wallT, true));
    coverBoltHoles.forEach(h => mb.addWallLoop(h, 0, wallT, true));

    // Step at wallT: interior belt cavity opens (+z) while cooling vents remain through-slots inside innerCavity!
    mb.addTriangulatedZ(innerCavity, ventSlots, wallT, true);

    // Layer 1 [wallT .. coverDepth]: Perimeter walls & 3 solid corner mounting boss pads
    mb.addWallLoop(outerCover, wallT, coverDepth, false);
    mb.addWallLoop(innerCavity, wallT, coverDepth, true);
    coverBoltHoles.forEach(h => mb.addWallLoop(h, wallT, coverDepth, true));

    // Step at coverDepth: mating rim seats flush on spineOuterX while 3 concentric self-centering spigots rise UP (+z)!
    mb.addTriangulatedZ(outerCover, [innerCavity, ...spigotBaseRings], coverDepth, true);
    const zSpigotChamf = coverDepth + ci.spigotH - ci.spigotChamf;
    const zSpigotTop = coverDepth + ci.spigotH;
    kin.beltCoverBolts.forEach((_, i) => {
      mb.addWallLoop(spigotBaseRings[i], coverDepth, zSpigotChamf, false);
      addLoftWallLoop(mb, spigotBaseRings[i], spigotTipRings[i], zSpigotChamf, zSpigotTop, false);
      mb.addWallLoop(coverBoltHoles[i], coverDepth, zSpigotTop, true);
      mb.addTriangulatedZ(spigotTipRings[i], [coverBoltHoles[i]], zSpigotTop, true);
    });
    mb.ensureOutwardWinding();
    mb.transformInPlace((x, y, z) => [-x, y, z]);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'belt_safety_cover',
      name: 'Self-Locating 3-Point Secondary GT2 Motor Belt Safety Cover',
      category: 'motor',
      filename: '12_upper_belt_cover.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      ...partFilamentSpec('ABS_BLACK', 'Heat-resistant enclosure right beside the 775 motor shaft & GT2 belt bay; tough satin black shroud.', { alt: true }),
      opacity: 0.92,
      cutawayGroup: true,
      assemblyTransform: {
        position: [kin.beltCoverOuterX, 0, 0],
        rotation: SIDE_PROFILE_NEG
      },
      explodedOffset: [98, 0, 0],
      printOrientationNote: 'ABS — Black (40101). Print flat on its closed outer face (Z=0, 3–4 walls, ZERO supports!). 3 raised chamfered alignment spigots around the corner bolt bosses drop straight into matching 45° sockets on 03_cframe_drive_spine.stl so the cover self-centers while you thread the 3 M4 bolts.'
    }));
  }

  // =========================================================================
  // 2b. PRINTABLE: Secondary GT2 Belt Tensioner System (12a Block, 12b Knob,
  //     12c Flanged Backside Idler over On-Hand 624ZZ, 12d Stepped Retainer Spacer)
  // =========================================================================
  {
    const gt = kin.gt2Tensioner;
    const tol = params.slidingClearance;
    const gt2IdlerSpinRatio = kin.drivenPulleyPitchR / (gt.idlerR + 0.7);
    const gt2BoltLen = Math.max(40, Math.ceil((kin.zMotorTop - (gt.zMin + gt.blockTopH) + 9.0) / 5) * 5);

    // 2b-i. Sliding Carriage Block (12a_gt2_tensioner_block.stl)
    //       Slim 2.0 mm -X flange + flush-recessed 3.2 mm M4 hex bolt-head socket stays 100% clear of P7/P8!
    {
      const mb = new ManifoldMeshBuilder();
      const flangeT = gt.flangeT;
      const hexD = 3.2; // Recessed cleanly into body so the 2.8 mm M4 hex head stays 100% flush inside X = spineInnerX - 2.0!
      const blockW = gt.slotW - 2 * tol;
      const blockH = gt.blockBotH + gt.blockTopH;
      const blockThick = kin.spineThick + 0.35; // 0.35 mm proud on +X side so M4 axle clamps spacer without binding spine!
      const totalW = flangeT + blockThick;

      const flangeRect = makeRoundedRect2D(0, 0, blockW + gt.flangePadY * 2, blockH + 4.0, 2.0, 4);
      const bodyRect = makeRoundedRect2D(0, 0, blockW, blockH, 1.5, 4);
      const m4Bore = makeCircle2D(0, 0, kin.m4HoleR, 28);
      const m4Hex = makeHex2D(0, 0, kin.m4HexAF);

      addStackedZLayers(mb, [
        { zLow: 0, zHigh: flangeT, outer: flangeRect, holes: [m4Hex] },
        { zLow: flangeT, zHigh: hexD, outer: bodyRect, holes: [m4Hex] },
        { zLow: hexD, zHigh: totalW, outer: bodyRect, holes: [m4Bore] }
      ]);
      mb.ensureOutwardWinding();

      parts.push(createPart({
        id: 'gt2_tensioner_block',
        name: 'Secondary GT2 Belt Tensioner Sliding Block',
        category: 'motor',
        filename: '12a_gt2_tensioner_block.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth unfilled ABS slides cleanly in the ABS-GF rear spine track right next to the warm motor with zero creep.'),
        assemblyTransform: {
          position: [kin.spineInnerX - flangeT, gt.y, gt.zActive],
          rotation: SIDE_PROFILE_POS
        },
        explodedOffset: [-26, 4, 24],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (4 walls, -X flange & M4 hex socket down, ZERO supports). Smooth unfilled ABS slides cleanly in the ABS-GF rear tensioner slot.'
      }));
    }

    // 2b-ii. Knurled M5 Top GT2 Belt Tensioner Knob (12b_gt2_tensioner_knob.stl)
    //        Press an M5×45 hex bolt head into the top socket; threads down through the captive M5 nut
    //        in the rear spine top bridge, pushing 12a downward into the GT2 belt as you turn clockwise!
    {
      const mb = new ManifoldMeshBuilder();
      const knobH = 9.0;
      const stemH = 3.0;
      const hexD = 4.2;
      addKnurledKnob(mb, {
        outerR: 11.5,
        fluteDepth: 1.3,
        flutes: 14,
        height: knobH,
        stemR: 5.8,
        stemHeight: stemH,
        boreR: 2.75,
        hexAF: 8.35,
        hexDepth: hexD
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      const zTip = gt.zActive + gt.blockTopH;
      const zKnobTop = zTip + gt2BoltLen + hexD;

      parts.push(createPart({
        id: 'gt2_tensioner_knob',
        name: 'Knurled Secondary GT2 Belt Tensioner Knob (M5)',
        category: 'motor',
        filename: '12b_gt2_tensioner_knob.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('PLA_TOUGH_YELLOW', 'High-visibility safety-yellow adjustment knob on the cool top exterior above the belt bay.'),
        assemblyTransform: {
          position: [kin.leadCenterX, gt.y, zKnobTop],
          rotation: [Math.PI, 0, 0]
        },
        explodedOffset: [0, 4, 64],
        printOrientationNote: `PLA Tough+ — Yellow (12401). Print flat on Z=0 (5 walls). Press an M5×${gt2BoltLen} hex bolt head into the top socket and thread down through the spine's captive M5 nut (turn CW to tighten GT2 belt!).`
      }));
    }

    // 2b-iii. Flanged Smooth GT2 Backside Idler Pulley (12c_gt2_tensioner_idler.stl, houses 1× 624ZZ w/ Snap-Fit Lip!)
    {
      const mb = new ManifoldMeshBuilder();
      const pocketDepth = gt.pocketDepth;
      const snapLip = kin.miniBearingSnapLip;
      addGroovedPulley(mb, {
        outerR: gt.idlerFlangeR,
        grooveR: gt.idlerR,
        width: gt.idlerW,
        flangeThick: 1.5,
        grooveType: 'flat',
        boreR: 4.1, // Clears M4 Nyloc/washer while retaining 624ZZ outer race!
        bearingPocketR: gt.bearingPocketR,
        bearingPocketDepth: pocketDepth,
        bearingSnapLip: snapLip,
        doubleBearingPocket: false,
        lipChamfer: 0.35,
        segments: 48
      });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_tensioner_idler',
        name: `Secondary GT2 Backside Tensioner Idler (624ZZ${snapLip > 0.01 ? ', Snap-Fit' : ''})`,
        category: 'motor',
        filename: '12c_gt2_tensioner_idler.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Smooth non-abrasive belt contact (no fibers to wear GT2 backing), heat-resistant inside belt bay, and ductile enough to snap-fit the 624ZZ bearing cleanly.'),
        assemblyTransform: {
          position: [kin.beltPlaneX + gt.idlerW * 0.5, gt.y, gt.zActive],
          rotation: [0, -Math.PI * 0.5, 0]
        },
        explodedOffset: [64, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.idlerW * 0.5],
          speedMultiplier: +gt2IdlerSpinRatio // Local +z points -X, so + spins CW in (Y,Z) (opposite to CCW driven/motor!)
        },
        printOrientationNote: snapLip > 0.01
          ? `ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 4 walls, 624ZZ snap-fit pocket UP — ZERO supports!). Press one 624ZZ (4×13×5 mm) bearing past the ${snapLip.toFixed(2)} mm snap lip until it clicks home so the roller cannot slide off.`
          : 'ABS — Black (40101). Print flat on Z=0 (0.16 mm layers, 624ZZ bearing pocket UP — ZERO supports!). Press one on-hand 624ZZ (4×13×5 mm) bearing into the pocket.'
      }));
    }

    // 2b-iv. Stepped Spine-Capturing Spacer Sleeve (12d_gt2_idler_spacer.stl)
    //        Ø18 mm base flange overlaps the 14 mm spine slot with 0.35 mm free-sliding clearance
    //        while the Ø7 mm top hub passes cleanly past the snap lip to press strictly against the 624ZZ inner race!
    {
      const mb = new ManifoldMeshBuilder();
      const xStart = kin.spineOuterX + 0.35;
      const xEnd = kin.beltPlaneX - gt.idlerW * 0.5 + gt.bearingFaceOffset - 0.02;
      const spacerLen = Math.max(1.6, xEnd - xStart);
      const flangeH = Math.min(1.6, spacerLen * 0.52);
      const rFlange = gt.slotW * 0.5 + 2.0; // Ø18 mm captures +X face of 14 mm spine slot!
      const rHub = 3.5;                     // Ø7.0 mm presses strictly against 624ZZ inner race!
      const rBore = kin.m4HoleR;

      addRevolveProfile(mb, [
        { r: rBore, z: 0 },
        { r: rFlange - 0.25, z: 0 },
        { r: rFlange, z: 0.25 },
        { r: rFlange, z: flangeH - 0.2 },
        { r: rFlange - 0.2, z: flangeH },
        { r: rHub, z: flangeH },
        { r: rHub, z: spacerLen - 0.2 },
        { r: rHub - 0.2, z: spacerLen },
        { r: rBore, z: spacerLen }
      ], { segments: 36, closedLoop: true });
      mb.ensureOutwardWinding();
      mb.shiftToBedOrigin(true);

      parts.push(createPart({
        id: 'gt2_idler_spacer',
        name: 'GT2 Tensioner Retainer Flange & 624ZZ Spacer',
        category: 'motor',
        filename: '12d_gt2_idler_spacer.stl',
        mesh: mb,
        printable: true,
        qty: 1,
        ...partFilamentSpec('ABS_BLACK', 'Zero compressive creep under M4 axle clamping right inside the warm GT2 motor bay.', { alt: true }),
        assemblyTransform: {
          position: [xStart, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [46, 4, 24],
        printOrientationNote: 'ABS — Black (40101). Print flat on Z=0 (wide Ø18 mm retaining flange down, Ø7 mm bearing hub UP — ZERO supports!). Captures 12a on the +X side and reaches past the snap lip onto the 624ZZ inner race.'
      }));
    }

    // 2b-v. NON-PRINTED REFERENCE: 624ZZ Bearing for GT2 Tensioner (bolts & nuts built in fasteners.js)
    {
      const bmb = new ManifoldMeshBuilder();
      addTube(bmb, 0, 0, 0, gt.bearingW, gt.bearingOD * 0.5, gt.bearingID * 0.5, 28, 0.3, 0.2);
      bmb.ensureOutwardWinding();
      parts.push(createPart({
        id: 'ref_gt2_tensioner_bearing',
        name: 'Secondary GT2 Tensioner Bearing (624ZZ)',
        category: 'hardware',
        filename: 'ref_gt2_tensioner_bearing.stl',
        mesh: bmb,
        printable: false,
        qty: 1,
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
        assemblyTransform: {
          position: [kin.beltPlaneX - gt.idlerW * 0.5 + gt.bearingFaceOffset, gt.y, gt.zActive],
          rotation: [0, Math.PI * 0.5, 0]
        },
        explodedOffset: [56, 4, 24],
        animation: {
          axis: 'z',
          pivot: [0, 0, gt.bearingW * 0.5],
          speedMultiplier: -gt2IdlerSpinRatio
        }
      }));
    }
  }

  // =========================================================================
  // 3. NON-PRINTED REFERENCE: 775 DC Motor (High & Dry at the rear!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    addCylinder(mb, 0, 0, -params.motorLength, 0, params.motorOD * 0.5, 40, 1.5, 1.0);
    addCylinder(mb, 0, 0, 0, 4.5, params.motorBossOD * 0.5, 28, 0, 0.4);
    addCylinder(mb, 0, 0, 4.5, 4.5 + params.motorShaftLength, params.motorShaftOD * 0.5, 20, 0, 0.3);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_motor_775',
      name: `${params.motorName} Motor (Ø${params.motorOD} × ${params.motorLength} mm — Above Waterline)`,
      category: 'hardware',
      filename: 'ref_motor.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.82,
      assemblyTransform: {
        position: [kin.motorMountFaceX, kin.motorY, kin.motorZ],
        rotation: [0, Math.PI * 0.5, 0]
      },
      explodedOffset: [-52, 26, 12]
    }));
  }

  // =========================================================================
  // 4. NON-PRINTED REFERENCE: 20T Aluminum GT2 Motor Pulley (B07JKT5BZQ!)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const beltSlotW = params.beltWidth + 1.0;
    const flangeT = 1.4;
    addToothedPulley(mb, {
      teeth: params.motorPulleyTeeth,
      pitch: 2.0,
      toothDepth: 0.72,
      beltWidth: beltSlotW,
      flangeThick: flangeT,
      flangeMargin: 1.8,
      boreR: params.motorShaftOD * 0.5,
      hubR: Math.max(params.motorShaftOD * 0.5 + 3.0, 6.2),
      hubHeight: 4.5,
      flangeSegs: 40,
      boreSegs: 24
    });
    mb.ensureOutwardWinding();
    mb.shiftToBedOrigin(true);

    const localBeltCenterZ = flangeT + beltSlotW * 0.5;
    const flipInboard = Boolean(kin.motorPulleyHubInboard);
    parts.push(createPart({
      id: 'ref_motor_gt2_pulley',
      name: `Motor GT2 Pulley (${params.motorPulleyTeeth}T, Ø${params.motorShaftOD} mm bore${flipInboard ? ', Hub Inboard' : ''})`,
      category: 'hardware',
      filename: 'ref_motor_gt2_pulley.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0xe2e8f0,
      roughness: 0.24,
      metalness: 0.9,
      assemblyTransform: flipInboard
        ? { position: [kin.beltPlaneX + localBeltCenterZ, kin.motorY, kin.motorZ], rotation: [0, -Math.PI * 0.5, 0] }
        : { position: [kin.beltPlaneX - localBeltCenterZ, kin.motorY, kin.motorZ], rotation: [0, Math.PI * 0.5, 0] },
      explodedOffset: [66, 14, 0],
      animation: {
        axis: 'z',
        pivot: [0, 0, localBeltCenterZ],
        speedMultiplier: flipInboard ? -kin.gearRatio : +kin.gearRatio
      }
    }));
  }

  // =========================================================================
  // 5. NON-PRINTED REFERENCE: Secondary Closed-Loop GT2 Motor Timing Belt
  //    Dynamically tracks the exact deflected path under 12c_gt2_tensioner_idler!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const outerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.outerLoop, 1e-3));
    const innerBelt = ensureCCW2D(cleanPoly2D(kin.secondaryBelt.innerLoop, 1e-3));
    mb.addExtrudedPolygonWithHoles(outerBelt, [innerBelt], 0, params.beltWidth);
    mb.ensureOutwardWinding();

    parts.push(createPart({
      id: 'ref_gt2_belt',
      name: `Secondary GT2-${kin.motorBeltLengthMm}mm Motor Belt (${Math.round(kin.secondaryBelt.lengthMm)} mm active, ${kin.secondaryBelt.motorWrapDeg.toFixed(0)}° pinion wrap)`,
      category: 'hardware',
      filename: 'ref_gt2_belt.stl',
      mesh: mb,
      printable: false,
      qty: 1,
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.04,
      assemblyTransform: {
        position: [kin.beltPlaneX - params.beltWidth * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [76, 8, 0]
    }));
  }

  return parts;
}
