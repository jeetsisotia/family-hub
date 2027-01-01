import com.familyhub.app.core.emoji.Cutout
import com.familyhub.app.core.emoji.GifWriter
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import javax.imageio.ImageIO

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun gif(w: Int, h: Int, frames: List<IntArray>, t: Int = 10) = ByteArrayOutputStream().also { o -> GifWriter(o, w, h).run { frames.forEach { frame(it, t) }; finish() } }.toByteArray()
    fun read(b: ByteArray): List<IntArray> { val r = ImageIO.getImageReadersByFormatName("gif").next(); r.input = ImageIO.createImageInputStream(ByteArrayInputStream(b))
        return (0 until r.getNumImages(true)).map { i -> r.read(i).let { it.getRGB(0, 0, it.width, it.height, null, 0, it.width) } } }
    fun far(a: IntArray, b: IntArray) = a.indices.maxOf { i -> listOf(16, 8, 0).maxOf { kotlin.math.abs((a[i] shr it and 255) - (b[i] shr it and 255)) } }
    val flat = List(3) { f -> IntArray(40 * 30) { if ((it % 40 < 20) == (f % 2 == 0)) 0xFF0000 else 0x0000FF } }
    val back = read(gif(40, 30, flat))
    check("three pictures come back", back.size == 3); check("plain colours exactly", back.indices.all { far(back[it], flat[it]) == 0 })
    check("one pixel", far(read(gif(1, 1, listOf(intArrayOf(0x123456))))[0], intArrayOf(0x123456)) == 0)
    val rnd = java.util.Random(7); val noise = IntArray(320 * 320) { rnd.nextInt(0x1000000) }
    val nb = read(gif(320, 320, listOf(noise, noise)))
    check("noise fills the code table many times and still reads", nb.size == 2 && nb[0].size == noise.size && far(nb[0], noise) < 90 && nb[0].contentEquals(nb[1]))
    val soft = IntArray(320 * 240) { val x = it % 320; val y = it / 320; (x * 255 / 319 shl 16) or (y * 255 / 239 shl 8) or 128 }
    check("a soft colour change stays close", far(read(gif(320, 240, listOf(soft)))[0], soft) <= 24)
    for (len in listOf(255, 256, 257, 4000, 4096, 5000)) { val p = IntArray(len) { rnd.nextInt(200) * 0x010101 }; check("length $len", read(gif(len.coerceAtMost(1000), (len + 999) / 1000, listOf(p.copyOf(len.coerceAtMost(1000) * ((len + 999) / 1000)))))[0].isNotEmpty()) }
    val head = gif(40, 30, flat); check("repeats for ever", String(head, Charsets.ISO_8859_1).contains("NETSCAPE2.0")); check("ends as it should", head.last() == 0x3B.toByte())
    check("no picture is refused", runCatching { GifWriter(ByteArrayOutputStream(), 4, 4).finish() }.isFailure); check("wrong size is refused", runCatching { gif(4, 4, listOf(IntArray(3))) }.isFailure)

    val sq = Cutout.outline(listOf(Cutout.P(.2f, .2f), Cutout.P(.201f, .2f), Cutout.P(.6f, .2f), Cutout.P(.6f, .6f), Cutout.P(.2f, .6f)))
    check("an outline", sq.size == 8 && Cutout.usable(sq) && Cutout.area(sq) in .12f.. .16f); check("a tap is none", !Cutout.usable(Cutout.outline(listOf(Cutout.P(.5f, .5f), Cutout.P(.5f, .501f)))))
    check("a short line is none", !Cutout.usable(Cutout.outline(List(20) { Cutout.P(.1f + it * .02f, .5f) }))); check("outside the photo is brought in", Cutout.outline(listOf(Cutout.P(-1f, 0f), Cutout.P(2f, 0f), Cutout.P(1f, 3f))).all { it.x in 0f..1f && it.y in 0f..1f })
    val f = Cutout.fit(Cutout.whole(), 1000, 500, 512, 16f); check("fits with its edge", f.scale == .48f && f.dx == 16f && f.dy == 136f)
    val c = Cutout.circle(1000, 500); check("the circle is round", c.minOf { it.x } in .249f.. .251f && c.minOf { it.y } in -.001f.. .001f)
    println("GifWriter: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
