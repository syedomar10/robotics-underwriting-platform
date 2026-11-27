"use client";

import type { CommercialOffer } from "@robo/contracts";
import { useState } from "react";
import { MODEL_NAME } from "../../../src/domain/labels";
import type { ProcessSupport } from "../../../src/finance/types";
import { byUnit, compact, money, niceTicks, percentage } from "./format";
import { useWidth } from "./use-size";

export interface Terms { offerId: string; minCommitmentMonths: number; monthlyFee: number }
export const monthlyFee = (offer: CommercialOffer) => offer.charges.filter((c) => c.timing === "monthly" && (c.category === "service_fee" || c.category === "usage_fee")).reduce((s, c) => s + c.amount.amount, 0);

interface Props {
  support: ProcessSupport;
  offers: CommercialOffer[];
  /** Offers as originally quoted, to plot against. */
  original: CommercialOffer[];
  currency: string;
  tested?: Terms;
  /** The engine's answer for the tested terms. */
  passes?: boolean;
  onTest: (terms: Terms | undefined) => void;
}

const HEIGHT = 300;
const PAD = { left: 62, right: 16, top: 14, bottom: 36 };

export function FrontierChart({ support, offers, original, currency, tested, passes, onTest }: Props) {
  const [ref, width] = useWidth();
  const [pick, setPick] = useState<string>();
  const [draft, setDraft] = useState<{ term: number; fee: number }>();
  const [copied, setCopied] = useState(false);
  // Open on a contract with a frontier to draw; purchases have no monthly fee to trade off.
  const ordered = [...support.counteroffers].sort((a, b) => b.frontier.filter((p) => p.maxMonthlyFee !== null).length - a.frontier.filter((p) => p.maxMonthlyFee !== null).length);
  const co = ordered.find((c) => c.offerId === (pick ?? tested?.offerId)) ?? ordered[0];
  const offerId = co?.offerId ?? tested?.offerId;
  const quoted = original.find((o) => o.id === offerId);
  const current = offers.find((o) => o.id === offerId);
  if (!co || !quoted || !current) return null;

  const brief = support.supplierBriefs.find((b) => b.offerId === co.offerId);
  const points = co.frontier.filter((p): p is { firmTermMonths: number; maxMonthlyFee: number } => p.maxMonthlyFee !== null);
  const fee = monthlyFee(quoted);
  const term = quoted.terms.minCommitmentMonths;
  const maxTerm = Math.max(term, ...points.map((p) => p.firmTermMonths), 1);
  const top = Math.max(fee, ...points.map((p) => p.maxMonthlyFee), 1) * 1.15;
  const x = (m: number) => PAD.left + (m / maxTerm) * (width - PAD.left - PAD.right);
  const y = (v: number) => HEIGHT - PAD.bottom - (v / top) * (HEIGHT - PAD.top - PAD.bottom);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.firmTermMonths)},${y(p.maxMonthlyFee)}`).join("");
  const value = draft ?? { term, fee: Math.round(fee) };
  // Terms for which the engine found no permissible fee at all.
  const lastPermissible = points.at(-1)?.firmTermMonths;
  const barred = co.frontier.find((p) => p.maxMonthlyFee === null && lastPermissible !== undefined && p.firmTermMonths > lastPermissible);

  return (
    <div className="space-y-4">
      {support.counteroffers.length > 1 && (
        <div className="flex flex-wrap gap-2">{ordered.map((c) => <button type="button" key={c.offerId} onClick={() => { setPick(c.offerId); setDraft(undefined); }} className={`rounded-full px-3 py-1 text-xs font-semibold ${c.offerId === co?.offerId ? "bg-signal text-ink" : "bg-slate-800 text-slate-300"}`}>{MODEL_NAME[original.find((o) => o.id === c.offerId)!.acquisitionModel]}</button>)}</div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div ref={ref} className="min-w-0 overflow-hidden">
          <p className="text-xs text-slate-400">Highest monthly fee that still passes every gate, for each firm term · {MODEL_NAME[quoted.acquisitionModel]}</p>
          {quoted.acquisitionModel === "purchase" ? <p className="mt-3 text-sm text-slate-300">A purchase has no monthly fee or firm term to trade off. See the blockers and any verified packages.</p> : points.length > 0 ? (
            <svg width={width} height={HEIGHT} role="img" aria-label="Contract frontier: firm term against maximum monthly fee">
              {niceTicks(0, top, 5).map((v) => <g key={v}><line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="#1e293b" /><text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">{compact(v, currency)}</text></g>)}
              {niceTicks(0, maxTerm, 6).map((m) => <text key={m} x={x(m)} y={HEIGHT - 18} textAnchor="middle" className="fill-slate-400 text-[11px]">{m}</text>)}
              <text x={width - PAD.right} y={HEIGHT - 3} textAnchor="end" className="fill-slate-500 text-[10px]">firm term, months</text>
              <path d={`${path}L${x(points.at(-1)!.firmTermMonths)},${y(0)}L${x(points[0]!.firmTermMonths)},${y(0)}Z`} fill="#c6f432" opacity="0.12" />
              <path d={path} fill="none" stroke="#c6f432" strokeWidth="2.5" />
              {barred && lastPermissible !== undefined && (
                <g>
                  <rect x={x(lastPermissible)} y={PAD.top} width={Math.max(0, x(maxTerm) - x(lastPermissible))} height={y(0) - PAD.top} fill="#f43f5e" opacity="0.12" />
                  <line x1={x(lastPermissible)} x2={x(lastPermissible)} y1={PAD.top} y2={y(0)} stroke="#fb7185" strokeDasharray="5 4" />
                  <text x={x(maxTerm) - 6} y={PAD.top + 16} textAnchor="end" className="fill-rose-300 text-[11px] font-semibold">No fee passes beyond {lastPermissible} months</text>
                </g>
              )}
              {points.map((p) => <circle key={p.firmTermMonths} cx={x(p.firmTermMonths)} cy={y(p.maxMonthlyFee)} r="4.5" fill="#c6f432" stroke="#0f172a" strokeWidth="2"><title>{`${p.firmTermMonths} months: up to ${money(p.maxMonthlyFee, currency)} per month`}</title></circle>)}
              <g><circle cx={x(term)} cy={y(fee)} r="7" fill="#f43f5e" stroke="#f8fafc" strokeWidth="2" /><text x={x(term) - 10} y={y(fee) - 12} textAnchor="end" className="fill-white text-[11px] font-bold">✕ Supplier offer</text></g>
              {tested?.offerId === co.offerId && <g><circle cx={x(Math.min(maxTerm, tested.minCommitmentMonths))} cy={y(Math.min(top, tested.monthlyFee))} r="6" fill={passes ? "#c6f432" : "#0f172a"} stroke="#fbbf24" strokeWidth="3" /><text x={x(Math.min(maxTerm, tested.minCommitmentMonths)) + 10} y={y(Math.min(top, tested.monthlyFee)) + 4} className="text-[11px] font-bold" fill="#fbbf24">Your test{passes === undefined ? "" : passes ? " ✓" : " ✕"}</text></g>}
            </svg>
          ) : <p className="mt-3 text-sm text-slate-300">No monthly fee makes any tested firm term permissible. A package of other changes is needed.</p>}
          {quoted.acquisitionModel !== "purchase" && <form className="mt-2 flex flex-wrap items-end gap-3 text-xs text-slate-300" onSubmit={(e) => { e.preventDefault(); onTest({ offerId: co.offerId, minCommitmentMonths: value.term, monthlyFee: value.fee }); }}>
            <label>Firm term (months)<input type="number" min="0" value={value.term} onChange={(e) => setDraft({ ...value, term: Number(e.target.value) })} className="mt-1 block w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white" /></label>
            <label>Monthly fee ({currency})<input type="number" min="0" value={value.fee} onChange={(e) => setDraft({ ...value, fee: Number(e.target.value) })} className="mt-1 block w-32 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white" /></label>
            <button type="submit" className="rounded-lg bg-signal px-3 py-2 font-semibold text-ink">Re-check hypothetical terms</button>
            {tested && <button type="button" onClick={() => { onTest(undefined); setDraft(undefined); }} className="rounded-lg border border-slate-600 px-3 py-2">Clear test</button>}
          </form>}
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Why the offer is blocked</p>
            <ul className="mt-1 space-y-1 text-xs text-slate-300">{co.blockers.map((b) => <li key={b.gateId}><b className="text-rose-300">✕ {b.name}</b> {b.explanation}</li>)}</ul>
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Verified counteroffer packages</p>
          {co.packages.length === 0 && <p className="text-xs text-slate-300">The engine found no package within the limits.</p>}
          {co.packages.map((p) => {
            const expressible = p.mods.exit_fee_frac === undefined && p.mods.exit_fee_abs === undefined && p.mods.equipment_scale === undefined && p.mods.one_time_scale === undefined;
            return (
              <div key={p.name} className="rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-xs text-slate-300">
                <b className="text-sm text-white">{p.name}</b>
                <ul className="mt-1">{p.changes.map((c) => <li key={c.term}>{c.term}: {c.from} → <b className="text-signal">{c.to}</b></li>)}</ul>
                <p className="mt-1 text-slate-400">Re-checked: expected NPV {money(p.verified.expectedNpv, currency)} · loss chance {percentage(p.verified.probabilityNegativeNpv)} · peak cash {money(p.verified.peakCashExposure, currency)}</p>
                {expressible && <button type="button" onClick={() => onTest({ offerId: co.offerId, minCommitmentMonths: p.mods.min_commit ?? term, monthlyFee: Math.round(fee * (p.mods.fee_scale ?? 1)) })} className="mt-2 rounded-lg border border-slate-600 px-2 py-1 font-semibold">Apply to the scenario</button>}
              </div>
            );
          })}
          <p className="text-[11px] text-slate-500">{co.note}</p>
        </div>
      </div>
      {co.currentOfferTable.length > 0 && (
        <div className="overflow-x-auto">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">How far each term alone would have to move</p>
          <table className="mt-2 w-full min-w-[560px] text-left text-xs text-slate-300">
            <thead className="text-slate-500"><tr><th className="py-1 pr-3">Term</th><th className="pr-3">Offered</th><th className="pr-3">Limit</th><th>Consequence</th></tr></thead>
            <tbody>{co.currentOfferTable.map((r) => <tr key={r.term} className="border-t border-slate-800 align-top"><td className="py-1.5 pr-3 font-medium text-white">{r.term}</td><td className="pr-3 tabular-nums">{byUnit(r.offered, r.unit, currency)}</td><td className="pr-3 tabular-nums">{r.limit === null ? "none alone" : `${r.direction === "at_most" ? "≤" : "≥"} ${byUnit(r.limit, r.unit, currency)}`}</td><td className="text-slate-400">{r.consequence}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {brief && (
        <details className="rounded-xl border border-slate-700 p-3 text-xs text-slate-300">
          <summary className="cursor-pointer font-semibold text-white">Supplier negotiation brief</summary>
          <p className="mt-2 font-semibold">{brief.subject}</p>
          {brief.shareable.map((l, i) => <p key={i}>{l}</p>)}
          <button type="button" className="mt-2 rounded-lg bg-white px-3 py-1.5 font-semibold text-ink" onClick={() => navigator.clipboard.writeText([brief.subject, "", ...brief.shareable].join("\n")).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy shareable text"}</button>
          <p className="mt-2 text-slate-500">Not included: your {brief.optionalDisclosures.map((d) => d.label.toLowerCase()).join(", ") || "internal limits"}. Share these only if you choose to.</p>
        </details>
      )}
    </div>
  );
}
