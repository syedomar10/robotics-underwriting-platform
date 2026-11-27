import Link from "next/link";
import { catalogue } from "../src/catalogue";

export default function CataloguePage() {
  return (
    <main className="space-y-4">
      <h1 className="text-3xl font-bold">Robotics marketplace</h1>
      <p className="rounded bg-amber-100 p-3 text-sm">Demo catalogue: suppliers, specifications and prices are fictitious.</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {catalogue.solutions.map((s) => (
          <li key={s.id} className="rounded border p-4">
            <Link className="text-lg font-semibold underline" href={`/solutions/${s.id}`}>{s.name}</Link>
            <p className="text-sm text-slate-600">{s.summary}</p>
            <p className="mt-2 text-xs">{s.applications.join(", ")}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
