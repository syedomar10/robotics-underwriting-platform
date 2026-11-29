# Marketplace

Run: `npm run dev:marketplace` then open http://localhost:3001/marketplace. Tests: `npm test -w @robo/marketplace`.

## How the code is layered

| Layer | Where | Rule |
|---|---|---|
| Data | `data/products/*.json`, `data/offers*.json`, `data/suppliers*.json` | Facts only. Unknown = omit the field. |
| Registries | `data/registry/*.json` (parameters, taxonomy, standards, supplier types) | Drive filters, spec tables, comparison, documentation score. |
| Model | `src/model` (`schema.ts`, `registry.ts`, `build.ts`) | Validates data, builds rich `Product`s and the narrower contract records. |
| Facade | `src/catalogue.ts` | Stable exports used by the API and by the web app. |
| Logic | `src/lib` (`filters`, `cost`, `fit`, `passport`, `query`, `specs`) | Pure functions, unit tested. No UI. |
| UI | `app/`, `src/*.tsx` | Server components reading the logic layer. |

The shared contract is never widened: rich fields (statuses, standards, documents) live in the local model and are projected
into `RobotSolution` / `CommercialOffer` by `toSolution()` in `build.ts`.

## Common changes

- **New product:** add a record to a file in `data/products` (see `schema.ts` `RawProduct`). Use only specs you can source; omit the rest.
  Keep ids stable once other services use them.
- **New manufacturer file:** create `data/products/<name>.json`, add one import and one entry to `PRODUCT_FILES` in `src/model/build.ts`,
  and add the supplier to `data/suppliers.real.json` and `data/registry/supplier-types.json`.
- **New technical parameter:** add a row to `data/registry/parameters.json`. Set `appliesTo` (categories), `filter` (min, max, eq, enum, bool, multi
  or null), `requiredFor` (counts toward documentation completeness) and `better` (comparison highlight). It appears in filters (only where data
  exists), product specs and comparison with no code change.
- **New category or application:** add to `data/registry/taxonomy.json`. Applications carry a `contract` id that maps onto the shared contract enum.
- **New standard:** add to `data/registry/standards.json` with `appliesTo` categories. Editions stay "pending verification" until checked.
- **Real offers or prices:** add to `data/offers*.json` with a `priceStatus` of `quoted`, `list` or `indicative` and a source. Priced offers
  must not carry `isDemoData: true` unless they are illustrative.
- **Language:** add keys to `src/i18n/en.ts`, translations to `src/i18n/de.ts` (missing keys fall back to English). Registry labels already have `de`.
- **Verifying a spec:** set the spec's status to `manufacturer_declared` (object form `{ "v": 12.5, "status": "manufacturer_declared" }`) and add a
  `sources` entry with `url` and `accessed`. The documentation score reacts automatically.

- **Images:** add the file to `public/images/robots/` and an entry to `data/images.json` (`images` for the file, its author and licence;
  `assignments` to attach it to products). Only openly licensed images may be stored (see [IMAGES.md](IMAGES.md) and [image credits](../../docs/IMAGE_CREDITS.md)). Use `scope: "family"`
  with a caption when the picture shows a related model: the UI then labels it "Representative image". No image means a schematic.
- **Discontinued models:** set `"lifecycle": "discontinued"` and `"successor": "<id>"`. They sort last and carry a warning.

## Research method (arms)

Specs marked "Manufacturer declared" were read from the cited official datasheet or catalogue on the stated access date. Do the same for new
entries: open the PDF, copy the figure with its test basis (for example "including cable"), put qualifiers in the spec's `note`, and list the keys
in `verified`. If a table is ambiguous (merged cells, several variants), leave the figure out or note the mapping. Several figures recalled from
memory in the first version were wrong (for example UR20 repeatability, IP rating, UR10e weight), which is why unverified entries stay labelled.

## Rules that must survive changes

- Unknown stays unknown. Never fill a spec with a guess; show "Not provided".
- A component (arm, vehicle) is never presented as equivalent to a complete solution; comparison shows no winner across scopes.
- Priced offers are illustrative until a supplier quote exists. Every price shows its status and excludes VAT.
- Listed-charge totals are not TCO. NPV, ROI, payback and risk come from `services/finance-engine` only.
- Fit results are explainable rules over published specs; missing data gives "information unavailable", never a percentage.
- The documentation score measures documentation, never conformity or safety.

## Not built (proposed)

Accounts and persistent shortlists, supplier portal and document upload, real RFQ delivery, readiness assessment (the web app's journey covers
discovery), analytics, AGV/mobile-manipulator listings (categories exist, no sourced products yet).

Proposed contract additions (optional, additive): `RobotSolution.sources[]`, `RobotSolution.specStatus`, `Supplier.type`.
