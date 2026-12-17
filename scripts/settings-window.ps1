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

[System.Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object System.Windows.Forms.Form
$form.Text = 'NotesBook settings'
$form.StartPosition = 'CenterScreen'
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Size = New-Object System.Drawing.Size([Math]::Min(1280, $area.Width - 80), [Math]::Min(900, $area.Height - 80))
$form.MinimumSize = New-Object System.Drawing.Size(640, 480)
$icon = Join-Path (Split-Path $PSScriptRoot -Parent) 'assets\logo\notesbook.ico'
if (Test-Path -LiteralPath $icon) { $form.Icon = New-Object System.Drawing.Icon($icon) }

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
# Pinned, the window starts again the way the Start menu does (scripts/settings.ts, with the app's own Node.js).
$app = Split-Path $PSScriptRoot -Parent
$node = Join-Path $app 'node\node.exe'
$relaunch = if (Test-Path -LiteralPath $node) {
  '"{0}" //B //Nologo //E:JScript "{1}" "{2}" "{3}"' -f (Join-Path $env:SystemRoot 'System32\wscript.exe'),
    (Join-Path $PSScriptRoot 'run-hidden.js'), $node, (Join-Path $PSScriptRoot 'settings.ts')
} else { $null }
try { [NotesBook.Taskbar]::SetApp($form.Handle, 'NotesBook.Settings', "$icon,0", 'NotesBook settings', $relaunch) } catch { }

$view = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$view.Dock = [System.Windows.Forms.DockStyle]::Fill
$props = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties
$props.UserDataFolder = Join-Path $DataDir 'profile'
$view.CreationProperties = $props
$form.Controls.Add($view)

$isOurs = { param([string]$Link) (Get-Origin $Link) -eq $script:origin }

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
    if (-not (& $isOurs $e.Uri)) {
      $e.Cancel = $true
      Open-Outside $e.Uri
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

# Another start handed over a link: show it here, in front. (Its origin may be new: the service restarted on
# another port.)
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 300
$timer.add_Tick({
  if ($closeSignal.WaitOne(0)) { $form.Close(); return }
  if (-not $signal.WaitOne(0)) { return }
  try { $next = [IO.File]::ReadAllText($handoff).Trim() } catch { return }
  Remove-Item -LiteralPath $handoff -ErrorAction SilentlyContinue
  $o = Get-Origin $next
  if (-not $o -or -not $view.CoreWebView2) { return }
  $script:origin = $o
  $view.CoreWebView2.Navigate($next)
  if ($form.WindowState -eq [System.Windows.Forms.FormWindowState]::Minimized) { $form.WindowState = [System.Windows.Forms.FormWindowState]::Normal }
  # To the front. When Windows still refuses the focus, a moment on top at least puts it above the other windows.
  $form.TopMost = $true
  $form.TopMost = $false
  $null = [NotesBook.Win]::SetForegroundWindow($form.Handle)
  $form.Activate()
})

$form.add_Shown({
  # Started hidden (run-hidden.js, so no console flashes), Windows hides the first window shown too: show it now.
  $null = [NotesBook.Win]::ShowWindow($form.Handle, 5)
  $null = [NotesBook.Win]::SetForegroundWindow($form.Handle)
  $timer.Start()
  $null = $view.EnsureCoreWebView2Async($null)
})
$form.add_FormClosed({ $timer.Stop(); $view.Dispose() })

[System.Windows.Forms.Application]::Run($form)
$mutex.ReleaseMutex()
