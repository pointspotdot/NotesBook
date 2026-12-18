// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Vault check screen, and Fix.

import { $, api, el, showBanner, state } from './core.js';

export function updateVaultCount() {
  const link = document.querySelector('#nav a[data-screen="vault"]');
  link.querySelector('.count')?.remove();
  const n = state.vault?.filter((i) => i.status === 'warn').length ?? 0;
  if (n) link.append(el('span', { class: 'count', text: `⚠️ ${n}`, title: `${n} to fix` }));
}

export async function loadVaultCheck() {
  const box = $('#vault-list');
  const r = await api('GET', '/api/vault-check');
  state.vault = r.data;
  updateVaultCount();
  const icon = { ok: '✅', warn: '⚠️', info: 'ℹ️' };
  const groups = [...new Set(r.data.map((i) => i.group))];
  const fixable = r.data.filter((i) => i.fix).map((i) => i.fix);
  box.replaceChildren(...groups.flatMap((g) => [
    el('h2', { text: g }),
    ...r.data.filter((i) => i.group === g).map((i) =>
      el('div', { class: 'check' },
        el('span', { text: icon[i.status] }),
        el('span', {}, i.title, i.fix ? el('button', { type: 'button', class: 'small fix', text: 'Fix', on: { click: () => previewFix([i.fix]) } }) : null),
        i.detail ? el('span', { class: 'detail', text: i.detail }) : null)),
  ]));
  // Counted as on the Overview: the warnings, and those of them that Fix can do. Fix all also does the recommendations.
  const warns = r.data.filter((i) => i.status === 'warn');
  const fixableWarns = warns.filter((i) => i.fix).length;
  box.prepend(el('p', {},
    warns.length ? `${warns.length} ${warns.length === 1 ? 'thing' : 'things'} to fix${fixableWarns ? `, ${fixableWarns} with Fix. ` : '. '}` : 'Everything looks right. ',
    fixable.length > 1 ? el('button', { type: 'button', class: 'small', text: 'Fix all', on: { click: () => previewFix(fixable) } }) : null));
}

/** Shows exactly what the fixes would add, file by file; applies them only when confirmed. */
export async function previewFix(ids) {
  const r = await api('POST', '/api/fix/preview', { ids });
  const files = r.data;
  const dialog = $('#fix-dialog');
  if (!files.length) {
    showBanner('Nothing to fix any more: the vault check was out of date.', 'ok');
    loadVaultCheck();
    return;
  }
  const renames = files.some((f) => f.changes?.some((c) => c.removed));
  $('#fix-body').replaceChildren(
    el('p', { text: renames
      ? 'Only these lines are added, and the property names marked − become the ones marked +: only the name changes, the value stays. Nothing else in the files is changed, moved or removed. Each file is copied to the backups folder first.'
      : 'Only these lines are added. Nothing already in the files is changed, moved or removed. Each file is copied to the backups folder first.' }),
    ...files.map((f) => el('div', { class: 'fixfile' },
      el('h3', { text: `${f.action === 'create' ? 'New note' : 'Change in'} ${f.path}` }),
      f.action === 'create'
        ? el('pre', { class: 'diff' }, ...f.content.replace(/\n$/, '').split('\n').map((l) => el('div', { class: 'add', text: `+ ${l}` })))
        : el('pre', { class: 'diff' }, ...f.changes.flatMap((c, i) => [
            i > 0 ? el('div', { class: 'gap', text: '…' }) : null,
            el('div', { class: 'line', text: `line ${c.line}` }),
            c.before !== undefined ? el('div', { class: 'ctx', text: `  ${c.before}` }) : null,
            ...(c.removed ?? []).map((l) => el('div', { class: 'del', text: `− ${l}` })),
            ...c.added.map((l) => el('div', { class: 'add', text: `+ ${l}` })),
            c.after !== undefined ? el('div', { class: 'ctx', text: `  ${c.after}` }) : null,
          ].filter(Boolean))))),
  );
  const versions = Object.fromEntries(files.map((f) => [f.path, f.version]));
  $('#fix-apply').onclick = async () => {
    dialog.close();
    const a = await api('POST', '/api/fix/apply', { ids, versions });
    await loadVaultCheck();
    if (a.status === 200) {
      showBanner(`Fixed: ${a.data.applied.join(', ')}.${a.data.backupDir ? ` The previous versions are in ${a.data.backupDir}.` : ''}`);
    } else {
      showBanner(`Nothing was changed: ${(a.data.changed ?? []).join(', ') || 'a file'} changed since the preview. Look at it again, then use Fix again.`, 'err');
    }
  };
  $('#fix-cancel').onclick = () => dialog.close();
  dialog.showModal();
}
