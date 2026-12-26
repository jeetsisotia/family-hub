package com.familyhub.app.money

import android.content.Context
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper

/**
 * Text of a statement PDF, opening locked ones with the passwords you saved (banks usually use parts of your
 * name, date of birth or card number). Runs on the phone; the PDF and passwords never leave it.
 */
object PdfText {
    sealed class Result { data class Ok(val text: String) : Result(); object Locked : Result(); data class Failed(val why: String) : Result() }

    /** [byPosition] keeps what stands on one printed line together, as a table needs. */
    fun read(ctx: Context, bytes: ByteArray, passwords: List<String>, pages: Int = 4, byPosition: Boolean = false): Result {
        runCatching { PDFBoxResourceLoader.init(ctx.applicationContext) }
        for (pw in listOf("") + passwords.filter { it.isNotBlank() }) {
            val r = runCatching { PDDocument.load(bytes, pw).use { d -> PDFTextStripper().apply { endPage = pages; sortByPosition = byPosition }.getText(d) } }
            r.getOrNull()?.let { return Result.Ok(it.replace(Regex("[ \\t]+"), " ")) }
            val e = r.exceptionOrNull()
            if (e != null && e.javaClass.simpleName != "InvalidPasswordException") return Result.Failed(e.message ?: "Couldn't read the PDF")
        }
        return Result.Locked
    }

    // Saved statement passwords (encrypted on this phone with the Android Keystore).
    fun passwords(ctx: Context, uid: String): List<String> = uid.takeIf(String::isNotBlank)
        ?.let { com.familyhub.app.core.ai.KeyVault.load(ctx, "pdf_passwords:$it") }?.split('\n')?.map { it.trim() }?.filter { it.isNotBlank() }.orEmpty()
    fun savePasswords(ctx: Context, uid: String, list: List<String>) {
        if (uid.isNotBlank()) com.familyhub.app.core.ai.KeyVault.save(ctx, "pdf_passwords:$uid", list.joinToString("\n"))
    }
}
