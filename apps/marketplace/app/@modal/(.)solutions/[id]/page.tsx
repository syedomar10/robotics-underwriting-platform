import { notFound } from "next/navigation";
import { getSolutionDetail } from "../../../../src/catalogue";
import { ProductModal } from "../../../../src/modal";
import { ProductDetail } from "../../../../src/product-detail";

export default async function SolutionModal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!getSolutionDetail(id)) notFound();
  return (
    <ProductModal fullPageHref={`/solutions/${id}`}>
      <ProductDetail id={id} />
    </ProductModal>
  );
}
