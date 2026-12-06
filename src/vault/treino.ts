// SPDX-License-Identifier: GPL-3.0-or-later
// My own training log: `40 💪 Saúde/Treino/Diário/YYYY-MM Treinos.md`.

/** Dates of the entries in a training log: headings like `### 2026-11-30 · Rotina A`. */
export function trainingDates(logText: string): Set<string> {
  const dates = new Set<string>();
  for (const m of logText.matchAll(/^###[ \t]+(\d{4}-\d{2}-\d{2})\b/gm)) dates.add(m[1]);
  return dates;
}
