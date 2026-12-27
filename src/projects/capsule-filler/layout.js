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
  const gridN = 10;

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

  // Stepped Middle-Plate hole profile:
  //   - Narrow bottom throat passes capsule bodies freely while catching wider caps during the flip
  //   - 45° self-supporting flare opens to wide cap guide bore on the Cap-facing top side
  const idealThroat = capOD - 0.10;
  const minBodyPassThroat = bodyOD + Math.min(params.bodyClearance, 0.18);
  const midThroatDia = Math.max(minBodyPassThroat, idealThroat);
  const midThroatR = midThroatDia * 0.5;
  const midCapDia = Math.max(capHoleDia + 0.08, midThroatDia + 0.24);
  const midCapR = midCapDia * 0.5;

  // Alignment tray funnel bottom diameter (passes both caps and bodies smoothly)
  const trayBotDia = capHoleDia + 0.36;
  const trayBotR = trayBotDia * 0.5;

  // 10×10 grid pitch (rounded to clean 0.5 mm increments with ≥ 2.4 mm solid bridge between holes)
  const pitch = Math.max(8.5, Math.ceil((capOD + 3.2) * 2) / 2);
  const gridSpan = (gridN - 1) * pitch;
  const gridHalf = gridSpan * 0.5 + capHoleR;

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

  const capPocketDepth = round2(capLen * 0.55);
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
  const springWellDepth = round2(Math.max(8.0, Math.ceil((stroke * 1.15) * 2) / 2));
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
  const wellFloorThick = 3.2;
  const thumbCapH = params.fastenerMode === 'm4-bolts' ? 5.2 : 5.0;
  const boltTravelClear = 1.6; // stays ≥1.6 mm above tabletop at 100% press stroke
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
  // XY PLANFORM LAYOUT (Central Square Plates + Left/Right Spring Wings)
  // =========================================================================
  const scrapeApron = 3.2;
  const guardInnerHalf = round2(gridHalf + scrapeApron);
  const guardWallThick = 3.2;
  const guardWallOuterHalf = round2(guardInnerHalf + guardWallThick);

  // 4 Book-Flip Symmetric Poka-Yoke Corner Alignment Pins (completely OUTSIDE spill/shaker wall!)
  //   Front pair (-Y): Ø7.2 mm (LARGE); Rear pair (+Y): Ø5.8 mm (SMALL) -> blocks 90°/180°/270° errors!
  //   Under a left-to-right book flip (x -> -x, y -> y) of Cap Plate + Middle Plate onto Body Plate:
  //     - Face-up Body Plate pins at (-a,-a) Ø7.2 & (+a,+a) Ø5.8
  //     - Face-up Cap Plate pins ALSO at local (-a,-a) Ø7.2 & (+a,+a) Ø5.8 -> ONE Alignment Tray fits BOTH!
  //     - Flipped Cap Plate (rotY = π) puts pins at world (+a,-a) Ø7.2 & (-a,+a) Ø5.8 -> mates Body sockets!
  const alignPinSmallR = 2.9;  // Ø5.8 mm rear pins (RL, RR)
  const alignPinLargeR = 3.6;  // Ø7.2 mm front keyed pins (FL, FR)
  const alignXY = round2(guardWallOuterHalf + alignPinLargeR + 1.5);
  const squareHalf = round2(alignXY + alignPinLargeR + 2.2);
  const squareCornerR = 8.0;

  // World assembled coordinates of the 4 corner pins:
  //   owner:'body' -> Body Plate pins (FL, RR); owner:'cap' -> Flipped Cap Plate pins (FR, RL)
  const alignPins = [
    { id: 'FL', x: -alignXY, y: -alignXY, r: alignPinLargeR, owner: 'body' },
    { id: 'FR', x:  alignXY, y: -alignXY, r: alignPinLargeR, owner: 'cap'  },
    { id: 'RL', x: -alignXY, y:  alignXY, r: alignPinSmallR, owner: 'cap'  },
    { id: 'RR', x:  alignXY, y:  alignXY, r: alignPinSmallR, owner: 'body' }
  ];
  const alignPinHeight = round2(midPlateThick + 3.0);

  // Left & Right Side Spring + Linear Guide Wings (Base Plate & Body Plate ONLY!)
  // Strictly outside ±squareHalf so upper plates never touch springs or linear guide posts!
  const wingX = round2(squareHalf + springWellR + 2.2);
  const wingOuterX = round2(wingX + springWellR + 3.0);
  const wingCornerR = 12.0;
  const springY = round2(Math.max(28.0, squareHalf - 20.0));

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

  // 4× Snap-in TPU non-slip corner feet under central Base Plate square (well clear of spring pockets!)
  const footInset = 13.0;
  const footXY = round2(squareHalf - footInset);
  const footCorners = [
    { id: 'FL', x: -footXY, y: -footXY },
    { id: 'FR', x:  footXY, y: -footXY },
    { id: 'RL', x: -footXY, y:  footXY },
    { id: 'RR', x:  footXY, y:  footXY }
  ];
  const footPlugSize = 12.4;
  const footPocketDepth = 1.5;
  const footPadThick = 1.8;

  // Powder Guard & Alignment Tray heights
  const guardFlangeT = 3.2;
  const guardWallH = 15.0;
  const trayFloorT = 3.2;
  const trayWallH = 13.5;

  // Tamper & Spreader dimensions
  const tamperPlateHalf = round2(guardInnerHalf - 1.0);
  const tamperBaseH = 9.0;
  const spreaderW = round2(guardInnerHalf * 2 - 5.0);
  const spreaderH = 46.0;
  const spreaderT = 3.2;

  // Precompute 10×10 hole centers once
  const gridCenters = [];
  for (let r = 0; r < gridN; r++) {
    const y = (r - (gridN - 1) * 0.5) * pitch;
    for (let c = 0; c < gridN; c++) {
      const x = (c - (gridN - 1) * 0.5) * pitch;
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
  if (bodyHoleDia >= capOD - 0.04) {
    warnings.push(
      `Body Clearance (+${params.bodyClearance.toFixed(2)} mm) makes body hole Ø${bodyHoleDia.toFixed(2)} mm nearly as wide as cap OD Ø${capOD.toFixed(2)} mm — caps may slip past the Middle Plate throat. Dial tighter using the Tolerance Gauge.`
    );
  }
  if (params.fastenerMode === 'm4-bolts' && actualNutEngageZ < 2.4) {
    warnings.push(
      `Selected M4×${m4BoltLen} mm screw engages only ${actualNutEngageZ.toFixed(1)} mm into the hex nut — reduce Body Length Trim or use M4×35/40 mm screws.`
    );
  }
  const maxPlateW = wingOuterX * 2;
  const maxPlateD = squareHalf * 2;
  if (maxPlateW > Math.max(params.bedWidth, params.bedDepth) + 0.1) {
    warnings.push(
      `Base & Body Plates (${maxPlateW.toFixed(0)} × ${maxPlateD.toFixed(0)} mm) exceed selected printer bed (${params.bedWidth} × ${params.bedDepth} mm).`
    );
  }

  return {
    cap,
    gridN,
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
    gridSpan,
    gridHalf,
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
    guardInnerHalf,
    guardWallThick,
    guardWallOuterHalf,
    alignPinSmallR,
    alignPinLargeR,
    alignXY,
    squareHalf,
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

    footXY,
    footCorners,
    footPlugSize,
    footPocketDepth,
    footPadThick,

    guardFlangeT,
    guardWallH,
    trayFloorT,
    trayWallH,

    tamperPlateHalf,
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
