package com.familyhub.app.money

import com.familyhub.app.core.security.AccountScope

/** A phone's inbox access belongs to one explicitly consenting SARAH account. */
object SmsConsent {
    fun canChange(owner: String?, uid: String): Boolean =
        AccountScope.key(uid)?.let { owner == null || owner == it } == true

    fun canRead(owner: String?, uid: String, currentGrant: String?, expectedGrant: String?): Boolean =
        expectedGrant != null && expectedGrant == currentGrant &&
            AccountScope.key(uid)?.let { it == owner } == true
}
