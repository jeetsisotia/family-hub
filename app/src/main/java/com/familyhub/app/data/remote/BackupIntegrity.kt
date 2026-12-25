package com.familyhub.app.data.remote

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest
import java.util.Base64
import java.util.IdentityHashMap

/**
 * Pure, side-effect-free v4 backup envelope and integrity preflight.
 *
 * SHA-256 detects accidental corruption. It is not encryption, authentication, or authorization.
 * Callers must still apply current account/family/rules checks before restoring anything.
 */
object BackupIntegrity {
    const val VERSION = 4
    const val LEGACY_VERSION = 3
    const val ALGORITHM = "SHA-256"
    private const val APP = "FamilyHub"
    private const val ENCODING = "base64"
    private const val MANIFEST_FORMAT = "manifest-v1"

    data class Limits(
        val maxOuterBytes: Int = 128 * 1024 * 1024,
        val maxPayloadBytes: Int = 64 * 1024 * 1024,
        val maxManifestBytes: Int = 16 * 1024 * 1024,
        val maxJsonDepth: Int = 64,
        val maxJsonTokens: Int = 2_000_000,
        val maxStringChars: Int = 8 * 1024 * 1024,
        val maxRecords: Int = 250_000,
        val maxAttachments: Int = 250_000
    ) {
        init {
            require(maxOuterBytes > 0)
            require(maxPayloadBytes > 0)
            require(maxManifestBytes > 0)
            require(maxJsonDepth > 0)
            require(maxJsonTokens > 0)
            require(maxStringChars > 0)
            require(maxRecords > 0)
            require(maxAttachments >= 0)
        }
    }

    enum class Scope { PERSONAL, FAMILY }
    enum class AttachmentKind { LOCAL_PHOTO, MEMORY_PHOTO, MEMORY_PART }

    data class RecordIdentity(val collection: String, val scope: Scope, val id: String)

    data class PayloadRecord(
        val collection: String,
        val scope: Scope,
        val id: String,
        val fields: Map<String, Any?>
    )

    data class MediaInput(
        val localPhotos: Map<String, ByteArray> = emptyMap(),
        val memoryPhotos: Map<String, List<ByteArray>> = emptyMap(),
        /** Exact photo ids and part counts derived from memory record metadata. Never inferred from fetched parts. */
        val expectedMemoryPartCounts: Map<String, Int>,
        /** Referenced pictures that are not on this phone (each is kept only on the phone that added it). The file names them. */
        val absentLocalPhotos: Set<String> = emptySet(),
        /** Memory photos whose stored parts could not be found on the server. The file names them; it never holds part of one. */
        val absentMemoryPhotos: Set<String> = emptySet()
    )

    data class AttachmentDigest(
        val kind: AttachmentKind,
        val id: String,
        val byteLength: Long,
        val sha256: String
    )

    data class Inventory(
        val records: List<RecordIdentity>,
        val attachments: List<AttachmentDigest> = emptyList()
    )

    data class ScopeCount(val personal: Int, val family: Int) {
        val total: Int get() = personal + family
    }

    data class Manifest(
        val recordCount: Int,
        val collections: Map<String, ScopeCount>,
        val attachments: List<AttachmentDigest>
    ) {
        val localPhotoCount: Int get() = attachments.count { it.kind == AttachmentKind.LOCAL_PHOTO }
        val memoryPhotoCount: Int get() = attachments.count { it.kind == AttachmentKind.MEMORY_PHOTO }
        val memoryPartCount: Int get() = attachments.count { it.kind == AttachmentKind.MEMORY_PART }
    }

    data class Scan(val utf8Chars: Int, val maxDepth: Int, val tokenCount: Int)

    data class VerifiedEnvelope(
        val payload: ByteArray,
        val manifest: Manifest,
        val scan: Scan
    )

    sealed class VersionStatus {
        object Current : VersionStatus()
        data class LegacyUnverified(val version: Int, val warning: String) : VersionStatus()
        data class Unsupported(val version: Int, val reason: String) : VersionStatus()
    }

    sealed class EnvelopeCheck {
        data class Verified(val value: VerifiedEnvelope) : EnvelopeCheck()
        data class Rejected(val reason: String) : EnvelopeCheck()
    }

    sealed class Checked<out T> {
        data class Success<T>(val value: T) : Checked<T>()
        data class Rejected(val reason: String) : Checked<Nothing>()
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

    /** Whether a payload of this size can be saved as a fully checked v4 file. */
    fun fitsVerified(payloadBytes: Int, limits: Limits = Limits()): Boolean = payloadBytes <= limits.maxPayloadBytes

    /** Whether a file of this size can be opened again for a restore. */
    fun canReopen(fileBytes: Int, limits: Limits = Limits()): Boolean = fileBytes <= limits.maxOuterBytes

    /** Bounded read: rejects before allocating beyond the configured outer-file limit. */
    fun readBounded(input: InputStream, limits: Limits = Limits()): ByteArray {
        val out = ByteArrayOutputStream(minOf(8 * 1024, limits.maxOuterBytes))
        val buffer = ByteArray(8 * 1024)
        var total = 0
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            if (read == 0) continue
            if (total > limits.maxOuterBytes - read) throw InvalidBackup("Backup file is too large.")
            total += read
            out.write(buffer, 0, read)
        }
        return out.toByteArray()
    }

    fun classifyVersion(outer: ByteArray, limits: Limits = Limits()): VersionStatus {
        if (outer.size > limits.maxOuterBytes) return VersionStatus.Unsupported(-1, "Backup file is too large.")
        val text = decodeUtf8(outer, "Backup file is not valid UTF-8.")
        val prefix = text.take(4_096)
        if (!prefix.contains("\"app\"\\s*:\\s*\"FamilyHub\"".toRegex())) {
            return VersionStatus.Unsupported(-1, "This is not a Sarah AI backup file.")
        }
        val version = "\"version\"\\s*:\\s*(\\d+)".toRegex().find(prefix)
            ?.groupValues?.getOrNull(1)?.toIntOrNull()
            ?: return VersionStatus.Unsupported(-1, "Backup version is missing.")
        return versionStatus(version)
    }

    /** Creates the exact deterministic v4 JSON envelope. */
    fun buildEnvelope(payload: ByteArray, inventory: Inventory, limits: Limits = Limits()): ByteArray {
        if (payload.size > limits.maxPayloadBytes) throw InvalidBackup("Backup payload is too large.")
        scanJson(payload, limits)
        val manifest = deriveManifest(inventory, limits)
        val manifestBytes = encodeManifest(manifest)
        if (manifestBytes.size > limits.maxManifestBytes) throw InvalidBackup("Backup manifest is too large.")
        val text = buildString {
            append("{\"app\":\"").append(APP)
            append("\",\"version\":").append(VERSION)
            append(",\"algorithm\":\"").append(ALGORITHM)
            append("\",\"payloadEncoding\":\"").append(ENCODING)
            append("\",\"payloadLength\":").append(payload.size)
            append(",\"payloadSha256\":\"").append(sha256Hex(payload))
            append("\",\"manifestLength\":").append(manifestBytes.size)
            append(",\"manifestSha256\":\"").append(sha256Hex(manifestBytes))
            append("\",\"manifest\":\"").append(Base64.getEncoder().encodeToString(manifestBytes))
            append("\",\"payload\":\"").append(Base64.getEncoder().encodeToString(payload))
            append("\"}")
        }.toByteArray(Charsets.UTF_8)
        if (text.size > limits.maxOuterBytes) throw InvalidBackup("Backup file is too large.")
        return text
    }

    fun preflight(outer: ByteArray, limits: Limits = Limits()): EnvelopeCheck = try {
        if (outer.size > limits.maxOuterBytes) throw InvalidBackup("Backup file is too large.")
        val text = decodeUtf8(outer, "Backup file is not valid UTF-8.")
        val parsed = parseStrictEnvelope(text, limits)
        if (parsed.version != VERSION) throw InvalidBackup("Expected backup version $VERSION, found ${parsed.version}.")
        if (parsed.algorithm != ALGORITHM) throw InvalidBackup("Unsupported integrity algorithm: ${parsed.algorithm}.")
        if (parsed.encoding != ENCODING) throw InvalidBackup("Unsupported payload encoding: ${parsed.encoding}.")
        if (!isLowerHexSha256(parsed.payloadSha256) || !isLowerHexSha256(parsed.manifestSha256)) {
            throw InvalidBackup("Malformed SHA-256 digest.")
        }
        val payload = decodeBase64(parsed.payloadBase64, limits.maxPayloadBytes, "payload")
        val manifestBytes = decodeBase64(parsed.manifestBase64, limits.maxManifestBytes, "manifest")
        if (payload.size.toLong() != parsed.payloadLength) throw InvalidBackup("Payload length does not match the envelope.")
        if (manifestBytes.size.toLong() != parsed.manifestLength) throw InvalidBackup("Manifest length does not match the envelope.")
        if (!constantTimeEquals(parsed.payloadSha256, sha256Hex(payload))) {
            throw InvalidBackup("Backup payload digest does not match.")
        }
        if (!constantTimeEquals(parsed.manifestSha256, sha256Hex(manifestBytes))) {
            throw InvalidBackup("Backup manifest digest does not match.")
        }
        val scan = scanJson(payload, limits)
        val manifest = parseManifest(manifestBytes, limits)
        EnvelopeCheck.Verified(VerifiedEnvelope(payload, manifest, scan))
    } catch (e: InvalidBackup) {
        EnvelopeCheck.Rejected(e.message ?: "Invalid backup.")
    } catch (e: IllegalArgumentException) {
        EnvelopeCheck.Rejected(e.message ?: "Invalid backup.")
    }

    /** Manifest comparison occurs only after exact-byte preflight and payload parsing by the caller. */
    fun verifyInventory(verified: VerifiedEnvelope, inventory: Inventory, limits: Limits = Limits()): EnvelopeCheck {
        return try {
            val actual = deriveManifest(inventory, limits)
            if (actual != verified.manifest) EnvelopeCheck.Rejected("Backup manifest does not match the payload inventory.")
            else EnvelopeCheck.Verified(verified)
        } catch (e: InvalidBackup) {
            EnvelopeCheck.Rejected(e.message ?: "Invalid backup.")
        }
    }

    /**
     * Enforces the zero-side-effect boundary: action is invoked only after envelope and derived inventory verify.
     * inventoryReader must parse only the supplied payload and must not perform restore side effects.
     */
    fun <T> verifyThen(
        outer: ByteArray,
        inventoryReader: (ByteArray) -> Inventory,
        action: (ByteArray) -> T,
        limits: Limits = Limits()
    ): Checked<T> {
        val checked = preflight(outer, limits)
        if (checked is EnvelopeCheck.Rejected) return Checked.Rejected(checked.reason)
        val verified = (checked as EnvelopeCheck.Verified).value
        val inventory = try {
            inventoryReader(verified.payload)
        } catch (e: Exception) {
            return Checked.Rejected(e.message ?: "Backup payload could not be inventoried.")
        }
        val inventoryCheck = verifyInventory(verified, inventory, limits)
        if (inventoryCheck is EnvelopeCheck.Rejected) return Checked.Rejected(inventoryCheck.reason)
        return Checked.Success(action(verified.payload))
    }

    /**
     * Derives exact attachment identities/digests and finds local: references recursively in maps/lists.
     * Extra media is rejected so a backup cannot silently carry unrelated private files.
     */
    /**
     * Returns the exact set of phone-local photo references used by payload records.
     *
     * Export callers must use this audited recursive walk before reading any local files. That keeps
     * export and manifest derivation on the same depth/cycle rules instead of maintaining a second,
     * shallower reference scanner in UI code.
     */
    fun localPhotoRefs(
        records: List<PayloadRecord>,
        limits: Limits = Limits()
    ): Set<String> {
        if (records.size > limits.maxRecords) throw InvalidBackup("Backup contains too many records.")
        val refs = sortedSetOf<String>()
        records.forEach { record -> collectLocalRefs(record.fields, refs, limits.maxJsonDepth) }
        return refs
    }

    fun deriveInventory(
        records: List<PayloadRecord>,
        media: MediaInput,
        limits: Limits = Limits()
    ): Inventory {
        val localRefs = localPhotoRefs(records, limits)
        val localKeys = media.localPhotos.keys.toSortedSet()
        val misdeclared = media.absentLocalPhotos.filter { it in localKeys || it !in localRefs }
        if (misdeclared.isNotEmpty()) throw InvalidBackup("Backup lists a picture as absent that it holds or does not use.")
        val missingLocal = localRefs - localKeys - media.absentLocalPhotos
        if (missingLocal.isNotEmpty()) throw InvalidBackup("Backup is incomplete: missing local photo ${missingLocal.first()}.")
        val extraLocal = localKeys - localRefs
        if (extraLocal.isNotEmpty()) throw InvalidBackup("Backup contains unreferenced local photo ${extraLocal.first()}.")

        media.expectedMemoryPartCounts.forEach { (id, count) ->
            validateSegment(id, "memory photo id")
            if (count <= 0) throw InvalidBackup("Invalid expected part count for memory photo $id.")
        }
        val expectedMemory = media.expectedMemoryPartCounts.keys.toSortedSet()
        val actualMemory = media.memoryPhotos.keys.toSortedSet()
        val misdeclaredMemory = media.absentMemoryPhotos.filter { it in actualMemory || it !in expectedMemory }
        if (misdeclaredMemory.isNotEmpty()) throw InvalidBackup("Backup lists a memory photo as absent that it holds or does not use.")
        val missingMemory = expectedMemory - actualMemory - media.absentMemoryPhotos
        if (missingMemory.isNotEmpty()) throw InvalidBackup("Backup is incomplete: missing memory photo ${missingMemory.first()}.")
        val extraMemory = actualMemory - expectedMemory
        if (extraMemory.isNotEmpty()) throw InvalidBackup("Backup contains unreferenced memory photo ${extraMemory.first()}.")

        val attachments = ArrayList<AttachmentDigest>()
        localKeys.forEach { id ->
            val bytes = media.localPhotos.getValue(id)
            if (bytes.isEmpty()) throw InvalidBackup("Backup is incomplete: local photo $id is empty.")
            attachments += AttachmentDigest(AttachmentKind.LOCAL_PHOTO, id, bytes.size.toLong(), sha256Hex(bytes))
        }
        actualMemory.forEach { id ->
            val parts = media.memoryPhotos.getValue(id)
            val expectedParts = media.expectedMemoryPartCounts.getValue(id)
            if (parts.size != expectedParts) {
                throw InvalidBackup("Backup is incomplete: memory photo $id has ${parts.size} of $expectedParts parts.")
            }
            if (parts.any { it.isEmpty() }) throw InvalidBackup("Backup is incomplete: memory photo $id has an empty part.")
            val summary = ByteArrayOutputStream()
            parts.forEachIndexed { index, bytes ->
                val digest = MessageDigest.getInstance(ALGORITHM).digest(bytes)
                summary.write(intBytes(index))
                summary.write(intBytes(bytes.size))
                summary.write(digest)
                attachments += AttachmentDigest(
                    AttachmentKind.MEMORY_PART,
                    "$id#$index",
                    bytes.size.toLong(),
                    sha256Hex(bytes)
                )
            }
            val summaryBytes = summary.toByteArray()
            attachments += AttachmentDigest(
                AttachmentKind.MEMORY_PHOTO,
                id,
                parts.sumOf { it.size.toLong() },
                sha256Hex(summaryBytes)
            )
        }
        val identities = records.map { RecordIdentity(it.collection, it.scope, it.id) }
        return Inventory(identities, attachments)
    }

    fun deriveManifest(inventory: Inventory, limits: Limits = Limits()): Manifest {
        if (inventory.records.size > limits.maxRecords) throw InvalidBackup("Backup contains too many records.")
        if (inventory.attachments.size > limits.maxAttachments) throw InvalidBackup("Backup contains too many attachments.")
        val seenRecords = HashSet<String>()
        val personal = HashMap<String, Int>()
        val family = HashMap<String, Int>()
        inventory.records.forEach { record ->
            validateSegment(record.collection, "collection")
            validateSegment(record.id, "record id")
            val key = scopedKey(record)
            if (!seenRecords.add(key)) throw InvalidBackup(
                "Duplicate scoped record: ${record.collection}/${record.scope.name.lowercase()}/${record.id}"
            )
            val counts = if (record.scope == Scope.PERSONAL) personal else family
            counts[record.collection] = (counts[record.collection] ?: 0) + 1
        }
        val seenAttachments = HashSet<String>()
        inventory.attachments.forEach { attachment ->
            validateSegment(attachment.id, "attachment id")
            if (attachment.byteLength < 0) throw InvalidBackup("Attachment length cannot be negative.")
            if (!isLowerHexSha256(attachment.sha256)) throw InvalidBackup("Malformed attachment digest.")
            if (!seenAttachments.add("${attachment.kind.name}\u0000${attachment.id}")) {
                throw InvalidBackup("Duplicate attachment: ${attachment.kind.name.lowercase()}/${attachment.id}")
            }
        }
        val collections = linkedMapOf<String, ScopeCount>()
        (personal.keys + family.keys).toSortedSet().forEach { name ->
            collections[name] = ScopeCount(personal[name] ?: 0, family[name] ?: 0)
        }
        return Manifest(
            inventory.records.size,
            collections,
            inventory.attachments.sortedWith(compareBy({ it.kind.name }, { it.id }))
        )
    }

    /** Bounded structural scan to run before the Android JSON parser. */
    fun scanJson(bytes: ByteArray, limits: Limits = Limits()): Scan {
        if (bytes.size > limits.maxPayloadBytes) throw InvalidBackup("Backup payload is too large.")
        val text = decodeUtf8(bytes, "Backup payload is not valid UTF-8.")
        val first = text.indexOfFirst { !it.isWhitespace() }
        val last = text.indexOfLast { !it.isWhitespace() }
        if (first < 0 || text[first] != '{' || text[last] != '}') throw InvalidBackup("Backup payload must be a JSON object.")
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
        fun decodedStringChar() {
            stringChars++
            if (stringChars > limits.maxStringChars) throw InvalidBackup("Backup JSON string is too large.")
        }
        text.forEach { ch ->
            if (inString) {
                when {
                    unicodeRemaining > 0 -> {
                        if (!ch.isHexDigit()) throw InvalidBackup("Invalid Unicode escape in backup JSON.")
                        unicodeRemaining--
                        if (unicodeRemaining == 0) decodedStringChar()
                    }
                    escaping -> {
                        escaping = false
                        when (ch) {
                            'u' -> unicodeRemaining = 4
                            '"', '\\', '/', 'b', 'f', 'n', 'r', 't' -> decodedStringChar()
                            else -> throw InvalidBackup("Invalid escape in backup JSON.")
                        }
                    }
                    ch == '\\' -> escaping = true
                    ch == '"' -> { inString = false; token() }
                    ch.code < 0x20 -> throw InvalidBackup("Control character in backup JSON string.")
                    else -> decodedStringChar()
                }
            } else {
                when (ch) {
                    '"' -> { inString = true; stringChars = 0; atom = false }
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
                        if ((open == '{' && ch != '}') || (open == '[' && ch != ']')) throw InvalidBackup("Mismatched backup JSON structure.")
                        atom = false
                    }
                    ',', ':' -> { token(); atom = false }
                    else -> {
                        if (!ch.isWhitespace() && !atom) { token(); atom = true }
                        else if (ch.isWhitespace()) atom = false
                    }
                }
            }
        }
        if (inString || escaping || unicodeRemaining != 0 || depth != 0) throw InvalidBackup("Incomplete backup JSON.")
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

    private data class ParsedEnvelope(
        val version: Int,
        val algorithm: String,
        val encoding: String,
        val payloadLength: Long,
        val payloadSha256: String,
        val manifestLength: Long,
        val manifestSha256: String,
        val manifestBase64: String,
        val payloadBase64: String
    )

    private fun parseStrictEnvelope(text: String, limits: Limits): ParsedEnvelope {
        val c = Cursor(text)
        c.expect("{\"app\":\"$APP\",\"version\":")
        val version = c.readLong("version").toIntExact("version")
        c.expect(",\"algorithm\":\"")
        val algorithm = c.readPlainString(32, "algorithm")
        c.expect(",\"payloadEncoding\":\"")
        val encoding = c.readPlainString(32, "payload encoding")
        c.expect(",\"payloadLength\":")
        val payloadLength = c.readLong("payload length")
        c.expect(",\"payloadSha256\":\"")
        val payloadSha = c.readPlainString(64, "payload digest")
        c.expect(",\"manifestLength\":")
        val manifestLength = c.readLong("manifest length")
        c.expect(",\"manifestSha256\":\"")
        val manifestSha = c.readPlainString(64, "manifest digest")
        c.expect(",\"manifest\":\"")
        val manifest = c.readBase64(maxBase64Chars(limits.maxManifestBytes), "manifest")
        c.expect(",\"payload\":\"")
        val payload = c.readBase64(maxBase64Chars(limits.maxPayloadBytes), "payload")
        c.expect("}")
        c.finish()
        if (payloadLength < 0 || payloadLength > limits.maxPayloadBytes) throw InvalidBackup("Backup payload is too large.")
        if (manifestLength < 0 || manifestLength > limits.maxManifestBytes) throw InvalidBackup("Backup manifest is too large.")
        return ParsedEnvelope(version, algorithm, encoding, payloadLength, payloadSha, manifestLength, manifestSha, manifest, payload)
    }

    private fun encodeManifest(manifest: Manifest): ByteArray = buildString {
        append(MANIFEST_FORMAT).append('\n')
        append("records\t").append(manifest.recordCount).append('\n')
        append("collections\t").append(manifest.collections.size).append('\n')
        manifest.collections.toSortedMap().forEach { (name, count) ->
            append("c\t").append(base64Url(name)).append('\t').append(count.personal).append('\t').append(count.family).append('\n')
        }
        append("attachments\t").append(manifest.attachments.size).append('\n')
        manifest.attachments.sortedWith(compareBy({ it.kind.name }, { it.id })).forEach { item ->
            append("a\t").append(item.kind.name).append('\t').append(base64Url(item.id)).append('\t')
                .append(item.byteLength).append('\t').append(item.sha256).append('\n')
        }
    }.toByteArray(Charsets.UTF_8)

    private fun parseManifest(bytes: ByteArray, limits: Limits): Manifest {
        if (bytes.size > limits.maxManifestBytes) throw InvalidBackup("Backup manifest is too large.")
        val text = decodeUtf8(bytes, "Backup manifest is not valid UTF-8.")
        val lines = text.split('\n')
        if (lines.lastOrNull() != "") throw InvalidBackup("Backup manifest is incomplete.")
        var index = 0
        fun line(): String {
            if (index >= lines.size - 1) throw InvalidBackup("Backup manifest is incomplete.")
            return lines[index++]
        }
        if (line() != MANIFEST_FORMAT) throw InvalidBackup("Unsupported backup manifest format.")
        val recordCount = exactCount(line(), "records", limits.maxRecords)
        val collectionCount = exactCount(line(), "collections", limits.maxRecords)
        val collections = linkedMapOf<String, ScopeCount>()
        var cumulativeRecords = 0L
        repeat(collectionCount) {
            val p = line().split('\t')
            if (p.size != 4 || p[0] != "c") throw InvalidBackup("Malformed backup collection manifest.")
            val name = decodeBase64Url(p[1], "collection")
            validateSegment(name, "collection")
            val personal = parseNonNegativeInt(p[2], "personal count")
            val family = parseNonNegativeInt(p[3], "family count")
            if (personal > limits.maxRecords || family > limits.maxRecords) {
                throw InvalidBackup("Backup contains too many records.")
            }
            cumulativeRecords += personal.toLong() + family.toLong()
            if (cumulativeRecords > limits.maxRecords.toLong()) throw InvalidBackup("Backup contains too many records.")
            if (collections.put(name, ScopeCount(personal, family)) != null) throw InvalidBackup("Duplicate collection manifest.")
        }
        val attachmentCount = exactCount(line(), "attachments", limits.maxAttachments)
        val attachments = ArrayList<AttachmentDigest>(attachmentCount)
        val seenAttachments = HashSet<String>()
        repeat(attachmentCount) {
            val p = line().split('\t')
            if (p.size != 5 || p[0] != "a") throw InvalidBackup("Malformed backup attachment manifest.")
            val kind = try { AttachmentKind.valueOf(p[1]) } catch (_: Exception) { throw InvalidBackup("Unknown attachment kind.") }
            val id = decodeBase64Url(p[2], "attachment id")
            validateSegment(id, "attachment id")
            val length = p[3].toLongOrNull()?.takeIf { it >= 0 } ?: throw InvalidBackup("Invalid attachment length.")
            if (!isLowerHexSha256(p[4])) throw InvalidBackup("Malformed attachment digest.")
            if (!seenAttachments.add("${kind.name}\u0000$id")) throw InvalidBackup("Duplicate attachment manifest.")
            attachments += AttachmentDigest(kind, id, length, p[4])
        }
        if (index != lines.size - 1) throw InvalidBackup("Unexpected backup manifest data.")
        val manifest = Manifest(recordCount, collections, attachments)
        if (cumulativeRecords != recordCount.toLong()) throw InvalidBackup("Backup manifest record count does not add up.")
        val canonical = encodeManifest(manifest)
        if (!bytes.contentEquals(canonical)) throw InvalidBackup("Backup manifest is not canonical.")
        return manifest
    }

    private fun exactCount(line: String, label: String, max: Int): Int {
        val p = line.split('\t')
        if (p.size != 2 || p[0] != label) throw InvalidBackup("Malformed backup $label manifest.")
        val value = parseNonNegativeInt(p[1], label)
        if (value > max) throw InvalidBackup("Backup contains too many $label.")
        return value
    }

    private fun parseNonNegativeInt(value: String, label: String): Int =
        value.toIntOrNull()?.takeIf { it >= 0 } ?: throw InvalidBackup("Invalid $label.")

    private fun collectLocalRefs(value: Any?, out: MutableSet<String>, maxDepth: Int) {
        val visiting = IdentityHashMap<Any, Boolean>()
        fun walk(current: Any?, depth: Int) {
            if (depth > maxDepth) throw InvalidBackup("Record values are nested too deeply.")
            when (current) {
                is String -> if (current.startsWith("local:")) out += current
                is Map<*, *> -> {
                    if (visiting.put(current, true) != null) throw InvalidBackup("Record values contain a cycle.")
                    current.values.forEach { walk(it, depth + 1) }
                    visiting.remove(current)
                }
                is Iterable<*> -> {
                    if (visiting.put(current, true) != null) throw InvalidBackup("Record values contain a cycle.")
                    current.forEach { walk(it, depth + 1) }
                    visiting.remove(current)
                }
                is Array<*> -> {
                    if (visiting.put(current, true) != null) throw InvalidBackup("Record values contain a cycle.")
                    current.forEach { walk(it, depth + 1) }
                    visiting.remove(current)
                }
            }
        }
        walk(value, 0)
    }

    private class Cursor(private val text: String) {
        private var index = 0
        fun expect(value: String) {
            if (!text.regionMatches(index, value, 0, value.length)) throw InvalidBackup("Malformed v4 backup envelope.")
            index += value.length
        }
        fun readLong(label: String): Long {
            val start = index
            while (index < text.length && text[index] in '0'..'9') index++
            if (index == start) throw InvalidBackup("Invalid $label.")
            return text.substring(start, index).toLongOrNull() ?: throw InvalidBackup("Invalid $label.")
        }
        fun readPlainString(max: Int, label: String): String {
            val start = index
            while (index < text.length && text[index] != '"') {
                val ch = text[index]
                if (ch == '\\' || ch.code < 0x20 || index - start >= max) throw InvalidBackup("Invalid $label.")
                index++
            }
            if (index >= text.length) throw InvalidBackup("Incomplete $label.")
            val value = text.substring(start, index)
            index++
            return value
        }
        fun readBase64(max: Int, label: String): String {
            val start = index
            while (index < text.length && text[index] != '"') {
                val ch = text[index]
                if (!(ch.isLetterOrDigit() || ch == '+' || ch == '/' || ch == '=') || index - start >= max) {
                    throw InvalidBackup("Invalid $label encoding.")
                }
                index++
            }
            if (index >= text.length) throw InvalidBackup("Incomplete $label.")
            val value = text.substring(start, index)
            index++
            return value
        }
        fun finish() {
            if (index != text.length) throw InvalidBackup("Unexpected data after v4 backup envelope.")
        }
    }

    private fun decodeBase64(value: String, maxBytes: Int, label: String): ByteArray {
        if (value.length > maxBase64Chars(maxBytes)) throw InvalidBackup("Backup $label is too large.")
        return try {
            Base64.getDecoder().decode(value).also {
                if (it.size > maxBytes) throw InvalidBackup("Backup $label is too large.")
            }
        } catch (e: InvalidBackup) {
            throw e
        } catch (_: Exception) {
            throw InvalidBackup("Invalid backup $label encoding.")
        }
    }

    private fun maxBase64Chars(bytes: Int): Int {
        val encoded = ((bytes.toLong() + 2L) / 3L) * 4L
        return minOf(Int.MAX_VALUE.toLong(), encoded + 4L).toInt()
    }

    private fun base64Url(value: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(value.toByteArray(Charsets.UTF_8))

    private fun decodeBase64Url(value: String, label: String): String = try {
        decodeUtf8(Base64.getUrlDecoder().decode(value), "Invalid $label.")
    } catch (e: InvalidBackup) {
        throw e
    } catch (_: Exception) {
        throw InvalidBackup("Invalid $label.")
    }

    private fun decodeUtf8(bytes: ByteArray, message: String): String = try {
        Charsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString()
    } catch (_: Exception) {
        throw InvalidBackup(message)
    }

    private fun validateSegment(value: String, label: String) {
        if (value.isBlank() || value.length > 1_500 || '/' in value || '\u0000' in value) throw InvalidBackup("Invalid $label.")
    }

    private fun scopedKey(record: RecordIdentity): String {
        fun part(value: String) = "${value.toByteArray(Charsets.UTF_8).size}:$value"
        return part(record.collection) + part(record.scope.name) + part(record.id)
    }

    private fun intBytes(value: Int): ByteArray = byteArrayOf(
        (value ushr 24).toByte(), (value ushr 16).toByte(), (value ushr 8).toByte(), value.toByte()
    )

    private fun Long.toIntExact(label: String): Int {
        if (this < Int.MIN_VALUE || this > Int.MAX_VALUE) throw InvalidBackup("Invalid $label.")
        return toInt()
    }

    private fun Char.isHexDigit(): Boolean = this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'
    private fun isLowerHexSha256(value: String): Boolean = value.length == 64 && value.all { it in '0'..'9' || it in 'a'..'f' }
    private fun constantTimeEquals(expected: String, actual: String): Boolean {
        if (expected.length != actual.length) return false
        var difference = 0
        expected.indices.forEach { difference = difference or (expected[it].code xor actual[it].code) }
        return difference == 0
    }
}
