; The Start menu, the desktop icon, and opening projects with a double-click.

!define START_LINK "$SMPROGRAMS\${NAME}.lnk"
!define DESKTOP_LINK "$DESKTOP\${NAME}.lnk"

; The same entries as src/main/file-type.js, which turns this on and off in the app.
!define PROJECT_ENDING "Software\Classes\.wavecut"
!define PROJECT_TYPE "WaveCutPro.Project"
!define PROJECT_KEY "Software\Classes\${PROJECT_TYPE}"

!macro refreshIcons
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro makeLink LINK
  SetOutPath "$INSTDIR" ; the folder the app starts in
  CreateShortcut "${LINK}" "$INSTDIR\${EXE}"
!macroend

; An update follows the desktop icon to the new folder, and leaves it out if the
; person has removed it.
Function addShortcuts
  !insertmacro makeLink "${START_LINK}"
  ${If} ${FileExists} "${DESKTOP_LINK}"
    !insertmacro makeLink "${DESKTOP_LINK}"
  ${EndIf}
FunctionEnd

; An update leaves this off if it was turned off in the app.
Function openProjectsByDoubleClick
  ReadRegStr $0 SHCTX "${PROJECT_KEY}\shell\open\command" ""
  ${If} $OldFolder != ""
  ${AndIf} $0 == ""
    Return
  ${EndIf}
  WriteRegStr SHCTX "${PROJECT_KEY}" "" "${NAME} project"
  WriteRegStr SHCTX "${PROJECT_KEY}\DefaultIcon" "" '"$INSTDIR\${EXE}",0'
  WriteRegStr SHCTX "${PROJECT_KEY}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  WriteRegStr SHCTX "${PROJECT_ENDING}" "" "${PROJECT_TYPE}"
  !insertmacro refreshIcons
FunctionEnd
