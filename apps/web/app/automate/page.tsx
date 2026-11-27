import { HandoffParams } from "@robo/contracts";
import { getSolution } from "../../src/clients/marketplace";
import { Journey } from "./journey";

export default async function AutomatePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const handoff = HandoffParams.safeParse(await searchParams);
  const match = handoff.success ? await getSolution(handoff.data.solutionId).catch(() => undefined) : undefined;
  return <Journey preselected={handoff.success ? handoff.data : undefined} selected={match && { name: match.solution.name, applications: match.solution.applications }} />;
}
