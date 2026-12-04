FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/ui/package.json ./packages/ui/
COPY apps/web/package.json ./apps/web/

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
