// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.text.Layout
import android.view.View
import android.view.ViewGroup
import android.widget.HorizontalScrollView
import android.widget.TextView
import kotlin.math.ceil
import os.notesbook.health.log.Tables

/** A note's table, as wide as the page when its words fit there; otherwise it slides sideways. [rows]: the headings first. */
@SuppressLint("ViewConstructor")
class TableView(context: Context, rows: List<List<TextView>>, rule: Int) : HorizontalScrollView(context) {
    private val cells = Cells(context, rows, rule)

    init {
        addView(cells, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
        // The edge fades where there is more to see.
        isHorizontalFadingEdgeEnabled = true
        setFadingEdgeLength((28 * resources.displayMetrics.density).toInt())
        overScrollMode = View.OVER_SCROLL_NEVER
        // Under its last line, before the words that follow.
        setPadding(0, 0, 0, (8 * resources.displayMetrics.density).toInt())
    }

    /** The page lets what is on it be drawn past its edge; a table that slides stays inside. */
    override fun draw(canvas: Canvas) {
        canvas.save()
        canvas.clipRect(scrollX, 0, scrollX + width, height)
        super.draw(canvas)
        canvas.restore()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        cells.room = MeasureSpec.getSize(widthMeasureSpec)
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private class Cells(context: Context, private val rows: List<List<TextView>>, rule: Int) : ViewGroup(context) {
        private val dense = resources.displayMetrics.density
        private val line = Paint().apply { color = rule; strokeWidth = dense }
        private var widths = emptyList<Int>()
        private var heights = emptyList<Int>()
        private val sizes: List<Pair<Int, Int>>
        var room = 0

        init {
            setWillNotDraw(false)
            for (r in rows) for (c in r) addView(c)
            fun wide(c: TextView, s: CharSequence) = ceil(Layout.getDesiredWidth(s, c.paint)).toInt() + 1 + c.paddingLeft + c.paddingRight
            sizes = rows[0].indices.map { n ->
                val column = rows.map { it[n] }
                column.maxOf { c -> longestWord(c.text).let { (a, b) -> wide(c, c.text.subSequence(a, b)) } } to column.maxOf { wide(it, it.text) }
            }
        }

        private fun longestWord(s: CharSequence): Pair<Int, Int> =
            Regex("\\S+").findAll(s).maxByOrNull { it.value.length }?.let { it.range.first to it.range.last + 1 } ?: (0 to 0)

        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            // A very long word, such as an address, breaks: it doesn't push the others off the page.
            val most = (200 * dense).toInt()
            widths = Tables.widths(sizes.map { minOf(it.first, most) }, sizes.map { it.second }, room, most)
            heights = rows.map { r ->
                r.forEachIndexed { n, c -> c.measure(MeasureSpec.makeMeasureSpec(widths[n], MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)) }
                r.maxOf { it.measuredHeight }
            }
            setMeasuredDimension(widths.sum(), heights.sum())
        }

        override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
            var y = 0
            for ((i, row) in rows.withIndex()) {
                var x = 0
                for ((n, c) in row.withIndex()) {
                    c.layout(x, y, x + widths[n], y + c.measuredHeight)
                    x += widths[n]
                }
                y += heights[i]
            }
        }

        override fun onDraw(canvas: Canvas) {
            var y = 0f
            for (h in heights) {
                y += h
                canvas.drawLine(0f, y - dense / 2, width.toFloat(), y - dense / 2, line)
            }
        }
    }
}
