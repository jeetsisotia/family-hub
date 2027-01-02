package com.familyhub.app.core.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type

/**
 * For a one-line field that gives up its focus when it is done. A real Enter key acts when it is let go: on the way down the
 * focus would move on to the Back button, and letting go would press that. The keyboard on the screen is not affected.
 */
fun Modifier.onEnterKey(action: () -> Unit): Modifier = onPreviewKeyEvent { e ->
    if (e.key != Key.Enter && e.key != Key.NumPadEnter) false else { if (e.type == KeyEventType.KeyUp) action(); true }
}
