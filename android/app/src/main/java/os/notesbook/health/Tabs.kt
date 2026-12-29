// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat

/** One of these shows at a time: their names on a line, the one it is underlined. They scroll sideways when they don't fit. */
internal fun Notebook.tabs(all: List<Pair<String?, String>>, now: String?, onPick: (String?) -> Unit) = context.run {
    val line = LinearLayout(this)
    var on: View? = null
    for ((key, name) in all) line.addView(text(name, 16f, if (key == now) C.text else soft, if (key == now) Typeface.DEFAULT_BOLD else Typeface.DEFAULT).apply {
        gravity = Gravity.CENTER
        minHeight = dp(48)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        taps(Color.TRANSPARENT, 4) { if (key != now) onPick(key) }
        isSelected = key == now
        if (key == now) { on = this; foreground = under(C.accent) }
        ViewCompat.setAccessibilityDelegate(this, object : AccessibilityDelegateCompat() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.roleDescription = words.tabs.tab
            }
        })
    })
    page.addView(HorizontalScrollView(this).apply {
        isHorizontalScrollBarEnabled = false
        addView(line)
        on?.let { chosen -> post { scrollTo((chosen.left - (width - chosen.width) / 2).coerceAtLeast(0), 0) } }
    }, column(12))
}
