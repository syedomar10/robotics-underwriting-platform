"use client";

import type { Variables } from "../../../src/finance/scenario";

type Key = keyof Variables;
interface Control { key: Key; label: string; help: string; min: number; max: number; step: number; unit: string; scale?: number }

function controls(base: Variables, currency: string): { group: string; note?: string; items: Control[] }[] {
  const c = (key: Key, label: string, help: string, min: number, max: number, step: number, unit: string, scale = 1): Control => ({ key, label, help, min, max, step, unit, scale });
  const money = (v: number) => Math.max(1000, Math.round(v));
  return [
    { group: "Operating time", items: [
      c("shiftsPerDay", "Shifts per day", "Scheduled shifts", 1, 3, 1, ""),
      c("hoursPerShift", "Hours per shift", "Scheduled hours in one shift", 4, 12, 0.5, "h"),
      c("daysPerMonth", "Operating days per month", "Average days the line runs", 5, 30.5, 1 / 12, "days"),
    ] },
    { group: "Demand and orders", items: [
      c("monthlyDemand", "Monthly demand", "Typical month. More hours alone sell nothing extra", Math.round(base.monthlyDemand * 0.3), Math.round(base.monthlyDemand * 1.7), Math.max(1, Math.round(base.monthlyDemand / 200)), "units"),
      c("demandGrowth", "Demand growth per year", "Expected yearly change", -30, 30, 0.5, "%", 100),
      c("securedMonths", "Orders secured for", "Months contractually secured", 0, 60, 1, "mo"),
      c("renewalProbability", "Chance orders renew", "After the secured period", 0, 100, 1, "%", 100),
    ] },
    { group: "Labour and savings", items: [
      c("labourCost", "Loaded labour cost", "Per operator hour", Math.round(base.labourCost * 0.5), Math.round(base.labourCost * 1.8), 0.5, `${currency}/h`),
      c("operators", "Operators per shift", "At the evaluated step", 0, Math.max(6, base.operators * 2), 0.5, ""),
      c("cashShare", "Savings that are real cash", "0 % means capacity only", 0, 100, 5, "%", 100),
      c("downtime", "Extra unplanned downtime", "Beyond what the estimate assumes", 0, 60, 1, "%", 100),
    ] },
    { group: "Robot and rollout", items: [
      c("utilisation", "Robot utilisation", "Derived from demand unless you set it", 0, 100, 1, "%", 100),
      c("integrationCost", "Your integration costs", "One-time, outside the supplier offer", 0, money(Math.max(50000, base.integrationCost * 3)), 500, currency),
      c("goLive", "Months to go-live", "From signature", 0, 18, 0.1, "mo"),
      c("ramp", "Ramp-up", "Months to full performance", 0, 12, 0.1, "mo"),
    ] },
    { group: "Hypothetical offer", note: "Not a supplier quote. The engine re-checks every gate.", items: [
      c("feeChange", "Recurring supplier fees", "Change to monthly and usage fees", -50, 50, 1, "%", 100),
      c("setupChange", "Supplier set-up charges", "Change to integration, installation, training", -100, 50, 5, "%", 100),
    ] },
  ];
}

interface Props { base: Variables; vars: Variables; shownUtilisation: number; currency: string; onChange: (next: Variables) => void }

export function ScenarioControls({ base, vars, shownUtilisation, currency, onChange }: Props) {
  const set = (key: Key, value: number | null) => onChange({ ...vars, [key]: value });
  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-400">Operating hours per day: <b className="text-white tabular-nums">{Math.round(vars.shiftsPerDay * vars.hoursPerShift * 10) / 10}</b>{vars.shiftsPerDay * vars.hoursPerShift > 24 && <span className="text-rose-300"> exceeds 24 h</span>}</p>
      {controls(base, currency).map((g, i) => (
        <details key={g.group} open={i < 3} className="border-t border-slate-800 pt-2">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-widest text-slate-400">{g.group}</summary>
          {g.note && <p className="mt-1 text-[11px] text-amber-300">{g.note}</p>}
          <div className="space-y-3 py-2">
            {g.items.map((c) => {
              const raw = c.key === "utilisation" && vars.utilisation === base.utilisation ? shownUtilisation : vars[c.key];
              const factor = c.scale ?? 1;
              const value = raw === null ? null : Math.round(raw * factor * 100) / 100;
              const changed = vars[c.key] !== base[c.key];
              const was = base[c.key] === null ? "unknown" : `${Math.round((base[c.key] as number) * factor * 100) / 100} ${c.unit}`;
              const commit = (n: number) => {
                const clamped = Math.min(c.max, Math.max(c.min, n));
                // Returning to the original value restores it exactly, so no phantom change remains.
                const original = base[c.key];
                set(c.key, original !== null && Math.abs(clamped - original * factor) < c.step / 2 ? original : clamped / factor);
              };
              return (
                <div key={c.key}>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor={`v-${c.key}`} className="text-xs text-slate-200" title={c.help}>{changed && <span className="mr-1 inline-block size-1.5 rounded-full bg-signal align-middle" />}{c.label}</label>
                    <span className="flex items-baseline gap-1">
                      <input id={`v-${c.key}`} type="number" value={value ?? ""} placeholder="?" step="any" onChange={(e) => e.target.value !== "" && Number.isFinite(Number(e.target.value)) && commit(Number(e.target.value))}
                        className={`w-24 rounded-md border bg-slate-950 px-2 py-0.5 text-right text-sm tabular-nums text-white ${changed ? "border-signal" : "border-slate-700"}`} />
                      <span className="w-10 text-[11px] text-slate-500">{c.unit}</span>
                    </span>
                  </div>
                  <input type="range" aria-label={c.label} min={c.min} max={c.max} step={c.step} value={value ?? c.min} onChange={(e) => commit(Number(e.target.value))} className="w-full accent-[#c6f432]" />
                  <p className="text-[10px] text-slate-500">{value === null ? "Unknown: the engine applies its own default until you move this" : changed ? `Original: ${was}` : c.help}</p>
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}
