// SPDX-License-Identifier: GPL-3.0-or-later
// What the tray icon says when the notebook is on, in the notebook's language: its menu, its notifications, and the
// notices, which the service writes in English (their translations are the Settings screens' own). Without the notebook
// the tray keeps its own English words (scripts/tray.ps1).

import type { ServiceStatus } from './control.ts';
import type { WindowLanguage } from './notebook.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { said, speak } from './settings/static/page/core.js';
// @ts-expect-error: the same.
import * as settingsWords from './settings/static/page/settingswords.js';

const EN = {
  open: 'Open NotesBook', capture: 'New note in the inbox...', refresh: 'Refresh now', obsidian: 'Open Obsidian', todayNote: 'Open today\'s note', accounts: 'Accounts',
  signIn: 'Sign in', grant: 'Grant permission', settings: 'Settings', log: 'Open log', restart: 'Restart NotesBook (updated)', quit: 'Quit (stops syncing)',
  refreshed: 'NotesBook: refreshed {0}', notYet: 'not yet', refreshing: 'NotesBook: refreshing...', restarting: 'NotesBook: restarting...',
  stopped: 'NotesBook: stopped', notAnswering: 'NotesBook: not answering',
  updated: 'NotesBook was updated. Right-click its icon and choose Restart NotesBook to use the new version.',
  many: '{0} things need attention: ', seeThem: 'Right-click the icon to see them.',
  morning: 'NotesBook: good morning', openToday: 'Click to open today.',
  noteTitle: 'Title (optional)', noteText: 'Text', noteWindow: 'New note in the inbox', save: 'Save', cancel: 'Cancel',
  saved: 'Saved: {0}. Click to open it.', notSaved: 'The note could not be made. Is NotesBook running? See its log.',
};
export type TrayWords = typeof EN;

const PT: TrayWords = {
  open: 'Abrir o NotesBook', capture: 'Nova nota na Inbox...', refresh: 'Atualizar agora', obsidian: 'Abrir o Obsidian', todayNote: 'Abrir a nota de hoje', accounts: 'Contas',
  signIn: 'Iniciar sessão', grant: 'Dar permissão', settings: 'Definições', log: 'Abrir o registo', restart: 'Reiniciar o NotesBook (atualizado)', quit: 'Sair (deixa de sincronizar)',
  refreshed: 'NotesBook: atualizado às {0}', notYet: '(ainda não)', refreshing: 'NotesBook: a atualizar...', restarting: 'NotesBook: a reiniciar...',
  stopped: 'NotesBook: parado', notAnswering: 'NotesBook: não responde',
  updated: 'O NotesBook foi atualizado. Clica com o botão direito no ícone e escolhe Reiniciar o NotesBook para usar a versão nova.',
  many: '{0} coisas precisam de atenção: ', seeThem: 'Clica com o botão direito no ícone para as ver.',
  morning: 'NotesBook: bom dia', openToday: 'Clica para abrir o dia.',
  noteTitle: 'Título (opcional)', noteText: 'Texto', noteWindow: 'Nova nota na Inbox', save: 'Guardar', cancel: 'Cancelar',
  saved: 'Guardada: {0}. Clica para a abrir.', notSaved: 'Não foi possível criar a nota. O NotesBook está a correr? Vê o registo.',
};

export const trayWords = (language: WindowLanguage): TrayWords => (language === 'pt' ? PT : EN);

let speaks = false;
/** The notices (attention.ts), which the service writes in English, in the notebook's language. */
export function noticesIn<T extends { text: string }>(notices: T[], language: WindowLanguage): T[] {
  if (language !== 'pt') return notices;
  if (!speaks) speak('pt-PT', settingsWords);
  speaks = true;
  return notices.map((a) => ({ ...a, text: said(a.text) as string }));
}

/** The status as the tray shows it: its words, and the notices in the same language. */
export function forTray(status: ServiceStatus, language: WindowLanguage): ServiceStatus {
  if (!status.notebook) return status;
  return { ...status, attention: noticesIn(status.attention, language), words: trayWords(language) };
}
