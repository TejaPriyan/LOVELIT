# Production container for LOVELIT (Node.js 22 + SQLite + ffmpeg + Playwright Chromium for MP4 export).
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    ALL_FREE=true \
    PAYMENTS_PROVIDER=none \
    TRUST_PROXY=true \
    RENDER_ENABLED=true \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci \
    && npx playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/*

COPY . .

RUN npm run build \
    && npm prune --omit=dev \
    && mkdir -p /data

EXPOSE 3000

CMD ["node", "server/index.ts"]
