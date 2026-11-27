import Link from "next/link";

export default function Landing() {
  return (
    <main className="space-y-12 py-8">
      <header className="max-w-3xl space-y-4">
        <p className="text-sm font-semibold uppercase tracking-widest text-slate-500">Robotics decisions for manufacturers</p>
        <h1 className="text-4xl font-bold leading-tight sm:text-5xl">Don&rsquo;t buy a robot.<br />Fix your bottleneck.</h1>
        <p className="text-lg text-slate-600">We question the requirement, find the constraint, and only then match robots, suppliers and the right business model. Sometimes the best answer is not yet.</p>
      </header>
      <div className="grid gap-5 md:grid-cols-2">
        <Link href="/automate" className="group rounded-2xl bg-ink p-8 text-white transition hover:-translate-y-0.5 hover:shadow-xl">
          <h2 className="text-2xl font-bold">Help Me Automate <span className="inline-block text-signal transition group-hover:translate-x-1">→</span></h2>
          <p className="mt-2 text-white/70">Describe your process in your own words. Get a diagnosis, a decision across five gates, and a plan.</p>
        </Link>
        <a href="/marketplace" className="group rounded-2xl border border-slate-300 bg-white p-8 transition hover:-translate-y-0.5 hover:shadow-xl">
          <h2 className="text-2xl font-bold">Explore Marketplace <span className="inline-block transition group-hover:translate-x-1">→</span></h2>
          <p className="mt-2 text-slate-600">Know what you need? Browse robots, compare specifications and acquisition offers.</p>
        </a>
      </div>
      <Link href="/automate?example=schweinfurt" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-ink bg-signal p-5 transition hover:-translate-y-0.5 hover:shadow-xl">
        <span><span className="block text-lg font-bold">See a complete worked example →</span><span className="text-sm">A fictitious bearing-parts maker in Schweinfurt: diagnosis, financial graphs, decision and plan in one click.</span></span>
      </Link>
      <ol className="grid gap-4 text-sm sm:grid-cols-5">
        {["Question every requirement", "Eliminate", "Simplify and optimise", "Accelerate", "Automate last"].map((s, i) => (
          <li key={s} className="border-t-2 border-ink pt-3"><span className="text-slate-400">0{i + 1}</span><br /><b>{s}</b></li>
        ))}
      </ol>
    </main>
  );
}
