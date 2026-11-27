/** Maps the engine's dataRequests onto the questions we can ask the customer. */
const MAP: [RegExp, string, string?][] = [
  [/maxDownsideLoss/, "Largest acceptable bad-case loss", "finance.maxDownsideLoss"],
  [/annualDiscountRate/, "Discount rate", "finance.annualDiscountRate"],
  [/currentCash|minCashReserve/, "Cash position and reserve", "finance.currentCash"],
  [/availableCapital/, "Available capital", "finance.availableCapital"],
  [/orderRenewalProbability/, "Chance orders renew", "line.orderRenewalProbability"],
  [/demandSecuredMonths/, "Months of secured orders", "line.demandSecuredMonths"],
  [/staffingChange/, "What saved labour hours do", "finance.savingsType"],
  [/customerOneTimeCost/, "Your integration and site costs", "site.preparationCost"],
  [/customerMonthlyCost/, "Your monthly running costs"],
  [/labourHoursSaved/, "Operator hours a robot saves"],
  [/monthlyDemand/, "Monthly demand", "line.monthlyDemand"],
  [/annualDemandGrowth/, "Demand growth", "line.annualDemandGrowth"],
  [/loadedLabourCost/, "Loaded labour cost", "line.labourCostPerHour"],
  [/monthsToGoLive/, "Months to go-live"],
  [/rampUp/, "Ramp-up time"],
  [/charges/, "Supplier prices"],
];
export const requestLabel = (field: string) => MAP.find(([r]) => r.test(field))?.[1] ?? field.split(".").at(-1)!;
export const requestFieldKey = (field: string) => MAP.find(([r]) => r.test(field))?.[2];
