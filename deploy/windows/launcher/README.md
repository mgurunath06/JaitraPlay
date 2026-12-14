# JaitraPlay.exe launcher

`bin\JaitraPlay.exe` is a small Windows program that runs
`deploy\windows\start-jaitraplay.ps1` with no console window. It finds the repo
as the folder above `bin\`, so keep the exe in `bin\` and put a shortcut to it
on the desktop. A second double-click while the game is open brings the game
window to the front instead of starting another copy.

Rebuild (from Linux/WSL with MinGW):

    x86_64-w64-mingw32-windres launcher.rc -O coff -o launcher.res
    x86_64-w64-mingw32-gcc -municode -mwindows -O2 -s launcher.c launcher.res -o JaitraPlay.exe -luser32

`launcher.rc` expects `jaitra.ico` from `deploy\windows\` in the same folder.
