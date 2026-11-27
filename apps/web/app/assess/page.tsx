/** Contract entry point for the marketplace handoff (HandoffParams). */
import { HandoffParams } from "@robo/contracts";
import { redirect } from "next/navigation";

export default async function AssessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const handoff = HandoffParams.safeParse(await searchParams);
  redirect(handoff.success ? `/automate?${new URLSearchParams(handoff.data as Record<string, string>)}` : "/automate");
}
