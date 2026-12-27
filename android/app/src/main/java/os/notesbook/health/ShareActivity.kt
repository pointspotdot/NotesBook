// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.widget.doAfterTextChanged
import os.notesbook.health.log.Capture
import os.notesbook.health.log.Captures
import os.notesbook.health.log.Recipes
import java.time.Instant
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Quick capture: what's shared to the app (a link, a text) or typed after the widget's ＋, as a small window with a
 * title and a text. Save adds it to the app's captures file in the vault (Captures.kt); the PC makes an inbox note of it
 * once the file reaches it. Nothing is fetched here: a link stays a link. With a recipes' section, a link can go there
 * instead, and the PC makes a recipe of it.
 */
class ShareActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val words = Words.of(Prefs(this).language)
        val vaultUri = Prefs(this).vaultUri
        if (vaultUri == null) {
            Toast.makeText(this, Prefs(this).say("Choose the vault in NotesBook first."), Toast.LENGTH_LONG).show()
            finish()
            return
        }
        val shared = if (intent?.action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty() else ""
        val subject = if (intent?.action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty() else ""

        val dp = { v: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt() }
        val title = EditText(this).apply {
            hint = words.captureName
            setText(subject)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            isSingleLine = true
        }
        val text = EditText(this).apply {
            hint = words.captureText
            setText(shared)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            minLines = 3
            maxLines = 8
            gravity = Gravity.TOP or Gravity.START
        }
        val save = Button(this).apply { this.text = words.captureSave }
        // A button for each recipes' section, while there is a link.
        val cook = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; visibility = View.GONE }
        fun showCook() { cook.visibility = if (cook.childCount > 0 && Recipes.address(text.text.toString()) != null) View.VISIBLE else View.GONE }
        text.doAfterTextChanged { showCook() }
        val cancel = Button(this).apply { this.text = words.cancel; setOnClickListener { finish() } }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(8))
            addView(TextView(this@ShareActivity).apply {
                this.text = words.captureTitle
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
                setPadding(0, 0, 0, dp(8))
            })
            addView(title, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(text, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(TextView(this@ShareActivity).apply {
                this.text = words.captureHint
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                alpha = 0.7f
                setPadding(0, dp(6), 0, dp(6))
            })
            addView(cook, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            addView(LinearLayout(this@ShareActivity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.END
                addView(cancel)
                addView(save)
            }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        })
        window.setLayout(MATCH_PARENT, WRAP_CONTENT)
        if (shared.isEmpty()) window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)

        fun keep(recipes: String?) {
            val t = title.text.toString().trim()
            val body = text.text.toString().trim()
            if (t.isEmpty() && body.isEmpty()) { finish(); return }
            val all = listOf(save) + (0 until cook.childCount).map(cook::getChildAt)
            all.forEach { it.isEnabled = false }
            val now = Instant.now()
            val capture = Capture(UUID.randomUUID().toString(), now.truncatedTo(java.time.temporal.ChronoUnit.SECONDS), t, body, recipes)
            thread {
                val problem = runCatching {
                    val vault = VaultWriter(this, vaultUri)
                    vault.writeCaptures(Captures.withNew(vault.readCaptures(), capture, now))
                }.exceptionOrNull()
                runOnUiThread {
                    val msg = if (problem == null) (if (recipes != null) words.recipe.sent else words.captureSaved) else "${words.notSaved}: ${problem.message}"
                    Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
                    if (problem == null) finish() else all.forEach { it.isEnabled = true }
                }
            }
        }
        save.setOnClickListener { keep(null) }
        thread {
            val sections = runCatching { DayVault(this, vaultUri).layout?.dividers.orEmpty().filter { it.kind == "recipes" && !it.archive } }.getOrDefault(emptyList())
            if (sections.isNotEmpty()) runOnUiThread {
                for (d in sections) cook.addView(Button(this).apply { this.text = words.recipe.keepIn("${d.icon} ${d.name}".trim()); setOnClickListener { keep(d.folder) } }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
                showCook()
            }
        }
    }

    companion object {
        /** The widget's ＋: the same window, empty. */
        const val ACTION_CAPTURE = "os.notesbook.health.CAPTURE"
    }
}
