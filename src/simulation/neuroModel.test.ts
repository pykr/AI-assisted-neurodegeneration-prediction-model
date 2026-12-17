import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAIN_NODES,
  CONNECTOME_TRACTS,
  NODE_IDS,
  NEUROTRANSMITTER_ORDER,
  classifyLevelPhase,
  computeNodeTrajectorySeries,
  computeSimulationSnapshot,
  getIncidentTracts,
  sanitizePerturbations,
} from './neuroModel';

test('defines all 6 anatomical nodes and valid connectome tracts', () => {
  assert.equal(BRAIN_NODES.length, 6);
  const idSet = new Set(NODE_IDS);
  for (const expected of ['EC', 'HPC', 'BF', 'SN', 'STR', 'PFC']) {
    assert.ok(idSet.has(expected as typeof NODE_IDS[number]), `Missing node ${expected}`);
  }
  for (const tract of CONNECTOME_TRACTS) {
    assert.ok(idSet.has(tract.from), `Invalid tract origin ${tract.from}`);
    assert.ok(idSet.has(tract.to), `Invalid tract target ${tract.to}`);
    assert.notEqual(tract.from, tract.to);
    assert.ok(tract.weight > 0 && tract.weight <= 1);
  }
});

test('healthy aging preserves homeostatic state across all 6 nodes through year 10', () => {
  const y0 = computeSimulationSnapshot('healthy', 0);
  const y10 = computeSimulationSnapshot('healthy', 10);

  for (const id of NODE_IDS) {
    assert.equal(y0.nodes[id].phase, 'homeostatic');
    assert.equal(y10.nodes[id].phase, 'homeostatic', `Expected ${id} to remain homeostatic`);
    for (const nt of NEUROTRANSMITTER_ORDER) {
      assert.ok(y10.nodes[id].levels[nt] < y0.nodes[id].levels[nt], `${id}.${nt} should gently decline`);
      assert.ok(y10.nodes[id].levels[nt] >= 75, `${id}.${nt} dropped too steeply in healthy aging`);
    }
  }
});

test('cholinergic drift originates in BF/EC and cascades downstream to HPC then PFC while sparing SN', () => {
  const y4 = computeSimulationSnapshot('cholinergic', 4.5);
  const y9 = computeSimulationSnapshot('cholinergic', 9);

  const bfAchLoss4 = -y4.nodes.BF.deltas.ach;
  const hpcAchLoss4 = -y4.nodes.HPC.deltas.ach;
  const pfcAchLoss4 = -y4.nodes.PFC.deltas.ach;

  assert.ok(bfAchLoss4 > hpcAchLoss4, `Expected BF loss (${bfAchLoss4}) > HPC loss (${hpcAchLoss4}) at Y4.5`);
  assert.ok(hpcAchLoss4 > pfcAchLoss4, `Expected HPC loss (${hpcAchLoss4}) > PFC loss (${pfcAchLoss4}) at Y4.5`);
  assert.equal(y9.nodes.SN.phase, 'homeostatic');
  assert.equal(y9.nodes.BF.phase, 'degenerative');
  assert.ok(y9.nodes.HPC.phase !== 'homeostatic');
  assert.ok(y9.nodes.PFC.phase !== 'homeostatic');

  const bfOut = getIncidentTracts(y4, 'BF').outgoing;
  assert.ok(bfOut.some((t) => t.to === 'HPC' && t.flux > 0.3), 'Expected strong BF->HPC propagation flux');
});

test('dopaminergic drift starts in SN DA and spreads along nigrostriatal and frontostriatal pathways', () => {
  const y4 = computeSimulationSnapshot('dopaminergic', 4.5);
  const y9 = computeSimulationSnapshot('dopaminergic', 9);

  const snDaLoss4 = -y4.nodes.SN.deltas.da;
  const strDaLoss4 = -y4.nodes.STR.deltas.da;
  const pfcDaLoss4 = -y4.nodes.PFC.deltas.da;

  assert.ok(snDaLoss4 > strDaLoss4, `Expected SN loss (${snDaLoss4}) > STR loss (${strDaLoss4})`);
  assert.ok(strDaLoss4 > pfcDaLoss4, `Expected STR loss (${strDaLoss4}) > PFC loss (${pfcDaLoss4})`);
  assert.equal(y9.nodes.SN.phase, 'degenerative');
  assert.ok(y9.nodes.STR.phase !== 'homeostatic');
  assert.equal(y9.nodes.EC.phase, 'homeostatic');

  const snToStr = y4.tracts.find((t) => t.from === 'SN' && t.to === 'STR');
  assert.ok(snToStr && snToStr.flux > 0.4, 'Expected active SN->STR propagation flux');
});

test('custom perturbation propagates deficit downstream and resets cleanly when empty', () => {
  const healthy8 = computeSimulationSnapshot('healthy', 8);
  const emptyCustom8 = computeSimulationSnapshot('custom', 8, {});
  assert.deepEqual(emptyCustom8.nodes.STR.levels, healthy8.nodes.STR.levels);

  const perturbedSn8 = computeSimulationSnapshot('custom', 8, { SN: { da: 55 } });
  assert.equal(perturbedSn8.nodes.SN.isPerturbed, true);
  assert.ok(
    perturbedSn8.nodes.STR.levels.da < healthy8.nodes.STR.levels.da - 12,
    'Expected downstream STR DA reduction after perturbing SN DA',
  );
  assert.ok(
    perturbedSn8.nodes.PFC.levels.da < healthy8.nodes.PFC.levels.da - 5,
    'Expected secondary PFC DA reduction downstream of SN/STR',
  );
  assert.equal(perturbedSn8.nodes.EC.levels.da, healthy8.nodes.EC.levels.da);
});

test('uncertainty bands widen smoothly across forecasted years and stay within [0, 100]', () => {
  const series = computeNodeTrajectorySeries('cholinergic', 'HPC', {}, 1);
  assert.equal(series.length, 11);
  for (let i = 0; i < series.length; i++) {
    const pt = series[i];
    for (const nt of NEUROTRANSMITTER_ORDER) {
      const band = pt.uncertainty[nt];
      assert.ok(band.lower >= 0 && band.lower <= pt.levels[nt]);
      assert.ok(band.upper <= 100 && band.upper >= pt.levels[nt]);
      if (i > 0) {
        assert.ok(
          band.halfWidth >= series[i - 1].uncertainty[nt].halfWidth,
          `Uncertainty band should not narrow for ${nt} at year ${pt.year}`,
        );
      }
    }
  }
  assert.ok(series[10].uncertainty.ach.halfWidth > series[2].uncertainty.ach.halfWidth * 3);
});

test('phase classification thresholds and perturbation sanitization behave strictly', () => {
  assert.equal(classifyLevelPhase(85), 'homeostatic');
  assert.equal(classifyLevelPhase(72), 'homeostatic');
  assert.equal(classifyLevelPhase(71.9), 'compensatory');
  assert.equal(classifyLevelPhase(48), 'compensatory');
  assert.equal(classifyLevelPhase(47.9), 'degenerative');

  const cleaned = sanitizePerturbations({
    SN: { da: 120, ach: -10, ei: 15.6 },
    UNKNOWN: { da: 40 },
  });
  assert.deepEqual(cleaned, { SN: { da: 65, ei: 16 } });
});
