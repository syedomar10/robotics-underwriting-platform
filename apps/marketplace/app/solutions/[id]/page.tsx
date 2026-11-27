import { notFound } from "next/navigation";
import { getView } from "../../../src/catalogue";
import type { SearchParams } from "../../../src/lib/filters";
import { ProductDetail } from "../../../src/product-detail";
import { BackLink } from "../../../src/ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const v = getView((await params).id);
  return { title: v ? `${v.name} | Robotics Marketplace` : "Not found" };
}

export default async function SolutionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  if (!getView(id)) notFound();
  return (
    <main className="space-y-5">
      <BackLink />
      <ProductDetail id={id} searchParams={await searchParams} />
    </main>
  );
}
