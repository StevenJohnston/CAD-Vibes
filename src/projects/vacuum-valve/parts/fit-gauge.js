/**
 * Thread Fit Gauge — a short threaded stub plus three thin test nuts at
 * clearance −0.10 / ±0 / +0.10 mm around the chosen Thread Clearance.
 * Test nuts are identified by 1, 2 or 3 flats on their outside.
 */

import { ManifoldMeshBuilder } from '../../../cad/mesh-builder.js';
import { createPart } from '../../../cad/part-contract.js';
import { buildBase, buildNut } from './valve-parts.js';

export function buildThreadFitGauge(params, L) {
  const steps = [-0.10, 0.0, 0.10];
  const mb = new ManifoldMeshBuilder();

  const stubFlangeR = L.majorR + 4.0;
  const stub = buildBase(L, {
    flangeR: stubFlangeR,
    flangeT: 2.0,
    stemTopZ: 2.0 + 7.0,
    withAirPath: false,
    withChannels: false
  });
  mb.appendTransformed(stub.mesh, 0, 0, 0);

  const ringR = L.majorR + L.clearance + 3.6;
  const pitchX = stubFlangeR + ringR + 4.0;
  steps.forEach((d, i) => {
    const c = Math.max(0.05, L.clearance + d);
    const ring = buildNut(L, {
      bodyH: 5.0,
      clearance: c,
      outerR: ringR,
      withRim: false,
      flats: i + 1
    });
    const col = i - 1; // -1, 0, +1
    mb.appendTransformed(ring.mesh, col * (ringR * 2 + 4) , -pitchX, 0);
  });

  const clearances = steps.map(d => Math.max(0.05, L.clearance + d));
  const primaryPart = createPart({
    id: 'vac_thread_gauge',
    name: `Thread Fit Gauge M${params.stemDiameter.toFixed(0)}×${params.threadPitch.toFixed(1)}`,
    category: 'calibration',
    filename: `vacuum_valve_thread_gauge_M${params.stemDiameter.toFixed(0)}.stl`,
    mesh: mb,
    printable: true,
    qty: 1,
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.1,
    assemblyTransform: { position: [0, 0, 0], rotation: [0, 0, 0] },
    printOrientationNote: `Print in the same PETG as the real parts (~15 min). Screw each ring onto the stub: 1 flat = ${clearances[0].toFixed(2)} mm, 2 flats = ${clearances[1].toFixed(2)} mm, 3 flats = ${clearances[2].toFixed(2)} mm clearance. Pick the snuggest ring that still spins freely and set Thread Clearance to it.`
  });

  return {
    parts: [primaryPart],
    primaryPart,
    steps,
    summary: `Thread rings: 1 flat ${clearances[0].toFixed(2)} • 2 flats ${clearances[1].toFixed(2)} • 3 flats ${clearances[2].toFixed(2)} mm clearance`
  };
}
