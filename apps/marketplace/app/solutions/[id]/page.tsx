import { notFound } from "next/navigation";
import { getSolutionDetail } from "../../../src/catalogue";
import { ProductDetail } from "../../../src/product-detail";
import { BackLink } from "../../../src/ui";

export default async function SolutionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!getSolutionDetail(id)) notFound();
  return (
    <main className="space-y-5">
      <BackLink />
      <ProductDetail id={id} />
    </main>
  );
}
