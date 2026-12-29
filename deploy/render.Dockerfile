FROM node:24-bookworm-slim AS web
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts
COPY apps/web/ apps/web/
ARG RENDER_EXTERNAL_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
RUN node -e 'const e=process.env; if(!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(e.RENDER_EXTERNAL_URL)||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(e.NEXT_PUBLIC_SUPABASE_URL)||!e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) throw Error("Check Render URL and public Supabase settings")' \
    && NEXT_PUBLIC_APP_URL="$RENDER_EXTERNAL_URL" npm run build \
    && npm prune --omit=dev --ignore-scripts && rm -rf apps/web/.next/cache

FROM python:3.13-slim-bookworm
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
COPY services/analytics/pyproject.toml services/analytics/README.md ./
COPY services/analytics/app/ ./app/
RUN pip install --no-cache-dir . && pip check && python -c "import app.main"
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web /srv/node_modules ./node_modules
COPY --from=web --chown=10001:1000 /srv/apps/web ./apps/web
COPY deploy/preview.sh ./preview.sh
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production ENVIRONMENT=production PYTHONDONTWRITEBYTECODE=1
# Render mounts runtime secret files (the database CA) for group 1000.
USER 10001:1000
RUN node node_modules/next/dist/bin/next --version
CMD ["bash", "/srv/preview.sh"]
