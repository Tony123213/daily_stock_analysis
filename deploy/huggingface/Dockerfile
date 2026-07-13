# Hugging Face Docker Space image for Daily Stock Analysis.
# Build context must be the repository root. When publishing to a Space,
# copy this file to the Space repository root as `Dockerfile`.

FROM node:20-slim AS web-builder

WORKDIR /app/apps/dsa-web

COPY apps/dsa-web/package.json apps/dsa-web/package-lock.json ./
RUN npm ci

COPY apps/dsa-web/ ./
RUN npm run build


FROM python:3.11-slim-bookworm

WORKDIR /app

ENV TZ=Asia/Shanghai \
    PYTHONUNBUFFERED=1 \
    LOG_DIR=/app/logs \
    DATABASE_PATH=/app/data/stock_analysis.db \
    ENV_FILE=/app/data/.env \
    WEBUI_HOST=0.0.0.0 \
    WEBUI_PORT=7860 \
    TRUST_X_FORWARDED_FOR=true \
    CORS_ORIGINS=https://daily-stock-analysis-tony.tony342312.chatgpt.site

RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime \
    && echo $TZ > /etc/timezone \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
        curl \
        fontconfig \
        gcc \
        gosu \
        libjpeg62-turbo \
        libxext6 \
        libxrender1 \
        wkhtmltopdf \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 1000 dsa \
    && useradd -u 1000 -g dsa -m dsa

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY *.py ./
COPY api/ ./api/
COPY bot/ ./bot/
COPY data_provider/ ./data_provider/
COPY src/ ./src/
COPY strategies/ ./strategies/
COPY --from=web-builder /app/static ./static/
COPY docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY deploy/huggingface/entrypoint.sh /usr/local/bin/huggingface-entrypoint.sh

RUN mkdir -p /app/data /app/logs /app/reports \
    && chown -R dsa:dsa /app \
    && chmod +x \
        /usr/local/bin/docker-entrypoint.sh \
        /usr/local/bin/huggingface-entrypoint.sh

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
    CMD curl --fail --silent --show-error http://127.0.0.1:7860/api/health > /dev/null

ENTRYPOINT ["/usr/local/bin/huggingface-entrypoint.sh"]
CMD ["python", "main.py", "--serve-only", "--host", "0.0.0.0", "--port", "7860"]
