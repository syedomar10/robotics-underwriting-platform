"use client";

import { useState } from "react";
import { formatValue, globalField } from "../../src/discovery/fields";
import type { Fact, Profile } from "../../src/discovery/profile";
import type { TurnResult } from "../../src/discovery/turn";
import { coerce } from "../../src/discovery/verify";
import { requestFieldKey } from "../../src/finance/fields";
import type { Outcome } from "../../src/domain/pipeline";
import { Badge, Button, Card, Eyebrow, postJson, pretty } from "./ui";

interface Row { key: string; explain: string; ifUnknown: string; required?: boolean }

const GROUPS: { title: string; rows: Row[] }[] = [
  { title: "Cash and limits", rows: [
    { key: "finance.availableCapital", explain: "Money you could put into this programme.", ifUnknown: "The capital gate cannot be fully tested." },
    { key: "finance.currentCash", explain: "Cash the company holds today.", ifUnknown: "The reserve cannot be tested." },
    { key: "finance.minCashReserve", explain: "Cash you will never go below.", ifUnknown: "The reserve cannot be tested." },
    { key: "finance.maxUpfrontSpend", explain: "Most you would pay before the robot works.", ifUnknown: "Available capital is used as the upfront limit." },
    { key: "finance.monthlyOperatingBudget", explain: "Monthly payments you can carry, even in a slow month.", ifUnknown: "Affordability is not tested." },
    { key: "finance.maxDownsideLoss", explain: "Average loss you accept in the worst 5 % of futures.", ifUnknown: "Engine default derived from risk tolerance and capital headroom. It decides what is permissible." },
  ] },
  { title: "Investment terms", rows: [
    { key: "finance.currency", explain: "No currency conversion is applied.", ifUnknown: "Required.", required: true },
    { key: "finance.horizonMonths", explain: "Period over which the investment is judged.", ifUnknown: "Required.", required: true },
    { key: "finance.riskTolerance", explain: "How much downside you accept.", ifUnknown: "Required.", required: true },
    { key: "finance.annualDiscountRate", explain: "Yearly return your money must earn; prices time and financing.", ifUnknown: "Engine default: 8 %." },
    { key: "finance.maxPaybackMonths", explain: "When it should have paid for itself.", ifUnknown: "No payback target is checked." },
    { key: "finance.maxCommitmentMonths", explain: "Longest contract you would sign.", ifUnknown: "Compared with secured orders, as a warning only." },
  ] },
  { title: "Operations (reused from discovery)", rows: [
    { key: "line.labourCostPerHour", explain: "Wage plus employer costs per operator hour.", ifUnknown: "Required.", required: true },
    { key: "line.shiftsPerDay", explain: "Scheduled shifts.", ifUnknown: "Required.", required: true },
    { key: "line.hoursPerShift", explain: "Hours per shift.", ifUnknown: "Required.", required: true },
    { key: "line.operatingDaysPerYear", explain: "Days the line runs each year.", ifUnknown: "Required.", required: true },
    { key: "line.monthlyDemand", explain: "Typical month.", ifUnknown: "Required.", required: true },
    { key: "line.monthlyDemandHigh", explain: "Peak month: equipment must cover it.", ifUnknown: "Only typical demand is checked." },
    { key: "line.annualDemandGrowth", explain: "Expected yearly change.", ifUnknown: "Engine assumes flat demand." },
  ] },
  { title: "Orders and savings", rows: [
    { key: "line.demandSecuredMonths", explain: "Months of orders under contract.", ifUnknown: "Commitment cannot be compared with orders." },
    { key: "line.orderRenewalProbability", explain: "Your estimate that orders continue afterwards.", ifUnknown: "Engine uses 50 % and reports the threshold that flips the answer." },
    { key: "finance.savingsType", explain: "Do saved hours remove cash cost, or only free people's time?", ifUnknown: "Treated as cash savings, which may flatter automation." },
    { key: "finance.cashSavingsShare", explain: "Only if partly: share that is real cash.", ifUnknown: "Needed when savings are partly cash." },
    { key: "site.preparationCost", explain: "Your own one-time cost outside supplier offers.", ifUnknown: "Treated as zero." },
  ] },
];

interface Props { profile: Profile; outcome?: Outcome; busy: boolean; onChange: (profile: Profile) => void; onNext: () => void; onBack: () => void }

export function FinanceIntake({ profile, outcome, busy, onChange, onNext, onBack }: Props) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<{ reply: string; turn?: TurnResult }>();
  const [reading, setReading] = useState(false);
  const asks = new Set((outcome?.finance.status === "completed" ? outcome.finance.result.dataRequests : []).filter((d) => d.impact !== "minor").map((d) => requestFieldKey(d.field)).filter(Boolean));

  const set = (key: string, value: Fact["value"] | undefined, origin: Fact["origin"] = "edited") => {
    const next = structuredClone(profile);
    if (value === undefined) delete next.facts[key];
    else next.facts[key] = { value, origin };
    onChange(next);
  };

  async function tell() {
    if (!text.trim()) return;
    setReading(true);
    try {
      const turn = await postJson<TurnResult>("/api/discovery", { profile, message: text.trim() });
      onChange(turn.profile);
      setNote({ reply: [turn.reply, turn.notice].filter(Boolean).join(" "), turn });
      setText("");
    } catch (e) {
      setNote({ reply: e instanceof Error ? e.message : "Could not read that" });
    } finally {
      setReading(false);
    }
  }

  const rows = GROUPS.flatMap((g) => g.rows);
  const missing = rows.filter((r) => r.required && !profile.facts[r.key]);
  const known = rows.filter((r) => profile.facts[r.key]).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">Your financial profile</h1>
        <p className="mt-1 text-slate-600">What you already told us is filled in. Leave anything you don&rsquo;t know blank: we show what the finance engine does then, and never invent it. {known} of {rows.length} provided.</p>
      </div>
      <Card>
        <Eyebrow>Tell us in your own words</Eyebrow>
        <form className="mt-2 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void tell(); }}>
          <textarea aria-label="Describe your finances" value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} placeholder="e.g. We have about €90,000 to invest, must keep €300,000 in the bank, and our orders are secured for 9 months." className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <Button type="submit" disabled={reading || !text.trim()}>{reading ? "Reading…" : "Add to profile"}</Button>
        </form>
        {note && <p role="status" className="mt-2 text-sm">{note.reply}</p>}
        {note?.turn?.suggestions.map((s) => (
          <p key={s.key} className="mt-1 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-sm">Inferred <b>{s.label} = {formatValue(s.key, s.value)}</b> from “{s.quote}”.
            <Button variant="ghost" onClick={() => { set(s.key, s.value, "confirmed"); setNote({ ...note, turn: { ...note.turn!, suggestions: note.turn!.suggestions.filter((x) => x !== s) } }); }}>Confirm</Button>
          </p>
        ))}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <Card key={g.title}>
            <Eyebrow>{g.title}</Eyebrow>
            <div className="mt-2 divide-y divide-slate-100">
              {g.rows.filter((r) => r.key !== "finance.cashSavingsShare" || profile.facts["finance.savingsType"]?.value === "partly").map((r) => <FieldRow key={r.key} row={r} fact={profile.facts[r.key]} asked={asks.has(r.key)} onSet={(v) => set(r.key, v)} />)}
            </div>
          </Card>
        ))}
      </div>
      {missing.length > 0 && (
        <p role="alert" className="rounded-lg bg-amber-100 px-4 py-3 text-sm"><b>No graphs yet without:</b> {missing.map((r) => globalField(r.key)!.label).join(", ")}. Fill these in above, otherwise the finance engine cannot run.</p>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>← Back to diagnosis</Button>
        <Button onClick={onNext} disabled={busy}>{busy ? "Matching and underwriting…" : "Underwrite and decide →"}</Button>
      </div>
    </div>
  );
}

function FieldRow({ row, fact, asked, onSet }: { row: Row; fact?: Fact; asked: boolean; onSet: (v: Fact["value"] | undefined) => void }) {
  const def = globalField(row.key)!;
  const fraction = def.type === "fraction";
  const display = fact ? (fraction ? String(Math.round(Number(fact.value) * 10000) / 100) : String(fact.value)) : "";
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const commit = (raw: string) => {
    if (raw.trim() === "") { setDraft(undefined); setInvalid(false); return onSet(undefined); }
    const value = coerce(def, fraction && !raw.includes("%") ? `${raw}%` : raw);
    if (value === undefined) return setInvalid(true);
    setDraft(undefined);
    setInvalid(false);
    onSet(value);
  };
  const id = `f-${row.key}`;
  return (
    <div className="py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{def.label}{fraction && " (%)"} {asked && <Badge tone="warn">engine asks</Badge>}</label>
        {def.options ? (
          <select id={id} value={display} onChange={(e) => commit(e.target.value)} className="w-44 rounded-lg border border-slate-300 px-2 py-1 text-sm"><option value="">Unknown</option>{def.options.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}</select>
        ) : (
          <input id={id} value={draft ?? display} placeholder="Unknown" inputMode={def.type === "text" ? "text" : "decimal"} onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== undefined && commit(draft)} onKeyDown={(e) => e.key === "Enter" && draft !== undefined && commit(draft)} className={`w-44 rounded-lg border px-2 py-1 text-right text-sm tabular-nums ${invalid ? "border-rose-500" : "border-slate-300"}`} />
        )}
      </div>
      <p className="text-xs text-slate-500">{row.explain} {fact ? <Badge tone="good">{fact.origin === "demo" ? "example data" : fact.origin === "edited" ? "entered" : "from your words"}</Badge> : <span className={row.required ? "text-rose-700" : "text-amber-700"}>If unknown: {row.ifUnknown}</span>}</p>
    </div>
  );
}
