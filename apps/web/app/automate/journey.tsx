"use client";

import type { HandoffParams, SolutionMatch } from "@robo/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEMOS } from "../../src/discovery/demos";
import { STEPS_QUESTION, nextQuestion, type Question } from "../../src/discovery/planner";
import { emptyProfile, Profile, type Fact } from "../../src/discovery/profile";
import type { Outcome } from "../../src/domain/pipeline";
import { stepForSolution } from "../../src/domain/preselection";
import type { RegisterItem } from "../../src/domain/register";
import { Decide } from "./decide";
import { Diagnose } from "./diagnose";
import { Discover, type Message } from "./discover";
import { FinanceIntake } from "./finance-intake";
import { Plan } from "./plan";
import { postJson } from "./ui";

const STAGES = ["Discover", "Diagnose", "Finance", "Decide", "Plan"] as const;
export type StageName = (typeof STAGES)[number];

export interface Session { profile: Profile; messages: Message[]; question: Question | null }
const GREETING: Message = { from: "advisor", text: STEPS_QUESTION.question };
const fresh = (): Session => ({ profile: emptyProfile(), messages: [GREETING], question: STEPS_QUESTION });
const STORE = "advisor-session-v1";

interface Props { preselected?: HandoffParams; selected?: { name: string; applications: string[] }; /** Id of a worked example to load and assess at once. */ example?: string }

export function Journey({ preselected, selected, example }: Props) {
  const router = useRouter();
  const ran = useRef(false);
  /** While the worked example is open, the visitor's own saved session is left untouched. */
  const viewingExample = useRef(false);
  const [session, setSession] = useState<Session>(fresh);
  const [stage, setStage] = useState<StageName>("Discover");
  const [chosenFocus, setFocus] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [pool, setPool] = useState<SolutionMatch[]>();
  const [change, setChange] = useState<string>();
  const focus = chosenFocus ?? (selected ? stepForSolution(session.profile, selected.applications) : undefined);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (saved && Profile.safeParse(saved.profile).success && Array.isArray(saved.messages)) setSession(saved);
    } catch {}
    setLoaded(true);
  }, []);
  useEffect(() => {
    fetch("/api/pool").then((r) => (r.ok ? r.json() : undefined)).then((b) => setPool(b?.matches)).catch(() => setPool(undefined));
  }, []);
  useEffect(() => {
    if (!loaded || viewingExample.current) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(session));
    } catch {}
  }, [session, loaded]);

  // The worked example: load the company, underwrite it and open the results.
  useEffect(() => {
    if (!loaded || !example || ran.current) return;
    const demo = DEMOS.find((d) => d.id === example);
    if (!demo) return;
    ran.current = true;
    viewingExample.current = true;
    const profile = structuredClone(demo.profile);
    const question = nextQuestion(profile);
    setSession({ profile, question, messages: [{ from: "advisor", text: `Loaded: ${demo.story}` }] });
    setFocus(undefined);
    setStage("Decide");
    void assess(profile).then((next) => {
      if (!next) setStage("Discover");
      router.replace("/automate", { scroll: false });
    });
    // Runs once per visit, when the saved session has been read.
  }, [loaded, example]);

  /** Any change to the facts invalidates the previous decision. */
  const update = (next: Session) => {
    if (JSON.stringify(next.profile) !== JSON.stringify(session.profile)) setOutcome(undefined);
    setSession(next);
  };
  const restart = (next: Session = fresh()) => {
    // A new company must not stay tied to an earlier marketplace selection.
    if (preselected) router.replace("/automate", { scroll: false });
    viewingExample.current = false;
    setSession(next);
    setOutcome(undefined);
    setFocus(undefined);
    setError(undefined);
    setStage("Discover");
  };

  async function assess(profile: Profile) {
    setBusy(true);
    setError(undefined);
    try {
      const next = await postJson<Outcome>("/api/recommend", { profile, focusStepId: focus, preselected });
      setOutcome(next);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The assessment failed");
    } finally {
      setBusy(false);
    }
  }

  async function decide() {
    setChange(undefined);
    if (await assess(session.profile)) {
      setStage("Decide");
      window.scrollTo({ top: 0 });
    }
  }

  /** Newly approved limits create a new original assessment. */
  async function approveLimits(changes: Record<string, Fact["value"] | undefined>) {
    const profile = structuredClone(session.profile);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete profile.facts[key];
      else profile.facts[key] = { value, origin: "edited" };
    }
    setSession({ ...session, profile });
    const before = outcome?.recommendation.decision;
    const next = await assess(profile);
    if (next) setChange(`Approved limits updated and re-assessed: the decision ${before === next.recommendation.decision ? `stays ${before}` : `moved from ${before} to ${next.recommendation.decision}`}.`);
  }

  /** New information from the register: apply it, re-run, and say what moved. */
  async function answer(item: RegisterItem, value: Fact["value"]) {
    if (!item.field) return;
    const profile = structuredClone(session.profile);
    const facts = item.field.stepId ? profile.steps.find((s) => s.id === item.field!.stepId)?.facts : profile.facts;
    if (!facts) return;
    facts[item.field.key] = { value, origin: "edited" };
    const before = outcome?.recommendation;
    setSession({ ...session, profile });
    const next = await assess(profile);
    if (next && before) {
      const after = next.recommendation;
      setChange(before.decision === after.decision ? `Reassessed with “${item.label}”: the decision stays ${after.decision}.` : `Reassessed with “${item.label}”: the decision moved from ${before.decision} to ${after.decision}.`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const reachable: Record<StageName, boolean> = { Discover: true, Diagnose: session.profile.steps.length > 0, Finance: session.profile.steps.length > 0, Decide: Boolean(outcome), Plan: Boolean(outcome) };

  return (
    <main className="space-y-6">
      <ol className="surface-glass-dense scroll-x flex gap-1 rounded-full p-1.5 print:hidden" aria-label="Progress">
        {STAGES.map((s, i) => (
          <li key={s} className="min-w-[7.5rem] flex-1">
            <button type="button" disabled={!reachable[s]} onClick={() => setStage(s)} aria-current={stage === s ? "step" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${stage === s ? "bg-accent-subtle text-fg shadow-[inset_0_0_0_1px_var(--accent-border)]" : "text-fg-secondary hover:bg-hover hover:text-fg"}`}>
              <span aria-hidden="true" className={`num grid size-6 shrink-0 place-items-center rounded-full font-mono text-[0.7rem] ${stage === s ? "bg-accent text-accent-contrast" : "border border-line-strong"}`}>{i + 1}</span>
              <span><span className="sr-only">{i + 1}. </span>{s}</span>
            </button>
          </li>
        ))}
      </ol>
      {preselected && <p className="callout tone-accent text-fg-secondary">Marketplace selection under test: <b>{selected?.name ?? preselected.solutionId}</b>. We check it against your process like any other.</p>}
      {error && <p role="alert" className="callout tone-critical"><span aria-hidden="true">! </span>{error}</p>}

      {stage === "Discover" && <Discover pool={pool} session={session} update={update} restart={restart} onNext={() => setStage("Diagnose")} />}
      {stage === "Diagnose" && <Diagnose pool={pool} profile={session.profile} focus={focus} setFocus={(id) => { setFocus(id); setOutcome(undefined); }} busy={busy} onNext={() => { setStage("Finance"); window.scrollTo({ top: 0 }); }} onBack={() => setStage("Discover")} />}
      {stage === "Finance" && <FinanceIntake profile={session.profile} outcome={outcome} busy={busy} onChange={(profile) => update({ ...session, profile })} onNext={decide} onBack={() => setStage("Diagnose")} />}
      {stage === "Decide" && !outcome && busy && <p className="animate-pulse py-24 text-center text-fg-secondary">Matching solutions and underwriting the company…</p>}
      {stage === "Decide" && outcome && <Decide outcome={outcome} request={{ profile: session.profile, focusStepId: focus, preselected }} change={change} busy={busy} onAnswer={answer} onApproveLimits={approveLimits} onCompleteProfile={() => { setStage("Finance"); window.scrollTo({ top: 0 }); }} onNext={() => setStage("Plan")} onBack={() => setStage("Discover")} />}
      {stage === "Plan" && outcome && <Plan outcome={outcome} selectedOfferId={preselected?.offerId} />}
    </main>
  );
}
