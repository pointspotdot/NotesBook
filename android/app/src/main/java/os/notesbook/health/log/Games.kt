// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** The vault's words for when and where a game is played: NotesBook.json's "event" in its "day". */
data class EventWords(val date: String?, val time: String?, val place: String?, val status: String?, val cancelled: String?)

/** What the page needs of a note, read once. */
data class GameNote(
    val path: String, val system: String, val type: String, val play: String, val oracle: String,
    val date: LocalDate?, val time: String, val place: String, val cancelled: Boolean,
    /** As a project: where it was left, its updates and its status, which can be empty. */
    val project: Project,
)

/** A game, a session or a one-shot, with its day when it says one; its name is without it. */
data class DatedGame(val path: String, val name: String, val date: LocalDate?, val time: String, val place: String, val cancelled: Boolean, /** The system it's of. */ val system: String? = null)

/** A game of a system. Its project's state is "none" when its note has no status. */
data class Game(
    val name: String, val folder: String, val project: Project, val used: LocalDate,
    val sessions: List<DatedGame>, val characters: List<String>, val notes: List<String>,
    /** What the game master knows. */
    val gm: List<String>,
    /** The note or the PDF that answers in the game master's place. */
    val oracle: String?,
    /** It's played alone and nothing is said of what answers. */
    val asks: Boolean = false,
)

data class GameSystem(
    val name: String, val folder: String, val note: String, val used: LocalDate, val games: List<Game>, val oneShots: List<DatedGame>,
    val characters: List<String>, /** With their status. */ val liveplays: List<Pair<String, String>>, val books: List<String>, val notes: List<String>, val gm: List<String>,
) {
    /** The system is a single game: the same note is both. */
    val alone get() = games.singleOrNull()?.project?.path == note
}

data class GamesPage(
    val coming: List<DatedGame>,
    /** Games of days gone by that are still outside a system's folder. */
    val toFile: List<DatedGame>,
    val systems: List<GameSystem>,
    /** The notes with a place on the page. */
    val placed: Set<String>,
    /** What can be a game's oracle: notes and PDFs. */
    val oracles: List<String> = emptyList(),
)

/** The games' page of the notebook on the PC (src/notebookSystems.ts). Both are tested on test/fixtures/games-page.json. */
object Games {
    private fun any(s: String) = Regex(s, RegexOption.IGNORE_CASE)
    private val SESSIONS = any("^(sessions|sess[õo]es|playthroughs|partidas)$")
    private val CHARACTERS = any("^(characters|personagens|investigators|investigadores)$")
    private val LIVEPLAYS = any("^liveplays$")
    private val RULES = any("^(rules|regras)$")
    private val GM = any("""(^|[\s_-])gm([\s_-]|$)|secret|segredo""")
    private val DAY = Regex("""(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)""")
    /** How far back the days are read to see when a game was played. */
    const val DAYS = 180L

    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)
    private fun fold(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "").lowercase()
    private fun last(path: String) = path.substringAfterLast('/')
    fun name(note: String) = last(note).replace(Regex("\\.md$", RegexOption.IGNORE_CASE), "")
    /** A folder's or a note's name without its number and its emoji. */
    fun label(s: String): String = nfc(last(s)).let { n -> n.replace(Regex("""^\s*(\d+(?=[\s._-]))?[\s._-]*(?:[\p{So}\p{Sk}\p{Cs}\u200d\ufe0f\u20e3]+)?\s*"""), "").trim().ifEmpty { n.trim() } }
    private fun parent(path: String) = path.substringBeforeLast('/', "")

    /** A folder of a system that is never a game's. */
    fun isKept(folder: String) = listOf(SESSIONS, CHARACTERS, LIVEPLAYS, RULES, GM).any { it.containsMatchIn(label(folder)) }

    fun read(path: String, text: String, w: EventWords): GameNote {
        fun said(key: String?) = key?.let { DayNote.property(text, it) }?.trim().orEmpty()
        val date = DAY.find(name(path))?.value?.let(Crafts::date) ?: Crafts.date(said(w.date))
        return GameNote(path, said("system"), said("type"), said("play"), said("oracle"), date, said(w.time), said(w.place), w.cancelled != null && said(w.status) == w.cancelled, Projects.read(path, text))
    }

    /** Whether a game is asked for its oracle. A system that is a single game ([alone]) has rules of its own: it never is. */
    fun asksOracle(n: GameNote, alone: Boolean = false): Boolean =
        !alone && n.oracle.isEmpty() && (n.play.equals("solo", ignoreCase = true) || n.type.equals("solo-game", ignoreCase = true) || any("""(^|[\s_-])solo$""").containsMatchIn(name(n.path)))

    /** The system a game's own note is in: the note with the name of its folder. Null for any other note. */
    fun systemOf(note: String, systems: List<NewGame>): NewGame? = systems.find { s ->
        val at = note.removePrefix("${s.system}/").split("/")
        note.startsWith("${s.system}/") && at.size == 2 && !isKept(at[0]) && fold(label(name(note))) == fold(label(at[0]))
    }

    /** The note or the PDF a game's `oracle` names, among the vault's [files]. */
    fun oracle(said: String, files: List<String>): String? {
        val target = Regex("""^\[\[([^\]|#^]+)""").find(said.trim())?.groupValues?.get(1)?.trim()?.replace('\\', '/')?.let { nfc(it).lowercase() } ?: return null
        val named = if (target.endsWith(".pdf") || target.endsWith(".md")) target else "$target.md"
        return files.find { nfc(it).lowercase() == named } ?: files.find { nfc(it).lowercase().endsWith("/${last(named)}") }
    }

    /** What each day says was played or worked on, by name, with the last of its days. */
    fun played(days: List<Pair<LocalDate, List<String>>>): Map<String, LocalDate> {
        val out = mutableMapOf<String, LocalDate>()
        for ((day, items) in days.sortedByDescending { it.first }) for (i in items) out.putIfAbsent(fold(name(DayNote.name(i))), day)
        return out
    }

    /**
     * The page of a divider, from its notes and folders. `changed`: when each note last changed; `made`: what the days
     * say was worked on, and `played` that and what was played; `find`: where an oracle is, from what the note says.
     */
    fun page(
        divider: String, notes: List<GameNote>, folders: List<String>, pdfs: List<String>, changed: Map<String, Long>,
        made: List<Pair<LocalDate, List<String>>>, played: Map<String, LocalDate>, today: LocalDate, stale: Int, find: (String) -> String?,
    ): GamesPage {
        val natural = Comparator<String> { a, b -> ScreenText.natural(a, b) }
        val byPath = notes.associateBy { it.path }
        fun at(n: String) = changed[n] ?: 0L
        fun dayOf(ms: Long) = Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).toLocalDate()
        fun foldersIn(dir: String) = folders.filter { parent(it) == dir }.sortedWith(natural)
        fun notesIn(dir: String) = notes.map { it.path }.filter { parent(it) == dir }.sortedWith(natural)
        fun under(dir: String) = notes.map { it.path }.filter { it.startsWith("$dir/") }
        val newest = compareByDescending<String> { at(it) }.thenComparator { a, b -> ScreenText.natural(name(a), name(b)) }
        fun list(of: List<String>) = of.sortedWith(newest)

        fun dated(path: String, system: String? = null) = byPath.getValue(path).let { n ->
            val own = name(path)
            val short = n.date?.let { own.replace("$it", "").replace(Regex("""^[\s_.–-]+|[\s_–-]+$"""), "") }.orEmpty()
            DatedGame(path, short.ifEmpty { own }, n.date, n.time, n.place, n.cancelled, system)
        }
        val latest = compareByDescending<DatedGame> { it.date ?: dayOf(at(it.path)) }.thenByDescending { at(it.path) }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) }
        val upcoming = mutableListOf<DatedGame>()

        class Sorted(from: String, all: List<String>) {
            private val by = all.groupBy { n ->
                val dirs = n.removePrefix("$from/").split("/").dropLast(1).map(::label)
                fun inside(r: Regex) = dirs.any(r::containsMatchIn)
                when {
                    inside(GM) || GM.containsMatchIn(name(n)) -> "gm"
                    inside(LIVEPLAYS) || byPath.getValue(n).type.equals("liveplay", ignoreCase = true) -> "liveplays"
                    inside(SESSIONS) -> "sessions"
                    inside(CHARACTERS) -> "characters"
                    else -> "notes"
                }
            }
            operator fun get(kind: String) = by[kind].orEmpty()
        }
        /** The sessions up to today; the others are still to come. */
        fun gone(of: List<String>, system: String): List<DatedGame> {
            val (later, past) = of.map { dated(it, system) }.partition { it.date != null && it.date > today }
            upcoming += later
            return past.sortedWith(latest)
        }
        /** The last day something was used, and the moment when it's known: two of the same day are told apart by it. */
        fun use(names: List<String>, of: List<String>, days: List<LocalDate?>): Pair<LocalDate, Long> {
            val moment = of.maxOfOrNull(::at) ?: 0L
            val told = (days + names.map { played[fold(it)] ?: played["${fold(it)} (ttrpg)"] }).filterNotNull().filter { it <= today }
            return (told + dayOf(moment)).max() to moment
        }

        val systems = mutableListOf<Pair<GameSystem, Long>>()
        for (folder in foldersIn(divider)) {
            val title = last(folder)
            val main = byPath.values.find { nfc(it.path) == nfc("$folder/$title.md") }?.takeIf { fold(it.system) == fold(title) } ?: continue
            val inside = mutableListOf<Pair<String, String>>()
            val rest = mutableListOf<String>()
            for (f in foldersIn(folder)) {
                val note = if (isKept(f)) null else notesIn(f).find { fold(label(name(it))) == fold(label(f)) }
                if (note != null) inside += f to note else rest += f
            }
            val alone = inside.isEmpty() && (rest.any { SESSIONS.matches(label(it)) } || any("^(kit|solo-game)$").matches(main.type))
            if (alone) inside += folder to main.path
            fun ofSystem(f: String) = RULES.matches(label(f)) || LIVEPLAYS.matches(label(f))

            val games = inside.map { (home, note) ->
                val mine = (if (alone) rest.filterNot(::ofSystem).flatMap(::under) else under(home)).filter { it != note }
                val s = Sorted(home, mine)
                val sessions = gone(s["sessions"], title)
                val n = byPath.getValue(note)
                val p = Projects.known(n.project, made, dayOf(at(note)), today, stale)
                val (used, moment) = use(listOf(name(note)), mine + note, sessions.map { it.date } + p.update?.first)
                Game(
                    label(name(note)), home, if (p.status.isEmpty()) p.copy(state = "none") else p, used, sessions, list(s["characters"]), list(s["notes"] + s["liveplays"]), list(s["gm"]),
                    n.oracle.takeIf(String::isNotEmpty)?.let(find), asksOracle(n, alone),
                ) to moment
            }.sortedWith(compareByDescending<Pair<Game, Long>> { it.first.used }.thenByDescending { it.second }.thenComparator { a, b -> ScreenText.natural(a.first.name, b.first.name) }).map { it.first }

            val s = Sorted(folder, (if (alone) rest.filter(::ofSystem) else rest).flatMap(::under))
            val own = Sorted(folder, notesIn(folder).filter { it != main.path })
            val (plays, plain) = own["notes"].map { dated(it, title) }.partition { it.date != null }
            upcoming += plays.filter { it.date!! >= today }
            val past = (plays.filter { it.date!! < today } + gone(own["sessions"] + s["sessions"], title)).sortedWith(latest)
            val (used, moment) = use(listOf(title) + games.map { it.name }, under(folder), past.map { it.date } + games.flatMap { g -> g.sessions.map { it.date } } + games.map { it.used })
            systems += GameSystem(
                title, folder, main.path, used, games, past, list(own["characters"] + s["characters"]),
                list(own["liveplays"] + s["liveplays"]).map { it to byPath.getValue(it).project.status },
                pdfs.filter { it.startsWith("$folder/") }.sortedWith { a, b -> ScreenText.natural(book(a), book(b)) }, list(plain.map { it.path } + s["notes"]), list(own["gm"] + s["gm"]),
            ) to moment
        }
        val mine = notesIn(divider).map { dated(it) }.filter { it.date != null }
        val toFile = mine.filter { it.date!! < today }.sortedWith(latest)
        val soonest = compareBy<DatedGame>({ it.date }, { it.time }).thenComparator { a, b -> ScreenText.natural(a.name, b.name) }
        return GamesPage(
            (upcoming + mine.filter { it.date!! >= today }).sortedWith(soonest), toFile,
            systems.sortedWith(compareByDescending<Pair<GameSystem, Long>> { it.first.used }.thenByDescending { it.second }.thenComparator { a, b -> ScreenText.natural(a.first.name, b.first.name) }).map { it.first },
            (systems.flatMap { under(it.first.folder) } + mine.map { it.path }).toSet(),
            NewGames.oracles(notes, pdfs),
        )
    }

    /** A PDF's name, as it's shown. */
    fun book(path: String) = last(path).replace(Regex("\\.pdf$", RegexOption.IGNORE_CASE), "").replace(Regex("_+"), " ")

    /** What a system's or a game's page makes: the makes that go in its folder, and in none of its [games]' own. */
    fun makes(all: List<Make>, home: String, games: List<String>): List<Make> =
        all.filter { m -> (m.folder == home || m.folder.startsWith("$home/")) && games.none { it != home && m.folder.startsWith("$it/") } }

    /** A game in another state: the note of one that never had a status gets it. */
    fun withState(text: String, state: String, today: LocalDate, pt: Boolean): String =
        Crafts.withState(if (DayNote.property(text, "status").isNullOrEmpty()) DayNote.withProperties(text, mapOf("status" to "x")) else text, state, today, pt)
}
