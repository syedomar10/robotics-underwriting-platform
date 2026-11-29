# Architecture

```mermaid
flowchart LR
  A([Customer knows what they need]) --> MP
  B([Customer needs guidance]) --> WEB
  subgraph T1[Marketplace]
    MP[apps/marketplace<br/>catalogue UI + API :3001]
  end
  subgraph T2[Experience and operational intelligence]
    WEB[apps/web<br/>landing, assessment, orchestration,<br/>recommendation, roadmap :3000]
  end
  subgraph T3[Finance]
    FIN[services/finance-engine<br/>underwriting API :8000]
  end
  MP -- "/assess?solutionId&offerId" --> WEB
  WEB -- SolutionSearchRequest --> MP
  MP -- solutions + offers --> WEB
  WEB -- UnderwritingRequest --> FIN
  FIN -- UnderwritingResult --> WEB
```

## Pipeline (`apps/web/src/domain`)

All steps are deterministic. The language model (`src/ai`) only proposes facts from free text, which
`src/discovery/verify.ts` accepts only when the customer's own words support them.

| Step | File |
|---|---|
| Demand scenarios and capacity arithmetic | `demand.ts` |
| Bottleneck analysis and wrong-target check | `analysis.ts` |
| Quality, safety and compliance protection | `controls.ts` |
| Marketplace query, filtering and technical fit | `matching.ts`, `filtering.ts`, `feasibility.ts` |
| Counterfactual interventions | `interventions.ts` |
| Underwriting request and operating assumptions | `underwriting.ts` |
| Uncertainty register | `register.ts` |
| Five gates and decision | `gates.ts` |
| Roadmap and supplier brief | `plan.ts` |
| Orchestration | `pipeline.ts` |

## Decisions

1. **Monorepo, three deployables.** One directory per service, no shared mutable code except contracts.
2. **Contracts first.** Zod in TypeScript is the source; JSON Schema is generated for Python.
3. **Mock or live per dependency** through environment variables. A failing live call raises an error; it never silently falls back to a mock.
4. **Finance is the single source of truth** for every monetary result.
5. **Recommendation may only add caution** to the finance verdict, never remove it.
6. **Python for finance** (numerical ecosystem), replaceable as long as the HTTP contract and schemas hold.
7. **Marketplace under `/marketplace`**, proxied by the web app, so users see one product.
8. **Stateless in v1.** No database, no auth. Requests carry full snapshots, so results are reproducible. Persistence is added when the deployment lifecycle needs it.
9. **Synchronous underwriting** with a 60 s timeout. An async job API would be a contract change.

## Deployment

Web and marketplace: two Vercel projects (root directories `apps/web`, `apps/marketplace`).
Finance: any container host using `services/finance-engine/Dockerfile`. Set `MARKETPLACE_URL`,
`FINANCE_URL` and the two `*_MODE` variables on the web project (rewrites read `MARKETPLACE_URL`
at build time) and `NEXT_PUBLIC_WEB_URL` on the marketplace project.
Neither HTTP API has authentication yet: do not expose real customer data publicly.
