import Link from "next/link";
import { MOTION, SpotlightCard, cn } from "../src/design";

const PRINCIPLES = ["Question every requirement", "Eliminate", "Simplify and optimise", "Accelerate", "Automate last"];

export default function Landing() {
  return (
    <main className="space-y-20 py-8 sm:space-y-28 sm:py-16">
      <header className="relative max-w-4xl space-y-7">
        <div className="grid-hairline pointer-events-none absolute -inset-x-[var(--gutter)] -top-40 bottom-[-6rem]" aria-hidden="true" />
        <p className={cn("type-eyebrow relative", MOTION.enter)}>Robotics decisions for manufacturers</p>
        <h1 className={cn("type-display relative", MOTION.enter)}>Don&rsquo;t buy a robot.<br /><span className="text-fg-secondary">Fix your bottleneck.</span></h1>
        <p className={cn("type-lead relative max-w-2xl", MOTION.enterDelayed)}>We question the requirement, find the constraint, and only then match robots, suppliers and the right business model. Sometimes the best answer is not yet.</p>
      </header>
      <div className="space-y-5">
      <div className={cn("grid gap-5 md:grid-cols-2", MOTION.enterDelayed)}>
        <SpotlightCard surface="editorial" density="none" className="group">
          <Link href="/automate" className="flex h-full flex-col justify-between gap-10 rounded-[inherit] p-8 sm:p-10">
            <span className="type-eyebrow">Assessment</span>
            <span>
              <h2 className="type-h2 text-[clamp(1.75rem,2.6vw,2.5rem)]">Help Me Automate <span className="inline-block text-accent transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">→</span></h2>
              <p className="mt-3 max-w-md text-fg-secondary">Describe your process in your own words. Get a diagnosis, a decision across five gates, and a plan.</p>
            </span>
          </Link>
        </SpotlightCard>
        <SpotlightCard surface="glass" density="none" className="group radius-panel">
          <a href="/marketplace" className="flex h-full flex-col justify-between gap-10 rounded-[inherit] p-8 sm:p-10">
            <span className="type-eyebrow">Catalogue</span>
            <span>
              <h2 className="type-h2 text-[clamp(1.75rem,2.6vw,2.5rem)]">Explore Marketplace <span className="inline-block transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">→</span></h2>
              <p className="mt-3 max-w-md text-fg-secondary">Know what you need? Browse robots, compare specifications and acquisition offers.</p>
            </span>
          </a>
        </SpotlightCard>
      </div>
      <Link href="/automate?example=schweinfurt" className={cn("surface-glass radius-panel group flex flex-wrap items-center justify-between gap-4 p-6 sm:p-7", MOTION.lift, MOTION.reveal)}>
        <span>
          <span className="type-eyebrow block">Worked example</span>
          <span className="mt-2 block text-lg font-semibold tracking-tight text-fg">See a complete worked example <span aria-hidden="true" className="inline-block text-accent transition-transform duration-300 group-hover:translate-x-1">→</span></span>
          <span className="mt-1 block text-sm text-fg-secondary">A fictitious bearing-parts maker in Schweinfurt: diagnosis, financial graphs, decision and plan in one click.</span>
        </span>
      </Link>
      </div>
      <ol className={cn("grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-[var(--border-subtle)] text-sm sm:grid-cols-5", MOTION.reveal)}>
        {PRINCIPLES.map((s, i) => (
          <li key={s} className="bg-elevated p-5"><span className="type-eyebrow num">0{i + 1}</span><br /><b className="mt-3 block text-base font-semibold tracking-tight text-fg">{s}</b></li>
        ))}
      </ol>
    </main>
  );
}
