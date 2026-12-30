# Web version of the engine: React board built once, served by FastAPI.
FROM node:22-alpine AS ui
WORKDIR /ui
COPY web/frontend/package*.json ./
RUN npm ci
COPY web/frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
RUN useradd --create-home app
COPY requirements-web.txt .
RUN pip install --no-cache-dir -r requirements-web.txt
COPY engine ./engine
COPY zero ./zero
COPY maia ./maia
COPY web/__init__.py web/server.py ./web/
COPY --from=ui /ui/dist ./web/frontend/dist
# visitors of a hosted copy must not be able to start hours of training
ENV ZERO_TRAINING=0
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "web.server:app", "--host", "0.0.0.0", "--port", "8000"]
