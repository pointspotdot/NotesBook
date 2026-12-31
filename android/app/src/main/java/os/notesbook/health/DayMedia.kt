// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.widget.doAfterTextChanged
import kotlinx.coroutines.launch
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Seen
import os.notesbook.health.log.Title

/** What was read, watched, played, listened to, made or cooked in a day, as covers or as a list, and one more. */
internal class DayMedia(notebook: Notebook) : NotebookPage(notebook) {
    /** The images of what the cards name, by name: read after the day itself, which doesn't wait for them. */
    var covers: Map<String, Uri> = emptyMap()
    /** And what kind of title each is: a series and a film are both watched. */
    var kinds: Map<String, String> = emptyMap()
    /** The day's albums, by their notes' names. */
    var albums: Map<String, Title> = emptyMap()

    fun show(d: Day) {
        val media = DayNote.MEDIA.flatMap { list -> DayNote.items(d.note, list).map { list to it } }
        // Shown on a day with none too: it's where they're added.
        if (folding("media", words.media, media.size, shows = media.isNotEmpty())) if (asList("media") && media.isNotEmpty()) {
            for ((list, item) in media) DayNote.key(item).let { key -> page.addView(line(albums[key]?.name ?: DayNote.name(item), listOfNotNull(words.kinds[list], albums[key]?.creator).joinToString(" · "), signOf(kinds[key], list), covers[key], kindFill(list)) { openFromDay(d, item) }, column()) }
            page.addView(text("+ ${words.add}", 16f, C.onAccent, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                minHeight = dp(48)
                setPadding(dp(22), dp(8), dp(22), dp(8))
                contentDescription = words.mediaAdd
                taps(C.accent, 24) { add(d) }
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        } else {
            val cards = Flow(this, dp(10))
            for ((list, item) in media) cards.addView(card(d, list, item))
            cards.addView(addCard { add(d) })
            page.addView(cards, column(10))
        }
    }

    /** The last of the cards: one more. */
    private fun addCard(onTap: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        layoutParams = ViewGroup.LayoutParams(dp(104), dp(148))
        taps(Color.TRANSPARENT, 8, edge, onTap)
        contentDescription = words.mediaAdd
        addView(ImageView(context).apply { setImageDrawable(getDrawable(R.drawable.ic_add)?.mutate()?.apply { setTint(C.text) }) }, LinearLayout.LayoutParams(dp(30), dp(30)))
        addView(text(words.add, 14f), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(4) })
    }

    /** One of the day's titles: its cover, or its name on a card of the same shape; the sign of what it is, in the corner of both. */
    private fun card(d: Day, list: String, item: String): View = FrameLayout(this).apply {
        val name = DayNote.name(item)
        layoutParams = ViewGroup.LayoutParams(dp(104), dp(148))
        val album = albums[DayNote.key(name)]
        contentDescription = "${words.kinds[list]}: ${listOfNotNull(album?.name ?: name, album?.creator).joinToString(", ")}"
        taps(kindFill(list), 8) { openFromDay(d, item) }
        clipToOutline = true
        fun put(v: View, width: Int, height: Int, gravity: Int = Gravity.TOP, margin: Int = 0) =
            addView(v.apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, FrameLayout.LayoutParams(width, height, gravity).apply { setMargins(margin, margin, margin, margin) })
        val title = text(album?.name ?: name, 16f, face = Typeface.create("serif", Typeface.BOLD)).apply {
            maxLines = 4
            ellipsize = TextUtils.TruncateAt.END
            setPadding(dp(10), dp(12), dp(10), 0)
        }
        put(title, MATCH_PARENT, WRAP_CONTENT)
        val key = DayNote.key(name)
        covers[key]?.let { image ->
            val cover = ImageView(context)
            put(cover, MATCH_PARENT, MATCH_PARENT)
            Pictures.show(context, scope, image, dp(104), cover) { b ->
                cover.scaleType = if (b.width * 5 > b.height * 4 && list != "making" && list != DayNote.COOKING) ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
                // Until it's read, and if it can't be, the card says the name.
                title.visibility = View.INVISIBLE
            }
        }
        put(sign(signOf(kinds[key], list)), dp(28), dp(28), Gravity.BOTTOM or Gravity.START, dp(7))
    }

    /** First what was done, then its title, with the ones of that kind to choose from. */
    fun add(d: Day) {
        // An actual play is of a game: only where there are some.
        val plays = d.layout.media?.makesPlays == true && d.layout.dividers.any { it.kind == "systems" && !it.archive }
        val cooks = d.layout.dividers.any { it.kind == "recipes" && !it.archive }
        val some = Seen.KINDS.filter { (plays || it !in Seen.PLAYS) && (cooks || it != "recipe") }
        AlertDialog.Builder(this).setTitle(words.mediaAdd).setItems(some.map(words.seen.did::getValue).toTypedArray()) { _, i -> addSeen(d, some[i]) }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }

    private fun addSeen(d: Day, kind: String) {
        if (prefs.vaultUri == null) return
        val w = words.seen
        var rating = 0
        val title = field().apply { hint = if (kind == "project") w.whichProject else if (kind == "recipe") words.recipe.which else words.whatMedia }
        var known = emptyList<Offer>()
        val (offers, again) = offered(title, atOnce = true) { known }
        val stars = picker(w.rating, listOf(w.noStars) + (5 downTo 1).map { "★".repeat(it) }) { rating = if (it == 0) 0 else 6 - it }
        // A film is nearly always seen whole.
        var system: String? = null
        val which = FrameLayout(this)
        // One that has a note already says its game there.
        fun asks() { which.visibility = if (kind in Seen.PLAYS && known.none { DayNote.key(it.name) == DayNote.key(title.text.toString()) }) View.VISIBLE else View.GONE }
        title.doAfterTextChanged { asks() }
        val finished = CheckBox(this).apply { text = w.finished; textSize = 16f; minHeight = dp(48); isChecked = kind == "film" }
        fun fits() { stars.visibility = if (Seen.rated(kind, finished.isChecked)) View.VISIBLE else View.GONE }
        finished.setOnCheckedChangeListener { _, _ -> fits() }
        fits()
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(offers, column())
            addView(which, column(6))
            if (Seen.ends(kind)) addView(finished, column(8))
            addView(stars, column(6))
            if (kind != "project") addView(text(if (kind in Seen.PLAYS) w.newPlay else if (kind == "recipe") words.recipe.newOne else w.newNote, 13f, soft), column(12))
        }
        ask(w.did.getValue(kind), null, title, below) {
            val name = DayNote.noteName(title.text.toString())
            if (name.isEmpty()) say(words.whatMedia)
            else change { it.addSeen(d.date, kind, name, Seen.ends(kind) && finished.isChecked, if (Seen.rated(kind, finished.isChecked)) rating else 0, system.takeIf { which.visibility == View.VISIBLE }) }
        }
        scope.launch {
            val (names, systems) = inVault { vault ->
                runCatching { vault.known(kind) }.getOrDefault(emptyList()) to (if (kind in Seen.PLAYS) runCatching { vault.systems() }.getOrDefault(emptyList()) else emptyList())
            }?.getOrNull() ?: return@launch
            known = names.map { Offer(it) }
            again()
            if (systems.isNotEmpty()) which.addView(picker(w.whichSystem, listOf("—") + systems) { system = systems.getOrNull(it - 1) })
            asks()
        }
    }
}
