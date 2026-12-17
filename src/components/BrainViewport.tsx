import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw, Tag } from 'lucide-react';
import {
  BRAIN_NODES,
  FORECAST_START_YEAR,
  MAX_YEAR,
  PHASE_META,
  type NodeId,
  type SimulationSnapshot,
} from '../simulation/neuroModel';
import { GlassBrainEngine, type CameraPresetId } from '../scene/GlassBrainEngine';

interface BrainViewportProps {
  snapshot: SimulationSnapshot;
  selectedNodeId: NodeId;
  isPlaying: boolean;
  onSelectNode: (nodeId: NodeId) => void;
  onYearChange: (year: number) => void;
  onTogglePlay: () => void;
}

const CAMERA_VIEWS: Array<{ id: CameraPresetId; label: string; aria: string }> = [
  { id: 'three-quarter', label: '3/4', aria: 'Three-quarter oblique brain view' },
  { id: 'sagittal', label: 'Sagittal', aria: 'Right sagittal lateral brain view' },
  { id: 'axial', label: 'Axial', aria: 'Superior axial top-down brain view' },
  { id: 'coronal', label: 'Coronal', aria: 'Anterior coronal front brain view' },
];

const YEAR_TICKS = [0, 2, 4, 6, 8, 10];

export function BrainViewport({
  snapshot,
  selectedNodeId,
  isPlaying,
  onSelectNode,
  onYearChange,
  onTogglePlay,
}: BrainViewportProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GlassBrainEngine | null>(null);
  const labelElementsRef = useRef<Partial<Record<NodeId, HTMLButtonElement | null>>>({});

  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;

  const initialSnapshotRef = useRef(snapshot);
  const initialSelectedRef = useRef(selectedNodeId);

  const [hoveredNodeId, setHoveredNodeId] = useState<NodeId | null>(null);
  const [activeCamera, setActiveCamera] = useState<CameraPresetId>('three-quarter');
  const [showLabels, setShowLabels] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    try {
      const engine = new GlassBrainEngine({
        container: mount,
        initialSnapshot: initialSnapshotRef.current,
        initialSelectedNode: initialSelectedRef.current,
        labelElementsRef,
        onSelectNode: (id) => onSelectNodeRef.current(id),
        onHoverNode: (id) => setHoveredNodeId(id),
        onContextLost: () =>
          setWebglError('The 3D graphics context was temporarily interrupted. Waiting to restore…'),
        onContextRestored: () => setWebglError(null),
      });
      engineRef.current = engine;
    } catch {
      setWebglError(
        'WebGL rendering is unavailable in this browser session. You can still inspect all six regions and trajectories using the control deck.',
      );
    }

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.updateState(snapshot, selectedNodeId, isPlaying, showLabels);
  }, [snapshot, selectedNodeId, isPlaying, showLabels]);

  const handleCameraPreset = (presetId: CameraPresetId) => {
    setActiveCamera(presetId);
    engineRef.current?.setCameraPreset(presetId);
  };

  const isForecast = snapshot.year > FORECAST_START_YEAR;
  const hoveredSpec = hoveredNodeId ? BRAIN_NODES.find((n) => n.id === hoveredNodeId) : null;
  const hoveredSnap = hoveredNodeId ? snapshot.nodes[hoveredNodeId] : null;

  return (
    <section
      aria-label="Interactive 3D Glass Brain visualization"
      data-testid="brain-viewport"
      className="relative h-[50vh] min-h-[360px] w-full shrink-0 overflow-hidden bg-[#0B0F17] lg:h-full lg:w-[65%]"
    >
      {/* Isolated WebGL mount node outside React overlay siblings */}
      <div
        ref={canvasMountRef}
        data-testid="brain-canvas-mount"
        className="absolute inset-0 h-full w-full"
      />

      {/* Graceful fallback when WebGL is unavailable or context is lost */}
      {webglError && (
        <div
          role="status"
          className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0F17]/95 p-8 text-center"
        >
          <div className="max-w-sm space-y-2">
            <p className="font-display text-lg font-semibold text-slate-100">
              3D Viewport Unavailable
            </p>
            <p className="text-sm leading-relaxed text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Projected semantic anatomical node anchor buttons positioned via ref-mutated CSS transform */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {BRAIN_NODES.map((node) => {
          const snap = snapshot.nodes[node.id];
          const phase = PHASE_META[snap.phase];
          const isSelected = node.id === selectedNodeId;
          const isHovered = node.id === hoveredNodeId;
          return (
            <button
              key={node.id}
              ref={(el) => {
                labelElementsRef.current[node.id] = el;
              }}
              type="button"
              onClick={() => onSelectNode(node.id)}
              aria-label={`Select ${node.name} (${node.id}), ${phase.label}, composite ${snap.compositeIndex.toFixed(0)} percent`}
              aria-pressed={isSelected}
              className={`absolute top-0 left-0 flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] leading-tight font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
                isSelected
                  ? 'z-20 border-slate-200/75 bg-[#0D1422]/95 text-white shadow-lg shadow-black/50'
                  : isHovered
                    ? 'z-10 border-slate-400/60 bg-[#0D1422]/90 text-slate-100'
                    : 'border-slate-700/65 bg-[#0B0F17]/82 text-slate-200/90 hover:border-slate-400/60 hover:text-white'
              }`}
            >
              <span aria-hidden="true" className={`font-mono text-[10px] ${phase.textClass}`}>
                {phase.glyph}
              </span>
              <span className="font-mono tracking-wide">{node.id}</span>
              {isSelected && (
                <span className="hidden font-sans text-slate-300 sm:inline">
                  {node.name}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Minimal unboxed top-left title */}
      <div className="pointer-events-none absolute top-5 left-6 z-10 max-w-xs">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-50">
          NeuroDrift
        </h1>
        <p className="mt-0.5 text-xs text-slate-400">
          Predictive Neurochemical Digital Twin
        </p>
      </div>

      {/* Unboxed top-right semantic legend (zero pills, non-hue-only glyphs) */}
      <div
        aria-label="Trajectory phase legend"
        className="pointer-events-none absolute top-5 right-6 z-10 hidden items-center gap-3 text-xs text-slate-300 sm:flex"
      >
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden="true" className="font-mono text-[11px] text-cyan-300">
            ○
          </span>
          Homeostatic
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden="true" className="font-mono text-[11px] text-amber-300">
            ▲
          </span>
          Compensatory
        </span>
        <span aria-hidden="true" className="text-slate-600">
          ·
        </span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden="true" className="font-mono text-[11px] text-rose-300">
            ◆
          </span>
          Degenerative
        </span>
      </div>

      {/* Quiet hover readout when hovering an unselected 3D node */}
      {hoveredSpec && hoveredSnap && hoveredNodeId !== selectedNodeId && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute top-14 right-6 z-10 text-right text-xs text-slate-300"
        >
          <span className="font-medium text-slate-100">{hoveredSpec.name}</span>
          <span className="mx-1.5 text-slate-600">·</span>
          <span className={`font-mono tabular-nums ${PHASE_META[hoveredSnap.phase].textClass}`}>
            {hoveredSnap.compositeIndex.toFixed(0)}%
          </span>
        </div>
      )}

      {/* Unified bottom timeline & camera dock (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex flex-col items-center px-4">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          aria-controls="timeline-dock"
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-700/60 bg-[#0D131F]/92 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-slate-300 transition-colors hover:border-slate-500/70 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              Show Timeline
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              Hide Timeline
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div
            id="timeline-dock"
            className="pointer-events-auto w-full max-w-[740px] rounded-xl border border-slate-700/55 bg-[#0D131F]/94 px-4 py-3 shadow-2xl shadow-black/50"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause trajectory playback' : 'Play trajectory playback'}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-400/12 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 text-cyan-200 transition-colors hover:bg-cyan-400/22 focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Play
                    </>
                  )}
                </button>

                <div className="flex items-baseline gap-2">
                  <span
                    data-testid="timeline-year-readout"
                    className="font-mono text-sm font-semibold tabular-nums text-slate-50"
                  >
                    Year {snapshot.year.toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500" aria-hidden="true">
                    /
                  </span>
                  <span className="text-xs text-slate-400">
                    {isForecast ? 'Forecast Window' : 'Baseline Window'}
                  </span>
                </div>
              </div>

              <div className="hidden items-center gap-1 sm:flex" role="group" aria-label="Camera views">
                {CAMERA_VIEWS.map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleCameraPreset(view.id)}
                    aria-label={view.aria}
                    aria-pressed={activeCamera === view.id}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                      activeCamera === view.id
                        ? 'bg-slate-700/80 text-white'
                        : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
                <span className="mx-1 h-3.5 w-px bg-slate-700/70" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setShowLabels((prev) => !prev)}
                  aria-label={showLabels ? 'Hide anatomical labels' : 'Show anatomical labels'}
                  aria-pressed={showLabels}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    showLabels
                      ? 'bg-slate-700/70 text-slate-100'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  Labels
                </button>
                <button
                  type="button"
                  onClick={() => handleCameraPreset('three-quarter')}
                  aria-label="Reset camera position"
                  className="inline-flex items-center rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-2.5">
              <label htmlFor="timeline-scrubber" className="sr-only">
                Timeline scrubber from Year 0 baseline to Year 10 forecast
              </label>
              <div className="relative flex items-center">
                {/* Forecast horizon boundary notch at Year 2 (20%) */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[20%] h-3 w-px bg-slate-400/45"
                />
                <input
                  id="timeline-scrubber"
                  type="range"
                  min={0}
                  max={MAX_YEAR}
                  step={0.1}
                  value={snapshot.year}
                  onChange={(e) => onYearChange(parseFloat(e.target.value))}
                  aria-valuetext={`Year ${snapshot.year.toFixed(1)}, ${isForecast ? 'forecast window' : 'baseline window'}`}
                  className="nd-slider relative z-10 w-full py-1.5"
                />
              </div>
              <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-slate-400">
                {YEAR_TICKS.map((tick) => (
                  <button
                    key={tick}
                    type="button"
                    onClick={() => onYearChange(tick)}
                    className={`transition-colors hover:text-cyan-300 ${
                      Math.abs(snapshot.year - tick) < 0.35 ? 'font-semibold text-slate-100' : ''
                    }`}
                  >
                    {tick === 0 ? 'Y0 Baseline' : tick === 10 ? 'Y10 Forecast' : `Y${tick}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
