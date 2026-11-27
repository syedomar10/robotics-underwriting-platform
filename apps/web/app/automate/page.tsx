import { HandoffParams } from "@robo/contracts";
import { getSolution } from "../../src/clients/marketplace";
import { Journey } from "./journey";

export default async function AutomatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const handoff = HandoffParams.safeParse(params);
  const match = handoff.success ? await getSolution(handoff.data.solutionId).catch(() => undefined) : undefined;
  return <Journey example={typeof params.example === "string" ? params.example : undefined} preselected={handoff.success ? handoff.data : undefined} selected={match && { name: match.solution.name, applications: match.solution.applications }} />;
}
