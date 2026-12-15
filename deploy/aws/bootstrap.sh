#!/usr/bin/env bash
# Build and start the mail app on an EC2 instance that already has Docker.
# RDS, ElastiCache, S3, and SES must already exist. This script does not create them.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env. Copy .env.aws.example to .env and replace every placeholder."
  exit 1
fi

if grep -Eq '^EMAIL_PROVIDER=fake([[:space:]]|$)' .env; then
  echo ".env still uses EMAIL_PROVIDER=fake."
  exit 1
fi

if grep -Eq '^STORAGE_DRIVER=local([[:space:]]|$)' .env || ! grep -Eq '^STORAGE_DRIVER=s3([[:space:]]|$)' .env; then
  echo ".env must set STORAGE_DRIVER=s3."
  exit 1
fi

if grep -Eq 'replace-with|change-me|CHANGE_ME|your-db\.|your-cache\.' .env; then
  echo ".env still contains a placeholder. Replace database, redis, secrets, and the admin password."
  exit 1
fi

docker compose -f docker-compose.aws.yml --profile tools run --rm migrate
docker compose -f docker-compose.aws.yml up -d --build

echo
echo "App is on 127.0.0.1:3000. Worker health is on 127.0.0.1:3001."
echo "Set the instance metadata hop limit to 2 so the containers can use the instance role."
echo "Install deploy/aws/nginx-mail.conf, then: sudo certbot --nginx -d mail.iccppglobal.com"
echo "Sign in only after HTTPS is on. The session cookie is marked secure."
echo "Create the first admin once: docker compose -f docker-compose.aws.yml run --rm --no-deps worker npx prisma db seed"
