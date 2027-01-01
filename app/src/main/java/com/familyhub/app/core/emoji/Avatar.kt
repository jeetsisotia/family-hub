package com.familyhub.app.core.emoji

/** A cartoon face made of ready-made parts. Only the choices are kept ([encode]); [shapes] draws them on a 512 x 512 page. Pure Kotlin. */
data class Avatar(val skin: Int = 2, val hair: Int = 1, val hairColour: Int = 0, val glasses: Int = 0, val beard: Int = 0, val head: Int = 0,
    val mark: Int = 0, val clothes: Int = 0, val back: Int = 1) {

    enum class Part(val title: String, val names: List<String>) {
        SKIN("Skin", listOf("Very light", "Light", "Wheat", "Tan", "Brown", "Dark")),
        HAIR("Hair", listOf("None", "Short", "Side parting", "Curly", "Long", "Bob", "Bun", "Ponytail")),
        HAIR_COLOUR("Hair colour", listOf("Black", "Dark brown", "Brown", "Red", "Blond", "Grey", "White")),
        GLASSES("Glasses", listOf("None", "Round", "Square", "Sunglasses")),
        BEARD("Beard", listOf("None", "Moustache", "Short beard", "Full beard")),
        HEAD("On the head", listOf("Nothing", "Cap", "Turban", "Headscarf")),
        MARK("Bindi", listOf("None", "Red", "Maroon")),
        CLOTHES("Clothes", listOf("Blue", "Red", "Green", "Yellow", "Purple", "Pink", "White", "Black")),
        BACK("Background", listOf("None", "Sky", "Mint", "Peach", "Lilac", "Lemon"))
    }
    enum class Mood(val title: String) { HAPPY("Happy"), LAUGH("Laughing"), LOVE("In love"), WINK("Winking"), COOL("Calm"), SURPRISED("Surprised"), SAD("Sad"), CRY("Crying"), ANGRY("Angry"), SLEEPY("Sleepy"), KISS("Kiss"), THINK("Thinking") }

    private val all get() = listOf(skin, hair, hairColour, glasses, beard, head, mark, clothes, back)
    operator fun get(p: Part): Int = all[p.ordinal]
    fun with(p: Part, v: Int): Avatar = of(all.toMutableList().also { it[p.ordinal] = v })
    fun encode(): String = "1:" + all.joinToString(",")

    /** One filled shape, or a line when [stroke] is above 0. [d] is a path: M, L, Q, C with absolute numbers and Z. */
    data class Shape(val d: String, val colour: Long, val stroke: Float = 0f)

    fun shapes(mood: Mood): List<Shape> {
        val s = ArrayList<Shape>()
        fun fill(d: String, c: Long) { s += Shape(d, c) }
        fun line(d: String, c: Long, w: Float) { s += Shape(d, c, w) }
        val face = SKIN[skin]; val shade = mix(face, 0xFF6B2E12, .22f); val hc = HAIR[hairColour]; val ink = 0xFF2B2230L
        val covered = head == 2 || head == 3
        if (BACK[back] != 0L) fill(oval(256f, 256f, 250f, 250f), BACK[back])
        // Behind the head.
        if (!covered) when (hair) {
            4 -> fill("M128 220C110 80 402 80 384 220C392 300 404 372 396 420C340 440 172 440 116 420C108 372 120 300 128 220Z", hc)
            5 -> fill("M128 220C112 84 400 84 384 220C392 280 396 318 384 346C340 366 172 366 128 346C116 318 120 280 128 220Z", hc)
            6 -> fill(oval(256f, 78f, 50f, 44f), hc)
            7 -> fill("M350 130C440 120 456 230 428 352C416 330 398 318 384 318C410 250 396 190 342 170Z", hc)
        }
        if (head == 3) fill("M256 72C120 72 110 210 116 300C120 370 118 420 118 456C160 494 352 494 394 456C394 420 392 370 396 300C402 210 392 72 256 72Z", CLOTH[(clothes + 1) % CLOTH.size])
        // Neck and clothes, cut by the page's round edge.
        fill("M212 340L300 340L304 412C290 440 222 440 208 412Z", shade)
        fill("M90 440C120 404 176 396 208 396C222 432 290 432 304 396C336 396 392 404 422 440C380 484 320 506 256 506C192 506 132 484 90 440Z", CLOTH[clothes])
        if (head != 3) { fill(oval(136f, 252f, 20f, 28f), shade); fill(oval(376f, 252f, 20f, 28f), shade) }
        fill("M256 118C336 118 376 170 376 244C376 326 318 382 256 382C194 382 136 326 136 244C136 170 176 118 256 118Z", face)
        // Beard under the mouth.
        if (beard >= 2) { val low = if (beard == 3) 418 else 388
            fill("M138 258C150 292 172 298 196 296C226 280 286 280 316 296C340 298 362 292 374 258C378 330 330 $low 256 $low C182 $low 134 330 138 258Z", hc) }
        if (beard >= 1) fill("M200 302C214 284 242 282 256 290C270 282 298 284 312 302C294 308 270 308 256 300C242 308 218 308 200 302Z", hc)
        // Cheeks and nose.
        if (mood in setOf(Mood.HAPPY, Mood.LAUGH, Mood.LOVE, Mood.KISS, Mood.WINK)) { fill(oval(182f, 284f, 19f, 12f), 0x55FF5A6EL); fill(oval(330f, 284f, 19f, 12f), 0x55FF5A6EL) }
        line("M256 244C250 260 246 268 258 272", shade, 7f)
        if (mark > 0) fill(oval(256f, 196f, 9f, 9f), if (mark == 1) 0xFFD81B3CL else 0xFF7B1233L)
        eyes(mood, ink, ::fill, ::line); mouth(mood, ink, ::fill, ::line)
        // Glasses; the eyes stay to be seen except behind sunglasses.
        when (glasses) {
            1 -> { line(oval(204f, 236f, 36f, 36f), ink, 7f); line(oval(308f, 236f, 36f, 36f), ink, 7f); line("M240 232Q256 222 272 232", ink, 7f) }
            2 -> { line(box(166f, 208f, 242f, 264f), ink, 8f); line(box(270f, 208f, 346f, 264f), ink, 8f); line("M242 230L270 230", ink, 8f) }
            3 -> { fill(box(160f, 208f, 246f, 268f), 0xFF17171CL); fill(box(266f, 208f, 352f, 268f), 0xFF17171CL); line("M240 222L272 222", 0xFF17171CL, 9f); line("M178 222L198 216", 0x99FFFFFFL, 6f); line("M284 222L304 216", 0x99FFFFFFL, 6f) }
        }
        // In front of the head.
        if (!covered) when (hair) {
            1 -> fill("M134 226C124 112 196 84 262 88C344 90 388 140 378 226C366 196 352 176 330 166C280 182 200 180 176 168C154 180 142 200 134 226Z", hc)
            2 -> fill("M134 230C118 120 190 76 274 84C352 90 390 146 378 230C370 196 350 170 318 158C270 170 222 160 196 138C188 168 150 184 134 230Z", hc)
            3 -> for ((x, y, r) in listOf(Triple(146, 196, 32), Triple(160, 150, 38), Triple(204, 118, 42), Triple(256, 106, 44), Triple(308, 118, 42), Triple(352, 150, 38), Triple(366, 196, 32), Triple(230, 140, 30), Triple(282, 140, 30))) fill(oval(x.toFloat(), y.toFloat(), r.toFloat(), r.toFloat()), hc)
            4, 5 -> fill("M132 250C118 130 190 92 256 92C322 92 394 130 380 250C368 210 346 180 300 150C256 186 176 176 156 196C144 210 138 226 132 250Z", hc)
            6, 7 -> fill("M134 224C126 128 196 96 256 96C316 96 386 128 378 224C360 176 312 156 256 156C200 156 152 176 134 224Z", hc)
        }
        when (head) {
            1 -> { val c = CLOTH[clothes]; fill("M132 190C130 100 196 74 256 74C316 74 382 100 380 190Z", c); fill("M126 186C190 164 322 164 386 186C410 196 410 212 386 210C320 192 192 192 126 210C102 212 102 196 126 186Z", mix(c, 0xFF000000, .25f)) }
            2 -> { val c = CLOTH[(clothes + 3) % CLOTH.size]; val d = mix(c, 0xFF000000, .18f)
                fill("M120 198C96 92 176 44 256 44C336 44 416 92 392 198C352 158 300 140 256 140C212 140 160 158 120 198Z", c)
                for (i in 0..3) { line("M${126 + i * 8} ${178 - i * 30}C${190 + i * 6} ${128 - i * 18} ${250 + i * 10} ${116 - i * 16} 256 ${134 - i * 22}", d, 5f); line("M${386 - i * 8} ${178 - i * 30}C${322 - i * 6} ${128 - i * 18} ${262 - i * 10} ${116 - i * 16} 256 ${134 - i * 22}", d, 5f) } }
            3 -> { val c = CLOTH[(clothes + 1) % CLOTH.size]
                fill("M256 72C130 72 112 190 122 290C130 350 160 400 210 430C160 380 146 320 146 256C146 170 196 138 256 138C316 138 366 170 366 256C366 320 352 380 302 430C352 400 382 350 390 290C400 190 382 72 256 72Z", c)
                fill("M160 392C190 366 322 366 352 392C366 446 310 474 256 474C202 474 146 446 160 392Z", mix(c, 0xFF000000, .1f)) }
        }
        when (mood) {
            Mood.CRY -> { fill("M190 262C172 300 174 318 188 318C202 318 204 300 190 262Z", 0xFF4FB7F5L); fill("M322 262C304 300 306 318 320 318C334 318 336 300 322 262Z", 0xFF4FB7F5L) }
            Mood.SLEEPY -> { line("M390 120L424 120L390 160L424 160", 0xFF4A66C9L, 9f); line("M436 70L458 70L436 96L458 96", 0xFF4A66C9L, 7f) }
            Mood.KISS -> fill(heart(386f, 320f, 30f), 0xFFE8334AL)
            Mood.LOVE -> { fill(heart(404f, 120f, 30f), 0xFFE8334AL); fill(heart(108f, 130f, 22f), 0xFFFF6B81L) }
            else -> Unit
        }
        return s
    }

    private fun eyes(m: Mood, ink: Long, fill: (String, Long) -> Unit, line: (String, Long, Float) -> Unit) {
        fun open(x: Float, r: Float) { fill(oval(x, 236f, r, r * 1.15f), 0xFFFFFFFFL); fill(oval(x, 238f, r * .62f, r * .72f), ink); fill(oval(x + r * .2f, 231f, r * .2f, r * .22f), 0xFFFFFFFFL) }
        fun smile(x: Float) = line("M${x - 20} 242Q$x 216 ${x + 20} 242", ink, 9f)
        fun shut(x: Float) = line("M${x - 20} 236Q$x 254 ${x + 20} 236", ink, 9f)
        when (m) {
            Mood.LAUGH, Mood.KISS -> { smile(204f); smile(308f) }
            Mood.WINK -> { open(204f, 19f); smile(308f) }
            Mood.LOVE -> { fill(heart(204f, 238f, 27f), 0xFFE8334AL); fill(heart(308f, 238f, 27f), 0xFFE8334AL) }
            Mood.SLEEPY -> { shut(204f); shut(308f) }
            Mood.SURPRISED -> { open(204f, 24f); open(308f, 24f) }
            else -> { open(204f, 19f); open(308f, 19f) }
        }
        val brow = HAIR[hairColour].let { if (hairColour >= 4) mix(it, 0xFF000000, .3f) else it }
        when (m) {
            Mood.ANGRY -> { line("M176 196L228 214", brow, 11f); line("M336 196L284 214", brow, 11f) }
            Mood.SAD, Mood.CRY -> { line("M178 212Q200 196 226 196", brow, 10f); line("M334 212Q312 196 286 196", brow, 10f) }
            Mood.SURPRISED -> { line("M178 190Q204 172 230 188", brow, 10f); line("M334 190Q308 172 282 188", brow, 10f) }
            Mood.THINK -> { line("M178 204L228 204", brow, 10f); line("M282 190Q308 176 334 192", brow, 10f) }
            else -> { line("M180 204Q204 190 228 202", brow, 10f); line("M332 204Q308 190 284 202", brow, 10f) }
        }
    }

    private fun mouth(m: Mood, ink: Long, fill: (String, Long) -> Unit, line: (String, Long, Float) -> Unit) {
        // Lighter where a beard or dark skin would hide it.
        val lip = if (beard >= 2 || skin >= 4) 0xFFE58A90L else 0xFF7A1F2BL
        when (m) {
            Mood.LAUGH, Mood.LOVE -> { fill("M208 306C240 314 272 314 304 306C302 346 284 362 256 362C228 362 210 346 208 306Z", 0xFF7A1F2BL); fill("M216 309C244 315 268 315 296 309L293 321C270 326 242 326 219 321Z", 0xFFFFFFFFL); fill(oval(256f, 350f, 22f, 10f), 0xFFF2788AL) }
            Mood.HAPPY, Mood.WINK -> line("M214 312Q256 350 298 312", lip, 9f)
            Mood.SURPRISED -> fill(oval(256f, 332f, 17f, 22f), lip)
            Mood.SAD, Mood.CRY -> line("M222 342Q256 312 290 342", lip, 9f)
            Mood.ANGRY -> line("M224 336Q256 318 288 336", lip, 10f)
            Mood.KISS -> { fill(oval(256f, 318f, 13f, 9f), 0xFFC93A50L); fill(oval(256f, 332f, 13f, 9f), 0xFFC93A50L) }
            Mood.SLEEPY -> fill(oval(262f, 328f, 11f, 9f), lip)
            Mood.THINK -> line("M234 332L284 322", lip, 9f)
            Mood.COOL -> line("M226 324Q256 334 286 324", lip, 9f)
        }
    }

    companion object {
        private val SKIN = listOf(0xFFFBDDC8L, 0xFFF0C4A0L, 0xFFDDA676L, 0xFFC08552L, 0xFF94603AL, 0xFF613B24L)
        private val HAIR = listOf(0xFF1E1A1DL, 0xFF3B2418L, 0xFF6B4226L, 0xFFA2441FL, 0xFFE0B45CL, 0xFF8C8F96L, 0xFFE9E9EDL)
        private val CLOTH = listOf(0xFF2F6FDEL, 0xFFD9363EL, 0xFF2E9E6BL, 0xFFF2B632L, 0xFF7C4DDBL, 0xFFE8609AL, 0xFFF1F2F5L, 0xFF2A2C33L)
        private val BACK = listOf(0L, 0xFFCDE7FFL, 0xFFCFF3E1L, 0xFFFFDCC9L, 0xFFE5DAFFL, 0xFFFFF3BFL)

        private fun of(v: List<Int>) = Avatar(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8])
        /** What cannot be read, or a part this version does not know, falls back to the usual one. */
        fun decode(text: String?): Avatar? {
            if (text == null || !text.startsWith("1:")) return null
            val v = text.drop(2).split(',').map { it.toIntOrNull() ?: return null }
            if (v.size != Part.entries.size) return null
            val usual = Avatar().all
            return of(Part.entries.map { p -> v[p.ordinal].takeIf { it in p.names.indices } ?: usual[p.ordinal] })
        }
        private fun mix(a: Long, b: Long, t: Float): Long { var c = 0xFFL
            for (sh in listOf(16, 8, 0)) c = (c shl 8) or ((a shr sh and 255) * (1 - t) + (b shr sh and 255) * t).toLong().coerceIn(0, 255); return c }
        private const val K = .5523f
        private fun oval(x: Float, y: Float, a: Float, b: Float) = "M${x - a} ${y}C${x - a} ${y - b * K} ${x - a * K} ${y - b} $x ${y - b}C${x + a * K} ${y - b} ${x + a} ${y - b * K} ${x + a} ${y}C${x + a} ${y + b * K} ${x + a * K} ${y + b} $x ${y + b}C${x - a * K} ${y + b} ${x - a} ${y + b * K} ${x - a} ${y}Z"
        private fun box(l: Float, t: Float, r: Float, b: Float) = "M${l + 12} ${t}L${r - 12} ${t}Q$r $t $r ${t + 12}L$r ${b - 14}Q$r $b ${r - 14} ${b}L${l + 14} ${b}Q$l $b $l ${b - 14}L$l ${t + 12}Q$l $t ${l + 12} ${t}Z"
        private fun heart(x: Float, y: Float, r: Float) = "M$x ${y + r}C${x - r * 1.7f} ${y - r * .1f} ${x - r * .9f} ${y - r * 1.2f} $x ${y - r * .35f}C${x + r * .9f} ${y - r * 1.2f} ${x + r * 1.7f} ${y - r * .1f} $x ${y + r}Z"

        /** The path as letters with their numbers. */
        fun path(d: String): List<Pair<Char, List<Float>>> = Regex("([MLQCZ])([^MLQCZ]*)").findAll(d).map { m ->
            m.groupValues[1][0] to m.groupValues[2].trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.map { it.toFloat() } }.toList()
    }
}
