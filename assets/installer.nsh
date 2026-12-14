; Included by electron-builder (buildResources/installer.nsh) into the NSIS installer.
;
; The Start menu shortcut comes back when it is missing. electron-builder keeps existing shortcuts on update and
; reinstall (registry KeepShortcuts=true): it never recreates one that is gone. On 25.11.2026 Giannino's
; «SPACE Media Engine.lnk» was gone; neither the auto-update nor running the installer again brought it back, and
; Windows Search showed the app with a blank page as icon. customInstall runs after electron-builder's own
; shortcut step. An existing shortcut is left as it is. The desktop shortcut is not touched: deleting it is a
; choice of the person.
!macro customInstall
  ${ifNot} ${FileExists} "$newStartMenuLink"
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${endIf}
!macroend

; The agent's tools (laufzeit.js: Claude, Python, PDF tools, Git Bash, about 1 GB) live outside the install folder in
; %LOCALAPPDATA%\<package name>\laufzeit, the same name app.getName() gives (package.json has no top-level productName).
; Removing the app removes them too. An update runs the old uninstaller with --updated: then they stay, so the new
; version does not download them again.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endIf}
    RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}\laufzeit"
    ; the folder above only when nothing else is in it (RMDir without /r)
    RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}"
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
