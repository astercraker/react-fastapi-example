# Base de países de DB-IP Lite (CC BY 4.0, https://db-ip.com). Se publica una
# por mes; si la del mes actual todavía no está, se usa la del mes anterior.
FROM alpine:3 AS geoip
RUN apk add --no-cache curl && \
    set -eu; \
    y=$(date -u +%Y); m=$(date -u +%m); \
    url="https://download.db-ip.com/free/dbip-country-lite"; \
    if ! curl -fsSL -o /tmp/geo.mmdb.gz "$url-$y-$m.mmdb.gz"; then \
      m=$(( ${m#0} - 1 )); \
      if [ "$m" -eq 0 ]; then m=12; y=$(( y - 1 )); fi; \
      curl -fsSL -o /tmp/geo.mmdb.gz "$url-$y-$(printf %02d "$m").mmdb.gz"; \
    fi; \
    mkdir -p /geoip && gunzip -c /tmp/geo.mmdb.gz > /geoip/dbip-country-lite.mmdb

FROM python:3.12-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /app

ENV UV_COMPILE_BYTECODE=1
ENV UV_LINK_MODE=copy
ENV PATH="/app/.venv/bin:$PATH"
ENV GEOIP_DB_PATH=/opt/geoip/dbip-country-lite.mmdb

COPY --from=geoip /geoip /opt/geoip

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project

FROM base AS dev
COPY . .
RUN uv sync --frozen
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

FROM base AS prod
COPY . .
RUN uv sync --frozen && \
    useradd --create-home --shell /usr/sbin/nologin appuser && \
    chown -R appuser:appuser /app
USER appuser
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
