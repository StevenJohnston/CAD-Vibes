import test from 'node:test';
import assert from 'node:assert/strict';
import { ManifoldMeshBuilder } from '../../src/cad/mesh-builder.js';
import { addBox } from '../../src/cad/primitives.js';
import { createPart } from '../../src/cad/part-contract.js';
import {
  resolveGuidePose, transformMesh, MeshIndex, checkPair, pairTolerance,
  progressSamplesForStep, materialTier, PoseIndexCache
} from '../../src/cad/clip-test.js';

function boxPart(id, min, max, { material = 'PETG', position = [0, 0, 0], rotation = [0, 0, 0] } = {}) {
  const mb = new ManifoldMeshBuilder();
  addBox(mb, min[0], max[0], min[1], max[1], min[2], max[2]);
  const mesh = mb.ensureOutwardWinding();
  return createPart({
    id, name: id, mesh,
    assemblyTransform: { position, rotation },
    explodedOffset: [0, 0, 0],
    meta: { material }
  });
}

function posedIndex(part, poseOverrides = {}) {
  const pose = {
    position: part.assemblyTransform.position,
    rotation: part.assemblyTransform.rotation,
    pivot: [0, 0, 0], spinAngle: 0, localU: 1, spinAxis: 'y', ...poseOverrides
  };
  return new MeshIndex(transformMesh(part, pose));
}

test('pointInside: centre inside, outside point outside (unit cube)', () => {
  const idx = posedIndex(boxPart('cube', [-5, -5, -5], [5, 5, 5]));
  assert.equal(idx.pointInside([0, 0, 0]), true);
  assert.equal(idx.pointInside([20, 0, 0]), false);
  assert.equal(idx.pointInside([0, 0, -20]), false);
});

test('checkPair: half-overlapping cubes report ~50% volume overlap of the smaller', () => {
  const a = boxPart('a', [0, 0, 0], [10, 10, 10]);
  const b = boxPart('b', [5, 0, 0], [15, 10, 10]);
  const r = checkPair(a, posedIndex(a), b, posedIndex(b), { volumeMode: 'all', volumeSamples: 3000, surfaceSamples: 800 });
  assert.ok(r, 'expected an AABB-overlap result');
  assert.ok(Math.abs(r.overlapPctSmaller - 50) < 4, `overlapPctSmaller=${r.overlapPctSmaller}`);
  // Only the shared x=10 face is buried (100 of 600 mm^2); the top/bottom
  // strips at z=10/0 lie on B's coincident faces and must not count.
  assert.ok(r.surfacePct > 10 && r.surfacePct < 25, `surfacePct=${r.surfacePct}`);
  assert.ok(r.violated, 'hard-plastic half overlap must violate rigid tolerance');
});

test('checkPair: separated cubes give no result; face-touching cubes do not violate', () => {
  const a = boxPart('a', [0, 0, 0], [10, 10, 10]);
  const far = boxPart('far', [20, 0, 0], [30, 10, 10]);
  assert.equal(checkPair(a, posedIndex(a), far, posedIndex(far), {}), null);
  const touching = boxPart('touch', [10, 0, 0], [20, 10, 10]);
  // Coincident faces do not even overlap in AABB terms: no clip reported.
  assert.equal(checkPair(a, posedIndex(a), touching, posedIndex(touching), {}), null);
});

test('material tiers: TPU vs PETG pair uses the flexible allowance; PETG/PETG stays rigid', () => {
  const tpu = boxPart('spring', [0, 0, 0], [10, 10, 10], { material: 'TPU' });
  const petg = boxPart('plate', [0, 0, 0], [10, 10, 10], { material: 'PETG' });
  assert.equal(materialTier('TPU'), 'flexible');
  assert.equal(materialTier('PETG'), 'rigid');
  assert.equal(materialTier(undefined), 'rigid');
  const mixed = pairTolerance(tpu, petg);
  assert.ok(mixed.maxSurfacePct > 1, 'flexible partner must widen the pair allowance');
  const hard = pairTolerance(petg, boxPart('other', [0, 0, 0], [1, 1, 1]));
  assert.equal(hard.maxSurfacePct, 0.25);
  // A plate resting 0.5 mm into a TPU spring (5% of the spring's height)
  // buries the spring's bottom face but is bounded compression: it passes
  // flexible limits (volume judged against the spring, not the plate).
  const plate = boxPart('plate2', [0, 0, -2], [10, 10, 0.5], { material: 'PETG' });
  const r = checkPair(tpu, posedIndex(tpu), plate, posedIndex(plate), { volumeMode: 'all', volumeSamples: 1500, surfaceSamples: 600 });
  assert.equal(r.violated, false, `TPU 0.5 mm compression should pass flexible limits: ${JSON.stringify(r)}`);
});

test('pairRules override is recorded and only applies to the named pair', () => {
  const a = boxPart('ref_m4_bolt_1', [0, 0, 0], [10, 10, 10]);
  const b = boxPart('ref_m4_nut_1', [5, 0, 0], [15, 10, 10]);
  const rules = [{ a: 'ref_m4_bolt_', b: 'ref_m4_nut_', tolerance: { maxSurfacePct: 100, maxVolumePctSmaller: 100, maxDepthMm: 100 }, reason: 'thread engagement' }];
  const r = checkPair(a, posedIndex(a), b, posedIndex(b), { pairRules: rules, volumeMode: 'all' });
  assert.equal(r.violated, false);
  assert.equal(r.ruleReason, 'thread engagement');
  const other = boxPart('other', [5, 0, 0], [15, 10, 10]);
  const r2 = checkPair(a, posedIndex(a), other, posedIndex(other), { pairRules: rules, volumeMode: 'all' });
  assert.equal(r2.violated, true);
  assert.equal(r2.ruleReason, null);
});

test('resolveGuidePose: clip offset, spin modes, and bounds-centre pivot', () => {
  const part = boxPart('plate', [-10, -10, 0], [10, 10, 10]);
  const clip = { partId: 'plate', t0: 0, t1: 1, waypoints: [[0, 0, 50], [0, 0, 0]], spin: { axis: 'y', turns: 0.5, mode: 'hold' } };
  const start = resolveGuidePose(part, clip, 0);
  assert.deepEqual(start.position, [0, 0, 50]);
  assert.equal(start.spinAngle, 0);
  const end = resolveGuidePose(part, clip, 1);
  assert.deepEqual(end.position, [0, 0, 0]);
  assert.ok(Math.abs(end.spinAngle - Math.PI) < 1e-9);
  assert.deepEqual(end.pivot, [0, 0, 5]); // bounds centre, not origin
  const pre = resolveGuidePose(part, { ...clip, spin: { axis: 'y', turns: 0.5, mode: 'pre' } }, 0);
  assert.ok(Math.abs(pre.spinAngle - Math.PI) < 1e-9, 'pre spin is full angle from t=0');
  const ret = resolveGuidePose(part, { ...clip, spin: { axis: 'x', turns: 1, mode: 'return' } }, 0.5);
  assert.ok(Math.abs(ret.spinAngle - Math.PI * 2) < 1e-9, 'return spin peaks at mid-clip');
});

test('progressSamplesForStep: uniform grid plus clip boundaries and midpoints', () => {
  const step = { clips: [{ t0: 0.2, t1: 0.8 }, { t0: 0, t1: 0.2 }] };
  const samples = progressSamplesForStep(step, 5);
  assert.deepEqual(samples, [0, 0.1, 0.2, 0.25, 0.5, 0.75, 0.8, 1]);
});

test('PoseIndexCache: same pose reuses one index, moved pose builds a new one', () => {
  const cache = new PoseIndexCache();
  const part = boxPart('cube', [-5, -5, -5], [5, 5, 5]);
  const pose = { position: [0, 0, 0], rotation: [0, 0, 0], pivot: [0, 0, 0], spinAngle: 0, localU: 1, spinAxis: 'y' };
  assert.equal(cache.get(part, pose), cache.get(part, pose));
  assert.notEqual(cache.get(part, pose), cache.get(part, { ...pose, position: [1, 0, 0] }));
});
