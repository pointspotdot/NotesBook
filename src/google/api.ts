// SPDX-License-Identifier: GPL-3.0-or-later
// The few Google Calendar and Tasks calls feature 1 needs, with plain fetch.

import type { CalendarEvent, GoogleTask } from '../agenda.ts';
import { addDays } from '../dates.ts';
import type { EventInfo, SeriesInfo, When } from '../events.ts';
import { AuthError, GoogleError } from './errors.ts';
import { accessToken, type OAuthClient } from './oauth.ts';

const CALENDAR = 'https://www.googleapis.com/calendar/v3';
const TASKS = 'https://tasks.googleapis.com/tasks/v1';

export interface GoogleApi {
  /** Events of one calendar between two instants (without the calendar name filled in). */
  events(account: string, calendarId: string, from: Date, to: Date): Promise<Omit<CalendarEvent, 'calendar'>[]>;
  taskLists(account: string): Promise<{ id: string; title: string }[]>;
  /** Open tasks, plus tasks completed since `completedSince`. */
  tasks(account: string, listId: string, completedSince: Date): Promise<GoogleTask[]>;
  setTaskDone(account: string, listId: string, taskId: string, done: boolean): Promise<void>;

  // Feature 2: calendar events create notes.
  /** Events (occurrences of recurring ones included) starting between two instants, cancelled ones included. */
  upcomingEvents(account: string, calendarId: string, from: Date, to: Date): Promise<EventInfo[]>;
  /** One event or occurrence by ID; null if it no longer exists. */
  getEvent(account: string, calendarId: string, eventId: string): Promise<EventInfo | null>;
  /** A series' occurrences between two instants and its next one; null if the series was deleted. */
  series(account: string, calendarId: string, seriesId: string, from: Date, to: Date): Promise<SeriesInfo | null>;

  /** Adds an event with an ID of ours (0-9, a-v), so asking twice never makes two; one already there is returned. */
  insertEvent(account: string, calendarId: string, event: { id: string; title: string; when: When; location: string }): Promise<EventInfo>;
  /** Gives an event another title, or other days or hours; the rest of it stays. */
  changeEvent(account: string, calendarId: string, eventId: string, to: { title?: string; when?: When }): Promise<void>;
  /** Deletes an event (Google keeps it in the calendar's bin for a while); one already gone is no error. */
  deleteEvent(account: string, calendarId: string, eventId: string): Promise<void>;

  // Feature 3: two-way task sync.
  /** One task; null if it no longer exists (e.g. a past occurrence of a recurring task). */
  getTask(account: string, listId: string, taskId: string): Promise<GoogleTask | null>;
  insertTask(account: string, listId: string, fields: { title: string; due: string | null; done: boolean }): Promise<GoogleTask>;
  patchTask(account: string, listId: string, taskId: string, fields: TaskChange): Promise<void>;
  /** Deletes a task for good; one already gone is no error. */
  deleteTask(account: string, listId: string, taskId: string): Promise<void>;
}

/** A change to a task. `due` is a calendar date (YYYY-MM-DD), or null to clear it. */
export interface TaskChange {
  title?: string;
  due?: string | null;
  done?: boolean;
}

export function googleApi(client: OAuthClient): GoogleApi {
  async function call(account: string, url: string, init: RequestInit = {}): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const token = await accessToken(client, account, attempt > 0);
      const res = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 401 && attempt === 0) continue; // token revoked early: refresh once
      if (res.status === 401) throw new AuthError(account, `account "${account}" must sign in again`);
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        throw new GoogleError(res.status, `${init.method ?? 'GET'} ${new URL(url).pathname} failed: ${res.status} ${detail}`);
      }
      return res.status === 204 ? null : res.json();
    }
  }

  async function allPages(account: string, url: string, params: Record<string, string>): Promise<any[]> {
    const items: any[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams(params);
      if (pageToken) q.set('pageToken', pageToken);
      const data = await call(account, `${url}?${q}`);
      items.push(...(data.items ?? []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return items;
  }

  const toTask = (t: any): GoogleTask => ({
    id: t.id,
    title: t.title ?? '',
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    due: t.due,
    completed: t.completed,
    deleted: t.deleted === true,
    notes: t.notes,
    parent: t.parent,
  });
  const taskUrl = (listId: string, taskId?: string) =>
    `${TASKS}/lists/${encodeURIComponent(listId)}/tasks${taskId ? `/${encodeURIComponent(taskId)}` : ''}`;
  /** The API's fields for a change: due dates are midnight UTC; null clears. */
  const taskBody = (f: TaskChange) => {
    const body: Record<string, unknown> = {};
    if (f.title !== undefined) body.title = f.title;
    if (f.due !== undefined) body.due = f.due ? `${f.due}T00:00:00.000Z` : null;
    if (f.done !== undefined) Object.assign(body, f.done ? { status: 'completed' } : { status: 'needsAction', completed: null });
    return body;
  };

  const toWhen = (t: any, end?: any): When | undefined => {
    if (t?.date) return { allDay: true, date: t.date, endDate: end?.date ?? addDays(t.date, 1) };
    if (t?.dateTime) return { allDay: false, start: new Date(t.dateTime), end: end?.dateTime ? new Date(end.dateTime) : undefined };
    return undefined;
  };
  const toEvent = (e: any): EventInfo => {
    const original = toWhen(e.originalStartTime);
    return {
      id: e.id,
      seriesId: e.recurringEventId,
      cancelled: e.status === 'cancelled',
      declined: e.attendees?.some((a: any) => a.self && a.responseStatus === 'declined') ?? false,
      title: e.summary ?? '',
      description: e.description ?? '',
      location: e.location ?? '',
      // A cancelled occurrence may come without its times: use the planned ones.
      when: toWhen(e.start, e.end) ?? original ?? { allDay: true, date: '1970-01-01', endDate: '1970-01-02' },
      original,
    };
  };
  const eventsUrl = (calendarId: string) => `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events`;
  /** null for 404 / 410 (gone). */
  async function orGone<T>(p: Promise<T>): Promise<T | null> {
    try {
      return await p;
    } catch (e) {
      if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) return null;
      throw e;
    }
  }

  return {
    async upcomingEvents(account, calendarId, from, to) {
      const items = await allPages(account, eventsUrl(calendarId), {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: 'true',
        showDeleted: 'true',
        maxResults: '250',
      });
      return items.map(toEvent);
    },

    async getEvent(account, calendarId, eventId) {
      const e = await orGone(call(account, `${eventsUrl(calendarId)}/${encodeURIComponent(eventId)}`));
      return e ? toEvent(e) : null;
    },

    async insertEvent(account, calendarId, { id, title, when, location }) {
      const at = (d: string | undefined, i: Date | undefined) => (when.allDay ? { date: d } : { dateTime: i!.toISOString() });
      const body = { id, summary: title, ...(location ? { location } : {}), start: at(when.date, when.start), end: at(when.endDate, when.end) };
      try {
        return toEvent(await call(account, eventsUrl(calendarId), { method: 'POST', body: JSON.stringify(body) }));
      } catch (e) {
        if (!(e instanceof GoogleError && e.status === 409)) throw e;
        return toEvent(await call(account, `${eventsUrl(calendarId)}/${id}`));
      }
    },

    async changeEvent(account, calendarId, eventId, { title, when }) {
      // What it had of the other kind (a day, or an hour) stays unless it is cleared.
      const at = (d: string | undefined, i: Date | undefined) => (when!.allDay ? { date: d, dateTime: null, timeZone: null } : { date: null, dateTime: i!.toISOString() });
      const body = { ...(title === undefined ? {} : { summary: title }), ...(when ? { start: at(when.date, when.start), end: at(when.endDate, when.end) } : {}) };
      await call(account, `${eventsUrl(calendarId)}/${encodeURIComponent(eventId)}`, { method: 'PATCH', body: JSON.stringify(body) });
    },

    async deleteEvent(account, calendarId, eventId) {
      await orGone(call(account, `${eventsUrl(calendarId)}/${encodeURIComponent(eventId)}`, { method: 'DELETE' }));
    },

    async series(account, calendarId, seriesId, from, to) {
      const url = `${eventsUrl(calendarId)}/${encodeURIComponent(seriesId)}`;
      const master = await orGone(call(account, url));
      if (!master || master.status === 'cancelled') return null;
      const instances = (
        await allPages(account, `${url}/instances`, {
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          showDeleted: 'true',
          maxResults: '250',
        })
      ).map(toEvent);
      let next = instances.find((i) => !i.cancelled) ?? null;
      if (!next) {
        const later = await call(account, `${url}/instances?${new URLSearchParams({ timeMin: to.toISOString(), maxResults: '1' })}`);
        next = later.items?.[0] ? toEvent(later.items[0]) : null;
      }
      return { instances, next };
    },

    async events(account, calendarId, from, to) {
      const items = await allPages(account, `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events`, {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
      });
      return items
        .filter((e) => e.status !== 'cancelled')
        .filter((e) => !e.attendees?.some((a: any) => a.self && a.responseStatus === 'declined'))
        .map((e) =>
          e.start?.date
            ? { id: e.id, seriesId: e.recurringEventId, title: e.summary ?? '', allDay: true, startDate: e.start.date, endDate: e.end?.date ?? addDays(e.start.date, 1) }
            : { id: e.id, seriesId: e.recurringEventId, title: e.summary ?? '', allDay: false, start: new Date(e.start.dateTime), end: new Date(e.end.dateTime) },
        );
    },

    async taskLists(account) {
      const items = await allPages(account, `${TASKS}/users/@me/lists`, { maxResults: '100' });
      return items.map((l) => ({ id: l.id, title: l.title ?? '' }));
    },

    async tasks(account, listId, completedSince) {
      const url = `${TASKS}/lists/${encodeURIComponent(listId)}/tasks`;
      const open = await allPages(account, url, { showCompleted: 'false', maxResults: '100' });
      // showHidden: tasks completed in Google's own apps are hidden.
      const done = await allPages(account, url, {
        showCompleted: 'true',
        showHidden: 'true',
        completedMin: completedSince.toISOString(),
        maxResults: '100',
      });
      const byId = new Map<string, GoogleTask>();
      for (const t of [...open, ...done]) byId.set(t.id, toTask(t));
      return [...byId.values()];
    },

    async setTaskDone(account, listId, taskId, done) {
      await call(account, taskUrl(listId, taskId), { method: 'PATCH', body: JSON.stringify(taskBody({ done })) });
    },

    async getTask(account, listId, taskId) {
      const t = await orGone(call(account, taskUrl(listId, taskId)));
      return t && !t.deleted ? toTask(t) : null;
    },

    async insertTask(account, listId, fields) {
      return toTask(await call(account, taskUrl(listId), { method: 'POST', body: JSON.stringify(taskBody(fields)) }));
    },

    async patchTask(account, listId, taskId, fields) {
      await call(account, taskUrl(listId, taskId), { method: 'PATCH', body: JSON.stringify(taskBody(fields)) });
    },

    async deleteTask(account, listId, taskId) {
      await orGone(call(account, taskUrl(listId, taskId), { method: 'DELETE' }));
    },
  };
}
