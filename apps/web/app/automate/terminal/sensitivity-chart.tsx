"use client";

import type { Evaluation } from "@robo/contracts";
import type { ProcessSupport } from "../../../src/finance/types";
import { compact, money, niceTicks } from "./format";
import { useWidth } from "./use-size";
import { CHART } from "../../../src/design/chart";

/** How far expected NPV moves between the low and high value of each input, as the engine reports it. */
export function SensitivityChart({ evaluation, support, currency }: { evaluation: Evaluation; support?: ProcessSupport; currency: string }) {
  const [ref, width] = useWidth();
  const rows = [...evaluation.sensitivities].sort((a, b) => Math.abs(b.npvAtHigh - b.npvAtLow) - Math.abs(a.npvAtHigh - a.npvAtLow)).slice(0, 8);
  if (!rows.length) return <p className="text-sm text-fg-muted">The engine reports no uncertain inputs for this option.</p>;
  const all = rows.flatMap((r) => [r.npvAtLow, r.npvAtHigh]);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const label = width < 560 ? 140 : 250;
  const x = (v: number) => label + ((v - lo) / (hi - lo || 1)) * (width - label - 16);
  const ROW = 34;
  const height = rows.length * ROW + 28;
  return (
    <div ref={ref} className="w-full min-w-0 overflow-hidden">
      <svg width={width} height={height} role="img" aria-label="Sensitivity of expected NPV to each input">
        {niceTicks(lo, hi, width < 560 ? 3 : 6).map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={0} y2={height - 20} stroke={CHART.grid} /><text x={x(v)} y={height - 6} textAnchor="middle" className="fill-fg-muted text-[10px]">{compact(v, currency)}</text></g>)}
        <line x1={x(0)} x2={x(0)} y1={0} y2={height - 20} stroke={CHART.ink} strokeWidth="1.5" />
        {rows.map((r, i) => {
          const meta = support?.decisionSensitivity.find((d) => d.driver === r.driver);
          const cy = i * ROW + ROW / 2;
          const name = r.driver.replace(/ \(.*\)/, "");
          return (
            <g key={r.driver}>
              <title>{`${r.driver}\nLow value: ${money(r.npvAtLow, currency)}\nHigh value: ${money(r.npvAtHigh, currency)}`}</title>
              <rect x="0" y={cy - ROW / 2} width={width} height={ROW} fill="transparent" />
              <text x="0" y={cy - 1} className="fill-fg text-[11px]">{name.length > label / 6.2 ? `${name.slice(0, Math.floor(label / 6.2))}…` : name}</text>
              {(meta?.flipsDecision || meta?.changesGateOutcome) && <text x="0" y={cy + 12} className="text-[9px] font-bold" fill={CHART.warning}>{meta.flipsDecision ? "⚑ CHANGES THE CHOICE" : "! CHANGES A GATE"}</text>}
              <line x1={x(r.npvAtLow)} x2={x(r.npvAtHigh)} y1={cy} y2={cy} stroke={CHART.faint} strokeWidth="8" strokeLinecap="round" style={{ transition: "all .45s ease" }} />
              <circle cx={x(r.npvAtLow)} cy={cy} r="5" fill={CHART.surface} stroke={CHART.secondary} strokeWidth="2" style={{ transition: "all .45s ease" }} />
              <circle cx={x(r.npvAtHigh)} cy={cy} r="5" fill={CHART.accent} style={{ transition: "all .45s ease" }} />
            </g>
          );
        })}
      </svg>
      <p className="text-[11px] text-fg-muted"><span className="mr-1 inline-block size-2 rounded-full border-2 border-line-strong" />input at its low value <span className="ml-3 mr-1 inline-block size-2 rounded-full bg-accent" />at its high value · flags cover single contracts only, not staged strategies</p>
    </div>
  );
}
