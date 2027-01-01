package com.familyhub.app.core.emoji

import java.io.OutputStream

/** Writes an animated GIF that repeats (GIF89a). Every picture gets its own 256 colours. Pure Kotlin, tested by GifWriterTest. */
class GifWriter(private val out: OutputStream, private val w: Int, private val h: Int) {
    init { require(w in 1..1000 && h in 1..1000) { "Wrong size" } }
    private var started = false

    private fun two(v: Int) { out.write(v and 255); out.write(v shr 8 and 255) }

    /** [pixels] row by row, 0xRRGGBB (the top byte is ignored); shown for [hundredths] of a second. */
    fun frame(pixels: IntArray, hundredths: Int) {
        require(pixels.size == w * h) { "Wrong number of pixels" }
        if (!started) {
            started = true
            out.write("GIF89a".toByteArray(Charsets.US_ASCII)); two(w); two(h); out.write(0x70); out.write(0); out.write(0)
            out.write(byteArrayOf(0x21, 0xFF.toByte(), 11)); out.write("NETSCAPE2.0".toByteArray(Charsets.US_ASCII)); out.write(byteArrayOf(3, 1, 0, 0, 0))
        }
        val (palette, index) = colours(pixels)
        out.write(byteArrayOf(0x21, 0xF9.toByte(), 4, 4)); two(hundredths.coerceIn(2, 1000)); out.write(0); out.write(0)
        out.write(0x2C); two(0); two(0); two(w); two(h); out.write(0x87)
        for (c in palette) { out.write(c shr 16 and 255); out.write(c shr 8 and 255); out.write(c and 255) }
        lzw(index)
    }

    fun finish() { check(started) { "No picture" }; out.write(0x3B); out.flush() }

    /** Median cut over colours of 5 bits each: 256 colours, and for every pixel which one. */
    private fun colours(pixels: IntArray): Pair<IntArray, ByteArray> {
        fun key(p: Int) = (p shr 19 and 31 shl 10) or (p shr 11 and 31 shl 5) or (p shr 3 and 31)
        val n = IntArray(32768); val r = LongArray(32768); val g = LongArray(32768); val b = LongArray(32768)
        for (p in pixels) { val k = key(p); n[k]++; r[k] += (p shr 16 and 255).toLong(); g[k] += (p shr 8 and 255).toLong(); b[k] += (p and 255).toLong() }
        val used = (0 until 32768).filter { n[it] > 0 }
        fun part(k: Int, axis: Int) = k shr (10 - 5 * axis) and 31
        class Box(val keys: List<Int>) {
            val count = keys.sumOf { n[it].toLong() }
            val axis = (0..2).maxByOrNull { a -> keys.maxOf { part(it, a) } - keys.minOf { part(it, a) } }!!
            val spread = keys.maxOf { part(it, axis) } - keys.minOf { part(it, axis) }
        }
        val boxes = arrayListOf(Box(used))
        while (boxes.size < 256) {
            val big = boxes.filter { it.spread > 0 }.maxByOrNull { it.count * it.spread } ?: break
            val sorted = big.keys.sortedBy { part(it, big.axis) }
            var seen = 0L; var cut = 1
            for (i in 0 until sorted.size - 1) { seen += n[sorted[i]]; cut = i + 1; if (seen * 2 >= big.count) break }
            boxes.remove(big); boxes += Box(sorted.subList(0, cut)); boxes += Box(sorted.subList(cut, sorted.size))
        }
        val palette = IntArray(256); val to = ByteArray(32768)
        boxes.forEachIndexed { i, box ->
            palette[i] = ((box.keys.sumOf { r[it] } / box.count).toInt() shl 16) or ((box.keys.sumOf { g[it] } / box.count).toInt() shl 8) or (box.keys.sumOf { b[it] } / box.count).toInt()
            box.keys.forEach { to[it] = i.toByte() }
        }
        return palette to ByteArray(pixels.size) { to[key(pixels[it])] }
    }

    private fun lzw(data: ByteArray) {
        out.write(8)
        val block = ByteArray(255); var used = 0; var bits = 0L; var have = 0
        fun put(code: Int, size: Int) {
            bits = bits or (code.toLong() shl have); have += size
            while (have >= 8) { block[used++] = bits.toByte(); bits = bits ushr 8; have -= 8; if (used == 255) { out.write(255); out.write(block, 0, 255); used = 0 } }
        }
        val clear = 256; val end = 257; val next = IntArray(4096 * 256)
        var size = 9; var free = 258
        put(clear, size)
        var at = data[0].toInt() and 255
        for (i in 1 until data.size) {
            val c = data[i].toInt() and 255; val k = at * 256 + c
            if (next[k] != 0) { at = next[k]; continue }
            put(at, size)
            if (free < 4096) { next[k] = free; if (free == 1 shl size) size++; free++ }
            else { put(clear, size); next.fill(0); size = 9; free = 258 }
            at = c
        }
        put(at, size); put(end, size)
        if (have > 0) { block[used++] = bits.toByte() }
        if (used > 0) { out.write(used); out.write(block, 0, used) }
        out.write(0)
    }
}
