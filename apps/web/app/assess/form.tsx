"use client";

import type { HandoffParams } from "@robo/contracts";
import { useState } from "react";
import { demoAssessment } from "../../src/domain/demo";
import type { AssessmentOutcome } from "../../src/domain/pipeline";
import { Result } from "./result";

const process0 = demoAssessment.processes[0]!;
const fields = [
  ["demandLow", "Monthly demand – low", process0.monthlyDemand.low],
  ["demandMode", "Monthly demand – likely", process0.monthlyDemand.mode],
  ["demandHigh", "Monthly demand – high", process0.monthlyDemand.high],
  ["shiftsPerDay", "Shifts per day", process0.shiftsPerDay],
  ["operatorsPerShift", "Operators per shift", process0.operatorsPerShift],
  ["loadedLabourCostPerHour", "Loaded labour cost per hour (EUR)", process0.loadedLabourCostPerHour],
  ["itemWeightKg", "Item weight (kg)", process0.itemWeightKg],
  ["availableAreaM2", "Available area (m²)", process0.availableAreaM2],
  ["availableCapital", "Available capital (EUR)", demoAssessment.financialProfile.availableCapital],
  ["minCashReserve", "Minimum cash reserve (EUR)", demoAssessment.financialProfile.minCashReserve],
  ["currentCash", "Current cash (EUR)", demoAssessment.financialProfile.currentCash],
  ["monthlyOperatingBudget", "Monthly operating budget (EUR)", demoAssessment.financialProfile.monthlyOperatingBudget],
] as const;

export function AssessmentForm({ preselected }: { preselected?: HandoffParams }) {
  const [outcome, setOutcome] = useState<AssessmentOutcome>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const n = (name: (typeof fields)[number][0]) => Number(data.get(name));
    setBusy(true);
    setError(undefined);
    setOutcome(undefined);
    try {
      const response = await fetch("/api/assess", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...demoAssessment,
          preselected,
          financialProfile: { ...demoAssessment.financialProfile, availableCapital: n("availableCapital"), minCashReserve: n("minCashReserve"), currentCash: n("currentCash"), monthlyOperatingBudget: n("monthlyOperatingBudget") },
          processes: [{ ...process0, monthlyDemand: { low: n("demandLow"), mode: n("demandMode"), high: n("demandHigh") }, shiftsPerDay: n("shiftsPerDay"), operatorsPerShift: n("operatorsPerShift"), loadedLabourCostPerHour: n("loadedLabourCostPerHour"), itemWeightKg: n("itemWeightKg"), availableAreaM2: n("availableAreaM2") }],
        }),
      });
      const body = await response.json();
      if (!response.ok) setError([body.error.message, ...(body.error.details ?? [])].join(" · "));
      else setOutcome(body);
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="space-y-6">
      <h1 className="text-3xl font-bold">Assess: {process0.name}</h1>
      <p className="text-sm text-slate-600">Prefilled with a fictitious demo company.</p>
      {preselected && <p className="rounded bg-sky-100 p-3 text-sm">Assessing your marketplace selection: {preselected.solutionId}</p>}
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {fields.map(([name, label, value]) => (
          <label key={name} className="text-sm">
            {label}
            <input name={name} type="number" step="any" min="0" required defaultValue={value} className="mt-1 block w-full rounded border px-2 py-1" />
          </label>
        ))}
        <button disabled={busy} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50 sm:col-span-2">{busy ? "Assessing…" : "Run assessment"}</button>
      </form>
      {error && <p role="alert" className="rounded bg-red-100 p-3 text-sm">{error}</p>}
      {outcome && <Result outcome={outcome} />}
    </main>
  );
}
