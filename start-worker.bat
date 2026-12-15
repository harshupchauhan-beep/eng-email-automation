@echo off
cd /d "%~dp0"
title ENG Email - worker (sends email)
echo The worker delivers queued campaigns using EMAIL_PROVIDER from .env
call npm run worker
pause
