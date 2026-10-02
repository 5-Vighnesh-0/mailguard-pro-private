# ---- Stage 1: build the React frontend ----
FROM node:22-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# docker build --build-arg VITE_CONTACT_EMAIL=privacy@yourdomain.com (shown on /privacy and /terms)
ARG VITE_CONTACT_EMAIL=""
ENV VITE_CONTACT_EMAIL=$VITE_CONTACT_EMAIL
RUN npm run build

# ---- Stage 2: Python API + static bundle ----
FROM python:3.11-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
COPY --from=frontend /frontend/dist ./frontend/dist

# instance/ holds the monitoring database (mount a volume there)
RUN useradd --create-home mailguard && mkdir -p logs instance && chown -R mailguard /app
USER mailguard

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/api/health')"

CMD ["gunicorn", "-w", "4", "--threads", "2", "--timeout", "120", "-b", "0.0.0.0:5000", "wsgi:app"]
