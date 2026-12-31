; SPDX-License-Identifier: GPL-3.0-or-later
; NotesBook's installer (Inno Setup 6). Built by scripts/build-installer.ts, which stages the files and passes:
;   /DAppVersion=<version> /DStage=<staged files> /DOutDir=<output folder>
;
; Per user, without admin rights: %LOCALAPPDATA%\Programs\NotesBook, with its own Node (node\node.exe).
; Installing over a running NotesBook stops it first; afterwards NotesBook starts at login and now.
; Uninstalling stops it and removes the program; its settings, sign-ins and state only if you say so.
; The vault is never touched.
;
; /DTest (build-installer.ts --test) makes a separate "NotesBook Test", to try the installer on a PC that has NotesBook:
; its own ID, folder and Start menu entries, and its uninstaller never deletes the real settings.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Stage
  #define Stage "..\build\installer\stage"
#endif
#ifndef OutDir
  #define OutDir "..\build\installer"
#endif

#ifdef Test
  #define AppGuid "6F2B8C1E-4A7D-4E3B-9C5A-2D1F0E8B7A65"
  #define Name "NotesBook Test"
  #define Data "notesbook-os-test"
#else
  #define AppGuid "6F2B8C1E-4A7D-4E3B-9C5A-2D1F0E8B7A64"
  #define Name "NotesBook"
  #define Data "notesbook-os"
#endif

[Setup]
AppId={{{#AppGuid}}
AppName={#Name}
AppVersion={#AppVersion}
AppVerName={#Name} {#AppVersion}
AppPublisher=NotesBook
DefaultDirName={localappdata}\Programs\{#Name}
DisableDirPage=auto
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#OutDir}
OutputBaseFilename={#StringChange(Name, ' ', '-')}-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; NotesBook is stopped by PrepareToInstall below, not by the Restart Manager.
CloseApplications=no
UninstallDisplayName={#Name}
UninstallDisplayIcon={app}\assets\logo\notesbook.ico
SetupIconFile={#Stage}\assets\logo\notesbook.ico

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[InstallDelete]
; An update replaces the program's own folders whole (files that a new version no longer has go away).
Type: filesandordirs; Name: "{app}\src"
Type: filesandordirs; Name: "{app}\scripts"
Type: filesandordirs; Name: "{app}\docs"
Type: filesandordirs; Name: "{app}\webview2"

[Icons]
; startup.ts, below, writes it again, and the others: without NotesBook.exe where Windows doesn't let it run.
Name: "{userprograms}\{#Name}\NotesBook settings"; Filename: "{app}\NotesBook.exe"; Parameters: "settings"; WorkingDir: "{app}"; IconFilename: "{app}\assets\logo\notesbook.ico"; AppUserModelID: "NotesBook.Settings"
Name: "{userprograms}\{#Name}\Uninstall NotesBook"; Filename: "{uninstallexe}"

[Run]
; Starts at login (the Startup folder's shortcut) and now.
Filename: "{app}\node\node.exe"; Parameters: """{app}\scripts\startup.ts"" install --node ""{app}\node\node.exe"" --start"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated; StatusMsg: "Starting NotesBook…"
Filename: "{sys}\wscript.exe"; Parameters: "//B //Nologo //E:JScript ""{app}\scripts\run-hidden.js"" ""{app}\node\node.exe"" ""{app}\scripts\settings.ts"" open"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent; Description: "Open NotesBook"

[UninstallRun]
Filename: "{app}\node\node.exe"; Parameters: """{app}\scripts\startup.ts"" stop"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated; RunOnceId: "StopNotesBook"
Filename: "{app}\node\node.exe"; Parameters: """{app}\scripts\startup.ts"" uninstall"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveStartup"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
; The version before the last Update now (src/updater.ts).
Type: filesandordirs; Name: "{app}.previous"

[Code]
var
  RemoveData: Boolean;

{ Installing over a running NotesBook: stop it, so its files (node.exe) can be replaced. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
  Node: String;
begin
  Result := '';
  Node := ExpandConstant('{app}\node\node.exe');
  if FileExists(Node) then
    Exec(Node, '"' + ExpandConstant('{app}\scripts\startup.ts') + '" stop', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code);
end;

function InitializeUninstall(): Boolean;
begin
  RemoveData := (not UninstallSilent) and
    (MsgBox('Also delete NotesBook''s settings, Google sign-ins, state and log?' + #13#10 + #13#10 +
            'Your vault is never deleted. Keep them if you will install NotesBook again.',
            mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES);
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and RemoveData then
  begin
    DelTree(ExpandConstant('{userappdata}\{#Data}'), True, True, True);
    DelTree(ExpandConstant('{localappdata}\{#Data}'), True, True, True);
  end;
end;
