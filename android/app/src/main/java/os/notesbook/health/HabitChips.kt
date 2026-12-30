// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.InputType
import android.text.method.DigitsKeyListener
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import kotlinx.coroutines.launch
import os.notesbook.health.log.DayHabit
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Drawn
import os.notesbook.health.log.Glance
import os.notesbook.health.log.NotePart
import java.time.LocalDate

/**
 * A day's habits, each on a button to tick it or fill it in, and what they link to, as the rune drawn. [here]: where the
 * notebook is, to come back to from a note.
 */
internal class HabitChips(notebook: Notebook, private val here: () -> Place) : NotebookPage(notebook) {
    /** What the habits link to, by the link, and their pictures, by note: read after the day itself, which doesn't wait for them. */
    var drawn: Pair<Map<String, Drawn>, Map<String, Uri>> = emptyMap<String, Drawn>() to emptyMap()

    /** The parts the habits' notes have for a day, by the habit's property, each with its note: read after it too. */
    var parts: Pair<LocalDate?, Map<String, Pair<String, NotePart>>> = null to emptyMap()

    fun show(d: Day) {
        val chips = Flow(this, dp(8))
        for (h in d.layout.habits) chips.addView(chip(d, h))
        if (chips.childCount > 0 && d.layout.habits.none { it.property == "rest" }) chips.addView(restChip(d))
        if (chips.childCount > 0) {
            page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(48)
                addView(text(words.habits, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                ViewCompat.setAccessibilityHeading(this, true)
                // With no habit to show there, there is no way to it.
                if (d.layout.habits.any { it.heatmap }) {
                    addView(text("${words.view.history} ›", 15f, C.accent))
                    contentDescription = "${words.habits}, ${words.view.history}"
                    taps(Color.TRANSPARENT, 8) { go(HABITS) }
                }
            }, column(14))
            page.addView(chips, column(6))
        }
        if (parts.first == d.date) for (h in d.layout.habits) parts.second[h.property]?.let { (note, part) -> page.addView(partCard(h, note, part), column(12)) }
        for (h in d.layout.habits) for (its in linked(d, h)) page.addView(drawnCard(h, its), column(12))
    }

    /** The field of a habit something is drawn for, and what was drawn, on a page that isn't the day's. */
    fun alone(d: Day, habit: String) {
        val h = d.layout.habits.find { it.property == habit && it.type == "text" } ?: return
        page.addView(Flow(this, dp(8)).apply { addView(chip(d, h)) }, column(4))
        for (its in linked(d, h)) page.addView(drawnCard(h, its), column(10))
    }

    private fun linked(d: Day, h: DayHabit) = DayNote.links(d.note, h).mapNotNull { drawn.first[it] }

    /** What a habit links to, the rune drawn: its sign, its name and what its note says. Tap it to read the note. */
    private fun drawnCard(h: DayHabit, its: Drawn) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(dp(14), dp(14), dp(14), dp(14))
        taps(Color.TRANSPARENT, 10, line) { go(Place(its.folder, its.path, from = if (shown is Day) here() else null)) }
        contentDescription = listOfNotNull("${h.name}: ${its.title}", its.says).joinToString(". ")
        val image = drawn.second[its.path]
        if (its.sign != null) addView(text(its.sign, 44f).apply {
            gravity = Gravity.CENTER
            minWidth = dp(56)
            includeFontPadding = false
        }, LinearLayout.LayoutParams(WRAP_CONTENT, MATCH_PARENT).apply { marginEnd = dp(14) })
        else if (image != null) addView(ImageView(context).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            Pictures.show(context, scope, image, dp(64), this) {}
        }, LinearLayout.LayoutParams(dp(64), dp(108)).apply { marginEnd = dp(14) })
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(h.name, 13f, soft))
            addView(text(its.title, 19f, face = Typeface.create("serif", Typeface.BOLD)), column(1))
            its.says?.let { addView(text(it, 15f), column(4)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    /** The day's part of a habit's note. Tap it to read it there. */
    private fun partCard(h: DayHabit, note: String, part: NotePart) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(14), dp(14), dp(14), dp(14))
        taps(Color.TRANSPARENT, 10, line) { fromHome(note, here(), part.title) }
        contentDescription = listOfNotNull("${h.name}: ${part.title}", part.says).joinToString(". ")
        addView(text(h.name, 13f, soft))
        addView(text(part.title, 19f, face = Typeface.create("serif", Typeface.BOLD)), column(1))
        part.says?.let { addView(text(it, 15f), column(4)) }
    }

    fun chip(d: Day, h: DayHabit): View {
        val value = DayNote.value(d.note, h)
        val target = d.targets[h.targetProperty] ?: h.targetDefault
        val done = DayNote.done(h, value, target)
        val shown = when {
            h.type == "checkbox" || value.isEmpty() || value == "0" && h.input == null -> ""
            else -> " " + DayNote.name(value).let { v -> if (h.type == "number") number(v) else v }
        }
        // Its card says which one.
        // A ring to tick; what only the PC fills in has none, nor a border.
        val mine = h.input != null
        val rests = !done && Glance.rests(h, d.date, Glance.marks(d.note, emptyList()))
        return text((if (done) "✓ " else if (rests) "💤 " else if (mine) "○ " else "") + h.name + (if (linked(d, h).isEmpty()) shown else ""), 15f, if (done) C.ok else if (mine) C.text else soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            contentDescription = "${h.name}$shown, ${if (done) words.done else if (rests) words.view.rest else words.notDone}"
            taps(if (done) doneFill else if (mine) Color.TRANSPARENT else ink(0xF1ECE0, 0x33333B), 22, if (!mine) null else if (done) C.ok else edge) {
                when {
                    h.input == null -> say(words.filledByPc)
                    DayNote.listed(d.note, h) -> say(words.pen.byList)
                    h.type == "checkbox" -> change { it.changeDay(d.date) { t -> DayNote.withHabit(t, h, (value != "true").toString()) } }
                    else -> askValue(d, h, target)
                }
            }
        }
    }

    /** A day off for every habit, an illness or a trip: a streak isn't broken by it. */
    private fun restChip(d: Day): View {
        val on = DayNote.dayOff(d.note)
        return text((if (on) "💤 " else "○ ") + words.view.rest, 15f, if (on) C.text else soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            contentDescription = "${words.view.rest}, ${if (on) words.fields.yes else words.fields.no}"
            taps(if (on) ink(0xF1ECE0, 0x33333B) else Color.TRANSPARENT, 22, edge) { change { it.changeDay(d.date) { t -> DayNote.withDayOff(t, !on) } } }
        }
    }

    private fun number(s: String) = if (words.locale.language == "pt") s.replace('.', ',') else s

    private fun askValue(d: Day, h: DayHabit, target: Double?) {
        val number = h.type == "number"
        val field = field().apply {
            setText(DayNote.typed(d.note, h).let { if (number) it else DayNote.name(it) })
            if (number) inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            // A decimal comma, as it's written in Portuguese, is on no numbers-only keyboard without this.
            if (number) keyListener = DigitsKeyListener.getInstance("0123456789.,")
            selectAll()
        }
        val hint = if (number && target != null) "${words.target}: ${number(DayNote.written(target))}" else null
        var signs = emptyMap<String, String>()
        val (offers, again) = offered(field) { h.choices.map(DayNote::name).map { Offer(it, signs[DayNote.key(it)]) } }
        if (h.choices.isNotEmpty()) scope.launch {
            signs = inVault { it.signs(h) }?.getOrNull() ?: return@launch
            again()
        }
        ask(h.name, hint, field, offers.takeIf { h.choices.isNotEmpty() }) { change { v -> v.changeDay(d.date) { DayNote.withHabit(it, h, field.text.toString()) } } }
    }
}
