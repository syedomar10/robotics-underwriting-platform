"use client";

import { useState } from "react";
import type { Fact, Profile } from "../../src/discovery/profile";
import { formatValue } from "../../src/discovery/fields";
import { coerce } from "../../src/discovery/verify";
import { fieldDef, type Register, type RegisterItem } from "../../src/domain/register";
import { Badge, Button, Card, Eyebrow, pretty } from "./ui";

export type Answer = (item: RegisterItem, value: Fact["value"]) => void;

const IMPACT = { blocking: { text: "Blocks the decision", tone: "bad" }, decision_changing: { text: "Could change the decision", tone: "warn" }, low: { text: "Low impact", tone: "mute" } } as const;

function Row({ item, onAnswer, busy }: { item: RegisterItem; onAnswer?: Answer; busy: boolean }) {
  const def = fieldDef(item);
  const [raw, setRaw] = useState("");
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const value = def && coerce(def, raw);
    if (value === undefined) return setInvalid(true);
    onAnswer!(item, value);
    setRaw("");
  };
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={IMPACT[item.impact].tone}>{IMPACT[item.impact].text}</Badge>
        <b className="text-sm">{item.label}</b>
        {item.value && <span className="text-sm text-slate-500">{item.state === "confirmed" ? "now" : "assumed"}: {item.value}</span>}
      </div>
      <ul className="mt-1 text-sm text-slate-700">{item.effects.slice(0, 3).map((e) => <li key={e}>{e}</li>)}</ul>
      <p className="mt-1 text-xs text-slate-500">How to get it: {item.howToGet}</p>
      {def && onAnswer && (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {def.type === "enum" || def.type === "bool" ? (
            <select aria-label={item.label} value={raw} onChange={(e) => { setRaw(e.target.value); setInvalid(false); }} className="rounded border border-slate-300 px-2 py-1 text-sm">
              <option value="">Choose…</option>
              {(def.options ?? ["true", "false"]).map((o) => <option key={o} value={o}>{o === "true" ? "Yes" : o === "false" ? "No" : pretty(o)}</option>)}
            </select>
          ) : (
            <input aria-label={item.label} value={raw} onChange={(e) => { setRaw(e.target.value); setInvalid(false); }} placeholder={item.state === "confirmed" ? "Measured value" : "Your answer"} className="w-40 rounded border border-slate-300 px-2 py-1 text-sm" />
          )}
          <Button variant="ghost" type="submit" disabled={busy || !raw}>{busy ? "Reassessing…" : "Update and reassess"}</Button>
          {invalid && <span className="text-xs text-rose-700">Not a valid value</span>}
        </form>
      )}
    </li>
  );
}

export function UncertaintyRegister({ register, profile, onAnswer, busy }: { register: Register; profile: Profile; onAnswer: Answer; busy: boolean }) {
  // Compare ids: after JSON transfer `next` holds copies, not the same objects.
  const rest = register.items.filter((i) => i.impact !== "low" && !register.next.some((n) => n.id === i.id));
  const assumptions = register.items.filter((i) => i.state === "assumption" && i.impact === "low");
  const known = [
    ...Object.entries(profile.facts).map(([key, f]) => ({ key, label: key.split(".").pop()!, f, step: "" })),
    ...profile.steps.flatMap((s) => Object.entries(s.facts).map(([key, f]) => ({ key: `${s.id}${key}`, label: key, f, step: s.name }))),
  ];
  const words = (s: string) => s.replace(/([A-Z])/g, " $1").toLowerCase();
  return (
    <Card>
      <Eyebrow>Uncertainty register · tested by re-running the assessment, not scored</Eyebrow>
      <h2 className="mt-2 text-lg font-bold">{register.next.length ? "What to find out next" : "Nothing we tested would change this decision"}</h2>
      <ul className="mt-2 grid gap-3 lg:grid-cols-2">{register.next.map((i) => <Row key={i.id} item={i} onAnswer={onAnswer} busy={busy} />)}</ul>
      {rest.length > 0 && (
        <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">What else could invalidate this ({rest.length})</summary>
          <ul className="mt-2 grid gap-3 lg:grid-cols-2">{rest.map((i) => <Row key={i.id} item={i} onAnswer={onAnswer} busy={busy} />)}</ul>
        </details>
      )}
      <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold">What we are assuming ({assumptions.length}, no tested effect)</summary>
        <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">{assumptions.map((i) => <li key={i.id}><b>{i.label}</b>: {i.value}. {i.effects[0]}</li>)}</ul>
      </details>
      <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold">What we know ({known.length} facts)</summary>
        <ul className="mt-1 grid gap-x-6 text-sm sm:grid-cols-2">{known.map((k) => <li key={k.key} className="flex justify-between gap-2 border-b border-slate-100 py-0.5"><span className="text-slate-500">{k.step && `${k.step}: `}{words(k.label)}</span><span title={k.f.quote}>{formatValue(k.label, k.f.value)} <span className="text-xs text-slate-400">({k.f.origin === "demo" ? "example" : k.f.origin})</span></span></li>)}</ul>
      </details>
    </Card>
  );
}
