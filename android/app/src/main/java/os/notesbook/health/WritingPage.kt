// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import android.widget.ScrollView
import java.time.LocalDateTime
import kotlinx.coroutines.launch
import os.notesbook.health.log.Attached
import os.notesbook.health.log.Contents
import os.notesbook.health.log.DayText
import os.notesbook.health.log.NoteText
import os.notesbook.health.log.Piece

/** A note being written: [text] as it was opened, from the note as it said [base]. */
internal data class Writing(val folder: String?, val path: String, val base: String, val text: String, /** The day it's the text of. */ val day: DayText? = null) : Shown {
    /** The whole note, with what is written now. */
    fun whole(now: String) = day?.with(now) ?: now
}

/**
 * Writing in a note. [pen]: the text on the screen; [showContents]: whether there are headings to go to in it;
 * [now]: what is being written starts from another text of the note.
 */
internal class WritingPage(notebook: Notebook, private val pen: () -> PenText, private val showContents: (Boolean) -> Unit, private val now: (Writing) -> Unit) : NotebookPage(notebook) {
    private val writer get() = pen()
    /** Where the cursor was, when a photo or a file was asked for; and the links that came before the text was back on the screen. */
    var at = -1
    val links = mutableListOf<String>()

    private val draftLater = Runnable { keepDraft(); contentsToo() }

    /** After each key: what is written is kept once the typing stops for a moment. */
    fun typed() {
        writer.removeCallbacks(draftLater)
        writer.postDelayed(draftLater, DRAFT_AFTER)
    }

    private fun contentsToo() = showContents(shown is Writing && Contents.of(writer.text.toString()).size > 1)

    fun keepDraft() {
        val w = shown as? Writing ?: return
        val text = w.whole(writer.text.toString())
        if (text == w.base) Drafts.clear(this) else Drafts.keep(this, Draft(w.folder, w.path, w.base, text, w.day != null))
    }

    fun hideKeyboard() = getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(writer.windowToken, 0)

    fun show(v: Writing, /** The note a photo or a file is being chosen for. */ waits: String?) {
        writer.isEnabled = true
        writer.write(v.text)
        showContents(Contents.of(v.text).size > 1)
        writer.requestFocus()
        // A new note begins to be written at its end; in one with words, the place is for a finger to choose.
        if (v.text.length < SHORT) {
            writer.setSelection(v.text.length)
            writer.post { getSystemService(InputMethodManager::class.java).showSoftInput(writer, 0) }
        } else writer.setSelection(Regex("^---\\n[\\s\\S]*?\\n---\\n").find(v.text)?.value?.length ?: 0)
        if (at in 0..v.text.length && (waits == v.path || links.isNotEmpty())) writer.setSelection(at)
        if (links.isNotEmpty()) writeLinks(writer.selectionEnd)
    }

    /** The time where the cursor is, in the vault's own format; with the day too, in a note that isn't a day's. */
    fun writeTime() {
        val w = shown as? Writing ?: return
        scope.launch {
            val l = inVault { it.layout }?.getOrNull()
            if ((shown as? Writing)?.path != w.path) return@launch
            val from = minOf(writer.selectionStart, writer.selectionEnd).coerceAtLeast(0)
            val said = NoteText.stamp(writer.text.substring(0, from), w.day != null, LocalDateTime.now(), l?.dateFormat, l?.timeFormat)
            writer.text.replace(from, maxOf(writer.selectionStart, writer.selectionEnd).coerceAtLeast(from), said)
            writer.setSelection(from + said.length)
        }
    }

    private fun done() {
        writer.removeCallbacks(draftLater)
        Drafts.clear(this)
        go(place.written())
    }

    /** Back to the note, asking first what is to happen to what was written. */
    fun stop() {
        val w = shown as? Writing ?: return go(place.written())
        if (w.whole(writer.text.toString()) == w.base) return done()
        AlertDialog.Builder(this).setMessage(words.leaveAsk).setPositiveButton(words.save) { _, _ -> save() }
            .setNegativeButton(words.discard) { _, _ -> done() }.setNeutralButton(words.keepWriting, null).create().asPaper()
    }

    fun save() {
        val w = shown as? Writing ?: return
        // Tapped twice.
        if (!writer.isEnabled) return
        keepDraft()
        val mine = w.whole(writer.text.toString())
        writer.isEnabled = false
        scope.launch {
            val came = inVault { it.save(w.path, w.base, mine, day = w.day != null) }
            writer.isEnabled = true
            came?.onFailure(::sayWhy)?.onSuccess {
                when (it) {
                    is DayVault.Saved.Ok -> { if (it.joined) say(words.joined); done() }
                    is DayVault.Saved.Ask -> which(w, it.pieces, it.theirs, 0, emptyList())
                }
            }
        }
    }

    /** Asks about each place both changed, from the piece [at] on; then what was chosen is saved over what the note says now. */
    private fun which(w: Writing, pieces: List<Piece>, theirs: String, at: Int, lines: List<String>) {
        val p = pieces.getOrNull(at)
        if (p == null) {
            val text = lines.joinToString("\n")
            // A day's: what was chosen for its text goes back to be written on, and the rest stays around it.
            val day = w.day?.let { DayText.of(text, "") }
            now(w.copy(base = theirs, text = day?.text ?: text, day = day))
            writer.write(day?.text ?: text)
            return save()
        }
        if (p is Piece.Same) return which(w, pieces, theirs, at + 1, lines + p.lines)
        p as Piece.Both
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(4)) }
        val dialog = AlertDialog.Builder(this).setView(ScrollView(this).apply { addView(box) }).setNegativeButton(words.keepWriting, null).create()
        fun pick(chosen: List<String>) { dialog.dismiss(); which(w, pieces, theirs, at + 1, lines + chosen) }
        box.addView(text(words.bothChanged, 16f))
        for ((label, its) in listOf(words.yours to p.mine, words.inNote to p.theirs)) box.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(10), dp(14), dp(12))
            addView(text(label, 13f, soft, Typeface.DEFAULT_BOLD))
            addView(text(its.joinToString("\n").ifBlank { words.takenOut }, 16f), column(4))
            taps(Color.TRANSPARENT, 8, edge) { pick(its) }
        }, column(12))
        if (p.mine.isNotEmpty() && p.theirs.isNotEmpty()) box.addView(row(words.keepBoth, C.accent) { pick(p.mine + p.theirs) }, column(8))
        dialog.asPaper()
    }

    /** Writes in the text the links that wait. */
    fun writeLinks(from: Int) {
        var to = from.coerceIn(0, writer.text.length)
        for (link in links) {
            val said = Attached.inserted(writer.text.toString(), to, link)
            writer.text.insert(to, said)
            to += said.length
        }
        links.clear()
        writer.setSelection(to)
    }

    private companion object {
        /** How long after the last key what is being written is kept, in ms; and a note short enough to go on from its end. */
        const val DRAFT_AFTER = 1500L
        const val SHORT = 400
    }
}
