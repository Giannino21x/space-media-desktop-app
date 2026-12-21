; Included by electron-builder (buildResources/installer.nsh) into the NSIS installer.
;
; The Start menu shortcut comes back when it is missing. electron-builder keeps existing shortcuts on update and
; reinstall (registry KeepShortcuts=true): it never recreates one that is gone. On 25.11.2026 Giannino's
; «SPACE Media Engine.lnk» (its name then) was gone; neither the auto-update nor running the installer again brought it back, and
; Windows Search showed the app with a blank page as icon. customInstall runs after electron-builder's own
; shortcut step. An existing shortcut is left as it is. The desktop shortcut is not touched: deleting it is a
; choice of the person.
;
; The app's own link (einladung.js): space-media://einladung?t=… from the invitation page opens this app. The scheme is
; the package name (a test build has its own). Written at every install and update, so it points to this exe; removed
; only on uninstall. «--» before the link ends Chromium's switches: nothing in a link can be read as a switch. The
; command is the one Electron's setAsDefaultProtocolClient writes at the start (main.js), so the two never differ.
!macro customInstall
  ${ifNot} ${FileExists} "$newStartMenuLink"
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${endIf}
  WriteRegStr SHCTX "Software\Classes\${APP_PACKAGE_NAME}" "" "URL:${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\${APP_PACKAGE_NAME}" "URL Protocol" ""
  WriteRegStr SHCTX "Software\Classes\${APP_PACKAGE_NAME}\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHCTX "Software\Classes\${APP_PACKAGE_NAME}\shell\open\command" "" '"$appExe" -- "%1"'
  ClearErrors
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
    ; the app's link (customInstall), and the copy the app writes itself at its start (main.js)
    DeleteRegKey SHCTX "Software\Classes\${APP_PACKAGE_NAME}"
    DeleteRegKey HKCU "Software\Classes\${APP_PACKAGE_NAME}"
  ${endIf}
!macroend

; A first installation crashed at random before its window showed (0xC0000005 in System.dll, 21 of 56 tries, 21.12.2026).
; electron-builder's multiUser.nsh asks Windows for the per-user program folder when no earlier location is registered and
; then copies ${NSIS_MAX_STRLEN} characters out of a text of about 40: the read can run past the end of the memory. The
; answer is not even used, the folder is always the one below. With the location registered first that step is skipped,
; as on every update. The installation writes the same value a moment later; an existing one is left as it is.
!ifndef BUILD_UNINSTALLER
!macro preInit
  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $R0 == ""
    WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LocalAppData\Programs\${APP_FILENAME}"
  ${endIf}
!macroend
!endif
