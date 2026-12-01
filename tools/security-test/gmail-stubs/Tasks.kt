package kotlinx.coroutines.tasks
import com.google.android.gms.auth.api.identity.PendingAuthorization
suspend fun PendingAuthorization.await() = resolve()
