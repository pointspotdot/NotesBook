// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.annotation.SuppressLint
import android.content.res.ColorStateList
import android.graphics.Paint
import android.graphics.Typeface
import android.text.SpannableString
import android.text.Spanned
import android.text.TextPaint
import android.text.style.BackgroundColorSpan
import android.text.style.ClickableSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.ColorUtils
import os.notesbook.health.log.Look
import os.notesbook.health.log.Said

/** Words of a [note] with their bold, their links and the rest. */
internal fun Notebook.rich(note: String, s: Said): CharSequence = if (s.marks.isEmpty()) s.text else SpannableString(s.text).apply {
    for (m in s.marks) {
        fun put(span: Any) = setSpan(span, m.from, m.to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        when (m.look) {
            Look.BOLD -> put(StyleSpan(Typeface.BOLD))
            Look.ITALIC -> put(StyleSpan(Typeface.ITALIC))
            Look.STRIKE -> put(StrikethroughSpan())
            Look.HIGHLIGHT -> put(BackgroundColorSpan(context.ink(0xFBE7A1, 0x5C4B14)))
            Look.CODE -> { put(TypefaceSpan("monospace")); put(BackgroundColorSpan(ColorUtils.setAlphaComponent(context.soft, 40))) }
            Look.LINK -> put(object : ClickableSpan() {
                override fun onClick(widget: View) = follow(note, m.link)
                override fun updateDrawState(ds: TextPaint) { ds.color = context.C.accent; ds.isUnderlineText = true }
            })
        }
    }
}

/** Its links open with a tap; the rest of it is still held to select, or taps what it is in. */
@SuppressLint("ClickableViewAccessibility")
internal fun TextView.withLinks(): TextView = apply {
    if ((text as? Spanned)?.getSpans(0, text.length, ClickableSpan::class.java).isNullOrEmpty()) return@apply
    var down: ClickableSpan? = null
    fun at(e: MotionEvent): ClickableSpan? {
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
            MotionEvent.ACTION_DOWN -> { down = at(e); down != null }
            MotionEvent.ACTION_UP -> down?.let { if (at(e) === it) it.onClick(v); down = null; true } ?: false
            MotionEvent.ACTION_CANCEL -> { down = null; false }
            else -> down != null
        }
    }
}

/** A box to tick, its words, and what's said below them. */
internal fun Notebook.boxRow(title: String, below: String?, checked: Boolean, belowColour: Int, /** The title with its links. */ said: CharSequence = title, /** Its pencil, when it can be changed. */ onEdit: (() -> Unit)? = null, /** Null for one that can't be ticked yet. */ onTick: ((Boolean) -> Unit)?) = context.run {
    LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(if (below == null) 44 else 52)
        clipChildren = false
        val box = CheckBox(context).apply {
            isChecked = checked
            buttonTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(C.ok, edge))
            contentDescription = title
            isEnabled = onTick != null
            setOnCheckedChangeListener { _, on -> onTick?.invoke(on) }
        }
        addView(box, LinearLayout.LayoutParams(dp(48), dp(48)).apply { marginStart = -dp(10) })
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(text("", 16f, if (checked) soft else C.text).apply { text = said; if (checked) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG }.withLinks())
            below?.let { addView(text(it, 13f, belowColour)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        onEdit?.let { edit -> addView(barButton(R.drawable.ic_edit, words.taskPen.change(title), edit).apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48))) }
        if (onTick != null) setOnClickListener { box.isChecked = !box.isChecked }
    }
}
