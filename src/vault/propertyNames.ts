// SPDX-License-Identifier: GPL-3.0-or-later
// The names of the properties the service owns in event notes, and the values of their status. Chosen when a vault is
// set up (its language), then fixed: notes already written use them, so changing the language never changes them.
// The settings' vault.propertyNames sets them; left out, they're the Portuguese ones every vault had before

export interface PropertyNames {
  /** YYYY-MM-DD. */
  eventDate: string;
  /** HH:MM–HH:MM, HH:MM, or "all day" in the vault's language. */
  eventTime: string;
  eventPlace: string;
  eventCalendar: string;
  /** The event's (or the series') ID: how the service finds the note, wherever it is. */
  eventId: string;
  eventStatus: string;
  /** The values of eventStatus. */
  scheduled: string;
  cancelled: string;
  ended: string;
}

export const PROPERTY_KEYS = ['eventDate', 'eventTime', 'eventPlace', 'eventCalendar', 'eventId', 'eventStatus', 'scheduled', 'cancelled', 'ended'] as const;
/** The keys that are property names (the others are values). */
export const NAME_KEYS = ['eventDate', 'eventTime', 'eventPlace', 'eventCalendar', 'eventId', 'eventStatus'] as const;

export const PT_PROPERTIES: PropertyNames = {
  eventDate: 'data',
  eventTime: 'hora',
  eventPlace: 'local',
  eventCalendar: 'calendario',
  eventId: 'evento_id',
  eventStatus: 'estado_evento',
  scheduled: 'agendado',
  cancelled: 'cancelado',
  ended: 'terminado',
};

export const EN_PROPERTIES: PropertyNames = {
  eventDate: 'date',
  eventTime: 'time',
  eventPlace: 'location',
  eventCalendar: 'calendar',
  eventId: 'event_id',
  eventStatus: 'event_status',
  scheduled: 'scheduled',
  cancelled: 'cancelled',
  ended: 'ended',
};

/** An event note's state, by meaning; its value in the note is PropertyNames[state]. */
export type EventState = 'scheduled' | 'cancelled' | 'ended';

/** A property name Obsidian and the service both read: letters, digits, _ and -, starting with a letter. */
export const PROPERTY_NAME = /^\p{L}[\p{L}\p{N}_-]*$/u;

/** The names for a language: what a new vault gets, and what the vault block's propertyNames leaves out. */
export const propertiesFor = (language: string): PropertyNames => ({ ...(language === 'pt' ? PT_PROPERTIES : EN_PROPERTIES) });

/** The vault block's propertyNames, checked: what it leaves out is the language's name. */
export function parsePropertyNames(raw: unknown, err: (field: string, message: string) => void, language = 'en'): PropertyNames {
  if (raw === undefined) return propertiesFor(language);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    err('vault.propertyNames', '"vault.propertyNames" must be an object.');
    return propertiesFor(language);
  }
  const r = raw as Record<string, unknown>;
  const out = propertiesFor(language);
  for (const k of PROPERTY_KEYS) {
    if (r[k] === undefined) continue;
    if (typeof r[k] !== 'string' || !PROPERTY_NAME.test(r[k] as string)) err(`vault.propertyNames.${k}`, `"vault.propertyNames.${k}" must be a word (letters, digits, _ or -), like "${EN_PROPERTIES[k]}".`);
    else out[k] = r[k] as string;
  }
  const names = NAME_KEYS.map((k) => out[k]);
  if (new Set(names).size !== names.length) err('vault.propertyNames', 'Each event property needs its own name.');
  const values = [out.scheduled, out.cancelled, out.ended];
  if (new Set(values).size !== values.length) err('vault.propertyNames', 'The three event states need different values.');
  return out;
}
