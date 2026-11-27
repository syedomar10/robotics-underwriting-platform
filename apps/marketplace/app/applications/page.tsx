import Link from "next/link";
import { views } from "../../src/catalogue";
import { taxonomy } from "../../src/model/registry";
import { MOTION, SectionHeader, SpotlightCard } from "../../src/design";

export const metadata = { title: "Applications | Robotics Marketplace" };

export default function ApplicationsPage() {
  return (
    <main className="space-y-10">
      <SectionHeader as="h1" size="h1" className={MOTION.enter} eyebrow="Start from the task" title="Applications" description={<p className="text-[0.95rem]">Start from the task. Each application opens the catalogue filtered to listings that state it as a use.</p>} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {taxonomy.applications.map((a) => {
          const n = views.filter((v) => v.applications.includes(a.id)).length;
          return (
            <SpotlightCard as="li" key={a.id} className="flex flex-col">
              <Link href={`/explore?app=${a.id}`} className="type-h3 text-fg hover:text-accent">{a.label.en}</Link>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-fg-secondary">{a.description.en}</p>
              <p className="num mt-4 border-t border-line pt-3 text-xs text-fg-muted">{n} listing{n === 1 ? "" : "s"}</p>
            </SpotlightCard>
          );
        })}
      </ul>
    </main>
  );
}
