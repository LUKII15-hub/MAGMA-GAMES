FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends clamav clamav-freshclam clamav-daemon clamdscan nsis && rm -rf /var/lib/apt/lists/* && useradd --uid 10001 --create-home magma && mkdir -p /data /var/lib/clamav && chown -R magma:magma /data /var/lib/clamav
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Normalize host checkout permissions (including files created with umask 077).
# Application files stay root-owned; the non-root runtime can read them.
RUN chmod -R u=rwX,go=rX /app
USER 10001:10001
ENV MAGMA_DATA=/data PYTHONUNBUFFERED=1
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8080","--proxy-headers","--forwarded-allow-ips","*"]
