package com.familyhub.app.data.remote

import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest

/**
 * Pure preflight for the v4 backup envelope.
 *
 * The digest covers the exact UTF-8 bytes of the inner payload. It detects accidental corruption; it is
 * not a signature, encryption, or authorization. Callers must complete this preflight before parsing the
 * payload into records or performing any import, Firestore write, purge, reset, or announcement.
 */
object BackupIntegrity {
    const val VERSION = 4
    const val LEGACY_VERSION = 3
    const val ALGORITHM = "SHA-256"

    data class Limits(
        val maxOuterBytes: Long = 128L * 1024 * 1024,
        val maxPayloadBytes: Int = 64 * 1024 * 1024,
        val maxJsonDepth: Int = 64,
        val maxJsonTokens: Int = 2_000_000,
        val maxStringChars: Int = 8 * 1024 * 1024,
        val maxRecords: Int = 250_000,
        val maxAttachments: Int = 250_000
    ) {
        init {
            require(maxOuterBytes > 0)
            require(maxPayloadBytes > 0)
            require(maxJsonDepth > 0)
            require(maxJsonTokens > 0)
            require(maxStringChars > 0)
            require(maxRecords > 0)
            require(maxAttachments >= 0)
        }
    }

    enum class Scope { PERSONAL, FAMILY }

    data class RecordIdentity(val collection: String, val scope: Scope, val id: String)

    /**
     * Counts are derived from the already-parsed payload by the integration layer. missingAttachments must
     * include every referenced local photo or expected memory part that could not be read.
     */
    data class Inventory(
        val records: List<RecordIdentity>,
        val localPhotoCount: Int = 0,
        val memoryPhotoCount: Int = 0,
        val memoryPartCount: Int = 0,
        val missingAttachments: Int = 0
    )

    data class ScopeCount(val personal: Int, val family: Int) {
        val total: Int get() = personal + family
    }

    data class Manifest(
        val recordCount: Int,
        val collections: Map<String, ScopeCount>,
        val localPhotoCount: Int,
        val memoryPhotoCount: Int,
        val memoryPartCount: Int
    )

    data class EnvelopeMeta(
        val version: Int,
        val algorithm: String,
        val payloadLength: Long,
        val payloadSha256: String,
        val manifest: Manifest
    )

    data class Scan(val utf8Chars: Int, val maxDepth: Int, val tokenCount: Int)

    sealed class VersionStatus {
        object Current : VersionStatus()
        data class LegacyUnverified(val version: Int, val warning: String) : VersionStatus()
        data class Unsupported(val version: Int, val reason: String) : VersionStatus()
    }

    sealed class Verification {
        data class Verified(val manifest: Manifest, val scan: Scan) : Verification()
        data class Rejected(val reason: String) : Verification()
    }

    class InvalidBackup(message: String) : IllegalArgumentException(message)

    fun versionStatus(version: Int): VersionStatus = when (version) {
        VERSION -> VersionStatus.Current
        LEGACY_VERSION -> VersionStatus.LegacyUnverified(
            version,
            "Legacy backup — integrity cannot be verified."
        )
        else -> VersionStatus.Unsupported(version, "Unsupported backup version: $version")
    }

    fun buildMeta(
        payload: ByteArray,
        inventory: Inventory,
        outerByteLength: Long = payload.size.toLong(),
        limits: Limits = Limits()
    ): EnvelopeMeta {
        preflightSizes(payload, outerByteLength, limits)
        scanJson(payload, limits)
        val manifest = deriveManifest(inventory, limits)
        return EnvelopeMeta(
            version = VERSION,
            algorithm = ALGORITHM,
            payloadLength = payload.size.toLong(),
            payloadSha256 = sha256Hex(payload),
            manifest = manifest
        )
    }

    fun verifyV4(
        payload: ByteArray,
        meta: EnvelopeMeta,
        inventory: Inventory,
        outerByteLength: Long = payload.size.toLong(),
        limits: Limits = Limits()
    ): Verification {
        return try {
        if (meta.version != VERSION) {
            return Verification.Rejected("Expected backup version $VERSION, found ${meta.version}.")
        }
        if (meta.algorithm != ALGORITHM) {
            return Verification.Rejected("Unsupported integrity algorithm: ${meta.algorithm}.")
        }
        if (!isLowerHexSha256(meta.payloadSha256)) {
            return Verification.Rejected("Malformed SHA-256 digest.")
        }
        preflightSizes(payload, outerByteLength, limits)
        if (meta.payloadLength != payload.size.toLong()) {
            return Verification.Rejected("Payload length does not match the envelope.")
        }
        val actualDigest = sha256Hex(payload)
        if (!constantTimeEquals(meta.payloadSha256, actualDigest)) {
            return Verification.Rejected("Backup payload digest does not match.")
        }
        val scan = scanJson(payload, limits)
        val actualManifest = deriveManifest(inventory, limits)
        if (meta.manifest != actualManifest) {
            return Verification.Rejected("Backup manifest does not match the payload inventory.")
        }
        Verification.Verified(actualManifest, scan)
    } catch (e: InvalidBackup) {
        Verification.Rejected(e.message ?: "Invalid backup.")
    } catch (e: IllegalArgumentException) {
        Verification.Rejected(e.message ?: "Invalid backup.")
    }
    }

    fun deriveManifest(inventory: Inventory, limits: Limits = Limits()): Manifest {
        if (inventory.records.size > limits.maxRecords) {
            throw InvalidBackup("Backup contains too many records.")
        }
        val attachmentCounts = listOf(
            inventory.localPhotoCount,
            inventory.memoryPhotoCount,
            inventory.memoryPartCount,
            inventory.missingAttachments
        )
        if (attachmentCounts.any { it < 0 }) throw InvalidBackup("Attachment counts cannot be negative.")
        val attachmentTotal = inventory.localPhotoCount.toLong() +
            inventory.memoryPhotoCount.toLong() + inventory.memoryPartCount.toLong()
        if (attachmentTotal > limits.maxAttachments.toLong()) {
            throw InvalidBackup("Backup contains too many attachments.")
        }
        if (inventory.missingAttachments != 0) {
            throw InvalidBackup("Backup is incomplete: ${inventory.missingAttachments} attachment(s) are unreadable.")
        }

        val seen = HashSet<String>(inventory.records.size * 2)
        val personal = HashMap<String, Int>()
        val family = HashMap<String, Int>()
        inventory.records.forEach { record ->
            validateSegment(record.collection, "collection")
            validateSegment(record.id, "record id")
            val key = "${record.collection}\u0000${record.scope.name}\u0000${record.id}"
            if (!seen.add(key)) {
                throw InvalidBackup(
                    "Duplicate scoped record: ${record.collection}/${record.scope.name.lowercase()}/${record.id}"
                )
            }
            val counts = if (record.scope == Scope.PERSONAL) personal else family
            counts[record.collection] = (counts[record.collection] ?: 0) + 1
        }

        val names = (personal.keys + family.keys).toSortedSet()
        val collections = linkedMapOf<String, ScopeCount>()
        names.forEach { name ->
            collections[name] = ScopeCount(personal[name] ?: 0, family[name] ?: 0)
        }
        return Manifest(
            recordCount = inventory.records.size,
            collections = collections,
            localPhotoCount = inventory.localPhotoCount,
            memoryPhotoCount = inventory.memoryPhotoCount,
            memoryPartCount = inventory.memoryPartCount
        )
    }

    /**
     * Bounded structural scan to run before an Android JSON parser. It rejects invalid UTF-8, malformed
     * string escapes, unbalanced structures, excessive depth/tokens/strings, and non-object roots.
     * The normal JSON parser remains responsible for full JSON grammar.
     */
    fun scanJson(bytes: ByteArray, limits: Limits = Limits()): Scan {
        if (bytes.size > limits.maxPayloadBytes) throw InvalidBackup("Backup payload is too large.")
        val text = try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString()
        } catch (_: Exception) {
            throw InvalidBackup("Backup payload is not valid UTF-8.")
        }

        val first = text.indexOfFirst { !it.isWhitespace() }
        val last = text.indexOfLast { !it.isWhitespace() }
        if (first < 0 || text[first] != '{' || text[last] != '}') {
            throw InvalidBackup("Backup payload must be a JSON object.")
        }

        val stack = CharArray(limits.maxJsonDepth)
        var depth = 0
        var maxDepth = 0
        var tokens = 0
        var inString = false
        var escaping = false
        var unicodeRemaining = 0
        var stringChars = 0
        var atom = false

        fun token() {
            tokens++
            if (tokens > limits.maxJsonTokens) throw InvalidBackup("Backup JSON has too many tokens.")
        }

        text.forEach { ch ->
            if (inString) {
                when {
                    unicodeRemaining > 0 -> {
                        if (!ch.isHexDigit()) throw InvalidBackup("Invalid Unicode escape in backup JSON.")
                        unicodeRemaining--
                    }
                    escaping -> {
                        escaping = false
                        when (ch) {
                            'u' -> unicodeRemaining = 4
                            '"', '\\', '/', 'b', 'f', 'n', 'r', 't' -> Unit
                            else -> throw InvalidBackup("Invalid escape in backup JSON.")
                        }
                        stringChars++
                    }
                    ch == '\\' -> escaping = true
                    ch == '"' -> {
                        inString = false
                        token()
                    }
                    ch.code < 0x20 -> throw InvalidBackup("Control character in backup JSON string.")
                    else -> {
                        stringChars++
                        if (stringChars > limits.maxStringChars) {
                            throw InvalidBackup("Backup JSON string is too large.")
                        }
                    }
                }
            } else {
                when (ch) {
                    '"' -> {
                        inString = true
                        stringChars = 0
                        atom = false
                    }
                    '{', '[' -> {
                        token()
                        if (depth >= limits.maxJsonDepth) throw InvalidBackup("Backup JSON is nested too deeply.")
                        stack[depth++] = ch
                        if (depth > maxDepth) maxDepth = depth
                        atom = false
                    }
                    '}', ']' -> {
                        if (depth == 0) throw InvalidBackup("Unbalanced backup JSON.")
                        val open = stack[--depth]
                        if ((open == '{' && ch != '}') || (open == '[' && ch != ']')) {
                            throw InvalidBackup("Mismatched backup JSON structure.")
                        }
                        atom = false
                    }
                    ',', ':' -> {
                        token()
                        atom = false
                    }
                    else -> {
                        if (!ch.isWhitespace() && !atom) {
                            token()
                            atom = true
                        } else if (ch.isWhitespace()) {
                            atom = false
                        }
                    }
                }
            }
        }
        if (inString || escaping || unicodeRemaining != 0 || depth != 0) {
            throw InvalidBackup("Incomplete backup JSON.")
        }
        return Scan(text.length, maxDepth, tokens)
    }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance(ALGORITHM).digest(bytes)
        val alphabet = "0123456789abcdef"
        val out = CharArray(digest.size * 2)
        digest.forEachIndexed { index, byte ->
            val value = byte.toInt() and 0xff
            out[index * 2] = alphabet[value ushr 4]
            out[index * 2 + 1] = alphabet[value and 0x0f]
        }
        return String(out)
    }

    private fun preflightSizes(payload: ByteArray, outerByteLength: Long, limits: Limits) {
        if (outerByteLength < payload.size.toLong()) throw InvalidBackup("Envelope is shorter than its payload.")
        if (outerByteLength > limits.maxOuterBytes) throw InvalidBackup("Backup file is too large.")
        if (payload.size > limits.maxPayloadBytes) throw InvalidBackup("Backup payload is too large.")
    }

    private fun validateSegment(value: String, label: String) {
        if (value.isBlank() || value.length > 1_500 || '/' in value || '\u0000' in value) {
            throw InvalidBackup("Invalid $label.")
        }
    }

    private fun Char.isHexDigit(): Boolean =
        this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'

    private fun isLowerHexSha256(value: String): Boolean =
        value.length == 64 && value.all { it in '0'..'9' || it in 'a'..'f' }

    private fun constantTimeEquals(expected: String, actual: String): Boolean {
        if (expected.length != actual.length) return false
        var difference = 0
        expected.indices.forEach { difference = difference or (expected[it].code xor actual[it].code) }
        return difference == 0
    }
}
