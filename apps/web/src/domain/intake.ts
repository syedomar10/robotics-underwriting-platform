/** Team 2 internal: what the customer tells us. Not a cross-team contract. */
import { Application, CurrencyCode, FinancialProfile, HandoffParams } from "@robo/contracts";
import { z } from "zod";

const Range = z
  .object({ low: z.number().min(0), mode: z.number().min(0), high: z.number().min(0) })
  .refine((r) => r.low <= r.mode && r.mode <= r.high, { message: "Expected low <= likely <= high" });

export const ProcessIntake = z.object({
  name: z.string().min(1),
  application: Application,
  unitName: z.string().min(1),
  monthlyDemand: Range,
  shiftsPerDay: z.number().positive().max(4),
  hoursPerShift: z.number().positive().max(12),
  operatingDaysPerYear: z.number().int().min(1).max(366),
  operatorsPerShift: z.number().positive(),
  loadedLabourCostPerHour: z.number().positive(),
  itemWeightKg: z.number().positive().optional(),
  availableAreaM2: z.number().positive().optional(),
  demandSecuredMonths: z.number().int().min(0).optional(),
  bottleneck: z.string().optional(),
});

export const Assessment = z.object({
  company: z.object({ name: z.string().min(1), industry: z.string().min(1), country: z.string().length(2), employeeCount: z.number().int().positive().optional() }),
  financialProfile: FinancialProfile.extend({ currency: CurrencyCode }),
  processes: z.array(ProcessIntake).min(1),
  /** Set when the customer arrives from the marketplace. */
  preselected: HandoffParams.optional(),
});

export type ProcessIntake = z.infer<typeof ProcessIntake>;
export type Assessment = z.infer<typeof Assessment>;
