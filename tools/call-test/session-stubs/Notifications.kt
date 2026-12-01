@file:Suppress("UNUSED_PARAMETER")
package com.familyhub.app.work
import android.content.Context
import callfixture.Fixture
object Notifier {
    fun ringing(ctx: Context, title: String, text: String, slot: Int = 0) { Fixture.ringSlots += slot }
    fun stopRinging(ctx: Context, slot: Int = 0) { Fixture.ringSlots -= slot }
    fun missedCall(ctx: Context, id: Int, title: String, text: String) { Fixture.missed += Triple(id, title, text) }
}
