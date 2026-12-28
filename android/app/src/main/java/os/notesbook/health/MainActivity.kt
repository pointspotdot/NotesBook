// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.app.DatePickerDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.text.SpannableString
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.LeadingMarginSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import android.webkit.MimeTypeMap
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.FilterField
import os.notesbook.health.log.Facts
import os.notesbook.health.log.Chosen
import os.notesbook.health.log.Attached
import os.notesbook.health.log.Capture
import os.notesbook.health.log.Captures
import os.notesbook.health.log.Recipe
import os.notesbook.health.log.RecipeText
import os.notesbook.health.log.Recipes
import os.notesbook.health.log.RecipesPage
import os.notesbook.health.log.Box
import os.notesbook.health.log.InNote
import os.notesbook.health.log.Closed
import os.notesbook.health.log.DatedGame
import os.notesbook.health.log.DayHabit
import os.notesbook.health.log.Area
import os.notesbook.health.log.AreaCard
import os.notesbook.health.log.AreaPage
import os.notesbook.health.log.Areas
import os.notesbook.health.log.Sheet
import os.notesbook.health.log.Sheets
import os.notesbook.health.log.SheetsPage
import os.notesbook.health.log.Seen
import os.notesbook.health.log.Search
import os.notesbook.health.log.FoundNote
import os.notesbook.health.log.HomeDay
import os.notesbook.health.log.HomePage
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.Help
import os.notesbook.health.log.Issue
import os.notesbook.health.log.Issues
import os.notesbook.health.log.LinearLayout as Linear
import os.notesbook.health.log.DayMarks
import os.notesbook.health.log.HabitRecord
import os.notesbook.health.log.AreaFolders
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Said
import os.notesbook.health.log.Rich
import os.notesbook.health.log.WhoWith
import os.notesbook.health.log.With
import os.notesbook.health.log.WeekDates
import os.notesbook.health.log.WeekProject
import os.notesbook.health.log.Weeks
import os.notesbook.health.log.Look
import os.notesbook.health.log.DayTask
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.DayText
import os.notesbook.health.log.Game
import os.notesbook.health.log.Games
import os.notesbook.health.log.GameNote
import os.notesbook.health.log.GamesPage
import os.notesbook.health.log.Make
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Event
import os.notesbook.health.log.NewGame
import os.notesbook.health.log.NewGames
import os.notesbook.health.log.FieldKind
import os.notesbook.health.log.NoteField
import os.notesbook.health.log.ProjectType
import os.notesbook.health.log.NoteFields
import os.notesbook.health.log.NoteText
import os.notesbook.health.log.OracleChoice
import os.notesbook.health.log.People
import os.notesbook.health.log.AboutPerson
import os.notesbook.health.log.NextBirthday
import os.notesbook.health.log.NoteTable
import os.notesbook.health.log.Grid
import os.notesbook.health.log.Contents
import os.notesbook.health.log.Side
import os.notesbook.health.log.Person
import os.notesbook.health.log.Piece
import os.notesbook.health.log.Part
import os.notesbook.health.log.MoveDone
import os.notesbook.health.log.MoveKind
import os.notesbook.health.log.MoveLayout
import os.notesbook.health.log.MoveRequest
import os.notesbook.health.log.Moves
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.RoleTasks
import os.notesbook.health.log.Refused
import os.notesbook.health.log.CalendarDay
import os.notesbook.health.log.CalendarMonth
import os.notesbook.health.log.Craft
import os.notesbook.health.log.Crafts
import os.notesbook.health.log.CraftsPage
import os.notesbook.health.log.HealthDay
import os.notesbook.health.log.HealthMonth
import os.notesbook.health.log.Appointment
import os.notesbook.health.log.HealthNotes
import os.notesbook.health.log.HealthPage
import os.notesbook.health.log.PlanWorkout
import os.notesbook.health.log.Course
import os.notesbook.health.log.HowItWent
import os.notesbook.health.log.Medication
import os.notesbook.health.log.MonthNote
import os.notesbook.health.log.CraftPattern
import os.notesbook.health.log.PatternLink
import os.notesbook.health.log.LoggedWorkout
import os.notesbook.health.log.Project
import os.notesbook.health.log.Drawn
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.Shelf
import os.notesbook.health.log.Deck
import os.notesbook.health.log.DrawnThing
import os.notesbook.health.log.Sabbat
import os.notesbook.health.log.Spirit
import os.notesbook.health.log.SpiritPage
import os.notesbook.health.log.TaskPage
import os.notesbook.health.log.Title
import os.notesbook.health.log.LinksHere
import os.notesbook.health.log.Trash
import java.io.File
import java.text.Normalizer
import java.time.Instant
import java.util.UUID
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/**
 * The notebook on the phone, open at Today: the day's note in the vault (the one Obsidian opens), with its habits, agenda,
 * tasks, media and words. What is ticked, typed or added here is written in that note at once (DayVault). Below are the
 * open divider and the list of them all: Today, and the vault's, whose notes are read, ticked and written here. The gear opens the settings and the health
 * data's sync (SyncActivity).
 */
class MainActivity : ComponentActivity() {
    private val night by lazy { (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES }
    private val C by lazy { if (night) Palette.DARK else Palette.LIGHT }

    /** The notebook's own colours (notebook.css). */
    private fun ink(light: Long, dark: Long) = (0xFF000000L or if (night) dark else light).toInt()
    private val desk by lazy { ink(0x2C2C33, 0x131316) }
    private val paper by lazy { ink(0xFFFDF9, 0x26262C) }
    private val soft by lazy { ink(0x5F5A63, 0xB0AAAD) }
    private val line by lazy { ink(0xE4DCCB, 0x3D3D46) }
    private val edge by lazy { ink(0xA79D88, 0x74747F) }
    private val doneFill by lazy { ink(0xE8F1E7, 0x27382B) }

    private val prefs by lazy { Prefs(this) }
    private var words = Words.EN
    private lateinit var page: LinearLayout
    private lateinit var plus: View
    private lateinit var tabs: LinearLayout
    private lateinit var paperScroll: ScrollView
    private lateinit var barTitle: TextView
    private lateinit var writer: PenText
    /** Bold, lists and the rest, under what is being written. */
    private lateinit var penBar: View
    /** The top's buttons for a page, for a note that can be written in, and while writing. */
    private lateinit var pageButtons: List<View>
    private lateinit var pencil: View
    private lateinit var contents: View
    private lateinit var more: View
    private lateinit var toObsidian: View
    private lateinit var glass: View
    private lateinit var writeButtons: List<View>

    /** What is on the page now: nothing is redrawn while it stays the same. */
    private sealed interface Shown
    private object NoVault : Shown
    private object OldPc : Shown
    /** The search in all the notes: what it found comes to it by itself. */
    private object Finding : Shown
    /** Every habit's days, and how long each has been kept up. */
    private data class Habits(val today: LocalDate, val marks: Map<LocalDate, DayMarks>, val records: List<HabitRecord>, val targets: Map<String, Double>, val layout: DayLayout) : Shown
    private data class Problem(val why: String) : Shown
    /** The help the app carries; [linear]: whether its issues are used. */
    private data class Helping(val linear: Boolean) : Shown
    /** What waits to be filed: in the vault's inbox (null without one), and in each area's. */
    private data class Inbox(val own: List<DayVault.Listed>?, val areas: List<DayVault.Waiting>) : Shown
    /** The deleted notes. */
    private data class Binned(val notes: List<Trash.Gone>) : Shown
    /** [makes]: whether the day's note can be made here. */
    private data class NoNote(val date: LocalDate, val makes: Boolean) : Shown
    private data class Day(val date: LocalDate, val note: String, val clock: String, val layout: DayLayout, val targets: Map<String, Double>, /** The name of its note, to go back to: null in Today. */ val from: String? = null,
        /** How many notes wait in the inboxes, only today. */ val inbox: Int = 0,
        /** What the lists say of the tasks now, only today. */ val listed: Map<String, ListTask> = emptyMap()) : Shown {
        fun tasks(all: List<DayTask>) = TaskPage.inDay(all, listed, date)
    }

    /** [titles] on a shelf's page, [people] on the people's, with the [pictures] of their notes: null on the others, where the notes are only listed. */
    private data class Notes(
        val divider: Divider, val notes: List<DayVault.Listed>, val titles: List<Title>? = null, val people: List<Person>? = null, val pictures: Map<String, Uri> = emptyMap(),
        /** The birthdays' countdown changes with it. */
        val today: LocalDate = LocalDate.now(),
        /** What its notes can be found by, on the pages that are only a list. */
        val facts: Facts? = null,
        /** On the lists' page. */
        val tasks: TaskPage? = null,
        /** On the calendar's page; [makesDays]: whether a day's note can be made here. */
        val month: CalendarMonth? = null, val makesDays: Boolean = false,
        /** On the crafts' page. */
        val crafts: CraftsPage? = null,
        /** On the recipes' page. */
        val recipes: RecipesPage? = null,
        /** On the projects' page. */
        val projects: List<Project>? = null,
        /** On the games' page. */
        val games: GamesPage? = null,
        /** On the Linear issues' page, with the words of those on their way there. */
        val issues: List<Issue>? = null, val coming: List<String> = emptyList(),
        /** On the page of an association or a job. */
        val area: AreaPage? = null,
        /** On the loose sheets' page, and on the one to look things up in. */
        val sheets: SheetsPage? = null,
        /** On the draws' page, with what the day's habits link to. */
        val spirit: SpiritPage? = null, val drawn: Pair<Map<String, Drawn>, Map<String, Uri>>? = null,
        /** On the health page, with today's note for its habits. */
        val health: HealthPage? = null, val day: Day? = null,
    ) : Shown
    /** Everything at a glance; [day]: today, null without its note. */
    private data class Home(val today: LocalDate, val day: Day?, val home: HomePage, val pictures: Map<String, Uri>, val layout: DayLayout, val week: DayVault.LastWeek?) : Shown
    private data class Reading(val divider: Divider, val path: String, val facts: List<Pair<String, Said>>, val parts: List<Part>?, val closed: Closed? = null, val odd: Boolean = false, /** What a craft project is, and its photo. */ val craft: Pair<Craft, Uri?>? = null, val photos: List<Uri> = emptyList(), val project: Project? = null,
        /** What the PC was asked to do with its name or its place, and how that went; [movedTo]: where it is here by now. */
        /** What its note says as a game's, in a section of games. */ val game: GameNote? = null, val asked: Pair<MoveRequest, MoveDone?>? = null, val movedTo: String? = null, /** It can be asked for. */ val moves: MoveLayout? = null, /** It waits in the vault's inbox. */ val inbox: Boolean = false,
        /** What its note says as a Linear issue's. */ val issue: Issue? = null, /** What can be filled in at its top. */ val fields: List<NoteField> = emptyList(), /** What else could be; null when it isn't written in. */ val offers: List<NoteField>? = null, val recipe: RecipeNote? = null, /** It's a week's review. */ val week: DayVault.WeekNote? = null) : Shown {
        /** Between two names or places: nothing is written in it. */
        val moving get() = asked != null && asked.second?.why == null
        /** A day's go in where it's written, beside its words. */
        val takesFiles get() = parts != null && closed == null && !odd && !moving
    }
    private data class RecipeNote(val facts: Map<String, String>, val its: RecipeText, val photo: Uri?)
    /** A note being written: [text] as it was opened, from the note as it said [base]. */
    private data class Writing(val folder: String?, val path: String, val base: String, val text: String, /** The day it's the text of. */ val day: DayText? = null) : Shown {
        /** The whole note, with what is written now. */
        fun whole(now: String) = day?.with(now) ?: now
    }

    private var shown: Shown? = null
    private var dividers: List<Divider> = emptyList()
    /** The synced lists in the settings' order, which gives each its colour. */
    @Volatile private var syncedLists: List<DayTaskList> = emptyList()
    /** How many notes wait to be filed, in all the inboxes; null when there is none. */
    @Volatile private var waits: Int? = null
    private var waitsSaid: Int? = null
    /** Linear's teams and states, as the PC says them; null without it. */
    @Volatile private var linear: Linear? = null

    /** Where the notebook is open: a divider's folder (null: Today), and the note of it being read, or written (a day's: filled in, as in Today; [text]: what is written in it). */
    private data class Place(val folder: String? = null, val note: String? = null, val writing: Boolean = false, val text: Boolean = false, /** Opened from Today, from Home or from another note, which is where it goes back to. */ val from: Place? = null,
        /** How far down that note was. */ val down: Int = 0, /** The recipe of the note, to cook from. */ val cooking: Boolean = false) {
        /** Where to go back to from writing: the note, or the day's page. */
        fun written() = if (!text) copy(writing = false) else if (folder == null) Place() else copy(writing = false, text = false)
    }
    private var place = Place()
    /** How far down a divider's list was, to go back to from a note. */
    private var listAt = 0
    /** The folders whose notes are all shown. */
    private val opened = mutableSetOf<String>()
    /** The tab the shelf is on: a kind of title, or null for what was used lately. */
    private var onlyKind: String? = null
    /** The only list the tasks' page shows, by its note, or null for all; and what was ticked there, which stays in its part. */
    private var onlyList: String? = null
    /** What is looked for in all the notes, what was found with it (null: still looking), and the looking itself. */
    private var finding = ""
    private var found: Pair<String, List<FoundNote>>? = null
    private var looking: Job? = null
    /** What is looked for in the sheets. */
    private var lookFor = ""
    private val ticked = mutableSetOf<String>()
    /** The note a photo or a file is being chosen for, and where in it: the camera may close this app meanwhile. */
    private var photoFor: String? = null
    private var photoGoes = Goes.END
    /** Where the cursor was, and the links that came before the text was back on the screen. */
    private var writingAt = -1
    private val linksToWrite = mutableListOf<String>()
    private val camera = registerForActivityResult(ActivityResultContracts.TakePicture()) { took -> if (took) keep(cameraUri(), photo = true) else cameraFile().delete() }
    private val gallery = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let { photo -> keep(photo, photo = true) } }
    private val anyFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { file -> keep(file, photo = false) } }
    /** The projects as their page opened with them. */
    private var cardOrder: List<String> = emptyList()
    /** Rows tapped that aren't in their note yet, and how many were tapped in all. */
    private var stepping = 0
    private var steps = 0
    /** The month each calendar was left on, by its folder, and the day without a note that was tapped. */
    private val months = mutableMapOf<String, YearMonth>()
    private var emptyDay: LocalDate? = null
    /** The images of what the day's cards name, by name: read after the day itself, which doesn't wait for them. */
    private var dayCovers: Map<String, Uri> = emptyMap()
    /** And what kind of title each is: a series and a film are both watched. */
    private var dayKinds: Map<String, String> = emptyMap()
    /** The day's albums, by their notes' names. */
    private var dayAlbums: Map<String, Title> = emptyMap()
    /** The same for what its habits link to, by the link, and their pictures, by note. */
    private var dayDrawn: Pair<Map<String, Drawn>, Map<String, Uri>> = emptyMap<String, Drawn>() to emptyMap()
    /** The days the rune or the card being read was drawn, by its note. */
    private var daysDrawn: Pair<String, List<LocalDate>?>? = null
    /** What the vault says of the person whose note was last open. */
    private var aboutPerson: Pair<String, AboutPerson?>? = null
    /** The notes the one being read links to, by its note and its links. */
    /** The notes that link to the open one, each with its day when it's a day's. */
    private var linksHere: Pair<String, List<Pair<LinksHere.From, LocalDate?>>>? = null
    private var linked: Pair<Pair<String, List<String>>, List<String>>? = null
    private val goBack = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = back()
    }

    /** The pencil: the note's text, or a day's page as in Today; today's is Today itself. */
    private fun write() {
        (shown as? Day)?.let { d -> d.layout.note(d.date)?.let { go(Place(place.folder, it, writing = true, text = true, from = place.from)) }; return }
        if (place.note == null) return
        go(place.copy(writing = true))
    }

    private fun back() = if (place.folder == HELP.folder) go(place.from ?: Place(), backTo = place.from?.down ?: 0) else if (place.cooking) go(place.copy(cooking = false)) else if (place.text || place.writing && shown is Writing) stopWriting() else if (place.writing) go(place.written()) else go(if (place.note != null) place.from ?: Place(place.folder) else Place(), backTo = if (place.note != null) place.from?.takeIf { it.note != null }?.down ?: listAt else 0)

    private fun go(to: Place, backTo: Int = 0) {
        if (to.note != null && place.note == null) listAt = paperScroll.scrollY
        if (to.folder != place.folder) { opened.clear(); onlyKind = null; onlyList = null; lookFor = ""; ticked.clear(); emptyDay = null }
        cardOrder = emptyList()
        place = to
        goBack.isEnabled = to != Place()
        shown = null
        lifecycleScope.launch {
            // A long section takes a moment the first time: the page before it doesn't stay under its tab meanwhile.
            val waiting = launch { delay(WAIT); if (shown == null && to == HOME) { page.removeAllViews(); homeTitle(LocalDate.now()); quiet(words.reading) } else if (shown == null) dividers.find { it.folder == to.folder }?.let { d -> page.removeAllViews(); title(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" ")); quiet(words.reading) } }
            load()
            waiting.cancel()
            paperScroll.post { paperScroll.scrollTo(0, backTo); if (backTo > 0) stayAt(backTo) }
        }
        showTabs()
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
        savedInstanceState?.getStringArray(STATE_PLACE)?.let { place = Place(it[0], it[1], it[2] == "writing", it[3] != null, cooking = it[2] == "cooking", from = when (val from = it.getOrNull(4)) { null -> null; "home" -> HOME; "inbox" -> INBOX; "find" -> FIND; "habits" -> HABITS; "today" -> Place(); else -> Place(from.substringBefore('/', ""), from) }); finding = it.getOrNull(5).orEmpty() }
        // The screen turned, or went dark: what was open stays open.
        savedInstanceState?.getStringArrayList(STATE_OPENED)?.let(opened::addAll)
        savedInstanceState?.getStringArray(STATE_PHOTO)?.let { photoFor = it[0]; photoGoes = Goes.valueOf(it[1] ?: "END"); writingAt = it[2]?.toInt() ?: -1 }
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
        outState.putStringArray(STATE_PHOTO, arrayOf(photoFor, photoGoes.name, "$writingAt"))
        outState.putStringArray(STATE_PLACE, arrayOf(place.folder, place.note, if (place.writing) "writing" else if (place.cooking) "cooking" else null, if (place.text) "text" else null, when (place.from) { null -> null; HOME -> "home"; INBOX -> "inbox"; FIND -> "find"; HABITS -> "habits"; else -> place.from?.note ?: "today" }, finding))
    }

    override fun onPause() {
        keepDraft()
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

    // --- Reading the day ------------------------------------------------------------------------------------------

    private suspend fun load() {
        // What is being written isn't read again: it is joined with the note when it's saved.
        if (place.writing && shown is Writing) return
        val at = place
        val before = steps
        val (next, all) = withContext(Dispatchers.IO) { read(at) }
        // Another tab was tapped meanwhile: its own reading is on the way.
        if (at != place) return
        // It would put a row just tapped back: the last tap reads it all again.
        if (stepping > 0 || before != steps) return
        // Neither is a month that isn't the one asked for any more.
        if (next is Notes && next.month != null && next.month.month != monthOf(next.divider)) return
        if (next is Home && next.home.month != (months[HOME.folder] ?: YearMonth.now())) return
        // The PC gave it another name or place: it's read on from there.
        if (next is Reading && next.movedTo != null) {
            val to = all.orEmpty().filter { it.folder.isEmpty() || next.movedTo.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }
            return go(at.copy(folder = to?.folder ?: at.folder, note = next.movedTo, writing = false))
        }
        val language = Words.of(prefs.language)
        if (all != null && (all != dividers || waits != waitsSaid)) { dividers = all; waitsSaid = waits; showTabs() }
        if (next == shown && language === words) return
        if (language !== words) { words = language; build() }
        val sameThing = shown != null && next !is Writing
        shown = next
        if (sameThing) redraw(next) else draw(next)
        (next as? Day)?.let(::findCovers)
        (next as? Reading)?.let { findDrawn(it); findLinked(it); findPerson(it); findLinksHere(it) }
    }

    private fun findCovers(d: Day) {
        val names = DayNote.MEDIA.flatMap { DayNote.list(d.note, it) }.map(DayNote::key).toSet()
        val uri = prefs.vaultUri
        val links = d.layout.habits.flatMap { h -> DayNote.links(d.note, h).map { it to h.property } }.toMap()
        if (names.isEmpty() && links.isEmpty() || uri == null) return
        lifecycleScope.launch {
            val (covers, drawn, albums) = withContext(Dispatchers.IO) {
                val vault = DayVault(this@MainActivity, uri)
                Triple(if (names.isEmpty()) dayCovers to dayKinds else runCatching { vault.covers(names) }.getOrDefault(dayCovers to dayKinds),
                    if (links.isEmpty()) dayDrawn else runCatching { vault.drawn(links) }.getOrDefault(dayDrawn),
                    if (names.isEmpty()) dayAlbums else runCatching { vault.albums(names) }.getOrDefault(dayAlbums))
            }
            if (covers == dayCovers to dayKinds && drawn == dayDrawn && albums == dayAlbums) return@launch
            dayAlbums = albums
            dayCovers = covers.first
            dayKinds = covers.second
            dayDrawn = drawn
            shown?.let { if (it is Day) redraw(it) }
        }
    }

    /** The days a rune or a card was drawn: every day is read for it, so its note doesn't wait. */
    private fun findDrawn(r: Reading) {
        val uri = prefs.vaultUri
        if (r.divider.spirit == null || uri == null) return
        lifecycleScope.launch {
            val days = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).drawnDays(r.path, r.divider, LocalDate.now()) }.getOrNull() }
            if (daysDrawn == r.path to days) return@launch
            daysDrawn = r.path to days
            if (shown === r) redraw(r)
        }
    }

    /** The days together and the notes that speak of a person: every note is read for it, so theirs doesn't wait. */
    private fun findPerson(r: Reading) {
        val uri = prefs.vaultUri
        if (r.divider.kind != "people" || r.parts == null || uri == null) return
        lifecycleScope.launch {
            val about = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).person(r.path, r.divider.folder, LocalDate.now()) }.getOrNull() }
            if (aboutPerson == r.path to about) return@launch
            aboutPerson = r.path to about
            if (shown === r) redraw(r)
        }
    }

    /** Every note is read for it too. */
    private fun findLinksHere(r: Reading) {
        val uri = prefs.vaultUri
        if (r.parts == null || r.week != null || uri == null) return
        lifecycleScope.launch {
            val all = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).let { v -> v.linksHere(r.path).map { it to v.dayOf(it.note) } } }.getOrNull() } ?: return@launch
            if (linksHere == r.path to all) return@launch
            linksHere = r.path to all
            if (shown === r) redraw(r)
        }
    }

    /** Opens a note from the one on the page, to come back to it at the same place. */
    private fun openFrom(path: String) = fromHome(path, here())

    private fun here() = if (place.note == null) place else place.copy(down = paperScroll.scrollY)

    /** Opens the note of a title or of someone in the day, to come back to the day from. */
    private fun openFromDay(d: Day, item: String) = d.layout.note(d.date)?.let { follow(it, DayNote.link(item)) }

    private fun linksOf(r: Reading): List<String> = (r.facts.flatMap { it.second.marks } + r.parts.orEmpty().flatMap { p -> p.marks.values.flatten() + p.tables.values.flatMap { it.marks } })
        .filter { it.look == Look.LINK && !Rich.isWeb(it.link) }.map { it.link }.distinct()

    /** The notes it links to that are here, for the list at its end: every folder is looked through, so the note doesn't wait. */
    private fun findLinked(r: Reading) {
        val uri = prefs.vaultUri ?: return
        val key = r.path to linksOf(r)
        if (key.second.isEmpty() || linked?.first == key) return
        lifecycleScope.launch {
            val all = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).linked(r.path, key.second) }.getOrNull() } ?: return@launch
            linked = key to all.filterNotNull().distinct().filter { it != r.path }
            if (shown === r && linked?.second?.isNotEmpty() == true) redraw(r)
        }
    }

    /** Opens what a link in a note names, to come back to the note from. */
    private fun follow(note: String, link: String) {
        if (Rich.isWeb(link)) return openWeb(link)
        val uri = prefs.vaultUri ?: return
        val from = here()
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).linked(note, listOf(link)).single() } }.onFailure(::sayWhy).onSuccess {
                when {
                    // Something else was opened meanwhile.
                    place.copy(down = from.down) != from -> {}
                    it != null && it != note -> fromHome(it, from)
                    it == null && Attached.isFile(link) -> openNamed(note, Rich.name(link))
                    else -> say(words.link.none(Rich.name(link).substringAfterLast('/')))
                }
            }
        }
    }

    /** Words with their bold, their links and the rest. */
    private fun rich(note: String, s: Said): CharSequence = if (s.marks.isEmpty()) s.text else SpannableString(s.text).apply {
        for (m in s.marks) {
            fun put(span: Any) = setSpan(span, m.from, m.to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            when (m.look) {
                Look.BOLD -> put(StyleSpan(Typeface.BOLD))
                Look.ITALIC -> put(StyleSpan(Typeface.ITALIC))
                Look.STRIKE -> put(StrikethroughSpan())
                Look.HIGHLIGHT -> put(BackgroundColorSpan(ink(0xFBE7A1, 0x5C4B14)))
                Look.CODE -> { put(TypefaceSpan("monospace")); put(BackgroundColorSpan(ColorUtils.setAlphaComponent(soft, 40))) }
                Look.LINK -> put(object : ClickableSpan() {
                    override fun onClick(widget: View) = follow(note, m.link)
                    override fun updateDrawState(ds: TextPaint) { ds.color = C.accent; ds.isUnderlineText = true }
                })
            }
        }
    }

    /** Its links open with a tap; the rest of it is still held to select, or taps what it is in. */
    @android.annotation.SuppressLint("ClickableViewAccessibility")
    private fun TextView.withLinks(): TextView = apply {
        if ((text as? Spanned)?.getSpans(0, text.length, ClickableSpan::class.java).isNullOrEmpty()) return@apply
        var down: ClickableSpan? = null
        fun at(e: android.view.MotionEvent): ClickableSpan? {
            val x = e.x - totalPaddingLeft + scrollX
            val y = e.y.toInt() - totalPaddingTop + scrollY
            val l = layout ?: return null
            val row = l.getLineForVertical(y)
            if (y < 0 || y > l.height || x < l.getLineLeft(row) || x > l.getLineRight(row)) return null
            val i = l.getOffsetForHorizontal(row, x)
            return (text as? Spanned)?.getSpans(i, i, ClickableSpan::class.java)?.firstOrNull()
        }
        setOnTouchListener { v, e ->
            when (e.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> { down = at(e); down != null }
                android.view.MotionEvent.ACTION_UP -> down?.let { if (at(e) === it) it.onClick(v); down = null; true } ?: false
                android.view.MotionEvent.ACTION_CANCEL -> { down = null; false }
                else -> down != null
            }
        }
    }

    /** What there is to show at a place, and the dividers (null: not known). */
    private fun read(at: Place): Pair<Shown, List<Divider>?> = try {
        val vault = prefs.vaultUri?.let { DayVault(this, it) }
        val layout = vault?.layout
        if (at.folder == HELP.folder && layout == null) Helping(false) to null
        else if (vault == null) NoVault to null
        else if (layout == null) OldPc to null
        else {
            if (prefs.language != layout.language) prefs.language = layout.language
            if (prefs.written != layout.written) prefs.written = layout.written
            syncedLists = layout.lists
            linear = layout.linear
            waits = vault.waiting()
            // The search finds notes that are in no divider too: the inbox's, or in one turned off.
            val divider = at.folder?.let { f -> layout.dividers.find { it.folder == f } ?: if (at.note != null) Search.apart(f) else null }
            (if (at.text && at.note != null) dayText(vault, layout, at.folder, at.note) else if (divider != null) inDivider(vault, layout, divider, at) else if (at.folder == FIND.folder) Finding else if (at.folder == TRASH.folder) Binned(vault.trashed()) else if (at.folder == HELP.folder) Helping(layout.linear != null) else if (at.folder == INBOX.folder) Inbox(vault.inbox(), vault.areaInboxes().filter { it.notes.isNotEmpty() }) else if (at.folder == HABITS.folder) LocalDate.now().let { now -> targets(vault, layout).let { t -> vault.habits(now, t).let { (marks, records) -> Habits(now, marks, records, t, layout) } } } else if (at.folder == HOME.folder) home(vault, layout) else today(vault, layout)) to layout.dividers
        }
    } catch (e: Exception) {
        (if (at.folder == HELP.folder) Helping(false) else Problem(e.message ?: e.javaClass.simpleName)) to null
    }

    /** What is written in a day, to go on with; without its note, the day says so itself. */
    private fun dayText(vault: DayVault, layout: DayLayout, folder: String?, note: String): Shown {
        val draft = Drafts.read(this)?.takeIf { it.note == note && it.day }
        val base = draft?.base ?: vault.read(note)?.let(NoteText::toEdit) ?: return Problem(words.gone)
        val day = DayText.of(draft?.text ?: base, layout.notesHeading)
        return Writing(folder, note, base, day.text, day)
    }

    private fun inDivider(vault: DayVault, layout: DayLayout, divider: Divider, at: Place): Shown {
        val note = at.note ?: return vault.notes(divider.folder).let { all ->
            when {
                divider.kind == "tasks" -> LocalDate.now().let { today -> Notes(divider, all, today = today, tasks = vault.tasks(today, ticked.toSet())) }
                divider.kind == "calendar" -> Notes(divider, all, month = vault.month(all, monthOf(divider)), makesDays = layout.template != null)
                divider.kind == "crafts" -> LocalDate.now().let { today -> vault.crafts(all, divider.folder, today).let { (crafts, pictures) -> Notes(divider, all, crafts = crafts, pictures = pictures, today = today) } }
                divider.kind == "recipes" -> {
                    val captures = runCatching { prefs.vaultUri?.let { VaultWriter(this, it).readCaptures() } }.getOrNull()
                    vault.recipes(all, divider, captures).let { (recipes, pictures) -> Notes(divider, all, recipes = recipes, pictures = pictures, facts = vault.facts(all, divider)) }
                }
                divider.kind == "projects" -> LocalDate.now().let { today -> Notes(divider, all, projects = vault.projects(all, today), today = today) }
                divider.kind == "issues" && layout.linear != null -> LocalDate.now().let { today -> vault.issues(all, today).let { (issues, coming) -> Notes(divider, all, issues = Issues.shown(issues, today), coming = coming, today = today) } }
                divider.kind == "systems" -> LocalDate.now().let { today -> Notes(divider, all, games = vault.games(all, divider.folder, today), today = today) }
                divider.kind == "health" && layout.health != null -> LocalDate.now().let { today -> Notes(divider, all, health = vault.health(all, monthOf(divider), today), day = today(vault, layout) as? Day, today = today) }
                divider.kind == "area" && divider.areas.isNotEmpty() -> LocalDate.now().let { today -> Notes(divider, all, area = vault.area(all, divider, today), today = today) }
                divider.kind == "sheets" || divider.kind == "misc" -> Notes(divider, all, sheets = vault.sheets(all, divider, divider.kind == "misc"), facts = if (divider.kind == "sheets") vault.facts(all, divider) else null)
                divider.kind == "list" && divider.folder.isNotEmpty() && !divider.archive -> Notes(divider, all, facts = vault.facts(all, divider))
                divider.kind == "spirit" && divider.spirit != null -> LocalDate.now().let { today ->
                    val day = today(vault, layout) as? Day
                    val links = day?.let { d -> layout.habits.flatMap { h -> DayNote.links(d.note, h).map { it to h.property } }.toMap() }.orEmpty()
                    vault.spirit(all, divider, today).let { (page, pictures) -> Notes(divider, all, spirit = page, pictures = pictures, day = day, drawn = vault.drawn(links), today = today) }
                }
                layout.media == null -> Notes(divider, all)
                divider.kind == "shelf" -> vault.shelf(all, divider).let { (titles, pictures) -> Notes(divider, all, titles = titles, pictures = pictures) }
                divider.kind == "people" -> LocalDate.now().let { today -> vault.people(all, divider.folder, today).let { (people, pictures) -> Notes(divider, all, people = people, pictures = pictures, today = today) } }
                else -> Notes(divider, all)
            }
        }
        val draft = if (at.writing) Drafts.read(this)?.takeIf { it.note == note } else null
        if (draft != null) return Writing(divider.folder, note, draft.base, draft.text)
        val now = vault.read(note)
        val last = layout.moves?.let { m -> vault.asked().lastOrNull { it.note == note }?.let { it to m.done(it) } }
        val settled = last != null && vault.settled(last.first)
        if (settled) last?.second?.note?.takeIf { (now == null || it.equals(note, ignoreCase = true)) && vault.has(it) }?.let { return Reading(divider, note, emptyList(), null, movedTo = it) }
        val asked = last?.takeIf { !settled }
        val text = now ?: return Reading(divider, note, emptyList(), null, asked = asked)
        val toEdit = NoteText.toEdit(text)
        val closed = layout.closed(note, text)
        // A day's page is the same one Today has.
        layout.dailyOf(note)?.let { return dayPage(vault, layout, it, text, from = title(divider)) }
        if (at.writing && toEdit != null && closed == null) return Writing(divider.folder, note, toEdit, toEdit)
        val mine = closed == null && toEdit != null && (asked == null || asked.second?.why != null)
        val craft = if (mine) vault.craft(note, text, divider.folder) else null
        val project = if (mine && craft == null && divider.kind == "projects") vault.project(note, text, divider.folder, LocalDate.now()) else null
        val shelf = layout.media?.takeIf { divider.kind == "shelf" || Shelf.play(note, text, it) != null }
        val template = if (mine) vault.templateOf(divider, note, text) else ""
        // Only a project has a kind.
        val types = if (divider.kind == "projects" && Regex("(?m)^status:").containsMatchIn(text)) divider.types.map { it.name } else emptyList()
        return Reading(divider, note, DayNote.saidFacts(text), DayNote.page(text), closed, odd = toEdit == null, craft = craft, photos = if (craft == null) emptyList() else vault.photos(note, text), project = project,
            asked = asked, moves = layout.moves?.takeIf { asked == null && closed == null && layout.dailyOf(note) == null && !it.stays(note) }, inbox = asked == null && layout.inInbox(note),
            game = if (mine && divider.kind == "systems") Games.read(note, text, layout.event) else null,
            issue = if (mine && layout.linear?.folder?.let { note.startsWith("$it/") } == true) Issues.read(note, text) else null,
            fields = if (mine) NoteFields.of(note, text, shelf, layout.event, template, types) else emptyList(),
            offers = if (mine) NoteFields.offers(note, text, shelf, layout.event, template, layout.media?.keys?.get("rating"), types) else null,
            recipe = if (divider.kind == "recipes" && mine) RecipeNote(Recipes.facts(text), Recipes.read(text), Recipes.of(note, text).cover?.let { vault.picture(note, it) }) else null,
            week = if (mine) vault.week(note, text, LocalDate.now(), ticked.toSet()) else null)
    }

    private fun home(vault: DayVault, layout: DayLayout): Shown {
        val now = LocalDate.now()
        val (home, pictures) = vault.home(months[HOME.folder] ?: YearMonth.now(), now, targets(vault, layout))
        return Home(now, today(vault, layout) as? Day, home, pictures, layout, vault.lastWeek(now))
    }

    private fun today(vault: DayVault, layout: DayLayout): Shown {
        val date = LocalDate.now()
        // Whoever opens first makes it, from the same template: the PC joins the two if it made one meanwhile. With Git they
        // would clash in the vault's sync, so there it is made only when asked.
        val text = vault.day(date) ?: if (layout.template == null || layout.git) null else runCatching { vault.createDay(date); vault.day(date) }.getOrNull()
        return dayPage(vault, layout, date, text ?: return NoNote(date, layout.template != null && layout.git))
    }

    /** The habits' goals, as the habits note says them. */
    private fun targets(vault: DayVault, layout: DayLayout): Map<String, Double> {
        val goals = layout.habitsNote.takeIf(String::isNotEmpty)?.let(vault::read).orEmpty()
        return layout.habits.mapNotNull { h ->
            val property = h.targetProperty ?: return@mapNotNull null
            (DayNote.property(goals, property)?.let(DayNote::number) ?: h.targetDefault)?.let { property to it }
        }.toMap()
    }

    private fun dayPage(vault: DayVault, layout: DayLayout, date: LocalDate, note: String, from: String? = null): Day {
        // Only today has events that are over: on another day, all of them are, or none.
        val clock = if (date == LocalDate.now()) LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")) else ""
        return Day(date, note, clock, layout, targets(vault, layout), from, if (from == null && date == LocalDate.now()) vault.waiting() ?: 0 else 0, if (date == LocalDate.now()) vault.listTasks() else emptyMap())
    }

    /** Does something in the vault off the main thread, then shows the day as it is; `why` it couldn't be is said. */
    private fun change(/** When it was. */ done: () -> Unit = {}, what: (DayVault) -> Unit) {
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

    private fun sayWhy(problem: Throwable) = say(
        when (problem) {
            is Refused -> words.refused.getValue(problem.why)
            is DayVault.NoSuchNote -> words.gone
            is DayVault.NoTemplate -> words.noTemplate
            is DayVault.NameTaken -> words.nameTaken
            is DayVault.NoSuchFile -> words.files.gone
            else -> "${words.notSaved}: ${problem.message}"
        },
    )

    private fun say(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

    // --- The notebook: its cover, its page and its tabs --------------------------------------------------------------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun text(s: String, size: Float, color: Int = C.text, face: Typeface? = null) = TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(color)
        face?.let { typeface = it }
    }

    private fun shape(fill: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = dp(radius).toFloat()
        stroke?.let { setStroke(dp(1), it) }
    }

    private fun View.taps(fill: Int, radius: Int, stroke: Int? = null, onTap: () -> Unit) {
        isClickable = true
        isFocusable = true
        background = RippleDrawable(ColorStateList.valueOf(C.ripple), shape(fill, radius, stroke), shape(Color.WHITE, radius))
        setOnClickListener { onTap() }
    }

    private fun column(top: Int = 0) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(top) }

    private fun build() {
        page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(32))
            // A task's box is wider than it looks: it starts a little before the text.
            clipToPadding = false
            clipChildren = false
        }
        plus = barButton(R.drawable.ic_add, words.add) { add() }.apply { visibility = View.GONE }
        val paperSheet = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                setColor(paper)
                val r = dp(14).toFloat()
                cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
            }
            clipToOutline = true
            paperScroll = TwiceTapped(this@MainActivity) { (pencil.visibility == View.VISIBLE).also { if (it) write() } }.apply { isFillViewport = true; addView(page, MATCH_PARENT, WRAP_CONTENT) }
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
                doAfterTextChanged { removeCallbacks(draftLater); postDelayed(draftLater, DRAFT_AFTER) }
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
        tabs = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        showTabs()
        val cover = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(desk)
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, 0, dp(8), 0)
                barTitle = text(getString(R.string.app_name), 17f, 0xFFECE6DA.toInt(), Typeface.create("serif", Typeface.BOLD)).apply {
                    setPadding(dp(20), 0, dp(12), 0)
                    maxLines = 1
                    ellipsize = android.text.TextUtils.TruncateAt.END
                }
                addView(barTitle, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                pencil = barButton(R.drawable.ic_edit, words.write) { write() }.apply { visibility = View.GONE }
                toObsidian = barButton(R.drawable.ic_open, words.openObsidian) { noteShown()?.let(::openNote) }.apply { visibility = View.GONE }
                glass = barButton(R.drawable.ic_search, words.find.find) { find() }.apply { visibility = View.GONE }
                pageButtons = listOf(refreshButton(), barButton(R.drawable.ic_settings, words.settings) { settings() })
                writeButtons = listOf(barButton(R.drawable.ic_time, words.pen.time) { writeTime() }, barButton(R.drawable.ic_attach, words.files.add) { noteBeingWritten()?.let { attach(it, Goes.TEXT) } }, barButton(R.drawable.ic_close, words.back) { stopWriting() }, barButton(R.drawable.ic_save, words.save) { save() }).onEach { it.visibility = View.GONE }
                contents = barButton(R.drawable.ic_contents, words.pen.contents) { contents() }.apply { visibility = View.GONE }
                more = barButton(R.drawable.ic_more, words.moves.more) { more() }.apply { visibility = View.GONE }
                for (b in listOf(plus, contents, more, pencil, toObsidian, glass) + pageButtons + writeButtons) addView(b, LinearLayout.LayoutParams(dp(48), dp(48)))
            })
            addView(paperSheet, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f).apply { setMargins(dp(8), 0, dp(8), 0) })
            addView(penBar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(tabs, LinearLayout.LayoutParams(MATCH_PARENT, dp(54)).apply { setMargins(dp(12), 0, dp(12), dp(6)) })
        }
        ViewCompat.setOnApplyWindowInsetsListener(cover) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(cover)
        ViewCompat.requestApplyInsets(cover)
    }

    /** A round button at the top right. */
    private fun barButton(icon: Int, description: String, onTap: () -> Unit) = ImageView(this).apply {
        setImageDrawable(getDrawable(icon)?.mutate()?.apply { setTint(0xFFECE6DA.toInt()) })
        scaleType = ImageView.ScaleType.CENTER
        contentDescription = description
        tooltipText = description
        // As wide as a finger, round and smaller to the eye.
        isClickable = true
        isFocusable = true
        background = RippleDrawable(ColorStateList.valueOf(C.ripple), null, InsetDrawable(shape(Color.WHITE, 20), dp(4)))
        setOnClickListener { onTap() }
    }

    /** Reads the note again now, rather than at the next look; it turns once, so the tap is seen even when nothing changed. */
    private fun refreshButton(): View {
        lateinit var button: View
        button = barButton(R.drawable.ic_refresh, words.refresh) {
            button.animate().rotationBy(360f).setDuration(500).start()
            lifecycleScope.launch { shown = null; load() }
        }
        return button
    }

    /** A divider's place, name and colour, as on the PC. */
    private class Tab(val label: String, val colour: Int, val to: Place)

    private fun allTabs() = listOfNotNull(if (dividers.isEmpty()) null else Tab("🏠 ${words.home.home}", ink(0xD9A78F, 0x7A4B36), HOME), Tab(words.today, ink(0xE88D74, 0x97503D), Place())) + dividers.mapIndexed { i, d ->
        // An older NotesBook on the PC doesn't say the colour: then its place gives it.
        val n = d.colour ?: if (d.archive || d.folder.isEmpty()) 0 else i % COLOURS.size + 1
        val (light, dark) = COLOURS.getOrNull(n - 1) ?: (0xB3ACA6L to 0x4F4A47L)
        Tab(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" "), ink(light, dark), Place(d.folder))
    } + listOfNotNull(waits?.let { n -> Tab("📥 ${words.area.inbox}" + if (n > 0) " · $n" else "", ink(0xC3BDB0, 0x5B574F), INBOX) })

    /** Below the page, all across it: Home, Today, the section that is open (or the last one that was), and the rest. */
    private fun showTabs() {
        tabs.removeAllViews()
        val all = allTabs()
        // An older NotesBook on the PC says no dividers: only Today.
        val fixed = all.filter { it.to == HOME || it.to == Place() }
        val finding = place.folder == FIND.folder || place.from == FIND
        val helping = place.folder == HELP.folder
        val binned = place.folder == TRASH.folder
        val open = if (finding || helping || binned) null else all.find { it.to.folder == place.folder } ?: all.find { it.to == INBOX && place.from == INBOX }
        // An empty Inbox stays there only while it's open.
        val empty = (waits ?: 0) == 0
        if (open != null && open !in fixed && !(empty && open.to == INBOX)) prefs.lastSection = open.to.folder
        val third = if (finding) Tab("🔍 ${words.find.find}", ink(0xD8D3C8, 0x45434A), FIND) else if (helping) Tab("❓ ${words.help.help}", ink(0xD8D3C8, 0x45434A), HELP) else if (binned) Tab("🗑️ ${words.trash.trash}", ink(0xD8D3C8, 0x45434A), TRASH) else open?.takeIf { it !in fixed } ?: all.find { it !in fixed && it.to.folder == prefs.lastSection && !(empty && it.to == INBOX) }
        val here = if (finding || helping || binned) third else open ?: fixed.find { it.to == HOME && place.from == HOME } ?: fixed.last()
        for ((i, t) in (fixed + listOfNotNull(third)).withIndex()) tabs.addView(tab(t.label, t.colour, ink(0x2B2B31, 0xFFFFFF), here = t === here) {
            // Tapped where it's open already, it goes back to the start of its own page.
            if (t !== here) go(t.to) else if (place.note != null) back() else paperScroll.smoothScrollTo(0, 0)
        }, LinearLayout.LayoutParams(0, if (t === here) MATCH_PARENT else dp(46), if (t === third) 1.35f else 1f).apply { if (i > 0) marginStart = dp(5) })
        if (all.size > fixed.size) tabs.addView(tab("${words.view.more} ▴", ink(0xD8D3C8, 0x45434A), ink(0x2B2B31, 0xECE6DA), here = false) { chooseDivider() }.apply { contentDescription = words.dividers }, LinearLayout.LayoutParams(0, dp(46), 1f).apply { marginStart = dp(5) })
    }

    /** Every divider at once, in two columns, just above the button. */
    private fun chooseDivider() {
        val all = allTabs()
        val columns = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), dp(12), dp(12), dp(12)) }
        val whole = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val dialog = AlertDialog.Builder(this).setView(ScrollView(this).apply { addView(whole) }).create()
        whole.addView(text("🔍  ${words.find.hint}", 16f, soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(8), dp(10), dp(8))
            contentDescription = words.find.hint
            taps(Color.TRANSPARENT, 24, edge) { dialog.dismiss(); find() }
        }, column(12).apply { marginStart = dp(12); marginEnd = dp(12) })
        whole.addView(columns, column())
        // Two columns, read down; the two side by side are as tall as the taller one.
        val half = (all.size + 1) / 2
        for (r in 0 until half) columns.addView(LinearLayout(this).apply {
            for ((c, t) in listOf(all[r], all.getOrNull(half + r)).withIndex()) addView(if (t == null) View(this@MainActivity) else text(t.label, 16f, ink(0x2B2B31, 0xFFFFFF), if (t.to.folder == place.folder) Typeface.DEFAULT_BOLD else null).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(dp(14), dp(8), dp(10), dp(8))
                isSelected = t.to.folder == place.folder
                taps(t.colour, 8, if (isSelected) C.text else null) { dialog.dismiss(); go(t.to) }
            }, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (c > 0) marginStart = dp(8) })
        }, column(if (r > 0) 8 else 0))
        if (dividers.isNotEmpty()) whole.addView(row("🗑️  ${words.trash.trash}") { dialog.dismiss(); go(TRASH) }, column().apply { marginStart = dp(18); marginEnd = dp(12) })
        whole.addView(row("❓  ${words.help.help}") { dialog.dismiss(); help() }, column().apply { marginStart = dp(18); marginEnd = dp(12); bottomMargin = dp(8) })
        dialog.window?.setGravity(Gravity.BOTTOM)
        dialog.window?.attributes = dialog.window?.attributes?.apply { y = dp(40) }
        dialog.asPaper()
    }

    private fun title(d: Divider) = d.name.ifEmpty { words.loose }

    /** A divider's tab, hanging from the page. */
    private fun tab(label: String, fill: Int, colour: Int, here: Boolean, onTap: () -> Unit) = text(label, 15f, colour, if (here) Typeface.DEFAULT_BOLD else null).apply {
        gravity = Gravity.CENTER
        // On one line, in smaller letters when it's long, before any is left out.
        maxLines = 1
        ellipsize = android.text.TextUtils.TruncateAt.END
        setAutoSizeTextTypeUniformWithConfiguration(11, 15, 1, TypedValue.COMPLEX_UNIT_SP)
        setPadding(dp(6), 0, dp(6), 0)
        val r = dp(10).toFloat()
        fun hanging(c: Int) = GradientDrawable().apply { setColor(c); cornerRadii = floatArrayOf(0f, 0f, 0f, 0f, r, r, r, r) }
        background = RippleDrawable(ColorStateList.valueOf(C.ripple), hanging(fill), hanging(Color.WHITE))
        isClickable = true
        isFocusable = true
        isSelected = here
        setOnClickListener { onTap() }
    }

    private fun settings() = startActivity(Intent(this, SyncActivity::class.java))

    // --- The page --------------------------------------------------------------------------------------------------------

    private fun draw(v: Shown) {
        page.removeAllViews()
        titles.clear()
        contents.visibility = View.GONE
        fun View.showIf(on: Boolean) { visibility = if (on) View.VISIBLE else View.GONE }
        plus.showIf(v is Day || v is Home && v.day != null || v is Inbox && v.own != null || v is Notes && (takesNotes(v.divider) || !v.tasks?.lists.isNullOrEmpty() || v.tasks != null && linear != null))
        val cooking = place.cooking && v is Reading && v.recipe != null
        page.keepScreenOn = cooking
        pencil.showIf(v is Day || !cooking && v is Reading && v.parts != null && v.closed == null && !v.odd && !v.moving)
        more.showIf(!cooking && v is Reading && v.parts != null && (v.moves != null || v.takesFiles))
        toObsidian.showIf(noteShown() != null)
        // Where there is room for it; the list of sections has it everywhere.
        glass.showIf(v is Home || v is Notes || v is Inbox)
        pageButtons.forEach { it.showIf(v !is Writing) }
        writeButtons.forEach { it.showIf(v is Writing) }
        tabs.showIf(v !is Writing)
        penBar.showIf(v is Writing)
        paperScroll.showIf(v !is Writing)
        writer.showIf(v is Writing)
        barTitle.text = if (v is Writing) v.path.substringAfterLast('/').dropLast(3) else getString(R.string.app_name)
        if (v is Writing) return writingPage(v)
        hideKeyboard()
        if (v is Notes) { v.drawn?.let { dayDrawn = it }; return dividerPage(v) }
        if (v is Reading) return if (cooking) cookPage(v, v.recipe!!) else readingPage(v)
        if (v is Home) return homePage(v)
        if (v is Inbox) return inboxPage(v)
        if (v is Finding) return findPage()
        if (v is Helping) return helpPage(v)
        if (v is Binned) return trashPage(v)
        if (v is Habits) return habitsPage(v)
        (v as? Day)?.from?.let(::backTo)
        dateHeading((v as? Day)?.date ?: LocalDate.now())
        when (v) {
            NoVault -> { message(words.chooseVault, words.chooseVaultButton) { settings() }; page.addView(row("❓  ${words.help.permissions}", C.accent) { help(Help.PERMISSIONS) }, column(12)) }
            OldPc -> message(words.updatePc, words.settings) { settings() }
            is Problem -> message("${words.cantRead}: ${v.why}", words.settings) { settings() }
            is NoNote -> if (v.makes) message(words.noNoteGit, words.makeDay) { change { it.createDay(v.date) } } else message(words.noNote, words.openObsidian) { openObsidian("obsidian://daily?vault=${ScreenText.encode(vaultName().orEmpty())}") }
            is Day -> day(v)
            Finding, is Binned, is Habits, is Helping, is Home, is Inbox, is Notes, is Reading, is Writing -> {}
        }
    }

    // --- Everything at a glance ------------------------------------------------------------------------------------------------

    /** Opens a note of any divider, to come back here from. */
    private fun fromHome(path: String, from: Place = HOME) {
        val to = Place(path.substringBefore('/', ""), path, from = from)
        if (!ScreenText.gmOnly(path)) return go(to)
        AlertDialog.Builder(this).setMessage(words.gmAsk).setPositiveButton(words.gmOpen) { _, _ -> go(to) }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    private fun homeTitle(day: LocalDate) = title(capital(day.format(DateTimeFormatter.ofPattern(if (words.locale.language == "pt") "EEEE, d 'de' MMMM" else "EEEE, d MMMM", words.locale))))

    /** What is counted stands out: "2 of 4", "21:00". */
    private fun numbers(s: String) = SpannableStringBuilder(s).apply {
        for (n in Regex("\\d[\\d:]*(?: (?:of|de) \\d+)?").findAll(s)) {
            setSpan(StyleSpan(Typeface.BOLD), n.range.first, n.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(ForegroundColorSpan(C.text), n.range.first, n.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    private fun homePage(v: Home) {
        val w = words.home
        homeTitle(v.today)
        // The day at a glance, without the events' names: this page may be shown to others.
        page.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(0, dp(6), 0, dp(6))
            val d = v.day
            val says = if (d == null) listOf(w.noDay) else {
                val done = v.layout.habits.takeIf { it.isNotEmpty() }?.let { h -> HomePage.day(d.date, HomePage.marks(d.note, h), h, d.targets) }?.takeIf { it.of > 0 }
                val agenda = DayNote.agenda(d.note, d.clock)
                val next = agenda?.events?.firstOrNull { !it.over && it.time !in words.allDay && it.time.take(5) > d.clock }?.time?.take(5)
                listOfNotNull(done?.let { "✅ " + w.habitsDone(it.done, it.of) }, agenda?.let { "🗓️ " + if (next != null) w.nextAt(next) else w.noMore }, agenda?.let { a -> "📋 " + w.left(d.tasks(a.tasks).count { !it.first.checked }) })
            }
            taps(Color.TRANSPARENT, 10) { go(Place()) }
            addView(Flow(this@MainActivity, dp(6)).apply { for (s in says) addView(text("", 15f, soft).apply { text = numbers(s); setPadding(0, 0, dp(12), 0) }) }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            // Beside what it opens: on a line of its own it looked lost.
            addView(text("→", 22f, C.accent, Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; contentDescription = w.openToday }, LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
        }, column(6))

        v.week?.let { l ->
            val n = words.week.number(l.dates.n)
            page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(if (l.left == null) 48 else 64)
                setPadding(dp(if (l.left == null) 0 else 14), dp(6), 0, dp(6))
                taps(if (l.left == null) Color.TRANSPARENT else ink(0xF3ECDD, 0x303038), 10) { fromHome(l.path) }
                addView(text("🗓️", 18f).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(34), WRAP_CONTENT))
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(text(if (l.left == null) n else words.week.ready, 16f, face = if (l.left == null) null else Typeface.DEFAULT_BOLD))
                    addView(text(if (l.left == null) range(l.dates) else listOfNotNull(n, l.left.takeIf { it > 0 }?.let(words.week.left)).joinToString(" · "), 14f, soft))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(text("→", 22f, C.accent, Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
            }, column(if (l.left == null) 0 else 6))
        }
        val going = v.home.goingOn
        if (folding("home-now", words.states.getValue("now"), going.size, shows = going.isNotEmpty())) {
            if (going.isEmpty()) quiet(w.nothingOn) else covers(v, v.pictures, "home-now", going, rows = 2) { fromHome(it.path) }
        }
        // Outside the part above, so that it stays when that is folded.
        val apps = v.layout.apps
        if (apps.isNotEmpty()) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(ink(0xF3ECDD, 0x303038), 10)
            setPadding(dp(6), dp(4), dp(6), dp(4))
            addView(Flow(this@MainActivity, dp(4)).apply {
                for (a in apps) addView(text("${a.icon} ${a.name} ↗".trim(), 15f, C.text, Typeface.DEFAULT_BOLD).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    minHeight = dp(44)
                    setPadding(dp(8), 0, dp(10), 0)
                    contentDescription = a.name
                    taps(Color.TRANSPARENT, 8) { openWeb(a.url) }
                })
            }, column())
        }, column(12))

        if (folding("home-month", w.month, 0)) homeMonth(v)
        if (v.layout.habits.isNotEmpty()) {
            if (folding("home-streaks", w.streaks, v.home.records.count { it.current > 0 })) for (r in v.home.records) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(40)
                fun many(n: Int) = if (r.weeks) w.weeks(n) else w.days(n)
                addView(text(r.name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.END
                    addView(text(if (r.current > 0) "🔥 ${many(r.current)}" else w.noStreak, 15f, if (r.current > 0) C.text else soft).apply { gravity = Gravity.END })
                    if (r.best > r.current) addView(text(w.best(many(r.best)), 13f, soft).apply { gravity = Gravity.END })
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            }, column(6))
        }

        heading(w.before)
        if (v.home.before.isEmpty()) quiet(w.noneBefore)
        for ((date, path, says) in v.home.before) page.addView(noteRow("${date.year} · ${date.format(DateTimeFormatter.ofPattern("EEEE", words.locale))}", says) { fromHome(path) }, column(6))
    }

    // --- The habits ---------------------------------------------------------------------------------------------------------------

    /** Each habit: how long it has been kept up, and a square for each day. */
    private fun habitsPage(v: Habits) {
        page.addView(text("‹ ${words.today}", 15f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            taps(Color.TRANSPARENT, 8) { back() }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        title("📊 ${words.habits}")
        val habits = v.layout.habits
        if (habits.none { it.heatmap }) return quiet(words.view.noHabits)
        page.addView(text(words.view.meaning, 14f, soft), column(6))
        val w = words.home
        for ((i, h) in habits.withIndex()) {
            if (!h.heatmap) continue
            heading(h.name)
            val target = v.targets[h.targetProperty] ?: h.targetDefault
            val levels = v.marks.mapValues { (_, m) -> HomePage.level(h, m.values[i], target) }
            val r = v.records[i]
            fun many(n: Int) = if (r.weeks) w.weeks(n) else w.days(n)
            val done = levels.count { (d, l) -> l == 2 && d.year == v.today.year }
            page.addView(text(listOfNotNull(if (r.current > 0) "🔥 ${many(r.current)}" else null, if (r.best > r.current) w.best(many(r.best)) else null, words.view.thisYear(done)).joinToString(" · "), 14f, soft), column(2))
            val first = maxOf(minOf(v.marks.keys.minOrNull() ?: v.today, v.today.minusWeeks(25)), v.today.minusDays(HomePage.DAYS))
            page.addView(HorizontalScrollView(this).apply {
                isHorizontalScrollBarEnabled = false
                addView(DaySquares(this@MainActivity, first, v.today, levels, words.locale, mapOf(0 to line, 1 to ink(0xE9B5A2, 0x7A4334), 2 to C.accent), soft) { d ->
                    v.layout.note(d)?.takeIf { v.marks.containsKey(d) }?.let { if (d == v.today) go(Place()) else fromHome(it, HABITS) } ?: say("${longDay(d)}: ${words.noNoteYet}")
                }.apply { contentDescription = "${h.name}: ${words.view.thisYear(done)}" })
                // The latest days are at the end.
                addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
                    override fun onLayoutChange(s: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) { removeOnLayoutChangeListener(this); scrollTo(getChildAt(0).width, 0) }
                })
            }, column(8))
        }
    }

    // --- A list or cards ----------------------------------------------------------------------------------------------------------

    private fun asList(key: String) = key in prefs.lists

    /** The two ways to show a page, side by side; each page keeps its own. */
    private fun showAs(key: String) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        for ((list, icon) in listOf(false to R.drawable.ic_cards, true to R.drawable.ic_list)) addView(ImageView(this@MainActivity).apply {
            val on = asList(key) == list
            setImageDrawable(getDrawable(icon)?.mutate()?.apply { setTint(if (on) C.accent else soft) })
            scaleType = ImageView.ScaleType.CENTER
            contentDescription = if (list) words.view.list else words.view.cards
            isSelected = on
            taps(if (on) ink(0xF6E7DF, 0x4A3029) else Color.TRANSPARENT, 8) { if (!on) { prefs.lists = if (list) prefs.lists + key else prefs.lists - key; shown?.let(::redraw) } }
        }, LinearLayout.LayoutParams(dp(44), dp(44)))
    }

    /** One thing in a line: its picture or its sign, its name, and what is said of it. */
    private fun line(name: String, says: String?, sign: String?, picture: Uri?, fill: Int = Color.TRANSPARENT, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        // Without a picture, it begins where the other rows of the page do.
        setPadding(dp(if (sign != null || picture != null) 4 else 14), dp(5), dp(4), dp(5))
        contentDescription = listOfNotNull(name, says).joinToString(", ")
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
        if (sign != null || picture != null) addView(FrameLayout(this@MainActivity).apply {
            background = shape(fill, 6)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val drawn = text(sign.orEmpty(), 19f).apply { gravity = Gravity.CENTER }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            picture?.let { uri ->
                val image = ImageView(this@MainActivity).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(this@MainActivity, lifecycleScope, uri, dp(46), image) { drawn.visibility = View.INVISIBLE }
            }
        }, LinearLayout.LayoutParams(dp(46), dp(46)).apply { marginEnd = dp(12) })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(name, 16f).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END })
            says?.takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    /** The month: a sign for each thing a day has, and a line as long as the share of its habits done. */
    private fun homeMonth(v: Home) {
        val month = v.home.month
        fun goTo(m: YearMonth) { months[HOME.folder!!] = m; lifecycleScope.launch { load() } }
        monthTop(month, YearMonth.from(v.today), ::goTo)
        fun week(cells: List<View>, height: Int, top: Int) = page.addView(LinearLayout(this).apply {
            for (c in cells) addView(c, LinearLayout.LayoutParams(0, dp(height), 1f).apply { marginStart = dp(2); marginEnd = dp(2) })
        }, column(top))
        val monday = month.atDay(1).let { it.minusDays(it.dayOfWeek.value - 1L) }
        week((0L..6L).map { d -> text(monday.plusDays(d).format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3), 12f, soft).apply { gravity = Gravity.CENTER } }, 24, 6)
        for (start in generateSequence(monday) { it.plusDays(7) }.takeWhile { it <= month.atEndOfMonth() })
            week((0L..6L).map { d -> start.plusDays(d).let { if (YearMonth.from(it) == month) homeDay(v, it, v.home.days[it]) else View(this) } }, 66, 4)
        page.addView(text(words.home.signs.entries.joinToString("   ") { (s, says) -> "${HomePage.SIGNS[s]}\u00A0${says.replace(' ', '\u00A0')}" }, 13f, soft), column(8))
        if (v.layout.habits.isNotEmpty()) page.addView(text(words.home.monthMeans, 13f, soft), column(4))
    }

    private fun homeDay(v: Home, date: LocalDate, day: HomeDay?): View = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(4), dp(3), dp(3), dp(5))
        addView(text("${date.dayOfMonth}", 13f, if (day != null || date == v.today) C.text else soft, if (date == v.today) Typeface.DEFAULT_BOLD else null))
        // In dp: a cell can't grow with the letters, and the description says the same in words.
        addView(text(day?.signs.orEmpty().joinToString("") { HomePage.SIGNS.getValue(it) }, 10f).apply { setTextSize(TypedValue.COMPLEX_UNIT_DIP, 10f); includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        if (day != null && day.habits.of > 0) addView(LinearLayout(this@MainActivity).apply {
            background = shape(line, 2)
            addView(View(this@MainActivity).apply { background = shape(C.accent, 2) }, LinearLayout.LayoutParams(0, MATCH_PARENT, day.habits.done.toFloat()))
            addView(View(this@MainActivity), LinearLayout.LayoutParams(0, MATCH_PARENT, (day.habits.of - day.habits.done).toFloat()))
        }, LinearLayout.LayoutParams(MATCH_PARENT, dp(3)))
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        for (i in 0 until childCount) getChildAt(i).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        contentDescription = (listOfNotNull(longDay(date), words.today.takeIf { date == v.today }) +
            (day?.let { d -> d.signs.map(words.home.signs::getValue) + listOfNotNull(d.habits.takeIf { it.of > 0 }?.let { words.home.habitsDone(it.done, it.of) }) } ?: listOf(words.noNoteYet))).joinToString(", ")
        val border = if (date == v.today) C.accent else if (day != null) line else null
        val note = v.layout.note(date)
        if (day != null && note != null) taps(Color.TRANSPARENT, 8, border) { if (date == v.today) go(Place()) else fromHome(note) } else background = shape(Color.TRANSPARENT, 8, border)
    }

    // --- The dividers: their notes ----------------------------------------------------------------------------

    private fun title(s: String) = page.addView(text(s, 28f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) })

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
        topic?.let { opened += "help $it"; helpAt = it }
    }

    /** The subject of the help to go down to, once. */
    private var helpAt: Int? = null

    /** The guide the app carries, in the notebook's language. */
    private fun helpPage(v: Helping) {
        val name = if (words === Words.PT) "pt" else "en"
        val topics = Help.read(assets.open("help/$name.md").bufferedReader().use { it.readText() }, words === Words.PT)
        title(words.help.help)
        val box = field().apply {
            hint = words.help.hint
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setText(lookFor)
            setSelection(lookFor.length)
            setOnEditorActionListener { _, _, _ -> getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0); true }
        }
        page.addView(box, column(8))
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(all, column(8))
        fun show() {
            all.removeAllViews()
            val asked = lookFor.trim()
            if (asked.isEmpty()) said(all, topics[0].parts)
            val its = Help.found(topics, asked).filter { v.linear || it != Help.LINEAR }
            if (its.isEmpty()) all.addView(text(words.help.none(asked), 16f, soft), column(8))
            for (i in its) {
                val key = "help $i"
                // The only one found is what was looked for.
                val open = key in opened || asked.isNotEmpty() && its.size == 1
                all.addView(row(topics[i].title) { if (!opened.remove(key)) opened += key; show() }.apply {
                    typeface = Typeface.create("serif", Typeface.BOLD)
                    textSize = 18f
                    setCompoundDrawablesRelativeWithIntrinsicBounds(null, null, getDrawable(if (open) R.drawable.ic_unfold else R.drawable.ic_fold)?.mutate()?.apply { setTint(C.text) }, null)
                    ViewCompat.setAccessibilityHeading(this, true)
                    ViewCompat.setStateDescription(this, if (open) words.unfolded else words.folded)
                }, column(4))
                if (i == helpAt) all.getChildAt(all.childCount - 1).let { row ->
                    helpAt = null
                    // After the page has gone to its top, as any that opens.
                    paperScroll.post { paperScroll.post { paperScroll.scrollTo(0, android.graphics.Rect().also { paperScroll.offsetDescendantRectToMyCoords(row, it) }.top) } }
                }
                if (open) said(all, topics[i].parts)
            }
        }
        box.doAfterTextChanged { if (lookFor != it.toString()) { lookFor = it.toString(); show() } }
        show()
    }

    /** A subject's words, each paragraph apart. */
    private fun said(to: LinearLayout, parts: List<Part>) {
        for (p in parts) {
            if (p.title.isNotEmpty()) to.addView(text(p.title, 16f, face = Typeface.DEFAULT_BOLD), column(16).apply { marginStart = dp(8) })
            for (i in p.lines.indices) if (p.lines[i].isNotEmpty()) to.addView(text("", 16f).apply { setLineSpacing(dp(3).toFloat(), 1.1f); setTextIsSelectable(true); text = rich("", p.said(i)) }.withLinks(), column(if (i > 0 && p.lines[i - 1].isEmpty()) 14 else 6).apply { marginStart = dp(8); marginEnd = dp(8) })
        }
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
        v.titles?.let { shelf(v, it) }
        v.people?.let { people(v, it) }
        v.month?.let { calendar(v, it) }
        v.crafts?.let { crafts(v, it) }
        v.recipes?.let { recipes(v, it) }
        v.projects?.let { projects(v, it) }
        v.issues?.let { issues(v, it) }
        v.games?.let { games(v, it) }
        v.spirit?.let { spirit(v, it) }
        v.area?.let { areas(v, it) }
        v.sheets?.let { sheets(v, it) }
        v.health?.let { health(v, it) }
        if (special != null) v.tasks?.let { tasks(v, it) }
        val rest = if (special == null) v.notes else special.toSet().let { s -> v.notes.filter { it.path !in s } }
        if ((v.health != null || v.spirit != null || v.area != null || !special.isNullOrEmpty()) && rest.any { it.folder == v.divider.folder }) heading(words.otherNotes)
        val facts = v.facts?.takeIf { special == null }
        val chosen = facts?.let { f -> filters(v, f, words.fields.filter.latest) { c -> NoteFilters.left(rest, f, c, { it.path }, { it.name }).size } }
        noteLists(v, rest) { some -> if (facts == null) some else NoteFilters.left(some, facts, chosen!!, { it.path }, { it.name }) }
        // Under the covers and the cards, which come first.
        if (special != null) limits(v.divider)
    }

    // --- The shelf ------------------------------------------------------------------------------------------------------------

    private fun redraw(v: Shown) { val at = paperScroll.scrollY; draw(v); if (at > 0) paperScroll.post { paperScroll.scrollTo(0, at); stayAt(at) } }

    /**
     * The titles, in tabs as on the PC: the ones used lately, and each kind by shelf, where what's finished or dropped
     * starts folded. What is looked for on the first tab is found in all of them, and on a kind's only there.
     */
    private fun shelf(v: Notes, titles: List<Title>) {
        val kinds = Shelf.KINDS.filter { k -> titles.any { it.kind == k } }
        if (kinds.isEmpty()) return
        val only = onlyKind?.takeIf { it in kinds }
        tabs(listOf(null to words.tabs.recent) + kinds.map { it to words.titles.getValue(it) }, only) { onlyKind = it; redraw(v) }
        val rated = titles.filter { it.rating != null }
        val facts = Facts(if (rated.size > 1) listOf(FilterField(words.seen.rating, FieldKind.STARS)) else emptyList(), rated.associate { it.path to mapOf(words.seen.rating to "${it.rating}") })
        val inside = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val find = field().apply {
            hint = only?.let { words.tabs.findIn(words.titles.getValue(it)) } ?: words.tabs.find
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setText(lookFor)
            setSelection(lookFor.length)
        }
        val chosen = oneLine(v, facts, find)
        fun draw() = within(inside) {
            val looking = lookFor.isNotBlank() || NoteFilters.on(facts, chosen).isNotEmpty()
            var count = 0
            fun left(some: List<Title>) = NoteFilters.left(Shelf.found(some, lookFor), facts, chosen, { it.path }, { it.name }).also { count += it.size }
            fun part(key: String, name: String, some: List<Title>, says: ((Title) -> String?)? = null) {
                if (some.isEmpty()) return
                heading(name)
                covers(v, v.pictures, key, some, says = says) { openToRead(v.divider, it) }
            }
            val said = text("", 14f, soft).apply { ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE) }
            if (looking) page.addView(said, column(8))
            if (only != null) for (s in Shelf.SHELVES) {
                val all = left(Shelf.sorted(s, titles.filter { it.shelf == s && it.kind == only }))
                if (looking) part("found-$s", words.shelves.getValue(s), all)
                else if (all.isNotEmpty() && folding("shelf-$s", words.shelves.getValue(s), all.size, folds = s == "done" || s == "dropped")) covers(v, v.pictures, "shelf-$s", all) { openToRead(v.divider, it) }
            } else if (looking) for (k in kinds) part("found-$k", words.titles.getValue(k), left(Shelf.SHELVES.flatMap { s -> Shelf.sorted(s, titles.filter { it.shelf == s && it.kind == k }) }))
            else left(Shelf.lately(titles)).let { all -> if (all.isEmpty()) quiet(words.tabs.none) else part("recent", words.tabs.lastDays, all, ::usedOn) }
            said.text = if (count == 0) words.fields.filter.none else words.find.found(count)
        }
        find.doAfterTextChanged { if (lookFor != it.toString()) { lookFor = it.toString(); draw() } }
        draw()
        page.addView(inside, column())
    }

    /** What [draw] puts on the page goes in [box] instead, in place of what it had. */
    private fun within(box: LinearLayout, draw: () -> Unit) {
        val whole = page
        box.removeAllViews()
        page = box
        try { draw() } finally { page = whole }
    }

    /** The day a title was last used, and whether it was finished then. */
    private fun usedOn(t: Title): String? = t.used?.let { d ->
        val done = t.shelf == "done" && t.day == d
        val day = when (d) {
            LocalDate.now() -> words.today
            LocalDate.now().minusDays(1) -> words.tabs.yesterday
            // A long day's name doesn't fit beside "Finished" under a cover.
            else -> d.format(DateTimeFormatter.ofPattern(if (done) "EEE" else "EEEE", words.locale))
        }
        if (done) words.tabs.finished(day) else capital(day)
    }

    /** One of these shows at a time: their names on a line, the one it is underlined. They scroll sideways when they don't fit. */
    private fun tabs(all: List<Pair<String?, String>>, now: String?, onPick: (String?) -> Unit) {
        val line = LinearLayout(this)
        var on: View? = null
        for ((key, name) in all) line.addView(text(name, 16f, if (key == now) C.text else soft, if (key == now) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
            gravity = Gravity.CENTER
            minHeight = dp(48)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            taps(Color.TRANSPARENT, 4) { if (key != now) onPick(key) }
            isSelected = key == now
            if (key == now) { on = this; foreground = under(C.accent) }
            ViewCompat.setAccessibilityDelegate(this, object : androidx.core.view.AccessibilityDelegateCompat() {
                override fun onInitializeAccessibilityNodeInfo(host: View, info: androidx.core.view.accessibility.AccessibilityNodeInfoCompat) {
                    super.onInitializeAccessibilityNodeInfo(host, info)
                    info.roleDescription = words.tabs.tab
                }
            })
        })
        page.addView(android.widget.HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(line)
            on?.let { chosen -> post { scrollTo((chosen.left - (width - chosen.width) / 2).coerceAtLeast(0), 0) } }
        }, column(12))
    }

    /** A line of colour along the bottom. */
    private fun under(colour: Int) = android.graphics.drawable.InsetDrawable(object : android.graphics.drawable.ColorDrawable(colour) {
        override fun setBounds(left: Int, top: Int, right: Int, bottom: Int) = super.setBounds(left, bottom - dp(3), right, bottom)
    }, 0)

    /** The search, the stars and the order on one line, however narrow the phone is. What is chosen is given back. */
    private fun oneLine(v: Notes, facts: Facts, find: EditText): Chosen {
        val chosen = prefs.chosenIn(v.divider.folder)
        val w = words.fields.filter
        fun choose(c: Chosen) { prefs.choose(v.divider.folder, c); redraw(v) }
        fun one(name: String, answers: List<Pair<String, String>>, onPick: (String) -> Unit) = AlertDialog.Builder(this).setTitle(name)
            .setItems(answers.map { it.second }.toTypedArray()) { _, i -> onPick(answers[i].first) }.setNegativeButton(words.cancel, null).create().asPaper()
        val line = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        line.addView(find, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        fun add(s: String, says: String, isOn: Boolean, onTap: () -> Unit) = line.addView(pill(s, says, onTap).apply {
            isSelected = isOn
            if (isOn) { setTextColor(paper); taps(C.text, 22, null, onTap) }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
        for (f in facts.fields) {
            val now = chosen.by[f.name]?.takeIf { it in f.asks }
            add("★ ${now?.let { if (it == "5") it else "$it+" } ?: "▾"}", "${f.name}: ${now?.let { w.stars(it.toInt()) } ?: w.any}", now != null) {
                one(f.name, listOf("" to w.any) + f.asks.map { it to w.stars(it.toInt()) }) { a -> choose(chosen.copy(by = if (a.isEmpty()) chosen.by - f.name else chosen.by + (f.name to a))) }
            }
        }
        val orders = listOf("" to w.shelf, "name" to w.byName) + facts.fields.map { "by:${it.name}" to w.by(it.name, true) }
        val order = orders.find { it.first == chosen.sort } ?: orders[0]
        add("↕", "${w.order}: ${order.second}", order != orders[0]) { one(w.order, orders) { choose(chosen.copy(sort = it)) } }
        page.addView(line, column(12))
        return chosen
    }

    /** Above a list: its fields to choose by, and the order, as on the PC. What is chosen stays for the next time; it's given back. */
    private fun filters(v: Notes, facts: Facts, usual: String, count: (Chosen) -> Int): Chosen {
        val chosen = prefs.chosenIn(v.divider.folder)
        if (facts.fields.isEmpty()) return Chosen()
        val w = words.fields
        val on = NoteFilters.on(facts, chosen)
        fun named(f: FilterField) = f.name.replace('_', ' ')
        fun said(f: FilterField, a: String) = when (f.kind) { FieldKind.STARS -> w.filter.stars(a.toInt()); FieldKind.CHECK -> "${named(f)}: ${if (a == "true") w.yes else w.no}"; else -> a }
        fun choose(c: Chosen) { prefs.choose(v.divider.folder, c); redraw(v) }
        fun one(name: String, answers: List<Pair<String, String>>, onPick: (String) -> Unit) = AlertDialog.Builder(this).setTitle(name)
            .setItems(answers.map { it.second }.toTypedArray()) { _, i -> onPick(answers[i].first) }.setNegativeButton(words.cancel, null).create().asPaper()
        val row = Flow(this, dp(8))
        fun add(s: String, says: String, isOn: Boolean, onTap: () -> Unit) = row.addView(pill(s, says, onTap).apply {
            isSelected = isOn
            if (isOn) { setTextColor(paper); taps(C.text, 22, null, onTap) }
        })
        val asked = facts.fields.filter { it.asks.isNotEmpty() }
        val more = "filters ${v.divider.folder}"
        for (f in if (more in opened || asked.drop(FILTERS).any { it in on }) asked else asked.take(FILTERS)) {
            val now = chosen.by[f.name]?.takeIf { f in on }
            add("${now?.let { said(f, it) } ?: named(f)} ▾", "${named(f)}: ${now?.let { said(f, it) } ?: w.filter.any}", now != null) {
                one(named(f), listOf("" to w.filter.any) + f.asks.map { it to said(f, it) }) { a -> choose(chosen.copy(by = if (a.isEmpty()) chosen.by - f.name else chosen.by + (f.name to a))) }
            }
        }
        if (row.childCount < asked.size) add(w.filter.more, w.filter.more, false) { opened += more; redraw(v) }
        val orders = listOf("" to usual, "name" to w.filter.byName) + facts.fields.filter { it.kind == FieldKind.STARS || it.kind == FieldKind.DAY }.map { "by:${it.name}" to w.filter.by(named(it), it.kind == FieldKind.STARS) }
        val order = orders.find { it.first == chosen.sort } ?: orders[0]
        add("↕ ${order.second}", "${w.filter.order}: ${order.second}", false) { one(w.filter.order, orders) { choose(chosen.copy(sort = it)) } }
        if (on.isNotEmpty()) add("✕ ${words.find.clear}", words.find.clear, false) { choose(chosen.copy(by = emptyMap())) }
        page.addView(row, column(14))
        if (on.isNotEmpty()) page.addView(text(count(chosen).let { if (it == 0) w.filter.none else words.find.found(it) }, 14f, soft), column(8))
        return chosen
    }

    /** Covers side by side; past a few rows, the rest only when asked for. */
    private fun covers(v: Shown, pictures: Map<String, Uri>, key: String, all: List<Title>, rows: Int = SHELF_ROWS, /** Said below each, in place of its stars or whose it is. */ says: ((Title) -> String?)? = null, open: (DayVault.Listed) -> Unit) {
        if (asList((v as? Notes)?.divider?.folder ?: key)) {
            val few = if (key in opened || all.size <= LIST_FEW) all else all.take(LIST_FEW)
            for (t in few) page.addView(line(t.name, listOfNotNull(words.makes[t.kind], (if (says != null) listOfNotNull(t.creator?.takeIf { _ -> t.kind == "music" }, says(t)).joinToString(" · ") else under(t)?.replace("\n", " · "))).joinToString(" · "), signOf(t), pictures[t.path], kindFill(kindList(t.kind))) { open(DayVault.Listed(t.path, 0)) }, column())
            if (few.size < all.size) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; redraw(v) }, column())
            return
        }
        val wide = resources.configuration.screenWidthDp
        val across = (wide / 125).coerceIn(3, 6)
        val some = if (key in opened || all.size <= across * rows) all else all.take(across * rows)
        for (line in some.chunked(across)) page.addView(LinearLayout(this).apply {
            for (i in 0 until across) addView(line.getOrNull(i)?.let { cover(pictures, it, wide / across, says, open) } ?: View(this@MainActivity), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(10) })
        }, column(10))
        if (some.size < all.size) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; redraw(v) }, column())
    }

    /** The colour and the sign of a kind of title, as Today's cards have them. */
    private fun kindList(kind: String) = Shelf.list(kind) ?: "making"
    private fun signOf(t: Title) = signOf(if (t.kind == "project") t.path.substringBefore('/') else t.kind, kindList(t.kind))

    /** The sign of a kind of title or, for a project, of the section it's in, by the section's folder. */
    private fun signOf(kind: String?, list: String) = KIND_ICONS[kind] ?: dividers.find { it.folder == kind }?.icon?.takeIf(String::isNotEmpty) ?: ICONS.getValue(list)

    /** What is said below a title: its stars, whose it is, or its day. */
    private fun under(t: Title) = when {
        // An album's name is without its artist: always said.
        t.kind == "music" && t.creator != null && t.rating != null && t.shelf == "done" -> "${t.creator}\n${"★".repeat(t.rating)}"
        t.rating != null && (t.shelf == "done" || t.shelf == "dropped") -> "★".repeat(t.rating)
        t.creator != null -> t.creator
        t.day != null -> (if (t.shelf == "now") "${words.since} " else "") + shortDay(t.day)
        else -> null
    }

    /** A title: its cover, or one drawn with its name until there's one, and what it's called. */
    private fun cover(pictures: Map<String, Uri>, t: Title, wide: Int, says: ((Title) -> String?)?, open: (DayVault.Listed) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val below = if (says != null) listOfNotNull(t.creator?.takeIf { _ -> t.kind == "music" }, says(t)).joinToString("\n") else under(t)
        contentDescription = listOfNotNull(t.name, words.makes[t.kind], if (below?.endsWith("★") == true) listOfNotNull(t.creator?.takeIf { below.startsWith(it) }, words.stars(t.rating!!)).joinToString(", ") else below).joinToString(", ")
        taps(Color.TRANSPARENT, 6) { open(DayVault.Listed(t.path, 0)) }
        addView(object : FrameLayout(this@MainActivity) {
            /** As tall as a book's cover for its width. */
            override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, MeasureSpec.makeMeasureSpec(MeasureSpec.getSize(w) * 3 / 2, MeasureSpec.EXACTLY))
        }.apply {
            background = shape(kindFill(kindList(t.kind)), 6)
            clipToOutline = true
            // As on Today's cards: the name, and the sign of what it is in the corner.
            val drawn = FrameLayout(this@MainActivity).apply {
                addView(text(t.name, 14f, face = Typeface.create("serif", Typeface.BOLD)).apply { maxLines = 5; ellipsize = android.text.TextUtils.TruncateAt.END; setPadding(dp(9), dp(11), dp(9), 0) })
                addView(sign(signOf(t)), FrameLayout.LayoutParams(dp(28), dp(28), Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(7), dp(7), dp(7), dp(7)) })
            }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            pictures[t.path]?.let { uri ->
                val image = ImageView(this@MainActivity)
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(this@MainActivity, lifecycleScope, uri, dp(wide), image) { b ->
                    // An album's is square: shown whole, not cut to a book's shape.
                    image.scaleType = if (b.width * 5 > b.height * 4 && t.kind != "project") ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
                    drawn.visibility = View.INVISIBLE
                }
            }
        }, column())
        addView(text(t.name, 13f).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(5))
        below?.lines()?.forEach { addView(text(it, 12f, soft).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }) }
    }

    /** "3 Dec", and the year when it's another. */
    private fun shortDay(d: LocalDate): String {
        val year = if (d.year == LocalDate.now().year) "" else " yyyy"
        return d.format(DateTimeFormatter.ofPattern("d MMM$year", words.locale)).replace(".", "")
    }

    // --- The people -----------------------------------------------------------------------------------------------------------

    private fun people(v: Notes, all: List<Person>) {
        val soon = People.soon(all)
        if (soon.isNotEmpty()) heading(words.birthdays)
        for ((i, p) in soon.withIndex()) {
            val said = birthday(p.next!!, v.today)
            page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(48)
                setPadding(dp(8), dp(6), dp(8), dp(6))
                addView(text(p.name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(text(said, 14f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10) })
                contentDescription = "${p.name}, $said"
                taps(Color.TRANSPARENT, 8) { openToRead(v.divider, DayVault.Listed(p.path, 0)) }
            }, column(if (i == 0) 6 else 0))
        }
        if (asList(v.divider.folder)) for ((i, p) in all.withIndex()) page.addView(line(p.name, p.last?.let { "${words.lastTogether}: ${shortDay(it)}" }, "👤", v.pictures[p.path]) { openToRead(v.divider, DayVault.Listed(p.path, 0)) }, column(if (i == 0) 20 else 0))
        else for ((i, p) in all.withIndex()) page.addView(personCard(v, p), column(if (i == 0) 20 else 10))
    }

    private fun birthday(next: NextBirthday, today: LocalDate): String {
        val left = ChronoUnit.DAYS.between(today, next.date)
        return listOfNotNull(if (left < 14) words.inDays(left) else shortDay(next.date), next.turns?.let(words.turns)).joinToString(", ")
    }

    private fun personCard(v: Notes, p: Person) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        taps(Color.TRANSPARENT, 10, line) { openToRead(v.divider, DayVault.Listed(p.path, 0)) }
        val (light, dark) = COLOURS[Math.floorMod(DayNote.key(p.name).hashCode(), COLOURS.size)]
        addView(FrameLayout(this@MainActivity).apply {
            background = shape(ink(light, dark), 26)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            addView(text(p.name.take(p.name.offsetByCodePoints(0, minOf(1, p.name.length))).uppercase(), 20f, ink(0x2B2B31, 0xFFFFFF), Typeface.create("serif", Typeface.BOLD)).apply { gravity = Gravity.CENTER }, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            v.pictures[p.path]?.let { uri ->
                val image = ImageView(this@MainActivity).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(this@MainActivity, lifecycleScope, uri, dp(52), image)
            }
        }, LinearLayout.LayoutParams(dp(52), dp(52)))
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(p.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
            // Read as a day, it's said like the others; otherwise, as it was written.
            val birthday = p.next?.let { n -> n.date.format(DateTimeFormatter.ofPattern(if (words.locale.language == "pt") "d 'de' MMMM" else "d MMMM", words.locale)) } ?: p.birthday
            if (birthday.isNotEmpty()) addView(text("🎂 $birthday", 15f), column(3))
            if (p.met.isNotEmpty()) addView(text(p.met, 15f), column(3))
            p.last?.let { addView(text("${words.lastTogether}: ${shortDay(it)}", 14f, soft), column(3)) }
            if (p.remember.isNotEmpty()) addView(text(p.remember.joinToString(" · "), 14f, soft).apply { maxLines = 4; ellipsize = android.text.TextUtils.TruncateAt.END }, column(3))
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
        addView(barButton(R.drawable.ic_edit, "${p.name}: ${words.personFacts}") { askFacts(p) }.apply { setColorFilter(soft) }, LinearLayout.LayoutParams(dp(48), dp(48)))
    }

    /** The birthday and how you met, to fill in or to change. */
    private fun askFacts(p: Person) {
        val birthday = field().apply { hint = words.birthdayField; setText(p.birthday) }
        val met = field().apply { hint = words.howMet; setText(p.met) }
        ask(p.name, null, birthday, met, check = {
            birthday.text.toString().trim().let { it.isEmpty() || it == p.birthday || People.isBirthday(it) }.also { if (!it) birthday.error = words.refused.getValue(Refusal.NOT_A_BIRTHDAY) }
        }) {
            // What wasn't touched stays as the note has it by now.
            fun typed(f: EditText, was: String) = f.text.toString().takeIf { it.trim() != was }
            val (day, how) = typed(birthday, p.birthday) to typed(met, p.met)
            if (day != null || how != null) change { it.changeNote(p.path) { t -> People.withFacts(t, day, how) } }
        }
    }

    // --- Recipes ----------------------------------------------------------------------------------------------------------------

    /** A card for each recipe, by status; and the links the PC is still to read. */
    private fun recipes(v: Notes, p: RecipesPage) {
        if (p.coming.isNotEmpty()) page.addView(text(words.recipe.coming(p.coming.map(Recipes::site).distinct().joinToString(", ")), 14f, soft).apply {
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = shape(Color.TRANSPARENT, 8, line)
        }, column(14))
        val facts = v.facts ?: Facts(emptyList(), emptyMap())
        fun left(some: List<Recipe>, c: Chosen) = NoteFilters.left(some, facts, c, { it.path }, { it.name })
        val chosen = filters(v, facts, words.fields.filter.latest) { left(p.all, it).size }
        val wide = resources.configuration.screenWidthDp
        val across = (wide / 180).coerceIn(2, 5)
        val list = asList(v.divider.folder)
        for ((name, all) in p.groups) {
            val its = left(all, chosen)
            val key = "recipes-$name"
            if (its.isEmpty() || (name.isNotEmpty() || p.groups.size > 1) && !folding(key, capital(name.ifEmpty { words.noStatus }), its.size)) continue
            val few = if (list) LIST_FEW else across * SHELF_ROWS
            val some = if (key in opened) its else its.take(few)
            fun open(r: Recipe) = openToRead(v.divider, DayVault.Listed(r.path, 0))
            if (list) for (r in some) page.addView(line(r.name, listOfNotNull(aboutRecipe(r).takeIf(String::isNotEmpty), r.rating?.let("★"::repeat)).joinToString(" · "), recipeSign(v.divider), v.pictures[r.path], kindFill("making")) { open(r) }, column())
            else for (row in some.chunked(across)) page.addView(LinearLayout(this).apply {
                for (i in 0 until across) addView(row.getOrNull(i)?.let { r -> recipeCard(r, recipeSign(v.divider), v.pictures[r.path], wide / across) { open(r) } } ?: View(this@MainActivity),
                    LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(12) })
            }, column(10))
            if (some.size < its.size) page.addView(row("${words.showAll} (${its.size})", C.accent) { opened += key; redraw(v) }, column())
        }
    }

    private fun recipeSign(d: Divider) = d.icon.ifEmpty { "🍲" }
    private fun aboutRecipe(r: Recipe) = listOf(r.dish, r.time).filter(String::isNotEmpty).joinToString(" · ")

    private fun recipeCard(r: Recipe, sign: String, photo: Uri?, wide: Int, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, 0, 0, dp(8))
        contentDescription = listOfNotNull(r.name, aboutRecipe(r).takeIf(String::isNotEmpty), r.rating?.let(words.stars)).joinToString(", ")
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
        addView(object : FrameLayout(this@MainActivity) {
            override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, MeasureSpec.makeMeasureSpec(MeasureSpec.getSize(w) * 3 / 4, MeasureSpec.EXACTLY))
        }.apply {
            background = shape(kindFill("making"), 8)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val drawn = text(sign, 34f).apply { gravity = Gravity.CENTER }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            photo?.let { uri ->
                val image = ImageView(this@MainActivity).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(this@MainActivity, lifecycleScope, uri, dp(wide), image) { drawn.visibility = View.INVISIBLE }
            }
        }, column())
        addView(text(r.name, 16f, face = Typeface.create("serif", Typeface.BOLD)).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(6))
        aboutRecipe(r).takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }, column(2)) }
        r.rating?.let { addView(text("★".repeat(it), 13f, soft), column(2)) }
    }

    /** A recipe from a link, which the PC reads: this app has no access to the internet. Or by its name, which starts its note. */
    private fun newRecipe(d: Divider, p: RecipesPage) {
        val uri = prefs.vaultUri ?: return
        val w = words.recipe
        val said = field().apply { hint = w.said }
        fun name() = DayNote.noteName(said.text.toString())
        ask(w.new, w.how, said, check = { (Recipes.address(said.text.toString()) != null || name().isNotEmpty()).also { if (!it) say(words.refused.getValue(Refusal.EMPTY)) } }) {
            val link = Recipes.address(said.text.toString())
            if (link != null) Recipes.from(link, p.all)?.let { say(w.there(it.name)); return@ask go(Place(d.folder, it.path)) }
            lifecycleScope.launch {
                withContext(Dispatchers.IO) { runCatching {
                    if (link == null) return@runCatching DayVault(this@MainActivity, uri).create(d, d.folder, name())
                    val now = java.time.Instant.now()
                    val vault = VaultWriter(this@MainActivity, uri)
                    vault.writeCaptures(Captures.withNew(vault.readCaptures(), Capture(java.util.UUID.randomUUID().toString(), now.truncatedTo(java.time.temporal.ChronoUnit.SECONDS), "", link, d.folder), now))
                    null
                } }.onFailure(::sayWhy).onSuccess { note ->
                    if (note != null) return@onSuccess go(Place(d.folder, note, writing = true))
                    say(w.sent)
                    shown = null
                    load()
                }
            }
        }
    }

    /** Above a recipe's note: its photo, the way to cook it, and the site it's from. */
    private fun recipeTop(r: RecipeNote, name: String) {
        r.photo?.let { uri ->
            page.addView(ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                background = shape(kindFill("making"), 10)
                clipToOutline = true
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                Pictures.show(this@MainActivity, lifecycleScope, uri, dp(resources.configuration.screenWidthDp), this)
            }, LinearLayout.LayoutParams(MATCH_PARENT, dp(200)).apply { topMargin = dp(12) })
        }
        val link = Recipes.address(r.facts["source"].orEmpty())
        if (r.its.cooks || link != null) page.addView(Flow(this, dp(8)).apply {
            if (r.its.cooks) addView(filled(words.recipe.cook, "${words.recipe.cook}: $name") { go(place.copy(cooking = true)) })
            link?.let { addView(pill("${Recipes.site(it)} ↗", words.recipe.opens(Recipes.site(it))) { openWeb(it) }) }
        }, column(12))
    }

    /** The one button of a page that matters most. */
    private fun filled(s: String, says: String = s, onTap: () -> Unit) = text(s, 16f, C.onAccent, Typeface.DEFAULT_BOLD).apply {
        gravity = Gravity.CENTER
        minHeight = dp(48)
        setPadding(dp(20), dp(8), dp(20), dp(8))
        contentDescription = says
        taps(C.accent, 24, onTap = onTap)
    }

    /** What was chosen and ticked while cooking: kept until the app closes, and never written in the note. */
    private class Cooking(val its: RecipeText, val usual: Int?) {
        var people = usual ?: 1
        var times = 1.0
        val has = its.ingredients.indices.filter { its.ingredients[it].done }.toMutableSet()
        val did = mutableSetOf<Int>()
    }

    /** A recipe to cook from: large letters, for as many as are eating, and what is missing for the shopping. The screen stays on. */
    private fun cookPage(v: Reading, r: RecipeNote) {
        val w = words.recipe
        val name = v.path.substringAfterLast('/').dropLast(3)
        val usual = Recipes.servesOf(r.facts["serves"])
        val now = COOKING[v.path]?.takeIf { it.its == r.its && it.usual == usual } ?: Cooking(r.its, usual).also { COOKING[v.path] = it }
        page.addView(text("‹ ${w.toNote}", 15f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            taps(Color.TRANSPARENT, 8) { back() }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        title(name)
        r.facts["time"]?.let { page.addView(text("${w.takes} $it", 16f, soft), column(2)) }
        if (!r.its.cooks) return quiet(w.nothing)
        if (r.its.ingredients.any { !it.head }) cookIngredients(r, now)
        if (r.its.steps.any { !it.head }) cookSteps(r, now)
    }

    private fun cookIngredients(r: RecipeNote, now: Cooking) {
        val w = words.recipe
        val comma = words.locale.language == "pt"
        heading(w.ingredients)
        val amounts = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val only = text(w.amountsOnly, 13f, soft)
        val boxes = mutableListOf<Pair<Int, android.widget.CheckBox>>()
        lateinit var send: TextView
        fun missing() = boxes.filter { it.first !in now.has }.map { it.second.text.toString() }
        fun count() {
            val n = missing().size
            send.text = w.send(n)
            send.contentDescription = send.text
            send.isEnabled = n > 0
            send.alpha = if (n > 0) 1f else 0.5f
        }
        fun amount() {
            for ((i, box) in boxes) box.text = Recipes.scaled(r.its.ingredients[i].text, now.times, comma)
            only.visibility = if (now.times == 1.0) View.GONE else View.VISIBLE
            count()
        }
        fun draw() {
            amounts.removeAllViews()
            amounts.addView(text(if (now.usual != null) w.serves else w.howMuch, 14f, soft))
            amounts.addView(if (now.usual != null) LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                val many = text("${now.people}", 24f, face = Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; minWidth = dp(56); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
                fun by(sign: String, says: String, n: Int) = text(sign, 26f, face = Typeface.DEFAULT_BOLD).apply {
                    gravity = Gravity.CENTER
                    contentDescription = says
                    taps(Color.TRANSPARENT, 26, edge) {
                        now.people = (now.people + n).coerceIn(1, 500)
                        now.times = now.people.toDouble() / now.usual
                        many.text = "${now.people}"
                        amount()
                    }
                }
                addView(by("−", w.fewer, -1), LinearLayout.LayoutParams(dp(52), dp(52)))
                addView(many, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                addView(by("+", w.more, 1), LinearLayout.LayoutParams(dp(52), dp(52)))
            } else Flow(this, dp(8)).apply {
                for ((times, says) in listOf(0.5 to "½ ×", 1.0 to "1 ×", 2.0 to "2 ×", 3.0 to "3 ×", 4.0 to "4 ×")) {
                    val on = now.times == times
                    addView(pill(says, "${w.howMuch}: $says") { now.times = times; draw(); amount() }.apply {
                        isSelected = on
                        if (on) { setTextColor(paper); taps(C.text, 22) {} }
                    })
                }
            }, column(6))
        }
        page.addView(amounts, column(8))
        page.addView(only, column(8))
        page.addView(text(w.tick, 14f, soft), column(12))
        for ((i, l) in r.its.ingredients.withIndex()) {
            if (l.head) { page.addView(text(l.text, 17f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14)); continue }
            val box = android.widget.CheckBox(this).apply {
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                setTextColor(C.text)
                buttonTintList = ColorStateList.valueOf(C.accent)
                minHeight = dp(52)
                setPadding(dp(8), dp(6), 0, dp(6))
                isChecked = i in now.has
                setOnCheckedChangeListener { _, on -> if (on) now.has += i else now.has -= i; count() }
            }
            boxes += i to box
            page.addView(box, column())
        }
        val lists = syncedLists
        val said = text("", 15f, soft).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE; visibility = View.GONE }
        var to = Recipes.shopping(lists, prefs.shopping)
        send = filled("") { to?.let { shop(it, missing(), said) } }
        if (to == null) page.addView(text(w.noLists, 14f, soft), column(12)) else {
            page.addView(send, column(14))
            if (lists.size > 1) {
                lateinit var which: TextView
                which = pill("${to.name} ▾", "${w.whichList}: ${to.name}") {
                    AlertDialog.Builder(this).setTitle(w.whichList).setItems(lists.map { it.name }.toTypedArray()) { _, i ->
                        to = lists[i]
                        which.text = "${lists[i].name} ▾"
                        which.contentDescription = "${w.whichList}: ${lists[i].name}"
                    }.setNegativeButton(words.cancel, null).create().asPaper()
                }
                page.addView(which, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(8) })
            }
            page.addView(said, column(8))
        }
        draw()
        amount()
    }

    /** What is missing goes to the end of a list's note; the PC sends it to Google. */
    private fun shop(list: DayTaskList, missing: List<String>, said: TextView) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching {
                var added = 0
                DayVault(this@MainActivity, uri).changeList(list.note) { note -> Recipes.withMissing(note, list, missing).let { (text, n) -> added = n; text } }
                added
            } }.onFailure(::sayWhy).onSuccess { added ->
                prefs.shopping = list.note
                said.text = words.recipe.sentTo(added, missing.distinct().size - added, list.name)
                said.visibility = View.VISIBLE
            }
        }
    }

    private fun cookSteps(r: RecipeNote, now: Cooking) {
        heading(words.recipe.steps)
        var n = 0
        for ((i, l) in r.its.steps.withIndex()) {
            if (l.head) { n = 0; page.addView(text(l.text, 17f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14)); continue }
            val number = text("${++n}", 20f, C.accent, Typeface.DEFAULT_BOLD)
            val words = text(l.text, 20f).apply { setLineSpacing(0f, 1.2f) }
            page.addView(LinearLayout(this).apply {
                setPadding(dp(4), dp(12), dp(4), dp(12))
                addView(number, LinearLayout.LayoutParams(dp(36), WRAP_CONTENT))
                addView(words, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                fun show() {
                    val did = i in now.did
                    words.setTextColor(if (did) soft else C.text)
                    words.paintFlags = if (did) words.paintFlags or android.graphics.Paint.STRIKE_THRU_TEXT_FLAG else words.paintFlags and android.graphics.Paint.STRIKE_THRU_TEXT_FLAG.inv()
                    ViewCompat.setStateDescription(this, if (did) this@MainActivity.words.done else this@MainActivity.words.notDone)
                }
                taps(Color.TRANSPARENT, 8) { if (!now.did.add(i)) now.did.remove(i); show() }
                show()
            }, column())
        }
    }

    // --- What is made by hand ---------------------------------------------------------------------------------------------------

    /** What's on the go, with its row; what's waiting; what's finished; and the patterns. */
    private fun crafts(v: Notes, p: CraftsPage) {
        fun open(path: String) = openToRead(v.divider, DayVault.Listed(path, 0))
        keepOrder(p.projects.map { it.path })
        val now = p.projects.filter { it.state == "now" }.sortedBy { cardOrder.indexOf(it.path) }
        heading(words.states.getValue("now"))
        if (now.isEmpty()) quiet(words.nothingOn)
        val list = asList(v.divider.folder)
        fun line(c: Craft) = page.addView(line(c.name, listOfNotNull(c.row?.takeIf(String::isNotEmpty)?.let { "${words.row} $it" }, aboutCraft(c).takeIf(String::isNotEmpty)).joinToString(" · "), "🧶", v.pictures[c.path], kindFill("making")) { open(c.path) }, column())
        for (c in now) if (list) line(c) else page.addView(craftCard(v.divider, c, v.pictures[c.path], whole = true) { open(c.path) }, column(10))
        val waiting = p.projects.filter { it.state == "paused" || it.state == "other" }.sortedBy { cardOrder.indexOf(it.path) }
        if (waiting.isNotEmpty() && folding("crafts-waiting", words.waiting, waiting.size))
            for (c in waiting) if (list) line(c) else page.addView(craftCard(v.divider, c, v.pictures[c.path], whole = false) { open(c.path) }, column(10))
        val finished = p.projects.filter { it.state == "finished" }
        if (finished.isNotEmpty() && folding("crafts-finished", words.finishedOnes, finished.size))
            covers(v, v.pictures, "crafts-finished", finished.map { Title(it.path, "project", "done", creator = it.craft.takeIf { _ -> it.finished == null && it.craft.isNotEmpty() }, day = it.finished) }) { openToRead(v.divider, it) }
        if (p.patterns.isNotEmpty() && folding("crafts-patterns", words.patterns, p.patterns.size)) for (x in p.patterns) {
            val pdf = x.path.endsWith(".pdf", ignoreCase = true)
            val its = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(48)
                setPadding(dp(8), dp(6), dp(8), dp(6))
                taps(Color.TRANSPARENT, 8) { if (pdf) openFile(x.path) else open(x.path) }
                addView(text(x.name, 16f))
                listOfNotNull(x.craft, x.difficulty, x.designer, "PDF".takeIf { pdf }).filter(String::isNotEmpty).joinToString(" · ").takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft)) }
            }
            page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                addView(its, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                v.divider.makes.find { it.kind == "project" }?.let { m ->
                    addView(pill("+ ${words.makes.getValue(m.kind)}", "${words.start.start}: ${x.name}") { startProject(v.divider, m, x) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
                }
            }, column(4))
        }
    }

    /** Asks a project's name, its craft and whom it's for, with what the pattern says; then its note opens, to be read. */
    private fun startProject(d: Divider, m: Make, from: CraftPattern) {
        val uri = prefs.vaultUri ?: return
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
            lifecycleScope.launch {
                withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).createFrom(m, title, from.path, said(craft), said(whom), LocalDate.now()) } }
                    .onFailure(::sayWhy).onSuccess { go(Place(d.folder, it)) }
            }
        }
    }

    /** The projects stay in the order the page opened with: one changed would go to the top, from under the finger. */
    private fun keepOrder(paths: List<String>) { cardOrder = cardOrder + paths.filter { it !in cardOrder } }

    // --- Health -------------------------------------------------------------------------------------------------------------------

    /** The day of the month whose numbers are said under it. */
    private var monthDay: LocalDate? = null
    /** The day of the week whose numbers are said in full. */
    private var healthDay: LocalDate? = null

    /** The last days as this app's files have them, today's habits about them, and the month's workouts. Nothing is said of what they mean. */
    private fun health(v: Notes, h: HealthPage) {
        v.day?.let { d ->
            val mine = d.layout.habits.filter { it.property in d.layout.health?.habits.orEmpty() && it.type != "text" }
            if (mine.isNotEmpty()) heading(words.today)
            if (mine.isNotEmpty()) page.addView(Flow(this, dp(8)).apply { for (x in mine) addView(chip(d, x)) }, column(10))
        }
        heading(words.lastWeek)
        val at = healthDay?.takeIf { d -> h.week.any { it.date == d } } ?: v.today
        weekBars(v, words.steps, h, h.steps, at, { it.steps?.toDouble() }, ::whole)
        weekBars(v, words.sleep, h, h.sleep, at, { it.sleep }, ::tenths)
        h.week.find { it.date == at }?.let { d ->
            page.addView(text("${capital(longDay(d.date))}: ${healthSaid(d)}", 15f).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }, column(10))
        }
        if (h.week.any { it.workouts.isNotEmpty() }) page.addView(text("● ${words.aWorkout}", 13f, soft), column(4))

        healthHabits(h)
        h.course?.let(::cycle)
        plan(v, h)

        val m = h.month
        page.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(10)))
        monthTop(m.month, YearMonth.now()) { goToMonth(v.divider, it) }
        fun sum(n: Int, minutes: Int) = listOfNotNull(words.workoutsCount(n), minutes.takeIf { it > 0 }?.let(::lasting)).joinToString(" · ")
        page.addView(text(sum(m.sessions, m.minutes), 17f, face = Typeface.DEFAULT_BOLD), column(4))
        page.addView(text("${capital(m.month.minusMonths(1).format(DateTimeFormatter.ofPattern("LLLL", words.locale)))}: ${sum(m.before, m.minutesBefore)}", 14f, soft), column(2))
        healthDays(v, m)
        if (m.month != YearMonth.now()) page.addView(row(words.thisMonth, C.accent) { goToMonth(v.divider, YearMonth.now()) }, column())
        heading(words.workouts)
        if (m.workouts.isEmpty()) quiet(words.noWorkouts)
        else if (!m.log) quiet(words.noLog)
        val key = "workouts-${m.month}"
        val some = if (key in opened || m.workouts.size <= WORKOUTS + 1) m.workouts else m.workouts.take(WORKOUTS)
        for (w in some) page.addView(workoutCard(w, m.log, h), column(10))
        if (some.size < m.workouts.size) page.addView(row("${words.showAll} (${m.workouts.size})", C.accent) { opened += key; redraw(v) }, column())
        h.goals?.let { g ->
            heading(words.goals)
            noteTable(g.table)
            page.addView(row(words.openIt, C.accent) { openToRead(v.divider, DayVault.Listed(g.note, 0)) }, column(2))
        }
        h.own?.let { monthNote(v, m.month, it) }
        h.medication?.let { medication(v, it) }
        appointments(v, h)
    }

    /** The health habits that are ticked or not, each with its last seven days. */
    private fun healthHabits(h: HealthPage) {
        if (h.ticks.isEmpty()) return
        heading(words.course.habits)
        for (t in h.ticks) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            val said = words.course.counts(t.days.count { it == true }, t.month)
            contentDescription = "${t.name}: $said. " + t.days.withIndex().filter { it.value == true }.joinToString(", ") { longDay(h.week[it.index].date) }
            isFocusable = true
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(t.name, 16f, face = Typeface.DEFAULT_BOLD))
                addView(text(said, 13f, soft))
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
            for ((i, done) in t.days.withIndex()) addView(text(h.week[i].date.format(DateTimeFormatter.ofPattern("EEEEE", words.locale)).uppercase(words.locale), 12f, if (done == true) C.text else soft, if (done == true) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
                gravity = Gravity.CENTER
                includeFontPadding = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                background = shape(if (done == true) doneFill else Color.TRANSPARENT, 12, if (done == true) C.ok else if (done == null) line else edge)
            }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginStart = dp(3) })
        }, column(4))
    }

    /** Where the cycle is, and the last periods: only what is written. */
    private fun cycle(c: Course) {
        val w = words.course
        heading(w.cycle)
        if (c.day != null) {
            page.addView(text(c.periodDay?.let(w.periodDay) ?: w.cycleDay(c.day), 17f, face = Typeface.DEFAULT_BOLD), column(6))
            c.next?.let { next ->
                val late = java.time.temporal.ChronoUnit.DAYS.between(next, LocalDate.now()).toInt()
                page.addView(text(capital(w.next(shortDay(next))) + if (late > 0) " (${w.late(late)})" else "", 15f, soft), column(1))
            }
            if (c.length != null) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                for (i in 1..maxOf(c.length, c.day)) addView(View(this@MainActivity).apply {
                    background = shape(if (i <= c.bleeding) ink(0xC2456F, 0xDC6B91) else ink(0xE5DDCD, 0x3C3C45), 3, if (i == c.day) C.text else null)
                }, LinearLayout.LayoutParams(0, dp(18), 1f).apply { marginEnd = dp(1) })
            }, column(10))
        }
        if (c.periods.isEmpty()) {
            quiet(w.none)
            if (c.phoneHasNone) page.addView(text(w.phoneHasNone, 14f, soft), column(4))
        }
        else page.addView(text("${w.lastOnes}: " + (c.periods.map { if (it.start == it.end) shortDay(it.start) else "${shortDay(it.start)} – ${shortDay(it.end)}" } + listOfNotNull(c.length?.let(w.about))).joinToString(" · "), 14f, soft), column(8))
        if (c.length == null) page.addView(text(w.needTwo, 14f, soft), column(4))
        fun went(x: HowItWent?) = listOfNotNull(x?.sleep?.let { w.sleepIs(tenths(it)) }, x?.energy?.let { w.energyIs(java.text.NumberFormat.getInstance(words.locale).format(it)) }).joinToString(" · ")
        // Only with both to look at: one alone says nothing.
        if (went(c.during).isNotEmpty() && went(c.others).isNotEmpty()) for ((name, x) in listOf(w.during to c.during, w.others to c.others)) {
            page.addView(text(name, 14f, soft), column(8))
            page.addView(text(capital(went(x)), 15f), column(1))
        }
        if (c.writes) page.addView(Flow(this, dp(8)).apply { addView(pill(w.addPeriod, w.addPeriod, ::askPeriod)) }, column(10))
        else page.addView(text(w.chooseProperty, 14f, soft), column(6))
    }

    private fun askPeriod() {
        val w = words.course
        val today = LocalDate.now()
        var from = today
        var to = today
        val what = choice(w.hadIt)
        val dialog = AlertDialog.Builder(this).setTitle(w.cycle).setView(ScrollView(this).apply {
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(22), dp(8), dp(22), 0)
                addView(what, column())
                addView(text(w.firstDay, 13f, soft), column(8))
                addView(dayPicker(from, today) { from = it }, column(2))
                addView(text(w.lastDay, 13f, soft), column(10))
                addView(dayPicker(to, today) { to = it }, column(2))
            })
        }).setPositiveButton(words.save) { _, _ -> change { it.period(from, to, what.checkedRadioButtonId == 1, LocalDate.now()) } }.setNegativeButton(words.cancel, null).create()
        dialog.asPaper()
    }

    /** The training plan: today's workout open, the others with a tap. What was written there without being one shows as it is. */
    private fun plan(v: Notes, h: HealthPage) {
        val w = words.course
        val today = LocalDate.now()
        heading(w.plan)
        if (h.plan.isEmpty()) for (l in h.routine?.words.orEmpty()) page.addView(text("•  ${DayNote.plain(l)}", 16f), column(6))
        else page.addView(text(listOfNotNull(h.block, w.doneOf(h.plan.count { it.done != null }, h.plan.size)).joinToString(" · "), 14f, soft), column(4))
        for ((i, p) in h.plan.withIndex()) {
            val x = p.workout
            val now = today.dayOfWeek.value % 7 in x.days && p.done == null
            // Turned by hand, it's the other way round.
            val key = "plan-$i ${x.name} $now"
            val open = now != (key in opened)
            page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = shape(Color.TRANSPARENT, 10, line)
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    minimumHeight = dp(56)
                    setPadding(dp(12), dp(8), dp(12), dp(8))
                    val days = x.days.joinToString(", ") { weekday(it) }.ifEmpty { w.anyDay }
                    val done = p.done?.let { d -> listOfNotNull(w.doneOn(weekday(d.dayOfWeek.value % 7)), p.energy?.let { "${words.energy.lowercase(words.locale)} $it/5" }).joinToString(" · ") }
                    contentDescription = listOfNotNull(x.name, days, done, if (open) words.unfolded else words.folded).joinToString(", ")
                    taps(Color.TRANSPARENT, 10) { if (!opened.remove(key)) opened += key; redraw(v) }
                    addView(text(if (p.done != null) "✓" else "○", 18f, if (p.done != null) C.ok else soft, Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(dp(28), WRAP_CONTENT))
                    addView(LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        addView(text(x.name, 16f, face = Typeface.DEFAULT_BOLD))
                        addView(text(listOfNotNull(capital(days), done).joinToString(" · "), 13f, soft))
                    }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(text(if (open) "▾" else "▸", 16f, soft))
                }, column())
                if (open) addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(40), 0, dp(12), dp(12))
                    if (x.exercises.isEmpty()) addView(text(w.noExercises, 15f, soft))
                    for (e in x.exercises) addView(text(DayNote.plain(e), 16f), column(4))
                    addView(Flow(this@MainActivity, dp(8)).apply {
                        val note = h.routine!!.note
                        if (p.done != today) addView(pill(w.didIt, "${w.didIt}: ${x.name}") { change { it.planDone(note, x.name, LocalDate.now()) } }.apply {
                            if (now) { setTextColor(C.onAccent); typeface = Typeface.DEFAULT_BOLD; background = shape(C.accent, 22) }
                        })
                        addView(pill(w.change, "${w.change}: ${x.name}") { askWorkout(v.divider, note, x, i) })
                        addView(pill(w.takeOut, "${w.takeOut}: ${x.name}") {
                            AlertDialog.Builder(this@MainActivity).setMessage(w.takeOutAsk(x.name)).setPositiveButton(w.takeOut) { _, _ -> change { it.changePlan(v.divider, note, null, i, x.name) } }.setNegativeButton(words.cancel, null).create().asPaper()
                        })
                    }, column(12))
                }, column())
            }, column(8))
        }
        page.addView(Flow(this, dp(8)).apply { 
            addView(pill(w.addWorkout, w.addWorkout) { askWorkout(v.divider, h.routine?.note, null, null) })
            // A plan in blocks: the next one starts after saying what happens to this one.
            h.nextBlock?.let { next ->
                val note = h.routine!!.note
                addView(pill(w.nextBlock, "${w.nextBlock}: $next") {
                    AlertDialog.Builder(this@MainActivity).setMessage(w.nextBlockSays(next)).setPositiveButton(w.startBlock) { _, _ -> change { it.startBlock(note, next, LocalDate.now()) } }.setNegativeButton(words.cancel, null).create().asPaper()
                })
            }
        }, column(12))
        h.routine?.let { r -> page.addView(row(words.openIt, C.accent) { openToRead(v.divider, DayVault.Listed(r.note, 0)) }, column(2)) }
    }

    /** A day of the week by its number, 0 Sunday: "segunda", without its "-feira". */
    private fun weekday(n: Int) = java.time.DayOfWeek.of(if (n == 0) 7 else n).getDisplayName(java.time.format.TextStyle.FULL_STANDALONE, words.locale).removeSuffix("-feira")

    private fun askWorkout(d: Divider, note: String?, old: PlanWorkout?, at: Int?) {
        val w = words.course
        val name = field().apply { hint = w.name; setText(old?.name.orEmpty()); setSelection(text.length) }
        val boxes = listOf(1, 2, 3, 4, 5, 6, 0).map { n -> n to CheckBox(this).apply { text = weekday(n).take(3); contentDescription = weekday(n); textSize = 15f; minHeight = dp(44); isChecked = old?.days.orEmpty().contains(n) } }
        val exercises = field().apply {
            isSingleLine = false
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 4
            hint = w.exercises
            setText(old?.exercises.orEmpty().joinToString("\n"))
        }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(w.planDays, 13f, soft), column(4))
            addView(Flow(this@MainActivity, dp(8)).apply { for ((_, b) in boxes) addView(b) }, column(2))
            addView(exercises, column(8))
        }
        ask(w.plan, null, name, below, { name.text.isNotBlank().also { if (!it) name.error = w.name } }) {
            val to = PlanWorkout(boxes.filter { it.second.isChecked }.map { it.first }, name.text.toString(), exercises.text.toString().lines())
            change { it.changePlan(d, note, to, at, old?.name.orEmpty()) }
        }
    }

    /** The month's days, each with its workouts as dots, its steps and its sleep. A tap says one in full, and leads to its note. */
    private fun healthDays(v: Notes, m: HealthMonth) {
        val known = m.days.associateBy { it.date }
        val today = LocalDate.now()
        val at = monthDay?.takeIf { it in known }
        monthWeeks(m.month, 76, under = { days ->
            // What the day says goes under its week, where it was tapped.
            if (at != null && at in days) {
                page.addView(text("${capital(longDay(at))}: ${healthSaid(known.getValue(at))}", 15f).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }, column(8))
                m.notes[at]?.let { note -> page.addView(row(words.openDay, C.accent) { openFrom(note) }, column()) }
            }
        }) { date ->
            val d = known[date]
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                setPadding(0, dp(6), 0, dp(4))
                fun add(says: String, size: Float, colour: Int = soft, face: Typeface = Typeface.DEFAULT) =
                    addView(text(says, size, colour, face).apply { gravity = Gravity.CENTER; maxLines = 1; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(2) })
                add("${date.dayOfMonth}", 15f, if (d != null) C.text else soft, if (date == today) Typeface.DEFAULT_BOLD else Typeface.DEFAULT)
                if (d == null) return@apply
                add("●".repeat(minOf(d.workouts.size, 3)) + if (d.period) "🩸" else "", 9f)
                add(d.steps?.let { whole(it.toDouble()) }.orEmpty(), 11f, C.text)
                add(d.sleep?.let(::tenths).orEmpty(), 11f)
                contentDescription = listOfNotNull(longDay(date), words.today.takeIf { date == today }, healthSaid(d)).joinToString(", ")
                taps(if (date == at) ColorUtils.blendARGB(paper, sectionColour(v), 0.35f) else Color.TRANSPARENT, 8, if (date == today) C.accent else null) { monthDay = date.takeIf { it != monthDay }; redraw(v) }
            }
        }
        page.addView(text(listOfNotNull("● ${words.aWorkout}", words.monthLegend, "🩸 ${words.period}".takeIf { m.days.any { it.period } }).joinToString(" · "), 13f, soft), column(8))
    }

    private fun sectionColour(v: Notes) = allTabs().find { it.to.folder == v.divider.folder }?.colour ?: C.accent

    private fun whole(n: Double) = java.text.NumberFormat.getIntegerInstance(words.locale).format(Math.round(n))
    private fun tenths(n: Double) = java.text.NumberFormat.getInstance(words.locale).apply { maximumFractionDigits = 1 }.format(n) + " h"
    private fun lasting(minutes: Int) = listOfNotNull((minutes / 60).takeIf { it > 0 }?.let { "$it h" }, (minutes % 60).takeIf { it > 0 }?.let { "$it min" }).joinToString(" ")
    private fun healthSaid(d: HealthDay) = listOfNotNull(
        "${words.steps} ${d.steps?.let { whole(it.toDouble()) } ?: words.notRecorded}", "${words.sleep} ${d.sleep?.let(::tenths) ?: words.notRecorded}",
    ).plus(d.workouts).plus(listOfNotNull(words.period.takeIf { d.period })).joinToString(" · ")

    /** Seven days as bars, with the habit's own marks as lines. A day with nothing recorded is empty, not zero. */
    private fun weekBars(v: Notes, name: String, h: HealthPage, marks: List<Pair<String, Double>>, at: LocalDate, valueOf: (HealthDay) -> Double?, says: (Double) -> String) {
        val known = h.week.mapNotNull(valueOf)
        page.addView(text(name, 16f, face = Typeface.DEFAULT_BOLD), column(14))
        page.addView(text(if (known.isEmpty()) words.noneRecorded else words.meanOf(says(known.average()), known.size), 13f, soft), column(1))
        if (known.isEmpty()) return
        val most = maxOf(1.0, known.max(), marks.maxOfOrNull { it.second } ?: 0.0)
        val room = dp(96)
        // Above the tallest bar, its number.
        val top = dp(20)
        val colour = allTabs().find { it.to.folder == v.divider.folder }?.colour ?: C.accent
        page.addView(FrameLayout(this).apply {
            for ((mark, value) in marks) {
                val y = top + room - (room * value / most).toInt()
                addView(View(this@MainActivity).apply { setBackgroundColor(line) }, FrameLayout.LayoutParams(MATCH_PARENT, dp(1)).apply { topMargin = y })
            }
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                for (d in h.week) addView(LinearLayout(this@MainActivity).apply {
                    val value = valueOf(d)
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER_HORIZONTAL
                    contentDescription = "${longDay(d.date)}: ${healthSaid(d)}"
                    val chosen = d.date == at
                    taps(Color.TRANSPARENT, 8) { healthDay = d.date; redraw(v) }
                    addView(LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                        addView(text(value?.let(says)?.removeSuffix(" h") ?: "–", 12f, if (chosen) C.text else soft, if (chosen) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply { maxLines = 1; includeFontPadding = false; background = shape(paper, 2) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                        if (value != null) addView(View(this@MainActivity).apply {
                            val r = dp(4).toFloat()
                            background = GradientDrawable().apply { setColor(if (chosen) colour else ColorUtils.blendARGB(paper, colour, 0.6f)); cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f) }
                        }, LinearLayout.LayoutParams(dp(22), maxOf(dp(2), (room * value / most).toInt())).apply { topMargin = dp(3) })
                    }, LinearLayout.LayoutParams(MATCH_PARENT, top + room))
                    addView(text(d.date.format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3), 12f, if (chosen) C.text else soft, if (chosen) Typeface.DEFAULT_BOLD else Typeface.DEFAULT), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(4) })
                    addView(text("●".repeat(minOf(d.workouts.size, 3)), 9f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            })
        }, column(6))
        if (marks.isNotEmpty()) page.addView(text("— " + marks.joinToString(" · ") { "${it.first} ${says(it.second)}" }, 13f, soft), column(2))
    }

    /** A workout, with how much energy there was for it and how it went, when there is a log to write that in. */
    private fun workoutCard(w: LoggedWorkout, log: Boolean, h: HealthPage) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = shape(Color.TRANSPARENT, 10, line)
        val day = capital(w.date.format(DateTimeFormatter.ofPattern("EEE, d MMM", words.locale)).replace(".", ""))
        addView(text(day, 13f, soft))
        addView(text(w.title.ifEmpty { words.aWorkout }, 17f, face = Typeface.create("serif", Typeface.BOLD)), column(1))
        if (!log) return@apply
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(text(words.energy, 15f, soft), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            for (n in 1..5) addView(text("$n", 16f, if (n <= (w.energy ?: 0)) C.onAccent else C.text, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                contentDescription = "${words.energy} $n/5"
                isSelected = n == w.energy
                // The same one again takes it out.
                taps(if (n <= (w.energy ?: 0)) C.accent else Color.TRANSPARENT, 22, if (n <= (w.energy ?: 0)) null else edge) { changeWorkout(w, energy = if (n == w.energy) 0 else n) }
            }, LinearLayout.LayoutParams(dp(44), dp(44)).apply { marginStart = dp(6) })
        }, column(8))
        joins(w, h)?.let { addView(it, column(10)) }
        addView(typedBox("${w.date} ${w.n ?: 0}", words.howItWent, w.words, true) { v, says -> v.changeWorkout(w.date, w.n ?: 0, null, says, w.words, LocalDate.now()) }, column(10))
    }

    /** What was recorded and a workout of the plan, as one entry of the log: a button to join them, or to change that. */
    private fun joins(w: LoggedWorkout, h: HealthPage): View? {
        val note = h.routine?.note ?: return null
        val names = h.plan.map { it.workout.name }
        val c = words.course
        fun join(name: String?) = change { it.joinPlan(note, w, name, LocalDate.now()) }
        // A workout of the plan written by itself, on a day this app recorded too.
        w.beside?.let { record -> return names.find { it.equals(w.title, ignoreCase = true) }?.let { own -> pill(c.joinRecord(record), c.joinRecord(record)) { join(own) } } }
        if (w.record == null || (names.isEmpty() && w.plan == null)) return null
        val choices = names.filter { it != w.plan }.map { it to it } + listOfNotNull(w.plan?.let { null to c.notJoined })
        val says = w.plan?.let { "${c.joinedTo}: $it" } ?: c.joinPlan
        return pill(says, "$says, ${w.title}") {
            AlertDialog.Builder(this).setTitle(c.joinedTo).setItems(choices.map { it.second }.toTypedArray()) { _, i -> join(choices[i].first) }.setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    private fun changeWorkout(w: LoggedWorkout, energy: Int) = change { it.changeWorkout(w.date, w.n ?: 0, energy, null, w.words, LocalDate.now()) }

    /** What was typed and couldn't be saved, by its box: it stays there, to try again or to copy. */
    private val unsaved = mutableMapOf<String, String>()

    /** What a note says in one of its places, in a box to tap and write in. */
    private fun typedBox(key: String, name: String, value: String, many: Boolean, write: (DayVault, String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val left = unsaved[key]
        val now = left ?: value
        addView(text(now.ifEmpty { name }, 16f, if (now.isEmpty()) soft else C.text).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            contentDescription = "$name: $now"
            taps(Color.TRANSPARENT, 8, if (left == null) edge else C.warn) {
                val field = field().apply {
                    if (many) {
                        isSingleLine = false
                        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                        minLines = 3
                    }
                    setText(now)
                    setSelection(text.length)
                }
                ask(name, left?.let { "${words.nowSays}: ${value.ifEmpty { "–" }}" }, field) {
                    val says = field.text.toString()
                    if (says.trim() == value) { if (unsaved.remove(key) != null) shown?.let(::redraw) }
                    else { unsaved[key] = says; change({ unsaved.remove(key) }) { write(it, says) } }
                }
            }
        }, column())
        if (left != null) addView(text(words.unsaved, 13f, C.warn), column(3))
    }

    /** What is written once a month: the measurements and how it felt. */
    private fun monthNote(v: Notes, month: YearMonth, own: MonthNote) {
        heading(words.monthNotes(month.format(DateTimeFormatter.ofPattern("LLLL", words.locale))))
        for ((name, value) in own.fields) {
            page.addView(text(name, 13f, soft), column(8))
            page.addView(typedBox("${own.note} $name", name, value, false) { vault, says -> vault.changeNote(own.note) { HealthNotes.withField(it, name, says, value) } }, column(3))
        }
        own.felt?.let { felt ->
            page.addView(text(words.howFelt, 13f, soft), column(8))
            page.addView(typedBox("${own.note} #", words.howFelt, felt, true) { vault, says -> vault.changeNote(own.note) { HealthNotes.withFelt(it, says, felt) } }, column(3))
        }
        page.addView(row(words.openIt, C.accent) { openToRead(v.divider, DayVault.Listed(own.note, 0)) }, column(4))
    }

    /** A note's table, each row under its first cell: a phone is too narrow for its columns. */
    private fun noteTable(t: NoteTable?) {
        if (t == null) quiet(words.nothingWritten)
        for (r in t?.rows.orEmpty()) {
            page.addView(text(r[0].ifEmpty { "–" }, 16f, face = Typeface.DEFAULT_BOLD), column(10))
            val more = r.drop(1).mapIndexedNotNull { i, cell -> cell.takeIf(String::isNotEmpty)?.let { listOfNotNull(t!!.head.getOrNull(i + 1)?.takeIf(String::isNotEmpty), it).joinToString(": ") } }
            if (more.isNotEmpty()) page.addView(text(more.joinToString(" · "), 15f), column(1))
        }
    }

    private fun medication(v: Notes, m: Medication) {
        heading(words.medication)
        noteTable(m.now)
        for ((i, change) in m.changes.withIndex()) page.addView(text("${shortDay(change.first)} · ${change.second}", 15f, soft), column(if (i == 0) 12 else 4))
        page.addView(Flow(this, dp(8)).apply { addView(pill(words.addChange, "${words.medication}: ${words.addChange}") { askChange(m.note) }) }, column(12))
        page.addView(row(words.openIt, C.accent) { openToRead(v.divider, DayVault.Listed(m.note, 0)) }, column(2))
    }

    private fun askChange(note: String) {
        var date = LocalDate.now()
        val name = field().apply { hint = words.medicine }
        val more = field().apply { hint = words.medMore }
        val what = choice(words.medChanges)
        ask(words.whatChanged, null, name, LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(what, column())
            addView(more, column(4))
            addView(dayPicker(date, LocalDate.now()) { date = it }, column(10))
        }) { change { v -> v.changeNote(note) { HealthNotes.withChange(it, what.checkedRadioButtonId - 1, name.text.toString(), more.text.toString(), date) } } }
    }

    private fun appointments(v: Notes, h: HealthPage) {
        val make = v.divider.makes.find { it.kind == "appointment" }
        if (make == null && h.coming.isEmpty() && h.past.isEmpty()) return
        heading(words.appointments)
        if (h.coming.isEmpty()) quiet(words.noAppointments)
        fun line(a: Appointment, name: String, said: List<String>) {
            page.addView(noteRow(listOfNotNull(words.cancelled.takeIf { a.cancelled }, a.date?.let(::shortDay), a.time.takeIf(String::isNotEmpty), a.place.takeIf(String::isNotEmpty), a.specialty.takeIf(String::isNotEmpty)).joinToString(" · "), a.name) { openToRead(v.divider, DayVault.Listed(a.path, 0)) }, column(6))
            if (said.isNotEmpty()) page.addView(text("$name:\n" + said.joinToString("\n") { "•  $it" }, 15f, soft).apply { setPadding(dp(8), 0, dp(8), 0) }, column())
        }
        for (a in h.coming) line(a, words.toAsk, a.questions)
        if (make != null) page.addView(Flow(this, dp(8)).apply { addView(pill(words.addAppointment, words.addAppointment) { make(v.divider, make) }) }, column(12))
        if (h.past.isNotEmpty() && folding("past-appointments", words.pastOnes, h.past.size, folds = true)) for (a in h.past) line(a, words.nextSteps, a.next)
    }

    // --- The projects -----------------------------------------------------------------------------------------------------------

    /** What's on the go, what's waiting and what's finished, by the status in each note. */
    private fun projects(v: Notes, all: List<Project>) {
        if (all.isEmpty()) return quiet(words.noProjects)
        keepOrder(all.map { it.path })
        fun open(p: Project) = openToRead(v.divider, DayVault.Listed(p.path, 0))
        fun cards(some: List<Project>) { for (p in some.sortedBy { cardOrder.indexOf(it.path) }) if (asList(v.divider.folder)) page.addView(line(p.name, listOfNotNull(p.leftOff.firstOrNull(), aboutProject(p).takeIf(String::isNotEmpty)).joinToString(" · "), null, null) { open(p) }, column()) else page.addView(projectCard(p) { open(p) }, column(10)) }
        val now = all.filter { it.state == "now" }
        heading(words.states.getValue("now"))
        if (now.isEmpty()) quiet(words.nothingOn)
        cards(now)
        val waiting = all.filter { it.state == "paused" || it.state == "other" }
        if (waiting.isNotEmpty() && folding("projects-waiting", words.waiting, waiting.size)) cards(waiting)
        val finished = all.filter { it.state == "finished" }
        if (finished.isNotEmpty() && folding("projects-finished", words.finishedOnes, finished.size, folds = true)) for (p in finished) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            taps(Color.TRANSPARENT, 8) { open(p) }
            addView(text(p.name, 16f))
            aboutProject(p).takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft)) }
        }, column())
    }

    // --- Linear's issues ------------------------------------------------------------------------------------------------------

    /** By state, in the order Linear has them: those done start folded. */
    private fun issues(v: Notes, all: List<Issue>) {
        val l = linear ?: return
        val w = words.issue
        if (v.coming.isNotEmpty()) {
            heading(w.coming)
            for (s in v.coming) page.addView(text(s, 16f, soft).apply { setPadding(dp(8), dp(6), dp(8), dp(6)) }, column())
        }
        if (all.isEmpty()) quiet(w.none)
        for ((state, some) in Issues.groups(l, all)) {
            if (!folding("issues $state", state.ifEmpty { w.noState }, some.size, folds = some.all { it.closed != null })) continue
            for (i in some) page.addView(issueRow(v, l, i), column())
        }
    }

    private fun issueRow(v: Notes, l: Linear, i: Issue) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        val w = words.issue
        val late = i.closed == null && i.due != null && i.due < v.today
        val says = listOf(i.issue, i.assignee, i.due?.let(::shortDay).orEmpty(), i.priority.takeIf(String::isNotEmpty)?.let(w.priorities::getValue).orEmpty()).filter(String::isNotEmpty).joinToString(" · ")
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            addView(text(i.title, 16f, if (i.closed != null) soft else C.text))
            addView(text(says, 13f, if (late) ink(0x8F2F1B, 0xFFB5A3) else soft))
            contentDescription = "${i.title}, $says"
            taps(Color.TRANSPARENT, 8) { openToRead(v.divider, DayVault.Listed(i.path, 0)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(statePill(l, i))
    }

    private fun statePill(l: Linear, i: Issue): TextView {
        val now = i.state.ifEmpty { words.issue.noState }
        return pill("$now ▾", words.issue.stateOf(i.title, now)) { pickOne(words.issue.state, (Issues.states(l, i) + i.state).filter(String::isNotEmpty).distinct().map { it to it }, i.state) { changeIssue(i, "state", it, it) } }
            .apply { maxWidth = dp(150); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }
    }

    private fun pickOne(title: String, all: List<Pair<String, String>>, now: String, onPick: (String) -> Unit) =
        AlertDialog.Builder(this).setTitle(title).setSingleChoiceItems(all.map { it.second }.toTypedArray(), all.indexOfFirst { it.first == now }) { dialog, at -> dialog.dismiss(); onPick(all[at].first) }
            .setNegativeButton(words.cancel, null).create().asPaper()

    /** Writes it in the issue's note: the PC sends it to Linear. */
    private fun changeIssue(i: Issue, what: String, to: String, says: String) = change({ say(words.issue.moved(i.issue, says)) }) { it.changeNote(i.path) { t -> Issues.with(t, i.issue, what, to) } }

    /** At the top of an issue's note: its state, its priority, its day and its person, each changed with a tap. */
    private fun issueTop(l: Linear, i: Issue) {
        val w = words.issue
        page.addView(Flow(this, dp(8)).apply {
            addView(statePill(l, i))
            val priority = w.priorities.getValue(i.priority)
            addView(pill("$priority ▾", "${w.priority}: $priority") { pickOne(w.priority, Issues.PRIORITIES.map { it to w.priorities.getValue(it) }, i.priority) { changeIssue(i, "priority", it, w.priorities.getValue(it)) } })
            val day = i.due?.let(::longDay)
            addView(pill(i.due?.let { "${w.due}: ${shortDay(it)}" } ?: "+ ${w.due}", "${w.due}: ${day ?: words.taskGroups.getValue("noDate")}") {
                var due = i.due
                AlertDialog.Builder(this@MainActivity).setTitle(w.due).setView(LinearLayout(this@MainActivity).apply { setPadding(dp(22), dp(8), dp(22), 0); addView(dueOn(due) { due = it }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)) })
                    .setPositiveButton(words.save) { _, _ -> if (due != i.due) changeIssue(i, "due", due?.toString().orEmpty(), due?.let(::longDay) ?: words.taskGroups.getValue("noDate")) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            })
            addView(pill(if (i.assignee.isEmpty()) "+ ${w.person}" else "${w.person}: ${i.assignee}", "${w.person}: ${i.assignee.ifEmpty { "—" }}") {
                val who = field().apply { hint = i.assignee }
                ask(w.person, w.personHint, who, assigneesFor(who)) { who.text.toString().trim().let { if (it.isNotEmpty() && it != i.assignee) changeIssue(i, "assignee", it, it) } }
            })
            i.url?.let { addView(pill("Linear ↗", words.taskPen.inLinear(i.title)) { openWeb(it) }) }
        }, column(10))
    }

    /** The names other issues are given to, to tap. */
    private fun assigneesFor(who: EditText): View {
        var known = emptyList<Offer>()
        val (offers, again) = offered(who, atOnce = true) { known }
        prefs.vaultUri?.let { uri -> lifecycleScope.launch {
            known = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).assignees() }.getOrDefault(emptyList()) }.map { Offer(it) }
            again()
        } }
        return offers
    }

    private fun newIssue(l: Linear) {
        val w = words.issue
        val title = field().apply { hint = w.what }
        var due: LocalDate? = null
        val team = choice(l.teams.map { it.name })
        val who = field().apply { hint = w.who }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(dueOn(null) { due = it }, column())
            if (l.teams.size > 1) { addView(text(w.team, 13f, soft), column(12)); addView(team, column()) }
            addView(who, column(8))
            addView(text(w.mine, 13f, soft))
            addView(assigneesFor(who), column(4))
            addView(text(w.said, 13f, soft), column(12))
        }
        ask(w.new, null, title, below) {
            val key = if (l.teams.size > 1) l.teams[team.checkedRadioButtonId - 1].key else null
            change({ say(w.sent) }) { it.newIssue(LocalDate.now(), Issues.line(title.text.toString(), key, who.text.toString(), due)) }
        }
    }

    // --- Tabletop games -------------------------------------------------------------------------------------------------------

    /** What is coming, and the systems, the last used first: it's the one open; the others open with a tap. */
    private fun games(v: Notes, g: GamesPage) {
        fun open(path: String) = openToRead(v.divider, DayVault.Listed(path, 0))
        heading(words.nextGames)
        if (g.coming.isEmpty()) quiet(words.noNextGames)
        for (n in g.coming) page.addView(noteRow(whenGame(n), n.name) { open(n.path) }, column())
        if (g.toFile.isNotEmpty() && folding("games-to-file", words.toFile, g.toFile.size, folds = true)) for (n in g.toFile) page.addView(inboxRow(n.name, whenGame(n), { open(n.path) }) { filePlay(v.divider, n.path) }, column())
        for ((i, s) in g.systems.withIndex()) {
            // The first one is another key: one that was folded by hand stays so when the order changes.
            if (!folding("${if (i == 0) "system" else "system-below"} ${s.folder}", s.name, 0, folds = i > 0)) continue
            page.addView(text("${words.lastUsed}: ${shortDay(s.used)}", 14f, soft), column())
            val makes = Games.makes(v.divider.makes, s.folder, if (s.alone) emptyList() else s.games.map { it.folder })
            // A new game, and what is of the system and of none of its games. A single game's own are in its card.
            Flow(this, dp(8)).apply {
                v.divider.newGames?.let { all -> all.systems.find { it.system == s.folder }?.let { g -> addView(pill("+ ${words.newGame}", "${words.newGame}: ${s.name}") { newGame(v.divider, all, g) }) } }
                for (kind in if (s.alone) listOf("oneshot") else listOf("oneshot", "character")) makes.find { it.kind == kind }?.let { addView(makePill(v.divider, it, s.name)) }
            }.takeIf { it.childCount > 0 }?.let { page.addView(it, column(8)) }
            for (x in s.games) if (asList(v.divider.folder)) page.addView(line(x.name, listOfNotNull(words.states[x.project.state] ?: x.project.status, x.project.leftOff.firstOrNull()).filter(String::isNotEmpty).joinToString(" · "), null, null) { open(x.project.path) }, column()) else page.addView(gameCard(v, x, if (s.alone) makes else Games.makes(v.divider.makes, x.folder, s.games.map { it.folder })
                // One just made here: the PC hasn't seen it yet.
                .ifEmpty { v.divider.newGames?.systems?.find { it.system == s.folder }?.makes(x.folder.substringAfterLast('/')).orEmpty() }) { open(x.project.path) }, column(10))
            // The system's own note: a single game's is its card's.
            if (!s.alone) page.addView(row(words.aboutSystem(s.name)) { open(s.note) }, column(6))
            fun files(name: String, all: List<Pair<String, String?>>, open: (String) -> Unit = ::open) = page.moreOf(v, "${s.folder} $name", name, all, open)
            files(words.gameBooks, s.books.map { it to null }) { openFile(it) }
            files("One-shots", s.oneShots.map { it.path to whenGame(it, false) })
            // A single game's own are in its card.
            files(words.characters, s.characters.map { it to null })
            files("Liveplays", s.liveplays)
            files(words.otherNotes, s.notes.map { it to null })
            files(words.forGm, s.gm.map { it to null })
        }
    }

    // --- The search in all the notes ------------------------------------------------------------------------------------------

    /** Opens the search, with nothing in it yet. */
    private fun find() {
        looking?.cancel()
        finding = ""
        found = null
        go(FIND)
    }

    private fun findPage() {
        title(words.find.find)
        val said = text("", 14f, soft).apply { ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE) }
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val keys = getSystemService(InputMethodManager::class.java)
        fun show() {
            all.removeAllViews()
            val asked = finding.trim()
            val its = found?.takeIf { it.first == asked }?.second
            said.text = when {
                asked.isEmpty() -> ""
                its == null -> words.reading
                its.isEmpty() -> words.find.none(asked)
                its.size >= Search.MOST -> words.find.first(its.size)
                else -> words.find.found(its.size)
            }
            val colours = allTabs().associate { it.to.folder to it.colour }
            for (n in its.orEmpty()) all.addView(foundRow(n, asked, colours), column(8))
        }
        /** [again]: the notes may have changed since the last time. */
        fun look(after: Long, again: Boolean) {
            val uri = prefs.vaultUri ?: return
            val asked = finding.trim()
            looking?.cancel()
            if (asked.isEmpty()) return show()
            looking = lifecycleScope.launch {
                delay(after)
                val its = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).search(asked, again) } }
                // Something else is looked for by now, and its own answer is on the way.
                if (asked != finding.trim() || shown !== Finding) return@launch
                its.onFailure { said.text = "${words.cantRead}: ${it.message}" }.onSuccess { if (found != asked to it) { found = asked to it; show() } }
            }
        }
        val box = field().apply {
            hint = words.find.hint
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setText(finding)
            setSelection(finding.length)
            setOnEditorActionListener { _, _, _ -> keys.hideSoftInputFromWindow(windowToken, 0); true }
            doAfterTextChanged { if (finding != it.toString()) { finding = it.toString(); show(); look(TYPING, again = false) } }
        }
        val clear = barButton(R.drawable.ic_close, words.find.clear) { box.setText(""); box.requestFocus(); keys.showSoftInput(box, 0) }.apply { setColorFilter(C.text) }
        fun fits() { clear.visibility = if (finding.isEmpty()) View.INVISIBLE else View.VISIBLE }
        box.doAfterTextChanged { fits() }
        fits()
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(box, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(clear, LinearLayout.LayoutParams(dp(48), dp(48)))
        }, column(8))
        page.addView(said, column(6))
        page.addView(all, column(4))
        show()
        look(0, again = true)
        if (finding.isEmpty()) box.post { box.requestFocus(); keys.showSoftInput(box, 0) }
    }

    /** A note found: its name, where it is, and the words around what was looked for, which stand out. */
    private fun foundRow(n: FoundNote, asked: String, colours: Map<String?, Int>) = LinearLayout(this).apply {
        val folder = n.path.substringBefore('/', "")
        val d = dividers.find { it.folder == folder } ?: Search.apart(folder)
        fun marked(s: String) = SpannableString(s).apply { for (r in Search.places(Search.words(asked), s)) setSpan(StyleSpan(Typeface.BOLD), r.first, r.last + 1, 0) }
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        setPadding(dp(16), dp(8), dp(8), dp(8))
        taps(Color.TRANSPARENT, 4) {
            currentFocus?.let { getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(it.windowToken, 0) }
            fromHome(n.path, FIND)
        }
        foreground = stripe(colours[folder] ?: line, 4)
        addView(text("", 16f).apply { text = marked(n.name) })
        addView(text(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" "), 13f, soft))
        if (n.around.isNotEmpty()) addView(text("", 14f, soft).apply { text = marked("…${n.around}…"); maxLines = 3; ellipsize = android.text.TextUtils.TruncateAt.END }, column(2))
    }

    // --- Loose sheets, and short notes to look things up in ---------------------------------------------------------------------

    private fun sheets(v: Notes, p: SheetsPage) {
        for (g in p.guides) page.addView(row(Games.name(g)) { openToRead(v.divider, DayVault.Listed(g, 0)) }, column())
        val facts = v.facts ?: Facts(emptyList(), emptyMap())
        fun of(some: List<Sheet>, c: Chosen) = NoteFilters.left(some, facts, c, { it.path }, { it.name })
        val chosen = filters(v, facts, words.fields.filter.latest) { c -> p.groups.sumOf { of(it.sheets, c).size } }
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val colour = allTabs().find { it.to.folder == v.divider.folder }?.colour ?: line
        fun draw() {
            all.removeAllViews()
            val groups = Sheets.found(p, lookFor).map { it.copy(sheets = of(it.sheets, chosen)) }.filter { it.sheets.isNotEmpty() || it.locked.isNotEmpty() }
            if (groups.isEmpty() && lookFor.isNotBlank()) all.addView(text(words.sheets.none(lookFor.trim()), 15f, soft), column(16))
            for (g in groups) {
                if (g.name.isNotEmpty()) all.addView(text(g.name, 18f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(26))
                val key = "sheets ${g.name}"
                val whole = p.looks || key in opened || g.sheets.size <= FEW + 1
                for (s in if (whole) g.sheets else g.sheets.take(FEW)) if (asList(v.divider.folder)) {
                    val says = if (ScreenText.gmOnly(s.path)) null else s.lines.firstOrNull { it.kind != "head" }?.let { (SHEET_SIGNS[it.kind] ?: "") + it.text }
                    all.addView(line(s.name, says, null, null) { openToRead(v.divider, DayVault.Listed(s.path, 0)) }, column())
                } else all.addView(sheet(v, s, colour, if (p.looks) null else v.notes.find { it.path == s.path }?.changed), column(12))
                if (!whole) all.addView(row("${words.showAll} (${g.sheets.size})", C.accent) { opened += key; draw() }, column())
                for (l in g.locked) all.addView(paper(colour, Sheets.lockedName(l)) { openNote(l) }.apply { addView(text("🔒 ${words.sheets.locked}", 14f, soft), column(6)) }, column(12))
            }
        }
        // With few of them, it's quicker to look with the eyes.
        if (p.looks && p.all > LOOK_FROM) page.addView(field().apply {
            hint = words.sheets.look
            setText(lookFor)
            doAfterTextChanged { lookFor = it.toString(); draw() }
        }, column(12))
        draw()
        page.addView(all, column())
    }

    /** A line of colour down the left side. */
    private fun stripe(colour: Int, width: Int) = android.graphics.drawable.InsetDrawable(object : android.graphics.drawable.ColorDrawable(colour) {
        override fun setBounds(left: Int, top: Int, right: Int, bottom: Int) = super.setBounds(left, top, left + dp(width), bottom)
    }, 0)

    /** A piece of paper with a name, in its divider's colour. */
    private fun paper(colour: Int, name: String, onTap: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        minimumHeight = dp(64)
        setPadding(dp(16), dp(12), dp(14), dp(12))
        taps(Color.TRANSPARENT, 4, line, onTap)
        foreground = stripe(colour, 4)
        addView(text(name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
    }

    private fun sheet(v: Notes, s: Sheet, colour: Int, changed: Long?) = paper(colour, s.name) { openToRead(v.divider, DayVault.Listed(s.path, 0)) }.apply {
        // What only the game master knows isn't said before it's asked for.
        val hidden = ScreenText.gmOnly(s.path)
        if (s.lines.isEmpty()) addView(text(words.sheets.empty, 15f, soft), column(6))
        for (l in if (hidden) emptyList() else s.lines) addView(text((SHEET_SIGNS[l.kind] ?: "") + l.text, 15f, if (l.kind == "done") soft else C.text, if (l.kind == "head") Typeface.DEFAULT_BOLD else null).apply {
            if (l.kind == "quote") setPadding(dp(10), 0, 0, 0)
        }, column(4))
        if (hidden || s.cut && !s.lines.last().text.endsWith("…")) addView(text("…", 15f, soft), column(2))
        changed?.takeIf { it > 0 }?.let { at -> addView(text(shortDay(java.time.Instant.ofEpochMilli(at).atZone(java.time.ZoneId.systemDefault()).toLocalDate()), 13f, soft), column(6)) }
    }

    // --- An association, a job ------------------------------------------------------------------------------------------------

    /** Each area folds, when there's more than one. */
    private fun areas(v: Notes, p: AreaPage) {
        val alone = p.areas.size == 1
        if (!alone && p.tasks.isNotEmpty()) page.addView(Flow(this, dp(8)).apply { areaTasks(p, true).forEach(::addView) }, column(12))
        val shows = p.areas.find { it.projects.isNotEmpty() }
        for (a in p.areas) if (alone || folding("area ${a.folder}", areaName(v, a), 0)) area(v, a, if (alone) areaTasks(p, p.tasks.size > 1) else emptyList(), a === shows)
    }

    private fun areaName(v: Notes, a: Area) = a.name.ifEmpty { title(v.divider) }

    private fun areaTasks(p: AreaPage, /** Says which list each is. */ named: Boolean) = p.tasks.map { (list, n) ->
        "${if (named) list.name else words.tasks}: ${words.area.toDo(n)}".let { says -> pill(says, says) {
            go(dividers.find { it.kind == "tasks" }?.let { Place(it.folder) } ?: Place())
            onlyList = list.note
        } }
    }

    /** What is coming by day, the inbox, the projects and the roles with their notes, and together what went by and what was written. */
    private fun area(v: Notes, a: Area, tasks: List<View>, /** With the choice of a list or cards. */ shows: Boolean) {
        fun open(path: String) = openToRead(v.divider, DayVault.Listed(path, 0))
        val w = words.area
        if (a.coming.isNotEmpty()) page.addView(text(w.coming(a.coming.size), 15f, soft), column(4))
        val makes = v.divider.makes.filter { m -> a.folders.sections[m.kind].orEmpty().contains(m.folder) }
        page.addView(Flow(this, dp(8)).apply {
            if (makes.size == 1) addView(makePill(v.divider, makes[0], areaName(v, a)))
            if (makes.size > 1) addView(pill("+ ${w.newOne}", "${w.newOne}: ${areaName(v, a)}") {
                AlertDialog.Builder(this@MainActivity).setTitle(w.newOne).setItems(makes.map { words.makes.getValue(it.kind) }.toTypedArray()) { _, i -> make(v.divider, makes[i]) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            })
            a.main?.let { addView(pill(w.about, "${w.about}: ${areaName(v, a)}") { open(it) }) }
            for (n in a.notes) addView(pill(Games.name(n), Games.name(n)) { open(n) })
            tasks.forEach(::addView)
        }, column(12))

        heading(words.nextGames)
        if (a.coming.isEmpty()) quiet(w.none)
        val days = a.coming.groupBy { it.date!! }.toList()
        val whole = "${a.folder} coming" in opened || days.size <= DAYS_AHEAD
        for ((date, all) in if (whole) days else days.take(DAYS_AHEAD)) page.addView(dayAhead(v, date, all, ::open), column(10))
        if (!whole) page.addView(row(w.moreComing(days.drop(DAYS_AHEAD).sumOf { it.second.size }), C.accent) { opened += "${a.folder} coming"; redraw(v) }, column())
        val to = a.eventsIn
        if (to != null && a.waiting.isNotEmpty()) page.addView(Flow(this, 0).apply { w.fileAll(a.waiting.size, Games.label(to)).let { says -> addView(pill(says, says) { fileEvents(a.waiting, to, says) }) } }, column(10))

        if (a.left.isNotEmpty()) heading("${w.inbox} (${a.left.size})")
        some("${a.folder} inbox", a.left, 6, v) { few ->
            for (n in few) page.addView(inboxRow(n.name, n.date?.let { whenGame(n, false) }, { open(n.path) }) { sortNote(n.path, a.folders) }, column())
        }

        if (a.projects.isNotEmpty()) {
            heading(w.projects)
            if (shows) page.getChildAt(page.childCount - 1).let { name ->
                page.removeView(name)
                page.addView(LinearLayout(this).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(name, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(showAs(v.divider.folder))
                }, column(20))
            }
            for (c in a.projects) if (asList(v.divider.folder) && c.note != null) page.addView(line(c.name, c.says?.lineSequence()?.firstOrNull(), null, null) { open(c.note) }, column())
            else page.addView(areaCard(v, "${a.folder} ${w.projects} ${c.name}", c, true, ::open), column(10))
        }
        if (a.roles.isNotEmpty()) heading(w.roles)
        for (c in a.roles) page.addView(LinearLayout(this).apply {
            addView(areaCard(v, "${a.folder} ${w.roles} ${c.name}", c, false, ::open), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(pill("+", w.newIn(c.name)) { addToRole(v.divider, c) }.apply { gravity = Gravity.CENTER; minWidth = dp(44) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8); topMargin = dp(4) })
        }, column(4))
        wentBy(v, a, ::open)
    }

    /** Makes a note in a role's folder, or adds a task to the role's own note, which is made if it has none. */
    private fun addToRole(d: Divider, c: AreaCard) {
        val w = words.area
        val name = field().apply { hint = if (c.folder == null) w.whatToDo else words.noteName }
        val kind = if (c.folder == null) null else choice(w.roleMakes).apply { setOnCheckedChangeListener { _, id -> name.hint = if (id == 2) w.whatToDo else words.noteName } }
        val isTask = { kind == null || kind.checkedRadioButtonId == 2 }
        val said = { name.text.toString().let { if (isTask()) RoleTasks.said(it) else DayNote.noteName(it) } }
        ask(w.newIn(c.name), null, name, kind, { said().isNotEmpty().also { if (!it) say(words.refused.getValue(Refusal.EMPTY)) } }) {
            val what = said()
            val pt = isPt()
            // An empty note, as the PC makes it.
            val plain = d.copy(template = null, templateText = null)
            if (isTask()) change({ say(w.taskAdded(c.name)) }) { vault -> vault.changeNote(c.note ?: vault.create(plain, c.folder!!, c.name)) { RoleTasks.with(it, what, pt) } }
            else {
                val uri = prefs.vaultUri ?: return@ask
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).create(plain, c.folder!!, what) } }.onFailure(::sayWhy).onSuccess { go(Place(d.folder, it, writing = true)) }
                }
            }
        }
    }

    /** A day that's coming: its date, and what there is, each once. */
    private fun dayAhead(v: Notes, date: LocalDate, all: List<DatedGame>, open: (String) -> Unit) = LinearLayout(this).apply {
        fun said(pattern: String) = date.format(DateTimeFormatter.ofPattern(pattern, words.locale))
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, dp(5), 0, dp(6))
            background = shape(allTabs().find { it.to.folder == v.divider.folder }?.colour ?: C.accent, 8, if (date == LocalDate.now()) C.text else null)
            val ink = ink(0x2B2B31, 0xFFFDF9)
            for ((s, size) in listOf((if (date == LocalDate.now()) words.today.lowercase(words.locale) else said("EEE").take(3)) to 13f, "${date.dayOfMonth}" to 20f, said("MMM").replace(".", "") to 13f)) addView(text(s, size, ink, if (size > 13f) Typeface.create("serif", Typeface.BOLD) else null).apply { gravity = Gravity.CENTER; includeFontPadding = false; setPadding(0, dp(1), 0, dp(1)) }, column())
            contentDescription = said("EEEE, d MMMM")
        }, LinearLayout.LayoutParams(dp(54), WRAP_CONTENT).apply { topMargin = dp(2) })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            for (n in all) addView(LinearLayout(this@MainActivity).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(if (all.size == 1) 68 else 48)
                setPadding(dp(12), dp(4), dp(4), dp(4))
                if (n.time.isNotEmpty()) addView(text(n.time, 14f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(12) })
                addView(LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(text(n.name, 16f).apply { if (n.cancelled) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
                    listOfNotNull(words.cancelled.takeIf { n.cancelled }, n.place.ifEmpty { null }).joinToString(" · ").ifEmpty { null }?.let { addView(text(it, 13f, soft)) }
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                contentDescription = listOf(n.name, whenGame(n, false)).joinToString(", ")
                taps(Color.TRANSPARENT, 8) { open(n.path) }
            }, column())
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    /** Sends the events that wait in the inbox to their folder, once the person has seen which. */
    private fun fileEvents(all: List<DatedGame>, to: String, says: String) = AlertDialog.Builder(this).setTitle(says)
        .setMessage(words.area.fileAllText(Games.label(to)) + "\n\n" + all.joinToString("\n") { n -> "• " + listOfNotNull(n.date?.let(::shortDay), n.name).joinToString(" · ") })
        .setPositiveButton(says) { _, _ -> change({ say(words.area.filedAll(all.size, Games.label(to))) }) { vault -> for (n in all) vault.file(n.path, to) } }
        .setNegativeButton(words.cancel, null).create().asPaper()

    /** Which part each area's past shows alone, by its folder. */
    private val onlyPart = mutableMapOf<String, String>()
    private val PART_SIGNS = mapOf("events" to "📅", "meetings" to "💬", "writing" to "✍️", "ideas" to "💡")

    /** The past events, the meetings, the texts and the ideas, the last one first, each with the first thing it says. */
    private fun wentBy(v: Notes, a: Area, open: (String) -> Unit) {
        val parts = Areas.PAST.filter { !a.past[it].isNullOrEmpty() }
        if (parts.isEmpty()) return
        val w = words.area
        heading(w.wentBy)
        val only = onlyPart[a.folder]?.takeIf { it in parts }
        if (parts.size > 1) page.addView(Flow(this, dp(8)).apply {
            for ((part, name) in listOf(null to w.all) + parts.map { it to w.past.getValue(it) }) addView(listButton(null, name, part?.let { a.past.getValue(it).size } ?: parts.sumOf { a.past.getValue(it).size }, part == only) {
                if (part == null) onlyPart -= a.folder else onlyPart[a.folder] = part
                redraw(v)
            })
        }, column(10))
        val changed = v.notes.associate { it.path to it.changed }
        fun day(n: DatedGame) = n.date ?: java.time.Instant.ofEpochMilli(changed[n.path] ?: 0).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
        val all = parts.filter { only == null || it == only }.flatMap { part -> a.past.getValue(part).map { part to it } }.sortedByDescending { day(it.second) }
        some("${a.folder} past ${only.orEmpty()}", all, 6, v) { few -> for ((part, n) in few) page.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(4), dp(6), dp(4), dp(6))
            addView(text(PART_SIGNS.getValue(part), 16f), LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
            val says = listOfNotNull(words.cancelled.takeIf { n.cancelled }, a.says[n.path]).joinToString(" · ")
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(n.name, 16f))
                if (says.isNotEmpty()) addView(text(says, 13f, soft).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END })
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(text(shortDay(day(n)), 13f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10) })
            contentDescription = listOf(w.past.getValue(part), n.name, says, shortDay(day(n))).filter(String::isNotEmpty).joinToString(", ")
            taps(Color.TRANSPARENT, 8) { open(n.path) }
        }, column()) }
    }

    // --- What waits in an inbox -------------------------------------------------------------------------------------------------

    /** A note to read, and beside it what files it. */
    private fun inboxRow(name: String, says: String?, onOpen: () -> Unit, onFile: () -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        addView(if (says == null) row(name, onTap = onOpen) else noteRow(says, name, onOpen), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(filePill(name, onFile), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
    }

    /** Everything that waits, by the inbox it's in: each note goes to its place, or to the trash. */
    private fun inboxPage(v: Inbox) {
        val w = words.week
        title("📥 ${words.area.inbox}")
        val own = v.own.orEmpty()
        if (own.isEmpty() && v.areas.isEmpty()) return quiet(w.empty)
        if (own.isNotEmpty()) {
            if (v.areas.isNotEmpty()) heading("${w.own} (${own.size})")
            some("inbox", own, 12, v) { few -> for (n in few) waitingNote(n) { fileNote(n.path) } }
        }
        for (a in v.areas) {
            heading(listOf(title(a.divider), a.area.name).filter(String::isNotEmpty).joinToString(" / ") + " (${a.notes.size})")
            some("inbox ${a.area.folder}", a.notes, 12, v) { few -> for (n in few) waitingNote(n) { sortNote(n.path, a.area) } }
        }
    }

    private fun waitingNote(n: DayVault.Listed, onFile: () -> Unit) = page.addView(LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(row(n.name) { fromHome(n.path, INBOX) }, column())
        addView(Flow(this@MainActivity, dp(8)).apply {
            addView(pill(words.week.file, words.inbox.file(n.name), onFile))
            lateinit var away: View
            away = pill(words.week.delete, "${words.week.delete}: ${n.name}") { drop(n.path, n.name, away) }
            addView(away)
        }, column().apply { marginStart = dp(8); bottomMargin = dp(10) })
        addView(View(this@MainActivity).apply { setBackgroundColor(line) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
    }, column(4))

    /** To the vault's trash, asking first only when other notes link to it. For a moment it can be undone. */
    private fun drop(path: String, name: String, button: View) {
        val uri = prefs.vaultUri ?: return
        val w = words.moves
        fun now() {
            var bin = ""
            change({ offerUndo(w.deleted(name)) { change { it.untrash(bin, path) } } }) { bin = it.trash(path) }
        }
        // Every note is looked through for links: the button shows it was tapped.
        fun busy(on: Boolean) { button.isEnabled = !on; button.alpha = if (on) .5f else 1f }
        lifecycleScope.launch {
            busy(true)
            val links = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).linksTo(path) }.getOrDefault(0) }
            busy(false)
            if (shown !is Inbox) return@launch
            if (links == 0) now() else sure(w.deleteAsk(name), "${w.deleteText}\n\n${w.deleteLinks(links)}", w.delete, ::now)
        }
    }

    // --- The trash ----------------------------------------------------------------------------------------------------------------

    /** The deleted notes: each to read, and to put back where it was, or in a folder when that isn't known. */
    private fun trashPage(v: Binned) {
        val w = words.trash
        title("🗑️ ${w.trash}")
        quiet(if (v.notes.isEmpty()) "${w.empty} ${w.text}" else w.text)
        some("trash", v.notes, 30, v) { few -> for (n in few) page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(8), dp(10), dp(8), dp(10))
            addView(text(n.name, 16f))
            addView(text(n.was?.let { w.was(place(it.note.substringBeforeLast('/', "")), shortDay(it.at.atZone(java.time.ZoneId.systemDefault()).toLocalDate())) } ?: w.unknown, 13f, soft))
            val back = if (n.was != null) w.back else w.backIn
            addView(Flow(this@MainActivity, dp(8)).apply {
                addView(pill(w.read, "${w.read}: ${n.name}") { readGone(n) })
                addView(pill(back, "$back ${n.name}") { putBack(n) })
            }, column(6))
        }, column(4)) }
    }

    /** A folder as the person knows it: its section's name, and the folders in it. */
    private fun place(folder: String) = if (folder.isEmpty()) words.loose else folder.split("/").let { f -> listOf(dividers.find { it.folder == f[0] }?.let(::title) ?: f[0]) + f.drop(1) }.joinToString(" / ")

    private fun putBack(n: Trash.Gone) {
        fun to(folder: String) {
            var at = ""
            change({ say(words.trash.isBack(at.substringAfterLast('/').dropLast(3), place(folder))) }) { at = it.restore(n, folder) }
        }
        if (n.was != null) to(n.was.note.substringBeforeLast('/', "")) else pickFolder(words.moves.moveTo(n.name), dividers.filter { it.folder.isNotEmpty() && !it.archive && it.kind != "tasks" }) { _, folder -> to(folder) }
    }

    private fun readGone(n: Trash.Gone) {
        val uri = prefs.vaultUri ?: return
        val w = words.trash
        lifecycleScope.launch {
            val says = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).trashedText(n.path) } }.onFailure(::sayWhy).getOrNull() ?: return@launch
            if (shown !is Binned) return@launch
            AlertDialog.Builder(this@MainActivity).setTitle(n.name).setMessage(says.trim().ifEmpty { w.blank }).setPositiveButton(if (n.was != null) w.back else w.backIn) { _, _ -> putBack(n) }.setNegativeButton(w.close, null).create().asPaper()
        }
    }

    // --- A week's review ----------------------------------------------------------------------------------------------------------

    private fun wholeWeek(v: Reading) = "week ${v.path}" in opened

    /** "21–27 December 2026"; with both months when the week has two. */
    private fun range(d: WeekDates): String {
        val of = if (words.locale.language == "pt") "d 'de' MMMM" else "d MMMM"
        val end = longDay(d.to)
        return if (d.from.month == d.to.month) "${d.from.dayOfMonth}–$end" else d.from.format(DateTimeFormatter.ofPattern(of + if (d.from.year == d.to.year) "" else if (words.locale.language == "pt") " 'de' yyyy" else " yyyy", words.locale)) + " – $end"
    }

    private fun weekTitle(v: DayVault.WeekNote) = page.addView(LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(words.week.number(v.its.dates.n), 28f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) })
            addView(text(range(v.its.dates), 15f, soft))
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        // Beside each other, so that a tap on one after another goes on through the weeks.
        for ((sign, says, to) in listOf(Triple("‹", words.week.before, v.before), Triple("›", words.week.after, v.after))) addView(text(sign, 26f, if (to == null) edge else C.accent).apply {
            gravity = Gravity.CENTER
            contentDescription = says
            isEnabled = to != null
            if (to != null) taps(Color.TRANSPARENT, 24) { go(place.copy(note = to, down = 0)) } else importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
    })

    /** What the PC gathered of the week, with what can be done about it. */
    private fun weekPage(path: String, v: DayVault.WeekNote) {
        val w = words.week
        val its = v.its
        if (its.days.isNotEmpty()) {
            heading(w.days)
            if (its.numbers.isNotEmpty()) page.addView(text(its.numbers.joinToString("  ·  "), 14f, soft), column(4))
            for (d in its.days) page.addView(LinearLayout(this).apply {
                minimumHeight = dp(52)
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(8), dp(6), dp(8), dp(6))
                val name = d.date.format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3).replaceFirstChar { it.titlecase(words.locale) } + " ${d.date.dayOfMonth}"
                addView(text(name, 15f, face = Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(dp(64), WRAP_CONTENT))
                addView(text(v.words[d.date].orEmpty(), 15f, face = Typeface.SERIF).apply { maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                val has = listOfNotNull("📅${d.events}".takeIf { d.events > 0 }, "✅${d.tasks}".takeIf { d.tasks > 0 }, "🧶".takeIf { d.making }).joinToString(" ")
                if (has.isNotEmpty()) addView(text(has, 13f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
                val today = d.date == LocalDate.now()
                if (today || d.note != null) taps(Color.TRANSPARENT, 8, if (today) C.accent else null) { if (today) go(Place()) else openFrom("${d.note}.md") }
            }, column(2))
        }
        if (its.issues.isNotEmpty()) {
            heading("${w.issues} · ${its.issues.size}")
            for (i in its.issues) page.addView(noteRow("${i.issue} · ${i.day}", "☑️ ${i.title}") { openWeb(i.url) }, column())
        }
        if (its.clears) {
            val notes = v.now?.notes ?: its.inboxes.sumOf { it.second }
            val late = v.now?.late?.count { !it.checked } ?: its.overdue.size
            heading(w.clear + if (notes + late > 0) " · ${notes + late}" else "")
            if (notes > 0) page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(56)
                addView(text("📥 ${w.waits(notes)}", 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                if (v.now != null) addView(pill(w.file, "${w.file}: ${w.waits(notes)}") { go(INBOX) })
            }, column())
            if (v.now != null) for (t in v.now.late) taskLine(t, dated = true, late = true)
            else for (t in its.overdue) page.addView(noteRow("${t.list} · ${t.due}", "⏰ ${t.title}") { }.apply { isClickable = false; background = null }, column())
            if (v.now == null) its.unread?.let(::quiet)
            if (notes + late == 0 && its.unread == null) quiet(w.allClear)
        }
        if (its.stalled.isNotEmpty()) {
            heading("${w.stalled} · ${its.stalled.size}")
            for (p in its.stalled) weekProject(path, p, v.acts)
        }
        if (its.habits.isNotEmpty()) {
            heading(words.habits)
            for (h in its.habits) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(6), 0, dp(6))
                addView(LinearLayout(this@MainActivity).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(text(h.name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(text(h.strip.replace('✓', '●').replace('·', '○').replace('-', '–'), 14f, C.ok, Typeface.MONOSPACE).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO })
                    addView(text(w.of(h.done, h.of), 15f, face = Typeface.DEFAULT_BOLD).apply { gravity = Gravity.END }, LinearLayout.LayoutParams(dp(64), WRAP_CONTENT))
                }, column())
                if (h.more.isNotEmpty()) addView(text(h.more, 13f, soft))
            }, column())
        }
        if (its.cards.isNotEmpty()) {
            heading(w.cards)
            for (c in its.cards) {
                val note = c.note?.let(v.notes::get)
                val list = if (c.made) "making" else kindList(note?.let(v.kinds::get) ?: "film")
                page.addView(line(c.name, c.says.ifEmpty { null }, if (c.made) "🧶" else signOf(note?.let(v.kinds::get), list), note?.let(v.pictures::get), kindFill(list)) { note?.let(::openFrom) }.apply { isEnabled = note != null }, column())
            }
        }
        its.next?.let { all ->
            heading(w.next)
            if (all.isEmpty()) quiet(w.noneNext)
            for (n in all) page.addView(LinearLayout(this).apply {
                setPadding(0, dp(6), 0, dp(6))
                addView(text(n.day.orEmpty(), 15f, face = Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(if (n.day == null) 0 else dp(92), WRAP_CONTENT))
                addView(text("", 15f).apply { text = rich(path, n.says) }.withLinks(), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            }, column())
        }
    }

    /** What is asked here is ticked in the review's note, as one would by hand: the PC does it. */
    private fun weekProject(path: String, p: WeekProject, acts: Boolean) {
        val w = words.week
        val note = p.note
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            minimumHeight = dp(48)
            setPadding(dp(8), dp(6), dp(8), dp(2))
            if (note != null) taps(Color.TRANSPARENT, 8) { openFrom("$note.md") }
            addView(text(p.name, 16f, face = Typeface.DEFAULT_BOLD))
            addView(text(p.says, 14f, soft))
        }, column(4))
        for ((name, says) in p.about) page.addView(text("$name: $says", 14f, soft).apply { setPadding(dp(8), 0, dp(8), dp(2)) }, column())
        if (p.did != null || p.asked != null) return page.addView(text(p.did?.let { "✓ $it" } ?: w.asked, 14f, soft).apply { setPadding(dp(8), dp(4), dp(8), dp(4)) }, column())
        if (!acts || note == null) return
        fun send(action: String, says: String = "") = change({ say(w.sent) }) { it.changeNote(path) { t -> Weeks.ask(t, note, action, says) ?: t } }
        page.addView(Flow(this, dp(8)).apply {
            addView(pill("+ ${words.addUpdate.removePrefix("+ ")}", "${words.addUpdate}: ${p.name}") { field().let { f -> ask(p.name, w.update, f) { f.text.toString().trim().takeIf(String::isNotEmpty)?.let { send("update", it) } } } })
            addView(pill(w.pause, "${w.pause}: ${p.name}") { send("pause") })
            addView(pill(w.finish, "${w.finish}: ${p.name}") { send("finish") })
        }, column(4).apply { marginStart = dp(8); bottomMargin = dp(10) })
    }

    private fun filePill(name: String, onFile: () -> Unit) = pill(words.inbox.fileIn, words.inbox.file(name), onFile)

    /** Files a note of the inbox in a section, or in a folder of it. */
    private fun fileNote(path: String, done: () -> Unit = {}) =
        pickFolder(words.inbox.file(path.substringAfterLast('/').dropLast(3)), dividers.filter { it.folder.isNotEmpty() && it.kind != "tasks" }) { d, to -> fileIn(path, to, title(d), done) }

    /** Files a note of an area's inbox in another of its folders. */
    private fun sortNote(path: String, a: AreaFolders, done: () -> Unit = {}) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            val folders = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).let { v -> a.places.filter(v::hasFolder).flatMap(v::folders) } } }.onFailure(::sayWhy).getOrNull() ?: return@launch
            val names = folders.map { f -> f.removePrefix("${a.folder}/").split("/").joinToString(" / ", transform = Games::label) }
            if (folders.isEmpty()) return@launch say(words.moves.only)
            AlertDialog.Builder(this@MainActivity).setTitle(words.inbox.file(path.substringAfterLast('/').dropLast(3))).setItems(names.toTypedArray()) { _, i -> fileIn(path, folders[i], names[i], done) }
                .setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    private fun fileIn(path: String, to: String, name: String, done: () -> Unit) = change({ say(words.inbox.filed(name)); done() }) { it.file(path, to) }

    /** A project or a role: how its note begins, and its other notes, the first few until the rest is asked for. */
    private fun areaCard(v: Notes, key: String, c: AreaCard, /** A project's has a frame. */ framed: Boolean, open: (String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        if (framed) { setPadding(dp(12), dp(2), dp(12), dp(10)); background = shape(Color.TRANSPARENT, 10, line) } else setPadding(0, 0, 0, dp(6))
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(44)
            setPadding(0, dp(8), 0, dp(4))
            addView(text(c.name, if (framed) 17f else 16f, face = Typeface.create("serif", Typeface.BOLD)))
            c.says?.let { addView(text(it, if (framed) 15f else 14f, if (framed) C.text else soft).apply { maxLines = if (framed) 4 else 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(3)) }
            if (!framed && c.toDo > 0) addView(text(words.area.toDo(c.toDo), 13f, soft), column(2))
            c.note?.let { n -> taps(Color.TRANSPARENT, 8) { open(n) } }
        }, column())
        val whole = key in opened || c.notes.size <= NAMED
        if (c.notes.isNotEmpty()) addView(Flow(this@MainActivity, dp(8)).apply {
            for (n in if (whole) c.notes else c.notes.take(NAMED)) addView(pill(Games.name(n), Games.name(n)) { open(n) })
            if (!whole) words.area.moreNotes(c.notes.size - NAMED).let { says -> addView(pill(says, "${c.name}: $says") { opened += key; redraw(v) }.apply { setTextColor(C.accent); background = null }) }
        }, column(6))
    }

    // --- Runes, cards, the wheel of the year ----------------------------------------------------------------------------------

    /** The first few, and the rest when asked for. */
    private fun <T> some(key: String, all: List<T>, few: Int, v: Shown, show: (List<T>) -> Unit) {
        val whole = key in opened || all.size <= few + 1
        if (all.isNotEmpty()) show(if (whole) all else all.take(few))
        if (!whole) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; redraw(v) }, column())
    }

    /** A day, on a button that opens its note. */
    private fun dayPill(d: LocalDate, s: String, says: String) = pill(s, says) {
        val note = (shown as? Notes)?.day?.layout?.note(d) ?: prefs.vaultUri?.let { DayVault(this, it).layout?.note(d) }
        dividers.filter { it.folder.isNotEmpty() && note?.startsWith("${it.folder}/") == true }.maxByOrNull { it.folder.length }?.let { go(Place(it.folder, note)) }
    }

    /** What is drawn, the wheel of the year, practices and study. Nothing is said of what a rune or a card means. */
    private fun spirit(v: Notes, s: SpiritPage) {
        fun open(path: String) = openToRead(v.divider, DayVault.Listed(path, 0))
        val w = words.spirit
        val parts = s.decks.map { (it.folder as String?) to (if (it.kind == "runes") w.runes else it.name) } + listOfNotNull(
            ("wheel" to w.celebrations).takeIf { s.wheel != null }, ("practices" to w.practices).takeIf { s.practices != null }, ("study" to w.study).takeIf { s.study != null || s.studying != null },
        )
        if (parts.isEmpty()) return
        val now = onlyKind?.takeIf { k -> parts.any { it.first == k } } ?: parts[0].first
        tabs(parts, now) { onlyKind = it; redraw(v) }
        // What is celebrated or done, and what it is; all of it opens the note.
        fun told(says: String, name: String, about: String, last: String?, path: String, first: Boolean = false) = page.addView(noteRow(says, name) { open(path) }.apply {
            (getChildAt(1) as TextView).setTypeface(null, Typeface.BOLD)
            if (first) (getChildAt(0) as TextView).setTextColor(C.accent)
            if (about.isNotEmpty()) addView(text(about, 15f).apply { setLineSpacing(0f, 1.15f) }, column(2))
            last?.let { addView(text(it, 13f, soft), column(2)) }
        }, column(4))
        s.decks.find { it.folder == now }?.let { deck(v, s, it, ::open) }
        if (now == "wheel") s.wheel?.let { all ->
            for ((i, x) in all.withIndex()) {
                val first = i == 0 && x.next != null
                val day = x.next?.let { n -> (if (x.around) "${w.around} " else "") + shortDay(n) }
                told(if (first) "${w.next} · $day · ${words.inDays(java.time.temporal.ChronoUnit.DAYS.between(v.today, x.next))}" else day ?: x.said, x.name, x.about, x.last, x.path, first)
            }
            s.near(v.today)?.let { near -> page.addView(Flow(this, dp(8)).apply { addView(pill(w.addCelebration, w.addCelebration) { askCelebration(all, near) }) }, column(8)) }
        }
        if (now == "practices") s.practices?.let { all ->
            some("practices ${v.divider.folder}", all, 6, v) { few ->
                for (p in few) told(listOf(p.date?.let(::shortDay).orEmpty(), p.type, if (p.moon.isEmpty()) "" else "🌙 ${p.moon}").filter(String::isNotEmpty).joinToString(" · "), p.name, p.about, null, p.path)
            }
            v.divider.makes.find { it.kind == "practice" }?.let { m -> page.addView(Flow(this, dp(8)).apply { addView(makePill(v.divider, m, w.practices)) }, column(8)) }
        }
        if (now == "study") {
            s.studying?.let { (note, now) ->
                page.addView(text(w.studying, 14f, soft), column(8))
                page.addView(typedBox("studying $note", w.studying, now, many = false) { vault, says -> vault.changeNote(note) { Spirit.withStudying(it, says, now) } }, column(4))
            }
            some("study ${v.divider.folder}", s.study.orEmpty(), 6, v) { few -> for (n in few) page.addView(row(n.substringAfterLast('/').dropLast(3)) { open(n) }, column()) }
            v.divider.makes.find { it.kind == "study" }?.let { m -> page.addView(Flow(this, dp(8)).apply { addView(makePill(v.divider, m, w.study)) }, column(8)) }
        }
    }

    /** What was drawn today, the last days', and all of a deck, with on how many days each one came up. */
    private fun deck(v: Notes, s: SpiritPage, d: Deck, open: (String) -> Unit) {
        val w = words.spirit
        // Decks kept in the same habit share its field, which is in the first one.
        val day = v.day?.takeIf { s.decks.first { it.habit == d.habit } === d }
        day?.layout?.habits?.find { it.property == d.habit && it.type == "text" }?.let { h ->
            page.addView(Flow(this, dp(8)).apply { addView(chip(day, h)) }, column(4))
            for (its in drawn(day, h)) page.addView(drawnCard(h, its), column(10))
        }
        if (d.habit == null) quiet(w.keep(d.name))
        val by = d.all.associateBy { it.path }
        val lately = d.lately.filter { it.date != v.today }.take(5)
        if (lately.isNotEmpty()) {
            page.addView(text(w.lately, 14f, soft), column(12))
            page.addView(Flow(this, dp(8)).apply {
                for (x in lately) by.getValue(x.note).let { its -> addView(dayPill(x.date, "${shortDay(x.date)}  ${listOf(its.sign, its.name).filter(String::isNotEmpty).joinToString(" ")}", "${longDay(x.date)}: ${its.name}")) }
            }, column(6))
        }
        if (d.all.isEmpty()) quiet(w.none[d.kind] ?: w.none.getValue("cards"))
        val groups = d.all.groupBy { x -> x.suit?.let { w.suits[it] } ?: if (d.kind == "runes" && x.group.isNotEmpty()) w.aett(x.group) else x.group }
        // A whole tarot is a long way down: each suit opens with a tap.
        val folded = d.all.size > 30 && groups.size > 1
        for ((group, all) in groups) {
            if (folded) { if (!page.smallFold(v, "${d.folder} $group", group.ifEmpty { words.otherNotes }, all.size)) continue }
            else if (group.isNotEmpty()) page.addView(text(group, 14f, soft).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14))
            val across = (resources.configuration.screenWidthDp / 90).coerceIn(4, 8)
            for (line in all.chunked(across)) page.addView(LinearLayout(this).apply {
                for (i in 0 until across) addView(line.getOrNull(i)?.let { tile(v, it, open) } ?: View(this@MainActivity), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(8) })
            }, column(8))
        }
        if (d.all.any { it.days > 0 }) quiet(w.count)
        if (!d.whole) mapOf("runes" to "rune", "other" to "thing").getOrDefault(d.kind, "card").let { kind -> page.addView(Flow(this, dp(8)).apply { addView(makePill(v.divider, Make(kind, d.folder), d.name)) }, column(10)) }
    }

    /** A rune or a card: its sign, its picture or its first letter, its name, and on how many days it came up. */
    private fun tile(v: Notes, x: DrawnThing, open: (String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        setPadding(dp(2), dp(8), dp(2), dp(8))
        contentDescription = listOfNotNull(x.name, x.days.takeIf { it > 0 }?.let(words.spirit.cameUp)).joinToString(", ")
        taps(Color.TRANSPARENT, 8, line) { open(x.path) }
        val picture = v.pictures[x.path]?.takeIf { x.sign.isEmpty() }
        if (picture != null) addView(ImageView(this@MainActivity).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            Pictures.show(this@MainActivity, lifecycleScope, picture, dp(64), this) {}
        }, LinearLayout.LayoutParams(MATCH_PARENT, dp(88)))
        else addView(text(x.sign.ifEmpty { x.name.replace(Regex("""^\d+\W+"""), "").ifEmpty { x.name }.take(1) }, 30f).apply { gravity = Gravity.CENTER; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, dp(44)))
        addView(text(x.name, 12f).apply { gravity = Gravity.CENTER; maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(2))
        addView(text(if (x.days > 0) "×${x.days}" else "", 12f, soft).apply { gravity = Gravity.CENTER })
    }

    private fun askCelebration(all: List<Sabbat>, near: Sabbat) {
        var which = near
        val did = field().apply { hint = words.spirit.whatDid }
        val year = field().apply { hint = words.spirit.year; inputType = InputType.TYPE_CLASS_NUMBER; setText("${near.year}"); contentDescription = words.spirit.year }
        val how = field().apply {
            hint = words.howItWent
            isSingleLine = false
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 2
        }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(how, column())
            addView(picker(words.spirit.sabbat, all.map { it.name }, all.indexOf(near)) { which = all[it]; year.setText("${which.year}") }, column(10))
            addView(text(words.spirit.year, 13f, soft), column(10))
            addView(year, column())
        }
        ask(words.spirit.addCelebration.removePrefix("+ "), null, did, below) {
            val (what, says, on) = listOf(did, how, year).map { it.text.toString() }
            val pt = isPt()
            change { v -> v.changeNote(which.path) { Spirit.withCelebration(it, on, what, says, pt) } }
        }
    }

    private fun whenGame(n: DatedGame, system: Boolean = true) =
        listOfNotNull(words.cancelled.takeIf { n.cancelled }, n.date?.let(::shortDay), n.time, n.place, n.system.takeIf { system }).filter(String::isNotEmpty).joinToString(" · ")

    /** One of some names to choose, on a button that says which. */
    private fun picker(title: String, names: List<String>, first: Int = 0, onPick: (Int) -> Unit) = text("$title: ${names[first]} ▾", 16f).apply {
        var picked = first
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        taps(Color.TRANSPARENT, 8, edge) {
            AlertDialog.Builder(this@MainActivity).setTitle(title).setSingleChoiceItems(names.toTypedArray(), picked) { dialog, i -> dialog.dismiss(); picked = i; text = "$title: ${names[i]} ▾"; onPick(i) }
                .setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    private fun offered(all: List<String>, g: NewGame): List<Pair<OracleChoice, String>> {
        val there = NewGames.nearest(all, g.system)
        // One made before is offered by its name, among the notes.
        val simple = there.none { !NewGames.isPdf(it) && DayNote.key(NewGames.name(it)) == DayNote.key(g.oracleName) }
        return listOfNotNull(if (simple) OracleChoice.Simple to words.simpleOracle else null) +
            there.map { OracleChoice.At(it) to NewGames.name(it) + if (NewGames.isPdf(it)) " (PDF)" else "" } + (OracleChoice.None to words.noOracle)
    }

    /** Asks what answers in the game master's place, in a game there already. */
    private fun pickOracle(d: Divider, note: String, g: NewGame) {
        val uri = prefs.vaultUri ?: return
        val all = d.newGames ?: return
        lifecycleScope.launch {
            val there = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).oracles(d.folder) } }.onFailure(::sayWhy).getOrNull() ?: return@launch
            val offered = offered(there, g)
            AlertDialog.Builder(this@MainActivity).setTitle("${words.oracle} · ${Games.label(Games.name(note))}")
                .setItems(offered.map { it.second }.toTypedArray()) { _, i -> change { it.choose(note, all, g, offered[i].first) } }
                .setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    /** Files a game of one day in the system it was of. */
    private fun filePlay(d: Divider, path: String, done: () -> Unit = {}) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            val systems = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).let { it.games(it.notes(d.folder), d.folder, LocalDate.now()).systems } } }.onFailure(::sayWhy).getOrNull() ?: return@launch
            if (systems.isEmpty()) return@launch say(words.moves.only)
            AlertDialog.Builder(this@MainActivity).setTitle(words.inbox.file(Games.name(path))).setItems(systems.map { it.name }.toTypedArray()) { _, i -> fileIn(path, systems[i].folder, systems[i].name, done) }
                .setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    /** Asks a new game's name, how it's played and, when it's alone, what answers in the game master's place. */
    private fun newGame(d: Divider, all: NewGames, g: NewGame) {
        val uri = prefs.vaultUri ?: return
        val offered = offered((shown as? Notes)?.games?.oracles.orEmpty(), g)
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
            lifecycleScope.launch {
                withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).create(all, g, title, solo, offered[picked].first) } }
                    .onFailure(::sayWhy).onSuccess { go(Place(d.folder, it, writing = true)) }
            }
        }
    }

    private fun makePill(d: Divider, m: Make, of: String) = words.makes.getValue(m.kind).let { pill("+ $it", "$it: $of") { make(d, m) } }

    /** Some notes or files under their name, which opens and closes them. Each is its path, and what is said of it. */
    private fun LinearLayout.moreOf(v: Notes, key: String, name: String, all: List<Pair<String, String?>>, open: (String) -> Unit) {
        if (all.isEmpty() || !smallFold(v, key, name, all.size)) return
        for ((path, says) in all) {
            val shown = if (path.endsWith(".pdf", ignoreCase = true)) Games.book(path) else Games.name(path).let { n ->
                // Its day is said above it.
                if (says.isNullOrEmpty()) n else n.replace(Regex("""^\d{4}-\d{2}-\d{2}[\s_.–-]+"""), "")
            }
            addView(if (says.isNullOrEmpty()) row(shown) { open(path) } else noteRow(says, shown) { open(path) }, column().apply { marginStart = dp(12) })
        }
    }

    /** A name that opens and closes what comes under it, closed until it's tapped. True: it's open. */
    private fun LinearLayout.smallFold(v: Notes, key: String, name: String, count: Int): Boolean {
        val open_ = key in opened
        addView(LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            // In a card, in line with its words.
            setPadding(if (this@smallFold === page) dp(8) else 0, 0, dp(4), 0)
            addView(text(name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(text("$count", 14f, soft))
            addView(ImageView(this@MainActivity).apply {
                setImageDrawable(getDrawable(R.drawable.ic_fold)?.mutate()?.apply { setTint(soft) })
                rotation = if (open_) 180f else 0f
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(26), dp(26)).apply { marginStart = dp(6) })
            contentDescription = "$name, $count"
            ViewCompat.setStateDescription(this, if (open_) words.unfolded else words.folded)
            taps(Color.TRANSPARENT, 8) { if (open_) opened -= key else opened += key; redraw(v) }
        }, column())
        return open_
    }

    private fun gameCard(v: Notes, g: Game, makes: List<Make>, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(2), dp(12), dp(8))
        background = shape(Color.TRANSPARENT, 10, line)
        val p = g.project
        fun open(path: String) = openToRead(v.divider, DayVault.Listed(path, 0))
        addView(LinearLayout(this@MainActivity).apply {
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
            addView(noteRow(listOf(words.lastSession, whenGame(s, false)).filter(String::isNotEmpty).joinToString(" · "), s.name) { open(s.path) }.apply { setPadding(0, dp(6), 0, dp(6)) }, column(4))
        }
        addView(Flow(this@MainActivity, dp(8)).apply {
            val state = words.states[p.state] ?: p.status.ifEmpty { words.noStatus }
            addView(pill("$state ▾", "${words.status}: $state") { pickState(g.name, p.path, p.state) })
            for (kind in listOf("session", "character")) makes.find { it.kind == kind }?.let { addView(makePill(v.divider, it, g.name)) }
            g.oracle?.let { o -> addView(pill(words.oracle, "${words.openOracle}: ${g.name}") { if (o.endsWith(".pdf", ignoreCase = true)) openFile(o) else open(o) }) }
            if (g.asks) v.divider.newGames?.systems?.let { Games.systemOf(p.path, it) }?.let { s -> addView(pill("+ ${words.oracle}", "${words.oracle}: ${g.name}") { pickOracle(v.divider, p.path, s) }) }
        }, column(8))
        moreOf(v, "${g.folder} characters", words.characters, g.characters.map { it to null }, ::open)
        // The last one is above.
        moreOf(v, "${g.folder} sessions", words.sessionsBefore, g.sessions.drop(1).map { it.path to whenGame(it, false) }, ::open)
        moreOf(v, "${g.folder} notes", words.otherNotes, g.notes.map { it to null }, ::open)
        moreOf(v, "${g.folder} gm", words.forGm, g.gm.map { it to null }, ::open)
    }

    private fun aboutProject(p: Project) = listOfNotNull(
        p.category, if (p.state == "finished") p.finished?.let { words.finishedOn(shortDay(it)) } else p.started?.let { "${words.since} ${shortDay(it)}" },
    ).filter(String::isNotEmpty).joinToString(" · ")

    /** [onOpen]: null on the project's own page, which has its name at the top. */
    private fun projectCard(p: Project, onOpen: (() -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        // The name is easy to tap, up to the card's edge.
        setPadding(dp(12), if (onOpen != null) dp(2) else dp(12), dp(12), dp(12))
        // The task's box sits a little out of its row.
        clipToPadding = false
        clipChildren = false
        background = shape(Color.TRANSPARENT, 10, line)
        val about = aboutProject(p)
        if (onOpen != null || about.isNotEmpty() || p.still != null) addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            if (onOpen != null) addView(text(p.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
            if (about.isNotEmpty()) addView(text(about, 14f, soft), column(3))
            p.still?.let { addView(text(words.still(it), 14f, C.warn), column(3)) }
            onOpen?.let { minimumHeight = dp(48); taps(Color.TRANSPARENT, 8, onTap = it); setPadding(0, dp(10), 0, 0) }
        }, column())
        if (p.state != "finished") {
            fun part(name: String) = addView(text(name, 13f, soft), column(10))
            if (p.leftOff.isNotEmpty()) { part(words.leftOff); for (l in p.leftOff) addView(text(l, 15f), column(2)) }
            p.update?.let { (day, what) -> part("${words.lastUpdate} · ${shortDay(day)}"); addView(text(what, 15f), column(2)) }
            if (p.tasks > 0) part(words.tasksDone(p.done, p.tasks))
            p.next?.let { (what, box) -> addView(boxRow(what, null, false, soft) { on -> change { it.tick(p.path, box, on) } }, column()) }
        }
        addView(Flow(this@MainActivity, dp(8)).apply {
            val state = words.states[p.state] ?: p.status
            addView(pill("$state ▾", "${words.status}: $state") { pickState(p.name, p.path, p.state) })
            if (p.state != "finished") addView(pill(words.addUpdate, "${words.addUpdate.removePrefix("+ ")}: ${p.name}") { askUpdate(p.path) })
        }, column(10))
    }

    private fun pill(s: String, says: String, onTap: () -> Unit) = text(s, 15f).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(44)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        contentDescription = says
        taps(Color.TRANSPARENT, 22, edge, onTap)
    }

    private fun askUpdate(note: String) = LocalDate.now().let { today -> askCraft(note, words.whatDone, null, "") { text, said, pt -> Crafts.withUpdate(text, said, today, pt) } }

    private fun aboutCraft(c: Craft) = listOfNotNull(
        c.craft, c.tools, c.materials, c.forWhom.takeIf(String::isNotEmpty)?.let(words.forWhom),
        c.finished?.let { words.finishedOn(shortDay(it)) } ?: c.started?.let { "${words.since} ${shortDay(it)}" }, c.days.takeIf { it > 1 }?.let(words.daysOn),
    ).filter(String::isNotEmpty).joinToString(" · ")

    /** A project: its photo and what it is, the row it's on, what to remember, its status and its pattern. [onOpen]: null on its own note's page. */
    private fun craftCard(d: Divider, c: Craft, photo: Uri?, whole: Boolean, onOpen: (() -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = shape(Color.TRANSPARENT, 10, line)
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(FrameLayout(this@MainActivity).apply {
                background = shape(kindFill("making"), 8)
                clipToOutline = true
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                val sign = text(ICONS.getValue("making"), 28f).apply { gravity = Gravity.CENTER }
                addView(sign, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                photo?.let { uri ->
                    val image = ImageView(this@MainActivity).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                    addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                    Pictures.show(this@MainActivity, lifecycleScope, uri, dp(88), image) { sign.visibility = View.INVISIBLE }
                }
            }, LinearLayout.LayoutParams(dp(88), dp(88)))
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                if (onOpen != null) addView(text(c.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
                aboutCraft(c).takeIf(String::isNotEmpty)?.let { addView(text(it, 14f, soft), column(3)) }
                for (l in c.leftOff) addView(text(l, 15f), column(3))
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
            onOpen?.let { taps(Color.TRANSPARENT, 8, onTap = it) }
        }, column())
        if (whole) {
            c.row?.let { addView(rowCounter(c, it), column(12)) }
            addView(text(if (c.remember.isEmpty()) words.rememberWhat else "${words.remember}: ${c.remember}", 16f, if (c.remember.isEmpty()) soft else C.text).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                setPadding(dp(12), dp(8), dp(12), dp(8))
                contentDescription = "${words.remember}: ${c.remember.ifEmpty { words.rememberWhat }}"
                taps(Color.TRANSPARENT, 8, edge) { askCraft(c.path, words.remember, words.rememberWhat, c.remember, Crafts::withRemember) }
            }, column(10))
        }
        c.update?.let { (day, what) -> addView(text("${words.lastUpdate} · ${shortDay(day)}", 13f, soft), column(10)); addView(text(what, 15f), column(2)) }
        addView(Flow(this@MainActivity, dp(8)).apply {
            fun button(s: String, says: String, onTap: () -> Unit) = addView(pill(s, says, onTap))
            val state = words.states[c.state] ?: c.status
            button("$state ▾", "${words.status}: $state") { pickState(c.name, c.path, c.state) }
            when (val p = c.pattern) {
                is PatternLink.Web -> button(words.openPattern, words.openPattern) { openWeb(p.url) }
                is PatternLink.At -> button(words.openPattern, "${words.openPattern}: ${p.path.substringAfterLast('/')}") { if (p.path.endsWith(".pdf", ignoreCase = true)) openFile(p.path) else openToRead(d, DayVault.Listed(p.path, 0)) }
                else -> {}
            }
            if (c.state != "finished") button(words.addUpdate, "${words.addUpdate.removePrefix("+ ")}: ${c.name}") { askUpdate(c.path) }
            button(words.addPhoto, "${words.addPhoto.removePrefix("+ ")}: ${c.name}") { askPhoto(c) }
        }, column(10))
        (c.pattern as? PatternLink.Words)?.let { addView(text(it.text, 14f, soft), column(6)) }
    }

    /** A project's photos side by side, the newest at the end; a tap opens one in the phone's gallery. */
    private fun photoStrip(photos: List<Uri>) = HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(LinearLayout(this@MainActivity).apply {
            photos.forEachIndexed { i, uri ->
                addView(ImageView(this@MainActivity).apply {
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    background = shape(kindFill("making"), 8)
                    clipToOutline = true
                    contentDescription = "${words.addPhoto.removePrefix("+ ")} ${i + 1}"
                    setOnClickListener { view(uri, "image/*") }
                    Pictures.show(this@MainActivity, lifecycleScope, uri, dp(132), this)
                }, LinearLayout.LayoutParams(dp(132), dp(132)).apply { if (i > 0) marginStart = dp(8) })
            }
        })
    }

    /** Opens a file of the vault in another app of the phone's. */
    private fun view(file: Uri, type: String) = try {
        startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(file, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    } catch (e: Exception) { sayWhy(e) }

    /** Whether what goes in the notes is in Portuguese: the vault's language, which can be other than the screens'. */
    private fun isPt() = prefs.written?.let { it == "pt" } ?: (words.locale.language == "pt")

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
                step(c.path, by)
            }
        }
        say()
        shows.taps(Color.TRANSPARENT, 8) { askCraft(c.path, words.row, null, now, Crafts::withRow) }
        addView(text(words.row, 15f, soft))
        addView(button("−", words.rowBack, -1), LinearLayout.LayoutParams(dp(56), dp(56)).apply { marginStart = dp(12) })
        addView(shows, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(button("+", words.rowOn, 1), LinearLayout.LayoutParams(dp(56), dp(56)))
    }

    private fun step(note: String, by: Int) {
        val uri = prefs.vaultUri ?: return
        val pt = isPt()
        stepping++
        steps++
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).changeNote(note, often = true) { Crafts.withStep(it, by, pt) } } }.onFailure {
                sayWhy(it)
                // The number on the screen goes back to the note's.
                shown = null
            }
            if (--stepping == 0) load()
        }
    }

    /** Asks for a line of a project's note, and writes it. */
    private fun askCraft(note: String, title: String, hint: String?, now: String, with: (String, String, Boolean) -> String) {
        val field = field().apply { this.hint = hint; setText(now); setSelection(now.length) }
        ask(title, null, field) {
            val said = field.text.toString()
            val pt = isPt()
            change { it.changeNote(note) { text -> with(text, said, pt) } }
        }
    }

    private fun pickState(name: String, note: String, state: String) {
        val all = words.states.keys.toList()
        val pt = isPt()
        AlertDialog.Builder(this).setTitle(name).setSingleChoiceItems(all.map(words.states::getValue).toTypedArray(), all.indexOf(state)) { dialog, i ->
            dialog.dismiss()
            if (all[i] != state) change { it.changeNote(note) { t -> if (state == "none") Games.withState(t, all[i], LocalDate.now(), pt) else Crafts.withState(t, all[i], LocalDate.now(), pt) } }
        }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    // The phone's own camera and gallery give the photo: this app asks for access to neither.
    private fun cameraFile() = File(cacheDir, "photos").apply { mkdirs() }.resolve("photo.jpg")
    private fun cameraUri(): Uri = FileProvider.getUriForFile(this, "$packageName.photos", cameraFile())

    /** Where a photo or a file goes: a project's Photos, the end of a note, or where it's being written. */
    private enum class Goes { PHOTOS, END, TEXT }

    private fun askPhoto(c: Craft) = attach(c.path, Goes.PHOTOS, file = false)

    private fun attach(note: String, goes: Goes, photo: Boolean = true, file: Boolean = true) {
        val what = listOfNotNull(
            if (photo) words.takePhoto to { camera.launch(cameraUri()) } else null,
            if (photo) words.choosePhoto to { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } else null,
            if (file) words.files.chooseFile to { anyFile.launch(arrayOf("*/*")) } else null,
        )
        fun go(i: Int) {
            photoFor = note
            photoGoes = goes
            writingAt = if (goes == Goes.TEXT) writer.selectionEnd else -1
            try { what[i].second() } catch (e: ActivityNotFoundException) { say(if (photo && i == 0) words.noCamera else words.files.noApp) }
        }
        if (what.size == 1) return go(0)
        AlertDialog.Builder(this).setTitle(note.substringAfterLast('/').dropLast(3)).setItems(what.map { it.first }.toTypedArray()) { _, i -> go(i) }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** The note on the screen while it's written, also while it's still being read again after the camera. */
    private fun noteBeingWritten() = place.note?.takeIf { place.writing }

    private fun keep(from: Uri, photo: Boolean) {
        val note = photoFor ?: return
        val uri = prefs.vaultUri ?: return
        val goes = photoGoes
        val pt = isPt()
        val f = words.files
        say(if (photo) words.savingPhoto else f.saving)
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                runCatching {
                    val vault = DayVault(this@MainActivity, uri)
                    when (goes) {
                        Goes.PHOTOS -> { vault.addPhoto(note, from, pt); null }
                        Goes.END -> { vault.attach(note, from, photo); null }
                        Goes.TEXT -> vault.keepBeside(note, from, photo)
                    }
                }.onSuccess { if (photo) cameraFile().delete() }
            }.onFailure { why ->
                val said = when (why) { is DayVault.NoSuchNote -> words.gone; is Refused -> words.refused.getValue(why.why); else -> why.message }
                // A photo just taken is nowhere else yet: it isn't let go without asking.
                if (photo) AlertDialog.Builder(this@MainActivity).setMessage("${words.photoNotSaved}: $said")
                    .setPositiveButton(words.tryAgain) { _, _ -> keep(from, photo = true) }.setNegativeButton(words.discard) { _, _ -> cameraFile().delete() }.setCancelable(false).create().asPaper()
                else say(if (why is Refused) said.orEmpty() else "${f.notSaved}: $said")
            }.onSuccess { link ->
                photoFor = null
                if (link != null && noteBeingWritten() == note) {
                    linksToWrite += link
                    if ((shown as? Writing)?.path == note) writeLinks(writer.selectionEnd)
                } else {
                    // The writing ended meanwhile: it goes to the note's end.
                    if (link != null) withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).changeNote(note) { Attached.atEnd(it, link) } } }.onFailure { return@launch sayWhy(it) }
                    shown = null
                    load()
                }
                say(if (photo) words.photoSaved else f.saved)
            }
        }
    }

    private fun writeLinks(at: Int) {
        var to = at.coerceIn(0, writer.text.length)
        for (link in linksToWrite) {
            val said = Attached.inserted(writer.text.toString(), to, link)
            writer.text.insert(to, said)
            to += said.length
        }
        linksToWrite.clear()
        writer.setSelection(to)
    }

    /** An image of a note's text, as wide as the page; or a file, to open in the phone's app for it. */
    private fun inNote(note: String, f: InNote): View {
        val uri = prefs.vaultUri
        val name = f.name.substringAfterLast('/')
        if (!f.image) return text("📎  $name", 16f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(10), dp(14), dp(10))
            taps(Color.TRANSPARENT, 8, line) { openNamed(note, f.name) }
        }
        return FrameLayout(this).apply {
            minimumHeight = dp(48)
            val image = ImageView(context).apply {
                adjustViewBounds = true
                maxHeight = dp(480)
                scaleType = ImageView.ScaleType.FIT_START
                contentDescription = "${words.files.image}: $name"
            }
            addView(image, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            if (uri != null) lifecycleScope.launch {
                val at = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).picture(note, f.name) }.getOrNull() }
                if (at == null) return@launch addView(text(words.files.noImage(name), 14f, soft))
                image.setOnClickListener { view(at, "image/*") }
                Pictures.show(this@MainActivity, lifecycleScope, at, dp(360), image)
            }
        }
    }

    private fun openNamed(note: String, name: String) {
        val uri = prefs.vaultUri ?: return
        val ending = Attached.ending(name).orEmpty().drop(1)
        // A link in a note never installs something.
        if (ending in listOf("apk", "apks", "apkm", "xapk", "aab")) return say(words.files.runs)
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).named(note, name) } }.onFailure(::sayWhy).onSuccess {
                try { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(it, MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending) ?: "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
                catch (e: ActivityNotFoundException) { say(words.files.noApp) } catch (e: SecurityException) { say(words.files.noApp) }
            }
        }
    }

    private fun openWeb(url: String) = try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: ActivityNotFoundException) { say(url) }

    /** A PDF opens in the phone's own app for them; without one, in Obsidian. */
    private fun openFile(path: String) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).file(path) } }.onFailure(::sayWhy).onSuccess {
                try { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(it, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) } catch (e: ActivityNotFoundException) { openNote(path) } catch (e: SecurityException) { openNote(path) }
            }
        }
    }

    // --- The calendar ---------------------------------------------------------------------------------------------------------

    private fun monthOf(d: Divider) = months[d.folder] ?: YearMonth.now()

    private fun capital(s: String) = s.replaceFirstChar { it.titlecase(words.locale) }

    /** A month, Monday first, and below it what was written in it, the latest first. */
    /** A month's name between the arrows to the ones next to it. */
    private fun monthTop(month: YearMonth, last: YearMonth?, goTo: (YearMonth) -> Unit) {
        fun arrow(sign: String, says: String, by: Long) = text(sign, 24f).apply {
            gravity = Gravity.CENTER
            contentDescription = says
            taps(Color.TRANSPARENT, 24) { goTo(month.plusMonths(by)) }
        }
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(arrow("‹", words.monthBefore, -1), LinearLayout.LayoutParams(dp(48), dp(48)))
            addView(text(capital(month.format(DateTimeFormatter.ofPattern(if (words.locale.language == "pt") "MMMM 'de' yyyy" else "MMMM yyyy", words.locale))), 19f, face = Typeface.create("serif", Typeface.BOLD)).apply {
                gravity = Gravity.CENTER
                ViewCompat.setAccessibilityHeading(this, true)
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(if (last != null && month >= last) View(this@MainActivity) else arrow("›", words.monthAfter, 1), LinearLayout.LayoutParams(dp(48), dp(48)))
        }, column(10))
    }

    private fun goToMonth(d: Divider, month: YearMonth) {
        months[d.folder] = month
        emptyDay = null
        lifecycleScope.launch { load() }
    }

    /** A month's weeks, Monday first, with [cell] for each of its days and what goes [under] each week. */
    private fun monthWeeks(month: YearMonth, height: Int, under: (ClosedRange<LocalDate>) -> Unit = {}, cell: (LocalDate) -> View) {
        fun week(cells: List<View>, height: Int, top: Int) = page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            for (c in cells) addView(c, LinearLayout.LayoutParams(0, dp(height), 1f).apply { marginStart = dp(2); marginEnd = dp(2) })
        }, column(top))
        val monday = month.atDay(1).let { it.minusDays(it.dayOfWeek.value - 1L) }
        week((0L..6L).map { d -> text(monday.plusDays(d).format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3), 12f, soft).apply { gravity = Gravity.CENTER } }, 24, 6)
        for (start in generateSequence(monday) { it.plusDays(7) }.takeWhile { it <= month.atEndOfMonth() }) {
            week((0L..6L).map { d -> start.plusDays(d).let { if (YearMonth.from(it) == month) cell(it) else View(this) } }, height, 4)
            under(start..start.plusDays(6))
        }
    }

    private fun calendar(v: Notes, m: CalendarMonth) {
        fun goTo(month: YearMonth) = goToMonth(v.divider, month)
        monthTop(m.month, null, ::goTo)

        val known = m.days.associateBy { it.date }
        val today = LocalDate.now()
        monthWeeks(m.month, 48) { dayCell(v, it, known[it], it == today) }

        emptyDay?.takeIf { YearMonth.from(it) == m.month }?.let { emptyDay(v, it, known[it]) }
        if (m.month != YearMonth.now()) page.addView(row(words.thisMonth, C.accent) { goTo(YearMonth.now()) }, column(6))
        page.addView(text(words.dotMeans, 13f, soft), column(8))

        val written = m.days.filter { !it.text.isNullOrEmpty() || it.others.isNotEmpty() }.reversed()
        if (written.isNotEmpty()) heading(words.written)
        for (day in written) {
            val name = capital(day.date.format(DateTimeFormatter.ofPattern("EEEE, d", words.locale)))
            if (day.note != null && !day.text.isNullOrEmpty()) page.addView(noteRow(name, day.text) { openToRead(v.divider, DayVault.Listed(day.note, 0)) }, column(6))
            for ((path, other) in day.others) page.addView(noteRow(name, other.replace(day.date.toString(), "").trim(' ', '.', '_', '-').ifEmpty { other }) { openToRead(v.divider, DayVault.Listed(path, 0)) }, column(6))
        }
    }

    private fun noteRow(name: String, says: String, onTap: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        minimumHeight = dp(48)
        setPadding(dp(8), dp(6), dp(8), dp(6))
        taps(Color.TRANSPARENT, 8, onTap = onTap)
        addView(text(name, 13f, soft))
        addView(text(says, 16f))
    }

    private fun dayCell(v: Notes, date: LocalDate, day: CalendarDay?, today: Boolean): View {
        val note = day?.note
        val colour = allTabs().find { it.to.folder == v.divider.folder }?.colour ?: C.accent
        val dot = !day?.text.isNullOrEmpty() || !day?.others.isNullOrEmpty()
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            taps(if (note != null) ColorUtils.blendARGB(paper, colour, 0.35f) else Color.TRANSPARENT, 8, if (today || date == emptyDay) C.accent else null) {
                if (note != null) openToRead(v.divider, DayVault.Listed(note, 0)) else { emptyDay = date.takeIf { it != emptyDay }; redraw(v) }
            }
            contentDescription = listOfNotNull(longDay(date), words.today.takeIf { today }, if (note == null) words.noNoteYet else day.text?.ifEmpty { null }).plus(day?.others.orEmpty().map { it.second }).joinToString(", ")
            addView(text("${date.dayOfMonth}", 16f, if (note != null || today) C.text else soft, if (today) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply { gravity = Gravity.CENTER; includeFontPadding = false }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(View(this@MainActivity).apply { if (dot) background = shape(C.text, 3) }, LinearLayout.LayoutParams(dp(5), dp(5)).apply { topMargin = dp(4) })
        }
    }

    /** A day without a note: it says so, and offers to make it. */
    private fun emptyDay(v: Notes, date: LocalDate, day: CalendarDay?) {
        page.addView(text("${longDay(date)}: ${words.noNoteYet}.", 15f, soft), column(12))
        for ((path, name) in day?.others.orEmpty()) page.addView(row(name) { openToRead(v.divider, DayVault.Listed(path, 0)) }, column())
        if (!v.makesDays) return
        page.addView(row(words.makeDay, C.accent) { makeDay(date) { emptyDay = null; go(Place(v.divider.folder, it, writing = true)) } }, column())
    }

    private fun makeDay(date: LocalDate, then: (String) -> Unit) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).createDay(date) } }.onFailure(::sayWhy).onSuccess(then)
        }
    }

    // --- The lists ------------------------------------------------------------------------------------------------------------

    /** Every synced list together, by when each task is due; the old ones and the done start folded. */
    private fun tasks(v: Notes, p: TaskPage) {
        val only = onlyList?.takeIf { o -> p.lists.any { it.note == o } }
        val open = p.groups.filterKeys { it != "old" && it != "done" }.values.flatten().filter { !it.checked }
        if (p.lists.size > 1) page.addView(Flow(this, dp(8)).apply {
            for ((note, name) in listOf(null to words.allLists) + p.lists.map { it.note to it.name }) addView(listButton(note, name, open.count { note == null || it.list == note }, note == only) { onlyList = note; redraw(v) })
        }, column(16))
        var any = false
        for (g in TaskPage.GROUPS) {
            val all = p.groups[g].orEmpty().filter { only == null || it.list == only }
            if (all.isEmpty()) continue
            any = true
            val folds = g == "old" || g == "done"
            val done = all.count { it.checked }
            if (!folding("tasks-$g", words.taskGroups.getValue(g), if (g == "done") all.size else all.size - done, folds, says = if (g == "today" && done > 0) words.taskPen.doneOf(done, all.size) else null)) continue
            if (g == "old") quiet(words.oldTasks)
            for (t in all) taskLine(t, dated = g != "today", late = g == "overdue")
        }
        if (!any) quiet(words.noTasksHere)
    }

    private fun taskLine(t: ListTask, dated: Boolean, late: Boolean) {
        val below = listOfNotNull(
            WhoWith.names(t.with?.who)?.let(words.whoWith.and), t.from, t.older.size.takeIf { it > 0 }?.let(words.older), words.notSent.takeIf { t.id == null },
        )
        page.addView(taskRow(t.title, t.list, t.listName, below, t.repeats, t.due?.takeIf { dated }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }, late && !t.checked, t.checked, onEdit = { editTask(t) }.takeIf { t.changes || givesWho(t) }, url = t.url, onTick = t.id?.let { id -> { on ->
            // It stays where it was, struck through, until the page is opened again.
            if (on) ticked += id
            change { it.tickTask(id, t.title, t.list, on) }
        } }), column())
        t.details?.trim()?.takeIf(String::isNotEmpty)?.let { d ->
            page.addView(text(d, 14f, soft).apply {
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(dp(8), dp(2), dp(8), dp(8))
                taps(Color.TRANSPARENT, 8) { maxLines = if (maxLines == 2) Int.MAX_VALUE else 2 }
            }, column().apply { marginStart = dp(30) })
        }
    }

    /** The colours of the lists, by their place among the synced ones: the PC has the same (notebook.css, .l0 to .l7). */
    private val listInks by lazy {
        listOf(ink(0xD06A3C, 0xEC935F), ink(0x6D63C4, 0xA59DF0), ink(0x1D8F78, 0x55C4AB), ink(0xB8860B, 0xE6BD66), ink(0xC2487A, 0xEE8DB3), ink(0x2F77B5, 0x7DB9EA), ink(0x7A8B2A, 0xB9CB62), ink(0x7D5A44, 0xC79F86))
    }
    private fun listInk(note: String?, name: String) = TaskPage.place(syncedLists, note, name).let { if (it < 0) edge else listInks[it % listInks.size] }
    private fun dot(colour: Int) = View(this).apply { background = shape(colour, 5); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }

    /** Shows one list alone, or all: its colour, its name and how many tasks it still has. */
    private fun listButton(note: String?, name: String, left: Int, on: Boolean, onPick: () -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(44)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        isSelected = on
        contentDescription = if (left > 0) "$name, $left" else name
        if (note != null) addView(dot(listInk(note, name)), LinearLayout.LayoutParams(dp(10), dp(10)).apply { marginEnd = dp(7) })
        addView(text(name, 15f, if (on) paper else C.text), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        if (left > 0) addView(text("$left", 15f, if (on) paper else soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(7) })
        taps(if (on) C.text else Color.TRANSPARENT, 22, if (on) null else edge, onPick)
    }

    /**
     * A task: a circle to tick, its words with its list below, and its day at the edge. Only the circle ticks it: a tap on the
     * rest changes it. [below] is said after the list.
     */
    private fun taskRow(title: String, list: String?, listName: String, below: List<String>, repeats: Boolean, due: LocalDate?, late: Boolean, checked: Boolean, onEdit: (() -> Unit)?, /** Its own page, opened from the arrow at the end. */ url: String? = null, onTick: ((Boolean) -> Unit)?) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        val near = due?.let { day ->
            val n = java.time.temporal.ChronoUnit.DAYS.between(LocalDate.now(), day)
            when {
                late && n in -30..-1 -> words.taskPen.ago(-n)
                n == 1L -> words.taskPen.tomorrow.lowercase(words.locale)
                n in 2..13 -> day.format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3) + ", " + shortDay(day)
                else -> shortDay(day)
            }
        }
        val said = listOf(listName) + below + listOfNotNull(words.taskPen.again.takeIf { repeats })
        addView(CheckBox(this@MainActivity).apply {
            buttonDrawable = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_checked), getDrawable(R.drawable.ic_task_done)?.mutate())
                addState(intArrayOf(), getDrawable(R.drawable.ic_task_open)?.mutate())
            }
            buttonTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(C.ok, edge))
            setPadding(0, 0, 0, 0)
            isChecked = checked
            isEnabled = onTick != null
            contentDescription = title
            setOnCheckedChangeListener { _, on -> onTick?.invoke(on) }
        }, LinearLayout.LayoutParams(dp(40), dp(48)).apply { marginStart = -dp(4) })
        addView(LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(title, 16f, if (checked) soft else C.text).apply { if (checked) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
                addView(LinearLayout(this@MainActivity).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(dot(listInk(list, listName)), LinearLayout.LayoutParams(dp(9), dp(9)).apply { marginEnd = dp(6) })
                    addView(text((listOf(listName + if (repeats) " ↻" else "") + below).joinToString(" · "), 13f, soft))
                })
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            near?.let {
                addView(text(it, 13f, if (late) ink(0x8F2F1B, 0xFFB5A3) else C.text).apply {
                    setPadding(dp(10), dp(3), dp(10), dp(3))
                    background = shape(if (late) ink(0xFBE4DE, 0x4A2A24) else ink(0xF3ECDD, 0x303038), 12)
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
            }
            contentDescription = (listOf(if (onEdit != null) words.taskPen.change(title) else title) + said + listOfNotNull(near)).joinToString(", ")
            onEdit?.let { edit -> taps(Color.TRANSPARENT, 8, onTap = edit) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        url?.let { addView(barButton(R.drawable.ic_open_in_new, words.taskPen.inLinear(title)) { openWeb(it) }.apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48))) }
    }

    /** Buttons to show only one thing of a page, the first for all. */
    private fun choices(all: List<Pair<String?, String>>, now: String?, onPick: (String?) -> Unit) = page.addView(Flow(this, dp(8)).apply {
        for ((key, name) in all) addView(text(name, 15f, if (key == now) paper else C.text).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            isSelected = key == now
            taps(if (key == now) C.text else Color.TRANSPARENT, 22, if (key == now) null else edge) { onPick(key) }
        })
    }, column(16))

    // --- The notes, listed ------------------------------------------------------------------------------------------------

    /** [see]: the ones to show of a folder's, in their order. */
    private fun noteLists(v: Notes, listed: List<DayVault.Listed>, see: (List<DayVault.Listed>) -> List<DayVault.Listed> = { it }) {
        val folders = listed.groupBy { it.folder.removePrefix(v.divider.folder).trim('/') }
        // The divider's own notes first, then its folders as they're numbered; the days', the latest first.
        val order = folders.keys.sortedWith { a, b -> ScreenText.natural(a, b) }.let { all -> if (v.divider.kind == "calendar") all.filter { it.isEmpty() } + all.filter { it.isNotEmpty() }.reversed() else all }
        for (folder in order) {
            val notes = see(folders.getValue(folder).sortedWith(if (v.divider.kind == "calendar") compareByDescending { it.name } else compareByDescending<DayVault.Listed> { it.changed / 60_000 }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) }))
            if (notes.isEmpty()) continue
            if (folder.isNotEmpty()) heading(folder.replace("/", " / "))
            val all = folder in opened || notes.size <= FEW + 1
            for (n in if (all) notes else notes.take(FEW)) page.addView(row(n.name) { openToRead(v.divider, n) }, column(if (n === notes[0]) 8 else 0))
            if (!all) page.addView(row("${words.showAll} (${notes.size})", C.accent) { opened += folder; redraw(v) }, column())
        }
    }

    private fun row(s: String, colour: Int = C.text, onTap: () -> Unit) = text(s, 16f, colour).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        setPadding(dp(8), dp(8), dp(8), dp(8))
        taps(Color.TRANSPARENT, 8, onTap = onTap)
    }

    private fun openToRead(d: Divider, n: DayVault.Listed) {
        if (!ScreenText.gmOnly(n.path)) return go(Place(d.folder, n.path))
        AlertDialog.Builder(this).setMessage(words.gmAsk).setPositiveButton(words.gmOpen) { _, _ -> go(Place(d.folder, n.path)) }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    private fun backTo(name: String) = page.addView(text("‹ ${place.from?.takeIf { !place.writing }?.let { when (it) { HOME -> words.home.home; INBOX -> words.area.inbox; FIND -> words.find.find; HABITS -> words.habits; else -> it.note?.substringAfterLast('/')?.dropLast(3) ?: words.today } } ?: name}", 15f, C.accent).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        contentDescription = "${words.back}: $name"
        taps(Color.TRANSPARENT, 8) { back() }
    }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))

    private fun readingPage(v: Reading) {
        backTo(title(v.divider))
        val name = v.path.substringAfterLast('/').dropLast(3)
        val week = v.week?.takeIf { !wholeWeek(v) }
        if (week != null) weekTitle(week) else title(name)
        if (v.asked != null) asked(v.asked.first, v.asked.second)
        if (v.parts == null) return if (v.moving) Unit else quiet(words.gone)
        val area = if (v.asked == null) v.divider.areas.find { it.inInbox(v.path) } else null
        if (v.inbox || area != null) page.addView(filePill(name) { if (area != null) sortNote(v.path, area, ::back) else fileNote(v.path, ::back) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        // A game of one day, played and still outside its system.
        if (v.game?.date?.let { it < LocalDate.now() } == true && v.path.substringBeforeLast('/', "") == v.divider.folder)
            page.addView(filePill(name) { filePlay(v.divider, v.path, ::back) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        week?.let { weekPage(v.path, it) }
        val craft = v.craft
        if (craft != null) page.addView(craftCard(v.divider, craft.first, craft.second, whole = craft.first.state == "now", onOpen = null), column(10))
        v.project?.let { page.addView(projectCard(it, onOpen = null), column(10)) }
        v.recipe?.let { recipeTop(it, name) }
        linear?.let { l -> v.issue?.let { issueTop(l, it) } }
        if (v.photos.isNotEmpty() && v.recipe == null) page.addView(photoStrip(v.photos), column(12))
        // What a card says isn't said again.
        val said = if (v.issue != null) Issues.KEYS.toList() else if (v.project != null) listOf("status", "category", "started", "finished") else if (craft != null) CRAFT_SAYS else v.recipe?.let { r ->
            (if (r.photo != null) Recipes.KEYS.getValue("cover") else emptyList()) + if (Recipes.address(r.facts["source"].orEmpty()) != null) Recipes.KEYS.getValue("source") else emptyList()
        }.orEmpty()
        val own = v.fields.map { it.name }
        if (craft == null) for ((name, value) in v.facts) if (name.lowercase() !in said && name !in own) page.addView(fact(v, name, value), column(4))
        fields(v, said)
        aboutPerson?.takeIf { it.first == v.path }?.second?.next?.let { next -> page.addView(text("🎂 " + birthday(next, LocalDate.now()), 14f, soft), column(4)) }
        if (v.parts.isEmpty()) quiet(words.emptyNote)
        // A heading that only says the note's name again is left out.
        // What is above the review is its title, with nothing said under it.
        val mine = week?.rest?.dropWhile { it.level == 1 && it.lines.all(String::isBlank) }
        if (mine?.isNotEmpty() == true) heading(words.week.mine)
        parts(v.path, (mine ?: v.parts).mapIndexed { i, p -> if (i == 0 && DayNote.key(p.title) == DayNote.key(name)) p.copy(title = "") else p }, images = v.photos.isEmpty() || v.recipe != null, if (v.moving) null else { box, on ->
            change { it.tick(v.path, box, on) }
        })
        if (titles.size > 1) {
            contents.visibility = View.VISIBLE
            // On a narrow phone the app's name would be cut: the note has its own just below.
            if (resources.configuration.screenWidthDp < 430) barTitle.text = ""
        }
        daysDrawn?.takeIf { it.first == v.path }?.second?.let { days ->
            heading(words.spirit.daysDrawn + if (days.isEmpty()) "" else " (${days.size})")
            if (days.isEmpty()) quiet(words.spirit.notDrawn)
            some("drawn ${v.path}", days, 12, v) { all -> page.addView(Flow(this, dp(8)).apply { for (d in all) addView(dayPill(d, shortDay(d), longDay(d))) }, column(10)) }
        }
        aboutPerson?.takeIf { it.first == v.path }?.second?.let { p ->
            if (p.tasks.isNotEmpty()) {
                heading("${words.whoWith.toDo} (${p.tasks.size})")
                for (t in p.tasks) taskLine(t, dated = true, late = t.due != null && t.due < LocalDate.now().toString())
            }
            if (p.events.isNotEmpty()) {
                heading(words.whoWith.next)
                for (e in p.events) page.addView(eventRow(listOfNotNull(if (e.date == LocalDate.now()) words.today else e.date.format(DateTimeFormatter.ofPattern("d MMM", words.locale)).trimEnd('.'), e.start).joinToString(" "), e.title, WhoWith.names(e.who)?.let(words.whoWith.and), false), column(8))
            }
            if (p.days.isNotEmpty()) {
                heading("${words.together} (${p.days.size})")
                some("together ${v.path}", p.days, 12, v) { all -> page.addView(Flow(this, dp(8)).apply { for ((d, note) in all) addView(pill(shortDay(d), longDay(d)) { openFrom(note) }) }, column(10)) }
            }
            if (p.mentions.isNotEmpty()) {
                heading(words.speaksOf)
                some("speaks ${v.path}", p.mentions, 8, v) { few -> for (n in few) {
                    val title = n.substringAfterLast('/').dropLast(3)
                    val section = dividers.filter { it.folder.isNotEmpty() && n.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }?.let(::title)
                    page.addView(if (section == null) row(title) { openFrom(n) } else noteRow(section, title) { openFrom(n) }, column())
                } }
            }
        }
        if (week == null) linked?.takeIf { it.first == v.path to linksOf(v) && it.second.isNotEmpty() }?.second?.let { all ->
            heading(words.link.linked)
            some("linked ${v.path}", all, 8, v) { few -> for (n in few) page.addView(row(n.substringAfterLast('/').dropLast(3), C.accent) { follow(v.path, n) }, column()) }
        }
        // A person's note says it its own way, and a rune's its days.
        if (week == null && aboutPerson?.takeIf { it.first == v.path }?.second == null) linksHere?.takeIf { it.first == v.path }?.second?.let { all ->
            val drawn = daysDrawn?.takeIf { it.first == v.path }?.second.orEmpty()
            val here = all.filter { (_, day) -> day == null || day !in drawn }.map { it.first }
            if (here.isEmpty()) return@let
            heading("${words.link.here} (${here.size})")
            some("here ${v.path}", here, 8, v) { few -> for (n in few) {
                val name = n.note.substringAfterLast('/').dropLast(3)
                val section = dividers.filter { it.folder.isNotEmpty() && n.note.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length }?.let(::title)
                page.addView((if (section == null) row(name) { openFrom(n.note) } else noteRow(section, name) { openFrom(n.note) }).also { r ->
                    if (n.says.isNotEmpty()) (r as? LinearLayout)?.addView(text(n.says, 14f, soft).apply { maxLines = 3; ellipsize = android.text.TextUtils.TruncateAt.END })
                }, column())
            } }
        }
        (v.closed?.let(words.closed::getValue) ?: words.oddNote.takeIf { v.odd })?.let { page.addView(text(it, 14f, soft), column(20)) }
    }

    private fun fact(v: Reading, name: String, value: Said) = text("", 14f, soft).apply { text = SpannableStringBuilder("${name.replace('_', ' ')}: ").append(rich(v.path, value)) }.withLinks()

    /** The fields at the top of a note, each changed with a tap; the ones its card says already ([said]) only when asked for. */
    private fun fields(v: Reading, said: List<String>) {
        val key = "fields ${v.path}"
        // The card's own button changes the status.
        // An issue's are the PC's, but for the ones with a button above.
        val all = if (v.issue != null) v.fields.filter { it.name !in Issues.KEYS } else if ("status" in said) v.fields.filter { it.name.lowercase() != "status" } else v.fields
        val some = if (key in opened) all else all.filter { it.name.lowercase() !in said }
        // A project's own fields have a name in the app's language.
        val names = if (v.divider.kind == "projects" && v.fields.any { it.name == "status" }) words.fields.project else emptyMap()
        fun name(f: NoteField) = names[f.name] ?: f.name.replace('_', ' ')
        fun set(f: NoteField, to: String) { if (to != f.value) change { it.changeNote(v.path) { t -> NoteFields.with(t, f.name, to) } } }
        // The short ones side by side; below them the stars and the ones with links, each on a line of its own.
        val pills = Flow(this, dp(8))
        val lines = mutableListOf<View>()
        for (f in some) {
            val links = v.facts.find { it.first == f.name }?.second?.takeIf { f.kind == FieldKind.TEXT && it.marks.any { m -> m.link.isNotEmpty() } }
            val label = "${name(f)}: ${f.value}"
            val fill = { pickField(v, f, name(f)) { set(f, it) } }
            when {
                f.kind == FieldKind.STARS -> lines += stars(name(f), f.value.toIntOrNull() ?: 0) { n -> set(f, if (n == 0) "" else "$n") }
                // Its links go on opening: the pencil beside it changes it.
                links != null -> lines += LinearLayout(this).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(fact(v, f.name, links), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(barButton(R.drawable.ic_edit, words.fields.fill(name(f)), fill).apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48)))
                }
                f.kind == FieldKind.CHECK -> (f.value == "true").let { on -> pills.addView(pill("${if (on) "☑" else "☐"} ${name(f)}", "${name(f)}: ${if (on) words.fields.yes else words.fields.no}") { set(f, "${!on}") }) }
                f.value.isEmpty() -> pills.addView(pill("+ ${name(f)}", words.fields.fill(name(f)), fill).apply { setTextColor(soft) })
                f.kind == FieldKind.DAY -> LocalDate.parse(f.value).format(DateTimeFormatter.ofPattern("d MMM yyyy", words.locale)).replace(".", "").let { pills.addView(pill("${name(f)}: $it", "${name(f)}: $it", fill)) }
                else -> pills.addView(pill(if (f.kind == FieldKind.CHOICE) "$label ▾" else label, label, fill))
            }
        }
        if (some.size < all.size) pills.addView(pill("${words.fields.all} ▾", words.fields.all) { opened += key; redraw(v) }.apply { setTextColor(soft) })
        if (v.fields.isNotEmpty() && v.offers != null) pills.addView(pill(words.fields.add, words.fields.new) { newField(v) }.apply { setTextColor(soft) })
        if (pills.childCount > 0) page.addView(pills, column(8))
        for (l in lines) page.addView(l, column())
        if (pills.childCount > 0 || lines.isNotEmpty()) page.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(10)))
    }

    /** One more field: one its kind of note has, or another, asked for by its name and its kind. */
    private fun newField(v: Reading) {
        val offers = v.offers ?: return
        val w = words.fields
        fun add(f: NoteField) {
            fun put(value: String) = change { it.changeNote(v.path) { t -> NoteFields.withNew(t, f.name, value) } }
            if (f.kind == FieldKind.CHECK) put("false") else pickField(v, f, f.name.replace('_', ' '), ::put)
        }
        fun other() {
            val kinds = w.kinds.keys.toList()
            var kind = kinds[0]
            val name = field().apply { hint = w.name }
            fun said() = name.text.toString().replace(Regex("\\s+"), " ").trim()
            ask(w.new, null, name, picker(w.kind, kinds.map(w.kinds::getValue)) { kind = kinds[it] }, check = { NoteFields.isName(said()).also { if (!it) name.error = w.nameIs } }) { add(NoteField(said(), "", kind)) }
        }
        if (offers.isEmpty()) return other()
        AlertDialog.Builder(this).setTitle(w.new).setItems((offers.map { (if (it.kind == FieldKind.STARS) "★ " else "") + it.name.replace('_', ' ') } + w.other).toTypedArray()) { _, i -> offers.getOrNull(i)?.let(::add) ?: other() }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** Five stars to tap; the last one given takes them all away. */
    private fun stars(name: String, given: Int, onPick: (Int) -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(text(name, 14f, soft).apply { setPadding(0, 0, dp(8), 0) })
        for (n in 1..5) addView(text(if (n <= given) "★" else "☆", 24f, if (n <= given) C.accent else soft).apply {
            gravity = Gravity.CENTER
            contentDescription = "$name: ${if (n == given) words.seen.noStars else words.stars(n)}"
            isSelected = n <= given
            taps(Color.TRANSPARENT, 22) { onPick(if (n == given) 0 else n) }
        }, LinearLayout.LayoutParams(dp(44), dp(48)))
    }

    /** Asks what a field is to say: from a list, a day, or in words. */
    private fun pickField(v: Reading, f: NoteField, name: String, onPick: (String) -> Unit) {
        when (f.kind) {
            FieldKind.CHOICE -> {
                val all = listOf("") + f.options
                AlertDialog.Builder(this).setTitle(name).setSingleChoiceItems(all.map { it.ifEmpty { "—" } }.toTypedArray(), all.indexOf(f.value)) { dialog, i -> dialog.dismiss(); onPick(all[i]) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            }
            FieldKind.DAY -> {
                val at = f.value.ifEmpty { null }?.let(LocalDate::parse) ?: LocalDate.now()
                DatePickerDialog(this, { _, y, month, day -> onPick("${LocalDate.of(y, month + 1, day)}") }, at.year, at.monthValue - 1, at.dayOfMonth).apply {
                    if (f.value.isNotEmpty()) setButton(AlertDialog.BUTTON_NEUTRAL, words.taskPen.noDay) { _, _ -> onPick("") }
                }.show()
            }
            FieldKind.STARS -> AlertDialog.Builder(this).setTitle(name).setItems((5 downTo 1).map { "★".repeat(it) }.toTypedArray()) { _, i -> onPick("${5 - i}") }
                .setNegativeButton(words.cancel, null).create().asPaper()
            else -> {
                // A birthday has its own way to be written, which is said there.
                val person = aboutPerson?.takeIf { it.first == v.path }?.second?.who
                if (person != null && People.isFact(f.name)) return askFacts(person)
                val field = field().apply { setText(f.value); setSelection(f.value.length) }
                ask(name, null, field) { onPick(field.text.toString()) }
            }
        }
    }

    /** What the PC was asked to do with the note, and how it went. */
    private fun asked(r: MoveRequest, done: MoveDone?) {
        val w = words.moves
        val waits = done == null
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(Color.TRANSPARENT, 12, edge)
            setPadding(dp(14), dp(12), dp(14), dp(if (done?.note != null) 12 else 4))
            addView(text(if (waits) w.waits.getValue(r.kind)(r.to.orEmpty().replace("/", " / ")) else done?.why?.let(w.stayed) ?: w.arriving, 16f), column())
            if (waits) addView(text(w.waitsMore, 14f, soft), column(4))
            if (done?.note == null) addView(text(if (waits) w.notAnyMore else w.fine, 15f, C.accent, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                taps(Color.TRANSPARENT, 8) { changeMoves { all, _ -> all.filter { it.id != r.id } } }
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        }, column(14))
    }

    /** Another name, another folder or the Archive, for the note on the page: asked of the PC, which puts the links right too. */
    private fun more() {
        val v = shown as? Reading ?: return
        val moves = v.moves
        val w = words.moves
        val name = v.path.substringAfterLast('/').dropLast(3)
        val from = moves?.from?.get(v.path)
        val what = listOfNotNull(
            if (v.week != null) (if (wholeWeek(v)) words.week.page else words.week.all) to { "week ${v.path}".let { if (!opened.remove(it)) opened += it }; redraw(v) } else null,
            if (v.offers != null) words.fields.add to { newField(v) } else null,
            if (v.takesFiles) words.addPhoto to { attach(v.path, if (v.craft != null) Goes.PHOTOS else Goes.END, file = false) } else null,
            if (v.takesFiles) words.files.addFile to { attach(v.path, Goes.END, photo = false) } else null,
            aboutPerson?.takeIf { it.first == v.path && v.closed == null }?.second?.who?.let { p -> words.personFacts to { askFacts(p) } },
            // A game that needs no oracle, as one with others, isn't asked for one.
            v.game?.takeIf { it.oracle.isNotEmpty() || Games.asksOracle(it) }?.let { g -> Games.systemOf(v.path, v.divider.newGames?.systems.orEmpty())?.let { s -> (if (g.oracle.isEmpty()) "+ ${words.oracle}" else words.changeOracle) to { pickOracle(v.divider, v.path, s) } } },
            if (moves != null) w.rename to { rename(v, name) } else null,
            if (moves != null) w.move to { moveTo(v, name, moves) } else null,
            if (moves != null && !v.divider.archive) w.archive to { sure(w.archiveAsk(name), w.archiveText, w.archive) { askPc(v, MoveKind.ARCHIVE) } } else null,
            if (from != null) w.back to { sure(w.backAsk(name), w.backText(from.substringBeforeLast('/', "").replace("/", " / ").ifEmpty { w.noFolder }), w.back) { askPc(v, MoveKind.BACK) } } else null,
            if (moves != null) w.delete to { delete(v, name) } else null,
        )
        AlertDialog.Builder(this).setTitle(name).setItems(what.map { it.first }.toTypedArray()) { _, i -> what[i].second() }.create().asPaper()
    }

    /** To the vault's trash, here and at once: no link has to follow it. For a moment it can be undone. */
    private fun delete(v: Reading, name: String) {
        val uri = prefs.vaultUri ?: return
        val w = words.moves
        lifecycleScope.launch {
            val links = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).linksTo(v.path) }.getOrDefault(0) }
            if ((shown as? Reading)?.path != v.path) return@launch
            sure(w.deleteAsk(name), listOfNotNull(w.deleteText, if (links > 0) w.deleteLinks(links) else null).joinToString("\n\n"), w.delete) {
                val here = place
                var bin = ""
                change({
                    back()
                    offerUndo(w.deleted(name)) { change({ go(here) }) { it.untrash(bin, v.path) } }
                }) { bin = it.trash(v.path) }
            }
        }
    }

    private var undo: View? = null

    /** At the foot of the page for a while: what was done, and a button to undo it. */
    private fun offerUndo(said: String, onUndo: () -> Unit) {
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

    private fun sure(title: String, what: String, yes: String, onYes: () -> Unit) =
        AlertDialog.Builder(this).setTitle(title).setMessage(what).setPositiveButton(yes) { _, _ -> onYes() }.setNegativeButton(words.cancel, null).create().asPaper()

    private fun rename(v: Reading, name: String) {
        val to = field().apply { setText(name); setSelection(name.length) }
        ask(words.moves.rename, words.moves.renameText, to) {
            val next = DayNote.noteName(Normalizer.normalize(to.text.toString(), Normalizer.Form.NFC))
            if (next.isEmpty()) say(words.noteName) else if (next != name) askPc(v, MoveKind.RENAME, next)
        }
    }

    /** First the section, then the folder in it. */
    private fun moveTo(v: Reading, name: String, moves: MoveLayout) {
        val here = v.path.substringBeforeLast('/', "")
        pickFolder(words.moves.moveTo(name), dividers.filter { !it.archive && moves.takes(it.folder) }, { moves.takes(it) && it != here }) { _, to -> askPc(v, MoveKind.MOVE, to) }
    }

    private fun pickFolder(name: String, sections: List<Divider>, takes: (String) -> Boolean = { true }, onPick: (Divider, String) -> Unit) {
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

    private fun askPc(v: Reading, kind: MoveKind, to: String? = null) = changeMoves { all, vault ->
        val text = vault.read(v.path) ?: throw DayVault.NoSuchNote()
        val next = when (kind) {
            MoveKind.RENAME -> listOf(v.path.substringBeforeLast('/', ""), "$to.md").filter(String::isNotEmpty).joinToString("/")
            MoveKind.MOVE -> "$to/${v.path.substringAfterLast('/')}"
            else -> null
        }
        if (next != null && !next.equals(v.path, ignoreCase = true) && vault.has(next)) throw DayVault.NameTaken()
        all.filter { it.note != v.path } + MoveRequest(UUID.randomUUID().toString(), Instant.now().truncatedTo(ChronoUnit.SECONDS), kind, v.path, to, Moves.textKey(text))
    }

    private fun changeMoves(to: (List<MoveRequest>, DayVault) -> List<MoveRequest>) {
        val uri = prefs.vaultUri ?: return
        change { vault -> VaultWriter(this, uri).changeMoves { to(it, vault) } }
    }

    /** What a person wrote in the day, set apart from what the app says: a book's letters, a little further in, beside a line. */
    private fun written(note: String, all: List<Part>) = page.addView(LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(2), 0, dp(2))
        foreground = stripe(allTabs().first { it.to == Place() }.colour, 3)
        val serif = Typeface.create("serif", Typeface.NORMAL)
        for ((i, p) in all.withIndex()) {
            if (p.title.isNotEmpty()) addView(text("", 16f, soft, Typeface.create("serif", Typeface.BOLD)).apply { text = rich(note, p.said(Part.TITLE)) }.withLinks(), column(if (i == 0) 0 else 16))
            fun top() = if (childCount == 0) 0 else 6
            val words = mutableListOf<CharSequence>()
            fun put() {
                val said = words.dropWhile { it.isEmpty() }.dropLastWhile { it.isEmpty() }
                if (said.isNotEmpty()) addView(text("", 17f, face = serif).apply { setLineSpacing(dp(3).toFloat(), 1.15f); setTextIsSelectable(true); text = said.joinTo(SpannableStringBuilder(), "\n") }.withLinks(), column(top()))
                words.clear()
            }
            for (at in p.lines.indices) {
                val own = p.files[at]?.let { inNote(note, it) } ?: p.tables[at]?.let { table(note, it) }
                if (own == null) words += rich(note, p.said(at)) else { put(); addView(own, column(top())) }
            }
            put()
        }
    }, column(12).apply { marginStart = dp(6) })

    /** The note's headings on the page, to go to one of them. */
    private val titles = mutableListOf<Pair<Part, View>>()

    /** Goes to a part of the note: on the page, or in the text being written, with the cursor there. */
    private fun contents() {
        val written = if (shown is Writing) Contents.of(writer.text.toString()) else null
        val names = written?.map { it.text } ?: titles.map { it.first.title }
        val deep = Contents.depths(written?.map { it.level } ?: titles.map { it.first.level })
        AlertDialog.Builder(this).setTitle(words.pen.contents).setItems(names.mapIndexed { i, name ->
            SpannableString(name).apply { setSpan(LeadingMarginSpan.Standard(dp(16) * deep[i]), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
        }.toTypedArray<CharSequence>()) { _, i ->
            if (written != null) writer.goTo(written[i].at) else titles.getOrNull(i)?.second?.let { paperScroll.smoothScrollTo(0, it.top - dp(8)) }
        }.create().asPaper()
    }

    private fun table(note: String, t: Grid) = TableView(this, (listOf(t.head) + t.rows).mapIndexed { i, row ->
        row.mapIndexed { n, said ->
            text("", if (i == 0) 14f else 15f, if (i == 0) soft else C.text, if (i == 0) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
                text = rich(note, said)
                setPadding(if (n == 0) 0 else dp(8), dp(7), if (n == row.lastIndex) 0 else dp(8), dp(7))
                gravity = when (t.sides[n]) { Side.START -> Gravity.START; Side.MIDDLE -> Gravity.CENTER_HORIZONTAL; Side.END -> Gravity.END }
            }.withLinks()
        }
    }, line)

    private fun parts(note: String, all: List<Part>, /** Not shown twice: a project's are above. */ images: Boolean, onTick: ((Box, Boolean) -> Unit)? = null) {
        // When some headings are under others, the highest stand out.
        val levels = all.filter { it.title.isNotEmpty() }.map { it.level }.distinct()
        for (p in all) {
            val high = levels.size > 1 && p.level == levels.min()
            if (p.title.isNotEmpty()) page.addView(text("", if (high) 18f else 15f, if (high) C.text else soft, Typeface.DEFAULT_BOLD).apply {
                text = rich(note, p.said(Part.TITLE))
                ViewCompat.setAccessibilityHeading(this, true)
                titles += p to this
            }.withLinks(), column(if (high) 20 else 14))
            val words = mutableListOf<CharSequence>()
            fun put() {
                if (words.isNotEmpty()) page.addView(text("", 16f).apply { setLineSpacing(dp(3).toFloat(), 1.1f); setTextIsSelectable(true); text = words.joinTo(SpannableStringBuilder(), "\n") }.withLinks(), column(6))
                words.clear()
            }
            for (i in p.lines.indices) {
                val said = p.said(i)
                val box = p.boxes[i]
                val file = p.files[i]
                val table = p.tables[i]
                if (table != null) { put(); page.addView(table(note, table), column(8)) }
                else if (file != null) { if (images || !file.image) { put(); page.addView(inNote(note, file), column(8)) } }
                else if (box == null || onTick == null) words += rich(note, said)
                else {
                    put()
                    val rest = said.drop(1).let { s -> s.drop(s.text.length - s.text.trimStart().length) }
                    page.addView(boxRow(rest.text, null, box.checked, C.text, rich(note, rest)) { onTick(box, it) }, column())
                }
            }
            put()
        }
    }

    // --- Writing in a note --------------------------------------------------------------------------------------------------

    private val draftLater = Runnable { keepDraft(); contentsWhileWriting() }

    private fun contentsWhileWriting() { contents.visibility = if (shown is Writing && Contents.of(writer.text.toString()).size > 1) View.VISIBLE else View.GONE }

    private fun keepDraft() {
        val w = shown as? Writing ?: return
        val text = w.whole(writer.text.toString())
        if (text == w.base) Drafts.clear(this) else Drafts.keep(this, Draft(w.folder, w.path, w.base, text, w.day != null))
    }

    private fun hideKeyboard() = getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(writer.windowToken, 0)

    private fun writingPage(v: Writing) {
        writer.isEnabled = true
        writer.write(v.text)
        contents.visibility = if (Contents.of(v.text).size > 1) View.VISIBLE else View.GONE
        writer.requestFocus()
        // A new note begins to be written at its end; in one with words, the place is for a finger to choose.
        if (v.text.length < SHORT) {
            writer.setSelection(v.text.length)
            writer.post { getSystemService(InputMethodManager::class.java).showSoftInput(writer, 0) }
        } else writer.setSelection(Regex("^---\\n[\\s\\S]*?\\n---\\n").find(v.text)?.value?.length ?: 0)
        if (writingAt in 0..v.text.length && (photoFor == v.path || linksToWrite.isNotEmpty())) writer.setSelection(writingAt)
        if (linksToWrite.isNotEmpty()) writeLinks(writer.selectionEnd)
    }

    /** The time where the cursor is, in the vault's own format; with the day too, in a note that isn't a day's. */
    private fun writeTime() {
        val w = shown as? Writing ?: return
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            val l = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).layout }.getOrNull() }
            if ((shown as? Writing)?.path != w.path) return@launch
            val from = minOf(writer.selectionStart, writer.selectionEnd).coerceAtLeast(0)
            val said = NoteText.stamp(writer.text.substring(0, from), w.day != null, java.time.LocalDateTime.now(), l?.dateFormat, l?.timeFormat)
            writer.text.replace(from, maxOf(writer.selectionStart, writer.selectionEnd).coerceAtLeast(from), said)
            writer.setSelection(from + said.length)
        }
    }

    private fun doneWriting() {
        writer.removeCallbacks(draftLater)
        Drafts.clear(this)
        go(place.written())
    }

    private fun stopWriting() {
        val w = shown as? Writing ?: return go(place.written())
        if (w.whole(writer.text.toString()) == w.base) return doneWriting()
        AlertDialog.Builder(this).setMessage(words.leaveAsk).setPositiveButton(words.save) { _, _ -> save() }
            .setNegativeButton(words.discard) { _, _ -> doneWriting() }.setNeutralButton(words.keepWriting, null).create().asPaper()
    }

    private fun save() {
        val w = shown as? Writing ?: return
        val uri = prefs.vaultUri ?: return
        // Tapped twice.
        if (!writer.isEnabled) return
        keepDraft()
        val mine = w.whole(writer.text.toString())
        writer.isEnabled = false
        lifecycleScope.launch {
            val came = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).save(w.path, w.base, mine, day = w.day != null) } }
            writer.isEnabled = true
            came.onFailure(::sayWhy).onSuccess {
                when (it) {
                    is DayVault.Saved.Ok -> { if (it.joined) say(words.joined); doneWriting() }
                    is DayVault.Saved.Ask -> which(w, it.pieces, it.theirs, 0, emptyList())
                }
            }
        }
    }

    /** Asks about each place both changed, from the piece [at] on; then what was chosen is saved over what the note says now. */
    private fun which(w: Writing, pieces: List<Piece>, theirs: String, at: Int, lines: List<String>) {
        val p = pieces.getOrNull(at)
        if (p == null) {
            val text = lines.joinToString("\n")
            // A day's: what was chosen for its text goes back to be written on, and the rest stays around it.
            val day = w.day?.let { DayText.of(text, "") }
            shown = w.copy(base = theirs, text = day?.text ?: text, day = day)
            writer.write(day?.text ?: text)
            return save()
        }
        if (p is Piece.Same) return which(w, pieces, theirs, at + 1, lines + p.lines)
        p as Piece.Both
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(4)) }
        val dialog = AlertDialog.Builder(this).setView(ScrollView(this).apply { addView(box) }).setNegativeButton(words.keepWriting, null).create()
        fun pick(chosen: List<String>) { dialog.dismiss(); which(w, pieces, theirs, at + 1, lines + chosen) }
        box.addView(text(words.bothChanged, 16f))
        for ((label, its) in listOf(words.yours to p.mine, words.inNote to p.theirs)) box.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(10), dp(14), dp(12))
            addView(text(label, 13f, soft, Typeface.DEFAULT_BOLD))
            addView(text(its.joinToString("\n").ifBlank { words.takenOut }, 16f), column(4))
            taps(Color.TRANSPARENT, 8, edge) { pick(its) }
        }, column(12))
        if (p.mine.isNotEmpty() && p.theirs.isNotEmpty()) box.addView(row(words.keepBoth, C.accent) { pick(p.mine + p.theirs) }, column(8))
        dialog.asPaper()
    }

    // --- A new note -----------------------------------------------------------------------------------------------------------

    /** The days' notes are the PC's to make, the lists' notes come from Google's, and the archive is for what's finished. */
    private fun takesNotes(d: Divider) = d.kind != "calendar" && d.kind != "tasks" && !d.archive

    /** Which kind of note, when the divider's page makes some; and one of any other kind, as before. */
    private fun newNote(d: Divider) {
        if (d.makes.isEmpty()) return plainNote(d)
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22), dp(6), dp(22), dp(4)) }
        val dialog = AlertDialog.Builder(this).setTitle(words.newNote).setView(ScrollView(this).apply { addView(box) }).setNegativeButton(words.cancel, null).create()
        fun kind(name: String, onTap: () -> Unit) = text(name, 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            taps(Color.TRANSPARENT, 24, edge) { dialog.dismiss(); onTap() }
        }
        val groups = d.makes.groupBy { it.group }
        for ((group, makes) in groups) {
            if (group != null) box.addView(text(group, 14f, soft, Typeface.DEFAULT_BOLD).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14))
            box.addView(Flow(this, dp(8)).apply { for (m in makes) addView(kind(words.makes[m.kind] ?: m.kind) { make(d, m) })
                d.newGames?.let { all -> all.systems.find { it.system.substringAfterLast('/') == group }?.let { g -> addView(kind(words.newGame) { newGame(d, all, g) }) } } }, column(8))
        }
        box.addView(row(words.emptyNew, C.accent) { dialog.dismiss(); plainNote(d) }, column(14))
        dialog.asPaper()
    }

    /** A day to choose, on a button that says it. */
    private fun dayPicker(first: LocalDate, last: LocalDate? = null, onPick: (LocalDate) -> Unit): View {
        var date = first
        fun said() = "${words.day}: ${longDay(date)}"
        return text(said(), 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            taps(Color.TRANSPARENT, 8, edge) {
                DatePickerDialog(this@MainActivity, { _, y, month, dayOfMonth -> date = LocalDate.of(y, month + 1, dayOfMonth); onPick(date); text = said() }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                    if (last != null) datePicker.maxDate = last.atTime(12, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
                }.show()
            }
        }
    }

    /** An hour to choose, on a button that says it; none is the whole day, and so is taking it out again. */
    private fun hourPicker(onPick: (LocalTime?) -> Unit): View {
        var hour: LocalTime? = null
        fun said() = "${words.visits.hour}: ${hour?.let { "%02d:%02d".format(java.util.Locale.ROOT, it.hour, it.minute) } ?: words.visits.allDay}"
        return text(said(), 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            fun pick(at: LocalTime?) { hour = at; onPick(at); text = said() }
            taps(Color.TRANSPARENT, 8, edge) {
                val at = hour ?: LocalTime.of(9, 0)
                android.app.TimePickerDialog(this@MainActivity, { _, h, min -> pick(LocalTime.of(h, min)) }, at.hour, at.minute, true).apply {
                    setButton(AlertDialog.BUTTON_NEUTRAL, words.visits.allDay) { _, _ -> pick(null) }
                }.show()
            }
        }
    }

    /** Asks a new note's name, and its day when it has one, and opens it to write. */
    private fun make(d: Divider, m: Make) {
        val uri = prefs.vaultUri ?: return
        var date = LocalDate.now()
        val name = field().apply { hint = words.noteName; m.title?.let { setText(it); setSelection(it.length) } }
        fun moon() = "🌙 ${m.moonNames.getOrNull(Make.moonOn(date)).orEmpty()}"
        val phase = if (m.moonKey == null) null else text(moon(), 14f, soft)
        val day = dayPicker(date) { date = it; phase?.text = moon() }
        // What else is asked, and the property it goes in.
        val more = mapOf("appointment" to ("specialty" to words.specialty), "practice" to ("type" to words.spirit.practiceKind))[m.kind]
        val specialty = more?.let { (_, says) -> field().apply { hint = says } }
        val about = if (m.kind == "practice") field().apply { hint = words.spirit.whatItIs } else null
        // An appointment's hour, how long it takes, where, and whether it goes to the calendar.
        var hour: LocalTime? = null
        var minutes = 60
        val where = m.visit?.let { field().apply { hint = words.visits.place } }
        val goes = m.visit?.calendar?.let { CheckBox(this).apply { text = words.visits.inCalendar(it); textSize = 16f; minHeight = dp(48); isChecked = true } }
        val long = m.visit?.let { val all = listOf(15, 30, 45, 60, 90, 120, 180); picker(words.visits.howLong, all.map(words.visits.minutes), all.indexOf(60)) { minutes = all[it] }.apply { visibility = View.GONE } }
        val below = if (specialty == null) day.takeIf { m.dated } else LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(specialty, column())
            about?.let { addView(it, column(10)) }
            addView(day, column(10))
            if (m.visit != null) {
                addView(hourPicker { hour = it; long?.visibility = if (it == null) View.GONE else View.VISIBLE }, column(10))
                addView(long, column(10))
                addView(where, column(10))
                goes?.let { addView(it, column(6)) }
            }
            phase?.let { addView(it, column(6)) }
        }
        val from = m.template?.let { "${words.fromTemplate}: ${it.substringAfterLast('/').removeSuffix(".md")}" }
        ask(listOfNotNull(words.makes[m.kind] ?: m.kind, m.group).joinToString(" · "), from, name, below) {
            val title = DayNote.noteName(name.text.toString())
            if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
            val its = specialty?.text?.toString()?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
            val visit = m.visit?.values(hour, minutes, where?.text?.toString().orEmpty(), goes?.isChecked != false).orEmpty()
            val what = m.copy(set = m.set + visit + if (its.isEmpty()) emptyMap() else mapOf(more!!.first to DayNote.yaml(its)))
            lifecycleScope.launch {
                withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).create(what, title, date, about?.text?.toString().orEmpty()) } }
                    .onFailure(::sayWhy).onSuccess { go(Place(d.folder, it, writing = true)) }
            }
        }
    }

    private fun plainNote(d: Divider) {
        val uri = prefs.vaultUri ?: return
        lifecycleScope.launch {
            val folders = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).folders(d.folder) }.getOrDefault(listOf(d.folder)) }
            val name = field().apply { hint = words.noteName }
            val folder = choice(folders.map { f -> f.removePrefix(d.folder).trim('/').replace("/", " / ").ifEmpty { title(d) } })
            val from = when {
                d.template != null -> "${words.fromTemplate}: ${d.template.substringAfterLast('/').dropLast(3)}"
                d.templateText == null && d.makes.isEmpty() && d.kind in OWN_KINDS -> words.plainNote
                else -> null
            }
            // A project's kind, whose template it starts from.
            var type: ProjectType? = null
            val kinds = if (d.types.isEmpty()) null else picker(words.fields.project.getValue("category"), listOf(words.fields.noType) + d.types.map { it.name }) { type = d.types.getOrNull(it - 1) }
            val below = if (kinds == null) folder.takeIf { folders.size > 1 } else LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(kinds, column())
                if (folders.size > 1) addView(folder, column(10))
            }
            ask(words.newNote, from.takeIf { kinds == null }, name, below) {
                val title = DayNote.noteName(name.text.toString())
                if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
                lifecycleScope.launch {
                    withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).create(d, folders[folder.checkedRadioButtonId - 1], title, type) } }
                        .onFailure(::sayWhy).onSuccess { go(Place(d.folder, it, writing = true)) }
                }
            }
        }
    }

    /** The note on the page, for Obsidian to open: the day's, or the one being read. */
    private fun noteShown(): String? = when (val v = shown) {
        is Day -> v.layout.note(v.date)
        // The vault has a Home of its own, which the PC fills in for Obsidian.
        is Home -> v.layout.home
        is Reading -> v.path.takeIf { v.parts != null }
        else -> null
    }

    private fun longDay(date: LocalDate) = date.format(DateTimeFormatter.ofPattern(if (words.locale.language == "pt") "d 'de' MMMM 'de' yyyy" else "d MMMM yyyy", words.locale))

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

    private fun heading(s: String) = page.addView(text(s, 18f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(26))

    /** A heading that folds what's under it, and keeps it so; folded, it says how many are [left]. True: what's under it shows. */
    private fun folding(key: String, name: String, left: Int, /** Whether it starts folded. */ folds: Boolean = false, /** With the choice of a list or cards. */ shows: Boolean = false, /** Said beside its name while it's open. */ says: String? = null): Boolean {
        val turned = key in prefs.folded
        val folded = turned != folds
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(48)
            if (says == null || folded) addView(text(name, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            else {
                addView(text(name, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                addView(text(says, 14f, soft), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(10) })
            }
            if (folded && left > 0) addView(text("$left", 14f, face = Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                minWidth = dp(28)
                setPadding(dp(9), dp(3), dp(9), dp(3))
                background = shape(Color.TRANSPARENT, 14, edge)
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(8) })
            // Points down when there is more to open, up when it can be closed.
            addView(ImageView(this@MainActivity).apply {
                setImageDrawable(getDrawable(R.drawable.ic_fold)?.mutate()?.apply { setTint(C.text) })
                rotation = if (folded) 0f else 180f
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, LinearLayout.LayoutParams(dp(30), dp(30)))
            ViewCompat.setAccessibilityHeading(this, true)
            contentDescription = if (folded && left > 0) "$name, $left" else if (says != null) "$name, $says" else name
            ViewCompat.setStateDescription(this, if (folded) words.folded else words.unfolded)
            taps(Color.TRANSPARENT, 8) {
                prefs.folded = if (turned) prefs.folded - key else prefs.folded + key
                shown?.let(::draw)
            }
        }
        page.addView(top, column(14))
        // Under the arrow, which stays at the edge as in every other part.
        if (shows && !folded) page.addView(showAs(key), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.END })
        return !folded
    }

    private fun quiet(s: String) = page.addView(text(s, 15f, soft), column(8))

    private fun day(d: Day) {
        val chips = Flow(this, dp(8))
        for (h in d.layout.habits) chips.addView(chip(d, h))
        if (chips.childCount > 0 && d.layout.habits.none { it.property == "rest" }) chips.addView(restChip(d))
        if (chips.childCount > 0) {
            page.addView(LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(48)
                addView(text(words.habits, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                ViewCompat.setAccessibilityHeading(this, true)
                // With no habit to show there, there is no way to it.
                if (d.layout.habits.any { it.heatmap }) {
                    addView(text("${words.view.history} ›", 15f, C.accent))
                    contentDescription = "${words.habits}, ${words.view.history}"
                    taps(Color.TRANSPARENT, 8) { go(HABITS) }
                }
            }, column(14))
            page.addView(chips, column(6))
        }
        for (h in d.layout.habits) for (its in drawn(d, h)) page.addView(drawnCard(h, its), column(12))

        val parts = DayNote.written(d.note)
        heading(words.page)
        if (parts.isNotEmpty()) written(d.layout.note(d.date).orEmpty(), parts.map { if (DayText.isNotes(it.title)) it.copy(title = "") else it })
        if (parts.isEmpty()) page.addView(text(words.writeHere, 16f, soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(56)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            taps(Color.TRANSPARENT, 8, line) { write() }
        }, column(10))

        val agenda = DayNote.agenda(d.note, d.clock)
        if (agenda == null) {
            // The PC only writes today's: another day made here has none coming.
            if (d.date == LocalDate.now()) {
                heading(words.agenda)
                quiet(words.agendaWaits)
            }
        } else {
            if (folding("agenda", words.agenda, if (d.date < LocalDate.now()) 0 else agenda.events.count { !it.over })) {
                if (agenda.events.isEmpty()) quiet(words.nothingToday)
                for (e in agenda.events) page.addView(event(d, e), column())
            }
            val tasks = d.tasks(agenda.tasks)
            val done = tasks.count { it.first.checked }
            if (folding("tasks", words.tasks, tasks.size - done, says = if (done > 0) words.taskPen.doneOf(done, tasks.size) else null)) {
                if (tasks.isEmpty()) quiet(words.noTasks)
                for ((t, says) in tasks) page.addView(task(d, t, says), column())
            }
        }

        val media = DayNote.MEDIA.flatMap { list -> DayNote.list(d.note, list).map { list to it } }
        // Shown on a day with none too: it's where they're added.
        if (folding("media", words.media, media.size, shows = media.isNotEmpty())) if (asList("media") && media.isNotEmpty()) {
            for ((list, item) in media) DayNote.key(item).let { key -> page.addView(line(dayAlbums[key]?.name ?: DayNote.name(item), listOfNotNull(words.kinds[list], dayAlbums[key]?.creator).joinToString(" · "), signOf(dayKinds[key], list), dayCovers[key], kindFill(list)) { openFromDay(d, item) }, column()) }
            page.addView(text("+ ${words.add}", 16f, C.onAccent, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                minHeight = dp(48)
                setPadding(dp(22), dp(8), dp(22), dp(8))
                contentDescription = words.mediaAdd
                taps(C.accent, 24) { addMedia(d) }
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        } else {
            val cards = Flow(this, dp(10))
            for ((list, item) in media) cards.addView(card(d, list, item))
            cards.addView(addCard { addMedia(d) })
            page.addView(cards, column(10))
        }
        // The ones under "Who with" are read there, in the note's own words above.
        val with = DayNote.list(d.note, "with").distinctBy(DayNote::key)
        val planned = DayNote.planned(d.note, agenda?.events.orEmpty())
        if (with.isNotEmpty() || planned.isNotEmpty()) heading(words.with)
        if (with.isNotEmpty()) page.addView(Flow(this, dp(8)).apply { for (item in with) addView(whoPill(d, item)) }, column(8))
        // Someone in an event was not there until it's said.
        if (planned.isNotEmpty()) {
            quiet(words.whoWith.fromEvents)
            page.addView(Flow(this, dp(8)).apply { for (item in planned) DayNote.name(item).let { name -> addView(pill("+ $name", "${words.withAdd}: $name") { change { it.changeDay(d.date) { t -> DayNote.withSomeone(t, item) } } }) } }, column(4))
        }
        if (d.inbox > 0) page.addView(row("📥 ${words.week.waits(d.inbox)} →", C.accent) { go(INBOX) }, column(18))
    }

    /** Someone who was there; the × takes them out of the day. A name with a note opens it. */
    private fun whoPill(d: Day, item: String) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        background = shape(Color.TRANSPARENT, 24, edge)
        val name = DayNote.name(item)
        addView(text(name, 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(16), dp(6), dp(4), dp(6))
            if (item.trim().startsWith("[[")) taps(Color.TRANSPARENT, 24) { openFromDay(d, item) }
        })
        addView(text("×", 20f, soft).apply {
            gravity = Gravity.CENTER
            minHeight = dp(48)
            minWidth = dp(48)
            contentDescription = words.takeOut(name)
            taps(Color.TRANSPARENT, 24) { change { it.changeDay(d.date) { t -> DayNote.withoutSomeone(t, name) } } }
        })
    }

    // --- Habits -----------------------------------------------------------------------------------------------------------

    private fun drawn(d: Day, h: DayHabit) = DayNote.links(d.note, h).mapNotNull { dayDrawn.first[it] }

    /** What a habit links to, the rune drawn: its sign, its name and what its note says. Tap it to read the note. */
    private fun drawnCard(h: DayHabit, its: Drawn) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(dp(14), dp(14), dp(14), dp(14))
        taps(Color.TRANSPARENT, 10, line) { go(Place(its.folder, its.path, from = if (shown is Day) here() else null)) }
        contentDescription = listOfNotNull("${h.name}: ${its.title}", its.says).joinToString(". ")
        val image = dayDrawn.second[its.path]
        if (its.sign != null) addView(text(its.sign, 44f).apply {
            gravity = Gravity.CENTER
            minWidth = dp(56)
            includeFontPadding = false
        }, LinearLayout.LayoutParams(WRAP_CONTENT, MATCH_PARENT).apply { marginEnd = dp(14) })
        else if (image != null) addView(ImageView(this@MainActivity).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            Pictures.show(this@MainActivity, lifecycleScope, image, dp(64), this) {}
        }, LinearLayout.LayoutParams(dp(64), dp(108)).apply { marginEnd = dp(14) })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(h.name, 13f, soft))
            addView(text(its.title, 19f, face = Typeface.create("serif", Typeface.BOLD)), column(1))
            its.says?.let { addView(text(it, 15f), column(4)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    private fun chip(d: Day, h: DayHabit): View {
        val value = DayNote.value(d.note, h)
        val target = d.targets[h.targetProperty] ?: h.targetDefault
        val done = DayNote.done(h, value, target)
        val shown = when {
            h.type == "checkbox" || value.isEmpty() || value == "0" && h.input == null -> ""
            else -> " " + DayNote.name(value).let { v -> if (h.type == "number") number(v) else v }
        }
        // Its card says which one.
        // A ring to tick; what only the PC fills in has none, nor a border.
        val mine = h.input != null
        val rests = !done && HomePage.rests(h, d.date, HomePage.marks(d.note, emptyList()))
        return text((if (done) "✓ " else if (rests) "💤 " else if (mine) "○ " else "") + h.name + (if (drawn(d, h).isEmpty()) shown else ""), 15f, if (done) C.ok else if (mine) C.text else soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            contentDescription = "${h.name}$shown, ${if (done) words.done else if (rests) words.view.rest else words.notDone}"
            taps(if (done) doneFill else if (mine) Color.TRANSPARENT else ink(0xF1ECE0, 0x33333B), 22, if (!mine) null else if (done) C.ok else edge) {
                when {
                    h.input == null -> say(words.filledByPc)
                    DayNote.listed(d.note, h) -> say(words.pen.byList)
                    h.type == "checkbox" -> change { it.changeDay(d.date) { t -> DayNote.withHabit(t, h, (value != "true").toString()) } }
                    else -> askValue(d, h, target)
                }
            }
        }
    }

    /** A day off for every habit, an illness or a trip: a streak isn't broken by it. */
    private fun restChip(d: Day): View {
        val on = DayNote.dayOff(d.note)
        return text((if (on) "💤 " else "○ ") + words.view.rest, 15f, if (on) C.text else soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            contentDescription = "${words.view.rest}, ${if (on) words.fields.yes else words.fields.no}"
            taps(if (on) ink(0xF1ECE0, 0x33333B) else Color.TRANSPARENT, 22, edge) { change { it.changeDay(d.date) { t -> DayNote.withDayOff(t, !on) } } }
        }
    }

    private fun number(s: String) = if (words.locale.language == "pt") s.replace('.', ',') else s

    private fun askValue(d: Day, h: DayHabit, target: Double?) {
        val number = h.type == "number"
        val field = field().apply {
            setText(DayNote.typed(d.note, h).let { if (number) it else DayNote.name(it) })
            if (number) inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            // A decimal comma, as it's written in Portuguese, is on no numbers-only keyboard without this.
            if (number) keyListener = android.text.method.DigitsKeyListener.getInstance("0123456789.,")
            selectAll()
        }
        val hint = if (number && target != null) "${words.target}: ${number(DayNote.written(target))}" else null
        var signs = emptyMap<String, String>()
        val (offers, again) = offered(field) { h.choices.map(DayNote::name).map { Offer(it, signs[DayNote.key(it)]) } }
        val uri = prefs.vaultUri
        if (h.choices.isNotEmpty() && uri != null) lifecycleScope.launch {
            signs = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).signs(h) }.getOrDefault(emptyMap()) }
            again()
        }
        ask(h.name, hint, field, offers.takeIf { h.choices.isNotEmpty() }) { change { v -> v.changeDay(d.date) { DayNote.withHabit(it, h, field.text.toString()) } } }
    }

    // --- The agenda and the tasks ---------------------------------------------------------------------------------------

    /** An event of the day: a tap says who it's with. */
    private fun event(d: Day, e: Event) = eventRow(if (e.time in words.allDay) words.allDay[0] else e.time, e.title, listOfNotNull(e.calendar, WhoWith.names(e.with?.who)?.let(words.whoWith.and)).joinToString(" · "), e.over).apply {
        setPadding(0, dp(6), 0, dp(6))
        minimumHeight = dp(48)
        contentDescription = listOfNotNull(words.whoWith.change(e.title), e.time, e.calendar, WhoWith.names(e.with?.who)?.let(words.whoWith.and)).joinToString(", ")
        taps(Color.TRANSPARENT, 8) { askWho(e.title, null, e.with, e.key in d.layout.eventsWho.repeats) { to -> change { it.changeDay(d.date) { t -> DayNote.withWho(t, e.key, to) } } } }
    }

    private fun eventRow(time: String, title: String, below: String?, over: Boolean) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(text(time.replace("–", "–\u200B"), 14f, soft).apply { setPadding(0, dp(1), 0, 0) }, LinearLayout.LayoutParams(dp(104), WRAP_CONTENT))
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(title, 16f, if (over) soft else C.text).apply { if (over) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
            below?.let { addView(text(it, 13f, soft)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    private fun task(d: Day, t: DayTask, /** What its list says of it now. */ says: DayTask): View {
        val l = d.listed[t.id]
        val due = says.due?.let { l?.due?.let { day -> runCatching { LocalDate.parse(day) }.getOrNull() } ?: TaskPage.written(it, d.date) }?.takeIf { it < d.date }
        // On another day, how long ago it was due then says nothing now.
        // One whose list has no note here can only be given who it's with, today.
        val its = l ?: ListTask(t.id, DayNote.plain(t.title), "", t.list, null, t.checked, url = t.url, with = t.with).takeIf { d.date == LocalDate.now() && givesWho(it) }
        return taskRow(says.title, l?.list, t.list, listOfNotNull(WhoWith.names(says.with?.who)?.let(words.whoWith.and)), l?.repeats == true, due, d.date == LocalDate.now() && !t.checked, t.checked, onEdit = its?.takeIf { (it.changes || l == null) && !t.checked }?.let { { editTask(it) } }, url = t.url) { on -> change { if (!d.layout.ticks(d.date, LocalDate.now())) throw Refused(Refusal.OLD_TASK); it.tickTask(t.id, DayNote.plain(t.title), "", on, d.date) } }
    }

    /** A box to tick, its words, and what's said below them. */
    private fun boxRow(title: String, below: String?, checked: Boolean, belowColour: Int, /** The title with its links. */ said: CharSequence = title, /** Its pencil, when it can be changed. */ onEdit: (() -> Unit)? = null, /** Null for one that can't be ticked yet. */ onTick: ((Boolean) -> Unit)?) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(if (below == null) 44 else 52)
        clipChildren = false
        val box = CheckBox(this@MainActivity).apply {
            isChecked = checked
            buttonTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(C.ok, edge))
            contentDescription = title
            isEnabled = onTick != null
            setOnCheckedChangeListener { _, on -> onTick?.invoke(on) }
        }
        addView(box, LinearLayout.LayoutParams(dp(48), dp(48)).apply { marginStart = -dp(10) })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text("", 16f, if (checked) soft else C.text).apply { text = said; if (checked) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG }.withLinks())
            below?.let { addView(text(it, 13f, belowColour)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        onEdit?.let { edit -> addView(barButton(R.drawable.ic_edit, words.taskPen.change(title), edit).apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48))) }
        if (onTick != null) setOnClickListener { box.isChecked = !box.isChecked }
    }

    // --- Media --------------------------------------------------------------------------------------------------------------

    private fun kindFill(list: String) = when (list) {
        "reading" -> ink(0xDCE8F2, 0x2A3A48)
        "watching" -> ink(0xF6DDD3, 0x4A302A)
        "playing" -> ink(0xDDEBD9, 0x2C3F2D)
        "listening" -> ink(0xE8DDF0, 0x3B3048)
        else -> ink(0xF4E7C6, 0x463C24)
    }

    /** The last of the cards: one more. */
    private fun addCard(onTap: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        layoutParams = ViewGroup.LayoutParams(dp(104), dp(148))
        taps(Color.TRANSPARENT, 8, edge, onTap)
        contentDescription = words.mediaAdd
        addView(ImageView(this@MainActivity).apply { setImageDrawable(getDrawable(R.drawable.ic_add)?.mutate()?.apply { setTint(C.text) }) }, LinearLayout.LayoutParams(dp(30), dp(30)))
        addView(text(words.add, 14f), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(4) })
    }

    /** What a title is, small and in a circle. */
    private fun sign(of: String) = text(of, 14f).apply {
        gravity = Gravity.CENTER
        includeFontPadding = false
        background = shape(ink(0xFFFEFA, 0x1B1B1F), 14)
    }

    /** One of the day's titles: its cover, or its name on a card of the same shape; the sign of what it is, in the corner of both. */
    private fun card(d: Day, list: String, item: String): View = FrameLayout(this).apply {
        val name = DayNote.name(item)
        layoutParams = ViewGroup.LayoutParams(dp(104), dp(148))
        val album = dayAlbums[DayNote.key(name)]
        contentDescription = "${words.kinds[list]}: ${listOfNotNull(album?.name ?: name, album?.creator).joinToString(", ")}"
        taps(kindFill(list), 8) { openFromDay(d, item) }
        clipToOutline = true
        fun put(v: View, width: Int, height: Int, gravity: Int = Gravity.TOP, margin: Int = 0) =
            addView(v.apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, FrameLayout.LayoutParams(width, height, gravity).apply { setMargins(margin, margin, margin, margin) })
        val title = text(album?.name ?: name, 16f, face = Typeface.create("serif", Typeface.BOLD)).apply {
            maxLines = 4
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(dp(10), dp(12), dp(10), 0)
        }
        put(title, MATCH_PARENT, WRAP_CONTENT)
        val key = DayNote.key(name)
        dayCovers[key]?.let { image ->
            val cover = ImageView(this@MainActivity)
            put(cover, MATCH_PARENT, MATCH_PARENT)
            Pictures.show(this@MainActivity, lifecycleScope, image, dp(104), cover) { b ->
                cover.scaleType = if (b.width * 5 > b.height * 4 && list != "making") ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
                // Until it's read, and if it can't be, the card says the name.
                title.visibility = View.INVISIBLE
            }
        }
        put(sign(signOf(dayKinds[key], list)), dp(28), dp(28), Gravity.BOTTOM or Gravity.START, dp(7))
    }

    // --- The + button --------------------------------------------------------------------------------------------------------

    private fun quickNote() = startActivity(Intent(this, ShareActivity::class.java).setAction(ShareActivity.ACTION_CAPTURE))

    private fun add() {
        val l = linear
        (shown as? Notes)?.let { n -> return if (n.issues != null && l != null) newIssue(l) else if (n.tasks != null) taskOrIssue(n.tasks.lists, l) else if (n.recipes != null) newRecipe(n.divider, n.recipes) else newNote(n.divider) }
        if (shown is Inbox) return quickNote()
        val d = shown as? Day ?: (shown as? Home)?.day ?: return
        val what = (listOf(words.quickNote, words.task, words.mediaAdd, words.withAdd) + listOfNotNull(words.issue.new.takeIf { l != null })).toTypedArray()
        AlertDialog.Builder(this).setTitle(words.add).setItems(what) { _, i ->
            when (i) {
                0 -> quickNote()
                1 -> addTask(d.layout.lists)
                2 -> addMedia(d)
                4 -> l?.let(::newIssue)
                else -> lifecycleScope.launch {
                    val uri = prefs.vaultUri ?: return@launch
                    val people = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).people() }.getOrDefault(emptyList()) }
                    addWho(d, people)
                }
            }
        }.create().asPaper()
    }

    /** On the tasks' page. */
    private fun taskOrIssue(lists: List<DayTaskList>, l: Linear?) {
        fun task() = addTask(lists, lists.indexOfFirst { it.note == onlyList }.coerceAtLeast(0))
        if (l == null) return task()
        if (lists.isEmpty()) return newIssue(l)
        AlertDialog.Builder(this).setTitle(words.add).setItems(arrayOf(words.task, words.issue.new)) { _, i -> if (i == 0) task() else newIssue(l) }.create().asPaper()
    }

    private fun choice(all: List<String>, picked: Int = 0) = RadioGroup(this).apply {
        for ((i, name) in all.withIndex()) addView(RadioButton(this@MainActivity).apply { id = i + 1; text = name; minHeight = dp(44); textSize = 16f })
        check(picked + 1)
    }

    private fun addTask(lists: List<DayTaskList>, picked: Int = 0) {
        if (lists.isEmpty()) return say(words.noLists)
        val title = field().apply { hint = words.whatTask }
        val list = choice(lists.map { it.name }, picked)
        var due: LocalDate? = TaskPage.nearDays(LocalDate.now())[addsOn]
        val day = dueOn(due) { due = it; TaskPage.nearDays(LocalDate.now()).indexOf(it).takeIf { i -> i >= 0 }?.let { i -> addsOn = i } }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(day, column())
            if (lists.size > 1) addView(list, column(8))
        }
        ask(words.task, null, title, below) {
            change { it.changeList(lists[list.checkedRadioButtonId - 1].note) { t -> DayNote.withNewTask(t, title.text.toString(), due) } }
        }
    }

    /** The day last given to a new task: its place in [TaskPage.nearDays]. */
    private var addsOn = 0

    /** Picks a task's day: one of the near ones, none, or another from the calendar. */
    private fun dueOn(first: LocalDate?, onPick: (LocalDate?) -> Unit) = Flow(this, dp(8)).apply {
        val today = LocalDate.now()
        val near = TaskPage.nearDays(today).zip(listOf(words.today, words.taskPen.tomorrow, words.taskPen.nextWeek, words.taskGroups.getValue("noDate")))
        fun draw(now: LocalDate?) {
            removeAllViews()
            fun button(name: String, on: Boolean, says: String, onTap: () -> Unit) = addView(text(name, 15f, if (on) paper else C.text).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(44)
                setPadding(dp(14), dp(8), dp(14), dp(8))
                isSelected = on
                contentDescription = says
                taps(if (on) C.text else Color.TRANSPARENT, 22, if (on) null else edge, onTap)
            })
            fun pick(to: LocalDate?) { onPick(to); draw(to) }
            for ((date, name) in near) button(name, date == now, listOfNotNull(name, date?.let(::longDay)).joinToString(", ")) { pick(date) }
            val other = now?.takeIf { d -> near.none { it.first == d } }
            button(other?.let(::longDay) ?: "${words.taskPen.otherDay}…", other != null, other?.let(::longDay) ?: words.taskPen.otherDay) {
                val at = now ?: today
                DatePickerDialog(this@MainActivity, { _, y, month, dayOfMonth -> pick(LocalDate.of(y, month + 1, dayOfMonth)) }, at.year, at.monthValue - 1, at.dayOfMonth).show()
            }
        }
        draw(first)
    }

    /** Whether a task only the day has can be given who it's with: a Linear issue has its own. */
    private fun givesWho(t: ListTask) = t.id != null && !t.checked && t.list.isEmpty() && t.url == null

    /** The people of a task or an event, to change: a name is one more with "Done" or a tap on one that is offered. */
    private inner class WhoPen(private var now: With?, repeats: Boolean) {
        private var known = emptyList<String>()
        val field = field().apply {
            hint = words.who
            imeOptions = EditorInfo.IME_ACTION_DONE
            setOnEditorActionListener { _, _, _ -> text.isNotBlank().also { if (it) add(text.toString()) } }
        }
        private val pills = Flow(this@MainActivity, dp(8))
        private val once = if (repeats) CheckBox(this@MainActivity).apply { text = words.whoWith.once; textSize = 16f; minHeight = dp(48); isChecked = now?.once == true } else null
        val rest = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            val (offers, again) = offered(field, onPick = ::add) { known.filter { k -> now?.who.orEmpty().none { DayNote.key(it) == DayNote.key(k) } }.map { Offer(it) } }
            addView(offers)
            addView(pills, column(8))
            once?.let { addView(it) }
            prefs.vaultUri?.let { uri -> lifecycleScope.launch {
                known = withContext(Dispatchers.IO) { runCatching { DayVault(this@MainActivity, uri).people() }.getOrDefault(emptyList()) }
                again()
            } }
        }
        init { draw() }

        private fun add(said: String) {
            val name = DayNote.noteName(said)
            if (name.isNotEmpty()) now = WhoWith.plus(now, "[[${known.find { DayNote.key(it) == DayNote.key(name) } ?: name}]]")
            field.setText("")
            draw()
        }
        private fun draw() {
            pills.removeAllViews()
            for (link in now?.who.orEmpty()) DayNote.name(link).let { name -> pills.addView(pill("$name  ×", words.takeOut(name)) { now = WhoWith.minus(now, link); draw() }) }
        }
        /** With the name still being written too. */
        fun value(): With? {
            if (field.text.isNotBlank()) add(field.text.toString())
            return if (once == null) now else WhoWith.once(now, once.isChecked)
        }
    }

    private fun askWho(title: String, hint: String?, now: With?, repeats: Boolean, other: Pair<String, () -> Unit>? = null, onSave: (With?) -> Unit) {
        val who = WhoPen(now, repeats)
        ask("${words.with} · $title", hint, who.field, who.rest, other = other) { who.value().let { if (it != now) onSave(it) } }
    }

    /** Changes a task's words, its day and who it's with, in its list's note: the PC sends the first two to Google. */
    private fun editTask(t: ListTask) {
        val w = words.taskPen
        val delete = w.delete to { sure(w.deleteAsk, "${t.title}\n\n${w.deleteText}", w.delete) { change({ say(w.deleted(t.title)) }) { it.deleteTask(t) } } }
        if (t.from != null) return AlertDialog.Builder(this).setTitle(t.title).setMessage(w.inNote(t.from)).setNeutralButton(delete.first) { _, _ -> delete.second() }.setNegativeButton(words.cancel, null).create().asPaper()
        if (t.repeats || t.list.isEmpty()) return askWho(t.title, w.repeats.takeIf { t.repeats }, t.with, t.repeats, delete.takeIf { !t.repeats }) { to -> change { it.taskWho(t, to) } }
        val who = WhoPen(t.with, false)
        val first = t.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        var due = first
        val title = field().apply { setText(t.raw); setSelection(text.length) }
        val more = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(dueOn(first) { due = it })
            addView(text(words.with, 14f, soft), column(16))
            addView(who.field, column())
            addView(who.rest, column(4))
        }
        ask(w.title, null, title, more, other = delete) {
            val with = who.value()
            if (title.text.toString() != t.raw || due != first || with != t.with)
                change({ if (due != first) say(due?.let { w.moved(longDay(it)) } ?: w.dayless) }) { it.changeList(t.list) { note -> TaskPage.changed(note, t, title.text.toString(), due, with) } }
        }
    }

    /** First what was done, then its title, with the ones of that kind to choose from. */
    private fun addMedia(d: Day) {
        // An actual play is of a game: only where there are some.
        val plays = d.layout.media?.makesPlays == true && d.layout.dividers.any { it.kind == "systems" && !it.archive }
        val kinds = Seen.KINDS.filter { plays || it !in Seen.PLAYS }
        AlertDialog.Builder(this).setTitle(words.mediaAdd).setItems(kinds.map(words.seen.did::getValue).toTypedArray()) { _, i -> addSeen(d, kinds[i]) }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }

    private fun addSeen(d: Day, kind: String) {
        val uri = prefs.vaultUri ?: return
        val w = words.seen
        var rating = 0
        val title = field().apply { hint = if (kind == "project") w.whichProject else words.whatMedia }
        var known = emptyList<Offer>()
        val (offers, again) = offered(title, atOnce = true) { known }
        val stars = picker(w.rating, listOf(w.noStars) + (5 downTo 1).map { "★".repeat(it) }) { rating = if (it == 0) 0 else 6 - it }
        // A film is nearly always seen whole.
        var system: String? = null
        val which = android.widget.FrameLayout(this)
        // One that has a note already says its game there.
        fun asks() { which.visibility = if (kind in Seen.PLAYS && known.none { DayNote.key(it.name) == DayNote.key(title.text.toString()) }) View.VISIBLE else View.GONE }
        title.doAfterTextChanged { asks() }
        val finished = android.widget.CheckBox(this).apply { text = w.finished; textSize = 16f; minHeight = dp(48); isChecked = kind == "film" }
        fun fits() { stars.visibility = if (Seen.rated(kind, finished.isChecked)) View.VISIBLE else View.GONE }
        finished.setOnCheckedChangeListener { _, _ -> fits() }
        fits()
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(offers, column())
            addView(which, column(6))
            if (Seen.ends(kind)) addView(finished, column(8))
            addView(stars, column(6))
            if (kind != "project") addView(text(if (kind in Seen.PLAYS) w.newPlay else w.newNote, 13f, soft), column(12))
        }
        ask(w.did.getValue(kind), null, title, below) {
            val name = DayNote.noteName(title.text.toString())
            if (name.isEmpty()) say(words.whatMedia)
            else change { it.addSeen(d.date, kind, name, Seen.ends(kind) && finished.isChecked, if (Seen.rated(kind, finished.isChecked)) rating else 0, system.takeIf { which.visibility == View.VISIBLE }) }
        }
        lifecycleScope.launch {
            val (names, systems) = withContext(Dispatchers.IO) {
                val vault = DayVault(this@MainActivity, uri)
                runCatching { vault.known(kind) }.getOrDefault(emptyList()) to (if (kind in Seen.PLAYS) runCatching { vault.systems() }.getOrDefault(emptyList()) else emptyList())
            }
            known = names.map { Offer(it) }
            again()
            if (systems.isNotEmpty()) which.addView(picker(w.whichSystem, listOf("—") + systems) { system = systems.getOrNull(it - 1) })
            asks()
        }
    }

    private fun addWho(d: Day, people: List<String>) {
        val who = field().apply { hint = words.who }
        ask(words.withAdd, null, who, offered(who) { people.map { Offer(it) } }.first) {
            val name = DayNote.noteName(who.text.toString())
            val known = people.find { DayNote.key(it) == DayNote.key(name) }
            if (name.isEmpty()) say(words.who)
            else change { it.changeDay(d.date) { t -> DayNote.withSomeone(t, known?.let { k -> "[[$k]]" } ?: name) } }
        }
    }

    private fun field(): EditText = EditText(this).apply {
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
        isSingleLine = true
    }

    /** A name to offer, and the sign shown before it. */
    private class Offer(val name: String, val sign: String? = null)

    /** The names that match what is being written, to tap, and how to look at them again. [atOnce]: some before anything is written. */
    private fun offered(field: EditText, atOnce: Boolean = false, /** What a tap on one does; it fills the field without this. */ onPick: ((String) -> Unit)? = null, names: () -> List<Offer>): Pair<View, () -> Unit> {
        val row = Flow(this, dp(8))
        fun fill() {
            row.removeAllViews()
            val said = DayNote.key(field.text.toString())
            if (said.isEmpty() && !atOnce) return
            for (o in names().filter { said in DayNote.key(it.name) && DayNote.key(it.name) != said }.sortedBy { !DayNote.key(it.name).startsWith(said) }.take(6)) {
                row.addView(text(listOfNotNull(o.sign, o.name).joinToString("  "), 15f).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    minHeight = dp(44)
                    setPadding(dp(14), dp(8), dp(14), dp(8))
                    contentDescription = o.name
                    taps(Color.TRANSPARENT, 22, edge) { if (onPick != null) onPick(o.name) else { field.setText(o.name); field.setSelection(o.name.length) } }
                })
            }
        }
        fill()
        field.doAfterTextChanged { fill() }
        return row to ::fill
    }

    private fun ask(title: String, hint: String?, field: EditText, below: View? = null, /** False keeps the window open, with what is wrong said in it. */ check: () -> Boolean = { true }, /** One more button, which closes the window. */ other: Pair<String, () -> Unit>? = null, onSave: () -> Unit) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(8), dp(22), 0)
            addView(field, MATCH_PARENT, WRAP_CONTENT)
            hint?.let { addView(text(it, 13f, soft)) }
            below?.let { addView(it, column(8)) }
        }
        val dialog = AlertDialog.Builder(this).setTitle(title).setView(ScrollView(this).apply { addView(box) })
            .setPositiveButton(words.save, null).setNegativeButton(words.cancel, null).apply { other?.let { (name, act) -> setNeutralButton(name) { _, _ -> act() } } }.create()
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.asPaper()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { if (check()) { dialog.dismiss(); onSave() } }
        field.requestFocus()
    }

    /** Shows a window in the notebook's colours. */
    private fun AlertDialog.asPaper() {
        window?.setBackgroundDrawable(InsetDrawable(shape(paper, 16), dp(20)))
        show()
        for (b in listOf(AlertDialog.BUTTON_POSITIVE, AlertDialog.BUTTON_NEGATIVE, AlertDialog.BUTTON_NEUTRAL)) getButton(b)?.setTextColor(C.accent)
    }

    // --- Obsidian -------------------------------------------------------------------------------------------------------------

    private fun vaultName() = ScreenText.vaultName(prefs.vaultUri?.lastPathSegment)
    private fun openNote(note: String) = openObsidian(ScreenText.noteLink(vaultName(), note))
    private fun openObsidian(link: String) = try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
    } catch (e: ActivityNotFoundException) {
        say(words.noObsidian)
    }

    /** Its children in lines, each as wide as it needs. */
    private class Flow(context: Context, private val gap: Int) : ViewGroup(context) {
        private fun place(width: Int, put: ((View, Int, Int) -> Unit)?): Int {
            var x = 0
            var y = 0
            var high = 0
            for (i in 0 until childCount) {
                val v = getChildAt(i)
                if (x > 0 && x + v.measuredWidth > width) { x = 0; y += high + gap; high = 0 }
                put?.invoke(v, x, y)
                x += v.measuredWidth + gap
                high = maxOf(high, v.measuredHeight)
            }
            return y + high
        }

        override fun onMeasure(widthSpec: Int, heightSpec: Int) {
            val width = MeasureSpec.getSize(widthSpec)
            for (i in 0 until childCount) measureChild(getChildAt(i), MeasureSpec.makeMeasureSpec(width, MeasureSpec.AT_MOST), MeasureSpec.UNSPECIFIED)
            setMeasuredDimension(width, place(width, null))
        }

        override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
            place(r - l) { v, x, y -> v.layout(x, y, x + v.measuredWidth, y + v.measuredHeight) }
        }
    }

    private companion object {
        val COOKING = HashMap<String, Cooking>()
        /** The pages whose notes start, on the PC, each kind from its own template. */
        val OWN_KINDS = setOf("area", "systems", "crafts", "people")
        /** How long after the last key what is being written is kept, in ms; and a note short enough to go on from its end. */
        const val DRAFT_AFTER = 1500L
        /** From how many sheets there is a box to look in them. */
        const val LOOK_FROM = 12
        val SHEET_SIGNS = mapOf("item" to "• ", "todo" to "☐ ", "done" to "☑ ")
        const val SHORT = 400
        const val REREAD = 15_000L
        /** How long a page may take before it says it's being read, in ms. */
        const val WAIT = 300L
        /** How long a deleted note can be brought back with a tap. */
        const val UNDO_FOR = 15_000L
        const val STATE_PLACE = "place"
        const val STATE_PHOTO = "photo"
        const val STATE_OPENED = "opened"
        /** The month's workouts shown before the rest is asked for. */
        const val WORKOUTS = 5
        /** How many of a folder's notes show before "Show all". */
                const val FEW = 6
        const val FILTERS = 3
        /** How many rows of a shelf's covers show before it. */
        const val SHELF_ROWS = 4
        /** And how many lines, when it's a list. */
        const val LIST_FEW = 12
        /** The days that are coming shown before the rest is asked for, and the notes named on a card; the PC has the same. */
        const val DAYS_AHEAD = 3
        const val NAMED = 4
        /** The dividers' colours, light and dark, in the PC's order (notebook.css). */
        /** The page of everything at a glance: no folder of the vault can have this name. */
        private val HOME = Place("*home")
        private val FIND = Place("*find")
        private val INBOX = Place("*inbox")
        private val HABITS = Place("*habits")
        private val HELP = Place("*help")
        private val TRASH = Place("*trash")
        /** How long after the last letter the search begins, in milliseconds. */
        const val TYPING = 300L
        val COLOURS = listOf(
            0xB3C0D6L to 0x4C5A70L, 0xE79AB0L to 0x8A4159L, 0xC9A184L to 0x74513AL, 0xF0A870L to 0x8A5424L, 0x93BB94L to 0x47694AL,
            0xE6BD66L to 0x7D6127L, 0x7FBDB8L to 0x2F6A66L, 0xBDA3D1L to 0x68507DL, 0x87B0D0L to 0x3C6280L, 0xB5B98CL to 0x5B5F36L,
        )
        /** What a craft project's card says of its note's properties. */
        val CRAFT_SAYS = listOf("status", "craft", "tools", "materials", "for", "started", "finished", "pattern")
        /** The PC's (ICONS in notebook.js). */
        val KIND_ICONS = mapOf("book" to "📖", "film" to "🎬", "series" to "📺", "game" to "🎮", "ttrpg" to "🎲", "liveplay" to "🎭", "music" to "🎵", "podcast" to "🎙️", "artist" to "🎤")
        val ICONS = mapOf("reading" to "📖", "watching" to "🎬", "playing" to "🎮", "listening" to "🎧", "making" to "🧶")
    }
}
