FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
# Every workspace manifest is copied so the lockfile matches the workspace exactly;
# otherwise `pnpm install --frozen-lockfile` refuses to run.
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY packages/db/package.json ./packages/db/
COPY packages/shared/package.json ./packages/shared/
COPY packages/ui/package.json ./packages/ui/

RUN pnpm install --frozen-lockfile --filter @goprep/web...

COPY packages/shared ./packages/shared
COPY packages/ui ./packages/ui
COPY apps/web ./apps/web

RUN pnpm --filter @goprep/shared build \
 && pnpm --filter @goprep/ui build \
 && pnpm --filter @goprep/web build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@goprep/web", "start"]
