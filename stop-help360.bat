@echo off
chcp 65001 >nul
echo Encerrando o HelpDesk...
set "BACKEND=C:\Users\poliveira\Downloads\helpDesk-backend"
pushd "%BACKEND%"
npm run db:local:stop
popd
echo O banco foi parado. Para encerrar API e frontend, pressione Ctrl+C no terminal principal.
pause
