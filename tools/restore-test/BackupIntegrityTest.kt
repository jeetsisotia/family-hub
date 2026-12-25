package com.familyhub.app.data.remote

import java.io.ByteArrayInputStream
import java.util.Base64

private var checks = 0

private fun ok(value: Boolean, message: String) {
    checks++
    check(value) { message }
}

private inline fun <reified T : Throwable> fails(message: String, block: () -> Unit) {
    checks++
    try {
        block()
        error("Expected ${T::class.java.simpleName}: $message")
    } catch (e: Throwable) {
        check(e is T) { "Expected ${T::class.java.simpleName}, got ${e.javaClass.simpleName}: $message" }
    }
}

private fun rejected(value: BackupIntegrity.EnvelopeCheck, contains: String) {
    checks++
    check(value is BackupIntegrity.EnvelopeCheck.Rejected) { "Expected rejection, got $value" }
    check(value.reason.contains(contains, ignoreCase = true)) {
        "Expected rejection containing '$contains', got '${value.reason}'"
    }
}

private fun records(amount: Int = 100): List<BackupIntegrity.PayloadRecord> = listOf(
    BackupIntegrity.PayloadRecord(
        "expenses", BackupIntegrity.Scope.PERSONAL, "same",
        mapOf("id" to "same", "amount" to amount, "proof" to mapOf("front" to "local:one"))
    ),
    BackupIntegrity.PayloadRecord(
        "expenses", BackupIntegrity.Scope.FAMILY, "same",
        mapOf("id" to "same", "attachments" to listOf("note", mapOf("receipt" to "local:two")))
    ),
    BackupIntegrity.PayloadRecord(
        "items", BackupIntegrity.Scope.FAMILY, "memory-1",
        mapOf("id" to "memory-1", "type" to "memory")
    )
)

private fun media(one: String = "one"): BackupIntegrity.MediaInput = BackupIntegrity.MediaInput(
    localPhotos = mapOf(
        "local:one" to one.toByteArray(),
        "local:two" to "two".toByteArray()
    ),
    memoryPhotos = mapOf("photo-1" to listOf("part-a".toByteArray(), "part-b".toByteArray())),
    expectedMemoryPartCounts = mapOf("photo-1" to 2)
)

private fun rawEnvelope(payload: ByteArray, manifest: ByteArray): ByteArray = buildString {
    append("{\"app\":\"FamilyHub\",\"version\":4,\"algorithm\":\"SHA-256\",\"payloadEncoding\":\"base64\"")
    append(",\"payloadLength\":").append(payload.size)
    append(",\"payloadSha256\":\"").append(BackupIntegrity.sha256Hex(payload))
    append("\",\"manifestLength\":").append(manifest.size)
    append(",\"manifestSha256\":\"").append(BackupIntegrity.sha256Hex(manifest))
    append("\",\"manifest\":\"").append(Base64.getEncoder().encodeToString(manifest))
    append("\",\"payload\":\"").append(Base64.getEncoder().encodeToString(payload)).append("\"}")
}.toByteArray()

fun main() {
    val payloadText = """{"collections":{"expenses":[{"id":"same","_private":true,"amount":100}],"items":[]},"photos":{},"memoryPhotos":{}}"""
    val payload = payloadText.toByteArray()
    val inventory = BackupIntegrity.deriveInventory(records(), media())

    val envelope = BackupIntegrity.buildEnvelope(payload, inventory)
    val preflight = BackupIntegrity.preflight(envelope)
    ok(preflight is BackupIntegrity.EnvelopeCheck.Verified, "exact v4 envelope should preflight")
    val verified = (preflight as BackupIntegrity.EnvelopeCheck.Verified).value
    ok(verified.payload.contentEquals(payload), "exact payload bytes should round-trip")
    ok(verified.manifest.recordCount == 3, "manifest record count")
    ok(verified.manifest.collections["expenses"] == BackupIntegrity.ScopeCount(1, 1), "scopes stay distinct")
    ok(verified.manifest.localPhotoCount == 2, "local photo identities included")
    ok(verified.manifest.memoryPhotoCount == 1, "memory photo identity included")
    ok(verified.manifest.memoryPartCount == 2, "memory parts included")
    ok(
        BackupIntegrity.verifyInventory(verified, inventory) is BackupIntegrity.EnvelopeCheck.Verified,
        "derived inventory should verify"
    )

    ok(
        BackupIntegrity.sha256Hex("abc".toByteArray()) ==
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        "SHA-256 golden vector"
    )

    val mutatedPayload = payloadText.replace("\"amount\":100", "\"amount\":900").toByteArray()
    ok(mutatedPayload.size == payload.size, "mutation fixture keeps payload byte length")
    val encodedPayload = Base64.getEncoder().encodeToString(payload)
    val encodedMutation = Base64.getEncoder().encodeToString(mutatedPayload)
    val corrupted = envelope.decodeToString().replace(encodedPayload, encodedMutation).toByteArray()
    rejected(BackupIntegrity.preflight(corrupted), "digest")
    rejected(BackupIntegrity.preflight(envelope + ' '.code.toByte()), "Unexpected")
    rejected(BackupIntegrity.preflight(envelope.copyOf(envelope.size - 1)), "Malformed")

    val changedAmountInventory = BackupIntegrity.deriveInventory(records(900), media())
    ok(
        BackupIntegrity.verifyInventory(verified, changedAmountInventory) is BackupIntegrity.EnvelopeCheck.Verified,
        "record values are protected by exact payload digest, not duplicated in the manifest"
    )
    val changedMediaInventory = BackupIntegrity.deriveInventory(records(), media("changed"))
    rejected(BackupIntegrity.verifyInventory(verified, changedMediaInventory), "manifest")

    var inventoried = 0
    var sideEffects = 0
    val corruptResult = BackupIntegrity.verifyThen(
        corrupted,
        inventoryReader = { inventoried++; inventory },
        action = { sideEffects++; "restored" }
    )
    ok(corruptResult is BackupIntegrity.Checked.Rejected, "corrupt envelope rejected")
    ok(inventoried == 0 && sideEffects == 0, "corruption rejected before parsing and side effects")

    val mismatchResult = BackupIntegrity.verifyThen(
        envelope,
        inventoryReader = { inventoried++; changedMediaInventory },
        action = { sideEffects++; "restored" }
    )
    ok(mismatchResult is BackupIntegrity.Checked.Rejected, "manifest mismatch rejected")
    ok(inventoried == 1 && sideEffects == 0, "manifest mismatch rejected before side effects")

    val success = BackupIntegrity.verifyThen(
        envelope,
        inventoryReader = { inventory },
        action = { it.decodeToString() }
    )
    ok(success is BackupIntegrity.Checked.Success && success.value == payloadText, "verified action receives exact payload")

    val auditedRefs = BackupIntegrity.localPhotoRefs(records())
    ok(auditedRefs == setOf("local:one", "local:two"), "public export scanner finds nested local refs")
    val attachmentIds = inventory.attachments.map { it.kind to it.id }.toSet()
    ok(BackupIntegrity.AttachmentKind.LOCAL_PHOTO to "local:one" in attachmentIds, "nested map local ref found")
    ok(BackupIntegrity.AttachmentKind.LOCAL_PHOTO to "local:two" in attachmentIds, "nested list local ref found")
    ok(BackupIntegrity.AttachmentKind.MEMORY_PART to "photo-1#1" in attachmentIds, "memory part identity includes order")

    fails<BackupIntegrity.InvalidBackup>("missing nested local ref") {
        BackupIntegrity.deriveInventory(records(), media().copy(localPhotos = mapOf("local:one" to "one".toByteArray())))
    }
    fails<BackupIntegrity.InvalidBackup>("unreferenced local media") {
        BackupIntegrity.deriveInventory(
            records(),
            media().copy(localPhotos = media().localPhotos + ("local:extra" to "x".toByteArray()))
        )
    }
    fails<BackupIntegrity.InvalidBackup>("missing memory photo") {
        BackupIntegrity.deriveInventory(records(), media().copy(memoryPhotos = emptyMap()))
    }
    fails<BackupIntegrity.InvalidBackup>("shortened memory photo") {
        BackupIntegrity.deriveInventory(
            records(),
            media().copy(memoryPhotos = mapOf("photo-1" to listOf("part-a".toByteArray())))
        )
    }
    fails<BackupIntegrity.InvalidBackup>("empty memory part") {
        BackupIntegrity.deriveInventory(
            records(),
            media().copy(memoryPhotos = mapOf("photo-1" to listOf("part-a".toByteArray(), byteArrayOf())))
        )
    }
    fails<BackupIntegrity.InvalidBackup>("empty local photo") {
        BackupIntegrity.deriveInventory(
            records(),
            media().copy(localPhotos = media().localPhotos + ("local:one" to byteArrayOf()))
        )
    }

    fails<BackupIntegrity.InvalidBackup>("duplicate same scoped id") {
        BackupIntegrity.deriveManifest(
            BackupIntegrity.Inventory(
                listOf(
                    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "x"),
                    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "x")
                )
            )
        )
    }
    val sameIdDifferentScope = BackupIntegrity.deriveManifest(
        BackupIntegrity.Inventory(
            listOf(
                BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "x"),
                BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.FAMILY, "x")
            )
        )
    )
    ok(sameIdDifferentScope.recordCount == 2, "same bare id remains valid in different scopes")

    val v3 = """{"app":"FamilyHub","version":3,"collections":{}}""".toByteArray()
    val legacy = BackupIntegrity.classifyVersion(v3)
    ok(legacy is BackupIntegrity.VersionStatus.LegacyUnverified, "v3 is explicitly unverified")
    ok(
        (legacy as BackupIntegrity.VersionStatus.LegacyUnverified).warning.contains("cannot be verified"),
        "legacy warning is explicit"
    )
    ok(BackupIntegrity.classifyVersion(envelope) is BackupIntegrity.VersionStatus.Current, "v4 classified current")

    fails<BackupIntegrity.InvalidBackup>("bounded stream") {
        BackupIntegrity.readBounded(
            ByteArrayInputStream(ByteArray(11)),
            BackupIntegrity.Limits(maxOuterBytes = 10)
        )
    }
    rejected(
        BackupIntegrity.preflight(envelope, BackupIntegrity.Limits(maxOuterBytes = envelope.size - 1)),
        "large"
    )
    val hugeCountManifest = buildString {
        append("manifest-v1\nrecords\t1\ncollections\t1\n")
        append("c\t").append(Base64.getUrlEncoder().withoutPadding().encodeToString("expenses".toByteArray()))
        append("\t2147483647\t1\nattachments\t0\n")
    }.toByteArray()
    rejected(BackupIntegrity.preflight(rawEnvelope(payload, hugeCountManifest)), "many records")
    fails<BackupIntegrity.InvalidBackup>("invalid UTF-8 payload") {
        BackupIntegrity.scanJson(byteArrayOf(0xC3.toByte(), 0x28))
    }
    fails<BackupIntegrity.InvalidBackup>("deep JSON") {
        BackupIntegrity.scanJson(
            """{"a":[[[1]]]}""".toByteArray(),
            BackupIntegrity.Limits(maxJsonDepth = 2)
        )
    }
    fails<BackupIntegrity.InvalidBackup>("escaped-string bound") {
        BackupIntegrity.scanJson(
            """{"a":"\n\n"}""".toByteArray(),
            BackupIntegrity.Limits(maxStringChars = 1)
        )
    }

    val reorderedPayload = """{"photos":{},"collections":{"items":[],"expenses":[{"amount":100,"_private":true,"id":"same"}]},"memoryPhotos":{}}""".toByteArray()
    val reorderedEnvelope = BackupIntegrity.buildEnvelope(reorderedPayload, inventory)
    ok(!envelope.contentEquals(reorderedEnvelope), "exact-payload design detects byte reordering")
    ok(BackupIntegrity.preflight(reorderedEnvelope) is BackupIntegrity.EnvelopeCheck.Verified, "separate exact export verifies")

    // A family member's picture is only on their phone: the backup names it and still verifies.
    val partial = media().let { it.copy(localPhotos = it.localPhotos - "local:two", absentLocalPhotos = setOf("local:two")) }
    ok(BackupIntegrity.preflight(BackupIntegrity.buildEnvelope(payload, BackupIntegrity.deriveInventory(records(), partial))) is BackupIntegrity.EnvelopeCheck.Verified, "a named absent picture does not stop a backup")
    fails<BackupIntegrity.InvalidBackup>("an unnamed absent picture is refused") { BackupIntegrity.deriveInventory(records(), partial.copy(absentLocalPhotos = emptySet())) }
    fails<BackupIntegrity.InvalidBackup>("a held picture cannot be named absent") { BackupIntegrity.deriveInventory(records(), media().copy(absentLocalPhotos = setOf("local:two"))) }
    val noMemory = media().copy(memoryPhotos = emptyMap(), absentMemoryPhotos = setOf("photo-1"))
    ok(BackupIntegrity.preflight(BackupIntegrity.buildEnvelope(payload, BackupIntegrity.deriveInventory(records(), noMemory))) is BackupIntegrity.EnvelopeCheck.Verified, "a named absent memory photo does not stop a backup")
    fails<BackupIntegrity.InvalidBackup>("an unnamed absent memory photo is refused") { BackupIntegrity.deriveInventory(records(), noMemory.copy(absentMemoryPhotos = emptySet())) }
    fails<BackupIntegrity.InvalidBackup>("a held memory photo cannot be named absent") { BackupIntegrity.deriveInventory(records(), media().copy(absentMemoryPhotos = setOf("photo-1"))) }
    fails<BackupIntegrity.InvalidBackup>("an unknown memory photo cannot be named absent") { BackupIntegrity.deriveInventory(records(), media().copy(absentMemoryPhotos = setOf("zzz"))) }
    fails<BackupIntegrity.InvalidBackup>("a memory photo with an empty part is still refused") { BackupIntegrity.deriveInventory(records(), media().copy(memoryPhotos = mapOf("photo-1" to listOf("a".toByteArray(), ByteArray(0))))) }
    fails<BackupIntegrity.InvalidBackup>("an unused picture cannot be named absent") { BackupIntegrity.deriveInventory(records(), media().copy(absentLocalPhotos = setOf("local:zzz"))) }
    val small = BackupIntegrity.Limits(maxPayloadBytes = 10, maxOuterBytes = 20)
    ok(BackupIntegrity.fitsVerified(10, small) && !BackupIntegrity.fitsVerified(11, small), "verified size limit is exact")
    ok(BackupIntegrity.canReopen(20, small) && !BackupIntegrity.canReopen(21, small), "a file that could not be reopened is never saved")
    BackupIntegrity.Limits().let { ok(it.maxPayloadBytes / 3L * 4 + it.maxManifestBytes / 3L * 4 <= it.maxOuterBytes, "the largest verified payload always fits its own file") }
    println("ALL PASSED (BackupIntegrityTest, $checks checks)")
}
