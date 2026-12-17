package com.familyhub.app.ui.platform

/**
 * Rules for things shared into SARAH (A11), kept pure so they are unit-tested: whose capture it is, whether there is room,
 * and whether a copied file is complete. Nothing is dropped or cut short without telling the person.
 */
object CaptureRules {
    const val MAX_ITEMS = 500
    const val MAX_FILE_BYTES = 20L * 1024 * 1024

    /** A capture belongs to the account signed in when it was shared; older captures with no owner stay visible to all. */
    fun visibleTo(owner: String, uid: String): Boolean = owner.isBlank() || owner == uid

    /** Room for one more capture? The inbox never drops older ones to make room. */
    fun hasRoom(count: Int): Boolean = count < MAX_ITEMS

    enum class FileResult { OK, TOO_LARGE, INCOMPLETE }

    /**
     * After copying: [copied] bytes written, [declared] size reported by the sending app (null if unknown), [hitLimit] true
     * when the copy stopped at the limit. A file is kept only when it is complete and within the limit.
     */
    fun check(copied: Long, declared: Long?, hitLimit: Boolean): FileResult = when {
        hitLimit || (declared != null && declared > MAX_FILE_BYTES) -> FileResult.TOO_LARGE
        declared != null && declared >= 0 && copied != declared -> FileResult.INCOMPLETE
        copied <= 0L -> FileResult.INCOMPLETE
        else -> FileResult.OK
    }
}
