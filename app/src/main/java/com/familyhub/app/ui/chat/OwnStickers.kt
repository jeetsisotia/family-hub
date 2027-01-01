package com.familyhub.app.ui.chat

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.net.Uri
import androidx.compose.runtime.mutableIntStateOf
import com.familyhub.app.core.emoji.Avatar
import com.familyhub.app.core.emoji.Cutout
import com.familyhub.app.core.emoji.GifWriter
import com.familyhub.app.data.remote.ChatMedia
import java.io.ByteArrayOutputStream
import java.io.File

/**
 * Stickers and GIFs a person made, kept on this phone for the signed-in account. They are made on the phone; a picture leaves it only when
 * the person sends it, as an ordinary picture in the chat.
 */
internal object OwnStickers {
    const val SIDE = 512
    const val MOST = 100
    private const val STICKER = "sarah-sticker"
    /** Goes up with every change, so an open keyboard shows it. */
    val changes = mutableIntStateOf(0)

    fun isSticker(name: String, mime: String) = name.startsWith(STICKER) && mime == "image/png"

    private fun folder(ctx: Context, uid: String) = File(File(ctx.applicationContext.filesDir, "own-stickers"), uid.filter { it.isLetterOrDigit() || it == '-' || it == '_' }.ifEmpty { "none" })
    fun list(ctx: Context, uid: String): List<File> = folder(ctx, uid).listFiles { f -> f.extension in setOf("png", "gif") }.orEmpty().sortedByDescending { it.name }

    /** Kept whole or not at all. Refused when full, so nothing older disappears by itself. */
    fun save(ctx: Context, uid: String, p: ChatPick.Picked) {
        require(list(ctx, uid).size < MOST) { "You have $MOST stickers and GIFs. Delete one first: press and hold it." }
        val dir = folder(ctx, uid).apply { mkdirs() }
        val end = "${System.currentTimeMillis()}_${p.w}x${p.h}.${if (p.mime == "image/gif") "gif" else "png"}"
        val part = File(dir, "$end.part")
        try { part.writeBytes(p.bytes); check(part.renameTo(File(dir, end))) { "Could not save it on this phone" } } finally { part.delete() }
        changes.intValue++
    }
    fun delete(f: File) { f.delete(); changes.intValue++ }

    fun read(f: File): ChatPick.Picked {
        val (w, h) = Regex("_(\\d+)x(\\d+)").find(f.name)?.destructured?.let { (a, b) -> a.toInt() to b.toInt() } ?: (0 to 0)
        return if (f.extension == "gif") gif(f.readBytes(), w, h) else png(f.readBytes(), w, h)
    }
    private fun gif(b: ByteArray, w: Int, h: Int) = ChatPick.Picked(b, "sarah.gif", "image/gif", w, h)
    private fun png(b: ByteArray, w: Int, h: Int) = ChatPick.Picked(b, "$STICKER.png", "image/png", w, h)
    private fun png(b: Bitmap): ChatPick.Picked = png(ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray(), b.width, b.height)

    fun avatar(ctx: Context, uid: String): Avatar? = Avatar.decode(runCatching { File(folder(ctx, uid), "avatar.txt").readText() }.getOrNull())
    fun setAvatar(ctx: Context, uid: String, a: Avatar) { File(folder(ctx, uid).apply { mkdirs() }, "avatar.txt").writeText(a.encode()); changes.intValue++ }

    fun draw(a: Avatar, mood: Avatar.Mood, side: Int = SIDE): Bitmap {
        val out = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888); val c = Canvas(out); c.scale(side / 512f, side / 512f)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        for (s in a.shapes(mood)) {
            val p = Path()
            for ((k, x) in Avatar.path(s.d)) when (k) { 'M' -> p.moveTo(x[0], x[1]); 'L' -> p.lineTo(x[0], x[1]); 'Q' -> p.quadTo(x[0], x[1], x[2], x[3]); 'C' -> p.cubicTo(x[0], x[1], x[2], x[3], x[4], x[5]); else -> p.close() }
            paint.color = s.colour.toInt(); paint.style = if (s.stroke > 0) Paint.Style.STROKE else Paint.Style.FILL; paint.strokeWidth = s.stroke
            c.drawPath(p, paint)
        }
        return out
    }
    fun avatarSticker(a: Avatar, mood: Avatar.Mood) = png(draw(a, mood))

    /** An upright photo with a long side of at most [side]. */
    fun photo(ctx: Context, uri: Uri, side: Int = 1280): Bitmap {
        val p = ChatPick.photo(ctx, uri)
        val b = android.graphics.BitmapFactory.decodeByteArray(p.bytes, 0, p.bytes.size) ?: error("Could not read this photo")
        val (w, h) = ChatMedia.scaledSize(b.width, b.height, side)
        return if (w == b.width && h == b.height) b else Bitmap.createScaledBitmap(b, w, h, true)
    }

    /** White letters with a dark edge at the bottom; emojis keep their own colours. */
    private fun words(c: Canvas, text: String, w: Int, h: Int) {
        val t = text.trim(); if (t.isEmpty()) return
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; typeface = android.graphics.Typeface.DEFAULT_BOLD; textSize = h * .17f; strokeJoin = Paint.Join.ROUND }
        val wide = p.measureText(t); if (wide > w * .92f) p.textSize *= w * .92f / wide
        val y = h * .96f - p.fontMetrics.descent
        p.style = Paint.Style.STROKE; p.strokeWidth = p.textSize * .18f; p.color = 0xFF1B1B1F.toInt(); c.drawText(t, w / 2f, y, p)
        p.style = Paint.Style.FILL; p.color = 0xFFFFFFFF.toInt(); c.drawText(t, w / 2f, y, p)
    }

    /** The piece inside [outline] on a see-through square, with a white edge when [edge] is on. */
    fun cut(photo: Bitmap, outline: List<Cutout.P>, text: String, edge: Boolean): Bitmap {
        val f = Cutout.fit(outline, photo.width, photo.height, SIDE, 18f)
        val out = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888); val c = Canvas(out)
        val path = Path().apply { outline.forEachIndexed { i, p -> val x = p.x * photo.width * f.scale + f.dx; val y = p.y * photo.height * f.scale + f.dy; if (i == 0) moveTo(x, y) else lineTo(x, y) }; close() }
        if (edge) c.drawPath(path, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 24f; strokeJoin = Paint.Join.ROUND; color = 0xFFFFFFFF.toInt() })
        // Filled with the photo itself, which gives smooth edges; a clip would leave steps.
        c.drawPath(path, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            shader = android.graphics.BitmapShader(photo, android.graphics.Shader.TileMode.CLAMP, android.graphics.Shader.TileMode.CLAMP).apply {
                setLocalMatrix(android.graphics.Matrix().apply { setScale(f.scale, f.scale); postTranslate(f.dx, f.dy) }) } })
        words(c, text, SIDE, SIDE)
        return out
    }
    fun cutSticker(photo: Bitmap, outline: List<Cutout.P>, text: String, edge: Boolean) = png(cut(photo, outline, text, edge))

    /** All [frames] in the size of the first, the middle of each. Made smaller until the chat can send it. [go] may stop it by throwing. */
    fun gif(frames: List<Bitmap>, hundredths: Int, text: String, side: Int = 360, go: () -> Unit = {}): ChatPick.Picked {
        require(frames.isNotEmpty()) { "Nothing to make a GIF from" }
        var s = side
        while (true) {
            val ratio = (frames[0].width.toFloat() / frames[0].height).coerceIn(.5f, 2f)
            val w = if (ratio >= 1) s else (s * ratio).toInt(); val h = if (ratio >= 1) (s / ratio).toInt() else s
            val page = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); val px = IntArray(w * h); val out = ByteArrayOutputStream(); val g = GifWriter(out, w, h)
            for (b in frames) {
                go(); val c = Canvas(page); c.drawColor(0xFF000000.toInt())
                val k = maxOf(w.toFloat() / b.width, h.toFloat() / b.height); val bw = b.width * k; val bh = b.height * k
                c.drawBitmap(b, null, android.graphics.RectF((w - bw) / 2, (h - bh) / 2, (w + bw) / 2, (h + bh) / 2), Paint(Paint.FILTER_BITMAP_FLAG))
                words(c, text, w, h); page.getPixels(px, 0, w, 0, 0, w, h); g.frame(px, hundredths)
                if (out.size() > ChatMedia.MAX_BYTES) break
            }
            g.finish()
            if (out.size() <= ChatMedia.MAX_BYTES) return gif(out.toByteArray(), w, h)
            check(s > 140) { "This GIF is too large to send. Use fewer pictures." }
            s = s * 3 / 4
        }
    }

    fun videoMillis(ctx: Context, uri: Uri): Long = withVideo(ctx, uri) { it.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L }
    /** Ten pictures a second from [from] on. */
    fun videoFrames(ctx: Context, uri: Uri, from: Long, millis: Long, go: () -> Unit): List<Bitmap> = withVideo(ctx, uri) { v ->
        (0 until (millis / 100).toInt()).mapNotNull { i -> go()
            val us = (from + i * 100) * 1000
            val b = v.getFrameAtTime(us, android.media.MediaMetadataRetriever.OPTION_CLOSEST) ?: return@mapNotNull null
            val (w, h) = ChatMedia.scaledSize(b.width, b.height, 360)
            if (w == b.width) b else Bitmap.createScaledBitmap(b, w, h, true).also { b.recycle() }
        }
    }
    private fun <T> withVideo(ctx: Context, uri: Uri, use: (android.media.MediaMetadataRetriever) -> T): T {
        val v = android.media.MediaMetadataRetriever()
        try { v.setDataSource(ctx, uri); return use(v) } finally { runCatching { v.release() } }
    }
}
