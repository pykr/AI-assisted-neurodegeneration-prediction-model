import { ArrowUpRight } from 'lucide-react';
import {
  BRAIN_NODES,
  BRAIN_NODE_MAP,
  NEUROTRANSMITTER_META,
  NEUROTRANSMITTER_ORDER,
  PHASE_META,
  SCENARIOS,
  classifyLevelPhase,
  getIncidentTracts,
  type NeurotransmitterId,
  type NodeId,
  type PerturbationMap,
  type ScenarioId,
  type SeriesPoint,
  type SimulationSnapshot,
} from '../simulation/neuroModel';
import type { AssistantMode, TrajectoryAnalysisResult } from '../types/analysis';
import { AnalysisPanel } from './AnalysisPanel';
import { PerturbationControls } from './PerturbationControls';
import { TrajectorySparkline } from './TrajectorySparkline';

interface ControlDeckProps {
  mode: AssistantMode;
  scenarioId: ScenarioId;
  selectedNodeId: NodeId;
  seedNodeId: NodeId;
  perturbations: PerturbationMap;
  snapshot: SimulationSnapshot;
  series: SeriesPoint[];
  analysis: TrajectoryAnalysisResult | null;
  analysisMeta: { nodeId: NodeId; year: number } | null;
  analysisLoading: boolean;
  analysisError: string | null;
  analysisStale: boolean;
  onModeChange: (mode: AssistantMode) => void;
  onScenarioChange: (scenarioId: ScenarioId) => void;
  onSelectNode: (nodeId: NodeId) => void;
  onSeedNodeChange: (nodeId: NodeId) => void;
  onPerturbationChange: (nodeId: NodeId, nt: NeurotransmitterId, magnitude: number) => void;
  onResetPerturbations: () => void;
  onYearChange: (year: number) => void;
  onAnalyze: () => void;
}

export function ControlDeck({
  mode,
  scenarioId,
  selectedNodeId,
  seedNodeId,
  perturbations,
  snapshot,
  series,
  analysis,
  analysisMeta,
  analysisLoading,
  analysisError,
  analysisStale,
  onModeChange,
  onScenarioChange,
  onSelectNode,
  onSeedNodeChange,
  onPerturbationChange,
  onResetPerturbations,
  onYearChange,
  onAnalyze,
}: ControlDeckProps) {
  const nodeSpec = BRAIN_NODE_MAP[selectedNodeId];
  const nodeSnap = snapshot.nodes[selectedNodeId];
  const nodePhase = PHASE_META[nodeSnap.phase];
  const { outgoing, incoming } = getIncidentTracts(snapshot, selectedNodeId);

  return (
    <aside
      aria-label="Control deck and trajectory assistant"
      className="flex w-full flex-col border-t border-slate-800/90 bg-[#0F1521]/95 backdrop-blur-md lg:h-full lg:w-[35%] lg:min-w-[396px] lg:border-t-0 lg:border-l"
    >
      {/* Top perspective mode switch */}
      <div className="shrink-0 border-b border-slate-800/90 px-5 py-3.5">
        <div
          role="tablist"
          aria-label="Interface interpretation mode"
          className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0F17] p-1 border border-slate-800/90"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'clinician'}
            onClick={() => onModeChange('clinician')}
            className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
              mode === 'clinician'
                ? 'bg-slate-800 text-slate-50 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Clinician Mode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'wellbeing'}
            onClick={() => onModeChange('wellbeing')}
            className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
              mode === 'wellbeing'
                ? 'bg-slate-800 text-slate-50 shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Wellbeing Co-pilot
          </button>
        </div>
      </div>

      {/* Scrollable workspace content separated by clean hairline dividers */}
      <div className="nd-scroll flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {/* Scenario preset selector */}
        <section aria-labelledby="scenario-heading">
          <h2 id="scenario-heading" className="mb-2.5 text-xs font-semibold text-slate-200">
            Scenario Preset
          </h2>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Simulation scenario preset">
            {SCENARIOS.map((scenario) => {
              const selected = scenario.id === scenarioId;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onScenarioChange(scenario.id)}
                  className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    selected
                      ? 'border-cyan-400/55 bg-cyan-400/8 text-slate-50'
                      : 'border-slate-800/90 bg-[#0B0F17]/55 text-slate-300 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <span className="w-full truncate text-xs font-medium whitespace-nowrap">
                    {scenario.shortLabel}
                  </span>
                  <span className="mt-0.5 w-full truncate text-[11px] text-slate-400">
                    {scenario.descriptor}
                  </span>
                </button>
              );
            })}
          </div>

          {scenarioId === 'custom' && (
            <PerturbationControls
              seedNodeId={seedNodeId}
              perturbations={perturbations}
              onSeedNodeChange={onSeedNodeChange}
              onPerturbationChange={onPerturbationChange}
              onReset={onResetPerturbations}
            />
          )}
        </section>

        {/* Active anatomical node neurochemical telemetry */}
        <section aria-labelledby="region-heading" className="border-t border-slate-800/85 pt-4 space-y-3">
          <div className="grid grid-cols-6 gap-1" role="group" aria-label="Select anatomical node">
            {BRAIN_NODES.map((node) => {
              const snap = snapshot.nodes[node.id];
              const phase = PHASE_META[snap.phase];
              const isSelected = node.id === selectedNodeId;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectNode(node.id)}
                  aria-pressed={isSelected}
                  aria-label={`Inspect ${node.name} (${node.id})`}
                  className={`relative flex flex-col items-center rounded-md py-1.5 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    isSelected
                      ? 'bg-slate-800/95 text-white'
                      : 'text-slate-400 hover:bg-slate-800/45 hover:text-slate-200'
                  }`}
                >
                  <span>{node.id}</span>
                  <svg width="20" height="2" className="mt-1" aria-hidden="true">
                    <rect
                      width="20"
                      height="2"
                      rx="1"
                      fill={phase.hex}
                      fillOpacity={isSelected ? 1 : 0.45}
                    />
                  </svg>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="region-heading"
                  data-testid="selected-node-title"
                  className="font-display text-lg font-semibold leading-tight text-slate-50"
                >
                  {nodeSpec.name}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  <span className="font-mono text-slate-300">{nodeSpec.id}</span>
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span>{nodeSpec.regionGroup}</span>
                  {mode === 'clinician' && (
                    <>
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">{nodeSpec.mni}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="shrink-0 text-right">
                <p
                  data-testid="selected-node-phase"
                  className={`text-xs font-medium whitespace-nowrap ${nodePhase.textClass}`}
                >
                  <span aria-hidden="true" className="mr-1 font-mono text-[11px]">
                    {nodePhase.glyph}
                  </span>
                  {mode === 'clinician' ? nodePhase.label : nodePhase.wellbeingLabel}
                </p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                  Index {nodeSnap.compositeIndex.toFixed(1)}%
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-400">
              {mode === 'clinician' ? nodeSpec.clinicalRole : nodeSpec.everydayRole}
            </p>
          </div>

          {/* Three neurotransmitter bars rendered with crisp SVG scaling and baseline ticks */}
          <div className="space-y-2.5" data-testid="telemetry-bars">
            {NEUROTRANSMITTER_ORDER.map((nt) => {
              const meta = NEUROTRANSMITTER_META[nt];
              const level = nodeSnap.levels[nt];
              const base = nodeSnap.baseline[nt];
              const delta = nodeSnap.deltas[nt];
              const ntPhase = PHASE_META[classifyLevelPhase(level)];
              const band = nodeSnap.uncertainty[nt];
              return (
                <div key={nt} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-slate-200">
                      {meta.name}{' '}
                      <span className="font-mono text-[11px] text-slate-400">{meta.short}</span>
                    </span>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-[11px] text-slate-400">
                        {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                      </span>
                      <span
                        data-testid={`metric-${nt}`}
                        className="text-sm font-semibold text-slate-50"
                      >
                        {level.toFixed(1)}
                        <span className="ml-0.5 text-[10px] font-normal text-slate-400">%</span>
                      </span>
                    </div>
                  </div>
                  <svg
                    viewBox="0 0 100 6"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="block h-1.5 w-full overflow-visible"
                  >
                    <rect x="0" y="1" width="100" height="4" rx="2" fill="rgba(148, 163, 184, 0.14)" />
                    <rect
                      x={band.lower}
                      y="1"
                      width={Math.max(0.5, band.upper - band.lower)}
                      height="4"
                      rx="1.5"
                      fill={ntPhase.hex}
                      fillOpacity="0.22"
                    />
                    <rect x="0" y="1" width={level} height="4" rx="2" fill={ntPhase.hex} />
                    <rect x={base - 0.35} y="0" width="0.7" height="6" fill="#E2E8F0" fillOpacity="0.6" />
                  </svg>
                </div>
              );
            })}
          </div>
        </section>

        {/* 10-year longitudinal trajectory sparkline with shaded uncertainty bands */}
        <section className="border-t border-slate-800/85 pt-4">
          <TrajectorySparkline
            nodeId={selectedNodeId}
            series={series}
            currentYear={snapshot.year}
            onYearChange={onYearChange}
          />
        </section>

        {/* Human-AI Co-pilot analysis powered by server-side Gemini API */}
        <section className="border-t border-slate-800/85 pt-4">
          <AnalysisPanel
            mode={mode}
            nodeId={selectedNodeId}
            year={snapshot.year}
            analysis={analysis}
            analysisMeta={analysisMeta}
            loading={analysisLoading}
            error={analysisError}
            isStale={analysisStale}
            onAnalyze={onAnalyze}
          />
        </section>

        {/* Connected white-matter tracts for rapid circuit traversal */}
        <section aria-labelledby="tracts-heading" className="border-t border-slate-800/85 pt-4 pb-2 space-y-2">
          <h2 id="tracts-heading" className="text-xs font-semibold text-slate-200">
            Connected Pathways
          </h2>
          <div className="divide-y divide-slate-800/70">
            {outgoing.map((tract) => {
              const tPhase = PHASE_META[tract.phase];
              return (
                <button
                  key={tract.id}
                  type="button"
                  onClick={() => onSelectNode(tract.to)}
                  className="group flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs text-slate-200">
                      <span className="font-mono text-[11px] text-slate-100">
                        {tract.from} → {tract.to}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="truncate text-slate-400 group-hover:text-slate-300">
                        {tract.name}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums">
                    <span className={tPhase.textClass}>{Math.round(tract.flux * 100)}% flux</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 transition-colors group-hover:text-cyan-300" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
            {incoming.map((tract) => {
              const tPhase = PHASE_META[tract.phase];
              return (
                <button
                  key={tract.id}
                  type="button"
                  onClick={() => onSelectNode(tract.from)}
                  className="group flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs text-slate-300">
                      <span className="font-mono text-[11px] text-slate-300">
                        {tract.from} → {tract.to}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="truncate text-slate-500 group-hover:text-slate-300">
                        {tract.name}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums">
                    <span className={tPhase.textClass}>{Math.round(tract.flux * 100)}% in</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-600 transition-colors group-hover:text-cyan-300" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
