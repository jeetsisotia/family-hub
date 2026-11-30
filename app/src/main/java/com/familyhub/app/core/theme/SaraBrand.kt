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
 * The SARA AI identity in code: a capital "S" made of three parallel circuit-board tracks with nodes, electric
 * cyan to blue to violet on midnight navy. The geometry is the launcher icon's (docs/brand/gen.py), in a 108-unit
 * box, so the in-app mark, the opening animation and the icon always match.
 */
object SaraBrand {
    val Navy = Color(0xFF070B1A)
    val NavyTop = Color(0xFF0A1024)
    val NavyBottom = Color(0xFF05070F)
    val Cyan = Color(0xFF22D3EE)
    val Blue = Color(0xFF3B82F6)
    val Violet = Color(0xFF7C3AED)
    val Purple = Color(0xFFA855F7)
    val Silver = Color(0xFFE5E7EB)

    /** Track points (x, y pairs) in the 108-unit icon box, top end first. */
    val TRACKS: List<FloatArray> = listOf(
        floatArrayOf(68f, 32.6f, 47.91f, 32.6f, 40.6f, 39.91f, 40.6f, 42.09f, 47.91f, 49.4f, 63.91f, 49.4f, 76.6f, 62.09f, 76.6f, 71.91f, 63.91f, 84.6f, 34f, 84.6f),
        floatArrayOf(72f, 28f, 46f, 28f, 36f, 38f, 36f, 44f, 46f, 54f, 62f, 54f, 72f, 64f, 72f, 70f, 62f, 80f, 38f, 80f),
        floatArrayOf(64f, 23.4f, 44.09f, 23.4f, 31.4f, 36.09f, 31.4f, 45.91f, 44.09f, 58.6f, 60.09f, 58.6f, 67.4f, 65.91f, 67.4f, 68.09f, 60.09f, 75.4f, 42f, 75.4f)
    )
    /** End nodes (start and end of each track) and the two vias on the middle track, with where along it they sit. */
    val END_NODES = listOf(Offset(68f, 32.6f), Offset(34f, 84.6f), Offset(72f, 28f), Offset(38f, 80f), Offset(64f, 23.4f), Offset(42f, 75.4f))
    val VIAS = listOf(Offset(41f, 49f) to 0.36f, Offset(67f, 59f) to 0.66f)
    /** The mark is drawn at 82% inside the icon so it stays in the launcher's safe zone. */
    const val SCALE = 0.82f

    fun gradient(u: Float) = Brush.linearGradient(listOf(Cyan, Blue, Purple), start = Offset(78 * u, 26 * u), end = Offset(30 * u, 84 * u))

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

    /**
     * Draws the mark. [tile] shows the navy tile (0 = none, for the full-screen animation), [draw] traces the tracks
     * (0..1, each track a little after the one before), [glow] adds the soft light around them (0..1+).
     */
    fun DrawScope.drawMark(tile: Float, draw: Float, glow: Float) {
        val u = size.width / 108f
        if (tile > 0f) {
            drawRoundRect(Brush.linearGradient(listOf(NavyTop, NavyBottom)), topLeft = Offset(4 * u, 4 * u), size = Size(100 * u, 100 * u),
                cornerRadius = CornerRadius(26 * u), alpha = tile.coerceIn(0f, 1f))
            drawRoundRect(Brush.radialGradient(listOf(Blue.copy(alpha = 0.28f), Violet.copy(alpha = 0.10f), Color.Transparent), center = Offset(54 * u, 56 * u), radius = 42 * u),
                topLeft = Offset(4 * u, 4 * u), size = Size(100 * u, 100 * u), cornerRadius = CornerRadius(26 * u), alpha = tile.coerceIn(0f, 1f))
        }
        scale(SCALE, pivot = Offset(54 * u, 54 * u)) {
            val brush = gradient(u)
            TRACKS.forEachIndexed { i, pts ->
                // Middle track first, then the outer two: the energy spreads outwards.
                val delayFrac = if (i == 1) 0f else 0.12f
                val t = ((draw - delayFrac) / (1f - delayFrac)).coerceIn(0f, 1f)
                val p = path(pts, u)
                if (glow > 0f) trimmed(p, t, brush, 6.5f * u, alpha = (0.22f * glow).coerceAtMost(0.45f))
                trimmed(p, t, brush, 2.5f * u)
            }
            // End nodes light when their track reaches them (start nodes at once, end nodes at the finish).
            END_NODES.forEachIndexed { i, c ->
                val track = i / 2
                val delayFrac = if (track == 1) 0f else 0.12f
                val t = ((draw - delayFrac) / (1f - delayFrac)).coerceIn(0f, 1f)
                val lit = if (i % 2 == 0) (t * 8f).coerceAtMost(1f) else ((t - 0.96f) * 25f).coerceIn(0f, 1f)
                if (lit > 0f) {
                    drawCircle(Navy, radius = 2.3f * u, center = Offset(c.x * u, c.y * u), alpha = lit)
                    drawCircle(brush, radius = 2.3f * u, center = Offset(c.x * u, c.y * u), alpha = lit, style = Stroke(1.5f * u))
                    if (glow > 0f) drawCircle(Cyan.copy(alpha = 0.18f * glow), radius = 4.2f * u, center = Offset(c.x * u, c.y * u))
                }
            }
            VIAS.forEach { (c, at) ->
                val lit = ((draw - at) * 12f).coerceIn(0f, 1f)
                if (lit > 0f) drawCircle(Color(0xFFE0F2FE), radius = 1.4f * u * (0.6f + 0.4f * lit), center = Offset(c.x * u, c.y * u), alpha = lit)
            }
        }
    }
}

/** The SARA AI mark (static), for the sign-in screen, Settings and anywhere a logo is shown. */
@Composable
fun SaraMark(size: Dp, modifier: Modifier = Modifier, tile: Boolean = true) {
    Canvas(modifier.size(size).semantics { contentDescription = Brand.NAME }) {
        with(SaraBrand) { drawMark(if (tile) 1f else 0f, 1f, 0.8f) }
    }
}

/** "SARA" in silver-white and "AI" in a cyan-to-purple gradient. */
@Composable
fun SaraWordmark(fontSize: androidx.compose.ui.unit.TextUnit, modifier: Modifier = Modifier) {
    val text = buildAnnotatedString {
        withStyle(SpanStyle(color = SaraBrand.Silver)) { append("SARA ") }
        withStyle(SpanStyle(brush = Brush.linearGradient(listOf(SaraBrand.Cyan, SaraBrand.Blue, SaraBrand.Purple)))) { append("AI") }
    }
    Text(text, modifier = modifier, style = TextStyle(fontSize = fontSize, fontWeight = FontWeight.SemiBold, letterSpacing = (fontSize.value * 0.12f).sp))
}

private object WelcomePrefs {
    fun seen(c: android.content.Context) = c.getSharedPreferences("family_hub_ui", android.content.Context.MODE_PRIVATE).getBoolean("welcome_seen", false)
    fun markSeen(c: android.content.Context) = c.getSharedPreferences("family_hub_ui", android.content.Context.MODE_PRIVATE).edit().putBoolean("welcome_seen", true).apply()
}

/**
 * Opening animation, after Android's own (static) launch screen:
 * 1. navy fades in with a few drifting particles, 2. the circuit tracks draw themselves and their nodes light
 * (long rising haptic as the circuit starts), 3. the full "S" glows once with a soft ring (strong haptic),
 * 4. "SARA AI" rises in (light tick), 5. the tagline fades in, 6. a short hold, then the Home screen fades in.
 * About 3.6 s the first time, about 1.9 s on later launches; tap to skip. With "Remove animations" on, the finished
 * logo shows for a moment without motion. It runs once per app start (the caller keeps that across screens).
 */
@Composable
fun SaraIntro(onFinished: () -> Unit) {
    val context = LocalContext.current
    val reduced = reducedMotion()
    val first = remember { !WelcomePrefs.seen(context) }
    val k = if (first) 1f else 0.52f   // later launches run about twice as fast
    val bg = remember { Animatable(if (reduced) 1f else 0f) }
    val draw = remember { Animatable(if (reduced) 1f else 0f) }
    val glow = remember { Animatable(if (reduced) 0.8f else 0f) }
    val ring = remember { Animatable(0f) }
    val word = remember { Animatable(if (reduced) 1f else 0f) }
    val tag = remember { Animatable(if (reduced) 1f else 0f) }
    val drift = remember { Animatable(0f) }
    var done by remember { mutableStateOf(false) }
    fun finish() { if (!done) { done = true; WelcomePrefs.markSeen(context); onFinished() } }
    LaunchedEffect(Unit) {
        if (reduced) { com.familyhub.app.core.theme.Haptics.welcomeReveal(context); delay(700); finish(); return@LaunchedEffect }
        launch { drift.animateTo(1f, tween((4000 * k).toInt(), easing = LinearEasing)) }
        bg.animateTo(1f, tween((450 * k).toInt()))
        // Stage 2: circuit activation.
        com.familyhub.app.core.theme.Haptics.welcomeActivation(context)
        draw.animateTo(1f, tween((1200 * k).toInt(), easing = FastOutSlowInEasing))
        // Stage 3: the S is complete.
        com.familyhub.app.core.theme.Haptics.welcomeReveal(context)
        launch { ring.animateTo(1f, tween((700 * k).toInt(), easing = FastOutSlowInEasing)) }
        glow.animateTo(1.4f, tween((220 * k).toInt()))
        launch { glow.animateTo(0.8f, tween((380 * k).toInt())) }
        // Stage 4 and 5: name, then tagline.
        delay((120 * k).toLong())
        com.familyhub.app.core.theme.Haptics.welcomeWordmark(context)
        word.animateTo(1f, tween((520 * k).toInt(), easing = FastOutSlowInEasing))
        tag.animateTo(1f, tween((420 * k).toInt()))
        // Stage 6: hold, then hand over (the caller fades this out over the Home screen).
        delay((480 * k).toLong())
        finish()
    }
    Box(
        Modifier.fillMaxSize()
            .background(Brush.verticalGradient(listOf(SaraBrand.NavyTop, SaraBrand.NavyBottom)))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { finish() },
        contentAlignment = Alignment.Center
    ) {
        // Ambient light and particles.
        Canvas(Modifier.fillMaxSize().graphicsLayer { alpha = bg.value }) {
            drawCircle(Brush.radialGradient(listOf(SaraBrand.Blue.copy(alpha = 0.22f), SaraBrand.Violet.copy(alpha = 0.08f), Color.Transparent),
                center = Offset(size.width / 2, size.height * 0.42f), radius = size.minDimension * 0.7f), radius = size.minDimension * 0.7f, center = Offset(size.width / 2, size.height * 0.42f))
            val colors = listOf(SaraBrand.Cyan, SaraBrand.Blue, SaraBrand.Purple)
            repeat(14) { i ->
                // Fixed, evenly spread positions (no randomness, so every launch looks the same) drifting slowly upward.
                val a = i * 2.39996f
                val r = (0.18f + (i % 7) * 0.06f) * size.minDimension
                val x = size.width / 2 + cos(a) * r
                val y = size.height * 0.42f + sin(a) * r * 0.9f - drift.value * (10f + i % 4 * 6f) * density
                drawCircle(colors[i % 3].copy(alpha = 0.35f + (i % 3) * 0.12f), radius = (1.2f + (i % 3) * 0.6f) * density, center = Offset(x, y))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(contentAlignment = Alignment.Center) {
                // Energy ring around the logo when it completes.
                Canvas(Modifier.size(220.dp)) {
                    if (ring.value > 0f && ring.value < 1f) drawCircle(
                        Brush.sweepGradient(listOf(SaraBrand.Cyan, SaraBrand.Purple, SaraBrand.Cyan)),
                        radius = size.minDimension / 2 * (0.62f + 0.38f * ring.value), alpha = (1f - ring.value) * 0.55f, style = Stroke(2.dp.toPx())
                    )
                }
                Canvas(Modifier.size(180.dp).semantics { contentDescription = Brand.NAME }) {
                    with(SaraBrand) { drawMark(0f, draw.value, glow.value) }
                }
            }
            Spacer(Modifier.height(10.dp))
            SaraWordmark(34.sp, Modifier.graphicsLayer { alpha = word.value; translationY = (1 - word.value) * 18f * density })
            Spacer(Modifier.height(8.dp))
            Text(Brand.TAGLINE, color = SaraBrand.Silver.copy(alpha = 0.7f), fontSize = 16.sp, letterSpacing = 0.5.sp,
                modifier = Modifier.graphicsLayer { alpha = tag.value })
        }
    }
}
