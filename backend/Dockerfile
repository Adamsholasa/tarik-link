FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    TEMP_DIR=/tmp/downloads \
    MAX_FILE_MB=500 \
    JOB_TTL_SEC=600 \
    RATE_LIMIT_INSPECT_PER_MIN=20 \
    RATE_LIMIT_DOWNLOAD_PER_MIN=10

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir -U yt-dlp

COPY app ./app

RUN useradd --create-home --uid 1000 --shell /bin/bash appuser \
    && mkdir -p /tmp/downloads \
    && chown -R appuser:appuser /app /tmp/downloads \
    && chmod 1777 /tmp/downloads

USER appuser

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["sh", "-c", "python -c \"import os, urllib.request; p = os.environ.get('PORT', '7860'); r = urllib.request.urlopen(f'http://127.0.0.1:{p}/api/health', timeout=3); assert r.status == 200\""]

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --proxy-headers"]
