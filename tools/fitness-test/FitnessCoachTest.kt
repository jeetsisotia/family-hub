package com.familyhub.app.fitness

fun main() {
    fun check(ok: Boolean, message: String) { if (!ok) error("FAIL: $message") else println("PASS: $message") }
    val base = FitnessProfile(30, 172.0, 74.0, "Improve fitness", "Beginner", "Home", 3, 30, setOf("Bodyweight"), emptySet())
    val home = FitnessCoachLogic.build(base)
    check(home.sessions.size == 3, "creates the selected number of weekly sessions")
    check(home.sessions.all { it.exercises.isNotEmpty() }, "home plan has suitable bodyweight exercises")
    check(home.sessions.flattenExercises().all { "Gym machines" !in it.move.equipment && "Barbell" !in it.move.equipment }, "home plan does not require gym-only equipment")
    val knee = FitnessCoachLogic.build(base.copy(limitations = setOf("Knee")))
    check(knee.sessions.flattenExercises().none { "Knee" in it.move.avoid }, "excludes exercises tagged for selected knee limitation")
    val back = FitnessCoachLogic.build(base.copy(limitations = setOf("Back")))
    check(back.sessions.flattenExercises().none { "Back" in it.move.avoid }, "excludes exercises tagged for selected back limitation")
    val outdoor = FitnessCoachLogic.build(base.copy(setting = "Outdoor", goal = "Improve stamina"))
    check(outdoor.cardioMinutes > 0, "adds optional cardio for stamina goal when a cardio option exists")
    val advanced = FitnessCoachLogic.build(base.copy(level = "Advanced", daysPerWeek = 5, sessionMinutes = 60))
    check(advanced.sessions.size == 5 && advanced.sessions.first().exercises.all { it.sets == 4 }, "adapts schedule and set volume to advanced profile")
    check(runCatching { FitnessCoachLogic.build(base.copy(age = 12)) }.isFailure, "rejects invalid age")
    check(runCatching { FitnessCoachLogic.build(base.copy(daysPerWeek = 7)) }.isFailure, "rejects invalid training-day count")
    val minor = FitnessCoachLogic.build(base.copy(age = 16, setting = "Gym", equipment = setOf("Dumbbells", "Gym machines")))
    check(minor.safetyNote.contains("under 18"), "adds age-appropriate safety guidance for minors")
    check(minor.sessions.flattenExercises().none { "Dumbbells" in it.move.equipment || "Gym machines" in it.move.equipment }, "limits under-18 plans to bodyweight movements")
    val mobility = FitnessCoachLogic.build(base.copy(goal = "Mobility & flexibility"))
    check(mobility.sessions.flattenExercises().all { it.move.focus == "Mobility" }, "mobility goal selects mobility-focused movements")
    println("Fitness coach checks: 12 passed")
}

private fun FitnessSession.flattenExercises() = exercises
private fun List<FitnessSession>.flattenExercises() = flatMap { it.exercises }
