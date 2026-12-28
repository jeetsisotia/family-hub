package com.familyhub.app.ui.tools

import kotlin.math.*

/** Calculator and converters with no Android code, so tools/tools-test checks them. */
object ToolMath {

    class CalcError(msg: String) : Exception(msg)

    /**
     * Evaluates an expression: + − × ÷ ^ %, brackets, π, e, and sin cos tan asin acos atan ln log sqrt abs,
     * with n! for factorials. Angles in degrees unless [radians].
     */
    fun eval(expr: String, radians: Boolean = false): Double {
        val s = expr.replace("×", "*").replace("÷", "/").replace("−", "-").replace("π", "pi").replace("√", "sqrt").replace(" ", "")
        if (s.isEmpty()) throw CalcError("Empty")
        val p = Parser(s, radians)
        val v = p.expr()
        if (p.i != s.length) throw CalcError("Unexpected '${s[p.i]}'")
        if (v.isNaN()) throw CalcError("Not a number")
        if (v.isInfinite()) throw CalcError("Too large or divide by zero")
        return v
    }

    private class Parser(val s: String, val rad: Boolean) {
        var i = 0
        fun peek() = if (i < s.length) s[i] else '\u0000'
        fun expr(): Double {
            var v = term()
            while (true) when (peek()) {
                '+' -> { i++; v += term() }
                '-' -> { i++; v -= term() }
                else -> return v
            }
        }
        fun term(): Double {
            var v = unary()
            while (true) when (peek()) {
                '*' -> { i++; v *= unary() }
                '/' -> { i++; val d = unary(); if (d == 0.0) throw CalcError("Cannot divide by zero"); v /= d }
                else -> return v
            }
        }
        // Exponentiation binds more tightly than a leading sign, while the exponent may itself be signed.
        // Parsing the right operand through unary also preserves right-associativity (2^3^2 = 2^(3^2)).
        fun power(): Double {
            val b = postfix(atom())
            return if (peek() == '^') { i++; b.pow(unary()) } else b
        }
        fun unary(): Double = when (peek()) {
            '-' -> { i++; -unary() }
            '+' -> { i++; unary() }
            else -> power()
        }
        fun postfix(v0: Double): Double {
            var v = v0
            while (true) when (peek()) {
                '!' -> { i++; v = fact(v) }
                '%' -> { i++; v /= 100.0 }
                else -> return v
            }
        }
        fun fact(n: Double): Double {
            if (n < 0 || n != floor(n) || n > 170) throw CalcError("Factorial needs a whole number 0–170")
            var r = 1.0; for (k in 2..n.toInt()) r *= k; return r
        }
        fun atom(): Double {
            val c = peek()
            if (c == '(') { i++; val v = expr(); if (peek() != ')') throw CalcError("Missing )"); i++; return v }
            if (c.isDigit() || c == '.') {
                val st = i
                while (peek().isDigit() || peek() == '.') i++
                if (peek() == 'E' || (peek() == 'e' && i + 1 < s.length && (s[i + 1].isDigit() || s[i + 1] == '-' || s[i + 1] == '+'))) {
                    i++; if (peek() == '-' || peek() == '+') i++; while (peek().isDigit()) i++
                }
                return s.substring(st, i).toDoubleOrNull() ?: throw CalcError("Bad number")
            }
            if (c.isLetter()) {
                val st = i
                while (peek().isLetter()) i++
                val name = s.substring(st, i)
                when (name) { "pi" -> return PI; "e" -> return E }
                if (peek() != '(') throw CalcError("Unknown '$name'")
                i++; val a = expr(); if (peek() != ')') throw CalcError("Missing )"); i++
                val r = if (rad) a else Math.toRadians(a)
                fun inv(x: Double) = if (rad) x else Math.toDegrees(x)
                return when (name) {
                    "sin" -> clean(sin(r)); "cos" -> clean(cos(r)); "tan" -> clean(tan(r))
                    "asin" -> inv(asin(a)); "acos" -> inv(acos(a)); "atan" -> inv(atan(a))
                    "ln" -> ln(a); "log" -> log10(a); "sqrt" -> if (a < 0) throw CalcError("No square root of a negative") else sqrt(a)
                    "abs" -> abs(a)
                    else -> throw CalcError("Unknown '$name'")
                }
            }
            throw CalcError(if (c == '\u0000') "Incomplete" else "Unexpected '$c'")
        }
        fun clean(x: Double) = if (abs(x) < 1e-12) 0.0 else x
    }

    /** Up to 10 significant digits, no trailing zeros. */
    fun format(v: Double): String {
        if (v == floor(v) && abs(v) < 1e15) return v.toLong().toString()
        val t = "%.10g".format(java.util.Locale.US, v)
        return if (t.contains('e')) t else t.trimEnd('0').trimEnd('.')
    }

    // ---------- Units ----------

    data class Measure(val name: String, val toBase: Double)

    val UNITS: Map<String, List<Measure>> = linkedMapOf(
        "Length" to listOf(Measure("mm", 0.001), Measure("cm", 0.01), Measure("m", 1.0), Measure("km", 1000.0), Measure("inch", 0.0254), Measure("foot", 0.3048), Measure("yard", 0.9144), Measure("mile", 1609.344)),
        "Weight" to listOf(Measure("mg", 1e-6), Measure("g", 0.001), Measure("kg", 1.0), Measure("tonne", 1000.0), Measure("ounce", 0.028349523125), Measure("pound", 0.45359237)),
        "Volume" to listOf(Measure("ml", 0.001), Measure("litre", 1.0), Measure("cup (US)", 0.2365882365), Measure("gallon (US)", 3.785411784), Measure("teaspoon", 0.00492892159), Measure("tablespoon", 0.0147867648)),
        "Area" to listOf(Measure("sq m", 1.0), Measure("sq ft", 0.09290304), Measure("sq yard (gaj)", 0.83612736), Measure("acre", 4046.8564224), Measure("hectare", 10000.0), Measure("sq km", 1e6)),
        "Speed" to listOf(Measure("m/s", 1.0), Measure("km/h", 1 / 3.6), Measure("mph", 0.44704), Measure("knot", 0.514444)),
        "Data" to listOf(Measure("byte", 1.0), Measure("KB", 1024.0), Measure("MB", 1048576.0), Measure("GB", 1073741824.0), Measure("TB", 1099511627776.0)),
        "Time" to listOf(Measure("second", 1.0), Measure("minute", 60.0), Measure("hour", 3600.0), Measure("day", 86400.0), Measure("week", 604800.0)),
        "Temperature" to listOf(Measure("°C", 0.0), Measure("°F", 0.0), Measure("K", 0.0)),
        "Energy" to listOf(
            Measure("kWh", 3_600_000.0), Measure("Wh", 3_600.0),
            Measure("J", 1.0), Measure("kJ", 1_000.0), Measure("MJ", 1_000_000.0)
        ),
        "Power" to listOf(
            Measure("kW", 1_000.0), Measure("W", 1.0),
            Measure("mW", 0.001), Measure("MW", 1_000_000.0)
        )
    )

    fun convert(category: String, value: Double, from: String, to: String): Double {
        if (category == "Temperature") {
            val c = when (from) { "°F" -> (value - 32) * 5 / 9; "K" -> value - 273.15; else -> value }
            return when (to) { "°F" -> c * 9 / 5 + 32; "K" -> c + 273.15; else -> c }
        }
        val list = UNITS[category] ?: return value
        val f = list.first { it.name == from }; val t = list.first { it.name == to }
        return value * (f.toBase / t.toBase)
    }

    /** Currency at a rate the person typed (Family Hub has no paid rates feed). */
    fun currency(amount: Double, rate: Double): Double = amount * rate

    // ---------- Fitness ----------

    /** Estimated one-rep max (Epley). */
    fun oneRepMax(weight: Double, reps: Int): Double = if (reps <= 1) weight else weight * (1 + reps / 30.0)

    /** Total weight moved: sum of weight × reps. */
    fun volume(sets: List<Pair<Double, Int>>): Double = sets.sumOf { it.first * it.second }

    /** mm:ss for a rest or stopwatch timer. */
    fun clock(ms: Long): String {
        val t = (ms / 1000).coerceAtLeast(0)
        val h = t / 3600; val m = (t % 3600) / 60; val sec = t % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%02d:%02d".format(m, sec)
    }
}

/** A scanned value stays text unless it is an ordinary, unambiguous web URL.
 * This checks only the URI form, not the trustworthiness of the destination.
 */
object QrHandoff {
    fun canOpenWeb(value: String): Boolean {
        val uri = runCatching { java.net.URI(value) }.getOrNull() ?: return false
        return (uri.scheme.equals("http", ignoreCase = true) || uri.scheme.equals("https", ignoreCase = true)) &&
            !uri.isOpaque && !uri.host.isNullOrBlank() && uri.rawUserInfo == null &&
            (uri.port == -1 || uri.port in 1..65535)
    }
}
