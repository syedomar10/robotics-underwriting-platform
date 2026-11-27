"use client";

import { useMemo, useState } from "react";
import type { Fact, Profile } from "../../../src/discovery/profile";
import { MODEL_NAME } from "../../../src/domain/labels";
import type { Outcome } from "../../../src/domain/pipeline";
import { requestLabel } from "../../../src/finance/fields";
import { applyScenario, baselineVariables, changedKeys, singleCandidate, withTerms, type Variables } from "../../../src/finance/scenario";
import { explainChange, failedGates, options, recommendation, type Option } from "../../../src/finance/view";
import { CashflowChart, type Marker, type Series } from "./cashflow-chart";
import { GateMatrix, OptionsTable, Robustness, ScenarioChart, UnitEconomics } from "./comparison-charts";
import { ScenarioControls } from "./controls";
import { MODEL_COLOR, money } from "./format";
import { FrontierChart, type Terms } from "./frontier-chart";
import { ApprovedLimits } from "./limits";
import { Comparison, Details, Gates, Metrics, Panel, Strategy } from "./panels";
import { SensitivityChart } from "./sensitivity-chart";
import { useUnderwriting } from "./use-underwriting";

interface Props { outcome: Outcome; profile: Profile; busy: boolean; selectedOfferId?: string; onApproveLimits: (changes: Record<string, Fact["value"] | undefined>) => void; onCompleteProfile?: () => void }

const TABS = ["Cash flow", "Options & gates", "Negotiate", "What changes it", "Unit economics", "Limits & assumptions"] as const;

export function Terminal(props: Props) {
  const { outcome } = props;
  const candidates = outcome.request?.candidates.filter((c) => c.offers.some((o) => o.priceStatus !== "on_request" && o.charges.length)) ?? [];
  const recommended = candidates.find((c) => c.solution.name === outcome.recommendation.action?.solution) ?? candidates.find((c) => c.processId === outcome.analysis.focusStepId) ?? candidates[0];
  const [chosen, setChosen] = useState<string>();
  const candidateId = candidates.find((c) => c.candidateId === chosen)?.candidateId ?? recommended?.candidateId;

  if (!outcome.request || !candidateId) {
    const f = outcome.finance;
    return (
      <section className="rounded-3xl bg-slate-950 p-5 text-slate-200">
        <h2 className="text-lg font-bold text-white">Financial terminal</h2>
        <p className="mt-2 text-sm">{f.status === "failed" ? f.message : f.status === "skipped" ? "Not underwritten yet. The finance engine still needs:" : "No solution with a price is available, so there is nothing to underwrite."}</p>
        {f.status === "skipped" && <ul className="mt-1 list-disc pl-5 text-sm">{f.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
        <p className="mt-2 text-sm text-slate-400">The graphs appear once the engine has these inputs.</p>
        {props.onCompleteProfile && <button type="button" onClick={props.onCompleteProfile} className="mt-3 rounded-lg bg-signal px-4 py-2 text-sm font-semibold text-ink">Complete the financial profile →</button>}
        <div className="mt-4"><ApprovedLimits profile={props.profile} busy={props.busy} onApprove={props.onApproveLimits} /></div>
      </section>
    );
  }
  // A new assessment or another solution starts again from its own original assumptions.
  return <Desk key={`${outcome.request.requestId}:${candidateId}`} {...props} candidateId={candidateId} candidates={candidates.map((c) => ({ id: c.candidateId, name: c.solution.name }))} onCandidate={setChosen} />;
}

interface DeskProps extends Props { candidateId: string; candidates: { id: string; name: string }[]; onCandidate: (id: string) => void }

function Desk({ outcome, profile, busy, selectedOfferId, onApproveLimits, candidateId, candidates, onCandidate }: DeskProps) {
  const full = outcome.request!;
  const baseRequest = useMemo(() => singleCandidate(full, candidateId, false), [full, candidateId]);
  const context = outcome.contexts[candidateId]!;
  const baseVars = useMemo(() => baselineVariables(baseRequest, context), [baseRequest, context]);
  const [vars, setVars] = useState<Variables>(baseVars);
  const [terms, setTerms] = useState<Terms>();
  const [picked, setPicked] = useState<string>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [bands, setBands] = useState<"focus" | "all" | "off">("focus");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Cash flow");

  const scenario = useMemo(() => {
    const applied = applyScenario(baseRequest, context, vars);
    return { ...applied, request: terms ? withTerms(applied.request, terms.offerId, terms) : applied.request };
  }, [baseRequest, context, vars, terms]);
  const changed = changedKeys(baseVars, vars);
  const modified = changed.length > 0 || terms !== undefined;

  const original = useUnderwriting(baseRequest, null);
  const live = useUnderwriting(modified ? scenario.request : undefined, { request: scenario.request, changed, derived: scenario.derived, warnings: scenario.warnings, terms: terms !== undefined });
  // Until the scenario has an answer, the original stays on screen and is marked as such.
  const shown = modified ? (live.data ?? original.data) : original.data;
  const status = modified ? live : original;
  const showingScenario = modified && Boolean(live.data);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="w-full min-w-0 sm:w-auto">
        <p className="text-xs font-semibold uppercase tracking-widest text-signal">Financial terminal</p>
        <select aria-label="Solution to underwrite" value={candidateId} onChange={(e) => onCandidate(e.target.value)} className="mt-1 w-full max-w-full truncate rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-lg font-bold text-white sm:w-auto">
          {candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs" role="status">
        {status.working && <span className="flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1.5 text-slate-200"><span className="size-2 animate-pulse rounded-full bg-signal" />{status.stale ? "Re-underwriting…" : "Adding counteroffers…"}</span>}
        <span className={`rounded-full px-3 py-1.5 font-semibold ${modified ? "bg-amber-400 text-ink" : "bg-slate-800 text-slate-200"}`}>{modified ? `Scenario · ${changed.length + (terms ? 1 : 0)} change(s)${status.stale ? " · results pending" : ""}` : "Original assessment"}</span>
        <button type="button" disabled={!modified} onClick={() => { setVars(baseVars); setTerms(undefined); setPicked(undefined); }} className="rounded-full border border-slate-600 px-3 py-1.5 font-semibold text-slate-200 disabled:opacity-40">Reset to original</button>
      </div>
    </div>
  );
  const failure = status.error && (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500 bg-rose-500/15 px-4 py-3 text-sm text-rose-100">
      <span>{status.error}. {shown ? "The figures shown belong to earlier assumptions." : "No financial results are available."}</span>
      <button type="button" onClick={status.retry} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-ink">Retry</button>
    </div>
  );

  if (!shown || !original.data) {
    return <section className="space-y-4 rounded-3xl bg-slate-950 p-4 sm:p-6">{header}{failure ?? <p className="animate-pulse py-24 text-center text-sm text-slate-400">The finance engine is simulating your assessment…</p>}</section>;
  }

  const { result, support } = shown;
  const currency = result.currency;
  const process = support?.processes[0];
  const list = options(result);
  const rec = recommendation(shown);
  const focus: Option | undefined = list.find((o) => o.ref === picked) ?? rec.approved ?? rec.preferred ?? list[0];
  const singles = list.filter((o) => o.evaluation);
  const strategies = list.filter((o) => o.strategy);
  const strategy = focus?.strategy ? focus : rec.approved?.strategy ? rec.approved : strategies.sort((a, b) => a.rank - b.rank)[0];
  // A strategy has no series of its own: highlight the contract it starts on.
  const chartFocus = focus?.evaluation ? focus.ref : singles.find((o) => o.evaluation!.offerId === focus?.strategy?.stages[0]?.offerId)?.ref;
  // Strategies carry no gate figures, so show the blocked higher-value contract, or the first stage.
  const gated = focus?.evaluation ? focus : rec.preferred?.evaluation && !rec.preferred.permissible ? rec.preferred : singles.find((o) => o.ref === chartFocus);
  const series: Series[] = singles.map((o) => ({ ref: o.ref, model: o.model, points: o.evaluation!.monthlyCumulativeCashFlow, permissible: o.permissible, medianPayback: o.evaluation!.metrics?.paybackMonths.p50 ?? null }));
  // Labels, markers and explanations come from the assumptions behind the figures on screen.
  const behind = showingScenario ? live.tag! : { request: baseRequest, changed: [] as (keyof Variables)[], derived: [], warnings: [] as string[], terms: false };
  const request = behind.request;
  const markers: Marker[] = [{ month: request.candidates[0]!.assumptions.monthsToGoLive.mode, label: "Go-live (likely)", tone: "go" }];
  const secured = request.processes[0]!.demandSecuredMonths;
  if (secured !== undefined && secured <= result.horizonMonths) markers.push({ month: secured, label: "Secured orders end", tone: "orders" });
  const next = strategy?.strategy?.stages[1];
  if (next) markers.push({ month: next.startMonth, label: `Switch to ${MODEL_NAME[next.acquisitionModel]}`, tone: "switch" });
  const change = showingScenario ? explainChange(original.data, shown, (v) => money(v, currency)) : undefined;
  const blocked = rec.preferred && rec.preferred.ref !== rec.approved?.ref ? failedGates(rec.preferred) : [];
  const offers = request.candidates[0]!.offers;
  // Testing terms alone is judged against the original frontier: once the offer passes, the
  // engine no longer produces one for it.
  const termsOnly = behind.terms && behind.changed.length === 0;
  const frontier = termsOnly ? original.data.support?.processes[0] : process;
  const testedPasses = terms && behind.terms ? singles.find((o) => o.evaluation!.offerId === terms.offerId)?.permissible : undefined;

  return (
    <section className="space-y-4 rounded-3xl bg-slate-950 p-3 text-slate-200 sm:p-6">
      {header}
      {failure}
      {result.engine.mode === "stub" && <p className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-ink">Mock finance engine: placeholder figures, not analysis.</p>}

      <div className={`space-y-4 transition-opacity ${status.stale ? "opacity-60" : ""}`}>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border-2 border-signal bg-slate-900 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-signal">Recommended within your limits · verdict {rec.verdict.replace("_", " ")}</p>
            <p className="mt-1 text-xl font-bold text-white">{rec.approved ? rec.approved.name : "Continue manually"}</p>
            <p className="mt-1 text-xs text-slate-400">{rec.explanation?.replace(/\bRAAS\b/g, "RaaS")}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Economically preferred (highest expected value)</p>
            <p className="mt-1 text-xl font-bold text-white">{rec.preferred ? rec.preferred.name : "None has positive value"} {rec.preferred && (rec.preferred.permissible ? <span className="text-sm text-signal">✓ permissible</span> : <span className="text-sm text-rose-400">✕ not permissible</span>)}</p>
            <ul className="mt-1 space-y-1 text-xs text-slate-400">{blocked.map((g) => <li key={g.gateId}><b className="text-rose-300">{g.name}:</b> {g.explanation}</li>)}</ul>
          </div>
        </div>
        {change && (
          <div role="status" className={`rounded-2xl p-4 ${change.recommendationChanged ? "bg-amber-400 text-ink" : "border border-slate-700 bg-slate-900"}`}>
            <p className="font-bold">{change.headline}</p>
            <ul className="mt-1 list-disc pl-5 text-xs">{change.reasons.slice(0, 5).map((r) => <li key={r}>{r}</li>)}</ul>
            {(behind.changed.length > 0 || behind.terms) && <p className="mt-2 text-xs opacity-80">Changed: {[...behind.changed.map((k) => k.replace(/([A-Z])/g, " $1").toLowerCase()), ...(behind.terms ? ["hypothetical contract terms"] : [])].join(", ")}. {behind.derived.map((d) => `${d.label}: ${d.from} → ${d.to} (${d.because.toLowerCase()})`).join(". ")}</p>}
          </div>
        )}

        {behind.warnings.map((w) => <p key={w} role="alert" className="rounded-xl border border-amber-400 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">{w}</p>)}

        <Metrics option={focus} original={showingScenario ? options(original.data.result).find((o) => o.ref === focus?.ref) : focus} currency={currency} />
        <p className="text-[11px] text-slate-500">Metrics for <b className="text-slate-300">{focus?.name}</b>{showingScenario && ", compared with the same option in the original assessment"}. NPV is discounted at {Math.round(result.annualDiscountRateUsed * 1000) / 10} % a year; the chart below is undiscounted. {result.engine.monteCarloRuns.toLocaleString("en-GB")} simulated futures, seed {result.engine.seed}.</p>
      </div>

      <div role="tablist" aria-label="Financial views" className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900 p-1">
        {TABS.map((t) => <button type="button" role="tab" key={t} aria-selected={tab === t} onClick={() => setTab(t)} className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold ${tab === t ? "bg-signal text-ink" : "text-slate-300 hover:bg-slate-800"}`}>{t}</button>)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className={`min-w-0 space-y-4 transition-opacity ${status.stale ? "opacity-60" : ""}`} role="tabpanel">
          {tab === "Cash flow" && (
            <>
              <Panel title="Cumulative incremental cash flow" hint="Undiscounted, versus continuing manually. This is not your company's cash balance.">
                <div className="flex flex-wrap items-center gap-2">
                  {list.map((o) => (
                    <span key={o.ref} className={`flex items-center overflow-hidden rounded-full border text-xs ${focus?.ref === o.ref ? "border-signal" : "border-slate-700"}`}>
                      <button type="button" aria-pressed={focus?.ref === o.ref} onClick={() => setPicked(o.ref)} className="flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white">
                        <span className="size-2.5 rounded-full" style={{ background: o.kind === "strategy" ? "#fbbf24" : MODEL_COLOR[o.model] }} />{o.name}
                        <span className={o.permissible ? "text-signal" : "text-rose-400"}>{o.permissible ? "✓" : "✕"}</span>{rec.approved?.ref === o.ref && "★"}{selectedOfferId !== undefined && o.evaluation?.offerId === selectedOfferId && " · your selection"}
                      </button>
                      {o.evaluation && <button type="button" aria-label={`${hidden.has(o.ref) ? "Show" : "Hide"} ${o.name} line`} onClick={() => setHidden((h) => { const n = new Set(h); n.has(o.ref) ? n.delete(o.ref) : n.add(o.ref); return n; })} className="border-l border-slate-700 px-2 py-1.5 text-slate-400">{hidden.has(o.ref) ? "○" : "●"}</button>}
                    </span>
                  ))}
                  <label className="ml-auto text-xs text-slate-400">5–95 % bands <select value={bands} onChange={(e) => setBands(e.target.value as typeof bands)} className="rounded-md border border-slate-700 bg-slate-950 px-1 py-1 text-white"><option value="focus">selected</option><option value="all">all</option><option value="off">off</option></select></label>
                </div>
                <div className="mt-2"><CashflowChart series={series} hidden={hidden} focus={chartFocus} bands={bands} markers={markers} currency={currency} onFocus={setPicked} /></div>
                <p className="text-[11px] text-slate-500">Solid: permissible · dashed: rejected · <span className="text-signal">◆</span> median of simulated payback months · ○ month the median curve reaches zero (these two can differ) · white line: no investment.</p>
              </Panel>
              {strategy && <Panel title="Staged acquisition strategy"><Strategy option={strategy} support={process} currency={currency} horizon={result.horizonMonths} /></Panel>}
            </>
          )}
          {tab === "Options & gates" && (
            <>
              <Panel title={`Every option, run through the same ${result.engine.monteCarloRuns.toLocaleString("en-GB")} futures`} hint="Ranked by the engine: first by passing every hard limit, then by expected value."><OptionsTable options={list} approved={rec.approved?.ref} preferred={rec.preferred?.ref} currency={currency} onFocus={setPicked} /></Panel>
              <Panel title="Which limit each contract passes or breaks" hint="Hover a cell for the engine's explanation."><GateMatrix options={list} /></Panel>
              <Panel title={`Observed against approved limits · ${gated?.name ?? ""}`}><Gates option={gated} currency={currency} /></Panel>
              {process && <Panel title="Three named futures (discounted NPV)"><ScenarioChart support={process} options={list} currency={currency} /></Panel>}
              {showingScenario && <Panel title="Original versus scenario"><Comparison base={original.data} next={shown} currency={currency} /></Panel>}
            </>
          )}
          {tab === "Negotiate" && (
            <Panel title="Contract frontier and counteroffers" hint="Reverse underwriting: what the supplier would have to change.">
              {testedPasses !== undefined && !status.stale && <p role="status" className={`mb-3 rounded-lg px-3 py-2 text-sm font-semibold ${testedPasses ? "bg-signal text-ink" : "bg-rose-500/20 text-rose-200"}`}>{testedPasses ? "✓ The engine finds your tested terms permissible. They are hypothetical until the supplier confirms them in writing." : "✕ Your tested terms still fail the engine's limits."}</p>}
              {frontier && frontier.counteroffers.length > 0
                ? <FrontierChart support={frontier} offers={offers} original={baseRequest.candidates[0]!.offers} currency={currency} tested={terms} passes={testedPasses} onTest={setTerms} />
                : !status.complete
                  ? <p className="animate-pulse text-sm text-slate-400">Reverse underwriting is still running…</p>
                  : <p className="text-sm text-slate-300">{terms ? "Under the tested terms no offer is blocked." : "The engine produced no counteroffer: no technically suitable offer with positive base-case value is blocked by its terms."} {terms && <button type="button" className="underline" onClick={() => setTerms(undefined)}>Clear the tested terms</button>}</p>}
              {termsOnly && <p className="mt-2 text-xs text-slate-500">Frontier and packages are those of your original assessment.</p>}
              {process && process.counteroffers.length > 0 && !status.complete && <p className="mt-2 text-xs text-slate-500">Counteroffers are updating…</p>}
            </Panel>
          )}
          {tab === "What changes it" && (
            <>
              <Panel title="What would change the answer" hint={`Expected NPV of ${singles.find((x) => x.ref === chartFocus)?.name ?? "the highlighted contract"} when one input moves between its low and high value.`}>
                {(() => { const o = singles.find((x) => x.ref === chartFocus) ?? singles[0]; return o ? <SensitivityChart evaluation={o.evaluation!} support={process} currency={currency} /> : <p className="text-sm text-slate-400">No evaluated contract.</p>; })()}
              </Panel>
              {process && <Panel title="Robustness"><Robustness support={process} options={list} /></Panel>}
            </>
          )}
          {tab === "Unit economics" && <Panel title="Manual process versus automated process">{process ? <UnitEconomics support={process} options={list} currency={currency} /> : <p className="text-sm text-slate-400">Not provided.</p>}</Panel>}
          {tab === "Limits & assumptions" && (
            <>
              <ApprovedLimits profile={profile} busy={busy} onApprove={onApproveLimits} />
              <Panel title="What the engine assumed and asks next"><Details underwriting={shown} currency={currency} label={requestLabel} /></Panel>
            </>
          )}
        </div>
        <aside className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-4 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
          <h3 className="text-sm font-bold text-white">Change an assumption</h3>
          <p className="mb-2 text-xs text-slate-500">Each change is re-underwritten by the finance engine against your approved limits.</p>
          <ScenarioControls base={baseVars} vars={vars} shownUtilisation={scenario.request.candidates[0]!.assumptions.utilisation.mode} currency={currency} onChange={setVars} />
        </aside>
      </div>
    </section>
  );
}
