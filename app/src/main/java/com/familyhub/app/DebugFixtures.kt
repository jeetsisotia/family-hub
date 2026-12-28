package com.familyhub.app

import com.familyhub.app.data.remote.BackupIntegrity
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.familyhub.app.ui.ai.AiAction
import com.familyhub.app.ui.ai.AssistantMemory
import com.familyhub.app.ui.ai.ChatMsg
import com.familyhub.app.work.AlarmActionReceiver
import com.familyhub.app.work.AlarmScheduler
import com.familyhub.app.calling.CallSessions
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout

/**
 * QA-only fixtures for the emulator checks (S1, F6, H2). They are reachable ONLY from [DemoActivity], and DemoActivity asks for
 * them only when `BuildConfig.DEBUG && store == "emulator"` (see the `fixtures` flag there). The activity itself can be started only
 * by the test shell (it requires the DUMP permission). Nothing here exports a component, changes a permission, calls an AI service or
 * reads a real account: every record is made up and lives in the local Firestore emulator.
 */
internal object DebugFixtures {
    /** F6: the assistant already shows ONE valid expense card (Rs. 40, travel, HDFC, UPI, Rajesh), as an AI reply would, with no AI service. */
    fun scriptedExpenseCard() {
        val msgs = AssistantMemory.messages
        msgs.clear()
        msgs.add(ChatMsg(true, "Add the Rs. 40 in expense of travel today from HDFC bank via UPI to Rajesh", aiText = null))
        msgs.add(
            ChatMsg(
                false, "Tap Add to confirm:",
                listOf(
                    AiAction(
                        kind = "expense", title = "Travel to Rajesh", amount = 40.0, category = "Travel", method = "UPI", account = "HDFC",
                        payee = "Rajesh", dateMillis = com.familyhub.app.ui.modules.localNoon(System.currentTimeMillis())
                    )
                ),
                aiText = null
            )
        )
    }

    const val H2_CODE = 91_001

    /**
     * H2: post a synthetic dose notification and press "Taken" the way the real button does: an explicit in-app broadcast to the
     * existing, NON-exported [AlarmActionReceiver] (an app may always call its own receivers). [path] is the synthetic medicine
     * document (a missing one makes the write fail, so the notification must stay).
     */
    /** Test identity and scope must be genuinely observed by the production account/family observer. */
    private suspend fun awaitH2Scope(uid: String, familyId: String, timeoutMillis: Long = 20_000L) {
        withTimeout(timeoutMillis) {
            while (CallSessions.notificationFamilyId(uid) != familyId) delay(100)
        }
    }

    /** Prepare one real producer-scoped action without sending it (allows QA to switch family first). */
    private suspend fun h2Prepare(ctx: Context, path: String, slot: String, uid: String, familyId: String): Intent {
        val prefix = "users/$uid/items/qa_"
        require(path.startsWith(prefix) && '/' !in path.removePrefix(prefix)) { "Synthetic medicine path required" }
        awaitH2Scope(uid, familyId)
        com.familyhub.app.work.Notifier.ensureChannels(ctx)
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val actionIntent = Intent(ctx, AlarmActionReceiver::class.java).apply {
            action = AlarmActionReceiver.ACTION_TAKEN
            putExtra(AlarmScheduler.EXTRA_PATH, path)
            putExtra(AlarmScheduler.EXTRA_SLOT, slot)
            putExtra(AlarmScheduler.EXTRA_CODE, H2_CODE)
            putExtra(MainActivity.EXTRA_ROUTE_UID, uid)
            putExtra(MainActivity.EXTRA_ROUTE_FAMILY, familyId)
        }
        val action = PendingIntent.getBroadcast(ctx, H2_CODE, actionIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = androidx.core.app.NotificationCompat.Builder(ctx, com.familyhub.app.work.Notifier.CH_TIMED)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("QA dose fixture")
            .setContentText("Synthetic medicine, made-up data")
            .addAction(0, "QA fixture Taken", action)
            .build()
        nm.notify(H2_CODE, n)
        android.util.Log.i("QA-H2", "QA_H2_PREPARED")
        return actionIntent
    }

    private fun h2Fire(ctx: Context, original: Intent) {
        ctx.sendBroadcast(original)
        android.util.Log.i("QA-H2", "QA_H2_FIRED")
    }

    suspend fun h2Taken(ctx: Context, path: String, slot: String, uid: String, familyId: String) {
        val original = h2Prepare(ctx, path, slot, uid, familyId)
        awaitH2Scope(uid, familyId)
        h2Fire(ctx, original)
    }

    /** Stay in the original activity/process while the harness changes the real emulator profile. */
    suspend fun h2FamilySwitch(ctx: Context, path: String, slot: String, uid: String, familyId: String, switchTo: String) {
        require(switchTo != familyId && switchTo.isNotBlank()) { "A different synthetic family is required" }
        val original = h2Prepare(ctx, path, slot, uid, familyId)
        android.util.Log.i("QA-H2", "QA_H2_SWITCH_WAIT")
        awaitH2Scope(uid, switchTo, 75_000L)
        android.util.Log.i("QA-H2", "QA_H2_SWITCH_VERIFIED")
        h2Fire(ctx, original) // original producer extras are never rewritten
    }

    /**
     * Restore: a synthetic backup file made here (no real data) and an ActivityResultRegistry that answers the "Choose backup file"
     * picker with it, so the real Restore screen and write path run without the system file picker. [kind] "same" is a backup of the
     * demo family in the old format, "same_v4" the same entries in the checked format, "other" claims to be from another family (the screen must refuse it and write nothing).
     */
    fun restoreOwner(ctx: Context, kind: String): androidx.activity.result.ActivityResultRegistryOwner {
        val now = System.currentTimeMillis()
        fun rec(id: String, amount: Double, extra: String = "") =
            """{"id":"$id","type":"EXPENSE","title":"QA restore $id","amountInr":$amount,"dateMillis":$now,"isDeleted":false$extra}"""
        val family = if (kind == "other") "other-family" else "demo-family"
        val checked = kind == "same_v4"
        val json = """{"app":"FamilyHub","version":${if (checked) 4 else 3},"createdAt":$now,"familyId":"$family","familyName":"QA Family","byUid":"demo-user","collections":{"expenses":[""" +
            listOf(
                rec("qa_r_new", 111.5), rec("qa_r_whole", 250.0), rec("qa_r_same", 222.5), rec("qa_r_conflict", 5.5),
                rec("qa_r_priv", 77.5, ""","_private":true"""), rec("qa_r_scope", 8.5, ""","_private":true""")
            ).joinToString(",") + """],"items":[],"events":[],"tasks":[],"trips":[]},"photos":{},"memoryPhotos":{}}"""
        val file = java.io.File(ctx.cacheDir, "qa-restore.json").also {
            if (!checked) it.writeText(json)
            else {
                val rows = listOf("qa_r_new" to false, "qa_r_whole" to false, "qa_r_same" to false, "qa_r_conflict" to false, "qa_r_priv" to true, "qa_r_scope" to true)
                val inventory = BackupIntegrity.deriveInventory(rows.map { (id, own) ->
                    BackupIntegrity.PayloadRecord("expenses", if (own) BackupIntegrity.Scope.PERSONAL else BackupIntegrity.Scope.FAMILY, id, emptyMap())
                }, BackupIntegrity.MediaInput(expectedMemoryPartCounts = emptyMap()))
                it.writeBytes(BackupIntegrity.buildEnvelope(json.toByteArray(Charsets.UTF_8), inventory))
            }
        }
        val uri = android.net.Uri.fromFile(file)
        val registry = object : androidx.activity.result.ActivityResultRegistry() {
            override fun <I, O> onLaunch(
                requestCode: Int, contract: androidx.activity.result.contract.ActivityResultContract<I, O>, input: I,
                options: androidx.core.app.ActivityOptionsCompat?
            ) {
                if (contract is androidx.activity.result.contract.ActivityResultContracts.OpenDocument) dispatchResult(requestCode, uri)
            }
        }
        return object : androidx.activity.result.ActivityResultRegistryOwner { override val activityResultRegistry: androidx.activity.result.ActivityResultRegistry get() = registry }
    }
}
