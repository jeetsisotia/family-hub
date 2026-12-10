package com.familyhub.app.money

/** Pure classification of already parsed, user-authorized alert text. Never writes or matches vehicles. */
object FastagClassification {
    enum class Kind { NOT_FASTAG, TOLL, TOP_UP, REFUND, FEE, UNKNOWN }

    private val tag = Regex("""(?i)\b(?:fastag|fast\s+tag|netc)\b""")
    private val funding = Regex("""(?i)\b(?:recharg(?:e|ed|ing)|top[ -]?up|loaded|wallet funding)\b""")
    private val toll = Regex("""(?i)\b(?:toll|toll plaza)\b""")
    private val fee = Regex("""(?i)\b(?:fee|fees|issuance charge|replacement charge|service charge|maintenance charge)\b""")
    private val refund = Regex("""(?i)\b(?:refund(?:ed)?|revers(?:ed|al)|chargeback)\b""")
    private val nonFinal = Regex("""(?i)\b(?:failed|declined|pending|scheduled|unsuccessful|otp|due|not processed|will be debited)\b""")

    /** Require explicit FASTag context, and don't guess when payment direction or intent conflicts. */
    fun classify(text: String, isCredit: Boolean): Kind {
        if (!tag.containsMatchIn(text)) return Kind.NOT_FASTAG
        if (nonFinal.containsMatchIn(text)) return Kind.UNKNOWN
        val isFunding = funding.containsMatchIn(text)
        val isToll = toll.containsMatchIn(text)
        val isFee = fee.containsMatchIn(text)
        val isRefund = refund.containsMatchIn(text)
        if (isRefund) return if (isCredit && !isFunding) Kind.REFUND else Kind.UNKNOWN
        if (listOf(isFunding, isToll, isFee).count { it } != 1) return Kind.UNKNOWN
        if (isFunding) return Kind.TOP_UP // Direction alone cannot identify the funding account.
        if (isCredit) return Kind.UNKNOWN
        return if (isFee) Kind.FEE else Kind.TOLL
    }
}
