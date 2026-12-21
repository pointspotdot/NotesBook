// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import os.notesbook.health.log.DataType
import java.time.Instant
import java.time.ZoneId

/**
 * The app, in two screens. The main one is for every day: the last sync, Sync now, Open Home and what needs attention
 * on the PC. Its gear opens Settings: the connection's state, the setup (vault folder, Health Connect, the widget), the
 * notifications and what the app does. Back (the arrow or Android's) returns to the main screen.
 */
class MainActivity : ComponentActivity() {

    /** The settings page's colours, light or dark as the phone is. */
    private val C by lazy {
        val night = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        if (night) Palette.DARK else Palette.LIGHT
    }

    private val prefs by lazy { Prefs(this) }
    private var syncing = false
    /** A message from the last action (a vault folder that doesn't check out), shown in the status card. */
    private var notice: String? = null

    private lateinit var statusPill: TextView
    private lateinit var whenText: TextView
    private lateinit var agoText: TextView
    private lateinit var resultText: TextView
    /** Whether the data is on the PC: the widget's line, with its colour bar. */
    private lateinit var pathText: TextView
    private lateinit var pathBar: View
    private lateinit var tilesBox: LinearLayout
    private lateinit var widgetValue: TextView
    /** The notice, on both screens: the action that raised it may be on either. */
    private val noticeTexts = mutableListOf<TextView>()
    /** On the main screen, when the vault folder or Health Connect still needs setting up: it opens Settings. */
    private lateinit var setupHint: TextView
    private lateinit var syncButton: TextView
    private lateinit var mainScreen: View
    private lateinit var settingsScreen: View
    private var inSettings = false

    /** Android's back, while Settings shows: to the main screen rather than out of the app. */
    private val backToMain = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = showSettings(false)
    }
    private lateinit var vaultValue: TextView
    private lateinit var healthValue: TextView
    private lateinit var backgroundValue: TextView
    /** The Health Connect access card's rows, redone on each refresh. */
    private lateinit var accessList: LinearLayout
    private lateinit var accessButton: TextView
    private lateinit var reminderSwitch: Switch
    /** The reminder's row and the line under it: hidden when the vault's sync sends the files by itself. */
    private val reminderViews = mutableListOf<View>()
    private lateinit var pcSwitch: Switch
    private lateinit var pcCard: LinearLayout
    private lateinit var pcList: LinearLayout

    private val pickFolder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri: Uri? ->
        if (uri == null) return@registerForActivityResult
        contentResolver.takePersistableUriPermission(
            uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
        )
        val problem = VaultWriter(this, uri).checkVault()
        if (problem == null) prefs.vaultUri = uri
        notice = problem
        refreshStatus()
    }

    private val requestHealth = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        refreshStatus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT), SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        mainScreen = scrolling(buildMain())
        settingsScreen = scrolling(buildSettings())
        onBackPressedDispatcher.addCallback(this, backToMain)
        showSettings(savedInstanceState?.getBoolean(STATE_SETTINGS) == true)

        Sync.schedule(this)
        // Opened from Health Connect's permission screens: only the explanation is needed, no sync.
        if (savedInstanceState == null && intent?.action == Intent.ACTION_MAIN) syncNow()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_SETTINGS, inSettings)
    }

    private fun showSettings(on: Boolean) {
        inSettings = on
        backToMain.isEnabled = on
        setContentView(if (on) settingsScreen else mainScreen)
        ViewCompat.requestApplyInsets(if (on) settingsScreen else mainScreen)
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
        // The PC may have received the files meanwhile: then the reminder goes.
        val vaultUri = prefs.vaultUri ?: return
        lifecycleScope.launch(Dispatchers.IO) {
            runCatching { Reminder.clearIfReceived(this@MainActivity, prefs, VaultWriter(this@MainActivity, vaultUri)) }
            runCatching { PcAlerts.update(this@MainActivity, prefs, VaultWriter(this@MainActivity, vaultUri)) }
            // With Syncthing the files go by themselves: no reminder to offer.
            val byItself = runCatching { VaultWriter(this@MainActivity, vaultUri).syncsByItself() }.getOrDefault(false)
            withContext(Dispatchers.Main) { reminderViews.forEach { it.visibility = if (byItself) View.GONE else View.VISIBLE } }
        }
    }

    // --- Views ---------------------------------------------------------------------------------------------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun page() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(24))
    }

    /** The main screen: what's used every day. */
    private fun buildMain(): View {
        val content = page()
        content.addView(header())
        content.addView(statusCard(), spaced(20))
        setupHint = text("", 14f, C.warn).apply {
            setPadding(0, dp(6), 0, dp(6))
            isClickable = true
            isFocusable = true
            setOnClickListener { showSettings(true) }
            visibility = View.GONE
        }
        content.addView(setupHint, spaced(10))
        syncButton = button("Sync now", C.accent, C.onAccent) { syncNow() }
        content.addView(syncButton, spaced(16))
        content.addView(button("Open Home", C.secondaryFill, C.text, icon = getDrawable(R.drawable.ic_open_in_new)) { openHome() }, spaced(12))
        content.addView(heading("From the PC"), spaced(28))
        pcCard = pcAlertsCard()
        content.addView(pcCard, spaced(10))
        return content
    }

    /** Settings: the connection, the setup, the notifications and what the app does. */
    private fun buildSettings(): View {
        val content = page()
        content.addView(settingsHeader())
        content.addView(notice(), spaced(12))
        content.addView(heading("Connection"), spaced(20))
        content.addView(infoCard(), spaced(10))
        content.addView(heading("Health Connect access"), spaced(28))
        content.addView(text("What the habits and the cycle on the PC read. Change them in Health Connect.", 13f, C.muted), spaced(6))
        content.addView(accessCard(), spaced(10))
        content.addView(heading("Widget"), spaced(28))
        content.addView(card().apply {
            setPadding(dp(16), dp(4), dp(8), dp(4))
            widgetValue = infoRow(this, "Widget look", divider = false) { startActivity(Intent(this@MainActivity, WidgetSettingsActivity::class.java)) }
        }, spaced(10))
        content.addView(heading("Notifications"), spaced(28))
        content.addView(card().apply {
            setPadding(dp(16), dp(6), dp(16), dp(6))
            val line = View(this@MainActivity).apply { setBackgroundColor(C.line) }
            reminderViews += reminderRow()
            reminderViews += line
            addView(reminderViews[0])
            addView(line, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)).apply { setMargins(0, dp(6), 0, dp(6)) })
            addView(pcRow())
        }, spaced(10))
        content.addView(heading("About"), spaced(28))
        // What the app does: also the explanation Health Connect shows from its permission screens.
        content.addView(text(getString(R.string.about), 13f, C.muted), spaced(8))
        content.addView(text(getString(R.string.license, appVersion()), 12f, C.muted), spaced(8))
        return content
    }

    private fun heading(s: String) = text(s, 17f, C.text, bold = true)

    private fun notice() = text("", 14f, C.warn).apply { visibility = View.GONE }.also { noticeTexts += it }

    private fun scrolling(content: View): View {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(C.background)
            isFillViewport = true
            addView(content, MATCH_PARENT, WRAP_CONTENT)
        }
        // Edge to edge: keep everything clear of the status bar, navigation bar and camera cutout.
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        return scroll
    }

    private fun spaced(top: Int) = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(top) }

    private fun text(s: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        text = s
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    /** A card's title, as on the settings page's cards. */
    private fun sectionLabel(s: String) = text(s, 15f, C.text, bold = true)

    /** A pill: a short state in its colour, in a rounded outline (the settings page's .pill). */
    private fun pill() = text("", 12f, C.muted).apply { setPadding(dp(8), dp(1), dp(8), dp(2)) }

    private fun setPill(pill: TextView, label: String, color: Int) {
        pill.text = label
        pill.setTextColor(color)
        pill.background = rounded(color = Color.TRANSPARENT, radius = 10, stroke = color)
    }

    private fun rounded(color: Int, radius: Int = 8, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        stroke?.let { setStroke(dp(1), it) }
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(C.card, 8, C.line)
        setPadding(dp(16), dp(14), dp(16), dp(14))
    }

    private fun header() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(ImageView(this@MainActivity).apply {
            setImageResource(R.drawable.ic_logo)
            contentDescription = null
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
        addView(text(getString(R.string.app_name), 22f, C.text, bold = true),
            LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(14) })
        addView(iconButton(R.drawable.ic_settings, "Settings") { showSettings(true) })
    }

    /** Settings' header: back to the main screen, and the title. */
    private fun settingsHeader() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(iconButton(R.drawable.ic_arrow_back, "Back") { showSettings(false) })
        addView(text("Settings", 22f, C.text, bold = true), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
    }

    /** A 48 dp round icon button, tinted in the text colour. */
    private fun iconButton(icon: Int, description: String, onClick: () -> Unit) = ImageView(this).apply {
        setImageDrawable(getDrawable(icon)?.mutate()?.apply { setTint(C.text) })
        contentDescription = description
        scaleType = ImageView.ScaleType.CENTER
        isClickable = true
        isFocusable = true
        background = RippleDrawable(ColorStateList.valueOf(C.ripple), null, GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Color.WHITE) })
        setOnClickListener { onClick() }
        layoutParams = LinearLayout.LayoutParams(dp(48), dp(48))
    }

    /**
     * The last sync, as the widget shows it: the pill; when; whether the data is on the PC, as one of the widget's
     * cards with its colour bar; then the numbers read, as tiles, and what changed.
     */
    private fun statusCard() = card().apply {
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(sectionLabel("Last sync"), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            statusPill = pill()
            addView(statusPill)
        })
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.BOTTOM
            whenText = text("", 20f, C.text, bold = true)
            addView(whenText)
            agoText = text("", 14f, C.muted)
            addView(agoText, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10); bottomMargin = dp(2) })
        }, spaced(8))
        val (row, label, bar) = barRow()
        pathText = label
        pathBar = bar
        addView(row, spaced(14))
        tilesBox = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        addView(tilesBox, spaced(8))
        resultText = text("", 14f, C.muted).apply { setLineSpacing(0f, 1.15f) }
        addView(resultText, spaced(10))
        addView(notice(), spaced(10))
    }

    /** One of the widget's cards: a rounded row in the line colour, its text, and a bar in its colour on the right. */
    private fun barRow(): Triple<LinearLayout, TextView, View> {
        val label = text("", 15f, C.text)
        val bar = View(this)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            setPadding(dp(14), dp(10), dp(12), dp(10))
            background = rounded(C.line, 12)
            addView(label, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(bar, LinearLayout.LayoutParams(dp(4), dp(24)).apply { marginStart = dp(12) })
        }
        return Triple(row, label, bar)
    }

    private fun setBar(bar: View, colour: String) {
        bar.background = rounded(levelColour(colour), 2)
    }

    /** The widget's colour names, in this screen's palette. */
    private fun levelColour(colour: String) = when (colour) {
        "green" -> C.ok
        "red" -> C.err
        "blue" -> C.info
        "grey" -> C.muted
        else -> C.warn
    }

    /** The numbers of the last sync, three tiles to a row. */
    private fun showTiles(tiles: List<ScreenText.Tile>) {
        tilesBox.removeAllViews()
        for ((i, chunk) in tiles.chunked(3).withIndex()) {
            tilesBox.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                for ((j, tile) in chunk.withIndex()) {
                    addView(LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(dp(12), dp(10), dp(12), dp(10))
                        background = rounded(C.line, 12)
                        addView(text(tile.value, 22f, C.text, bold = true))
                        addView(text(tile.label, 12f, C.muted).apply { maxLines = 2 })
                    }, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (j > 0) marginStart = dp(8) })
                }
                // A short last row keeps the tiles the same width.
                repeat(3 - chunk.size) { addView(View(this@MainActivity), LinearLayout.LayoutParams(0, 0, 1f).apply { marginStart = dp(8) }) }
            }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { if (i > 0) topMargin = dp(8) })
        }
        tilesBox.visibility = if (tiles.isEmpty()) View.GONE else View.VISIBLE
    }

    /** The connection: each row opens what changes it. */
    private fun infoCard() = card().apply {
        setPadding(dp(16), dp(4), dp(8), dp(4))
        vaultValue = infoRow(this, "Vault folder", divider = true) { pickFolder.launch(null) }
        healthValue = infoRow(this, "Health Connect", divider = true) { askHealthPermissions() }
        backgroundValue = infoRow(this, "Background sync", divider = false)
    }

    /** Each access the app needs, given or not, and a button to ask for the missing ones. */
    private fun accessCard() = card().apply {
        setPadding(dp(16), dp(4), dp(16), dp(12))
        accessList = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        addView(accessList)
        accessButton = button("Allow the missing ones", C.accent, C.onAccent) { askHealthPermissions() }
        addView(accessButton, spaced(8))
        addView(outlinedButton("Open Health Connect") { openHealthConnect() }, spaced(8))
    }

    private fun showAccess(rows: List<ScreenText.Access>) {
        accessList.removeAllViews()
        for ((i, row) in rows.withIndex()) {
            val value = infoRow(accessList, row.label, divider = i < rows.size - 1)
            value.text = row.state.text
            value.setTextColor(when (row.state) {
                ScreenText.AccessState.ALLOWED -> C.ok
                ScreenText.AccessState.MISSING -> C.err
                ScreenText.AccessState.UNAVAILABLE -> C.muted
            })
        }
        accessButton.visibility = if (rows.any { it.state == ScreenText.AccessState.MISSING }) View.VISIBLE else View.GONE
    }

    private fun openHealthConnect() {
        runCatching { startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)) }
            .onFailure { notice = "Health Connect is not available on this phone."; refreshStatus() }
    }

    /** A settings row: the label, its value on one line, and an arrow when tapping it opens something. */
    private fun infoRow(parent: LinearLayout, label: String, divider: Boolean, onClick: (() -> Unit)? = null): TextView {
        val value = text("", 15f, C.text).apply {
            gravity = Gravity.END
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.MIDDLE
        }
        parent.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            setPadding(0, dp(10), if (onClick == null) dp(8) else 0, dp(10))
            addView(text(label, 15f, C.muted), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            addView(value, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(16) })
            if (onClick != null) {
                addView(ImageView(this@MainActivity).apply {
                    setImageDrawable(getDrawable(R.drawable.ic_chevron_right)?.mutate()?.apply { setTint(C.muted) })
                    contentDescription = null
                }, LinearLayout.LayoutParams(dp(24), dp(24)).apply { marginStart = dp(4) })
                isClickable = true
                isFocusable = true
                background = RippleDrawable(ColorStateList.valueOf(C.ripple), null, rounded(Color.WHITE, 6))
                setOnClickListener { onClick() }
            }
        })
        if (divider) parent.addView(View(this).apply { setBackgroundColor(C.line) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)).apply { marginEnd = dp(8) })
        return value
    }

    /** A setting with a switch: a label, what it does, and the switch. */
    private fun switchRow(title: String, detail: String, checked: Boolean, onChange: (Boolean) -> Unit): Pair<LinearLayout, Switch> {
        val switch = Switch(this).apply {
            isChecked = checked
            contentDescription = title
            val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
            thumbTintList = ColorStateList(states, intArrayOf(C.accent, C.muted))
            trackTintList = ColorStateList(states, intArrayOf(C.accent, C.line))
            setOnCheckedChangeListener { _, on -> onChange(on) }
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(title, 15f, C.text))
                addView(text(detail, 13f, C.muted), spaced(2))
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(switch, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(12) })
        }
        return row to switch
    }

    /** "Remind me to send files to the PC" (off by default). */
    private fun reminderRow(): LinearLayout {
        val (row, switch) = switchRow(
            "Remind me to send files to the PC",
            "After a background sync that changed them: a notification that opens Obsidian to send them. Not while the widget is on the home screen: its status line says it.",
            prefs.remindAfterBackground && Reminder.canNotify(this),
        ) { setReminder(it) }
        reminderSwitch = switch
        return row
    }

    /** "Notifications from the PC" (on by default, once notifications are allowed). */
    private fun pcRow(): LinearLayout {
        val (row, switch) = switchRow(
            "Notifications from the PC",
            "When this week's review is ready, or the PC says this phone's files haven't reached it (that one not while the widget is on the home screen: its status line says it).",
            prefs.notifyPc && Reminder.canNotify(this),
        ) { setPcNotifications(it) }
        pcSwitch = switch
        return row
    }

    /** What the PC says needs attention (from NotesBook.json), as the widget's cards: tapping one opens it. */
    private fun pcAlertsCard() = card().apply {
        setPadding(dp(10), dp(10), dp(10), dp(10))
        pcList = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        addView(pcList)
    }

    /** The PC's items, as on the widget: without the phone's files being late, which the status card already says. */
    private fun showPcAlerts(all: List<os.notesbook.health.log.PcAlert>) {
        val items = WidgetText.items(all)
        pcList.removeAllViews()
        if (items.isEmpty()) {
            val (row, label, bar) = barRow()
            label.text = getString(R.string.widget_nothing)
            label.setTextColor(C.muted)
            bar.visibility = View.GONE
            pcList.addView(row)
        }
        for ((i, item) in items.withIndex()) {
            val (row, label, bar) = barRow()
            label.text = item.text
            setBar(bar, item.level)
            row.isClickable = true
            row.isFocusable = true
            row.background = RippleDrawable(ColorStateList.valueOf(C.ripple), rounded(C.line, 12), rounded(Color.WHITE, 12))
            row.setOnClickListener {
                val link = PcAlerts.link(this@MainActivity, prefs, item)
                if (link == null) {
                    // A new version waiting in the APK folder: the text says where.
                    Toast.makeText(this@MainActivity, item.text, Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
                } catch (e: ActivityNotFoundException) {
                    Toast.makeText(this@MainActivity, "Obsidian isn't installed on this phone.", Toast.LENGTH_LONG).show()
                }
            }
            pcList.addView(row, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { if (i > 0) topMargin = dp(8) })
        }
    }

    /** A full-width button: at least 48 dp tall, with a ripple. */
    private fun button(label: String, fill: Int, textColor: Int, stroke: Int? = null, icon: Drawable? = null, onClick: () -> Unit) =
        TextView(this).apply {
            text = label
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            setTextColor(textColor)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            minHeight = dp(52)
            setPadding(dp(16), dp(12), dp(16), dp(12))
            isClickable = true
            isFocusable = true
            background = RippleDrawable(ColorStateList.valueOf(C.ripple), rounded(fill, 6, stroke), rounded(Color.WHITE, 6))
            icon?.let {
                it.setTint(textColor)
                setCompoundDrawablesRelativeWithIntrinsicBounds(null, null, it, null)
                compoundDrawablePadding = dp(8)
            }
            setOnClickListener { onClick() }
        }

    private fun outlinedButton(label: String, onClick: () -> Unit) =
        button(label, C.background, C.text, stroke = C.line, onClick = onClick).apply { typeface = Typeface.DEFAULT }

    // --- Actions -------------------------------------------------------------------------------------------

    private fun appVersion(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: "?"

    /**
     * Opens the vault's Home note in Obsidian (named in NotesBook.json, set under Vault structure on the PC).
     * Without one, it opens the vault, and says why. With the Advanced URI plugin, Obsidian also runs the vault
     * sync's command (NotesBook.json), so the files this app wrote reach the PC; without it, a hint says so, once.
     */
    private fun openHome() {
        val vaultUri = prefs.vaultUri
        val home = if (vaultUri == null) null else runCatching { VaultWriter(this, vaultUri).homeNote() }.getOrNull()
        val (link, _, needsAdvancedUri) = Reminder.obsidianLink(this, prefs)
        if (vaultUri != null && home == null) {
            Toast.makeText(this, "No Home note found in the vault: opening the vault.", Toast.LENGTH_SHORT).show()
        }
        if (vaultUri != null && needsAdvancedUri && !prefs.advancedUriHintShown) {
            prefs.advancedUriHintShown = true
            Toast.makeText(this, "Tip: install the Advanced URI plugin in Obsidian on this phone, so Open Home also sends this app's files to the PC.", Toast.LENGTH_LONG).show()
        }
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
            Reminder.cancel(this, prefs) // Obsidian is opening: the reminder has done its job
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Obsidian isn't installed on this phone.", Toast.LENGTH_LONG).show()
        }
    }

    /** The reminder switch: turning it on asks for notifications first (Android 13 and later). */
    private fun setReminder(on: Boolean) {
        if (!on) {
            prefs.remindAfterBackground = false
            Reminder.cancel(this, prefs)
            return
        }
        if (Reminder.canNotify(this)) {
            prefs.remindAfterBackground = true
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    /** The PC notifications switch: turning it on asks for notifications first (Android 13 and later). */
    private fun setPcNotifications(on: Boolean) {
        if (!on || Reminder.canNotify(this)) {
            prefs.notifyPc = on
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPcNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private val requestPcNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        prefs.notifyPc = granted
        pcSwitch.isChecked = granted
        if (!granted) {
            notice = "Notifications are off for NotesBook: allow them in Android's settings to get them."
            refreshStatus()
        }
    }

    private val requestNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        prefs.remindAfterBackground = granted
        reminderSwitch.isChecked = granted
        if (!granted) {
            notice = "Notifications are off for NotesBook: allow them in Android's settings to get the reminder."
            refreshStatus()
        }
    }

    private fun askHealthPermissions() {
        if (HealthConnectClient.getSdkStatus(this) != HealthConnectClient.SDK_AVAILABLE) {
            notice = "Health Connect is not available on this phone."
            refreshStatus()
            return
        }
        val client = HealthConnectClient.getOrCreate(this)
        val reader = HealthReader(this, client)
        lifecycleScope.launch {
            // Only the data the habits on the PC use.
            val permissions = HealthReader.permissionsFor(client, dataTypes()) +
                if (reader.backgroundReadAvailable()) setOf(HealthReader.BACKGROUND_PERMISSION) else emptySet()
            requestHealth.launch(permissions)
        }
    }

    /** The Health Connect data the habits use, from NotesBook.json in the vault (steps and exercise without one). */
    private suspend fun dataTypes(): List<DataType> {
        val uri = prefs.vaultUri ?: return DataType.LOG
        return withContext(Dispatchers.IO) { runCatching { VaultWriter(this@MainActivity, uri).dataTypes() }.getOrDefault(DataType.LOG) }
    }

    private fun syncNow() {
        if (syncing) return
        syncing = true
        notice = null
        syncButton.text = "Syncing…"
        syncButton.isEnabled = false
        syncButton.alpha = 0.7f
        lifecycleScope.launch {
            try {
                Sync.run(this@MainActivity)
            } finally {
                syncing = false
                syncButton.text = "Sync now"
                syncButton.isEnabled = true
                syncButton.alpha = 1f
                refreshStatus()
            }
        }
    }

    private fun refreshStatus() {
        val now = Instant.now()
        val lastRun = prefs.lastRun?.let { runCatching { Instant.parse(it) }.getOrNull() }
        val result = prefs.lastResult
        val level = ScreenText.level(result, lastRun, now)
        setPill(statusPill, ScreenText.pillText(level, lastRun), when (level) {
            SyncLevel.OK -> C.ok
            SyncLevel.WARNING -> C.warn
            SyncLevel.ERROR -> C.err
        })
        whenText.text = ScreenText.localTime(lastRun, now, ZoneId.systemDefault())
        agoText.text = ScreenText.relative(lastRun, now)
        agoText.visibility = if (lastRun == null) View.GONE else View.VISIBLE
        // The numbers as tiles, with what changed below; the whole line when there are none (before a sync with
        // this version) or the sync failed.
        val tiles = if (level == SyncLevel.ERROR) emptyList() else ScreenText.decodeTiles(prefs.lastTiles)
        val changes = ScreenText.changes(result)
        showTiles(if (changes == null) emptyList() else tiles)
        resultText.text = if (tiles.isNotEmpty() && changes != null) changes else ScreenText.resultLine(result)
        for (t in noticeTexts) {
            t.text = notice?.let { "⚠ $it" }
            t.visibility = if (notice == null) View.GONE else View.VISIBLE
        }
        vaultValue.text = ScreenText.vaultName(prefs.vaultUri?.lastPathSegment) ?: "Not chosen"
        widgetValue.text = "Background ${prefs.widgetBackgroundOpacity}% · cards ${prefs.widgetCardOpacity}%"

        // From the vault (off the main thread): whether the PC has the data, and what needs attention there.
        val vaultUri = prefs.vaultUri
        lifecycleScope.launch {
            val (received, items) = withContext(Dispatchers.IO) {
                val vault = vaultUri?.let { runCatching { VaultWriter(this@MainActivity, it) }.getOrNull() }
                val received = vault?.let { runCatching { it.receivedSync() }.getOrNull() }
                received to (vault?.let { runCatching { it.attention() }.getOrNull() }.orEmpty())
            }
            val path = WidgetText.path(received, lastRun, Widget.unsentSince(prefs, received, lastRun), now, openHome = "Open Home", syncNow = "Sync now")
            pathText.text = path.text
            setBar(pathBar, path.colour)
            showPcAlerts(items)
        }

        lifecycleScope.launch {
            var healthOk = false
            if (HealthConnectClient.getSdkStatus(this@MainActivity) == HealthConnectClient.SDK_AVAILABLE) {
                val client = HealthConnectClient.getOrCreate(this@MainActivity)
                val granted = client.permissionController.getGrantedPermissions()
                val reader = HealthReader(this@MainActivity, client)
                val types = dataTypes()
                healthOk = granted.containsAll(HealthReader.permissionsFor(client, types))
                showAccess(ScreenText.accessList(
                    types,
                    allowed = types.filter { HealthReader.permissionFor(it) in granted }.toSet(),
                    unavailable = types.filter { !HealthReader.has(client, it) }.toSet(),
                    background = if (reader.backgroundReadAvailable()) HealthReader.BACKGROUND_PERMISSION in granted else null,
                ))
                healthValue.text = if (healthOk) "Granted" else "Not granted"
                backgroundValue.text = when {
                    !reader.backgroundReadAvailable() -> "When the app opens"
                    HealthReader.BACKGROUND_PERMISSION in granted -> "Every 3 hours"
                    else -> "Needs permission"
                }
            } else {
                healthValue.text = "Not available"
                showAccess(emptyList())
                backgroundValue.text = "Off"
            }
            val hint = ScreenText.setupHint(prefs.vaultUri != null, healthOk)
            setupHint.text = hint?.let { "⚠ $it" }
            setupHint.visibility = if (hint == null) View.GONE else View.VISIBLE
        }
    }

    private companion object {
        const val STATE_SETTINGS = "settings"
    }
}
