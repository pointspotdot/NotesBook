// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.net.Uri
import android.os.Bundle
import androidx.activity.result.ActivityResultCaller
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import os.notesbook.health.log.Attached
import os.notesbook.health.log.Refused

/** Where a photo or a file goes: a project's Photos, the end of a note, or where it's being written. */
internal enum class Goes { PHOTOS, END, TEXT }

/**
 * Photos and files put in notes. [caller]: who the phone's camera, gallery and files answer to; [writing], [pen]: the
 * page a note is written in, and its text; [readAgain]: the note on the screen has something new.
 */
internal class Attachments(
    notebook: Notebook, caller: ActivityResultCaller, private val writing: () -> WritingPage, private val pen: () -> PenText, private val readAgain: suspend () -> Unit,
) : NotebookPage(notebook) {
    /** The note a photo or a file is being chosen for, and where in it: the camera may close this app meanwhile. */
    var noteFor: String? = null
        private set
    private var goesTo = Goes.END

    private val camera = caller.registerForActivityResult(ActivityResultContracts.TakePicture()) { took -> if (took) keep(cameraUri(), photo = true) else cameraFile().delete() }
    private val gallery = caller.registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let { photo -> keep(photo, photo = true) } }
    private val anyFile = caller.registerForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let { file -> keep(file, photo = false) } }

    // The phone's own camera and gallery give the photo: this app asks for access to neither.
    private fun cameraFile() = File(cacheDir, "photos").apply { mkdirs() }.resolve("photo.jpg")
    private fun cameraUri(): Uri = FileProvider.getUriForFile(this, "$packageName.photos", cameraFile())

    fun saveTo(state: Bundle) = state.putStringArray(STATE, arrayOf(noteFor, goesTo.name, "${writing().at}"))

    fun restore(state: Bundle) {
        state.getStringArray(STATE)?.let { noteFor = it[0]; goesTo = Goes.valueOf(it[1] ?: "END"); writing().at = it[2]?.toInt() ?: -1 }
    }

    /** Asks for a photo or a file for the [note], where there is more than one way to give it. */
    fun ask(note: String, goes: Goes, photo: Boolean = true, file: Boolean = true) {
        val what = listOfNotNull(
            if (photo) words.takePhoto to { camera.launch(cameraUri()) } else null,
            if (photo) words.choosePhoto to { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } else null,
            if (file) words.files.chooseFile to { anyFile.launch(arrayOf("*/*")) } else null,
        )
        fun go(i: Int) {
            noteFor = note
            goesTo = goes
            writing().at = if (goes == Goes.TEXT) pen().selectionEnd else -1
            try { what[i].second() } catch (e: ActivityNotFoundException) { say(if (photo && i == 0) words.noCamera else words.files.noApp) }
        }
        if (what.size == 1) return go(0)
        AlertDialog.Builder(this).setTitle(note.substringAfterLast('/').dropLast(3)).setItems(what.map { it.first }.toTypedArray()) { _, i -> go(i) }.setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** The note on the screen while it's written, also while it's still being read again after the camera. */
    fun noteBeingWritten() = place.note?.takeIf { place.writing }

    private fun keep(from: Uri, photo: Boolean) {
        val note = noteFor ?: return
        val uri = prefs.vaultUri ?: return
        val goes = goesTo
        val pt = isPt()
        val f = words.files
        say(if (photo) words.savingPhoto else f.saving)
        scope.launch {
            withContext(Dispatchers.IO) {
                runCatching {
                    val vault = DayVault(context, uri)
                    when (goes) {
                        Goes.PHOTOS -> { vault.addPhoto(note, from, pt); null }
                        Goes.END -> { vault.attach(note, from, photo); null }
                        Goes.TEXT -> vault.keepBeside(note, from, photo)
                    }
                }.onSuccess { if (photo) cameraFile().delete() }
            }.onFailure { why ->
                val said = when (why) { is DayVault.NoSuchNote -> words.gone; is Refused -> words.refused.getValue(why.why); else -> why.message }
                // A photo just taken is nowhere else yet: it isn't let go without asking.
                if (photo) AlertDialog.Builder(context).setMessage("${words.photoNotSaved}: $said")
                    .setPositiveButton(words.tryAgain) { _, _ -> keep(from, photo = true) }.setNegativeButton(words.discard) { _, _ -> cameraFile().delete() }.setCancelable(false).create().asPaper()
                else say(if (why is Refused) said.orEmpty() else "${f.notSaved}: $said")
            }.onSuccess { link ->
                noteFor = null
                if (link != null && noteBeingWritten() == note) {
                    writing().links += link
                    if ((shown as? Writing)?.path == note) writing().writeLinks(pen().selectionEnd)
                } else {
                    // The writing ended meanwhile: it goes to the note's end.
                    if (link != null) withContext(Dispatchers.IO) { runCatching { DayVault(context, uri).changeNote(note) { Attached.atEnd(it, link) } } }.onFailure { return@launch sayWhy(it) }
                    readAgain()
                }
                say(if (photo) words.photoSaved else f.saved)
            }
        }
    }

    private companion object {
        const val STATE = "photo"
    }
}
