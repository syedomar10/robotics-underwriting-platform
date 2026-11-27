"use client";

import { useState } from "react";
import type { Commentary } from "../../src/ai/explain";
import type { Fact, Profile } from "../../src/discovery/profile";
import { rate } from "../../src/domain/demand";
import { MODEL_NAME } from "../../src/domain/labels";
import type { Outcome } from "../../src/domain/pipeline";
import { Terminal } from "./terminal";
import { Products } from "./products";
import { UncertaintyRegister, type Answer } from "./register";
import { Badge, Button, Card, Eyebrow, List, postJson } from "./ui";
import { DecisionLadder, GateStrip, InterventionChart } from "./visuals";

interface Props {
  outcome: Outcome;
  request: { profile: Profile; focusStepId?: string; preselected?: { solutionId: string; offerId?: string } };
  /** Set after an answer changed the assessment. */
  change?: string;
  busy: boolean;
  onAnswer: Answer;
  onApproveLimits: (changes: Record<string, Fact["value"] | undefined>) => void;
  onNext: () => void;
  onBack: () => void;
  onCompleteProfile: () => void;
}

export function Decide({ outcome, request, change, busy, onAnswer, onApproveLimits, onNext, onBack, onCompleteProfile }: Props) {
  const { recommendation: r, gates, analysis, interventions, register } = outcome;
  const unit = String(request.profile.facts["line.unitName"]?.value ?? "units");
  const asked = analysis.steps.find((s) => s.id === analysis.requestedStepId)?.name;
  const actual = analysis.steps.find((s) => s.id === analysis.constraint?.stepId);

  return (
    <div className="space-y-5">
      {change && <p role="status" className="rounded-lg border-2 border-ink bg-signal px-4 py-2 text-sm font-semibold">{change}</p>}
      <div className="space-y-4 rounded-2xl bg-ink p-5 text-white sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-white/60">{r.provisional && r.action ? "Provisional decision" : "Decision"}</p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{r.headline}</h1>
        </div>
        <DecisionLadder decision={r.decision} />
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-white/10 p-3"><dt className="text-white/60">You asked to automate</dt><dd className="font-semibold">{asked ?? "No specific step"}</dd></div>
          <div className="rounded-xl bg-white/10 p-3"><dt className="text-white/60">{analysis.constraint?.shortfall ? "What limits the line" : "Slowest step"}</dt><dd className="font-semibold">{actual ? `${actual.name}${actual.capacityPerHour ? ` · ${rate(actual.capacityPerHour)} ${unit}/h` : ""}${analysis.constraint?.certain ? "" : " (provisional)"}` : "Not yet known"}</dd></div>
          <div className="rounded-xl bg-white/10 p-3"><dt className="text-white/60">{r.action ? "Solution and acquisition model" : "Capital to commit now"}</dt><dd className="font-semibold">{r.action ? `${r.action.solution}, ${r.action.acquisition ? MODEL_NAME[r.action.acquisition.model] : "model not determined"}` : "None"}</dd></div>
        </dl>
      </div>
      {r.provisional && <p className="rounded-lg border border-amber-400 bg-amber-100 px-4 py-3 text-sm font-semibold">The finance engine is still a placeholder. Every financial figure and verdict below is illustrative. Do not commit capital on it.</p>}

      <GateStrip gates={gates} />

      {/* Wider than the page column: the terminal is the centrepiece. */}
      <div className="relative left-1/2 w-[min(96vw,90rem)] -translate-x-1/2">
        <Terminal outcome={outcome} profile={request.profile} busy={busy} selectedOfferId={request.preselected?.offerId} onApproveLimits={onApproveLimits} onCompleteProfile={onCompleteProfile} />
      </div>

      <Card>
        <Eyebrow>Counterfactuals · what each intervention does to the line</Eyebrow>
        <div className="mt-3"><InterventionChart interventions={interventions} scenarios={analysis.scenarios} unit={unit} recommended={outcome.recommendedInterventionId} /></div>
      </Card>

      <UncertaintyRegister register={register} profile={request.profile} onAnswer={onAnswer} busy={busy} />

      <Products outcome={outcome} selectedOfferId={request.preselected?.offerId} />

      <div className="grid gap-5 lg:grid-cols-2">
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
      </div>

      <AiCommentary key={outcome.request?.requestId ?? r.headline} request={request} />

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
