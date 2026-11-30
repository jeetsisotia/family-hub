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

/** SARA brand colours (the icon's gradient). */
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
 * The SARA mark drawn in code, so it can animate: [tile] scales the gradient tile, [draw] traces the "S",
 * [orbit] traces the spark's halo and [star] pops the spark in. All 0..1. Coordinates match the launcher icon.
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
        // The SARA "S": the same curve as the launcher icon, drawn in, then the spark and its halo.
        val sPath = Path().apply {
            moveTo(66.5f * u, 39.5f * u)
            cubicTo(63f * u, 33.5f * u, 48f * u, 32f * u, 44.5f * u, 40.5f * u)
            cubicTo(41f * u, 49f * u, 67f * u, 50.5f * u, 67f * u, 63f * u)
            cubicTo(67f * u, 74.5f * u, 48.5f * u, 77.5f * u, 41.5f * u, 69.5f * u)
        }
        drawTrimmed(sPath, draw, Color(0xFFE3C27D), 7.5f * u)
        val halo = Path().apply { addOval(androidx.compose.ui.geometry.Rect(66 * u, 24 * u, 80 * u, 38 * u)) }
        drawTrimmed(halo, orbit, Color(0xFFF4DFA8).copy(alpha = 0.35f), 1.4f * u)
        if (star > 0f) drawCircle(Color(0xFFF4DFA8), radius = 3.6f * u * star, center = Offset(73 * u, 31 * u))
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
 * Opening animation (about 1.1 s): the tile blooms, the "S" draws itself, the halo sweeps round, the spark pops,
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
