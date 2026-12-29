// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import java.time.LocalDate
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.DayMarks
import os.notesbook.health.log.HabitRecord
import os.notesbook.health.log.HomePage

/** Every habit's days, and how long each has been kept up. */
internal data class Habits(val today: LocalDate, val marks: Map<LocalDate, DayMarks>, val records: List<HabitRecord>, val targets: Map<String, Double>, val layout: DayLayout) : Shown

/** Each habit: how long it has been kept up, and a square for each day. */
internal class HabitsPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(v: Habits) {
        page.addView(text("‹ ${words.today}", 15f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            taps(Color.TRANSPARENT, 8) { back() }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        title("📊 ${words.habits}")
        if (v.layout.habits.none { it.heatmap }) return quiet(words.view.noHabits)
        page.addView(text(words.view.meaning, 14f, soft), column(6))
        for ((i, h) in v.layout.habits.withIndex()) if (h.heatmap) habit(v, i)
    }

    /** The habit at [i], by its place among the day's. */
    private fun habit(v: Habits, i: Int) {
        val h = v.layout.habits[i]
        val target = v.targets[h.targetProperty] ?: h.targetDefault
        val levels = v.marks.mapValues { (_, m) -> HomePage.level(h, m.values[i], target) }
        val done = words.view.thisYear(levels.count { (d, l) -> l == 2 && d.year == v.today.year })
        heading(h.name)
        page.addView(text(listOfNotNull(words.streak(v.records[i]), words.bestStreak(v.records[i]), done).joinToString(" · "), 14f, soft), column(2))
        val colours = mapOf(0 to line, 1 to ink(0xE9B5A2, 0x7A4334), 2 to C.accent)
        val squares = DaySquares(this, HomePage.firstDrawn(v.marks.keys, v.today), v.today, levels, words.locale, colours, soft) { open(it, v) }
        page.addView(fromTheEnd(squares.apply { contentDescription = "${h.name}: $done" }), column(8))
    }

    /** The day's note, to come back here from; today's is in Today. */
    private fun open(d: LocalDate, v: Habits) {
        val note = v.layout.note(d)?.takeIf { v.marks.containsKey(d) }
        if (note == null) say("${longDay(d)}: ${words.noNoteYet}") else if (d == v.today) go(Place()) else fromHome(note, HABITS)
    }

    /** Something wider than the page, which begins at its end: the latest days are there. */
    private fun fromTheEnd(what: View) = HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(what)
        addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
            override fun onLayoutChange(s: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) { removeOnLayoutChangeListener(this); scrollTo(what.width, 0) }
        })
    }
}

/** So many days in a row, or weeks for a habit with a weekly goal. */
private fun Words.many(r: HabitRecord, n: Int) = if (r.weeks) home.weeks(n) else home.days(n)

/** How long a habit has been kept up; null when it isn't now. */
internal fun Words.streak(r: HabitRecord): String? = if (r.current > 0) "🔥 ${many(r, r.current)}" else null

/** Its longest run, when that isn't the one it is in. */
internal fun Words.bestStreak(r: HabitRecord): String? = if (r.best > r.current) home.best(many(r, r.best)) else null
