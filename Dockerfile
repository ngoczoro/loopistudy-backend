# Loopi Study backend. Run with docker-compose.yml (next to this file), or alone with a
# reachable Postgres in DB_HOST.
# Debian slim, not Alpine: @huggingface/transformers (onnxruntime-node) needs glibc.
FROM node:22-bookworm-slim

# eSpeak NG makes the vocabulary flashcard pronunciations (flashcard.speech.js).
RUN apt-get update \
  && apt-get install -y --no-install-recommends espeak-ng \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=5000 \
    TRANSFORMERS_CACHE=/app/.hf-cache

WORKDIR /app

COPY package.json package-lock.json ./
# onnxruntime-node also tries to download its CUDA (GPU) build on Linux, which fails (404);
# embeddings run on the CPU build.
RUN npm ci --omit=dev --onnxruntime-node-install-cuda=skip && npm cache clean --force

COPY server.js ./
COPY src ./src

# uploads/ (flashcard images, pronunciations) and the model cache are volumes the
# unprivileged "node" user must be able to write.
RUN mkdir -p /app/uploads /app/.hf-cache && chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Migrations are idempotent (schema_migrations), so every start brings the database up to date.
CMD ["sh", "-c", "node src/migrations/run.js && exec node server.js"]
