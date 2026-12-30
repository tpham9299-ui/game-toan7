@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -Command "& ([scriptblock]::Create((Get-Content -LiteralPath '_kiemtra\242\Word.ps1' -Raw -Encoding UTF8)))"
pause
