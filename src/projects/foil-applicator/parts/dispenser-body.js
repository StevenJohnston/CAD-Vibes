/**
 * Stained Glass Copper Foil Applicator — Structural Body Parts:
 *   1. Wide Tabletop Weighted Base Plate (with underside penny/washer ballast pockets + fid dock)
 *   2. Main Upright Dispenser Spine & Liner Peeler Wall (prints flat on Z=0, zero supports)
 *   3. Interchangeable Precision Foil-Width & Glass-Edge Centering Channel Insert
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeRoundedRect2D,
  makeHex2D,
  makeSlot2D
} from '../../../cad/geom2d.js';
import { addStackedZLayers } from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

// Proper right-handed Euler XYZ rotations mapping flat print-bed meshes into CAD assembly space:
//   SIDE_PROFILE_POS = [PI/2, PI/2, 0]: local (u, v, w) -> CAD (+w, +u, +v)
//   EXTRUDE_Y_POS    = [PI/2, 0, 0]:    local (x, y, z) -> CAD (+x, -z, +y)
const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];
const EXTRUDE_Y_POS = [Math.PI * 0.5, 0, 0];

export function buildDispenserBody(params, layout) {
  const parts = [];

  // =========================================================================
  // 1. PRINTABLE: Wide Tabletop Weighted Base Plate (flat on Z = 0)
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      baseWidth,
      baseMinY,
      baseMaxY,
      baseH,
      baseSlotDepth,
      spineOuterX,
      spineInnerX,
      spineFootYMin,
      spineFootYMax,
      fidDock
    } = layout;

    const fit = params.fitClearance;
    const baseCY = 0.5 * (baseMinY + baseMaxY);
    const baseLenY = baseMaxY - baseMinY;
    const outerPoly = makeRoundedRect2D(0, baseCY, baseWidth, baseLenY, 8.0, 8);

    // Top spine keyway receiver slot (strictly inside outerPoly)
    const slotW = (spineInnerX - spineOuterX) + fit * 2;
    const slotCX = 0.5 * (spineOuterX + spineInnerX);
    const slotLen = (spineFootYMax - spineFootYMin) + fit * 2;
    const slotCY = 0.5 * (spineFootYMin + spineFootYMax);
    const spineSlotPoly = makeRoundedRect2D(slotCX, slotCY, slotW, slotLen, 1.4, 4);

    const topHoles = [spineSlotPoly];
    if (params.includeBurnisherFid && fidDock) {
      topHoles.push(makeRoundedRect2D(fidDock.cx, fidDock.cy, fidDock.width, fidDock.length, 2.2, 4));
    }

    const zSlotFloor = baseH - baseSlotDepth;
    const ballastDepth = Math.min(4.2, zSlotFloor - 1.5);

    const layers = [];
    if (params.includeWeightedCavities && ballastDepth >= 1.8) {
      // 3 underside circular ballast pockets (Ø20.5 mm — fits US pennies or M10 fender washers)
      const pocketR = Math.min(10.25, baseWidth * 0.5 - 5.0);
      const ballastX = Math.max(0, Math.min(4.0, baseWidth * 0.5 - pocketR - 4.5));
      const ySpan = Math.max(50, baseLenY - 46);
      const ballastYs = [
        baseCY - ySpan * 0.36,
        baseCY,
        baseCY + ySpan * 0.36
      ];
      const botHoles = ballastYs.map(py => makeCircle2D(ballastX, py, pocketR, 36));

      layers.push({ zLow: 0, zHigh: ballastDepth, outer: outerPoly, holes: botHoles });
      layers.push({ zLow: ballastDepth, zHigh: zSlotFloor, outer: outerPoly, holes: [] });
      layers.push({ zLow: zSlotFloor, zHigh: baseH, outer: outerPoly, holes: topHoles });
    } else {
      layers.push({ zLow: 0, zHigh: zSlotFloor, outer: outerPoly, holes: [] });
      layers.push({ zLow: zSlotFloor, zHigh: baseH, outer: outerPoly, holes: topHoles });
    }

    addStackedZLayers(mb, layers);

    parts.push(createPart({
      id: 'foiler_weighted_base',
      name: 'Tabletop Weighted Base Plate',
      category: 'chassis',
      filename: '01_tabletop_weighted_base.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x334155,
      roughness: 0.48,
      metalness: 0.14,
      assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
      explodedOffset: [0, 0, -26],
      printOrientationNote: params.includeWeightedCavities
        ? 'Print flat on Z=0 (zero supports). Drop stacks of US pennies or M10 washers into the 3 underside ballast pockets for rock-solid bench weight.'
        : 'Print flat on Z=0 (zero supports). Keyway channel grips the upright dispenser spine rigidly.'
    }));
  }

  // =========================================================================
  // 2. PRINTABLE: Main Upright Dispenser Spine & Liner Peeler Wall
  //    Printed flat on its -X face (Z_print = 0 .. spineThick) for round XY holes & zero supports!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      spineThick,
      spineOuterX,
      baseH,
      spineBotZ,
      spineFootYMin,
      spineFootYMax,
      spineFrontY,
      spoolY,
      spoolZ,
      peelY,
      peelZ,
      rollerY,
      rollerZ,
      rollerR,
      guideShelfZ,
      guidePocketWallTopZ,
      guidePocketYMin,
      guidePocketYMax
    } = layout;

    const rSpoolBoss = 19.5;
    const rRollerBoss = Math.max(12.0, rollerR + 2.5);
    const pocketLeadIn = 1.4;
    const frontTopChamfer = 1.6;
    const vBossTop = Math.max(rollerZ + rRollerBoss, guidePocketWallTopZ + 1.2);
    const uRearLip = guidePocketYMin - pocketLeadIn;
    const uRearMid = rollerY + (uRearLip - rollerY) * 0.55;
    const vRearMid = guidePocketWallTopZ + (vBossTop - guidePocketWallTopZ) * 0.72;
    const frontChamferBotZ = baseH + 0.5;
    const frontChamferTopZ = Math.min(guideShelfZ - 2.0, baseH + 4.5);

    // Sleek single CCW silhouette in (u = Y_world, v = Z_world)
    // Includes a deep top-loading drop-in pocket (front & rear walls + lead-in chamfers)
    // so the foil centering guide slides straight down into the spine and cannot shift in Y!
    const outerPts = [
      { x: spineFootYMin, y: spineBotZ },
      { x: spineFootYMax, y: spineBotZ },
      { x: spineFootYMax, y: frontChamferBotZ },
      { x: spineFrontY, y: frontChamferTopZ },
      { x: spineFrontY, y: guidePocketWallTopZ - frontTopChamfer },
      { x: spineFrontY - frontTopChamfer, y: guidePocketWallTopZ },
      { x: guidePocketYMax + pocketLeadIn, y: guidePocketWallTopZ },
      { x: guidePocketYMax, y: guidePocketWallTopZ - pocketLeadIn },
      { x: guidePocketYMax, y: guideShelfZ },
      { x: guidePocketYMin, y: guideShelfZ },
      { x: guidePocketYMin, y: guidePocketWallTopZ - pocketLeadIn },
      { x: uRearLip, y: guidePocketWallTopZ },
      { x: uRearMid, y: vRearMid },
      { x: rollerY, y: vBossTop },
      { x: rollerY - rRollerBoss * 0.92, y: rollerZ + rRollerBoss * 0.85 }
    ];

    // Smooth semicircular top-and-rear crown around the spool spindle boss (spoolY, spoolZ)
    const arcSegs = 20;
    const aStart = 0.35;           // ~20 deg front-upper shoulder
    const aEnd = Math.PI * 1.10;   // ~198 deg rear-lower shoulder
    for (let i = 0; i <= arcSegs; i++) {
      const a = aStart + (i / arcSegs) * (aEnd - aStart);
      outerPts.push({
        x: spoolY + Math.cos(a) * rSpoolBoss,
        y: spoolZ + Math.sin(a) * rSpoolBoss
      });
    }

    // Smooth rear spine curve down to rear foot
    outerPts.push(
      { x: spineFootYMin - 2.0, y: spineBotZ + 26.0 },
      { x: spineFootYMin, y: spineBotZ + 9.0 }
    );

    const outerPoly = ensureCCW2D(outerPts);

    // Through-holes (all strictly inside outerPoly and pairwise disjoint)
    const isPrintedPin = params.rollerMode === 'printed';
    const spindleBoreR = isPrintedPin ? (4.0 + params.fitClearance) : (2.5 + params.fitClearance);
    const rollerBoreR = params.rollerBolt * 0.5 + params.fitClearance;

    const spindleHole = makeCircle2D(spoolY, spoolZ, spindleBoreR, 36);
    const rollerHole = makeCircle2D(rollerY, rollerZ, rollerBoreR, 32);

    // Angled backing-paper liner peel separator slot below the foil feed ramp
    const peelSlot = makeSlot2D(peelY - 5.5, peelZ + 3.2, peelY + 5.5, peelZ - 3.2, 5.2, 10);

    // Sleek weight-relief finger-grip cutout in the lower-rear web (only if ample room)
    const reliefCX = spoolY + 8.0;
    const reliefCY = Math.max(spineBotZ + 18.0, 0.5 * (spineBotZ + spoolZ) - 6.0);
    const reliefHoles = [];
    if (spoolZ - reliefCY > 26 && peelY - reliefCX > 24 && reliefCY - spineBotZ > 15) {
      reliefHoles.push(makeSlot2D(reliefCX - 10.0, reliefCY - 2.0, reliefCX + 10.0, reliefCY + 4.0, 12.0, 12));
    }

    const throughHoles = [spindleHole, rollerHole, peelSlot, ...reliefHoles];

    // Captive hex nut traps on the outer (-X, w = 0..3.6) face when using standard metric bolts
    if (!isPrintedPin) {
      const nutDepth = Math.min(3.8, spineThick * 0.52);
      const spindleNutAF = 8.4; // M5 hex nut
      const rollerNutAF = params.rollerBolt >= 7.5 ? 13.4 : 7.4; // M8 or M4 hex nut
      const nutLayerHoles = [
        makeHex2D(spoolY, spoolZ, spindleNutAF),
        makeHex2D(rollerY, rollerZ, rollerNutAF),
        peelSlot,
        ...reliefHoles
      ];
      addStackedZLayers(mb, [
        { zLow: 0, zHigh: nutDepth, outer: outerPoly, holes: nutLayerHoles },
        { zLow: nutDepth, zHigh: spineThick, outer: outerPoly, holes: throughHoles }
      ]);
    } else {
      addStackedZLayers(mb, [
        { zLow: 0, zHigh: spineThick, outer: outerPoly, holes: throughHoles }
      ]);
    }

    parts.push(createPart({
      id: 'foiler_frame_spine',
      name: 'Main Dispenser Spine & Liner Peeler',
      category: 'chassis',
      filename: '02_foiler_frame_spine.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x475569,
      roughness: 0.44,
      metalness: 0.16,
      cutawayGroup: true,
      assemblyTransform: {
        position: [spineOuterX, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-26, 0, 12],
      printOrientationNote: 'Print flat on its -X cheek (Z=0, zero supports). All axle bores, the angled liner-peel slot, and the top-loading guide pocket print cleanly in XY.'
    }));
  }

  // =========================================================================
  // 3. PRINTABLE: Interchangeable Foil-Width & Glass-Edge Centering Channel
  //    Printed standing on its flat end face (Z_print = 0 .. guideLen) — ZERO supports
  //    and razor-crisp 45° self-centering V-funnel walls!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const {
      spineOuterX,
      spineInnerX,
      guideYMin,
      guideYMax,
      guideShelfZ,
      deckZ,
      foilTrackW,
      glassSlotW
    } = layout;

    const fit = params.fitClearance;
    const guideLen = guideYMax - guideYMin;
    const skirtDrop = 10.0;
    const slotLeadIn = 0.8;
    const guideBaseZ = guideShelfZ - skirtDrop;

    const halfGlass = glassSlotW * 0.5;
    const halfFoil = foilTrackW * 0.5;
    const funnelHalfTop = halfGlass + 4.8;
    const guideHalfBodyX = Math.max(halfFoil + 7.5, funnelHalfTop + 3.2);

    const slotLeftX = spineOuterX - fit;
    const slotRightX = spineInnerX + fit;
    const leftOuterX = Math.min(slotLeftX - 3.8, -guideHalfBodyX);
    const rightOuterX = guideHalfBodyX;

    const yShelf = skirtDrop + fit;
    const yFoilFloor = deckZ - guideBaseZ;
    const yFoilTop = yFoilFloor + 1.3;
    const yGlassNeck = yFoilTop + 5.6;
    const yTop = yGlassNeck + 6.4;

    // Single continuous CCW cross-section in (x = X_world, y = Z_world - guideBaseZ)
    // Lower saddle skirts (with 45° entry lead-ins) straddle both sides of the spine below
    // the pocket floor while the upper body drops cleanly between the spine's front & rear walls.
    const sectionPts = ensureCCW2D([
      { x: leftOuterX, y: 0 },
      { x: slotLeftX - slotLeadIn, y: 0 },
      { x: slotLeftX, y: slotLeadIn },
      { x: slotLeftX, y: yShelf },
      { x: slotRightX, y: yShelf },
      { x: slotRightX, y: slotLeadIn },
      { x: slotRightX + slotLeadIn, y: 0 },
      { x: rightOuterX - 2.8, y: 0 },
      { x: rightOuterX, y: 2.8 },
      { x: rightOuterX, y: yTop - 1.8 },
      { x: rightOuterX - 1.8, y: yTop },
      { x: funnelHalfTop, y: yTop },
      { x: halfGlass, y: yGlassNeck },
      { x: halfGlass, y: yFoilTop + 1.1 },
      { x: halfFoil, y: yFoilTop },
      { x: halfFoil, y: yFoilFloor },
      { x: -halfFoil, y: yFoilFloor },
      { x: -halfFoil, y: yFoilTop },
      { x: -halfGlass, y: yFoilTop + 1.1 },
      { x: -halfGlass, y: yGlassNeck },
      { x: -funnelHalfTop, y: yTop },
      { x: leftOuterX + 1.8, y: yTop },
      { x: leftOuterX, y: yTop - 1.8 }
    ]);

    mb.addExtrudedPolygon(sectionPts, 0, guideLen);

    parts.push(createPart({
      id: 'foiler_guide_insert',
      name: `Foil Centering Guide (${params.foilLabel} / ${params.glassThickness.toFixed(1)}mm Glass)`,
      category: 'guides',
      filename: `03_foil_guide_${params.foilPreset}.stl`,
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0xf59e0b,
      roughness: 0.36,
      metalness: 0.12,
      assemblyTransform: {
        position: [0, guideYMax, guideBaseZ],
        rotation: EXTRUDE_Y_POS
      },
      explodedOffset: [0, 0, 38],
      printOrientationNote: 'Print standing on its flat end face (Z=0, zero supports). Print extra inserts for 3/16", 7/32", and 1/4" foil — drops straight down into the front spine pocket and locks against back-and-forth sliding!'
    }));
  }

  return parts;
}
