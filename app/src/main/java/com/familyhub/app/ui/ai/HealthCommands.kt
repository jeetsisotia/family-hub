package com.familyhub.app.ui.ai

import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.HealthPhrases
import com.familyhub.app.ui.modules.str
import java.time.ZoneId

/**
 * Health sentences understood on the phone, so period, medicine, readings and similar details are never sent to the AI.
 * HealthPhrases reads them; here they become the cards the person confirms.
 */
object HealthCommands {
    data class Result(
        /** Actions understood on the phone. */
        val actions: List<AiAction>,
        /** Health sentences that could not be understood (kept on the phone, not sent anywhere). */
        val notUnderstood: List<String>,
        /** Everything else, which may go to the AI. */
        val rest: String
    )

    fun parse(text: String, medicines: List<Rec>, periodOngoing: Boolean, now: Long = System.currentTimeMillis()): Result {
        val r = HealthPhrases.parse(text, medicines.map { it.str("title") }.filter { it.isNotBlank() }, periodOngoing, now)
        return Result(r.found.map { f ->
            AiAction(kind = f.kind, title = f.title, dateMillis = f.day.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),
                vitalKind = if (f.kind == "vital") f.title else "", value = f.value, flow = f.flow, symptoms = f.symptoms,
                minutes = f.minutes, count = f.count, private = true, local = true)
        }, r.unclear, r.rest)
    }
}
