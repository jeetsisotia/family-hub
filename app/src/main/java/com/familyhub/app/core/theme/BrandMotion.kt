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

/** SARAH AI brand colours (the icon's gradient). */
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
