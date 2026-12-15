; Rename the visible Installed Apps entry, not the existing upgrade key.
!define YONDEME_DISPLAY_NAME "YONDEME.md"

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${YONDEME_DISPLAY_NAME}"
!macroend
