// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.InsetDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.Space
import android.widget.TextView
import android.widget.Toast

// The pieces the notebook's pages are made of: its colours, its texts, its buttons and its windows. None knows what
// notebook it is in, nor what is on the page.

// --- Colours ------------------------------------------------------------------------------------------------------------

/** The dividers' colours, light and dark, in the PC's order (notebook.css). */
internal val COLOURS = listOf(
    0xB3C0D6L to 0x4C5A70L, 0xE79AB0L to 0x8A4159L, 0xC9A184L to 0x74513AL, 0xF0A870L to 0x8A5424L, 0x93BB94L to 0x47694AL,
    0xE6BD66L to 0x7D6127L, 0x7FBDB8L to 0x2F6A66L, 0xBDA3D1L to 0x68507DL, 0x87B0D0L to 0x3C6280L, 0xB5B98CL to 0x5B5F36L,
)
/** The one without a colour. */
internal val GREY = 0xB3ACA6L to 0x4F4A47L

internal val Context.night get() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
internal val Context.C get() = if (night) Palette.DARK else Palette.LIGHT

/** The notebook's own colours (notebook.css). */
internal fun Context.ink(light: Long, dark: Long) = (0xFF000000L or if (night) dark else light).toInt()
internal val Context.desk get() = ink(0x2C2C33, 0x131316)
internal val Context.paper get() = ink(0xFFFDF9, 0x26262C)
internal val Context.soft get() = ink(0x5F5A63, 0xB0AAAD)
internal val Context.line get() = ink(0xE4DCCB, 0x3D3D46)
internal val Context.edge get() = ink(0xA79D88, 0x74747F)
internal val Context.doneFill get() = ink(0xE8F1E7, 0x27382B)

// --- Sizes and shapes ---------------------------------------------------------------------------------------------------

internal fun Context.dp(v: Int) = (v * resources.displayMetrics.density).toInt()

/** As wide as the page, [top] below what comes before it. */
internal fun Context.column(top: Int = 0) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(top) }

internal fun Context.shape(fill: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
    setColor(fill)
    cornerRadius = dp(radius).toFloat()
    stroke?.let { setStroke(dp(1), it) }
}

/** A line of colour along the bottom. */
internal fun Context.under(colour: Int) = InsetDrawable(object : ColorDrawable(colour) {
    override fun setBounds(left: Int, top: Int, right: Int, bottom: Int) = super.setBounds(left, bottom - dp(3), right, bottom)
}, 0)

/** A line of colour down the left side. */
internal fun Context.stripe(colour: Int, width: Int) = InsetDrawable(object : ColorDrawable(colour) {
    override fun setBounds(left: Int, top: Int, right: Int, bottom: Int) = super.setBounds(left, top, left + dp(width), bottom)
}, 0)

/** An empty place in a row of cards. A plain View there would grow down to the foot of a page that fits on the screen, and push the rest out of it. */
internal fun Context.gap() = Space(this)

internal fun Context.dot(colour: Int) = View(this).apply { background = shape(colour, 5); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }

// --- Texts and buttons --------------------------------------------------------------------------------------------------

internal fun Context.text(s: String, size: Float, color: Int = C.text, face: Typeface? = null) = TextView(this).apply {
    text = s
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    setTextColor(color)
    face?.let { typeface = it }
}

internal fun View.taps(fill: Int, radius: Int, stroke: Int? = null, onTap: () -> Unit) {
    isClickable = true
    isFocusable = true
    background = context.run { RippleDrawable(ColorStateList.valueOf(C.ripple), shape(fill, radius, stroke), shape(Color.WHITE, radius)) }
    setOnClickListener { onTap() }
}

/** A round button at the top right. */
internal fun Context.barButton(icon: Int, description: String, onTap: () -> Unit) = ImageView(this).apply {
    setImageDrawable(context.getDrawable(icon)?.mutate()?.apply { setTint(0xFFECE6DA.toInt()) })
    scaleType = ImageView.ScaleType.CENTER
    contentDescription = description
    tooltipText = description
    // As wide as a finger, round and smaller to the eye.
    isClickable = true
    isFocusable = true
    background = RippleDrawable(ColorStateList.valueOf(C.ripple), null, InsetDrawable(shape(Color.WHITE, 20), dp(4)))
    setOnClickListener { onTap() }
}

/** The one button of a page that matters most. */
internal fun Context.filled(s: String, says: String = s, onTap: () -> Unit) = text(s, 16f, C.onAccent, Typeface.DEFAULT_BOLD).apply {
    gravity = Gravity.CENTER
    minHeight = dp(48)
    setPadding(dp(20), dp(8), dp(20), dp(8))
    contentDescription = says
    taps(C.accent, 24, onTap = onTap)
}

internal fun Context.pill(s: String, says: String, onTap: () -> Unit) = text(s, 15f).apply {
    gravity = Gravity.CENTER_VERTICAL
    minHeight = dp(44)
    setPadding(dp(14), dp(8), dp(14), dp(8))
    contentDescription = says
    taps(Color.TRANSPARENT, 22, edge, onTap)
}

internal fun Context.row(s: String, colour: Int = C.text, onTap: () -> Unit) = text(s, 16f, colour).apply {
    gravity = Gravity.CENTER_VERTICAL
    minHeight = dp(48)
    setPadding(dp(8), dp(8), dp(8), dp(8))
    taps(Color.TRANSPARENT, 8, onTap = onTap)
}

/** A row with what it is in small letters, above what it says. */
internal fun Context.noteRow(name: String, says: String, onTap: () -> Unit) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    minimumHeight = dp(48)
    setPadding(dp(8), dp(6), dp(8), dp(6))
    taps(Color.TRANSPARENT, 8, onTap = onTap)
    addView(text(name, 13f, soft))
    addView(text(says, 16f))
}

/** A piece of paper with a name, in its divider's colour. */
internal fun Context.paper(colour: Int, name: String, onTap: () -> Unit) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    minimumHeight = dp(64)
    setPadding(dp(16), dp(12), dp(14), dp(12))
    taps(Color.TRANSPARENT, 4, line, onTap)
    foreground = stripe(colour, 4)
    addView(text(name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
}

internal fun Context.choice(all: List<String>, picked: Int = 0) = RadioGroup(this).apply {
    for ((i, name) in all.withIndex()) addView(RadioButton(this@choice).apply { id = i + 1; text = name; minHeight = dp(44); textSize = 16f })
    check(picked + 1)
}

internal fun Context.field(): EditText = EditText(this).apply {
    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
    isSingleLine = true
}

// --- Windows ------------------------------------------------------------------------------------------------------------

internal fun Context.say(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

/** Shows a window in the notebook's colours. */
internal fun AlertDialog.asPaper() {
    window?.setBackgroundDrawable(context.run { InsetDrawable(shape(paper, 16), dp(20)) })
    show()
    for (b in listOf(AlertDialog.BUTTON_POSITIVE, AlertDialog.BUTTON_NEGATIVE, AlertDialog.BUTTON_NEUTRAL)) getButton(b)?.setTextColor(context.C.accent)
}

/** Its children in lines, each as wide as it needs. */
internal class Flow(context: Context, private val gap: Int) : ViewGroup(context) {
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

/** Something of the agenda: its hour, what it is, and what is said below it. */
internal fun Context.eventRow(time: String, title: String, below: String?, over: Boolean) = LinearLayout(this).apply {
    orientation = LinearLayout.HORIZONTAL
    addView(text(time.replace("–", "–\u200B"), 14f, soft).apply { setPadding(0, dp(1), 0, 0) }, LinearLayout.LayoutParams(dp(104), WRAP_CONTENT))
    addView(LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        addView(text(title, 16f, if (over) soft else C.text).apply { if (over) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
        below?.let { addView(text(it, 13f, soft)) }
    }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
}
