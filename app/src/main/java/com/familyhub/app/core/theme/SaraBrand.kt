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
 * The SARA AI identity in code: a hexagonal capital "S" made of five parallel circuit-board tracks with end nodes and
 * vias, cyan to indigo to pink, with two warm light flares, on an iPhone-style glass navy tile. The geometry is the
 * launcher icon's (docs/brand/gen4.py), in a 108-unit box, so the in-app mark, the animation and the icon match.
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

    /** Track points (x, y pairs) in the 108-unit icon box, top end first. */
    val TRACKS: List<FloatArray> = listOf(
        floatArrayOf(68.2f, 41f, 68.2f, 34.87f, 54f, 26.41f, 39.8f, 34.87f, 39.8f, 40.52f, 81.8f, 58.52f, 81.8f, 80.87f, 54f, 97.41f, 26.2f, 80.87f, 26.2f, 73f),
        floatArrayOf(71.6f, 39f, 71.6f, 32.93f, 54f, 22.46f, 36.4f, 32.93f, 36.4f, 42.76f, 78.4f, 60.76f, 78.4f, 78.93f, 54f, 93.46f, 29.6f, 78.93f, 29.6f, 71f),
        floatArrayOf(75f, 37f, 75f, 31f, 54f, 18.5f, 33f, 31f, 33f, 45f, 75f, 63f, 75f, 77f, 54f, 89.5f, 33f, 77f, 33f, 69f),
        floatArrayOf(78.4f, 35f, 78.4f, 29.07f, 54f, 14.54f, 29.6f, 29.07f, 29.6f, 47.24f, 71.6f, 65.24f, 71.6f, 75.07f, 54f, 85.54f, 36.4f, 75.07f, 36.4f, 67f),
        floatArrayOf(81.8f, 33f, 81.8f, 27.13f, 54f, 10.59f, 26.2f, 27.13f, 26.2f, 49.48f, 68.2f, 67.48f, 68.2f, 73.13f, 54f, 81.59f, 39.8f, 73.13f, 39.8f, 67f)
    )
    /** Vias (rings on a track) and how far along that track they sit; they light when the light passes. */
    data class Via(val track: Int, val at: Float, val c: Offset)
    val VIAS = listOf(
        Via(1, 0.193f, Offset(46.08f, 27.17f)), Via(3, 0.387f, Offset(29.6f, 38.15f)), Via(2, 0.445f, Offset(45.6f, 50.4f)), Via(1, 0.459f, Offset(62.44f, 53.92f)), Via(3, 0.791f, Offset(62.8f, 80.31f)), Via(2, 0.871f, Offset(46.65f, 85.12f))
    )
    /** Warm light flares (centre, size), shown when the S is complete. */
    val FLARES = listOf(Offset(76f, 29f) to 4.2f, Offset(31f, 79.5f) to 3.6f)
    /** The mark sits at 76% (86% on the in-app tile) so it stays inside every launcher mask, as in the icon. */
    const val SCALE = 0.76f

    fun gradient(u: Float) = Brush.linearGradient(listOf(Ice, Cyan, Indigo, Pink), start = Offset(54 * u, 18 * u), end = Offset(54 * u, 90 * u))
    /** Light mode (titanium-white backgrounds): the same S in navy and blue with violet accents. */
    fun lightGradient(u: Float) = Brush.linearGradient(listOf(Color(0xFF0891B2), Color(0xFF2563EB), Color(0xFF1E3A8A), Color(0xFF7C3AED)), start = Offset(54 * u, 18 * u), end = Offset(54 * u, 90 * u))
    @Volatile private var nodeFill = Navy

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

    private fun star(c: Offset, r: Float, u: Float) = Path().apply {
        val k = 0.3f
        moveTo(c.x * u, (c.y - r) * u)
        quadraticTo((c.x + k) * u, (c.y - k) * u, (c.x + r) * u, c.y * u)
        quadraticTo((c.x + k) * u, (c.y + k) * u, c.x * u, (c.y + r) * u)
        quadraticTo((c.x - k) * u, (c.y + k) * u, (c.x - r) * u, c.y * u)
        quadraticTo((c.x - k) * u, (c.y - k) * u, c.x * u, (c.y - r) * u)
        close()
    }

    /** Progress of track [i] when the whole drawing is at [draw]: the middle track leads, the outer ones follow. */
    private fun trackT(i: Int, draw: Float): Float { val d = kotlin.math.abs(i - 2) * 0.06f; return ((draw - d) / (1f - 0.12f)).coerceIn(0f, 1f) }

    private fun DrawScope.ring(c: Offset, r: Float, w: Float, brush: Brush, u: Float, alpha: Float) {
        drawCircle(nodeFill, radius = r * u, center = Offset(c.x * u, c.y * u), alpha = alpha)
        drawCircle(brush, radius = r * u, center = Offset(c.x * u, c.y * u), alpha = alpha, style = Stroke(w * u))
    }

    /**
     * Draws the mark. [tile] shows the glass navy tile with its sheen, wave and gradient rim (0 = none, for the
     * full-screen animation), [draw] traces the tracks (0..1), [glow] adds the soft light (0..1.5), [spark] the flares.
     */
    fun DrawScope.drawMark(tile: Float, draw: Float, glow: Float, spark: Float = 1f, light: Boolean = false) {
        val u = size.width / 108f
        // The launcher icon and the in-app tile are always the navy glass version; only the bare mark changes in light mode.
        val lightMark = light && tile <= 0f
        nodeFill = if (lightMark) Color.White else Navy
        var scaleMark = SCALE
        if (tile > 0f) {
            scaleMark = 0.86f
            val a = tile.coerceIn(0f, 1f)
            val tl = Offset(6 * u, 6 * u); val sz = Size(96 * u, 96 * u); val cr = CornerRadius(26 * u)
            drawRoundRect(Brush.linearGradient(listOf(Color(0xFF14307A), Navy, Color(0xFF2B1466)), start = tl, end = Offset(102 * u, 102 * u)), topLeft = tl, size = sz, cornerRadius = cr, alpha = a)
            drawRoundRect(Brush.radialGradient(listOf(Color(0xFF2563EB).copy(alpha = 0.45f), Color(0xFF4338CA).copy(alpha = 0.15f), Color.Transparent), center = Offset(54 * u, 54 * u), radius = 40 * u),
                topLeft = tl, size = sz, cornerRadius = cr, alpha = a)
            val clip = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(6 * u, 6 * u, 102 * u, 102 * u, cr)) }
            clipPath(clip) {
                val sheen = Path().apply { moveTo(6 * u, 58 * u); cubicTo(20 * u, 42 * u, 34 * u, 20 * u, 58 * u, 6 * u); lineTo(6 * u, 6 * u); close() }
                drawPath(sheen, Brush.linearGradient(listOf(Color(0xFFE0F2FE).copy(alpha = 0.30f), Color.Transparent), start = tl, end = Offset(40 * u, 40 * u)), alpha = a)
                val wave = Path().apply { moveTo(6 * u, 102 * u); lineTo(6 * u, 82 * u); cubicTo(24 * u, 68 * u, 36 * u, 72 * u, 48 * u, 86 * u); cubicTo(60 * u, 100 * u, 84 * u, 98 * u, 102 * u, 80 * u); lineTo(102 * u, 102 * u); close() }
                drawPath(wave, Brush.linearGradient(listOf(Cyan.copy(alpha = 0.22f), Color(0xFFC084FC).copy(alpha = 0.22f)), start = Offset(6 * u, 102 * u), end = Offset(102 * u, 6 * u)), alpha = a)
            }
            drawRoundRect(Brush.linearGradient(listOf(Color(0xFF7DD3FC), Blue, Violet, Color(0xFFF0ABFC)), start = tl, end = Offset(102 * u, 102 * u)),
                topLeft = Offset(6.6f * u, 6.6f * u), size = Size(94.8f * u, 94.8f * u), cornerRadius = CornerRadius(25.4f * u), alpha = a, style = Stroke(1.4f * u))
        }
        scale(scaleMark, pivot = Offset(54 * u, 54 * u)) {
            val brush = if (lightMark) lightGradient(u) else gradient(u)
            TRACKS.forEachIndexed { i, pts ->
                val t = trackT(i, draw)
                val p = path(pts, u)
                if (glow > 0f) trimmed(p, t, brush, 3.6f * u, alpha = (0.3f * glow).coerceAtMost(0.55f))
                trimmed(p, t, brush, 1.75f * u)
                // End nodes: the top one lights as the track starts, the bottom one when the light arrives.
                val start = (t * 10f).coerceAtMost(1f); val end = ((t - 0.97f) * 33f).coerceIn(0f, 1f)
                if (start > 0f) ring(Offset(pts[0], pts[1]), 1.7f, 1.15f, brush, u, start)
                if (end > 0f) ring(Offset(pts[pts.size - 2], pts[pts.size - 1]), 1.7f, 1.15f, brush, u, end)
            }
            VIAS.forEach { v ->
                val lit = ((trackT(v.track, draw) - v.at) * 14f).coerceIn(0f, 1f)
                if (lit > 0f) {
                    ring(v.c, 1.6f, 1.2f, brush, u, lit)
                    if (glow > 0f) drawCircle((if (lightMark) Blue else Cyan).copy(alpha = 0.18f * glow * lit), radius = 3f * u, center = Offset(v.c.x * u, v.c.y * u))
                }
            }
            if (spark > 0f) FLARES.forEach { (c, r) ->
                val k = spark.coerceIn(0f, 1.3f)
                val cc = Offset(c.x * u, c.y * u)
                drawCircle(Brush.radialGradient(listOf(Flare.copy(alpha = 0.95f), Color(0xFFFB923C).copy(alpha = 0.35f), Color.Transparent), center = cc, radius = r * 1.1f * u * k),
                    radius = r * 1.1f * u * k, center = cc, alpha = k.coerceAtMost(1f))
                scale(k, pivot = cc) { drawPath(star(c, r * 1.3f, u), Color(0xFFFFEDD5), alpha = k.coerceAtMost(1f)) }
            }
        }
    }
}

/** The SARA AI mark (static), for the sign-in screen, Settings and anywhere a logo is shown. */
@Composable
fun SaraMark(size: Dp, modifier: Modifier = Modifier, tile: Boolean = true) {
    Canvas(modifier.size(size).semantics { contentDescription = Brand.NAME }) {
        with(SaraBrand) { drawMark(if (tile) 1f else 0f, 1f, 0.8f, 1f) }
    }
}

/** "SARA" in silver-white and "AI" in a cyan-to-purple gradient. */
@Composable
fun SaraWordmark(fontSize: androidx.compose.ui.unit.TextUnit, modifier: Modifier = Modifier, sara: Color = SaraBrand.Silver) {
    val text = buildAnnotatedString {
        withStyle(SpanStyle(color = sara)) { append("SARA ") }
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
 * glows, an energy ring spreads and the sparkles pop (a strong haptic), 4. "SARA" silver + "AI" gradient rises in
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
    val ring = remember { Animatable(0f) }
    val word = remember { Animatable(if (reduced) 1f else 0f) }
    val tag = remember { Animatable(if (reduced) 1f else 0f) }
    val hi = remember { Animatable(if (reduced) 1f else 0f) }
    val drift = remember { Animatable(0f) }
    var done by remember { mutableStateOf(false) }
    fun finish() { if (!done) { done = true; WelcomePrefs.markSeen(context); onFinished() } }
    LaunchedEffect(Unit) {
        if (reduced) { Haptics.welcomeReveal(context); delay(if (hello.isNotEmpty()) 1100 else 700); finish(); return@LaunchedEffect }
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
        glow.animateTo(1.5f, tween((220 * k).toInt()))
        launch { glow.animateTo(0.85f, tween((420 * k).toInt())) }
        // Stage 4 and 5: name, tagline, greeting.
        delay((120 * k).toLong())
        Haptics.welcomeWordmark(context)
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
                Canvas(Modifier.size(240.dp)) {
                    if (ring.value > 0f && ring.value < 1f) drawCircle(
                        Brush.sweepGradient(listOf(SaraBrand.Cyan, SaraBrand.Violet, SaraBrand.Pink, SaraBrand.Cyan)),
                        radius = size.minDimension / 2 * (0.6f + 0.4f * ring.value), alpha = (1f - ring.value) * 0.6f, style = Stroke(2.dp.toPx())
                    )
                }
                Canvas(Modifier.size(200.dp).semantics { contentDescription = Brand.NAME }) {
                    with(SaraBrand) { drawMark(0f, draw.value, glow.value, spark.value, light) }
                }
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
