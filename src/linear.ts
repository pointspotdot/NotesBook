// SPDX-License-Identifier: GPL-3.0-or-later
// linear.ts
// Linear (linear.app) issues in today's agenda, and in notes of their own (linearNotes.ts): the few GraphQL calls that
// needs, with plain fetch.
//
// - Connected with a personal API key (Linear: Settings → Account → Security & Access), saved on this PC only, next to
//   the Google sign-ins and encrypted like them (linear\key.json in %LOCALAPPDATA%\notesbook-os). Never in the settings, the vault, the
//   settings export or NotesBook.json.
// - Read: the issues assigned to you that are open, plus those completed since yesterday (so a tick done in Linear
//   shows as ticked rather than disappearing).
// - Written: only an issue's status, when you tick or untick it in the daily note: the team's first "completed"
//   status, or back to its first "unstarted" one (backlog when it has none); or to the one its note was given.
//
// Linear allows 2,500 requests an hour for an API key; a refresh makes a few (more only for over 50 open issues).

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
  /** The status, by the team's own name for it. */
  stateName: string;
  /** Who it is assigned to; '' for no one. */
  assignee: string;
  teamId: string;
  teamKey: string;
  /** ISO instant, or null. */
  completedAt: string | null;
  canceledAt: string | null;
}

/** One of a team's statuses. */
export interface LinearState {
  id: string;
  name: string;
  type: string;
  position: number;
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
  /** Open, made by you and assigned to someone else. */
  withOthers(): Promise<LinearIssue[]>;
  /** These ones, whatever their status; one that's gone (deleted, archived) is left out. */
  byId(ids: string[]): Promise<LinearIssue[]>;
  states(teamId: string): Promise<LinearState[]>;
  setState(issueId: string, stateId: string): Promise<void>;
}

/** A key as Linear makes them: lin_api_ and letters and digits. Anything else is refused before it's sent. */
export const LINEAR_KEY = /^lin_api_[A-Za-z0-9]{20,100}$/;

const PAGE = 50;
const MAX_PAGES = 4;
export const DONE_TYPES = ['completed', 'canceled', 'duplicate'];
const FIELDS = 'nodes { id identifier title url dueDate completedAt canceledAt state { type name } team { id key } assignee { name } } pageInfo { hasNextPage endCursor }';
const OPEN = `state: { type: { nin: ${JSON.stringify(DONE_TYPES)} } }`;

const ISSUES = `query Issues($after: String, $since: DateTimeOrDuration!) {
  viewer {
    assignedIssues(first: ${PAGE}, after: $after, filter: { or: [
      { ${OPEN} },
      { completedAt: { gte: $since } }
    ] }) { ${FIELDS} }
  }
}`;
const WITH_OTHERS = `query WithOthers($after: String) {
  viewer {
    createdIssues(first: ${PAGE}, after: $after, filter: { ${OPEN}, assignee: { null: false, isMe: { eq: false } } }) { ${FIELDS} }
  }
}`;
const BY_ID = `query ById($ids: [ID!]) { issues(first: ${PAGE}, filter: { id: { in: $ids } }) { ${FIELDS} } }`;

function readIssues(conn: any): LinearIssue[] {
  const instant = (x: unknown) => (typeof x === 'string' ? x : null);
  return (conn?.nodes ?? []).filter((n: any) => n?.id && n.identifier && n.team?.id).map((n: any) => ({
    id: String(n.id),
    identifier: String(n.identifier),
    title: String(n.title ?? ''),
    url: String(n.url ?? ''),
    dueDate: typeof n.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.dueDate) ? n.dueDate : null,
    stateType: String(n.state?.type ?? ''),
    stateName: String(n.state?.name ?? ''),
    assignee: String(n.assignee?.name ?? ''),
    teamId: String(n.team.id),
    teamKey: String(n.team.key ?? ''),
    completedAt: instant(n.completedAt),
    canceledAt: instant(n.canceledAt),
  }));
}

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

  // A team's statuses: looked up once per team.
  const known = new Map<string, LinearState[]>();
  async function states(teamId: string): Promise<LinearState[]> {
    if (!known.has(teamId)) {
      const data = await call<any>('query States($id: String!) { team(id: $id) { states(first: 100) { nodes { id name type position } } } }', { id: teamId });
      known.set(teamId, [...(data?.team?.states?.nodes ?? [])].sort((x, y) => x.position - y.position));
    }
    return known.get(teamId)!;
  }

  async function pages(query: string, variables: Record<string, unknown>, connection: string): Promise<LinearIssue[]> {
    const out: LinearIssue[] = [];
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data: any = await call<any>(query, { ...variables, after });
      const conn = data?.viewer?.[connection];
      out.push(...readIssues(conn));
      if (!conn?.pageInfo?.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
    return out;
  }

  async function setState(issueId: string, stateId: string): Promise<void> {
    const data = await call<any>(
      'mutation SetState($id: String!, $state: String!) { issueUpdate(id: $id, input: { stateId: $state }) { success } }',
      { id: issueId, state: stateId },
    );
    if (!data?.issueUpdate?.success) throw new LinearError('Linear did not change the issue');
  }

  return {
    async viewer() {
      const data = await call<any>('query { viewer { name email organization { name } } }');
      return { name: String(data.viewer?.name ?? ''), email: String(data.viewer?.email ?? ''), organization: String(data.viewer?.organization?.name ?? '') };
    },
    issues: (completedSince) => pages(ISSUES, { since: completedSince.toISOString() }, 'assignedIssues'),
    withOthers: () => pages(WITH_OTHERS, {}, 'createdIssues'),
    async byId(ids) {
      const out: LinearIssue[] = [];
      for (let i = 0; i < ids.length; i += PAGE) out.push(...readIssues((await call<any>(BY_ID, { ids: ids.slice(i, i + PAGE) }))?.issues));
      return out;
    },
    states,
    setState,
    async setDone(issueId, teamId, done) {
      const all = await states(teamId);
      const first = (type: string) => all.find((s) => s.type === type)?.id;
      const stateId = done ? first('completed') : (first('unstarted') ?? first('backlog'));
      if (!stateId) throw new LinearError(`Linear: the team has no ${done ? 'completed' : 'open'} status to move the issue to`);
      await setState(issueId, stateId);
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
