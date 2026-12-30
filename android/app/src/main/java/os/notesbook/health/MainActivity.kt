// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.InputType
import android.text.SpannableString
import android.text.Spanned
import android.text.style.LeadingMarginSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.Attached
import os.notesbook.health.log.DayHabit
import os.notesbook.health.log.Glance
import os.notesbook.health.log.Help
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Rich
import os.notesbook.health.log.Make
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Contents
import os.notesbook.health.log.Refused
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

/**
 * The notebook on the phone, open at Today: the day's note in the vault (the one Obsidian opens), with its habits, agenda,
 * tasks, media and words. What is ticked, typed or added here is written in that note at once (DayVault). Below are the
 * open divider and the list of them all: Today, and the vault's, whose notes are read, ticked and written here. The gear opens the settings and the health
 * data's sync (SyncActivity).
 */
internal class MainActivity : ComponentActivity(), Notebook {

    override val prefs by lazy { Prefs(this) }
    override val context get() = this
    override val scope get() = lifecycleScope
    override var words = Words.EN
        private set
    override lateinit var page: LinearLayout
        private set
    private lateinit var paperScroll: ScrollView
    private lateinit var writer: PenText
    /** Bold, lists and the rest, under what is being written. */
    private lateinit var penBar: View

    override var shown: Shown? = null
        private set
    override var dividers: List<Divider> = emptyList()
        private set
    private val reader: VaultReader by lazy { VaultReader(this, ::monthOf) { tasksPage.ticked.toSet() } }
    private val trashPage by lazy { TrashPage(this) }
    private val filing by lazy { Filing(this) }
    private val inboxPage by lazy { InboxPage(this, filing) }
    private val findPage by lazy { FindPage(this) }
    private val helpPage by lazy { HelpPage(this) }
    private val habitsPage by lazy { HabitsPage(this) }
    private val peoplePage by lazy { PeoplePage(this) }
    private val projectsPage by lazy { ProjectsPage(this) }
    private val craftsPage by lazy { CraftsPage(this) }
    private val recipesPage by lazy { RecipesPage(this) }
    private val mediaPage by lazy { MediaPage(this) }
    private val typed by lazy { TypedBoxes(this) }
    private val healthPage by lazy { HealthSectionPage(this, typed, ::openFrom) }
    private val spiritualPage by lazy { SpiritualPage(this, typed, ::dayPill) }
    private val areasPage by lazy { AreasPage(this, filing) { list ->
        go(dividers.find { it.kind == "tasks" }?.let { Place(it.folder) } ?: Place())
        tasksPage.only = list.note
    } }
    private val issuesPage by lazy { IssuesPage(this) }
    private val tasksPage by lazy { TasksPage(this) { reader.lists } }
    private val weekPage by lazy { WeekPage(this, ::openFrom) { tasksPage.line(it, dated = true, late = true) } }
    private val homePage by lazy { HomePage(this) }
    private val calendarPage by lazy { CalendarPage(this) }
    private val gamesPage by lazy { GamesPage(this, filing) }
    private val cookPage by lazy { CookPage(this) }
    private val writingPage by lazy { WritingPage(this, { writer }, { topBar.showContents(it) }) { shown = it } }
    private val aboutNote by lazy { AboutNote(this) }
    private val readingPage by lazy {
        ReadingPage(this, noteBody, noteTop, noteMenu, aboutNote, filing, weekPage, craftsPage, projectsPage, recipesPage, issuesPage, tasksPage, { reader.linear }, ::openFrom, ::dayPill)
    }
    private val noteMenu by lazy {
        NoteMenu(this, noteTop, addPhoto = { attachments.ask(it.path, if (it.craft != null) Goes.PHOTOS else Goes.END, file = false) }, addFile = { attachments.ask(it.path, Goes.END, photo = false) },
            askFacts = { peoplePage.askFacts(it) }, pickOracle = { v, system -> gamesPage.pickOracle(v.divider, v.path, system) })
    }
    private val noteTop by lazy { NoteTop(this) { peoplePage.askFacts(it) } }
    private val noteBody by lazy { NoteBody(this) }
    private val habitChips by lazy { HabitChips(this, ::here) }
    private val dayMedia by lazy { DayMedia(this) }
    private val dayPage by lazy { DayPage(this, habitChips, dayMedia, noteBody, tasksPage, { sectionTabs.today }, ::write) }
    private val sheetsPage by lazy { SheetsSectionPage(this) }
    private val plusButton by lazy { PlusButton(this, dayPage, dayMedia, tasksPage, issuesPage) }
    private val topBar: TopBar by lazy {
        TopBar(this, BarTaps(add = ::add, contents = ::contents, more = { (shown as? Reading)?.let { noteMenu.show(it, aboutNote.person(it)?.who) } }, write = ::write, toObsidian = { noteShown()?.let(::openNote) },
            find = ::find, refresh = { lifecycleScope.launch { shown = null; load() } }, settings = ::settings,
            time = { writingPage.writeTime() }, attach = { attachments.noteBeingWritten()?.let { attachments.ask(it, Goes.TEXT) } }, stop = { writingPage.stop() }, save = { writingPage.save() }))
    }
    private val sectionTabs by lazy { SectionTabs(this, { reader.waits }, { paperScroll.smoothScrollTo(0, 0) }, ::find) { help() } }
    private val newNotes by lazy { NewNotes(this) { d, all, system -> gamesPage.newGame(d, all, system, (shown as? Notes)?.games?.oracles.orEmpty()) } }
    private var waitsSaid: Int? = null

    override var place = Place()
        private set
    /** How far down a divider's list was, to go back to from a note. */
    private var listAt = 0
    override val opened = mutableSetOf<String>()
    override var onlyKind: String? = null
    override var lookFor = ""
    /** Made with the notebook, not when first used: what the camera gives may come as soon as the app is back. */
    private val attachments: Attachments = Attachments(this, this, { writingPage }, { writer }) { shown = null; load() }
    override var cardOrder: List<String> = emptyList()
    /** Rows tapped that aren't in their note yet, and how many were tapped in all. */
    private var stepping = 0
    private var steps = 0
    /** The month each calendar was left on, by its folder. */
    private val months = mutableMapOf<String, YearMonth>()
    private fun monthOf(folder: String?) = months[folder] ?: YearMonth.now()
    private val goBack = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = back()
    }

    /** The pencil: the note's text, or a day's page as in Today; today's is Today itself. */
    private fun write() {
        (shown as? Day)?.let { d -> d.layout.note(d.date)?.let { go(Place(place.folder, it, writing = true, text = true, from = place.from)) }; return }
        if (place.note == null) return
        go(place.copy(writing = true))
    }

    override fun back() = if (place.folder == HELP.folder) go(place.from ?: Place(), backTo = place.from?.down ?: 0) else if (place.cooking) go(place.copy(cooking = false)) else if (place.text || place.writing && shown is Writing) writingPage.stop() else if (place.writing) go(place.written()) else go(if (place.note != null) place.from ?: Place(place.folder) else Place(), backTo = if (place.note != null) place.from?.takeIf { it.note != null }?.down ?: listAt else 0)

    override fun go(to: Place, backTo: Int) {
        if (to.note != null && place.note == null) listAt = paperScroll.scrollY
        if (to.folder != place.folder) { opened.clear(); onlyKind = null; lookFor = ""; tasksPage.leave() }
        cardOrder = emptyList()
        place = to
        goBack.isEnabled = to != Place()
        shown = null
        lifecycleScope.launch {
            // A long section takes a moment the first time: the page before it doesn't stay under its tab meanwhile.
            val waiting = launch { delay(WAIT); if (shown == null && to == HOME) { page.removeAllViews(); homePage.title(LocalDate.now()); quiet(words.reading) } else if (shown == null) dividers.find { it.folder == to.folder }?.let { d -> page.removeAllViews(); title(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" ")); quiet(words.reading) } }
            load()
            waiting.cancel()
            paperScroll.post {
                val at = if (backTo > 0) backTo else to.part?.takeIf { place == to }?.let { part -> noteBody.titles.find { DayNote.plain(it.first.title) == part } }?.let { it.second.top - dp(8) } ?: 0
                paperScroll.scrollTo(0, at)
                if (at > 0) stayAt(at)
            }
        }
        sectionTabs.show()
    }

    /** Pictures take their room only once they are read: for a moment the page stays where it was, unless it is moved. */
    private fun stayAt(y: Int) {
        val here = place
        var last = paperScroll.scrollY
        val follow = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            paperScroll.post { if (place == here && paperScroll.scrollY == last) { paperScroll.scrollTo(0, y); last = paperScroll.scrollY } }
        }
        page.addOnLayoutChangeListener(follow)
        page.postDelayed({ page.removeOnLayoutChangeListener(follow) }, 2000)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        words = Words.of(prefs.language)
        savedInstanceState?.getStringArray(STATE_PLACE)?.let { place = Place(it[0], it[1], it[2] == "writing", it[3] != null, cooking = it[2] == "cooking", from = when (val from = it.getOrNull(4)) { null -> null; "home" -> HOME; "inbox" -> INBOX; "find" -> FIND; "habits" -> HABITS; "today" -> Place(); else -> Place(from.substringBefore('/', ""), from) }); findPage.asked = it.getOrNull(5).orEmpty() }
        // The screen turned, or went dark: what was open stays open.
        savedInstanceState?.getStringArrayList(STATE_OPENED)?.let(opened::addAll)
        savedInstanceState?.let(attachments::restore)
        // Closed while a note was being written: it goes on from there.
        if (savedInstanceState == null) Drafts.read(this)?.let { place = Place(it.folder, it.note, writing = true, text = it.day); say(words.draftBack) }
        if (savedInstanceState == null && intent?.action == Help.SHOW && !place.writing) place = HELP
        goBack.isEnabled = place != Place()
        onBackPressedDispatcher.addCallback(this, goBack)
        build()
        LauncherIcon.follow(this)
        Sync.schedule(this)
        // The health data's sync runs as the app opens: without background reading, it's the only time it can.
        if (savedInstanceState == null && prefs.vaultUri != null) lifecycleScope.launch { Sync.run(this@MainActivity) }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.RESUMED) {
                fromPc()
                // Obsidian, the vault's sync or the clock may change the day while it's on the screen.
                while (true) { load(); delay(REREAD) }
            }
        }
    }

    /** The help, asked for in the settings. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == Help.SHOW && !place.writing) help()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putStringArrayList(STATE_OPENED, ArrayList(opened))
        attachments.saveTo(outState)
        outState.putStringArray(STATE_PLACE, arrayOf(place.folder, place.note, if (place.writing) "writing" else if (place.cooking) "cooking" else null, if (place.text) "text" else null, when (place.from) { null -> null; HOME -> "home"; INBOX -> "inbox"; FIND -> "find"; HABITS -> "habits"; else -> place.from?.note ?: "today" }, findPage.asked))
    }

    override fun onPause() {
        writingPage.keepDraft()
        super.onPause()
    }

    /** The PC may have received the files meanwhile, or have something new to say: its notifications follow. */
    private fun fromPc() {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch(Dispatchers.IO) {
            runCatching { Reminder.clearIfReceived(this@MainActivity, prefs, VaultWriter(this@MainActivity, uri)) }
            // What the PC did, once it's here; the note open now needs it still, to follow it.
            val open = place.note
            runCatching {
                val vault = DayVault(this@MainActivity, uri)
                val settled = vault.asked().filter(vault::settled).map { it.id }.toSet()
                if (settled.isNotEmpty()) VaultWriter(this@MainActivity, uri).changeMoves { all -> all.filter { it.id !in settled || it.note == open } }
            }
            runCatching { PcAlerts.update(this@MainActivity, prefs, VaultWriter(this@MainActivity, uri)) }
        }
    }

    // --- What is on the page --------------------------------------------------------------------------------------

    private suspend fun load() {
        // What is being written isn't read again: it is joined with the note when it's saved.
        if (place.writing && shown is Writing) return
        val at = place
        val before = steps
        val (next, all) = withContext(Dispatchers.IO) { reader.read(at) }
        // Another tab was tapped meanwhile: its own reading is on the way.
        if (at != place) return
        // It would put a row just tapped back: the last tap reads it all again.
        if (stepping > 0 || before != steps) return
        // Neither is a month that isn't the one asked for any more.
        if (next is Notes && next.month != null && next.month.month != monthOf(next.divider.folder)) return
        if (next is Home && next.home.month != monthOf(HOME.folder)) return
        // The PC gave it another name or place: it's read on from there.
        if (next is Reading && next.movedTo != null) {
            val to = all.orEmpty().filter { it.folder.isEmpty() || next.movedTo.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }
            return go(at.copy(folder = to?.folder ?: at.folder, note = next.movedTo, writing = false))
        }
        val language = Words.of(prefs.language)
        if (all != null && (all != dividers || reader.waits != waitsSaid)) { dividers = all; waitsSaid = reader.waits; sectionTabs.show() }
        if (next == shown && language === words) return
        if (language !== words) { words = language; build() }
        val sameThing = shown != null && next !is Writing
        shown = next
        if (sameThing) redraw(next) else draw(next)
        (next as? Day)?.let(dayPage::find)
        (next as? Reading)?.let { aboutNote.find(it) }
    }

    /** Opens a note from the one on the page, to come back to it at the same place. */
    private fun openFrom(path: String) = fromHome(path, here())

    private fun here() = if (place.note == null) place else place.copy(down = paperScroll.scrollY)

    override fun follow(note: String, link: String) {
        if (Rich.isWeb(link)) return openWeb(link)
        val uri = prefs.vaultUri ?: return
        val from = here()
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).linked(note, listOf(link)).single() } }.onFailure(::sayWhy).onSuccess {
                when {
                    // Something else was opened meanwhile.
                    place.copy(down = from.down) != from -> {}
                    it != null && it != note -> fromHome(it, from)
                    it == null && Attached.isFile(link) -> noteBody.open(note, Rich.name(link))
                    else -> say(words.link.none(Rich.name(link).substringAfterLast('/')))
                }
            }
        }
    }

    override fun change(done: () -> Unit, what: (DayVault) -> Unit) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            val problem = withContext(Dispatchers.IO) { runCatching { what(DayVault(this@MainActivity, uri)) }.exceptionOrNull() }
            when (problem) {
                null -> done()
                else -> sayWhy(problem)
            }
            // Drawn again even when nothing changed: a box ticked on the screen goes back to what the note says.
            shown = null
            load()
        }
    }

    override fun changeOften(what: (DayVault) -> Unit) {
        if (prefs.vaultUri == null) return
        stepping++
        steps++
        lifecycleScope.launch {
            inVault(what)?.onFailure {
                sayWhy(it)
                // The number on the screen goes back to the note's.
                shown = null
            }
            if (--stepping == 0) load()
        }
    }

    override suspend fun <T> inVault(what: (DayVault) -> T): Result<T>? {
        val uri = prefs.vaultUri ?: return null
        return withContext(Dispatchers.IO) { runCatching { what(DayVault(this@MainActivity, uri)) } }
    }

    override fun goToMonth(folder: String, month: YearMonth) {
        months[folder] = month
        lifecycleScope.launch { load() }
    }

    override fun <T : Any> look(what: (DayVault) -> T, then: (T) -> Unit) {
        lifecycleScope.launch { then(inVault(what)?.onFailure(::sayWhy)?.getOrNull() ?: return@launch) }
    }

    override fun sayWhy(problem: Throwable) = say(
        when (problem) {
            is Refused -> words.refused.getValue(problem.why)
            is DayVault.NoSuchNote -> words.gone
            is DayVault.NoTemplate -> words.noTemplate
            is DayVault.NameTaken -> words.nameTaken
            is DayVault.NoSuchFile -> words.files.gone
            else -> "${words.notSaved}: ${problem.message}"
        },
    )

    // --- The notebook: its cover, its page and its tabs --------------------------------------------------------------

    private fun build() {
        page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(32))
            // A task's box is wider than it looks: it starts a little before the text.
            clipToPadding = false
            clipChildren = false
        }
        val paperSheet = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                setColor(paper)
                val r = dp(14).toFloat()
                cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
            }
            clipToOutline = true
            paperScroll = TwiceTapped(this@MainActivity) { topBar.writes.also { if (it) write() } }.apply { isFillViewport = true; addView(page, MATCH_PARENT, WRAP_CONTENT) }
            addView(paperScroll, MATCH_PARENT, MATCH_PARENT)
            writer = PenText(this@MainActivity, line, PenColours(soft, C.accent, ink(0xFBE7A1, 0x5C4B14), ColorUtils.setAlphaComponent(soft, 40))).apply {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
                typeface = Typeface.create("serif", Typeface.NORMAL)
                setTextColor(C.text)
                gravity = Gravity.TOP or Gravity.START
                background = null
                setPadding(dp(20), dp(20), dp(20), dp(32))
                // Kept in the draft, not by the system.
                isSaveEnabled = false
                visibility = View.GONE
                doAfterTextChanged { writingPage.typed() }
            }
            addView(writer, MATCH_PARENT, MATCH_PARENT)
        }
        penBar = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            visibility = View.GONE
            for ((icon, name, press) in listOf(
                Triple(R.drawable.ic_title, words.pen.title, writer::title), Triple(R.drawable.ic_bold, words.pen.bold, writer::bold), Triple(R.drawable.ic_italic, words.pen.italic, writer::italic),
                Triple(R.drawable.ic_bullets, words.pen.list, writer::list), Triple(R.drawable.ic_box, words.pen.boxes, writer::boxes),
            )) addView(barButton(icon, name) { press() }.apply { isFocusable = false }, LinearLayout.LayoutParams(0, dp(48), 1f))
        }
        val cover = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(desk)
            addView(topBar.make())
            addView(paperSheet, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f).apply { setMargins(dp(8), 0, dp(8), 0) })
            addView(penBar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(sectionTabs.make(), LinearLayout.LayoutParams(MATCH_PARENT, dp(54)).apply { setMargins(dp(12), 0, dp(12), dp(6)) })
        }
        ViewCompat.setOnApplyWindowInsetsListener(cover) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(cover)
        ViewCompat.requestApplyInsets(cover)
    }

    override fun colourOf(folder: String) = sectionTabs.colour(folder)

    private fun settings() = startActivity(Intent(this, SyncActivity::class.java))

    // --- The page --------------------------------------------------------------------------------------------------------

    override fun draw(v: Shown) {
        page.removeAllViews()
        noteBody.titles.clear()
        val cooking = place.cooking && v is Reading && v.recipe != null
        page.keepScreenOn = cooking
        val writing = v is Writing
        topBar.show((v as? Writing)?.path,
            adds = v is Day || v is Home && v.day != null || v is Inbox && v.own != null || v is Notes && (newNotes.takes(v.divider) || !v.tasks?.lists.isNullOrEmpty() || v.tasks != null && reader.linear != null),
            writes = v is Day || !cooking && v is Reading && v.parts != null && v.closed == null && !v.odd && !v.moving,
            hasMore = !cooking && v is Reading && v.parts != null && (v.moves != null || v.takesFiles),
            opens = noteShown() != null,
            // Where there is room for it; the list of sections has it everywhere.
            finds = v is Home || v is Notes || v is Inbox)
        sectionTabs.view.showIf(!writing)
        penBar.showIf(writing)
        paperScroll.showIf(!writing)
        writer.showIf(writing)
        if (v is Writing) return writingPage.show(v, attachments.noteFor)
        writingPage.hideKeyboard()
        if (v is Notes) { v.drawn?.let { habitChips.drawn = it }; return dividerPage(v) }
        if (v is Reading) {
            if (cooking) return cookPage.show(v.path, v.recipe!!, reader.lists)
            readingPage.show(v)
            return topBar.showContents(noteBody.titles.size > 1, named = true)
        }
        if (v is Home) return homePage.show(v.today, v.day?.let { dayLine(it, v.layout.habits) }, v.home, v.pictures, v.layout, v.week)
        if (v is Inbox) return inboxPage.show(v)
        if (v is Finding) return findPage.show()
        if (v is Helping) return helpPage.show(v)
        if (v is Binned) return trashPage.show(v)
        if (v is Habits) return habitsPage.show(v)
        (v as? Day)?.from?.let(::backTo)
        dateHeading((v as? Day)?.date ?: LocalDate.now())
        when (v) {
            NoVault -> { message(words.chooseVault, words.chooseVaultButton) { settings() }; page.addView(row("❓  ${words.help.permissions}", C.accent) { help(Help.PERMISSIONS) }, column(12)) }
            OldPc -> message(words.updatePc, words.settings) { settings() }
            is Problem -> message("${words.cantRead}: ${v.why}", words.settings) { settings() }
            is NoNote -> if (v.makes) message(words.noNoteGit, words.makeDay) { change { it.createDay(v.date) } } else message(words.noNote, words.openObsidian) { openObsidian("obsidian://daily?vault=${ScreenText.encode(vaultName().orEmpty())}") }
            is Day -> dayPage.show(v)
            Finding, is Binned, is Habits, is Helping, is Home, is Inbox, is Notes, is Reading, is Writing -> {}
        }
    }

    override fun fromHome(path: String, from: Place, part: String?) {
        val to = Place(path.substringBefore('/', ""), path, from = from, part = part)
        if (!ScreenText.gmOnly(path)) return go(to)
        AlertDialog.Builder(this).setMessage(words.gmAsk).setPositiveButton(words.gmOpen) { _, _ -> go(to) }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** What Home says of the day. */
    private fun dayLine(d: Day, habits: List<DayHabit>): List<String> {
        val agenda = DayNote.agenda(d.note, d.clock)
        return words.dayLine(if (habits.isEmpty()) null else Glance.day(d.date, Glance.marks(d.note, habits), habits, d.targets), agenda, d.clock, agenda?.let { a -> d.tasks(a.tasks).count { !it.first.checked } } ?: 0)
    }

    // --- The dividers: their notes ----------------------------------------------------------------------------

    /** What can and can't be done here, and why. */
    private fun limits(d: Divider) = page.addView(text(listOfNotNull(words.onlyRead.takeIf { (shown as? Notes)?.tasks?.lists.isNullOrEmpty() }, words.onPc[d.kind]).joinToString(" "), 14f, soft).apply {
        setLineSpacing(0f, 1.15f)
        setPadding(dp(14), dp(12), dp(14), dp(12))
        background = shape(Color.TRANSPARENT, 8, line)
    }, column(14)).also {
        page.addView(row("❓  ${words.help.here}", C.accent) { help(when (d.kind) { "tasks" -> Help.HABITS; "issues" -> Help.LINEAR; "health" -> Help.MISSING; else -> Help.ADDING }) }, column(4))
    }

    // --- The help ---------------------------------------------------------------------------------------------------------------

    /** Opens the help, at one of its subjects or at the start, to come back here from. */
    private fun help(topic: Int? = null) {
        go(HELP.copy(from = if (place.folder == HELP.folder) place.from else here()))
        topic?.let(helpPage::openAt)
    }

    private fun dividerPage(v: Notes) {
        // A section with one area is that area.
        title(listOf(v.divider.icon, v.area?.areas?.singleOrNull()?.name?.ifEmpty { null } ?: title(v.divider)).filter(String::isNotEmpty).joinToString(" "))
        val cards = !v.titles.isNullOrEmpty() || !v.people.isNullOrEmpty() || !v.crafts?.projects.isNullOrEmpty() || !v.projects.isNullOrEmpty() ||
            v.games?.systems?.any { it.games.isNotEmpty() } == true || !v.sheets?.groups.isNullOrEmpty() || !v.recipes?.groups.isNullOrEmpty()
        if (cards) page.getChildAt(page.childCount - 1).let { name ->
            page.removeView(name)
            page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                addView(name, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(showAs(v.divider.folder))
            }, column())
        }
        val special = v.titles?.map { it.path } ?: v.people?.map { it.path } ?: v.tasks?.lists?.takeIf { it.isNotEmpty() }?.map { it.note }
            ?: v.crafts?.let { c -> c.projects.map { it.path } + c.patterns.map { it.path } }
            ?: v.projects?.map { it.path }
            ?: v.issues?.map { it.path }
            ?: v.recipes?.all?.map { it.path }
            ?: v.games?.placed?.toList()
            ?: v.spirit?.placed
            ?: v.area?.placed?.toList()
            ?: v.sheets?.let { v.notes.map { n -> n.path } }
            ?: v.health?.placed
            ?: v.month?.let { m -> m.undated.toSet().let { none -> v.notes.map { it.path }.filter { it !in none } } }
        if (special == null) limits(v.divider)
        if (v.notes.isEmpty() && v.issues == null && v.sheets?.groups.isNullOrEmpty()) quiet(if (v.people != null) words.noPeople else if (v.recipes != null) words.recipe.empty else words.empty)
        v.titles?.let { mediaPage.show(v.divider, it, v.pictures) }
        v.people?.let { peoplePage.show(v.divider, it, v.pictures, v.today) }
        v.month?.let { calendarPage.show(v.divider, it, v.makesDays) }
        v.crafts?.let { craftsPage.show(v.divider, it, v.pictures) }
        v.recipes?.let { recipesPage.show(v.divider, it, v.facts, v.pictures) }
        v.projects?.let { projectsPage.show(v.divider, it) }
        v.issues?.let { all -> reader.linear?.let { issuesPage.show(v.divider, it, all, v.coming, v.today) } }
        v.games?.let { gamesPage.show(v.divider, it) }
        v.spirit?.let { spiritualPage.show(v, v.divider, it, v.pictures, v.today, v.day?.let { day -> { habit -> habitChips.alone(day, habit) } }) }
        v.area?.let { areasPage.show(v, v.divider, it, v.notes) }
        v.sheets?.let { sheetsPage.show(v.divider, it, v.facts, v.notes) }
        v.health?.let { h ->
            val mine = v.day?.let { d -> d.layout.habits.filter { it.property in d.layout.health?.habits.orEmpty() && it.type != "text" }.map { habitChips.chip(d, it) } }
            healthPage.show(v, v.divider, h, v.today, mine.orEmpty())
        }
        if (special != null) v.tasks?.let(tasksPage::show)
        val rest = if (special == null) v.notes else special.toSet().let { s -> v.notes.filter { it.path !in s } }
        if ((v.health != null || v.spirit != null || v.area != null || !special.isNullOrEmpty()) && rest.any { it.folder == v.divider.folder }) heading(words.otherNotes)
        val facts = v.facts?.takeIf { special == null }
        val chosen = facts?.let { f -> filters(v.divider, f, words.fields.filter.latest) { c -> NoteFilters.left(rest, f, c, { it.path }, { it.name }).size } }
        noteLists(v, v.divider, rest) { some -> if (facts == null) some else NoteFilters.left(some, facts, chosen!!, { it.path }, { it.name }) }
        // Under the covers and the cards, which come first.
        if (special != null) limits(v.divider)
    }

    // After the page has gone to its top, as any that opens.
    override fun goDownTo(row: View) { paperScroll.post { paperScroll.post { paperScroll.scrollTo(0, Rect().also { paperScroll.offsetDescendantRectToMyCoords(row, it) }.top) } } }

    override fun redraw(v: Shown) { val at = paperScroll.scrollY; draw(v); if (at > 0) paperScroll.post { paperScroll.scrollTo(0, at); stayAt(at) } }

    override fun within(box: LinearLayout, draw: () -> Unit) {
        val whole = page
        box.removeAllViews()
        page = box
        try { draw() } finally { page = whole }
    }

    // --- The search in all the notes ------------------------------------------------------------------------------------------

    /** Opens the search, with nothing in it yet. */
    private fun find() {
        findPage.clear()
        go(FIND)
    }

    /** The first few, and the rest when asked for. */
    override fun <T> some(key: String, all: List<T>, few: Int, v: Shown, show: (List<T>) -> Unit) {
        val whole = key in opened || all.size <= few + 1
        if (all.isNotEmpty()) show(if (whole) all else all.take(few))
        if (!whole) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; redraw(v) }, column())
    }

    /** A day, on a button that opens its note. */
    private fun dayPill(d: LocalDate, s: String, says: String) = pill(s, says) {
        val note = (shown as? Notes)?.day?.layout?.note(d) ?: prefs.vaultUri?.let { DayVault(this, it).layout?.note(d) }
        dividers.filter { it.folder.isNotEmpty() && note?.startsWith("${it.folder}/") == true }.maxByOrNull { it.folder.length }?.let { go(Place(it.folder, note)) }
    }

    override fun askPhoto(note: String) = attachments.ask(note, Goes.PHOTOS, file = false)

    private var undo: View? = null

    override fun offerUndo(said: String, onUndo: () -> Unit) {
        val sheet = paperScroll.parent as FrameLayout
        fun away() { undo?.let(sheet::removeView); undo = null }
        away()
        val bar = LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            background = shape(paper, 12, edge)
            elevation = dp(6).toFloat()
            setPadding(dp(16), dp(4), dp(6), dp(4))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            addView(text(said, 15f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(text(words.moves.undo, 15f, C.accent, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                minHeight = dp(48)
                setPadding(dp(14), 0, dp(14), 0)
                taps(Color.TRANSPARENT, 8) { away(); onUndo() }
            })
        }
        undo = bar
        sheet.addView(bar, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM).apply { setMargins(dp(12), 0, dp(12), dp(12)) })
        bar.postDelayed({ if (undo === bar) away() }, UNDO_FOR)
    }

    override fun pickFolder(name: String, sections: List<Divider>, takes: (String) -> Boolean, onPick: (Divider, String) -> Unit) {
        val uri = prefs.vaultUri ?: return
        val w = words.moves
        AlertDialog.Builder(this).setTitle(name).setItems(sections.map { d -> listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString("  ") }.toTypedArray()) { _, i ->
            val d = sections[i]
            lifecycleScope.launch {
                val folders = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).let { v -> v.folders(d.folder).filter { v.layout?.moves?.takes(it) != false } } }.getOrDefault(listOf(d.folder)) }.filter(takes)
                if (folders.isEmpty()) return@launch say(w.only)
                if (folders.size == 1 && folders[0] == d.folder) return@launch onPick(d, d.folder)
                AlertDialog.Builder(this@MainActivity).setTitle(w.whichFolder).setItems(folders.map { f -> f.removePrefix(d.folder).trim('/').replace("/", " / ").ifEmpty { w.noFolder } }.toTypedArray()) { _, j -> onPick(d, folders[j]) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            }
        }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** Goes to a part of the note: on the page, or in the text being written, with the cursor there. */
    private fun contents() {
        val written = if (shown is Writing) Contents.of(writer.text.toString()) else null
        val names = written?.map { it.text } ?: noteBody.titles.map { it.first.title }
        val deep = Contents.depths(written?.map { it.level } ?: noteBody.titles.map { it.first.level })
        AlertDialog.Builder(this).setTitle(words.pen.contents).setItems(names.mapIndexed { i, name ->
            SpannableString(name).apply { setSpan(LeadingMarginSpan.Standard(dp(16) * deep[i]), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
        }.toTypedArray<CharSequence>()) { _, i ->
            if (written != null) writer.goTo(written[i].at) else noteBody.titles.getOrNull(i)?.second?.let { paperScroll.smoothScrollTo(0, it.top - dp(8)) }
        }.create().asPaper()
    }

    override fun make(d: Divider, m: Make) = newNotes.ask(d, m)

    /** The note on the page, for Obsidian to open: the day's, or the one being read. */
    private fun noteShown(): String? = when (val v = shown) {
        is Day -> v.layout.note(v.date)
        // The vault has a Home of its own, which the PC fills in for Obsidian.
        is Home -> v.layout.home
        is Reading -> v.path.takeIf { v.parts != null }
        else -> null
    }

    private fun dateHeading(date: LocalDate) {
        val l = words.locale
        val weekday = date.format(DateTimeFormatter.ofPattern("EEEE", l)).replaceFirstChar { it.titlecase(l) }
        page.addView(text(weekday, 28f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) })
        page.addView(text(longDay(date), 16f, soft, Typeface.SERIF))
    }

    private fun message(s: String, button: String, onTap: () -> Unit) {
        page.addView(text(s, 16f).apply { setLineSpacing(0f, 1.2f) }, column(24))
        page.addView(text(button, 16f, C.onAccent, Typeface.DEFAULT_BOLD).apply {
            gravity = Gravity.CENTER
            minHeight = dp(52)
            setPadding(dp(16), dp(12), dp(16), dp(12))
            taps(C.accent, 8, onTap = onTap)
        }, column(20))
    }

    /** The + at the top: what is added depends on the page. */
    private fun add() {
        val l = reader.linear
        val v = shown
        if (v is Inbox) return plusButton.quickNote()
        if (v is Notes) return if (v.issues != null && l != null) issuesPage.new(l) else if (v.tasks != null) plusButton.taskOrIssue(v.tasks.lists, l) else if (v.recipes != null) recipesPage.new(v.divider, v.recipes) else newNotes.choose(v.divider)
        (v as? Day ?: (v as? Home)?.day)?.let { plusButton.inDay(it, l) }
    }

    private companion object {
        const val REREAD = 15_000L
        /** How long a page may take before it says it's being read, in ms. */
        const val WAIT = 300L
        /** How long a deleted note can be brought back with a tap. */
        const val UNDO_FOR = 15_000L
        const val STATE_PLACE = "place"
        const val STATE_OPENED = "opened"
    }
}
