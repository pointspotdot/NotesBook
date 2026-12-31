// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import os.notesbook.health.log.Shelf
import os.notesbook.health.log.Title

// Books, films, projects and the like, by their covers.

/** How many rows of covers are shown before the rest is asked for; and how many lines, when it's a list. */
internal const val SHELF_ROWS = 4
internal const val LIST_FEW = 12

/** The PC's (ICONS in notebook.js). */
internal val KIND_ICONS = mapOf("book" to "📖", "film" to "🎬", "series" to "📺", "game" to "🎮", "ttrpg" to "🎲", "liveplay" to "🎭", "music" to "🎵", "podcast" to "🎙️", "artist" to "🎤")
internal val ICONS = mapOf("reading" to "📖", "watching" to "🎬", "playing" to "🎮", "listening" to "🎧", "making" to "🧶", "cooking" to "🍲")

/** Covers side by side; past a few rows, the rest only when asked for. */
internal fun Notebook.covers(pictures: Map<String, Uri>, key: String, all: List<Title>, rows: Int = SHELF_ROWS, /** Whose choice of a list or cards it follows. */ folder: String = key, /** Said below each, in place of its stars or whose it is. */ says: ((Title) -> String?)? = null, open: (DayVault.Listed) -> Unit): Unit = context.run {
    if (asList(folder)) {
        val few = if (key in opened || all.size <= LIST_FEW) all else all.take(LIST_FEW)
        for (t in few) page.addView(line(t.name, listOfNotNull(words.makes[t.kind], (if (says != null) listOfNotNull(t.creator?.takeIf { _ -> t.kind == "music" }, says(t)).joinToString(" · ") else under(t)?.replace("\n", " · "))).joinToString(" · "), signOf(t), pictures[t.path], kindFill(kindList(t.kind))) { open(DayVault.Listed(t.path, 0)) }, column())
        if (few.size < all.size) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; shown?.let(::redraw) }, column())
        return
    }
    val wide = resources.configuration.screenWidthDp
    val across = (wide / 125).coerceIn(3, 6)
    val some = if (key in opened || all.size <= across * rows) all else all.take(across * rows)
    for (line in some.chunked(across)) page.addView(LinearLayout(this).apply {
        for (i in 0 until across) addView(line.getOrNull(i)?.let { cover(pictures, it, wide / across, says, open) } ?: gap(), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(10) })
    }, column(10))
    if (some.size < all.size) page.addView(row("${words.showAll} (${all.size})", C.accent) { opened += key; shown?.let(::redraw) }, column())
}

/** The colour and the sign of a kind of title, as Today's cards have them. */
internal fun kindList(kind: String) = Shelf.list(kind) ?: "making"
internal fun Notebook.signOf(t: Title) = signOf(if (t.kind == "project") t.path.substringBefore('/') else t.kind, kindList(t.kind))

/** The sign of a kind of title or, for a project or a recipe, of the section it's in, by the section's folder. */
internal fun Notebook.signOf(kind: String?, list: String) = KIND_ICONS[kind] ?: dividers.find { it.folder == kind }?.icon?.takeIf(String::isNotEmpty) ?: ICONS.getValue(list)

/** The colour behind what has no picture yet, by the list it goes in. */
internal fun Context.kindFill(list: String) = when (list) {
    "reading" -> ink(0xDCE8F2, 0x2A3A48)
    "watching" -> ink(0xF6DDD3, 0x4A302A)
    "playing" -> ink(0xDDEBD9, 0x2C3F2D)
    "listening" -> ink(0xE8DDF0, 0x3B3048)
    else -> ink(0xF4E7C6, 0x463C24)
}

/** What a title is, small and in a circle. */
internal fun Context.sign(of: String) = text(of, 14f).apply {
    gravity = Gravity.CENTER
    includeFontPadding = false
    background = shape(ink(0xFFFEFA, 0x1B1B1F), 14)
}

/** What is said below a title: its stars, whose it is, or its day. */
private fun Notebook.under(t: Title) = when {
    // An album's name is without its artist: always said.
    t.kind == "music" && t.creator != null && t.rating != null && t.shelf == "done" -> "${t.creator}\n${"★".repeat(t.rating)}"
    t.rating != null && (t.shelf == "done" || t.shelf == "dropped") -> "★".repeat(t.rating)
    t.creator != null -> t.creator
    t.day != null -> (if (t.shelf == "now") "${words.since} " else "") + shortDay(t.day)
    else -> null
}

/** A title: its cover, or one drawn with its name until there's one, and what it's called. */
private fun Notebook.cover(pictures: Map<String, Uri>, t: Title, wide: Int, says: ((Title) -> String?)?, open: (DayVault.Listed) -> Unit) = context.run {
    LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val below = if (says != null) listOfNotNull(t.creator?.takeIf { _ -> t.kind == "music" }, says(t)).joinToString("\n") else under(t)
        contentDescription = listOfNotNull(t.name, words.makes[t.kind], if (below?.endsWith("★") == true) listOfNotNull(t.creator?.takeIf { below.startsWith(it) }, words.stars(t.rating!!)).joinToString(", ") else below).joinToString(", ")
        taps(Color.TRANSPARENT, 6) { open(DayVault.Listed(t.path, 0)) }
        addView(object : FrameLayout(context) {
            /** As tall as a book's cover for its width. */
            override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, MeasureSpec.makeMeasureSpec(MeasureSpec.getSize(w) * 3 / 2, MeasureSpec.EXACTLY))
        }.apply {
            background = shape(kindFill(kindList(t.kind)), 6)
            clipToOutline = true
            // As on Today's cards: the name, and the sign of what it is in the corner.
            val drawn = FrameLayout(context).apply {
                addView(text(t.name, 14f, face = Typeface.create("serif", Typeface.BOLD)).apply { maxLines = 5; ellipsize = TextUtils.TruncateAt.END; setPadding(dp(9), dp(11), dp(9), 0) })
                addView(sign(signOf(t)), FrameLayout.LayoutParams(dp(28), dp(28), Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(7), dp(7), dp(7), dp(7)) })
            }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            pictures[t.path]?.let { uri ->
                val image = ImageView(context)
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(context, scope, uri, dp(wide), image) { b ->
                    // An album's is square: shown whole, not cut to a book's shape.
                    image.scaleType = if (b.width * 5 > b.height * 4 && t.kind != "project") ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
                    drawn.visibility = View.INVISIBLE
                }
            }
        }, column())
        addView(text(t.name, 13f).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, column(5))
        below?.lines()?.forEach { addView(text(it, 12f, soft).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }) }
    }
}
