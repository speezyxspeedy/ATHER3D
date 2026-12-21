@echo off
title Aether3D - VANGUARD ZERO (External Launcher)
pushd "%~dp0"

echo [1/2] Building Aether3D workspace packages...
call corepack pnpm build
if errorlevel 1 (
  echo.
  echo Build failed. Trying local Vite launch anyway...
)

echo.
echo [2/2] Starting Vite server on http://127.0.0.1:5173/fps.html ...
call .\node_modules\.bin\vite.cmd examples/web --host 127.0.0.1 --port 5173 --open /fps.html
if errorlevel 1 (
  echo.
  echo Failed to start Vite server. Ensure Node.js ^>= 22 and pnpm dependencies are installed.
  pause
)
popd
