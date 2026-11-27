import Form from "next/form";
import Link from "next/link";
import { buildAssessUrl } from "@robo/contracts";
import { getView, views, type ProductView } from "../../src/catalogue";
import { evaluateFit, hasRequirements, parseRequirements, rankFit, VERDICT_LABEL, type FitResult, type Verdict } from "../../src/lib/fit";
import type { SearchParams } from "../../src/lib/filters";
import { taxonomy, parameters } from "../../src/model/registry";
import { BackLink, ClassBadge } from "../../src/ui";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
export const metadata = { title: "Fit check | Robotics Marketplace" };
const input = "mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm";

const VERDICT_STYLE: Record<Verdict, string> = {
  compatible: "bg-emerald-50 text-emerald-800 border-emerald-200",
  partial: "bg-sky-50 text-sky-800 border-sky-200",
  engineering_required: "bg-amber-50 text-amber-800 border-amber-200",
  unavailable: "bg-slate-100 text-slate-700 border-slate-300",
  not_compatible: "bg-red-50 text-red-800 border-red-200",
};

const Pill = ({ v }: { v: Verdict }) => <span className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${VERDICT_STYLE[v]}`}>{VERDICT_LABEL[v]}</span>;

function Result({ r, requirements }: { r: FitResult; requirements: string }) {
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase text-slate-500">{r.view.supplier.name}</p>
          <Link href={`/solutions/${r.view.id}`} className="font-semibold hover:underline">{r.view.name}</Link>
          <div className="mt-1 flex gap-1.5"><ClassBadge v={r.view} />{r.view.demo ? <span className="text-xs text-amber-700">Illustrative data</span> : null}</div>
        </div>
        <Pill v={r.overall} />
      </div>
      <p className="mt-2 text-sm text-slate-700">{r.overallExplanation}</p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-medium">Why this result</summary>
        <div className="mt-2 space-y-3">
          <ul className="space-y-1">
            {r.dimensions.map((d) => <li key={d.id}><Pill v={d.verdict} /> <b>{d.label}</b>: <span className="text-slate-600">{d.explanation}</span></li>)}
          </ul>
          <div className="grid gap-3 md:grid-cols-3">
            <div><h4 className="font-semibold text-emerald-800">Requirements met</h4><ul className="list-inside list-disc text-xs">{r.meets.length ? r.meets.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-slate-400">None confirmed</li>}</ul></div>
            <div><h4 className="font-semibold text-red-800">Not met</h4><ul className="list-inside list-disc text-xs">{r.fails.length ? r.fails.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-slate-400">None</li>}</ul></div>
            <div><h4 className="font-semibold text-slate-700">Unknown</h4><ul className="list-inside list-disc text-xs">{r.unknown.length ? r.unknown.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-slate-400">None</li>}</ul></div>
          </div>
          <div><h4 className="font-semibold">Additional integration needed</h4><ul className="list-inside list-disc text-xs">{r.additionalIntegration.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div><h4 className="font-semibold">Financial assumptions</h4><p className="text-xs text-slate-600">{r.financialNote}</p></div>
          <div><h4 className="font-semibold">Safety assessments that remain necessary</h4><ul className="list-inside list-disc text-xs">{r.safetyAssessments.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </details>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <Link href={`/solutions/${r.view.id}`} className="rounded border border-slate-300 px-3 py-1">View details</Link>
        <Link href={`/rfq?solutionId=${r.view.id}${requirements}`} className="rounded border border-slate-300 px-3 py-1">Request quote</Link>
        <a href={buildAssessUrl(webUrl, { solutionId: r.view.id })} className="rounded bg-slate-900 px-3 py-1 text-white">Compare acquisition models</a>
      </div>
    </li>
  );
}

export default async function MatchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const r = parseRequirements(sp);
  const sel = (Array.isArray(sp.solutionId) ? sp.solutionId : sp.solutionId ? [sp.solutionId] : []).map(getView).filter((v): v is ProductView => !!v);
  const pool = sel.length ? sel : views;
  const active = hasRequirements(r);
  const results = active ? rankFit(pool.map((v) => evaluateFit(v, r))) : [];
  const shown = results.filter((x) => x.overall !== "not_compatible");
  const excluded = results.filter((x) => x.overall === "not_compatible");
  const protocolOptions = parameters.find((p) => p.key === "protocols")?.options ?? [];
  const reqQs = new URLSearchParams();
  for (const k of ["r_app", "r_payload", "r_reach", "r_throughput", "r_area", "r_ip", "r_collab", "r_region"]) { const v = sp[k]; if (typeof v === "string" && v) reqQs.set(k, v); }

  return (
    <main className="space-y-5">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Factory fit check and recommendations</h1>
        <p className="text-sm text-slate-600">Enter what your process needs. Each product is compared with its published specifications, rule by rule. Missing data makes a result inconclusive, never positive, and there are no match percentages. Final technical feasibility is assessed in the <a className="underline" href={`${webUrl}/automate`}>assessment</a>.</p>
      </div>

      {sel.length ? <p className="rounded border border-slate-200 bg-white p-2 text-sm">Checking: {sel.map((s) => s.name).join(", ")}. <Link className="underline" href="/match">Check the whole catalogue instead</Link></p> : null}

      <Form action="/match" className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {sel.map((s) => <input key={s.id} type="hidden" name="solutionId" value={s.id} />)}
        <label>Application
          <select name="r_app" defaultValue={r.application ?? ""} className={input}><option value="">Any</option>{taxonomy.applications.map((a) => <option key={a.id} value={a.id}>{a.label.en}</option>)}</select>
        </label>
        <label>Payload needed (kg, tool + part)<input name="r_payload" type="number" min="0" step="any" defaultValue={r.payloadKg} className={input} /></label>
        <label>Reach needed (mm)<input name="r_reach" type="number" min="0" step="any" defaultValue={r.reachMm} className={input} /></label>
        <label>Throughput needed (units/h)<input name="r_throughput" type="number" min="0" step="any" defaultValue={r.throughputPerHour} className={input} /></label>
        <label>Available floor space (m²)<input name="r_area" type="number" min="0" step="any" defaultValue={r.areaM2} className={input} /></label>
        <label>Min protection rating (e.g. IP54)<input name="r_ip" defaultValue={r.ip} placeholder="IP54" className={input} /></label>
        <label>Service region (ISO code)<input name="r_region" maxLength={2} defaultValue={r.region} placeholder="DE" className={input} /></label>
        <fieldset><legend>Network protocols needed</legend>{protocolOptions.map((p) => <label key={p} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="r_protocols" value={p} defaultChecked={r.protocols.includes(p)} />{p}</label>)}</fieldset>
        <label className="flex items-center gap-2"><input type="checkbox" name="r_collab" value="1" defaultChecked={r.collaborative} /> Collaborative operation wanted</label>
        <div className="sm:col-span-2 lg:col-span-4 flex gap-2"><button className="rounded bg-slate-900 px-4 py-2 text-white">Check fit</button><Link href="/match" className="rounded border border-slate-300 px-4 py-2">Reset</Link></div>
      </Form>

      {!active ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">Enter at least one requirement to see results.</p>
      ) : (
        <>
          <p className="text-sm text-slate-600">{shown.length} possible, {excluded.length} excluded because a stated requirement is not met. Order: no failed requirement first, then fewest unknowns, then complete solutions, then documentation.</p>
          <ul className="space-y-3">{shown.map((x) => <Result key={x.view.id} r={x} requirements={reqQs.toString() ? `&${reqQs.toString()}` : ""} />)}</ul>
          {shown.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-600">Nothing in the catalogue meets all requirements. They are not relaxed automatically. Change a requirement or ask suppliers about custom solutions.</p> : null}
          {excluded.length ? (
            <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium">Excluded ({excluded.length})</summary>
              <ul className="mt-2 space-y-1">{excluded.map((x) => <li key={x.view.id}><b>{x.view.name}</b>: <span className="text-slate-600">{x.fails.join("; ") || x.dimensions.filter((d) => d.verdict === "not_compatible").map((d) => d.explanation).join("; ")}</span></li>)}</ul>
            </details>
          ) : null}
        </>
      )}
    </main>
  );
}
