Unicode true
RequestExecutionLevel user
Name "JAITRA Play"
OutFile "..\..\dist-installer\JaitraPlay-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\JaitraPlay"
Icon "jaitra.ico"
SetCompressor zlib
ShowInstDetails show
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\JaitraPlay"
!define PS "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
!define FLAGS "-NoProfile -NonInteractive -ExecutionPolicy Bypass"

Section
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\JaitraPlay"
  SetOutPath "$INSTDIR"
  File "..\..\package.json" "..\..\pyproject.toml" "..\..\uv.lock"
  SetOutPath "$INSTDIR\deploy\windows"
  File "${UV}"
  File "jaitra.ico" "setup-installed.ps1" "start-jaitraplay.ps1" "require-uv.ps1"
  File "install-core.ps1" "uninstall-core.ps1" "run-core.ps1"
  SetOutPath "$INSTDIR\deploy\scripts"
  File "..\scripts\setup-voice.py" "..\scripts\setup_faces.py"
  SetOutPath "$INSTDIR\deploy\config"
  File "..\config\config.example.yaml"
  SetOutPath "$INSTDIR\docs"
  File "..\..\docs\jl logo.jpg" "..\..\docs\CHARACTER_BIBLE.md"
  SetOutPath "$INSTDIR\apps\core\jaitra_core"
  File /r /x __pycache__ "..\..\apps\core\jaitra_core\*"
  SetOutPath "$INSTDIR\apps\ui\public\camera\vendor"
  File "..\..\dist\ui\camera\vendor\face.tflite"
  SetOutPath "$INSTDIR\content"
  File /r "..\..\content\*"
  SetOutPath "$INSTDIR\migrations"
  File "..\..\migrations\*.sql"
  SetOutPath "$INSTDIR\dist\ui"
  File /r "..\..\dist\ui\*"
  SetOutPath "$INSTDIR\dist-electron"
  File "..\..\dist-electron\*.js" "..\..\dist-electron\preload.cjs" "..\..\dist-electron\core-version.txt"
  SetOutPath "$INSTDIR\node_modules\electron\dist"
  File /r "..\..\node_modules\electron\dist\*"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "JAITRA Play"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  DetailPrint "Installing Python, Core, speech and face models. Internet required."
  nsExec::ExecToLog '"${PS}" ${FLAGS} -File "$INSTDIR\deploy\windows\setup-installed.ps1"'
  Pop $0
  StrCmp $0 0 ready
    SetErrorLevel 1
    Abort "Setup failed. See details above. Run setup again to retry or remove via Installed apps."
  ready:
  CreateShortcut "$SMPROGRAMS\JAITRA Play.lnk" "${PS}" '${FLAGS} -WindowStyle Hidden -File "$INSTDIR\deploy\windows\start-jaitraplay.ps1"' "$INSTDIR\deploy\windows\jaitra.ico"
  CreateShortcut "$DESKTOP\JAITRA Play.lnk" "${PS}" '${FLAGS} -WindowStyle Hidden -File "$INSTDIR\deploy\windows\start-jaitraplay.ps1"' "$INSTDIR\deploy\windows\jaitra.ico"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\JaitraPlay"
  nsExec::ExecToLog '"${PS}" ${FLAGS} -File "$INSTDIR\deploy\windows\setup-installed.ps1" -Remove'
  Pop $0
  StrCmp $0 0 clean
    Abort "Could not remove the logon task."
  clean:
  Delete "$SMPROGRAMS\JAITRA Play.lnk"
  Delete "$DESKTOP\JAITRA Play.lnk"
  DeleteRegKey HKCU "${KEY}"
  SetOutPath "$TEMP"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\pyproject.toml"
  Delete "$INSTDIR\uv.lock"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\.venv"
  RMDir /r "$INSTDIR\python"
  RMDir /r "$INSTDIR\apps"
  RMDir /r "$INSTDIR\content"
  RMDir /r "$INSTDIR\migrations"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\dist"
  RMDir /r "$INSTDIR\dist-electron"
  RMDir /r "$INSTDIR\docs"
  RMDir /r "$INSTDIR\deploy"
  RMDir "$INSTDIR"
SectionEnd
