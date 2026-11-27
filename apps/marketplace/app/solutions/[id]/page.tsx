import { buildAssessUrl } from "@robo/contracts";
import { notFound } from "next/navigation";
import { getSolutionDetail } from "../../../src/catalogue";

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export default async function SolutionPage({ params }: { params: Promise<{ id: string }> }) {
  const detail = getSolutionDetail((await params).id);
  if (!detail) notFound();
  const { solution, supplier, offers } = detail;

  return (
    <main className="space-y-4">
      <h1 className="text-3xl font-bold">{solution.name}</h1>
      <p>{solution.summary}</p>
      <p className="text-sm text-slate-600">{supplier.name}</p>
      <pre className="overflow-x-auto rounded bg-slate-100 p-3 text-xs">{JSON.stringify(solution.capabilities, null, 2)}</pre>
      <h2 className="text-xl font-semibold">Offers</h2>
      <ul className="space-y-3">
        {offers.map((offer) => (
          <li key={offer.id} className="rounded border p-4">
            <p className="font-medium uppercase">{offer.acquisitionModel} <span className="text-xs normal-case">({offer.priceStatus})</span></p>
            <ul className="text-sm">
              {offer.charges.map((c) => (
                <li key={c.label}>{c.label}: {c.amount.amount.toLocaleString("en-GB")} {c.amount.currency} ({c.timing.replaceAll("_", " ")})</li>
              ))}
            </ul>
            <a className="mt-2 inline-block underline" href={buildAssessUrl(webUrl, { solutionId: solution.id, offerId: offer.id })}>Assess for my company →</a>
          </li>
        ))}
      </ul>
    </main>
  );
}
