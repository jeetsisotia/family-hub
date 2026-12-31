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
        val rest: String,
        /** What is missing before a dose or a glass of water can be offered. Shown as it is. */
        val asks: List<String> = emptyList()
    )

    fun parse(text: String, medicines: List<Rec>, periodOngoing: Boolean, myName: String, now: Long = System.currentTimeMillis()): Result {
        val r = HealthPhrases.parse(text, medicines.map { it.str("title") }.filter { it.isNotBlank() }, periodOngoing, now)
        val zone = ZoneId.systemDefault()
        val asks = ArrayList<String>()
        val actions = r.found.mapNotNull { f ->
            var time = ""; var onlyMe = true; var whose = ""
            if (f.kind == "water" && f.day != java.time.Instant.ofEpochMilli(now).atZone(zone).toLocalDate()) {
                asks += "Water can be added for today only. Nothing was added."; return@mapNotNull null
            }
            if (f.kind == "medicine_taken") {
                val med = com.familyhub.app.health.DoseRules.pickMedicine(medicines, f.title, myName)
                // The dose goes into the medicine's own record: the card says when the family sees it, and whose medicine it is.
                onlyMe = med == null || med[com.familyhub.app.data.remote.PRIVATE_FLAG] == true
                whose = med?.str("memberName").orEmpty().trim().takeIf { !it.equals(myName.trim(), true) }.orEmpty()
                val answer = if (med == null || f.said == null) com.familyhub.app.health.SaidDose.Answer.Ask("More than one medicine is called ${f.title}. Nothing was added. Mark it in Health.")
                    else com.familyhub.app.health.SaidDose.find(med, f.said, now, zone)
                when (answer) {
                    is com.familyhub.app.health.SaidDose.Answer.Ask -> { asks += answer.text; return@mapNotNull null }
                    is com.familyhub.app.health.SaidDose.Answer.Dose -> time = answer.time.toString()
                    com.familyhub.app.health.SaidDose.Answer.Now -> Unit
                }
            }
            AiAction(kind = f.kind, title = f.title, dateMillis = f.day.atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),
                vitalKind = if (f.kind == "vital") f.title else "", value = f.value, flow = f.flow, symptoms = f.symptoms,
                minutes = f.minutes, count = f.count, time = time, member = whose, private = onlyMe, local = true)
        }
        return Result(actions, r.unclear, r.rest, asks)
    }
}
