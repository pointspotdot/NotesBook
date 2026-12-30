// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.text.SpannableStringBuilder
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.webkit.MimeTypeMap
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import kotlinx.coroutines.launch
import os.notesbook.health.log.Attached
import os.notesbook.health.log.Box
import os.notesbook.health.log.Grid
import os.notesbook.health.log.InNote
import os.notesbook.health.log.Part
import os.notesbook.health.log.Side

/** What a note says, as the notebook shows it: its headings, its words with their links, its boxes, tables, images and files. */
internal class NoteBody(notebook: Notebook) : NotebookPage(notebook) {
    /** The headings on the page, to go to one of them. */
    val titles = mutableListOf<Pair<Part, View>>()

    /** The note, a part under another; [onTick]: its boxes can be ticked. */
    fun show(note: String, all: List<Part>, /** Not shown twice: a project's are above. */ images: Boolean, onTick: ((Box, Boolean) -> Unit)? = null) {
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

    /** What a person wrote in the day, set apart from what the app says: a book's letters, a little further in, beside a line. */
    fun ofDay(note: String, all: List<Part>, colour: Int) = page.addView(LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(2), 0, dp(2))
        foreground = stripe(colour, 3)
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

    private fun table(note: String, t: Grid) = TableView(this, (listOf(t.head) + t.rows).mapIndexed { i, row ->
        row.mapIndexed { n, said ->
            text("", if (i == 0) 14f else 15f, if (i == 0) soft else C.text, if (i == 0) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
                text = rich(note, said)
                setPadding(if (n == 0) 0 else dp(8), dp(7), if (n == row.lastIndex) 0 else dp(8), dp(7))
                gravity = when (t.sides[n]) { Side.START -> Gravity.START; Side.MIDDLE -> Gravity.CENTER_HORIZONTAL; Side.END -> Gravity.END }
            }.withLinks()
        }
    }, line)

    /** An image of a note's text, as wide as the page; or a file, to open in the phone's app for it. */
    private fun inNote(note: String, f: InNote): View {
        val name = f.name.substringAfterLast('/')
        if (!f.image) return text("📎  $name", 16f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(10), dp(14), dp(10))
            taps(Color.TRANSPARENT, 8, line) { open(note, f.name) }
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
            if (prefs.vaultUri != null) scope.launch {
                val at = inVault { it.picture(note, f.name) }?.getOrNull()
                if (at == null) return@launch addView(text(words.files.noImage(name), 14f, soft))
                image.setOnClickListener { view(at, "image/*") }
                Pictures.show(context, scope, at, dp(360), image)
            }
        }
    }

    /** Opens a file a note names, in the phone's app for it. */
    fun open(note: String, name: String) {
        val ending = Attached.ending(name).orEmpty().drop(1)
        // A link in a note never installs something.
        if (ending in listOf("apk", "apks", "apkm", "xapk", "aab")) return say(words.files.runs)
        look({ it.named(note, name) }) {
            try { startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(it, MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending) ?: "*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
            catch (e: ActivityNotFoundException) { say(words.files.noApp) } catch (e: SecurityException) { say(words.files.noApp) }
        }
    }
}
