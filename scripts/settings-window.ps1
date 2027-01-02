# SPDX-License-Identifier: GPL-3.0-or-later
# settings-window.ps1
# The settings page in a window of its own (Microsoft WebView2), instead of a browser tab. Started hidden, like the
# tray icon (run-hidden.js), by the tray's Settings, the Start menu's NotesBook settings and the setup:
#
#   powershell.exe -STA -File settings-window.ps1 -Url http://127.0.0.1:<port>/?t=<single-use token> -DataDir <folder>
#
# - Its own profile (DataDir, in NotesBook's state folder): no cookies, history, extensions or saved passwords shared
#   with the browser. Password and form autofill, the developer tools and the status bar are off.
# - Locked to NotesBook: it only ever shows pages of the service on 127.0.0.1 at the link's port. Any other link (help
#   on GitHub, a release page) opens in the default browser; obsidian:// links open Obsidian. Nothing else is followed.
# - One window: started again, it hands the new link to the open window (which shows it and comes to the front).
#   `startup.ts stop` (and so the installer, before it replaces the program's files) closes it.
# - It opens where it was left, with the size it had (place.json in DataDir), or in the middle when that screen is gone.
# - The notebook (/notebook, while it's being tried out) shows in the same window. As one writes in it, its page is asked
#   before the window closes or goes elsewhere: it saves what's left, or asks (page/notebook.js, "In the window").
# - When the notebook says its session ended (hours without use, or the service restarted), the window asks the service
#   for a new link, as the tray does, and hands it to the page (page/connection.js).
# - Without the WebView2 SDK (webview2\, see scripts/fetch-webview2.ts) or the WebView2 Runtime, or if it can't start,
#   the link opens in the default browser, as before.
#
# Saved as UTF-8 with a byte order mark (Windows PowerShell 5.1 reads scripts without one in the ANSI code page).

param(
  [Parameter(Mandatory = $true)][string]$Url,
  [Parameter(Mandatory = $true)][string]$DataDir,
  # Which setup's window this is (launch.ts settingsWindowKey): the example vault's and the real one's stay apart.
  [string]$Key = ''
)

$ErrorActionPreference = 'Stop'

function Open-Outside([string]$Link) {
  # Only web pages and Obsidian: never a file, a program or another scheme.
  if ($Link -match '^(https?|obsidian)://') { Start-Process $Link }
}

# The service's origin, from a link to it (http://127.0.0.1:<port>); $null for anything else.
function Get-Origin([string]$Link) {
  try { $u = [Uri]$Link } catch { return $null }
  if ($u.Scheme -ne 'http' -or $u.Host -ne '127.0.0.1' -or $u.IsDefaultPort) { return $null }
  return $u.GetLeftPart([UriPartial]::Authority)
}

$script:origin = Get-Origin $Url
if (-not $script:origin) { exit 1 } # not a link to the service: nothing is opened

# --- One window ------------------------------------------------------------------------------------------

Add-Type -Namespace NotesBook -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hWnd, int attribute, ref int value, int size);
[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint otherwise);
[DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);
'@

$suffix = if ($Key) { "-$Key" } else { '' }
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$handoff = Join-Path $DataDir 'open.txt'
$created = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\notesbook-os-settings-window$suffix", [ref]$created)
$signal = New-Object System.Threading.EventWaitHandle($false, [System.Threading.EventResetMode]::AutoReset, "Local\notesbook-os-settings-open$suffix")
$closeSignal = New-Object System.Threading.EventWaitHandle($false, [System.Threading.EventResetMode]::AutoReset, "Local\notesbook-os-settings-close$suffix")
if (-not $created) {
  # A window is open: it shows this link. Windows lets only the program the user just used bring a window forward:
  # this one passes that on (-1: to whichever asks next, the open window).
  [IO.File]::WriteAllText($handoff, $Url)
  $null = [NotesBook.Win]::AllowSetForegroundWindow(-1)
  $null = $signal.Set()
  exit 0
}
Remove-Item -LiteralPath $handoff -ErrorAction SilentlyContinue

# --- WebView2 --------------------------------------------------------------------------------------------

$sdk = Join-Path (Split-Path $PSScriptRoot -Parent) 'webview2'
try {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Net.Http
  $http = New-Object System.Net.Http.HttpClient
  $http.Timeout = [TimeSpan]::FromSeconds(5)
  Add-Type -LiteralPath (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll')
  Add-Type -LiteralPath (Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll')
  [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::SetLoaderDllFolderPath($sdk)
  $null = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString()
} catch {
  # No SDK, or no WebView2 Runtime on this PC: the browser, as before.
  $mutex.ReleaseMutex()
  Open-Outside $Url
  exit 0
}

# Sharp text on an enlarged display (125%, 150%...): without this Windows draws the window small and stretches it. Said
# before any window is made. -4: each monitor's own scale (Windows 10 1703 and later); older ones know only the main one's.
$aware = $false
try { $aware = [NotesBook.Win]::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch { }
if (-not $aware) { try { $null = [NotesBook.Win]::SetProcessDPIAware() } catch { } }
# Sizes are in the screen's own dots from here on, so the window's are multiplied by the main monitor's scale.
$scale = 1.0
try {
  $dpi = [uint32]96; $dpiY = [uint32]96
  if ([NotesBook.Win]::GetDpiForMonitor([NotesBook.Win]::MonitorFromWindow([IntPtr]::Zero, 1), 0, [ref]$dpi, [ref]$dpiY) -eq 0) { $scale = $dpi / 96 }
} catch { }

[System.Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object System.Windows.Forms.Form
$notebook = ([Uri]$Url).AbsolutePath -eq '/notebook'
$name = if ($notebook) { 'NotesBook' } else { 'NotesBook settings' }
$form.Text = $name
$form.StartPosition = 'CenterScreen'
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Size = New-Object System.Drawing.Size([int][Math]::Min(1280 * $scale, $area.Width - 80 * $scale), [int][Math]::Min(900 * $scale, $area.Height - 80 * $scale))

# Where it was left, or $null when it can't be there: its title bar has to be on one of the screens ($Areas: each one's
# working area, X Y Width Height), to be moved by. A window beside the screen's edge reaches a little over it.
function Select-Place($Left, $Areas, [double]$Scale) {
  foreach ($n in 'x', 'y', 'width', 'height') { if ($Left.$n -isnot [int]) { return $null } }
  if ($Left.width -lt 200 -or $Left.height -lt 200) { return $null }
  $edge = 16 * $Scale
  foreach ($a in $Areas) {
    $seen = [Math]::Min($Left.x + $Left.width, $a.X + $a.Width) - [Math]::Max($Left.x, $a.X)
    if ($seen -lt 200 * $Scale -or $Left.y -lt $a.Y - $edge -or $Left.y -gt $a.Y + $a.Height - 60 * $Scale) { continue }
    return @{
      x = $Left.x; y = $Left.y; maximized = $Left.maximized -eq $true
      width = [int][Math]::Min($Left.width, $a.Width + $edge); height = [int][Math]::Min($Left.height, $a.Height + $edge)
    }
  }
  return $null
}
$placeFile = Join-Path $DataDir 'place.json'
$script:place = ''
$script:placeSaved = ''
$left = $null
try {
  $areas = [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.WorkingArea }
  $left = Select-Place ([IO.File]::ReadAllText($placeFile) | ConvertFrom-Json) $areas $scale
} catch { }
if ($left) {
  $form.StartPosition = 'Manual'
  $form.Bounds = New-Object System.Drawing.Rectangle($left.x, $left.y, $left.width, $left.height)
}
# Kept once it's still, so also when Windows shuts down or the window is stopped. A minimized one says nothing new.
function Save-Place([switch]$Now) {
  if ($form.WindowState -eq [System.Windows.Forms.FormWindowState]::Minimized) { return }
  $maximized = $form.WindowState -eq [System.Windows.Forms.FormWindowState]::Maximized
  $b = if ($maximized) { $form.RestoreBounds } else { $form.Bounds }
  $is = ConvertTo-Json -Compress ([ordered]@{ x = $b.X; y = $b.Y; width = $b.Width; height = $b.Height; maximized = $maximized })
  $still = $Now -or $is -eq $script:place
  $script:place = $is
  if (-not $still -or $is -eq $script:placeSaved) { return }
  try { [IO.File]::WriteAllText($placeFile, $is); $script:placeSaved = $is } catch { }
}
$form.MinimumSize = New-Object System.Drawing.Size([int](640 * $scale), [int](480 * $scale))
if ($left -and $left.maximized) { $form.WindowState = [System.Windows.Forms.FormWindowState]::Maximized }
$icon = Join-Path (Split-Path $PSScriptRoot -Parent) 'assets\logo\notesbook.ico'
if (Test-Path -LiteralPath $icon) { $form.Icon = New-Object System.Drawing.Icon($icon) }

# The title bar is dark with a dark page: Windows makes it light for a program that doesn't say (20:
# DWMWA_USE_IMMERSIVE_DARK_MODE; a Windows too old for it leaves the bar as it was). The page's own theme decides, and
# Windows' app theme when the page follows it, or isn't there yet.
$script:darkBar = $null
function Set-Bar([string]$Theme) {
  $dark = $Theme -eq 'dark'
  if ($Theme -ne 'dark' -and $Theme -ne 'light') {
    $dark = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme -eq 0
  }
  if ($dark -eq $script:darkBar) { return }
  $script:darkBar = $dark
  $value = [int]$dark
  try { $null = [NotesBook.Win]::DwmSetWindowAttribute($form.Handle, 20, [ref]$value, 4) } catch { }
}
Set-Bar ''

# Its own app in the taskbar, with NotesBook's icon and name: without an app ID of its own, the window is one of
# powershell.exe's, and the taskbar shows PowerShell's icon. Set on the window before it's shown (the taskbar reads it
# then). The Start menu's NotesBook settings has the same ID (notesbook.iss), so the two are one app.
Add-Type -Namespace NotesBook -Name Taskbar -MemberDefinition @'
[StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropertyKey { public Guid FormatId; public uint Id; }
[StructLayout(LayoutKind.Explicit)] struct PropVariant { [FieldOffset(0)] public ushort Type; [FieldOffset(8)] public IntPtr Text; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
  [PreserveSig] int GetCount(out uint count); [PreserveSig] int GetAt(uint index, out PropertyKey key);
  [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
  [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value); [PreserveSig] int Commit();
}
[DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, out IPropertyStore store);
// PKEY_AppUserModel_*: 2 RelaunchCommand, 3 RelaunchIconResource, 4 RelaunchDisplayNameResource, 5 ID.
static void Set(IPropertyStore store, uint id, string text) {
  var key = new PropertyKey { FormatId = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = id };
  var value = new PropVariant { Type = 31 /* VT_LPWSTR */, Text = Marshal.StringToCoTaskMemUni(text) };
  try { store.SetValue(ref key, ref value); } finally { Marshal.FreeCoTaskMem(value.Text); }
}
public static void SetApp(IntPtr hwnd, string appId, string icon, string name, string relaunch) {
  var iid = typeof(IPropertyStore).GUID;
  IPropertyStore store;
  if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) != 0) return;
  try {
    // The relaunch values are for a pinned window: Windows reads them only with a command to start it again.
    if (relaunch != null) { Set(store, 2, relaunch); Set(store, 3, icon); Set(store, 4, name); }
    Set(store, 5, appId);
    store.Commit();
  } finally { Marshal.ReleaseComObject(store); }
}
'@
# Pinned, the window starts again the way the Start menu does: NotesBook.exe, or without it scripts/settings.ts with the
# app's own Node.js.
$app = Split-Path $PSScriptRoot -Parent
$node = Join-Path $app 'node\node.exe'
$exe = Join-Path $app 'NotesBook.exe'
$relaunch = if (Test-Path -LiteralPath $exe) {
  if ($notebook) { '"{0}"' -f $exe } else { '"{0}" settings' -f $exe }
} elseif (Test-Path -LiteralPath $node) {
  '"{0}" //B //Nologo //E:JScript "{1}" "{2}" "{3}"' -f (Join-Path $env:SystemRoot 'System32\wscript.exe'),
    (Join-Path $PSScriptRoot 'run-hidden.js'), $node, (Join-Path $PSScriptRoot 'settings.ts')
} else { $null }
if ($relaunch -and $notebook -and -not (Test-Path -LiteralPath $exe)) { $relaunch += ' "today"' }
try { [NotesBook.Taskbar]::SetApp($form.Handle, 'NotesBook.Settings', "$icon,0", $name, $relaunch) } catch { }

$view = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$view.Dock = [System.Windows.Forms.DockStyle]::Fill
$props = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties
$props.UserDataFolder = Join-Path $DataDir 'profile'
$view.CreationProperties = $props
$form.Controls.Add($view)

$isOurs = { param([string]$Link) (Get-Origin $Link) -eq $script:origin }
# The service's new address, when it came back at another one: the page may go there by itself.
$script:offered = $null

$view.add_CoreWebView2InitializationCompleted({
  param($sender, $e)
  if (-not $e.IsSuccess) {
    Open-Outside $Url
    $form.Close()
    return
  }
  $core = $view.CoreWebView2
  $s = $core.Settings
  $s.AreDevToolsEnabled = $false
  $s.IsStatusBarEnabled = $false
  $s.IsPasswordAutosaveEnabled = $false
  $s.IsGeneralAutofillEnabled = $false
  $s.AreHostObjectsAllowed = $false
  $s.IsWebMessageEnabled = $false
  # Locked to the service: another page opens outside, and isn't shown here.
  $core.add_NavigationStarting({
    param($sender, $e)
    if ($script:offered -and (Get-Origin $e.Uri) -eq $script:offered) { $script:origin = $script:offered; $script:offered = $null }
    if (-not (& $isOurs $e.Uri)) {
      $e.Cancel = $true
      Open-Outside $e.Uri
    } elseif (([Uri]$e.Uri).AbsolutePath -eq '/notebook/close') {
      # How the notebook says that what was written is safe and the window may close (a page's own window.close() is
      # refused once it has a history). The timer closes it, not the page's own event.
      $e.Cancel = $true
      $script:mayClose = $true
    }
  })
  # Links meant for a new tab or window: the service's in this window, the rest outside.
  $core.add_NewWindowRequested({
    param($sender, $e)
    $e.Handled = $true
    if (& $isOurs $e.Uri) { $view.CoreWebView2.Navigate($e.Uri) } else { Open-Outside $e.Uri }
  })
  $core.add_DocumentTitleChanged({ if ($view.CoreWebView2.DocumentTitle) { $form.Text = $view.CoreWebView2.DocumentTitle } })
  $core.Navigate($Url)
})

# Asks the page something: its answer is looked for in the timer, as waiting for it here would stop the window.
$script:asked = $null
function Request-Page([string]$Script, [scriptblock]$Refused) {
  try {
    $script:asked = @{ Task = $view.CoreWebView2.ExecuteScriptAsync($Script); Until = (Get-Date).AddSeconds(3); Refused = $Refused }
  } catch { & $Refused }
}
# A new link for a page that was let go. control.json, in the state folder (where DataDir is), says where the service is
# now; its answer is looked for in the timer. Every 3 seconds at most, and not while something else is being asked.
$script:link = $null
$script:linkAfter = Get-Date
function Request-Link {
  if ($script:link -or $script:asked -or (Get-Date) -lt $script:linkAfter) { return }
  $script:linkAfter = (Get-Date).AddSeconds(3)
  try {
    $c = [IO.File]::ReadAllText((Join-Path (Split-Path $DataDir -Parent) 'control.json')) | ConvertFrom-Json
    $ask = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, ('http://127.0.0.1:{0}/page-token' -f [int]$c.port))
    $ask.Headers.Add('X-NotesBook-Token', [string]$c.token)
    $script:link = $http.SendAsync($ask)
  } catch { $script:link = $null }
}
function Receive-Link {
  if (-not $script:link -or -not $script:link.IsCompleted -or $script:asked) { return }
  $task = $script:link
  $script:link = $null
  if ($task.Status -ne 'RanToCompletion') { return }
  try { $new = [string]($task.Result.Content.ReadAsStringAsync().Result | ConvertFrom-Json).url } catch { return }
  $o = Get-Origin $new
  if (-not $o) { return }
  if ($o -ne $script:origin) { $script:offered = $o }
  Request-Page "Boolean(window.notesbookReconnect && window.notesbookReconnect($(ConvertTo-Json -InputObject $new -Compress)))" { }
}
$closeNow = { $script:mayClose = $true; $form.Close() }

# The window's X, or another program asking it to close (only Windows shutting down doesn't wait). A page that takes it from here says so (true) and closes the window itself, or stays because the
# person chose to. The settings page, an error page or one that doesn't answer in 3 seconds: closed at once.
$script:mayClose = $false
$script:closeBy = $null
$form.add_FormClosing({
  param($sender, $e)
  Save-Place -Now
  if ($script:mayClose -or $e.CloseReason -eq [System.Windows.Forms.CloseReason]::WindowsShutDown -or -not $view.CoreWebView2) { return }
  $e.Cancel = $true
  Request-Page 'Boolean(window.notesbookClose && window.notesbookClose())' $closeNow
})

# Another start handed over a link: show it here, in front. (Its origin may be new: the service restarted on
# another port.)
$script:ticks = 0
$script:theme = $null
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 300
$timer.add_Tick({
  if ($script:mayClose -or ($script:closeBy -and (Get-Date) -gt $script:closeBy)) { & $closeNow; return }
  # The page's theme, which can change at any time: looked at about once a second.
  $script:ticks++
  if ($script:ticks % 3 -eq 0) { Save-Place }
  if ($script:ticks % 3 -eq 0 -and $view.CoreWebView2 -and (-not $script:theme -or $script:theme.IsCompleted)) {
    try {
      if ($script:theme -and $script:theme.Status -eq 'RanToCompletion') {
        $theme, $lost = $script:theme.Result.Trim('"') -split ' '
        Set-Bar $theme
        if ($lost) { Request-Link }
      }
      $script:theme = $view.CoreWebView2.ExecuteScriptAsync("window.notesbookWindow = true; (document.documentElement.dataset.theme || '') + (window.notesbookLost ? ' lost' : '')")
    } catch { $script:theme = $null }
  }
  if ($closeSignal.WaitOne(0)) {
    # startup.ts stop, or the installer: no questions, but the notebook gets a moment to save what was just written.
    $script:closeBy = (Get-Date).AddSeconds(3)
    Request-Page 'Boolean(window.notesbookSave && window.notesbookSave())' $closeNow
    return
  }
  if ($script:asked) {
    $a = $script:asked
    if ($a.Task.IsCompleted) {
      $script:asked = $null
      if ($a.Task.IsFaulted -or $a.Task.IsCanceled -or $a.Task.Result -ne 'true') { & $a.Refused }
    } elseif ((Get-Date) -gt $a.Until) {
      $script:asked = $null
      & $a.Refused
    }
    if ($script:mayClose) { return }
  }
  Receive-Link
  if (-not $signal.WaitOne(0)) { return }
  try { $next = [IO.File]::ReadAllText($handoff).Trim() } catch { return }
  Remove-Item -LiteralPath $handoff -ErrorAction SilentlyContinue
  $o = Get-Origin $next
  if (-not $o -or -not $view.CoreWebView2) { return }
  # An open notebook turns to the page itself, so nothing written is lost; anything else is loaded.
  $script:origin = $o
  $script:next = $next
  Request-Page "Boolean(window.notesbookOpen && window.notesbookOpen($(ConvertTo-Json -InputObject $next -Compress)))" { $view.CoreWebView2.Navigate($script:next) }
  # 9, SW_RESTORE: maximized again when it was.
  if ($form.WindowState -eq [System.Windows.Forms.FormWindowState]::Minimized) { $null = [NotesBook.Win]::ShowWindow($form.Handle, 9) }
  # To the front. When Windows still refuses the focus, a moment on top at least puts it above the other windows.
  $form.TopMost = $true
  $form.TopMost = $false
  $null = [NotesBook.Win]::SetForegroundWindow($form.Handle)
  $form.Activate()
})

$form.add_Shown({
  # Started hidden (run-hidden.js, so no console flashes), Windows hides the first window shown too: show it now.
  $null = [NotesBook.Win]::ShowWindow($form.Handle, $(if ($left -and $left.maximized) { 3 } else { 5 }))
  $null = [NotesBook.Win]::SetForegroundWindow($form.Handle)
  $timer.Start()
  $null = $view.EnsureCoreWebView2Async($null)
})
$form.add_FormClosed({ $timer.Stop(); $view.Dispose() })

[System.Windows.Forms.Application]::Run($form)
$mutex.ReleaseMutex()
