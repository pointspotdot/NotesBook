// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.Instant
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

// The app's status file, next to its monthly files; its name comes from NotesBook.json (see PhoneLayout).
// Owned by the app (it rewrites it after every run); the PC's settings page reads it.
// The format is shared with the PC: see test/fixtures/phone-status.md in the repo.

/** A YAML string in double quotes (the result text may contain ':' and other characters). */
private fun quoted(s: String) = "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace(Regex("\\s+"), " ") + "\""

fun renderStatus(lastSync: Instant, result: String, version: String, background: Boolean, language: FileLanguage = FileLanguage.PT): String = listOf(
    "---",
    "${language.lastSync}: ${DateTimeFormatter.ISO_INSTANT.format(lastSync.truncatedTo(ChronoUnit.SECONDS))}",
    "${language.result}: ${quoted(result)}",
    "${language.appVersion}: $version",
    "${language.backgroundSync}: $background",
    "---",
    "# ${language.statusTitle}",
    "",
    "%% ${language.ownedComment} %%",
).joinToString("\n") + "\n"
