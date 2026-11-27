"""Validation against the shared JSON Schemas in packages/contracts (read-only for Team 3)."""
import json
import os
from functools import lru_cache
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

CONTRACTS_DIR = Path(os.environ.get("CONTRACTS_DIR", Path(__file__).resolve().parents[3] / "packages" / "contracts"))
SCHEMA_VERSION = "1.0"


@lru_cache
def _validator(name: str) -> Draft202012Validator:
    schema = json.loads((CONTRACTS_DIR / "schema" / f"{name}.schema.json").read_text())
    return Draft202012Validator(schema, format_checker=FormatChecker())


def schema_errors(name: str, payload: object) -> list[str]:
    errors = sorted(_validator(name).iter_errors(payload), key=lambda e: list(map(str, e.absolute_path)))
    return [f"{'.'.join(map(str, e.absolute_path)) or '<root>'}: {e.message[:200]}" for e in errors[:20]]


def semantic_errors(request: dict) -> list[str]:
    """Cross-field rules that JSON Schema cannot express (see docs/INTERFACES.md)."""
    errors: list[str] = []

    def walk(node: object, path: str) -> None:
        if isinstance(node, dict):
            if {"low", "mode", "high", "unit"} <= node.keys() and not node["low"] <= node["mode"] <= node["high"]:
                errors.append(f"{path}: requires low <= mode <= high")
            for key, value in node.items():
                walk(value, f"{path}.{key}" if path else key)
        elif isinstance(node, list):
            for i, value in enumerate(node):
                walk(value, f"{path}.{i}")

    walk(request, "")
    process_ids = {p["processId"] for p in request["processes"]}
    for candidate in request["candidates"]:
        if candidate["processId"] not in process_ids:
            errors.append(f"candidate {candidate['candidateId']}: unknown processId")
        for offer in candidate["offers"]:
            if offer["solutionId"] != candidate["solution"]["id"]:
                errors.append(f"offer {offer['id']}: belongs to a different solution")
            if offer["currency"] != request["financialProfile"]["currency"]:
                errors.append(f"offer {offer['id']}: currency differs from financialProfile.currency (no FX in v1)")
    return errors
