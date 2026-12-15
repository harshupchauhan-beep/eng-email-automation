#!/bin/sh
# Render entrypoint: apply migrations, ensure the admin user, then run the
# Next.js app and the BullMQ worker together in one container.
set -eu

npx prisma migrate deploy
npx tsx prisma/seed.ts

exec /app/railway-start.sh
