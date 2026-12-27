@echo off
rem Starts DryDock from this folder, for working on it. Its icon appears beside the Windows clock; quit it from there.
set ELECTRON_RUN_AS_NODE=
start "" "%~dp0host\node_modules\electron\dist\electron.exe" "%~dp0host"
