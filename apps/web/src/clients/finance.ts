import { UnderwritingRequest, UnderwritingResult } from "@robo/contracts";
import { mockUnderwrite } from "@robo/contracts/mocks";
import { mode, postJson, UpstreamError } from "./config";

export async function underwrite(request: UnderwritingRequest): Promise<UnderwritingResult> {
  const valid = UnderwritingRequest.parse(request);
  if (mode("FINANCE_MODE") === "mock") return mockUnderwrite(valid);
  const base = process.env.FINANCE_URL ?? "http://localhost:8000";
  const result = UnderwritingResult.parse(await postJson("Finance engine", `${base}/v1/underwrite`, valid));
  if (result.requestId !== valid.requestId) throw new UpstreamError("Finance engine answered a different request");
  return result;
}
