// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** Where a rune or a card goes among its deck's: [group] as written, [suit] for a tarot card. */
data class DeckPlace(val note: String, val group: String, val suit: String?)
/** A folder things are drawn from, its notes in their order. [habit]: the day's property that has the one drawn. */
data class DeckFolder(val folder: String, val name: String, val kind: String, val habit: String?, val notes: List<DeckPlace>)

/** What the draws' page needs of the PC, which knows the decks and their order (src/notebookSpirit.ts). [keys]: the days' properties, each with its habit's. */
data class SpiritFolders(val decks: List<DeckFolder>, val keys: List<Pair<String, String>>, val wheel: String?, val practices: String?, val study: String?,
    /** What is celebrated, for the notes that don't say it. */ val about: Map<String, String> = emptyMap()) {
    companion object {
        fun of(said: Any?, inside: (String) -> Boolean): SpiritFolders? {
            val s = said as? Map<*, *> ?: return null
            fun path(m: Map<*, *>, key: String) = (m[key] as? String)?.takeIf(inside)
            fun maps(m: Map<*, *>, key: String) = (m[key] as? List<*>).orEmpty().mapNotNull { it as? Map<*, *> }
            return SpiritFolders(
                maps(s, "decks").mapNotNull { d ->
                    DeckFolder(
                        path(d, "folder") ?: return@mapNotNull null, d["name"] as? String ?: return@mapNotNull null, d["kind"] as? String ?: "other", d["habit"] as? String,
                        maps(d, "notes").mapNotNull { n -> path(n, "note")?.let { DeckPlace(it, n["group"] as? String ?: "", n["suit"] as? String) } },
                    )
                },
                (s["keys"] as? List<*>).orEmpty().mapNotNull { k -> (k as? List<*>)?.filterIsInstance<String>()?.takeIf { it.size == 2 }?.let { it[0] to it[1] } },
                path(s, "wheel"), path(s, "practices"), path(s, "study"),
                (s["about"] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> if (k is String && v is String && inside(k)) k to v else null }.toMap(),
            )
        }
    }
}

/** What a note of the section says, for any part of the page. */
data class SpiritNote(
    val path: String, val guide: Boolean, val sign: String, val cover: String?, /** When a sabbat is, as written. */ val whenSaid: String, val celebrated: String?,
    val date: LocalDate?, val type: String, val moon: String, /** What's being studied; null without the line for it. */ val studying: String?,
    /** The note's first paragraph. */ val about: String = "",
)

/** A rune or a card, and on how many days it was drawn. */
data class DrawnThing(val path: String, val name: String, val sign: String, val group: String, val suit: String?, val days: Int) {
    /** Its sign or its first letter; an emoji whole. */
    val face get() = sign.ifEmpty { name.replace(Regex("""^\d+\W+"""), "").ifEmpty { name }.let { it.substring(0, it.offsetByCodePoints(0, minOf(1, it.length))) } }
}
data class DrawnDay(val date: LocalDate, val note: String)
data class Deck(val folder: String, val name: String, val kind: String, val all: List<DrawnThing>, val lately: List<DrawnDay>, val habit: String?) {
    /** With all of them there, there is nothing to add. */
    val whole get() = all.size >= (mapOf("runes" to 24, "tarot" to 78)[kind] ?: Int.MAX_VALUE)
}
/** [year]: the one a celebration written today is most likely of. */
data class Sabbat(val path: String, val name: String, val next: LocalDate?, val around: Boolean, val year: Int, val said: String, val last: String?, /** What is celebrated. */ val about: String)
data class Practice(val path: String, val name: String, val date: LocalDate?, val type: String, val moon: String, val about: String)
data class SpiritPage(val decks: List<Deck>, val wheel: List<Sabbat>?, val practices: List<Practice>?, /** The last changed first. */ val study: List<String>?, /** The note with the line, and what it says. */ val studying: Pair<String, String>?) {
    /** The notes that have a place of their own on the page. */
    val placed get() = decks.flatMap { d -> d.all.map { it.path } } + wheel.orEmpty().map { it.path } + practices.orEmpty().map { it.path } + study.orEmpty()

    /** The sabbat most likely being written about: the one that has just been, or is about to be. */
    fun near(today: LocalDate): Sabbat? = wheel.orEmpty().minByOrNull { s -> s.next?.let { ChronoUnit.DAYS.between(today, it) }?.let { minOf(it, 365 - it) } ?: 999 }
}

/**
 * The page of the runes and cards, the wheel of the year, the practices and the study, as on the PC
 * (src/notebookSpirit.ts): it only counts and orders. Both are tested on test/fixtures/spirit-page.json.
 */
object Spirit {
    private val SIGNS = listOf("rune", "runa", "sign", "symbol", "simbolo", "símbolo")
    private val MOONS = listOf("moon_phase", "moon", "fase_da_lua", "lua")
    private val CELEBRATIONS = Regex("^(celebrations?|celebracao|celebracoes)$")
    private val STUDYING = Regex("""^(\s*[-*+]\s+(?:Studying|Estudo agora|A estudar)\s*:)[ \t]*(.*)$""", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE))
    private val READINGS = Regex("^(readings?|spreads?|tiragens|tiragem|leituras?)$")
    private val AROUND = Regex("around|about|cerca|volta de|solst|equin|~", RegexOption.IGNORE_CASE)
    private val A_DAY = Regex("""\d{1,2}(?:[/.-]\d{1,2}|(?: de)? \p{L}{3,})""")

    fun read(path: String, text: String, dateKey: String?, coverKey: String?): SpiritNote {
        fun said(keys: List<String>) = keys.firstNotNullOfOrNull { k -> DayNote.property(text, k)?.trim()?.takeIf(String::isNotEmpty) }.orEmpty()
        val part = HealthNotes.part(text, CELEBRATIONS)
        val seen = HealthNotes.lines(HealthNotes.withoutAsides(text))
        val sign = said(SIGNS)
        return SpiritNote(
            path, Regex("^(guide|guia)$", RegexOption.IGNORE_CASE).matches(said(listOf("type"))), sign.substring(0, sign.offsetByCodePoints(0, minOf(4, sign.codePointCount(0, sign.length)))),
            coverKey?.let { said(listOf(it)) }?.ifEmpty { null } ?: Shelf.firstImage(text), said(listOf("when", "quando")),
            part?.let { p -> seen.subList(p.from, p.to).firstNotNullOfOrNull { Regex("""^###\s+(\d{4}.*)$""").find(it) } }?.let { DayNote.plain(it.groupValues[1]) },
            Regex("""\d{4}-\d{2}-\d{2}""").find(Games.name(path))?.value?.let(Crafts::date) ?: Crafts.date(dateKey?.let { said(listOf(it)) }.orEmpty().take(10)),
            said(listOf("type")), said(MOONS), STUDYING.find(HealthNotes.withoutAsides(text).replace("\r\n", "\n"))?.let { it.groupValues[2].trim() },
            HealthNotes.about(text),
        )
    }

    /** What a day says was drawn: each link's note, as a key, with its habit. */
    fun drawn(text: String, keys: List<Pair<String, String>>): List<Pair<String, String>> = keys.mapNotNull { (key, habit) ->
        Regex("""^\[\[([^\]|#^]+)""").find(DayNote.property(text, key).orEmpty().trim())?.let { key(it.groupValues[1]) to habit }
    }
    private fun key(path: String) = java.text.Normalizer.normalize(path.trim().replace('\\', '/').replace(Regex("\\.md$", RegexOption.IGNORE_CASE), ""), java.text.Normalizer.Form.NFC).lowercase()

    /** The days each of these notes was drawn, the newest first, with the habit: [days] as [drawn] says them. */
    private fun draws(notes: List<String>, days: List<Pair<LocalDate, List<Pair<String, String>>>>, today: LocalDate): List<Triple<LocalDate, String, String>> {
        val known = notes.flatMap { listOf(key(it).substringAfterLast('/') to it, key(it) to it) }.toMap()
        return days.filter { it.first <= today }.sortedByDescending { it.first }.flatMap { (date, said) ->
            said.mapNotNull { (target, habit) -> (known[target] ?: known[target.substringAfterLast('/')])?.let { Triple(date, it, habit) } }.distinctBy { it.second }
        }
    }

    private fun reading(path: String, folder: String) = path.removePrefix("$folder/").split('/').dropLast(1).any { READINGS.matches(HealthNotes.label(it)) }
    /** A deck's notes, those the PC hasn't seen yet too. */
    private fun ofDeck(paths: List<String>, d: DeckFolder) = paths.filter { it.startsWith("${d.folder}/") && !reading(it, d.folder) }

    /** The days a rune's note, or a card's, was drawn; null for any other, and for one of a deck that can be a game's until it is. */
    fun drawnDays(path: String, paths: List<String>, f: SpiritFolders, days: List<Pair<LocalDate, List<Pair<String, String>>>>, today: LocalDate): List<LocalDate>? {
        val deck = f.decks.find { path in ofDeck(listOf(path), it) } ?: return null
        return draws(ofDeck(paths, deck), days, today).filter { it.second == path }.map { it.first }.takeIf { it.isNotEmpty() || deck.kind == "runes" || deck.kind == "tarot" }
    }

    fun page(divider: String, notes: List<SpiritNote>, changed: Map<String, Long>, f: SpiritFolders, days: List<Pair<LocalDate, List<Pair<String, String>>>>, today: LocalDate): SpiritPage {
        val own = notes.filter { !it.guide }
        val by = own.associateBy { it.path }
        val decks = f.decks.map { d -> d to ofDeck(own.map { it.path }, d) }
        val drawn = draws(decks.flatMap { it.second }, days, today)
        fun inside(folder: String) = own.filter { it.path.startsWith("$folder/") }
        val last = compareByDescending<String> { changed[it] ?: 0 }.thenComparator { a, b -> ScreenText.natural(Games.name(a), Games.name(b)) }
        return SpiritPage(
            decks.map { (d, paths) ->
                val places = d.notes.withIndex().associate { it.value.note to it }
                val its = drawn.filter { it.second in paths.toSet() }
                Deck(
                    d.folder, d.name, d.kind,
                    paths.sortedWith(compareBy<String> { places[it]?.index ?: Int.MAX_VALUE }.thenComparator { a, b -> ScreenText.natural(Games.name(a), Games.name(b)) }).map { p ->
                        DrawnThing(p, Games.name(p), by.getValue(p).sign, places[p]?.value?.group.orEmpty(), places[p]?.value?.suit, its.count { it.second == p })
                    },
                    its.take(8).map { DrawnDay(it.first, it.second) }, its.firstOrNull()?.third ?: d.habit,
                )
            },
            f.wheel?.let { w -> inside(w).filter { '/' !in it.path.removePrefix("$w/") }.map { sabbat(it, today, it.about.ifEmpty { f.about[it.path].orEmpty() }) }.sortedWith(compareBy<Sabbat> { it.next ?: LocalDate.MAX }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) }) },
            f.practices?.let { p ->
                fun day(n: SpiritNote) = n.date ?: java.time.Instant.ofEpochMilli(changed[n.path] ?: 0).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
                inside(p).sortedWith(compareByDescending<SpiritNote> { day(it) }.thenComparing({ it.path }, last)).map { n ->
                    val name = Games.name(n.path)
                    Practice(n.path, n.date?.let { name.replace("$it", "").replace(Regex("""^[\s_.–-]+|[\s_–-]+$"""), "") }?.ifEmpty { null } ?: name, n.date, n.type, n.moon, n.about)
                }
            },
            f.study?.let { s -> notes.map { it.path }.filter { it.startsWith("$s/") }.sortedWith(last) },
            own.filter { it.studying != null && it.path.substringBeforeLast('/', "") == divider }.minWithOrNull { a, b -> ScreenText.natural(a.path, b.path) }?.let { it.path to it.studying!! },
        )
    }

    private fun sabbat(n: SpiritNote, today: LocalDate, about: String): Sabbat {
        val next = A_DAY.findAll(n.whenSaid).firstNotNullOfOrNull { People.next(it.value, today) }?.date
        return Sabbat(n.path, Games.label(Games.name(n.path)), next, AROUND.containsMatchIn(n.whenSaid), (next ?: today).year - if (next != null && next > today.plusDays(14)) 1 else 0, n.whenSaid, n.celebrated, about)
    }

    // --- Writing ----------------------------------------------------------------------------------------------------------------

    /** The note with what's being studied. [was]: what the page showed. */
    fun withStudying(text: String, value: String, was: String): String {
        val m = STUDYING.find(HealthNotes.withoutAsides(text)) ?: throw Refused(Refusal.NOTE_CHANGED)
        // On Windows' line ends, the last sign of the line isn't the line's.
        val now = m.groupValues[2].removeSuffix("\r")
        if (now.trim() != HealthNotes.oneLine(was)) throw Refused(Refusal.NOTE_CHANGED)
        val end = m.range.last + 1 - (m.groupValues[2].length - now.length)
        return text.substring(0, m.range.first) + "${m.groupValues[1]} ${HealthNotes.oneLine(value)}" + text.substring(end)
    }

    /** A sabbat's note with a celebration, the newest year first; more of a year that is there already goes under it. */
    fun withCelebration(text: String, year: String, did: String, how: String, pt: Boolean): String {
        val what = HealthNotes.oneLine(did)
        val words = Health.typed(how).let { l -> if (l.size > 1) l else l.filter(String::isNotEmpty) }
        val its = year.trim()
        if (!Regex("^(19|20)\\d{2}$").matches(its)) throw Refused(Refusal.NOT_A_YEAR)
        if (what.isEmpty() && words.isEmpty()) throw Refused(Refusal.EMPTY)
        val eol = HealthNotes.eol(text)
        val whole = if (HealthNotes.part(text, CELEBRATIONS) != null) text else "${text.trimEnd()}$eol$eol## ${if (pt) "Celebrações" else "Celebrations"}$eol"
        val p = HealthNotes.part(whole, CELEBRATIONS)!!
        val seen = HealthNotes.lines(HealthNotes.withoutAsides(whole))
        val years = (p.from until p.to).mapNotNull { i -> Regex("""^###\s+(\d{4})\b""").find(seen[i])?.let { i to it.groupValues[1] } }
        val same = years.indexOfFirst { it.second == its }
        var at = if (same >= 0) years.getOrNull(same + 1)?.first ?: p.to else years.find { it.second < its }?.first ?: p.to
        while (at > p.from && p.lines[at - 1].isBlank()) at--
        val said = if (same >= 0) listOf("") + (if (what.isEmpty()) emptyList() else listOf(what.replace(Regex("^#"), "\\\\#"))) + words
            else listOf("", "### $its${if (what.isEmpty()) "" else " · $what"}") + words
        val blank = if (at < p.lines.size && p.lines[at].isNotBlank()) listOf("") else emptyList()
        // Nothing between the heading and the first one.
        p.lines.addAll(at, (if (at == p.from) said.drop(1) else said) + blank)
        return p.lines.joinToString(eol) + if (p.lines.last().isEmpty()) "" else eol
    }
}
