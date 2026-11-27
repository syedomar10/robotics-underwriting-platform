import Link from "next/link";
import { views } from "../../src/catalogue";
import { taxonomy } from "../../src/model/registry";

export const metadata = { title: "Applications | Robotics Marketplace" };

export default function ApplicationsPage() {
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
        <p className="text-sm text-slate-600">Start from the task. Each application opens the catalogue filtered to listings that state it as a use.</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {taxonomy.applications.map((a) => {
          const n = views.filter((v) => v.applications.includes(a.id)).length;
          return (
            <li key={a.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <Link href={`/explore?app=${a.id}`} className="font-semibold hover:underline">{a.label.en}</Link>
              <p className="mt-1 text-sm text-slate-600">{a.description.en}</p>
              <p className="mt-2 text-xs text-slate-500">{n} listing{n === 1 ? "" : "s"}</p>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
