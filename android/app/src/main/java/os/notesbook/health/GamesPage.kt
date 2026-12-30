// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import os.notesbook.health.log.AllGames
import os.notesbook.health.log.DatedGame
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Game
import os.notesbook.health.log.Games
import os.notesbook.health.log.Make
import os.notesbook.health.log.NewGame
import os.notesbook.health.log.NewGames
import os.notesbook.health.log.OracleChoice
import os.notesbook.health.log.Refusal

/** The tabletop games: what is coming, what is to file, and the systems with their games. [filing] takes a game of one day to its system. */
internal class GamesPage(notebook: Notebook, private val filing: Filing) : NotebookPage(notebook) {
    /** What is coming, and the systems, the last used first: it's the one open; the others open with a tap. */
    fun show(d: Divider, g: AllGames) {
        val oracles = g.oracles
        fun open(path: String) = openToRead(d, DayVault.Listed(path, 0))
        heading(words.nextGames)
        if (g.coming.isEmpty()) quiet(words.noNextGames)
        for (n in g.coming) page.addView(noteRow(words.whenGame(n), n.name) { open(n.path) }, column())
        if (g.toFile.isNotEmpty() && folding("games-to-file", words.toFile, g.toFile.size, folds = true)) for (n in g.toFile) page.addView(filing.row(n.name, words.whenGame(n), { open(n.path) }) { filing.play(d, n.path) }, column())
        for ((i, s) in g.systems.withIndex()) {
            // The first one is another key: one that was folded by hand stays so when the order changes.
            if (!folding("${if (i == 0) "system" else "system-below"} ${s.folder}", s.name, 0, folds = i > 0)) continue
            page.addView(text("${words.lastUsed}: ${shortDay(s.used)}", 14f, soft), column())
            val makes = Games.makes(d.makes, s.folder, if (s.alone) emptyList() else s.games.map { it.folder })
            // A new game, and what is of the system and of none of its games. A single game's own are in its card.
            Flow(this, dp(8)).apply {
                d.newGames?.let { all -> all.systems.find { it.system == s.folder }?.let { g -> addView(pill("+ ${words.newGame}", "${words.newGame}: ${s.name}") { newGame(d, all, g, oracles) }) } }
                for (kind in if (s.alone) listOf("oneshot") else listOf("oneshot", "character")) makes.find { it.kind == kind }?.let { addView(makePill(d, it, s.name)) }
            }.takeIf { it.childCount > 0 }?.let { page.addView(it, column(8)) }
            for (x in s.games) if (asList(d.folder)) page.addView(line(x.name, listOfNotNull(words.states[x.project.state] ?: x.project.status, x.project.leftOff.firstOrNull()).filter(String::isNotEmpty).joinToString(" · "), null, null) { open(x.project.path) }, column()) else page.addView(card(d, x, if (s.alone) makes else Games.makes(d.makes, x.folder, s.games.map { it.folder })
                // One just made here: the PC hasn't seen it yet.
                .ifEmpty { d.newGames?.systems?.find { it.system == s.folder }?.makes(x.folder.substringAfterLast('/')).orEmpty() }) { open(x.project.path) }, column(10))
            // The system's own note: a single game's is its card's.
            if (!s.alone) page.addView(row(words.aboutSystem(s.name)) { open(s.note) }, column(6))
            fun files(name: String, all: List<Pair<String, String?>>, open: (String) -> Unit = ::open) = page.moreOf("${s.folder} $name", name, all, open)
            files(words.gameBooks, s.books.map { it to null }) { openFile(it) }
            files("One-shots", s.oneShots.map { it.path to words.whenGame(it, false) })
            // A single game's own are in its card.
            files(words.characters, s.characters.map { it to null })
            files("Liveplays", s.liveplays)
            files(words.otherNotes, s.notes.map { it to null })
            files(words.forGm, s.gm.map { it to null })
        }
    }

    private fun card(d: Divider, g: Game, makes: List<Make>, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(2), dp(12), dp(8))
        background = shape(Color.TRANSPARENT, 10, line)
        val p = g.project
        fun open(path: String) = openToRead(d, DayVault.Listed(path, 0))
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(0, dp(10), 0, 0)
            addView(text(g.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
            p.still?.let { addView(text(words.still(it), 14f, C.warn), column(3)) }
            taps(Color.TRANSPARENT, 8, onTap = onOpen)
        }, column())
        fun part(name: String) = addView(text(name, 13f, soft), column(10))
        if (p.leftOff.isNotEmpty()) { part(words.leftOff); for (l in p.leftOff) addView(text(l, 15f), column(2)) }
        else if (p.state != "finished") addView(text(words.notLeft, 14f, soft), column(6))
        p.update?.let { (day, what) -> part("${words.lastUpdate} · ${shortDay(day)}"); addView(text(what, 15f), column(2)) }
        g.sessions.firstOrNull()?.let { s ->
            addView(noteRow(listOf(words.lastSession, words.whenGame(s, false)).filter(String::isNotEmpty).joinToString(" · "), s.name) { open(s.path) }.apply { setPadding(0, dp(6), 0, dp(6)) }, column(4))
        }
        addView(Flow(context, dp(8)).apply {
            val state = words.states[p.state] ?: p.status.ifEmpty { words.noStatus }
            addView(pill("$state ▾", "${words.status}: $state") { pickState(g.name, p.path, p.state) })
            for (kind in listOf("session", "character")) makes.find { it.kind == kind }?.let { addView(makePill(d, it, g.name)) }
            g.oracle?.let { o -> addView(pill(words.oracle, "${words.openOracle}: ${g.name}") { if (o.endsWith(".pdf", ignoreCase = true)) openFile(o) else open(o) }) }
            if (g.asks) d.newGames?.systems?.let { Games.systemOf(p.path, it) }?.let { s -> addView(pill("+ ${words.oracle}", "${words.oracle}: ${g.name}") { pickOracle(d, p.path, s) }) }
        }, column(8))
        moreOf("${g.folder} characters", words.characters, g.characters.map { it to null }, ::open)
        // The last one is above.
        moreOf("${g.folder} sessions", words.sessionsBefore, g.sessions.drop(1).map { it.path to words.whenGame(it, false) }, ::open)
        moreOf("${g.folder} notes", words.otherNotes, g.notes.map { it to null }, ::open)
        moreOf("${g.folder} gm", words.forGm, g.gm.map { it to null }, ::open)
    }

    /** Some notes or files under their name, which opens and closes them. Each is its path, and what is said of it. */
    private fun LinearLayout.moreOf(key: String, name: String, all: List<Pair<String, String?>>, open: (String) -> Unit) {
        if (all.isEmpty() || !smallFold(this, key, name, all.size)) return
        for ((path, says) in all) {
            val shown = if (path.endsWith(".pdf", ignoreCase = true)) Games.book(path) else Games.name(path).let { n ->
                // Its day is said above it.
                if (says.isNullOrEmpty()) n else n.replace(Regex("""^\d{4}-\d{2}-\d{2}[\s_.–-]+"""), "")
            }
            addView(if (says.isNullOrEmpty()) row(shown) { open(path) } else noteRow(says, shown) { open(path) }, column().apply { marginStart = dp(12) })
        }
    }

    // What answers in the game master's place, and a new game.

    private fun offered(all: List<String>, g: NewGame): List<Pair<OracleChoice, String>> {
        val there = NewGames.nearest(all, g.system)
        // One made before is offered by its name, among the notes.
        val simple = there.none { !NewGames.isPdf(it) && DayNote.key(NewGames.name(it)) == DayNote.key(g.oracleName) }
        return listOfNotNull(if (simple) OracleChoice.Simple to words.simpleOracle else null) +
            there.map { OracleChoice.At(it) to NewGames.name(it) + if (NewGames.isPdf(it)) " (PDF)" else "" } + (OracleChoice.None to words.noOracle)
    }

    /** Asks what answers in the game master's place, in a game there already. */
    fun pickOracle(d: Divider, note: String, g: NewGame) {
        val all = d.newGames ?: return
        look({ it.oracles(d.folder) }) { there ->
            val offered = offered(there, g)
            AlertDialog.Builder(this).setTitle("${words.oracle} · ${Games.label(Games.name(note))}")
                .setItems(offered.map { it.second }.toTypedArray()) { _, i -> change { it.choose(note, all, g, offered[i].first) } }
                .setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    /** Asks a new game's name, how it's played and, when it's alone, what answers in the game master's place: one of the [oracles] there are, or another. */
    fun newGame(d: Divider, all: NewGames, g: NewGame, oracles: List<String>) {
        val offered = offered(oracles, g)
        var picked = 0
        val name = field().apply { hint = words.gameName }
        val play = choice(listOf(words.solo, words.campaign))
        val oracle = picker(words.oracle, offered.map { it.second }) { picked = it }
        play.setOnCheckedChangeListener { _, id -> oracle.visibility = if (id == 1) View.VISIBLE else View.GONE }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(play, column())
            addView(oracle, column(8))
        }
        val from = all.template?.let { "${words.fromTemplate}: ${it.substringAfterLast('/').removeSuffix(".md")}" }
        ask("${words.newGame} · ${g.system.substringAfterLast('/')}", from, name, below) {
            val title = DayNote.noteName(name.text.toString())
            if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
            val solo = play.checkedRadioButtonId == 1
            look({ it.create(all, g, title, solo, offered[picked].first) }) { go(Place(d.folder, it, writing = true)) }
        }
    }
}

/** When a game is and where, and the [system] it's of. */
internal fun Words.whenGame(n: DatedGame, system: Boolean = true) =
    listOfNotNull(cancelled.takeIf { n.cancelled }, n.date?.let(::shortDay), n.time, n.place, n.system.takeIf { system }).filter(String::isNotEmpty).joinToString(" · ")
