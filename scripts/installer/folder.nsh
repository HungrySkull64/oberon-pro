; The folder to install in. Any folder on any drive will do: one that only an
; administrator may write in is installed for everyone on the computer instead.

Var Problem ; what is in the way: "", "admin", "blocked", "long" or "shared"

Function folderPageShown
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^InstallBtn)"
FunctionEnd

; "D:\" and "D:\Apps" become "D:\Oberon Pro" and "D:\Apps\Oberon Pro", so the
; app's files never lie among someone's own.
Function giveAppItsFolder
  ${Do}
    StrCpy $0 $INSTDIR 1 -1
    ${If} $0 != "\"
      ${Break}
    ${EndIf}
    StrCpy $INSTDIR $INSTDIR -1
  ${Loop}
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "${NAME}"
    StrCpy $INSTDIR "$INSTDIR\${NAME}"
  ${EndIf}
FunctionEnd

; $0: "yes" when folders and files can be made in $INSTDIR. Tried for real, in the
; nearest folder that exists, as nothing else tells for sure.
Function canWrite
  StrCpy $1 $INSTDIR
  ${Do}
    ; Not FileExists, which says no to an empty drive
    System::Call 'kernel32::GetFileAttributesW(w "$1\") i .r0'
    ${If} $0 <> -1
      ${Break}
    ${EndIf}
    ${GetParent} "$1" $1
    ${If} $1 == ""
      StrCpy $0 "no"
      Return
    ${EndIf}
  ${Loop}
  StrCpy $1 "$1\${NAME} setup test"
  ClearErrors
  CreateDirectory "$1"
  FileOpen $2 "$1\test" w
  ${If} ${Errors}
    StrCpy $0 "no"
  ${Else}
    FileClose $2
    StrCpy $0 "yes"
  ${EndIf}
  Delete "$1\test"
  RMDir "$1"
FunctionEnd

Function judgeFolder
  StrCpy $Problem ""
  Call giveAppItsFolder

  StrLen $0 "$INSTDIR"
  IntOp $0 $0 + ${LONGEST_FILE}
  ${If} $0 > 258
    StrCpy $Problem "long"
    Return
  ${EndIf}

  ; An app installed for everyone is replaced for everyone.
  ReadRegStr $3 HKLM "${UNINSTALL_KEY}" InstallLocation
  !insertmacro askAccount
  StrCpy $4 $0
  ${If} $3 != ""
  ${AndIf} $ForEveryone != "yes"
    ${If} $4 != "Admin"
      StrCpy $Problem "admin"
      Call canWrite
      ${GetParent} "$INSTDIR" $1
      StrLen $1 $1
      ${If} $0 == "yes"
      ${AndIf} $1 > 2 ; more than a drive, like D:
        ; Whoever can change the folder around it could put another in its place.
        StrCpy $Problem "shared"
      ${EndIf}
      Return
    ${EndIf}
    Call installForEveryone
  ${EndIf}

  Call canWrite
  ${If} $0 != "yes"
    StrCpy $Problem "blocked"
    ${If} $4 != "Admin"
      StrCpy $Problem "admin"
    ${EndIf}
  ${EndIf}
FunctionEnd

; A page that only shows when something is in the way. Back leads to the folder.
Function folderProblem
  Call judgeFolder
  ${If} $Problem == ""
    Abort
  ${EndIf}
  StrCpy $FolderChosen ""

  ${If} $Problem == "admin"
    !insertmacro MUI_HEADER_TEXT "Windows needs your permission" "This folder is protected."
    StrCpy $1 "Only an administrator can install here:$\r$\n$INSTDIR$\r$\n$\r$\nPress Continue and Windows asks if that is all right. ${NAME} is then installed for everyone who uses this computer.$\r$\n$\r$\nOr go back and choose another folder."
  ${ElseIf} $Problem == "long"
    !insertmacro MUI_HEADER_TEXT "Choose another folder" "The name of this one is too long."
    StrCpy $1 "Windows can't handle file names as long as they would get here:$\r$\n$INSTDIR$\r$\n$\r$\nGo back and choose a folder with a shorter name."
  ${ElseIf} $Problem == "shared"
    !insertmacro MUI_HEADER_TEXT "Choose another folder" "Others can change what is in this one."
    StrCpy $1 "${NAME} is installed for everyone who uses this computer, and here others could swap its files:$\r$\n$INSTDIR$\r$\n$\r$\nGo back and choose Program Files, or just a drive, like D:\.$\r$\n$\r$\nTo have it here for yourself only, remove ${NAME} in Windows' settings first and run this setup again."
  ${Else}
    !insertmacro MUI_HEADER_TEXT "Choose another folder" "Nothing can be saved in this one."
    StrCpy $1 "Windows doesn't allow saving here:$\r$\n$INSTDIR$\r$\n$\r$\nThe drive may be missing or read-only. Go back and choose another folder."
  ${EndIf}

  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 100% "$1"
  Pop $0
  GetDlgItem $0 $HWNDPARENT 1
  ${If} $Problem == "admin"
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Continue"
    SendMessage $0 ${BCM_SETSHIELD} 0 1
  ${Else}
    EnableWindow $0 0
  ${EndIf}
  nsDialogs::Show
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${BCM_SETSHIELD} 0 0
FunctionEnd

; Continue: this setup starts itself again as administrator, straight at
; installing. If the person says no to Windows, everything stays as it was.
Function folderProblemLeave
  ${If} $OldFolder != ""
    !insertmacro waitForAppToClose "$OldFolder\${EXE}"
    !insertmacro waitForAppToClose "$OldFolder\${OLD_EXE}"
  ${EndIf}
  Call letOtherSetupStart
  ClearErrors
  ExecShell "runas" "$EXEPATH" "/everyone /D=$INSTDIR"
  ${If} ${Errors}
    Call onlyOneSetup
    Abort
  ${EndIf}
  ; Done from here, as this user: an administrator shouldn't run a program from a
  ; folder that anybody could have put something in.
  ${If} $OldFolder != ""
    !insertmacro removeOldVersion "/moved"
  ${EndIf}
  Quit
FunctionEnd
