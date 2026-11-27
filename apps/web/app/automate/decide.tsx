"use client";

import { useState } from "react";
import type { Commentary } from "../../src/ai/explain";
import type { Decision, GateStatus } from "../../src/domain/gates";
import { MODEL_NAME } from "../../src/domain/labels";
import type { Outcome } from "../../src/domain/pipeline";
import { Badge, Button, Card, Eyebrow, List, postJson, pretty } from "./ui";

const HERO: Record<Decision, string> = { proceed: "bg-emerald-700", pilot: "bg-sky-800", redesign: "bg-amber-700", defer: "bg-slate-700", reject: "bg-rose-800" };
const TONE: Record<GateStatus, "good" | "warn" | "bad" | "mute"> = { pass: "good", conditional: "warn", fail: "bad", unknown: "mute" };

const money = (v: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

export function Decide({ outcome, request, onNext, onBack }: { outcome: Outcome; request: { preselected?: { offerId?: string } } & Record<string, unknown>; onNext: () => void; onBack: () => void }) {
  const { recommendation: r, gates, matching, finance, assumptions } = outcome;
  const result = finance.status === "completed" ? finance.result : undefined;
  const solutionName = (candidateId: string) => matching.candidates.find((c) => candidateId.endsWith(`-${c.match.solution.id}`))?.match.solution.name ?? candidateId;

  return (
    <div className="space-y-5">
      <div className={`rounded-2xl p-6 text-white ${HERO[r.decision]}`}>
        <p className="text-xs font-semibold uppercase tracking-widest text-white/70">{r.provisional && (r.decision === "pilot" || r.decision === "proceed") ? "Provisional decision" : "Decision"}: {r.decision}</p>
        <h1 className="mt-1 text-3xl font-bold">{r.headline}</h1>
        <List items={r.because} />
      </div>
      {r.provisional && <p className="rounded-lg border border-amber-400 bg-amber-100 px-4 py-3 text-sm font-semibold">The finance engine is still a placeholder. Every financial figure and verdict below is illustrative. Do not commit capital on it.</p>}

      <div className="grid gap-3 md:grid-cols-5">
        {gates.map((g, i) => (
          <Card key={g.id} className="!p-4">
            <p className="text-xs text-slate-400">Gate {i + 1}</p>
            <h3 className="text-sm font-bold">{g.title}</h3>
            <div className="mt-1 flex flex-wrap gap-1"><Badge tone={TONE[g.status]}>{g.status}</Badge>{g.placeholder && <Badge tone="warn">placeholder</Badge>}</div>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">{g.findings.map((f) => <li key={f}>{f}</li>)}</ul>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <Eyebrow>{r.action ? "What to automate, with whom, how" : "Equipment recommendation"}</Eyebrow>
          {r.action ? (
            <dl className="mt-3 space-y-3 text-sm">
              <div><dt className="text-slate-500">Automate</dt><dd className="font-semibold">{r.action.step}</dd></div>
              <div><dt className="text-slate-500">Solution and supplier</dt><dd className="font-semibold">{r.action.solution} · {r.action.supplier}</dd><dd>{r.action.integration}</dd></div>
              <div><dt className="text-slate-500">Acquisition model (from the finance engine)</dt><dd className="font-semibold">{r.action.acquisition ? MODEL_NAME[r.action.acquisition.model] : "Not determined"}</dd><dd>{r.action.acquisition?.explanation}</dd></div>
              {r.action.strategy && <div><dt className="text-slate-500">Staged strategy: {r.action.strategy.name}</dt><dd><List items={r.action.strategy.stages} /></dd></div>}
            </dl>
          ) : <p className="mt-3 text-sm">No solution or supplier is recommended, because the decision does not support committing to equipment now.</p>}
        </Card>
        <Card>
          <Eyebrow>Before committing capital</Eyebrow>
          <List items={r.conditions} empty="No open conditions." />
        </Card>
        <Card>
          <Eyebrow>Principal risks</Eyebrow>
          {r.risks.length ? (
            <ul className="mt-2 space-y-2 text-sm">{r.risks.map((x, i) => <li key={i} className="flex items-start gap-2"><Badge tone={x.severity === "high" ? "bad" : x.severity === "medium" ? "warn" : "mute"}>{x.source}</Badge><span>{x.text}</span></li>)}</ul>
          ) : <p className="mt-2 text-sm text-slate-500">None identified for a specific solution.</p>}
        </Card>
        <Card>
          <Eyebrow>Unresolved uncertainties</Eyebrow>
          <List items={r.uncertainties} empty="None recorded." />
        </Card>
      </div>

      <Card>
        <Eyebrow>Technical match · from the marketplace</Eyebrow>
        <p className="mt-2 text-sm">{matching.message}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500"><tr><th className="py-1">Requirement</th><th>Value</th><th>Type</th><th>Basis</th></tr></thead>
            <tbody>{matching.requirements.items.map((i) => <tr key={i.label} className="border-t border-slate-100"><td className="py-1 font-medium">{i.label}</td><td>{i.value}</td><td>{i.mandatory ? "Mandatory" : "Context"}</td><td className="text-slate-500">{i.basis}</td></tr>)}</tbody>
          </table>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {matching.candidates.map((c) => (
            <li key={c.match.solution.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
              <b>{c.match.solution.name}</b> · {c.match.supplier.name} ({c.match.supplier.country})
              <p>{pretty(c.assessment.verdict)} · offers: {c.match.offers.map((o) => `${MODEL_NAME[o.acquisitionModel]} (${pretty(o.priceStatus)})`).join(", ") || "none"}</p>
              <List items={c.supplierNotes} />
            </li>
          ))}
          {matching.excluded.map((e) => <li key={e.solutionName} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600"><b>Excluded: {e.solutionName}</b> · {e.supplierName}<List items={e.reasons} /></li>)}
        </ul>
      </Card>

      <Card>
        <Eyebrow>Financial underwriting · from the finance engine, unmodified</Eyebrow>
        {finance.status === "skipped" && <><p className="mt-2 text-sm">Not sent to the finance engine. Missing:</p><List items={finance.missing} /></>}
        {finance.status === "failed" && <p className="mt-2 text-sm">{finance.message}</p>}
        {result && (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500"><tr><th className="py-1">Solution</th><th>Model</th><th>Verdict</th><th>NPV p5 / p50 / p95</th><th>P(NPV&lt;0)</th><th>Committed capital</th><th>Payback p50</th></tr></thead>
                <tbody>{result.evaluations.map((e) => (
                  <tr key={e.evaluationId} className={`border-t border-slate-100 ${r.action?.acquisition && e.offerId === r.action.acquisition.offerId ? "bg-emerald-50 font-semibold" : ""}`}>
                    <td className="py-1">{solutionName(e.candidateId)}</td><td>{MODEL_NAME[e.acquisitionModel]}{request.preselected?.offerId === e.offerId && <> <Badge>your selection</Badge></>}</td><td>{pretty(e.verdict)}</td>
                    <td>{e.metrics ? `${money(e.metrics.npv.p5, result.currency)} / ${money(e.metrics.npv.p50, result.currency)} / ${money(e.metrics.npv.p95, result.currency)}` : "–"}</td>
                    <td>{e.risk ? `${Math.round(e.risk.probabilityNegativeNpv * 100)} %` : "–"}</td>
                    <td>{e.risk ? money(e.risk.committedCapital, result.currency) : "–"}</td>
                    <td>{e.metrics ? (e.metrics.paybackMonths.p50 === null ? "Beyond horizon" : `${e.metrics.paybackMonths.p50} mo`) : "–"}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">Engine: {result.engine.name} ({result.engine.mode}) · horizon {result.horizonMonths} months · {result.warnings.join(" ")}</p>
          </>
        )}
        {assumptions.length > 0 && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Screening assumptions we sent (not your data)</summary><List items={assumptions} /></details>}
      </Card>

      <AiCommentary request={request} />

      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>← Improve the evidence</Button>
        <Button onClick={onNext}>Open my execution plan →</Button>
      </div>
    </div>
  );
}

function AiCommentary({ request }: { request: unknown }) {
  const [state, setState] = useState<{ data?: Commentary & { model: string }; error?: string; busy?: boolean }>({});
  async function load() {
    setState({ busy: true });
    try {
      setState({ data: await postJson<Commentary & { model: string }>("/api/explain", request) });
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : "Unavailable" });
    }
  }

  const d = state.data;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Eyebrow>AI engineering commentary · cannot change any gate</Eyebrow>
        {!d && <Button variant="ghost" onClick={load} disabled={state.busy}>{state.busy ? "Writing…" : "Explain suitability and integration"}</Button>}
      </div>
      {state.error && <p className="mt-2 text-sm text-rose-700">{state.error}</p>}
      {d && (
        <div className="mt-3 space-y-3 text-sm">
          <p>{d.summary}</p>
          <div className="grid gap-4 md:grid-cols-3">
            <div><b>Suitability</b><List items={d.suitability} /></div>
            <div><b>Integration on site</b><List items={d.integration} /></div>
            <div><b>Still to check</b><List items={d.uncertainties} /></div>
          </div>
          <p className="text-xs text-slate-400">Generated by {d.model}. Verify before acting.</p>
        </div>
      )}
    </Card>
  );
}
