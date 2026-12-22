# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY scripts/clean-dist.mjs ./scripts/clean-dist.mjs
COPY scripts/provision-container-secrets.mjs ./scripts/provision-container-secrets.mjs
COPY src ./src
RUN npm run build \
    && npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force
RUN mkdir -p /app/runtime/data

FROM cgr.dev/chainguard/node:latest@sha256:cea8f53ea13b69521f845cf988e06b21c7b29ec7873e4d130706b6541c18b094 AS runtime
ENV NODE_ENV=production \
    MAILBRIDGE_CONFIG=/app/config/mailboxes.production.yaml \
    MAILBRIDGE_SECRET_DIR=/run/secrets/mailbridge \
    MAILBRIDGE_ID_KEY_FILE=mailbridge_id_hmac_key
WORKDIR /app
COPY --from=build --chown=10001:10001 /app/node_modules ./node_modules
COPY --from=build --chown=10001:10001 /app/dist ./dist
COPY --from=build --chown=10001:10001 /app/runtime ./runtime
COPY --from=build --chown=10001:10001 /app/scripts/provision-container-secrets.mjs ./scripts/provision-container-secrets.mjs
COPY --chown=10001:10001 package.json package-lock.json ./
USER 10001:10001
EXPOSE 3091
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["/usr/bin/node", "-e", "fetch('http://127.0.0.1:3091/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["dist/index.js", "--transport", "http"]
