/**
 * Parametric Kinematic & Spatial Layout Solver for the 10×10 Medical Capsule Filler.
 *
 * Computes exact Z stack-up, 10×10 hole grid, Poka-Yoke asymmetric corner alignment pins,
 * side linear guide columns, Bambu TPU bellows spring compression geometry, and exact
 * on-hand M4 bolt length selection (20 / 25 / 30 / 35 mm) across all 10 capsule sizes.
 */

import { CAPSULE_SIZES } from './params.js';

function round2(v) {
  return Math.round(v * 100) / 100;
}

export function computeFillerLayout(params) {
  const cap = CAPSULE_SIZES[params.capsuleSize] || CAPSULE_SIZES['00'];
  const gridRows = Math.max(1, Math.round(params.gridRows || 10));
  const gridCols = Math.max(1, Math.round(params.gridCols || 10));
  const capsuleCount = gridRows * gridCols;
  const gridLabel = `${gridRows}×${gridCols}`;

  // Effective capsule dimensions (with optional brand length trim)
  const bodyOD = cap.bodyOD;
  const capOD = cap.capOD;
  const bodyLen = cap.bodyLen + params.bodyHeightTrim;
  const capLen = cap.capLen;
  const lockedLen = cap.lockedLen + params.bodyHeightTrim * 0.5;
  const overlap = bodyLen + capLen - lockedLen;

  // Hole diameters (diametral clearances dialed via Tolerance Gauge)
  const bodyHoleDia = bodyOD + params.bodyClearance;
  const capHoleDia = capOD + params.capClearance;
  const bodyHoleR = bodyHoleDia * 0.5;
  const capHoleR = capHoleDia * 0.5;

  // Stepped Cap-Retainer (03) hole profile:
  //   - Narrow throat is sized strictly BETWEEN body OD and cap OD:
  //     wide enough for a capsule body to slip through freely, narrow
  //     enough that a wider cap cannot pass. The retainer drops over
  //     the loaded Cap Plate before the book-flip, so this throat is
  //     what traps every cap while the unit flips onto the bodies.
  //     (Cap/body OD differ by only 0.23–0.36 mm, so the throat is
  //     centred in that window with ≥0.10 mm clearance on both sides.)
  //   - 45° self-supporting flare opens to wide cap guide bore on the
  //     Cap-facing side, so caps seat into the flare without catching.
  const throatPassClear = Math.min(0.16, Math.max(0.10, (capOD - bodyOD) * 0.45));
  const midThroatDia = round2(bodyOD + throatPassClear);
  const midThroatR = midThroatDia * 0.5;
  const midCapDia = Math.max(capHoleDia + 0.08, midThroatDia + 0.24);
  const midCapR = midCapDia * 0.5;

  // Alignment tray funnel bottom diameter (passes both caps and bodies smoothly)
  const trayBotDia = capHoleDia + 0.36;
  const trayBotR = trayBotDia * 0.5;

  // N×M grid pitch (rounded to clean 0.5 mm increments with ≥ 2.4 mm solid bridge between holes)
  const pitch = Math.max(8.5, Math.ceil((capOD + 3.2) * 2) / 2);
  const gridSpanX = (gridCols - 1) * pitch;
  const gridSpanY = (gridRows - 1) * pitch;
  const gridHalfX = gridSpanX * 0.5 + capHoleR;
  const gridHalfY = gridSpanY * 0.5 + capHoleR;

  // Tray funnel top radius (strictly leaves ≥ 1.1 mm crisp crest between adjacent funnels)
  const trayTopR = Math.min(pitch * 0.5 - 0.55, trayBotR + 1.45);

  // Tamper pin dimensions (safe radial clearance inside gelatin/HPMC body wall)
  const tamperPinDia = Math.max(3.2, bodyOD - 0.90);
  const tamperPinR = tamperPinDia * 0.5;
  const tamperPinH = round2(Math.max(6.2, bodyLen * 0.72));

  // =========================================================================
  // EXACT VERTICAL STACK-UP (Z = 0 at Base Plate bottom resting on table!)
  // =========================================================================
  // Rest (Fill) state: Body Plate top sits `bodyRecess` (0.10 mm) above capsule body rim
  //   so the powder spreader glides cleanly without snagging gelatin rims.
  // Locked (Compressed) state: Body Plate bottoms solidly onto Base Plate top deck (G_stop = 0),
  //   driving bodies through Middle Plate into Cap Plate until chamber = lockedLen - lockOverpress.
  const bodyRecess = 0.10;
  const lockOverpress = 0.15;
  const deltaLead = round2(Math.max(0.65, Math.min(1.00, capLen * 0.08)));

  // Cap pocket depth: 68% of cap length (was 55%). The deeper pocket
  // leaves only ~32% of the cap protruding when the Cap Plate is flipped,
  // so caps stay seated on friction through the flip instead of hanging
  // free on a short pocket mouth. The Middle Plate thins accordingly but
  // still keeps >1.7 mm of straight bore wall above its 45° flare.
  const capPocketDepth = round2(capLen * 0.68);
  const capBackThick = 3.0;
  const capPlateThick = round2(capBackThick + capPocketDepth);

  const midPlateThick = round2(capLen - capPocketDepth + deltaLead);
  const midThroatLand = 0.35;
  const midFlareH = Math.max(0.24, midCapR - midThroatR); // exact 45° self-supporting funnel

  // Total compression stroke from Fill (rest) to Locked (bottomed solidly onto Base Plate deck)
  const stroke = round2(overlap + deltaLead + bodyRecess + lockOverpress);
  const fillDeckHeight = round2(bodyLen + bodyRecess);
  const bodyPlateThick = round2(Math.max(3.8, fillDeckHeight - stroke));

  // Corner wing ear minimum thickness on Body Plate (for full M4 hex nut / bayonet retention)
  const bodyWingThick = round2(Math.max(bodyPlateThick, 7.6));

  // =========================================================================
  // TPU BELLOWS SPRING & BASE PLATE VERTICAL BUDGET
  // =========================================================================
  // Base Plate corner spring wells keep the hollow TPU bellows tall enough to stay in
  // its elastic bending range (~42–48% max compression, zero coil bind!).
  // 1.08× stroke keeps max bellows compression at ~52% (was 1.15× / 51%);
  // the well is the spring's fully-compressed height, so shallowing it
  // thins the Base Plate directly.
  const springWellDepth = round2(Math.max(7.5, Math.ceil((stroke * 1.08) * 2) / 2));
  const springPreload = 2.0;
  const springFreeH = round2(springWellDepth + stroke + springPreload);
  const springRestH = round2(springWellDepth + stroke);
  const springCompH = springWellDepth;
  const springOuterR = 10.5;   // Ø21.0 mm bellows peaks
  const springInnerR = 6.7;    // Ø13.4 mm hollow bore (clears M4 bolt & centering)
  const springWellR = 11.0;    // Ø22.0 mm Base Plate spring well (+0.5 mm/side wash-easy slip)
  const springWaves = stroke >= 9.0 ? 3 : 2;
  const springWallT = params.springWallThick;
  const springCompPct = Math.round(((springFreeH - springCompH) / springFreeH) * 100);

  // Fastener / Thumb-Cap / Bayonet vertical budget underneath the spring well floor
  const wellFloorThick = 2.4; // floor under the spring well (Ø4.44 bolt bore); 12 layers @ 0.20 mm
  const thumbCapH = params.fastenerMode === 'm4-bolts' ? 5.2 : 5.0;
  // Thumb-cap bottom at 100% press stroke sits boltTravelClear − 0.4 mm
  // above Z=0 (0.8 mm bare, 2.6 mm on the 1.8 mm TPU feet).
  const boltTravelClear = 1.2;
  const undersideTravelH = round2(stroke + thumbCapH + boltTravelClear);
  const zWellFloor = round2(undersideTravelH + wellFloorThick);
  const baseTopZ = round2(zWellFloor + springWellDepth);

  // Auto-select exact M4 screw length from user's on-hand 8–35 mm stock!
  // Screw starts at underside of well floor (z = undersideTravelH), passes through wellFloorThick,
  // springWellDepth, stroke, Body Plate nut floor (3.2 mm), and engages M4 hex nut (3.0 mm) + margin.
  const bodyNutFloorT = 3.2;
  const m4NutH = 3.0;
  const m4NutAF = 7.0;
  const minBoltLen = wellFloorThick + springWellDepth + stroke + bodyNutFloorT + m4NutH + 0.6;
  const stockM4Lengths = [16, 20, 25, 30, 35];
  let m4BoltLen = stockM4Lengths.find(L => L >= minBoltLen) || 35;
  // Re-verify if max available 35 mm is slightly tight on extreme elongated +0.8 mm trim
  const actualNutEngageZ = m4BoltLen - (wellFloorThick + springWellDepth + stroke + bodyNutFloorT);

  // =========================================================================
  // XY PLANFORM LAYOUT (Central Rectangular Plates + Left/Right Spring Wings)
  // =========================================================================
  const scrapeApron = 3.2;
  const guardInnerHalfX = round2(gridHalfX + scrapeApron);
  const guardInnerHalfY = round2(gridHalfY + scrapeApron);
  const guardWallThick = 3.2;
  const guardWallOuterHalfX = round2(guardInnerHalfX + guardWallThick);
  const guardWallOuterHalfY = round2(guardInnerHalfY + guardWallThick);

  // 4 Book-Flip Symmetric Poka-Yoke Corner Alignment Pins (completely OUTSIDE spill/shaker wall!)
  //   Front pair (-Y): Ø7.2 mm (LARGE); Rear pair (+Y): Ø5.8 mm (SMALL) -> blocks 90°/180°/270° errors!
  //   Under a left-to-right book flip (x -> -x, y -> y) of Cap Plate + Middle Plate onto Body Plate:
  //     - Face-up Body Plate pins at (-ax,-ay) Ø7.2 & (+ax,+ay) Ø5.8
  //     - Face-up Cap Plate pins ALSO at local (-ax,-ay) Ø7.2 & (+ax,+ay) Ø5.8 -> ONE Alignment Tray fits BOTH!
  //     - Flipped Cap Plate (rotY = π) puts pins at world (+ax,-ay) Ø7.2 & (-ax,+ay) Ø5.8 -> mates Body sockets!
  //   Works identically for BOTH square (2×2, 10×10) and rectangular (2×4, 4×6) grids!
  const alignPinSmallR = 2.9;  // Ø5.8 mm rear pins (RL, RR)
  const alignPinLargeR = 3.6;  // Ø7.2 mm front keyed pins (FL, FR)

  // Minimum half-dimensions guarantee:
  //   - plateHalfX >= 24.0 mm: room for front alignment pins, front labels, and 4 underside TPU feet
  //   - plateHalfY >= 34.0 mm: room on side wings for 2× Ø22 mm spring wells (±20 mm) + central linear guide column
  const minSpringY = 20.0;
  const minPlateHalfX = 24.0;
  const minPlateHalfY = round2(minSpringY + springWellR + 3.0); // 34.0 mm

  const plateHalfX = round2(Math.max(minPlateHalfX, guardWallOuterHalfX + alignPinLargeR * 2 + 3.7));
  const plateHalfY = round2(Math.max(minPlateHalfY, guardWallOuterHalfY + alignPinLargeR * 2 + 3.7));
  const alignX = round2(plateHalfX - alignPinLargeR - 2.2);
  const alignY = round2(plateHalfY - alignPinLargeR - 2.2);
  const squareCornerR = 8.0;

  // World assembled coordinates of the 4 corner pins:
  //   owner:'body' -> Body Plate pins (FL, RR); owner:'cap' -> Flipped Cap Plate pins (FR, RL)
  const alignPins = [
    { id: 'FL', x: -alignX, y: -alignY, r: alignPinLargeR, owner: 'body' },
    { id: 'FR', x:  alignX, y: -alignY, r: alignPinLargeR, owner: 'cap'  },
    { id: 'RL', x: -alignX, y:  alignY, r: alignPinSmallR, owner: 'cap'  },
    { id: 'RR', x:  alignX, y:  alignY, r: alignPinSmallR, owner: 'body' }
  ];
  const alignPinHeight = round2(midPlateThick + 3.0);

  // Left & Right Side Spring + Linear Guide Wings (Base Plate & Body Plate ONLY!)
  // Strictly outside ±plateHalfX so upper plates never touch springs or linear guide posts!
  const wingX = round2(plateHalfX + springWellR + 2.2);
  const wingOuterX = round2(wingX + springWellR + 3.0);
  const wingCornerR = 12.0;
  const maxSpringY = round2(plateHalfY - (springWellR + 3.0));
  const springY = round2(Math.max(minSpringY, Math.min(maxSpringY, plateHalfY - 20.0)));

  const springCorners = [
    { id: 'FL', x: -wingX, y: -springY },
    { id: 'FR', x:  wingX, y: -springY },
    { id: 'RL', x: -wingX, y:  springY },
    { id: 'RR', x:  wingX, y:  springY }
  ];

  // Keyed twin side linear guide columns (Left Ø9.4 mm, Right Ø10.8 mm — anti-tilt press rail!)
  const guideCols = [
    { id: 'L', x: -wingX, y: 0, r: 4.7 },
    { id: 'R', x:  wingX, y: 0, r: 5.4 }
  ];
  const guideColH = round2(stroke + bodyWingThick + 3.5);

  // 4× Snap-in TPU non-slip corner feet under central Base Plate (well clear of spring pockets!)
  const footInset = 13.0;
  const footX = round2(Math.max(8.5, plateHalfX - footInset));
  const footY = round2(Math.max(8.5, plateHalfY - footInset));
  const footCorners = [
    { id: 'FL', x: -footX, y: -footY },
    { id: 'FR', x:  footX, y: -footY },
    { id: 'RL', x: -footX, y:  footY },
    { id: 'RR', x:  footX, y:  footY }
  ];
  const footPlugSize = 12.4;
  const footPocketDepth = 1.5;
  const footPadThick = 1.8;

  // Powder Guard & Alignment Tray heights
  const guardFlangeT = 3.2;
  const guardWallH = 15.0;
  const trayFloorT = 3.2;
  const trayWallH = 13.5;

  // Big-finger handling: N/S finger tabs on the Body, Middle and Cap
  // Plates (Cap tabs live on its 3.0 mm back layer only, so they become
  // the topmost press/pull handles when flipped) plus the TPU Cap
  // Gripper. Tab length / hole sit ~10 mm past the plate edge so a
  // fingertip hooks the Ø11.2 mm hole without pinching a thin edge.
  const handleTabLen = 19.0;
  const handleTabW = 28.0;
  const handleHoleR = 5.6; // Ø11.2 mm — big-finger hook, not a keyhole
  const handleHoleOffset = round2(handleTabLen * 0.5);

  // TPU Cap Gripper (12): elastic plate that drops over protruding caps
  // on the face-up Cap Plate. Holes are a deliberate interference fit
  // (Ø capOD − 0.28 mm) so the soft TPU grips each cap and holds the
  // whole row while the plate is carried to the Middle Plate.
  const gripperThick = 3.2;
  const gripperHoleDia = round2(capOD - 0.28);
  const gripperHoleR = gripperHoleDia * 0.5;

  // Powder Scoop (13): cup + long handle for returning loose powder
  // from the guard chute / deck back into any bottle mouth.
  const scoopCupW = 48.0;
  const scoopCupD = 36.0;
  const scoopDepth = 12.0;
  const scoopFloorT = 2.5;
  const scoopHandleLen = 55.0;
  const scoopHandleW = 20.0;

  // Tamper & Spreader dimensions
  const tamperPlateHalfX = round2(guardInnerHalfX - 1.0);
  const tamperPlateHalfY = round2(guardInnerHalfY - 1.0);
  const tamperBaseH = 9.0;
  const spreaderMargin = guardInnerHalfX < 18.0 ? 2.4 : 5.0;
  const spreaderW = round2(Math.max(9.0, guardInnerHalfX * 2 - spreaderMargin));
  // Height must fit the guard chamber with sweep room to spare: at
  // 2.2x width (the old rule) a 2x3 card was 46 mm tall in a 20 mm
  // chamber and its ends buried in the guard walls. Cap at the
  // chamber half-depth (the demo sweep adds a corner margin on top).
  const spreaderH = round2(Math.max(9.0, Math.min(46.0, spreaderW * 2.2, guardInnerHalfY)));
  const spreaderT = 3.2;

  // Precompute gridRows × gridCols hole centers once
  const gridCenters = [];
  for (let r = 0; r < gridRows; r++) {
    const y = (r - (gridRows - 1) * 0.5) * pitch;
    for (let c = 0; c < gridCols; c++) {
      const x = (c - (gridCols - 1) * 0.5) * pitch;
      gridCenters.push({ r, c, x, y });
    }
  }

  // Interactive 3D press-stroke elevation offsets (0% = Rest/Fill, 100% = Locked/Compressed)
  const strokeFrac = params.pressStrokePct / 100;
  const currentGap = round2(stroke * (1 - strokeFrac));
  const zBodyBot = round2(baseTopZ + currentGap);
  const zBodyTop = round2(zBodyBot + bodyPlateThick);
  const zMidBot = zBodyTop;
  const zMidTop = round2(zMidBot + midPlateThick);
  // Cap Plate sits inverted on top of Middle Plate in assembled locking stack!
  // Its inner pocket floor is at zMidTop + capPocketDepth, and outer back face at zMidTop + capPlateThick.
  const zCapOuterTop = round2(zMidTop + capPlateThick);
  const zCapPocketFloor = round2(zMidTop + capPocketDepth);
  const activeChamberH = round2(zCapPocketFloor - baseTopZ);

  // Validation & engineering warnings
  const warnings = [];
  if (midThroatDia >= capOD - 0.04) {
    warnings.push(
      `Retainer throat Ø${midThroatDia.toFixed(2)} mm is too close to cap OD Ø${capOD.toFixed(2)} mm — caps may slip past the retainer during the flip.`
    );
  }
  if (bodyHoleDia >= capOD - 0.04) {
    warnings.push(
      `Body Clearance (+${params.bodyClearance.toFixed(2)} mm) makes body hole Ø${bodyHoleDia.toFixed(2)} mm nearly as wide as cap OD Ø${capOD.toFixed(2)} mm — bodies may sit loose. Dial tighter using the Tolerance Gauge.`
    );
  }
  if (params.fastenerMode === 'm4-bolts' && actualNutEngageZ < 2.4) {
    warnings.push(
      `Selected M4×${m4BoltLen} mm screw engages only ${actualNutEngageZ.toFixed(1)} mm into the hex nut — reduce Body Length Trim or use M4×35/40 mm screws.`
    );
  }
  const maxPlateW = wingOuterX * 2;
  const maxPlateD = plateHalfY * 2;
  const fitsBed = (maxPlateW <= params.bedWidth + 0.1 && maxPlateD <= params.bedDepth + 0.1) ||
                  (maxPlateW <= params.bedDepth + 0.1 && maxPlateD <= params.bedWidth + 0.1);
  if (!fitsBed) {
    warnings.push(
      `Base & Body Plates (${maxPlateW.toFixed(0)} × ${maxPlateD.toFixed(0)} mm) exceed selected printer bed (${params.bedWidth} × ${params.bedDepth} mm).`
    );
  }

  return {
    cap,
    gridRows,
    gridCols,
    capsuleCount,
    gridLabel,
    gridCenters,
    bodyOD,
    capOD,
    bodyLen,
    capLen,
    lockedLen,
    overlap: round2(overlap),

    bodyHoleDia,
    capHoleDia,
    bodyHoleR,
    capHoleR,
    midThroatDia,
    midThroatR,
    midCapDia,
    midCapR,
    midThroatLand,
    midFlareH,
    trayBotDia,
    trayBotR,
    trayTopR,

    pitch,
    gridSpanX,
    gridSpanY,
    gridHalfX,
    gridHalfY,
    tamperPinDia,
    tamperPinR,
    tamperPinH,

    bodyRecess,
    lockOverpress,
    deltaLead,
    capPocketDepth,
    capBackThick,
    capPlateThick,
    midPlateThick,
    stroke,
    fillDeckHeight,
    bodyPlateThick,
    bodyWingThick,

    springWellDepth,
    springPreload,
    springFreeH,
    springRestH,
    springCompH,
    springOuterR,
    springInnerR,
    springWellR,
    springWaves,
    springWallT,
    springCompPct,

    wellFloorThick,
    thumbCapH,
    boltTravelClear,
    undersideTravelH,
    zWellFloor,
    baseTopZ,
    bodyNutFloorT,
    m4NutH,
    m4NutAF,
    m4BoltLen,
    actualNutEngageZ: round2(actualNutEngageZ),

    scrapeApron,
    guardInnerHalfX,
    guardInnerHalfY,
    guardWallThick,
    guardWallOuterHalfX,
    guardWallOuterHalfY,
    alignPinSmallR,
    alignPinLargeR,
    alignX,
    alignY,
    plateHalfX,
    plateHalfY,
    squareCornerR,
    alignPins,
    alignPinHeight,

    wingX,
    wingOuterX,
    wingCornerR,
    springY,
    springCorners,
    guideCols,
    guideColH,

    footX,
    footY,
    footCorners,
    footPlugSize,
    footPocketDepth,
    footPadThick,

    guardFlangeT,
    guardWallH,
    trayFloorT,
    trayWallH,

    handleTabLen,
    handleTabW,
    handleHoleR,
    handleHoleOffset,
    gripperThick,
    gripperHoleDia,
    gripperHoleR,
    scoopCupW,
    scoopCupD,
    scoopDepth,
    scoopFloorT,
    scoopHandleLen,
    scoopHandleW,

    tamperPlateHalfX,
    tamperPlateHalfY,
    tamperBaseH,
    spreaderW,
    spreaderH,
    spreaderT,

    strokeFrac,
    currentGap,
    zBodyBot,
    zBodyTop,
    zMidBot,
    zMidTop,
    zCapOuterTop,
    zCapPocketFloor,
    activeChamberH,

    maxPlateW: round2(maxPlateW),
    maxPlateD: round2(maxPlateD),
    warnings
  };
}
