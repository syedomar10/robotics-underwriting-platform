"""HTTP surface of the finance engine. Contract: docs/INTERFACES.md."""
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import engine
from .contracts import SCHEMA_VERSION, schema_errors, semantic_errors

app = FastAPI(title="Finance engine", version=engine.ENGINE_VERSION)


def error(status: int, code: str, message: str, details: list[str] | None = None) -> JSONResponse:
    body: dict = {"code": code, "message": message}
    if details:
        body["details"] = details
    return JSONResponse({"error": body}, status_code=status)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "finance-engine", "version": engine.ENGINE_VERSION, "schemaVersion": SCHEMA_VERSION}


@app.post("/v1/underwrite")
async def underwrite(request: Request):
    try:
        payload = await request.json()
    except ValueError:
        return error(400, "invalid_request", "Body is not valid JSON")
    if isinstance(payload, dict) and not str(payload.get("schemaVersion", "")).startswith("1."):
        return error(400, "unsupported_schema_version", "This engine speaks schema version 1.x")
    problems = schema_errors("UnderwritingRequest", payload) or semantic_errors(payload)
    if problems:
        return error(400, "invalid_request", "Request violates the contract", problems)

    result = engine.underwrite(payload)

    invalid = schema_errors("UnderwritingResult", result)
    if invalid:
        return error(500, "internal", "Engine produced an invalid result", invalid)
    return result
