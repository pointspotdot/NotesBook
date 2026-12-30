// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.core.graphics.ColorUtils
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.Divider
import os.notesbook.health.log.HealthDay
import os.notesbook.health.log.HealthMonth
import os.notesbook.health.log.HealthPage

/** The steps, the sleep and the workouts, by day: the last week's as bars, and a month's. [openDay] opens a day's note. */
internal class HealthNumbers(notebook: Notebook, private val openDay: (String) -> Unit) : NotebookPage(notebook) {
    /** The day of the month whose numbers are said under it. */
    private var monthDay: LocalDate? = null
    /** The day of the week whose numbers are said in full. */
    private var healthDay: LocalDate? = null

    /** The last seven days, and the chosen one in full. */
    fun week(v: Shown, d: Divider, h: HealthPage, today: LocalDate) {
        heading(words.lastWeek)
        val at = healthDay?.takeIf { d -> h.week.any { it.date == d } } ?: today
        bars(v, d, words.steps, h, h.steps, at, { it.steps?.toDouble() }, words::whole)
        bars(v, d, words.sleep, h, h.sleep, at, { it.sleep }, words::tenths)
        h.week.find { it.date == at }?.let { day ->
            page.addView(text("${capital(longDay(day.date))}: ${words.healthSaid(day)}", 15f).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }, column(10))
        }
        if (h.week.any { it.workouts.isNotEmpty() }) page.addView(text("● ${words.aWorkout}", 13f, soft), column(4))
    }

    /** The month's days, each with its workouts as dots, its steps and its sleep. A tap says one in full, and leads to its note. */
    fun month(v: Shown, d: Divider, m: HealthMonth) {
        val known = m.days.associateBy { it.date }
        val today = LocalDate.now()
        val at = monthDay?.takeIf { it in known }
        monthWeeks(m.month, 76, under = { days ->
            // What the day says goes under its week, where it was tapped.
            if (at != null && at in days) {
                page.addView(text("${capital(longDay(at))}: ${words.healthSaid(known.getValue(at))}", 15f).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }, column(8))
                m.notes[at]?.let { note -> page.addView(row(words.openDay, C.accent) { openDay(note) }, column()) }
            }
        }) { date ->
            val of = known[date]
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                setPadding(0, dp(6), 0, dp(4))
                fun add(says: String, size: Float, colour: Int = soft, face: Typeface = Typeface.DEFAULT) =
                    addView(text(says, size, colour, face).apply { gravity = Gravity.CENTER; maxLines = 1; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(2) })
                add("${date.dayOfMonth}", 15f, if (of != null) C.text else soft, if (date == today) Typeface.DEFAULT_BOLD else Typeface.DEFAULT)
                if (of == null) return@apply
                add("●".repeat(minOf(of.workouts.size, 3)) + if (of.period) "🩸" else "", 9f)
                add(of.steps?.let { words.whole(it.toDouble()) }.orEmpty(), 11f, C.text)
                add(of.sleep?.let(words::tenths).orEmpty(), 11f)
                contentDescription = listOfNotNull(longDay(date), words.today.takeIf { date == today }, words.healthSaid(of)).joinToString(", ")
                taps(if (date == at) ColorUtils.blendARGB(paper, (colourOf(d.folder) ?: C.accent), 0.35f) else Color.TRANSPARENT, 8, if (date == today) C.accent else null) { monthDay = date.takeIf { it != monthDay }; redraw(v) }
            }
        }
        page.addView(text(listOfNotNull("● ${words.aWorkout}", words.monthLegend, "🩸 ${words.period}".takeIf { m.days.any { it.period } }).joinToString(" · "), 13f, soft), column(8))
    }

    /** Seven days as bars, with the habit's own marks as lines. A day with nothing recorded is empty, not zero. */
    private fun bars(v: Shown, d: Divider, name: String, h: HealthPage, marks: List<Pair<String, Double>>, at: LocalDate, valueOf: (HealthDay) -> Double?, says: (Double) -> String) {
        val known = h.week.mapNotNull(valueOf)
        page.addView(text(name, 16f, face = Typeface.DEFAULT_BOLD), column(14))
        page.addView(text(if (known.isEmpty()) words.noneRecorded else words.meanOf(says(known.average()), known.size), 13f, soft), column(1))
        if (known.isEmpty()) return
        val most = maxOf(1.0, known.max(), marks.maxOfOrNull { it.second } ?: 0.0)
        val room = dp(96)
        // Above the tallest bar, its number.
        val top = dp(20)
        val colour = colourOf(d.folder) ?: C.accent
        page.addView(FrameLayout(this).apply {
            for ((mark, value) in marks) {
                val y = top + room - (room * value / most).toInt()
                addView(View(context).apply { setBackgroundColor(line) }, FrameLayout.LayoutParams(MATCH_PARENT, dp(1)).apply { topMargin = y })
            }
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                for (day in h.week) addView(LinearLayout(context).apply {
                    val value = valueOf(day)
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER_HORIZONTAL
                    contentDescription = "${longDay(day.date)}: ${words.healthSaid(day)}"
                    val chosen = day.date == at
                    taps(Color.TRANSPARENT, 8) { healthDay = day.date; redraw(v) }
                    addView(LinearLayout(context).apply {
                        orientation = LinearLayout.VERTICAL
                        gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                        addView(text(value?.let(says)?.removeSuffix(" h") ?: "–", 12f, if (chosen) C.text else soft, if (chosen) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply { maxLines = 1; includeFontPadding = false; background = shape(paper, 2) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                        if (value != null) addView(View(context).apply {
                            val r = dp(4).toFloat()
                            background = GradientDrawable().apply { setColor(if (chosen) colour else ColorUtils.blendARGB(paper, colour, 0.6f)); cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f) }
                        }, LinearLayout.LayoutParams(dp(22), maxOf(dp(2), (room * value / most).toInt())).apply { topMargin = dp(3) })
                    }, LinearLayout.LayoutParams(MATCH_PARENT, top + room))
                    addView(text(day.date.format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3), 12f, if (chosen) C.text else soft, if (chosen) Typeface.DEFAULT_BOLD else Typeface.DEFAULT), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(4) })
                    addView(text("●".repeat(minOf(day.workouts.size, 3)), 9f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            })
        }, column(6))
        if (marks.isNotEmpty()) page.addView(text("— " + marks.joinToString(" · ") { "${it.first} ${says(it.second)}" }, 13f, soft), column(2))
    }
}
