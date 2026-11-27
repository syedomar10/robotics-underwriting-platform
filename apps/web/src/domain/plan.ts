/** Turns a decision into work: a roadmap, and a brief a supplier can quote against. */
import type { Charge } from "@robo/contracts";
import { num, str, type Profile } from "../discovery/profile";
import type { Analysis } from "./analysis";
import { CONTROL_RULE, isControlStep } from "./controls";
import { atLeast, percent, rate, share } from "./demand";
import type { Decision, Gate, Selection } from "./gates";
import { MODEL_NAME } from "./labels";
import type { Matching } from "./filtering";
import type { FinanceInput } from "./gates";
import type { Register } from "./register";

export type StageKind = "fix" | "measure" | "decide" | "quote" | "validate" | "integrate" | "pilot" | "accept" | "operate";
export interface Stage { kind: StageKind; title: string; owner: string; timing?: string; actions: string[]; exitCriteria: string[]; stopIf: string[]; /** Marketplace solutions this stage is about. */ solutionIds: string[] }
export interface Brief { kind: "quotation_request" | "improvement_brief" | "information_request"; title: string; markdown: string }

interface Context { profile: Profile; analysis: Analysis; matching: Matching; gates: Gate[]; decision: Decision; selection?: Selection; finance: FinanceInput; register: Register }

const unique = (items: string[]) => [...new Set(items)];
const conditionsOf = (gates: Gate[], ...ids: Gate["id"][]) => unique(gates.filter((g) => ids.includes(g.id)).flatMap((g) => g.conditions));

export function acceptanceCriteria({ analysis, profile, matching }: Pick<Context, "analysis" | "profile" | "matching">): string[] {
  const unit = str(profile.facts, "line.unitName") ?? "units";
  const criteria: string[] = [];
  const design = analysis.designPerHour;
  if (design) criteria.push(`Sustains at least ${atLeast(design)} ${unit}/h over a full shift, including changeovers${analysis.peakPerHour === undefined ? " (typical demand; peak to be confirmed)" : ""}`);
  else criteria.push("Throughput target: to be fixed once demand is confirmed");
  if (analysis.highestPerHour && design && atLeast(analysis.highestPerHour) > atLeast(design)) criteria.push(`States how ${atLeast(analysis.highestPerHour)} ${unit}/h (projected demand) can be reached`);
  const focus = profile.steps.find((s) => s.id === analysis.focusStepId);
  if (focus && isControlStep(focus)) criteria.push("Demonstrably meets the same control requirement as today, validated in parallel before replacing it");
  if (matching.requirements.payloadKg) criteria.push(`Handles the heaviest item (${num(profile.facts, "site.itemWeightKg")} kg) with the supplied gripper`);
  if (matching.requirements.areaM2) criteria.push(`Fits within ${matching.requirements.areaM2} m², including safety clearances`);
  criteria.push("Availability and defect thresholds agreed in writing before order", "Machinery safety assessment completed and signed off", "Operators trained and able to recover common faults unaided");
  return criteria;
}

export function buildRoadmap(ctx: Context): Stage[] {
  const { decision, gates, analysis, selection, finance, profile } = ctx;
  const step = analysis.steps.find((s) => s.id === analysis.focusStepId)?.name ?? "the process";
  const owner = str(profile.facts, "site.internalOwner") ?? "Internal project owner";
  const stage = (kind: StageKind, title: string, who: string, actions: string[], exitCriteria: string[], extra: Partial<Stage> = {}): Stage => ({ kind, title, owner: who, actions, exitCriteria, stopIf: [], solutionIds: [], ...extra });
  const reassess = stage("decide", "Reassess", owner, ["Re-run this assessment with measured data"], ["A new decision on current evidence"]);
  const exceeded = analysis.outlook.status === "short_future" ? `Projected demand exceeds today's capacity from about month ${analysis.outlook.shortFromMonth}` : undefined;
  if (exceeded) reassess.timing = exceeded;
  const shortlist = [...new Set([selection?.candidate, ...ctx.matching.candidates].filter((c) => c !== undefined).map((c) => c.match.solution.id))].slice(0, 3);

  if (decision === "redesign") {
    return [
      stage("fix", "Fix the process first", "Production lead", conditionsOf(gates, "necessity", "value", "readiness"), ["Actions implemented without buying a robot"]),
      stage("measure", "Measure the effect", "Industrial engineer", ["Record units per hour at every step for two weeks", "Log stoppages and their causes at the constraint"], ["Capacity per step measured before and after"]),
      { ...reassess, actions: [...reassess.actions, ...(shortlist.length ? ["Only if the line is still short: revisit the products below"] : [])], stopIf: ["The line meets demand: no automation required"], solutionIds: shortlist },
    ];
  }
  if (decision === "reject") {
    return [
      stage("decide", "Do not invest", owner, unique(["Record why automation was rejected", ...gates.filter((g) => g.status === "fail").flatMap((g) => g.conditions)]), ["Decision communicated"]),
      { ...reassess, timing: "When demand, staffing, product or available equipment changes" },
    ];
  }
  if (decision === "defer") {
    const open = unique([...ctx.register.next.map((i) => `${i.label}: ${i.howToGet.toLowerCase()}`), ...gates.filter((g) => g.status === "fail").flatMap((g) => g.conditions)]);
    const quotes = ctx.register.next.some((i) => i.id === "cycle-time" || i.id === "quote");
    return [
      stage("measure", "Close the gaps", owner, open, ["Every unknown has a measured or quoted value"], { stopIf: ["The new data shows no problem worth solving"], solutionIds: quotes ? shortlist : [] }),
      reassess,
    ];
  }

  const solution = selection?.candidate.match.solution;
  const lead = solution?.deploymentLeadTimeWeeks;
  const strategy = finance.status === "completed" ? finance.result.strategies.find((s) => selection?.evaluation && s.candidateId === selection.evaluation.candidateId) : undefined;
  const first = strategy?.stages[0];
  const accept = acceptanceCriteria(ctx);
  const focus = profile.steps.find((s) => s.id === analysis.focusStepId);
  const control = focus ? isControlStep(focus) : false;
  const stages: Stage[] = [
    stage("quote", "Request quotations", owner, ["Send the project brief to the matched supplier and at least one alternative or integrator", "Ask for every acquisition model with exit terms", "Replace indicative prices with binding quotes and re-run underwriting"], ["Comparable written quotes received", "Underwriting repeated on quoted prices"], { stopIf: ["Quoted terms fail the finance engine's risk gates"], solutionIds: shortlist }),
    stage("validate", "Engineering validation", "Supplier and industrial engineer", unique([`Time study at “${step}”`, "Test heaviest and most awkward items", ...(control ? [CONTROL_RULE] : []), ...conditionsOf(gates, "necessity", "value", "technical")]), ["All technical conditions confirmed in writing"], { stopIf: ["A mandatory requirement cannot be met"], solutionIds: shortlist.slice(0, 1) }),
    stage("integrate", "Integration planning", "Supplier or system integrator", unique(["Layout, interfaces, safety concept and fallback to manual operation", ...conditionsOf(gates, "readiness")]), ["Signed layout and safety concept", "Site prerequisites complete"], { timing: lead ? `Supplier lead time ${lead.min}–${lead.max} weeks from order` : undefined }),
  ];
  if (decision === "pilot") {
    stages.push(
      stage("pilot", "Pilot", owner, [first ? `Start on ${MODEL_NAME[first.acquisitionModel]}: commit only to this stage` : "Pilot on the most reversible offer available", ...(control ? ["Run in parallel: the existing control stays authoritative until sign-off"] : []), "Measure throughput, utilisation, stoppages and labour hours weekly"], first?.advanceConditions.map((c) => `${c.metric} ${c.operator} ${c.value} (${c.description})`) ?? accept.slice(0, 2), {
        timing: first?.durationMonths ? `${first.durationMonths} months${first.reunderwriteAtMonth !== null ? `, re-underwrite in month ${first.reunderwriteAtMonth}` : ""}` : undefined,
        stopIf: first?.exitConditions.map((c) => `${c.metric} ${c.operator} ${c.value} (${c.description})`) ?? ["Acceptance criteria not met at the end of the pilot"],
      }),
    );
  }
  stages.push(
    stage("accept", "Acceptance", owner, ["Run the acceptance test over full shifts at peak rate"], accept, { stopIf: ["Criteria missed after the agreed correction period"] }),
    stage("operate", "Operate and reassess", owner, ["Compare actual performance and demand with underwriting inputs", "Re-underwrite before scaling, buying out or renewing"], ["Next commitment approved on measured data"], { stopIf: ["Demand falls below the weak-month assumption"] }),
  );
  return stages;
}

/** Supplier-facing. Deliberately contains no cash, capital, budget or labour-cost figures. */
export function buildBrief(ctx: Context): Brief {
  const { profile, analysis, matching, gates, decision, selection, register } = ctx;
  const g = profile.facts;
  const unit = str(g, "line.unitName") ?? "units";
  const step = analysis.steps.find((s) => s.id === analysis.focusStepId);
  const tbc = (v: unknown, suffix = "") => (v === undefined ? "To be confirmed" : `${v}${suffix}`);
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- None");
  const company = str(g, "company.name") ?? "Company name withheld";
  const flow = profile.steps.map((s) => {
    const a = analysis.steps.find((x) => x.id === s.id);
    return `${s.id === analysis.focusStepId ? "**" : ""}${s.name}${s.id === analysis.focusStepId ? "**" : ""} (${a?.capacityPerHour ? `${rate(a.capacityPerHour)} ${unit}/h` : "capacity TBC"})`;
  }).join(" → ");

  const context = `## Company and process
- Company: ${company}
- Industry: ${tbc(str(g, "company.industry"))}
- Country: ${tbc(str(g, "company.country"))}
- Flow: ${flow || "To be confirmed"}
- Demand per month: ${tbc(num(g, "line.monthlyDemand"), ` ${unit}`)} (weak ${tbc(num(g, "line.monthlyDemandLow"))}, peak ${tbc(num(g, "line.monthlyDemandHigh"))})
- Shift pattern: ${tbc(num(g, "line.shiftsPerDay"))} × ${tbc(num(g, "line.hoursPerShift"), " h")}, ${tbc(num(g, "line.operatingDaysPerYear"), " days/year")}

## Problem at “${step?.name ?? "to be determined"}”
${list(step?.signals ?? [])}
${step?.load ? `- Load against demand: ${percent(step.load)} typical${step.peakLoad !== undefined ? `, ${percent(step.peakLoad)} peak` : ", peak not given"}${step.futureLoad !== undefined ? `, ${percent(step.futureLoad)} projected` : ""}` : ""}
- Expected demand change per year: ${analysis.demand.growth === undefined ? "To be confirmed" : share(analysis.demand.growth)}`;

  if (decision === "redesign" || decision === "reject") {
    return {
      kind: "improvement_brief",
      title: decision === "redesign" ? "Internal process improvement brief" : "Internal decision record",
      markdown: `# ${decision === "redesign" ? "Process improvement brief" : "Decision record: no automation"}\n\nInternal document. No request for quotation should be sent.\n\n${context}\n\n## Why\n${list(gates.filter((x) => x.status === "fail").flatMap((x) => x.findings))}\n\n## Actions\n${list(unique(gates.filter((x) => x.status === "fail").flatMap((x) => x.conditions)))}\n`,
    };
  }
  if (decision === "defer") {
    return {
      kind: "information_request",
      title: "Information to collect before approaching suppliers",
      markdown: `# Open information\n\n${context}\n\n## To collect, most decisive first\n${list(register.next.map((i) => `${i.label} (${i.howToGet.toLowerCase()}). ${i.effects[0] ?? ""}`))}\n`,
    };
  }

  const c = selection?.candidate;
  const categories = unique((c?.match.offers.flatMap((o) => o.charges.map((x: Charge) => x.category)) ?? []).map((x) => x.replace(/_/g, " ")));
  return {
    kind: "quotation_request",
    title: "Supplier-ready request for quotation",
    markdown: `# Request for quotation: ${matching.requirements.application?.replace(/_/g, " ")} at ${company}

${context}

## Requirements
| Requirement | Value | Mandatory |
|---|---|---|
${matching.requirements.items.map((i) => `| ${i.label} | ${i.value} | ${i.mandatory ? "Yes" : "No"} |`).join("\n")}

## Solution under consideration
${c ? `${c.match.solution.name}, ${c.match.supplier.name}` : "Open: propose a suitable solution"}

## Please quote
- Each acquisition model you offer (purchase, lease, rental, RaaS), with term, notice period, exit fee and buy-out option
- Itemised costs${categories.length ? `: ${categories.join(", ")}` : ""}
- Integration scope: who delivers tooling, safety, controls and line interfaces
- Lead time, service response time, spare parts and training
- Two comparable references

## Acceptance criteria
${list(acceptanceCriteria(ctx))}

## Please confirm
${list(conditionsOf(gates, "technical", "readiness"))}
`,
  };
}
