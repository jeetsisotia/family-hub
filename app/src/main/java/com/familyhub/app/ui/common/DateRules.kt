package com.familyhub.app.ui.common

/** Cross-field date checks shared by every module form (QA DATE-1). Pure Kotlin. */
object DateRules {
    /** (start key, end key) pairs used by the module definitions. */
    val PAIRS = listOf("startDateMillis" to "endDateMillis", "startMillis" to "endMillis")

    private const val DAY = 86_400_000L

    /**
     * A message when the end day is before the start day, else null. Same-day is allowed. Empty (null) dates are
     * not checked here: "required" is the form's own rule. [label] gives the field label for a key.
     */
    fun orderProblem(values: Map<String, Any?>, label: (String) -> String): String? {
        for ((s, e) in PAIRS) {
            val a = (values[s] as? Number)?.toLong() ?: continue
            val b = (values[e] as? Number)?.toLong() ?: continue
            if (Math.floorDiv(b, DAY) < Math.floorDiv(a, DAY)) {
                return "${label(e).substringBefore(" (")} is before ${label(s).lowercase()}. Pick a day on or after it."
            }
        }
        return null
    }
}
