; The Windows install wizard: license, folder, install, and a last page that
; offers a desktop icon and to open the app. Built by scripts/installer.js, which
; also makes files.nsh (what the app consists of) and license.txt.
;
; It installs for this Windows user, without an administrator. Only a folder that
; Windows protects, like Program Files, needs one; then it is installed for
; everyone on the computer (see folder.nsh).
;
; Without the wizard: Setup.exe /S /D=D:\Any folder   (/D goes last, no quotes)
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
; Files go straight from the setup to the chosen folder. Other ways to compress
; are smaller but take ten minutes to build (lzma), or unpack everything on the
; system drive first (/SOLID), so a full C: would stop an install on D:.
SetCompressor zlib

!define NAME "Oberon Pro"
!define COMPANY "HungrySkullMedia"
!define EXE "${NAME}.exe"
!define REMOVER "Uninstall ${NAME}.exe"
; What the app was called up to 1.0.1. Setup replaces that version like any other.
!define OLD_NAME "WaveCut Pro"
!define OLD_EXE "${OLD_NAME}.exe"
!define OLD_REMOVER "Uninstall ${OLD_NAME}.exe"
; Never change these two: new versions find the installed one by them,
; also one with the old name.
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WaveCutPro"
!define SETUP_MUTEX "WaveCutProSetup"

Name "${NAME}"
OutFile "${OUT}"
BrandingText "${NAME} ${VERSION}"
; A bare drive (D:\) may be picked. Without this, Install is greyed out there.
AllowRootDirInstall true
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey CompanyName "${COMPANY}"
VIAddVersionKey LegalCopyright "Copyright (c) 2026 ${COMPANY}"

!include MUI2.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include WinVer.nsh
!include x64.nsh

Var ForEveryone ; "yes": for all users of the computer, as administrator
Var FolderChosen ; "yes": the wizard already ran up to there, before asking for an administrator
Var OldFolder ; where this kind of install (one user, or everyone) is now, if it is
Var Mutex

!include "${GENERATED}\files.nsh"
!include "windows.nsh"
!include "shortcuts.nsh"
!include "remove.nsh"
!include "folder.nsh"
!include "lock.nsh"
!include "old-name.nsh"

!define MUI_ICON "${ROOT}\build\icon.ico"
!define MUI_UNICON "${ROOT}\build\icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${ROOT}\build\installer-header.bmp"
!define MUI_HEADERIMAGE_BITMAP_STRETCH AspectFitHeight
!define MUI_WELCOMEFINISHPAGE_BITMAP "${ROOT}\build\installer-side.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP_STRETCH AspectFitHeight

!define MUI_PAGE_CUSTOMFUNCTION_PRE skipWhenChosen
!insertmacro MUI_PAGE_LICENSE "${GENERATED}\license.txt"

!define MUI_PAGE_CUSTOMFUNCTION_PRE skipWhenChosen
!define MUI_PAGE_CUSTOMFUNCTION_SHOW folderPageShown
!define MUI_DIRECTORYPAGE_TEXT_TOP "Choose any folder or drive. ${NAME} gets a folder of its own there, called $\"${NAME}$\"."
!insertmacro MUI_PAGE_DIRECTORY

Page custom folderProblem folderProblemLeave

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "${NAME} is ready"
!define MUI_FINISHPAGE_TEXT "It is installed in:$\r$\n$INSTDIR"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME} now"
!define MUI_FINISHPAGE_RUN_FUNCTION openApp
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Put an icon on the desktop"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION desktopIconDone
!define MUI_PAGE_CUSTOMFUNCTION_SHOW desktopIconShown
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE desktopIconChosen
!insertmacro MUI_PAGE_FINISH
!include "last-page.nsh"

!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes ${NAME} from your computer. Your projects, videos and settings stay."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "${NAME} needs 64-bit Windows 10 or newer." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  SetRegView 64

  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/everyone" $1
  ${IfNot} ${Errors}
    Call installForEveryone
    StrCpy $FolderChosen "yes"
  ${Else}
    ReadRegStr $OldFolder SHCTX "${UNINSTALL_KEY}" InstallLocation
  ${EndIf}
  Call onlyOneSetup

  ${If} $INSTDIR == "" ; no /D
    StrCpy $INSTDIR $OldFolder
    ${If} $INSTDIR == ""
      ReadRegStr $INSTDIR HKLM "${UNINSTALL_KEY}" InstallLocation
    ${EndIf}
    ${If} $INSTDIR == ""
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${NAME}"
    ${EndIf}
    Call folderWithNewName
  ${EndIf}
FunctionEnd

Function installForEveryone
  StrCpy $ForEveryone "yes"
  SetShellVarContext all
  ReadRegStr $OldFolder SHCTX "${UNINSTALL_KEY}" InstallLocation
FunctionEnd

Function skipWhenChosen
  ${If} $FolderChosen == "yes"
    Abort
  ${EndIf}
FunctionEnd

Section "Install"
  ${If} ${Silent}
    Call judgeFolder
    ${If} $Problem != ""
      SetErrorLevel 3
      Quit
    ${EndIf}
  ${EndIf}

  !insertmacro waitForAppToClose "$INSTDIR\${EXE}"
  ${If} $OldFolder != ""
    !insertmacro waitForAppToClose "$OldFolder\${EXE}"
    !insertmacro waitForAppToClose "$OldFolder\${OLD_EXE}"
  ${EndIf}
  Call lockForEveryone ; before anything is removed, as it can fail
  ${If} $OldFolder != ""
    !insertmacro removeOldVersion "/update"
    Call lockForEveryone ; again, as the folder may have gone with the old version
  ${EndIf}
  Call clearFolder

  SetOutPath "$INSTDIR"
  !insertmacro installAppFiles
  WriteUninstaller "$INSTDIR\${REMOVER}"
  Call addShortcuts
  Call openProjectsByDoubleClick
  Call forgetOldName
  Call listInWindows
SectionEnd

; Settings > Apps shows this, and removes the app with it.
Function listInWindows
  WriteRegStr SHCTX "${UNINSTALL_KEY}" DisplayName "${NAME}"
  WriteRegStr SHCTX "${UNINSTALL_KEY}" DisplayVersion "${VERSION}"
  WriteRegStr SHCTX "${UNINSTALL_KEY}" DisplayIcon "$INSTDIR\${EXE},0"
  WriteRegStr SHCTX "${UNINSTALL_KEY}" Publisher "${COMPANY}"
  WriteRegStr SHCTX "${UNINSTALL_KEY}" InstallLocation "$INSTDIR"
  WriteRegStr SHCTX "${UNINSTALL_KEY}" UninstallString '"$INSTDIR\${REMOVER}"'
  WriteRegStr SHCTX "${UNINSTALL_KEY}" QuietUninstallString '"$INSTDIR\${REMOVER}" /S'
  WriteRegStr SHCTX "${UNINSTALL_KEY}" URLInfoAbout "https://github.com/HungrySkull64/oberon-pro"
  WriteRegDWORD SHCTX "${UNINSTALL_KEY}" NoModify 1
  WriteRegDWORD SHCTX "${UNINSTALL_KEY}" NoRepair 1
  SectionGetSize 0 $0
  WriteRegDWORD SHCTX "${UNINSTALL_KEY}" EstimatedSize $0
FunctionEnd
