import { GoogleGenAI } from '@google/genai';
import {
  BRAIN_NODE_MAP,
  NEUROTRANSMITTER_META,
  SCENARIO_MAP,
  computeNodeTrajectorySeries,
  computeSimulationSnapshot,
  findEstimatedTransitionYear,
  getIncidentTracts,
  type NodeId,
  type PerturbationMap,
  type ScenarioId,
} from '../simulation/neuroModel';
import type {
  AssistantMode,
  ClinicianBriefing,
  TrajectoryAnalysisResult,
  WellbeingGuidance,
} from '../types/analysis';

const MODEL_NAME = 'gemini-4-hydrogen';

export class AnalysisApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AnalysisApiError';
    this.status = status;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AnalysisApiError(
      'Gemini API key is not configured. Add or select GEMINI_API_KEY in Settings > Secrets to enable trajectory analysis.',
      403,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildTelemetryPrompt(
  mode: AssistantMode,
  scenarioId: ScenarioId,
  year: number,
  nodeId: NodeId,
  perturbations: PerturbationMap,
): string {
  const snapshot = computeSimulationSnapshot(scenarioId, year, perturbations);
  const series = computeNodeTrajectorySeries(scenarioId, nodeId, perturbations, 0.5);
  const nodeSpec = BRAIN_NODE_MAP[nodeId];
  const nodeSnap = snapshot.nodes[nodeId];
  const scenario = SCENARIO_MAP[scenarioId];
  const { outgoing, incoming } = getIncidentTracts(snapshot, nodeId);

  const compYear = findEstimatedTransitionYear(series, 'compensatory');
  const degenYear = findEstimatedTransitionYear(series, 'degenerative');

  const pertSummary = Object.entries(perturbations)
    .flatMap(([nId, vals]) =>
      Object.entries(vals ?? {})
        .filter(([, mag]) => (mag ?? 0) > 0)
        .map(([nt, mag]) => `${nId} ${NEUROTRANSMITTER_META[nt as keyof typeof NEUROTRANSMITTER_META].short} -${mag} pts`),
    )
    .join(', ');

  const outLines =
    outgoing.length > 0
      ? outgoing
          .map(
            (t) =>
              `- ${t.from} -> ${t.to} (${BRAIN_NODE_MAP[t.to].name}) via ${t.name} | primary ${NEUROTRANSMITTER_META[t.primary].short} | flux ${Math.round(t.flux * 100)}% (${t.phase}) | target composite ${snapshot.nodes[t.to].compositeIndex}%`,
          )
          .join('\n')
      : '- Terminal cortical association hub (no further modeled outgoing tracts in this 6-node subnetwork).';

  const inLines =
    incoming.length > 0
      ? incoming
          .map(
            (t) =>
              `- ${t.from} (${BRAIN_NODE_MAP[t.from].name}) -> ${t.to} via ${t.name} | flux ${Math.round(t.flux * 100)}% (${t.phase})`,
          )
          .join('\n')
      : '- Primary subcortical pacemaker / origin node (no modeled incoming tracts).';

  const year10 = series[series.length - 1];

  return [
    `Active Perspective: ${mode === 'clinician' ? 'Clinician Briefing (technical neuroscience)' : 'Wellbeing Co-pilot (calm, non-alarmist human-centered guidance)'}`,
    `Scenario: ${scenario.label} (${scenario.descriptor}) — ${scenario.summary}`,
    pertSummary ? `Custom Perturbations Applied: ${pertSummary}` : 'Custom Perturbations Applied: None',
    `Current Timepoint: Year ${snapshot.year.toFixed(1)} of 10 (${snapshot.year <= 2 ? 'Baseline observation window' : 'AI forecast horizon'})`,
    '',
    `Focused Region: ${nodeSpec.name} (${nodeSpec.id}), MNI ${nodeSpec.mni}`,
    `Anatomical Role: ${nodeSpec.clinicalRole}`,
    `Current Levels:`,
    `- Acetylcholine (ACh): ${nodeSnap.levels.ach.toFixed(1)}% (delta ${nodeSnap.deltas.ach.toFixed(1)} pts from baseline ${nodeSnap.baseline.ach.toFixed(1)}%, band ${nodeSnap.uncertainty.ach.lower.toFixed(1)}–${nodeSnap.uncertainty.ach.upper.toFixed(1)}%)`,
    `- Dopamine (DA): ${nodeSnap.levels.da.toFixed(1)}% (delta ${nodeSnap.deltas.da.toFixed(1)} pts from baseline ${nodeSnap.baseline.da.toFixed(1)}%, band ${nodeSnap.uncertainty.da.lower.toFixed(1)}–${nodeSnap.uncertainty.da.upper.toFixed(1)}%)`,
    `- Glutamate/GABA (E/I Balance): ${nodeSnap.levels.ei.toFixed(1)}% (delta ${nodeSnap.deltas.ei.toFixed(1)} pts from baseline ${nodeSnap.baseline.ei.toFixed(1)}%, band ${nodeSnap.uncertainty.ei.lower.toFixed(1)}–${nodeSnap.uncertainty.ei.upper.toFixed(1)}%)`,
    `Composite Index: ${nodeSnap.compositeIndex.toFixed(1)}% | Model Phase: ${nodeSnap.phase}`,
    `Primary Delta Channel: ${NEUROTRANSMITTER_META[nodeSnap.primaryDeficitNt].name} (${nodeSnap.primaryDeficitDelta.toFixed(1)} pts)`,
    `Estimated Threshold Crossings: Compensatory ${compYear !== null ? `~Year ${compYear.toFixed(1)}` : 'not reached by Year 10'}; Degenerative ${degenYear !== null ? `~Year ${degenYear.toFixed(1)}` : 'not reached by Year 10'}`,
    `Year 10 Projected Levels: ACh ${year10.levels.ach.toFixed(1)}%, DA ${year10.levels.da.toFixed(1)}%, E/I ${year10.levels.ei.toFixed(1)}%`,
    '',
    'Outgoing White-Matter Tracts:',
    outLines,
    '',
    'Incoming White-Matter Tracts:',
    inLines,
  ].join('\n');
}

const CLINICIAN_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Concise 6–12 word technical summary title.' },
    phaseClassification: {
      type: 'string',
      description: 'Exact phase: homeostatic, compensatory, or degenerative.',
    },
    phaseRationale: {
      type: 'string',
      description: '1–2 sentences explaining why the region sits in this phase, citing quantitative values.',
    },
    primaryImbalance: {
      type: 'string',
      description: '1–2 concise technical sentences citing the leading neurochemical delta and E/I interplay.',
    },
    downstreamTarget: {
      type: 'string',
      description: 'Short label naming the primary downstream connectome target and pathway (or terminal hub status).',
    },
    propagationMechanism: {
      type: 'string',
      description: '1–2 concise sentences explaining trans-synaptic/neuromodulatory spread dynamics along the tract.',
    },
    monitoringFocus: {
      type: 'array',
      items: { type: 'string' },
      description: '2–3 brief, evidence-grounded translational biomarkers or follow-up considerations.',
    },
    summary: {
      type: 'string',
      description: 'Brief 1–2 sentence closing takeaway summarizing the current phase, dominant neurochemical shift, and Year 10 outlook.',
    },
    disclaimer: {
      type: 'string',
      description: 'One brief sentence noting outputs reflect a computational digital-twin simulation, not clinical diagnosis.',
    },
  },
  required: [
    'headline',
    'phaseClassification',
    'phaseRationale',
    'primaryImbalance',
    'downstreamTarget',
    'propagationMechanism',
    'monitoringFocus',
    'summary',
    'disclaimer',
  ],
};

const WELLBEING_SCHEMA = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'Warm, reassuring 6–11 word headline in everyday plain language.',
    },
    circuitOverview: {
      type: 'string',
      description: '2 calm, non-alarmist sentences translating the simulation into what this brain network helps with day to day.',
    },
    cognitiveExercise: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short 3–5 word title for a cognitive/neuroplasticity practice.' },
        guidance: { type: 'string', description: '2 practical, actionable sentences supporting this specific circuit.' },
      },
      required: ['title', 'guidance'],
    },
    sleepAndRhythm: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short 3–5 word title for a sleep or circadian habit.' },
        guidance: { type: 'string', description: '2 gentle sentences tying restorative sleep/rhythm to circuit balance.' },
      },
      required: ['title', 'guidance'],
    },
    metabolicAndMovement: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short 3–5 word title for a movement or metabolic routine.' },
        guidance: { type: 'string', description: '2 encouraging, realistic sentences tailored to this pathway.' },
      },
      required: ['title', 'guidance'],
    },
    groundingNote: {
      type: 'string',
      description: '1 calm sentence emphasizing neuroplasticity, resilience, and steady small steps.',
    },
    summary: {
      type: 'string',
      description: 'Brief 1–2 sentence closing takeaway summarizing the network outlook and everyday support focus.',
    },
    disclaimer: {
      type: 'string',
      description: 'One gentle sentence clarifying this is an educational simulation, not personal medical advice.',
    },
  },
  required: [
    'headline',
    'circuitOverview',
    'cognitiveExercise',
    'sleepAndRhythm',
    'metabolicAndMovement',
    'groundingNote',
    'summary',
    'disclaimer',
  ],
};

function mapUpstreamError(err: unknown): AnalysisApiError {
  if (err instanceof AnalysisApiError) return err;
  const anyErr = err as { status?: number; code?: number; message?: string };
  const rawStatus = Number(anyErr?.status ?? anyErr?.code ?? 502);
  const rawMsg = String(anyErr?.message ?? 'Unexpected error communicating with Gemini.');

  if (
    rawStatus === 401 ||
    /UNAUTHENTICATED|API key not valid|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(rawMsg)
  ) {
    return new AnalysisApiError(
      'The configured Gemini API key could not be authenticated. Verify or select GEMINI_API_KEY in Settings > Secrets.',
      401,
    );
  }
  if (rawStatus === 400 && /API_KEY_INVALID|API key/i.test(rawMsg)) {
    return new AnalysisApiError(
      'The configured Gemini API key appears invalid. Verify GEMINI_API_KEY in Settings > Secrets.',
      400,
    );
  }
  if (rawStatus === 403 || /PERMISSION_DENIED/i.test(rawMsg)) {
    return new AnalysisApiError(
      'Access to the Gemini API was denied. Check your API key in Settings > Secrets.',
      403,
    );
  }
  if (rawStatus === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
    return new AnalysisApiError(
      'Gemini API rate limit or quota reached. Wait briefly and retry, or check your key in Settings > Secrets.',
      429,
    );
  }
  if (rawStatus === 404 || /NOT_FOUND/i.test(rawMsg)) {
    return new AnalysisApiError(
      'The requested Gemini model endpoint was not found. Please retry shortly.',
      404,
    );
  }
  return new AnalysisApiError(
    rawMsg.length > 220 ? `${rawMsg.slice(0, 217)}...` : rawMsg,
    rawStatus >= 400 && rawStatus < 600 ? rawStatus : 502,
  );
}

function isTransient(err: AnalysisApiError): boolean {
  return err.status === 500 || err.status === 502 || err.status === 503 || err.status === 504;
}

export async function generateTrajectoryAnalysis(params: {
  mode: AssistantMode;
  scenarioId: ScenarioId;
  year: number;
  nodeId: NodeId;
  perturbations: PerturbationMap;
}): Promise<TrajectoryAnalysisResult> {
  const ai = getClient();
  const prompt = buildTelemetryPrompt(
    params.mode,
    params.scenarioId,
    params.year,
    params.nodeId,
    params.perturbations,
  );

  const systemInstruction =
    params.mode === 'clinician'
      ? 'You are a concise computational neurology briefing interface embedded in NeuroDrift, a simulated 6-node neurochemical digital twin. Keep every field crisp, accurate, quantitative, and free of filler or markdown formatting. Anchor phaseClassification directly to the supplied model phase ("homeostatic", "compensatory", or "degenerative"). Cite exact neurotransmitter percentages, deltas, and named white-matter tracts from the prompt.'
      : 'You are a calm, empathetic Wellbeing Co-pilot embedded in NeuroDrift, an educational brain-network digital twin. Translate the supplied simulated neurochemical readings into reassuring, non-alarmist, everyday human language without frightening disease prognoses or dense jargon. Focus on neuroplasticity, targeted cognitive exercises, restorative sleep/circadian rhythm, and sustainable movement/metabolic habits tailored to the highlighted circuit. Avoid markdown characters.';

  const schema = params.mode === 'clinician' ? CLINICIAN_SCHEMA : WELLBEING_SCHEMA;

  let lastError: AnalysisApiError | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'xhigh' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const rawText = (interaction.output_text ?? '').trim();
      if (!rawText) {
        throw new AnalysisApiError('Gemini returned an empty response. Please try again.', 502);
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (params.mode === 'clinician') {
        const snapshot = computeSimulationSnapshot(params.scenarioId, params.year, params.perturbations);
        const rawPhase = String(parsed.phaseClassification ?? '').toLowerCase();
        const phaseClassification =
          rawPhase === 'homeostatic' || rawPhase === 'compensatory' || rawPhase === 'degenerative'
            ? rawPhase
            : snapshot.nodes[params.nodeId].phase;

        const briefing: ClinicianBriefing = {
          mode: 'clinician',
          headline: String(parsed.headline ?? 'Trajectory Briefing'),
          phaseClassification,
          phaseRationale: String(parsed.phaseRationale ?? ''),
          primaryImbalance: String(parsed.primaryImbalance ?? ''),
          downstreamTarget: String(parsed.downstreamTarget ?? ''),
          propagationMechanism: String(parsed.propagationMechanism ?? ''),
          monitoringFocus: Array.isArray(parsed.monitoringFocus)
            ? parsed.monitoringFocus.map((s) => String(s)).slice(0, 3)
            : [],
          summary: String(
            parsed.summary ??
              `${BRAIN_NODE_MAP[params.nodeId].name} remains in a ${phaseClassification} trajectory at Year ${params.year.toFixed(1)}, warranting focused monitoring of ${String(parsed.downstreamTarget ?? 'connected downstream tracts')}.`,
          ),
          disclaimer: String(
            parsed.disclaimer ?? 'Simulated digital-twin projection for research visualization only.',
          ),
        };
        return briefing;
      }

      const cog = (parsed.cognitiveExercise ?? {}) as Record<string, unknown>;
      const sleep = (parsed.sleepAndRhythm ?? {}) as Record<string, unknown>;
      const meta = (parsed.metabolicAndMovement ?? {}) as Record<string, unknown>;
      const guidance: WellbeingGuidance = {
        mode: 'wellbeing',
        headline: String(parsed.headline ?? 'Supporting Your Brain Circuit'),
        circuitOverview: String(parsed.circuitOverview ?? ''),
        cognitiveExercise: {
          title: String(cog.title ?? 'Targeted cognitive engagement'),
          guidance: String(cog.guidance ?? ''),
        },
        sleepAndRhythm: {
          title: String(sleep.title ?? 'Restorative sleep rhythm'),
          guidance: String(sleep.guidance ?? ''),
        },
        metabolicAndMovement: {
          title: String(meta.title ?? 'Steady movement and energy'),
          guidance: String(meta.guidance ?? ''),
        },
        groundingNote: String(parsed.groundingNote ?? ''),
        summary: String(
          parsed.summary ??
            `Consistent sleep rhythm, engaging cognitive routines, and steady daily movement work together to support ${BRAIN_NODE_MAP[params.nodeId].name} resilience over time.`,
        ),
        disclaimer: String(
          parsed.disclaimer ?? 'Educational simulation output; not intended as personal medical advice.',
        ),
      };
      return guidance;
    } catch (err) {
      lastError = mapUpstreamError(err);
      if (attempt < 2 && isTransient(lastError)) {
        await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new AnalysisApiError('Failed to generate trajectory analysis.', 502);
}
