#!/usr/bin/env python3
"""Static ordering guard for Android v4 backup/restore integration."""

from pathlib import Path

repo = Path(__file__).resolve().parents[2]
source = (repo / "app/src/main/java/com/familyhub/app/ui/settings/DataToolsScreen.kt").read_text()

def require(message: str, condition: bool) -> None:
    if not condition:
        raise AssertionError(message)

def ordered(body: str, *needles: str) -> None:
    positions = [body.index(item) for item in needles]
    require("expected order: " + " -> ".join(needles), positions == sorted(positions))

require("Timestamp must preserve seconds", '.put("seconds", v.seconds)' in source)
require("Timestamp must preserve nanoseconds", '.put("nanoseconds", v.nanoseconds)' in source)
require("unsupported values must fail closed", "unsupported record value type" in source and "else -> v.toString()" not in source)
require("backup input reads must be bounded", "BI.readBounded(it)" in source and "readBytes()" not in source)

backup = source[source.index("    fun backupJson"):source.index("    /** Entries of one kind", source.index("    fun backupJson"))]
ordered(backup, "BI.localPhotoRefs", "LocalPhotos.export")
require("export payload is v4", 'version: Int = BI.VERSION' in backup and '.put("version", version)' in backup)

save = source[source.index("    val saveBackup"):source.index("    val openBackup")]
ordered(save, "fetchParts", "backupJson", "BI.fitsVerified", "BI.buildEnvelope")
verified = save[save.index("backupInventory(parsedPayload)"):]
ordered(verified, "openOutputStream", "readBackup(BI.readBounded(it))", "runReset")
# A picture is stored only on the phone that added it, so blocking on one would stop every family backup.
require("absent pictures are named in the file", '.put("absentPhotos", JSONArray(absent))' in backup)
require("absent pictures are reported to the person", "not on this phone and not in the file" in save)
require("absent pictures do not stop the backup", "if (unreadable != 0)" not in save)
oversize = save[save.index("if (!BI.fitsVerified"):save.index("backupInventory(parsedPayload)")]
require("an oversize backup is still saved, read back and never followed by a reset",
        "openOutputStream" in oversize and "contentEquals(plain)" in oversize and "return@launch" in oversize and "runReset" not in oversize)
require("reset requires verified v4 readback", "!readBack.integrityVerified" in save and "readBack.version != BI.VERSION" in save)

read = source[source.index("private fun readBackup"):source.index("/**\n * Backup, restore")]
ordered(read, "BI.classifyVersion", "BI.verifyThen", "parseBackup(payload.decodeToString())", "backupInventory")
require("legacy path remains explicit", "LegacyUnverified" in read and "integrityVerified = false" in read)

restore = source[source.index("    restoreFile?.let"):source.index("    var askReset")]
require("legacy acknowledgement required", "confirmedLegacy" in restore and "(b.integrityVerified || confirmedLegacy)" in restore)
ordered(restore, "backupInventory(b)", "fetchFromServer", "putScopedIfMissing", "LocalPhotos.import")
require("legacy UI says integrity is unavailable", "Legacy v3 backup — integrity cannot be verified" in restore)
require("legacy restore never claims verified", "Legacy v3 restore remains unverified" in restore)
require("old merge restore is absent", ".putScoped(" not in restore)
require("record conflicts are counted", "WriteDecision.CONFLICT" in restore and "WriteDecision.OTHER_SCOPE" in restore)
require("memory media gets exact final readback", restore.count("MemoryRepository.fetchParts") >= 2)
require("post-media record verification exists", "val finalRecords" in restore and "val finalWrittenExact" in restore)
require("success requires current session and no pending work", "sessionOk && totalPending == 0" in restore)

# A picture of an entry edited after the backup must still come back, and an offline final check must not remove any.
require("pictures follow the entries on the server, edited or not", "BI.localPhotoRefs(payloadRecords(afterRecords))" in source)
require("memory photos follow the memory as it is on the server", "serverMemory[photoId] != expected" in source)
require("no picture is removed without a final server answer", "if (finalRecords == null) emptySet() else newlyImported - finalAllowedRefs" in source)
# Audit review of 372: one missing memory photo must not block every backup, and a reset must not delete what the file lacks.
require("missing memory photos are named, not fatal", "absentMemory[p.id] = r" in save and '.put("absentMemoryPhotos", JSONArray(absentMemory))' in backup)
require("missing memory photos are reported to the person", save.count("noMemoryPhoto") >= 3)
gate = save[save.index("val doomed = recordsToReset"):]
ordered(gate, "lostPictures + lostMemories == 0", "runReset(doomed)", "incompleteReset = doomed")
require("only one automatic reset", save.count("runReset(") == 1)
require("large files are built off the main thread", save.count("withContext(Dispatchers.Default)") >= 4 and "OutOfMemoryError" in save)
print("PASS Android backup DataTools integration source guard")
