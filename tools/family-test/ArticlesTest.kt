import com.familyhub.app.ui.browser.Articles as A

var bad = 0
fun check(what: String, ok: Boolean) { println((if (ok) "ok   " else "FAIL ") + what); if (!ok) bad++ }
val long = "word ".repeat(60).trim()

fun main() {
    val a = A.make("https://x.in/a?b=1", " A\ttitle\n", listOf("h1" to "A title", "p" to long, "p" to long, "h2" to "Empty", "h2" to "Part", "li" to " one\n two\u0000 ", "h3" to "Last"), 5)!!
    check("title in one line, not repeated on top", a.head.title == "A title" && a.parts.first() == A.Part(false, long))
    check("the same paragraph twice in a row is shown once", a.parts.count { it.text == long } == 1)
    check("headings without text below are left out", a.parts.filter { it.heading }.map { it.text } == listOf("Part"))
    check("line breaks and control characters cannot break the file", a.parts.last().text == "one two")
    check("hardly any text is no article", A.make("https://x.in", "T", listOf("h1" to long, "p" to "Hi"), 1) == null && A.make("https://x.in", "T", emptyList(), 1) == null)
    check("a page without a title is named by its address", A.make("https://x.in", " ", listOf("p" to long), 1)!!.head.title == "https://x.in")
    check("writing and reading gives the same", A.read(A.write(a)) == a)
    val hindi = A.make("https://x.in/h", "ही 🎉", listOf("p" to "नमस्ते ".repeat(50), "p" to "h not a heading"), 9)!!
    check("other scripts, and a paragraph that begins with h", A.read(A.write(hindi)) == hindi)
    check("a broken file is not shown as an article", listOf("", "x", "article1\t1\t0\t\tT\np a", "article1\tx\t0\tu\tT\np a", A.headLine(a.head)).all { A.read(it) == null })
    check("the first line alone is enough for the list", A.readHead(A.write(a).lineSequence().first()) == a.head)
    val full = (1..A.MAX_KEPT).map { A.Head("u$it", "t", it.toLong(), false) }
    check("a full list is refused", A.refusal(a, full) != null)
    check("a page that is already kept can be renewed", A.refusal(a, full.drop(1) + a.head) == null)
    check("too long is refused, not cut", A.refusal(a.copy(parts = listOf(A.Part(false, "x".repeat(A.MAX_CHARS + 1)))), emptyList()) != null)
    check("unread first, then the newest", A.order(listOf(A.Head("1", "a", 3, true), A.Head("2", "b", 1, false), A.Head("3", "c", 2, false))).map { it.url } == listOf("3", "2", "1"))
    check("search needs every word, in title or address", A.search(listOf(a.head, hindi.head), "TITLE x.in").size == 1 && A.search(listOf(a.head), " ").size == 1 && A.search(listOf(a.head), "nothing").isEmpty())
    check("reading time is never zero", A.minutes(a) == 1)
    if (bad > 0) { println("$bad FAILED"); kotlin.system.exitProcess(1) }
    println("ALL PASSED")
}
