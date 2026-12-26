// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import kotlin.concurrent.thread

/**
 * The widget's settings, as a small window over the home screen: how see-through its background and its cards are.
 * The widget redraws as a slider moves, so the change shows behind the window. It opens from the widget's own settings
 * (a long press, on Android 12 and later) and from the app's Setup.
 */
class WidgetSettingsActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private val redraw = Runnable { thread { Widget.update(applicationContext) } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Opened as the widget's configuration: placing or keeping the widget never depends on this window.
        val widgetId = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        }

        val prefs = Prefs(this)
        val dp = { v: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt() }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(8))
        }
        content.addView(TextView(this).apply {
            text = "Widget"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setPadding(0, 0, 0, dp(4))
        })
        content.addView(slider(prefs.say("Background"), prefs.widgetBackgroundOpacity) { prefs.widgetBackgroundOpacity = it })
        content.addView(slider(prefs.say("Cards (when it's tall)"), prefs.widgetCardOpacity) { prefs.widgetCardOpacity = it })
        content.addView(TextView(this).apply {
            text = prefs.say("0% is fully see-through: only the text and the buttons show over the wallpaper.")
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            alpha = 0.7f
            setPadding(0, dp(10), 0, dp(6))
        })
        content.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END
            addView(Button(this@WidgetSettingsActivity).apply {
                text = prefs.say("Reset")
                setOnClickListener {
                    prefs.widgetBackgroundOpacity = 100
                    prefs.widgetCardOpacity = 100
                    later()
                    recreate()
                }
            })
            addView(Button(this@WidgetSettingsActivity).apply { text = prefs.say("Done"); setOnClickListener { finish() } })
        }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        setContentView(content)
        // At the top and without dimming the home screen, so the widget below shows each change as it's made.
        window.setLayout(MATCH_PARENT, WRAP_CONTENT)
        window.setGravity(Gravity.TOP)
        window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
    }

    /** A labelled slider, 0–100% in steps of 5, saved and shown on the widget as it moves. */
    private fun slider(label: String, value: Int, save: (Int) -> Unit): LinearLayout {
        val dp = { v: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt() }
        val title = TextView(this).apply {
            text = "$label: $value%"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(0, dp(12), 0, 0)
        }
        val bar = SeekBar(this).apply {
            max = 20
            progress = value / 5
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar, p: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    title.text = "$label: ${p * 5}%"
                    save(p * 5)
                    later()
                }
                override fun onStartTrackingTouch(s: SeekBar) = Unit
                override fun onStopTrackingTouch(s: SeekBar) = Unit
            })
        }
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(title)
            addView(bar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
    }

    /** Redraws the widget once the slider rests a moment: each redraw reads the vault. */
    private fun later() {
        handler.removeCallbacks(redraw)
        handler.postDelayed(redraw, 150)
    }

    override fun onDestroy() {
        if (isFinishing) { handler.removeCallbacks(redraw); thread { Widget.update(applicationContext) } }
        super.onDestroy()
    }
}
