package com.familyhub.app.ui.auth

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.familyhub.app.core.theme.AccentCard
import com.familyhub.app.core.theme.AppLogo
import com.familyhub.app.core.theme.GlassCard
import com.familyhub.app.core.theme.glass
import kotlinx.coroutines.delay

private data class Feature(val label: String, val icon: ImageVector)

private val features = listOf(
    Feature("Calendar", Icons.Outlined.CalendarMonth),
    Feature("Finance", Icons.Outlined.AccountBalanceWallet),
    Feature("Reminders", Icons.Outlined.NotificationsActive),
    Feature("Documents", Icons.Outlined.FolderShared),
    Feature("Health", Icons.Outlined.Favorite),
    Feature("Travel", Icons.Outlined.FlightTakeoff)
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LoginScreen(
    isLoading: Boolean,
    errorMessage: String?,
    onGoogleSignInClick: () -> Unit,
    onOpenLegalDoc: (String) -> Unit,
    enterDelayMillis: Int = 0
) {
    // Everything slides and fades in one after another when the screen opens.
    var started by remember { mutableStateOf(false) }
    val startDelay = remember { enterDelayMillis }
    LaunchedEffect(Unit) {
        delay(startDelay.toLong())
        started = true
    }
    var legalAccepted by remember { mutableStateOf(false) }
    val float = rememberInfiniteTransition(label = "float")
    val bob = float.animateFloat(
        initialValue = -6f,
        targetValue = 6f,
        animationSpec = infiniteRepeatable(tween(2600), RepeatMode.Reverse),
        label = "bob"
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // The top part scrolls on small phones, so the sign-in button below always stays visible.
        BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .heightIn(min = maxHeight),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            AnimatedVisibility(
                visible = started,
                enter = fadeIn(tween(500)) + scaleIn(tween(650), initialScale = 0.6f)
            ) {
                AppLogo(
                    size = 112.dp,
                    modifier = Modifier.graphicsLayer { translationY = bob.value * density }
                )
            }
            Spacer(modifier = Modifier.height(26.dp))
            AnimatedVisibility(
                visible = started,
                enter = fadeIn(tween(500, delayMillis = 150)) +
                    slideInVertically(tween(500, delayMillis = 150)) { it / 2 }
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = com.familyhub.app.core.brand.Brand.NAME,
                        style = MaterialTheme.typography.displaySmall,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = com.familyhub.app.core.brand.Brand.FAMILY,
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = com.familyhub.app.core.brand.Brand.TAGLINE + "\nFamily, money, health, documents, AI and your apps together.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.65f),
                        textAlign = TextAlign.Center
                    )
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
            AnimatedVisibility(
                visible = started,
                enter = fadeIn(tween(600, delayMillis = 320)) +
                    slideInVertically(tween(600, delayMillis = 320)) { it / 2 }
            ) {
                // Pills wrap onto the next line instead of squeezing on narrow screens.
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    features.forEach { FeaturePill(it) }
                }
            }
        }
        }

        Spacer(modifier = Modifier.height(12.dp))

        AnimatedVisibility(
            visible = started,
            enter = fadeIn(tween(600, delayMillis = 480)) +
                slideInVertically(tween(600, delayMillis = 480)) { it }
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                if (errorMessage != null) {
                    GlassCard(
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.ErrorOutline,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = errorMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                        .toggleable(value = legalAccepted, role = Role.Checkbox, onValueChange = { legalAccepted = it })
                        .padding(vertical = 8.dp)
                ) {
                    Checkbox(checked = legalAccepted, onCheckedChange = null)
                    Text("I agree to the Terms & Conditions and acknowledge the Privacy Notice. Optional AI and device permissions are separate.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(start = 12.dp))
                }
                AccentCard(
                    onClick = onGoogleSignInClick.takeIf { legalAccepted && !isLoading },
                    shape = RoundedCornerShape(20.dp),
                    modifier = Modifier.fillMaxWidth().height(60.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (isLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(22.dp),
                                strokeWidth = 2.5.dp,
                                color = Color.White
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Text("Signing in...", style = MaterialTheme.typography.titleMedium, color = Color.White)
                        } else {
                            Icon(Icons.Outlined.AccountCircle, contentDescription = null, tint = Color.White)
                            Spacer(modifier = Modifier.width(12.dp))
                            Text("Continue with Google", style = MaterialTheme.typography.titleMedium, color = Color.White)
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Outlined.Lock,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.5f),
                        modifier = Modifier.size(14.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Private to your family",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onBackground.copy(alpha = 0.55f)
                    )
                }
                Row(horizontalArrangement = Arrangement.Center) {
                    TextButton(onClick = { onOpenLegalDoc("privacy") }) {
                        Text("Privacy Policy", style = MaterialTheme.typography.labelMedium)
                    }
                    Text("•", modifier = Modifier.align(Alignment.CenterVertically))
                    TextButton(onClick = { onOpenLegalDoc("terms") }) {
                        Text("Terms of Service", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}

@Composable
private fun FeaturePill(feature: Feature) {
    Row(
        modifier = Modifier
            .glass(RoundedCornerShape(50))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = feature.icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(16.dp)
        )
        Spacer(modifier = Modifier.width(6.dp))
        Text(
            text = feature.label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            softWrap = false
        )
    }
}
