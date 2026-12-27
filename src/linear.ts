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
//   status, or back to its first "unstarted" one (backlog when it has none); or to the one its note was given. And who
//   it is assigned to, when you give it to someone (linearPeople.ts). New issues, from the notebook or a line with
//   #linear (linearNew.ts). And its due date and priority, changed in its note or in the notebook.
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
  /** Its place in PRIORITIES. */
  priority: number;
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

/** Linear's priorities, by their number there; 0 is none. The words are Linear's, as the states' are. */
export const PRIORITIES = ['', 'Urgent', 'High', 'Medium', 'Low'];

/** You, and the teams you can make issues in. */
export interface LinearMe {
  id: string;
  teams: { id: string; key: string; name: string }[];
}

export interface NewIssue {
  /** Chosen here (a UUID), so that asking again after a lost answer never makes a second one. */
  id: string;
  teamId: string;
  title: string;
  assigneeId: string;
  dueDate?: string;
}

export interface LinearComment {
  id: string;
  /** Markdown, as the description. */
  body: string;
  at: string;
  who: string;
  /** The comment it answers. */
  reply?: string;
  resolved?: true;
  /** The words of the description it's about. */
  quoted: string;
}

export interface LinearTexts {
  description: string;
  comments: LinearComment[];
  /** There are older comments than these. */
  more: boolean;
}

/** Someone an issue can be given to. */
export interface LinearPerson {
  id: string;
  name: string;
  /** Linear's short name for them (the one after an @ there). */
  displayName: string;
}

/** A project, with its open issues (the first ones, when there are many). */
export interface LinearProject {
  name: string;
  url: string;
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
  /** The team's active members. */
  people(teamId: string): Promise<LinearPerson[]>;
  assign(issueId: string, personId: string): Promise<void>;
  /** Its due date (null: none) or its priority (a place in PRIORITIES). */
  change(issueId: string, to: { dueDate?: string | null; priority?: number }): Promise<void>;
  /** The descriptions and the comments of these issues, by issue ID. */
  texts(ids: string[]): Promise<Map<string, LinearTexts>>;
  /** Changes the description, and gives it as Linear writes it. */
  describe(issueId: string, description: string): Promise<string>;
  /** Comments on the issue, or finds the comment already made with that ID (a UUID chosen here). */
  comment(comment: { id: string; issueId: string; body: string }): Promise<LinearComment>;
  me(): Promise<LinearMe>;
  /** Makes the issue, or finds the one already made with that ID. */
  create(issue: NewIssue): Promise<LinearIssue>;
  /** The workspace's projects, by name. */
  projects(): Promise<LinearProject[]>;
  /** Those with this address's ID, or this name (two can have the same one), with their open issues; `more`: not all. */
  project(by: { slugId: string } | { name: string }): Promise<(LinearProject & { issues: LinearIssue[]; more: boolean })[]>;
}

/** A key as Linear makes them: lin_api_ and letters and digits. Anything else is refused before it's sent. */
export const LINEAR_KEY = /^lin_api_[A-Za-z0-9]{20,100}$/;

const PAGE = 50;
const MAX_PAGES = 4;
export const DONE_TYPES = ['completed', 'canceled', 'duplicate'];
const FIELDS = 'nodes { id identifier title url dueDate priority completedAt canceledAt state { type name } team { id key } assignee { name } } pageInfo { hasNextPage endCursor }';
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

const PROJECTS = `query Projects($after: String) { projects(first: 100, after: $after) { nodes { name url } pageInfo { hasNextPage endCursor } } }`;
const PROJECT = `query Project($filter: ProjectFilter!) { projects(first: 2, filter: $filter) { nodes { name url issues(first: ${PAGE}, filter: { ${OPEN} }) { ${FIELDS} } } } }`;

const COMMENT = 'id body createdAt resolvedAt quotedText user { name } botActor { name } externalUser { name } parent { id }';
/** Few at a time: each may bring its 50 comments. */
const TEXTS_AT_ONCE = 10;
const TEXTS = `query Texts($ids: [ID!]) { issues(first: ${TEXTS_AT_ONCE}, filter: { id: { in: $ids } }) { nodes { id description comments(first: 50, orderBy: createdAt) { nodes { ${COMMENT} } pageInfo { hasNextPage } } } } }`;

const readComment = (n: any): LinearComment => ({
  id: String(n.id), body: String(n.body ?? ''), at: String(n.createdAt ?? ''), who: String(n.user?.name ?? n.externalUser?.name ?? n.botActor?.name ?? ''), quoted: String(n.quotedText ?? ''),
  ...(n.parent?.id ? { reply: String(n.parent.id) } : {}), ...(n.resolvedAt ? { resolved: true as const } : {}),
});

function readIssues(conn: any): LinearIssue[] {
  const instant = (x: unknown) => (typeof x === 'string' ? x : null);
  return (conn?.nodes ?? []).filter((n: any) => n?.id && n.identifier && n.team?.id).map((n: any) => ({
    id: String(n.id),
    identifier: String(n.identifier),
    title: String(n.title ?? ''),
    url: String(n.url ?? ''),
    dueDate: typeof n.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n.dueDate) ? n.dueDate : null,
    priority: PRIORITIES[n.priority] ? Number(n.priority) : 0,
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

  async function update(issueId: string, input: { stateId?: string; assigneeId?: string; dueDate?: string | null; priority?: number }): Promise<void> {
    const data = await call<any>('mutation Update($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }', { id: issueId, input });
    if (!data?.issueUpdate?.success) throw new LinearError('Linear did not change the issue');
  }

  const setState = (issueId: string, stateId: string) => update(issueId, { stateId });
  const members = new Map<string, LinearPerson[]>();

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
    async people(teamId) {
      if (!members.has(teamId)) {
        const data = await call<any>('query People($id: String!) { team(id: $id) { members(first: 250) { nodes { id name displayName active app } } } }', { id: teamId });
        const all: any[] = data?.team?.members?.nodes ?? [];
        members.set(teamId, all.filter((p) => p.active && !p.app).map((p) => ({ id: String(p.id), name: String(p.name ?? ''), displayName: String(p.displayName ?? '') })).sort((a, b) => a.name.localeCompare(b.name)));
      }
      return members.get(teamId)!;
    },
    async projects() {
      const out: LinearProject[] = [];
      let after: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const conn: any = (await call<any>(PROJECTS, { after }))?.projects;
        out.push(...(conn?.nodes ?? []).map((p: any) => ({ name: String(p.name ?? ''), url: String(p.url ?? '') })));
        if (!conn?.pageInfo?.hasNextPage) break;
        after = conn.pageInfo.endCursor;
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    async project(by) {
      const filter = 'slugId' in by ? { slugId: { eq: by.slugId } } : { name: { eqIgnoreCase: by.name } };
      return ((await call<any>(PROJECT, { filter }))?.projects?.nodes ?? []).map((p: any) => ({ name: String(p.name ?? ''), url: String(p.url ?? ''), issues: readIssues(p.issues), more: Boolean(p.issues?.pageInfo?.hasNextPage) }));
    },
    async me() {
      const v = (await call<any>('query Me { viewer { id teams(first: 100) { nodes { id key name } } } }'))?.viewer;
      return { id: String(v?.id ?? ''), teams: (v?.teams?.nodes ?? []).map((t: any) => ({ id: String(t.id), key: String(t.key ?? ''), name: String(t.name ?? '') })) };
    },
    async create(issue) {
      const find = async () => readIssues((await call<any>(BY_ID, { ids: [issue.id] }))?.issues)[0];
      const there = await find();
      if (there) return there;
      const { dueDate, ...rest } = issue;
      const data = await call<any>('mutation Create($input: IssueCreateInput!) { issueCreate(input: $input) { success } }', { input: { ...rest, ...(dueDate ? { dueDate } : {}) } });
      const made = data?.issueCreate?.success ? await find() : undefined;
      if (!made) throw new LinearError('Linear did not make the issue');
      return made;
    },
    change: update,
    async texts(ids) {
      const out = new Map<string, LinearTexts>();
      for (let i = 0; i < ids.length; i += TEXTS_AT_ONCE) {
        const data = await call<any>(TEXTS, { ids: ids.slice(i, i + TEXTS_AT_ONCE) });
        for (const n of data?.issues?.nodes ?? []) out.set(String(n.id), { description: String(n.description ?? ''), comments: (n.comments?.nodes ?? []).filter((c: any) => c?.id && c.createdAt).map(readComment), more: Boolean(n.comments?.pageInfo?.hasNextPage) });
      }
      return out;
    },
    async describe(issueId, description) {
      const data = await call<any>('mutation Describe($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { description } } }', { id: issueId, input: { description } });
      if (!data?.issueUpdate?.success) throw new LinearError('Linear did not change the description', 400);
      return String(data.issueUpdate.issue?.description ?? description);
    },
    async comment(input) {
      const found = (await call<any>(`query Said($id: ID!) { comments(first: 1, filter: { id: { eq: $id } }) { nodes { ${COMMENT} } } }`, { id: input.id }))?.comments?.nodes?.[0];
      if (found) return readComment(found);
      const data = await call<any>(`mutation Comment($input: CommentCreateInput!) { commentCreate(input: $input) { success comment { ${COMMENT} } } }`, { input });
      if (!data?.commentCreate?.success || !data.commentCreate.comment) throw new LinearError('Linear did not take the comment', 400);
      return readComment(data.commentCreate.comment);
    },
    assign: (issueId, personId) => update(issueId, { assigneeId: personId }),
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
