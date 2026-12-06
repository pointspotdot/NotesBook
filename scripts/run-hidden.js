// SPDX-License-Identifier: GPL-3.0-or-later
// run-hidden.js
// Runs a command with no window at all, not even for a moment. Used for the service at login
// and for the tray icon. Run it with Windows Script Host, which has no console of its own:
//
//   wscript.exe //B //Nologo //E:JScript run-hidden.js <program> [arguments...]
//
// The command is started with window style 0 (hidden), so a console program's window is created
// hidden. (powershell.exe -WindowStyle Hidden would hide its window only after it has appeared.)
// JScript (Windows Script Host), not Node.

var args = WScript.Arguments;
if (args.length === 0) WScript.Quit(1);

// Quote an argument the way Windows programs parse their command line.
function quote(a) {
  if (a !== '' && !/[\s"]/.test(a)) return a;
  return '"' + a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';
}

var parts = [];
for (var i = 0; i < args.length; i++) parts.push(quote(args.Item(i)));
new ActiveXObject('WScript.Shell').Run(parts.join(' '), 0, false);
