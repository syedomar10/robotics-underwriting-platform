import type { DocStatus, SpecStatus } from "./schema";

export type Tone = "green" | "blue" | "amber" | "slate";

export const SPEC_STATUS: Record<SpecStatus, { label: string; tone: Tone; verified: boolean }> = {
  manufacturer_declared: { label: "Manufacturer declared", tone: "green", verified: true },
  independently_verified: { label: "Independently verified", tone: "green", verified: true },
  estimated: { label: "Estimated", tone: "amber", verified: false },
  pending_verification: { label: "Pending verification", tone: "blue", verified: false },
  not_provided: { label: "Not provided", tone: "slate", verified: false },
  not_applicable: { label: "Not applicable", tone: "slate", verified: false },
  illustrative_demo: { label: "Illustrative demo", tone: "amber", verified: false },
};

export const DOC_STATUS: Record<DocStatus, { label: string; tone: Tone; verified: boolean }> = {
  manufacturer_verified: { label: "Manufacturer verified", tone: "green", verified: true },
  provider_verified: { label: "Provider verified", tone: "green", verified: true },
  public_manufacturer_data: { label: "Public manufacturer data", tone: "blue", verified: false },
  marketplace_estimate: { label: "Marketplace estimate", tone: "amber", verified: false },
  verification_pending: { label: "Verification pending", tone: "blue", verified: false },
  not_documented: { label: "Not documented", tone: "slate", verified: false },
  illustrative_demo: { label: "Illustrative demo data", tone: "amber", verified: false },
};

export const ACQ_LABEL: Record<string, string> = { purchase: "Purchase", lease: "Lease", rental: "Flexible rental", raas: "Robotics-as-a-Service" };

export const SUPPLIER_TYPE_LABEL: Record<string, string> = { manufacturer: "Manufacturer", distributor: "Distributor", system_integrator: "System integrator", authorized_partner: "Authorized partner (role not stated)", financing_provider: "Financing provider" };
