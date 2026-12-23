; Things asked of Windows, for the wizard and the uninstaller.

; $0: "Admin" when this program runs as administrator
!macro askAccount
  UserInfo::GetAccountType
  Pop $0
!macroend

; A running app can't be replaced. It is never closed from here, because there may
; be unsaved work in it: the person closes it and presses Retry. Windows itself
; can hold on to an app for some seconds after it closed (likely a virus scan), so
; asking waits 3 seconds, and giving up without a wizard, with nobody to ask, 30.
!macro waitForAppToClose FOLDER
  !define LABEL "app_${__COUNTER__}"
  StrCpy $1 10 ; how often to look again
  ${If} ${Silent}
    StrCpy $1 100
  ${EndIf}
  ${LABEL}_look:
  ${If} ${FileExists} "${FOLDER}\${EXE}"
    ClearErrors
    FileOpen $0 "${FOLDER}\${EXE}" a
    ${If} ${Errors}
      ${If} $1 > 0
        IntOp $1 $1 - 1
        Sleep 300
        Goto ${LABEL}_look
      ${EndIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME} is still open.$\r$\n$\r$\nSave your work, close it, and press Retry." /SD IDCANCEL IDRETRY ${LABEL}_look
      SetErrorLevel 4
      Quit
    ${EndIf}
    FileClose $0
  ${EndIf}
  !undef LABEL
!macroend

; Two setups at once would get in each other's way. Say so: one may be hidden. The
; first moments are for a setup that has just handed over to this one (folder.nsh).
Function onlyOneSetup
  StrCpy $1 0
  try:
  System::Call 'kernel32::CreateMutexW(p 0, i 1, w "${SETUP_MUTEX}") p .r2 ?e'
  Pop $0
  StrCpy $Mutex $2
  ${If} $0 = 183 ; there is one already
    Call letOtherSetupStart
    IntOp $1 $1 + 1
    ${If} $1 < 20
      Sleep 250
      Goto try
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Another ${NAME} setup is already open, maybe behind another window.$\r$\n$\r$\nFinish or close it, and press Retry. If you can't find it, restart your computer." /SD IDCANCEL IDRETRY try
    SetErrorLevel 5
    Quit
  ${EndIf}
FunctionEnd

Function letOtherSetupStart
  System::Call 'kernel32::CloseHandle(p $Mutex)'
FunctionEnd
