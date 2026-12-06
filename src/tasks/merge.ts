// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 3: combining changes made in the vault and in Google since the last sync. Pure.
//
// For each field, the side that changed since the last sync wins. Both changed:
//   done:        completed wins (reopening by mistake is worse than completing);
//   title, due:  Google wins (the caller reports it, and logs the vault's version).
// Recurring tasks: text and date edits from the vault are not taken (only ticks).

export interface TaskFields {
  title: string;
  due: string | null;
  done: boolean;
}

export interface MergeInput {
  /** As last synced. */
  base: TaskFields;
  google: TaskFields;
  /** The task's home line (mirror or tagged), if it's in the vault. */
  home?: TaskFields;
  /** Other places' ticks (the "De outras notas" line). */
  otherTicks?: boolean[];
  recurring: boolean;
}

export interface MergeResult {
  result: TaskFields;
  /** What Google must be told. */
  toGoogle: Partial<TaskFields>;
  /** Fields changed on both sides, where Google's version was kept. */
  conflicts: ('title' | 'due')[];
  /** Text or date edits in the vault that were not taken because the task repeats. */
  ignoredRecurring: boolean;
}

export function mergeTask(m: MergeInput): MergeResult {
  const { base, google, home } = m;
  const conflicts: ('title' | 'due')[] = [];
  let ignoredRecurring = false;

  // Ticks: any place that changed; completed wins.
  const tickChanges = [google.done, home?.done, ...(m.otherTicks ?? [])].filter(
    (v): v is boolean => v !== undefined && v !== base.done,
  );
  const done = tickChanges.includes(true) ? true : tickChanges.length ? false : base.done;

  const field = <K extends 'title' | 'due'>(k: K): TaskFields[K] => {
    const vaultChanged = home !== undefined && home[k] !== base[k];
    const googleChanged = google[k] !== base[k];
    if (vaultChanged && m.recurring) {
      ignoredRecurring = true;
      return google[k];
    }
    if (vaultChanged && googleChanged && home![k] !== google[k]) {
      conflicts.push(k);
      return google[k];
    }
    return vaultChanged ? home![k] : google[k];
  };

  const result: TaskFields = { title: field('title'), due: field('due'), done };
  const toGoogle: Partial<TaskFields> = {};
  if (result.title !== google.title) toGoogle.title = result.title;
  if (result.due !== google.due) toGoogle.due = result.due;
  if (result.done !== google.done) toGoogle.done = result.done;
  return { result, toGoogle, conflicts, ignoredRecurring };
}
