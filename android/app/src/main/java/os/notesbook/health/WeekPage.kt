// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.WeekDay
import os.notesbook.health.log.WeekProject
import os.notesbook.health.log.Weeks

/** A week's review: what the PC gathered of it, with what can be done about it. [open] opens a note, to come back here from; [task] draws one that is late. */
internal class WeekPage(notebook: Notebook, private val open: (String) -> Unit, private val task: (ListTask) -> Unit) : NotebookPage(notebook) {
    /** Its number and its days, and what goes to the weeks beside it: [onWeek] gets the note of one. */
    fun title(v: DayVault.WeekNote, onWeek: (String) -> Unit) = page.addView(LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(words.week.number(v.its.dates.n), 28f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) })
            addView(text(words.weekRange(v.its.dates), 15f, soft))
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        // Beside each other, so that a tap on one after another goes on through the weeks.
        for ((sign, says, to) in listOf(Triple("‹", words.week.before, v.before), Triple("›", words.week.after, v.after))) addView(text(sign, 26f, if (to == null) edge else C.accent).apply {
            gravity = Gravity.CENTER
            contentDescription = says
            isEnabled = to != null
            if (to != null) taps(Color.TRANSPARENT, 24) { onWeek(to) } else importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
    })

    /** What the PC gathered of the week, with what can be done about it. */
    fun show(path: String, v: DayVault.WeekNote) {
        val w = words.week
        val its = v.its
        if (its.days.isNotEmpty()) {
            heading(w.days)
            if (its.numbers.isNotEmpty()) page.addView(text(its.numbers.joinToString("  ·  "), 14f, soft), column(4))
            for (d in its.days) page.addView(LinearLayout(this).apply {
                minimumHeight = dp(52)
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(8), dp(6), dp(8), dp(6))
                addView(text(words.weekDay(d.date), 15f, face = Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(dp(64), WRAP_CONTENT))
                addView(text(v.words[d.date].orEmpty(), 15f, face = Typeface.SERIF).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                val has = d.signs()
                if (has.isNotEmpty()) addView(text(has, 13f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
                val today = d.date == LocalDate.now()
                if (today || d.note != null) taps(Color.TRANSPARENT, 8, if (today) C.accent else null) { if (today) go(Place()) else open("${d.note}.md") }
            }, column(2))
        }
        if (its.issues.isNotEmpty()) {
            heading("${w.issues} · ${its.issues.size}")
            for (i in its.issues) page.addView(noteRow("${i.issue} · ${i.day}", "☑️ ${i.title}") { openWeb(i.url) }, column())
        }
        if (its.clears) {
            val notes = v.now?.notes ?: its.inboxes.sumOf { it.second }
            val late = v.now?.late?.count { !it.checked } ?: its.overdue.size
            heading(w.clear + if (notes + late > 0) " · ${notes + late}" else "")
            if (notes > 0) page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(56)
                addView(text("📥 ${w.waits(notes)}", 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                if (v.now != null) addView(pill(w.file, "${w.file}: ${w.waits(notes)}") { go(INBOX) })
            }, column())
            if (v.now != null) for (t in v.now.late) task(t)
            else for (t in its.overdue) page.addView(noteRow("${t.list} · ${t.due}", "⏰ ${t.title}") { }.apply { isClickable = false; background = null }, column())
            if (v.now == null) its.unread?.let(::quiet)
            if (notes + late == 0 && its.unread == null) quiet(w.allClear)
        }
        if (its.stalled.isNotEmpty()) {
            heading("${w.stalled} · ${its.stalled.size}")
            for (p in its.stalled) project(path, p, v.acts)
        }
        if (its.habits.isNotEmpty()) {
            heading(words.habits)
            for (h in its.habits) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(6), 0, dp(6))
                addView(LinearLayout(context).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(text(h.name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(text(dots(h.strip), 14f, C.ok, Typeface.MONOSPACE).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
                    addView(text(w.of(h.done, h.of), 15f, face = Typeface.DEFAULT_BOLD).apply { gravity = Gravity.END }, LinearLayout.LayoutParams(dp(64), WRAP_CONTENT))
                }, column())
                if (h.more.isNotEmpty()) addView(text(h.more, 13f, soft))
            }, column())
        }
        if (its.cards.isNotEmpty()) {
            heading(w.cards)
            for (c in its.cards) {
                val note = c.note?.let(v.notes::get)
                val list = if (c.made) "making" else kindList(note?.let(v.kinds::get) ?: "film")
                page.addView(line(c.name, c.says.ifEmpty { null }, if (c.made) "🧶" else signOf(note?.let(v.kinds::get), list), note?.let(v.pictures::get), kindFill(list)) { note?.let(open) }.apply { isEnabled = note != null }, column())
            }
        }
        its.next?.let { all ->
            heading(w.next)
            if (all.isEmpty()) quiet(w.noneNext)
            for (n in all) page.addView(LinearLayout(this).apply {
                setPadding(0, dp(6), 0, dp(6))
                addView(text(n.day.orEmpty(), 15f, face = Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(if (n.day == null) 0 else dp(92), WRAP_CONTENT))
                addView(text("", 15f).apply { text = rich(path, n.says) }.withLinks(), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            }, column())
        }
    }

    /** What is asked here is ticked in the review's note, as one would by hand: the PC does it. */
    private fun project(path: String, p: WeekProject, acts: Boolean) {
        val w = words.week
        val note = p.note
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            minimumHeight = dp(48)
            setPadding(dp(8), dp(6), dp(8), dp(2))
            if (note != null) taps(Color.TRANSPARENT, 8) { open("$note.md") }
            addView(text(p.name, 16f, face = Typeface.DEFAULT_BOLD))
            addView(text(p.says, 14f, soft))
        }, column(4))
        for ((name, says) in p.about) page.addView(text("$name: $says", 14f, soft).apply { setPadding(dp(8), 0, dp(8), dp(2)) }, column())
        if (p.did != null || p.asked != null) return page.addView(text(p.did?.let { "✓ $it" } ?: w.asked, 14f, soft).apply { setPadding(dp(8), dp(4), dp(8), dp(4)) }, column())
        if (!acts || note == null) return
        fun send(action: String, says: String = "") = change({ say(w.sent) }) { it.changeNote(path) { t -> Weeks.ask(t, note, action, says) ?: t } }
        page.addView(Flow(this, dp(8)).apply {
            addView(pill("+ ${words.addUpdate.removePrefix("+ ")}", "${words.addUpdate}: ${p.name}") { field().let { f -> ask(p.name, w.update, f) { f.text.toString().trim().takeIf(String::isNotEmpty)?.let { send("update", it) } } } })
            addView(pill(w.pause, "${w.pause}: ${p.name}") { send("pause") })
            addView(pill(w.finish, "${w.finish}: ${p.name}") { send("finish") })
        }, column(4).apply { marginStart = dp(8); bottomMargin = dp(10) })
    }
}

/** "Mon 21" */
internal fun Words.weekDay(d: LocalDate) = capital(d.format(DateTimeFormatter.ofPattern("EEE", locale)).take(3)) + " ${d.dayOfMonth}"

/** What a day of the week had: its events, the tasks done and whether something was made. */
internal fun WeekDay.signs() = listOfNotNull("📅$events".takeIf { events > 0 }, "✅$tasks".takeIf { tasks > 0 }, "🧶".takeIf { making }).joinToString(" ")

/** A habit's days, whose signs (src/habitStats.ts) would be hard to tell apart in letters this small. */
internal fun dots(strip: String) = strip.replace('✓', '●').replace('·', '○').replace('-', '–')
