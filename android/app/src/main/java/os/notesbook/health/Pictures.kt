// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.LruCache
import android.widget.ImageView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The covers and photos of the vault, read small and off the main thread, and kept while there's room. */
object Pictures {
    private val kept = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 8).coerceAtMost(48L shl 20).toInt()) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    /** A few at a time: a long shelf doesn't open every file at once. */
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    private val reading = Dispatchers.IO.limitedParallelism(4)

    /** Puts the image in [view], at least [width] pixels wide when it has them; one that can't be read leaves it as it is. */
    fun show(context: Context, scope: CoroutineScope, uri: Uri, width: Int, view: ImageView, then: (Bitmap) -> Unit = {}) {
        val key = "$uri $width"
        fun put(b: Bitmap) { view.setImageBitmap(b); then(b) }
        kept.get(key)?.let { return put(it) }
        scope.launch {
            val bitmap = withContext(reading) { runCatching { read(context, uri, width) }.getOrNull() } ?: return@launch
            kept.put(key, bitmap)
            put(bitmap)
        }
    }

    /** Turned the right way up, as the camera says in the file. */
    private fun read(context: Context, uri: Uri, width: Int): Bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
        var less = 1
        while (minOf(info.size.width, info.size.height) / (less * 2) >= width) less *= 2
        d.setTargetSampleSize(less)
        // The covers' colours are read from it.
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }
}
