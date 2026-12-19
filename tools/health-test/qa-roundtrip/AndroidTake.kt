import com.familyhub.app.health.MedicineLedger
import java.io.File
@Suppress("UNCHECKED_CAST")
fun apply(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> {
  val out = HashMap<String, Any?>(doc)
  for ((k, v) in u) { val parts = k.split("."); if (parts.size == 1) { out[k] = v; continue }
    var cur = out; for (p in parts.dropLast(1)) { val nx = HashMap<String, Any?>((cur[p] as? Map<String, Any?>).orEmpty()); cur[p] = nx; cur = nx }; cur[parts.last()] = v }
  return out }
fun js(v: Any?): String = when (v) { null -> "null"; is String -> "\"" + v.replace("\"", "\\\"") + "\""; is Map<*, *> -> v.entries.joinToString(",", "{", "}") { "\"${it.key}\":" + js(it.value) }; else -> v.toString() }
fun main(a: Array<String>) {
  val slot = "20261218_0800"; val t0 = 1_797_583_000_000L
  if (a[0] == "take") {      // Android take with the given stock, qty 1 per dose; print the record
    val d = mapOf<String, Any?>("type" to "medicine","title" to "QA","unit" to "tablet","times" to "08:00","stock" to a[1].toDouble(),"startMillis" to 1_797_000_000_000L)
    val r = apply(d, MedicineLedger.take(d, slot, t0, "t1")!!.updates)
    File(a[2]).writeText(js(r))
  } else {                   // read the record the web wrote, undo on web done: print Android's stock
    val txt = File(a[1]).readText()
    println("ANDROID_STOCKOF=" + MedicineLedger.stockOf(parse(txt)))
  }
}
@Suppress("UNCHECKED_CAST")
fun parse(s: String): Map<String, Any?> { var i = 0
  fun ws() { while (i < s.length && s[i].isWhitespace()) i++ }
  fun value(): Any? { ws(); return when (s[i]) {
    '{' -> { i++; val m = LinkedHashMap<String, Any?>(); ws(); if (s[i] == '}') { i++; return m }
      while (true) { ws(); val k = value() as String; ws(); i++; m[k] = value(); ws(); if (s[i] == ',') { i++ } else { i++; break } }; m }
    '"' -> { i++; val sb = StringBuilder(); while (s[i] != '"') { if (s[i] == '\\') i++; sb.append(s[i]); i++ }; i++; sb.toString() }
    't' -> { i += 4; true }; 'f' -> { i += 5; false }; 'n' -> { i += 4; null }
    else -> { val st = i; while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++; s.substring(st, i).toDouble() } } }
  return value() as Map<String, Any?> }
