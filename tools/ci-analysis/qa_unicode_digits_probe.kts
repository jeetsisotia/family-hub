// QA probe (run: kotlinc -script tools/ci-analysis/qa_unicode_digits_probe.kts): Kotlin number parsing of non-ASCII digits, as used by the amount fields.
val dev = "\u096B\u0966\u0966"      // Devanagari 500
val ar = "\u0665\u0660\u0660"       // Arabic-Indic 500
println("filter (isDigit || '.') keeps Devanagari: " + dev.filter { it.isDigit() || it == '.' }.length + " of 3")
println("toDoubleOrNull Devanagari=" + dev.toDoubleOrNull() + " ArabicIndic=" + ar.toDoubleOrNull())
println("toIntOrNull   Devanagari=" + dev.toIntOrNull() + "  toLongOrNull=" + dev.toLongOrNull())
