@echo off
REM Double-click (or pin to Start/taskbar) to launch the Research Panel that lives in WSL.
REM Edit RP_DIR to where you cloned the repository inside WSL.
set RP_DIR=~/alaeddingurel/research-panel
wsl.exe -e bash -lc "cd %RP_DIR% && ./scripts/start.sh"
