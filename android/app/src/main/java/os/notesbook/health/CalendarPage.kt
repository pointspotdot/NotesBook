// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import androidx.core.graphics.ColorUtils
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.CalendarDay
import os.notesbook.health.log.CalendarMonth
import os.notesbook.health.log.Divider

/** The calendar of a section of days: a month, and below it what was written in it, the latest first. */
internal class CalendarPage(notebook: Notebook) : NotebookPage(notebook) {
    /** The day without a note that was tapped: open, as what unfolds, until another page. */
    private var emptyDay: LocalDate?
        get() = opened.find { it.startsWith(EMPTY) }?.let { LocalDate.parse(it.removePrefix(EMPTY)) }
        set(day) { opened.removeAll { it.startsWith(EMPTY) }; day?.let { opened += "$EMPTY$it" } }

    /** [makesDays]: whether a day's note can be made here. */
    fun show(d: Divider, m: CalendarMonth, makesDays: Boolean) {
        fun goTo(month: YearMonth) { emptyDay = null; goToMonth(d.folder, month) }
        monthTop(m.month, null, ::goTo)

        val known = m.days.associateBy { it.date }
        val today = LocalDate.now()
        monthWeeks(m.month, 48) { cell(d, it, known[it], it == today) }

        emptyDay?.takeIf { YearMonth.from(it) == m.month }?.let { empty(d, it, known[it], makesDays) }
        if (m.month != YearMonth.now()) page.addView(row(words.thisMonth, C.accent) { goTo(YearMonth.now()) }, column(6))
        page.addView(text(words.dotMeans, 13f, soft), column(8))

        val written = m.days.filter { !it.text.isNullOrEmpty() || it.others.isNotEmpty() }.reversed()
        if (written.isNotEmpty()) heading(words.written)
        for (day in written) {
            val name = capital(day.date.format(DateTimeFormatter.ofPattern("EEEE, d", words.locale)))
            if (day.note != null && !day.text.isNullOrEmpty()) page.addView(noteRow(name, day.text) { open(d, day.note) }, column(6))
            for ((path, other) in day.others) page.addView(noteRow(name, withoutDay(other, day.date)) { open(d, path) }, column(6))
        }
    }

    private fun open(d: Divider, path: String) = openToRead(d, DayVault.Listed(path, 0))

    private fun cell(d: Divider, date: LocalDate, day: CalendarDay?, today: Boolean): View {
        val note = day?.note
        val colour = colourOf(d.folder) ?: C.accent
        val dot = !day?.text.isNullOrEmpty() || !day?.others.isNullOrEmpty()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            taps(if (note != null) ColorUtils.blendARGB(paper, colour, 0.35f) else Color.TRANSPARENT, 8, if (today || date == emptyDay) C.accent else null) {
                if (note != null) open(d, note) else { emptyDay = date.takeIf { it != emptyDay }; shown?.let(::redraw) }
            }
            contentDescription = listOfNotNull(longDay(date), words.today.takeIf { today }, if (note == null) words.noNoteYet else day.text?.ifEmpty { null }).plus(day?.others.orEmpty().map { it.second }).joinToString(", ")
            addView(text("${date.dayOfMonth}", 16f, if (note != null || today) C.text else soft, if (today) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply { gravity = Gravity.CENTER; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(View(context).apply { if (dot) background = shape(C.text, 3) }, LinearLayout.LayoutParams(dp(5), dp(5)).apply { topMargin = dp(4) })
        }
    }

    /** A day without a note: it says so, and offers to make it. */
    private fun empty(d: Divider, date: LocalDate, day: CalendarDay?, makesDays: Boolean) {
        page.addView(text("${longDay(date)}: ${words.noNoteYet}.", 15f, soft), column(12))
        for ((path, name) in day?.others.orEmpty()) page.addView(row(name) { open(d, path) }, column())
        if (makesDays) page.addView(row(words.makeDay, C.accent) { look({ it.createDay(date) }) { emptyDay = null; go(Place(d.folder, it, writing = true)) } }, column())
    }

    companion object {
        private const val EMPTY = "empty day "

        /** A note's [name] without the [day] it's beside, unless that is all it has. */
        fun withoutDay(name: String, day: LocalDate) = name.replace(day.toString(), "").trim(' ', '.', '_', '-').ifEmpty { name }
    }
}
