// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.LinearLayout

/** What waits to be filed: in the vault's inbox (null without one), and in each area's. */
internal data class Inbox(val own: List<DayVault.Listed>?, val areas: List<DayVault.Waiting>) : Shown

/** Everything that waits, by the inbox it's in: each note goes to its place, or to the trash. */
internal class InboxPage(notebook: Notebook, private val filing: Filing) : NotebookPage(notebook) {
    fun show(v: Inbox) {
        val w = words.week
        title("📥 ${words.area.inbox}")
        val own = v.own.orEmpty()
        if (own.isEmpty() && v.areas.isEmpty()) return quiet(w.empty)
        if (own.isNotEmpty()) {
            if (v.areas.isNotEmpty()) heading("${w.own} (${own.size})")
            some("inbox", own, 12, v) { few -> for (n in few) page.addView(note(n) { filing.note(n.path) }, column(4)) }
        }
        for (a in v.areas) {
            heading(listOf(title(a.divider), a.area.name).filter(String::isNotEmpty).joinToString(" / ") + " (${a.notes.size})")
            some("inbox ${a.area.folder}", a.notes, 12, v) { few -> for (n in few) page.addView(note(n) { filing.sort(n.path, a.area) }, column(4)) }
        }
    }

    private fun note(n: DayVault.Listed, onFile: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(row(n.name) { fromHome(n.path, INBOX) }, column())
        addView(Flow(this@InboxPage, dp(8)).apply {
            addView(pill(words.week.file, words.inbox.file(n.name), onFile))
            lateinit var away: View
            away = pill(words.week.delete, "${words.week.delete}: ${n.name}") { drop(n.path, n.name, away) }
            addView(away)
        }, column().apply { marginStart = dp(8); bottomMargin = dp(10) })
        addView(View(this@InboxPage).apply { setBackgroundColor(line) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
    }

    /** To the vault's trash, asking first only when other notes link to it. For a moment it can be undone. */
    private fun drop(path: String, name: String, button: View) {
        val w = words.moves
        fun now() {
            var bin = ""
            change({ offerUndo(w.deleted(name)) { change { it.untrash(bin, path) } } }) { bin = it.trash(path) }
        }
        // Every note is looked through for links: the button shows it was tapped.
        fun busy(on: Boolean) { button.isEnabled = !on; button.alpha = if (on) .5f else 1f }
        busy(true)
        look({ v -> runCatching { v.linksTo(path) }.getOrDefault(0) }) { links ->
            busy(false)
            if (shown is Inbox) { if (links == 0) now() else sure(w.deleteAsk(name), "${w.deleteText}\n\n${w.deleteLinks(links)}", w.delete, ::now) }
        }
    }
}
