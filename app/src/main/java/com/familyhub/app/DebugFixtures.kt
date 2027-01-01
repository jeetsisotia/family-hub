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
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.tasks.await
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
        val own = "users/$uid/items/qa_"; val shared = "families/$familyId/items/qa_"
        require(listOf(own, shared).any { path.startsWith(it) && '/' !in path.removePrefix(it) }) { "Synthetic medicine path required" }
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

    suspend fun h2Taken(ctx: Context, path: String, slot: String, uid: String, familyId: String, waitForNetwork: Boolean = false) {
        val db = com.google.firebase.firestore.FirebaseFirestore.getInstance()
        // The records a phone in use already has: the medicine, the family and the person's own rights.
        if (waitForNetwork) for (p in listOf(path, "families/$familyId", "families/$familyId/members/$uid"))
            db.document(p).get(com.google.firebase.firestore.Source.SERVER).await()
        val original = h2Prepare(ctx, path, slot, uid, familyId)
        awaitH2Scope(uid, familyId)
        if (waitForNetwork) { android.util.Log.i("QA-H2", "QA_H2_NETWORK_WAIT"); delay(12_000L) }     // the harness cuts the connection here
        h2Fire(ctx, original)
        if (waitForNetwork) {
            delay(10_000L)
            val here = db.document(path).get(com.google.firebase.firestore.Source.CACHE).await().get("taken") as? Map<*, *>
            android.util.Log.i("QA-H2", if (here?.get(slot) == true) "QA_H2_PHONE_SHOWS_TAKEN" else "QA_H2_PHONE_SHOWS_OPEN")
        }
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

    /** A real alarm through the production scheduler; the harness then ends this process before it fires. */
    suspend fun h2Alarm(ctx: Context, path: String, slot: String, uid: String, familyId: String, second: Boolean) {
        val prefix = "users/$uid/items/qa_"
        require(path.startsWith(prefix) && '/' !in path.removePrefix(prefix)) { "Synthetic medicine path required" }
        awaitH2Scope(uid, familyId)
        com.familyhub.app.work.Notifier.ensureChannels(ctx)
        // The synthetic reminders whose id starts with this path's id, planned by the production planner as after any change of the list.
        if (slot == "reminders") {
            val db = com.google.firebase.firestore.FirebaseFirestore.getInstance()
            var found = emptyList<Map<String, Any?>>()
            withTimeout(20_000L) {
                while (found.isEmpty()) {
                    db.collection("users/$uid/items").get().addOnSuccessListener { r ->
                        found = r.documents.filter { it.id.startsWith(path.substringAfterLast('/')) }
                            .map { it.data.orEmpty() + mapOf("id" to it.id, com.familyhub.app.data.remote.PRIVATE_FLAG to true) }
                    }
                    delay(500)
                }
            }
            AlarmScheduler.scheduleAll(ctx, found, familyId, uid)
            android.util.Log.i("QA-H2", "QA_H2_ALARM_SET")
            return
        }
        AlarmScheduler.schedule(ctx, ctx.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager,
            AlarmScheduler.Planned(
                code = H2_CODE, at = System.currentTimeMillis() + 25_000L, title = "QA dose fixture",
                text = "Synthetic medicine, made-up data", kind = if (second) "medicine_check" else "medicine", path = path, slot = slot, hasStock = true,
                scope = com.familyhub.app.ui.navigation.NavigationScope(uid, familyId)))
        // The process that the alarm starts uses the test database too (see FamilyHubApplication).
        ctx.getSharedPreferences("qa_restart", Context.MODE_PRIVATE).edit().putLong("at", System.currentTimeMillis()).commit()
        android.util.Log.i("QA-H2", "QA_H2_ALARM_SET")
    }

    /** Real OS widget host in the existing emulator-only DemoActivity; no production binding grant. */
    fun shoppingWidgetHost(activity: androidx.fragment.app.FragmentActivity,
                           repo: com.familyhub.app.data.remote.RecordRepository, uid: String) {
        require(uid == "qa-user-w") { "Synthetic widget account required" }
        val manager = android.appwidget.AppWidgetManager.getInstance(activity)
        val host = android.appwidget.AppWidgetHost(activity, 91_013)
        val provider = android.content.ComponentName(activity, com.familyhub.app.widget.ShoppingWidget::class.java)
        val column = android.widget.LinearLayout(activity).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            val padding = (24 * resources.displayMetrics.density).toInt()
            setPadding(padding, padding * 2, padding, padding)
        }
        val label = android.widget.TextView(activity).apply { text = "QA widget binding" }
        val publish = android.widget.Button(activity).apply { text = "Publish verified family widget"; isEnabled = false }
        val close = android.widget.Button(activity).apply { text = "Clean up test widget" }
        column.addView(label)
        column.addView(publish)
        column.addView(close)
        activity.setContentView(column)
        var previousPrivate: Boolean? = null
        var boundId: Int? = null
        var closed = false
        var publication: kotlinx.coroutines.Job? = null
        fun cleanup(): Boolean {
            if (!closed) {
                closed = true
                publish.isEnabled = false
                publication?.cancel()
                if (CallSessions.currentAccount()?.uid == uid) {
                    previousPrivate?.let { com.familyhub.app.widget.HomeWidgets.setPrivate(activity, it) }
                    com.familyhub.app.widget.HomeWidgets.setScope(activity, uid, null)
                }
                runCatching { host.stopListening() }
                runCatching { host.deleteHost() } // dedicated test host only
            }
            return boundId?.let { manager.getAppWidgetInfo(it) == null } ?: true
        }
        activity.lifecycle.addObserver(object : androidx.lifecycle.DefaultLifecycleObserver {
            override fun onDestroy(owner: androidx.lifecycle.LifecycleOwner) { cleanup() }
        })
        close.setOnClickListener { label.text = if (cleanup()) "QA widget cleaned up" else "QA widget FAILED: bound id remains" }
        fun attachBoundWidget(id: Int) {
            val info = checkNotNull(manager.getAppWidgetInfo(id)) { "No bound OS widget info" }
            check(info.provider == provider) { "Incorrect bound provider" }
            val view = host.createView(activity, id, info)
            column.addView(view, android.widget.LinearLayout.LayoutParams(-1,
                (260 * activity.resources.displayMetrics.density).toInt()))
            host.startListening()
            label.text = "QA widget bound id $id"
            publish.isEnabled = true
            com.familyhub.app.widget.HomeWidgets.refresh(activity)
        }
        fun bindingFailed(error: Exception) {
            val detail = "${error.javaClass.simpleName}: ${error.message}"
            val cleanupResult = runCatching { cleanup() }
            if (cleanupResult.getOrNull() != true) {
                android.util.Log.e("QA-Widget", "Binding cleanup failed: ${cleanupResult.exceptionOrNull()?.message ?: "bound id remains"}")
            }
            label.text = "QA widget FAILED: $detail"
            android.util.Log.e("QA-Widget", "Widget binding failed", error)
        }
        // Register before DemoActivity reaches STARTED. A one-widget OS consent is enough;
        // the synthetic host does not need a shell or manifest binding grant.
        val consent = activity.registerForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()
        ) { result ->
            if (!closed) {
                try {
                    check(result.resultCode == android.app.Activity.RESULT_OK) { "OS widget consent denied" }
                    attachBoundWidget(checkNotNull(boundId)) // verify actual provider/id, not just RESULT_OK
                } catch (error: Exception) { bindingFailed(error) }
            }
        }
        try {
            host.deleteHost() // orphan of this dedicated test host after a killed fixture
            val id = host.allocateAppWidgetId()
            boundId = id
            if (manager.bindAppWidgetIdIfAllowed(id, provider)) {
                attachBoundWidget(id)
            } else {
                label.text = "QA widget consent required"
                consent.launch(Intent(android.appwidget.AppWidgetManager.ACTION_APPWIDGET_BIND)
                    .setPackage("com.android.settings") // standard consent UI on the QA Android emulator
                    .putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                    .putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, provider))
            }
        } catch (error: Exception) {
            bindingFailed(error)
            return
        }
        publish.setOnClickListener {
            publish.isEnabled = false
            publication = activity.lifecycleScope.launch {
                try {
                    val scope = withTimeout(30_000L) {
                        while (CallSessions.widgetScopes.value?.uid != uid) delay(100)
                        checkNotNull(CallSessions.widgetScopes.value)
                    }
                    require(scope.uid == uid && scope.familyId in setOf("qa-widget-a", "qa-widget-b"))
                    val rows = repo.fetchFromServer(scope.familyId, uid, "tasks")
                    CallSessions.withNotificationLock {
                        check(CallSessions.widgetScopes.value == scope && CallSessions.notificationFamilyId(uid) == scope.familyId)
                        if (previousPrivate == null) previousPrivate = com.familyhub.app.widget.HomeWidgets.isPrivate(activity)
                        com.familyhub.app.widget.HomeWidgets.setScope(activity, uid, scope.familyId)
                        com.familyhub.app.widget.HomeWidgets.setPrivate(activity, false)
                        val data = mapOf("tasks" to rows, "items" to emptyList(), "events" to emptyList(),
                            "expenses" to emptyList(), "trips" to emptyList())
                        com.familyhub.app.widget.HomeWidgets.publish(activity, uid, scope.familyId, data, scope)
                    }
                    label.text = "QA widget published ${scope.familyId}"
                } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
                    label.text = "QA widget FAILED: verified scope timeout"
                } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                catch (e: Exception) { label.text = "QA widget FAILED: ${e.javaClass.simpleName}" }
                finally { if (!closed) publish.isEnabled = true }
            }
        }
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
