# Uses the install wizard the way a person does: reads its pages and presses its
# buttons. Called by install-wizard.js with a file of steps, one after another:
#   { "see": "text on the page", "folder": "D:\\", "tick": ["text"], "untick": ["text"],
#     "picture": "file.png", "press": "Install" }
# "greyed": "Install" checks that a button can't be pressed. Prints what it saw.
param([string]$Steps)
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class Win {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each f, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, StringBuilder l, int flags, int ms, out IntPtr r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int flags);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(int what, int x, int y, int data, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Text(IntPtr h) { var s = new StringBuilder(4096); IntPtr r; SendMessageTimeout(h, 0x0D, (IntPtr)4096, s, 2, 2000, out r); return s.ToString(); }
  public static void SetText(IntPtr h, string t) { SendMessage(h, 0x0C, IntPtr.Zero, t); }
  // In front of everything, without moving or resizing
  public static void ToFront(IntPtr h) { SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 3); }
  // With the real mouse: buttons don't always take a click that is only a message
  public static void Click(IntPtr h) {
    RECT r; GetWindowRect(h, out r);
    SetCursorPos((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2);
    System.Threading.Thread.Sleep(100);
    mouse_event(2, 0, 0, 0, IntPtr.Zero);
    mouse_event(4, 0, 0, 0, IntPtr.Zero);
  }
  // Dialogs of the setup and the uninstaller, the newest on top first
  public static List<IntPtr> Dialogs() {
    var found = new List<IntPtr>();
    EnumWindows((h, p) => { if (IsWindowVisible(h) && Class(h) == "#32770" && Text(h).StartsWith("WaveCut Pro")) found.Add(h); return true; }, IntPtr.Zero);
    return found;
  }
  public static List<IntPtr> Parts(IntPtr d) {
    var found = new List<IntPtr>();
    EnumChildWindows(d, (h, p) => { if (IsWindowVisible(h)) found.Add(h); return true; }, IntPtr.Zero);
    return found;
  }
}
'@

function Label($part) { ([Win]::Text($part) -replace '&', '') }

# The dialog that shows a text, once it does
function Find-Page([string]$text) {
  $until = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $until) {
    foreach ($dialog in [Win]::Dialogs()) {
      foreach ($part in [Win]::Parts($dialog)) {
        if ((Label $part).Contains($text)) { return $dialog }
      }
    }
    Start-Sleep -Milliseconds 150
  }
  $seen = foreach ($dialog in [Win]::Dialogs()) { foreach ($part in [Win]::Parts($dialog)) { Label $part } }
  throw "'$text' never showed. On screen: $($seen -join ' | ')"
}

function Find-Button($dialog, [string]$text) {
  foreach ($part in [Win]::Parts($dialog)) {
    if ([Win]::Class($part) -eq 'Button' -and (Label $part).Trim(' ', '<', '>') -eq $text) { return $part }
  }
  throw "There is no button '$text'"
}

function Set-Box($dialog, [string]$text, [bool]$on) {
  $box = Find-Button $dialog $text
  $now = [Win]::SendMessage($box, 0xF0, [IntPtr]::Zero, [IntPtr]::Zero) -eq [IntPtr]1
  Write-Output "'$text' was $(if ($now) { 'ticked' } else { 'not ticked' })"
  if ($now -ne $on) { [void][Win]::SendMessage($box, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero) }
}

function Save-Picture($dialog, [string]$file) {
  $r = New-Object Win+RECT
  [void][Win]::GetWindowRect($dialog, [ref]$r)
  $picture = New-Object System.Drawing.Bitmap ($r.Right - $r.Left), ($r.Bottom - $r.Top)
  $canvas = [System.Drawing.Graphics]::FromImage($picture)
  $canvas.CopyFromScreen($r.Left, $r.Top, 0, 0, $picture.Size)
  $picture.Save($file)
}

foreach ($step in (Get-Content -Raw -Encoding UTF8 $Steps | ConvertFrom-Json)) {
  $dialog = Find-Page $step.see
  Write-Output "saw '$($step.see)'"
  [Win]::ToFront($dialog)
  Start-Sleep -Milliseconds 400
  if ($step.folder) {
    $box = [Win]::Parts($dialog) | Where-Object { [Win]::Class($_) -eq 'Edit' } | Select-Object -First 1
    [Win]::SetText($box, $step.folder)
    Start-Sleep -Milliseconds 300
  }
  foreach ($box in $step.tick) { Set-Box $dialog $box $true }
  foreach ($box in $step.untick) { Set-Box $dialog $box $false }
  if ($step.picture) { Save-Picture $dialog $step.picture }
  if ($step.greyed -and [Win]::IsWindowEnabled((Find-Button $dialog $step.greyed))) { throw "'$($step.greyed)' can be pressed" }
  if ($step.press) {
    $button = Find-Button $dialog $step.press
    if (-not [Win]::IsWindowEnabled($button)) { throw "'$($step.press)' is greyed out" }
    [Win]::Click($button)
  }
}
