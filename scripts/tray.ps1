# SPDX-License-Identifier: GPL-3.0-or-later
# tray.ps1
# The NotesBook tray icon. The service starts it (through run-hidden.js, so no window appears);
# it talks to the service over the local control connection described in control.json.
#
#   the logo alone: running, nothing to see   blue dot: something is ready (the weekly review)
#   amber dot: something needs doing          red dot: a refresh failed, or the service stopped / isn't answering
#
# What needs attention (the service's attention list, see src/attention.ts) is listed at the top of the menu;
# each amber or red item shows a balloon once. The ids already shown are kept in tray-notified.json in the
# state folder, so a restart doesn't show them again; an id that goes away is forgotten, so it shows again if
# it comes back.
#
# Windows PowerShell 5.1 and Windows Forms only. Keep this file ASCII: PowerShell 5.1 reads
# scripts saved without a byte order mark in the ANSI code page.

param([Parameter(Mandatory = $true)][string]$StateDir)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

# One tray icon at a time: a second one exits (the first picks up a restarted service by itself).
# It waits a moment first, in case the first one is just closing.
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\notesbook-os-tray', [ref]$created)
if (-not $created) {
  try { $owned = $mutex.WaitOne(3000) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
  if (-not $owned) { exit 0 }
}

# The balloons show as NotesBook, with its logo, and not as "Windows PowerShell": the tray gets its own app ID, whose
# name and icon are registered for the current user. The key is rewritten at each start, so a moved copy of NotesBook
# keeps its icon; uninstalling removes it.
$appId = 'NotesBook.Tray'
try {
  Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
namespace NotesBook { public static class AppId {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
} }
'@
  $appKey = "HKCU:\Software\Classes\AppUserModelId\$appId"
  $null = New-Item -Path $appKey -Force
  Set-ItemProperty -Path $appKey -Name DisplayName -Value 'NotesBook'
  Set-ItemProperty -Path $appKey -Name IconUri -Value (Join-Path (Split-Path $PSScriptRoot -Parent) 'assets\logo\notesbook.ico')
  $null = [NotesBook.AppId]::SetCurrentProcessExplicitAppUserModelID($appId)
} catch { }

$controlFile = Join-Path $StateDir 'control.json'
$statusFile = Join-Path $StateDir 'status.json'
$logFile = Join-Path $StateDir 'notesbook-os.log'
$notifiedFile = Join-Path $StateDir 'tray-notified.json'
$script:status = $null
$script:accounts = ''
$script:attentionKey = $null

# The ids already shown in a balloon (kept across restarts of the tray icon).
$script:notified = @{}
try {
  foreach ($id in @(Get-Content -LiteralPath $notifiedFile -Raw -Encoding UTF8 | ConvertFrom-Json)) { if ($id) { $script:notified[[string]$id] = $true } }
} catch { }
function Save-Notified {
  try {
    $ids = @($script:notified.Keys)
    $json = if ($ids.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $ids -Compress }
    [System.IO.File]::WriteAllText($notifiedFile, $json)
  } catch { }
}

function Invoke-Service([string]$Method, [string]$Route, [int]$TimeoutSec = 5) {
  try {
    $c = Get-Content -LiteralPath $controlFile -Raw -Encoding UTF8 | ConvertFrom-Json
    return Invoke-RestMethod -Uri ('http://127.0.0.1:{0}{1}' -f $c.port, $Route) -Method $Method `
      -Headers @{ 'X-NotesBook-Token' = $c.token } -TimeoutSec $TimeoutSec -UseBasicParsing
  } catch {
    return $null
  }
}

# A POST with a JSON body (UTF-8), for /capture. $null when the service doesn't answer, or answers with an error.
function Invoke-ServiceJson([string]$Route, $Body, [int]$TimeoutSec = 10) {
  try {
    $c = Get-Content -LiteralPath $controlFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $bytes = [System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $Body -Compress))
    return Invoke-RestMethod -Uri ('http://127.0.0.1:{0}{1}' -f $c.port, $Route) -Method POST -Body $bytes `
      -ContentType 'application/json; charset=utf-8' -Headers @{ 'X-NotesBook-Token' = $c.token } -TimeoutSec $TimeoutSec -UseBasicParsing
  } catch {
    return $null
  }
}

# Quick capture: a small window for a title and a text (a link on the clipboard is put in the text), then the
# service makes the note in the inbox (capture.ts). Obsidian opens it, unless the notebook is on.
function New-InboxNote {
  $w = Get-Words
  $form = New-Object System.Windows.Forms.Form
  $form.Text = if ($w) { $w.noteWindow } else { 'New note in the inbox' }
  $form.StartPosition = 'CenterScreen'
  $form.TopMost = $true
  $form.ShowInTaskbar = $true
  $form.MinimizeBox = $false
  $form.MaximizeBox = $false
  $form.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::Dpi
  $form.ClientSize = New-Object System.Drawing.Size 460, 280
  $form.Font = New-Object System.Drawing.Font 'Segoe UI', 9
  $titleLabel = New-Object System.Windows.Forms.Label
  $titleLabel.Text = if ($w) { $w.noteTitle } else { 'Title (optional)' }
  $titleLabel.SetBounds(12, 10, 436, 18)
  $title = New-Object System.Windows.Forms.TextBox
  $title.SetBounds(12, 30, 436, 24)
  $textLabel = New-Object System.Windows.Forms.Label
  $textLabel.Text = if ($w) { $w.noteText } else { 'Text' }
  $textLabel.SetBounds(12, 62, 436, 18)
  $text = New-Object System.Windows.Forms.TextBox
  $text.Multiline = $true
  $text.AcceptsReturn = $true
  $text.ScrollBars = 'Vertical'
  $text.SetBounds(12, 82, 436, 150)
  $text.Anchor = 'Top, Bottom, Left, Right'
  try {
    $clip = [System.Windows.Forms.Clipboard]::GetText().Trim()
    if ($clip -match '^https?://\S+$') { $text.Text = $clip }
  } catch { }
  $ok = New-Object System.Windows.Forms.Button
  $ok.Text = if ($w) { $w.save } else { 'Save and open' }
  $ok.SetBounds(232, 242, 120, 28)
  $ok.Anchor = 'Bottom, Right'
  $ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
  $cancel = New-Object System.Windows.Forms.Button
  $cancel.Text = if ($w) { $w.cancel } else { 'Cancel' }
  $cancel.SetBounds(360, 242, 88, 28)
  $cancel.Anchor = 'Bottom, Right'
  $cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
  $form.Controls.AddRange(@($titleLabel, $title, $textLabel, $text, $ok, $cancel))
  Set-FormTheme $form
  $form.AcceptButton = $null   # Enter makes a new line in the text; Ctrl+Enter saves.
  $form.CancelButton = $cancel
  $form.KeyPreview = $true
  $form.add_KeyDown({ param($s, $e) if ($e.Control -and $e.KeyCode -eq 'Return') { $form.DialogResult = [System.Windows.Forms.DialogResult]::OK; $form.Close() } })
  $form.add_Shown({
    # The tray starts hidden (run-hidden.js), and Windows hides the first window it shows too: show it.
    try { $null = [NotesBook.Native]::ShowWindow($form.Handle, 5) } catch { }
    $form.Activate()
    $title.Focus()
  })
  $answer = $form.ShowDialog()
  $body = @{ title = $title.Text; text = $text.Text }
  $form.Dispose()
  if ($answer -ne [System.Windows.Forms.DialogResult]::OK) { return }
  if (-not $body.title.Trim() -and -not $body.text.Trim()) { return }
  $r = Invoke-ServiceJson '/capture' $body
  if ($r -and $r.uri -and $w) {
    # With the notebook nothing opens by itself: it only says where the note is, and a click opens it.
    if ($script:status.balloons -ne $false) {
      $name = (([string]$r.note -split '/')[-1]) -replace '\.md$', ''
      Show-Balloon 6000 'NotesBook' ($w.saved -f $name) 'None' $(if (Test-InObsidian) { [string]$r.uri } else { Get-NoteScreen ([string]$r.note) })
    }
  }
  elseif ($r -and $r.uri) { Start-Process $r.uri }
  else { Show-Balloon 8000 'NotesBook' $(if ($w) { $w.notSaved } else { 'The note could not be made. Is NotesBook running? See its log.' }) 'Error' }
}

# Crisp icons at any display scale: ask for the real small-icon size instead of a 16 px one stretched.
Add-Type -Namespace NotesBook -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][NotesBook.Dpi]::SetProcessDPIAware()

# The logo (assets/logo/tray/tray-<size>.png, made by scripts/build-icons.mjs from notesbook-logo-small.svg)
# at the taskbar's icon size, with a status dot in the bottom-right corner: none when all is well,
# else the most urgent level (blue, amber, red; red too when stopped). The dot has a dark ring so it stands
# apart from the logo on light and dark taskbars.
function New-TrayIcon([string]$Dot) {
  $size = [System.Windows.Forms.SystemInformation]::SmallIconSize.Width
  if ($size -lt 16) { $size = 16 }
  $folder = Join-Path (Split-Path -Parent $PSScriptRoot) 'assets\logo\tray'
  $have = @(16, 20, 24, 32, 40, 48)
  $pick = @($have | Where-Object { $_ -ge $size })[0]
  if (-not $pick) { $pick = 48 }
  $file = Join-Path $folder "tray-$pick.png"
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $gfx = [System.Drawing.Graphics]::FromImage($bmp)
  $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $gfx.Clear([System.Drawing.Color]::Transparent)
  if (Test-Path -LiteralPath $file) {
    $logo = [System.Drawing.Image]::FromFile($file)
    $gfx.DrawImage($logo, 0, 0, $size, $size)
    $logo.Dispose()
  } elseif (-not $Dot) {
    $Dot = 'ok'
  }
  if ($Dot) {
    $colors = @{ ok = @(46, 160, 67); blue = @(74, 144, 226); amber = @(233, 180, 76); red = @(220, 68, 68) }
    $c = $colors[$Dot]
    $d = [Math]::Round($size * 0.5)
    $ring = [Math]::Max(1, [Math]::Round($size / 16))
    $x = $size - $d
    $gfx.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(23, 23, 27))), $x, $x, $d, $d)
    $gfx.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($c[0], $c[1], $c[2]))), ($x + $ring), ($x + $ring), ($d - 2 * $ring), ($d - 2 * $ring))
  }
  $gfx.Dispose()
  return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}
$icons = @{
  ok    = New-TrayIcon ''
  blue  = New-TrayIcon 'blue'
  amber = New-TrayIcon 'amber'
  red   = New-TrayIcon 'red'
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = $icons.red
$tray.Text = 'NotesBook'
$tray.Visible = $true

function Set-Tip([string]$Text) {
  # Windows limits tray tooltips to 63 characters.
  if ($Text.Length -gt 63) { $Text = $Text.Substring(0, 62) + [char]0x2026 }
  $tray.Text = $Text
}

function Exit-Tray {
  $timer.Stop()
  $tray.Visible = $false
  $tray.Dispose()
  [System.Windows.Forms.Application]::Exit()
}

# With the notebook on: its words, in its language (the service sends them, see src/trayWords.ts), kept while the
# service doesn't answer. $null without the notebook: the words here, and the notes open in Obsidian.
$script:words = $null
function Get-Words { return $script:words }

# A note's page in the notebook, as Open-Screen takes it.
function Get-NoteScreen([string]$Note) { return 'note/' + [uri]::EscapeDataString($Note) }

# A balloon, and the screen that clicking it opens ('' for none).
$script:balloonOpens = ''
function Show-Balloon([int]$Ms, [string]$Title, [string]$Text, [string]$Icon, [string]$Opens = '') {
  $script:balloonOpens = $Opens
  $tray.ShowBalloonTip($Ms, $Title, $Text, [System.Windows.Forms.ToolTipIcon]$Icon)
}

function Open-Home {
  if ($script:status -and $script:status.homeNoteUri) { Start-Process $script:status.homeNoteUri }
}

# With the notes read and written in Obsidian (Settings, Appearance), it's what NotesBook opens; the Settings on a PC
# without it.
function Test-InObsidian { return [bool]($script:status -and $script:status.notesIn -eq 'obsidian') }
function Open-Vault { if ($hasObsidian) { Start-Process $script:status.vaultUri } else { Open-Screen '' } }

function Open-TodayNote {
  if ($script:status) { Start-Process $script:status.todayNoteUri }
}

# A screen of the settings page (#/vault, #/phone...): a single-use link from the service, opened in NotesBook's own
# window (settings-window.ps1, with the WebView2 SDK in webview2\), or else, or when the settings say so, in the browser.
function Open-Screen([string]$Screen) {
  $r = Invoke-Service 'POST' '/page-token'
  if ($r -and $r.url) {
    $url = $r.url
    # The notebook opens on the day: Settings is one of its dividers.
    if ($r.notebook -eq $true -and -not $Screen) { $Screen = 'settings' }
    if ($Screen) { $url += '#/' + $Screen }
    $app = Split-Path $PSScriptRoot -Parent
    if ($r.openIn -ne 'browser' -and (Test-Path -LiteralPath (Join-Path $app 'webview2\Microsoft.Web.WebView2.WinForms.dll'))) {
      $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
      $q = { param($a) '"' + ($a -replace '"', '') + '"' }
      $argList = @('//B', '//Nologo', '//E:JScript', (& $q (Join-Path $PSScriptRoot 'run-hidden.js')),
        'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
        '-File', (& $q (Join-Path $PSScriptRoot 'settings-window.ps1')), '-Url', (& $q $url),
        '-DataDir', (& $q (Join-Path $StateDir 'settings-window')))
      if ($r.windowKey -match '^[0-9a-f]+$') { $argList += @('-Key', [string]$r.windowKey) }
      Start-Process -FilePath $wscript -ArgumentList $argList
    } else {
      Start-Process $url
    }
  }
}

# --- Menu ------------------------------------------------------------------------------------

$menu = New-Object System.Windows.Forms.ContextMenuStrip

# The menu's colours: the notebook's paper and ink, light or dark by NotesBook's theme (the status says which), or by
# Windows' app theme when it follows the system. With Windows' high contrast on, its own colours stay.
try {
  Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
namespace NotesBook {
  public class MenuColors : ProfessionalColorTable {
    public readonly Color Paper, Ink, Soft, Line, Over, Field;
    public MenuColors(bool dark) {
      UseSystemColors = false;
      Paper = ColorTranslator.FromHtml(dark ? "#26262c" : "#fffdf9");
      Ink = ColorTranslator.FromHtml(dark ? "#ece6da" : "#2b2b31");
      Soft = ColorTranslator.FromHtml(dark ? "#8f8b85" : "#77726a");
      Line = ColorTranslator.FromHtml(dark ? "#4a4a55" : "#dcd3c1");
      Field = ColorTranslator.FromHtml(dark ? "#1b1b20" : "#ffffff");
      Over = ColorTranslator.FromHtml(dark ? "#3b3b45" : "#f0e8d8");
    }
    public override Color ToolStripDropDownBackground { get { return Paper; } }
    public override Color ImageMarginGradientBegin { get { return Paper; } }
    public override Color ImageMarginGradientMiddle { get { return Paper; } }
    public override Color ImageMarginGradientEnd { get { return Paper; } }
    public override Color MenuBorder { get { return Line; } }
    public override Color SeparatorDark { get { return Line; } }
    public override Color SeparatorLight { get { return Paper; } }
  }
  public static class Native {
    [DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr window, int show);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(System.IntPtr window, int attribute, ref int value, int size);
    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] public static extern int SetWindowTheme(System.IntPtr window, string app, string ids);
  }
  public class MenuRenderer : ToolStripProfessionalRenderer {
    readonly MenuColors colors;
    public MenuRenderer(MenuColors c) : base(c) { colors = c; RoundedEdges = false; }
    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e) {
      // Drawn here: the base draws a turned-off item in Windows' own grey, whatever the background.
      TextRenderer.DrawText(e.Graphics, e.Text, e.TextFont, e.TextRectangle, e.Item.Enabled ? colors.Ink : colors.Soft, e.TextFormat);
    }
    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
      // Drawn here: the base can mark the item under the mouse in Windows' own light blue.
      if (!e.Item.Selected || !e.Item.Enabled) return;
      using (var brush = new SolidBrush(colors.Over)) e.Graphics.FillRectangle(brush, 2, 0, e.Item.Width - 3, e.Item.Height);
    }
    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e) {
      e.ArrowColor = e.Item.Enabled ? colors.Ink : colors.Soft;
      base.OnRenderArrow(e);
    }
  }
}
'@
} catch { }
$script:menuDark = $null
function Set-MenuTheme([string]$Theme) {
  if (-not ('NotesBook.MenuRenderer' -as [type])) { return }
  if ([System.Windows.Forms.SystemInformation]::HighContrast) {
    if ($null -ne $script:menuDark) { $script:menuDark = $null; $menu.RenderMode = [System.Windows.Forms.ToolStripRenderMode]::ManagerRenderMode }
    return
  }
  $dark = $Theme -eq 'dark'
  if ($Theme -ne 'dark' -and $Theme -ne 'light') {
    $dark = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme -eq 0
  }
  if ($dark -eq $script:menuDark) { return }
  $script:menuDark = $dark
  $menu.Renderer = New-Object NotesBook.MenuRenderer (New-Object NotesBook.MenuColors $dark)
}
Set-MenuTheme ''

# A window of the tray's in the menu's colours, its title bar and scroll bar too (a Windows too old for either leaves it
# as it was). With high contrast it keeps Windows' own.
function Set-FormTheme($Form) {
  if ($null -eq $script:menuDark) { return }
  $c = New-Object NotesBook.MenuColors $script:menuDark
  $Form.BackColor = $c.Paper
  $Form.ForeColor = $c.Ink
  foreach ($x in $Form.Controls) {
    if ($x -is [System.Windows.Forms.TextBox]) {
      $x.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
      $x.BackColor = $c.Field
      $x.ForeColor = $c.Ink
    } elseif ($x -is [System.Windows.Forms.Button]) {
      $x.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
      $x.BackColor = $c.Over
      $x.FlatAppearance.BorderColor = $c.Line
    }
  }
  if (-not $script:menuDark) { return }
  try {
    $on = 1
    $null = [NotesBook.Native]::DwmSetWindowAttribute($Form.Handle, 20, [ref]$on, 4)
    foreach ($x in $Form.Controls) { if ($x -is [System.Windows.Forms.TextBox]) { $null = [NotesBook.Native]::SetWindowTheme($x.Handle, 'DarkMode_Explorer', [NullString]::Value) } }
  } catch { }
}
# What needs attention: one item each, above the rest, then a separator (all hidden when there's nothing).
$attentionItems = New-Object System.Collections.ArrayList
$attentionSep = New-Object System.Windows.Forms.ToolStripSeparator
$attentionSep.Visible = $false
[void]$menu.Items.Add($attentionSep)
# The notebook, on its first page. Only when it's turned on (the service's status says so).
$itemOpen = $menu.Items.Add('Open NotesBook')
$itemOpen.Visible = $false
$itemOpen.Font = New-Object System.Drawing.Font($menu.Font, [System.Drawing.FontStyle]::Bold)
$itemOpen.add_Click({ Open-Screen 'open' })
$itemNew = $menu.Items.Add('New note in the inbox...')
$itemNew.Visible = $false
$itemNew.add_Click({ New-InboxNote })
# The day in NotesBook's own window (the page's Today screen).
$itemToday = $menu.Items.Add('Today')
$itemToday.add_Click({ Open-Screen 'today' })
$itemHome = $menu.Items.Add('Open Home')
$itemHome.add_Click({ Open-Home })
$itemRefresh = $menu.Items.Add('Refresh now')
$itemRefresh.add_Click({ Invoke-Service 'POST' '/refresh' | Out-Null; Set-Tip $(if ($script:words) { $script:words.refreshing } else { 'NotesBook: refreshing...' }) })
$itemNote = $menu.Items.Add("Open today's note")
$itemNote.add_Click({ Open-TodayNote })
$itemCapture = $menu.Items.Add('New note in the inbox...')
$itemCapture.add_Click({ New-InboxNote })
$itemLog = $menu.Items.Add('Open log')
$itemLog.add_Click({ if (Test-Path -LiteralPath $logFile) { Start-Process $logFile } })
$openSep = New-Object System.Windows.Forms.ToolStripSeparator
$openSep.Visible = $false
[void]$menu.Items.Add($openSep)
# The one door to Obsidian, when the notebook is on and this PC has it.
$itemObsidian = $menu.Items.Add('Open Obsidian')
$itemObsidian.Visible = $false
$itemObsidian.add_Click({ if ($script:status) { Start-Process $script:status.vaultUri } })
$hasObsidian = Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\obsidian'
# Only accounts that need something: "Sign in" (expired or revoked) or "Grant permission" (one is missing).
# Hidden when every account is connected; Disconnect is on the settings page only.
$itemSignIn = New-Object System.Windows.Forms.ToolStripMenuItem 'Accounts'
$itemSignIn.Visible = $false
[void]$menu.Items.Add($itemSignIn)
# The settings page: a single-use link from the service, opened in the browser.
$itemSettings = $menu.Items.Add('Settings')
$itemSettings.add_Click({ Open-Screen '' })
[void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
# NotesBook's files changed under it (a git pull): the running one is still the old code until it restarts.
$itemRestart = $menu.Items.Add('Restart NotesBook (updated)')
$itemRestart.Visible = $false
$itemRestart.add_Click({ Invoke-Service 'POST' '/restart' | Out-Null; Set-Tip $(if ($script:words) { $script:words.restarting } else { 'NotesBook: restarting...' }) })
$itemQuit = $menu.Items.Add('Quit')
$itemQuit.add_Click({ Invoke-Service 'POST' '/quit' | Out-Null; Exit-Tray })
$tray.ContextMenuStrip = $menu
# With the notebook on, one click opens it (as it was left, when its window is open). With the notes in Obsidian, two
# open Obsidian; without the notebook, today's note.
$tray.add_MouseClick({ param($sender, $e) if ($script:words -and -not (Test-InObsidian) -and $e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-Screen 'open' } })
$tray.add_DoubleClick({ if (Test-InObsidian) { Open-Vault } elseif (-not $script:words) { Open-TodayNote } })

# The menu for the notebook, or without it. The words are the notebook's own, so they change with its language.
function Update-Menu($s) {
  $w = $s.words
  $script:words = $w
  $on = $null -ne $w
  foreach ($i in @($itemOpen, $itemNew, $openSep)) { $i.Visible = $on }
  $itemObsidian.Visible = $on -and $hasObsidian
  # Behind Obsidian, that's what is opened most: the notebook has no entry, and today's note has one.
  $behind = $on -and $s.notesIn -eq 'obsidian'
  $itemOpen.Visible = $on -and -not $behind
  $itemObsidian.Font = New-Object System.Drawing.Font($menu.Font, $(if ($behind) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }))
  # In the notebook these are Today itself; the log is a screen of its Settings.
  foreach ($i in @($itemToday, $itemHome, $itemNote, $itemCapture, $itemLog)) { $i.Visible = -not $on }
  $itemNote.Visible = -not $on -or ($behind -and $hasObsidian)
  if (-not $on) { return }
  $itemNote.Text = $w.todayNote
  $itemOpen.Text = $w.open
  $itemNew.Text = $w.capture
  $itemRefresh.Text = $w.refresh
  $itemObsidian.Text = $w.obsidian
  $itemSignIn.Text = $w.accounts
  $itemSettings.Text = $w.settings
  $itemLog.Text = $w.log
  $itemRestart.Text = $w.restart
  $itemQuit.Text = $w.quit
}

$signInHandler = {
  param($sender, $e)
  Invoke-Service 'POST' ('/signin?account=' + [uri]::EscapeDataString([string]$sender.Tag)) | Out-Null
}

$attentionHandler = {
  param($sender, $e)
  $open = [string]$sender.Tag
  if ($script:words -and $sender.Name -and -not (Test-InObsidian)) {
    # A note, in the notebook. Today's is the first page itself.
    if ($open -eq $script:status.todayNoteUri) { Open-Screen 'today' } else { Open-Screen (Get-NoteScreen $sender.Name) }
    return
  }
  if ($open.StartsWith('obsidian:')) { Start-Process $open } else { Open-Screen $open }
}

function Update-Attention($items) {
  $key = (@($items | ForEach-Object { "$($_.id)|$($_.text)" }) -join "`n")
  if ($key -eq $script:attentionKey) { return }
  $script:attentionKey = $key
  foreach ($mi in $attentionItems) { $menu.Items.Remove($mi); $mi.Dispose() }
  $attentionItems.Clear()
  $i = 0
  foreach ($a in $items) {
    $text = [string]$a.text
    if ($text.Length -gt 90) { $text = $text.Substring(0, 89) + [char]0x2026 }
    $mi = New-Object System.Windows.Forms.ToolStripMenuItem $text
    $mi.Image = $icons[[string]$a.level].ToBitmap()
    $mi.Tag = if ($a.uri) { [string]$a.uri } else { [string]$a.open.screen }
    $mi.Name = [string]$a.open.note
    $mi.add_Click($attentionHandler)
    $menu.Items.Insert($i, $mi)
    [void]$attentionItems.Add($mi)
    $i++
  }
  $attentionSep.Visible = ($i -gt 0)
}

function Update-Accounts($states) {
  $todo = @($states | Where-Object { $_.state -ne 'connected' })
  $w = $script:words
  $key = (@($todo | ForEach-Object { "$($_.key)=$($_.state)" }) -join '|') + '|' + $w.signIn
  if ($key -eq $script:accounts) { return }
  $script:accounts = $key
  $itemSignIn.DropDownItems.Clear()
  foreach ($a in $todo) {
    $action = if ($a.state -eq 'permission') { if ($w) { $w.grant } else { 'Grant permission' } } elseif ($w) { $w.signIn } else { 'Sign in' }
    $mi = $itemSignIn.DropDownItems.Add(('{0}: {1}' -f $a.key, $action))
    $mi.Tag = [string]$a.key
    $mi.add_Click($signInHandler)
  }
  $itemSignIn.Visible = ($todo.Count -gt 0)
}

# --- Status ----------------------------------------------------------------------------------

# The status is asked on the menu's own thread: a service that doesn't answer (stuck, not stopped: a stopped one
# refuses at once) would keep the menu frozen, and Windows closes a tray that stays frozen. So a short timeout, and
# after one, a pause before asking again.
$script:quietUntil = [datetime]::MinValue

$needService = @($itemOpen, $itemNew, $itemToday, $itemHome, $itemRefresh, $itemNote, $itemCapture, $itemObsidian, $itemSignIn, $itemSettings)

function Update-Tray {
  if ((Get-Date) -lt $script:quietUntil) { return }
  $asked = Get-Date
  $s = Invoke-Service 'GET' '/status' 2
  if ($null -eq $s -and ((Get-Date) - $asked).TotalSeconds -ge 1.5) {
    $script:quietUntil = (Get-Date).AddSeconds(30)
    $tray.Icon = $icons.red
    Set-Tip $(if ($script:words) { $script:words.notAnswering } else { 'NotesBook: not answering' })
    return
  }
  if ($null -eq $s) {
    # Stopped cleanly (Quit, startup:stop, Ctrl+C): close too. Stopped on its own: stay, red.
    try {
      $last = Get-Content -LiteralPath $statusFile -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($last.stoppedAt) { Exit-Tray; return }
    } catch { }
    $script:status = $null
    $tray.Icon = $icons.red
    Set-Tip $(if ($script:words) { $script:words.stopped } else { 'NotesBook: stopped' })
    foreach ($i in $needService) { $i.Enabled = $false }
    $itemLog.Visible = $true   # the only way to it now
    foreach ($i in $attentionItems) { $i.Enabled = $false }
    return
  }
  if ($s.tray -eq $false) { Exit-Tray; return }   # turned off in the settings
  $script:status = $s
  foreach ($i in $needService) { $i.Enabled = $true }
  Update-Menu $s
  Set-MenuTheme ([string]$s.theme)
  $w = $script:words
  $itemRestart.Visible = ($s.filesChanged -eq $true)
  if ($s.filesChanged -eq $true -and -not $script:restartShown) {
    $script:restartShown = $true
    if ($s.balloons -ne $false) {
      Show-Balloon 10000 'NotesBook' $(if ($w) { $w.updated } else { 'NotesBook was updated. Right-click the tray icon and choose Restart NotesBook to use the new version.' }) 'Info'
    }
  }
  Update-Accounts @($s.accountStates)

  $items = @($s.attention)
  Update-Attention $items
  foreach ($i in $attentionItems) { $i.Enabled = $true }
  $level = [string]$s.attentionLevel
  $tray.Icon = if ($level -and $icons.ContainsKey($level)) { $icons[$level] } else { $icons.ok }
  $when = if ($s.lastRefresh) { ([datetime]$s.lastRefresh).ToLocalTime().ToString('HH:mm') } elseif ($w) { $w.notYet } else { 'not yet' }
  $tip = if ($w) { $w.refreshed -f $when } else { "NotesBook: refreshed $when" }
  if ($items.Count -gt 0) { $tip += "`n" + $items[0].text }
  Set-Tip $tip

  # A balloon once per amber or red item (Notifications screen: balloons on). Ids no longer listed are forgotten.
  # Not before the first refresh: the list is still empty then, and forgetting would show them all again.
  if (-not $s.lastRefresh) { return }
  $ids = @($items | ForEach-Object { [string]$_.id })
  $changed = $false
  $new = @()
  foreach ($a in $items) {
    if ($a.level -eq 'blue' -or $script:notified.ContainsKey([string]$a.id)) { continue }
    $script:notified[[string]$a.id] = $true
    $changed = $true
    $new += $a
  }
  # Windows shows one balloon at a time: several new items share one.
  if ($new.Count -gt 0 -and $s.balloons -ne $false) {
    $icon = if (@($new | Where-Object { $_.level -eq 'red' }).Count -gt 0) { 'Error' } else { 'Warning' }
    $msg = if ($new.Count -eq 1) { [string]$new[0].text + '.' } else { $(if ($w) { $w.many -f $new.Count } else { "$($new.Count) things need attention: " }) + [string]$new[0].text + '...' }
    Show-Balloon 10000 'NotesBook' ($msg + ' ' + $(if ($w) { $w.seeThem } else { 'Right-click the tray icon to see them.' })) $icon
  }
  # The morning summary (Notifications screen): once a day, its own balloon, which opens today's note when clicked. It
  # takes the place of an attention balloon shown at the same time (it counts them).
  if ($s.morning -and -not $script:notified.ContainsKey([string]$s.morning.id)) {
    $script:notified[[string]$s.morning.id] = $true
    $changed = $true
    if ($w) { Show-Balloon 15000 $w.morning ([string]$s.morning.text + ' ' + $w.openToday) 'Info' 'today' }
    else { Show-Balloon 15000 'NotesBook: good morning' ([string]$s.morning.text + " Click to open today's note.") 'Info' 'today-note' }
  }
  if ($s.morning) { $ids += [string]$s.morning.id }
  foreach ($id in @($script:notified.Keys)) { if ($ids -notcontains $id) { $script:notified.Remove($id); $changed = $true } }
  if ($changed) { Save-Notified }
}

# Clicking the morning summary's balloon opens today, and a new note's opens the note (other balloons say to
# right-click the icon).
$tray.add_BalloonTipClicked({
  $opens = $script:balloonOpens
  $script:balloonOpens = ''
  if ($opens -eq 'today-note' -or ($opens -eq 'today' -and (Test-InObsidian))) { Open-TodayNote }
  elseif ($opens.StartsWith('obsidian:')) { Start-Process $opens }
  elseif ($opens) { Open-Screen $opens }
})
$tray.add_BalloonTipClosed({ $script:balloonOpens = '' })

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({ try { Update-Tray } catch { } })
$timer.Start()
try { Update-Tray } catch { }

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
