export type NodeId = 'EC' | 'HPC' | 'BF' | 'SN' | 'STR' | 'PFC';

export type NeurotransmitterId = 'ach' | 'da' | 'ei';

export type ScenarioId = 'healthy' | 'cholinergic' | 'dopaminergic' | 'custom';

export type TrajectoryPhase = 'homeostatic' | 'compensatory' | 'degenerative';

export interface NeurotransmitterLevels {
  ach: number;
  da: number;
  ei: number;
}

export interface NeurotransmitterUncertainty {
  ach: { lower: number; upper: number; halfWidth: number };
  da: { lower: number; upper: number; halfWidth: number };
  ei: { lower: number; upper: number; halfWidth: number };
}

export interface BrainNodeSpec {
  id: NodeId;
  name: string;
  mni: string;
  regionGroup: string;
  position: [number, number, number];
  baseline: NeurotransmitterLevels;
  clinicalRole: string;
  everydayRole: string;
}

export interface TractSpec {
  id: string;
  from: NodeId;
  to: NodeId;
  name: string;
  primary: NeurotransmitterId;
  secondary?: NeurotransmitterId;
  secondaryCoupling?: number;
  weight: number;
  lagYears: number;
  archOffset: [number, number, number];
}

export interface ScenarioSpec {
  id: ScenarioId;
  label: string;
  shortLabel: string;
  descriptor: string;
  summary: string;
  defaultFocusNode: NodeId;
}

export type PerturbationMap = Partial<Record<NodeId, Partial<Record<NeurotransmitterId, number>>>>;

export interface NodeSnapshot {
  id: NodeId;
  levels: NeurotransmitterLevels;
  baseline: NeurotransmitterLevels;
  deltas: NeurotransmitterLevels;
  uncertainty: NeurotransmitterUncertainty;
  compositeIndex: number;
  phase: TrajectoryPhase;
  primaryDeficitNt: NeurotransmitterId;
  primaryDeficitDelta: number;
  isPerturbed: boolean;
}

export interface TractSnapshot {
  id: string;
  from: NodeId;
  to: NodeId;
  name: string;
  primary: NeurotransmitterId;
  flux: number; // 0..1 normalized directional propagation intensity
  phase: TrajectoryPhase;
}

export interface SimulationSnapshot {
  year: number;
  scenarioId: ScenarioId;
  nodes: Record<NodeId, NodeSnapshot>;
  tracts: TractSnapshot[];
}

export interface SeriesPoint {
  year: number;
  levels: NeurotransmitterLevels;
  uncertainty: NeurotransmitterUncertainty;
  phase: TrajectoryPhase;
}

export const FORECAST_START_YEAR = 2;
export const MAX_YEAR = 10;
const STEP_YEARS = 0.25;
const TOTAL_STEPS = Math.round(MAX_YEAR / STEP_YEARS);

export const NEUROTRANSMITTER_META: Record<
  NeurotransmitterId,
  { id: NeurotransmitterId; name: string; short: string; unit: string; lineColor: string }
> = {
  ach: {
    id: 'ach',
    name: 'Acetylcholine',
    short: 'ACh',
    unit: '%',
    lineColor: '#38BDF8',
  },
  da: {
    id: 'da',
    name: 'Dopamine',
    short: 'DA',
    unit: '%',
    lineColor: '#A78BFA',
  },
  ei: {
    id: 'ei',
    name: 'Glutamate / GABA',
    short: 'E/I Balance',
    unit: '%',
    lineColor: '#34D399',
  },
};

export const NEUROTRANSMITTER_ORDER: NeurotransmitterId[] = ['ach', 'da', 'ei'];

export const PHASE_META: Record<
  TrajectoryPhase,
  {
    id: TrajectoryPhase;
    label: string;
    wellbeingLabel: string;
    glyph: string;
    hex: string;
    textClass: string;
    barClass: string;
    borderClass: string;
    bgTintClass: string;
  }
> = {
  homeostatic: {
    id: 'homeostatic',
    label: 'Homeostatic',
    wellbeingLabel: 'Balanced range',
    glyph: '○',
    hex: '#22D3EE',
    textClass: 'text-cyan-300',
    barClass: 'bg-cyan-400',
    borderClass: 'border-cyan-400/40',
    bgTintClass: 'bg-cyan-400/10',
  },
  compensatory: {
    id: 'compensatory',
    label: 'Compensatory',
    wellbeingLabel: 'Adaptive load',
    glyph: '▲',
    hex: '#F59E0B',
    textClass: 'text-amber-300',
    barClass: 'bg-amber-400',
    borderClass: 'border-amber-400/40',
    bgTintClass: 'bg-amber-400/10',
  },
  degenerative: {
    id: 'degenerative',
    label: 'Degenerative',
    wellbeingLabel: 'Elevated drift',
    glyph: '◆',
    hex: '#FB7185',
    textClass: 'text-rose-300',
    barClass: 'bg-rose-400',
    borderClass: 'border-rose-400/45',
    bgTintClass: 'bg-rose-400/10',
  },
};

export const BRAIN_NODES: BrainNodeSpec[] = [
  {
    id: 'EC',
    name: 'Entorhinal Cortex',
    mni: '±26, -8, -30 mm',
    regionGroup: 'Medial temporal',
    position: [0.68, -0.58, 0.14],
    baseline: { ach: 91.5, da: 88.2, ei: 92.4 },
    clinicalRole: 'Primary cortical interface funneling multimodal memory cues into the hippocampal formation via the perforant pathway.',
    everydayRole: 'Acts like a mental compass and inbox, organizing places, timing, and daily details so memories store cleanly.',
  },
  {
    id: 'HPC',
    name: 'Hippocampus',
    mni: '±28, -26, -14 mm',
    regionGroup: 'Limbic arch',
    position: [0.80, -0.22, -0.50],
    baseline: { ach: 92.8, da: 87.6, ei: 93.1 },
    clinicalRole: 'Episodic memory consolidation and spatial indexing hub sensitive to cholinergic tone and excitatory-inhibitory stability.',
    everydayRole: 'Turns everyday experiences and conversations into lasting memories and helps link related ideas during rest and sleep.',
  },
  {
    id: 'BF',
    name: 'Basal Forebrain',
    mni: '±8, -2, -10 mm',
    regionGroup: 'Ventral forebrain',
    position: [0.18, -0.18, 0.56],
    baseline: { ach: 93.4, da: 89.0, ei: 91.2 },
    clinicalRole: 'Contains the nucleus basalis of Meynert and medial septum, supplying widespread cholinergic modulation to hippocampus and cortex.',
    everydayRole: 'Sets calm alertness and learning readiness, helping your attention lock onto what matters without feeling scattered.',
  },
  {
    id: 'SN',
    name: 'Substantia Nigra',
    mni: '±10, -18, -14 mm',
    regionGroup: 'Midbrain tegmentum',
    position: [0.22, -0.68, -0.38],
    baseline: { ach: 88.8, da: 93.6, ei: 90.5 },
    clinicalRole: 'Midbrain pars compacta pacemaker sustaining dopaminergic drive to dorsal striatum and mesocortical targets.',
    everydayRole: 'Provides steady rhythm and spark for fluid movement, motivation, and smoothly transitioning from one action to the next.',
  },
  {
    id: 'STR',
    name: 'Striatum',
    mni: '±22, +8, +4 mm',
    regionGroup: 'Basal ganglia',
    position: [0.54, 0.24, 0.34],
    baseline: { ach: 90.4, da: 92.5, ei: 91.8 },
    clinicalRole: 'Integrative input nucleus of the basal ganglia gating motor initiation, procedural habits, and reward prediction signals.',
    everydayRole: 'Coordinates smooth routines, physical pacing, and the rewarding momentum you feel when making progress on habits.',
  },
  {
    id: 'PFC',
    name: 'Prefrontal Cortex',
    mni: '±32, +48, +18 mm',
    regionGroup: 'Anterior frontal lobe',
    position: [0.52, 0.44, 1.34],
    baseline: { ach: 92.0, da: 91.2, ei: 92.6 },
    clinicalRole: 'Association hub governing working memory, inhibitory control, and adaptive routing under combined cholinergic and dopaminergic tone.',
    everydayRole: 'Supports planning, flexible thinking, mental clarity, and juggling complex decisions throughout the day.',
  },
];

export const BRAIN_NODE_MAP: Record<NodeId, BrainNodeSpec> = BRAIN_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<NodeId, BrainNodeSpec>,
);

export const NODE_IDS: NodeId[] = BRAIN_NODES.map((n) => n.id);

export const CONNECTOME_TRACTS: TractSpec[] = [
  {
    id: 'BF-EC',
    from: 'BF',
    to: 'EC',
    name: 'Basal–Entorhinal Cholinergic Bundle',
    primary: 'ach',
    secondary: 'ei',
    secondaryCoupling: 0.28,
    weight: 0.56,
    lagYears: 1.0,
    archOffset: [0.16, -0.14, 0.10],
  },
  {
    id: 'BF-HPC',
    from: 'BF',
    to: 'HPC',
    name: 'Medial Septal–Fornix Pathway',
    primary: 'ach',
    secondary: 'ei',
    secondaryCoupling: 0.22,
    weight: 0.72,
    lagYears: 1.25,
    archOffset: [0.06, 0.42, -0.04],
  },
  {
    id: 'EC-HPC',
    from: 'EC',
    to: 'HPC',
    name: 'Perforant Pathway',
    primary: 'ei',
    secondary: 'ach',
    secondaryCoupling: 0.35,
    weight: 0.78,
    lagYears: 1.0,
    archOffset: [0.22, -0.10, -0.06],
  },
  {
    id: 'HPC-PFC',
    from: 'HPC',
    to: 'PFC',
    name: 'Hippocampal–Prefrontal Projection',
    primary: 'ei',
    secondary: 'ach',
    secondaryCoupling: 0.42,
    weight: 0.62,
    lagYears: 1.75,
    archOffset: [0.34, 0.52, 0.14],
  },
  {
    id: 'BF-PFC',
    from: 'BF',
    to: 'PFC',
    name: 'Nucleus Basalis Cortical Tract',
    primary: 'ach',
    weight: 0.50,
    lagYears: 1.75,
    archOffset: [-0.08, 0.24, 0.18],
  },
  {
    id: 'SN-STR',
    from: 'SN',
    to: 'STR',
    name: 'Nigrostriatal Dopaminergic Tract',
    primary: 'da',
    secondary: 'ei',
    secondaryCoupling: 0.26,
    weight: 0.80,
    lagYears: 1.25,
    archOffset: [0.18, 0.14, 0.08],
  },
  {
    id: 'STR-PFC',
    from: 'STR',
    to: 'PFC',
    name: 'Frontostriatal Cortico-Basal Loop',
    primary: 'da',
    secondary: 'ei',
    secondaryCoupling: 0.34,
    weight: 0.66,
    lagYears: 1.5,
    archOffset: [0.22, 0.28, 0.06],
  },
  {
    id: 'SN-PFC',
    from: 'SN',
    to: 'PFC',
    name: 'Mesocortical Dopaminergic Pathway',
    primary: 'da',
    weight: 0.42,
    lagYears: 1.75,
    archOffset: [-0.16, 0.16, 0.16],
  },
  {
    id: 'SN-HPC',
    from: 'SN',
    to: 'HPC',
    name: 'Mesolimbic–Hippocampal Loop',
    primary: 'da',
    weight: 0.32,
    lagYears: 1.5,
    archOffset: [0.14, -0.18, -0.18],
  },
];

export const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'healthy',
    label: 'Healthy Aging',
    shortLabel: 'Healthy Aging',
    descriptor: 'Gradual stable decline',
    summary: 'Preserved homeostatic reserve across all six nodes with gentle physiological attenuation over 10 years.',
    defaultFocusNode: 'HPC',
  },
  {
    id: 'cholinergic',
    label: 'Cholinergic Drift',
    shortLabel: 'Cholinergic Drift',
    descriptor: "Alzheimer's-like",
    summary: 'Early ACh and E/I loss in Basal Forebrain and Entorhinal Cortex spreading along fornix and perforant tracts to Hippocampus and Prefrontal Cortex.',
    defaultFocusNode: 'HPC',
  },
  {
    id: 'dopaminergic',
    label: 'Dopaminergic Drift',
    shortLabel: 'Dopaminergic Drift',
    descriptor: "Parkinson's-like",
    summary: 'Early nigral DA reduction in Substantia Nigra propagating via nigrostriatal and frontostriatal pathways to Striatum and Prefrontal Cortex.',
    defaultFocusNode: 'STR',
  },
  {
    id: 'custom',
    label: 'Custom Perturbation',
    shortLabel: 'Custom Perturbation',
    descriptor: 'Manual regional shift',
    summary: 'Introduce a regional neurotransmitter reduction and observe projected lagged diffusion across connected white-matter pathways.',
    defaultFocusNode: 'BF',
  },
];

export const SCENARIO_MAP: Record<ScenarioId, ScenarioSpec> = SCENARIOS.reduce(
  (acc, scenario) => {
    acc[scenario.id] = scenario;
    return acc;
  },
  {} as Record<ScenarioId, ScenarioSpec>,
);

export function isValidNodeId(value: unknown): value is NodeId {
  return typeof value === 'string' && value in BRAIN_NODE_MAP;
}

export function isValidScenarioId(value: unknown): value is ScenarioId {
  return typeof value === 'string' && value in SCENARIO_MAP;
}

export function sanitizePerturbations(raw: unknown): PerturbationMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: PerturbationMap = {};
  for (const nodeId of NODE_IDS) {
    const entry = (raw as Record<string, unknown>)[nodeId];
    if (!entry || typeof entry !== 'object') continue;
    const nodePert: Partial<Record<NeurotransmitterId, number>> = {};
    let hasValue = false;
    for (const nt of NEUROTRANSMITTER_ORDER) {
      const val = (entry as Record<string, unknown>)[nt];
      if (typeof val === 'number' && Number.isFinite(val)) {
        const clamped = clamp(Math.round(val), 0, 65);
        if (clamped > 0) {
          nodePert[nt] = clamped;
          hasValue = true;
        }
      }
    }
    if (hasValue) {
      result[nodeId] = nodePert;
    }
  }
  return result;
}

export function hasActivePerturbations(perturbations: PerturbationMap): boolean {
  return NODE_IDS.some((id) => {
    const entry = perturbations[id];
    if (!entry) return false;
    return NEUROTRANSMITTER_ORDER.some((nt) => (entry[nt] ?? 0) > 0);
  });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function classifyLevelPhase(value: number): TrajectoryPhase {
  if (value >= 72) return 'homeostatic';
  if (value >= 48) return 'compensatory';
  return 'degenerative';
}

export function computeCompositeIndex(levels: NeurotransmitterLevels): number {
  const minVal = Math.min(levels.ach, levels.da, levels.ei);
  const meanVal = (levels.ach + levels.da + levels.ei) / 3;
  return round1(Math.min(minVal * 0.72 + meanVal * 0.28, meanVal));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function smoothRamp(t: number, onset: number, duration: number): number {
  const x = clamp((t - onset) / duration, 0, 1);
  return x * x * (3 - 2 * x);
}

function healthyLoss(nodeId: NodeId, nt: NeurotransmitterId, t: number): number {
  const frac = t / MAX_YEAR;
  const curved = 0.65 * frac + 0.35 * frac * frac;
  const baseRates: Record<NodeId, NeurotransmitterLevels> = {
    EC: { ach: 6.4, da: 4.8, ei: 5.8 },
    HPC: { ach: 7.0, da: 5.1, ei: 6.2 },
    BF: { ach: 7.2, da: 4.6, ei: 5.4 },
    SN: { ach: 4.9, da: 7.8, ei: 5.2 },
    STR: { ach: 5.2, da: 6.9, ei: 5.5 },
    PFC: { ach: 6.6, da: 6.5, ei: 6.0 },
  };
  return baseRates[nodeId][nt] * curved;
}

function intrinsicExcessLoss(
  scenarioId: ScenarioId,
  nodeId: NodeId,
  nt: NeurotransmitterId,
  t: number,
  perturbations: PerturbationMap,
): number {
  if (scenarioId === 'healthy') {
    return 0;
  }

  if (scenarioId === 'cholinergic') {
    if (nodeId === 'BF') {
      if (nt === 'ach') return 56 * Math.pow(smoothRamp(t, 0, 9.2), 0.78);
      if (nt === 'ei') return 22 * smoothRamp(t, 0.8, 9.0);
    }
    if (nodeId === 'EC') {
      if (nt === 'ei') return 48 * Math.pow(smoothRamp(t, 0.2, 9.2), 0.82);
      if (nt === 'ach') return 36 * Math.pow(smoothRamp(t, 0.4, 9.4), 0.86);
    }
    if (nodeId === 'HPC') {
      if (nt === 'ach') return 8 * smoothRamp(t, 2.0, 8.0);
      if (nt === 'ei') return 9 * smoothRamp(t, 2.0, 8.0);
    }
    if (nodeId === 'PFC') {
      if (nt === 'ach') return 3 * smoothRamp(t, 3.8, 6.2);
      if (nt === 'ei') return 3.5 * smoothRamp(t, 3.8, 6.2);
    }
    return 0;
  }

  if (scenarioId === 'dopaminergic') {
    if (nodeId === 'SN') {
      if (nt === 'da') return 60 * Math.pow(smoothRamp(t, 0, 8.8), 0.76);
      if (nt === 'ei') return 18 * smoothRamp(t, 1.0, 9.0);
    }
    if (nodeId === 'STR') {
      if (nt === 'da') return 9 * smoothRamp(t, 1.8, 8.2);
      if (nt === 'ei') return 5 * smoothRamp(t, 2.5, 7.5);
    }
    if (nodeId === 'PFC') {
      if (nt === 'da') return 3 * smoothRamp(t, 3.6, 6.4);
    }
    return 0;
  }

  // Custom perturbation: immediate baseline offset ramp so feedback is clear at early years and intensifies smoothly
  const magnitude = perturbations[nodeId]?.[nt] ?? 0;
  if (magnitude <= 0) return 0;
  const onsetEnvelope = 0.32 + 0.68 * (1 - Math.exp(-t / 2.2));
  return magnitude * onsetEnvelope;
}

interface TrajectoryGrid {
  excess: Array<Record<NodeId, NeurotransmitterLevels>>;
  levels: Array<Record<NodeId, NeurotransmitterLevels>>;
  fluxes: Array<Record<string, number>>;
}

function solveGrid(scenarioId: ScenarioId, perturbations: PerturbationMap): TrajectoryGrid {
  const excess: Array<Record<NodeId, NeurotransmitterLevels>> = [];
  const levels: Array<Record<NodeId, NeurotransmitterLevels>> = [];
  const fluxes: Array<Record<string, number>> = [];

  for (let s = 0; s <= TOTAL_STEPS; s++) {
    const t = s * STEP_YEARS;
    const stepExcess = {} as Record<NodeId, NeurotransmitterLevels>;
    const stepLevels = {} as Record<NodeId, NeurotransmitterLevels>;
    const stepFlux: Record<string, number> = {};

    // First compute intrinsic seed burden for each node
    for (const node of BRAIN_NODES) {
      stepExcess[node.id] = {
        ach: intrinsicExcessLoss(scenarioId, node.id, 'ach', t, perturbations),
        da: intrinsicExcessLoss(scenarioId, node.id, 'da', t, perturbations),
        ei: intrinsicExcessLoss(scenarioId, node.id, 'ei', t, perturbations),
      };
    }

    // Add lagged connectome propagation from prior trajectory states
    if (s > 0) {
      const incoming = {} as Record<NodeId, NeurotransmitterLevels>;
      for (const id of NODE_IDS) {
        incoming[id] = { ach: 0, da: 0, ei: 0 };
      }

      for (const tract of CONNECTOME_TRACTS) {
        const lagSteps = Math.max(1, Math.round(tract.lagYears / STEP_YEARS));
        const srcStep = s - lagSteps;
        if (srcStep >= 0) {
          const srcExcess = excess[srcStep][tract.from];
          const primaryDrive = srcExcess[tract.primary];
          const arrivalFactor = smoothRamp(t, tract.lagYears * 0.45, 2.2);
          incoming[tract.to][tract.primary] += primaryDrive * tract.weight * 0.68 * arrivalFactor;

          if (tract.secondary && tract.secondaryCoupling) {
            const secondaryDrive =
              srcExcess[tract.secondary] * 0.65 + primaryDrive * tract.secondaryCoupling;
            incoming[tract.to][tract.secondary] +=
              secondaryDrive * tract.weight * 0.42 * arrivalFactor;
          }

          // Cross-transmitter propagation in custom mode if user perturbs a non-canonical channel on a connected hub
          if (scenarioId === 'custom') {
            for (const nt of NEUROTRANSMITTER_ORDER) {
              if (nt !== tract.primary && nt !== tract.secondary && srcExcess[nt] > 0) {
                incoming[tract.to][nt] += srcExcess[nt] * tract.weight * 0.34 * arrivalFactor;
              }
            }
          }
        }
      }

      for (const id of NODE_IDS) {
        for (const nt of NEUROTRANSMITTER_ORDER) {
          // Soft saturation prevents unrealistic collapse past physiological floor
          const propagated = 52 * (1 - Math.exp(-incoming[id][nt] / 52));
          stepExcess[id][nt] = clamp(stepExcess[id][nt] + propagated, 0, 82);
        }

        // Secondary E/I dyshomeostasis when neuromodulatory tone drops noticeably
        const modLoss = Math.max(stepExcess[id].ach, stepExcess[id].da);
        if (modLoss > 16) {
          const reactiveEi = (modLoss - 16) * 0.24;
          stepExcess[id].ei = clamp(stepExcess[id].ei + reactiveEi, 0, 82);
        }
      }
    }

    // Final neurotransmitter levels clamped [6, 100]
    for (const node of BRAIN_NODES) {
      const hAch = healthyLoss(node.id, 'ach', t);
      const hDa = healthyLoss(node.id, 'da', t);
      const hEi = healthyLoss(node.id, 'ei', t);
      stepLevels[node.id] = {
        ach: clamp(node.baseline.ach - hAch - stepExcess[node.id].ach, 6, 100),
        da: clamp(node.baseline.da - hDa - stepExcess[node.id].da, 6, 100),
        ei: clamp(node.baseline.ei - hEi - stepExcess[node.id].ei, 6, 100),
      };
    }

    // Directed instantaneous tract propagation flux (driven by current upstream excess deficit)
    for (const tract of CONNECTOME_TRACTS) {
      const src = stepExcess[tract.from];
      const primaryVal = src[tract.primary];
      const secondaryVal = tract.secondary ? src[tract.secondary] * 0.55 : 0;
      const customMax =
        scenarioId === 'custom' ? Math.max(src.ach, src.da, src.ei) * 0.7 : 0;
      const driver = Math.max(primaryVal, secondaryVal, customMax);
      const weighted = (driver * (0.65 + tract.weight * 0.55)) / 42;
      stepFlux[tract.id] = clamp(weighted, 0, 1);
    }

    excess.push(stepExcess);
    levels.push(stepLevels);
    fluxes.push(stepFlux);
  }

  return { excess, levels, fluxes };
}

function buildUncertainty(
  levels: NeurotransmitterLevels,
  baseline: NeurotransmitterLevels,
  year: number,
  scenarioId: ScenarioId,
): NeurotransmitterUncertainty {
  const forecastHorizon = Math.max(0, year - FORECAST_START_YEAR) / (MAX_YEAR - FORECAST_START_YEAR);
  const baseHorizon = Math.min(year, FORECAST_START_YEAR) / FORECAST_START_YEAR;
  const scenarioMultiplier = scenarioId === 'custom' ? 1.28 : scenarioId === 'healthy' ? 0.72 : 1.0;

  const makeBand = (val: number, base: number) => {
    const driftMag = Math.max(0, base - val);
    const halfWidth = round1(
      (0.8 + baseHorizon * 0.9 + Math.pow(forecastHorizon, 1.22) * (6.8 + driftMag * 0.14)) *
        scenarioMultiplier,
    );
    return {
      halfWidth,
      lower: round1(clamp(val - halfWidth, 0, val)),
      upper: round1(clamp(val + halfWidth, val, 100)),
    };
  };

  return {
    ach: makeBand(levels.ach, baseline.ach),
    da: makeBand(levels.da, baseline.da),
    ei: makeBand(levels.ei, baseline.ei),
  };
}

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

export function computeSimulationSnapshot(
  scenarioId: ScenarioId,
  rawYear: number,
  perturbations: PerturbationMap = {},
): SimulationSnapshot {
  const year = clamp(rawYear, 0, MAX_YEAR);
  const grid = solveGrid(scenarioId, perturbations);
  return sampleSnapshotFromGrid(grid, scenarioId, year, perturbations);
}

function sampleSnapshotFromGrid(
  grid: TrajectoryGrid,
  scenarioId: ScenarioId,
  year: number,
  perturbations: PerturbationMap,
): SimulationSnapshot {
  const scaled = year / STEP_YEARS;
  const i0 = Math.floor(scaled);
  const i1 = Math.min(TOTAL_STEPS, i0 + 1);
  const alpha = scaled - i0;

  const nodes = {} as Record<NodeId, NodeSnapshot>;
  for (const spec of BRAIN_NODES) {
    const l0 = grid.levels[i0][spec.id];
    const l1 = grid.levels[i1][spec.id];
    const levels: NeurotransmitterLevels = {
      ach: round1(lerp(l0.ach, l1.ach, alpha)),
      da: round1(lerp(l0.da, l1.da, alpha)),
      ei: round1(lerp(l0.ei, l1.ei, alpha)),
    };
    const deltas: NeurotransmitterLevels = {
      ach: round1(levels.ach - spec.baseline.ach),
      da: round1(levels.da - spec.baseline.da),
      ei: round1(levels.ei - spec.baseline.ei),
    };

    let primaryDeficitNt: NeurotransmitterId = 'ach';
    let worstDelta = deltas.ach;
    for (const nt of NEUROTRANSMITTER_ORDER) {
      if (deltas[nt] < worstDelta) {
        worstDelta = deltas[nt];
        primaryDeficitNt = nt;
      }
    }

    const compositeIndex = computeCompositeIndex(levels);
    const phase = classifyLevelPhase(compositeIndex);
    const pert = perturbations[spec.id];
    const isPerturbed =
      scenarioId === 'custom' &&
      Boolean(pert && NEUROTRANSMITTER_ORDER.some((nt) => (pert[nt] ?? 0) > 0));

    nodes[spec.id] = {
      id: spec.id,
      levels,
      baseline: spec.baseline,
      deltas,
      uncertainty: buildUncertainty(levels, spec.baseline, year, scenarioId),
      compositeIndex,
      phase,
      primaryDeficitNt,
      primaryDeficitDelta: worstDelta,
      isPerturbed,
    };
  }

  const tracts: TractSnapshot[] = CONNECTOME_TRACTS.map((spec) => {
    const flux = round1(lerp(grid.fluxes[i0][spec.id], grid.fluxes[i1][spec.id], alpha) * 100) / 100;
    const phase: TrajectoryPhase =
      flux >= 0.56 ? 'degenerative' : flux >= 0.2 ? 'compensatory' : 'homeostatic';
    return {
      id: spec.id,
      from: spec.from,
      to: spec.to,
      name: spec.name,
      primary: spec.primary,
      flux,
      phase,
    };
  });

  return {
    year: round1(year),
    scenarioId,
    nodes,
    tracts,
  };
}

export function computeNodeTrajectorySeries(
  scenarioId: ScenarioId,
  nodeId: NodeId,
  perturbations: PerturbationMap = {},
  sampleStepYears = 0.5,
): SeriesPoint[] {
  const grid = solveGrid(scenarioId, perturbations);
  const points: SeriesPoint[] = [];
  const count = Math.round(MAX_YEAR / sampleStepYears);
  for (let i = 0; i <= count; i++) {
    const year = clamp(round1(i * sampleStepYears), 0, MAX_YEAR);
    const snap = sampleSnapshotFromGrid(grid, scenarioId, year, perturbations);
    const node = snap.nodes[nodeId];
    points.push({
      year,
      levels: node.levels,
      uncertainty: node.uncertainty,
      phase: node.phase,
    });
  }
  return points;
}

export function getIncidentTracts(snapshot: SimulationSnapshot, nodeId: NodeId) {
  const outgoing = snapshot.tracts
    .filter((t) => t.from === nodeId)
    .sort((a, b) => b.flux - a.flux);
  const incoming = snapshot.tracts
    .filter((t) => t.to === nodeId)
    .sort((a, b) => b.flux - a.flux);
  return { outgoing, incoming };
}

export function findEstimatedTransitionYear(
  series: SeriesPoint[],
  targetPhase: 'compensatory' | 'degenerative',
): number | null {
  for (const pt of series) {
    if (targetPhase === 'compensatory' && (pt.phase === 'compensatory' || pt.phase === 'degenerative')) {
      return pt.year;
    }
    if (targetPhase === 'degenerative' && pt.phase === 'degenerative') {
      return pt.year;
    }
  }
  return null;
}
