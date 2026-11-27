"use client";

import type { Outcome } from "../../src/domain/pipeline";
import { ProductCard } from "./visuals";

/** Cards shown on request beyond the first three, and exclusions listed. */
const MORE = 9;
const EXCLUDED = 15;

/** Marketplace listings for the evaluated step, and for the original request if it differs. */
export function Products({ outcome, selectedOfferId }: { outcome: Outcome; selectedOfferId?: string }) {
  const { matching, matchings, analysis, recommendation: r } = outcome;
  const step = (id?: string) => analysis.steps.find((s) => s.id === id)?.name;
  const goAhead = Boolean(r.action);
  const selected = matching.candidates.find((c) => c.match.solution.name === r.action?.solution);
  const ordered = [...(selected ? [selected] : []), ...matching.candidates.filter((c) => c !== selected)];
  const requested = analysis.requestedStepId !== analysis.focusStepId ? analysis.requestedStepId : undefined;
  const groups = [
    { key: "focus", title: goAhead ? `Marketplace solutions for “${step(analysis.focusStepId)}”` : `Options for “${step(analysis.focusStepId)}”, not recommended yet`, items: ordered },
    ...(requested ? [{ key: "requested", title: `Your original request, “${step(requested)}”: no extra line output`, items: matchings[requested]?.candidates ?? [] }] : []),
  ];

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g.key}>
          <h2 className="text-lg font-bold">{g.title}</h2>
          {g.items.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-line-strong p-4 text-sm text-fg-secondary">{g.key === "focus" ? matching.message : "The marketplace lists no suitable solution."} <a className="underline" href="/marketplace" target="_blank" rel="noreferrer">Browse the marketplace ↗</a></p>
          ) : (
            <>
              <div className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {g.items.slice(0, 3).map((c) => <ProductCard key={c.match.solution.id} match={c.match} notes={c.supplierNotes} selectedOfferId={selectedOfferId} preferredOfferId={c === selected && g.key === "focus" ? r.action?.acquisition?.offerId : undefined}
                  role={!goAhead || g.key === "requested" ? "later" : c === selected ? "selected" : "alternative"} />)}
              </div>
              {g.items.length > 3 && (
                <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">{g.items.length - 3} more from the marketplace</summary>
                  <div className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{g.items.slice(3, 3 + MORE).map((c) => <ProductCard key={c.match.solution.id} match={c.match} notes={c.supplierNotes} role={goAhead && g.key === "focus" ? "alternative" : "later"} />)}</div>
                  {g.items.length > 3 + MORE && <p className="mt-3">{g.items.length - 3 - MORE} further options pass the checks. <a className="underline" href="/marketplace" target="_blank" rel="noreferrer">Browse them in the marketplace ↗</a></p>}
                </details>
              )}
            </>
          )}
        </section>
      ))}
      {matching.excluded.length > 0 && (
        <details className="text-sm text-fg-secondary"><summary className="cursor-pointer font-medium">Excluded by mandatory requirements ({matching.excluded.length})</summary>
          <ul className="mt-2 list-disc pl-5">{matching.excluded.slice(0, EXCLUDED).map((e, i) => <li key={i}><b>{e.solutionName}</b> ({e.supplierName}): {e.reasons.join("; ")}</li>)}
            {matching.excluded.length > EXCLUDED && <li>and {matching.excluded.length - EXCLUDED} more</li>}</ul>
        </details>
      )}
    </div>
  );
}
