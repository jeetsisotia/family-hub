# QA WEB-7: Android and web spending differential
Android `Ledger.spendAmount` (Build 368 subtracts the principal part of a split loan payment) against the web's `purchaseNetAmount`.
Run: compile `AndroidSpend.kt` with the candidate `Ledger.kt`, run `web-spend.mjs` against the candidate `web/finance-tools.mjs`, diff the two outputs.
Synthetic corpus only. `QA_STRICT_WEB=1` style gating is done by the shell step: a non-empty diff is the finding.
