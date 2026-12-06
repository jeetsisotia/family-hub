package com.familyhub.app.push

import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.workDataOf
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Receives the relay's wake-up (kind, family, id only) and lets PushWorker read the record and notify. */
class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Push.register(applicationContext, token)

    override fun onMessageReceived(message: RemoteMessage) {
        val d = message.data
        val kind = d["t"].orEmpty(); val family = d["f"].orEmpty(); val id = d["id"].orEmpty()
        if (PushLogic.kindOf(kind) == null || !PushLogic.safeId(family) || !PushLogic.safeId(id)) return
        val req = OneTimeWorkRequestBuilder<PushWorker>()
            .setInputData(workDataOf("t" to kind, "f" to family, "id" to id))
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork("push_${kind}_$id", ExistingWorkPolicy.KEEP, req)
    }
}
