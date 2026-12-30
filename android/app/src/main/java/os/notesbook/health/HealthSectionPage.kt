// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.Appointment
import os.notesbook.health.log.Divider
import os.notesbook.health.log.HealthNotes
import os.notesbook.health.log.HealthPage
import os.notesbook.health.log.Medication
import os.notesbook.health.log.MonthNote
import os.notesbook.health.log.NoteTable

/** The health's section: its numbers, the cycle, the plan and the workouts, what is written once a month, the medicines and the appointments. */
internal class HealthSectionPage(notebook: Notebook, private val typed: TypedBoxes, openDay: (String) -> Unit) : NotebookPage(notebook) {
    private val numbers = HealthNumbers(this, openDay)
    private val cycle = Cycle(this)
    private val training = Training(this, typed)

    /** The last days as this app's files have them, today's habits about them, and the month's workouts. Nothing is said of what they mean. */
    fun show(v: Shown, d: Divider, h: HealthPage, today: LocalDate, /** Today's habits about health, to tick. */ ofToday: List<View>) {
        if (ofToday.isNotEmpty()) {
            heading(words.today)
            page.addView(Flow(this, dp(8)).apply { for (x in ofToday) addView(x) }, column(10))
        }
        numbers.week(v, d, h, today)
        habits(h)
        h.course?.let(cycle::show)
        training.plan(v, d, h)

        val m = h.month
        page.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(10)))
        monthTop(m.month, YearMonth.now()) { goToMonth(d.folder, it) }
        fun sum(n: Int, minutes: Int) = listOfNotNull(words.workoutsCount(n), minutes.takeIf { it > 0 }?.let(words::lasting)).joinToString(" · ")
        page.addView(text(sum(m.sessions, m.minutes), 17f, face = Typeface.DEFAULT_BOLD), column(4))
        page.addView(text("${capital(m.month.minusMonths(1).format(DateTimeFormatter.ofPattern("LLLL", words.locale)))}: ${sum(m.before, m.minutesBefore)}", 14f, soft), column(2))
        numbers.month(v, d, m)
        if (m.month != YearMonth.now()) page.addView(row(words.thisMonth, C.accent) { goToMonth(d.folder, YearMonth.now()) }, column())
        heading(words.workouts)
        if (m.workouts.isEmpty()) quiet(words.noWorkouts)
        else if (!m.log) quiet(words.noLog)
        val key = "workouts-${m.month}"
        val some = if (key in opened || m.workouts.size <= WORKOUTS + 1) m.workouts else m.workouts.take(WORKOUTS)
        for (w in some) page.addView(training.card(w, m.log, h), column(10))
        if (some.size < m.workouts.size) page.addView(row("${words.showAll} (${m.workouts.size})", C.accent) { opened += key; redraw(v) }, column())
        h.goals?.let { g ->
            heading(words.goals)
            noteTable(g.table)
            page.addView(row(words.openIt, C.accent) { openToRead(d, DayVault.Listed(g.note, 0)) }, column(2))
        }
        h.own?.let { monthNote(d, m.month, it) }
        h.medication?.let { medication(d, it) }
        appointments(d, h)
    }

    /** The health habits that are ticked or not, each with its last seven days. */
    private fun habits(h: HealthPage) {
        if (h.ticks.isEmpty()) return
        heading(words.course.habits)
        for (t in h.ticks) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            val said = words.course.counts(t.days.count { it == true }, t.month)
            contentDescription = "${t.name}: $said. " + t.days.withIndex().filter { it.value == true }.joinToString(", ") { longDay(h.week[it.index].date) }
            isFocusable = true
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(t.name, 16f, face = Typeface.DEFAULT_BOLD))
                addView(text(said, 13f, soft))
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
            for ((i, done) in t.days.withIndex()) addView(text(h.week[i].date.format(DateTimeFormatter.ofPattern("EEEEE", words.locale)).uppercase(words.locale), 12f, if (done == true) C.text else soft, if (done == true) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
                gravity = Gravity.CENTER
                includeFontPadding = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                background = shape(if (done == true) doneFill else Color.TRANSPARENT, 12, if (done == true) C.ok else if (done == null) line else edge)
            }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginStart = dp(3) })
        }, column(4))
    }

    /** What is written once a month: the measurements and how it felt. */
    private fun monthNote(d: Divider, month: YearMonth, own: MonthNote) {
        heading(words.monthNotes(month.format(DateTimeFormatter.ofPattern("LLLL", words.locale))))
        for ((name, value) in own.fields) {
            page.addView(text(name, 13f, soft), column(8))
            page.addView(typed.box("${own.note} $name", name, value, false) { vault, says -> vault.changeNote(own.note) { HealthNotes.withField(it, name, says, value) } }, column(3))
        }
        own.felt?.let { felt ->
            page.addView(text(words.howFelt, 13f, soft), column(8))
            page.addView(typed.box("${own.note} #", words.howFelt, felt, true) { vault, says -> vault.changeNote(own.note) { HealthNotes.withFelt(it, says, felt) } }, column(3))
        }
        page.addView(row(words.openIt, C.accent) { openToRead(d, DayVault.Listed(own.note, 0)) }, column(4))
    }

    /** A note's table, each row under its first cell: a phone is too narrow for its columns. */
    private fun noteTable(t: NoteTable?) {
        if (t == null) quiet(words.nothingWritten)
        for (r in t?.rows.orEmpty()) {
            page.addView(text(r[0].ifEmpty { "–" }, 16f, face = Typeface.DEFAULT_BOLD), column(10))
            val more = r.drop(1).mapIndexedNotNull { i, cell -> cell.takeIf(String::isNotEmpty)?.let { listOfNotNull(t!!.head.getOrNull(i + 1)?.takeIf(String::isNotEmpty), it).joinToString(": ") } }
            if (more.isNotEmpty()) page.addView(text(more.joinToString(" · "), 15f), column(1))
        }
    }

    private fun medication(d: Divider, m: Medication) {
        heading(words.medication)
        noteTable(m.now)
        for ((i, change) in m.changes.withIndex()) page.addView(text("${shortDay(change.first)} · ${change.second}", 15f, soft), column(if (i == 0) 12 else 4))
        page.addView(Flow(this, dp(8)).apply { addView(pill(words.addChange, "${words.medication}: ${words.addChange}") { askChange(m.note) }) }, column(12))
        page.addView(row(words.openIt, C.accent) { openToRead(d, DayVault.Listed(m.note, 0)) }, column(2))
    }

    private fun askChange(note: String) {
        var date = LocalDate.now()
        val name = field().apply { hint = words.medicine }
        val more = field().apply { hint = words.medMore }
        val what = choice(words.medChanges)
        ask(words.whatChanged, null, name, LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(what, column())
            addView(more, column(4))
            addView(dayPicker(date, LocalDate.now()) { date = it }, column(10))
        }) { change { v -> v.changeNote(note) { HealthNotes.withChange(it, what.checkedRadioButtonId - 1, name.text.toString(), more.text.toString(), date) } } }
    }

    private fun appointments(d: Divider, h: HealthPage) {
        val make = d.makes.find { it.kind == "appointment" }
        if (make == null && h.coming.isEmpty() && h.past.isEmpty()) return
        heading(words.appointments)
        if (h.coming.isEmpty()) quiet(words.noAppointments)
        fun line(a: Appointment, name: String, said: List<String>) {
            page.addView(noteRow(listOfNotNull(words.cancelled.takeIf { a.cancelled }, a.date?.let(::shortDay), a.time.takeIf(String::isNotEmpty), a.place.takeIf(String::isNotEmpty), a.specialty.takeIf(String::isNotEmpty)).joinToString(" · "), a.name) { openToRead(d, DayVault.Listed(a.path, 0)) }, column(6))
            if (said.isNotEmpty()) page.addView(text("$name:\n" + said.joinToString("\n") { "•  $it" }, 15f, soft).apply { setPadding(dp(8), 0, dp(8), 0) }, column())
        }
        for (a in h.coming) line(a, words.toAsk, a.questions)
        if (make != null) page.addView(Flow(this, dp(8)).apply { addView(pill(words.addAppointment, words.addAppointment) { make(d, make) }) }, column(12))
        if (h.past.isNotEmpty() && folding("past-appointments", words.pastOnes, h.past.size, folds = true)) for (a in h.past) line(a, words.nextSteps, a.next)
    }

    private companion object {
        /** The month's workouts shown before the rest is asked for. */
        const val WORKOUTS = 5
    }
}
