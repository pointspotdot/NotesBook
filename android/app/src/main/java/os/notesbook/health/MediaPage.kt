// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.net.Uri
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import androidx.core.widget.doAfterTextChanged
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.Chosen
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Facts
import os.notesbook.health.log.FieldKind
import os.notesbook.health.log.FilterField
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.Shelf
import os.notesbook.health.log.Title

/**
 * The titles, in tabs as on the PC: the ones used lately, and each kind by shelf, where what's finished or dropped
 * starts folded. What is looked for on the first tab is found in all of them, and on a kind's only there.
 */
internal class MediaPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(d: Divider, titles: List<Title>, pictures: Map<String, Uri>) {
        val kinds = Shelf.KINDS.filter { k -> titles.any { it.kind == k } }
        if (kinds.isEmpty()) return
        val only = onlyKind?.takeIf { it in kinds }
        tabs(listOf(null to words.tabs.recent) + kinds.map { it to words.titles.getValue(it) }, only) { onlyKind = it; shown?.let(::redraw) }
        val rated = titles.filter { it.rating != null }
        val facts = Facts(if (rated.size > 1) listOf(FilterField(words.seen.rating, FieldKind.STARS)) else emptyList(), rated.associate { it.path to mapOf(words.seen.rating to "${it.rating}") })
        val find = field().apply {
            hint = only?.let { words.tabs.findIn(words.titles.getValue(it)) } ?: words.tabs.find
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setText(lookFor)
            setSelection(lookFor.length)
        }
        val chosen = oneLine(d, facts, find)
        val inside = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun draw() = within(inside) {
            if (lookFor.isNotBlank() || NoteFilters.on(facts, chosen).isNotEmpty()) found(d, titles, only, kinds, facts, chosen, pictures)
            else if (only != null) shelves(d, titles.filter { it.kind == only }, facts, chosen, pictures)
            else lately(d, titles, facts, chosen, pictures)
        }
        find.doAfterTextChanged { if (lookFor != it.toString()) { lookFor = it.toString(); draw() } }
        draw()
        page.addView(inside, column())
    }

    private fun left(some: List<Title>, facts: Facts, chosen: Chosen) = NoteFilters.left(Shelf.found(some, lookFor), facts, chosen, { it.path }, { it.name })

    private fun part(d: Divider, key: String, name: String, some: List<Title>, pictures: Map<String, Uri>, says: ((Title) -> String?)? = null) {
        if (some.isEmpty()) return
        heading(name)
        covers(pictures, key, some, folder = d.folder, says = says) { openToRead(d, it) }
    }

    /** What is found, and how many: by shelf on the tab of [only] one kind, by kind on the first. */
    private fun found(d: Divider, titles: List<Title>, only: String?, kinds: List<String>, facts: Facts, chosen: Chosen, pictures: Map<String, Uri>) {
        fun on(shelf: String, kind: String) = Shelf.sorted(shelf, titles.filter { it.shelf == shelf && it.kind == kind })
        val parts = if (only != null) Shelf.SHELVES.map { s -> Triple("found-$s", words.shelves.getValue(s), left(on(s, only), facts, chosen)) }
        else kinds.map { k -> Triple("found-$k", words.titles.getValue(k), left(Shelf.SHELVES.flatMap { on(it, k) }, facts, chosen)) }
        val count = parts.sumOf { it.third.size }
        val said = text("", 14f, soft).apply { ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE) }
        page.addView(said, column(8))
        for ((key, name, some) in parts) part(d, key, name, some, pictures)
        // Once it's on the page: a screen reader says what changes there.
        said.text = if (count == 0) words.fields.filter.none else words.find.found(count)
    }

    /** The titles of one kind, by shelf. */
    private fun shelves(d: Divider, titles: List<Title>, facts: Facts, chosen: Chosen, pictures: Map<String, Uri>) {
        for (s in Shelf.SHELVES) {
            val all = left(Shelf.sorted(s, titles.filter { it.shelf == s }), facts, chosen)
            if (all.isNotEmpty() && folding("shelf-$s", words.shelves.getValue(s), all.size, folds = s == "done" || s == "dropped")) covers(pictures, "shelf-$s", all, folder = d.folder) { openToRead(d, it) }
        }
    }

    private fun lately(d: Divider, titles: List<Title>, facts: Facts, chosen: Chosen, pictures: Map<String, Uri>) {
        val all = left(Shelf.lately(titles), facts, chosen)
        if (all.isEmpty()) quiet(words.tabs.none) else part(d, "recent", words.tabs.lastDays, all, pictures) { words.usedOn(it) }
    }

    /** The search, the stars and the order on one line, however narrow the phone is. What is chosen is given back. */
    private fun oneLine(d: Divider, facts: Facts, find: EditText): Chosen {
        val chosen = prefs.chosenIn(d.folder)
        val w = words.fields.filter
        fun choose(c: Chosen) { prefs.choose(d.folder, c); shown?.let(::redraw) }
        val line = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        line.addView(find, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        fun add(s: String, says: String, isOn: Boolean, onTap: () -> Unit) = line.addView(filterPill(s, says, isOn, onTap), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
        for (f in facts.fields) {
            val now = chosen.by[f.name]?.takeIf { it in f.asks }
            add("★ ${now?.let { if (it == "5") it else "$it+" } ?: "▾"}", "${f.name}: ${now?.let { w.stars(it.toInt()) } ?: w.any}", now != null) {
                pickAnswer(f.name, listOf("" to w.any) + f.asks.map { it to w.stars(it.toInt()) }) { a -> choose(chosen.copy(by = if (a.isEmpty()) chosen.by - f.name else chosen.by + (f.name to a))) }
            }
        }
        val orders = listOf("" to w.shelf, "name" to w.byName) + facts.fields.map { "by:${it.name}" to w.by(it.name, true) }
        val order = orders.find { it.first == chosen.sort } ?: orders[0]
        add("↕", "${w.order}: ${order.second}", order != orders[0]) { pickAnswer(w.order, orders) { choose(chosen.copy(sort = it)) } }
        page.addView(line, column(12))
        return chosen
    }
}

/** The day a title was last used, and whether it was finished then. */
internal fun Words.usedOn(t: Title, now: LocalDate = LocalDate.now()): String? = t.used?.let { d ->
    val done = t.shelf == "done" && t.day == d
    val day = when (d) {
        now -> today
        now.minusDays(1) -> tabs.yesterday
        // A long day's name doesn't fit beside "Finished" under a cover.
        else -> d.format(DateTimeFormatter.ofPattern(if (done) "EEE" else "EEEE", locale))
    }
    if (done) tabs.finished(day) else capital(day)
}
