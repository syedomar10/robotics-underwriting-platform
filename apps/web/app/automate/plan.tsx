"use client";

import { useState } from "react";
import type { Outcome } from "../../src/domain/pipeline";
import { Products } from "./products";
import { Badge, Button, Card, Eyebrow, List } from "./ui";
import { Icon } from "./visuals";

export function Plan({ outcome, selectedOfferId }: { outcome: Outcome; selectedOfferId?: string }) {
  const { roadmap, brief, recommendation, matchings } = outcome;
  const [copied, setCopied] = useState(false);
  const listings = Object.values(matchings).flatMap((m) => m.candidates);

  async function copy() {
    try {
      await navigator.clipboard.writeText(brief.markdown);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([brief.markdown], { type: "text/markdown" }));
    link.download = `${brief.kind}.md`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-ink p-5 text-white sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-white/60">Your execution roadmap</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{recommendation.headline}</h1>
        {recommendation.provisional && <p className="mt-1 text-sm text-amber-300">Financial conditions are placeholders until the live engine runs.</p>}
        <ol className="mt-5 flex overflow-x-auto pb-2">
          {roadmap.map((s, i) => (
            <li key={s.title} className="relative min-w-28 flex-1 text-center">
              {i > 0 && <span className="absolute right-1/2 top-6 h-0.5 w-full bg-white/25" />}
              <a href={`#stage-${i}`} className="relative flex flex-col items-center gap-2">
                <span className={`grid size-12 place-items-center rounded-full ${i === 0 ? "bg-signal text-ink" : "border-2 border-white/30 bg-ink"}`}><Icon name={s.kind} className="size-6" /></span>
                <span className="px-1 text-xs font-semibold leading-tight">{s.title}</span>
              </a>
            </li>
          ))}
        </ol>
      </div>

      <ol className="space-y-4">
        {roadmap.map((s, i) => {
          const products = s.solutionIds.map((id) => listings.find((c) => c.match.solution.id === id)).filter((c) => c !== undefined);
          return (
            <li key={s.title} id={`stage-${i}`} className="scroll-mt-4">
              <Card>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-signal text-ink"><Icon name={s.kind} /></span>
                  <div><p className="text-xs text-slate-500">Step {i + 1} of {roadmap.length}{i === 0 && " · start here"}</p><h2 className="text-lg font-bold leading-tight">{s.title}</h2></div>
                  <Badge>{s.owner}</Badge>{s.timing && <Badge tone="warn">{s.timing}</Badge>}
                </div>
                <div className={`mt-3 grid gap-3 ${s.stopIf.length ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
                  <div className="rounded-xl bg-slate-50 p-3"><Eyebrow>Do</Eyebrow><ul className="mt-2 space-y-1.5 text-sm">{s.actions.map((a) => <li key={a} className="flex gap-2"><span className="mt-1 size-3.5 shrink-0 rounded border-2 border-slate-400" />{a}</li>)}</ul></div>
                  <div className="rounded-xl bg-emerald-50 p-3"><Eyebrow>✓ Move on when</Eyebrow><List items={s.exitCriteria} /></div>
                  {s.stopIf.length > 0 && <div className="rounded-xl bg-rose-50 p-3"><Eyebrow>✕ Stop if</Eyebrow><List items={s.stopIf} /></div>}
                </div>
                {products.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-slate-500">Products:</span>
                    {products.map((c) => <a key={c.match.solution.id} href={`/marketplace/solutions/${encodeURIComponent(c.match.solution.id)}`} target="_blank" rel="noreferrer" className="rounded-full border border-ink px-3 py-1 font-medium hover:bg-signal">{c.match.solution.name} · {c.match.supplier.name} ↗</a>)}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ol>

      <Products outcome={outcome} selectedOfferId={selectedOfferId} />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>{brief.title}</Eyebrow>
            <p className="text-xs text-slate-500">{brief.kind === "quotation_request" ? "Contains no cash, capital, budget or labour-cost figures. Review before sending." : "Internal document: not for suppliers."}</p>
          </div>
          <div className="flex gap-2"><Button variant="ghost" onClick={copy}>{copied ? "Copied" : "Copy"}</Button><Button variant="ghost" onClick={download}>Download</Button></div>
        </div>
        <details className="mt-2"><summary className="cursor-pointer text-sm font-medium">Preview document</summary>
          <pre className="mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-xs">{brief.markdown}</pre>
        </details>
      </Card>
    </div>
  );
}
