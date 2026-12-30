// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.text.Normalizer
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID
import kotlinx.coroutines.launch
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Games
import os.notesbook.health.log.MoveDone
import os.notesbook.health.log.MoveKind
import os.notesbook.health.log.MoveLayout
import os.notesbook.health.log.MoveRequest
import os.notesbook.health.log.Moves
import os.notesbook.health.log.NewGame
import os.notesbook.health.log.Person

/** What can be done with a note besides reading and writing it: another name, another folder, the Archive, the trash, a photo or a file in it. */
internal class NoteMenu(
    notebook: Notebook, private val top: NoteTop, private val addPhoto: (Reading) -> Unit, private val addFile: (Reading) -> Unit, private val askFacts: (Person) -> Unit, private val pickOracle: (Reading, NewGame) -> Unit,
) : NotebookPage(notebook) {
    /** Whether a week's review is shown as it is written, and not as its page. */
    fun isWhole(v: Reading) = "week ${v.path}" in opened

    /** Another name, another folder or the Archive, for the note on the page: asked of the PC, which puts the links right too. */
    fun show(v: Reading, /** Whose note it is, when that is known. */ who: Person?) {
        val moves = v.moves
        val w = words.moves
        val name = v.path.substringAfterLast('/').dropLast(3)
        val from = moves?.from?.get(v.path)
        val what = listOfNotNull(
            if (v.week != null) (if (isWhole(v)) words.week.page else words.week.all) to { "week ${v.path}".let { if (!opened.remove(it)) opened += it }; redraw(v) } else null,
            if (v.offers != null) words.fields.add to { top.newField(v, who) } else null,
            if (v.takesFiles) words.addPhoto to { addPhoto(v) } else null,
            if (v.takesFiles) words.files.addFile to { addFile(v) } else null,
            who?.takeIf { v.closed == null }?.let { p -> words.personFacts to { askFacts(p) } },
            // A game that needs no oracle, as one with others, isn't asked for one.
            v.game?.takeIf { it.oracle.isNotEmpty() || Games.asksOracle(it) }?.let { g -> Games.systemOf(v.path, v.divider.newGames?.systems.orEmpty())?.let { s -> (if (g.oracle.isEmpty()) "+ ${words.oracle}" else words.changeOracle) to { pickOracle(v, s) } } },
            if (moves != null) w.rename to { rename(v, name) } else null,
            if (moves != null) w.move to { moveTo(v, name, moves) } else null,
            if (moves != null && !v.divider.archive) w.archive to { sure(w.archiveAsk(name), w.archiveText, w.archive) { askPc(v, MoveKind.ARCHIVE) } } else null,
            if (from != null) w.back to { sure(w.backAsk(name), w.backText(from.substringBeforeLast('/', "").replace("/", " / ").ifEmpty { w.noFolder }), w.back) { askPc(v, MoveKind.BACK) } } else null,
            if (moves != null) w.delete to { delete(v, name) } else null,
        )
        AlertDialog.Builder(this).setTitle(name).setItems(what.map { it.first }.toTypedArray()) { _, i -> what[i].second() }.create().asPaper()
    }

    /** To the vault's trash, here and at once: no link has to follow it. For a moment it can be undone. */
    private fun delete(v: Reading, name: String) {
        if (prefs.vaultUri == null) return
        val w = words.moves
        scope.launch {
            val links = inVault { it.linksTo(v.path) }?.getOrNull() ?: 0
            if ((shown as? Reading)?.path != v.path) return@launch
            sure(w.deleteAsk(name), listOfNotNull(w.deleteText, if (links > 0) w.deleteLinks(links) else null).joinToString("\n\n"), w.delete) {
                val here = place
                var bin = ""
                change({
                    back()
                    offerUndo(w.deleted(name)) { change({ go(here) }) { it.untrash(bin, v.path) } }
                }) { bin = it.trash(v.path) }
            }
        }
    }

    private fun rename(v: Reading, name: String) {
        val to = field().apply { setText(name); setSelection(name.length) }
        ask(words.moves.rename, words.moves.renameText, to) {
            val next = DayNote.noteName(Normalizer.normalize(to.text.toString(), Normalizer.Form.NFC))
            if (next.isEmpty()) say(words.noteName) else if (next != name) askPc(v, MoveKind.RENAME, next)
        }
    }

    private fun moveTo(v: Reading, name: String, moves: MoveLayout) {
        val here = v.path.substringBeforeLast('/', "")
        pickFolder(words.moves.moveTo(name), dividers.filter { !it.archive && moves.takes(it.folder) }, { moves.takes(it) && it != here }) { _, to -> askPc(v, MoveKind.MOVE, to) }
    }

    private fun askPc(v: Reading, kind: MoveKind, to: String? = null) = changeMoves { all, vault ->
        val text = vault.read(v.path) ?: throw DayVault.NoSuchNote()
        val next = when (kind) {
            MoveKind.RENAME -> listOf(v.path.substringBeforeLast('/', ""), "$to.md").filter(String::isNotEmpty).joinToString("/")
            MoveKind.MOVE -> "$to/${v.path.substringAfterLast('/')}"
            else -> null
        }
        if (next != null && !next.equals(v.path, ignoreCase = true) && vault.has(next)) throw DayVault.NameTaken()
        all.filter { it.note != v.path } + MoveRequest(UUID.randomUUID().toString(), Instant.now().truncatedTo(ChronoUnit.SECONDS), kind, v.path, to, Moves.textKey(text))
    }

    private fun changeMoves(to: (List<MoveRequest>, DayVault) -> List<MoveRequest>) {
        val uri = prefs.vaultUri ?: return
        change { vault -> VaultWriter(this, uri).changeMoves { to(it, vault) } }
    }

    /** What the PC was asked to do with the note, and how it went. */
    fun asked(r: MoveRequest, done: MoveDone?) {
        val w = words.moves
        val waits = done == null
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(Color.TRANSPARENT, 12, edge)
            setPadding(dp(14), dp(12), dp(14), dp(if (done?.note != null) 12 else 4))
            addView(text(if (waits) w.waits.getValue(r.kind)(r.to.orEmpty().replace("/", " / ")) else done?.why?.let(w.stayed) ?: w.arriving, 16f), column())
            if (waits) addView(text(w.waitsMore, 14f, soft), column(4))
            if (done?.note == null) addView(text(if (waits) w.notAnyMore else w.fine, 15f, C.accent, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                taps(Color.TRANSPARENT, 8) { changeMoves { all, _ -> all.filter { it.id != r.id } } }
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        }, column(14))
    }
}
