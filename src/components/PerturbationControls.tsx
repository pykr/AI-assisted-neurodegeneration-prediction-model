import {
  BRAIN_NODES,
  BRAIN_NODE_MAP,
  NEUROTRANSMITTER_META,
  NEUROTRANSMITTER_ORDER,
  hasActivePerturbations,
  type NeurotransmitterId,
  type NodeId,
  type PerturbationMap,
} from '../simulation/neuroModel';

interface PerturbationControlsProps {
  seedNodeId: NodeId;
  perturbations: PerturbationMap;
  onSeedNodeChange: (nodeId: NodeId) => void;
  onPerturbationChange: (nodeId: NodeId, nt: NeurotransmitterId, magnitude: number) => void;
  onReset: () => void;
}

export function PerturbationControls({
  seedNodeId,
  perturbations,
  onSeedNodeChange,
  onPerturbationChange,
  onReset,
}: PerturbationControlsProps) {
  const activeAny = hasActivePerturbations(perturbations);
  const seedSpec = BRAIN_NODE_MAP[seedNodeId];

  const summaryItems = BRAIN_NODES.flatMap((node) =>
    NEUROTRANSMITTER_ORDER.filter((nt) => (perturbations[node.id]?.[nt] ?? 0) > 0).map(
      (nt) => `${node.id} ${nt === 'ei' ? 'E/I' : NEUROTRANSMITTER_META[nt].short} -${perturbations[node.id]?.[nt]}%`,
    ),
  );

  return (
    <div className="mt-3 border-t border-slate-800/80 pt-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-300">
          Origin Region · <span className="text-slate-100">{seedSpec.name}</span>
        </p>
        <button
          type="button"
          onClick={onReset}
          disabled={!activeAny}
          className="text-xs font-medium text-slate-400 transition-colors hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Reset
        </button>
      </div>

      <div className="grid grid-cols-6 gap-1" role="group" aria-label="Perturbation origin region">
        {BRAIN_NODES.map((node) => {
          const isSeed = node.id === seedNodeId;
          const nodeActive = NEUROTRANSMITTER_ORDER.some((nt) => (perturbations[node.id]?.[nt] ?? 0) > 0);
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSeedNodeChange(node.id)}
              aria-pressed={isSeed}
              aria-label={`Set perturbation origin to ${node.name} (${node.id})`}
              className={`rounded-md border py-1.5 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                isSeed
                  ? 'border-amber-400/60 bg-amber-400/12 text-amber-200'
                  : nodeActive
                    ? 'border-amber-500/35 bg-slate-800/50 text-amber-300/90 hover:border-amber-400/50'
                    : 'border-slate-800 bg-[#0B0F17]/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              {node.id}
              {nodeActive ? '*' : ''}
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        {NEUROTRANSMITTER_ORDER.map((nt) => {
          const meta = NEUROTRANSMITTER_META[nt];
          const magnitude = perturbations[seedNodeId]?.[nt] ?? 0;
          const sliderId = `perturb-${seedNodeId}-${nt}`;
          return (
            <div key={nt} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={sliderId} className="text-slate-300">
                  {meta.name} <span className="text-slate-500">({meta.short})</span>
                </label>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    magnitude >= 40
                      ? 'text-rose-300'
                      : magnitude > 0
                        ? 'text-amber-300'
                        : 'text-slate-500'
                  }`}
                >
                  {magnitude > 0 ? `-${magnitude} pts` : '0 pts'}
                </span>
              </div>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={65}
                step={5}
                value={magnitude}
                onChange={(e) => onPerturbationChange(seedNodeId, nt, parseInt(e.target.value, 10))}
                aria-valuetext={`${magnitude} point reduction in ${meta.name} at ${seedSpec.name}`}
                className="nd-slider w-full"
              />
            </div>
          );
        })}
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        {summaryItems.length > 0
          ? `Active shifts: ${summaryItems.join(' · ')}`
          : 'Drag any slider to introduce a regional deficit and forecast downstream spread.'}
      </p>
    </div>
  );
}
