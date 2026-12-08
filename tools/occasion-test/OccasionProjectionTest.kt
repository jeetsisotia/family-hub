import com.familyhub.app.family.OccasionProjection

fun main() {
    val birthday = mapOf<String, Any?>("id" to "b1", "type" to "birthday", "title" to "Asha", "dateMillis" to 123L, "repeat" to "Yearly", "notes" to "private notes", "_private" to true)
    val anniversary = birthday + mapOf("id" to "b2", "category" to "Anniversary", "repeat" to "None", "_private" to false)
    val legacy = mapOf("type" to "birthday", "name" to "Legacy", "dobMillis" to -123L)
    fun project(item: Map<String, Any?>) = OccasionProjection.fromItems(listOf(item)).single()
    check(project(birthday)["category"] == "Birthday")
    check(project(birthday)["recurrence"] == "YEARLY")
    check(project(birthday)["sourceRecordId"] == "b1")
    check(project(birthday)["_private"] == true && !project(birthday).containsKey("notes"))
    check(project(anniversary)["category"] == "Anniversary" && project(anniversary)["recurrence"] == "NONE")
    check(project(anniversary)["_private"] == false)
    check(project(legacy)["startTimeMillis"] == -123L && project(legacy)["title"] == "Legacy")
    check(project(legacy)["recurrence"] == "YEARLY")
    check(project(birthday + ("repeat" to "unexpected"))["recurrence"] == "NONE")
    check(project(birthday + ("category" to "Other"))["category"] == "Other")
    check(OccasionProjection.fromItems(listOf(birthday + ("isDeleted" to true))).isEmpty())
    check(OccasionProjection.fromItems(listOf(birthday + ("type" to "note"))).isEmpty())
    check(OccasionProjection.fromItems(listOf(birthday - "dateMillis")).isEmpty())
    check(OccasionProjection.fromItems(listOf(birthday + ("title" to " "))).isEmpty())
    check(OccasionProjection.fromItems(listOf(birthday, anniversary)).size == 2)
    val calendarBirthday = mapOf("title" to " Shared birthday ", "category" to " birthday ", "startTimeMillis" to -123L, "recurrence" to "YEARLY")
    val privateAnniversary = mapOf("title" to "Private anniversary", "category" to "Anniversary", "startTimeMillis" to 5L, "_private" to true, "notes" to "private detail")
    val fromCalendar = OccasionProjection.fromCalendar(listOf(
        calendarBirthday, privateAnniversary, calendarBirthday + ("isDeleted" to true),
        calendarBirthday + ("category" to "Appointment"), calendarBirthday - "startTimeMillis"
    ))
    check(fromCalendar == listOf(
        OccasionProjection.CalendarOccasion("Shared birthday", "Birthday", -123L, "YEARLY", false),
        OccasionProjection.CalendarOccasion("Private anniversary", "Anniversary", 5L, "", true)
    ))
    println("ALL PASSED (15 occasion projection checks)")
}
