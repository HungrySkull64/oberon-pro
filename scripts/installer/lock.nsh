; Installed for everyone, the app is opened by all who use the computer, and an
; administrator runs its uninstaller. So nobody else may change its files. Windows sees
; to that in Program Files; in a folder anywhere else, setup does.

; $0: "yes" when $INSTDIR lies in Program Files
Function inProgramFiles
  StrCpy $0 "no"
  StrLen $1 "$PROGRAMFILES64\"
  StrCpy $2 "$INSTDIR" $1
  ${If} $2 == "$PROGRAMFILES64\"
    StrCpy $0 "yes"
  ${EndIf}
  StrLen $1 "$PROGRAMFILES32\"
  StrCpy $2 "$INSTDIR" $1
  ${If} $2 == "$PROGRAMFILES32\"
    StrCpy $0 "yes"
  ${EndIf}
FunctionEnd

; Runs Windows' own tool for permissions on $INSTDIR. $0: "0" when it worked.
!macro icacls WHAT
  nsExec::Exec '"$SYSDIR\icacls.exe" "$INSTDIR" ${WHAT}'
  Pop $0
!macroend

; Administrators and Windows itself may do anything in the folder; everyone else may only
; read and open what is in it, as in Program Files. By number, as the names of these
; groups are in Windows' own language: administrators, Windows, users, and boxed-in apps.
!define ADMINS "*S-1-5-32-544"
!define FULL "(OI)(CI)F"
!define READ "(OI)(CI)RX"
!define RIGHTS "${ADMINS}:${FULL} *S-1-5-18:${FULL} *S-1-5-32-545:${READ} *S-1-15-2-1:${READ} *S-1-15-2-2:${READ}"

; Makes $INSTDIR and locks it. $0: "0" when it is locked.
Function lockFolder
  CreateDirectory "$INSTDIR"
  ; Not when it only points to another folder, which could be anybody's or Windows' own.
  System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR") i .r0'
  IntOp $1 $0 & 0x400
  ${If} $0 = -1
  ${OrIf} $1 <> 0
    StrCpy $0 "error"
    Return
  ${EndIf}
  ; The owner first: an owner could undo the rest.
  !insertmacro icacls "/setowner ${ADMINS}"
  ${If} $0 == "0"
    !insertmacro icacls "/reset"
  ${EndIf}
  ${If} $0 == "0"
    !insertmacro icacls "/inheritance:r /grant:r ${RIGHTS}"
  ${EndIf}
FunctionEnd

Function lockForEveryone
  ${If} $ForEveryone != "yes"
    Return
  ${EndIf}
  Call inProgramFiles
  ${If} $0 == "yes"
    Return
  ${EndIf}
  Call lockFolder
  ${If} $0 != "0"
    RMDir "$INSTDIR" ; only if it is empty
    MessageBox MB_OK|MB_ICONSTOP "This folder can't be protected from other people who use this computer:$\r$\n$INSTDIR$\r$\n$\r$\nRun this setup again and choose another one, like Program Files." /SD IDOK
    SetErrorLevel 7
    Quit
  ${EndIf}
FunctionEnd

; What somebody else put in the folder before it was locked. A file with the name of one of
; the app's goes: written over, it would still be theirs. The app would load any other .dll
; beside it, so those get another name.
Function clearFolder
  ${If} $ForEveryone != "yes"
    Return
  ${EndIf}
  !insertmacro removeAppFiles
  Delete "$INSTDIR\${REMOVER}"
  FindFirst $0 $1 "$INSTDIR\*.dll"
  ${DoWhile} $1 != ""
    Rename "$INSTDIR\$1" "$INSTDIR\$1.old"
    FindNext $0 $1
  ${Loop}
  FindClose $0
FunctionEnd
