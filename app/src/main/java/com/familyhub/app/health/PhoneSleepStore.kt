package com.familyhub.app.health

import android.content.Context
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.familyhub.app.work.Notifier
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Sleep from phone use: off until the person turns it on, separate for each account, and only on this phone (not in the database and not in
 * the phone's backup). Kept are the times of the last three days at which the phone was unlocked or went dark, never what was used, and the
 * nights the person agreed to.
 */
object PhoneSleepStore {
    private const val NOTE_ID = 4512
    private val _changes = MutableStateFlow(0)
    /** Goes up with every change a screen should show. */
    val changes = _changes.asStateFlow()

    private fun prefs(ctx: Context, uid: String) = ctx.applicationContext.getSharedPreferences("phone_sleep_$uid", Context.MODE_PRIVATE)
    private fun key(d: LocalDate) = d.format(DateTimeFormatter.BASIC_ISO_DATE)
    private fun json(ctx: Context, uid: String) = runCatching { JSONObject(prefs(ctx, uid).getString("nights", "{}") ?: "{}") }.getOrDefault(JSONObject())

    fun isOn(ctx: Context, uid: String) = uid.isNotBlank() && prefs(ctx, uid).getBoolean("on", false)
    fun window(ctx: Context, uid: String): PhoneSleep.Window {
        val p = prefs(ctx, uid); val d = PhoneSleep.Window()
        return PhoneSleep.Window(p.getInt("from", d.from), p.getInt("to", d.to)).takeIf { it.from in 0..1439 && it.to in 0..1439 && it.problem == null } ?: d
    }
    fun setWindow(ctx: Context, uid: String, w: PhoneSleep.Window) {
        if (uid.isBlank() || w.problem != null) return
        prefs(ctx, uid).edit().putInt("from", w.from).putInt("to", w.to).apply(); _changes.value++
    }

    /** Turning it off forgets the unlock times at once; the nights that were agreed to stay. */
    @Synchronized
    fun setOn(ctx: Context, uid: String, on: Boolean) {
        if (uid.isBlank()) return
        val now = System.currentTimeMillis()
        val start = listOf(PhoneSleep.Event(now, PhoneSleep.Kind.START), PhoneSleep.Event(now, PhoneSleep.Kind.USE))
        prefs(ctx, uid).edit().putBoolean("on", on).putString("events", if (on) PhoneSleep.encode(start) else "").apply()
        if (!on) NotificationManagerCompat.from(ctx).cancel(NOTE_ID)
        _changes.value++
    }

    /** From the step service: the phone was unlocked, went dark, or the service began again. */
    @Synchronized
    internal fun note(ctx: Context, kind: PhoneSleep.Kind) {
        val uid = StepTracker.session(ctx)?.uid.orEmpty()
        if (!isOn(ctx, uid)) return
        val p = prefs(ctx, uid); val before = PhoneSleep.decode(p.getString("events", ""))
        val after = PhoneSleep.add(before, PhoneSleep.Event(System.currentTimeMillis(), kind))
        if (after != before) p.edit().putString("events", PhoneSleep.encode(after)).apply()
    }

    /** The night to ask about, or null: nothing found, already answered, or Health Connect knows this night. */
    fun question(ctx: Context, uid: String, now: Long, zone: ZoneId): PhoneSleep.Guess? {
        if (!isOn(ctx, uid) || !StepTracker.isEnabled(ctx)) return null
        val date = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        if (prefs(ctx, uid).getString("answered", "") == key(date) || json(ctx, uid).has(key(date)) || HealthConnectSync.day(ctx, key(date), uid).sleepMin != null) return null
        return PhoneSleep.guess(PhoneSleep.decode(prefs(ctx, uid).getString("events", "")), date, window(ctx, uid), zone, now)
    }

    /** Saves the night that ended on [date]; null means the person said it was not so, or removed it. */
    @Synchronized
    fun answer(ctx: Context, uid: String, date: LocalDate, night: PhoneSleep.Night?) {
        if (uid.isBlank()) return
        val all = json(ctx, uid)
        if (night == null) all.remove(key(date)) else all.put(key(date), JSONObject().put("bed", night.start).put("wake", night.end).put("away", night.away))
        val oldest = key(date.minusDays(400)); all.keys().asSequence().filter { it < oldest }.toList().forEach(all::remove)
        prefs(ctx, uid).edit().putString("nights", all.toString()).putString("answered", key(date)).apply()
        NotificationManagerCompat.from(ctx).cancel(NOTE_ID)
        _changes.value++
    }

    /** Sleep the person entered by hand for any day; null removes what is kept for it. False = it could not be written. */
    @Synchronized
    fun enter(ctx: Context, uid: String, date: LocalDate, night: PhoneSleep.Night?, today: LocalDate): Boolean {
        if (uid.isBlank()) return false
        val all = json(ctx, uid); val e = prefs(ctx, uid).edit()
        if (night == null) all.remove(key(date)) else all.put(key(date), JSONObject().put("bed", night.start).put("wake", night.end).put("away", night.away).put("own", true))
        // The question of the morning is answered only when this is the night it asks about.
        if (date == today) { e.putString("answered", key(date)); NotificationManagerCompat.from(ctx).cancel(NOTE_ID) }
        return e.putString("nights", all.toString()).commit().also { _changes.value++ }
    }
    /** What the person entered for this day (yyyymmdd) themselves; it stands before a watch and before the estimate. */
    fun entered(ctx: Context, uid: String, day: String): Int? = if (uid.isBlank()) null else json(ctx, uid).optJSONObject(day)?.takeIf { it.optBoolean("own") }?.let { night(it)?.minutes }
    /** Minutes of sleep to show for a day: entered, else [recorded] by a watch or app, else from phone use. */
    fun best(ctx: Context, uid: String, day: String, recorded: Int?): Int? = entered(ctx, uid, day) ?: recorded ?: minutes(ctx, uid, day)

    private fun night(o: JSONObject?): PhoneSleep.Night? = o?.takeIf { it.has("bed") && it.has("wake") }?.let { PhoneSleep.Night(it.optLong("bed"), it.optLong("wake"), it.optLong("away")) }
    fun night(ctx: Context, uid: String, date: LocalDate): PhoneSleep.Night? = if (uid.isBlank()) null else night(json(ctx, uid).optJSONObject(key(date)))
    /** Minutes of the night that ended on this day (yyyymmdd), as the person agreed. Used only where Health Connect has nothing. */
    fun minutes(ctx: Context, uid: String, day: String): Int? = if (uid.isBlank()) null else night(json(ctx, uid).optJSONObject(day))?.minutes

    internal fun nights(ctx: Context, uid: String, today: LocalDate, zone: ZoneId, days: Int): List<SleepTimes.Night> {
        if (uid.isBlank()) return emptyList()
        val all = json(ctx, uid)
        return (0 until days).mapNotNull { i -> val d = today.minusDays(i.toLong())
            val o = all.optJSONObject(key(d)); val own = o?.optBoolean("own") == true
            night(o)?.let { SleepTimes.Night(d, PhoneSleep.minuteOfDay(it.start, zone), PhoneSleep.minuteOfDay(it.end, zone), phone = !own, own = own) } }
    }

    /** One notification a day, when there is a night to ask about. Called every minute while the screen is on. */
    internal fun remind(ctx: Context) {
        val uid = StepTracker.session(ctx)?.uid.orEmpty()
        if (!isOn(ctx, uid)) return
        val now = System.currentTimeMillis(); val zone = ZoneId.systemDefault()
        val today = key(Instant.ofEpochMilli(now).atZone(zone).toLocalDate())
        if (prefs(ctx, uid).getString("asked", "") == today || !Notifier.canPost(ctx)) return
        val q = question(ctx, uid, now, zone) ?: return
        prefs(ctx, uid).edit().putString("asked", today).apply()
        Notifier.ensureChannels(ctx)
        val note = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("Did you sleep from about ${SleepTimes.clock(PhoneSleep.minuteOfDay(q.start, zone))} to ${SleepTimes.clock(PhoneSleep.minuteOfDay(q.end, zone))}?")
            .setContentText("Tap to answer in Health.")
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .setAutoCancel(true)
            .setTimeoutAfter(12 * 60 * 60_000L)
            .setContentIntent(Notifier.openApp(ctx, "health_hub", NOTE_ID))
            .build()
        try { NotificationManagerCompat.from(ctx).notify(NOTE_ID, note) } catch (e: SecurityException) { Log.w("PhoneSleep", "Notification blocked") }
    }
}
