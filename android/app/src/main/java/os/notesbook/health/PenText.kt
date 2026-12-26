// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.text.Editable
import android.text.Spannable
import android.text.SpannableString
import android.text.SpannableStringBuilder
import android.text.SpanWatcher
import android.text.Spanned
import android.text.TextWatcher
import android.text.TextPaint
import android.text.style.CharacterStyle
import android.text.style.ForegroundColorSpan
import android.text.style.LineHeightSpan
import android.text.style.RelativeSizeSpan
import android.text.style.ReplacementSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UpdateAppearance
import android.text.style.UpdateLayout
import os.notesbook.health.log.Ink
import os.notesbook.health.log.Pen
import os.notesbook.health.log.Penned
import os.notesbook.health.log.Stroke
import os.notesbook.health.log.Swap

/** The colours of what is written. */
data class PenColours(val quiet: Int, val link: Int, val highlight: Int, val code: Int)

/**
 * The ruled paper with the note's looks in sight as it's written: bold is bold, and its signs only show near the cursor.
 * The text is never touched for it: all of this is drawn over the note's own letters, and those are what is saved.
 */
@SuppressLint("ViewConstructor")
class PenText(context: Context, rule: Int, private val colours: PenColours) : RuledText(context, rule) {
    private class Drawn(val ink: Ink, val spans: List<Any>)
    private val drawn = mutableListOf<Drawn>()
    private var strokes: List<Stroke>? = null
    /** What is put here, or done again, isn't answered with a list's next sign. */
    private var quiet = false
    private var entered = -1
    private val dress = Runnable { dressUp() }
    /** False while the view is being made, when it already says where its cursor is. */
    private var made = false

    init {
        setEditableFactory(object : Editable.Factory() {
            override fun newEditable(source: CharSequence): Editable = Letters(source)
        })
        made = true
        addTextChangedListener(object : TextWatcher {
            private var wasOneLine = true
            private var erased: Swap? = null
            override fun beforeTextChanged(s: CharSequence, start: Int, count: Int, after: Int) {
                wasOneLine = '\n' !in s.subSequence(start, start + count)
                erased = if (!quiet && count == 1 && after == 0 && selectionEnd == start + 1) Pen.erased(s.toString(), start + 1) else null
            }
            override fun onTextChanged(s: CharSequence, start: Int, before: Int, count: Int) {
                strokes = null
                // A keyboard gives the word it was still at again, with the new line after it.
                val end = start + count
                entered = if (!quiet && wasOneLine && count > 0 && s[end - 1] == '\n' && '\n' !in s.subSequence(start, end - 1)) end else -1
                later()
            }
            override fun afterTextChanged(s: Editable) {
                val at = entered.also { entered = -1 }
                if (at >= 0) Pen.next(s.toString(), at)?.let(::put)
                // One letter of it is gone already.
                erased?.let { erased = null; put(Penned(listOf(Swap(it.from, it.to - 1, "")), it.from)) }
            }
        })
    }

    /** Another text, from its beginning. */
    fun write(words: String) {
        quiet = true
        drawn.clear()
        // With its looks from the start: put on one by one, each would lay the page out again.
        val all = looksOf(words)
        setText(SpannableString(words).also { dress(it, all, -1) })
        strokes = all
        quiet = false
        later()
    }

    /** Puts the cursor there, with its line at the top. */
    fun goTo(at: Int) {
        setSelection(at.coerceIn(0, text.length))
        requestFocus()
        post {
            val lines = layout ?: return@post
            val last = maxOf(0, lines.height + totalPaddingTop + totalPaddingBottom - height)
            scrollTo(0, lines.getLineTop(lines.getLineForOffset(maxOf(0, selectionEnd))).coerceAtMost(last))
        }
    }

    fun bold() = press { t, a, b -> Pen.around(t, a, b, Ink.BOLD) }
    fun italic() = press { t, a, b -> Pen.around(t, a, b, Ink.ITALIC) }
    fun title() = press(Pen::title)
    fun list() = press { t, a, b -> Pen.list(t, a, b, box = false) }
    fun boxes() = press { t, a, b -> Pen.list(t, a, b, box = true) }

    private fun press(what: (String, Int, Int) -> Penned?) {
        if (!isEnabled || selectionStart < 0) return
        // A word the keyboard is still at would be put in again over the change.
        clearComposingText()
        what(text.toString(), minOf(selectionStart, selectionEnd), maxOf(selectionStart, selectionEnd))?.let(::put)
        requestFocus()
    }

    private fun put(p: Penned) {
        quiet = true
        beginBatchEdit()
        for (c in p.changes) text.replace(c.from, c.to, c.with)
        setSelection(p.from.coerceIn(0, text.length), p.to.coerceIn(0, text.length))
        endBatchEdit()
        quiet = false
    }

    override fun onTextContextMenuItem(id: Int): Boolean {
        quiet = id == android.R.id.undo || id == android.R.id.redo || id == android.R.id.paste || id == android.R.id.pasteAsPlainText
        // Words copied with their looks bring only the words: a note keeps nothing else.
        return super.onTextContextMenuItem(if (id == android.R.id.paste) android.R.id.pasteAsPlainText else id).also { quiet = false }
    }

    override fun onSelectionChanged(from: Int, to: Int) {
        super.onSelectionChanged(from, to)
        if (made) later()
    }

    private fun later() {
        removeCallbacks(dress)
        // In a very long note, once the typing rests.
        if (strokes == null && length() > LONG) postDelayed(dress, REST) else post(dress)
    }

    private fun dressUp() {
        val letters = text ?: return
        dress(letters, strokes ?: looksOf(letters.toString()).also { strokes = it }, if (selectionStart == selectionEnd) selectionStart else -1)
    }

    private fun looksOf(words: String) = if (words.length > TOO_LONG) emptyList() else Pen.strokes(words)

    private fun dress(letters: Spannable, all: List<Stroke>, cursor: Int) {
        val want = all.mapTo(linkedSetOf()) { Triple(it.from, it.to, if (it.shows(cursor)) Ink.PALE else it.ink) }
        // The letters may have moved since: what is still where it should be stays, and only the rest is drawn again.
        drawn.removeAll { d ->
            val stays = want.remove(Triple(letters.getSpanStart(d.spans[0]), letters.getSpanEnd(d.spans[0]), d.ink))
            if (!stays) d.spans.forEach(letters::removeSpan)
            !stays
        }
        for ((from, to, ink) in want) {
            val spans = spansFor(ink)
            for (s in spans) letters.setSpan(s, from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            drawn += Drawn(ink, spans)
        }
    }

    private fun spansFor(ink: Ink): List<Any> = when (ink) {
        Ink.TITLE1 -> listOf(SameLine(this), RelativeSizeSpan(1.4f), StyleSpan(Typeface.BOLD))
        Ink.TITLE2 -> listOf(SameLine(this), RelativeSizeSpan(1.22f), StyleSpan(Typeface.BOLD))
        Ink.TITLE3 -> listOf(SameLine(this), RelativeSizeSpan(1.08f), StyleSpan(Typeface.BOLD))
        Ink.BOLD -> listOf(StyleSpan(Typeface.BOLD))
        Ink.ITALIC -> listOf(StyleSpan(Typeface.ITALIC))
        Ink.STRIKE -> listOf(StrikethroughSpan())
        Ink.HIGHLIGHT -> listOf(Behind(colours.highlight))
        Ink.CODE -> listOf(TypefaceSpan("monospace"), RelativeSizeSpan(0.9f), Behind(colours.code))
        Ink.LINK -> listOf(ForegroundColorSpan(colours.link))
        Ink.PALE -> listOf(ForegroundColorSpan(colours.quiet))
        Ink.SIGN -> listOf(Instead(""))
        Ink.BULLET -> listOf(Instead("•  "))
        Ink.BOX -> listOf(Instead("☐  "))
        Ink.TICKED -> listOf(Instead("☑  "))
    }

    private val behind = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onDraw(canvas: Canvas) {
        val lines = layout
        val letters = text
        val first = lines?.getLineForVertical((scrollY - totalPaddingTop).coerceAtLeast(0)) ?: 0
        val last = lines?.getLineForVertical((scrollY + height - totalPaddingTop).coerceAtLeast(0)) ?: 0
        // Only what is in sight: a long note has hundreds.
        if (lines != null && letters != null) for (b in letters.getSpans(lines.getLineStart(first), lines.getLineEnd(last), Behind::class.java)) {
            val (from, to) = letters.getSpanStart(b) to letters.getSpanEnd(b)
            if (from < 0 || to > lines.text.length) continue
            behind.color = b.colour
            // As high as the letters: the system's own goes down to the next line.
            for (l in maxOf(first, lines.getLineForOffset(from))..minOf(last, lines.getLineForOffset(to))) {
                val a = lines.getPrimaryHorizontal(maxOf(from, lines.getLineStart(l)))
                val z = if (to >= lines.getLineEnd(l)) lines.getLineRight(l) else lines.getPrimaryHorizontal(to)
                val y = (totalPaddingTop + lines.getLineBaseline(l)).toFloat()
                if (z > a) canvas.drawRoundRect(totalPaddingLeft + a, y - textSize, totalPaddingLeft + z, y + textSize * 0.26f, textSize * 0.12f, textSize * 0.12f, behind)
            }
        }
        super.onDraw(canvas)
    }

    /** A colour behind the words, which [onDraw] puts there. */
    private class Behind(val colour: Int) : CharacterStyle(), UpdateAppearance {
        override fun updateDrawState(paint: TextPaint) = Unit
    }

    /** Something else, or nothing, where some letters are. */
    private class Instead(private val sign: String) : ReplacementSpan() {
        override fun getSize(paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?): Int {
            if (fm != null) paint.getFontMetricsInt(fm)
            return if (sign.isEmpty()) 0 else paint.measureText(sign).toInt()
        }
        override fun draw(canvas: Canvas, text: CharSequence?, start: Int, end: Int, x: Float, top: Int, y: Int, bottom: Int, paint: Paint) {
            if (sign.isNotEmpty()) canvas.drawText(sign, x, y.toFloat(), paint)
        }
    }

    /** A line as high as the others, so that larger letters stay on the paper's lines. */
    private class SameLine(private val on: PenText) : LineHeightSpan, UpdateLayout {
        override fun chooseHeight(text: CharSequence?, start: Int, end: Int, from: Int, y: Int, fm: Paint.FontMetricsInt) {
            val plain = on.paint.fontMetricsInt
            fm.ascent = plain.ascent
            fm.descent = plain.descent
            fm.top = plain.top
            fm.bottom = plain.bottom
        }
    }

    /**
     * The letters, keeping quiet about looks that only moved along with them. The page's layout would be told of each one
     * after the cursor, and lay its lines out again every time: seconds for each letter in a long note.
     */
    private class Letters(source: CharSequence) : SpannableStringBuilder(source) {
        private var writing = 0
        private val watched = mutableListOf<Watch>()

        private inner class Watch(val real: Any) : TextWatcher, SpanWatcher {
            override fun beforeTextChanged(s: CharSequence, start: Int, count: Int, after: Int) = (real as TextWatcher).beforeTextChanged(s, start, count, after)
            override fun onTextChanged(s: CharSequence, start: Int, before: Int, count: Int) = (real as TextWatcher).onTextChanged(s, start, before, count)
            override fun afterTextChanged(s: Editable) = (real as TextWatcher).afterTextChanged(s)
            override fun onSpanAdded(text: Spannable, what: Any, start: Int, end: Int) = (real as SpanWatcher).onSpanAdded(text, what, start, end)
            override fun onSpanRemoved(text: Spannable, what: Any, start: Int, end: Int) = (real as SpanWatcher).onSpanRemoved(text, what, start, end)
            override fun onSpanChanged(text: Spannable, what: Any, wasFrom: Int, wasTo: Int, from: Int, to: Int) {
                if (writing == 0) (real as SpanWatcher).onSpanChanged(text, what, wasFrom, wasTo, from, to)
            }
        }

        private fun isLayouts(name: String) = name == "android.text.DynamicLayout\$ChangeWatcher"
        private fun own(what: Any?): Any? = if (what != null && isLayouts(what.javaClass.name)) watched.find { it.real === what } ?: what else what

        override fun replace(start: Int, end: Int, words: CharSequence, from: Int, to: Int): SpannableStringBuilder {
            writing++
            try { return super.replace(start, end, words, from, to) } finally { writing-- }
        }

        override fun setSpan(what: Any?, start: Int, end: Int, flags: Int) {
            if (what is TextWatcher && what is SpanWatcher && isLayouts(what.javaClass.name) && own(what) === what) watched += Watch(what)
            super.setSpan(own(what), start, end, flags)
        }

        override fun removeSpan(what: Any?) {
            super.removeSpan(own(what))
            watched.removeAll { it.real === what }
        }

        override fun getSpanStart(what: Any?) = super.getSpanStart(own(what))
        override fun getSpanEnd(what: Any?) = super.getSpanEnd(own(what))
        override fun getSpanFlags(what: Any?) = super.getSpanFlags(own(what))

        /** The layout looks for its own, to take away the one before it. */
        @Suppress("UNCHECKED_CAST")
        override fun <T : Any?> getSpans(start: Int, end: Int, kind: Class<T>?): Array<T> {
            if (kind == null || !isLayouts(kind.name)) return super.getSpans(start, end, kind)
            val found = super.getSpans(start, end, Watch::class.java)
            val real = java.lang.reflect.Array.newInstance(kind, found.size) as Array<T>
            for ((i, w) in found.withIndex()) real[i] = w.real as T
            return real
        }
    }

    private companion object {
        const val LONG = 20_000
        const val TOO_LONG = 200_000
        const val REST = 400L
    }
}
