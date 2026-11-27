"use client";

import type { SolutionMatch } from "@robo/contracts";
import { useEffect, useRef, useState } from "react";
import { DEMOS } from "../../src/discovery/demos";
import { GLOBAL_FIELDS, STEP_FIELDS, formatValue, globalField, stepField, type FieldDef } from "../../src/discovery/fields";
import { coverage, nextQuestion, skipKey } from "../../src/discovery/planner";
import type { Fact, Profile } from "../../src/discovery/profile";
import type { Captured, TurnResult } from "../../src/discovery/turn";
import { coerce } from "../../src/discovery/verify";
import type { Session } from "./journey";
import { Badge, Button, Card, Eyebrow, postJson, pretty } from "./ui";

export interface Message { from: "advisor" | "you"; text: string; captured?: Captured[]; suggestions?: Captured[]; notice?: string }

interface Props { pool?: SolutionMatch[]; session: Session; update: (s: Session) => void; restart: (s?: Session) => void; onNext: () => void }

export function Discover({ pool, session, update, restart, onNext }: Props) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [ai, setAi] = useState<string | null>();
  const log = useRef<HTMLDivElement>(null);
  const { profile, messages, question } = session;

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((h) => setAi(h.ai)).catch(() => setAi(null));
  }, []);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(undefined);
    setDraft("");
    const withMine: Message[] = [...messages, { from: "you", text: message }];
    update({ ...session, messages: withMine });
    try {
      const turn = await postJson<TurnResult>("/api/discovery", { profile, message, asked: question ?? undefined });
      const reply = [turn.reply, turn.next?.question ?? "Nothing left that I can ask would change the decision. Run the diagnosis."].filter(Boolean).join("\n\n");
      update({ profile: turn.profile, question: turn.next, messages: [...withMine, { from: "advisor", text: reply, captured: turn.captured, suggestions: turn.suggestions, notice: turn.notice }] });
    } catch (e) {
      update({ ...session, messages });
      setDraft(message);
      setError(e instanceof Error ? e.message : "Message failed");
    } finally {
      setBusy(false);
    }
  }

  /** Edits and confirmations come straight from the customer, so they apply directly. */
  function change(mutate: (p: Profile) => void, transcript = messages) {
    const next = structuredClone(profile);
    mutate(next);
    const q = nextQuestion(next, pool);
    const changed = q?.question !== question?.question;
    update({ profile: next, question: q, messages: changed && q ? [...transcript, { from: "advisor", text: q.question }] : transcript });
  }

  function resolve(messageIndex: number, item: Captured, accept: boolean) {
    const transcript = messages.map((m, i) => (i === messageIndex ? { ...m, suggestions: m.suggestions?.filter((s) => s !== item) } : m));
    change((p) => {
      const target = item.stepId ? p.steps.find((s) => s.id === item.stepId)?.facts : p.facts;
      if (accept && target) target[item.key] = { value: item.value, origin: "confirmed", quote: item.quote };
    }, transcript);
  }

  const quick = question?.options ?? ((question && (question.stepId ? stepField(question.key) : globalField(question.key)))?.type === "bool" ? ["yes", "no"] : undefined);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500">Try an example (fictitious):</span>
          {DEMOS.map((d) => (
            <Button key={d.id} variant="ghost" title={d.story} className={d.id === "schweinfurt" ? "!border-ink !bg-signal font-bold" : ""} onClick={() => {
              const p = structuredClone(d.profile);
              const q = nextQuestion(p, pool);
              restart({ profile: p, question: q, messages: [{ from: "advisor", text: `Loaded example: ${d.story} Review the facts, add your own, or run the diagnosis.` }, ...(q ? [{ from: "advisor" as const, text: q.question }] : [])] });
            }}>{d.title}</Button>
          ))}
          <Button variant="ghost" onClick={() => restart()}>Start over</Button>
        </div>

        <Card className="flex h-[34rem] flex-col !p-0">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <Eyebrow>Discovery</Eyebrow>
            {ai !== undefined && <Badge tone={ai ? "good" : "warn"}>{ai ? `AI: ${ai}` : "No AI model: basic mode"}</Badge>}
          </div>
          <div ref={log} className="flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={m.from === "you" ? "ml-10 text-right" : "mr-10"}>
                <p className={`inline-block whitespace-pre-line rounded-2xl px-4 py-2 text-left text-sm ${m.from === "you" ? "bg-ink text-white" : "bg-slate-100"}`}>{m.text}</p>
                {m.captured && m.captured.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">{m.captured.map((c, n) => <span key={n} title={`From your words: “${c.quote}”`}><Badge tone="good">✓ {c.stepName ? `${c.stepName} · ` : ""}{c.label}: {formatValue(c.key, c.value)}</Badge></span>)}</div>
                )}
                {m.suggestions?.map((s, n) => (
                  <div key={n} className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm">
                    <span>I inferred <b>{s.stepName ? `${s.stepName} · ` : ""}{s.label} = {formatValue(s.key, s.value)}</b> from “{s.quote}”. Correct?</span>
                    <Button variant="ghost" onClick={() => resolve(i, s, true)}>Confirm</Button>
                    <Button variant="ghost" onClick={() => resolve(i, s, false)}>Discard</Button>
                  </div>
                ))}
                {m.notice && <p className="mt-1 text-xs text-amber-700">{m.notice}</p>}
              </div>
            ))}
            {busy && <p className="text-sm text-slate-400">Reading your answer…</p>}
          </div>
          <form className="space-y-2 border-t border-slate-100 p-4" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
            {question && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {question.impact && <Badge tone={question.impact === "blocking" ? "bad" : "warn"}>{question.impact === "blocking" ? "Blocks the decision" : "Could change the decision"}</Badge>}
                <span>Why we ask: {question.why}</span>
                {quick?.map((o) => <Button key={o} variant="ghost" disabled={busy} onClick={() => void send(o)}>{pretty(o)}</Button>)}
                <Button variant="ghost" disabled={busy} onClick={() => void send("I don't know")}>I don&rsquo;t know</Button>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <div className="flex gap-2">
              <textarea aria-label="Your answer" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={4000} rows={3}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(draft); } }}
                placeholder="e.g. We fill sauce jars, pack them by hand into cases and stack them on pallets. Packing can't keep up…"
                className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <Button type="submit" disabled={busy || !draft.trim()}>Send</Button>
            </div>
            <p className="text-xs text-slate-400">With AI connected, your messages are processed by an external model provider. Leave out personal names.</p>
          </form>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <Eyebrow>Evidence collected</Eyebrow>
          <div className="mt-3 space-y-2">
            {coverage(profile).map((c) => (
              <div key={c.label} className="text-sm">
                <div className="flex justify-between"><span>{c.label}</span><span className="text-slate-500">{c.known}/{c.total}</span></div>
                <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-ink transition-all" style={{ width: `${(100 * c.known) / Math.max(1, c.total)}%` }} /></div>
              </div>
            ))}
          </div>
          <Button className="mt-4 w-full" disabled={profile.steps.length === 0} onClick={onNext}>Diagnose my workflow →</Button>
        </Card>
        <Card>
          <Eyebrow>What we understand</Eyebrow>
          {profile.steps.length === 0 && Object.keys(profile.facts).length === 0 && <p className="mt-2 text-sm text-slate-500">Nothing yet. Unknown stays unknown: we never fill gaps with guesses.</p>}
          {profile.steps.map((step, i) => (
            <div key={step.id} className="mt-3 rounded-lg bg-slate-50 p-3">
              <div className="flex justify-between text-sm font-semibold">
                <span>{i + 1}. {step.name}</span>
                <span className="flex gap-2 text-xs text-slate-400">
                  {i > 0 && <button type="button" title="Move earlier" onClick={() => change((p) => { [p.steps[i - 1], p.steps[i]] = [p.steps[i]!, p.steps[i - 1]!]; })}>↑</button>}
                  <button type="button" title="Remove step" onClick={() => change((p) => { p.steps.splice(i, 1); })}>Remove</button>
                </span>
              </div>
              <Facts facts={step.facts} defs={STEP_FIELDS} set={(key, fact) => change((p) => { const f = p.steps[i]!.facts; if (fact) f[key] = fact; else delete f[key]; p.skipped = p.skipped.filter((s) => s !== skipKey(key, step.id)); })} />
            </div>
          ))}
          <div className="mt-3">
            <Facts facts={profile.facts} defs={GLOBAL_FIELDS} set={(key, fact) => change((p) => { if (fact) p.facts[key] = fact; else delete p.facts[key]; p.skipped = p.skipped.filter((s) => s !== skipKey(key)); })} />
          </div>
        </Card>
      </div>
    </div>
  );
}

const ORIGIN: Record<Fact["origin"], string> = { stated: "from your words", answered: "your answer", confirmed: "you confirmed", edited: "you edited", demo: "example data" };

function Facts({ facts, defs, set }: { facts: Record<string, Fact>; defs: FieldDef[]; set: (key: string, fact?: Fact) => void }) {
  const [editing, setEditing] = useState<string>();
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const open = (key: string) => { setEditing(key); setInvalid(false); setValue(facts[key] ? String(facts[key]!.value) : ""); };
  const def = defs.find((d) => d.key === editing);

  function save() {
    if (!def) return;
    const next = coerce(def, value);
    if (next === undefined) return setInvalid(true);
    set(def.key, { value: next, origin: "edited" });
    setEditing(undefined);
  }

  return (
    <div className="mt-1 space-y-1 text-sm">
      {defs.filter((d) => facts[d.key] && d.key !== editing).map((d) => (
        <div key={d.key} className="flex justify-between gap-3" title={`${ORIGIN[facts[d.key]!.origin]}${facts[d.key]!.quote ? `: “${facts[d.key]!.quote}”` : ""}`}>
          <span className="text-slate-500">{d.label}</span>
          <button type="button" onClick={() => open(d.key)} className="text-right font-medium underline decoration-dotted underline-offset-4">{formatValue(d.key, facts[d.key]!.value)}</button>
        </div>
      ))}
      {def ? (
        <div className="flex flex-wrap items-center gap-1 pt-1">
          <label className="text-slate-500" htmlFor={`edit-${def.key}`}>{def.label}</label>
          {def.type === "enum" || def.type === "bool" ? (
            <select id={`edit-${def.key}`} value={value} onChange={(e) => setValue(e.target.value)} className="rounded border border-slate-300 px-2 py-1">
              <option value="">Choose…</option>
              {(def.options ?? ["true", "false"]).map((o) => <option key={o} value={o}>{o === "true" ? "Yes" : o === "false" ? "No" : pretty(o)}</option>)}
            </select>
          ) : (
            <input id={`edit-${def.key}`} autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="w-32 flex-1 rounded border border-slate-300 px-2 py-1" />
          )}
          <Button variant="ghost" onClick={save}>Save</Button>
          <Button variant="ghost" onClick={() => { set(def.key); setEditing(undefined); }}>Clear</Button>
          {invalid && <span className="text-xs text-rose-700">Not a valid value</span>}
        </div>
      ) : (
        <select aria-label="Add a detail" value="" onChange={(e) => open(e.target.value)} className="w-full rounded border border-dashed border-slate-300 bg-transparent px-2 py-1 text-slate-500">
          <option value="">+ Add a detail</option>
          {defs.filter((d) => !facts[d.key]).map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
        </select>
      )}
    </div>
  );
}
