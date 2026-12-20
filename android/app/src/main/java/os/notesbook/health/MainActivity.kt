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

/** The app's only screen: the last sync, sync now, open Home in Obsidian, and the setup (vault folder, Health Connect). */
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
    private lateinit var noticeText: TextView
    private lateinit var syncButton: TextView
    private lateinit var vaultValue: TextView
    private lateinit var healthValue: TextView
    private lateinit var backgroundValue: TextView
    private lateinit var reminderSwitch: Switch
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
        setContentView(buildScreen())

        Sync.schedule(this)
        // Opened from Health Connect's permission screens: only the explanation is needed, no sync.
        if (savedInstanceState == null && intent?.action == Intent.ACTION_MAIN) syncNow()
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
        // The PC may have received the files meanwhile: then the reminder goes.
        val vaultUri = prefs.vaultUri ?: return
        lifecycleScope.launch(Dispatchers.IO) {
            runCatching { Reminder.clearIfReceived(this@MainActivity, prefs, VaultWriter(this@MainActivity, vaultUri)) }
            runCatching { PcAlerts.update(this@MainActivity, prefs, VaultWriter(this@MainActivity, vaultUri)) }
        }
    }

    // --- Views ---------------------------------------------------------------------------------------------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun buildScreen(): View {
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(24))
        }
        content.addView(header())
        content.addView(statusCard(), spaced(20))
        syncButton = button("Sync now", C.accent, C.onAccent) { syncNow() }
        content.addView(syncButton, spaced(16))
        content.addView(button("Open Home", C.secondaryFill, C.text, icon = getDrawable(R.drawable.ic_open_in_new)) { openHome() }, spaced(12))
        pcCard = pcAlertsCard()
        content.addView(pcCard, spaced(20))
        content.addView(infoCard(), spaced(20))
        content.addView(text("Setup", 17f, C.text, bold = true), spaced(28))
        content.addView(outlinedButton("Change vault folder") { pickFolder.launch(null) }, spaced(10))
        content.addView(outlinedButton("Health Connect permissions") { askHealthPermissions() }, spaced(10))
        content.addView(outlinedButton("Widget look") { startActivity(Intent(this, WidgetSettingsActivity::class.java)) }, spaced(10))
        content.addView(reminderRow(), spaced(16))
        content.addView(pcRow(), spaced(8))
        // What the app does: also the explanation Health Connect shows from its permission screens.
        content.addView(text(getString(R.string.about), 13f, C.muted), spaced(24))
        content.addView(text(getString(R.string.license, appVersion()), 12f, C.muted), spaced(8))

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
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(getString(R.string.app_name), 22f, C.text, bold = true))
            addView(text("Version ${appVersion()}", 14f, C.muted))
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(14) })
    }

    private fun statusCard() = card().apply {
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(sectionLabel("Last sync"), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            statusPill = pill()
            addView(statusPill)
        })
        whenText = text("", 20f, C.text, bold = true)
        addView(whenText, spaced(10))
        agoText = text("", 14f, C.muted)
        addView(agoText, spaced(2))
        resultText = text("", 15f, C.text).apply { setLineSpacing(0f, 1.15f) }
        addView(resultText, spaced(12))
        noticeText = text("", 14f, C.warn).apply { visibility = View.GONE }
        addView(noticeText, spaced(10))
    }

    private fun infoCard() = card().apply {
        setPadding(dp(16), dp(4), dp(16), dp(4))
        vaultValue = infoRow(this, "Vault folder", divider = true)
        healthValue = infoRow(this, "Health Connect", divider = true)
        backgroundValue = infoRow(this, "Background sync", divider = false)
    }

    private fun infoRow(parent: LinearLayout, label: String, divider: Boolean): TextView {
        val value = text("", 15f, C.text).apply { gravity = Gravity.END }
        parent.addView(LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(52)
            setPadding(0, dp(10), 0, dp(10))
            addView(text(label, 15f, C.muted), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            addView(value, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(16) })
        })
        if (divider) parent.addView(View(this).apply { setBackgroundColor(C.line) }, LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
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
            "After a background sync that changed them: a notification that opens Obsidian to send them.",
            prefs.remindAfterBackground && Reminder.canNotify(this),
        ) { setReminder(it) }
        reminderSwitch = switch
        return row
    }

    /** "Notifications from the PC" (on by default, once notifications are allowed). */
    private fun pcRow(): LinearLayout {
        val (row, switch) = switchRow(
            "Notifications from the PC",
            "When the PC says this phone's files haven't reached it, or that this week's review is ready.",
            prefs.notifyPc && Reminder.canNotify(this),
        ) { setPcNotifications(it) }
        pcSwitch = switch
        return row
    }

    /** What the PC says needs attention (from NotesBook.json): one line each, tapping opens it. Hidden when nothing. */
    private fun pcAlertsCard() = card().apply {
        addView(sectionLabel("From the PC"))
        pcList = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        addView(pcList, spaced(4))
        visibility = View.GONE
    }

    private fun showPcAlerts(items: List<os.notesbook.health.log.PcAlert>) {
        pcList.removeAllViews()
        for (item in items) {
            val color = when (item.level) { "red" -> C.err; "blue" -> C.info; else -> C.warn }
            pcList.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(48)
                isClickable = true
                isFocusable = true
                addView(View(this@MainActivity).apply { background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) } },
                    LinearLayout.LayoutParams(dp(10), dp(10)).apply { marginEnd = dp(10) })
                addView(text(item.text, 15f, C.text), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                setOnClickListener {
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
            })
        }
        pcCard.visibility = if (items.isEmpty()) View.GONE else View.VISIBLE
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
        resultText.text = ScreenText.resultLine(result)
        noticeText.text = notice?.let { "⚠ $it" }
        noticeText.visibility = if (notice == null) View.GONE else View.VISIBLE
        vaultValue.text = ScreenText.shortVaultPath(prefs.vaultUri?.lastPathSegment) ?: "Not chosen"
        prefs.vaultUri?.let { uri ->
            lifecycleScope.launch {
                val items = withContext(Dispatchers.IO) { runCatching { VaultWriter(this@MainActivity, uri).attention() }.getOrDefault(emptyList()) }
                showPcAlerts(items)
            }
        } ?: showPcAlerts(emptyList())

        lifecycleScope.launch {
            if (HealthConnectClient.getSdkStatus(this@MainActivity) == HealthConnectClient.SDK_AVAILABLE) {
                val client = HealthConnectClient.getOrCreate(this@MainActivity)
                val granted = client.permissionController.getGrantedPermissions()
                val reader = HealthReader(this@MainActivity, client)
                healthValue.text = if (granted.containsAll(HealthReader.permissionsFor(client, dataTypes()))) "Granted" else "Not granted"
                backgroundValue.text = when {
                    !reader.backgroundReadAvailable() -> "When the app opens"
                    HealthReader.BACKGROUND_PERMISSION in granted -> "Every 3 hours"
                    else -> "Needs permission"
                }
            } else {
                healthValue.text = "Not available"
                backgroundValue.text = "Off"
            }
        }
    }
}
