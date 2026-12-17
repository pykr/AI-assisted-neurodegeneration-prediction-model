import { AlertCircle, ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { BRAIN_NODE_MAP, PHASE_META, type NodeId } from '../simulation/neuroModel';
import type { AssistantMode, TrajectoryAnalysisResult } from '../types/analysis';

interface AnalysisPanelProps {
  mode: AssistantMode;
  nodeId: NodeId;
  year: number;
  analysis: TrajectoryAnalysisResult | null;
  analysisMeta: { nodeId: NodeId; year: number } | null;
  loading: boolean;
  error: string | null;
  isStale: boolean;
  onAnalyze: () => void;
}

export function AnalysisPanel({
  mode,
  nodeId,
  year,
  analysis,
  analysisMeta,
  loading,
  error,
  isStale,
  onAnalyze,
}: AnalysisPanelProps) {
  const nodeName = BRAIN_NODE_MAP[nodeId].name;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-200">
            {mode === 'clinician' ? 'Clinical Trajectory Briefing' : 'Wellbeing Co-pilot Guidance'}
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {nodeId} · Y{year.toFixed(1)}
          </span>
        </div>

        <button
          type="button"
          onClick={onAnalyze}
          disabled={loading}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors duration-150 hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 disabled:cursor-wait disabled:opacity-70"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Analyzing Trajectory…
            </>
          ) : (
            <>
              Analyze Trajectory
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>

        {isStale && analysis && !loading && (
          <p className="text-xs text-amber-300/90">
            Inputs changed since the last run ({analysisMeta?.nodeId} · Y{analysisMeta?.year.toFixed(1)}). Select Analyze Trajectory to update.
          </p>
        )}
      </div>

      {loading && (
        <div role="status" aria-live="polite" className="space-y-3 border-t border-slate-800/80 pt-4">
          <div className="h-4 w-3/4 rounded bg-slate-800" />
          <div className="space-y-1.5">
            <div className="h-3 w-full rounded bg-slate-800/75" />
            <div className="h-3 w-11/12 rounded bg-slate-800/75" />
          </div>
          <div className="space-y-1.5 pt-1">
            <div className="h-3 w-2/3 rounded bg-slate-800/65" />
            <div className="h-3 w-5/6 rounded bg-slate-800/65" />
          </div>
          <span className="sr-only">Generating trajectory analysis for {nodeName} at Year {year.toFixed(1)}</span>
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="space-y-2.5 border-t border-rose-500/35 pt-4 text-xs leading-relaxed"
        >
          <div className="flex items-start gap-2 text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
          <button
            type="button"
            onClick={onAnalyze}
            className="inline-flex items-center gap-1.5 font-medium text-slate-200 underline decoration-slate-600 underline-offset-4 transition-colors hover:text-cyan-300 hover:decoration-cyan-400"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {!loading && !error && !analysis && (
        <p className="border-t border-slate-800/80 pt-4 text-xs leading-relaxed text-slate-400">
          {mode === 'clinician'
            ? `Generate a structured briefing for ${nodeName} at Year ${year.toFixed(1)}, covering the leading neurochemical delta, compensatory or degenerative phase status, and predicted downstream white-matter target.`
            : `Translate ${nodeName}'s Year ${year.toFixed(1)} simulation into calm, practical guidance focused on cognitive engagement, sleep rhythm, and movement habits supporting this circuit.`}
        </p>
      )}

      {!loading && !error && analysis && analysis.mode === 'clinician' && (
        <article
          aria-live="polite"
          data-testid="analysis-output"
          className="space-y-4 border-t border-slate-800/80 pt-4 text-[13px] leading-relaxed text-slate-300"
        >
          <div className="space-y-1">
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span className={`font-medium ${PHASE_META[analysis.phaseClassification].textClass}`}>
                {PHASE_META[analysis.phaseClassification].glyph}{' '}
                {PHASE_META[analysis.phaseClassification].label} phase
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {analysisMeta?.nodeId ?? nodeId} · Year {(analysisMeta?.year ?? year).toFixed(1)}
              </span>
            </p>
            <h3 className="font-display text-base font-semibold leading-snug text-slate-50">
              {analysis.headline}
            </h3>
          </div>

          <div className="space-y-1">
            <h4 className="text-xs font-medium text-slate-400">Primary neurochemical imbalance</h4>
            <p>{analysis.primaryImbalance}</p>
          </div>

          <div className="space-y-1">
            <h4 className="text-xs font-medium text-slate-400">Phase assessment</h4>
            <p>{analysis.phaseRationale}</p>
          </div>

          <div className="space-y-1 border-t border-slate-800/70 pt-3">
            <h4 className="text-xs font-medium text-slate-400">Predicted downstream target</h4>
            <p className="font-medium text-slate-100">{analysis.downstreamTarget}</p>
            <p className="text-slate-300">{analysis.propagationMechanism}</p>
          </div>

          {analysis.monitoringFocus.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-800/70 pt-3">
              <h4 className="text-xs font-medium text-slate-400">Translational considerations</h4>
              <ul className="space-y-1.5 pl-4 text-slate-300 list-disc marker:text-slate-500">
                {analysis.monitoringFocus.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis.summary && (
            <div
              data-testid="analysis-summary"
              className="space-y-1 border-t border-slate-800/70 pt-3"
            >
              <h4 className="text-xs font-medium text-slate-400">Summary</h4>
              <p className="text-slate-200">{analysis.summary}</p>
            </div>
          )}

          <p className="border-t border-slate-800/70 pt-3 text-[11px] text-slate-500">
            {analysis.disclaimer}
          </p>
        </article>
      )}

      {!loading && !error && analysis && analysis.mode === 'wellbeing' && (
        <article
          aria-live="polite"
          data-testid="analysis-output"
          className="space-y-4 border-t border-slate-800/80 pt-4 text-[13px] leading-relaxed text-slate-300"
        >
          <div className="space-y-1">
            <p className="text-xs text-cyan-300/90">
              Wellbeing reflection · {BRAIN_NODE_MAP[analysisMeta?.nodeId ?? nodeId].name}
            </p>
            <h3 className="font-display text-base font-semibold leading-snug text-slate-50">
              {analysis.headline}
            </h3>
            <p className="pt-1 text-slate-300">{analysis.circuitOverview}</p>
          </div>

          <div className="space-y-3 border-t border-slate-800/70 pt-3">
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-slate-400">Neuroplasticity & cognition</p>
              <h4 className="text-sm font-medium text-slate-100">{analysis.cognitiveExercise.title}</h4>
              <p>{analysis.cognitiveExercise.guidance}</p>
            </div>

            <div className="space-y-0.5 border-t border-slate-800/60 pt-3">
              <p className="text-[11px] font-medium text-slate-400">Sleep & restorative rhythm</p>
              <h4 className="text-sm font-medium text-slate-100">{analysis.sleepAndRhythm.title}</h4>
              <p>{analysis.sleepAndRhythm.guidance}</p>
            </div>

            <div className="space-y-0.5 border-t border-slate-800/60 pt-3">
              <p className="text-[11px] font-medium text-slate-400">Movement & metabolic support</p>
              <h4 className="text-sm font-medium text-slate-100">{analysis.metabolicAndMovement.title}</h4>
              <p>{analysis.metabolicAndMovement.guidance}</p>
            </div>
          </div>

          <p className="border-t border-slate-800/70 pt-3 text-xs text-slate-200">
            {analysis.groundingNote}
          </p>

          {analysis.summary && (
            <div
              data-testid="analysis-summary"
              className="space-y-1 border-t border-slate-800/70 pt-3"
            >
              <h4 className="text-xs font-medium text-slate-400">Summary</h4>
              <p className="text-slate-200">{analysis.summary}</p>
            </div>
          )}

          <p className="text-[11px] text-slate-500">{analysis.disclaimer}</p>
        </article>
      )}
    </div>
  );
}
