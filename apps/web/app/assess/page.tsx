import { HandoffParams } from "@robo/contracts";
import { AssessmentForm } from "./form";

export default async function AssessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const handoff = HandoffParams.safeParse(await searchParams);
  return <AssessmentForm preselected={handoff.success ? handoff.data : undefined} />;
}
