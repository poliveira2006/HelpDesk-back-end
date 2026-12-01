@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title HelpDesk

REM ============================================================
REM   HelpDesk - sobe banco + API + frontend (tudo limpo)
REM   Tudo roda NESTA MESMA janela. Ctrl+C encerra os 3 de uma vez.
REM ============================================================
REM   Ajuste os caminhos abaixo se os projetos estiverem em outro lugar.
set "BACKEND=C:\Users\poliveira\Downloads\helpDesk-backend"
set "FRONTEND=C:\Users\poliveira\Downloads\helpDesk-frontend"
set "PORT_API=3000"
set "PORT_WEB=5173"
REM Banco iniciado externamente: PostgreSQL 18 instalado (porta 5433).
REM Define isto para o launcher NAO subir o PostgreSQL embutido (.pgdata).
set "HELP360_DB_EXTERNAL=1"
set "HELP360_DB_PORT=5433"
REM ============================================================

echo ============================================================
echo   HelpDesk - inicializacao completa
echo   (mesma janela para banco + API + frontend)
echo ============================================================
echo.

REM ---------- 0) Confere se as pastas existem ----------
if not exist "%BACKEND%\package.json" (
  echo [ERRO] Pasta do backend nao encontrada em: %BACKEND%
  echo        Edite o arquivo e ajuste a variavel BACKEND.
  echo. & pause & exit /b 1
)
if not exist "%FRONTEND%\package.json" (
  echo [ERRO] Pasta do frontend nao encontrada em: %FRONTEND%
  echo        Edite o arquivo e ajuste a variavel FRONTEND.
  echo. & pause & exit /b 1
)

REM ---------- 1) Confere o Node ----------
where node >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado no PATH. Instale o Node 20+ e tente de novo.
  echo. & pause & exit /b 1
)

REM ---------- 2) Libera as portas 3000 (API) e 5173 (frontend) ----------
echo [1/2] Liberando portas %PORT_API% e %PORT_WEB%...
call :freeport %PORT_API%
call :freeport %PORT_WEB%
echo.

REM ---------- 3) Banco + API + Frontend (mesma janela) ----------
echo [2/2] Iniciando banco, API e frontend nesta janela...
echo        Os logs aparecem com prefixo [db], [api] e [web].
echo        Para encerrar tudo: Ctrl+C
echo.
node "%BACKEND%\scripts\dev-all.js" "%BACKEND%" "%FRONTEND%"
set "RC=%ERRORLEVEL%"

echo.
if not "%RC%"=="0" echo [ERRO] O inicializador terminou com codigo %RC%.
echo ============================================================
echo   HelpDesk encerrado. Para subir de novo: start-help360.bat
echo ============================================================
pause
endlocal
exit /b %RC%

REM ---------- Sub-rotina: encerra quem estiver na porta ----------
:freeport
set "FOUND="
for /f "tokens=5" %%P in ('netstat -ano -p tcp ^| findstr /c:":%~1 " ^| findstr /c:"LISTENING"') do (
  set "FOUND=1"
  echo       Encerrando processo orfao PID %%P na porta %~1
  taskkill /F /PID %%P >nul 2>&1
)
if not defined FOUND echo       Porta %~1 ja estava livre.
exit /b 0
