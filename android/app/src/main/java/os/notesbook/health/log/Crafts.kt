// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.text.Normalizer
import java.time.LocalDate

/** What a project follows: a web page, a note or a PDF of the vault by its path, or only words. */
sealed interface PatternLink {
    data class Web(val url: String) : PatternLink
    data class At(val path: String) : PatternLink
    data class Words(val text: String) : PatternLink
}

/** A thing made by hand, as its note says. */
data class Craft(
    val path: String,
    /** "now", "paused", "finished", or "other" for a word of the person's own, which is [status]. */
    val state: String, val status: String,
    val craft: String, val tools: String, val materials: String, val forWhom: String,
    val started: LocalDate?, val finished: LocalDate?,
    /** What the row's line says: "12", "12 of 40", or nothing yet. Null when it isn't made in rows. */
    val row: String?, val remember: String,
    /** The other lines of "Where I left off", and the newest one of its Updates. */
    val leftOff: List<String>, val update: Pair<LocalDate, String>?,
    /** The pattern as written, and what it is. */
    val patternSaid: String, val pattern: PatternLink? = null,
    val cover: String? = null,
    /** In how many days it was worked on, as the days say, and the last day anything happened to it. */
    val days: Int = 0, val used: LocalDate = LocalDate.MIN,
) {
    val name get() = path.substringAfterLast('/').dropLast(3)
}

/** A pattern: its note or, without one, its PDF. */
data class CraftPattern(val path: String, val craft: String = "", val difficulty: String = "", val designer: String = "") {
    val name get() = path.substringAfterLast('/').replace(Regex("\\.(md|pdf)$", RegexOption.IGNORE_CASE), "")
}

data class CraftsPage(val projects: List<Craft>, val patterns: List<CraftPattern>)

/**
 * The crafts' page of the notebook on the PC (src/notebookCrafts.ts), and what it changes in a project's note: the row,
 * what to remember and the status. Both are tested on test/fixtures/crafts-page.json.
 */
object Crafts {
    private fun any(s: String) = Regex(s, RegexOption.IGNORE_CASE)
    val PROJECTS = any("^(projects|projec?tos)$")
    val PATTERNS = any("^(patterns|receitas|moldes|padroes|esquemas)$")
    /** How far back the days are read to see when a project was worked on. */
    const val DAYS = 180L

    private fun fold(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase()
    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC).lowercase()
    private fun label(s: String) = fold(s.replace(Regex("""^[\d\s._-]*[^\p{L}\p{N}]*"""), "")).trim()

    /** The divider's folder of this kind among those its files are in. */
    fun folder(divider: String, files: List<String>, kind: Regex): String? =
        files.filter { it.startsWith("$divider/") }.map { it.removePrefix("$divider/") }.filter { '/' in it }.map { it.substringBefore('/') }.distinct()
            .sortedWith { a, b -> ScreenText.natural(a, b) }.find { kind.matches(label(it)) }?.let { "$divider/$it" }

    // --- Where I left off ---------------------------------------------------------------------------------------------------

    private val LEFT_OFF = any("""^#{1,6}\s+(where i left off|onde parei|onde fiquei)\s*$""")
    private val UPDATES = any("""^#{1,6}\s+(updates|atualiza[çc][õo]es)\s*$""")
    private val HEADING = Regex("""^#{1,6}\s""")
    private val UPDATE = Regex("""^\s*[-*]\s+(\d{4}-\d{2}-\d{2})\s*(?:·|-|–|:)\s*(.*?)\s*$""")
    private val ROW = any("""^(\s*(?:[-*+]\s+)?(?:rows?|rounds?|rows?\s*/\s*rounds?|carreiras?|voltas?|carreiras?\s*/\s*voltas?)\s*:)(.*)$""")
    private val REMEMBER = any("""^(\s*(?:[-*+]\s+)?(?:remember|to remember|lembrar|a lembrar|lembra-te|n[ãa]o esquecer)\s*:)(.*)$""")
    private val IN_ROWS = any("croch|knit|tric|malha|tunisian|weav|tecel|loom")
    private val ASIDE = Regex("%%.*?%%")
    private const val LINES = 3

    /** The first lines of "Where I left off", without their signs. */
    fun leftOff(text: String): List<String> = under(text, LEFT_OFF).map { it.replace(ASIDE, "").replace(Regex("""^\s*(?:[-*+]|\d+\.)\s+(?:\[.\]\s+)?"""), "").trim() }
        .filter { it.isNotEmpty() && !it.endsWith(":") }.take(LINES).map(DayNote::plain).filter(String::isNotEmpty)

    /** The newest line of the Updates. */
    fun update(text: String): Pair<LocalDate, String>? = under(text, UPDATES).mapNotNull { UPDATE.find(it.replace(ASIDE, ""))?.destructured }
        .mapNotNull { (day, what) -> date(day)?.takeIf { what.isNotEmpty() }?.let { it to DayNote.plain(what) } }.maxByOrNull { it.first }

    private fun at(lines: List<String>, heading: Regex): IntRange? {
        val at = lines.indexOfFirst { heading.matches(it.trim()) }
        if (at < 0) return null
        return at + 1 until ((at + 1 until lines.size).firstOrNull { HEADING.containsMatchIn(lines[it]) } ?: lines.size)
    }

    private fun lines(text: String) = text.split(Regex("\r?\n"))
    private fun under(text: String, heading: Regex) = lines(text).let { all -> at(all, heading)?.map { all[it] } }.orEmpty()

    /** The row on another one, as its line will say it: "12 of 40" goes on being of 40. */
    fun stepped(now: String, by: Int): String {
        val n = Regex("\\d+").find(now)
        val next = maxOf(0L, (n?.value?.toLongOrNull() ?: 0) + by).toString()
        return if (n != null) now.replaceRange(n.range, next) else next + if (now.isEmpty()) "" else " $now"
    }

    private fun with(text: String, line: Regex, name: String, pt: Boolean, value: (String) -> String): String {
        val lines = lines(text).toMutableList()
        var its = at(lines, LEFT_OFF)
        if (its == null) {
            // Before the first part of the note, or at its end.
            val front = if (lines[0] == "---") lines.drop(1).indexOf("---") + 2 else 0
            val first = lines.indices.firstOrNull { it >= front && Regex("""^##+\s""").containsMatchIn(lines[it]) }
            val heading = listOf(if (pt) "## Onde parei" else "## Where I left off", "")
            if (first == null) {
                while (lines.size > front && lines.last().isBlank()) lines.removeAt(lines.lastIndex)
                lines += listOf("") + heading
            } else lines.addAll(first, heading)
            its = at(lines, LEFT_OFF)!!
        }
        val i = its.firstOrNull { line.matches(lines[it]) }
        if (i != null) {
            val (before, now) = line.find(lines[i])!!.destructured
            lines[i] = "$before ${value(now.trim())}"
        } else {
            // The row goes first, and what to remember after it.
            val row = its.firstOrNull { ROW.matches(lines[it]) }
            lines.add(if (line === REMEMBER && row != null) row + 1 else its.first, "$name: ${value("")}")
        }
        return lines.joinToString(if ("\r\n" in text) "\r\n" else "\n")
    }

    private fun clean(s: String, most: Int) = s.replace(Regex("\\s+"), " ").trim().take(most)
    fun withStep(text: String, by: Int, pt: Boolean) = with(text, ROW, if (pt) "Carreira" else "Row", pt) { stepped(it, by) }
    fun withRow(text: String, row: String, pt: Boolean) = with(text, ROW, if (pt) "Carreira" else "Row", pt) { clean(row, 60) }
    fun withRemember(text: String, remember: String, pt: Boolean) = with(text, REMEMBER, if (pt) "Lembrar" else "Remember", pt) { clean(remember, 300) }

    /** With what was done today at the top of its Updates; as it was, when nothing is said. */
    fun withUpdate(text: String, said: String, today: LocalDate, pt: Boolean): String {
        val what = clean(said, 500).ifEmpty { return text }
        val eol = if ("\r\n" in text) "\r\n" else "\n"
        val lines = lines(text).toMutableList()
        val its = at(lines, UPDATES) ?: return text.trimEnd('\r', '\n') + "$eol$eol## ${if (pt) "Atualizações" else "Updates"}$eol- $today · $what$eol"
        // After the template's hint, right under the heading.
        lines.add(its.firstOrNull { !HINT.matches(lines[it]) } ?: (its.last + 1), "- $today · $what")
        return lines.joinToString(eol)
    }
    private val HINT = Regex("^\\s*%%.*%%\\s*$")

    private val PHOTOS = any("""^#{1,6}\s+(photos?|fotos?|fotografias?)\s*$""")

    /** With a photo at the end of its Photos. */
    fun withPhoto(text: String, image: String, pt: Boolean): String {
        val eol = if ("\r\n" in text) "\r\n" else "\n"
        val lines = lines(text).toMutableList()
        val its = at(lines, PHOTOS) ?: return text.trimEnd('\r', '\n') + "$eol$eol## ${if (pt) "Fotografias" else "Photos"}$eol![[$image]]$eol"
        var end = its.last + 1
        while (end > its.first && lines[end - 1].isBlank()) end--
        lines.add(end, "![[$image]]")
        return lines.joinToString(eol)
    }

    /** In another state: its status in the vault's language, and the day it finished, which goes when it goes on again. */
    fun withState(text: String, state: String, today: LocalDate, pt: Boolean): String {
        if (DayNote.property(text, "status").isNullOrEmpty()) throw Refused(Refusal.NOTE_CHANGED)
        val status = when (state) {
            "now" -> if (pt) "em curso" else "in progress"
            "paused" -> if (pt) "em pausa" else "paused"
            "finished" -> if (pt) "acabado" else "finished"
            else -> error(state)
        }
        val finished = if (state == "finished") mapOf("finished" to "$today") else if (DayNote.property(text, "finished") != null) mapOf("finished" to "") else emptyMap()
        return DayNote.withProperties(text, mapOf("status" to status) + finished)
    }

    // --- The page -------------------------------------------------------------------------------------------------------------

    private val STATES = mapOf(
        "now" to any("^(in[ -]?progress|em curso)$"), "paused" to any("^(paused|on hold|em pausa|pausad[oa])$"),
        "finished" to any("^(finished|done|acabad[oa]|terminad[oa]|conclu[ií]d[oa])$"),
    )
    private val LINK = Regex("""\[\[(?:[^\]|]*\|)?([^\]]+)\]\]""")
    private fun said(text: String, key: String) = DayNote.property(text, key)?.trim().orEmpty()
    /** A property's words: a link's own ones, and nothing for a tick. */
    private fun words(text: String, key: String) = LINK.replace(said(text, key), "$1").takeUnless { any("^(true|false)$").matches(it) }.orEmpty()
    /** What a status means: null for a word of the person's own. */
    fun stateOf(status: String) = STATES.entries.find { it.value.matches(status) }?.key
    fun date(s: String) = runCatching { LocalDate.parse(s.take(10)) }.getOrNull()

    /** A project from its note; null for a note without a status. What the days and the other files say comes after ([known]). */
    fun project(path: String, text: String, coverKey: String?): Craft? {
        val status = said(text, "status")
        if (status.isEmpty()) return null
        val own = under(text, LEFT_OFF)
        fun line(l: Regex) = own.firstNotNullOfOrNull { l.find(it) }?.groupValues?.get(2)?.replace(ASIDE, "")?.trim()
        return Craft(
            path, stateOf(status) ?: "other", status,
            words(text, "craft"), words(text, "tools"), words(text, "materials"), words(text, "for"), date(said(text, "started")), date(said(text, "finished")),
            line(ROW) ?: "".takeIf { IN_ROWS.containsMatchIn(said(text, "craft")) }, line(REMEMBER).orEmpty(),
            leftOff(text).filter { !ROW.matches(it) && !REMEMBER.matches(it) }, update(text),
            said(text, "pattern"), cover = coverKey?.let { said(text, it) }?.takeIf(String::isNotEmpty) ?: Shelf.firstImage(text),
        )
    }

    /** What the pattern written in a note is, among the vault's [files]. */
    fun pattern(said: String, files: List<String>): PatternLink? {
        if (said.isEmpty()) return null
        any("""^(?:\[[^\]]*\]\((https?://\S+)\)|(https?://\S+))$""").find(said)?.let { return PatternLink.Web(it.groupValues[1].ifEmpty { it.groupValues[2] }) }
        val target = Regex("""^\[\[([^\]|#^]+)""").find(said)?.groupValues?.get(1)?.trim()?.replace('\\', '/')?.let(::nfc)
        if (target != null) {
            val named = if (target.endsWith(".pdf") || target.endsWith(".md")) target else "$target.md"
            (files.find { nfc(it) == named } ?: files.find { nfc(it).substringAfterLast('/') == named.substringAfterLast('/') })?.let { return PatternLink.At(it) }
        }
        return LINK.replace(said, "$1").takeIf(String::isNotEmpty)?.let(PatternLink::Words)
    }

    /**
     * How a project's note names the pattern at [path], one of the vault's [files]: by its name, or by its whole path
     * when another has the same, or the project itself will ([title]). Null when it has signs a link can't have.
     */
    fun patternLink(path: String, files: List<String>, title: String): String? {
        if (path.any { it in "[]|#^\"\\" }) return null
        val alone = files.count { nfc(it.substringAfterLast('/')) == nfc(path.substringAfterLast('/')) } < 2 && nfc("$title.md") != nfc(path.substringAfterLast('/'))
        val name = if (alone) path.substringAfterLast('/') else path
        return "[[${if (name.endsWith(".md", ignoreCase = true)) name.dropLast(3) else name}]]"
    }

    /** A project's [make] that starts from a pattern, with the craft and whom it's for when they were written. */
    fun from(make: Make, link: String, craft: String, forWhom: String): Make = make.copy(
        set = make.set + listOf("craft" to craft, "pattern" to link, "for" to forWhom).filter { it.second.isNotEmpty() }
            .associate { (k, v) -> k to if (k == "pattern") "\"$v\"" else DayNote.yaml(v) },
    )

    /** Whether a day's item is this note: by its name or, when it says a folder, by its whole path. */
    fun names(item: String, path: String): Boolean {
        val said = nfc((Regex("""^\[\[([^\]|#^]+)""").find(item.trim())?.groupValues?.get(1) ?: item).trim().replace('\\', '/')).removeSuffix(".md")
        val own = nfc(path).removeSuffix(".md")
        return said == own || said == own.substringAfterLast('/')
    }

    /** With what the days say (`made`: each day and what was worked on in it), the vault's files, and the day the note last changed. */
    fun known(c: Craft, made: List<Pair<LocalDate, List<String>>>, files: List<String>, changed: LocalDate): Craft {
        val days = made.filter { (_, items) -> items.any { names(it, c.path) } }.map { it.first }
        return c.copy(pattern = pattern(c.patternSaid, files), days = days.size, used = listOfNotNull(days.maxOrNull(), c.update?.first, changed).max())
    }

    /** The last to move first; a finished one, by the day it finished. `changed`: when each note last changed, by path. */
    fun sorted(all: List<Craft>, changed: Map<String, Long>): List<Craft> = all.sortedWith(
        compareByDescending<Craft> { (if (it.state == "finished") it.finished else null) ?: it.used }.thenByDescending { changed[it.path] ?: 0 }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) },
    )

    fun patternNote(path: String, text: String) = CraftPattern(path, words(text, "craft"), words(text, "difficulty"), words(text, "designer"))

    /** The patterns' notes, and the PDFs that none of them speaks of (`text`: all they say). */
    fun patterns(notes: List<CraftPattern>, text: String, pdfs: List<String>): List<CraftPattern> {
        val told = fold(text)
        return (notes + pdfs.filter { fold(it.substringAfterLast('/')) !in told }.map { CraftPattern(it) }).sortedWith { a, b -> ScreenText.natural(a.name, b.name) }
    }
}
