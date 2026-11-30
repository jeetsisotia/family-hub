package com.familyhub.app.fitness

/**
 * Private, deterministic fitness-plan builder. It deliberately has no network or AI dependency:
 * age, body measurements and injury limitations must never be sent to a model.
 */
data class FitnessProfile(
    val age: Int,
    val heightCm: Double?,
    val weightKg: Double?,
    val goal: String,
    val level: String,
    val setting: String,
    val daysPerWeek: Int,
    val sessionMinutes: Int,
    val equipment: Set<String>,
    val limitations: Set<String>
)

data class FitnessMove(
    val name: String,
    val equipment: Set<String>,
    val focus: String,
    val avoid: Set<String>,
    val alternative: String
)

data class FitnessPrescription(
    val move: FitnessMove,
    val sets: Int,
    val reps: String
)

data class FitnessSession(
    val title: String,
    val focus: String,
    val exercises: List<FitnessPrescription>
)

data class FitnessPlan(
    val sessions: List<FitnessSession>,
    val cardioMinutes: Int,
    val recoveryNote: String,
    val nutritionNote: String,
    val safetyNote: String
)

object FitnessCoachLogic {
    private const val BODY = "Bodyweight"
    private val catalog = listOf(
        FitnessMove("Chair squat", setOf(BODY), "Legs", setOf("Knee"), "Glute bridge or pain-free sit-to-stand with support"),
        FitnessMove("Glute bridge", setOf(BODY), "Glutes", setOf("Back"), "Standing hip extension while holding support"),
        FitnessMove("Wall push-up", setOf(BODY), "Chest", setOf("Shoulder", "Wrist"), "Pain-free isometric chest press only if cleared"),
        FitnessMove("Bird dog", setOf(BODY), "Core", setOf("Back", "Wrist"), "Seated abdominal brace"),
        FitnessMove("Dead bug", setOf(BODY), "Core", setOf("Back"), "Seated abdominal brace"),
        FitnessMove("Standing calf raise", setOf(BODY), "Calves", setOf("Ankle"), "Seated calf raise if comfortable"),
        FitnessMove("Supported hip hinge", setOf(BODY), "Posterior chain", setOf("Back"), "Glute bridge if comfortable"),
        FitnessMove("March in place", setOf(BODY), "Cardio", setOf("Knee", "Ankle"), "Seated marching"),
        FitnessMove("Brisk walk", setOf(BODY, "Outdoor", "Treadmill"), "Cardio", setOf("Knee", "Ankle"), "Easy flat walk only if pain-free"),
        FitnessMove("Resistance-band row", setOf("Resistance bands"), "Back", setOf("Shoulder"), "Gentle band pull-apart only if cleared"),
        FitnessMove("Dumbbell row", setOf("Dumbbells"), "Back", setOf("Back", "Shoulder"), "Resistance-band row with light tension"),
        FitnessMove("Dumbbell floor press", setOf("Dumbbells"), "Chest", setOf("Shoulder", "Wrist"), "Wall push-up only if pain-free"),
        FitnessMove("Goblet squat", setOf("Dumbbells", "Kettlebell"), "Legs", setOf("Knee", "Back"), "Chair squat if pain-free"),
        FitnessMove("Lat pulldown", setOf("Gym machines"), "Back", setOf("Shoulder"), "Light resistance-band row"),
        FitnessMove("Seated cable row", setOf("Gym machines"), "Back", setOf("Shoulder"), "Light resistance-band row"),
        FitnessMove("Leg press", setOf("Gym machines"), "Legs", setOf("Knee", "Back"), "Pain-free chair squat with support"),
        FitnessMove("Stationary cycling", setOf("Bike", "Gym machines"), "Cardio", setOf("Knee"), "Easy flat walk if pain-free"),
        FitnessMove("Treadmill walk", setOf("Treadmill", "Gym machines"), "Cardio", setOf("Knee", "Ankle"), "Seated marching"),
        FitnessMove("Dumbbell shoulder press", setOf("Dumbbells"), "Shoulders", setOf("Shoulder", "Back"), "Skip overhead work; choose a pain-free chest exercise"),
        FitnessMove("Barbell deadlift", setOf("Barbell"), "Posterior chain", setOf("Back", "Knee"), "Supported hip hinge only if cleared"),
        FitnessMove("Seated cat-cow", setOf(BODY), "Mobility", setOf("Back"), "Gentle seated breathing and posture reset"),
        FitnessMove("Standing hip flexor stretch", setOf(BODY), "Mobility", setOf("Knee"), "Seated hip flexor stretch"),
        FitnessMove("Chest opener stretch", setOf(BODY), "Mobility", setOf("Shoulder"), "Gentle shoulder blade squeezes"),
        FitnessMove("Seated hamstring stretch", setOf(BODY), "Mobility", setOf("Back"), "Gentle seated leg extension"),
        FitnessMove("Ankle circles", setOf(BODY), "Mobility", setOf("Ankle"), "Gentle toe movement while seated")
    )

    fun build(profile: FitnessProfile): FitnessPlan {
        require(profile.age in 13..100) { "Enter an age from 13 to 100." }
        require(profile.daysPerWeek in 2..6) { "Choose 2 to 6 training days." }
        require(profile.sessionMinutes in 15..120) { "Choose a session length from 15 to 120 minutes." }
        val sets = when (profile.level.lowercase()) {
            "beginner" -> 2
            "advanced" -> 4
            else -> 3
        }
        val reps = when (profile.goal.lowercase()) {
            "strength" -> "5–8"
            "build muscle" -> "8–12"
            "mobility & flexibility" -> "30–45 sec, controlled"
            else -> "8–12, comfortable pace"
        }
        val equipment = if (profile.age < 18) setOf(BODY) else profile.equipment + BODY + if (profile.setting == "Outdoor") setOf("Outdoor") else emptySet()
        val candidates = catalog.filter { move ->
            move.equipment.any { it in equipment } && move.avoid.none { it in profile.limitations }
        }.distinctBy { it.name }
        val mobilityGoal = profile.goal == "Mobility & flexibility"
        val strength = candidates.filter { it.focus != "Cardio" && (if (mobilityGoal) it.focus == "Mobility" else it.focus != "Mobility") }
        val cardio = candidates.filter { it.focus == "Cardio" }
        val focusOrder = listOf("Legs", "Chest", "Back", "Glutes", "Posterior chain", "Shoulders", "Core")
        val chosen = strength.sortedBy { focusOrder.indexOf(it.focus).let { i -> if (i < 0) 99 else i } }
        val dayNames = listOf("Workout A", "Workout B", "Workout C", "Workout D", "Workout E", "Workout F")
        val sessions = (0 until profile.daysPerWeek).map { day ->
            val rotation = if (chosen.isEmpty()) emptyList() else (0 until minOf(4, chosen.size)).mapNotNull { n ->
                chosen.getOrNull((day * 2 + n) % chosen.size)
            }.distinctBy { it.name }
            FitnessSession(
                title = dayNames[day],
                focus = if (profile.goal == "Build muscle") "Strength and muscle · controlled progression"
                    else if (profile.goal == "Weight management") "Full body · sustainable activity"
                    else if (profile.goal == "Mobility & flexibility") "Mobility · gentle range of motion"
                    else "Full body · steady progress",
                exercises = rotation.map { FitnessPrescription(it, sets, reps) }
            )
        }
        val cardioMinutes = when (profile.goal) {
            "Weight management", "Improve stamina" -> if (cardio.isEmpty()) 0 else minOf(25, (profile.sessionMinutes / 3).coerceAtLeast(10))
            else -> if (cardio.isEmpty()) 0 else minOf(15, (profile.sessionMinutes / 4).coerceAtLeast(8))
        }
        val ageNote = if (profile.age < 18) "Because you are under 18, avoid weight-loss targets and heavy unsupervised lifting; involve a parent/guardian and a qualified coach." else ""
        val limitationNote = if (profile.limitations.isNotEmpty()) "Movements tagged for your selected limitation have been excluded. This is not medical clearance; stop if you feel pain and consult a qualified clinician or physiotherapist before training around an injury." else "Start easy, use a comfortable range of motion, and stop if you feel pain, dizziness or unusual breathlessness."
        return FitnessPlan(
            sessions = sessions,
            cardioMinutes = cardioMinutes,
            recoveryNote = "Leave at least one recovery day between hard sessions. Increase repetitions or load gradually only when the current level feels controlled.",
            nutritionNote = "Build meals around vegetables/fruit, a protein source (dal, beans, paneer, curd, eggs, fish, chicken or soy), and high-fibre carbohydrates. Drink water regularly; avoid crash diets or unverified supplements.",
            safetyNote = listOf(ageNote, limitationNote).filter { it.isNotBlank() }.joinToString(" ")
        )
    }

    fun hasUsableExercises(plan: FitnessPlan): Boolean = plan.sessions.any { it.exercises.isNotEmpty() }
}
