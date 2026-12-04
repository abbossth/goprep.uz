FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY apps/worker/package.json ./apps/worker/

RUN pnpm install --frozen-lockfile --filter @goprep/worker...

COPY packages/shared ./packages/shared
COPY packages/db ./packages/db
COPY apps/worker ./apps/worker

RUN pnpm --filter @goprep/db db:generate \
 && pnpm --filter @goprep/shared build \
 && pnpm --filter @goprep/db build \
 && pnpm --filter @goprep/worker build

ENV NODE_ENV=production
EXPOSE 4001
CMD ["node", "apps/worker/dist/main.js"]
