package com.familyhub.app.core.theme

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.familyhub.app.core.brand.Brand
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** ALZÉRA brand colours (the icon's gradient). */
object BrandColors {
    // Midnight → aubergine → champagne gold.
    val Indigo = Color(0xFF141B33)
    val Violet = Color(0xFF3B2A5C)
    val Coral = Color(0xFFC9A35B)
    /** The brand gradient in the chosen theme's colours. */
    val gradient get() = Palettes.accentNow().let { a -> Brush.linearGradient(listOf(androidx.compose.ui.graphics.lerp(a, Color.Black, 0.75f), androidx.compose.ui.graphics.lerp(a, Color.Black, 0.45f), a)) }
    /** Accent per space: Personal is violet-blue, Family is warm coral. */
    val Personal = Color(0xFF2E3D66)
    val Family = Color(0xFFA4673F)
}

/**
 * The ALZÉRA mark drawn in code, so it can animate: [tile] scales the gradient tile, [draw] traces the "A",
 * [orbit] traces the ring around it and [star] pops the star in. All 0..1. Coordinates match the launcher icon.
 */
@Composable
fun AlzeraMark(size: Dp, tile: Float = 1f, draw: Float = 1f, orbit: Float = 1f, star: Float = 1f, modifier: Modifier = Modifier) {
    Canvas(modifier.size(size).semantics { contentDescription = Brand.NAME }) {
        val u = this.size.width / 108f
        // The icon's visible area: a rounded square (like a launcher mask).
        scale(0.72f + 0.28f * tile) {
            drawRoundRect(Brush.linearGradient(listOf(Color(0xFF0E1426), Color(0xFF1F1B35), Color(0xFF35283A))), topLeft = Offset(4 * u, 4 * u), size = Size(100 * u, 100 * u), cornerRadius = CornerRadius(30 * u),
                alpha = tile.coerceIn(0f, 1f))
        }
        if (tile < 0.2f) return@Canvas
        val a = Path().apply { moveTo(37 * u, 75 * u); lineTo(54 * u, 36 * u); lineTo(71 * u, 75 * u) }
        drawTrimmed(a, draw, Color(0xFFE3C27D), 7 * u)
        val ring = Path().apply { addOval(androidx.compose.ui.geometry.Rect(30 * u, 52.5f * u, 78 * u, 69.5f * u)) }
        rotate(-16f, pivot = Offset(54 * u, 61 * u)) { drawTrimmed(ring, orbit, Color(0xFFE3C27D).copy(alpha = 0.8f), 3.6f * u) }
        if (star > 0f) {
            val s = Path().apply {
                moveTo(54f, 22.5f); relativeLineTo(1.9f, 3.9f); relativeLineTo(4.2f, 0.6f); relativeLineTo(-3.05f, 3f); relativeLineTo(0.72f, 4.2f)
                relativeLineTo(-3.77f, -2f); relativeLineTo(-3.77f, 2f); relativeLineTo(0.72f, -4.2f); relativeLineTo(-3.05f, -3f); relativeLineTo(4.2f, -0.6f); close()
            }
            withScaled(u, star) { drawPath(s, Color(0xFFF4DFA8)) }
        }
    }
}

private fun DrawScope.withScaled(u: Float, k: Float, block: DrawScope.() -> Unit) {
    // Scale the 108-unit star path to the canvas, and pop it from its own centre.
    scale(u, u, pivot = Offset(0f, 0f)) {
        scale(k, k, pivot = Offset(54f, 28.5f)) { block() }
    }
}

private fun DrawScope.drawTrimmed(p: Path, t: Float, color: Color, width: Float) {
    if (t <= 0f) return
    val m = PathMeasure().apply { setPath(p, false) }
    val out = Path()
    m.getSegment(0f, m.length * t.coerceIn(0f, 1f), out, true)
    drawPath(out, color, style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round))
}

/**
 * Opening animation (about 1.1 s): the tile blooms, the "A" draws itself, the orbit sweeps round, the star pops,
 * then the name rises in letter by letter. Tap to skip. With "Remove animations" on, it shows briefly without motion.
 */
@Composable
fun AlzeraIntro(onFinished: () -> Unit) {
    val reduced = reducedMotion()
    val tile = remember { Animatable(if (reduced) 1f else 0f) }
    val draw = remember { Animatable(if (reduced) 1f else 0f) }
    val orbit = remember { Animatable(if (reduced) 1f else 0f) }
    val star = remember { Animatable(if (reduced) 1f else 0f) }
    val word = remember { Animatable(if (reduced) 1f else 0f) }
    var done by remember { mutableStateOf(false) }
    fun finish() { if (!done) { done = true; onFinished() } }
    LaunchedEffect(Unit) {
        if (reduced) { delay(350); finish(); return@LaunchedEffect }
        launch { tile.animateTo(1f, spring(dampingRatio = 0.6f, stiffness = 320f)) }
        delay(120)
        draw.animateTo(1f, tween(330, easing = FastOutSlowInEasing))
        launch { orbit.animateTo(1f, tween(300, easing = FastOutSlowInEasing)) }
        launch { delay(180); star.animateTo(1f, spring(dampingRatio = 0.4f, stiffness = 500f)) }
        delay(160)
        word.animateTo(1f, tween(360))
        delay(160)
        finish()
    }
    Box(
        Modifier.fillMaxSize().clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { finish() },
        contentAlignment = Alignment.Center
    ) {
        AuroraBackground()
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            AlzeraMark(120.dp, tile.value, draw.value, orbit.value, star.value)
            Spacer(Modifier.height(22.dp))
            Row {
                Brand.NAME.forEachIndexed { i, ch ->
                    val p = ((word.value * (Brand.NAME.length + 2)) - i).coerceIn(0f, 1f)
                    Text(ch.toString(), fontSize = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 3.sp,
                        color = MaterialTheme.colorScheme.onBackground,
                        modifier = Modifier.graphicsLayer { alpha = p; translationY = (1 - p) * 18f })
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(Brand.TAGLINE, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.6f),
                modifier = Modifier.graphicsLayer { alpha = word.value })
        }
    }
}
