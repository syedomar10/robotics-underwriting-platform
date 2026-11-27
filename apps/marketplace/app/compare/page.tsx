import Link from "next/link";
import { buildAssessUrl, type RobotSolution } from "@robo/contracts";
import { getSolutionDetail } from "../../src/catalogue";
import { bestThroughput, type SearchParams } from "../../src/discovery";
import { MODEL_LABEL, label, money, summarizeOffer } from "../../src/format";
import { BackLink, ConfigBadge } from "../../src/ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

interface SpecRow {
  name: string;
  value: (s: RobotSolution) => number | string | undefined;
  fmt?: (v: number) => string;
  better?: "high" | "low";
}

const SPECS: SpecRow[] = [
  { name: "Payload", value: (s) => s.capabilities.payloadKg, fmt: (v) => `${v} kg`, better: "high" },
  { name: "Reach", value: (s) => s.capabilities.reachMm, fmt: (v) => `${v} mm`, better: "high" },
  { name: "Repeatability", value: (s) => s.capabilities.repeatabilityMm, fmt: (v) => `±${v} mm`, better: "low" },
  { name: "Throughput (best listed)", value: (s) => bestThroughput({ solution: s } as never, ""), fmt: (v) => `${v} / h`, better: "high" },
  { name: "Footprint", value: (s) => s.capabilities.footprintM2, fmt: (v) => `${v} m²`, better: "low" },
  { name: "Ingress protection", value: (s) => s.capabilities.ipRating },
  { name: "Collaborative", value: (s) => (s.capabilities.collaborative === undefined ? undefined : s.capabilities.collaborative ? "Yes" : "No") },
  { name: "Type", value: (s) => (s.isCompleteCell ? "Complete cell" : "Component") },
  { name: "Maturity", value: (s) => label(s.maturity) },
  { name: "Lead time", value: (s) => (s.deploymentLeadTimeWeeks ? `${s.deploymentLeadTimeWeeks.min} to ${s.deploymentLeadTimeWeeks.max} weeks` : undefined) },
];

export default async function ComparePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const raw = (await searchParams).ids;
  const ids = [...new Set((Array.isArray(raw) ? raw : [raw ?? ""]).flatMap((x) => x.split(",")).filter(Boolean))].slice(0, 4);
  const items = ids.map((id) => getSolutionDetail(id)).filter((d) => d !== undefined);

  return (
    <main className="space-y-5">
      <BackLink />
      <h1 className="text-2xl font-semibold tracking-tight">Compare solutions</h1>
      {items.length < 2 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">
          Select at least two products in the <Link className="underline" href="/">catalogue</Link>. {items.length === 1 ? "One product selected so far." : ""}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left align-top">
                <th className="w-44 p-3" />
                {items.map(({ solution, supplier }) => (
                  <th key={solution.id} className="p-3">
                    <p className="text-xs font-normal uppercase text-slate-500">{supplier.name}</p>
                    <Link className="hover:underline" href={`/solutions/${solution.id}`}>{solution.name}</Link>
                    <div className="mt-1"><ConfigBadge solution={solution} /></div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SPECS.map((row) => {
                const values = items.map((i) => row.value(i.solution));
                const nums = values.filter((v): v is number => typeof v === "number");
                const best = row.better && nums.length > 1 ? (row.better === "high" ? Math.max(...nums) : Math.min(...nums)) : undefined;
                return (
                  <tr key={row.name} className="border-b border-slate-100">
                    <td className="p-3 text-slate-500">{row.name}</td>
                    {values.map((v, i) => (
                      <td key={i} className={`p-3 ${v === undefined ? "text-slate-400" : ""} ${typeof v === "number" && v === best ? "font-semibold text-emerald-700" : ""}`}>
                        {v === undefined ? "Not published" : typeof v === "number" ? (row.fmt ? row.fmt(v) : v) : v}
                      </td>
                    ))}
                  </tr>
                );
              })}
              <tr className="border-b border-slate-100 align-top">
                <td className="p-3 text-slate-500">Acquisition offers (illustrative)</td>
                {items.map(({ offers }, i) => (
                  <td key={i} className="space-y-2 p-3">
                    {offers.length === 0 ? "None" : offers.map((o) => {
                      const s = summarizeOffer(o);
                      return (
                        <div key={o.id}>
                          <b>{MODEL_LABEL[o.acquisitionModel]}</b>
                          {o.charges.length === 0 ? <div className="text-slate-500">Price on request</div> : (
                            <div className="text-xs text-slate-600">
                              {money(s.upfront, o.currency)} upfront{s.monthly ? `, ${money(s.monthly, o.currency)} / month` : ""}{s.usage.length ? ", plus usage fee" : ""}
                              <br />{o.terms.termMonths ? `${o.terms.termMonths} mo term` : "ownership"}, min {o.terms.minCommitmentMonths} mo
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3" />
                {items.map(({ solution }) => (
                  <td key={solution.id} className="space-y-1 p-3">
                    <a className="block rounded bg-slate-900 px-3 py-1.5 text-center text-white" href={buildAssessUrl(webUrl, { solutionId: solution.id })}>Compare acquisition models</a>
                    <Link className="block rounded border border-slate-300 px-3 py-1.5 text-center" href={`/rfq?solutionId=${solution.id}`}>Request quote</Link>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-slate-500">Green marks the best listed value. Unpublished values are unknown, not zero, and are never ranked.</p>
    </main>
  );
}
