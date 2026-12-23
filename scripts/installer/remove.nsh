; Removing the app. Only its own files go (removeAppFiles, in files.nsh, lists
; them), so anything a person has saved in its folder stays.
;   /S       without asking
;   /update  another version follows: also keep shortcuts and entries in Windows
;   /moved   it follows for all users: only keep the lighter copies of videos

; Runs the uninstaller of the version in $OldFolder and waits for it.
!macro removeOldVersion HOW
  ${If} ${FileExists} "$OldFolder\${REMOVER}"
    ClearErrors
    ExecWait '"$OldFolder\${REMOVER}" /S ${HOW} _?=$OldFolder' $0
    ${If} ${Errors}
    ${OrIf} $0 <> 0
      MessageBox MB_OK|MB_ICONSTOP "The ${NAME} that is here now could not be removed:$\r$\n$OldFolder$\r$\n$\r$\nRestart your computer and run this setup again." /SD IDOK
      SetErrorLevel 6
      Quit
    ${EndIf}
    ; It can't remove itself while it runs.
    Delete "$OldFolder\${REMOVER}"
    RMDir "$OldFolder"
  ${EndIf}
!macroend

Var Update
Var Moved

Function un.onInit
  SetRegView 64
  ${GetParameters} $1
  ClearErrors
  ${GetOptions} $1 "/update" $0
  ${IfNot} ${Errors}
    StrCpy $Update "yes"
  ${EndIf}
  ClearErrors
  ${GetOptions} $1 "/moved" $0
  ${IfNot} ${Errors}
    StrCpy $Moved "yes"
  ${EndIf}

  ReadRegStr $0 HKLM "${UNINSTALL_KEY}" InstallLocation
  ${If} $0 == $INSTDIR
    SetShellVarContext all
    !insertmacro askAccount
    ${If} $0 != "Admin"
      StrCpy $0 ""
      ${If} ${Silent}
        StrCpy $0 "/S"
      ${EndIf}
      ExecShell "runas" "$INSTDIR\${REMOVER}" "$0"
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Uninstall"
  !insertmacro waitForAppToClose "$INSTDIR"
  SetOutPath "$TEMP" ; or the folder would be in use
  !insertmacro removeAppFiles
  Delete "$INSTDIR\${REMOVER}"
  RMDir "$INSTDIR" ; only if nothing is left in it

  ${If} $Update != "yes"
    Delete "${START_LINK}"
    Delete "${DESKTOP_LINK}"
    DeleteRegKey SHCTX "${UNINSTALL_KEY}"
    Call un.forgetProjectType
    ${If} $Moved != "yes"
      ; Lighter copies of videos, which the app makes by itself (light-copies.js)
      SetShellVarContext current
      RMDir /r "$LOCALAPPDATA\${NAME}\Light copies"
      RMDir "$LOCALAPPDATA\${NAME}"
    ${EndIf}
  ${EndIf}
SectionEnd

; Unless projects are opened by another copy of the app by now.
Function un.forgetProjectType
  ReadRegStr $0 SHCTX "${PROJECT_KEY}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${EXE}" "%1"'
    DeleteRegKey SHCTX "${PROJECT_KEY}"
    ReadRegStr $0 SHCTX "${PROJECT_ENDING}" ""
    ${If} $0 == "${PROJECT_TYPE}"
      DeleteRegKey SHCTX "${PROJECT_ENDING}"
    ${EndIf}
  ${EndIf}
  !insertmacro refreshIcons
FunctionEnd
