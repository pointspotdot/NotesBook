// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.Agenda
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.Glance
import os.notesbook.health.log.HabitDay
import os.notesbook.health.log.HomeDay

/** The page of everything at a glance: the day, what is on the go, the month, the days in a row, and this day in other years. */
internal class HomePage(notebook: Notebook) : NotebookPage(notebook) {
    fun title(day: LocalDate) { title(capital(day.format(DateTimeFormatter.ofPattern(if (words.locale.language == "pt") "EEEE, d 'de' MMMM" else "EEEE, d MMMM", words.locale)))) }

    /** What is counted stands out: "2 of 4", "21:00". */
    private fun numbers(s: String) = SpannableStringBuilder(s).apply {
        for (n in Regex("\\d[\\d:]*(?: (?:of|de) \\d+)?").findAll(s)) {
            setSpan(StyleSpan(Typeface.BOLD), n.range.first, n.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(ForegroundColorSpan(C.text), n.range.first, n.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    /** [day]: what is said of today ([dayLine]), null without its note; [week]: the last review. */
    fun show(today: LocalDate, day: List<String>?, g: Glance, pictures: Map<String, Uri>, layout: DayLayout, week: DayVault.LastWeek?) {
        val w = words.home
        title(today)
        page.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(0, dp(6), 0, dp(6))
            taps(Color.TRANSPARENT, 10) { go(Place()) }
            addView(Flow(context, dp(6)).apply { for (s in day ?: listOf(w.noDay)) addView(text("", 15f, soft).apply { text = numbers(s); setPadding(0, 0, dp(12), 0) }) }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            // Beside what it opens: on a line of its own it looked lost.
            addView(text("→", 22f, C.accent, Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; contentDescription = w.openToday }, LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
        }, column(6))

        week?.let { l ->
            val n = words.week.number(l.dates.n)
            page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(if (l.left == null) 48 else 64)
                setPadding(dp(if (l.left == null) 0 else 14), dp(6), 0, dp(6))
                taps(if (l.left == null) Color.TRANSPARENT else ink(0xF3ECDD, 0x303038), 10) { fromHome(l.path) }
                addView(text("🗓️", 18f).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(34), WRAP_CONTENT))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(text(if (l.left == null) n else words.week.ready, 16f, face = if (l.left == null) null else Typeface.DEFAULT_BOLD))
                    addView(text(if (l.left == null) words.weekRange(l.dates) else listOfNotNull(n, l.left.takeIf { it > 0 }?.let(words.week.left)).joinToString(" · "), 14f, soft))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(text("→", 22f, C.accent, Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
            }, column(if (l.left == null) 0 else 6))
        }
        val going = g.goingOn
        if (folding("home-now", words.states.getValue("now"), going.size, shows = going.isNotEmpty())) {
            if (going.isEmpty()) quiet(w.nothingOn) else covers(pictures, "home-now", going, rows = 2) { fromHome(it.path) }
        }
        // Outside the part above, so that it stays when that is folded.
        val apps = layout.apps
        if (apps.isNotEmpty()) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(ink(0xF3ECDD, 0x303038), 10)
            setPadding(dp(6), dp(4), dp(6), dp(4))
            addView(Flow(context, dp(4)).apply {
                for (a in apps) addView(text("${a.icon} ${a.name} ↗".trim(), 15f, C.text, Typeface.DEFAULT_BOLD).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    minHeight = dp(44)
                    setPadding(dp(8), 0, dp(10), 0)
                    contentDescription = a.name
                    taps(Color.TRANSPARENT, 8) { openWeb(a.url) }
                })
            }, column())
        }, column(12))

        if (folding("home-month", w.month, 0)) month(today, g, layout)
        if (layout.habits.isNotEmpty()) {
            if (folding("home-streaks", w.streaks, g.records.count { it.current > 0 })) for (r in g.records) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(40)
                addView(text(r.name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.END
                    addView(text(words.streak(r) ?: w.noStreak, 15f, if (r.current > 0) C.text else soft).apply { gravity = Gravity.END })
                    words.bestStreak(r)?.let { addView(text(it, 13f, soft).apply { gravity = Gravity.END }) }
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            }, column(6))
        }

        heading(w.before)
        if (g.before.isEmpty()) quiet(w.noneBefore)
        for ((date, path, says) in g.before) page.addView(noteRow("${date.year} · ${date.format(DateTimeFormatter.ofPattern("EEEE", words.locale))}", says) { fromHome(path) }, column(6))
    }

    /** The month: a sign for each thing a day has, and a line as long as the share of its habits done. */
    private fun month(today: LocalDate, g: Glance, layout: DayLayout) {
        monthTop(g.month, YearMonth.from(today)) { goToMonth(HOME.folder!!, it) }
        monthWeeks(g.month, 66) { cell(it, g.days[it], it == today, layout.note(it)) }
        page.addView(text(words.home.signs.entries.joinToString("   ") { (s, says) -> "${Glance.SIGNS[s]}\u00A0${says.replace(' ', '\u00A0')}" }, 13f, soft), column(8))
        if (layout.habits.isNotEmpty()) page.addView(text(words.home.monthMeans, 13f, soft), column(4))
    }

    /** A [day] of the month, null when it has nothing, which opens its [note]. */
    private fun cell(date: LocalDate, day: HomeDay?, isToday: Boolean, note: String?): View = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(4), dp(3), dp(3), dp(5))
        addView(text("${date.dayOfMonth}", 13f, if (day != null || isToday) C.text else soft, if (isToday) Typeface.DEFAULT_BOLD else null))
        // In dp: a cell can't grow with the letters, and the description says the same in words.
        addView(text(day?.signs.orEmpty().joinToString("") { Glance.SIGNS.getValue(it) }, 10f).apply { setTextSize(TypedValue.COMPLEX_UNIT_DIP, 10f); includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        if (day != null && day.habits.of > 0) addView(LinearLayout(context).apply {
            background = shape(line, 2)
            addView(View(context).apply { background = shape(C.accent, 2) }, LinearLayout.LayoutParams(0, MATCH_PARENT, day.habits.done.toFloat()))
            addView(View(context), LinearLayout.LayoutParams(0, MATCH_PARENT, (day.habits.of - day.habits.done).toFloat()))
        }, LinearLayout.LayoutParams(MATCH_PARENT, dp(3)))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        for (i in 0 until childCount) getChildAt(i).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        contentDescription = (listOfNotNull(longDay(date), words.today.takeIf { isToday }) +
            (day?.let { d -> d.signs.map(words.home.signs::getValue) + listOfNotNull(d.habits.takeIf { it.of > 0 }?.let { words.home.habitsDone(it.done, it.of) }) } ?: listOf(words.noNoteYet))).joinToString(", ")
        val border = if (isToday) C.accent else if (day != null) line else null
        if (day != null && note != null) taps(Color.TRANSPARENT, 8, border) { if (isToday) go(Place()) else fromHome(note) } else background = shape(Color.TRANSPARENT, 8, border)
    }
}

/** An hour at the start of an event's time: one that lasts for days says "since 28 Dec" there, or that it's all day. */
private val CLOCK = Regex("""^\d{2}:\d{2}""")

/** What Home says of the day: its habits, what comes next in its [agenda] and how many tasks are [left], without the events' names, as that page may be shown to others. */
internal fun Words.dayLine(habits: HabitDay?, agenda: Agenda?, clock: String, left: Int): List<String> {
    val next = agenda?.events?.firstOrNull { !it.over && CLOCK.containsMatchIn(it.time) && it.time.take(5) > clock }?.time?.take(5)
    return listOfNotNull(habits?.takeIf { it.of > 0 }?.let { "✅ " + home.habitsDone(it.done, it.of) }, agenda?.let { "🗓️ " + if (next != null) home.nextAt(next) else home.noMore }, agenda?.let { "📋 " + home.left(left) })
}
