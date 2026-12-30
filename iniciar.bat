@echo off
setlocal EnableExtensions
cd /d "%~dp0"
for %%I in (.) do set "PROJETO=%%~nxI"
title %PROJETO%

rem ============================================================
rem  Instala as dependencias (na primeira vez) e abre este projeto.
rem  Com demonstracao: abre com dados de exemplo (npm run demo).
rem  Sem demonstracao: abre em modo de desenvolvimento (npm run dev).
rem  Para parar: Ctrl+C nesta janela.
rem
rem  iniciar.bat --reinstalar   apaga node_modules e dist e instala de novo
rem ============================================================

where node >nul 2>nul
if errorlevel 1 goto :sem_node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 goto :node_antigo

if /i "%~1"=="--reinstalar" (
  echo  Apagando node_modules e dist...
  if exist "node_modules\" rmdir /s /q "node_modules"
  if exist "dist\" rmdir /s /q "dist"
)

if not exist "node_modules\" (
  echo.
  echo  Instalando as dependencias de %PROJETO%. Na primeira vez leva alguns minutos...
  if exist package-lock.json (call npm ci --no-audit --no-fund) else (call npm install --no-audit --no-fund)
  if errorlevel 1 goto :falhou
)

if exist ".env.example" if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo  .env criado a partir do .env.example
)

findstr /c:"\"demo\"" package.json >nul
if errorlevel 1 goto :dev

rem a demonstracao serve a pasta dist: gera o build se ainda nao existir
if not exist "dist\" (
  echo.
  echo  Gerando o build...
  call npm run build
  if errorlevel 1 goto :falhou
)
echo.
echo  Abrindo %PROJETO% com dados de demonstracao.
echo  O endereco aparece logo abaixo; segure Ctrl e clique nele. Para parar: Ctrl+C.
echo.
call npm run demo
goto :fim

:dev
echo.
echo  Abrindo %PROJETO%. O endereco aparece logo abaixo
echo  (normalmente http://localhost:5173); segure Ctrl e clique nele. Para parar: Ctrl+C.
echo.
call npm run dev
goto :fim

:sem_node
echo  [ERRO] Node.js nao encontrado.
echo  Instale o Node.js 22 LTS ou mais novo em https://nodejs.org e abra este arquivo de novo.
pause
exit /b 1

:node_antigo
for /f "delims=" %%V in ('node -v') do set "NODEV=%%V"
echo  [ERRO] Seu Node.js e o %NODEV%. Este projeto precisa do 22.13 ou mais novo.
echo  Atualize em https://nodejs.org (versao LTS) e abra este arquivo de novo.
pause
exit /b 1

:falhou
echo.
echo  [ERRO] Algo falhou. Veja as mensagens acima.
echo  Se for problema de dependencia, tente: iniciar.bat --reinstalar
pause
exit /b 1

:fim
echo.
pause
exit /b 0
