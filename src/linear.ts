// SPDX-License-Identifier: GPL-3.0-or-later
// linear.ts
// Linear (linear.app) issues in today's agenda: the few GraphQL calls that needs, with plain fetch.
//
// - Connected with a personal API key (Linear: Settings → Account → Security & Access), saved on this PC only, next to
//   the Google sign-ins and encrypted like them (linear\key.json in %LOCALAPPDATA%\notesbook-os). Never in the settings, the vault, the
//   settings export or NotesBook.json.
// - Read: the issues assigned to you that are open, plus those completed since yesterday (so a tick done in Linear
//   shows as ticked rather than disappearing).
// - Written: only an issue's status, when you tick or untick it in the daily note: the team's first "completed"
//   status, or back to its first "unstarted" one (backlog when it has none).
//
// Linear allows 2,500 requests an hour for an API key; a refresh makes one or two (more only for over 50 open issues).

import { existsSync } from 'node:fs';
import path from 'node:path';
import { localDataDir } from './paths.ts';
import { readSecretJson, removeSecret, writeSecretJson } from './secrets.ts';

export const LINEAR_API = 'https://api.linear.app/graphql';
/** Where Linear's API keys are made, for the settings page. */
export const LINEAR_KEYS_PAGE = 'https://linear.app/settings/account/security';

/** Linear refused the key (revoked, mistyped, or API keys turned off for the workspace). */
export class LinearAuthError extends Error {}
export class LinearError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export interface LinearIssue {
  id: string;
  /** Like ENG-123. */
  identifier: string;
  title: string;
  url: string;
  /** YYYY-MM-DD, or null. */
  dueDate: string | null;
  /** triage, backlog, unstarted, started, completed, canceled or duplicate. */
  stateType: string;
  teamId: string;
  teamKey: string;
  /** ISO instant, or null. */
  completedAt: string | null;
}

export interface LinearViewer {
  name: string;
  email: string;
  organization: string;
}

export interface LinearApi {
  viewer(): Promise<LinearViewer>;
  /** Assigned to you: open, or completed since `completedSince`. */
  issues(completedSince: Date): Promise<LinearIssue[]>;
  /** Completes the issue (done) or reopens it. */
  setDone(issueId: string, teamId: string, done: boolean): Promise<void>;
}

/** A key as Linear makes them: lin_api_ and letters and digits. Anything else is refused before it's sent. */
export const LINEAR_KEY = /^lin_api_[A-Za-z0-9]{20,100}$/;

const PAGE = 50;
const MAX_PAGES = 4;
const DONE_TYPES = ['completed', 'canceled', 'duplicate'];

const ISSUES = `query Issues($after: String, $since: DateTimeOrDuration!) {
  viewer {
    assignedIssues(first: ${PAGE}, after: $after, filter: { or: [
      { state: { type: { nin: ${JSON.stringify(DONE_TYPES)} } } },
      { completedAt: { gte: $since } }
    ] }) {
      nodes { id identifier title url dueDate completedAt state { type } team { id key } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

export function linearApi(apiKey: string, fetchImpl: typeof fetch = fetch, endpoint = LINEAR_API): LinearApi {
  async function call<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: apiKey },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new LinearError(`Linear can't be reached: ${(e as Error).message}`);
    }
    const body: any = await res.json().catch(() => null);
    const errors: any[] = Array.isArray(body?.errors) ? body.errors : [];
    if (res.status === 401 || errors.some((e) => e?.extensions?.code === 'AUTHENTICATION_ERROR')) {
      throw new LinearAuthError('Linear refused the API key');
    }
    if (res.status === 429 || errors.some((e) => e?.extensions?.code === 'RATELIMITED')) {
      throw new LinearError('Linear: too many requests this hour; trying again later', 429);
    }
    if (!res.ok || errors.length || !body?.data) {
      const message = errors[0]?.extensions?.userPresentableMessage ?? errors[0]?.message ?? `HTTP ${res.status}`;
      throw new LinearError(`Linear: ${message}`, res.status);
    }
    return body.data as T;
  }

  // A team's statuses for ticking: looked up once per team.
  const statuses = new Map<string, { completed?: string; reopen?: string }>();
  async function teamStatuses(teamId: string) {
    const known = statuses.get(teamId);
    if (known) return known;
    const data = await call<any>(
      `query States($id: String!) { team(id: $id) { states(first: 100, filter: { type: { in: ["completed", "unstarted", "backlog"] } }) { nodes { id type position } } } }`,
      { id: teamId },
    );
    const nodes: { id: string; type: string; position: number }[] = data?.team?.states?.nodes ?? [];
    const first = (type: string) => nodes.filter((n) => n.type === type).sort((a, b) => a.position - b.position)[0]?.id;
    const found = { completed: first('completed'), reopen: first('unstarted') ?? first('backlog') };
    statuses.set(teamId, found);
    return found;
  }

  return {
    async viewer() {
      const data = await call<any>('query { viewer { name email organization { name } } }');
      return { name: String(data.viewer?.name ?? ''), email: String(data.viewer?.email ?? ''), organization: String(data.viewer?.organization?.name ?? '') };
    },
    async issues(completedSince) {
      const out: LinearIssue[] = [];
      let after: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const data: any = await call<any>(ISSUES, { after, since: completedSince.toISOString() });
        const conn = data?.viewer?.assignedIssues;
        for (const n of conn?.nodes ?? []) {
          if (!n?.id || !n.identifier || !n.team?.id) continue;
          out.push({
            id: String(n.id),
            identifier: String(n.identifier),
            title: String(n.title ?? ''),
            url: String(n.url ?? ''),
            dueDate: typeof n.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.dueDate) ? n.dueDate : null,
            stateType: String(n.state?.type ?? ''),
            teamId: String(n.team.id),
            teamKey: String(n.team.key ?? ''),
            completedAt: typeof n.completedAt === 'string' ? n.completedAt : null,
          });
        }
        if (!conn?.pageInfo?.hasNextPage) break;
        after = conn.pageInfo.endCursor;
      }
      return out;
    },
    async setDone(issueId, teamId, done) {
      const s = await teamStatuses(teamId);
      const stateId = done ? s.completed : s.reopen;
      if (!stateId) throw new LinearError(`Linear: the team has no ${done ? 'completed' : 'open'} status to move the issue to`);
      const data = await call<any>(
        'mutation Done($id: String!, $state: String!) { issueUpdate(id: $id, input: { stateId: $state }) { success } }',
        { id: issueId, state: stateId },
      );
      if (!data?.issueUpdate?.success) throw new LinearError('Linear did not change the issue');
    },
  };
}

/**
 * Whether an issue belongs in today's agenda: open and due today or earlier, or in progress (most issues have no due
 * date); or completed, and either completed today or already listed in today's note.
 */
export function showIssue(i: LinearIssue, today: string, alreadyListed: boolean, localDate: (d: Date) => string): boolean {
  if (!i.title.trim()) return false;
  if (i.stateType === 'completed') return alreadyListed || (i.completedAt !== null && localDate(new Date(i.completedAt)) === today);
  if (DONE_TYPES.includes(i.stateType)) return false;
  return (i.dueDate !== null && i.dueDate <= today) || i.stateType === 'started';
}

/** Only links to Linear's own pages go into a note (LINKED, in agenda.ts, reads them back). */
export const safeLinearUrl = (url: string) => (/^https:\/\/linear\.app\/[A-Za-z0-9\-._~/]+$/.test(url) ? url : undefined);

// --- The key, on this PC ------------------------------------------------------------------------------------------

/** Where the key is kept (tests give their own folder). */
export const linearKeyPath = (dir = localDataDir()) => path.join(dir, 'linear', 'key.json');

/** Whether one is kept, without opening it. */
export const hasLinearKey = (dir?: string) => existsSync(linearKeyPath(dir));

export async function readLinearKey(dir?: string): Promise<string | null> {
  const key = (await readSecretJson<{ apiKey?: unknown }>(linearKeyPath(dir)))?.apiKey;
  return typeof key === 'string' && LINEAR_KEY.test(key) ? key : null;
}

export async function saveLinearKey(apiKey: string, dir?: string): Promise<void> {
  await writeSecretJson(linearKeyPath(dir), { apiKey });
}

export async function removeLinearKey(dir?: string): Promise<void> {
  await removeSecret(linearKeyPath(dir));
}
