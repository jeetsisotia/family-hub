import com.familyhub.app.core.emoji.Avatar
import com.familyhub.app.core.emoji.Avatar.Part
import java.awt.BasicStroke
import java.awt.Color
import java.awt.RenderingHints
import java.awt.geom.Path2D
import java.awt.image.BufferedImage
import java.io.File

/** With a file name it also draws a page of avatars to look at. */
fun main(args: Array<String>) {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val need = mapOf('M' to 2, 'L' to 2, 'Q' to 4, 'C' to 6, 'Z' to 0)
    for (p in Part.entries) for (v in p.names.indices) { val a = Avatar().with(p, v)
        check("$p $v is kept", a[p] == v && Avatar.decode(a.encode()) == a)
        check("$p $v draws", Avatar.Mood.entries.all { m -> a.shapes(m).all { s -> val d = Avatar.path(s.d); d.isNotEmpty() && d[0].first == 'M' && d.all { (c, x) -> x.size == need[c] && x.all { it in -10f..522f } } } }) }
    check("every choice changes the picture", Part.entries.all { p -> p.names.indices.map { Avatar(hair = 1).with(p, it).shapes(Avatar.Mood.HAPPY) }.distinct().size == p.names.size })
    check("every mood is another picture", Avatar.Mood.entries.map { Avatar().shapes(it) }.distinct().size == Avatar.Mood.entries.size)
    check("bad text is no avatar", listOf(null, "", "1:", "2:1,1,1,1,1,1,1,1,1", "1:1,2", "1:a,b,c,d,e,f,g,h,i").all { Avatar.decode(it) == null })
    check("an unknown part becomes the usual one", Avatar.decode("1:99,1,0,0,0,0,0,0,-4") == Avatar())
    if (args.isNotEmpty()) {
        val faces = listOf(Avatar(), Avatar(1, 4, 2, 0, 0, 0, 1, 5, 3), Avatar(3, 2, 0, 2, 2, 0, 0, 2, 2), Avatar(4, 3, 0, 1, 0, 0, 0, 3, 4), Avatar(2, 1, 0, 0, 3, 2, 0, 0, 5), Avatar(0, 5, 4, 0, 0, 0, 0, 1, 1),
            Avatar(2, 6, 5, 1, 0, 0, 2, 4, 3), Avatar(5, 7, 1, 0, 0, 0, 0, 6, 2), Avatar(1, 0, 6, 2, 1, 0, 0, 7, 4), Avatar(3, 1, 1, 3, 1, 1, 0, 1, 5), Avatar(2, 1, 0, 0, 0, 3, 0, 4, 1), Avatar(0, 2, 3, 0, 0, 0, 0, 2, 0))
        val img = BufferedImage(6 * 200, 4 * 200, BufferedImage.TYPE_INT_RGB); val g = img.createGraphics(); g.color = Color.WHITE; g.fillRect(0, 0, img.width, img.height)
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
        fun draw(a: Avatar, m: Avatar.Mood, at: Int) { val t = g.transform; g.translate(at % 6 * 200 + 4, at / 6 * 200 + 4); g.scale(192 / 512.0, 192 / 512.0)
            for (s in a.shapes(m)) { val p = Path2D.Float(); for ((c, x) in Avatar.path(s.d)) when (c) { 'M' -> p.moveTo(x[0], x[1]); 'L' -> p.lineTo(x[0], x[1]); 'Q' -> p.quadTo(x[0], x[1], x[2], x[3]); 'C' -> p.curveTo(x[0], x[1], x[2], x[3], x[4], x[5]); else -> p.closePath() }
                g.color = Color(s.colour.toInt(), true); if (s.stroke > 0) { g.stroke = BasicStroke(s.stroke, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND); g.draw(p) } else g.fill(p) }; g.transform = t }
        faces.forEachIndexed { i, a -> draw(a, Avatar.Mood.HAPPY, i) }; Avatar.Mood.entries.forEachIndexed { i, m -> draw(faces[i % 4], m, 12 + i) }
        javax.imageio.ImageIO.write(img, "png", File(args[0]))
    }
    println("Avatar: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
