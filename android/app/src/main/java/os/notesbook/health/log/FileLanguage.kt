// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

// The language the app writes its files in: NotesBook.json's "language" ("en" or "pt"; anything else, or none from an
// older service, is Portuguese, as every file was before). The PC reads both, so a month that mixes them is fine.
// The shared examples: test/fixtures/phone-log.md and phone-status.md (Portuguese), phone-log-en.md and phone-status-en.md.

enum class FileLanguage(
    val logTitle: String,
    val statusTitle: String,
    val ownedComment: String,
    val steps: String,
    val lastSync: String,
    val result: String,
    val appVersion: String,
    val backgroundSync: String,
) {
    PT(
        logTitle = "Treinos %04d-%02d (telemóvel)",
        statusTitle = "Estado da app (telemóvel)",
        ownedComment = "Escrito pela app NotesBook no telemóvel. Não editar: a app reescreve este ficheiro.",
        steps = "Passos",
        lastSync = "ultima_sincronizacao",
        result = "resultado",
        appVersion = "versao_app",
        backgroundSync = "sincronizacao_em_segundo_plano",
    ),
    EN(
        logTitle = "Workouts %04d-%02d (phone)",
        statusTitle = "Phone app status",
        ownedComment = "Written by the NotesBook phone app. Don't edit: the app rewrites this file.",
        steps = "Steps",
        lastSync = "last_sync",
        result = "result",
        appVersion = "app_version",
        backgroundSync = "background_sync",
    );

    companion object {
        fun of(code: String?): FileLanguage = if (code == "en") EN else PT
    }
}
