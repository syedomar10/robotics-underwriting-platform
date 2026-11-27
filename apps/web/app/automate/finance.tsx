"use client";

import { MODEL_NAME } from "../../src/domain/labels";
import type { Outcome } from "../../src/domain/pipeline";
import { candidateIdFor } from "../../src/domain/underwriting";
import { Badge, Card, Eyebrow, List, pretty } from "./ui";

const money = (v: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

/** Draws the engine's own percentiles. Nothing is recalculated. */
export function Finance({ outcome, selectedOfferId }: { outcome: Outcome; selectedOfferId?: string }) {
  const { finance, matchings, analysis, recommendation: r, assumptions } = outcome;
  const result = finance.status === "completed" ? finance.result : undefined;
  const describe = (candidateId: string) => {
    for (const [stepId, m] of Object.entries(matchings)) {
      const c = m.candidates.find((x) => candidateIdFor(stepId, x.match.solution.id) === candidateId);
      if (c) return { solution: c.match.solution.name, step: analysis.steps.find((s) => s.id === stepId)?.name, focus: stepId === analysis.focusStepId };
    }
    return { solution: candidateId, step: undefined, focus: false };
  };
  const priced = result?.evaluations.filter((e) => e.metrics) ?? [];
  const unpriced = result?.evaluations.filter((e) => !e.metrics) ?? [];
  const lo = Math.min(0, ...priced.map((e) => e.metrics!.npv.p5));
  const hi = Math.max(0, ...priced.map((e) => e.metrics!.npv.p95));
  const at = (v: number) => `${(100 * (v - lo)) / (hi - lo || 1)}%`;

  return (
    <Card>
      <Eyebrow>Financial underwriting · from the finance engine, unmodified</Eyebrow>
      {finance.status === "skipped" && <><p className="mt-2 text-sm">Not sent to the finance engine. Missing:</p><List items={finance.missing} /></>}
      {finance.status === "failed" && <p className="mt-2 text-sm">{finance.message}</p>}
      {result && (
        <>
          {result.engine.mode === "stub" && <p className="mt-2 text-sm font-semibold text-amber-800">Placeholder engine: the figures below are not analysis.</p>}
          {priced.length > 0 && (
            <>
              <p className="mt-2 text-xs text-slate-500">Net present value: line spans the 5th to 95th percentile, dot marks the median, vertical rule marks zero.</p>
              <ul className="mt-1 divide-y divide-slate-100">
                {priced.map((e) => {
                  const d = describe(e.candidateId);
                  const pick = e.offerId === r.action?.acquisition?.offerId && d.focus;
                  const n = e.metrics!.npv;
                  return (
                    <li key={e.evaluationId} className={`grid items-center gap-2 py-2 md:grid-cols-[18rem_1fr_16rem] ${pick ? "rounded-lg bg-signal/25 px-2" : ""}`}>
                      <div className="text-sm"><b>{MODEL_NAME[e.acquisitionModel]}</b> · {d.solution}<div className="flex flex-wrap gap-1"><Badge tone={e.verdict === "proceed" ? "good" : e.verdict === "reject" ? "bad" : "warn"}>{pretty(e.verdict)}</Badge>{pick && <Badge tone="good">★ Preferred</Badge>}{!d.focus && <Badge>{d.step}</Badge>}{e.offerId === selectedOfferId && <Badge>your selection</Badge>}</div></div>
                      <div className="relative h-5" title={`p5 ${money(n.p5, result.currency)}, median ${money(n.p50, result.currency)}, p95 ${money(n.p95, result.currency)}`}>
                        <span className="absolute inset-y-0 border-l-2 border-slate-300" style={{ left: at(0) }} />
                        <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-slate-500" style={{ left: at(n.p5), width: `calc(${at(n.p95)} - ${at(n.p5)})` }} />
                        <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-ink" style={{ left: at(n.p50) }} />
                      </div>
                      <p className="text-xs text-slate-600">Median <b className="text-ink">{money(n.p50, result.currency)}</b>{e.risk && <> · loss chance {Math.round(e.risk.probabilityNegativeNpv * 100)} % · committed {money(e.risk.committedCapital, result.currency)}</>}</p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {unpriced.length > 0 && <p className="mt-2 text-sm text-slate-600">Not evaluated for lack of data: {unpriced.map((e) => `${describe(e.candidateId).solution} (${MODEL_NAME[e.acquisitionModel]})`).join(", ")}.</p>}
          <p className="mt-2 text-xs text-slate-500">Engine: {result.engine.name} ({result.engine.mode}) · horizon {result.horizonMonths} months</p>
        </>
      )}
      {assumptions.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Screening assumptions we sent (not your data)</summary><List items={assumptions} /></details>}
    </Card>
  );
}
