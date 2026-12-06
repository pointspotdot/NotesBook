// SPDX-License-Identifier: GPL-3.0-or-later
// task-lists.ts
// Shows each account's Google Tasks lists with their IDs, for "taskLists" in the settings. Read-only.
//
//   npm run tasks:lists

import { loadConfig } from '../src/config.ts';
import { accessToken } from '../src/google/oauth.ts';
import { defaultConfigPath } from '../src/paths.ts';

const config = loadConfig(defaultConfigPath());
for (const account of config.accounts) {
  console.log(`${account.key}:`);
  try {
    const token = await accessToken(config.oauth, account.key);
    const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=100', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const body = (await res.json()) as { items?: { id: string; title: string }[] };
    for (const l of body.items ?? []) {
      const synced = config.taskLists.find((t) => t.listId === l.id);
      console.log(`  ${l.id}  ${l.title}${synced ? `   (#gtask/${synced.key})` : ''}`);
    }
  } catch (e) {
    console.log(`  could not read: ${(e as Error).message}`);
  }
}
