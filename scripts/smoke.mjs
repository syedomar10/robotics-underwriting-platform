/** End-to-end check against running services: npm run smoke */
import { readFileSync } from "node:fs";

const web = process.env.WEB_URL ?? "http://localhost:3000";

async function call(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url} -> ${response.status} ${(await response.text()).slice(0, 600)}`);
  return response.json();
}

const health = await call(`${web}/api/health`);
console.log("web modes:", health.modes);

const assessment = {
  company: { name: "Smoke Test (fictitious)", industry: "food_manufacturing", country: "DE" },
  financialProfile: { currency: "EUR", availableCapital: 150000, investmentHorizonMonths: 60, riskTolerance: "low" },
  processes: [{ name: "Palletizing", application: "palletizing", unitName: "cases", monthlyDemand: { low: 70000, mode: 90000, high: 100000 }, shiftsPerDay: 2, hoursPerShift: 8, operatingDaysPerYear: 250, operatorsPerShift: 2, loadedLabourCostPerHour: 31, itemWeightKg: 12, availableAreaM2: 20 }],
};
const outcome = await call(`${web}/api/assess`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(assessment) });
console.log("decision:", outcome.recommendation.decision, "| engine:", outcome.result?.engine.mode, "| evaluations:", outcome.result?.evaluations.length);

const search = JSON.parse(readFileSync(new URL("../packages/contracts/fixtures/search-request.example.json", import.meta.url), "utf8"));
const proxied = await call(`${web}/marketplace/api/v1/solutions/search`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(search) }).catch((e) => ({ error: e.message }));
console.log("marketplace via web proxy:", proxied.error ?? `${proxied.totalMatches} match(es)`);
