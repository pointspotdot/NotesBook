// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText

/** [kind]: "head", "item", "todo", "done" or "quote"; none for plain words. */
data class SheetLine(val text: String, val kind: String?)

/** How a note begins. [cut]: it goes on. */
data class Sheet(val path: String, val lines: List<SheetLine>, val cut: Boolean, /** A note about the others, such as how they're kept. */ val guide: Boolean, /** All it says, to look in. */ val words: String) {
    val name get() = Games.name(path)
}

/** The sheets of a folder, and its encrypted notes: only their files' names, never read. */
data class SheetGroup(val name: String, val sheets: List<Sheet>, val locked: List<String> = emptyList())

/** [guides] and [locked] are only on the page to look things up in. */
data class SheetsPage(val groups: List<SheetGroup>, val guides: List<String> = emptyList(), /** How many there are, found or not. */ val all: Int = 0, val looks: Boolean = false)

/**
 * How each note begins: the loose sheets and the short notes to look things up in, of the notebook on the PC
 * (sheetLines in src/notebook.ts, and src/notebookMisc.ts). Both are tested on test/fixtures/sheets-page.json.
 */
object Sheets {
    private const val LINES = 9
    private const val LETTERS = 320
    private val PROPERTIES = Regex("^---\n[\\s\\S]*?\n---[ \t]*(?:\n|$)")
    private val NOT_MINE = listOf(
        Regex("^%% vault-sync:start (.+?) %%[\\s\\S]*?^%% vault-sync:end \\1 %%[ \t]*$", RegexOption.MULTILINE),
        Regex("^(```|~~~)[\\s\\S]*?^\\1[ \t]*$", RegexOption.MULTILINE),
        Regex("%%[\\s\\S]*?%%"),
    )
    private val SKIPPED = Regex("""^\s*([-*_])(\s*\1){2,}\s*$|^\s*\||^\s*<|^\s*!\[""")
    private val LINE = Regex("""^\s*(?:(#{1,6})\s+|(>)\s?(?:\[![^\]]*\][+-]?)?\s*|((?:[-*+]|\d+[.)])\s+)(?:\[(.)\]\s+)?)?(.*)$""")
    private val LOCKED = Regex("\\.(mdenc|encrypted)$", RegexOption.IGNORE_CASE)
    private val GUIDE = Regex("^(guide|guia)$", RegexOption.IGNORE_CASE)

    /** What a person wrote in a note: without the properties, the PC's sections, code and comments. */
    private fun own(text: String): String {
        val all = text.replace("\r\n", "\n").replace('\r', '\n')
        val start = PROPERTIES.find(all)?.takeIf { it.range.first == 0 }?.let { it.range.last + 1 } ?: 0
        return NOT_MINE.fold(all.substring(start)) { t, r -> r.replace(t, "") }
    }

    /** How a note begins, line by line, and whether it goes on. Its own title said again doesn't count. */
    fun lines(text: String, name: String): Pair<List<SheetLine>, Boolean> {
        val out = mutableListOf<SheetLine>()
        var left = LETTERS
        for (raw in own(text).split("\n")) {
            if (SKIPPED.containsMatchIn(raw)) continue
            val (hashes, quote, item, box, words) = (LINE.find(raw) ?: continue).destructured
            val said = DayNote.plain(words)
            if (said.isEmpty() || hashes.isNotEmpty() && out.isEmpty() && HealthNotes.fold(said) == HealthNotes.fold(name)) continue
            if (out.size == LINES || left <= 0) return out to true
            val letters = said.codePointCount(0, said.length)
            val kind = when {
                hashes.isNotEmpty() -> "head"
                quote.isNotEmpty() -> "quote"
                box.isNotEmpty() -> if (box == " ") "todo" else "done"
                item.isNotEmpty() -> "item"
                else -> null
            }
            out += SheetLine(if (letters > left) said.substring(0, said.offsetByCodePoints(0, left)).trimEnd() + "…" else said, kind)
            left -= letters
        }
        return out to (left < 0)
    }

    fun read(path: String, text: String): Sheet {
        val (lines, cut) = lines(text, Games.name(path))
        return Sheet(path, lines, cut, GUIDE.matches(DayNote.property(text, "type")?.trim().orEmpty()), HealthNotes.fold("${Games.name(path)}\n${DayNote.plain(own(text))}"))
    }

    fun locked(path: String) = LOCKED.containsMatchIn(path)
    fun lockedName(path: String) = path.substringAfterLast('/').replace(LOCKED, "")

    private fun folder(path: String, divider: String) = path.substringBeforeLast('/', "").removePrefix(divider).trim('/').split('/').filter(String::isNotEmpty).joinToString(" / ") { Games.label(it) }
    private val byName = Comparator<String> { a, b -> ScreenText.natural(a, b) }

    /** By folder, the last changed first. */
    fun loose(divider: String, sheets: List<Sheet>, changed: Map<String, Long>): SheetsPage = SheetsPage(
        sheets.groupBy { folder(it.path, divider) }.toList().sortedWith(compareBy(byName) { it.first })
            .map { (name, some) -> SheetGroup(name, some.sortedWith(compareByDescending<Sheet> { changed[it.path] ?: 0 }.thenBy(byName) { it.name })) },
        all = sheets.size,
    )

    /** By folder and by name, with the encrypted ones. */
    fun toLookIn(divider: String, sheets: List<Sheet>, locked: List<String>, changed: Map<String, Long>): SheetsPage {
        val (guides, kept) = sheets.partition { it.guide }
        val groups = (kept.map { folder(it.path, divider) } + locked.map { folder(it, divider) }).distinct().sortedWith(byName).map { name ->
            SheetGroup(name, kept.filter { folder(it.path, divider) == name }.sortedWith(compareBy(byName) { Games.label(it.name) }), locked.filter { folder(it, divider) == name }.sortedWith(compareBy(byName) { lockedName(it) }))
        }
        return SheetsPage(groups, guides.map { it.path }.sortedWith(compareByDescending<String> { changed[it] ?: 0 }.thenBy(byName) { Games.name(it) }), kept.size + locked.size, looks = true)
    }

    /** The ones that say every word of [query], in the name or in the text, whatever their accents. */
    fun found(page: SheetsPage, query: String): List<SheetGroup> {
        val asked = query.trim().split(Regex("\\s+")).filter(String::isNotEmpty).map(HealthNotes::fold)
        if (asked.isEmpty()) return page.groups
        return page.groups.map { g -> g.copy(sheets = g.sheets.filter { s -> asked.all { it in s.words } }, locked = g.locked.filter { l -> HealthNotes.fold(lockedName(l)).let { n -> asked.all { it in n } } }) }
            .filter { it.sheets.isNotEmpty() || it.locked.isNotEmpty() }
    }
}
