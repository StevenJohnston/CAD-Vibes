/**
 * Stained Glass Copper Foil Applicator — Rotating Rollers, Spool Hub, Burnisher Fid & Reference Visuals:
 *   4. Self-Centering Spool Hub Drum (auto-shimmed to center any foil width on X = 0)
 *   5. Knurled Quick-Swap Spool Retainer Cap (optional)
 *   6. Grooved Centering Guide Roller (624ZZ / 608-2RS bearing pocket or printed pin bore)
 *   7. Companion Ergonomic Copper Foil Burnishing Fid (optional)
 *   8. 3D-Printed Pin Axles (included automatically in hardware-free printed-pin mode)
 *   + Non-printed Reference Visuals: Metallic Copper Foil Roll + Ribbon + Liner + Sample Stained Glass Pane
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  ensureCCW2D,
  makeCircle2D,
  makeHex2D
} from '../../../cad/geom2d.js';
import {
  addRevolveProfile,
  addGroovedPulley,
  addStackedZLayers,
  addTube,
  addCylinder
} from '../../../cad/primitives.js';
import { createPart } from '../../../cad/part-contract.js';

const SIDE_PROFILE_POS = [Math.PI * 0.5, Math.PI * 0.5, 0];

export function buildFoilGuideAndRollers(params, layout) {
  const parts = [];
  const isPrintedPin = params.rollerMode === 'printed';
  const {
    spineInnerX,
    spoolY,
    spoolZ,
    spoolR,
    spoolCoreR,
    peelY,
    peelZ,
    rollerY,
    rollerZ,
    rollerR,
    rollerGrooveR,
    rollerWidth,
    guideYMin,
    guideYMax,
    deckZ,
    foilTrackW,
    fidDock
  } = layout;

  const foilW = params.foilWidth;
  const spoolSpinRate = -0.75;
  const rollerSpinRate = spoolSpinRate * (spoolR / Math.max(4, rollerGrooveR));

  // =========================================================================
  // 4. PRINTABLE: Self-Centering Spool Hub Drum (revolved flat on Z = 0)
  //    Left flange thickness dynamically positions the foil roll dead-center on X = 0!
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const xStart = spineInnerX + 0.5;
    const spacerThick = Math.max(2.2, (-foilW * 0.5) - xStart);
    const drumLen = foilW + 1.8;
    const totalH = spacerThick + drumLen;

    const boreR = isPrintedPin ? (4.0 + params.fitClearance + 0.08) : (2.65 + params.fitClearance);
    const coreOuterR = spoolCoreR - 0.45;
    const flangeR = Math.min(spoolR - 4.0, coreOuterR + 6.5);
    const hubInnerWallR = boreR + 5.0;

    // Closed revolved profile with recessed lightening web so it uses minimal filament & prints flat on Z=0
    const prof = [
      { r: boreR, z: 0 },
      { r: flangeR - 0.8, z: 0 },
      { r: flangeR, z: 0.8 },
      { r: flangeR, z: spacerThick - 0.5 },
      { r: coreOuterR, z: spacerThick },
      { r: coreOuterR, z: totalH - 1.2 },
      { r: coreOuterR - 1.2, z: totalH },
      { r: Math.max(hubInnerWallR + 2.0, coreOuterR - 4.5), z: totalH },
      { r: Math.max(hubInnerWallR + 2.0, coreOuterR - 4.5), z: spacerThick + 1.5 },
      { r: hubInnerWallR, z: spacerThick + 1.5 },
      { r: hubInnerWallR, z: totalH },
      { r: boreR, z: totalH }
    ];
    addRevolveProfile(mb, prof, { segments: 72, closedLoop: true });

    parts.push(createPart({
      id: 'foiler_spool_hub',
      name: `Self-Centering Spool Hub (Ø${params.spoolCoreID.toFixed(0)}mm Core)`,
      category: 'rollers',
      filename: '04_spool_hub_drum.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x0ea5e9,
      roughness: 0.38,
      metalness: 0.14,
      assemblyTransform: {
        position: [xStart, spoolY, spoolZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [26, 0, 8],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: spoolSpinRate },
      printOrientationNote: 'Print flange-down on Z=0 (zero supports). Automatically shims any foil width dead-center on X=0.'
    }));
  }

  // =========================================================================
  // 5. PRINTABLE: Knurled Quick-Swap Spool Retainer Cap (optional)
  // =========================================================================
  if (params.includeSpoolCover) {
    const mbClean = new ManifoldMeshBuilder();
    const xCapStart = foilW * 0.5 + 1.2;
    const discR = Math.min(spoolR - 3.0, spoolCoreR + 6.0);
    const boreR = isPrintedPin ? (4.0 + params.fitClearance) : (2.65 + params.fitClearance);

    const discPoly = makeCircle2D(0, 0, discR, 64);
    const borePoly = makeCircle2D(0, 0, boreR, 28);
    const knobR = 16.0;
    const flutes = 16;
    const knurlPts = [];
    for (let i = 0; i < flutes * 2; i++) {
      const a = (i / (flutes * 2)) * Math.PI * 2;
      const r = (i % 2 === 0) ? knobR : (knobR - 1.5);
      knurlPts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    const knurlPoly = ensureCCW2D(knurlPts);

    if (!isPrintedPin) {
      const hexPoly = makeHex2D(0, 0, 8.4); // M5 bolt head or nut grip pocket
      addStackedZLayers(mbClean, [
        { zLow: 0, zHigh: 2.8, outer: discPoly, holes: [borePoly] },
        { zLow: 2.8, zHigh: 8.0, outer: knurlPoly, holes: [borePoly] },
        { zLow: 8.0, zHigh: 12.6, outer: knurlPoly, holes: [hexPoly] }
      ]);
    } else {
      addStackedZLayers(mbClean, [
        { zLow: 0, zHigh: 2.8, outer: discPoly, holes: [borePoly] },
        { zLow: 2.8, zHigh: 12.0, outer: knurlPoly, holes: [borePoly] }
      ]);
    }

    parts.push(createPart({
      id: 'foiler_spool_retainer',
      name: 'Knurled Quick-Swap Spool Retainer Cap',
      category: 'rollers',
      filename: '05_spool_retainer_cap.stl',
      mesh: mbClean,
      printable: true,
      qty: 1,
      color: 0x38bdf8,
      roughness: 0.36,
      metalness: 0.14,
      assemblyTransform: {
        position: [xCapStart, spoolY, spoolZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [58, 0, 12],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: spoolSpinRate },
      printOrientationNote: 'Print flat flange-down on Z=0 (zero supports). Keeps the foil spool aligned and adds subtle drag to prevent slack unspooling.'
    }));
  }

  // =========================================================================
  // 6. PRINTABLE: Grooved Centering Pressure Guide Roller
  // =========================================================================
  {
    const mb = new ManifoldMeshBuilder();
    const hasBearing = params.rollerMode === 'bearing' && params.bearingOD > 0;
    const bearingPocketR = hasBearing ? (params.bearingOD * 0.5 + params.bearingFitClearance) : 0;
    const bearingPocketDepth = hasBearing ? Math.min(params.bearingWidth + 0.3, rollerWidth - 1.6) : 0;
    const boreR = hasBearing
      ? (params.bearingID * 0.5 + 0.85)
      : (params.rollerBolt * 0.5 + params.fitClearance + 0.12);

    addGroovedPulley(mb, {
      outerR: rollerR,
      grooveR: rollerGrooveR,
      width: rollerWidth,
      flangeThick: Math.max(1.8, (rollerWidth - foilTrackW) * 0.42),
      grooveType: 'U',
      grooveFlatWidth: foilTrackW,
      boreR,
      bearingPocketR,
      bearingPocketDepth,
      doubleBearingPocket: false,
      lipChamfer: 0.5,
      segments: 60
    });

    parts.push(createPart({
      id: 'foiler_guide_roller',
      name: `Centering Guide Roller (${params.bearingName})`,
      category: 'rollers',
      filename: '06_centering_guide_roller.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x22d3ee,
      roughness: 0.32,
      metalness: 0.15,
      assemblyTransform: {
        position: [-rollerWidth * 0.5, rollerY, rollerZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [22, 16, 16],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: rollerSpinRate },
      printOrientationNote: hasBearing
        ? `Print flat on Z=0 (zero supports). Press-fit 1× ${params.bearingName} bearing into the stepped top pocket.`
        : 'Print flat on Z=0 (zero supports). Glides directly on the 3D-printed front axle pin.'
    }));
  }

  // =========================================================================
  // 7. PRINTABLE: Ergonomic Stained Glass Burnishing Fid (optional)
  // =========================================================================
  if (params.includeBurnisherFid && fidDock) {
    const mb = new ManifoldMeshBuilder();
    const fidLen = fidDock.length - 3.0;
    const halfL = fidLen * 0.5;
    const midW = 16.0;
    const thick = 5.4;

    // Ergonomic tapered stained-glass fid silhouette (rounded flat burnishing nose + angled creasing tail)
    const fidPts = [];
    // Front rounded nose (+Y end)
    const noseR = 4.5;
    const noseCY = halfL - noseR;
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI; // 0 to PI
      fidPts.push({ x: Math.cos(a) * noseR, y: noseCY + Math.sin(a) * noseR });
    }
    // Left ergonomic belly & thumb waist
    fidPts.push(
      { x: -midW * 0.5, y: halfL * 0.25 },
      { x: -midW * 0.43, y: -halfL * 0.15 },
      { x: -midW * 0.48, y: -halfL * 0.58 },
      { x: -3.2, y: -halfL },       // Angled creasing tail
      { x: 3.2, y: -halfL },
      { x: midW * 0.48, y: -halfL * 0.58 },
      { x: midW * 0.43, y: -halfL * 0.15 },
      { x: midW * 0.5, y: halfL * 0.25 }
    );

    const outerPoly = ensureCCW2D(fidPts);
    const hangHole = makeCircle2D(0, -halfL + 12.0, 2.4, 24);
    addStackedZLayers(mb, [
      { zLow: 0, zHigh: thick, outer: outerPoly, holes: [hangHole] }
    ]);

    // Stand fid on edge in the side dock cradle of the base plate!
    // Map local (x, y, z) -> CAD (fidDock.cx - thick/2 + z, fidDock.cy + y, baseH - 2.6 + midW/2 + x)
    // Using Euler [0, -PI/2, 0]: Ry(-90)*(x,y,z) = (-z, y, x) -> place at [fidDock.cx + thick/2, fidDock.cy, baseH - 2.4 + midW*0.5]
    parts.push(createPart({
      id: 'foiler_burnisher_fid',
      name: 'Copper Foil Burnishing Fid',
      category: 'tools',
      filename: '07_copper_foil_burnisher_fid.stl',
      mesh: mb,
      printable: true,
      qty: 1,
      color: 0x10b981,
      roughness: 0.34,
      metalness: 0.08,
      assemblyTransform: {
        position: [fidDock.cx + thick * 0.5, fidDock.cy, layout.baseH - 2.4 + midW * 0.5],
        rotation: [0, -Math.PI * 0.5, 0]
      },
      explodedOffset: [28, 0, 24],
      printOrientationNote: 'Print flat on Z=0 (PETG or PLA+, 4 perimeters). Use the rounded nose to burnish copper foil smooth and the tapered tail for tight inside curves.'
    }));
  }

  // =========================================================================
  // 8. PRINTABLE: Hardware-Free 3D-Printed Axle Pins (only in printed-pin mode)
  // =========================================================================
  if (isPrintedPin) {
    // Spool spindle pin
    const mbSpool = new ManifoldMeshBuilder();
    const pinLen = layout.spineThick + Math.abs(spineInnerX) + foilW * 0.5 + 14.0;
    addRevolveProfile(mbSpool, [
      { r: 0, z: 0 },
      { r: 7.5, z: 0 },
      { r: 7.5, z: 3.0 },
      { r: 3.9, z: 3.0 },
      { r: 3.9, z: pinLen - 1.0 },
      { r: 3.1, z: pinLen },
      { r: 0, z: pinLen }
    ], { segments: 36, closedLoop: false });

    parts.push(createPart({
      id: 'foiler_printed_spindle_pin',
      name: '3D-Printed Spool Spindle Axle Pin',
      category: 'hardware_printed',
      filename: '08a_printed_spindle_pin.stl',
      mesh: mbSpool,
      printable: true,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.42,
      metalness: 0.1,
      assemblyTransform: {
        position: [layout.spineOuterX - 3.0, spoolY, spoolZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-34, 0, 14],
      printOrientationNote: 'Print vertically flange-down on Z=0 with 5 perimeters (100% solid pin).'
    }));

    // Front roller axle pin
    const mbRoller = new ManifoldMeshBuilder();
    const rPinLen = layout.spineThick + Math.abs(spineInnerX) + rollerWidth * 0.5 + 2.5;
    addRevolveProfile(mbRoller, [
      { r: 0, z: 0 },
      { r: 6.2, z: 0 },
      { r: 6.2, z: 2.8 },
      { r: 2.9, z: 2.8 },
      { r: 2.9, z: rPinLen - 0.8 },
      { r: 2.2, z: rPinLen },
      { r: 0, z: rPinLen }
    ], { segments: 32, closedLoop: false });

    parts.push(createPart({
      id: 'foiler_printed_roller_pin',
      name: '3D-Printed Front Roller Axle Pin',
      category: 'hardware_printed',
      filename: '08b_printed_roller_pin.stl',
      mesh: mbRoller,
      printable: true,
      qty: 1,
      color: 0x94a3b8,
      roughness: 0.42,
      metalness: 0.1,
      assemblyTransform: {
        position: [layout.spineOuterX - 2.8, rollerY, rollerZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-34, 10, 10],
      printOrientationNote: 'Print vertically flange-down on Z=0 with 100% infill.'
    }));
  }

  // =========================================================================
  // 9. REFERENCE HARDWARE (Non-Printed Visuals for Fit & Visual Clarity)
  // =========================================================================

  // 9a. Metallic Copper Foil Tape Roll
  {
    const mb = new ManifoldMeshBuilder();
    addTube(mb, 0, 0, 0, foilW, spoolR, spoolCoreR, 72, 0.2, 0.1);
    parts.push(createPart({
      id: 'ref_copper_foil_roll',
      name: `Copper Foil Roll (${params.foilLabel}, Ø${params.spoolOD.toFixed(0)}mm)`,
      category: 'hardware',
      filename: 'ref_copper_foil_roll.stl',
      mesh: mb,
      printable: false,
      color: 0xd97706,
      roughness: 0.26,
      metalness: 0.78,
      assemblyTransform: {
        position: [-foilW * 0.5, spoolY, spoolZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [38, 0, 14],
      animation: { axis: 'z', pivot: [0, 0, 0], speedMultiplier: spoolSpinRate },
      printOrientationNote: 'Off-the-shelf stained glass copper foil roll (36-yard standard 3" core).'
    }));
  }

  // 9b. Copper Foil Feed Strip & Backing Paper Liner Path
  {
    const mb = new ManifoldMeshBuilder();
    // Foil strip traveling from bottom of roll -> up over guide roller -> flat across centering channel!
    const foilStripPts = ensureCCW2D([
      { x: spoolY + 4, y: spoolZ - spoolR + 0.5 },
      { x: rollerY - 1.5, y: deckZ - 0.6 },
      { x: guideYMax + 10.0, y: deckZ - 0.6 },
      { x: guideYMax + 10.0, y: deckZ + 0.35 },
      { x: rollerY - 2.0, y: deckZ + 0.35 },
      { x: spoolY + 4, y: spoolZ - spoolR + 1.4 }
    ]);
    mb.addExtrudedPolygon(foilStripPts, 0, foilW);

    parts.push(createPart({
      id: 'ref_copper_foil_strip',
      name: 'Copper Foil Feed Path (Adhesive Up)',
      category: 'hardware',
      filename: 'ref_copper_foil_strip.stl',
      mesh: mb,
      printable: false,
      color: 0xea580c,
      roughness: 0.24,
      metalness: 0.80,
      assemblyTransform: {
        position: [-foilW * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [0, 10, 14],
      printOrientationNote: 'Visualizes the copper foil feeding copper-side-down over the guide roller into the centering channel.'
    }));

    // Cream paper backing liner peeling downward through the liner discard slot!
    const mbLiner = new ManifoldMeshBuilder();
    const linerPts = ensureCCW2D([
      { x: peelY - 4.0, y: peelZ + 4.5 },
      { x: peelY + 6.0, y: peelZ - 9.0 },
      { x: peelY + 7.2, y: peelZ - 8.2 },
      { x: peelY - 2.6, y: peelZ + 5.1 }
    ]);
    mbLiner.addExtrudedPolygon(linerPts, 0, foilW);

    parts.push(createPart({
      id: 'ref_paper_liner',
      name: 'Peeled Paper Backing Liner',
      category: 'hardware',
      filename: 'ref_paper_liner.stl',
      mesh: mbLiner,
      printable: false,
      color: 0xfef3c7,
      roughness: 0.72,
      metalness: 0.02,
      assemblyTransform: {
        position: [-foilW * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [0, 4, -10],
      printOrientationNote: 'Peels cleanly off the adhesive side through the lower separator slot.'
    }));
  }

  // 9c. Sample Stained Glass Workpiece sitting centered in the V-guide channel!
  {
    const mb = new ManifoldMeshBuilder();
    const gt = params.glassThickness;
    const glassPts = ensureCCW2D([
      { x: guideYMin - 4, y: deckZ + 0.5 },
      { x: guideYMax + 14, y: deckZ + 0.5 },
      { x: guideYMax + 22, y: deckZ + 38.0 },
      { x: guideYMin + 8, y: deckZ + 50.0 },
      { x: guideYMin - 10, y: deckZ + 26.0 }
    ]);
    mb.addExtrudedPolygon(glassPts, 0, gt);

    parts.push(createPart({
      id: 'ref_sample_glass',
      name: `Sample Stained Glass Piece (${gt.toFixed(1)} mm)`,
      category: 'hardware',
      filename: 'ref_sample_glass.stl',
      mesh: mb,
      printable: false,
      color: 0x06b6d4,
      roughness: 0.12,
      metalness: 0.08,
      opacity: 0.42,
      cutawayGroup: true,
      assemblyTransform: {
        position: [-gt * 0.5, 0, 0],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [0, 20, 56],
      printOrientationNote: 'Reference stained glass piece demonstrating centered foil alignment on both glass faces.'
    }));
  }

  // 9d. Reference Bearing + Bolts (when in bearing mode)
  if (!isPrintedPin && params.bearingOD > 0) {
    const mbB = new ManifoldMeshBuilder();
    addTube(mbB, 0, 0, 0, params.bearingWidth, params.bearingOD * 0.5, params.bearingID * 0.5, 40, 0.2, 0.15);
    parts.push(createPart({
      id: 'ref_guide_bearing',
      name: `${params.bearingName} Roller Bearing`,
      category: 'hardware',
      filename: 'ref_guide_bearing.stl',
      mesh: mbB,
      printable: false,
      color: 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.85,
      assemblyTransform: {
        position: [-params.bearingWidth * 0.5, rollerY, rollerZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [32, 16, 16],
      printOrientationNote: `Standard ${params.bearingName} deep-groove ball bearing (from on-hand inventory).`
    }));

    // Reference M5 spool bolt + M4/M8 roller bolt
    const mbBolts = new ManifoldMeshBuilder();
    const spoolBoltLen = layout.spineThick + Math.abs(spineInnerX) + foilW * 0.5 + 13.0;
    addCylinder(mbBolts, 0, 0, 0, spoolBoltLen, 2.5, 24, 0.2, 0.2);
    parts.push(createPart({
      id: 'ref_spindle_bolt',
      name: `M5×${Math.ceil(spoolBoltLen / 5) * 5} Spool Spindle Bolt`,
      category: 'hardware',
      filename: 'ref_spindle_bolt.stl',
      mesh: mbBolts,
      printable: false,
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.82,
      assemblyTransform: {
        position: [layout.spineOuterX, spoolY, spoolZ],
        rotation: SIDE_PROFILE_POS
      },
      explodedOffset: [-24, 0, 12]
    }));
  }

  return parts;
}
