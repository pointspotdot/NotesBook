// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration

/**
 * The app's icon has a light and a dark version, but the home screen keeps the one it first read, and reads it again
 * only when something of the app changes. So a part of the app that does nothing (IconNight, in the manifest) is on
 * in the dark mode and off in the light one. The app isn't told of the mode while closed: it looks when it's opened
 * and when it syncs.
 */
object LauncherIcon {
    fun follow(context: Context) {
        val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val state = if (night) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
        val part = ComponentName(context, "os.notesbook.health.IconNight")
        // Only the icon's look depends on it: never a reason for the app or its sync to fail.
        runCatching {
            val now = context.packageManager.getComponentEnabledSetting(part)
            if (now == state || (!night && now == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT)) return
            context.packageManager.setComponentEnabledSetting(part, state, PackageManager.DONT_KILL_APP)
        }
    }
}
