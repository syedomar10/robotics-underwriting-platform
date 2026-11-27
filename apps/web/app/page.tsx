import Link from "next/link";

export default function Landing() {
  return (
    <main className="space-y-8 py-10">
      <header className="space-y-3">
        <h1 className="text-4xl font-bold">The right robot, on the right business model</h1>
        <p className="text-lg text-slate-600">Buy, lease, rent or Robots-as-a-Service: decided by your process, your budget and your risk. Sometimes the answer is to wait.</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        <a href="/marketplace" className="rounded-lg border p-6 hover:bg-slate-50">
          <h2 className="text-xl font-semibold">I know what I need</h2>
          <p className="text-slate-600">Browse robots, compare specifications and offers.</p>
        </a>
        <Link href="/assess" className="rounded-lg border p-6 hover:bg-slate-50">
          <h2 className="text-xl font-semibold">Help me find out</h2>
          <p className="text-slate-600">Describe your process and constraints and get an assessed recommendation.</p>
        </Link>
      </div>
    </main>
  );
}
