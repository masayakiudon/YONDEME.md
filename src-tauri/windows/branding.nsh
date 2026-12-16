; Preserve the installer registry key, executable path and AppUserModelID.
!define YONDEME_DISPLAY_NAME "YONDEME"

!macro YondemeMigrateStartShortcut directory
  !insertmacro IsShortcutTarget "${directory}\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $ShortcutTargetMatches
  ${If} $ShortcutTargetMatches = 1
    ${IfNot} ${FileExists} "${directory}\${YONDEME_DISPLAY_NAME}.lnk"
      ; Rename the actual shortcut to retain its target and AppUserModelID.
      Rename "${directory}\${PRODUCTNAME}.lnk" "${directory}\${YONDEME_DISPLAY_NAME}.lnk"
    ${Else}
      !insertmacro IsShortcutTarget "${directory}\${YONDEME_DISPLAY_NAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      Pop $ShortcutTargetMatches
      ${If} $ShortcutTargetMatches = 1
        Delete "${directory}\${PRODUCTNAME}.lnk"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro YondemeRemoveStartShortcut directory
  !insertmacro IsShortcutTarget "${directory}\${YONDEME_DISPLAY_NAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $ShortcutTargetMatches
  ${If} $ShortcutTargetMatches = 1
    !insertmacro UnpinShortcut "${directory}\${YONDEME_DISPLAY_NAME}.lnk"
    Delete "${directory}\${YONDEME_DISPLAY_NAME}.lnk"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${YONDEME_DISPLAY_NAME}"
  !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
  !insertmacro YondemeMigrateStartShortcut "$SMPROGRAMS"
  ${If} $AppStartMenuFolder != ""
    !insertmacro YondemeMigrateStartShortcut "$SMPROGRAMS\$AppStartMenuFolder"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
    !insertmacro YondemeRemoveStartShortcut "$SMPROGRAMS"
    ${If} $AppStartMenuFolder != ""
      !insertmacro YondemeRemoveStartShortcut "$SMPROGRAMS\$AppStartMenuFolder"
      RMDir "$SMPROGRAMS\$AppStartMenuFolder"
    ${EndIf}
  ${EndIf}
!macroend
