import com.familyhub.app.onboarding.WhatsNew
import com.familyhub.app.onboarding.WhatsNew.Release
import com.familyhub.app.onboarding.WhatsNew.Show
import java.io.File

fun main() {
    var n = 0
    fun ok(c: Boolean, what: String) { check(c) { "FAILED: $what" }; n++ }
    val r = listOf(
        Release(1, 242, true, "", "One", listOf(WhatsNew.Item("a", "x"))),
        Release(2, 244, true, "", "Two", listOf(WhatsNew.Item("b", "y"))),
        Release(3, 249, false, "", "Three", listOf(WhatsNew.Item("c", "z"))),
        Release(4, 260, true, "", "Future", listOf(WhatsNew.Item("d", "w"))))
    val tour = listOf(WhatsNew.TourPage("welcome", "👋", "Hi", "Text"))
    val c = WhatsNew.Content(tour, r)

    ok(WhatsNew.decide(c, tourSeen = false, lastSeenRelease = 0, currentBuild = 249) == Show.Tour, "first time: tour")
    ok(WhatsNew.decide(c, tourSeen = false, lastSeenRelease = 2, currentBuild = 249) == Show.Tour, "tour not seen yet even after old notes")
    val news = WhatsNew.decide(c, tourSeen = true, lastSeenRelease = 1, currentBuild = 249)
    ok(news is Show.News && news.releases.map { it.id } == listOf(3, 2), "after an update: unseen notes, newest first")
    ok(WhatsNew.decide(c, tourSeen = true, lastSeenRelease = 3, currentBuild = 249) == Show.Nothing, "all seen: nothing")
    ok(WhatsNew.decide(c, tourSeen = true, lastSeenRelease = 3, currentBuild = 255) == Show.Nothing, "notes for a later build are not shown early")
    ok(WhatsNew.seenUpTo(c, 249) == 3, "seen up to what this build contains")
    ok(WhatsNew.inThisVersion(r, 244).map { it.id } == listOf(2, 1), "version page lists only what this build has")
    ok(WhatsNew.decide(WhatsNew.Content(emptyList(), r), false, 0, 249) is Show.News, "no tour content: falls back to notes")
    val many = (1..6).map { Release(it, 100 + it, true, "", "R$it", emptyList()) }
    ok((WhatsNew.decide(WhatsNew.Content(tour, many), true, 0, 200) as Show.News).releases.size == 3, "at most three updates at once")

    // The shipped content: the Android asset and the web copy are identical, ids unique, plain-language limits.
    val root = listOf("../..", ".").map { File(it) }.first { File(it, "app/src/main/assets/whats-new.json").exists() }
    val android = File(root, "app/src/main/assets/whats-new.json").readText()
    val web = File(root, "web/whats-new.json").readText()
    ok(android == web, "web/whats-new.json is the same file as the Android asset")
    val ids = Regex("\"id\": (\\d+), \"build\"").findAll(android).map { it.groupValues[1].toInt() }.toList()
    ok(ids.isNotEmpty() && ids.toSet().size == ids.size, "release ids are unique")
    ok(ids == ids.sortedDescending(), "releases are listed newest first")
    val texts = Regex("\"text\": \"((?:[^\"\\\\]|\\\\.)*)\"").findAll(android).map { it.groupValues[1] }.toList()
    ok(texts.all { it.length <= 220 }, "every line is short enough to read at a glance")
    ok(texts.none { Regex("(?i)\\b(api|sse|json|regex|firestore|null|exception)\\b").containsMatchIn(it) }, "no technical words for users")
    println("ALL PASSED ($n): first-run tour and What's new")
}
