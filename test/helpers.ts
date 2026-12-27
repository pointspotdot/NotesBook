// SPDX-License-Identifier: GPL-3.0-or-later
// Shared by the tests: a Portuguese example vault layout and habits, as a user who chose Portuguese and their own
// folders might set them. Most tests run against it, so both languages and custom paths stay covered.

import type { NotesRule } from '../src/config.ts';
import type { HabitDef } from '../src/habits.ts';
import { PT_PROPERTIES } from '../src/vault/propertyNames.ts';
import type { VaultRoles } from '../src/vault/roles.ts';

const DIARIO = '50 \u{1F4D4} Diário';
const TEMPLATES = '80 \u{1F9E9} Templates';
const TREINO = '40 \u{1F4AA} Saúde/Treino/Diário';

/** A Portuguese layout with numbered folders, daily notes in YYYY/MM subfolders, and the review and media off. */
export const PT_LAYOUT: VaultRoles = {
  dailyFolder: DIARIO,
  dailyFormat: 'YYYY/MM/YYYY-MM-DD',
  dailyTemplate: `${TEMPLATES}/Diário.md`,
  templatesFolder: TEMPLATES,
  inboxFolder: '00 \u{1F4E5} Inbox',
  tasksFolder: '05 ✅ Tarefas',
  eventTemplate: `${TEMPLATES}/Evento do calendário.md`,
  habitsNote: `${DIARIO}/\u{1F4C9} Hábitos.md`,
  homeNote: '\u{1F3E0} Home.md',
  reviewsFolder: '',
  reviewTemplate: '',
  monthReviewTemplate: '',
  yearReviewTemplate: '',
  review: { day: 'sunday', hour: 6, leaveOut: [] },
  staleProjectDays: 30,
  mediaFolder: '',
  mediaHub: '',
  mediaTemplate: '',
  peopleFolder: '',
  linearFolder: '',
  trainingLog: { note: `${TREINO}/YYYY-MM Treinos.md`, template: `${TEMPLATES}/Treinos do mês.md` },
  monthlyNotes: [{ note: '40 \u{1F4AA} Saúde/Mensal/YYYY-MM Saúde.md', template: `${TEMPLATES}/Saúde mensal.md` }],
  medicationNote: '',
    cycle: { property: '', phone: false },
  phone: { folder: TREINO, logFile: 'YYYY-MM Treinos (telemóvel).md', statusFile: 'Estado da app (telemóvel).md', dataFile: 'YYYY-MM {type} (telemóvel).md' },
  propertyNames: PT_PROPERTIES,
};

const manual = { kind: 'manual' } as const;

/** Portuguese habits: typed ones, one from the training log or the phone, and steps with two levels. */
export function ptHabits(activeGoalSteps = 6100, powerGoalSteps = 8400): HabitDef[] {
  return [
    { name: 'Ler', property: 'ler', type: 'checkbox', sources: [manual], combine: 'any', done: { when: 'ticked' } },
    { name: 'Água', property: 'agua', type: 'number', sources: [manual], combine: 'highest', done: { when: 'filled' } },
    {
      name: 'Treino', property: 'treino', type: 'checkbox',
      sources: [{ kind: 'vault', from: 'trainingLog' }, { kind: 'phone', dataType: 'exercise', summary: 'exists' }], combine: 'any', done: { when: 'ticked' },
    },
    {
      name: 'Passos', property: 'passos', type: 'number', sources: [{ kind: 'phone', dataType: 'steps', summary: 'total' }], combine: 'highest',
      done: { when: 'atLeast', target: { property: 'objetivo_ativo', default: activeGoalSteps } },
      levels: [
        { name: 'ativo', min: { property: 'objetivo_ativo', default: activeGoalSteps } },
        { name: 'power', min: { property: 'objetivo_power', default: powerGoalSteps } },
      ],
      levelProperty: 'nivel_atividade',
    },
    { name: 'Humor', property: 'humor', type: 'text', sources: [manual], combine: 'any', done: { when: 'filled' } },
  ];
}

/** Sleep: from the phone, or typed; two levels. */
export const PT_SLEEP_HABIT: HabitDef = {
  name: 'Sono', property: 'sono', type: 'number', sources: [{ kind: 'phone', dataType: 'sleep', summary: 'duration' }, manual], combine: 'highest',
  done: { when: 'filled' },
  levels: [
    { name: 'pouco', max: { property: 'sono_pouco', default: 6 } },
    { name: 'bom', min: { property: 'sono_bom', default: 7 } },
  ],
  levelProperty: 'sono_nivel',
};

/** The inbox rule as the example layout's settings resolve it. */
export const INBOX_RULE: NotesRule = { kind: 'folder', folder: PT_LAYOUT.inboxFolder, perSeries: true, inbox: true };

/** For a settings file in a test: Portuguese, the example layout and habits. */
export const PT_SETTINGS = () => ({ language: 'pt', vault: structuredClone(PT_LAYOUT), habits: ptHabits() });

/**
 * The layout most tests run against: the example layout with the monthly notes off (their own tests turn them on).
 * The training log is still read from its usual path.
 */
export function myRoles(): VaultRoles {
  const roles = structuredClone(PT_LAYOUT);
  roles.monthlyNotes = [];
  roles.trainingLog.template = '';
  return roles;
}
