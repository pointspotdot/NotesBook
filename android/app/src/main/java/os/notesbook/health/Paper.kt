// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.ScrollView
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/** Where a note is written: on ruled paper, as on the PC, with the text always on the lines. */
@SuppressLint("ViewConstructor", "AppCompatCustomView")
open class RuledText(context: Context, colour: Int) : EditText(context) {
    private val rule = Paint().apply { color = colour; strokeWidth = resources.displayMetrics.density }

    init {
        // An emoji's letters are taller: every line stays as high as the others.
        isFallbackLineSpacing = false
        includeFontPadding = false
    }

    override fun setTextSize(unit: Int, size: Float) {
        super.setTextSize(unit, size)
        lineHeight = (textSize * 1.75f).toInt()
    }

    override fun onDraw(canvas: Canvas) {
        val text = layout
        if (text != null && lineHeight > 0) {
            val below = scrollY + height
            // Under the letters, and on down the page after the last of them.
            val first = text.getLineForVertical((scrollY - totalPaddingTop).coerceAtLeast(0))
            var y = 0f
            for (i in first until text.lineCount) {
                y = totalPaddingTop + text.getLineBaseline(i) + textSize * 0.32f
                if (y > below) break
                canvas.drawLine(totalPaddingLeft.toFloat(), y, (width - totalPaddingRight).toFloat(), y, rule)
            }
            while (y <= below) {
                y += lineHeight
                canvas.drawLine(totalPaddingLeft.toFloat(), y, (width - totalPaddingRight).toFloat(), y, rule)
            }
        }
        super.onDraw(canvas)
    }
}

/** A page that does something when it's tapped twice, away from what has a tap of its own. [onTwice]: whether it did. */
@SuppressLint("ViewConstructor")
class TwiceTapped(context: Context, private val onTwice: () -> Boolean) : ScrollView(context) {
    private val taps = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDoubleTap(e: MotionEvent) = !hasOwn(this@TwiceTapped, e.rawX.toInt(), e.rawY.toInt()) && onTwice()
    })

    /** Whether something that is tapped by itself is at this place of the screen. */
    private fun hasOwn(v: View, x: Int, y: Int): Boolean {
        val at = Rect()
        if (v.visibility != View.VISIBLE || !v.getGlobalVisibleRect(at)) return false
        val on = IntArray(2).also(v::getLocationOnScreen)
        if (x !in on[0]..on[0] + v.width || y !in on[1]..on[1] + v.height) return false
        return v.hasOnClickListeners() || v is ViewGroup && (0 until v.childCount).any { hasOwn(v.getChildAt(it), x, y) }
    }

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (!taps.onTouchEvent(e)) return super.dispatchTouchEvent(e)
        // The words under it would be selected.
        val never = MotionEvent.obtain(e).apply { action = MotionEvent.ACTION_CANCEL }
        super.dispatchTouchEvent(never)
        never.recycle()
        return true
    }
}

/** A square for each day, a column for each week, from Monday; [levels]: how strong each day is, a colour each. */
@SuppressLint("ViewConstructor")
class DaySquares(
    context: Context, first: LocalDate, private val last: LocalDate, private val levels: Map<LocalDate, Int>, private val locale: Locale,
    private val colours: Map<Int, Int>, wordsColour: Int, private val onDay: (LocalDate) -> Unit,
) : View(context) {
    private val dense = resources.displayMetrics.density
    private val side = 15 * dense
    private val step = 18 * dense
    private val top = 20 * dense
    private val from = first.minusDays(first.dayOfWeek.value - 1L)
    private val weeks = (java.time.temporal.ChronoUnit.DAYS.between(from, last) / 7 + 1).toInt()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val words = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = wordsColour; textSize = 12 * dense }
    private val taps = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent) = true
        override fun onSingleTapUp(e: MotionEvent): Boolean {
            val row = ((e.y - top) / step).toInt()
            if (e.y >= top && row in 0..6) from.plusDays((e.x / step).toLong() * 7 + row).takeIf { it <= last }?.let(onDay)
            return true
        }
    })

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent) = taps.onTouchEvent(e)

    override fun onMeasure(w: Int, h: Int) = setMeasuredDimension((weeks * step).toInt(), (top + 7 * step).toInt())

    override fun onDraw(canvas: Canvas) {
        for (w in 0 until weeks) {
            val monday = from.plusWeeks(w.toLong())
            // The month's name over the week its first day is in, and the year in January.
            (0L..6L).map(monday::plusDays).find { it.dayOfMonth == 1 && it <= last }?.let { d ->
                canvas.drawText(d.month.getDisplayName(TextStyle.SHORT, locale).trimEnd('.') + if (d.monthValue == 1) " ${d.year}" else "", w * step, top - 7 * dense, words)
            }
            for (r in 0..6) {
                val day = monday.plusDays(r.toLong())
                if (day > last) break
                fill.color = colours.getValue(levels[day] ?: 0)
                val y = top + r * step
                canvas.drawRoundRect(w * step, y, w * step + side, y + side, 3 * dense, 3 * dense, fill)
            }
        }
    }
}
