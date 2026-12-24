// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Vault check screen, and Fix.

import { $, api, clearToast, el, showToast, state, said, tr } from './core.js';
import { showRoleWarnings } from './structure.js';

export function updateVaultCount() {
  const link = document.querySelector('#nav a[data-screen="vault"]');
  if (!link) return; // the notebook draws the list a moment later, and asks again
  link.querySelector('.count')?.remove();
  const n = state.vault?.filter((i) => i.status === 'warn').length ?? 0;
  if (n) link.append(el('span', { class: 'count', text: `⚠️ ${n}`, title: tr`${n} to fix` }));
}

export async function loadVaultCheck() {
  const box = $('#vault-list');
  const r = await api('GET', '/api/vault-check');
  state.vault = r.data;
  updateVaultCount();
  const icon = { ok: '✅', warn: '⚠️', info: 'ℹ️' };
  const items = r.data;
  const groups = [...new Set(items.map((i) => i.group))];
  const fixable = items.filter((i) => i.fix).map((i) => i.fix);
  const row = (i) =>
    el('div', { class: `check ${i.status}` },
      el('span', { text: icon[i.status] }),
      el('span', { class: 'check-title', text: said(i.title) }),
      i.fix ? el('button', { type: 'button', class: 'small fix', text: tr`Fix`, on: { click: () => previewFix([i.fix]) } }) : el('span'),
      i.detail ? el('span', { class: 'detail', text: said(i.detail) }) : null);
  const ORDER = { warn: 0, info: 1, ok: 2 };
  const count = (list, status) => list.filter((i) => i.status === status).length;
  // Counted as on the Overview: the warnings, and those of them that Fix can do. Fix all also does the recommendations.
  const warns = count(items, 'warn');
  const fixableWarns = items.filter((i) => i.status === 'warn' && i.fix).length;
  const infos = count(items, 'info');
  const oks = count(items, 'ok');
  box.replaceChildren(
    el('div', { class: 'check-totals' },
      el('span', { class: `pill ${warns ? 'warn' : 'ok'}`, text: warns ? tr`⚠️ ${warns} to fix${fixableWarns ? tr`, ${fixableWarns} with Fix` : ''}` : tr`Everything looks right` }),
      infos ? el('span', { class: 'pill off', text: `ℹ️ ${infos} ${infos === 1 ? tr`suggestion` : tr`suggestions`}` }) : null,
      el('span', { class: 'pill off', text: tr`✅ ${oks} fine` }),
      fixable.length > 1 ? el('button', { type: 'button', class: 'small', text: tr`Fix all (${fixable.length})`, on: { click: () => previewFix(fixable) } }) : null),
    ...groups.map((g) => {
      const these = items.filter((i) => i.group === g).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
      const attention = these.filter((i) => i.status !== 'ok');
      const fine = these.filter((i) => i.status === 'ok');
      const w = count(these, 'warn');
      return el('section', { class: 'check-group' },
        el('h2', {}, said(g), ' ', el('span', { class: 'muted', text: w ? `⚠️ ${w}` : attention.length ? '' : tr`✅ all fine` })),
        ...attention.map(row),
        fine.length
          ? (attention.length
              ? el('details', { class: 'fine' }, el('summary', { text: tr`✅ ${fine.length} more ${fine.length === 1 ? tr`is` : tr`are`} fine` }), ...fine.map(row))
              : el('details', { class: 'fine' }, el('summary', { text: tr`Show the ${fine.length} checks` }), ...fine.map(row)))
          : null);
    }),
  );
}

/** Check again: the messages of before go, the vault is read again (the Folders and notes screen's warnings too). */
export async function checkVaultAgain(button) {
  clearToast();
  button.disabled = true;
  button.textContent = tr`Checking…`;
  try {
    const [settings] = await Promise.all([api('GET', '/api/settings'), loadVaultCheck()]);
    // Only the warnings: the settings themselves may have unsaved changes on the page.
    state.roleWarnings = settings.data.roleWarnings ?? [];
    showRoleWarnings();
    const n = state.vault.filter((i) => i.status === 'warn').length;
    showToast(n ? tr`Checked: ${n} to fix.` : tr`Checked: everything looks right.`);
  } catch (e) {
    if (e.message !== 'expired') showToast(tr`Could not check: is NotesBook still running?`, 'err');
  } finally {
    button.disabled = false;
    button.textContent = tr`Check again`;
  }
}

/** Shows exactly what the fixes would add, file by file; applies them only when confirmed, then calls `after`. */
export async function previewFix(ids, after = null) {
  const r = await api('POST', '/api/fix/preview', { ids });
  const files = r.data;
  const dialog = $('#fix-dialog');
  if (!files.length) {
    showToast(tr`Nothing to fix any more: the vault check was out of date.`, 'ok');
    loadVaultCheck();
    return;
  }
  const renames = files.some((f) => f.changes?.some((c) => c.removed));
  $('#fix-body').replaceChildren(
    el('p', { text: renames
      ? tr`Only these lines are added, and the property names marked − become the ones marked +: only the name changes, the value stays. Nothing else in the files is changed, moved or removed. Each file is copied to the backups folder first.`
      : tr`Only these lines are added. Nothing already in the files is changed, moved or removed. Each file is copied to the backups folder first.` }),
    ...files.map((f) => el('div', { class: 'fixfile' },
      el('h3', { text: `${f.action === 'create' ? tr`New note` : tr`Change in`} ${f.path}` }),
      f.action === 'create'
        ? el('pre', { class: 'diff' }, ...f.content.replace(/\n$/, '').split('\n').map((l) => el('div', { class: 'add', text: `+ ${l}` })))
        : el('pre', { class: 'diff' }, ...f.changes.flatMap((c, i) => [
            i > 0 ? el('div', { class: 'gap', text: '…' }) : null,
            el('div', { class: 'line', text: tr`line ${c.line}` }),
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
    after?.();
    if (a.status === 200) {
      showToast(tr`Fixed: ${a.data.applied.join(', ')}.${a.data.backupDir ? tr` The previous versions are in ${a.data.backupDir}.` : ''}`);
    } else {
      showToast(tr`Nothing was changed: ${(a.data.changed ?? []).join(', ') || tr`a file`} changed since the preview. Look at it again, then use Fix again.`, 'err');
    }
  };
  $('#fix-cancel').onclick = () => dialog.close();
  dialog.showModal();
}
