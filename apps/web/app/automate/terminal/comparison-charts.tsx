"use client";

import type { ProcessSupport } from "../../../src/finance/types";
import type { Option } from "../../../src/finance/view";
import { MODEL_COLOR, compact, money, months, niceTicks, percentage } from "./format";
import { useWidth } from "./use-size";
import { CHART } from "../../../src/design/chart";

const SCENARIOS = [
  { key: "npvBase", label: "Base case", color: CHART.scenarioBase },
  { key: "npvDownside", label: "Downside", color: CHART.scenarioDownside },
  { key: "npvEarlyOrderLoss", label: "Orders stop early", color: CHART.scenarioEarly },
] as const;

/** Discounted NPV of every option in three named futures, exactly as the engine reports them. */
export function ScenarioChart({ support, options, currency }: { support: ProcessSupport; options: Option[]; currency: string }) {
  const [ref, width] = useWidth();
  const rows = support.scenarios.map((s) => ({ ...s, label: options.find((o) => o.ref === s.ref)?.name ?? s.name }));
  if (!rows.length) return null;
  const all = rows.flatMap((r) => SCENARIOS.map((s) => r[s.key]));
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const left = width < 560 ? 70 : 110;
  const x = (v: number) => left + ((v - lo) / (hi - lo || 1)) * (width - left - 78);
  const BAR = 12;
  const GROUP = SCENARIOS.length * (BAR + 2) + 14;
  const height = rows.length * GROUP + 22;
  return (
    <div ref={ref} className="w-full min-w-0 overflow-hidden">
      <p className="mb-2 flex flex-wrap gap-4 text-xs text-fg-secondary">{SCENARIOS.map((s) => <span key={s.key}><span className="mr-1.5 inline-block size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}</p>
      <svg width={width} height={height} role="img" aria-label="Net present value by option and scenario">
        {niceTicks(lo, hi, width < 560 ? 3 : 6).map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={0} y2={height - 18} stroke={CHART.grid} /><text x={x(v)} y={height - 4} textAnchor="middle" className="fill-fg-muted text-[10px]">{compact(v, currency)}</text></g>)}
        {rows.map((r, i) => (
          <g key={r.ref} transform={`translate(0,${i * GROUP})`}>
            <text x="0" y={GROUP / 2 - 4} className="fill-fg text-[12px] font-semibold">{r.label}</text>
            {SCENARIOS.map((s, j) => {
              const v = r[s.key];
              return (
                <g key={s.key}>
                  <rect x={Math.min(x(0), x(v))} y={j * (BAR + 2) + 4} width={Math.max(1, Math.abs(x(v) - x(0)))} height={BAR} rx="3" fill={s.color} style={{ transition: "all .45s ease" }}><title>{`${r.label}, ${s.label}: ${money(v, currency)}`}</title></rect>
                  <text x={v >= 0 ? x(v) + 5 : x(0) + 5} y={j * (BAR + 2) + 13} className="fill-fg-secondary text-[10px] tabular-nums">{compact(v, currency)}</text>
                </g>
              );
            })}
          </g>
        ))}
        <line x1={x(0)} x2={x(0)} y1={0} y2={height - 18} stroke={CHART.ink} strokeWidth="1.5" />
      </svg>
    </div>
  );
}

/** Every option on one line each, run through the same simulated futures. */
export function OptionsTable({ options, approved, preferred, currency, onFocus }: { options: Option[]; approved?: string; preferred?: string; currency: string; onFocus: (ref: string) => void }) {
  const sorted = [...options].sort((a, b) => a.rank - b.rank);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-xs [&_td]:whitespace-nowrap [&_td:first-child]:whitespace-normal">
        <thead className="text-fg-muted"><tr>{["Option", "Permissible", "Expected NPV", "NPV p5", "P(loss)", "Regret", "Shortfall 95", "Peak cash", "Committed", "Payback p50"].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {sorted.map((o) => {
            const m = o.evaluation?.metrics ?? o.strategy?.metrics;
            const r = o.evaluation?.risk ?? o.strategy?.risk;
            return (
              <tr key={o.ref} className={`border-t border-line tabular-nums text-fg ${o.ref === approved ? "bg-accent-subtle" : ""}`}>
                <td className="py-2 pr-3"><button type="button" onClick={() => onFocus(o.ref)} className="text-left font-semibold text-fg underline-offset-2 hover:underline"><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: o.kind === "strategy" ? CHART.warning : MODEL_COLOR[o.model] }} />{o.name}</button>{o.ref === approved && <span className="ml-1 text-accent">★ recommended</span>}{o.ref === preferred && <span className="ml-1 text-fg-muted">highest value</span>}</td>
                <td className={`pr-3 font-semibold ${o.permissible ? "text-accent" : "text-critical"}`}>{o.permissible ? "✓ Yes" : "✕ No"}</td>
                <td className="pr-3 font-semibold">{m ? money(m.npv.mean, currency) : "–"}</td>
                <td className="pr-3">{m ? money(m.npv.p5, currency) : "–"}</td>
                <td className="pr-3">{r ? percentage(r.probabilityNegativeNpv) : "–"}</td>
                <td className="pr-3">{r ? percentage(r.probabilityOfRegret) : "–"}</td>
                <td className="pr-3">{r ? money(r.expectedShortfall95, currency) : "–"}</td>
                <td className="pr-3">{r ? money(r.peakCashExposure, currency) : "–"}</td>
                <td className="pr-3">{r ? money(r.committedCapital, currency) : "–"}</td>
                <td>{m ? months(m.paybackMonths.p50) : "–"}</td>
              </tr>
            );
          })}
          <tr className="border-t border-line text-fg-muted"><td className="py-2 pr-3">Continue manually</td><td className="pr-3">Always</td><td className="pr-3">{money(0, currency)}</td><td colSpan={7} className="!whitespace-normal">The baseline every figure is measured against.</td></tr>
        </tbody>
      </table>
    </div>
  );
}

/** Which limit each contract passes or breaks. */
export function GateMatrix({ options }: { options: Option[] }) {
  const singles = options.filter((o) => o.evaluation);
  const gates = [...new Map(singles.flatMap((o) => o.evaluation!.riskGates).map((g) => [g.gateId, g])).values()];
  const mark = { pass: ["✓", "bg-positive-subtle text-positive"], fail: ["✕", "bg-critical-subtle text-critical"], warn: ["!", "bg-warning-subtle text-warning"], not_evaluated: ["–", "bg-raised text-fg-muted"] } as const;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-xs">
        <thead><tr><th className="py-2 text-left font-medium text-fg-muted">Limit</th>{singles.map((o) => <th key={o.ref} className="px-1 text-center font-semibold text-fg">{o.name}</th>)}</tr></thead>
        <tbody>
          {gates.map((g) => (
            <tr key={g.gateId} className="border-t border-line">
              <td className="py-1.5 pr-3 text-fg-secondary">{g.name}{g.hard && <span className="ml-1 text-[10px] text-fg-muted">hard</span>}</td>
              {singles.map((o) => {
                const cell = o.evaluation!.riskGates.find((x) => x.gateId === g.gateId);
                const [icon, style] = mark[cell?.status ?? "not_evaluated"];
                return <td key={o.ref} className="px-1 text-center"><span title={cell?.explanation} className={`inline-block w-full max-w-16 rounded-md py-1 font-bold ${style}`}>{icon}</span></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Cost per good unit today and with each contract. */
export function UnitEconomics({ support, options, currency }: { support: ProcessSupport; options: Option[]; currency: string }) {
  const rows = support.unitEconomics;
  const first = rows[0];
  if (!first) return <p className="text-sm text-fg-muted">The engine reported no unit economics.</p>;
  const unit = (v: number | null) => (v === null ? "–" : new Intl.NumberFormat("en-GB", { style: "currency", currency, minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(v));
  const bars = [{ label: "Today (manual labour)", value: first.manual.costPerGoodUnit, manual: true }, ...rows.map((r) => ({ label: `${options.find((o) => o.ref === r.ref)?.name ?? r.name}, all-in`, value: r.automated.allInCostPerGoodUnit, manual: false }))];
  const max = Math.max(...bars.map((b) => b.value ?? 0)) || 1;
  const stats: [string, string, string][] = [
    ["Labour cost per shift", money(first.manual.labourCostPerShift, currency), "today"],
    ["Cost per productive line hour", first.manual.costPerProductiveLineHour === null ? "–" : money(first.manual.costPerProductiveLineHour, currency), "today"],
    ["Monthly labour cost", money(first.manual.monthlyLabourCost, currency), "today"],
    ["Operating cost per month", money(first.automated.operatingCostPerMonth, currency), "with robot, before contract"],
    ["Paid labour hours left per month", Math.round(first.automated.remainingPaidLabourHoursPerMonth).toLocaleString("en-GB"), "with robot"],
  ];
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs text-fg-muted">Cost per good {first.unitName.replace(/s$/, "")}</p>
        <ul className="space-y-2">
          {bars.map((b) => (
            <li key={b.label} className="grid grid-cols-[minmax(0,12rem)_1fr_5.5rem] items-center gap-3 text-xs">
              <span className="text-fg">{b.label}</span>
              <span className="h-5 rounded bg-raised"><span className="block h-5 rounded transition-all duration-500" style={{ width: `${(100 * (b.value ?? 0)) / max}%`, background: b.manual ? CHART.secondary : CHART.accent }} /></span>
              <span className="text-right text-sm font-bold tabular-nums text-fg">{unit(b.value)}</span>
            </li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {stats.map(([k, v, when]) => <div key={k} className="rounded-xl bg-sunken/60 p-3"><dt className="text-[11px] text-fg-muted">{k}</dt><dd className="text-lg font-bold tabular-nums text-fg">{v}</dd><dd className="text-[10px] text-fg-muted">{when}</dd></div>)}
      </dl>
      <p className="text-[11px] text-fg-muted">{first.basis}</p>
    </div>
  );
}

/** How much of the answer depends on orders continuing and savings arriving. */
export function Robustness({ support, options }: { support: ProcessSupport; options: Option[] }) {
  const t = support.thresholds;
  const name = (id: string | null, fallback: string) => (id ? (options.find((o) => o.ref === id)?.name ?? fallback) : "Continue manually");
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <p className="text-xs font-semibold text-fg">If only part of the savings arrive</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {support.reliability.map((r) => <div key={r.savingsRealised} className={`rounded-xl p-3 ${r.approved ? "bg-accent-subtle" : "bg-critical-subtle"}`}><p className="text-2xl font-bold text-fg">{percentage(r.savingsRealised)}</p><p className="text-[11px] text-fg-muted">of savings realised</p><p className={`mt-1 text-sm font-semibold ${r.approved ? "text-accent" : "text-critical"}`}>{name(r.approved, r.approvedName)}</p></div>)}
        </div>
        <p className="mt-1 text-[11px] text-fg-muted">Best permissible single contract at each level.</p>
      </div>
      <div>
        <p className="text-xs font-semibold text-fg">Order renewal thresholds{t.secureMonths !== undefined && ` · orders secured ${t.secureMonths} months`}</p>
        <ul className="mt-2 space-y-2 text-xs text-fg-secondary">
          {t.perOption?.map((o) => o.minRenewalProbabilityToBeatManual !== null && <li key={o.ref} className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-2"><span>{options.find((x) => x.ref === o.ref)?.name ?? o.name}</span><span className="relative h-3 rounded bg-raised"><span className="absolute inset-y-0 left-0 rounded bg-fg-muted" style={{ width: percentage(o.minRenewalProbabilityToBeatManual).replace(" ", "") }} />{t.renewalProbabilityUsed !== undefined && <span className="absolute -inset-y-1 w-0.5 bg-accent" style={{ left: `${t.renewalProbabilityUsed * 100}%` }} />}</span><span className="text-right tabular-nums">≥ {percentage(o.minRenewalProbabilityToBeatManual)}</span></li>)}
        </ul>
        {t.renewalProbabilityUsed !== undefined && <p className="mt-1 text-[11px] text-fg-muted">Bar: renewal chance needed to beat staying manual. Green line: your estimate of {percentage(t.renewalProbabilityUsed)}{t.renewalProbabilityIsDefault ? " (engine default)" : ""}.</p>}
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-fg-secondary">{t.crossovers?.map((c) => <li key={c.meaning}>{c.meaning}</li>)}</ul>
      </div>
    </div>
  );
}
