@echo off
chcp 65001 >nul
echo Encerrando o HelpDesk...
npm run db:local:stop
echo No terminal do HelpDesk, pressione Ctrl+C para derrubar banco, API e frontend juntos.
pause
