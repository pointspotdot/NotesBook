// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import java.time.LocalDate
import kotlinx.coroutines.launch
import os.notesbook.health.log.AboutPerson
import os.notesbook.health.log.LinksHere
import os.notesbook.health.log.Look
import os.notesbook.health.log.Rich

/** What the vault says of the note being read. Every note is looked through for it, so the note doesn't wait: it is put on its page later. */
internal class AboutNote(notebook: Notebook) : NotebookPage(notebook) {
    private var daysDrawn: Pair<String, List<LocalDate>?>? = null
    private var aboutPerson: Pair<String, AboutPerson?>? = null
    private var linksHere: Pair<String, List<Pair<LinksHere.From, LocalDate?>>>? = null
    private var linked: Pair<Pair<String, List<String>>, List<String>>? = null

    /** The days its rune or its card was drawn, or its recipe was cooked; null when it is none of them, or not known yet. */
    fun days(r: Reading) = daysDrawn?.takeIf { it.first == r.path }?.second

    /** Of a person's note: the days together, what is to do with them, and the notes that speak of them. */
    fun person(r: Reading) = aboutPerson?.takeIf { it.first == r.path }?.second

    /** The notes it links to. */
    fun links(r: Reading) = linked?.takeIf { it.first == r.path to linksOf(r) }?.second

    /** The notes that link to it, each with its day when it's a day's. */
    fun here(r: Reading) = linksHere?.takeIf { it.first == r.path }?.second

    fun find(r: Reading) { findDrawn(r); findLinked(r); findPerson(r); findLinksHere(r) }

    /** The days a rune or a card was drawn, or a recipe cooked: every day is read for it, so its note doesn't wait. */
    private fun findDrawn(r: Reading) {
        if (r.divider.spirit == null && r.recipe == null) return
        scope.launch {
            val days = inVault { if (r.recipe != null) it.cookedDays(r.path) else it.drawnDays(r.path, r.divider, LocalDate.now()) }?.getOrNull()
            if (daysDrawn == r.path to days) return@launch
            daysDrawn = r.path to days
            if (shown === r) redraw(r)
        }
    }

    /** The days together and the notes that speak of a person: every note is read for it, so theirs doesn't wait. */
    private fun findPerson(r: Reading) {
        if (r.divider.kind != "people" || r.parts == null) return
        scope.launch {
            val about = inVault { it.person(r.path, r.divider.folder, LocalDate.now()) }?.getOrNull()
            if (aboutPerson == r.path to about) return@launch
            aboutPerson = r.path to about
            if (shown === r) redraw(r)
        }
    }

    /** Every note is read for it too. */
    private fun findLinksHere(r: Reading) {
        if (r.parts == null || r.week != null) return
        scope.launch {
            val all = inVault { vault -> vault.linksHere(r.path).map { it to vault.dayOf(it.note) } }?.getOrNull() ?: return@launch
            if (linksHere == r.path to all) return@launch
            linksHere = r.path to all
            if (shown === r) redraw(r)
        }
    }

    private fun linksOf(r: Reading): List<String> = (r.facts.flatMap { it.second.marks } + r.parts.orEmpty().flatMap { p -> p.marks.values.flatten() + p.tables.values.flatMap { it.marks } })
        .filter { it.look == Look.LINK && !Rich.isWeb(it.link) }.map { it.link }.distinct()

    /** The notes it links to that are here, for the list at its end: every folder is looked through, so the note doesn't wait. */
    private fun findLinked(r: Reading) {
        val key = r.path to linksOf(r)
        if (key.second.isEmpty() || linked?.first == key) return
        scope.launch {
            val all = inVault { it.linked(r.path, key.second) }?.getOrNull() ?: return@launch
            linked = key to all.filterNotNull().distinct().filter { it != r.path }
            if (shown === r && linked?.second?.isNotEmpty() == true) redraw(r)
        }
    }
}
