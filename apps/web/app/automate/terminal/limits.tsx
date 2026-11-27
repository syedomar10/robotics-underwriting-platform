"use client";

import { useState } from "react";
import { globalField } from "../../../src/discovery/fields";
import type { Fact, Profile } from "../../../src/discovery/profile";
import { formatValue } from "../../../src/discovery/fields";
import { coerce } from "../../../src/discovery/verify";

const LIMITS = ["finance.availableCapital", "finance.currentCash", "finance.minCashReserve", "finance.maxUpfrontSpend", "finance.monthlyOperatingBudget", "finance.maxDownsideLoss", "finance.maxCommitmentMonths", "finance.maxPaybackMonths", "finance.riskTolerance", "finance.horizonMonths", "finance.annualDiscountRate"];

/** Company limits are changed only here, deliberately. Scenario sliders can never touch them. */
export function ApprovedLimits({ profile, busy, onApprove }: { profile: Profile; busy: boolean; onApprove: (changes: Record<string, Fact["value"] | undefined>) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>();
  const [error, setError] = useState<string>();
  const submit = () => {
    const changes: Record<string, Fact["value"] | undefined> = {};
    for (const [key, raw] of Object.entries(draft ?? {})) {
      const value = raw.trim() === "" ? undefined : coerce(globalField(key)!, raw);
      if (raw.trim() !== "" && value === undefined) return setError(`${globalField(key)!.label}: not a valid value`);
      if (value !== profile.facts[key]?.value) changes[key] = value;
    }
    setError(undefined);
    setDraft(undefined);
    if (Object.keys(changes).length) onApprove(changes);
  };
  return (
    <section className="rounded-2xl border-2 border-slate-700 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400">🔒 Approved company limits</h3><p className="mt-1 text-xs text-slate-500">Scenarios are always tested against these. Changing them creates a new original assessment.</p></div>
        {draft ? (
          <div className="flex gap-2"><button type="button" disabled={busy} onClick={submit} className="rounded-lg bg-signal px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50">Approve and re-assess</button><button type="button" onClick={() => { setDraft(undefined); setError(undefined); }} className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-200">Cancel</button></div>
        ) : <button type="button" onClick={() => setDraft(Object.fromEntries(LIMITS.map((k) => [k, profile.facts[k] ? String(profile.facts[k]!.value) : ""])))} className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-semibold text-slate-200">Edit approved limits</button>}
      </div>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {LIMITS.map((key) => {
          const def = globalField(key)!;
          return (
            <div key={key}>
              <dt className="text-[11px] text-slate-500">{def.label}</dt>
              <dd className="tabular-nums text-white">
                {draft ? (def.options ? <select value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"><option value="">Not set</option>{def.options.map((o) => <option key={o}>{o}</option>)}</select> : <input value={draft[key]} placeholder="Not set" onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1" />)
                  : profile.facts[key] ? formatValue(key, profile.facts[key]!.value) : <span className="text-slate-500">Not set</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
