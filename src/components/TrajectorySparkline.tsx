import { useRef, useState } from 'react';
import {
  FORECAST_START_YEAR,
  MAX_YEAR,
  NEUROTRANSMITTER_META,
  NEUROTRANSMITTER_ORDER,
  clamp,
  type NeurotransmitterId,
  type NodeId,
  type SeriesPoint,
} from '../simulation/neuroModel';

interface TrajectorySparklineProps {
  nodeId: NodeId;
  series: SeriesPoint[];
  currentYear: number;
  onYearChange: (year: number) => void;
}

const CHART_W = 420;
const CHART_H = 160;
const PAD_L = 30;
const PAD_R = 26;
const PAD_T = 16;
const PAD_B = 24;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

function xForYear(year: number): number {
  return PAD_L + (clamp(year, 0, MAX_YEAR) / MAX_YEAR) * PLOT_W;
}

function yForValue(val: number): number {
  return PAD_T + (1 - clamp(val, 0, 100) / 100) * PLOT_H;
}

function buildLinePath(series: SeriesPoint[], nt: NeurotransmitterId): string {
  return series
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${xForYear(pt.year).toFixed(1)},${yForValue(pt.levels[nt]).toFixed(1)}`)
    .join(' ');
}

function buildBandPath(series: SeriesPoint[], nt: NeurotransmitterId): string {
  const upper = series
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${xForYear(pt.year).toFixed(1)},${yForValue(pt.uncertainty[nt].upper).toFixed(1)}`)
    .join(' ');
  const lower = [...series]
    .reverse()
    .map((pt) => `L${xForYear(pt.year).toFixed(1)},${yForValue(pt.uncertainty[nt].lower).toFixed(1)}`)
    .join(' ');
  return `${upper} ${lower} Z`;
}

function sampleLevelAtYear(series: SeriesPoint[], nt: NeurotransmitterId, year: number): number {
  if (series.length === 0) return 0;
  for (let i = 0; i < series.length - 1; i++) {
    const a = series[i];
    const b = series[i + 1];
    if (year >= a.year && year <= b.year) {
      const span = b.year - a.year;
      const alpha = span > 0 ? (year - a.year) / span : 0;
      return a.levels[nt] + (b.levels[nt] - a.levels[nt]) * alpha;
    }
  }
  return series[series.length - 1].levels[nt];
}

export function TrajectorySparkline({
  nodeId,
  series,
  currentYear,
  onYearChange,
}: TrajectorySparklineProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [focusedNt, setFocusedNt] = useState<NeurotransmitterId | 'all'>('all');

  const scrubFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const localX = ((clientX - rect.left) / rect.width) * CHART_W;
    const ratio = clamp((localX - PAD_L) / PLOT_W, 0, 1);
    const snapped = Math.round(ratio * MAX_YEAR * 10) / 10;
    onYearChange(snapped);
  };

  const forecastX = xForYear(FORECAST_START_YEAR);
  const activeX = xForYear(currentYear);
  const compY = yForValue(72);
  const degenY = yForValue(48);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-slate-200">
          10-Year Trajectory · {nodeId}
        </h2>
        <div className="flex items-center gap-1" role="group" aria-label="Filter trajectory channel">
          <button
            type="button"
            onClick={() => setFocusedNt('all')}
            aria-pressed={focusedNt === 'all'}
            className={`rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              focusedNt === 'all'
                ? 'bg-slate-700/80 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All
          </button>
          {NEUROTRANSMITTER_ORDER.map((nt) => {
            const meta = NEUROTRANSMITTER_META[nt];
            const active = focusedNt === nt;
            return (
              <button
                key={nt}
                type="button"
                onClick={() => setFocusedNt(active ? 'all' : nt)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-slate-700/80 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <svg width="8" height="3" aria-hidden="true">
                  <rect width="8" height="3" rx="1" fill={meta.lineColor} />
                </svg>
                {meta.id === 'ei' ? 'E/I' : meta.short}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-slate-800/90 bg-[#0B0F17]/75 px-1.5 py-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          role="img"
          aria-label={`Ten year neurotransmitter forecast sparkline for ${nodeId} with shaded confidence bands`}
          className="block h-[138px] w-full cursor-crosshair select-none touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            scrubFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            scrubFromClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            if (dragging) {
              e.currentTarget.releasePointerCapture(e.pointerId);
              setDragging(false);
            }
          }}
          onPointerCancel={() => setDragging(false)}
        >
          {/* Forecast horizon tint */}
          <rect
            x={forecastX}
            y={PAD_T}
            width={PAD_L + PLOT_W - forecastX}
            height={PLOT_H}
            fill="rgba(56, 189, 248, 0.035)"
          />

          {/* Horizontal scale guides */}
          {[0, 50, 100].map((val) => {
            const y = yForValue(val);
            return (
              <g key={val}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={PAD_L + PLOT_W}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.12)"
                  strokeWidth="1"
                />
                <text
                  x={PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="9"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* Phase threshold hairlines */}
          <line
            x1={PAD_L}
            y1={compY}
            x2={PAD_L + PLOT_W}
            y2={compY}
            stroke="rgba(245, 158, 11, 0.25)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          <text
            x={PAD_L + PLOT_W + 4}
            y={compY + 3}
            fill="rgba(252, 211, 77, 0.65)"
            fontSize="8"
            fontFamily="IBM Plex Mono, monospace"
          >
            72
          </text>

          <line
            x1={PAD_L}
            y1={degenY}
            x2={PAD_L + PLOT_W}
            y2={degenY}
            stroke="rgba(251, 113, 133, 0.28)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          <text
            x={PAD_L + PLOT_W + 4}
            y={degenY + 3}
            fill="rgba(253, 164, 175, 0.7)"
            fontSize="8"
            fontFamily="IBM Plex Mono, monospace"
          >
            48
          </text>

          {/* Forecast boundary dashed marker */}
          <line
            x1={forecastX}
            y1={PAD_T}
            x2={forecastX}
            y2={PAD_T + PLOT_H}
            stroke="rgba(148, 163, 184, 0.34)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={PAD_L + 4}
            y={PAD_T - 4}
            fill="#64748B"
            fontSize="8.5"
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Baseline
          </text>
          <text
            x={forecastX + 6}
            y={PAD_T - 4}
            fill="#94A3B8"
            fontSize="8.5"
            fontFamily="IBM Plex Sans, sans-serif"
          >
            Forecast window · shaded uncertainty band
          </text>

          {/* Shaded confidence / uncertainty bands */}
          {NEUROTRANSMITTER_ORDER.map((nt) => {
            const meta = NEUROTRANSMITTER_META[nt];
            const isDim = focusedNt !== 'all' && focusedNt !== nt;
            const opacity = isDim ? 0.025 : focusedNt === nt ? 0.22 : 0.11;
            return (
              <path
                key={`band-${nt}`}
                d={buildBandPath(series, nt)}
                fill={meta.lineColor}
                fillOpacity={opacity}
              />
            );
          })}

          {/* Primary trajectory curves */}
          {NEUROTRANSMITTER_ORDER.map((nt) => {
            const meta = NEUROTRANSMITTER_META[nt];
            const isDim = focusedNt !== 'all' && focusedNt !== nt;
            return (
              <path
                key={`line-${nt}`}
                d={buildLinePath(series, nt)}
                fill="none"
                stroke={meta.lineColor}
                strokeWidth={focusedNt === nt ? 2.2 : 1.7}
                strokeOpacity={isDim ? 0.22 : 0.96}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}

          {/* Live scrubber crosshair line */}
          <line
            x1={activeX}
            y1={PAD_T}
            x2={activeX}
            y2={PAD_T + PLOT_H}
            stroke="#E2E8F0"
            strokeOpacity="0.6"
            strokeWidth="1"
          />

          {/* Active timepoint marker dots */}
          {NEUROTRANSMITTER_ORDER.map((nt) => {
            const meta = NEUROTRANSMITTER_META[nt];
            const isDim = focusedNt !== 'all' && focusedNt !== nt;
            const val = sampleLevelAtYear(series, nt, currentYear);
            return (
              <circle
                key={`dot-${nt}`}
                cx={activeX}
                cy={yForValue(val)}
                r={focusedNt === nt ? 3.8 : 3}
                fill={meta.lineColor}
                fillOpacity={isDim ? 0.25 : 1}
                stroke="#0B0F17"
                strokeWidth="1.3"
              />
            );
          })}

          {/* X-axis tick labels */}
          {[0, 2, 4, 6, 8, 10].map((yr) => (
            <text
              key={yr}
              x={xForYear(yr)}
              y={CHART_H - 6}
              textAnchor="middle"
              fill={Math.abs(currentYear - yr) < 0.35 ? '#E2E8F0' : '#64748B'}
              fontSize="9"
              fontFamily="IBM Plex Mono, monospace"
            >
              Y{yr}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
