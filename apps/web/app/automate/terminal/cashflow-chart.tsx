"use client";

import type { AcquisitionModel } from "@robo/contracts";
import { useState } from "react";
import { MODEL_NAME } from "../../../src/domain/labels";
import { MODEL_COLOR, compact, money, niceTicks } from "./format";
import { useWidth } from "./use-size";
import { CHART } from "../../../src/design/chart";

export interface Series {
  ref: string;
  model: AcquisitionModel;
  points: { month: number; p5: number; p50: number; p95: number }[];
  permissible: boolean;
  /** Median of the simulated payback months, as reported by the engine. */
  medianPayback: number | null;
}
export interface Marker { month: number; label: string; tone: "go" | "orders" | "switch" }

interface Props { series: Series[]; hidden: Set<string>; focus?: string; bands: "focus" | "all" | "off"; markers: Marker[]; currency: string; onFocus: (ref: string) => void }

const HEIGHT = 420;
const PAD = { left: 62, right: 14, top: 40, bottom: 34 };
const TONE = { go: CHART.accent, orders: CHART.ink, switch: CHART.warning };

export function CashflowChart({ series, hidden, focus, bands, markers, currency, onFocus }: Props) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number>();
  const shown = series.filter((s) => !hidden.has(s.ref));
  const withBand = (s: Series) => bands === "all" || (bands === "focus" && s.ref === focus);
  const values = shown.flatMap((s) => s.points.flatMap((p) => (withBand(s) ? [p.p5, p.p95] : [p.p50])));
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const room = (hi - lo || 1) * 0.06;
  const horizon = Math.max(1, ...series.map((s) => s.points.at(-1)?.month ?? 0));
  const x = (m: number) => PAD.left + (m / horizon) * (width - PAD.left - PAD.right);
  const y = (v: number) => HEIGHT - PAD.bottom - ((v - (lo - room)) / (hi - lo + 2 * room)) * (HEIGHT - PAD.top - PAD.bottom);
  const line = (points: [number, number][]) => points.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  const area = (s: Series) => `${line(s.points.map((p) => [p.month, p.p95]))}L${[...s.points].reverse().map((p) => `${x(p.month).toFixed(1)},${y(p.p5).toFixed(1)}`).join("L")}Z`;
  const ordered = [...shown].sort((a, b) => Number(a.ref === focus) - Number(b.ref === focus));

  return (
    <div ref={ref} className="relative w-full min-w-0 select-none overflow-hidden">
      <svg width={width} height={HEIGHT} role="img" aria-label="Cumulative incremental cash flow by acquisition model, versus continuing manually"
        onPointerLeave={() => setHover(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const m = Math.round(((e.clientX - box.left - PAD.left) / (width - PAD.left - PAD.right)) * horizon);
          setHover(Math.min(horizon, Math.max(0, m)));
        }}>
        {niceTicks(lo - room, hi + room, 6).map((v) => (
          <g key={v}><line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={CHART.grid} /><text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-fg-muted text-[11px] tabular-nums">{compact(v, currency)}</text></g>
        ))}
        {niceTicks(0, horizon, width < 520 ? 4 : 8).map((m) => <text key={m} x={x(m)} y={HEIGHT - 14} textAnchor="middle" className="fill-fg-muted text-[11px] tabular-nums">{m}</text>)}
        <text x={width - PAD.right} y={HEIGHT - 1} textAnchor="end" className="fill-fg-muted text-[10px]">months after signature</text>

        {markers.map((m, i) => (
          <g key={`${m.label}-${m.month}`}>
            <line x1={x(m.month)} x2={x(m.month)} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} stroke={TONE[m.tone]} strokeWidth="1" strokeDasharray="3 4" opacity="0.75" />
            <text x={x(m.month) + 4} y={10 + i * 11} className="text-[10px] font-semibold" fill={TONE[m.tone]}>{m.label}</text>
          </g>
        ))}

        {ordered.map((s) => withBand(s) && <path key={`band-${s.ref}`} d={area(s)} fill={MODEL_COLOR[s.model]} opacity={bands === "all" ? 0.1 : 0.2} style={{ transition: "d .45s ease" }} />)}

        <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} stroke={CHART.ink} strokeWidth="1.5" />
        <text x={PAD.left + 6} y={y(0) - 6} className="fill-fg text-[10px] font-semibold">Continue manually = 0</text>

        {ordered.map((s) => (
          <path key={s.ref} d={line(s.points.map((p) => [p.month, p.p50]))} fill="none" stroke={MODEL_COLOR[s.model]} strokeWidth={s.ref === focus ? 3 : 1.75}
            strokeDasharray={s.permissible ? undefined : "7 5"} opacity={!focus || s.ref === focus ? 1 : 0.7} strokeLinejoin="round" className="cursor-pointer" onClick={() => onFocus(s.ref)} style={{ transition: "d .45s ease" }} />
        ))}

        {ordered.filter((s) => s.ref === focus).map((s) => {
          const cross = s.points.find((p, i) => i > 0 && p.p50 >= 0 && s.points[i - 1]!.p50 < 0);
          return (
            <g key="payback">
              {cross && <g><circle cx={x(cross.month)} cy={y(cross.p50)} r="5" fill={CHART.surface} stroke={MODEL_COLOR[s.model]} strokeWidth="2.5" /><title>Median curve is at or above zero from month {cross.month}</title></g>}
              {s.medianPayback !== null && <g transform={`translate(${x(s.medianPayback)},${y(0)})`}><path d="M0,-7 7,0 0,7 -7,0Z" fill={CHART.accent} stroke={CHART.surface} strokeWidth="1.5" /><title>Median of simulated payback months: {s.medianPayback}</title></g>}
            </g>
          );
        })}

        {hover !== undefined && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke={CHART.muted} />
            {shown.map((s) => { const p = s.points[hover]; return p && <circle key={s.ref} cx={x(hover)} cy={y(p.p50)} r="4" fill={MODEL_COLOR[s.model]} stroke={CHART.surface} strokeWidth="2" />; })}
          </g>
        )}
      </svg>
      {hover !== undefined && shown.length > 0 && (
        <div className="pointer-events-none absolute top-8 z-10 w-64 rounded-xl border border-line bg-sunken/95 p-3 text-xs text-fg shadow-2xl" style={x(hover) > width / 2 ? { left: Math.max(0, x(hover) - 272) } : { left: Math.min(width - 256, x(hover) + 16) }}>
          <p className="mb-1 font-semibold">Month {hover} · cumulative, undiscounted</p>
          {shown.map((s) => { const p = s.points[hover]; return p && (
            <div key={s.ref} className="flex items-baseline justify-between gap-2 py-0.5">
              <span><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: MODEL_COLOR[s.model] }} />{MODEL_NAME[s.model]}{!s.permissible && <span className="text-fg-muted"> ✕</span>}</span>
              <span className="text-right tabular-nums"><b className="text-fg">{money(p.p50, currency)}</b><span className="block text-[10px] text-fg-muted">{compact(p.p5, currency)} to {compact(p.p95, currency)}</span></span>
            </div>
          ); })}
          <p className="mt-1 text-[10px] text-fg-muted">Median, with 5th–95th percentile below</p>
        </div>
      )}
    </div>
  );
}
