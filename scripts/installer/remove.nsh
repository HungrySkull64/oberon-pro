; Removing the app. Only its own files go (removeAppFiles, in files.nsh, lists
; them), so anything a person has saved in its folder stays.
;   /S       without asking
;   /update  another version follows: also keep shortcuts and entries in Windows
;   /moved   it follows for all users: only keep the lighter copies of videos

; Runs the uninstaller of the version in $OldFolder and waits for it.
!macro removeOldVersion HOW
  !insertmacro removeWith "${REMOVER}" ${HOW}
  !insertmacro removeWith "${OLD_REMOVER}" ${HOW}
!macroend

!macro removeWith PROGRAM HOW
  ${If} ${FileExists} "$OldFolder\${PROGRAM}"
    ClearErrors
    ExecWait '"$OldFolder\${PROGRAM}" /S ${HOW} _?=$OldFolder' $0
    ${If} ${Errors}
    ${OrIf} $0 <> 0
      MessageBox MB_OK|MB_ICONSTOP "The ${NAME} that is here now could not be removed:$\r$\n$OldFolder$\r$\n$\r$\nRestart your computer and run this setup again." /SD IDOK
      SetErrorLevel 6
      Quit
    ${EndIf}
    ; It can't remove itself while it runs.
    Delete "$OldFolder\${PROGRAM}"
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
  !insertmacro waitForAppToClose "$INSTDIR\${EXE}"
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
      RMDir /r "$LOCALAPPDATA\${OLD_NAME}\Light copies" ; if the app hasn't moved them yet
      RMDir "$LOCALAPPDATA\${OLD_NAME}"
      ; The sealed room FFmpeg runs in (engine/core/src/ffmpeg/sealed.rs)
      System::Call 'userenv::DeleteAppContainerProfile(w "HungrySkullMedia.OberonPro.FFmpeg")'
    ${EndIf}
  ${EndIf}
SectionEnd

!macro forgetEnding ENDING
  ReadRegStr $0 SHCTX "${ENDING}" ""
  ${If} $0 == "${PROJECT_TYPE}"
    DeleteRegKey SHCTX "${ENDING}"
  ${EndIf}
!macroend

; Unless projects are opened by another copy of the app by now.
Function un.forgetProjectType
  ReadRegStr $0 SHCTX "${PROJECT_KEY}\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${EXE}" "%1"'
    DeleteRegKey SHCTX "${PROJECT_KEY}"
    !insertmacro forgetEnding "${PROJECT_ENDING}"
    !insertmacro forgetEnding "${OLD_ENDING}"
  ${EndIf}
  !insertmacro refreshIcons
FunctionEnd
