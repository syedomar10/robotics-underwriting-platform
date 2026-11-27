"use client";

import { useState } from "react";
import type { Outcome } from "../../src/domain/pipeline";
import { Badge, Button, Card, Eyebrow, List } from "./ui";

export function Plan({ outcome: { roadmap, brief, recommendation } }: { outcome: Outcome }) {
  const [copied, setCopied] = useState(false);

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
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold">Your execution plan</h1>
        <p className="text-slate-600">{recommendation.headline}. {recommendation.provisional && "Financial conditions are placeholders until the live engine runs."}</p>
      </div>
      <ol className="relative space-y-4 border-l-2 border-ink pl-6">
        {roadmap.map((s, i) => (
          <li key={s.title} className="relative">
            <span className="absolute -left-[2.35rem] top-4 grid size-7 place-items-center rounded-full bg-ink text-xs font-bold text-white">{i + 1}</span>
            <Card>
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{s.title}</h2><Badge>{s.owner}</Badge>{s.timing && <Badge tone="warn">{s.timing}</Badge>}</div>
              <div className="mt-2 grid gap-4 md:grid-cols-3">
                <div><Eyebrow>Do</Eyebrow><List items={s.actions} empty="—" /></div>
                <div><Eyebrow>Move on when</Eyebrow><List items={s.exitCriteria} empty="—" /></div>
                <div><Eyebrow>Stop if</Eyebrow><List items={s.stopIf} empty="—" /></div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>{brief.title}</Eyebrow>
            <p className="text-xs text-slate-500">{brief.kind === "quotation_request" ? "Contains no cash, capital, budget or labour-cost figures. Review before sending." : "Internal document: not for suppliers."}</p>
          </div>
          <div className="flex gap-2"><Button variant="ghost" onClick={copy}>{copied ? "Copied" : "Copy"}</Button><Button variant="ghost" onClick={download}>Download</Button></div>
        </div>
        <pre className="mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-xs">{brief.markdown}</pre>
      </Card>
    </div>
  );
}
