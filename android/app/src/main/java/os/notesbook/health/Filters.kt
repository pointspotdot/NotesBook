// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import os.notesbook.health.log.Chosen
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Facts
import os.notesbook.health.log.FieldKind
import os.notesbook.health.log.FilterField
import os.notesbook.health.log.NoteFilters

/** The fields shown before "More" is asked for. */
private const val FILTERS = 3

/** Above a list: its fields to choose by, and the order, as on the PC. What is chosen stays for the next time; it's given back. */
internal fun Notebook.filters(d: Divider, facts: Facts, /** The order with nothing chosen. */ usual: String, /** How many are left with what is chosen. */ count: (Chosen) -> Int): Chosen = context.run {
    val chosen = prefs.chosenIn(d.folder)
    if (facts.fields.isEmpty()) return Chosen()
    val w = words.fields
    val on = NoteFilters.on(facts, chosen)
    fun named(f: FilterField) = f.name.replace('_', ' ')
    fun said(f: FilterField, a: String) = when (f.kind) { FieldKind.STARS -> w.filter.stars(a.toInt()); FieldKind.CHECK -> "${named(f)}: ${if (a == "true") w.yes else w.no}"; else -> a }
    fun choose(c: Chosen) { prefs.choose(d.folder, c); shown?.let(::redraw) }
    val row = Flow(this, dp(8))
    fun add(s: String, says: String, isOn: Boolean, onTap: () -> Unit) = row.addView(filterPill(s, says, isOn, onTap))
    val asked = facts.fields.filter { it.asks.isNotEmpty() }
    val more = "filters ${d.folder}"
    for (f in if (more in opened || asked.drop(FILTERS).any { it in on }) asked else asked.take(FILTERS)) {
        val now = chosen.by[f.name]?.takeIf { f in on }
        add("${now?.let { said(f, it) } ?: named(f)} ▾", "${named(f)}: ${now?.let { said(f, it) } ?: w.filter.any}", now != null) {
            pickAnswer(named(f), listOf("" to w.filter.any) + f.asks.map { it to said(f, it) }) { a -> choose(chosen.copy(by = if (a.isEmpty()) chosen.by - f.name else chosen.by + (f.name to a))) }
        }
    }
    if (row.childCount < asked.size) add(w.filter.more, w.filter.more, false) { opened += more; shown?.let(::redraw) }
    val orders = listOf("" to usual, "name" to w.filter.byName) + facts.fields.filter { it.kind == FieldKind.STARS || it.kind == FieldKind.DAY }.map { "by:${it.name}" to w.filter.by(named(it), it.kind == FieldKind.STARS) }
    val order = orders.find { it.first == chosen.sort } ?: orders[0]
    add("↕ ${order.second}", "${w.filter.order}: ${order.second}", false) { pickAnswer(w.filter.order, orders) { choose(chosen.copy(sort = it)) } }
    if (on.isNotEmpty()) add("✕ ${words.find.clear}", words.find.clear, false) { choose(chosen.copy(by = emptyMap())) }
    page.addView(row, column(14))
    if (on.isNotEmpty()) page.addView(text(count(chosen).let { if (it == 0) w.filter.none else words.find.found(it) }, 14f, soft), column(8))
    chosen
}

/** A button of what a list is chosen by; dark when it is chosen by it. */
internal fun Context.filterPill(s: String, says: String, isOn: Boolean, onTap: () -> Unit) = pill(s, says, onTap).apply {
    isSelected = isOn
    if (isOn) { setTextColor(paper); taps(C.text, 22, null, onTap) }
}

/** Shows one part of a page alone, or all: its name and how many it has [left], after a [dot] of its colour. */
internal fun Context.countButton(name: String, left: Int, on: Boolean, dot: Int? = null, onPick: () -> Unit) = LinearLayout(this).apply {
    gravity = Gravity.CENTER_VERTICAL
    minimumHeight = dp(44)
    setPadding(dp(14), dp(8), dp(14), dp(8))
    isSelected = on
    contentDescription = if (left > 0) "$name, $left" else name
    dot?.let { addView(dot(it), LinearLayout.LayoutParams(dp(10), dp(10)).apply { marginEnd = dp(7) }) }
    addView(text(name, 15f, if (on) paper else C.text), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
    if (left > 0) addView(text("$left", 15f, if (on) paper else soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(7) })
    taps(if (on) C.text else Color.TRANSPARENT, 22, if (on) null else edge, onPick)
}

/** Asks for one of these [answers], each with what it's called. */
internal fun Notebook.pickAnswer(name: String, answers: List<Pair<String, String>>, onPick: (String) -> Unit) = AlertDialog.Builder(context).setTitle(name)
    .setItems(answers.map { it.second }.toTypedArray()) { _, i -> onPick(answers[i].first) }.setNegativeButton(words.cancel, null).create().asPaper()
