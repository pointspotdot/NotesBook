// SPDX-License-Identifier: GPL-3.0-or-later
import path from 'node:path';

/** Obsidian link to a note, by vault name (the vault folder's name) and path in the vault without .md. */
/** obsidian:// link to the vault, as Obsidian last had it. */
export const vaultUri = (vault: string) => `obsidian://open?vault=${encodeURIComponent(path.basename(vault))}`;

export function obsidianUri(vault: string, file: string): string {
  const rel = path.relative(vault, file).split(path.sep).join('/').replace(/\.md$/i, '');
  return `obsidian://open?vault=${encodeURIComponent(path.basename(vault))}&file=${encodeURIComponent(rel)}`;
}
