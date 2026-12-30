// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.time.LocalDate
import os.notesbook.health.log.Deck
import os.notesbook.health.log.Divider
import os.notesbook.health.log.DrawnThing
import os.notesbook.health.log.Make
import os.notesbook.health.log.Practice
import os.notesbook.health.log.Sabbat
import os.notesbook.health.log.Spirit
import os.notesbook.health.log.SpiritPage

/**
 * What is drawn, the wheel of the year, practices and study. Nothing is said of what a rune or a card means.
 * [dayPill]: a button that opens a day, with what it shows and what it says.
 */
internal class SpiritualPage(notebook: Notebook, private val typed: TypedBoxes, private val dayPill: (LocalDate, String, String) -> View) : NotebookPage(notebook) {
    fun show(v: Shown, d: Divider, s: SpiritPage, pictures: Map<String, Uri>, today: LocalDate, /** Puts on the page a habit of today's, with what was drawn for it; null without the day. */ ofToday: ((habit: String) -> Unit)?) {
        fun open(path: String) = openToRead(d, DayVault.Listed(path, 0))
        val w = words.spirit
        val parts = s.decks.map { (it.folder as String?) to (if (it.kind == "runes") w.runes else it.name) } + listOfNotNull(
            ("wheel" to w.celebrations).takeIf { s.wheel != null }, ("practices" to w.practices).takeIf { s.practices != null }, ("study" to w.study).takeIf { s.study != null || s.studying != null },
        )
        if (parts.isEmpty()) return
        val now = onlyKind?.takeIf { k -> parts.any { it.first == k } } ?: parts[0].first
        tabs(parts, now) { onlyKind = it; redraw(v) }
        // What is celebrated or done, and what it is; all of it opens the note.
        fun told(says: String, name: String, about: String, last: String?, path: String, first: Boolean = false) = page.addView(noteRow(says, name) { open(path) }.apply {
            (getChildAt(1) as TextView).setTypeface(null, Typeface.BOLD)
            if (first) (getChildAt(0) as TextView).setTextColor(C.accent)
            if (about.isNotEmpty()) addView(text(about, 15f).apply { setLineSpacing(0f, 1.15f) }, column(2))
            last?.let { addView(text(it, 13f, soft), column(2)) }
        }, column(4))
        s.decks.find { it.folder == now }?.let { deck(d, s, it, pictures, today, ofToday, ::open) }
        if (now == "wheel") s.wheel?.let { all ->
            for ((i, x) in all.withIndex()) {
                val first = i == 0 && x.next != null
                told(words.sabbatSays(x, first, today), x.name, x.about, x.last, x.path, first)
            }
            s.near(today)?.let { near -> page.addView(Flow(this, dp(8)).apply { addView(pill(w.addCelebration, w.addCelebration) { askCelebration(all, near) }) }, column(8)) }
        }
        if (now == "practices") s.practices?.let { all ->
            some("practices ${d.folder}", all, 6, v) { few ->
                for (p in few) told(words.practiceSays(p), p.name, p.about, null, p.path)
            }
            d.makes.find { it.kind == "practice" }?.let { m -> page.addView(Flow(this, dp(8)).apply { addView(makePill(d, m, w.practices)) }, column(8)) }
        }
        if (now == "study") {
            s.studying?.let { (note, now) ->
                page.addView(text(w.studying, 14f, soft), column(8))
                page.addView(typed.box("studying $note", w.studying, now, many = false) { vault, says -> vault.changeNote(note) { Spirit.withStudying(it, says, now) } }, column(4))
            }
            some("study ${d.folder}", s.study.orEmpty(), 6, v) { few -> for (n in few) page.addView(row(n.substringAfterLast('/').dropLast(3)) { open(n) }, column()) }
            d.makes.find { it.kind == "study" }?.let { m -> page.addView(Flow(this, dp(8)).apply { addView(makePill(d, m, w.study)) }, column(8)) }
        }
    }

    /** What was drawn today, the last days', and all of a deck, with on how many days each one came up. */
    private fun deck(section: Divider, s: SpiritPage, d: Deck, pictures: Map<String, Uri>, today: LocalDate, ofToday: ((habit: String) -> Unit)?, open: (String) -> Unit) {
        val w = words.spirit
        // Decks kept in the same habit share its field, which is in the first one.
        if (s.decks.first { it.habit == d.habit } === d) d.habit?.let { ofToday?.invoke(it) }
        if (d.habit == null) quiet(w.keep(d.name))
        val by = d.all.associateBy { it.path }
        val lately = d.lately.filter { it.date != today }.take(5)
        if (lately.isNotEmpty()) {
            page.addView(text(w.lately, 14f, soft), column(12))
            page.addView(Flow(this, dp(8)).apply {
                for (x in lately) by.getValue(x.note).let { its -> addView(dayPill(x.date, "${shortDay(x.date)}  ${listOf(its.sign, its.name).filter(String::isNotEmpty).joinToString(" ")}", "${longDay(x.date)}: ${its.name}")) }
            }, column(6))
        }
        if (d.all.isEmpty()) quiet(w.none[d.kind] ?: w.none.getValue("cards"))
        val groups = d.all.groupBy { x -> x.suit?.let { w.suits[it] } ?: if (d.kind == "runes" && x.group.isNotEmpty()) w.aett(x.group) else x.group }
        // A whole tarot is a long way down: each suit opens with a tap.
        val folded = d.all.size > 30 && groups.size > 1
        for ((group, all) in groups) {
            if (folded) { if (!smallFold(page, "${d.folder} $group", group.ifEmpty { words.otherNotes }, all.size)) continue }
            else if (group.isNotEmpty()) page.addView(text(group, 14f, soft).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14))
            val across = (resources.configuration.screenWidthDp / 90).coerceIn(4, 8)
            for (line in all.chunked(across)) page.addView(LinearLayout(this).apply {
                for (i in 0 until across) addView(line.getOrNull(i)?.let { tile(it, pictures[it.path], open) } ?: gap(), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(8) })
            }, column(8))
        }
        if (d.all.any { it.days > 0 }) quiet(w.count)
        if (!d.whole) mapOf("runes" to "rune", "other" to "thing").getOrDefault(d.kind, "card").let { kind -> page.addView(Flow(this, dp(8)).apply { addView(makePill(section, Make(kind, d.folder), d.name)) }, column(10)) }
    }

    /** A rune or a card: its sign, its picture or its first letter, its name, and on how many days it came up. */
    private fun tile(x: DrawnThing, picture: Uri?, open: (String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        setPadding(dp(2), dp(8), dp(2), dp(8))
        contentDescription = listOfNotNull(x.name, x.days.takeIf { it > 0 }?.let(words.spirit.cameUp)).joinToString(", ")
        taps(Color.TRANSPARENT, 8, line) { open(x.path) }
        if (picture != null && x.sign.isEmpty()) addView(ImageView(context).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            Pictures.show(context, scope, picture, dp(64), this) {}
        }, LinearLayout.LayoutParams(MATCH_PARENT, dp(88)))
        else addView(text(x.face, 30f).apply { gravity = Gravity.CENTER; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, dp(44)))
        addView(text(x.name, 12f).apply { gravity = Gravity.CENTER; maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(2))
        addView(text(if (x.days > 0) "×${x.days}" else "", 12f, soft).apply { gravity = Gravity.CENTER })
    }

    private fun askCelebration(all: List<Sabbat>, near: Sabbat) {
        var which = near
        val did = field().apply { hint = words.spirit.whatDid }
        val year = field().apply { hint = words.spirit.year; inputType = InputType.TYPE_CLASS_NUMBER; setText("${near.year}"); contentDescription = words.spirit.year }
        val how = field().apply {
            hint = words.howItWent
            isSingleLine = false
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 2
        }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(how, column())
            addView(picker(words.spirit.sabbat, all.map { it.name }, all.indexOf(near)) { which = all[it]; year.setText("${which.year}") }, column(10))
            addView(text(words.spirit.year, 13f, soft), column(10))
            addView(year, column())
        }
        ask(words.spirit.addCelebration.removePrefix("+ "), null, did, below) {
            val (what, says, on) = listOf(did, how, year).map { it.text.toString() }
            val pt = isPt()
            change { v -> v.changeNote(which.path) { Spirit.withCelebration(it, on, what, says, pt) } }
        }
    }
}

/** What is said over a sabbat: when it is, and of the [first] of them how long until then. */
internal fun Words.sabbatSays(x: Sabbat, first: Boolean, today: LocalDate): String {
    val next = x.next ?: return x.said
    val day = (if (x.around) "${spirit.around} " else "") + shortDay(next)
    return if (first) "${spirit.next} · $day · ${inDays(java.time.temporal.ChronoUnit.DAYS.between(today, next))}" else day
}

/** What is said over a practice: its day, its kind and the moon, those it has. */
internal fun Words.practiceSays(p: Practice) = listOf(p.date?.let(::shortDay).orEmpty(), p.type, if (p.moon.isEmpty()) "" else "🌙 ${p.moon}").filter(String::isNotEmpty).joinToString(" · ")
