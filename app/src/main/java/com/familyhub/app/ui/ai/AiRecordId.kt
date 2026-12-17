package com.familyhub.app.ui.ai

/**
 * The record id an assistant card saves under. It is fixed for the card, so saving it again (Retry after a failed,
 * timed-out or cancelled save) overwrites the same record instead of adding a second copy.
 */
object AiRecordId {
    fun forAttempt(attemptId: String): String = "ai" + attemptId.filter { it.isLetterOrDigit() }.take(24)
}
