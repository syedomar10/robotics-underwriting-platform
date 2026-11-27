/** Regenerates the example result from the example request via the mock. */
import { readFileSync, writeFileSync } from "node:fs";
import { UnderwritingRequest } from "../src/index";
import { mockUnderwrite } from "../src/mocks";

const request = UnderwritingRequest.parse(JSON.parse(readFileSync(new URL("../fixtures/underwriting-request.example.json", import.meta.url), "utf8")));
const result = { ...mockUnderwrite(request), createdAt: "2026-11-27T12:00:05Z" };
writeFileSync(new URL("../fixtures/underwriting-result.example.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
