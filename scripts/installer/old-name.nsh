; Going on from WaveCut Pro, the app's name up to 1.0.1: one app stays, with the new
; name, and nothing with the old name is left in Windows.

; "D:\Apps\WaveCut Pro" becomes "D:\Apps\Oberon Pro", the folder that is offered.
Function folderWithNewName
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 == "${OLD_NAME}"
    ${GetParent} "$INSTDIR" $0
    StrCpy $INSTDIR "$0\${NAME}"
  ${EndIf}
FunctionEnd

; After the new shortcuts and entries are made, as those go by the old ones.
Function forgetOldName
  ${If} $OldFolder != ""
    Delete "${OLD_START_LINK}"
    Delete "${OLD_DESKTOP_LINK}"
    DeleteRegKey SHCTX "${OLD_PROJECT_KEY}"
    !insertmacro refreshIcons
  ${EndIf}
FunctionEnd
