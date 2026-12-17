import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_YEAR,
  SCENARIO_MAP,
  clamp,
  computeNodeTrajectorySeries,
  computeSimulationSnapshot,
  type NeurotransmitterId,
  type NodeId,
  type PerturbationMap,
  type ScenarioId,
} from './simulation/neuroModel';
import {
  buildAnalysisContextKey,
  type AnalyzeTrajectoryResponse,
  type AssistantMode,
  type TrajectoryAnalysisResult,
} from './types/analysis';
import { BrainViewport } from './components/BrainViewport';
import { ControlDeck } from './components/ControlDeck';

const PLAYBACK_YEARS_PER_SECOND = 0.85;

export function App() {
  const [mode, setMode] = useState<AssistantMode>('clinician');
  const [scenarioId, setScenarioId] = useState<ScenarioId>('cholinergic');
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId>('HPC');
  const [year, setYear] = useState<number>(5.8);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [seedNodeId, setSeedNodeId] = useState<NodeId>('BF');
  const [perturbations, setPerturbations] = useState<PerturbationMap>({});
  const customInitializedRef = useRef<boolean>(false);

  const [analysis, setAnalysis] = useState<TrajectoryAnalysisResult | null>(null);
  const [analysisContextKey, setAnalysisContextKey] = useState<string | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{ nodeId: NodeId; year: number } | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const snapshot = useMemo(
    () => computeSimulationSnapshot(scenarioId, year, perturbations),
    [scenarioId, year, perturbations],
  );

  const series = useMemo(
    () => computeNodeTrajectorySeries(scenarioId, selectedNodeId, perturbations, 0.5),
    [scenarioId, selectedNodeId, perturbations],
  );

  const currentContextKey = useMemo(
    () =>
      buildAnalysisContextKey({
        mode,
        scenarioId,
        year,
        nodeId: selectedNodeId,
        perturbations: scenarioId === 'custom' ? perturbations : undefined,
      }),
    [mode, scenarioId, year, selectedNodeId, perturbations],
  );

  const analysisStale = analysisContextKey !== null && analysisContextKey !== currentContextKey;

  // Timeline playback throttled to 0.1-year discrete updates (~8.5 Hz)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let accYear = year;
    let lastCommitted = year;

    const step = (now: number) => {
      const dt = Math.min(0.25, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      accYear += dt * PLAYBACK_YEARS_PER_SECOND;
      if (accYear > MAX_YEAR) {
        accYear = 0;
      }
      const rounded = Math.round(accYear * 10) / 10;
      if (rounded !== lastCommitted) {
        lastCommitted = rounded;
        setYear(rounded);
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
    // Intentionally start continuous accumulator only when playback toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && year >= MAX_YEAR) {
        setYear(0);
      }
      return !prev;
    });
  }, [year]);

  // Allow pressing Space outside inputs/buttons to toggle playback
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
        return;
      }
      event.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleYearChange = useCallback((nextYear: number) => {
    setIsPlaying(false);
    setYear(Math.round(clamp(nextYear, 0, MAX_YEAR) * 10) / 10);
  }, []);

  const handleScenarioChange = useCallback((nextScenario: ScenarioId) => {
    setScenarioId(nextScenario);
    const spec = SCENARIO_MAP[nextScenario];
    if (nextScenario === 'custom' && !customInitializedRef.current) {
      customInitializedRef.current = true;
      setSeedNodeId('SN');
      setSelectedNodeId('STR');
      setPerturbations({ SN: { da: 45 } });
      return;
    }
    setSelectedNodeId(spec.defaultFocusNode);
  }, []);

  const handlePerturbationChange = useCallback(
    (nodeId: NodeId, nt: NeurotransmitterId, magnitude: number) => {
      const clamped = clamp(Math.round(magnitude), 0, 65);
      setPerturbations((prev) => {
        const nextNode = { ...(prev[nodeId] ?? {}) };
        if (clamped <= 0) {
          delete nextNode[nt];
        } else {
          nextNode[nt] = clamped;
        }
        const next = { ...prev };
        if (Object.keys(nextNode).length === 0) {
          delete next[nodeId];
        } else {
          next[nodeId] = nextNode;
        }
        return next;
      });
    },
    [],
  );

  const handleResetPerturbations = useCallback(() => {
    setPerturbations({});
  }, []);

  const handleModeChange = useCallback((nextMode: AssistantMode) => {
    setMode(nextMode);
    setAnalysisError(null);
  }, []);

  const handleAnalyze = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const reqNode = selectedNodeId;
    const reqYear = snapshot.year;

    setAnalysisLoading(true);
    setAnalysisError(null);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          scenarioId,
          year: reqYear,
          nodeId: reqNode,
          perturbations: scenarioId === 'custom' ? perturbations : undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as Partial<AnalyzeTrajectoryResponse> & {
        error?: string;
      };

      if (!response.ok || !payload.analysis) {
        throw new Error(payload.error || `Request failed with status ${response.status}.`);
      }

      setAnalysis(payload.analysis);
      setAnalysisContextKey(payload.contextKey ?? currentContextKey);
      setAnalysisMeta({ nodeId: reqNode, year: reqYear });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to reach the trajectory analysis endpoint.',
      );
    } finally {
      if (abortRef.current === controller) {
        setAnalysisLoading(false);
      }
    }
  }, [mode, scenarioId, snapshot.year, selectedNodeId, perturbations, currentContextKey]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return (
    <main
      data-testid="neurodrift-app"
      data-mode={mode}
      data-scenario={scenarioId}
      data-node={selectedNodeId}
      data-year={snapshot.year.toFixed(1)}
      data-playing={String(isPlaying)}
      className="flex min-h-screen w-full flex-col bg-[#0B0F17] text-slate-100 lg:h-screen lg:flex-row lg:overflow-hidden"
    >
      <BrainViewport
        snapshot={snapshot}
        selectedNodeId={selectedNodeId}
        isPlaying={isPlaying}
        onSelectNode={setSelectedNodeId}
        onYearChange={handleYearChange}
        onTogglePlay={handleTogglePlay}
      />

      <ControlDeck
        mode={mode}
        scenarioId={scenarioId}
        selectedNodeId={selectedNodeId}
        seedNodeId={seedNodeId}
        perturbations={perturbations}
        snapshot={snapshot}
        series={series}
        analysis={analysis}
        analysisMeta={analysisMeta}
        analysisLoading={analysisLoading}
        analysisError={analysisError}
        analysisStale={analysisStale}
        onModeChange={handleModeChange}
        onScenarioChange={handleScenarioChange}
        onSelectNode={setSelectedNodeId}
        onSeedNodeChange={(id) => {
          setSeedNodeId(id);
          setSelectedNodeId(id);
        }}
        onPerturbationChange={handlePerturbationChange}
        onResetPerturbations={handleResetPerturbations}
        onYearChange={handleYearChange}
        onAnalyze={handleAnalyze}
      />
    </main>
  );
}

export default App;
