package com.familyhub.app.ui.calls

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.delay

/**
 * A call screen must never have the keyboard over it, and must not hand focus back to a chat box underneath
 * (which would pop the keyboard up again). On show, and whenever [key] changes, it drops focus, hides the keyboard
 * (a few times, because a focused field can re-show it a moment later) and takes focus itself.
 */
@Composable
fun Modifier.closeKeyboardForCall(key: Any?): Modifier {
    val focus = LocalFocusManager.current
    val view = LocalView.current
    val requester = remember { FocusRequester() }
    LaunchedEffect(key) {
        repeat(4) {
            focus.clearFocus(force = true)
            try {
                (view.context.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
                    .hideSoftInputFromWindow(view.windowToken, 0)
                ViewCompat.getWindowInsetsController(view)?.hide(WindowInsetsCompat.Type.ime())
            } catch (_: Exception) { }
            delay(150)
        }
        try { requester.requestFocus() } catch (_: Exception) { }
    }
    return this.focusRequester(requester).focusable()
}

/** Emulator check: a focused text field with the keyboard open, then a call screen appears over it. */
@Composable
fun CallKeyboardDemo() {
    val requester = remember { FocusRequester() }
    var text by remember { mutableStateOf("") }
    var call by remember { mutableStateOf(false) }
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { delay(800); requester.requestFocus(); keyboard?.show(); delay(5000); call = true }
    Box(Modifier.fillMaxSize()) {
        OutlinedTextField(text, { text = it }, modifier = Modifier.statusBarsPadding().padding(top = 24.dp).focusRequester(requester), label = { Text("Message") })
        if (call) Box(Modifier.fillMaxSize().background(Color.Black).closeKeyboardForCall(Unit)) {
            Text("CALL SCREEN", color = Color.White)
        }
    }
}
