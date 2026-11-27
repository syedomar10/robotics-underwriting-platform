import Form from "next/form";
import Link from "next/link";
import { buildAssessUrl } from "@robo/contracts";
import { getView, views, type ProductView } from "../../src/catalogue";
import { evaluateFit, hasRequirements, parseRequirements, rankFit, VERDICT_LABEL, type FitResult, type Verdict } from "../../src/lib/fit";
import type { SearchParams } from "../../src/lib/filters";
import { taxonomy, parameters } from "../../src/model/registry";
import { BackLink, ClassBadge } from "../../src/ui";
import { EmptyState, FIELD, LiquidAnchor, LiquidButton, LiquidLink, MOTION, SectionHeader, StatusBadge, type Status } from "../../src/design";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
export const metadata = { title: "Fit check | Robotics Marketplace" };
const input = FIELD;

/** Verdict → visual status. The verdict label itself is always shown. */
const VERDICT_STATUS: Record<Verdict, Status> = { compatible: "verified", partial: "pending", engineering_required: "warning", unavailable: "unavailable", not_compatible: "error" };

const Pill = ({ v }: { v: Verdict }) => <StatusBadge status={VERDICT_STATUS[v]}>{VERDICT_LABEL[v]}</StatusBadge>;

function Result({ r, requirements }: { r: FitResult; requirements: string }) {
  return (
    <li className="surface-glass-dense p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="type-eyebrow">{r.view.supplier.name}</p>
          <Link href={`/solutions/${r.view.id}`} className="mt-1 block text-[1.05rem] font-semibold tracking-tight text-fg hover:text-accent">{r.view.name}</Link>
          <div className="mt-2 flex flex-wrap items-center gap-1.5"><ClassBadge v={r.view} />{r.view.demo ? <span className="text-xs text-warning">Illustrative data</span> : null}</div>
        </div>
        <Pill v={r.overall} />
      </div>
      <p className="mt-2 text-sm text-fg-secondary">{r.overallExplanation}</p>
      <details className="disclosure mt-3 rounded-xl border border-line bg-sunken px-4 py-2 text-sm">
        <summary className="min-h-9 font-medium text-fg">Why this result</summary>
        <div className="mt-2 space-y-4 pb-2">
          <ul className="space-y-2 text-fg-secondary">
            {r.dimensions.map((d) => <li key={d.id}><Pill v={d.verdict} /> <b>{d.label}</b>: <span className="text-fg-secondary">{d.explanation}</span></li>)}
          </ul>
          <div className="grid gap-3 md:grid-cols-3">
            <div><h4 className="font-semibold text-positive">Requirements met</h4><ul className="prose-list text-xs">{r.meets.length ? r.meets.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-fg-muted">None confirmed</li>}</ul></div>
            <div><h4 className="font-semibold text-critical">Not met</h4><ul className="prose-list text-xs">{r.fails.length ? r.fails.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-fg-muted">None</li>}</ul></div>
            <div><h4 className="font-semibold text-fg-secondary">Unknown</h4><ul className="prose-list text-xs">{r.unknown.length ? r.unknown.map((x) => <li key={x}>{x}</li>) : <li className="list-none text-fg-muted">None</li>}</ul></div>
          </div>
          <div><h4 className="font-semibold">Additional integration needed</h4><ul className="prose-list text-xs">{r.additionalIntegration.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div><h4 className="font-semibold">Financial assumptions</h4><p className="text-xs text-fg-secondary">{r.financialNote}</p></div>
          <div><h4 className="font-semibold">Safety assessments that remain necessary</h4><ul className="prose-list text-xs">{r.safetyAssessments.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </details>
      <div className="mt-4 flex flex-wrap gap-2">
        <LiquidLink href={`/solutions/${r.view.id}`} variant="secondary" size="sm">View details</LiquidLink>
        <LiquidLink href={`/rfq?solutionId=${r.view.id}${requirements}`} variant="secondary" size="sm">Request quote</LiquidLink>
        <LiquidAnchor href={buildAssessUrl(webUrl, { solutionId: r.view.id })} variant="primary" size="sm">Compare acquisition models</LiquidAnchor>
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
    <main className="space-y-8">
      <BackLink />
      <SectionHeader as="h1" size="h1" className={MOTION.enter} eyebrow="Requirements · Rule-by-rule check" title="Factory fit check and recommendations" description={<p className="text-[0.95rem]">Enter what your process needs. Each product is compared with its published specifications, rule by rule. Missing data makes a result inconclusive, never positive, and there are no match percentages. Final technical feasibility is assessed in the <a className="underline" href={`${webUrl}/automate`}>assessment</a>.</p>} />

      {sel.length ? <p className="surface-glass-dense rounded-full px-5 py-2.5 text-sm text-fg-secondary">Checking: {sel.map((s) => s.name).join(", ")}. <Link className="underline" href="/match">Check the whole catalogue instead</Link></p> : null}

      <Form action="/match" className="surface-glass-dense pad-comfortable grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {sel.map((s) => <input key={s.id} type="hidden" name="solutionId" value={s.id} />)}
        <label className="field-label">Application
          <select name="r_app" defaultValue={r.application ?? ""} className={input}><option value="">Any</option>{taxonomy.applications.map((a) => <option key={a.id} value={a.id}>{a.label.en}</option>)}</select>
        </label>
        <label className="field-label">Payload needed (kg, tool + part)<input name="r_payload" type="number" min="0" step="any" defaultValue={r.payloadKg} className={input} /></label>
        <label className="field-label">Reach needed (mm)<input name="r_reach" type="number" min="0" step="any" defaultValue={r.reachMm} className={input} /></label>
        <label className="field-label">Throughput needed (units/h)<input name="r_throughput" type="number" min="0" step="any" defaultValue={r.throughputPerHour} className={input} /></label>
        <label className="field-label">Available floor space (m²)<input name="r_area" type="number" min="0" step="any" defaultValue={r.areaM2} className={input} /></label>
        <label className="field-label">Min protection rating (e.g. IP54)<input name="r_ip" defaultValue={r.ip} placeholder="IP54" className={input} /></label>
        <label className="field-label">Service region (ISO code)<input name="r_region" maxLength={2} defaultValue={r.region} placeholder="DE" className={input} /></label>
        <fieldset className="sm:col-span-2"><legend className="field-label mb-1">Network protocols needed</legend>{protocolOptions.map((p) => <label key={p} className="check mr-4 inline-flex"><input type="checkbox" name="r_protocols" value={p} defaultChecked={r.protocols.includes(p)} />{p}</label>)}</fieldset>
        <label className="check"><input type="checkbox" name="r_collab" value="1" defaultChecked={r.collaborative} /> Collaborative operation wanted</label>
        <div className="flex gap-2 border-t border-line pt-4 sm:col-span-2 lg:col-span-4"><LiquidButton variant="primary">Check fit</LiquidButton><Link href="/match" className="btn btn-secondary">Reset</Link></div>
      </Form>

      {!active ? (
        <EmptyState>Enter at least one requirement to see results.</EmptyState>
      ) : (
        <>
          <p className="text-sm text-fg-secondary">{shown.length} possible, {excluded.length} excluded because a stated requirement is not met. Order: no failed requirement first, then fewest unknowns, then complete solutions, then documentation.</p>
          <ul className="space-y-3">{shown.map((x) => <Result key={x.view.id} r={x} requirements={reqQs.toString() ? `&${reqQs.toString()}` : ""} />)}</ul>
          {shown.length === 0 ? <EmptyState>Nothing in the catalogue meets all requirements. They are not relaxed automatically. Change a requirement or ask suppliers about custom solutions.</EmptyState> : null}
          {excluded.length ? (
            <details className="disclosure surface-glass-dense px-5 py-3 text-sm">
              <summary className="min-h-9 font-medium">Excluded ({excluded.length})</summary>
              <ul className="mt-2 space-y-1">{excluded.map((x) => <li key={x.view.id}><b>{x.view.name}</b>: <span className="text-fg-secondary">{x.fails.join("; ") || x.dimensions.filter((d) => d.verdict === "not_compatible").map((d) => d.explanation).join("; ")}</span></li>)}</ul>
            </details>
          ) : null}
        </>
      )}
    </main>
  );
}
