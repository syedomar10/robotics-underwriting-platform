import type { AssessmentOutcome } from "../../src/domain/pipeline";

const money = (v: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

export function Result({ outcome: { recommendation: r, result, request } }: { outcome: AssessmentOutcome }) {
  return (
    <section className="space-y-4 border-t pt-4">
      {r.illustrative && <p className="rounded bg-amber-200 p-3 font-semibold">Placeholder finance engine: all figures and this decision are illustrative, not analysis.</p>}
      <h2 className="text-2xl font-bold capitalize">{r.decision.replaceAll("_", " ")}</h2>
      <ul className="list-disc pl-5">{r.reasons.map((x, i) => <li key={i}><b>{x.source}:</b> {x.text}</li>)}</ul>
      {result && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th>Solution</th><th>Model</th><th>Verdict</th><th>NPV p50</th><th>P(NPV&lt;0)</th><th>Committed</th></tr></thead>
            <tbody>
              {result.evaluations.map((e) => (
                <tr key={e.evaluationId} className={e.evaluationId === r.selected?.evaluationId ? "border-b bg-emerald-50 font-medium" : "border-b"}>
                  <td>{request?.candidates.find((c) => c.candidateId === e.candidateId)?.solution.name}</td>
                  <td>{e.acquisitionModel}</td>
                  <td>{e.verdict.replaceAll("_", " ")}</td>
                  <td>{e.metrics ? money(e.metrics.npv.p50, result.currency) : "–"}</td>
                  <td>{e.risk ? `${Math.round(e.risk.probabilityNegativeNpv * 100)} %` : "–"}</td>
                  <td>{e.risk ? money(e.risk.committedCapital, result.currency) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {r.roadmap.length > 0 && (<><h3 className="font-semibold">Deployment roadmap</h3><ol className="list-decimal pl-5">{r.roadmap.map((s) => <li key={s.order}>{s.title}: {s.gate}</li>)}</ol></>)}
      {r.conditions.length > 0 && (<><h3 className="font-semibold">Conditions</h3><ul className="list-disc pl-5">{r.conditions.map((c) => <li key={c}>{c}</li>)}</ul></>)}
      {r.informationNeeded.length > 0 && (<><h3 className="font-semibold">Information that would sharpen this</h3><ul className="list-disc pl-5 text-sm">{r.informationNeeded.map((g, i) => <li key={i}>{g.reason} <code>{g.field}</code></li>)}</ul></>)}
    </section>
  );
}
