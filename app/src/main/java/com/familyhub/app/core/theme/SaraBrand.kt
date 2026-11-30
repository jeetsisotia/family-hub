package com.familyhub.app.core.theme

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyhub.app.core.brand.Brand
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.cos
import kotlin.math.sin

/**
 * The SARAHH AI identity. The master is the owner's approved artwork (a glass tile with a circuit "S", 30 Nov 2026):
 * the in-app logo and every icon are cut from that one image (docs/brand/make_assets.py), so they always match.
 * For the opening animation the S is also traced as vectors in the master's own pixel space (1024 x 1024,
 * docs/brand/sara-ai-trace.json): the tracks draw over exactly where the artwork's tracks are, then the artwork
 * itself fades in on top.
 */
object SaraBrand {
    val Navy = Color(0xFF0A1540)
    val NavyTop = Color(0xFF0E1E52)
    val NavyBottom = Color(0xFF050A22)
    val Cyan = Color(0xFF22D3EE)
    val Ice = Color(0xFF5EEAFF)
    val Blue = Color(0xFF3B82F6)
    val Indigo = Color(0xFF818CF8)
    val Violet = Color(0xFF8B5CF6)
    val Pink = Color(0xFFE879F9)
    val Silver = Color(0xFFE5E7EB)
    val Flare = Color(0xFFFDBA74)

    /** Master size in pixels (the traced coordinates below are in this space). */
    const val M = 1024f
    /** The six tracks, top-right end first (traced from the artwork). */
    val TRACKS: List<FloatArray> = listOf(
        floatArrayOf(590f, 348.6f, 590f, 310.2f, 534f, 278.7f, 448f, 327.1f, 448f, 361.5f, 752f, 532.6f, 752f, 764.4f, 534f, 887.2f, 304f, 757.7f, 304f, 551f),
        floatArrayOf(619f, 352f, 619f, 293.2f, 534f, 245.4f, 419f, 310.1f, 419f, 378.5f, 723f, 549.6f, 723f, 747.4f, 534f, 853.9f, 333f, 740.7f, 333f, 582.4f),
        floatArrayOf(648f, 369.4f, 648f, 276.3f, 534f, 212.1f, 390f, 293.2f, 390f, 395.4f, 694f, 566.5f, 694f, 730.5f, 534f, 820.6f, 362f, 723.8f, 362f, 599.8f),
        floatArrayOf(677f, 386.8f, 677f, 259.3f, 534f, 178.9f, 361f, 276.2f, 361f, 412.4f, 665f, 583.5f, 665f, 713.5f, 534f, 787.4f, 391f, 706.8f, 391f, 617.2f),
        floatArrayOf(706f, 404.2f, 706f, 242.4f, 534f, 145.6f, 332f, 259.3f, 332f, 429.3f, 636f, 600.4f, 636f, 696.6f, 534f, 754.1f, 420f, 689.9f, 420f, 634.6f),
        floatArrayOf(735f, 435.6f, 735f, 225.4f, 534f, 112.3f, 303f, 242.3f, 303f, 446.3f, 607f, 617.4f, 607f, 679.6f, 534f, 720.8f, 449f, 672.9f, 449f, 638f)
    )
    /** The diagonal cuts that close the two arms (inner track to outer track). */
    val CUTS = listOf(Offset(590f, 348.6f) to Offset(735f, 435.6f), Offset(304f, 551f) to Offset(449f, 638f))
    /** Nodes where the inner tracks stop at the arms, and the vias along the tracks. */
    val ENDS = listOf(Offset(619f, 352f), Offset(333f, 582.4f), Offset(648f, 369.4f), Offset(362f, 599.8f), Offset(677f, 386.8f), Offset(391f, 617.2f), Offset(706f, 404.2f), Offset(420f, 634.6f))
    val VIAS = listOf(Offset(399f, 193f), Offset(574f, 213f), Offset(471f, 255f), Offset(366f, 338f), Offset(417f, 363f), Offset(462f, 490f), Offset(614f, 523f), Offset(667f, 648f), Offset(694f, 675f), Offset(569f, 771f), Offset(461f, 778f), Offset(679f, 788f))
    /** Warm flares at the two outer corners (centre, strength). */
    val FLARES = listOf(Offset(734f, 243f) to 1f, Offset(294f, 748f) to 0.85f)

    fun gradient(u: Float) = Brush.linearGradient(listOf(Ice, Cyan, Blue, Violet, Pink), start = Offset(380 * u, 120 * u), end = Offset(700 * u, 900 * u))
    fun lightGradient(u: Float) = Brush.linearGradient(listOf(Color(0xFF0891B2), Color(0xFF2563EB), Color(0xFF1E3A8A), Color(0xFF7C3AED)), start = Offset(380 * u, 120 * u), end = Offset(700 * u, 900 * u))

    private fun path(pts: FloatArray, u: Float) = Path().apply {
        moveTo(pts[0] * u, pts[1] * u)
        var i = 2
        while (i < pts.size) { lineTo(pts[i] * u, pts[i + 1] * u); i += 2 }
    }

    private fun DrawScope.trimmed(p: Path, t: Float, brush: Brush, width: Float, alpha: Float = 1f) {
        if (t <= 0f) return
        val m = PathMeasure().apply { setPath(p, false) }
        val out = Path()
        m.getSegment(0f, m.length * t.coerceIn(0f, 1f), out, true)
        drawPath(out, brush, alpha = alpha, style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }

    /** Track [i]'s progress when the drawing is at [draw]: the middle tracks lead, the outer ones follow. */
    private fun trackT(i: Int, draw: Float): Float { val d = kotlin.math.abs(i - 2.5f) * 0.05f; return ((draw - d) / (1f - 0.125f)).coerceIn(0f, 1f) }

    /** Distance along a track's polyline from its start to the point nearest [c], as a fraction (for lighting vias). */
    private fun along(pts: FloatArray, c: Offset): Pair<Float, Float> {
        var total = 0f; var best = Float.MAX_VALUE; var bestAt = 0f
        val lens = ArrayList<Float>()
        var i = 0
        while (i + 3 < pts.size) { lens += kotlin.math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]); i += 2 }
        val sum = lens.sum()
        i = 0; var k = 0
        while (i + 3 < pts.size) {
            val ax = pts[i]; val ay = pts[i + 1]; val bx = pts[i + 2]; val by = pts[i + 3]
            val dx = bx - ax; val dy = by - ay; val l2 = dx * dx + dy * dy
            val t = (((c.x - ax) * dx + (c.y - ay) * dy) / l2).coerceIn(0f, 1f)
            val d = kotlin.math.hypot(ax + dx * t - c.x, ay + dy * t - c.y)
            if (d < best) { best = d; bestAt = (total + lens[k] * t) / sum }
            total += lens[k]; i += 2; k++
        }
        return best to bestAt
    }
    /** For each via: the track it sits on and how far along. */
    private val viaOn: List<Pair<Int, Float>> by lazy {
        VIAS.map { v -> TRACKS.indices.map { i -> i to along(TRACKS[i], v) }.minByOrNull { it.second.first }!!.let { it.first to it.second.second } }
    }

    /**
     * Draws the traced S over a canvas the size of the master tile. [draw] traces the tracks (0..1), [glow] adds the
     * soft light (0..1.5), [spark] pops the warm flares, [light] uses the navy/blue colours for light backgrounds.
     */
    fun DrawScope.drawMark(draw: Float, glow: Float, spark: Float = 1f, light: Boolean = false) {
        val u = size.width / M
        val brush = if (light) lightGradient(u) else gradient(u)
        val fill = if (light) Color.White else Navy
        TRACKS.forEachIndexed { i, pts ->
            val t = trackT(i, draw)
            val p = path(pts, u)
            if (glow > 0f) trimmed(p, t, brush, 26f * u, alpha = (0.22f * glow).coerceAtMost(0.45f))
            trimmed(p, t, brush, 10f * u)
        }
        // The arm cuts appear when both their tracks have arrived.
        val cutT = ((minOf(trackT(0, draw), trackT(5, draw)) - 0.97f) * 33f).coerceIn(0f, 1f)
        if (cutT > 0f) CUTS.forEachIndexed { k, (a, b) ->
            val s = if (k == 0) a else b; val e = if (k == 0) b else a
            drawLine(brush, Offset(s.x * u, s.y * u), Offset((s.x + (e.x - s.x) * cutT) * u, (s.y + (e.y - s.y) * cutT) * u), strokeWidth = 10f * u, cap = StrokeCap.Round)
        }
        ENDS.forEachIndexed { k, c ->
            val track = 1 + k / 2
            val t = trackT(track, draw)
            val lit = if (k % 2 == 0) (t * 10f).coerceAtMost(1f) else ((t - 0.97f) * 33f).coerceIn(0f, 1f)
            if (lit > 0f) {
                drawCircle(fill, radius = 12f * u, center = Offset(c.x * u, c.y * u), alpha = lit)
                drawCircle(brush, radius = 12f * u, center = Offset(c.x * u, c.y * u), alpha = lit, style = Stroke(7f * u))
            }
        }
        VIAS.forEachIndexed { k, c ->
            val (track, at) = viaOn[k]
            val lit = ((trackT(track, draw) - at) * 14f).coerceIn(0f, 1f)
            if (lit > 0f) {
                drawCircle(fill, radius = 14f * u, center = Offset(c.x * u, c.y * u), alpha = lit)
                drawCircle(brush, radius = 14f * u, center = Offset(c.x * u, c.y * u), alpha = lit, style = Stroke(7f * u))
                if (glow > 0f) drawCircle((if (light) Blue else Cyan).copy(alpha = 0.2f * glow * lit), radius = 30f * u, center = Offset(c.x * u, c.y * u))
            }
        }
        if (spark > 0f) FLARES.forEach { (c, s) ->
            val k = spark.coerceIn(0f, 1.3f) * s
            val cc = Offset(c.x * u, c.y * u)
            drawCircle(Brush.radialGradient(listOf(Flare.copy(alpha = 0.9f), Color(0xFFFB923C).copy(alpha = 0.3f), Color.Transparent), center = cc, radius = 60f * u * k),
                radius = 60f * u * k, center = cc)
            drawLine(Color(0xFFFFEDD5).copy(alpha = 0.9f), Offset(cc.x - 70f * u * k, cc.y), Offset(cc.x + 70f * u * k, cc.y), strokeWidth = 3f * u)
            drawLine(Color(0xFFFFEDD5).copy(alpha = 0.9f), Offset(cc.x, cc.y - 70f * u * k), Offset(cc.x, cc.y + 70f * u * k), strokeWidth = 3f * u)
        }
    }
}

/** The SARAHH AI logo (the approved glass tile artwork), for the sign-in screen, Settings and anywhere a logo is shown. */
@Composable
fun SaraMark(size: Dp, modifier: Modifier = Modifier) {
    androidx.compose.foundation.Image(
        painter = androidx.compose.ui.res.painterResource(com.familyhub.app.R.drawable.sara_logo),
        contentDescription = Brand.NAME,
        modifier = modifier.size(size)
    )
}

/** "SARAH" in silver-white and "AI" in a cyan-to-purple gradient. */
@Composable
fun SaraWordmark(fontSize: androidx.compose.ui.unit.TextUnit, modifier: Modifier = Modifier, sara: Color = SaraBrand.Silver) {
    val text = buildAnnotatedString {
        withStyle(SpanStyle(color = sara)) { append("SARAH ") }
        withStyle(SpanStyle(brush = Brush.linearGradient(listOf(SaraBrand.Cyan, SaraBrand.Violet, SaraBrand.Pink)))) { append("AI") }
    }
    Text(text, modifier = modifier, style = TextStyle(fontSize = fontSize, fontWeight = FontWeight.SemiBold, letterSpacing = (fontSize.value * 0.12f).sp))
}

private object WelcomePrefs {
    fun seen(c: android.content.Context) = c.getSharedPreferences("family_hub_ui", android.content.Context.MODE_PRIVATE).getBoolean("welcome_seen", false)
    fun markSeen(c: android.content.Context) = c.getSharedPreferences("family_hub_ui", android.content.Context.MODE_PRIVATE).edit().putBoolean("welcome_seen", true).apply()
}

/** "Good morning, Jeet": the first name of the signed-in Google account, or "" before sign-in. */
private fun greeting(): String {
    val name = runCatching { com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.displayName }.getOrNull()
        ?.trim()?.substringBefore(' ')?.takeIf { it.isNotBlank() } ?: return ""
    val h = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    val part = when (h) { in 5..11 -> "Good morning"; in 12..16 -> "Good afternoon"; in 17..21 -> "Good evening"; else -> "Welcome back" }
    return "$part, $name"
}

/**
 * Opening animation, after Android's own (static) launch screen:
 * 1. navy (or titanium white in light mode) fades in with ambient light and slow particles, 2. the five circuit tracks draw themselves (middle first),
 * nodes and branch vias light as the light reaches them (a long rising haptic as the circuit starts), 3. the full "S"
 * glows, an energy ring spreads and the sparkles pop (a strong haptic), 4. "SARAH" silver + "AI" gradient rises in
 * (a light tick), 5. the tagline fades in, then "Good morning, <name>" when signed in, 6. a short hold, then Home.
 * About 3.8 s the first time, about 2 s on later launches; tap to skip. With "Remove animations" on, the finished logo
 * shows for a moment without motion. It runs once per app start (the caller keeps that across screens).
 */
@Composable
fun SaraIntro(onFinished: () -> Unit) {
    val context = LocalContext.current
    val reduced = reducedMotion()
    val first = remember { !WelcomePrefs.seen(context) }
    val hello = remember { greeting() }
    // Light theme: titanium-white with the navy/blue S; dark theme: midnight navy with the bright S.
    val light = androidx.compose.material3.MaterialTheme.colorScheme.background.let { (it.red + it.green + it.blue) / 3f > 0.5f }
    val fg = if (light) Color(0xFF0F172A) else SaraBrand.Silver
    val k = if (first) 1f else 0.52f   // later launches run about twice as fast
    val bg = remember { Animatable(if (reduced) 1f else 0f) }
    val draw = remember { Animatable(if (reduced) 1f else 0f) }
    val glow = remember { Animatable(if (reduced) 0.8f else 0f) }
    val spark = remember { Animatable(if (reduced) 1f else 0f) }
    val art = remember { Animatable(if (reduced) 1f else 0f) }
    val ring = remember { Animatable(0f) }
    val word = remember { Animatable(if (reduced) 1f else 0f) }
    val tag = remember { Animatable(if (reduced) 1f else 0f) }
    val hi = remember { Animatable(if (reduced) 1f else 0f) }
    val drift = remember { Animatable(0f) }
    var done by remember { mutableStateOf(false) }
    fun finish() { if (!done) { done = true; WelcomePrefs.markSeen(context); onFinished() } }
    LaunchedEffect(Unit) {
        if (reduced) { WelcomeSound.start(context); WelcomeSound.speak(); Haptics.welcomeReveal(context); delay(if (hello.isNotEmpty()) 1100 else 700); finish(); return@LaunchedEffect }
        WelcomeSound.start(context)
        launch { drift.animateTo(1f, tween((4200 * k).toInt(), easing = LinearEasing)) }
        bg.animateTo(1f, tween((450 * k).toInt()))
        // Stage 2: circuit activation.
        Haptics.welcomeActivation(context)
        launch { glow.animateTo(0.6f, tween((1200 * k).toInt())) }
        draw.animateTo(1f, tween((1250 * k).toInt(), easing = FastOutSlowInEasing))
        // Stage 3: the S is complete.
        Haptics.welcomeReveal(context)
        launch { ring.animateTo(1f, tween((750 * k).toInt(), easing = FastOutSlowInEasing)) }
        launch { spark.animateTo(1.25f, tween((220 * k).toInt())); spark.animateTo(1f, tween((260 * k).toInt())) }
        launch { art.animateTo(1f, tween((520 * k).toInt(), easing = FastOutSlowInEasing)) }
        glow.animateTo(1.5f, tween((220 * k).toInt()))
        launch { glow.animateTo(0.85f, tween((420 * k).toInt())) }
        // Stage 4 and 5: name, tagline, greeting.
        delay((120 * k).toLong())
        Haptics.welcomeWordmark(context)
        WelcomeSound.speak()
        word.animateTo(1f, tween((520 * k).toInt(), easing = FastOutSlowInEasing))
        tag.animateTo(1f, tween((380 * k).toInt()))
        if (hello.isNotEmpty()) hi.animateTo(1f, tween((420 * k).toInt(), easing = FastOutSlowInEasing))
        // Stage 6: hold, then hand over (the caller fades this out over the Home screen).
        delay((520 * k).toLong())
        finish()
    }
    Box(
        Modifier.fillMaxSize()
            .background(Brush.verticalGradient(if (light) listOf(Color(0xFFF8FAFC), Color(0xFFE6EBF5)) else listOf(SaraBrand.NavyTop, SaraBrand.NavyBottom)))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { finish() },
        contentAlignment = Alignment.Center
    ) {
        // Ambient light and particles.
        Canvas(Modifier.fillMaxSize().graphicsLayer { alpha = bg.value }) {
            val c = Offset(size.width / 2, size.height * 0.42f)
            drawCircle(Brush.radialGradient(listOf(SaraBrand.Indigo.copy(alpha = if (light) 0.16f else 0.26f), SaraBrand.Violet.copy(alpha = 0.09f), Color.Transparent),
                center = c, radius = size.minDimension * 0.75f), radius = size.minDimension * 0.75f, center = c)
            val colors = listOf(SaraBrand.Cyan, SaraBrand.Blue, SaraBrand.Violet, SaraBrand.Pink)
            repeat(18) { i ->
                // Fixed, evenly spread positions (the same every launch) drifting slowly upward.
                val a = i * 2.39996f
                val r = (0.16f + (i % 8) * 0.055f) * size.minDimension
                val x = c.x + cos(a) * r
                val y = c.y + sin(a) * r * 0.9f - drift.value * (10f + i % 4 * 6f) * density
                drawCircle(colors[i % 4].copy(alpha = 0.3f + (i % 3) * 0.12f), radius = (1f + (i % 3) * 0.6f) * density, center = Offset(x, y))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(contentAlignment = Alignment.Center) {
                // Energy ring around the logo when it completes.
                Canvas(Modifier.size(250.dp)) {
                    if (ring.value > 0f && ring.value < 1f) drawCircle(
                        Brush.sweepGradient(listOf(SaraBrand.Cyan, SaraBrand.Violet, SaraBrand.Pink, SaraBrand.Cyan)),
                        radius = size.minDimension / 2 * (0.6f + 0.4f * ring.value), alpha = (1f - ring.value) * 0.6f, style = Stroke(2.dp.toPx())
                    )
                }
                // The traced circuit draws itself exactly where the artwork's tracks are; then the artwork (glass tile and
                // all) fades in over it, so the last frame is the approved logo itself.
                Canvas(Modifier.size(210.dp).graphicsLayer { alpha = 1f - art.value * 0.85f }.semantics { contentDescription = Brand.NAME }) {
                    with(SaraBrand) { drawMark(draw.value, glow.value, spark.value, light) }
                }
                androidx.compose.foundation.Image(
                    painter = androidx.compose.ui.res.painterResource(com.familyhub.app.R.drawable.sara_logo),
                    contentDescription = null,
                    modifier = Modifier.size(210.dp).graphicsLayer { alpha = art.value; scaleX = 0.96f + 0.04f * art.value; scaleY = scaleX }
                )
            }
            Spacer(Modifier.height(6.dp))
            SaraWordmark(36.sp, Modifier.graphicsLayer { alpha = word.value; translationY = (1 - word.value) * 18f * density }, sara = fg)
            Spacer(Modifier.height(8.dp))
            Text(Brand.TAGLINE, color = fg.copy(alpha = 0.72f), fontSize = 16.sp, letterSpacing = 0.5.sp,
                modifier = Modifier.graphicsLayer { alpha = tag.value })
            if (hello.isNotEmpty()) {
                Spacer(Modifier.height(26.dp))
                Text(hello, color = fg, fontSize = 20.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.3.sp,
                    modifier = Modifier.graphicsLayer { alpha = hi.value; translationY = (1 - hi.value) * 12f * density })
            }
        }
    }
}
