package com.familyhub.app.data.remote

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

private fun rejected(value: BackupIntegrity.Verification, contains: String) {
    checks++
    check(value is BackupIntegrity.Verification.Rejected) { "Expected rejection, got $value" }
    check(value.reason.contains(contains, ignoreCase = true)) {
        "Expected rejection containing '$contains', got '${value.reason}'"
    }
}

private fun records() = listOf(
    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "same"),
    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.FAMILY, "same"),
    BackupIntegrity.RecordIdentity("items", BackupIntegrity.Scope.FAMILY, "card-1")
)

fun main() {
    val payload = """{"collections":{"expenses":[{"id":"same","_private":true,"amount":100}],"items":[]},"photos":{},"memoryPhotos":[]}""".toByteArray()
    val inventory = BackupIntegrity.Inventory(
        records = records(),
        localPhotoCount = 2,
        memoryPhotoCount = 1,
        memoryPartCount = 3
    )

    val meta = BackupIntegrity.buildMeta(payload, inventory, outerByteLength = payload.size + 100L)
    val verified = BackupIntegrity.verifyV4(payload, meta, inventory, outerByteLength = payload.size + 100L)
    ok(verified is BackupIntegrity.Verification.Verified, "exact v4 payload should verify")
    ok(meta.payloadLength == payload.size.toLong(), "payload byte length should be exact")
    ok(meta.manifest.recordCount == 3, "manifest should count records")
    ok(meta.manifest.collections["expenses"] == BackupIntegrity.ScopeCount(1, 1), "scopes stay distinct")
    ok(meta.manifest.localPhotoCount == 2 && meta.manifest.memoryPartCount == 3, "media counts included")

    ok(
        BackupIntegrity.sha256Hex("abc".toByteArray()) ==
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        "SHA-256 golden vector"
    )

    val amountMutation = payload.decodeToString().replace(""amount":100", ""amount":900").toByteArray()
    ok(amountMutation.size == payload.size, "mutation fixture must preserve byte count")
    rejected(BackupIntegrity.verifyV4(amountMutation, meta, inventory), "digest")

    val appended = payload + " ".toByteArray()
    rejected(BackupIntegrity.verifyV4(appended, meta, inventory), "length")
    rejected(BackupIntegrity.verifyV4(payload.copyOf(payload.size - 1), meta, inventory), "length")

    rejected(
        BackupIntegrity.verifyV4(payload, meta.copy(payloadLength = meta.payloadLength + 1), inventory),
        "length"
    )
    rejected(
        BackupIntegrity.verifyV4(payload, meta.copy(payloadSha256 = "A".repeat(64)), inventory),
        "Malformed"
    )
    rejected(
        BackupIntegrity.verifyV4(payload, meta.copy(algorithm = "SHA-1"), inventory),
        "algorithm"
    )
    rejected(
        BackupIntegrity.verifyV4(payload, meta.copy(version = 5), inventory),
        "version"
    )

    val changedScope = inventory.copy(
        records = listOf(
            BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.FAMILY, "same"),
            BackupIntegrity.RecordIdentity("items", BackupIntegrity.Scope.FAMILY, "card-1")
        )
    )
    rejected(BackupIntegrity.verifyV4(payload, meta, changedScope), "manifest")

    val changedMedia = inventory.copy(memoryPartCount = 2)
    rejected(BackupIntegrity.verifyV4(payload, meta, changedMedia), "manifest")

    fails<BackupIntegrity.InvalidBackup>("same collection/scope/id must be rejected") {
        BackupIntegrity.deriveManifest(
            BackupIntegrity.Inventory(
                listOf(
                    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "x"),
                    BackupIntegrity.RecordIdentity("expenses", BackupIntegrity.Scope.PERSONAL, "x")
                )
            )
        )
    }

    val reversedManifest = BackupIntegrity.deriveManifest(inventory.copy(records = records().reversed()))
    ok(reversedManifest == meta.manifest, "manifest is deterministic across input ordering")

    fails<BackupIntegrity.InvalidBackup>("missing photo/part blocks a complete envelope") {
        BackupIntegrity.buildMeta(payload, inventory.copy(missingAttachments = 1))
    }
    fails<BackupIntegrity.InvalidBackup>("negative media count") {
        BackupIntegrity.deriveManifest(inventory.copy(localPhotoCount = -1))
    }
    fails<BackupIntegrity.InvalidBackup>("invalid Firestore segment") {
        BackupIntegrity.deriveManifest(
            BackupIntegrity.Inventory(
                listOf(BackupIntegrity.RecordIdentity("bad/path", BackupIntegrity.Scope.PERSONAL, "x"))
            )
        )
    }

    val legacy = BackupIntegrity.versionStatus(3)
    ok(legacy is BackupIntegrity.VersionStatus.LegacyUnverified, "v3 remains readable but unverified")
    ok(
        (legacy as BackupIntegrity.VersionStatus.LegacyUnverified).warning.contains("cannot be verified"),
        "legacy warning is explicit"
    )
    ok(BackupIntegrity.versionStatus(4) is BackupIntegrity.VersionStatus.Current, "v4 current")
    ok(BackupIntegrity.versionStatus(2) is BackupIntegrity.VersionStatus.Unsupported, "old version unsupported")

    fails<BackupIntegrity.InvalidBackup>("invalid UTF-8") {
        BackupIntegrity.scanJson(byteArrayOf(0xC3.toByte(), 0x28))
    }
    fails<BackupIntegrity.InvalidBackup>("root must be object") {
        BackupIntegrity.scanJson("[]".toByteArray())
    }
    fails<BackupIntegrity.InvalidBackup>("mismatched structures") {
        BackupIntegrity.scanJson("""{"a":[1}}""".toByteArray())
    }
    fails<BackupIntegrity.InvalidBackup>("bad escape") {
        BackupIntegrity.scanJson("""{"a":"\q"}""".toByteArray())
    }
    fails<BackupIntegrity.InvalidBackup>("excess nesting") {
        BackupIntegrity.scanJson(
            """{"a":[[[1]]]}""".toByteArray(),
            BackupIntegrity.Limits(maxJsonDepth = 2)
        )
    }
    fails<BackupIntegrity.InvalidBackup>("string bound") {
        BackupIntegrity.scanJson(
            """{"a":"12345"}""".toByteArray(),
            BackupIntegrity.Limits(maxStringChars = 4)
        )
    }
    fails<BackupIntegrity.InvalidBackup>("token bound") {
        BackupIntegrity.scanJson(
            """{"a":1,"b":2}""".toByteArray(),
            BackupIntegrity.Limits(maxJsonTokens = 3)
        )
    }
    fails<BackupIntegrity.InvalidBackup>("payload byte bound") {
        BackupIntegrity.buildMeta(
            payload,
            inventory,
            limits = BackupIntegrity.Limits(maxPayloadBytes = payload.size - 1)
        )
    }
    fails<BackupIntegrity.InvalidBackup>("outer file byte bound") {
        BackupIntegrity.buildMeta(
            payload,
            inventory,
            outerByteLength = 1_001,
            limits = BackupIntegrity.Limits(maxOuterBytes = 1_000)
        )
    }
    rejected(
        BackupIntegrity.verifyV4(payload, meta, inventory, outerByteLength = payload.size - 1L),
        "shorter"
    )

    val reordered = """{"photos":{},"collections":{"items":[],"expenses":[{"amount":100,"_private":true,"id":"same"}]},"memoryPhotos":[]}""".toByteArray()
    ok(
        BackupIntegrity.sha256Hex(reordered) != meta.payloadSha256,
        "exact-payload design intentionally detects byte reordering"
    )
    val reorderedMeta = BackupIntegrity.buildMeta(reordered, inventory)
    ok(
        BackupIntegrity.verifyV4(reordered, reorderedMeta, inventory) is BackupIntegrity.Verification.Verified,
        "a separately exported exact payload verifies"
    )

    println("BackupIntegrityTest: $checks checks passed")
}
