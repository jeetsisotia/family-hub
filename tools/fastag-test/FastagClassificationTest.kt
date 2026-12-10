import com.familyhub.app.money.FastagClassification
import com.familyhub.app.money.FastagClassification.Kind

fun main() {
    fun kind(text: String, credit: Boolean = false) = FastagClassification.classify(text, credit)
    check(kind("Rs 150 debited from FASTag wallet for toll at plaza") == Kind.TOLL)
    check(kind("NETC toll debit INR 85") == Kind.TOLL)
    check(kind("FAST TAG recharge Rs 500 debited from bank") == Kind.TOP_UP)
    check(kind("FASTag wallet topped up; recharge credited Rs 500", true) == Kind.TOP_UP)
    check(kind("FASTag toll refund Rs 150 credited", true) == Kind.REFUND)
    check(kind("FASTag toll refund Rs 150 debited") == Kind.UNKNOWN)
    check(kind("FASTag issuance charge Rs 100 debited") == Kind.FEE)
    check(kind("FASTag toll fee Rs 100 debited") == Kind.UNKNOWN)
    check(kind("FASTag recharge and toll debit") == Kind.UNKNOWN)
    check(kind("FASTag toll debit failed") == Kind.UNKNOWN)
    check(kind("FASTag recharge refund credited", true) == Kind.UNKNOWN)
    check(kind("FASTag Rs 150 credited", true) == Kind.UNKNOWN)
    check(kind("FASTag toll credited", true) == Kind.UNKNOWN)
    check(kind("toll free support number") == Kind.NOT_FASTAG)
    check(kind("mobile recharge debit") == Kind.NOT_FASTAG)
    check(kind("NETC fee pending") == Kind.UNKNOWN)
    println("ALL PASSED (16 FASTag classification checks)")
}
