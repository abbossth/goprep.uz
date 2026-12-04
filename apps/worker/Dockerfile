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

RUN pnpm install --frozen-lockfile --filter @goprep/worker...

COPY packages/shared ./packages/shared
COPY packages/db ./packages/db
COPY apps/worker ./apps/worker

# prisma.config.ts requires DATABASE_URL, but `generate` never connects: a placeholder is enough.
# The real URL is provided at runtime by the deployment environment.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm --filter @goprep/db db:generate \
 && pnpm --filter @goprep/shared build \
 && pnpm --filter @goprep/db build \
 && pnpm --filter @goprep/worker build

ENV NODE_ENV=production
EXPOSE 4001
CMD ["node", "apps/worker/dist/main.js"]
