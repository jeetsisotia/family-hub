import com.familyhub.app.health.MedicineLedger
import java.io.File
fun main(a: Array<String>) {
  // a[0]=record json written by the web (after a web take on a record with a ledger or without)
  val doc = parse(File(a[0]).readText()); val slot = "20261218_0800"
  println("android sees stock=" + MedicineLedger.stockOf(doc) + " taken=" + ((doc["taken"] as? Map<*, *>)?.get(slot)))
  val p = MedicineLedger.undo(doc, if (a.size > 1) a[1] else slot, 1_797_600_000_000L, "undoA"); if (p != null) println("updates=" + p.updates.keys)
  if (p == null) { println("android undo: null (not taken?)"); return }
  var r = HashMap<String, Any?>(doc)
  for ((k, v) in p.updates) { val parts = k.split("."); if (parts.size == 1) r[k] = v else { var cur = r; for (x in parts.dropLast(1)) { val nx = HashMap<String, Any?>((cur[x] as? Map<String, Any?>).orEmpty()); cur[x] = nx; cur = nx }; cur[parts.last()] = v } }
  println("after android undo stock=" + MedicineLedger.stockOf(r))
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
