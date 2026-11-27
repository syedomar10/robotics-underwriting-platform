import { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { mockUnderwrite } from "@robo/contracts/mocks";
import { DecisionSupport, type FinanceRequest, type Underwriting } from "../finance/types";
import { mode, postJson, UpstreamError } from "./config";

export async function underwrite(request: FinanceRequest, signal?: AbortSignal): Promise<Underwriting> {
  // Validated against the contract, but sent whole: parsing would strip Team 3's optional inputs.
  const valid = UnderwritingRequest.parse(request);
  if (mode("FINANCE_MODE") === "mock") return { result: mockUnderwrite(valid) };
  const base = process.env.FINANCE_URL ?? "http://localhost:8000";
  const raw = (await postJson("Finance engine", `${base}/v1/underwrite`, request, signal)) as { decisionSupport?: unknown };
  const result = UnderwritingResult.parse(raw);
  if (result.requestId !== valid.requestId) throw new UpstreamError("Finance engine answered a different request");
  const support = DecisionSupport.safeParse(raw.decisionSupport);
  if (!support.success && raw.decisionSupport !== undefined) console.warn("decisionSupport has an unexpected shape:", support.error.issues.slice(0, 3));
  return { result, support: support.success ? support.data : undefined };
}
