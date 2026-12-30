// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Typeface
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import androidx.core.widget.doAfterTextChanged
import java.time.Instant
import java.time.ZoneId
import os.notesbook.health.log.Chosen
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Facts
import os.notesbook.health.log.Games
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.Sheet
import os.notesbook.health.log.Sheets
import os.notesbook.health.log.SheetsPage

/** Loose sheets, and short notes to look things up in: how each begins, on a sheet or in a list. */
internal class SheetsSectionPage(notebook: Notebook) : NotebookPage(notebook) {
    /** [facts]: what they can be found by; [notes]: all of the section, with when each was changed. */
    fun show(d: Divider, p: SheetsPage, facts: Facts?, notes: List<DayVault.Listed>) {
        for (g in p.guides) page.addView(row(Games.name(g)) { openToRead(d, DayVault.Listed(g, 0)) }, column())
        val by = facts ?: Facts(emptyList(), emptyMap())
        fun of(some: List<Sheet>, c: Chosen) = NoteFilters.left(some, by, c, { it.path }, { it.name })
        val chosen = filters(d, by, words.fields.filter.latest) { c -> p.groups.sumOf { of(it.sheets, c).size } }
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val colour = colourOf(d.folder) ?: line
        fun draw() {
            all.removeAllViews()
            val groups = Sheets.found(p, lookFor).map { it.copy(sheets = of(it.sheets, chosen)) }.filter { it.sheets.isNotEmpty() || it.locked.isNotEmpty() }
            if (groups.isEmpty() && lookFor.isNotBlank()) all.addView(text(words.sheets.none(lookFor.trim()), 15f, soft), column(16))
            for (g in groups) {
                if (g.name.isNotEmpty()) all.addView(text(g.name, 18f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(26))
                val key = "sheets ${g.name}"
                val whole = p.looks || key in opened || g.sheets.size <= FEW + 1
                for (s in if (whole) g.sheets else g.sheets.take(FEW)) if (asList(d.folder)) {
                    val says = if (ScreenText.gmOnly(s.path)) null else s.lines.firstOrNull { it.kind != "head" }?.let { (SIGNS[it.kind] ?: "") + it.text }
                    all.addView(line(s.name, says, null, null) { openToRead(d, DayVault.Listed(s.path, 0)) }, column())
                } else all.addView(sheet(d, s, colour, if (p.looks) null else notes.find { it.path == s.path }?.changed), column(12))
                if (!whole) all.addView(row("${words.showAll} (${g.sheets.size})", C.accent) { opened += key; draw() }, column())
                for (l in g.locked) all.addView(paper(colour, Sheets.lockedName(l)) { openNote(l) }.apply { addView(text("🔒 ${words.sheets.locked}", 14f, soft), column(6)) }, column(12))
            }
        }
        // With few of them, it's quicker to look with the eyes.
        if (p.looks && p.all > LOOK_FROM) page.addView(field().apply {
            hint = words.sheets.look
            setText(lookFor)
            doAfterTextChanged { lookFor = it.toString(); draw() }
        }, column(12))
        draw()
        page.addView(all, column())
    }

    private fun sheet(d: Divider, s: Sheet, colour: Int, changed: Long?) = paper(colour, s.name) { openToRead(d, DayVault.Listed(s.path, 0)) }.apply {
        // What only the game master knows isn't said before it's asked for.
        val hidden = ScreenText.gmOnly(s.path)
        if (s.lines.isEmpty()) addView(text(words.sheets.empty, 15f, soft), column(6))
        for (l in if (hidden) emptyList() else s.lines) addView(text((SIGNS[l.kind] ?: "") + l.text, 15f, if (l.kind == "done") soft else C.text, if (l.kind == "head") Typeface.DEFAULT_BOLD else null).apply {
            if (l.kind == "quote") setPadding(dp(10), 0, 0, 0)
        }, column(4))
        if (hidden || s.cut && !s.lines.last().text.endsWith("…")) addView(text("…", 15f, soft), column(2))
        changed?.takeIf { it > 0 }?.let { at -> addView(text(shortDay(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate()), 13f, soft), column(6)) }
    }

    private companion object {
        /** From how many sheets there is a box to look in them. */
        const val LOOK_FROM = 12
        val SIGNS = mapOf("item" to "• ", "todo" to "☐ ", "done" to "☑ ")
    }
}
