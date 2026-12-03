@file:Suppress("UNUSED_PARAMETER")
package androidx.core.app
import android.content.Context
import callfixture.Fixture
class NotificationManagerCompat {
    companion object { fun from(ctx: Context) = NotificationManagerCompat() }
    fun cancel(id: Int) { Fixture.cancelledNotifications += id }
}
