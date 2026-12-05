/**
 * Vacuum Valve Tag — watertight part generators (Z-up mm, every part in print orientation).
 *
 *   Base        PETG  flange (inside bag) + external-thread stem + umbrella valve seat
 *   Nut         PETG  internal thread + finger grips + raised pump-sealing rim
 *   Gasket      TPU   flat ring under the bag film
 *   Valve       TPU   umbrella check-valve disc with snap-in barb
 *   Adapter     TPU   slip-on rim sleeve + 45° roof + hose barb
 *   Template    any   hole tracing ring
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { addRevolveProfile, addTube } from '../../../cad/primitives.js';
import { addInternalThreadWall, evalFdmThreadProfile } from '../../../cad/threads.js';

export const THREAD_SEGMENTS = 96;

/** Circle polygon whose vertices exactly match thread/revolve rings (a = s/n * 2π). */
export function circ(r, n, cx = 0, cy = 0) {
  const pts = new Array(n);
  for (let s = 0; s < n; s++) {
    const a = (s / n) * Math.PI * 2;
    pts[s] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  }
  return pts;
}

function smoothLead(z, z0, z1, fadeLen) {
  const f = Math.max(1e-4, Math.min(fadeLen, (z1 - z0) * 0.35));
  let env = 1.0;
  if (z - z0 < f) {
    const t = Math.max(0, Math.min(1, (z - z0) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  if (z1 - z < f) {
    const t = Math.max(0, Math.min(1, (z1 - z) / f));
    env = Math.min(env, t * t * (3 - 2 * t));
  }
  return env;
}

/**
 * Phase-matched external FDM thread wall (right-hand, same helix convention as
 * addInternalThreadWall). Bottom ring = exact circle(minorR), top ring = circle(topR).
 */
function addExternalThreadWall(mb, { zLow, zHigh, majorR, pitch, depth, nSeg, topChamfer }) {
  const minorR = majorR - depth;
  const topR = minorR - Math.min(0.6, topChamfer * 0.8);
  const zThread1 = zHigh - topChamfer;
  const span = zThread1 - zLow;
  const nSteps = Math.max(6, Math.round(span / (pitch / nSeg)));
  const fade = Math.min(pitch * 0.55, span * 0.28);

  const rings = [];
  for (let k = 0; k <= nSteps; k++) {
    const z = zLow + (k / nSteps) * span;
    const env = k === 0 ? 0 : smoothLead(z, zLow, zThread1, fade);
    const idxs = new Array(nSeg);
    for (let s = 0; s < nSeg; s++) {
      const a = (s / nSeg) * Math.PI * 2;
      const phase = (z - zLow) / pitch - s / nSeg;
      const r = minorR + depth * evalFdmThreadProfile(phase) * env;
      idxs[s] = mb.addVertex(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    rings.push(idxs);
  }
  const top = new Array(nSeg);
  for (let s = 0; s < nSeg; s++) {
    const a = (s / nSeg) * Math.PI * 2;
    top[s] = mb.addVertex(Math.cos(a) * topR, Math.sin(a) * topR, zHigh);
  }
  rings.push(top);

  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k];
    const r1 = rings[k + 1];
    for (let s = 0; s < nSeg; s++) {
      const sn = (s + 1) % nSeg;
      mb.addQuadIdx(r0[s], r0[sn], r1[sn], r1[s]);
    }
  }
  return { minorR, topR };
}

/** Ring of wall quads between two equal-length point rings (outward facing). */
function stitchRings(mb, ptsLow, zLow, ptsHigh, zHigh) {
  const n = ptsLow.length;
  const lo = ptsLow.map(p => mb.addVertex(p.x, p.y, zLow));
  const hi = ptsHigh.map(p => mb.addVertex(p.x, p.y, zHigh));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mb.addQuadIdx(lo[i], lo[j], hi[j], hi[i]);
  }
}

/** Ring of wall quads between two equal-length point rings (inward / bore facing). */
function stitchRingsInward(mb, ptsLow, zLow, ptsHigh, zHigh) {
  const n = ptsLow.length;
  const lo = ptsLow.map(p => mb.addVertex(p.x, p.y, zLow));
  const hi = ptsHigh.map(p => mb.addVertex(p.x, p.y, zHigh));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mb.addQuadIdx(lo[i], hi[i], hi[j], lo[j]);
  }
}

/**
 * Builds the 6 bottom sector feet, the complementary open-ended radial channel star
 * (extending all the way through the outer flange edge), and the exact matching
 * outer flange ring so all half-edges at z = channelDepth stitch 1:1 with zero T-junctions.
 */
function makeOpenChannelGeometry(hubR, armHalfW, flangeR, nArms, footArcSegs = 12, mouthArcSegs = 4, hubArcSegs = 6) {
  const angIn = Math.asin(armHalfW / hubR);
  const angOut = Math.asin(armHalfW / flangeR);
  const pt = (r, a) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

  const feet = [];
  const openStar = [];
  const outerRing = [];

  for (let k = 0; k < nArms; k++) {
    const th = (k / nArms) * Math.PI * 2;
    const thNext = ((k + 1) / nArms) * Math.PI * 2;

    const aMouth0 = th - angOut;
    const aMouth1 = th + angOut;
    const aFoot0 = aMouth1;
    const aFoot1 = thNext - angOut;
    const aHub0 = th + angIn;
    const aHub1 = thNext - angIn;

    // 1. Open channel mouth arc (from right edge of channel k to left edge of channel k)
    const mouthPts = [];
    for (let c = 0; c <= mouthArcSegs; c++) {
      mouthPts.push(pt(flangeR, aMouth0 + (c / mouthArcSegs) * (aMouth1 - aMouth0)));
    }
    // 2. Foot outer arc (from left edge of channel k to right edge of channel k+1)
    const footOuterPts = [];
    for (let c = 0; c <= footArcSegs; c++) {
      footOuterPts.push(pt(flangeR, aFoot0 + (c / footArcSegs) * (aFoot1 - aFoot0)));
    }
    // 3. Hub inner arc (from left edge of channel k to right edge of channel k+1)
    const hubPts = [];
    for (let c = 0; c <= hubArcSegs; c++) {
      hubPts.push(pt(hubR, aHub0 + (c / hubArcSegs) * (aHub1 - aHub0)));
    }

    // Foot k polygon (CCW): channel k left edge -> outer arc -> channel k+1 right edge -> hub arc (reversed)
    const foot = [];
    foot.push(hubPts[0]);
    for (let i = 0; i < footOuterPts.length; i++) foot.push(footOuterPts[i]);
    for (let i = hubPts.length - 1; i >= 1; i--) foot.push(hubPts[i]);
    feet.push(foot);

    // Open star polygon (CCW): mouth arc of channel k -> left edge inward -> full hub arc to next channel's right edge
    for (let i = 0; i < mouthPts.length; i++) openStar.push(mouthPts[i]);
    for (let i = 0; i < hubPts.length; i++) openStar.push(hubPts[i]);

    // Continuous outer flange ring (CCW) sharing exact vertices with both mouthPts and footOuterPts
    for (let i = 0; i < mouthPts.length - 1; i++) outerRing.push(mouthPts[i]);
    for (let i = 0; i < footOuterPts.length - 1; i++) outerRing.push(footOuterPts[i]);
  }

  return { feet, openStar, outerRing };
}

/**
 * BASE — goes inside the bag. Flange down on the bed, threaded stem up.
 * The stem top has a TPU gasket groove and a recessed 45° retaining lip for the umbrella valve.
 */
export function buildBase(L, opts = {}) {
  const {
    flangeR = L.flangeR,
    flangeT = L.flangeT,
    stemTopZ = L.stemTopZ,
    withAirPath = true,
    withChannels = L.includeAirChannels
  } = opts;
  const mb = new ManifoldMeshBuilder();
  const nT = THREAD_SEGMENTS;
  const nF = 120;
  const ch = Math.min(0.6, flangeT * 0.25);

  const airHoles = [];
  if (withAirPath) {
    for (let i = 0; i < L.nAirHoles; i++) {
      const a = (i / L.nAirHoles) * Math.PI * 2;
      airHoles.push(circ(L.airHoleR, 24, Math.cos(a) * L.airHolePcdR, Math.sin(a) * L.airHolePcdR));
    }
  }
  const cavity = circ(L.barbCavityR, 48);
  const pin = circ(L.pinHoleR, 32);
  const hasLip = withAirPath && L.includeValveRetainingLip;
  const zSeat = hasLip ? L.zSeat : stemTopZ;
  const zCav = zSeat - L.seatPlateT;
  const G = L.channelDepth;

  // 1. Flange underside (food side) + outer wall with top chamfer
  let flangeTopRing;
  if (withAirPath && withChannels) {
    const { feet, openStar, outerRing } = makeOpenChannelGeometry(
      L.channelHubR, L.channelHalfW, flangeR, L.nAirHoles
    );
    const scaleTop = (flangeR - ch) / flangeR;
    flangeTopRing = outerRing.map(p => ({ x: p.x * scaleTop, y: p.y * scaleTop }));

    // 6 bottom sector feet sitting on Z=0
    for (const foot of feet) {
      mb.addTriangulatedZ(foot, [], 0, false);
      mb.addWallLoop(foot, 0, G, false);
    }
    // Open-ended radial channel ceiling at Z=G
    mb.addTriangulatedZ(openStar, [...airHoles, cavity], G, false);
    // Solid upper flange rim from Z=G to Z=flangeT with top chamfer
    stitchRings(mb, outerRing, G, outerRing, flangeT - ch);
    stitchRings(mb, outerRing, flangeT - ch, flangeTopRing, flangeT);
  } else {
    const flangeCircle = circ(flangeR, nF);
    flangeTopRing = circ(flangeR - ch, nF);
    if (withAirPath) {
      mb.addTriangulatedZ(flangeCircle, [...airHoles, cavity], 0, false);
    } else {
      mb.addTriangulatedZ(flangeCircle, [], 0, false);
    }
    stitchRings(mb, flangeCircle, 0, flangeCircle, flangeT - ch);
    stitchRings(mb, flangeCircle, flangeT - ch, flangeTopRing, flangeT);
  }

  // 2. Threaded stem
  const { minorR, topR } = addExternalThreadWall(mb, {
    zLow: flangeT,
    zHigh: stemTopZ,
    majorR: L.majorR,
    pitch: L.pitch,
    depth: L.threadDepth,
    nSeg: nT,
    topChamfer: 0.5
  });
  mb.addTriangulatedZ(flangeTopRing, [circ(minorR, nT)], flangeT, true);

  // 3. Air path, snap-in barb cavity, recessed valve pocket + 45° lip, and top TPU gasket groove
  if (withAirPath) {
    const zHoleBot = withChannels ? G : 0;
    for (const h of airHoles) mb.addWallLoop(h, zHoleBot, zSeat, true);
    mb.addWallLoop(cavity, zHoleBot, zCav, true);
    mb.addTriangulatedZ(cavity, [pin], zCav, false);
    mb.addWallLoop(pin, zCav, zSeat, true);

    const hasGroove = L.includeBaseGroove;
    const topOuterRing = circ(topR, nT);

    if (hasGroove) {
      const gOut = circ(L.grooveOR, nT);
      const gIn = circ(L.grooveIR, nT);
      const zG = L.zGrooveFloor;
      // Outer rim cap + annular groove walls & floor
      mb.addTriangulatedZ(topOuterRing, [gOut], stemTopZ, true);
      mb.addWallLoop(gOut, zG, stemTopZ, true);
      mb.addWallLoop(gIn, zG, stemTopZ, false);
      mb.addTriangulatedZ(gOut, [gIn], zG, true);

      if (hasLip) {
        const pocketRing = circ(L.valvePocketR, nT);
        const lipRing = circ(L.lipIR, nT);
        const zSlopeBot = zSeat + L.pocketStraightH;
        const zSlopeTop = zSlopeBot + L.lipSlopeH;
        mb.addTriangulatedZ(pocketRing, [...airHoles, pin], zSeat, true);
        stitchRingsInward(mb, pocketRing, zSeat, pocketRing, zSlopeBot);
        stitchRingsInward(mb, pocketRing, zSlopeBot, lipRing, zSlopeTop);
        stitchRingsInward(mb, lipRing, zSlopeTop, lipRing, stemTopZ);
        mb.addTriangulatedZ(gIn, [lipRing], stemTopZ, true);
      } else {
        mb.addTriangulatedZ(gIn, [...airHoles, pin], stemTopZ, true);
      }
    } else if (hasLip) {
      const pocketRing = circ(L.valvePocketR, nT);
      const lipRing = circ(L.lipIR, nT);
      const zSlopeBot = zSeat + L.pocketStraightH;
      const zSlopeTop = zSlopeBot + L.lipSlopeH;
      mb.addTriangulatedZ(pocketRing, [...airHoles, pin], zSeat, true);
      stitchRingsInward(mb, pocketRing, zSeat, pocketRing, zSlopeBot);
      stitchRingsInward(mb, pocketRing, zSlopeBot, lipRing, zSlopeTop);
      stitchRingsInward(mb, lipRing, zSlopeTop, lipRing, stemTopZ);
      mb.addTriangulatedZ(topOuterRing, [lipRing], stemTopZ, true);
    } else {
      mb.addTriangulatedZ(topOuterRing, [...airHoles, pin], stemTopZ, true);
    }
  } else {
    mb.addTriangulatedZ(circ(topR, nT), [], stemTopZ, true);
  }

  return { mesh: mb, topR, minorR };
}

/** Nut outer grip profile: smooth scalloped finger grips. */
function gripPoints(R, depth, lobes, n, inset = 0) {
  const pts = new Array(n);
  for (let s = 0; s < n; s++) {
    const a = (s / n) * Math.PI * 2;
    const wave = 0.5 - 0.5 * Math.cos(a * lobes);
    const r = R - depth * Math.pow(wave, 2.2) - inset;
    pts[s] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }
  return pts;
}

/**
 * NUT — screws on from outside the bag. Flat side down; the raised rim on top is the
 * sealing face for a hand-pump cup or the TPU hose adapter.
 */
export function buildNut(L, opts = {}) {
  const {
    bodyH = L.nutBodyH,
    rimH = L.rimH,
    clearance = L.clearance,
    outerR = L.nutR,
    withRim = true,
    flats = 0
  } = opts;
  const mb = new ManifoldMeshBuilder();
  const nT = THREAD_SEGMENTS;
  const nO = 120;

  const { botLoop, topLoop, entryR } = addInternalThreadWall(mb, {
    zLow: 0,
    zHigh: bodyH,
    majorR: L.majorR,
    pitch: L.pitch,
    threadDepth: L.threadDepth,
    clearance,
    chamferZ: 0.8,
    segments: nT
  });

  // Outer body profile
  let mk;
  if (flats > 0) {
    // Gauge rings: k flats identify the clearance step
    mk = (inset) => {
      const pts = new Array(nO);
      for (let s = 0; s < nO; s++) {
        const a = (s / nO) * Math.PI * 2;
        let r = outerR - inset;
        for (let f = 0; f < flats; f++) {
          const phi = (f / flats) * Math.PI * 2 + Math.PI / 2;
          const c = Math.cos(a - phi);
          if (c > 1e-3) r = Math.min(r, (outerR - 1.4 - inset) / c);
        }
        pts[s] = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      }
      return pts;
    };
  } else {
    mk = (inset) => gripPoints(outerR, L.gripDepth, 12, nO, inset);
  }
  const ch = 0.6;
  const o0 = mk(ch);
  const o1 = mk(0);
  stitchRings(mb, o0, 0, o1, ch);
  stitchRings(mb, o1, ch, o1, bodyH - ch);
  stitchRings(mb, o1, bodyH - ch, o0, bodyH);
  mb.addTriangulatedZ(o0, [botLoop], 0, false);

  if (withRim) {
    const rimO = circ(L.rimOR, nT);
    const rimI = circ(L.rimIR, nT);
    mb.addTriangulatedZ(o0, [rimO], bodyH, true);
    mb.addTriangulatedZ(rimI, [topLoop], bodyH, true);
    const zTop = bodyH + rimH;
    const rimOTop = circ(L.rimOR - 0.4, nT);
    stitchRings(mb, rimO, bodyH, rimO, zTop - 0.4);
    stitchRings(mb, rimO, zTop - 0.4, rimOTop, zTop);
    mb.addWallLoop(rimI, bodyH, zTop, true);
    mb.addTriangulatedZ(rimOTop, [rimI], zTop, true);
  } else {
    mb.addTriangulatedZ(o0, [topLoop], bodyH, true);
  }

  return { mesh: mb, entryR };
}

/** GASKET — TPU ring for clamping the bag film. */
export function buildGasket(L) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, L.gasketT, L.gasketOR, L.gasketIR, THREAD_SEGMENTS, 0, 0);
  return mb;
}

/** SLIP WASHER — PETG/PLA ring between the nut and outer gasket/film so the nut spins freely. */
export function buildSlipWasher(L) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, L.washerT, L.washerOR, L.washerIR, THREAD_SEGMENTS, 0.25, 0.25);
  return mb;
}

/**
 * VALVE — TPU umbrella disc. Printed disc-down with zero supports; flipped barb-down
 * when snapped into the base stem so the flat seat face lies over the 6 air holes
 * under the retaining lip.
 */
export function buildValve(L) {
  const mb = new ManifoldMeshBuilder();
  const T = L.valveT;
  const zNeck = T + L.seatPlateT;
  const zShoulder = zNeck + 0.6;
  const zTip = zShoulder + L.barbLen;
  const prof = [
    { r: 0, z: 0 },
    { r: L.valveR - 0.25, z: 0 },
    { r: L.valveR, z: T * 0.45 },
    { r: L.valveR, z: T },
    { r: L.neckR, z: T },
    { r: L.neckR, z: zNeck },
    { r: L.barbR, z: zShoulder },
    { r: 0.9, z: zTip },
    { r: 0, z: zTip }
  ];
  addRevolveProfile(mb, prof, { segments: THREAD_SEGMENTS, closedLoop: false });
  return { mesh: mb, height: zTip };
}

/** PUMP SEAL GASKET — TPU ring seated inside the top groove of the Valve Base. */
export function buildPumpSealGasket(L) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, L.pumpGasketH, L.pumpGasketOR, L.pumpGasketIR, THREAD_SEGMENTS, 0.15, 0.15);
  return mb;
}

/**
 * PUMP ADAPTER — rigid PETG coupler whose bottom annular tongue registers directly
 * into the Valve Base groove and seals onto the TPU pump gasket (bypassing the nut
 * threads). Uses 45° internal & external tapers so it prints tongue-down with zero supports.
 */
export function buildPumpAdapter(L) {
  const mb = new ManifoldMeshBuilder();
  const tIR = L.adapterTongueIR;
  const tOR = L.adapterTongueOR;
  const tH = L.adapterTongueH;
  const neckOR = L.adapterNeckOR;          // Clears nut bore/rim
  const flareZ = Math.max(tH + (neckOR - tOR) + 1.5, L.adapterClearH);
  const gripOR = Math.max(neckOR + 2.2, L.rimOR - 1.5);
  const gripFlareH = Math.max(0.5, gripOR - neckOR);
  const bR = L.hoseBarbOD * 0.5;
  const bore = Math.max(1.1, Math.min(2.0, bR - 1.5));
  const innerCavH = tH + 1.2;
  const innerConeH = Math.max(1.0, tIR - bore);
  const zRoof = Math.max(flareZ + gripFlareH + 2.0, innerCavH + innerConeH + 1.2);
  const ridgeL = L.hoseLen / 3;

  const prof = [
    { r: tIR, z: 0 },
    { r: tOR, z: 0 },
    { r: tOR, z: tH },
    { r: neckOR, z: tH + Math.max(0.2, neckOR - tOR) },
    { r: neckOR, z: flareZ },
    { r: gripOR, z: flareZ + gripFlareH },
    { r: gripOR, z: zRoof - 0.6 },
    { r: gripOR - 0.6, z: zRoof },
    { r: bR + 0.55, z: zRoof }
  ];
  for (let i = 0; i < 3; i++) {
    const za = zRoof + i * ridgeL;
    prof.push({ r: bR - 0.45, z: za + ridgeL - 0.8 });
    if (i < 2) prof.push({ r: bR + 0.55, z: za + ridgeL });
  }
  const zTip = zRoof + 3 * ridgeL - 0.8;
  prof.push({ r: bore, z: zTip });
  prof.push({ r: bore, z: innerCavH + innerConeH });
  prof.push({ r: tIR, z: innerCavH });

  addRevolveProfile(mb, prof, { segments: THREAD_SEGMENTS, closedLoop: true });
  return { mesh: mb, height: zTip, outerR: gripOR };
}

/** HOLE TEMPLATE — trace the inner circle onto the bag, then cut. */
export function buildHoleTemplate(L) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, 1.2, L.holeR + 7, L.holeR, 72, 0.3, 0);
  return mb;
}

/** Thin bag-film disc for the assembled-view overlay (not printed). */
export function buildFilmPreview(L) {
  const mb = new ManifoldMeshBuilder();
  addTube(mb, 0, 0, 0, Math.max(0.08, L.filmT), L.flangeR + 22, L.holeR, 72, 0, 0);
  return mb;
}
