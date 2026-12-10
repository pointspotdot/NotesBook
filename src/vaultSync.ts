// SPDX-License-Identifier: GPL-3.0-or-later
// vaultSync.ts
// How the vault travels between this PC and the phone (the settings' `vaultSync`). NotesBook doesn't sync the vault
// itself: something else does, and what NotesBook says and checks follows it. The setup page's advice, the vault
// check's plugin line, which conflicts are looked for, and the command the phone app runs to send its files to the PC.

export const VAULT_SYNC_METHODS = ['onedrive', 'git', 'google-drive', 'other'] as const;
export type VaultSyncMethod = (typeof VAULT_SYNC_METHODS)[number];

export interface VaultSyncInfo {
  /** As the settings page lists it. */
  label: string;
  /** The Obsidian plugin that syncs the vault, if this method has one (its id, and its name in Obsidian). */
  plugin?: { id: string; name: string };
  /**
   * The command that sends the phone's files on their way ("plugin id:command id", as Advanced URI names it). The phone
   * app's Open Home runs it through Advanced URI, as the sync plugins don't notice files written by other apps.
   */
  command?: string;
  /** What the setup page and the guides say about it, in one sentence. */
  about: string;
}

export const VAULT_SYNC: Record<VaultSyncMethod, VaultSyncInfo> = {
  onedrive: {
    label: 'OneDrive (the OneDrive Sync plugin)',
    plugin: { id: 'onedrive-sync', name: 'OneDrive Sync' },
    command: 'onedrive-sync:sync-now',
    about: 'The vault is in OneDrive, and the OneDrive Sync plugin syncs it with the phone while Obsidian is open.',
  },
  git: {
    label: 'A Git repository (the Git plugin)',
    plugin: { id: 'obsidian-git', name: 'Git' },
    // The Git plugin's "Commit-and-sync" (commit, pull, push): its id is "push".
    command: 'obsidian-git:push',
    about: 'The vault is a Git repository (a private one on GitHub, say), and the Git plugin commits, pulls and pushes it on each side.',
  },
  'google-drive': {
    label: 'Google Drive',
    about: 'The vault is in a Google Drive folder (Google Drive for desktop on the PC), and an app or plugin on the phone syncs it.',
  },
  other: {
    label: 'Something else',
    about: 'Another service or app keeps the vault in step between the PC and the phone (Obsidian Sync, Syncthing, Dropbox…).',
  },
};

/** The command the phone app runs: the one in the settings, else the method's own (none for some methods). */
export function syncCommand(method: VaultSyncMethod, custom?: string): string | undefined {
  return custom?.trim() || VAULT_SYNC[method].command;
}

/** A command as Obsidian names one: "<plugin id>:<command id>". */
export const COMMAND_ID = /^[a-z0-9][a-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Git's conflict markers in a note: a merge that stopped with both sides in the file. Only whole lines that start with
 * seven <, = or > count (=======, alone, also underlines Markdown headings: only with the other two).
 */
export function hasConflictMarkers(text: string): boolean {
  return /^<{7}( |$)/m.test(text) && /^>{7}( |$)/m.test(text) && /^={7}$/m.test(text);
}
