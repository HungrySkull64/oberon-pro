; The last page's two boxes: open the app, and a desktop icon. Included after the
; page, as its variables don't exist before it.

; The last page's second box is the finish page's spare one, for a "readme".
; It starts ticked, or for an update as the desktop is now.
Function desktopIconShown
  ${If} $OldFolder != ""
  ${AndIfNot} ${FileExists} "${DESKTOP_LINK}"
    ${NSD_Uncheck} $mui.FinishPage.ShowReadme
  ${EndIf}
FunctionEnd

Function desktopIconChosen
  ${NSD_GetState} $mui.FinishPage.ShowReadme $0
  ${If} $0 == ${BST_CHECKED}
    !insertmacro makeLink "${DESKTOP_LINK}"
  ${Else}
    Delete "${DESKTOP_LINK}"
  ${EndIf}
  !insertmacro refreshIcons
FunctionEnd

Function desktopIconDone ; nothing left to do, but the page wants one
FunctionEnd

; Through Explorer, so the app never runs as administrator, even when setup does:
; then files couldn't be dragged into it.
Function openApp
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd
