// QA-owned. Prints Android Ledger.spendAmount / isSpend for each corpus row (candidate under test). Build: kotlinc Ledger.kt AndroidSpend.kt
import com.familyhub.app.money.Ledger
import java.io.File
fun main(a: Array<String>) {
    for (line in File(a[0]).readLines().filter { it.isNotBlank() && !it.startsWith("#") }) {
        val f = line.split("|"); val m = HashMap<String, Any?>()
        m["id"] = f[0]; m["type"] = f[1]; m["amountInr"] = f[2].toDouble(); m["dateMillis"] = 1L; m["isDeleted"] = false
        if (f[3].isNotEmpty()) m["principalPaise"] = f[3].toLong()
        if (f[4].isNotEmpty()) m["refundAmount"] = f[4].toDouble()
        if (f[5] == "true") m["notExpense"] = true
        m["isPaid"] = f.getOrNull(6) != "false"
        if (f.getOrNull(8) == "reversed") m["reversed"] = true
        if ((f.getOrNull(7) ?: "").isNotEmpty()) m["excessPaise"] = f[7].toLong()
        println("${f[0]}\\t${Ledger.isSpend(m) && Ledger.isPosted(m)}\\t${Math.round(Ledger.spendAmount(m) * 100)}")
    }
}
