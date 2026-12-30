@echo off
rem Builds build\DryDock.asi (32-bit) and the test programs build\standin.exe, game_test.exe, saves_test.exe, alien_test.exe and xray_test.exe. Nothing is installed.
setlocal
cd /d "%~dp0"
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" echo Visual Studio Build Tools 2022 not found. & exit /b 1
set "VS="
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VS=%%i"
if not defined VS echo The C++ workload is not installed. & exit /b 1
call "%VS%\VC\Auxiliary\Build\vcvarsamd64_x86.bat" >nul 2>nul || exit /b 1
if not exist build mkdir build
cl /nologo /std:c++20 /EHsc /O2 /W4 /MT /MP /LD src\main.cpp src\compositor.cpp src\link.cpp src\windows.cpp src\input.cpp src\game.cpp src\saves.cpp src\alien.cpp src\xray.cpp src\xray_draw.cpp /Fo:build\ /Fe:build\DryDock.asi /link d3dcompiler.lib user32.lib dxguid.lib || exit /b 2
cl /nologo /std:c++20 /EHsc /O2 /W3 /MT /D_CRT_SECURE_NO_WARNINGS ..\tests\standin.cpp /Fo:build\ /Fe:build\standin.exe /link d3d11.lib user32.lib dxguid.lib winmm.lib || exit /b 3
cl /nologo /std:c++20 /EHsc /O2 /W4 /MT ..\tests\game.cpp /Fo:build\game_test.obj /Fe:build\game_test.exe || exit /b 4
cl /nologo /std:c++20 /EHsc /O2 /W4 /MT ..\tests\saves.cpp /Fo:build\saves_test.obj /Fe:build\saves_test.exe || exit /b 5
cl /nologo /std:c++20 /EHsc /O2 /W4 /MT ..\tests\alien.cpp /Fo:build\alien_test.obj /Fe:build\alien_test.exe || exit /b 6
cl /nologo /std:c++20 /EHsc /O2 /W4 /MT ..\tests\xray.cpp /Fo:build\xray_test.obj /Fe:build\xray_test.exe /link d3d11.lib d3dcompiler.lib user32.lib || exit /b 7
