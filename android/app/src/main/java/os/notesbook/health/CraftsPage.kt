// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import java.time.LocalDate
import os.notesbook.health.log.AllCrafts
import os.notesbook.health.log.Craft
import os.notesbook.health.log.CraftPattern
import os.notesbook.health.log.Crafts
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Make
import os.notesbook.health.log.PatternLink
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.Title

/** What is made by hand: what's on the go, with its row; what's waiting; what's finished; and the patterns. */
internal class CraftsPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(d: Divider, all: AllCrafts, pictures: Map<String, Uri>) {
        fun open(path: String) = openToRead(d, DayVault.Listed(path, 0))
        fun cards(some: List<Craft>, whole: Boolean) {
            for (c in some) if (asList(d.folder)) page.addView(inLine(c, pictures[c.path]) { open(c.path) }, column())
            else page.addView(card(d, c, pictures[c.path], whole) { open(c.path) }, column(10))
        }
        val inOrder = asOpened(all.projects) { it.path }
        val now = inOrder.filter { it.state == "now" }
        heading(words.states.getValue("now"))
        if (now.isEmpty()) quiet(words.nothingOn)
        cards(now, whole = true)
        val waiting = inOrder.filter { it.state == "paused" || it.state == "other" }
        if (waiting.isNotEmpty() && folding("crafts-waiting", words.waiting, waiting.size)) cards(waiting, whole = false)
        val finished = all.projects.filter { it.state == "finished" }
        if (finished.isNotEmpty() && folding("crafts-finished", words.finishedOnes, finished.size))
            covers(pictures, "crafts-finished", finished.map(::asTitle), folder = d.folder) { openToRead(d, it) }
        if (all.patterns.isNotEmpty() && folding("crafts-patterns", words.patterns, all.patterns.size)) for (x in all.patterns) page.addView(patternRow(d, x), column(4))
    }

    /** A finished one, as its cover shows it: with its craft while it doesn't say when it was finished. */
    private fun asTitle(c: Craft) = Title(c.path, "project", "done", creator = c.craft.takeIf { c.finished == null && it.isNotEmpty() }, day = c.finished)

    private fun inLine(c: Craft, picture: Uri?, onOpen: () -> Unit) = line(
        c.name, listOfNotNull(c.row?.takeIf(String::isNotEmpty)?.let { "${words.row} $it" }, words.about(c).takeIf(String::isNotEmpty)).joinToString(" · "),
        ICONS.getValue("making"), picture, kindFill("making"), onOpen,
    )

    // --- The patterns ---------------------------------------------------------------------------------------------------------

    private fun openPattern(d: Divider, path: String) = if (isPdf(path)) openFile(path) else openToRead(d, DayVault.Listed(path, 0))

    /** A pattern, and beside it a button to start a project from it. */
    private fun patternRow(d: Divider, x: CraftPattern) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            taps(Color.TRANSPARENT, 8) { openPattern(d, x.path) }
            addView(text(x.name, 16f))
            listOfNotNull(x.craft, x.difficulty, x.designer, "PDF".takeIf { isPdf(x.path) }).filter(String::isNotEmpty).joinToString(" · ").takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        d.makes.find { it.kind == "project" }?.let { m ->
            addView(pill("+ ${words.makes.getValue(m.kind)}", "${words.start.start}: ${x.name}") { startProject(d, m, x) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
        }
    }

    /** Asks a project's name, its craft and whom it's for, with what the pattern says; then its note opens, to be read. */
    private fun startProject(d: Divider, m: Make, from: CraftPattern) {
        val w = words.start
        val name = field().apply { hint = words.noteName; setText(from.name); selectAll() }
        val craft = field().apply { hint = w.craft; setText(from.craft) }
        val whom = field().apply { hint = w.forWhom }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(craft, column())
            addView(whom, column(6))
        }
        fun said(f: EditText) = f.text.toString().replace(Regex("\\s+"), " ").trim()
        ask(w.start, w.from(from.name), name, below) {
            val title = DayNote.noteName(name.text.toString())
            if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
            val (its, person) = said(craft) to said(whom)
            look({ it.createFrom(m, title, from.path, its, person, LocalDate.now()) }) { go(Place(d.folder, it)) }
        }
    }

    // --- A project ------------------------------------------------------------------------------------------------------------

    /** A project: its photo and what it is, the row it's on, what to remember, its status and its pattern. [onOpen]: null on its own note's page. */
    fun card(d: Divider, c: Craft, photo: Uri?, /** With its row and what to remember. */ whole: Boolean, onOpen: (() -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = shape(Color.TRANSPARENT, 10, line)
        addView(top(c, photo, onOpen), column())
        if (whole) {
            c.row?.let { addView(rowCounter(c, it), column(12)) }
            addView(toRemember(c), column(10))
        }
        c.update?.let { (day, what) -> addView(text("${words.lastUpdate} · ${shortDay(day)}", 13f, soft), column(10)); addView(text(what, 15f), column(2)) }
        addView(buttons(d, c), column(10))
        (c.pattern as? PatternLink.Words)?.let { addView(text(it.text, 14f, soft), column(6)) }
    }

    /** Its photo, and beside it its name, what it is and where it was left off. */
    private fun top(c: Craft, photo: Uri?, onOpen: (() -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(FrameLayout(context).apply {
            background = shape(kindFill("making"), 8)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val sign = text(ICONS.getValue("making"), 28f).apply { gravity = Gravity.CENTER }
            addView(sign, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            photo?.let { uri ->
                val image = ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(context, scope, uri, dp(88), image) { sign.visibility = View.INVISIBLE }
            }
        }, LinearLayout.LayoutParams(dp(88), dp(88)))
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            if (onOpen != null) addView(text(c.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
            words.about(c).takeIf(String::isNotEmpty)?.let { addView(text(it, 14f, soft), column(3)) }
            for (l in c.leftOff) addView(text(l, 15f), column(3))
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
        onOpen?.let { taps(Color.TRANSPARENT, 8, onTap = it) }
    }

    private fun toRemember(c: Craft) = text(if (c.remember.isEmpty()) words.rememberWhat else "${words.remember}: ${c.remember}", 16f, if (c.remember.isEmpty()) soft else C.text).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        setPadding(dp(12), dp(8), dp(12), dp(8))
        contentDescription = "${words.remember}: ${c.remember.ifEmpty { words.rememberWhat }}"
        taps(Color.TRANSPARENT, 8, edge) { askLine(c.path, words.remember, words.rememberWhat, c.remember, Crafts::withRemember) }
    }

    /** Its status, its pattern, one more update and one more photo. */
    private fun buttons(d: Divider, c: Craft) = Flow(this, dp(8)).apply {
        fun button(s: String, says: String, onTap: () -> Unit) = addView(pill(s, says, onTap))
        val state = words.states[c.state] ?: c.status
        button("$state ▾", "${words.status}: $state") { pickState(c.name, c.path, c.state) }
        when (val p = c.pattern) {
            is PatternLink.Web -> button(words.openPattern, words.openPattern) { openWeb(p.url) }
            is PatternLink.At -> button(words.openPattern, "${words.openPattern}: ${p.path.substringAfterLast('/')}") { openPattern(d, p.path) }
            else -> {}
        }
        if (c.state != "finished") button(words.addUpdate, "${words.addUpdate.removePrefix("+ ")}: ${c.name}") { askUpdate(c.path) }
        button(words.addPhoto, "${words.addPhoto.removePrefix("+ ")}: ${c.name}") { askPhoto(c.path) }
    }

    /** The row between its two buttons. Each tap counts, even before the last one is in the note. */
    private fun rowCounter(c: Craft, row: String) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        var now = row
        val shows = text(now.ifEmpty { "0" }, 24f, face = Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; minHeight = dp(56) }
        fun say() { shows.text = now.ifEmpty { "0" }; shows.contentDescription = "${words.row}: ${now.ifEmpty { "0" }}" }
        fun button(sign: String, says: String, by: Int) = text(sign, 26f, if (by > 0) C.onAccent else C.text, Typeface.DEFAULT_BOLD).apply {
            gravity = Gravity.CENTER
            includeFontPadding = false
            contentDescription = says
            taps(if (by > 0) C.accent else Color.TRANSPARENT, 28, if (by > 0) null else edge) {
                now = Crafts.stepped(now, by)
                say()
                val pt = isPt()
                changeOften { it.changeNote(c.path, often = true) { note -> Crafts.withStep(note, by, pt) } }
            }
        }
        say()
        shows.taps(Color.TRANSPARENT, 8) { askLine(c.path, words.row, null, now, Crafts::withRow) }
        addView(text(words.row, 15f, soft))
        addView(button("−", words.rowBack, -1), LinearLayout.LayoutParams(dp(56), dp(56)).apply { marginStart = dp(12) })
        addView(shows, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(button("+", words.rowOn, 1), LinearLayout.LayoutParams(dp(56), dp(56)))
    }

    /** A project's photos side by side, the newest at the end; a tap opens one in the phone's gallery. */
    fun photos(all: List<Uri>) = HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(LinearLayout(context).apply {
            all.forEachIndexed { i, uri ->
                addView(ImageView(context).apply {
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    background = shape(kindFill("making"), 8)
                    clipToOutline = true
                    contentDescription = "${words.addPhoto.removePrefix("+ ")} ${i + 1}"
                    setOnClickListener { view(uri, "image/*") }
                    Pictures.show(context, scope, uri, dp(132), this)
                }, LinearLayout.LayoutParams(dp(132), dp(132)).apply { if (i > 0) marginStart = dp(8) })
            }
        })
    }
}

private fun isPdf(path: String) = path.endsWith(".pdf", ignoreCase = true)

/** What a project made by hand is, whom it's for, since when or when it was finished, and in how many days it was worked on. */
internal fun Words.about(c: Craft): String = listOfNotNull(
    c.craft, c.tools, c.materials, c.forWhom.takeIf(String::isNotEmpty)?.let(forWhom),
    c.finished?.let { finishedOn(shortDay(it)) } ?: c.started?.let { "$since ${shortDay(it)}" }, c.days.takeIf { it > 1 }?.let(daysOn),
).filter(String::isNotEmpty).joinToString(" · ")
