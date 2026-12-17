import type { NodeId, PerturbationMap, ScenarioId, TrajectoryPhase } from '../simulation/neuroModel';

export type AssistantMode = 'clinician' | 'wellbeing';

export interface AnalyzeTrajectoryRequest {
  mode: AssistantMode;
  scenarioId: ScenarioId;
  year: number;
  nodeId: NodeId;
  perturbations?: PerturbationMap;
}

export interface ClinicianBriefing {
  mode: 'clinician';
  headline: string;
  phaseClassification: TrajectoryPhase;
  phaseRationale: string;
  primaryImbalance: string;
  downstreamTarget: string;
  propagationMechanism: string;
  monitoringFocus: string[];
  summary: string;
  disclaimer: string;
}

export interface WellbeingGuidance {
  mode: 'wellbeing';
  headline: string;
  circuitOverview: string;
  cognitiveExercise: {
    title: string;
    guidance: string;
  };
  sleepAndRhythm: {
    title: string;
    guidance: string;
  };
  metabolicAndMovement: {
    title: string;
    guidance: string;
  };
  groundingNote: string;
  summary: string;
  disclaimer: string;
}

export type TrajectoryAnalysisResult = ClinicianBriefing | WellbeingGuidance;

export interface AnalyzeTrajectoryResponse {
  analysis: TrajectoryAnalysisResult;
  contextKey: string;
  generatedAt: string;
}

export function buildAnalysisContextKey(req: AnalyzeTrajectoryRequest): string {
  const pertEntries = Object.entries(req.perturbations ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([node, vals]) => {
      const inner = Object.entries(vals ?? {})
        .filter(([, v]) => typeof v === 'number' && v > 0)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${Math.round(v ?? 0)}`)
        .join(',');
      return inner ? `${node}=${inner}` : '';
    })
    .filter(Boolean)
    .join(';');
  return `${req.mode}|${req.scenarioId}|${req.nodeId}|${req.year.toFixed(1)}|${pertEntries}`;
}
