#!/usr/bin/env bash
# One-off: apply pending Prisma migrations to the production database and make one account ADMIN.
# Usage (from anywhere):  bash scripts/prod-admin-setup.sh you@example.com
set -euo pipefail

EMAIL="${1:?Usage: bash scripts/prod-admin-setup.sh <email>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$(mktemp -t goprep-prod-env)"
trap 'rm -f "$ENV_FILE"' EXIT

cd "$ROOT"
echo "1/3 Pulling production env from Vercel..."
vercel env pull "$ENV_FILE" --environment=production -y >/dev/null
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
: "${DATABASE_URL_UNPOOLED:?DATABASE_URL_UNPOOLED missing in production env}"

echo "2/3 Applying migrations to production..."
cd "$ROOT/packages/db"
DATABASE_URL="$DATABASE_URL_UNPOOLED" pnpm exec prisma migrate deploy

echo "3/3 Making $EMAIL an admin..."
EMAIL="$EMAIL" node -e "
import('./dist/index.js').then(async (m) => {
  const prisma = m.createPrismaClient();
  try {
    const user = await prisma.user.update({
      where: { email: process.env.EMAIL.toLowerCase() },
      data: { role: 'ADMIN' },
      select: { email: true, role: true },
    });
    console.log('Done:', user.email, '->', user.role);
  } finally {
    await prisma.\$disconnect();
  }
}).then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
"
