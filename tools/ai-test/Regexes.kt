object R {
    val Q_SPEND = Regex("\\b(how much|what).{0,30}\\b(spen[dt]|spending|expenses?)\\b|\\bspent this month\\b|\\btotal spend|" +
        "\\b(spending|expenses?)\\s+(this|last)\\s+(month|week)\\b|\\bkitn[aei]\\b.{0,25}\\b(kharch|kharcha|gaya|gaye|laga|lage|spend)|\\bkharch[ae]?\\b.{0,20}\\bkitn[aei]\\b")
    val Q_TOP = Regex("\\b(top|biggest|most|highest)\\b.{0,25}\\b(categor|spend|expense)|\\bwhere\\b.{0,20}\\b(money|spending) go")
    val Q_EMI = Regex("\\bemis?\\b|\\bloans?\\b.{0,20}\\b(due|pending|left|outstanding)")
    val Q_CARD = Regex("\\b(credit )?card\\b.{0,25}\\b(bill|due|outstanding|owe)|\\bnext card\\b")
    val Q_SAVE = Regex("\\b(how much|what).{0,30}\\b(save|saved|saving|savings)\\b|\\bsavings? rate\\b|\\b(my|our) savings\\b")
    val ADDING = Regex("^\\s*(please\\s+)?(add|create|new|make|remind|set up|schedule|log|record|save)\\b")
    val Q_FAMILY = Regex("\\b(who|which member|each member|family)\\b.{0,25}\\b(spen[dt]|spending)")
    val Q_BALANCE = Regex("\\b(bank )?balance\\b|\\bhow much (money )?(do i|do we) have\\b|\\bmoney in (the )?bank")
    val Q_DUE = Regex("\\b(what'?s|what is|anything|bills?)\\b.{0,20}\\bdue\\b|\\bdue (this|next) week\\b|\\bupcoming (bills|payments)\\b")
    val Q_UNCAT = Regex("\\b(categori[sz]e|uncategori[sz]ed|no category|without (a )?category)\\b")
    val ADD_CAT = Regex("^\\s*(please\\s+)?(add|create|new)\\s+(a\\s+)?(spending |money )?(category|sub-?category)\\s+(?:called\\s+|named\\s+)?\"?([\\p{L}0-9 &'-]{2,30}?)\"?(?:\\s+(?:under|inside|in)\\s+\"?([\\p{L}0-9 &'-]{2,30})\"?)?\\s*$")
    val SET_BUDGET = Regex("\\b(set|change|make)\\b.{0,20}\\b(monthly |family )?budget\\b.{0,15}?(?:to\\s+)?(?:rs\\.?|₹|inr)?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(k|thousand|lakh|l)?\\b")
    val THEME = Regex("\\b(?:switch|change|set|use|turn on|make)\\b.{0,25}?\\b(dark|light|night|day|system)\\s+(?:mode|theme)\\b|\\b(?:theme|appearance)\\b.{0,12}?\\b(dark|light|system)\\b")
}
