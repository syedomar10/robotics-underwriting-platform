"use client";

import type { HandoffParams } from "@robo/contracts";
import { useEffect, useState } from "react";
import { STEPS_QUESTION, type Question } from "../../src/discovery/planner";
import { emptyProfile, Profile } from "../../src/discovery/profile";
import type { Outcome } from "../../src/domain/pipeline";
import { stepForSolution } from "../../src/domain/preselection";
import { Decide } from "./decide";
import { Diagnose } from "./diagnose";
import { Discover, type Message } from "./discover";
import { Plan } from "./plan";
import { postJson } from "./ui";

const STAGES = ["Discover", "Diagnose", "Decide", "Plan"] as const;
export type StageName = (typeof STAGES)[number];

export interface Session { profile: Profile; messages: Message[]; question: Question | null }
const GREETING: Message = { from: "advisor", text: STEPS_QUESTION.question };
const fresh = (): Session => ({ profile: emptyProfile(), messages: [GREETING], question: STEPS_QUESTION });
const STORE = "advisor-session-v1";

interface Props { preselected?: HandoffParams; selected?: { name: string; applications: string[] } }

export function Journey({ preselected, selected }: Props) {
  const [session, setSession] = useState<Session>(fresh);
  const [stage, setStage] = useState<StageName>("Discover");
  const [chosenFocus, setFocus] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const focus = chosenFocus ?? (selected ? stepForSolution(session.profile, selected.applications) : undefined);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (saved && Profile.safeParse(saved.profile).success && Array.isArray(saved.messages)) setSession(saved);
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(session));
    } catch {}
  }, [session, loaded]);

  /** Any change to the facts invalidates the previous decision. */
  const update = (next: Session) => {
    if (JSON.stringify(next.profile) !== JSON.stringify(session.profile)) setOutcome(undefined);
    setSession(next);
  };
  const restart = (next: Session = fresh()) => {
    setSession(next);
    setOutcome(undefined);
    setFocus(undefined);
    setError(undefined);
    setStage("Discover");
  };

  async function decide() {
    setBusy(true);
    setError(undefined);
    try {
      setOutcome(await postJson<Outcome>("/api/recommend", { profile: session.profile, focusStepId: focus, preselected }));
      setStage("Decide");
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The assessment failed");
    } finally {
      setBusy(false);
    }
  }

  const reachable: Record<StageName, boolean> = { Discover: true, Diagnose: session.profile.steps.length > 0, Decide: Boolean(outcome), Plan: Boolean(outcome) };

  return (
    <main className="space-y-6">
      <ol className="flex gap-2 overflow-x-auto print:hidden" aria-label="Progress">
        {STAGES.map((s, i) => (
          <li key={s} className="flex-1">
            <button type="button" disabled={!reachable[s]} onClick={() => setStage(s)} aria-current={stage === s ? "step" : undefined}
              className={`w-full border-t-4 pt-2 text-left text-sm font-semibold disabled:opacity-35 ${stage === s ? "border-ink" : "border-slate-300 text-slate-500"}`}>
              {i + 1}. {s}
            </button>
          </li>
        ))}
      </ol>
      {preselected && <p className="rounded-lg bg-sky-100 px-4 py-2 text-sm">Marketplace selection under test: <b>{selected?.name ?? preselected.solutionId}</b>. We check it against your process like any other.</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-100 px-4 py-2 text-sm">{error}</p>}

      {stage === "Discover" && <Discover session={session} update={update} restart={restart} onNext={() => setStage("Diagnose")} />}
      {stage === "Diagnose" && <Diagnose profile={session.profile} focus={focus} setFocus={(id) => { setFocus(id); setOutcome(undefined); }} busy={busy} onNext={decide} onBack={() => setStage("Discover")} />}
      {stage === "Decide" && outcome && <Decide outcome={outcome} request={{ profile: session.profile, focusStepId: focus, preselected }} onNext={() => setStage("Plan")} onBack={() => setStage("Discover")} />}
      {stage === "Plan" && outcome && <Plan outcome={outcome} />}
    </main>
  );
}
