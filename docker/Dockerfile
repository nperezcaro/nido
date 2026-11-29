# The Nido image (N0-15, architecture.md §2): one image, three commands (`server`, `worker`, `migrate`).
# Build from the repo root: `pnpm image:build` (docker build -f docker/Dockerfile .). Renovate keeps the digest current.
#
# Node runs the TypeScript sources directly (type stripping), which it refuses to do under node_modules, so the image
# keeps the workspace layout (apps/*, packages/*) instead of `pnpm deploy`. dbmate is the static binary from its npm
# package, pinned by the lockfile. The base image is written out in both FROM lines so Renovate updates them together
# (with .nvmrc and package.json engines: the `node` group).

# --- pnpm (version from package.json's packageManager) -----------------------------------------------------------------
# Installs check the lockfile against the 14-day release-age policy, which needs registry metadata: both the package
# store and the metadata are build caches.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS pnpm
ENV PNPM_HOME=/pnpm CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install

# --- build the web app ------------------------------------------------------------------------------------------------
FROM pnpm AS web
COPY . .
RUN --mount=type=cache,id=nido-pnpm,target=/pnpm/store --mount=type=cache,id=nido-pnpm-meta,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --ignore-scripts --filter "@nido/web..." \
 && pnpm --filter @nido/web build \
 && chmod -R a+rX,go-w apps/web/dist

# --- production dependencies of the server (and the packages it imports) ---------------------------------------------
# --filter-prod: `--filter @nido/server...` would also select dev-only workspace packages (testkit) and install their
# dependencies (Testcontainers). dbmate's npm copy goes: the runtime uses /usr/local/bin/dbmate.
FROM pnpm AS prod
COPY . .
RUN --mount=type=cache,id=nido-pnpm,target=/pnpm/store --mount=type=cache,id=nido-pnpm-meta,target=/root/.cache/pnpm \
    pnpm install --frozen-lockfile --ignore-scripts --prod --filter-prod "@nido/server..." \
 && cp node_modules/.pnpm/@dbmate+linux-*/node_modules/@dbmate/linux-*/bin/dbmate /dbmate \
 && rm -rf node_modules/.pnpm/@dbmate+* node_modules/.pnpm/dbmate@* packages/db/node_modules/dbmate \
 && find apps packages \( -name '*.test.ts' -o -name '*.test.tsx' -o -name 'test' -type d \) -prune -exec rm -rf {} + \
 && rm -rf apps/web packages/testkit packages/*/scripts \
 && chmod -R a+rX,go-w /src

# --- runtime ----------------------------------------------------------------------------------------------------------
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
ARG NIDO_VERSION=dev
ENV NODE_ENV=production NIDO_VERSION=${NIDO_VERSION} WEB_DIST_DIR=/app/apps/web/dist
WORKDIR /app
COPY --from=prod /dbmate /usr/local/bin/dbmate
COPY --from=prod /src/package.json /src/pnpm-workspace.yaml ./
COPY --from=prod /src/node_modules ./node_modules
COPY --from=prod /src/packages ./packages
COPY --from=prod /src/apps/server ./apps/server
COPY --from=web /src/apps/web/dist ./apps/web/dist
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/nido
# The base image's `node` user; numeric so Kubernetes can verify runAsNonRoot.
USER 1000:1000
EXPOSE 3000
ENTRYPOINT ["nido"]
CMD ["server"]
