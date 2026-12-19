/**
 * Fast ~8-Minute Modular Interlock Fit Calibration Gauge.
 *
 * Includes TWO flat-printed test coupons:
 *   1. Socket & Channel Gauge Card: 3 dovetail sockets spanning [-0.08, 0.00, +0.08 mm]
 *      around your current `fitClearance`, plus a wall-to-channel slot test notch.
 *   2. Matching Male Dovetail & Wall-Thickness Key Coupon: snaps into each socket and
 *      the U-channel slot so you can dial in an exact snug fit before printing full panels.
 *
 * Both coupons print flat on Z = 0 with crisp engraved clearance labels and ZERO supports.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import {
  buildStencilTextLoops,
  addEngravedStencilPockets
} from '../../../cad/stencil-text.js';
import { createPart } from '../../../cad/part-contract.js';
import { buildFeaturedRect2D } from './dovetail-helpers.js';

const CLR_OFFSETS = [-0.08, 0.0, 0.08];

export function buildShieldFitGauge(params) {
  const tw = params.wallThickness;
  const baseClr = params.fitClearance;
  const paneClr = params.bracePanelClearance !== undefined ? params.bracePanelClearance : (baseClr * 0.8);
  const minStep = Math.max(0.0, Number((baseClr - 0.08).toFixed(2)));
  const steps = [minStep, Number((minStep + 0.08).toFixed(2)), Number((minStep + 0.16).toFixed(2))];

  const neckW = 14.0;
  const headW = 21.0;
  const depth = 8.0;
  const pitch = 30.0;
  const slotW = tw + 2.0 * paneClr;

  const cardH = 26.0;
  const slotSectionW = slotW + 16.0;
  const dovetailSpanW = pitch * steps.length + 14.0;
  const totalW = dovetailSpanW + slotSectionW;

  const x0 = -totalW * 0.5;
  const x1 = totalW * 0.5;
  const y0 = -cardH * 0.5;
  const y1 = cardH * 0.5;

  // Build top edge features (right-to-left along top edge y = y1):
  // Left side has 3 female dovetail sockets; right end has wall-channel slot notch
  const topFeats = [];
  const labelCentersX = [];
  for (let i = 0; i < steps.length; i++) {
    const cx = x0 + 7.0 + pitch * (i + 0.5);
    labelCentersX.push(cx);
    // Top edge runs from (x1, y1) -> (x0, y1), so s = x1 - cx
    topFeats.push({
      type: 'dovetail',
      sCenter: x1 - cx,
      neckW,
      headW,
      depth,
      dir: -1,
      clearance: steps[i]
    });
  }

  // Add a rectangular wall-channel test notch on the right side by carving a square-ish dovetail?
  // Better: construct the card outline cleanly with the 3 dovetail sockets on top and a clean
  // U-channel slot notch on the right edge!
  const cardPoly = buildFeaturedRect2D(x0, x1, y0, y1, {
    top: topFeats,
    right: [
      {
        type: 'dovetail',
        sCenter: cardH * 0.5,
        neckW: slotW,
        headW: slotW + 0.02,
        depth: 10.0,
        dir: -1,
        clearance: 0
      }
    ]
  });

  const cardMb = new ManifoldMeshBuilder();
  const engraveLoops = [];
  const labelY = y0 + 6.5;
  for (let i = 0; i < steps.length; i++) {
    const tag = steps[i].toFixed(2);
    const loops = buildStencilTextLoops(tag, labelCentersX[i], labelY, 2.3, 3.8, 0.5, 0.5, 0, false);
    for (let k = 0; k < loops.length; k++) engraveLoops.push(loops[k]);
  }
  const slotLabelX = x1 - slotSectionW * 0.5 - 3.0;
  const slotLoops = buildStencilTextLoops('CH', slotLabelX, labelY, 2.4, 3.8, 0.5, 0.5, 0, false);
  for (let k = 0; k < slotLoops.length; k++) engraveLoops.push(slotLoops[k]);

  cardMb.addTriangulatedZ(cardPoly, [], 0, false);
  cardMb.addWallLoop(cardPoly, 0, tw, false);
  cardMb.addTriangulatedZ(cardPoly, engraveLoops, tw, true);
  if (engraveLoops.length > 0) {
    addEngravedStencilPockets(cardMb, engraveLoops, tw, 0.4, true);
  }
  cardMb.ensureOutwardWinding();
  cardMb.shiftToBedOrigin(true);

  // Matching Male Dovetail + Wall-Edge Test Key Coupon
  const keyW = 34.0;
  const keyH = 18.0;
  const keyPoly = buildFeaturedRect2D(-keyW * 0.5, keyW * 0.5, -keyH * 0.5, keyH * 0.5, {
    bottom: [
      {
        type: 'dovetail',
        sCenter: keyW * 0.5,
        neckW,
        headW,
        depth,
        dir: 1,
        clearance: baseClr
      }
    ]
  });
  const keyMb = new ManifoldMeshBuilder();
  keyMb.addExtrudedPolygon(keyPoly, 0, tw);
  keyMb.ensureOutwardWinding();
  keyMb.shiftToBedOrigin(true);

  const socketPart = createPart({
    id: 'splash_shield_fit_gauge_card',
    name: 'Dovetail & Channel Fit Gauge Card',
    category: 'calibration',
    filename: 'grinder_splash_fit_gauge_card.stl',
    mesh: cardMb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.10,
    assemblyTransform: { position: [0, -14, 0], rotation: [0, 0, 0] },
    printOrientationNote: `Print flat on Z = 0 (~6 min, ZERO supports). Tests 3 dovetail clearances (${steps.map(s => `${s.toFixed(2)}`).join(' / ')} mm) + ${slotW.toFixed(2)} mm U-channel slot.`
  });

  const keyPart = createPart({
    id: 'splash_shield_fit_gauge_key',
    name: 'Matching Dovetail & Wall Test Key',
    category: 'calibration',
    filename: 'grinder_splash_fit_gauge_key.stl',
    mesh: keyMb,
    printable: true,
    qty: 1,
    color: 0x38bdf8,
    roughness: 0.38,
    metalness: 0.10,
    assemblyTransform: { position: [0, 20, 0], rotation: [0, 0, 0] },
    printOrientationNote: `Print flat on Z = 0 alongside Gauge Card (~3 min, ZERO supports). Test both the male dovetail tab and the ${tw.toFixed(2)} mm thick flat edge inside the channel notch.`
  });

  return {
    parts: [socketPart, keyPart],
    primaryPart: socketPart,
    steps,
    summary: `3-Step Interlock Fit Gauge — Clearances ${steps.map(s => `${s.toFixed(2)} mm`).join(' | ')} + ${slotW.toFixed(2)} mm channel`
  };
}
