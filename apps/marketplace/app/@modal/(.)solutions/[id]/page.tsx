import { notFound } from "next/navigation";
import { getView } from "../../../../src/catalogue";
import type { SearchParams } from "../../../../src/lib/filters";
import { ProductModal } from "../../../../src/modal";
import { ProductDetail } from "../../../../src/product-detail";

export default async function SolutionModal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  if (!getView(id)) notFound();
  return (
    <ProductModal fullPageHref={`/solutions/${id}`}>
      <ProductDetail id={id} searchParams={await searchParams} />
    </ProductModal>
  );
}
