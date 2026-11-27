"use client";

import type { Evaluation } from "@robo/contracts";

type RiskGate = Evaluation["riskGates"][number];
import { MODEL_NAME } from "../../../src/domain/labels";
import type { ProcessSupport, Underwriting } from "../../../src/finance/types";
import { options, type Option } from "../../../src/finance/view";
import { MODEL_COLOR, byUnit, money, months, percentage } from "./format";

export const Panel = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
    <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">{title}</h3>
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    <div className="mt-3">{children}</div>
  </section>
);

interface Metric { label: string; help: string; value?: number | null; before?: number | null; format: (v: number | null) => string; better: "up" | "down" }

export function Metrics({ option, original, currency }: { option?: Option; original?: Option; currency: string }) {
  const pick = (o?: Option) => ({ m: o?.evaluation?.metrics ?? o?.strategy?.metrics, r: o?.evaluation?.risk ?? o?.strategy?.risk });
  const now = pick(option);
  const was = pick(original);
  const cash = (v: number | null) => (v === null ? "–" : money(v, currency));
  const share = (v: number | null) => (v === null ? "–" : percentage(v));
  const list: Metric[] = [
    { label: "Expected NPV", help: "Mean discounted value versus continuing manually", value: now.m?.npv.mean, before: was.m?.npv.mean, format: cash, better: "up" },
    { label: "Median payback", help: "Median of the simulated payback months", value: now.m?.paybackMonths.p50, before: was.m?.paybackMonths.p50, format: months, better: "down" },
    { label: "Total cost of ownership", help: "Median over the horizon", value: now.m?.tco.p50, before: was.m?.tco.p50, format: cash, better: "down" },
    { label: "Chance NPV < 0", help: "Share of simulated futures that lose value", value: now.r?.probabilityNegativeNpv, before: was.r?.probabilityNegativeNpv, format: share, better: "down" },
    { label: "Expected shortfall", help: "Average loss in the worst 5 % of futures", value: now.r?.expectedShortfall95, before: was.r?.expectedShortfall95, format: cash, better: "down" },
    { label: "Peak cash exposure", help: "Deepest cumulative outflow, bad case", value: now.r?.peakCashExposure, before: was.r?.peakCashExposure, format: cash, better: "down" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-800 bg-slate-800 md:grid-cols-3 xl:grid-cols-6">
      {list.map((m) => {
        const changed = m.value !== undefined && m.before !== undefined && m.value !== m.before;
        const delta = changed && typeof m.value === "number" && typeof m.before === "number" ? m.value - m.before : undefined;
        const good = delta !== undefined && (m.better === "up" ? delta > 0 : delta < 0);
        return (
          <div key={m.label} className="bg-slate-900 p-3" title={m.help}>
            <dt className="text-[11px] text-slate-400">{m.label}</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-white xl:text-2xl">{m.value === undefined ? "–" : m.format(m.value)}</dd>
            <dd className={`text-[11px] tabular-nums ${!changed ? "text-slate-600" : good ? "text-signal" : "text-rose-400"}`}>{changed ? `${delta === undefined ? "changed" : `${delta > 0 ? "▲ +" : "▼ −"}${m.format(Math.abs(delta))} ${good ? "better" : "worse"}`} · was ${m.format(m.before ?? null)}` : "unchanged"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

const GATE_STYLE: Record<RiskGate["status"], { icon: string; color: string }> = { pass: { icon: "✓", color: "#34d399" }, fail: { icon: "✕", color: "#fb7185" }, warn: { icon: "!", color: "#fbbf24" }, not_evaluated: { icon: "–", color: "#64748b" } };

export function Gates({ option, currency }: { option?: Option; currency: string }) {
  if (!option) return <p className="text-sm text-slate-400">Select an option.</p>;
  if (!option.evaluation) return <p className="text-sm text-slate-300">{option.permissible ? "The engine ranks this staged strategy as permissible." : "The engine ranks this staged strategy below doing nothing."} It does not expose gate-by-gate figures for strategies.</p>;
  const gates = [...option.evaluation.riskGates].sort((a, b) => Number(b.status === "fail" && b.hard) - Number(a.status === "fail" && a.hard));
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {gates.map((g) => {
        const s = GATE_STYLE[g.status];
        const max = Math.max(Math.abs(g.observed ?? 0), Math.abs(g.threshold ?? 0)) || 1;
        const binding = g.hard && g.status === "fail";
        return (
          <li key={g.gateId} className={`rounded-xl border p-3 ${binding ? "border-rose-500/60 bg-rose-500/10" : "border-slate-800 bg-slate-950/40"}`} title={g.explanation}>
            <div className="flex items-center justify-between gap-2 text-sm font-semibold text-white">
              <span><span style={{ color: s.color }}>{s.icon}</span> {g.name}</span>
              <span className="text-[10px] uppercase text-slate-500">{binding ? "binding" : g.hard ? "hard limit" : "advisory"}</span>
            </div>
            {g.threshold !== null && g.observed !== null ? (
              <div className="mt-2 space-y-1 text-[11px] text-slate-400">
                {[["Observed", g.observed, s.color], ["Approved limit", g.threshold, "#94a3b8"]].map(([name, v, color]) => (
                  <div key={name as string} className="grid grid-cols-[5.5rem_1fr_6.5rem] items-center gap-2"><span>{name}</span><span className="h-1.5 rounded bg-slate-800"><span className="block h-1.5 rounded transition-all duration-500" style={{ width: `${(100 * Math.abs(v as number)) / max}%`, background: color as string }} /></span><span className="text-right tabular-nums text-slate-200">{byUnit(v as number, g.unit, currency)}</span></div>
                ))}
              </div>
            ) : <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{g.explanation}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export function Strategy({ option, support, currency, horizon }: { option: Option; support?: ProcessSupport; currency: string; horizon: number }) {
  const s = option.strategy!;
  const flex = support?.valueOfFlexibility?.strategy === s.strategyId ? support.valueOfFlexibility : null;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-white">{option.name} {option.permissible ? <span className="text-signal">· permissible</span> : <span className="text-rose-300">· not permissible</span>}</p>
      <div className="flex overflow-hidden rounded-xl">
        {s.stages.map((stage, i) => {
          const end = s.stages[i + 1]?.startMonth ?? horizon;
          return <div key={stage.order} className="min-w-24 p-2 text-[11px] font-semibold text-ink" style={{ flexGrow: Math.max(1, end - stage.startMonth), background: MODEL_COLOR[stage.acquisitionModel] }}>{MODEL_NAME[stage.acquisitionModel]}<span className="block font-normal">month {stage.startMonth}–{end}</span></div>;
        })}
      </div>
      <div className="grid gap-3 text-xs text-slate-300 md:grid-cols-2">
        {s.stages.filter((x) => x.advanceConditions.length || x.exitConditions.length).map((x) => (
          <div key={x.order} className="contents">
            <div className="rounded-xl border border-slate-800 p-3"><b className="text-signal">Advance when{x.reunderwriteAtMonth !== null && ` (re-underwrite in month ${x.reunderwriteAtMonth})`}</b><ul className="mt-1 list-disc pl-4">{x.advanceConditions.map((c) => <li key={c.description}>{c.description}</li>)}</ul></div>
            <div className="rounded-xl border border-slate-800 p-3"><b className="text-rose-300">Exit when</b><ul className="mt-1 list-disc pl-4">{x.exitConditions.length ? x.exitConditions.map((c) => <li key={c.description}>{c.description}</li>) : <li>No exit condition reported</li>}</ul></div>
          </div>
        ))}
      </div>
      {flex && (
        <dl className="grid grid-cols-3 gap-2 text-xs text-slate-400">
          {[["Strategy, expected NPV", flex.expectedNpvStrategy], ["Versus best permissible single contract", flex.valueVsBestPermissibleStatic], ["Versus best single contract, ignoring limits", flex.valueVsBestStatic]].map(([k, v]) => <div key={k as string} className="rounded-xl bg-slate-950/60 p-2"><dt>{k}</dt><dd className="text-base font-bold tabular-nums text-white">{money(v as number, currency)}</dd></div>)}
        </dl>
      )}
      <p className="text-xs text-slate-500">{s.explanation.replace(/\bRAAS\b/g, "RaaS")}</p>
      <p className="text-[11px] text-amber-300">The engine returns no monthly cash-flow series for staged strategies, so none is drawn. Only the switch month appears on the chart.</p>
    </div>
  );
}

export function Comparison({ base, next, currency }: { base: Underwriting; next: Underwriting; currency: string }) {
  const before = options(base.result);
  const after = options(next.result);
  const cell = (o?: Option) => { const m = o?.evaluation?.metrics ?? o?.strategy?.metrics; return o && m ? <><span className="tabular-nums">{money(m.npv.mean, currency)}</span> <span className={o.permissible ? "text-signal" : "text-rose-400"}>{o.permissible ? "✓" : "✕"}</span></> : "–"; };
  const refs = [...new Set([...before, ...after].map((o) => o.ref))];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs text-slate-300">
        <thead className="text-slate-500"><tr><th className="py-1 pr-3">Option</th><th className="pr-3">Original: NPV, permissible</th><th>Scenario: NPV, permissible</th></tr></thead>
        <tbody>{refs.map((r) => <tr key={r} className="border-t border-slate-800"><td className="py-1 pr-3">{(after.find((o) => o.ref === r) ?? before.find((o) => o.ref === r))!.name}</td><td className="pr-3">{cell(before.find((o) => o.ref === r))}</td><td>{cell(after.find((o) => o.ref === r))}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

const Fold = ({ title, children }: { title: string; children: React.ReactNode }) => <details className="border-t border-slate-800 py-2"><summary className="cursor-pointer text-sm font-semibold text-slate-200">{title}</summary><div className="mt-2 text-xs text-slate-300">{children}</div></details>;

export function Details({ underwriting, focus, currency, label }: { underwriting: Underwriting; focus?: Option; currency: string; label: (field: string) => string }) {
  const { result, support } = underwriting;
  const p = support?.processes[0];
  const ue = p?.unitEconomics.find((u) => u.ref === focus?.ref) ?? p?.unitEconomics[0];
  const unit = (v: number | null) => (v === null ? "–" : new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 3 }).format(v));
  return (
    <div>
      {ue && (
        <Fold title="Unit economics: manual versus automated">
          <div className="grid gap-3 md:grid-cols-2">
            <table><tbody><tr><th colSpan={2} className="text-left text-white">Today (manual)</th></tr>{[["Labour cost per shift", unit(ue.manual.labourCostPerShift)], ["Per paid labour hour", unit(ue.manual.costPerPaidLabourHour)], ["Per productive line hour", unit(ue.manual.costPerProductiveLineHour)], [`Labour per good unit (${ue.unitName})`, unit(ue.manual.costPerGoodUnit)], ["Monthly labour cost", unit(ue.manual.monthlyLabourCost)]].map(([k, v]) => <tr key={k}><td className="pr-4 text-slate-400">{k}</td><td className="text-right tabular-nums">{v}</td></tr>)}</tbody></table>
            <table><tbody><tr><th colSpan={2} className="text-left text-white">With the robot · {ue.name.split(" – ").at(-1)}</th></tr>{[["Paid labour hours left per month", ue.automated.remainingPaidLabourHoursPerMonth.toLocaleString("en-GB")], ["Operating cost per month", unit(ue.automated.operatingCostPerMonth)], ["Operating cost per good unit", unit(ue.automated.operatingCostPerGoodUnit)], ["All-in per month, incl. contract", unit(ue.automated.allInCostPerMonth)], ["All-in per good unit", unit(ue.automated.allInCostPerGoodUnit)]].map(([k, v]) => <tr key={k}><td className="pr-4 text-slate-400">{k}</td><td className="text-right tabular-nums">{v}</td></tr>)}</tbody></table>
          </div>
          <p className="mt-2 text-slate-500">{ue.basis}</p>
        </Fold>
      )}
      {p && (
        <Fold title="Order renewal, reliability and stress scenarios">
          <ul className="list-disc space-y-1 pl-4">{p.thresholds.crossovers?.map((c) => <li key={c.meaning}>{c.meaning}</li>)}{p.thresholds.perOption?.filter((o) => o.minRenewalProbabilityToBeatManual !== null).map((o) => <li key={o.ref}>{o.name}: beats staying manual in the base case if renewal is at least {percentage(o.minRenewalProbabilityToBeatManual!)}</li>)}</ul>
          <p className="mt-2 font-semibold text-white">If only part of the savings arrive (single contracts)</p>
          <ul>{p.reliability.map((r) => <li key={r.savingsRealised}>{percentage(r.savingsRealised)} realised: {r.approvedName}</li>)}</ul>
          <table className="mt-2 w-full"><thead className="text-left text-slate-500"><tr><th>Discounted NPV</th><th>Base</th><th>Downside</th><th>Early order loss</th></tr></thead><tbody>{p.scenarios.map((s) => <tr key={s.ref} className="border-t border-slate-800"><td className="py-0.5 pr-2">{s.name}</td><td className="tabular-nums">{money(s.npvBase, currency)}</td><td className="tabular-nums">{money(s.npvDownside, currency)}</td><td className="tabular-nums">{money(s.npvEarlyOrderLoss, currency)}</td></tr>)}</tbody></table>
        </Fold>
      )}
      <Fold title={`What the engine asks next (${result.dataRequests.length})`}><ul className="space-y-1">{result.dataRequests.map((d) => <li key={d.field}><b className={d.impact === "minor" ? "text-slate-300" : "text-amber-300"}>{label(d.field)}</b> <span className="text-slate-500">({d.impact})</span> {d.reason}</li>)}</ul></Fold>
      <Fold title={`Assumptions the engine applied (${result.assumptionsApplied.length})`}><ul className="space-y-1">{result.assumptionsApplied.map((a) => <li key={a.name}><b className="text-white">{a.name.split(".").at(-1)}</b> = {a.value}. {a.reason}</li>)}</ul></Fold>
      <Fold title="Limitations and warnings"><ul className="list-disc space-y-1 pl-4">{result.warnings.map((w) => <li key={w}>{w}</li>)}<li>Cash flows are pre-tax and incremental to continuing manually. They are not your company&rsquo;s cash balance.</li><li>low and high estimates are read as the absolute range.</li></ul></Fold>
    </div>
  );
}
