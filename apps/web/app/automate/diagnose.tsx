"use client";

import type { SolutionMatch } from "@robo/contracts";
import type { Profile } from "../../src/discovery/profile";
import { analyze, percent, type PrincipleStatus } from "../../src/domain/analysis";
import { PLANNING_LEAD_MONTHS, assessCapacity, meets, missingDemand, rate } from "../../src/domain/demand";
import { filterPool, toRequirements, type Matching } from "../../src/domain/filtering";
import { compareInterventions, stepsToCompare } from "../../src/domain/interventions";
import { Badge, Button, Card, Eyebrow } from "./ui";
import { InterventionChart } from "./visuals";

const TONE: Record<PrincipleStatus, "good" | "warn" | "bad" | "mute"> = { passed: "good", action: "bad", open: "warn", blocked: "bad" };
const LABEL: Record<PrincipleStatus, string> = { passed: "Passed", action: "Act first", open: "Open question", blocked: "Blocked" };

const BAR = { short_now: "bg-rose-500", short_peak: "bg-rose-500", short_future: "bg-amber-400", covered: "bg-emerald-500", unverified: "bg-slate-400", unknown: "bg-slate-300" } as const;

interface Props { pool?: SolutionMatch[]; profile: Profile; focus?: string; setFocus: (id?: string) => void; busy: boolean; onNext: () => void; onBack: () => void }

export function Diagnose({ pool, profile, focus, setFocus, busy, onNext, onBack }: Props) {
  const a = analyze(profile, focus);
  const unit = String(profile.facts["line.unitName"]?.value ?? "units");
  const name = (id?: string) => a.steps.find((s) => s.id === id)?.name;
  const matchings: Record<string, Matching> = pool
    ? Object.fromEntries(stepsToCompare(a).map((id) => [id, filterPool(toRequirements(profile, a, id), pool, { stepIsOther: profile.steps.find((s) => s.id === id)?.facts.application?.value === "other" })]))
    : {};
  const interventions = compareInterventions({ profile, analysis: a, matchings });

  const limit = a.steps.find((s) => s.id === a.constraint?.stepId);
  const from = a.outlook.shortFromMonth;
  const headline = {
    short_now: `“${limit?.name}” is holding your line back`,
    short_peak: `“${limit?.name}” cannot meet your peak demand`,
    short_future: `Your line copes today; “${limit?.name}” falls short from about month ${from}`,
    covered: "Your line covers typical, peak and projected demand",
    unverified: "Typical demand is met, but that does not yet show your line keeps pace",
    unknown: limit ? `“${limit.name}” is your slowest measured step` : "We cannot locate your bottleneck yet",
  }[a.outlook.status];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">{headline}</h1>
        <p className="mt-1 text-slate-600">
          {a.requiredPerHour ? `A typical month needs ${rate(a.requiredPerHour)} ${unit}/h${a.peakPerHour !== undefined ? `, a peak month ${rate(a.peakPerHour)}` : ""}.` : "Add monthly demand and your shift pattern to see the required pace."}
          {a.requiredPerHour && missingDemand(a.demand).length > 0 && ` Not given: ${missingDemand(a.demand).join(" and ")}.`}
          {a.constraint && !a.constraint.certain && " Provisional: not every step has a measured capacity."}
        </p>
      </div>

      {limit?.capacityPerHour !== undefined && a.scenarios.length > 0 && (
        <Card>
          <Eyebrow>Headroom at “{limit.name}” · {rate(limit.capacityPerHour)} {unit}/h</Eyebrow>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500 [&_th]:pr-3"><tr><th className="py-1">Demand scenario</th><th>Needs</th><th>Load</th><th>Headroom</th><th>Status</th></tr></thead>
              <tbody>
                {a.scenarios.map((s) => {
                  const ok = meets(limit.capacityPerHour!, s.requiredPerHour);
                  const room = limit.capacityPerHour! - s.requiredPerHour;
                  return (
                    <tr key={s.id} className="border-t border-slate-100 [&_td]:pr-3">
                      <td className="py-1 font-medium">{s.label}</td><td>{rate(s.requiredPerHour)} {unit}/h</td><td>{percent(s.requiredPerHour / limit.capacityPerHour!)}</td>
                      <td>{room >= 0 ? "+" : "−"}{rate(Math.abs(room))} {unit}/h</td>
                      <td><Badge tone={ok ? "good" : "bad"}>{ok ? "✓ Covered" : "✕ Short"}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-slate-700">
            {a.outlook.status === "short_future" && `Headroom runs out in about month ${from}. Our default planning lead is ${PLANNING_LEAD_MONTHS} months.`}
            {a.demand.growth === undefined && (a.outlook.breakEvenGrowth !== undefined
              ? `Growth not given. Headroom is used up within ${a.demand.horizonMonths} months if demand grows more than ${(Math.floor(a.outlook.breakEvenGrowth * 1000) / 10).toFixed(1)} % a year.`
              : "Growth not given, so no future scenario is shown.")}
            {a.demand.growth !== undefined && !a.demand.horizonMonths && "Add a planning horizon to see projected demand."}
          </p>
        </Card>
      )}

      {a.challenge && (
        <div className="rounded-2xl border-2 border-ink bg-signal p-5">
          <h2 className="text-lg font-bold">{a.challenge.title}</h2>
          {a.challenge.reasons.map((r) => <p key={r} className="text-sm">{r}</p>)}
          {a.requestedStepId && (
            <Button variant="ghost" className="mt-3" onClick={() => setFocus(a.focusStepId === a.requestedStepId ? undefined : a.requestedStepId)}>
              {a.focusStepId === a.requestedStepId ? `Back to our recommendation: ${name(a.recommendedStepId)}` : `Test my choice anyway: ${name(a.requestedStepId)}`}
            </Button>
          )}
        </div>
      )}

      <Card>
        <Eyebrow>Constraint map · select a step to evaluate it</Eyebrow>
        <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
          {a.steps.map((s, i) => (
            <button type="button" key={s.id} onClick={() => setFocus(s.id)} aria-pressed={a.focusStepId === s.id}
              className={`min-w-44 flex-1 rounded-xl border-2 p-3 text-left ${a.focusStepId === s.id ? "border-ink" : "border-slate-200"}`}>
              <span className="text-xs text-slate-400">Step {i + 1}</span>
              <p className="font-semibold">{s.name}</p>
              <p className="text-sm text-slate-600">{s.capacityPerHour ? `${rate(s.capacityPerHour)} ${unit}/h` : "Capacity unknown"}</p>
              <div className="mt-2 h-2 rounded bg-slate-100">
                {s.load !== undefined && <div className={`h-2 rounded ${BAR[assessCapacity(s.capacityPerHour, a.demand).status]}`} style={{ width: `${Math.min(100, (s.peakLoad ?? s.load) * 100)}%` }} />}
              </div>
              <p className="mt-1 text-xs">{s.load !== undefined ? `Load ${percent(s.load)} typical${s.peakLoad !== undefined ? ` · ${percent(s.peakLoad)} peak` : ""}${s.futureLoad !== undefined ? ` · ${percent(s.futureLoad)} projected` : ""}` : "Load unknown"}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {a.constraint?.stepId === s.id && <Badge tone="bad">{a.constraint.shortfall ? "Constraint" : "Slowest"}</Badge>}
                {a.requestedStepId === s.id && <Badge>Your choice</Badge>}
              </div>
            </button>
          ))}
        </div>
        {a.steps.find((s) => s.id === a.focusStepId)?.assumptions.map((x) => <p key={x} className="mt-2 text-xs text-amber-700">Assumption: {x}.</p>)}
      </Card>

      {a.validation && (
        <div className="rounded-2xl border-2 border-emerald-700 bg-emerald-50 p-5">
          <h2 className="text-lg font-bold">✓ {a.validation.title}</h2>
          {a.validation.reasons.map((x) => <p key={x} className="text-sm">{x}</p>)}
        </div>
      )}

      <Card>
        <Eyebrow>Counterfactuals · what each intervention would do to the line</Eyebrow>
        {!pool && <p className="mt-2 text-sm text-amber-800">Marketplace not loaded: robot options are not shown yet.</p>}
        <div className="mt-3"><InterventionChart interventions={interventions} scenarios={a.scenarios} unit={unit} /></div>
      </Card>

      <Card>
        <Eyebrow>Five-step test of “{name(a.focusStepId)}”</Eyebrow>
        <ol className="mt-3 divide-y divide-slate-100">
          {a.principles.map((p) => (
            <li key={p.number} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr_auto] sm:gap-4">
              <b>{p.number}. {p.title}</b>
              <div className="text-sm"><p>{p.finding}</p>{p.ask && p.status !== "passed" && <p className="text-slate-500">→ {p.ask}</p>}</div>
              <div><Badge tone={TONE[p.status]}>{LABEL[p.status]}</Badge></div>
            </li>
          ))}
        </ol>
      </Card>

      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>← Add or correct facts</Button>
        <Button onClick={onNext} disabled={busy}>{busy ? "Matching and underwriting…" : "Match solutions and decide →"}</Button>
      </div>
    </div>
  );
}
