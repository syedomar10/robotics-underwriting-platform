# Build from the repository root: docker build -f services/finance-engine/Dockerfile .
FROM python:3.12-slim
WORKDIR /srv
COPY services/finance-engine/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services/finance-engine/app ./app
COPY packages/contracts/schema ./contracts/schema
COPY packages/contracts/fixtures ./contracts/fixtures
ENV CONTRACTS_DIR=/srv/contracts
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
