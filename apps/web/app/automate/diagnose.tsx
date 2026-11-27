"use client";

import type { SolutionMatch } from "@robo/contracts";
import type { Profile } from "../../src/discovery/profile";
import { analyze, percent, type PrincipleStatus } from "../../src/domain/analysis";
import { filterPool, toRequirements, type Matching } from "../../src/domain/filtering";
import { compareInterventions, stepsToCompare } from "../../src/domain/interventions";
import { Badge, Button, Card, Eyebrow } from "./ui";
import { InterventionChart } from "./visuals";

const TONE: Record<PrincipleStatus, "good" | "warn" | "bad" | "mute"> = { passed: "good", action: "bad", open: "warn", blocked: "bad" };
const LABEL: Record<PrincipleStatus, string> = { passed: "Passed", action: "Act first", open: "Open question", blocked: "Blocked" };

interface Props { pool?: SolutionMatch[]; profile: Profile; focus?: string; setFocus: (id?: string) => void; busy: boolean; onNext: () => void; onBack: () => void }

export function Diagnose({ pool, profile, focus, setFocus, busy, onNext, onBack }: Props) {
  const a = analyze(profile, focus);
  const unit = String(profile.facts["line.unitName"]?.value ?? "units");
  const name = (id?: string) => a.steps.find((s) => s.id === id)?.name;
  const matchings: Record<string, Matching> = pool
    ? Object.fromEntries(stepsToCompare(a).map((id) => [id, filterPool(toRequirements(profile, a, id), pool, { stepIsOther: profile.steps.find((s) => s.id === id)?.facts.application?.value === "other" })]))
    : {};
  const interventions = compareInterventions({ profile, analysis: a, matchings });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">
          {!a.constraint ? "We cannot locate your bottleneck yet" : a.constraint.shortfall ? `“${name(a.constraint.stepId)}” is holding your line back` : a.requiredPerHour ? "Your line keeps pace with demand" : `“${name(a.constraint.stepId)}” is your slowest measured step`}
        </h1>
        <p className="mt-1 text-slate-600">
          {a.requiredPerHour ? `Demand requires ${a.requiredPerHour} ${unit}/h${a.peakPerHour && a.peakPerHour !== a.requiredPerHour ? ` (peak ${a.peakPerHour})` : ""}.` : "Add monthly demand and your shift pattern to see the required pace."}
          {a.constraint && !a.constraint.certain && " Provisional: not every step has a measured capacity."}
        </p>
      </div>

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
              <p className="text-sm text-slate-600">{s.capacityPerHour ? `${s.capacityPerHour} ${unit}/h` : "Capacity unknown"}</p>
              <div className="mt-2 h-2 rounded bg-slate-100">
                {s.load !== undefined && <div className={`h-2 rounded ${s.load > 1 ? "bg-rose-500" : s.load > 0.85 ? "bg-amber-400" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, s.load * 100)}%` }} />}
              </div>
              <p className="mt-1 text-xs">{s.load !== undefined ? `${percent(s.load)} load` : "Load unknown"}</p>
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
        <div className="mt-3"><InterventionChart interventions={interventions} required={a.requiredPerHour} peak={a.peakPerHour} unit={unit} /></div>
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
