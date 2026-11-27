/**
 * Directory of distributors, integrators, partners and financing providers named in public sources.
 * Kept separate from manufacturers and from the contract Supplier record. Listing here does not imply any
 * commercial relationship with this platform. Unknown stays "unknown".
 */
import { z } from "zod";
import directoryJson from "../../data/suppliers.directory.json";

export const DirectoryEntry = z.object({
  type: z.enum(["manufacturer", "distributor", "system_integrator", "authorized_partner", "financing_provider"]),
  city: z.string(),
  /** Manufacturer supplier ids this company is reported to work with. */
  supports: z.array(z.string()),
  applications: z.array(z.string()),
  industries: z.array(z.string()),
  coverage: z.array(z.string()),
  capabilities: z.array(z.string()),
  maintenance: z.string(),
  financing: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.url() })).min(1),
});
export type DirectoryEntry = z.infer<typeof DirectoryEntry>;

const File = z.object({ note: z.string(), verifiedOn: z.iso.date(), entries: z.record(z.string(), DirectoryEntry) });
const parsed = File.parse(directoryJson);

export const directoryNote = parsed.note;
export const directoryVerifiedOn = parsed.verifiedOn;
export const directory = parsed.entries;

export const getDirectoryEntry = (supplierId: string): DirectoryEntry | undefined => directory[supplierId];

/** Directory companies reported to work with a manufacturer, narrowed by application when the entry states any. */
export function deliveryPartnersFor(manufacturerId: string, applications: string[]): { id: string; entry: DirectoryEntry }[] {
  return Object.entries(directory)
    .filter(([, e]) => e.supports.includes(manufacturerId) && (e.applications.length === 0 || e.applications.some((a) => applications.includes(a))))
    .map(([id, entry]) => ({ id, entry }));
}
