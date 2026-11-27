"""Shift-level unit economics: what the process costs today and with the robot, built from the shift upward."""
from __future__ import annotations

import math

from .inputs import Assumptions, Process


def manual(paid_people: float, paid_hours_per_shift: float, loaded_rate: float, productive_line_hours: float,
           good_units_per_shift: float, fixed_shift_cost: float = 0.0) -> dict:
    """The brief's sanity case: 2 people x 8 h x 25 EUR = 400; /7 line h = 57.14; /700 cases = 0.5714."""
    shift_cost = paid_people * paid_hours_per_shift * loaded_rate + fixed_shift_cost
    return {
        "labourCostPerShift": round(shift_cost, 4),
        "paidLabourHoursPerShift": round(paid_people * paid_hours_per_shift, 4),
        "costPerPaidLabourHour": round(loaded_rate, 4),
        "costPerProductiveLineHour": round(shift_cost / productive_line_hours, 4) if productive_line_hours > 0 else None,
        "costPerGoodUnit": round(shift_cost / good_units_per_shift, 4) if good_units_per_shift > 0 else None,
    }


def for_candidate(proc: Process, a: Assumptions, monthly_contract_cost: float, ccy: str) -> dict:
    shifts = proc.shifts_per_month
    good_month = proc.demand.mode * (1 - (proc.scrap.mode if proc.scrap else 0.0))
    good_shift = good_month / shifts if shifts > 0 else 0.0
    today = manual(proc.operators.mode, proc.hours_per_shift, proc.labour_cost.mode, proc.productive_hours_per_shift, good_shift)
    paid_month = proc.operators.mode * proc.scheduled_hours_per_month
    saved = min(a.hours_saved.mode, paid_month)
    remaining_labour = (paid_month - saved) * proc.labour_cost.mode
    op_month = remaining_labour + a.monthly.mode
    scrap_after = a.scrap_after.mode if a.scrap_after else (proc.scrap.mode if proc.scrap else 0.0)
    good_auto = proc.demand.mode * (1 - scrap_after)
    unit = lambda v, u: None if u <= 0 else round(v / u, 4)
    return {
        "unitName": proc.unit_name,
        "basis": "Labour-only process cost at mode assumptions, steady state after ramp-up. 'All-in' adds the contract's average monthly cost over the horizon (TCO / horizon months, including one-time charges spread evenly).",
        "manual": {**today, "monthlyLabourCost": round(paid_month * proc.labour_cost.mode, 2), "goodUnitsPerMonth": round(good_month, 2),
                   "productiveHoursBasis": "default: all paid hours" if proc.productive_hours_is_default else "customer-provided"},
        "automated": {"remainingPaidLabourHoursPerMonth": round(paid_month - saved, 2), "operatingCostPerMonth": round(op_month, 2),
                      "operatingCostPerGoodUnit": unit(op_month, good_auto),
                      "allInCostPerMonth": round(op_month + monthly_contract_cost, 2),
                      "allInCostPerGoodUnit": unit(op_month + monthly_contract_cost, good_auto)},
        "zeroVolumeNote": "At zero volume unit cost is undefined; fixed contract payments are still owed (see monthlyCumulativeCashFlow).",
        "currency": ccy,
    }
