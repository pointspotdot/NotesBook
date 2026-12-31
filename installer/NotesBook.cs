// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook.exe, what the shortcuts of an installed NotesBook open: it starts the app's own Node.js with no window at
// all, and ends. (node.exe is a console program: opened by a shortcut, it would show a black window.)
//
//   NotesBook.exe              the notebook, starting NotesBook first if it isn't running
//   NotesBook.exe settings     the settings
//   NotesBook.exe background   the service, as at login
//   NotesBook.exe check        nothing: says, by ending well, that Windows lets it run (scripts/startup.ts asks)
//
// Compiled by scripts/build-launcher.ts with the C# 5 compiler that comes with Windows. A copy run from the repository
// doesn't have it, and goes through run-hidden.js.

using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class Launcher {
  [STAThread]
  static int Main(string[] args) {
    string what = args.Length == 0 ? "today" : args[0];
    if (args.Length > 1) return 2;
    string command;
    switch (what) {
      case "check": return 0;
      case "today": command = @"scripts\settings.ts|today"; break;
      case "settings": command = @"scripts\settings.ts"; break;
      case "background": command = @"src\cli.ts|run --background"; break;
      default: return 2;
    }
    string app = AppDomain.CurrentDomain.BaseDirectory;
    string[] parts = command.Split('|');
    try {
      var start = new ProcessStartInfo(Path.Combine(app, @"node\node.exe"));
      start.Arguments = "\"" + Path.Combine(app, parts[0]) + "\"" + (parts.Length > 1 ? " " + parts[1] : "");
      start.WorkingDirectory = app;
      start.UseShellExecute = false;
      start.CreateNoWindow = true;
      using (Process.Start(start)) { }
      return 0;
    } catch (Exception e) {
      if (what != "background") MessageBox.Show("NotesBook could not start. Installing it again puts back what is missing; your notes and settings stay as they are.\n\n" + e.Message, "NotesBook", MessageBoxButtons.OK, MessageBoxIcon.Error);
      return 1;
    }
  }
}
