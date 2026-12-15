@echo off
cd /d "%~dp0"
title ENG Email - app
echo Starting Postgres and Redis in Docker...
docker compose up -d postgres redis || (echo Docker is not running. Start Docker Desktop and try again. & pause & exit /b 1)
echo Applying database migrations...
call npx prisma migrate deploy
echo Starting the app on http://localhost:3000 ...
start "" http://localhost:3000
call npm run dev
pause
